import type { StakingRead } from "./types";

// THE UNBONDING QUEUE (Supply view, 2026-12-03): every pending delegated-stake withdrawal, from
// DAGScan through `/api/supply/unstakes`: what is WAITING, and when it ends. What was PAID is not
// read from here (2026-12-05): an entry leaves the queue once paid, so the unlock and the rewards
// come from the snapshot that pays them (`StakingRead.unlocks`, `SnapshotExact.payouts`). Amounts are $DAG.
//
// THE JOIN (read in Tessellation v3.6.2, 2026-12-09). A decoded withdrawal (`StakingRead.withdrawals`,
// amount null by the controller ruling in `app/api/snapshot/decodeStaking.ts`) carries its SOURCE and
// its STAKE REFERENCE, and the global that carries it its own `epochProgress`. The queue carries neither
// the reference nor the carrying ordinal; it carries what the protocol's pending withdrawal holds:
//   · `UpdateDelegatedStakeAcceptanceManager.scala` (~102): an accepted withdrawal is tagged with the
//     CURRENT global's epoch progress;
//   · `DelegatedRewardsDistributor.scala` (~191): the pending withdrawal is built as
//     `PendingDelegatedStakeWithdrawal(rec.event, rec.rewards, rec.createdAt, ep)` — its
//     `acceptedOrdinal` is the STAKE RECORD's `createdAt` (the ordinal the stake was created or last
//     updated at), NOT the withdrawal's, and its `createdAt` is that epoch `ep`
//     (`schema/delegatedStake.scala` ~132);
//   · `GlobalSnapshotAcceptanceManager.scala` (~880): it is released once `createdAt + withdrawalTimeLimit
//     <= epochProgress`, the limit 27,914 epochs on mainnet (`node-shared` `application.conf` ~261).
// DAGScan's `releaseEpoch` (`endEpoch` here) is that `createdAt + 27,914`, so a queue entry belongs to
// the withdrawal its SOURCE made in the global whose epoch is `endEpoch − 27,914` — measured: global
// 7366761 (epoch 2963764) carries DAG0q1oV…'s withdrawal, and DAGScan's entry ends at 2991678 =
// 2963764 + 27914 while its `acceptedOrdinal` is 7366759 (the stake's record, two before). An epoch
// spans several globals, and a wallet may withdraw two stakes in one: several entries on one source and
// epoch are ambiguous, and no amount is picked (rule 10, "amount not known").
// CHECKED at the epoch boundary (2026-12-09): every one of DAGScan's 60 queued withdrawals was walked to
// its carrying global (0–5 globals after `acceptedOrdinal`), and all 60 satisfy `endEpoch − 27,914 ===
// epochProgress`, 13 of them carried by the mint-bearing FIRST global of an epoch (7423186, 7423192,
// 7423201, 7425102, 7425107, 7504513, 7504543) — no off-by-one there. The ambiguity rule above was seen
// live: DAG5V9FphGmG… withdrew three stakes in globals 7425102/04/05, all epoch 2,973,929.

/** The mainnet withdrawal time limit, in epochs (Tessellation v3.6.2, `node-shared` `application.conf`,
 *  `delegated-staking.withdrawal-time-limit.mainnet`): a withdrawal accepted in epoch E is released at
 *  E + this, the queue's `endEpoch`. */
export const WITHDRAWAL_TIME_LIMIT = 27_914;

export type Unbonding = {
  source: string;
  principal: number;
  rewards: number;
  /** The epoch it is released at (DAGScan's `releaseEpoch`): the withdrawal's own epoch +
   *  `WITHDRAWAL_TIME_LIMIT`. */
  endEpoch: number;
  /** The ordinal the withdrawn STAKE's record was created or last updated at (the protocol's
   *  `acceptedOrdinal`, `rec.createdAt`), when DAGScan says — not the withdrawal's global. */
  acceptedOrdinal?: number;
};

/** The amount a decoded withdrawal releases, from the queue: the one entry of its source whose
 *  release epoch is `epoch` (the carrying global's epoch progress) + `WITHDRAWAL_TIME_LIMIT`. Null
 *  when the carrying epoch is not known, when the queue has no such entry (the card says "amount not
 *  known"), or when it has several (one wallet's withdrawals in one epoch — ambiguous, never picked). */
export function withdrawalAmount(
  withdrawal: StakingRead["withdrawals"][number],
  queue: readonly Unbonding[],
  epoch?: number,
): { principal: number; rewards: number } | null {
  if (epoch == null) return null;
  const cands = queue.filter((u) => u.source === withdrawal.source && u.endEpoch === epoch + WITHDRAWAL_TIME_LIMIT);
  const hit = cands.length === 1 ? cands[0] : undefined;
  return hit ? { principal: hit.principal, rewards: hit.rewards } : null;
}

/** How many withdrawals wait, and the principal and rewards they hold. */
export function unbondingTotals(queue: readonly Unbonding[]): { count: number; principal: number; rewards: number } {
  return queue.reduce((t, u) => ({ count: t.count + 1, principal: t.principal + u.principal, rewards: t.rewards + u.rewards }), { count: 0, principal: 0, rewards: 0 });
}
