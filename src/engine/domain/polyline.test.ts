import { describe, it, expect } from "vitest";
import { pointAt, polyline, reversed, type PointOut } from "./polyline";
import type { Vec3 } from "./plantLayout";

const at = (line: ReturnType<typeof polyline>, t: number): number[] => {
  const p: number[] = [];
  const out: PointOut = { set: (x, y, z) => p.splice(0, 3, x, y, z) };
  pointAt(line, t, out);
  return p;
};

describe("polyline — a path parametrised by length", () => {
  const L: Vec3[] = [[0, 0, 0], [3, 4, 0], [3, 4, 12]];

  it("carries its points flat and the length travelled at each", () => {
    const p = polyline(L);
    expect([...p.pts]).toEqual([0, 0, 0, 3, 4, 0, 3, 4, 12]);
    expect([...p.cum]).toEqual([0, 5, 17]);
    expect(p.len).toBe(17);
  });

  it("a point is found by LENGTH, not by segment index", () => {
    const p = polyline(L);
    expect(at(p, 0)).toEqual([0, 0, 0]);
    expect(at(p, 5 / 17).map((v) => +v.toFixed(5))).toEqual([3, 4, 0]);
    expect(at(p, 11 / 17).map((v) => +v.toFixed(5))).toEqual([3, 4, 6]);
    expect(at(p, 1)).toEqual([3, 4, 12]);
  });

  it("clamps t to the line's two ends", () => {
    const p = polyline(L);
    expect(at(p, -1)).toEqual(at(p, 0));
    expect(at(p, 2)).toEqual(at(p, 1));
  });

  it("a line of one point is that point, of none the origin; neither has length", () => {
    expect(polyline([[1, 2, 3]]).len).toBe(0);
    expect(at(polyline([[1, 2, 3]]), 0.5)).toEqual([1, 2, 3]);
    expect(at(polyline([]), 0.5)).toEqual([0, 0, 0]);
  });

  it("a zero-length segment is passed over, never divided by", () => {
    const p = polyline([[0, 0, 0], [0, 0, 0], [0, 2, 0]]);
    expect(at(p, 0.5)).toEqual([0, 1, 0]);
  });

  it("reversed: the same points the other way, the same length, measured from its new start", () => {
    const r = reversed(polyline(L));
    expect([...r.pts]).toEqual([3, 4, 12, 3, 4, 0, 0, 0, 0]);
    expect([...r.cum]).toEqual([0, 12, 17]);
    expect(r.len).toBe(17);
    expect(at(r, 0.25).map((v) => +v.toFixed(5))).toEqual(at(polyline(L), 0.75).map((v) => +v.toFixed(5)));
  });
});
