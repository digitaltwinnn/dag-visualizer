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
// throwing is `holders: null` beside the stocks — never a 503.
//
// ONE HOLDER PASS PER WINDOW: the balance reads (~40, 8 in flight, on the block explorer) run under
// their own memo, as long as the edge window, so one pass serves every tab, and an answer waits
// `HOLDER_BUDGET_MS` for it. A pass slower than that answers `holders: null` this once and keeps
// running (`after`), and the next poll is served from its memo.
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

/** The holder partition for these stocks, or null — it never throws, so nothing on the holder side
 *  can turn a good stocks read into a 503. */
async function holdersFor(pass: Promise<{ value: Awaited<ReturnType<typeof readHolderWallets>> }>, stocks: Promise<SupplyStocks>): Promise<HolderPartition | null> {
  try {
    const read = await within(pass, HOLDER_BUDGET_MS);
    if (!read) return null;
    const r = read.value;
    // Ask for the stake the book lacks, after the answer has gone (at most one refresh per instance).
    after(() => stakeBook.refresh(r.stakeWanted, getJson) ?? undefined);
    return partitionHolders(await stocks, withStakes(r.wallets, r.stakeWanted, stakeBook), r.labelsOk, { metagraphs: r.metagraphs, unreadNets: r.unreadNets });
  } catch (e) {
    console.error("live/supply: holder reads failed", e);
    return null;
  }
}

export async function GET() {
  // Per request, never prerendered: the CDN caches the answer by its own Cache-Control.
  await connection();
  const pass = memo("supply-holders", HOLDERS_MS, () => readHolderWallets(sampledIds(), getJson));
  after(() => pass.then(() => {}, () => {})); // a pass past the budget still lands in the memo
  const stocksRead = memo(`supply`, WINDOW.memoMs, () => readStocks(getJson));
  const stocksValue = stocksRead.then((s) => s.value);
  stocksValue.catch(() => {}); // its failure is the 503 below, answered once
  try {
    const [{ value: stocks, ageMs }, holders] = await Promise.all([stocksRead, holdersFor(pass, stocksValue)]);
    return NextResponse.json({ stocks, holders, memoAgeMs: ageMs }, { headers: { "Cache-Control": cacheControl(WINDOW) } });
  } catch (e) {
    console.error("live/supply: read failed", e);
    return NextResponse.json({ error: "live feed unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
