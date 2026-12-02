import { describe, expect, it } from "vitest";
import { burnedOf, foldWindow } from "./supplyWindow";
import type { SnapshotExact } from "./types";

const ex = (ordinal: number, totalFee: number, blockFee: number[], mint?: number): SnapshotExact =>
  ({
    ordinal,
    totalFee,
    blocks: blockFee.map((fee) => ({ fee })),
    ...(mint != null ? { mint: { byClass: { protocol: mint * 0.3, stardust: mint * 0.25, validators: mint * 0.135, delegators: mint * 0.315 }, recipients: 2, delegators: mint * 0.315 } } : {}),
  }) as unknown as SnapshotExact;

const TICKS = [
  { ordinal: 3, ts: 300 },
  { ordinal: 2, ts: 200 },
  { ordinal: 1, ts: 100 },
];
const EXACT: Record<number, SnapshotExact> = {
  3: ex(3, 2e8, [0.5, 0.25]),
  2: ex(2, 1e8, [], 100),
  1: ex(1, 0, [1], 50),
};

describe("foldWindow", () => {
  it("sums mint by class and burns in $DAG", () => {
    const t = foldWindow(TICKS, EXACT);
    expect(t.minted).toBeCloseTo(150, 8);
    expect(t.mintedByClass.protocol).toBeCloseTo(45, 8);
    expect(t.burned.snapshots).toBeCloseTo(3, 8);
    expect(t.burned.transfers).toBeCloseTo(1.75, 8);
    expect(burnedOf(t)).toBeCloseTo(4.75, 8);
    expect(t.read).toBe(3);
    expect(t.complete).toBe(true);
  });
  it("counts each ordinal once, however often it is folded", () => {
    const t = foldWindow(TICKS, EXACT);
    expect(foldWindow([...TICKS, ...TICKS], EXACT)).toEqual(t);
  });
  it("starts at the oldest LANDED read and is a floor while any is missing", () => {
    const { 1: _drop, ...rest } = EXACT;
    const t = foldWindow(TICKS, rest);
    expect(t.since).toBe(200);
    expect(t.ticks).toBe(3);
    expect(t.read).toBe(2);
    expect(t.complete).toBe(false);
  });
  it("net is minted − burned, counted", () => {
    const t = foldWindow(TICKS, EXACT);
    expect(t.net).toBeCloseTo(t.minted - t.burned.snapshots - t.burned.transfers, 8);
  });
  it("a read without a mint contributes fees only", () => {
    const t = foldWindow([TICKS[0]], EXACT);
    expect(t.minted).toBe(0);
    expect(t.burned.snapshots).toBeCloseTo(2, 8);
  });
  it("an empty window has no start and is not complete", () => {
    const t = foldWindow([], {});
    expect(t.since).toBeNull();
    expect(t.complete).toBe(false);
  });
});
