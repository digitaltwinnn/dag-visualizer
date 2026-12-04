import { describe, expect, it } from "vitest";
import { MIN_EPOCH_SPAN, etaWords, foldStaking, nextPayouts, stakingIdle, usesQueue, windowEpochs } from "./supplyStaking";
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
    expect(w.byTank.foundation.payouts).toEqual({ count: 1, amount: 1_050 });
  });
  it("a withdrawal's amount is the queue's; one the queue does not name is unknown, never a guess", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(w.byGroup.community.withdrawals).toEqual({ count: 1, amount: 12_400, unknown: 0 });
    const other = foldStaking(TICKS, EXACT, placeOf, [QUEUE[1]!]);
    expect(other.byGroup.community.withdrawals).toEqual({ count: 1, amount: 0, unknown: 1 });
    expect(foldStaking(TICKS, EXACT, placeOf, null).byGroup.community.withdrawals.unknown).toBe(1);
  });
  it("payouts are the queue entries whose end epoch passed inside the window's epochs; no queue, no payouts (null)", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(w.byGroup.team.payouts).toEqual({ count: 1, amount: 1_050 });
    expect(w.byGroup.community.payouts).toEqual({ count: 0, amount: 0 });
    expect(foldStaking(TICKS, EXACT, placeOf, null).byGroup.team.payouts).toBeNull();
    const noEpochs = { 1: read(1, undefined, { locks: [{ source: STAKER, amount: 5000 }] }) };
    expect(foldStaking([{ ordinal: 1, ts: T0 }], noEpochs, placeOf, QUEUE).byGroup.team.payouts).toBeNull();
  });
  it("measures the epoch's length from its own reads, and needs two reads stating an epoch", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(w.epochNow).toBe(2981107);
    expect(w.secondsPerEpoch).toBeCloseTo((3 * 3600) / (2981107 - 2979633), 6);
    expect(foldStaking([TICKS[1]!], EXACT, placeOf, QUEUE).secondsPerEpoch).toBeNull();
    // The same reading needs no placement: the queue's card reads it with the labels unavailable.
    expect(windowEpochs(TICKS, EXACT)).toEqual({ first: 2979633, now: 2981107, secondsPerEpoch: w.secondsPerEpoch });
    expect(windowEpochs([], EXACT)).toEqual({ first: null, now: null, secondsPerEpoch: null });
  });
  it("states an epoch's length only across a span of at least MIN_EPOCH_SPAN epochs", () => {
    const at = (span: number) => windowEpochs(
      [{ ordinal: 1, ts: T0 }, { ordinal: 2, ts: T0 + span * 60_000 }],
      { 1: read(1, 100), 2: read(2, 100 + span) },
    );
    expect(MIN_EPOCH_SPAN).toBe(10);
    expect(at(MIN_EPOCH_SPAN).secondsPerEpoch).toBeCloseTo(60, 9);
    expect(at(MIN_EPOCH_SPAN - 1).secondsPerEpoch).toBeNull();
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
    expect(stakingIdle(w.byGroup.bridge)).toBe(true);
  });
  it("usesQueue: a withdrawal amount or a payout came from the queue (its card credits it)", () => {
    const w = foldStaking(TICKS, EXACT, placeOf, QUEUE);
    expect(usesQueue(w.byGroup.community)).toBe(true); // a withdrawal the queue names
    expect(usesQueue(w.byGroup.team)).toBe(true); // a payout
    expect(usesQueue(w.byGroup.bridge)).toBe(false);
    const unnamed = foldStaking(TICKS, EXACT, placeOf, null);
    expect(usesQueue(unnamed.byGroup.community)).toBe(false); // amount not known: nothing from the queue
  });
});

describe("the coming payouts", () => {
  it("lists the next ones after the current epoch, soonest first, timed by the measured epoch", () => {
    const next = nextPayouts(QUEUE, 2_981_107, 60, 2);
    expect(next).toEqual([
      { endEpoch: 2_981_110, amount: 6, inMs: 3 * 60_000 },
      { endEpoch: 2_979_633 + 27_914, amount: 12_700, inMs: (2_979_633 + 27_914 - 2_981_107) * 60_000 },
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
