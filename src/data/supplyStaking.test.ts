import { describe, expect, it } from "vitest";
import { MIN_EPOCH_SPAN, epochClock, epochProgress, etaWords, nextPayouts, windowEpochs } from "./supplyStaking";
import type { SnapshotExact, StakingRead } from "./types";
import type { Unbonding } from "./unbonding";

// The real staking globals' values (app/api/snapshot/fixtures): 7465851 locks 17,805 $DAG from
// DAG8natv…, 7465860 delegates it to node c9c4e6d1…, 7457171 starts DAG0bNEy…'s withdrawal.
const STAKER = "DAG8natv4F8eFmpbXGavfrQTsgDoon5zetYWxmCt";
const WITHDRAWER = "DAG0bNEyf2gYocbbnL4h1rytaXnPkZy9DS5c6mvS";
const NODE = "c9c4e6d13463f38b1b6e4b21f4e44c5653f49a72b2330c2d20e35408e5e41e7128b6092b3a585d57bbebf12f96631ef4f7de1a47b02f699f92b2e59e88232e01";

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

describe("the window's epochs", () => {
  it("reads the window's epochs, and states no length across too few epoch starts", () => {
    // Two epochs lie between the two starts the window saw: under MIN_EPOCH_SPAN.
    expect(windowEpochs(TICKS, EXACT)).toEqual({ first: 2979633, now: 2981107, secondsPerEpoch: null });
    expect(windowEpochs([TICKS[1]!], EXACT).secondsPerEpoch).toBeNull();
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
    expect(etaWords(30 * 60_000)).toBe("under an hour");
    expect(etaWords(3_600_000)).toBe("1 hour");
    expect(etaWords(5 * 3_600_000)).toBe("5 hours");
    expect(etaWords(20 * 86_400_000)).toBe("20 days");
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
