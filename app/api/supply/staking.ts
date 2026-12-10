import { DAGSCAN_API } from "@/src/engine/config";
import type { StakedRewards } from "@/src/data/supplyStocks";
import type { GetJson } from "./stocks";

// THE REWARDS INSIDE STAKED, FROM DAGSCAN (Supply view, 2026-12-10). Probed live on 2026-12-10:
//   GET https://api.dagscan.io/stats/staking
//     -> { asOfOrdinal, totalDelegated, totalLocked, accruedRewards, delegatorCount, positionCount,
//          pendingWithdrawals, pendingWithdrawalCount, nextReleaseAt, capturedAt }
// Amounts are already $DAG. `accruedRewards` is every delegated stake's unpaid reward, the unbonding
// queue's included (checked against the snapshot state at global 7,528,998: 104.88M active + 1.89M
// queued = DAGScan's 106.77M); `totalLocked` is the principal, the queue's principal and the plain
// $DAG token locks — together they are the Staked plane (`src/data/supplyStocks.ts`, "WHAT STAKED IS
// MADE OF"). `asOfOrdinal` is the global the figures stand at, `capturedAt` when DAGScan read it.
// A malformed answer throws (rule 10: no half reading); the route holds its last one.

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

export async function readStakedRewards(getJson: GetJson, host: string = DAGSCAN_API): Promise<StakedRewards> {
  const j = await getJson(`${host}/stats/staking`);
  const o = j && typeof j === "object" ? (j as Record<string, unknown>) : null;
  const accrued = num(o?.accruedRewards);
  const locked = num(o?.totalLocked);
  const asOfOrdinal = num(o?.asOfOrdinal);
  const at = typeof o?.capturedAt === "string" ? Date.parse(o.capturedAt) : NaN;
  if (accrued == null || locked == null || asOfOrdinal == null || !Number.isFinite(at)) throw new Error("dagscan: malformed staking stats");
  return { accrued, locked, asOfOrdinal, at };
}
