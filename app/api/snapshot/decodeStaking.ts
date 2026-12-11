import type { StakingRead } from "@/src/data/types";

// THE STAKING EVENTS A GLOBAL SNAPSHOT CARRIES (Supply view, 2026-12-03). Shapes observed live,
// fixtures `fixtures/staking-{lock,delegation,withdrawal}-global.json` (globals 7465851, 7465860,
// 7457171). Amounts are datum (1e8 per $DAG) on the wire and $DAG here.
//   value.tokenLockBlocks  [{ value: { roundId, tokenLocks: [{ value: { source, amount, fee,
//                          currencyId, unlockEpoch, parent }, proofs }] }, proofs }]
//                          — an EVENT list: the DAG leaves the wallet here. Empty on most globals.
//   value.activeDelegatedStakes  { "<source>": [{ value: { source, nodeId, amount, fee,
//                          tokenLockRef, parent }, proofs }] }
//                          — despite the name an EVENT map, not a state: it holds only the stakes
//                          created in THIS global (empty on almost every one; seen on 7465860, nine
//                          globals after the lock it delegates, `tokenLockRef` = that lock's hash).
//                          No DAG moves at a delegation; the lock is assigned to node `nodeId`.
//   value.delegatedStakesWithdrawals  { "<source>": [{ value: { source, stakeRef }, proofs }] }
//                          — CARRIES NO AMOUNT. The principal and rewards are the unbonding queue's.
//   value.artifacts        [{ TokenUnlock: { tokenLockRef, amount, currencyId, source } }, …]
//                          — the locks this global RELEASES (seen on 7489284: one, 500,000 $DAG).
//                          The protocol emits one both when an unstake's waiting period ends
//                          (`generateTokenUnlocks`) and when a plain lock reaches its unlock epoch
//                          (`emitTokenUnlocks`), and the artifact does not say which, so it is read
//                          as what it is: an unlock.
//   value.epochProgress    the epoch number (read by cachedExact, not here).
// NODE COLLATERAL (`activeNodeCollaterals`, `nodeCollateralWithdrawals`): NO real example was found in
// the globals searched (none is created these days), so it is decoded DEFENSIVELY from the same
// schema family: the first like a delegation (`source`, `nodeId`, `amount`), the second like a
// withdrawal with its reference under `collateralRef` (or `stakeRef`). The collateral test sample is
// SYNTHETIC. Anything shaped otherwise is skipped (rule 10: never a guessed number).
//
// CONTROLLER RULING (2026-12-03): a withdrawal's amount is NOT looked up here. L0's
// `/delegated-stakes/*` path is rate-limited at the CDN (a 2026-12-02 incident blocked this machine),
// and the exact read runs per global per instance. So `amount` and `rewards` are null from this
// decoder; the CLIENT resolves them from the unbonding queue (`/api/supply/unstakes`) with
// `withdrawalAmount` (`src/data/unbonding.ts`). This module is pure and does no network.
// Absent when the global carries no staking event at all.

const DATUM = 1e8;

const rec = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const dag = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x / DATUM : null);

/** The `value` of every Signed entry in a `{ source: Signed[] }` map. */
function mapValues(m: unknown): Record<string, unknown>[] {
  const o = rec(m);
  if (!o) return [];
  const out: Record<string, unknown>[] = [];
  for (const list of Object.values(o)) {
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      const v = rec(rec(e)?.value);
      if (v) out.push(v);
    }
  }
  return out;
}

function locksOf(blocks: unknown): { source: string; amount: number }[] {
  const out: { source: string; amount: number }[] = [];
  if (!Array.isArray(blocks)) return out;
  for (const b of blocks) {
    const tl = rec(rec(b)?.value)?.tokenLocks;
    if (!Array.isArray(tl)) continue;
    for (const l of tl) {
      const v = rec(rec(l)?.value);
      const source = str(v?.source);
      const amount = dag(v?.amount);
      // A lock of a metagraph's token names its `currencyId`; only $DAG is counted.
      if (source && amount != null && v?.currencyId == null) out.push({ source, amount });
    }
  }
  return out;
}

/** The $DAG the snapshot unlocks: its `TokenUnlock` artifacts with no `currencyId`. */
function unlocksOf(artifacts: unknown): { source: string; amount: number }[] {
  const out: { source: string; amount: number }[] = [];
  if (!Array.isArray(artifacts)) return out;
  for (const a of artifacts) {
    const u = rec(rec(a)?.TokenUnlock);
    const source = str(u?.source);
    const amount = dag(u?.amount);
    if (u && source && amount != null && u.currencyId == null) out.push({ source, amount });
  }
  return out;
}

function delegationsOf(m: unknown): { source: string; node: string; amount: number }[] {
  const out: { source: string; node: string; amount: number }[] = [];
  for (const v of mapValues(m)) {
    const source = str(v.source);
    const node = str(v.nodeId);
    const amount = dag(v.amount);
    if (source && node && amount != null) out.push({ source, node, amount });
  }
  return out;
}

export function decodeStaking(value: unknown): { staking?: StakingRead } {
  const v = rec(value);
  if (!v) return {};
  const locks = locksOf(v.tokenLockBlocks);
  const unlocks = unlocksOf(v.artifacts);
  const delegations = delegationsOf(v.activeDelegatedStakes);
  const withdrawals: StakingRead["withdrawals"] = [];
  for (const w of mapValues(v.delegatedStakesWithdrawals)) {
    const source = str(w.source);
    const stakeRef = str(w.stakeRef);
    if (source && stakeRef) withdrawals.push({ source, stakeRef, amount: null, rewards: null });
  }
  const collateralLocks = delegationsOf(v.activeNodeCollaterals).map(({ source, amount }) => ({ source, amount }));
  const collateralWithdrawals: StakingRead["collateral"]["withdrawals"] = [];
  for (const w of mapValues(v.nodeCollateralWithdrawals)) {
    const source = str(w.source);
    const ref = str(w.collateralRef) ?? str(w.stakeRef);
    if (source && ref) collateralWithdrawals.push({ source, ref, amount: null });
  }
  if (!locks.length && !unlocks.length && !delegations.length && !withdrawals.length && !collateralLocks.length && !collateralWithdrawals.length) return {};
  return { staking: { locks, unlocks, delegations, withdrawals, collateral: { locks: collateralLocks, withdrawals: collateralWithdrawals } } };
}
