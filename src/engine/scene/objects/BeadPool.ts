// THE SUPPLY VIEW'S BEADS (2026-12-02, the spec's "Beads: the direct comparison"): one instanced mesh
// for every bead on every pipe of the plant. The accounting is `domain/beads.ts`'s `BeadFlow` — which
// beads are live, on which pipe, how far along, of what denomination — and this module only DRAWS it:
// a bead at `t` along its pipe's polyline (the caller's `path`, layout data), sized by its
// denomination (one size per power of ten, `BEAD_LOOK.sizeLog`), coloured by its pipe (the caller's
// `tint`, which also answers the pipe's emphasis presence).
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
// moves, and the beads are what moves.

import * as THREE from "three";
import type { BeadFlow } from "../../domain/beads";
import type { PipeId } from "../../domain/plantLayout";
import { inkMix, type SceneColors } from "../../sceneColors";
import { joinBloom } from "../SceneContext";

/** THE BEADS' LOOK — the pool and the motion (`capacity`, `pitch` and `speed` in world units and
 *  seconds, one for every pipe so trains compare directly), a 1-$DAG bead's `radius`, how much a
 *  bead grows per power of ten (`sizeLog`: radius × (1 + sizeLog × log10(denom))), the beads'
 *  `opacity`, and `frost`: how far the delegators' beads are lifted from the structural ink toward
 *  the paler end of the ground (white on dark, the page on paper). Phase 1's first values, tuned live. */
export const BEAD_LOOK: Readonly<{
  capacity: number; pitch: number; speed: number; radius: number; sizeLog: number; opacity: number; frost: number;
}> = {
  capacity: 512, pitch: 0.6, speed: 6, radius: 0.09, sizeLog: 0.35, opacity: 0.95, frost: 0.55,
};

/** A pipe's point at `t` (0..1 along its length) into `out`, in the plant's frame. */
export type BeadPath = (pipe: PipeId, t: number, out: THREE.Vector3) => void;
/** A pipe's bead colour into `out`; returns the pipe's emphasis presence (1 = full). */
export type BeadTint = (pipe: PipeId, out: THREE.Color) => number;

export class BeadPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly _mat: THREE.MeshBasicMaterial;
  private readonly _cap: number;
  private _colors: SceneColors | null = null;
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
  // The frame's inputs, read by the bound visitor.
  private _path: BeadPath | null = null;
  private _tint: BeadTint | null = null;
  private readonly _visit: (slot: number, pipe: PipeId, t: number, denom: number) => void;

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

    this._visit = (slot, pipe, t, denom) => {
      const path = this._path!, tint = this._tint!;
      path(pipe, t, this._pos);
      const presence = tint(pipe, this._col);
      const r = BEAD_LOOK.radius * (1 + BEAD_LOOK.sizeLog * Math.log10(Math.max(1, denom)));
      this._scale.setScalar(r);
      this._m.compose(this._pos, this._quat, this._scale);
      this.mesh.setMatrixAt(slot, this._m);
      if (this._colors) inkMix(this._col, presence, this._colors);
      this.mesh.setColorAt(slot, this._col);
      this._lit[slot] = 1;
      if (slot + 1 > this._hi) this._hi = slot + 1;
    };
  }

  /** Per frame: every live bead placed and tinted, every other drawn slot zero-scaled, `alpha` the
   *  view's furniture alpha. Allocation-free. */
  write(flow: BeadFlow, path: BeadPath, tint: BeadTint, alpha: number): void {
    this._path = path;
    this._tint = tint;
    this._lit.fill(0);
    this._hi = 0;
    flow.forEachLive(this._visit);
    const hi = this._hi;
    for (let s = 0; s < hi; s++) if (this._lit[s] === 0) this.mesh.setMatrixAt(s, this._zero);
    this.mesh.count = hi;
    this._mat.opacity = BEAD_LOOK.opacity * alpha;
    // Upload what is drawn now and what was drawn last frame (nothing at zero twice running).
    const up = Math.max(hi, this._drawn);
    this._drawn = hi;
    if (up === 0) return;
    const m = this.mesh.instanceMatrix, c = this.mesh.instanceColor!;
    m.clearUpdateRanges(); m.addUpdateRange(0, up * 16); m.needsUpdate = true;
    c.clearUpdateRanges(); c.addUpdateRange(0, up * 3); c.needsUpdate = true;
  }

  /** The ground the beads are painted on: presence is a multiply on dark, a lerp toward the page on
   *  paper (`inkMix`), and the blend stays normal — a bead is a solid mark on both grounds. */
  setColors(c: SceneColors): void {
    this._colors = c;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this._mat.dispose();
    this.mesh.dispose();
  }
}
