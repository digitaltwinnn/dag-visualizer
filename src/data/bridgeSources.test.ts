import { describe, expect, it } from "vitest";
import { BRIDGE_STUDY, backing, sourceShareWords, sourceRows, wholeShares, type BridgeStudy } from "./bridgeSources";

describe("wholeShares", () => {
  it("adds to 100 by the largest remainders", () => {
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([0.5, 0.5, 99])).toEqual([1, 0, 99]);
  });
  it("is all zero with nothing to share", () => {
    expect(wholeShares([0, 0])).toEqual([0, 0]);
  });
});

describe("the baked study", () => {
  it("states the sources as whole-percent shares, largest first, Not traced last", () => {
    expect(sourceRows(BRIDGE_STUDY).map((r) => [r.label, r.percent])).toEqual([
      ["Cross-chain traders", 61],
      ["Regular holders", 28],
      ["Team", 6],
      ["One-time mint", 4],
      ["Not traced", 1],
    ]);
  });
  it("reconciles the backing: issued on the three chains against held here", () => {
    const b = backing(BRIDGE_STUDY);
    expect(b.chains.map((c) => c.name)).toEqual(["Ink", "Base", "Ethereum"]);
    expect(b.issued / 1e6).toBeCloseTo(452.7, 1);
    expect(b.beyond / 1e6).toBeCloseTo(2.9, 1);
    expect(b.held).toBe(BRIDGE_STUDY.held);
  });
});

describe("sourceRows", () => {
  it("keeps Not traced last even when it outweighs a source", () => {
    const s: BridgeStudy = { ...BRIDGE_STUDY, sources: { traders: 50, regular: 20, team: 1, mint: 2, untraced: 27 } };
    expect(sourceRows(s).map((r) => r.key)).toEqual(["traders", "regular", "mint", "team", "untraced"]);
  });
});

describe("sourceShareWords", () => {
  it("says <1% for a real amount that rounds to none", () => {
    expect(sourceShareWords(0, 5)).toBe("<1%");
    expect(sourceShareWords(61, 276)).toBe("61%");
  });
});
