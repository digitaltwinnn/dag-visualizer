import { NextResponse, after, connection } from "next/server";
import { partitionHolders, type HolderPartition } from "@/src/data/holderGroups";
import type { SupplyStocks } from "@/src/data/supplyStocks";
import { sampledIds } from "@/src/net/lineage";
import { readStocks } from "../../supply/stocks";
import { readHolderWallets, stakeBook, withStakes } from "../../supply/wallets";
import { getJson, memo } from "../upstream";
import { cacheControl, cacheWindow } from "../windows";

// The supply stocks (total, circulated, ledger, delegated), read from the global L0, and the holder
// groups cut from them (`partitionHolders`: DAGScan's labels, the protocol's team list, each listed
// metagraph's wallets, every balance from the block explorer). Memoised and edge-cached for the
// client's 60 s poll. A failed STOCKS read is a 503, never cached; the holders failing, slow or
// throwing never make one.
//
// ONE HOLDER PASS PER WINDOW: the balance reads (~50, 8 in flight, on the block explorer) run under
// their own memo, as long as the edge window, so one pass serves every tab, and an answer waits
// `HOLDER_BUDGET_MS` for it. A pass slower than that, or one that fails, is answered with the LAST pass
// that landed on this instance, re-partitioned against the fresh stocks and dated (`holdersAt`); the
// slow pass keeps running (`after`) and the next poll is served from its memo. `holders: null` only
// when no pass has ever landed here. The stocks are read first and alone decide a 503, which is
// answered before any holder work is scheduled.
//
// ⚠️ THE STAKE IS NEVER READ IN THIS REQUEST'S PATH. L0's `/delegated-stakes/*` is rate-limited by
// path at its CDN, and the stocks read itself needs one of those requests (`rewards-info`). The
// partition takes each wallet's stake from the instance's `stakeBook` (cached 6 h per wallet), and a
// refresh of what is missing or stale is asked for in `after()` — serial, spaced, one in flight
// (`app/api/supply/wallets.ts`). On a cold book the named staked tanks are unread and Community
// staked holds the whole staked plane, said so by the partition's unread counts.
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

export async function GET() {
  // Per request, never prerendered: the CDN caches the answer by its own Cache-Control.
  await connection();
  const deadline = Date.now() + HOLDER_BUDGET_MS; // the pass runs beside the stocks, from now
  const pass = memo("supply-holders", HOLDERS_MS, () => readHolderWallets(sampledIds(), getJson));
  // A pass past the budget still lands — in the memo, and as the instance's last pass.
  after(() => pass.then((r) => remember(r.value, Date.now() - r.ageMs), () => {}));
  const stocksRead = memo(`supply`, WINDOW.memoMs, () => readStocks(getJson));
  let stocks: SupplyStocks, ageMs: number;
  try {
    ({ value: stocks, ageMs } = await stocksRead);
  } catch (e) {
    console.error("live/supply: read failed", e);
    return NextResponse.json({ error: "live feed unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const used = await passFor(pass, deadline);
  let holders: HolderPartition | null = null;
  if (used) {
    const r = used.value;
    try {
      holders = partitionHolders(stocks, withStakes(r.wallets, r.stakeWanted, stakeBook), r.labelsOk, { metagraphs: r.metagraphs, unreadNets: r.unreadNets, at: used.at });
      // Ask for the stake the book lacks, after the answer has gone (at most one refresh per instance).
      after(() => stakeBook.refresh(r.stakeWanted, getJson) ?? undefined);
    } catch (e) {
      console.error("live/supply: holder partition failed", e);
    }
  }
  return NextResponse.json({ stocks, holders, memoAgeMs: ageMs }, { headers: { "Cache-Control": cacheControl(WINDOW) } });
}
