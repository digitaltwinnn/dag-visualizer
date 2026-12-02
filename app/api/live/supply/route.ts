import { NextResponse, after, connection } from "next/server";
import { partitionHolders, type HolderPartition } from "@/src/data/holderGroups";
import { sampledIds } from "@/src/net/lineage";
import { readStocks } from "../../supply/stocks";
import { readHolderWallets } from "../../supply/wallets";
import { getJson, memo } from "../upstream";
import { cacheControl, cacheWindow } from "../windows";

// The supply stocks (total, circulated, ledger, delegated), read from the global L0, and the holder
// groups cut from them (`partitionHolders`: DAGScan's labels, the protocol's team list, each listed
// metagraph's wallets, every balance and stake from Constellation's own hosts). Memoised and
// edge-cached for the client's 60 s poll. A failed STOCKS read is a 503, never cached; the holders
// failing wholesale is `holders: null` beside the stocks, never a 503.
//
// ONE HOLDER PASS PER WINDOW: the ~100 per-wallet reads (8 in flight) run under their own memo,
// as long as the edge window, so one pass serves every tab — and they are given `HOLDER_BUDGET_MS`
// to answer. The client aborts a poll at 10 s; a pass slower than the budget answers `holders: null`
// this once and keeps running (`after`), and the next poll is served from its memo. The partition is
// cut per answer from THESE stocks, so every tank's remainder is taken from the reading it ships with.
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

export async function GET() {
  // Per request, never prerendered: the CDN caches the answer by its own Cache-Control.
  await connection();
  const pass = memo("supply-holders", HOLDERS_MS, () => readHolderWallets(sampledIds(), getJson));
  after(() => pass.then(() => {}, () => {})); // a pass past the budget still lands in the memo
  try {
    const [{ value: stocks, ageMs }, read] = await Promise.all([
      memo(`supply`, WINDOW.memoMs, () => readStocks(getJson)),
      within(pass, HOLDER_BUDGET_MS).catch((e) => {
        console.error("live/supply: holder reads failed", e);
        return null;
      }),
    ]);
    const holders: HolderPartition | null = read
      ? partitionHolders(stocks, read.value.wallets, read.value.labelsOk, { metagraphs: read.value.metagraphs, unreadNets: read.value.unreadNets })
      : null;
    return NextResponse.json({ stocks, holders, memoAgeMs: ageMs }, { headers: { "Cache-Control": cacheControl(WINDOW) } });
  } catch (e) {
    console.error("live/supply: read failed", e);
    return NextResponse.json({ error: "live feed unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
