import { describe, expect, it } from "vitest";
import { LAY_TIP, LAY_TOL, layAt, layPhases, laySegments, segmentsNear } from "./pipeLay";
import { layoutPlant, pipeSide, type Vec3 } from "./plantLayout";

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

describe("layPhases — the plant's lay, Issued then Removed", () => {
  for (const arrangement of ["wide", "tall"] as const) {
    it(`${arrangement}: the Removed side starts past the Issued side's end and its tip`, () => {
      const L = layoutPlant(["dor", "ded"], arrangement);
      const { segs, layIn, layTotal } = layPhases(L);
      expect(layIn).toBeGreaterThan(LAY_TIP);
      expect(layTotal).toBeGreaterThan(layIn);
      // Every fee line's source is reached only once the Issued side has laid.
      for (const [id, path] of L.pipes) {
        if (pipeSide(id) !== "out") continue;
        const src = (L.beadPaths.get(id) ?? path)[0];
        expect(layAt(segs, src[0], src[1], src[2], LAY_TOL)).toBeGreaterThanOrEqual(layIn - 1e-9);
      }
      // The mint header's source is laid first.
      const mint = L.beadPaths.get("mint.header") ?? L.pipes.get("mint.header")!;
      expect(layAt(segs, mint[0][0], mint[0][1], mint[0][2], LAY_TOL)).toBeLessThan(layIn);
    });
  }
});
