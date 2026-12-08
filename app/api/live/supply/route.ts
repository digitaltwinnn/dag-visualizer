import { NextResponse, after, connection } from "next/server";
import { partitionHolders, type HolderPartition } from "@/src/data/holderGroups";
import type { SupplyStocks } from "@/src/data/supplyStocks";
import { sampledIds } from "@/src/net/lineage";
import { readMonth } from "../../supply/month";
import type { MonthRead } from "@/src/data/supplyMonth";
import { ledgerCurrent, pathShutUntil, servedStakes, storedLedger, storedStakes, type StoredLedger, type StoredStakes } from "../../supply/stakeStore";
import { StocksHold, readStocks } from "../../supply/stocks";
import { readHolderWallets, withStakes } from "../../supply/wallets";
import { stakeLedgerKeyOf, stakeWalletsKeyOf } from "../../trends/keys";
import { readStore } from "../../trends/store";
import { getJson, memo } from "../upstream";
import { cacheControl, cacheWindow } from "../windows";

// The supply stocks (total, circulated, ledger, delegated, locked), read from the global L0, and the
// holder groups cut from them (`partitionHolders`: DAGScan's labels, the protocol's team list, each
// listed metagraph's wallets, every balance from the block explorer). Memoised and edge-cached for the
// client's 60 s poll.
//
// THE VIEW STAYS UP ON ITS LAST READING (2026-12-03, the L0 path limit). A stocks pass that cannot
// complete is answered 200 with the last COMPLETE reading this instance holds (`StocksHold`), carrying
// when each part was read (`at`, `ledgerAt`); a 503 only when no complete reading has been held here.
// ⚠️ NO INSTANCE OF THIS ROUTE ASKS ANYTHING ON L0'S `/delegated-stakes/*` (2026-12-08 — user: the ledger
// read moves to the cron). The ledger figure is the 10-minute sampler's (`supply/stakeSample.ts`),
// stored in Upstash with any refusal and read here — through `supply/stakeStore.ts`, the read side,
// never the sampler module, which reaches the gateway (`delegatedStakesBoundary.test.ts` follows the
// value imports) — with the read-only token under a memo as long as
// the edge window; a store read that fails is answered with the last reading this instance read, and
// with none stored yet no pass can complete. A ledger reading more than a day old (`LEDGER_MAX_AGE_MS`,
// the sampler stopped) is treated as none, the held one included: the same 503. `limits` states the path's condition — when the ledger
// and the stake were read, and until when a refusal the sampler stored holds the path shut.
//
// ONE HOLDER PASS PER WINDOW: the balance reads (~50, 8 in flight, on the block explorer) run under
// their own memo, as long as the edge window, so one pass serves every tab, and an answer waits
// `HOLDER_BUDGET_MS` for it. A pass slower than that, or one that fails, is answered with the LAST pass
// that landed on this instance, re-partitioned against the stocks served and dated (`holdersAt`); the
// slow pass keeps running (`after`) and the next poll is served from its memo. `holders: null` only
// when no pass has ever landed here. The stocks are read first and alone decide a 503, which is
// answered before any holder work is scheduled.
//
// ⚠️ NO INSTANCE OF THIS ROUTE ASKS L0 FOR A WALLET'S STAKE. The partition takes each wallet's stake
// from the STORED set (`supply/stakeSample.ts`: one production cron reads 2 wallets every 10 minutes
// and writes them to Upstash), read here with the read-only token under a memo as long as the edge
// window. Until the set has first been round the partition gets no stake at all (the staked tanks say
// "reading…", never a partial sum); a store read that fails is answered with the last set this
// instance read.
export const runtime = "nodejs";
export const maxDuration = 30;

const WINDOW = cacheWindow(60_000);
const HOLDERS_MS = WINDOW.sMaxAge * 1000;
/** How long an answer waits for the holder pass: under the client's 10 s abort with room for the
 *  stocks' own 4 s worst case running beside it. */
const HOLDER_BUDGET_MS = 6500;

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });

type Pass = Awaited<ReturnType<typeof readHolderWallets>>;

/** The last wallet pass that LANDED on this instance, and when (ms epoch). A level moves only when a
 *  reading lands (rule 10): while a new pass runs, or after one fails, the answer re-partitions this
 *  one against the fresh stocks and says how old it is (`holdersAt`) — never `holders: null`, which
 *  would fold every named tank into Community with no reading behind the move. */
let lastPass: { value: Pass; at: number } | null = null;
const remember = (value: Pass, at: number) => {
  if (!lastPass || at >= lastPass.at) lastPass = { value, at };
};

/** The wallet pass this answer stands on: this window's if it lands within the budget, else the last
 *  one that landed, else null. It never throws, so nothing on the holder side can turn a good stocks
 *  read into a 503. */
async function passFor(pass: Promise<{ value: Pass; ageMs: number }>, deadline: number): Promise<{ value: Pass; at: number } | null> {
  try {
    const read = await within(pass, Math.max(0, deadline - Date.now()));
    if (read) remember(read.value, Date.now() - read.ageMs);
  } catch (e) {
    console.error("live/supply: holder reads failed; serving the last pass", e);
  }
  return lastPass;
}

/** The stored stake set: this window's read, else the last one this instance read, else an empty
 *  set (no stake served). It never throws. */
let lastStakes: StoredStakes = storedStakes(null);
async function stakesNow(): Promise<StoredStakes> {
  try {
    lastStakes = (await memo("supply-stakes", HOLDERS_MS, async () => storedStakes(await readStore().hgetall(stakeWalletsKeyOf())))).value;
  } catch (e) {
    console.error("live/supply: the stored stake set was not read; serving the last one", e instanceof Error ? e.message : e);
  }
  return lastStakes;
}

/** The stored ledger reading: this window's read, else the last one this instance read, else none
 *  (no pass can complete). It never throws. */
let lastLedger: StoredLedger = storedLedger(null);
async function ledgerNow(): Promise<StoredLedger> {
  try {
    const read = (await memo("supply-ledger", HOLDERS_MS, async () => storedLedger(await readStore().hgetall(stakeLedgerKeyOf())))).value;
    // A store that lost its reading never takes back one this instance holds.
    lastLedger = read.reading || !lastLedger.reading ? read : { ...read, reading: lastLedger.reading };
  } catch (e) {
    console.error("live/supply: the stored ledger reading was not read; serving the last one", e instanceof Error ? e.message : e);
  }
  return lastLedger;
}

/** THE LAST 30 DAYS (`supply/month.ts`): a handful of block-explorer reads and the store's hourly tier,
 *  once an hour per instance; the last reading held when a read fails or runs past the answer's
 *  budget, null only before one has landed here. A failed read is retried after two minutes, never
 *  held for the hour. It never throws. */
const MONTH_MS = { ok: 3_600_000, fail: 120_000 };
let lastMonth: MonthRead | null = null;
async function monthNow(): Promise<MonthRead | null> {
  try {
    lastMonth = (await memo("supply-month", MONTH_MS, () => readMonth(getJson, (k) => readStore().hgetall(k), Date.now()))).value;
  } catch (e) {
    console.error("live/supply: the 30-day reading was not read; serving the last one", e instanceof Error ? e.message : e);
  }
  return lastMonth;
}

/** The instance's last complete stocks reading. */
const hold = new StocksHold();

export async function GET() {
  // Per request, never prerendered: the CDN caches the answer by its own Cache-Control.
  await connection();
  const deadline = Date.now() + HOLDER_BUDGET_MS; // the pass runs beside the stocks, from now
  const pass = memo("supply-holders", HOLDERS_MS, () => readHolderWallets(sampledIds(), getJson));
  // A pass past the budget still lands — in the memo, and as the instance's last pass.
  after(() => pass.then((r) => remember(r.value, Date.now() - r.ageMs), () => {}));
  // The 30 days wait no longer than the holder pass; a read past it lands (`after`) for the next answer.
  const monthP = monthNow();
  after(() => monthP);
  const monthRead = within(monthP, HOLDER_BUDGET_MS).then((m) => m ?? lastMonth, () => lastMonth);
  const stakesRead = stakesNow();
  const ledger = await ledgerNow();
  // A ledger reading past `LEDGER_MAX_AGE_MS` is ABSENT (the sampler has stopped): no pass completes on
  // it, and a held reading standing on it is no reading — the empty store's 503, never a day-old figure.
  const current = (at: number) => ledgerCurrent(at, Date.now());
  const reading = ledger.reading && current(ledger.reading.at) ? ledger.reading : null;
  let fresh: { value: SupplyStocks; ageMs: number } | null = null;
  try {
    fresh = await memo(`supply`, WINDOW.memoMs, () => readStocks(getJson, reading));
    hold.keep(fresh.value);
  } catch (e) {
    console.error("live/supply: the stocks pass did not complete; serving the held reading", e instanceof Error ? e.message : e);
  }
  const held = hold.held();
  const stocks: SupplyStocks | null = held && current(held.ledgerAt) ? held : null;
  if (!stocks) {
    return NextResponse.json({ error: "live feed unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const [used, stakes, month] = await Promise.all([passFor(pass, deadline), stakesRead, monthRead]);
  let holders: HolderPartition | null = null;
  if (used) {
    const r = used.value;
    try {
      holders = partitionHolders(stocks, withStakes(r.wallets, r.stakeWanted, servedStakes(stakes)), r.labelsOk, { metagraphs: r.metagraphs, unreadNets: r.unreadNets, at: used.at, holderCount: r.holderCount ?? null });
    } catch (e) {
      console.error("live/supply: holder partition failed", e);
    }
  }
  const limits = { ledgerAt: stocks.ledgerAt, stakeAt: holders?.stakeAt ?? null, breakerOpenUntil: pathShutUntil([stakes.refusedAt, ledger.refusedAt], Date.now()) };
  // The memo's age dates this pass's reading; a held one is dated by its own `at` (the client reads
  // both, and never reports a held reading as fresh).
  const memoAgeMs = fresh && fresh.value.at === stocks.at ? fresh.ageMs : Math.max(0, Date.now() - stocks.at);
  return NextResponse.json({ stocks, holders, limits, month, memoAgeMs }, { headers: { "Cache-Control": cacheControl(WINDOW) } });
}
