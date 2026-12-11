import * as THREE from "three";
import type { LabelId, Vec3 } from "./domain/plantLayout";

// THE SUPPLY PLANT'S READOUTS, PLACED PER FRAME — `TrendStackSync`'s and `CalloutSync`'s sibling,
// and the third instance of the one mechanism (2026-12-02). React renders one DOM label per tank
// and per bracket foot (`components/PlantLabels.tsx`) and owns everything inside it; this projects
// each label's world anchor through the camera and writes ONE `translate3d` onto it. So a label
// following the camera never triggers a React render, and its text is real DOM type, crisp at
// any size.
//
// ⚠️ THE ENGINE LAYER STAYS THE ONE STORE BRIDGE (rule 1). This module imports no store: the
// Engine hands in plain values — the camera, the canvas box, the anchors `SupplyView` derived from
// the layout, and the elements it resolved.
//
// ⚠️ AND IT NEVER QUERIES THE DOM. Element resolution is the Engine's (event-time, cached), so this
// module runs in a node test with no `document`: an element is an object with a `style`.
//
// ⚠️ RULE 5 governs `write`: the scratch vector and the camera snapshot are bound once.
//
// THE IDLE SKIP: the plant stands still and the camera parks between gestures, so the steady state
// is "nothing to say". With the camera's matrices, the canvas box, the anchor set and the element
// set all unchanged since the last write, `write` returns before touching a single style. The two
// maps are compared BY REFERENCE: their owners replace them only when their content changes.

/** One label element, as narrowly as this module needs it. Satisfied by a real `HTMLElement`. */
export interface PlantLabelEl {
  style: { transform: string; visibility: string };
}

/** The canvas's box in page px — the box the renderer draws into, so a projected point lands where
 *  the scene drew it. */
export interface PlantLabelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export class PlantLabelSync {
  // ---- scratch, bound ONCE (rule 5) ----------------------------------------------------------
  private readonly _v = new THREE.Vector3();
  /** The camera's world + projection matrices as of the last write, Float32 and compared through
   *  `Math.fround` (TrendStackSync's reason: a float64 copy-and-compare differs forever). */
  private readonly _cam = new Float32Array(32);
  private _primed = false;

  // ---- last-written inputs, for the idle skip --------------------------------------------------
  private _left = NaN;
  private _top = NaN;
  private _width = NaN;
  private _height = NaN;
  private _anchors: ReadonlyMap<LabelId, Vec3> | null = null;
  private _els: ReadonlyMap<LabelId, PlantLabelEl> | null = null;

  /** Place every label over its anchor. A label with no anchor, or whose anchor is behind the
   *  camera, is hidden rather than placed. Per-frame; writes nothing while its inputs hold still. */
  write(
    camera: THREE.Camera,
    rect: PlantLabelRect,
    anchors: ReadonlyMap<LabelId, Vec3>,
    els: ReadonlyMap<LabelId, PlantLabelEl>,
  ): void {
    const moved = this._syncCamera(camera);
    if (
      !moved && this._primed &&
      rect.left === this._left && rect.top === this._top &&
      rect.width === this._width && rect.height === this._height &&
      anchors === this._anchors && els === this._els
    ) return;
    this._primed = true;
    this._left = rect.left; this._top = rect.top; this._width = rect.width; this._height = rect.height;
    this._anchors = anchors;
    this._els = els;

    const v = this._v;
    for (const [id, el] of els) {
      const a = anchors.get(id);
      if (!a) { el.style.visibility = "hidden"; continue; }
      v.set(a[0], a[1], a[2]).project(camera);
      // Outside the clip depth range is behind the camera (or past the far plane): no place to be.
      if (v.z < -1 || v.z > 1) { el.style.visibility = "hidden"; continue; }
      const x = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const y = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.style.visibility = "visible";
    }
  }

  /** Has the camera moved since the last write? Updates the snapshot as it compares (named `_sync…`
   *  so the frame-allocation scan reaches it: it runs inside `write`). */
  private _syncCamera(camera: THREE.Camera): boolean {
    const c = this._cam;
    const mw = camera.matrixWorld.elements;
    const pm = camera.projectionMatrix.elements;
    let moved = false;
    for (let i = 0; i < 16; i++) {
      const a = Math.fround(mw[i]!);
      if (c[i] !== a) { c[i] = a; moved = true; }
      const b = Math.fround(pm[i]!);
      if (c[16 + i] !== b) { c[16 + i] = b; moved = true; }
    }
    return moved;
  }
}
