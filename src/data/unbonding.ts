import type { StakingRead } from "./types";

// THE UNBONDING QUEUE (Supply view, 2026-12-03): every pending delegated-stake withdrawal, from
// DAGScan through `/api/supply/unstakes`. A withdrawal pays out with no event of its own, when the
// epoch passes its end epoch, so payouts are DETECTED here by comparing two epochs. Amounts are $DAG.
// The queue exposes no stake reference: a decoded withdrawal (`StakingRead.withdrawals`, amount null
// by the controller ruling in `app/api/snapshot/decodeStaking.ts`) is matched on its source, and on
// the global that carried it when a source holds several entries (`acceptedOrdinal` is the global
// BEFORE it). Evidence for that offset (2026-12-03): global 7457171's one withdrawal (fixture
// `staking-withdrawal-global.json`, source DAG0bNEy...) is DAGScan's row with acceptedOrdinal 7457170,
// the only sample with both sides known, so it is a single observation, held as a strict offset.

export type Unbonding = {
  source: string;
  principal: number;
  rewards: number;
  endEpoch: number;
  /** The global before the one whose `delegatedStakesWithdrawals` carries it, when DAGScan says. */
  acceptedOrdinal?: number;
};

/** The entries whose end epoch falls in (fromEpoch, toEpoch]: each is detected exactly once as the
 *  epoch moves on, in end-epoch order. */
export function payoutsBetween(queue: readonly Unbonding[], fromEpoch: number, toEpoch: number): Unbonding[] {
  return queue.filter((u) => u.endEpoch > fromEpoch && u.endEpoch <= toEpoch).sort((a, b) => a.endEpoch - b.endEpoch);
}

/** The amount a decoded withdrawal releases, from the queue; null when the queue has no entry for it
 *  (the card says "amount not known") or several and `ordinal` (the global that carried the
 *  withdrawal) cannot tell them apart. */
export function withdrawalAmount(
  withdrawal: StakingRead["withdrawals"][number],
  queue: readonly Unbonding[],
  ordinal?: number,
): { principal: number; rewards: number } | null {
  const mine = queue.filter((u) => u.source === withdrawal.source);
  // With the carrying global known, an entry that states its own accepted ordinal must match it
  // (ordinal - 1); a payout that already left the queue must not read a LATER withdrawal of the same
  // wallet. Without either ordinal the match is by source alone, and several entries are ambiguous.
  // An entry WITHOUT an ordinal is no match either once a sibling of the same wallet carries a
  // different one: the queue then shows this wallet's entries carry ordinals, and none matches.
  const siblingMismatch = ordinal != null && mine.some((u) => u.acceptedOrdinal != null && u.acceptedOrdinal !== ordinal - 1);
  const fits = (u: Unbonding) => ordinal == null || (u.acceptedOrdinal == null ? !siblingMismatch : u.acceptedOrdinal === ordinal - 1);
  const cands = mine.filter(fits);
  const hit = cands.length === 1 ? cands[0] : undefined;
  return hit ? { principal: hit.principal, rewards: hit.rewards } : null;
}

/** How many withdrawals wait, and the principal and rewards they hold. */
export function unbondingTotals(queue: readonly Unbonding[]): { count: number; principal: number; rewards: number } {
  return queue.reduce((t, u) => ({ count: t.count + 1, principal: t.principal + u.principal, rewards: t.rewards + u.rewards }), { count: 0, principal: 0, rewards: 0 });
}
