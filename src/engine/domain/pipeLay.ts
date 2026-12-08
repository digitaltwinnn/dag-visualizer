// THE PIPES LAY THEMSELVES (user, 2026-12-08: "Make the pipes lay themselves along their runs"). The
// Supply plant's second entry stage (the IN phase's placement clock, where the other views fly their
// nodes in): every pipe's glass is revealed up to a FRONT that runs along the FLOW, from each line's
// source — Issued along the mint header and down each drop, a holder along its fee lane, the collector
// and on into Removed — so a pipe grows from where the $DAG enters it, and a drop starts growing when the
// header's front reaches its tee.
//
// The flow's geometry is the rides the beads take (`PlantLayout.beadPaths`, `.branches`, a pipe's own
// path): a point on a pipe is reached at the EARLIEST distance any ride passing it has travelled there.
// Pure arithmetic over plain arrays (rule 1); the scene bakes it once per layout into a vertex attribute.
import { pipeSide, type PlantLayout, type Vec3 } from "./plantLayout";

/** The lay's TIP: how long the glowing stretch behind the front is (world units) — the front also runs
 *  this far past each phase's end, so a phase's last stretch finishes glowing before the next begins. */
export const LAY_TIP = 0.9;
/** How near the nearest ride another must pass to count as running through a point (the rides are
 *  unrounded polylines; a pipe's corner is rounded at `PIPE_BEND`). */
export const LAY_TOL = 0.12;

/** The rides as flat segments: per segment `ax ay az bx by bz d0 len` (d0 the ride's distance at `a`),
 *  and the longest ride's length — where the front ends. `start` is where these rides begin on the
 *  front: a later PHASE's rides start past an earlier one's end (user, 2026-12-08: "draw the pipes first
 *  for issued, then for removed and they each their own timing"), so one front lays both in turn. */
export function laySegments(rides: readonly (readonly Vec3[])[], start = 0): { segs: Float64Array; total: number } {
  let n = 0;
  for (const r of rides) n += Math.max(0, r.length - 1);
  const segs = new Float64Array(n * 8);
  let i = 0, total = start;
  for (const r of rides) {
    let d = start;
    for (let k = 1; k < r.length; k++) {
      const a = r[k - 1], b = r[k];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      segs.set([a[0], a[1], a[2], b[0], b[1], b[2], d, len], i * 8);
      d += len;
      i++;
    }
    total = Math.max(total, d);
  }
  return { segs, total };
}

/** The segments that come within `pad` of the box `min`–`max` (a mesh's bounds): what `layAt` need test
 *  for that mesh's points. */
export function segmentsNear(segs: Float64Array, min: Vec3, max: Vec3, pad: number): Float64Array {
  const keep: number[] = [];
  for (let i = 0; i < segs.length; i += 8) {
    let ok = true;
    for (let c = 0; c < 3 && ok; c++) {
      const lo = Math.min(segs[i + c], segs[i + 3 + c]), hi = Math.max(segs[i + c], segs[i + 3 + c]);
      ok = hi >= min[c] - pad && lo <= max[c] + pad;
    }
    if (ok) for (let c = 0; c < 8; c++) keep.push(segs[i + c]);
  }
  return Float64Array.from(keep);
}

/** How far along the flow the point `x y z` is: among the segments within `tol` of the nearest one (the
 *  rides through this point, give or take a rounded corner), the earliest distance. 0 with no segment. */
export function layAt(segs: Float64Array, x: number, y: number, z: number, tol: number): number {
  let best = Infinity;
  const n = segs.length / 8;
  const dist = new Float64Array(n), along = new Float64Array(n); // event-time: a layout's bake
  for (let s = 0; s < n; s++) {
    const i = s * 8;
    const ax = segs[i], ay = segs[i + 1], az = segs[i + 2];
    const ux = segs[i + 3] - ax, uy = segs[i + 4] - ay, uz = segs[i + 5] - az, len = segs[i + 7];
    const t = len > 0 ? Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (len * len))) : 0;
    dist[s] = Math.hypot(ax + ux * t - x, ay + uy * t - y, az + uz * t - z);
    along[s] = segs[i + 6] + t * len;
    best = Math.min(best, dist[s]);
  }
  let d = Infinity;
  for (let s = 0; s < n; s++) if (dist[s] <= best + tol) d = Math.min(d, along[s]);
  return Number.isFinite(d) ? d : 0;
}

/** THE PLANT'S LAY IN TWO PHASES (user, 2026-12-08: "draw the pipes first for issued, then for removed and
 *  they each their own timing"): every ride on the Issued side — the mint header, its drops, the
 *  delegators' rides on along the staked row, the staking pipes — measured from 0; then every ride on the
 *  Removed side — the fee lines, the collector, the neck — measured from where the Issued side ends past
 *  its tip (`layIn`), so one front lays them in turn. `layTotal` is where the front ends. */
export function layPhases(L: PlantLayout): { segs: Float64Array; layIn: number; layTotal: number } {
  const inRides: Vec3[][] = [], outRides: Vec3[][] = [];
  for (const [id, path] of L.pipes) (pipeSide(id) === "out" ? outRides : inRides).push([...(L.beadPaths.get(id) ?? path)]);
  for (const [, bs] of L.branches) for (const b of bs) inRides.push([...b.path]);
  const first = laySegments(inRides);
  const layIn = first.total + LAY_TIP;
  const second = laySegments(outRides, layIn);
  const layTotal = Math.max(second.total, layIn);
  const segs = new Float64Array(first.segs.length + second.segs.length);
  segs.set(first.segs);
  segs.set(second.segs, first.segs.length);
  return { segs, layIn, layTotal };
}
