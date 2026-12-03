import { describe, expect, it } from "vitest";
import { bracketFlow, classifyTransfers, flowTotal, foldTransfers, groupOfTank, type PlaceOf } from "./supplyTransfers";
import { LOCKED_ADDRESSES } from "./supplyFacts";
import type { SnapshotExact } from "./types";

const TREASURY_A = "DAGtreasuryA", STARDUST = "DAGstardust", KUCOIN_1 = "DAGkucoin1", UNNAMED = "DAGnobody", BRIDGE = "DAGbridge";
const LOCKED = LOCKED_ADDRESSES[1]!;
const TABLE: Record<string, ReturnType<PlaceOf>> = {
  [TREASURY_A]: { group: "team", tank: "treasury" },
  [STARDUST]: { group: "team", tank: "stardust" },
  [KUCOIN_1]: { group: "exchanges", tank: "exchanges" },
  [BRIDGE]: { group: "bridge", tank: "bridge" },
};
const placeOf: PlaceOf = (a) => TABLE[a] ?? null;
const BLOCK = (from: string, to: string, amount: number) => ({ transfers: [{ from, to, amount, fee: 0 }] });
const exactOf = (ordinal: number, blocks: ReturnType<typeof BLOCK>[]) => ({ ordinal, blocks }) as unknown as SnapshotExact;

describe("classifyTransfers", () => {
  it("a transfer within one bracket draws no beads and counts as moved within", () => {
    const r = classifyTransfers([BLOCK(TREASURY_A, STARDUST, 500)], placeOf);
    expect(r.crossings).toEqual([]);
    expect(r.within.team).toBe(500);
  });
  it("team → exchange is a crossing", () => {
    expect(classifyTransfers([BLOCK(TREASURY_A, KUCOIN_1, 850_000)], placeOf).crossings).toEqual([
      { from: "treasury", to: "exchanges", amount: 850_000 },
    ]);
  });
  it("an unnamed wallet is Community, on either side", () => {
    expect(classifyTransfers([BLOCK(UNNAMED, KUCOIN_1, 5)], placeOf).crossings).toEqual([{ from: "community", to: "exchanges", amount: 5 }]);
    expect(classifyTransfers([BLOCK(KUCOIN_1, UNNAMED, 7)], placeOf).crossings).toEqual([{ from: "exchanges", to: "community", amount: 7 }]);
    expect(classifyTransfers([BLOCK(UNNAMED, "DAGother", 3)], placeOf).within.community).toBe(3);
  });
  it("merges crossings between the same two tanks, and keeps the direction apart", () => {
    const r = classifyTransfers([BLOCK(TREASURY_A, KUCOIN_1, 10), BLOCK(TREASURY_A, KUCOIN_1, 5), BLOCK(KUCOIN_1, TREASURY_A, 2)], placeOf);
    expect(r.crossings).toEqual([
      { from: "treasury", to: "exchanges", amount: 15 },
      { from: "exchanges", to: "treasury", amount: 2 },
    ]);
  });
  it("a transfer into Locked draws no bus beads and is listed apart", () => {
    const r = classifyTransfers([BLOCK(KUCOIN_1, LOCKED, 40)], placeOf);
    expect(r.crossings).toEqual([]);
    expect(r.toLocked).toEqual([{ from: "exchanges", amount: 40 }]);
  });
  it("a locked sender is ignored; so are zero and bad amounts", () => {
    const r = classifyTransfers([BLOCK(LOCKED, KUCOIN_1, 9), BLOCK(KUCOIN_1, BRIDGE, 0), BLOCK(KUCOIN_1, BRIDGE, NaN), BLOCK(KUCOIN_1, BRIDGE, -1)], placeOf);
    expect(r).toEqual({ crossings: [], within: {}, toLocked: [] });
  });
});

describe("foldTransfers", () => {
  const ticks = [{ ordinal: 1, ts: 1000 }, { ordinal: 2, ts: 2000 }, { ordinal: 2, ts: 2000 }];
  const exact = {
    1: exactOf(1, [BLOCK(TREASURY_A, KUCOIN_1, 100), BLOCK(TREASURY_A, STARDUST, 30)]),
    2: exactOf(2, [BLOCK(KUCOIN_1, UNNAMED, 40), BLOCK(TREASURY_A, KUCOIN_1, 10), BLOCK(KUCOIN_1, LOCKED, 4)]),
  };
  it("sums by tank and counterpart bracket, counting a repeated ordinal once", () => {
    const w = foldTransfers(ticks, exact, placeOf);
    expect(w.ticks).toBe(2);
    expect(w.read).toBe(2);
    expect(w.complete).toBe(true);
    expect(w.since).toBe(1000);
    expect(w.byTank.get("treasury")!.out).toEqual({ exchanges: 110 });
    expect(w.byTank.get("exchanges")!.in).toEqual({ team: 110 });
    expect(w.byTank.get("exchanges")!.out).toEqual({ community: 40 });
    expect(w.byTank.get("community")!.in).toEqual({ exchanges: 40 });
    expect(w.within.team).toBe(30);
    expect(w.toLocked).toBe(4);
    expect(w.crossings).toEqual([
      { from: "treasury", to: "exchanges", amount: 110, count: 2 },
      { from: "exchanges", to: "community", amount: 40, count: 1 },
    ]);
  });
  it("a window with a read missing is a floor", () => {
    const w = foldTransfers(ticks, { 1: exact[1] }, placeOf);
    expect(w.complete).toBe(false);
    expect(w.read).toBe(1);
    expect(w.ticks).toBe(2);
  });
  it("no reads: no since, not complete", () => {
    const w = foldTransfers(ticks, {}, placeOf);
    expect(w.since).toBeNull();
    expect(w.complete).toBe(false);
  });
  it("a bracket's in and out are its tanks' sum, excluding moves within", () => {
    const w = foldTransfers(ticks, exact, placeOf);
    const team = bracketFlow(w, ["treasury", "stardust", "foundation"]);
    expect(team.out).toEqual({ exchanges: 110 });
    expect(team.in).toEqual({});
    expect(flowTotal(team.out)).toBe(110);
    expect(groupOfTank("foundation")).toBe("team");
    expect(groupOfTank("bridge")).toBe("bridge");
  });
});
