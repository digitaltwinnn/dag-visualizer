import type { HolderGroup, LiquidTank } from "@/src/data/supplyFacts";
import type { PlaceOf } from "@/src/data/supplyTransfers";
import type { SnapshotExact } from "@/src/data/types";
import { withdrawalAmount, type Unbonding } from "@/src/data/unbonding";

// THE STAKING VALVES' WINDOW (Supply view, Task 18, 2026-12-03): what the live window's exact reads
// say about staking, per holder bracket — the staked tank's and the valve pair's cards read it. Pure;
// amounts in $DAG. The same window as every other Supply card (`components/useSupplyWindow.ts` is the
// one derivation): a tick is counted once, a tick whose read has not landed adds nothing, and a sum
// over reads that did not all land is a floor (`complete`, `foldWindow`'s rule).
//  - LOCKS and node COLLATERAL locks: count and amount, by the source wallet's bracket.
//  - DELEGATIONS: count and amount (a delegation moves no $DAG — the amount is the lock it assigns),
//    and the same by validator node.
//  - WITHDRAWALS started: count; the amount is the unbonding queue's (`withdrawalAmount` — the snapshot
//    carries none), summed over the ones the queue names, the rest counted as `unknown` (rule 10:
//    "amount not known", never a guess). With no queue reading every one is unknown.
//  - UNLOCKS and unstake REWARDS PAID: the snapshots' own records (`StakingRead.unlocks`, the
//    `TokenUnlock` artifacts; `SnapshotExact.payouts`, the reward entries paid to unstaking wallets),
//    count and amount, exact like a lock. An unlock is a lock released to its wallet — an unstake's
//    waiting period ended, or a plain lock reached its unlock epoch; the snapshot does not say which,
//    so it is stated as an unlock and never joined to a payout by guess (user, 2026-12-05).
// Without a placement (no holders reading, or DAGScan's labels unavailable) nothing is classifiable
// and the caller says so; this fold is not called.

export type StakeLine = { count: number; amount: number };
export type NodeStake = { node: string; count: number; amount: number };
export type GroupStaking = {
  locks: StakeLine;
  collateral: StakeLine;
  /** Node collateral withdrawals started (the records list them; the snapshot states no amount here). */
  collateralWithdrawals: number;
  delegations: StakeLine & { byNode: NodeStake[] };
  withdrawals: { count: number; amount: number; unknown: number };
  /** The $DAG the window's snapshots unlocked to this group's wallets. */
  unlocks: StakeLine;
  /** The unstake rewards the window's snapshots paid to this group's wallets. */
  rewardsPaid: StakeLine;
};
export type StakingWindow = {
  byGroup: Record<HolderGroup, GroupStaking>;
  /** The same lines by the source wallet's TANK: a Team container's card reads its own (a group with
   *  one tank reads the same under either key). */
  byTank: Record<LiquidTank, GroupStaking>;
  /** The oldest landed read's time, null before any. */
  since: number | null;
  ticks: number;
  read: number;
  complete: boolean;
  /** The newest landed read's epoch, null when no read states one. */
  epochNow: number | null;
  /** Seconds per epoch, measured from the window's own reads (time span ÷ epoch span); null with fewer
   *  than two reads stating an epoch, or an epoch span under `MIN_EPOCH_SPAN`. */
  secondsPerEpoch: number | null;
};

const GROUPS: readonly HolderGroup[] = ["team", "exchanges", "bridge", "metagraphs", "community"];
const TANKS: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "exchanges", "bridge", "metagraphs", "community"];

const emptyGroup = (): GroupStaking => ({
  locks: { count: 0, amount: 0 },
  collateral: { count: 0, amount: 0 },
  collateralWithdrawals: 0,
  delegations: { count: 0, amount: 0, byNode: [] },
  withdrawals: { count: 0, amount: 0, unknown: 0 },
  unlocks: { count: 0, amount: 0 },
  rewardsPaid: { count: 0, amount: 0 },
});

/** The fewest epochs between two SEEN epoch starts before an epoch's length is stated. The live window
 *  holds about eight epochs (measured 2026-12-04: 53 snapshots, epochs 2,984,292 → 2,984,300), so the
 *  length is timed start to start — each end is out by one snapshot gap at most, where timing the
 *  window's first read to its last was out by up to an epoch at each end. Below it the surfaces state
 *  the end epoch instead. */
export const MIN_EPOCH_SPAN = 3;

/** THE WINDOW'S EPOCHS: the first and newest epoch the landed reads state (each tick once), and the
 *  epoch's length measured from them — the time from the START of the earliest epoch whose start was
 *  seen (the first read stating it; never the window's first epoch, which may have begun before the
 *  window) to the start of the newest, over the epochs between. Null under `MIN_EPOCH_SPAN`. */
export type WindowEpochs = { first: number | null; now: number | null; secondsPerEpoch: number | null };

/** Each epoch the landed reads state, with the time of the earliest read stating it. */
function epochStarts(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): Map<number, number> {
  const starts = new Map<number, number>();
  for (const t of ticks) {
    const epoch = exact[t.ordinal]?.epoch;
    if (epoch == null || !Number.isFinite(epoch)) continue;
    const at = starts.get(epoch);
    if (at == null || t.ts < at) starts.set(epoch, t.ts);
  }
  return starts;
}

export function windowEpochs(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): WindowEpochs {
  const starts = epochStarts(ticks, exact);
  if (!starts.size) return { first: null, now: null, secondsPerEpoch: null };
  const epochs = [...starts.keys()].sort((x, y) => x - y);
  const first = epochs[0]!, now = epochs.at(-1)!;
  // The earliest epoch whose start was seen is the second the window states.
  const from = epochs[1];
  const span = from != null ? now - from : 0;
  return {
    first,
    now,
    secondsPerEpoch: span >= MIN_EPOCH_SPAN ? (starts.get(now)! - starts.get(from!)!) / 1000 / span : null,
  };
}

/** THE EPOCH CLOCK the plant's Input terminal shows (user, 2026-12-04: "count/show the epoch + a bar
 *  filling"): the newest epoch the landed reads state, WHEN IT BEGAN — the earliest read stating it,
 *  null when the window holds no read of an earlier epoch (the window may have opened mid-epoch, so
 *  its start was not seen) — and the epoch's measured length (`windowEpochs`). Null before any read
 *  states an epoch. */
export type EpochClock = { epoch: number; since: number | null; secondsPerEpoch: number | null };

export function epochClock(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): EpochClock | null {
  const e = windowEpochs(ticks, exact);
  if (e.now == null) return null;
  const since = e.first != null && e.first < e.now ? epochStarts(ticks, exact).get(e.now) ?? null : null;
  return { epoch: e.now, since, secondsPerEpoch: e.secondsPerEpoch };
}

/** How far the clock's epoch has run at `now`, 0 to 1 (held at 1 until the next epoch's read lands);
 *  null while its start or its length is not measured — the ring then stands empty (rule 10). */
export function epochProgress(c: EpochClock, now: number): number | null {
  if (c.since == null || c.secondsPerEpoch == null || !(c.secondsPerEpoch > 0)) return null;
  return Math.min(1, Math.max(0, (now - c.since) / (c.secondsPerEpoch * 1000)));
}

export function foldStaking(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
  placeOf: PlaceOf,
  queue: readonly Unbonding[] | null,
): StakingWindow {
  const seen = new Set<number>();
  let since: number | null = null;
  let read = 0;
  const landed: { ordinal: number; e: SnapshotExact }[] = [];
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const e = exact[t.ordinal];
    if (!e) continue;
    read++;
    if (since == null || t.ts < since) since = t.ts;
    landed.push({ ordinal: t.ordinal, e });
  }
  const epochs = windowEpochs(ticks, exact);
  const byGroup = Object.fromEntries(GROUPS.map((g) => [g, emptyGroup()])) as Record<HolderGroup, GroupStaking>;
  const byTank = Object.fromEntries(TANKS.map((t) => [t, emptyGroup()])) as Record<LiquidTank, GroupStaking>;
  // Every event lands twice: on its wallet's group and on its wallet's tank.
  const at = (a: string): [GroupStaking, GroupStaking] => {
    const p = placeOf(a);
    return [byGroup[p?.group ?? "community"], byTank[p?.tank ?? "community"]];
  };
  const nodes = new Map<GroupStaking, Map<string, NodeStake>>();
  for (const { ordinal, e } of landed) {
    for (const p of e.payouts ?? []) for (const g of at(p.address)) { g.rewardsPaid.count++; g.rewardsPaid.amount += p.amount; }
    const s = e.staking;
    if (!s) continue;
    for (const u of s.unlocks ?? []) for (const g of at(u.source)) { g.unlocks.count++; g.unlocks.amount += u.amount; }
    for (const l of s.locks) for (const g of at(l.source)) { g.locks.count++; g.locks.amount += l.amount; }
    for (const l of s.collateral.locks) for (const g of at(l.source)) { g.collateral.count++; g.collateral.amount += l.amount; }
    for (const w of s.collateral.withdrawals) for (const g of at(w.source)) g.collateralWithdrawals++;
    for (const d of s.delegations) {
      for (const g of at(d.source)) {
        g.delegations.count++; g.delegations.amount += d.amount;
        let m = nodes.get(g);
        if (!m) nodes.set(g, (m = new Map()));
        const n = m.get(d.node);
        if (n) { n.count++; n.amount += d.amount; } else m.set(d.node, { node: d.node, count: 1, amount: d.amount });
      }
    }
    for (const w of s.withdrawals) {
      const hit = queue ? withdrawalAmount(w, queue, ordinal) : null;
      for (const g of at(w.source)) {
        g.withdrawals.count++;
        if (hit) g.withdrawals.amount += hit.principal;
        else g.withdrawals.unknown++;
      }
    }
  }
  for (const [g, m] of nodes) g.delegations.byNode = [...m.values()].sort((x, y) => y.amount - x.amount);
  return {
    byGroup,
    byTank,
    since,
    ticks: seen.size,
    read,
    complete: seen.size > 0 && read === seen.size,
    epochNow: epochs.now,
    secondsPerEpoch: epochs.secondsPerEpoch,
  };
}

/** Nothing staked, delegated, withdrawn, unlocked or paid out in the window. */
export function stakingIdle(g: GroupStaking): boolean {
  return g.locks.count === 0 && g.collateral.count === 0 && g.collateralWithdrawals === 0 && g.delegations.count === 0 && g.withdrawals.count === 0 && g.unlocks.count === 0 && g.rewardsPaid.count === 0;
}

/** Does a group's window state a figure that came from DAGScan's unbonding queue — a withdrawal's
 *  amount? Then its card credits the queue ("Queue: DAGScan"). */
export function usesQueue(g: GroupStaking): boolean {
  return g.withdrawals.count > g.withdrawals.unknown;
}

/** One coming payout: its end epoch, what it releases, and how long until then in ms (null when the
 *  epoch's length is not measured — the card then states the end epoch). */
export type ComingPayout = { source: string; endEpoch: number; amount: number; inMs: number | null };

/** The queue's next `n` payouts after `epochNow`, soonest first. */
export function nextPayouts(queue: readonly Unbonding[], epochNow: number | null, secondsPerEpoch: number | null, n = 3): ComingPayout[] {
  const after = epochNow ?? -Infinity;
  return queue
    .filter((u) => u.endEpoch > after)
    .sort((a, b) => a.endEpoch - b.endEpoch)
    .slice(0, n)
    .map((u) => ({
      source: u.source,
      endEpoch: u.endEpoch,
      amount: u.principal + u.rewards,
      inMs: epochNow != null && secondsPerEpoch != null ? (u.endEpoch - epochNow) * secondsPerEpoch * 1000 : null,
    }));
}

const HOUR = 3_600_000;
/** How long until a payout, in the queue's own approximation: "≈ in 5 h" under two days, else
 *  "≈ in 3 days"; under an hour "≈ in under 1 h". */
export function etaWords(ms: number): string {
  if (ms < HOUR) return "≈ in under 1 h";
  if (ms < 48 * HOUR) return `≈ in ${Math.round(ms / HOUR)} h`;
  return `≈ in ${Math.round(ms / (24 * HOUR))} days`;
}
