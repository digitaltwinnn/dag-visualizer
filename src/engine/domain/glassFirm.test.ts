import { describe, expect, it } from "vitest";
import { GLASS_FIRM, glassFirm } from "./glassFirm";

describe("glassFirm — the cards firm up as the camera closes in", () => {
  it("rests at the resting distance and beyond", () => {
    expect(glassFirm(10, 10)).toBe(0);
    expect(glassFirm(25, 10)).toBe(0);
    expect(glassFirm(10 * GLASS_FIRM.start, 10)).toBe(0);
  });
  it("is full at the ramp's end and closer", () => {
    expect(glassFirm(10 * GLASS_FIRM.full, 10)).toBe(1);
    expect(glassFirm(1, 10)).toBe(1);
  });
  it("rises monotonically between", () => {
    let prev = -1;
    for (let k = GLASS_FIRM.start; k >= GLASS_FIRM.full; k -= 0.01) {
      const v = glassFirm(10 * k, 10);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it("claims nothing without a reference", () => {
    expect(glassFirm(5, 0)).toBe(0);
    expect(glassFirm(5, Number.NaN)).toBe(0);
    expect(glassFirm(Number.NaN, 10)).toBe(0);
  });
});
