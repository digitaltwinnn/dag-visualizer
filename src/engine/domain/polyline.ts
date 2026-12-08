// A POLYLINE PARAMETRISED BY LENGTH — the one home for the arithmetic the Supply plant's pipes ran three
// times (review, 2026-12-08): the tube a pipe's glass is swept along, the path a bead rides and the
// rides built from it (a branch, an unstake ridden backwards). Built once at event time (a layout); a
// point on it is then arithmetic over flat arrays, with no allocation (rule 5).
import type { Vec3 } from "./plantLayout";

/** A polyline as flat arrays: `pts` the points' xyz, `cum` the length travelled at each point (0 at the
 *  first, `len` at the last), `len` its whole length. */
export type Polyline = { readonly pts: Float32Array; readonly cum: Float32Array; readonly len: number };

/** Anything a point can be written into (a `THREE.Vector3`). */
export interface PointOut { set(x: number, y: number, z: number): unknown }

/** The polyline through `path` (event-time). */
export function polyline(path: readonly Vec3[]): Polyline {
  const n = path.length;
  const pts = new Float32Array(n * 3), cum = new Float32Array(n);
  let len = 0;
  for (let i = 0; i < n; i++) {
    const p = path[i];
    pts[i * 3] = p[0]; pts[i * 3 + 1] = p[1]; pts[i * 3 + 2] = p[2];
    if (i > 0) {
      const q = path[i - 1];
      len += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    }
    cum[i] = len;
  }
  return { pts, cum, len };
}

/** The same polyline ridden the other way (event-time): an unstake up the staking pipe's tube. */
export function reversed(line: Polyline): Polyline {
  const n = line.cum.length;
  const pts = new Float32Array(n * 3), cum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = n - 1 - i;
    pts[i * 3] = line.pts[j * 3]; pts[i * 3 + 1] = line.pts[j * 3 + 1]; pts[i * 3 + 2] = line.pts[j * 3 + 2];
    cum[i] = line.len - line.cum[j];
  }
  return { pts, cum, len: line.len };
}

/** The point `t` (0..1, clamped) of the way along `line`, by length, into `out`; the origin for a
 *  polyline with no points. Allocation-free. */
export function pointAt(line: Polyline, t: number, out: PointOut): void {
  const { pts, cum } = line, n = cum.length;
  if (n === 0) { out.set(0, 0, 0); return; }
  if (n === 1) { out.set(pts[0], pts[1], pts[2]); return; }
  const d = Math.min(1, Math.max(0, t)) * line.len;
  let i = 1;
  while (i < n - 1 && cum[i] < d) i++;
  const seg = cum[i] - cum[i - 1];
  const f = seg > 0 ? (d - cum[i - 1]) / seg : 0;
  const a = (i - 1) * 3, b = i * 3;
  out.set(pts[a] + (pts[b] - pts[a]) * f, pts[a + 1] + (pts[b + 1] - pts[a + 1]) * f, pts[a + 2] + (pts[b + 2] - pts[a + 2]) * f);
}
