import { describe, expect, it } from "vitest";
import { classifyTransfers, type PlaceOf } from "./supplyTransfers";
import { LOCKED_ADDRESSES } from "./supplyFacts";

const TREASURY_A = "DAGtreasuryA", STARDUST = "DAGstardust", KUCOIN_1 = "DAGkucoin1", UNNAMED = "DAGnobody", BRIDGE = "DAGbridge";
const LOCKED = LOCKED_ADDRESSES[1]!;
const TABLE: Record<string, ReturnType<PlaceOf>> = {
  [TREASURY_A]: { group: "team", tank: "treasury" },
  [STARDUST]: { group: "team", tank: "stardust" },
  [KUCOIN_1]: { group: "exchanges", tank: "exchanges" },
  [BRIDGE]: { group: "team", tank: "bridge" },
};
const placeOf: PlaceOf = (a) => TABLE[a] ?? null;
const BLOCK = (from: string, to: string, amount: number) => ({ transfers: [{ from, to, amount, fee: 0 }] });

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
  it("a transfer into Locked is no crossing and is listed apart", () => {
    const r = classifyTransfers([BLOCK(KUCOIN_1, LOCKED, 40)], placeOf);
    expect(r.crossings).toEqual([]);
    expect(r.toLocked).toEqual([{ from: "exchanges", amount: 40 }]);
  });
  it("a locked sender is ignored; so are zero and bad amounts", () => {
    const r = classifyTransfers([BLOCK(LOCKED, KUCOIN_1, 9), BLOCK(KUCOIN_1, BRIDGE, 0), BLOCK(KUCOIN_1, BRIDGE, NaN), BLOCK(KUCOIN_1, BRIDGE, -1)], placeOf);
    expect(r).toEqual({ crossings: [], within: {}, toLocked: [] });
  });
});
