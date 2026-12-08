import { describe, expect, it } from "vitest";
import { layAt, laySegments, segmentsNear } from "./pipeLay";
import type { Vec3 } from "./plantLayout";

// A header from the source along x, and a drop leaving it at x = 4 straight down.
const header: Vec3[] = [[0, 0, 0], [10, 0, 0]];
const drop: Vec3[] = [[0, 0, 0], [4, 0, 0], [4, -5, 0]];

describe("the pipes' lay", () => {
  it("measures each ride from its source, the longest ride the front's end", () => {
    const { segs, total } = laySegments([header, drop]);
    expect(segs.length).toBe(3 * 8);
    expect(total).toBe(10);
  });
  it("a point is reached at the earliest distance any ride through it has travelled", () => {
    const { segs } = laySegments([header, drop]);
    expect(layAt(segs, 2, 0.05, 0, 0.12)).toBeCloseTo(2, 5); // on the header
    expect(layAt(segs, 4, -3, 0.05, 0.12)).toBeCloseTo(7, 5); // down the drop: 4 along, 3 down
    expect(layAt(segs, 8, 0, 0, 0.12)).toBeCloseTo(8, 5);
  });
  it("a later phase's rides start past the earlier phase's end, so one front lays them in turn", () => {
    const { segs, total } = laySegments([drop], 12);
    expect(total).toBe(21);
    expect(layAt(segs, 2, 0, 0, 0.12)).toBeCloseTo(14, 5);
  });
  it("a pipe flowing the other way is measured from its own source", () => {
    const back: Vec3[] = [[10, 3, 0], [0, 3, 0]];
    const { segs } = laySegments([back]);
    expect(layAt(segs, 9, 3, 0, 0.12)).toBeCloseTo(1, 5);
  });
  it("keeps only the segments near a box, and nothing laid reads 0", () => {
    const { segs } = laySegments([header, drop]);
    const near = segmentsNear(segs, [3.9, -5, -0.1], [4.1, -1, 0.1], 0.2);
    expect(near.length).toBe(8); // the drop's down leg alone
    expect(layAt(new Float64Array(0), 1, 1, 1, 0.1)).toBe(0);
  });
});
