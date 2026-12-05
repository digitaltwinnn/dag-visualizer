import { describe, expect, it } from "vitest";
import { MIN_EPOCH_SPAN, epochClock, epochProgress, etaWords, foldStaking, nextPayouts, stakingIdle, usesQueue, windowEpochs } from "./supplyStaking";
import type { PlaceOf } from "./supplyTransfers";
import type { SnapshotExact, StakingRead } from "./types";
import type { Unbonding } from "./unbonding";

// The real staking globals' values (app/api/snapshot/fixtures): 7465851 locks 17,805 $DAG from
// DAG8natv…, 7465860 delegates it to node c9c4e6d1…, 7457171 starts DAG0bNEy…'s withdrawal.
const STAKER = "DAG8natv4F8eFmpbXGavfrQTsgDoon5zetYWxmCt";
const WITHDRAWER = "DAG0bNEyf2gYocbbnL4h1rytaXnPkZy9DS5c6mvS";
const NODE = "c9c4e6d13463f38b1b6e4b21f4e44c5653f49a72b2330c2d20e35408e5e41e7128b6092b3a585d57bbebf12f96631ef4f7de1a47b02f699f92b2e59e88232e01";
const placeOf: PlaceOf = (a) => (a === STAKER ? { group: "team", tank: "foundation" } : null);

const staking = (o: Partial<StakingRead>): StakingRead => ({ locks: [], delegations: [], withdrawals: [], collateral: { locks: [], withdrawals: [] }, ...o });
const read = (ordinal: number, epoch: number | undefined, s?: Partial<StakingRead>) =>
  ({ ordinal, ...(epoch != null ? { epoch } : {}), ...(s ? { staking: staking(s) } : {}) }) as unknown as SnapshotExact;

const EXACT: Record<number, SnapshotExact> = {
  7457171: read(7457171, 2979633, { withdrawals: [{ source: WITHDRAWER, stakeRef: "35fa", amount: null, rewards: null }] }),
  7465851: read(7465851, 2981105, { locks: [{ source: STAKER, amount: 17805 }] }),
  7465860: read(7465860, 2981107, { delegations: [{ source: STAKER, node: NODE, amount: 17805 }] }),
};
const T0 = Date.UTC(2026, 11, 1);
const TICKS = [
  { ordinal: 7457171, ts: T0 },
  { ordinal: 7465851, ts: T0 + 2 * 3_600_000 },
  { ordinal: 7465860, ts: T0 + 3 * 3_600_000 },
  { ordinal: 7465860, ts: T0 + 3 * 3_600_000 },
];
const QUEUE: Unbonding[] = [
  { source: WITHDRAWER, principal: 12_400, rewards: 300, endEpoch: 2_979_633 + 27_914, acceptedOrdinal: 7457170 },
  { source: STAKER, principal: 1_000, rewards: 50, endEpoch: 2_981_000 },
  { source: "DAGsoon", principal: 5, rewards: 1, endEpoch: 2_981_110 },
];

describe("foldStaking", () => {
  it("sums locks and delegations by the source's bracket, counting a repeated ordinal once", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(w.ticks).toBe(3);
    expect(w.read).toBe(3);
    expect(w.complete).toBe(true);
    expect(w.since).toBe(T0);
    expect(w.byGroup.team.locks).toEqual({ count: 1, amount: 17805 });
    expect(w.byGroup.team.delegations).toEqual({ count: 1, amount: 17805, byNode: [{ node: NODE, count: 1, amount: 17805 }] });
    expect(w.byGroup.community.locks).toEqual({ count: 0, amount: 0 });
    // The same events by the wallet's tank: Team Foundation's, and none of Treasury's.
    expect(w.byTank.foundation.locks).toEqual({ count: 1, amount: 17805 });
    expect(w.byTank.foundation.delegations.byNode).toEqual([{ node: NODE, count: 1, amount: 17805 }]);
    expect(w.byTank.treasury.locks).toEqual({ count: 0, amount: 0 });
    expect(w.byTank.community.withdrawals.count).toBe(1);
  });
  it("a withdrawal's amount is the queue's; one the queue does not name is unknown, never a guess", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(w.byGroup.community.withdrawals).toEqual({ count: 1, amount: 12_400, unknown: 0 });
    const other = foldStaking(TICKS, EXACT, placeOf, [QUEUE[1]!]);
    expect(other.byGroup.community.withdrawals).toEqual({ count: 1, amount: 0, unknown: 1 });
    expect(foldStaking(TICKS, EXACT, placeOf, null).byGroup.community.withdrawals.unknown).toBe(1);
  });
  it("unlocks and unstake rewards paid are the snapshots' own records, by the wallet's place, with or without the queue", () => {
    const exact = {
      ...EXACT,
      7465851: { ...read(7465851, 2981105, { unlocks: [{ source: STAKER, amount: 500_000 }] }), payouts: [{ address: STAKER, amount: 23_313.8 }, { address: "DAGother", amount: 7 }] } as SnapshotExact,
    };
    for (const queue of [QUEUE, null]) {
      const w = foldStaking(TICKS, exact, placeOf, queue);
      expect(w.byGroup.team.unlocks).toEqual({ count: 1, amount: 500_000 });
      expect(w.byTank.foundation.rewardsPaid).toEqual({ count: 1, amount: 23_313.8 });
      expect(w.byGroup.community.rewardsPaid).toEqual({ count: 1, amount: 7 });
      expect(stakingIdle(w.byGroup.team)).toBe(false);
    }
    expect(foldStaking(TICKS, EXACT, placeOf, QUEUE).byGroup.team.unlocks).toEqual({ count: 0, amount: 0 });
  });
  it("reads the window's epochs, and states no length across too few epoch starts", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(w.epochNow).toBe(2981107);
    // Two epochs lie between the two starts the window saw: under MIN_EPOCH_SPAN.
    expect(w.secondsPerEpoch).toBeNull();
    expect(foldStaking([TICKS[1]!], EXACT, placeOf, QUEUE).secondsPerEpoch).toBeNull();
    // The same reading needs no placement: the queue's card reads it with the labels unavailable.
    expect(windowEpochs(TICKS, EXACT)).toEqual({ first: 2979633, now: 2981107, secondsPerEpoch: null });
    expect(windowEpochs([], EXACT)).toEqual({ first: null, now: null, secondsPerEpoch: null });
  });
  it("times an epoch start to start, never from the window's first epoch, across MIN_EPOCH_SPAN epochs", () => {
    // Epoch 100 was already running when the window opened; 101 starts 20 s in, then one every 180 s,
    // each stated by three reads 60 s apart.
    const at = (epochs: number) => {
      const ticks = [{ ordinal: 1, ts: T0 }];
      const exact: Record<number, SnapshotExact> = { 1: read(1, 100) };
      let ordinal = 2;
      for (let k = 0; k < epochs; k++) for (let j = 0; j < 3; j++) {
        ticks.push({ ordinal, ts: T0 + 20_000 + k * 180_000 + j * 60_000 });
        exact[ordinal] = read(ordinal, 101 + k);
        ordinal++;
      }
      return windowEpochs(ticks, exact);
    };
    expect(MIN_EPOCH_SPAN).toBe(3);
    expect(at(MIN_EPOCH_SPAN + 1).secondsPerEpoch).toBeCloseTo(180, 9);
    expect(at(8).secondsPerEpoch).toBeCloseTo(180, 9);
    expect(at(MIN_EPOCH_SPAN).secondsPerEpoch).toBeNull();
    expect(at(1).secondsPerEpoch).toBeNull();
  });
  it("an unread tick is a floor: incomplete, and adds nothing", () => {
    const w = foldStaking([...TICKS, { ordinal: 7465900, ts: T0 + 4 * 3_600_000 }], EXACT, placeOf, QUEUE);
    expect(w.complete).toBe(false);
    expect(w.read).toBe(3);
    expect(w.ticks).toBe(4);
  });
  it("collateral locks are counted apart from token locks", () => {
    const e = { 5: read(5, 10, { collateral: { locks: [{ source: STAKER, amount: 250_000 }], withdrawals: [] } }) };
    const w = foldStaking([{ ordinal: 5, ts: T0 }], e, placeOf, null);
    expect(w.byGroup.team.collateral).toEqual({ count: 1, amount: 250_000 });
    expect(w.byGroup.team.locks.count).toBe(0);
  });
  it("stakingIdle: nothing locked, delegated, withdrawn or paid out", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(stakingIdle(w.byGroup.team)).toBe(false);
    expect(stakingIdle(w.byGroup.exchanges)).toBe(true);
  });
  it("usesQueue: a withdrawal amount came from the queue (its card credits it)", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(usesQueue(w.byGroup.community)).toBe(true); // a withdrawal the queue names
    expect(usesQueue(w.byGroup.team)).toBe(false); // locks and delegations are the snapshots' own
    expect(usesQueue(w.byGroup.exchanges)).toBe(false);
    const unnamed = foldStaking(TICKS, EXACT, placeOf, null);
    expect(usesQueue(unnamed.byGroup.community)).toBe(false); // amount not known: nothing from the queue
  });
});

describe("the coming payouts", () => {
  it("lists the next ones after the current epoch, soonest first, timed by the measured epoch", () => {
    const next = nextPayouts(QUEUE, 2_981_107, 60, 2);
    expect(next).toEqual([
      { source: "DAGsoon", endEpoch: 2_981_110, amount: 6, inMs: 3 * 60_000 },
      { source: WITHDRAWER, endEpoch: 2_979_633 + 27_914, amount: 12_700, inMs: (2_979_633 + 27_914 - 2_981_107) * 60_000 },
    ]);
    expect(nextPayouts(QUEUE, 2_981_107, null)[0]!.inMs).toBeNull();
  });
  it("words the wait in hours under two days, else days", () => {
    expect(etaWords(30 * 60_000)).toBe("≈ in under 1 h");
    expect(etaWords(5 * 3_600_000)).toBe("≈ in 5 h");
    expect(etaWords(20 * 86_400_000)).toBe("≈ in 20 days");
  });
});

describe("foldStaking: collateral withdrawals", () => {
  it("counts them as the records list them, and a group with only those is not idle", () => {
    const e = read(1, undefined, { collateral: { locks: [], withdrawals: [{ source: STAKER, ref: "r", amount: null }] } });
    const w = foldStaking([{ ordinal: 1, ts: T0 }], { 1: e }, placeOf, null);
    expect(w.byGroup.team.collateralWithdrawals).toBe(1);
    expect(stakingIdle(w.byGroup.team)).toBe(false);
  });
});

describe("the epoch clock", () => {
  it("names the newest epoch and when its first read came", () => {
    const c = epochClock(TICKS, EXACT)!;
    expect(c.epoch).toBe(2981107);
    expect(c.since).toBe(T0 + 3 * 3_600_000);
    expect(c.secondsPerEpoch).toBeNull();
  });
  it("states no start for an epoch the window may have opened inside, and nothing with no epoch read", () => {
    expect(epochClock([TICKS[2]!], EXACT)).toEqual({ epoch: 2981107, since: null, secondsPerEpoch: null });
    expect(epochClock([{ ordinal: 1, ts: T0 }], { 1: read(1, undefined) })).toBeNull();
  });
  it("fills over the measured length, holds at full, and stays empty unmeasured", () => {
    const c = { epoch: 5, since: T0, secondsPerEpoch: 60 };
    expect(epochProgress(c, T0 + 15_000)).toBe(0.25);
    expect(epochProgress(c, T0 + 90_000)).toBe(1);
    expect(epochProgress(c, T0 - 5_000)).toBe(0);
    expect(epochProgress({ ...c, since: null }, T0)).toBeNull();
    expect(epochProgress({ ...c, secondsPerEpoch: null }, T0)).toBeNull();
  });
});
