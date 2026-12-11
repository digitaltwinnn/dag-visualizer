// THE SUPPLY VIEW'S BEADS (2026-12-02): one instanced mesh for every bead on every pipe of the plant.
// The simulation is `domain/beads.ts`'s `BeadFlow` — which beads are live, on which pipe, how far
// along — and this module only DRAWS it: a bead at `t` along its pipe's polyline (the caller's `path`,
// layout data), EVERY BEAD THE SAME SIZE (a bead is one event, never an amount — user, 2026-12-03),
// coloured by its pipe (the caller's `tint`, which also answers the pipe's emphasis presence).
//
// RULE 5: ONE POOL, FIXED AT CONSTRUCTION, EVERY DRAWN SLOT WRITTEN EVERY FRAME. `write` places each
// live bead, then zero-scales every other slot under the highest live one, and draws exactly that
// many (`count`): a slot past `count` is not drawn, and the next frame that reaches it writes it
// first, so no bead from an earlier frame (or view) can linger. Ranged uploads (the chamber's rule).
// The visit callback is bound once in the constructor, so `write` allocates nothing.
//
// NOT A PICK TARGET: a bead is not a subject (its pipe is, through the pipe's own pick proxy), so the
// mesh raycasts nothing. Its bounds are still handed in, opened wide, so three never computes a stale
// sphere from wherever the beads were on the first raycast (`scene/instancedBounds.test.ts`).
//
// Beads glow: the mesh is in the selective-bloom set (`joinBloom`) — colour in a plant is for what
// moves, and the beads are what moves. On paper they are ink instead: VIVID — their colour at full
// saturation and a set lightness (`BEAD_LOOK.vividSatPaper` / `vividLightPaper`) — running through a tube
// that pales while they ride it (`PLANT_LOOK.rideLightPaper`), their trail fading into the pipe's colour.

import * as THREE from "three";
import type { BeadFlow } from "../../domain/beads";
import type { RideId } from "../../domain/plantLayout";
import { inkMix, isLightGround, type SceneColors } from "../../sceneColors";
import { joinBloom } from "../SceneContext";

/** THE BEADS' LOOK — the pool and the motion (`capacity`, `pitch` and `speed` in world units and
 *  seconds, one for every pipe), every bead's `radius`, the beads'
 *  `opacity`, and `frost`: how far the delegators' beads are lifted from the structural ink toward
 *  the paler end of the ground (white on dark, the page on paper). Phase 1's first values, tuned live. */
export const BEAD_LOOK: Readonly<{
  capacity: number; pitch: number; speed: number; radius: number; opacity: number;
  trail: number; trailStep: number; trailOp: number; trailCurvePaper: number; vividSatPaper: number; vividLightPaper: number;
}> = {
  capacity: 512, pitch: 0.7, speed: 8, radius: 0.12, opacity: 1,
  // THE TRAIL (user, 2026-12-06: "Give each bead a trail based on the metagraph color"): `trail`
  // fading marks behind each bead, `trailStep` apart (world units), in its PIPE's colour — a fee
  // line's network hue, the structure ink elsewhere — the first at `trailOp` of the bead's presence.
  trail: 18, trailStep: 0.09, trailOp: 1,
  // ON PAPER THE TRAIL HOLDS ITS HUE (user, 2026-12-08: the beads "need to be vibrant"): a fade is a
  // lerp toward the page in linear light, so a linear one went pastel a few marks behind the bead.
  // Paper takes the fade through this power (under 1 keeps more ink); the marks still shrink.
  trailCurvePaper: 0.5,
  // ON PAPER A BEAD IS VIVID (user, 2026-12-11: "On light mode, the beads are difficult to see because the
  // tubes are dark; … make the beads vibrant color"). It was the accent taken 40% toward the foreground
  // ink (2026-12-08: "lighter than the pipe fill instead of darker/vivid color"), a dark teal in a teal
  // tube. Now the bead and its trail's head keep their hue at `vividSatPaper` saturation and
  // `vividLightPaper` lightness (HSL) — a clear cyan, a fee trail's network hue as clear — and the tube
  // it rides pales under it (`PLANT_LOOK.rideLightPaper`). The trail fades back into its PIPE'S OWN
  // colour, never toward the page (`trailCurvePaper` shapes that fade).
  vividSatPaper: 1, vividLightPaper: 0.4,
};

/** A pipe's point at `t` (0..1 along its length) into `out`, in the plant's frame. */
export type BeadPath = (pipe: RideId, t: number, out: THREE.Vector3) => void;
/** A pipe's bead colour into `out` and its trail's into `trail`; returns the pipe's emphasis
 *  presence (1 = full). */
export type BeadTint = (pipe: RideId, out: THREE.Color, trail: THREE.Color) => number;
/** A pipe's length (world units): how far apart the trail's marks are in `t`. */
export type BeadLength = (pipe: RideId) => number;

export class BeadPool {
  readonly mesh: THREE.InstancedMesh;
  /** The trails: `BEAD_LOOK.trail` marks per bead slot, slot-major. */
  readonly trail: THREE.InstancedMesh;
  private readonly _mat: THREE.MeshBasicMaterial;
  private readonly _trailMat: THREE.MeshBasicMaterial;
  private readonly _trailCol = new THREE.Color();
  private readonly _tc = new THREE.Color();
  private readonly _cap: number;
  private _colors: SceneColors | null = null;
  /** The ground, decided once per `setColors` (the hoist rule: never per bead per frame). */
  private _paper = false;
  /** Slots written by this frame's visit (1) — the rest under the high mark are zero-scaled. */
  private readonly _lit: Uint8Array;
  private _hi = 0;
  private _drawn = 0;
  // Scratch (rule 5).
  private readonly _pos = new THREE.Vector3();
  private readonly _scale = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _m = new THREE.Matrix4();
  private readonly _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly _col = new THREE.Color();
  /** The vivid head of a paper trail (scratch), and the HSL scratch `_vivid` reads through. */
  private readonly _tv = new THREE.Color();
  private readonly _hsl = { h: 0, s: 0, l: 0 };
  // The frame's inputs, read by the bound visitor.
  private _path: BeadPath | null = null;
  private _tint: BeadTint | null = null;
  private _len: BeadLength | null = null;
  private readonly _visit: (slot: number, pipe: RideId, t: number) => void;

  constructor(parent: THREE.Group, capacity: number) {
    this._cap = Math.max(1, Math.floor(capacity));
    this._lit = new Uint8Array(this._cap);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this._mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: BEAD_LOOK.opacity });
    this.mesh = new THREE.InstancedMesh(geo, this._mat, this._cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // instanceColor exists from the start (setColorAt creates it), every slot zero-scaled.
    for (let s = 0; s < this._cap; s++) {
      this.mesh.setMatrixAt(s, this._zero);
      this.mesh.setColorAt(s, this._col.setRGB(1, 1, 1));
    }
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    // Open bounds (see the header): never a stale sphere, and never a pick target either way.
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 4; // over the pipes and the tanks' glass
    joinBloom(this.mesh);
    parent.add(this.mesh);
    const K = BEAD_LOOK.trail;
    this._trailMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: BEAD_LOOK.opacity });
    this.trail = new THREE.InstancedMesh(geo, this._trailMat, this._cap * K);
    this.trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let s = 0; s < this._cap * K; s++) {
      this.trail.setMatrixAt(s, this._zero);
      this.trail.setColorAt(s, this._col.setRGB(1, 1, 1));
    }
    this.trail.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.trail.count = 0;
    this.trail.frustumCulled = false;
    this.trail.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.trail.raycast = () => {};
    this.trail.renderOrder = 3; // under its bead
    joinBloom(this.trail);
    parent.add(this.trail);

    this._visit = (slot, pipe, t) => {
      const path = this._path!, tint = this._tint!;
      path(pipe, t, this._pos);
      const presence = tint(pipe, this._col, this._trailCol);
      this._scale.setScalar(BEAD_LOOK.radius);
      this._m.compose(this._pos, this._quat, this._scale);
      this.mesh.setMatrixAt(slot, this._m);
      if (this._paper) this._vivid(this._col);
      if (this._colors) inkMix(this._col, presence, this._colors);
      this.mesh.setColorAt(slot, this._col);
      // Its trail: marks back along the same path, each smaller and fainter; none before the start.
      if (this._paper) this._vivid(this._tv.copy(this._trailCol));
      const K = BEAD_LOOK.trail, len = this._len!(pipe);
      for (let k = 0; k < K; k++) {
        const at = slot * K + k;
        const tk = len > 0 ? t - ((k + 1) * BEAD_LOOK.trailStep) / len : -1;
        if (tk < 0) { this.trail.setMatrixAt(at, this._zero); continue; }
        path(pipe, tk, this._pos);
        const f = 1 - (k + 1) / (K + 1);
        this._scale.setScalar(BEAD_LOOK.radius * (0.55 + 0.4 * f));
        this._m.compose(this._pos, this._quat, this._scale);
        this.trail.setMatrixAt(at, this._m);
        this._tc.copy(this._trailCol);
        if (this._paper) {
          // Vivid at the bead, the pipe's own colour at the tail; the pipe's emphasis over both.
          this._tc.lerp(this._tv, Math.pow(BEAD_LOOK.trailOp * f, BEAD_LOOK.trailCurvePaper));
          inkMix(this._tc, presence, this._colors!);
        } else if (this._colors) inkMix(this._tc, presence * BEAD_LOOK.trailOp * f, this._colors);
        this.trail.setColorAt(at, this._tc);
      }
      this._lit[slot] = 1;
      if (slot + 1 > this._hi) this._hi = slot + 1;
    };
  }

  /** Per frame: every live bead placed and tinted, every other drawn slot zero-scaled, `alpha` the
   *  view's furniture alpha. Allocation-free. */
  write(flow: BeadFlow, path: BeadPath, tint: BeadTint, len: BeadLength, alpha: number): void {
    this._path = path;
    this._tint = tint;
    this._len = len;
    this._lit.fill(0);
    this._hi = 0;
    flow.forEachLive(this._visit);
    const hi = this._hi;
    const K = BEAD_LOOK.trail;
    for (let s = 0; s < hi; s++) {
      if (this._lit[s] !== 0) continue;
      this.mesh.setMatrixAt(s, this._zero);
      for (let k = 0; k < K; k++) this.trail.setMatrixAt(s * K + k, this._zero);
    }
    this.mesh.count = hi;
    this.trail.count = hi * K;
    this._mat.opacity = BEAD_LOOK.opacity * alpha;
    this._trailMat.opacity = BEAD_LOOK.opacity * alpha;
    // Upload what is drawn now and what was drawn last frame (nothing at zero twice running).
    const up = Math.max(hi, this._drawn);
    this._drawn = hi;
    if (up === 0) return;
    const m = this.mesh.instanceMatrix, c = this.mesh.instanceColor!;
    m.clearUpdateRanges(); m.addUpdateRange(0, up * 16); m.needsUpdate = true;
    c.clearUpdateRanges(); c.addUpdateRange(0, up * 3); c.needsUpdate = true;
    const tm = this.trail.instanceMatrix, tc = this.trail.instanceColor!;
    tm.clearUpdateRanges(); tm.addUpdateRange(0, up * K * 16); tm.needsUpdate = true;
    tc.clearUpdateRanges(); tc.addUpdateRange(0, up * K * 3); tc.needsUpdate = true;
  }

  /** The ground the beads are painted on: presence is a multiply on dark, a lerp toward the page on
   *  paper (`inkMix`), and the blend stays normal — a bead is a solid mark on both grounds. */
  setColors(c: SceneColors): void {
    this._colors = c;
    this._paper = isLightGround(c);
  }

  /** A colour made VIVID in place (paper's beads): its hue kept, at `BEAD_LOOK.vividSatPaper` saturation
   *  and `vividLightPaper` lightness. Allocation-free. */
  private _vivid(c: THREE.Color): void {
    c.getHSL(this._hsl);
    c.setHSL(this._hsl.h, BEAD_LOOK.vividSatPaper, BEAD_LOOK.vividLightPaper);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.trail.removeFromParent();
    this.mesh.geometry.dispose();
    this._mat.dispose();
    this._trailMat.dispose();
    this.mesh.dispose();
    this.trail.dispose();
  }
}
