import { DAGSCAN_API } from "@/src/engine/config";
import type { Unbonding } from "@/src/data/unbonding";
import type { GetJson } from "./stocks";

// THE UNBONDING QUEUE, FROM DAGSCAN (Supply view, 2026-12-03). Every pending delegated-stake
// withdrawal with its release epoch. Probed live on 2026-12-03:
//   GET https://api.dagscan.io/unstakes[?limit=100&offset=N]  (limit is capped at 100)
//     -> { total, totalAmount, totalRewards, offset, limit, rows: [{ nodeId, nodeName, delegator,
//          amount, accruedRewards, acceptedOrdinal, requestedAt, releaseEpoch, releasesAt }] }
// `amount` and `accruedRewards` are already $DAG (decimals); `acceptedOrdinal` is the protocol's — the
// ordinal the withdrawn stake's RECORD was created at, not the withdrawal's global — and `releaseEpoch`
// the withdrawal's own epoch + the withdrawal limit. The queue exposes no stake reference, so a
// withdrawal is matched on its source and that epoch (`src/data/unbonding.ts` has the source's reading).
// ALL OR NOTHING: a page that fails or is malformed, or a walk that ends short of `total`, throws —
// half a queue would read as payouts that never come (rule 10). The walk is BOUNDED in time as well as
// pages: no page starts past `UNSTAKES_BUDGET_MS`, so with each page's own 4 s timeout the read ends
// inside the route's `maxDuration` (30 s) however slow DAGScan is, and a cut walk throws like a short one.

const PAGE = 100;
const MAX_PAGES = 10;
/** No page of the walk starts later than this after its first. */
export const UNSTAKES_BUDGET_MS = 20_000;

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

function rowOf(r: unknown): Unbonding | null {
  const o = r && typeof r === "object" ? (r as Record<string, unknown>) : null;
  if (!o) return null;
  const principal = num(o.amount);
  const rewards = num(o.accruedRewards);
  const endEpoch = num(o.releaseEpoch);
  if (typeof o.delegator !== "string" || principal == null || rewards == null || endEpoch == null) return null;
  const accepted = num(o.acceptedOrdinal);
  return { source: o.delegator, principal, rewards, endEpoch, ...(accepted != null ? { acceptedOrdinal: accepted } : {}) };
}

export async function readUnbonding(getJson: GetJson, host: string = DAGSCAN_API, now: () => number = Date.now): Promise<Unbonding[]> {
  const out: Unbonding[] = [];
  let total = Infinity;
  const start = now();
  for (let i = 0; i < MAX_PAGES && out.length < total; i++) {
    if (i > 0 && now() - start > UNSTAKES_BUDGET_MS) throw new Error(`dagscan: unstakes walk out of time at ${out.length} of ${total}`);
    const j = await getJson(`${host}/unstakes?limit=${PAGE}${out.length ? `&offset=${out.length}` : ""}`);
    const o = j && typeof j === "object" ? (j as Record<string, unknown>) : null;
    if (!o || !Array.isArray(o.rows) || typeof o.total !== "number") throw new Error("dagscan: no unstakes rows");
    total = o.total;
    const rows = o.rows.map(rowOf);
    if (rows.some((r) => r == null)) throw new Error("dagscan: malformed unstake row");
    out.push(...(rows as Unbonding[]));
    if (!o.rows.length) break;
  }
  if (out.length < total) throw new Error(`dagscan: unstakes ended at ${out.length} of ${total}`);
  return out;
}
