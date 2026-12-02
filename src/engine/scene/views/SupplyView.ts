// THE SUPPLY VIEW'S PLANT — the tanks, the bracket frames and the scale lines (2026-12-02, Phase 1's
// "basics": plain materials, no shaders). The design is the spec's "The plant" and "Encodings"
// (docs/superpowers/specs/2026-12-01-supply-view-design.md); every position and size is
// `domain/plantLayout.ts`'s, so this module draws a layout and decides none of it.
//
// EVERY TANK IS THE SAME SIZE AND THE LEVEL IS ITS SHARE of the ledger supply, one scale on both
// planes (`levelOf`: a share under the film's minimum is drawn at the film, and the readout states
// the real figure). Size carries the KIND instead: liquid tanks are one shell, staked tanks the
// same shell FROSTED (a fainter fill behind a denser skin — "frozen" liquidity), Locked the shell
// with a CLOSED LID. Colour stays neutral: in a plant, colour is for what moves (the ISA-101
// principle the spec maps onto the app's tokens), and nothing moves here yet.
//
// ⚠️ A TANK WITH NO READING SOURCE IS NOT ON THE STAGE. Until the holder groups are read (Task 13)
// only three tanks have one — Community (all of circulated supply), Community staked (the whole
// staked plane) and Locked — and `setLevels` is the one door: a tank absent from its map is hidden,
// unpickable and unlabelled; a tank present with `null` stands EMPTY, its shell only, while its
// reading is acquired (rule 10: never a number it does not have). A tank whose reading is a measured
// ZERO is a PLATE: its film drawn muted, so it never looks like a tank not yet read. A level moves only when a
// reading lands — it is set, never eased toward a value nobody measured.
//
// The brackets and the scale lines are drawn for every column from the start: they are the plant's
// frame, and they say where the groups will stand.
//
// EMPHASIS rides the dim vocabulary (`FOCUS_ROWS.supply`): the subject — the hovered part, else the
// committed one — keeps its presence and takes the `boost`; its bracket frame stays lit as its
// ancestor; everything else steps back by `back`. Eased at the one shared rate (`emphasisK`).
//
// ⚠️ IT NEVER WRITES ITS ROOT'S `visible` (rule 6): the Engine owns it, from
// `viewPolicy.show.supplyPlant`. A tank's own group, a fill or a pick slab is this module's to show
// or hide.

import * as THREE from "three";
import { FOCUS_ROWS, emphasisK } from "../../domain/dimModel";
import {
  FILM_MIN, bracketOf, isBracketId, layoutPlant, levelOf,
  type BracketFrame, type BracketId, type PlantId, type PlantLayout, type TankSlot, type Vec3,
} from "../../domain/plantLayout";
import { structureInk, type SceneColors } from "../../sceneColors";
import type { PickDescriptor } from "@/src/data/types";
import { FadeSet } from "../objects/FadeSet";
import type { SceneView } from "./SceneView";

/** THE PLANT'S LOOK — every level a material starts from, before the view alpha and the emphasis.
 *  Opacities unless named otherwise. `shell`/`frostShell` are a tank's skin (the frost is denser),
 *  `fill`/`frost` its contents (the frost is fainter), `edge` its outline, `lid` Locked's lid,
 *  `bracket` a bracket frame's lines, `scale` the 25%/50% lines, `emissive` the fills' own glow (the
 *  plant is lit by no view's rig, so its tone must not depend on the light), and `inset` how much
 *  of the shell's width and depth the contents fill. `plate` is the gain a MEASURED ZERO's film takes
 *  on its fill: a plate is drawn, at the film's thickness and muted, so it never reads as the empty
 *  shell of a tank still being read (rule 10). Phase 1's first values, tuned live. */
export const PLANT_LOOK: Readonly<{
  shell: number; frostShell: number; fill: number; frost: number; edge: number; lid: number;
  bracket: number; scale: number; emissive: number; inset: number; plate: number;
}> = {
  shell: 0.06, frostShell: 0.16, fill: 0.8, frost: 0.4, edge: 0.6, lid: 0.55,
  bracket: 0.35, scale: 0.2, emissive: 0.45, inset: 0.92, plate: 0.35,
};

/** Settled-enough for an eased emphasis value: below it the value snaps and `update` can skip. */
const EASE_EPS = 0.002;
/** The pick slab under a bracket: how thick it stands off the frame's floor (world units). */
const SLAB_H = 0.25;

/** One drawn unit the emphasis reaches: a tank or a bracket frame. */
interface Unit {
  /** The subject it IS (a tank's id, a frame's bracket). */
  id: PlantId;
  /** The bracket it stands in — itself for a frame and for Locked. */
  bracket: BracketId;
  /** Eased presence (1 = full, `back` = stepped back) and focus (0..1, the boost's weight). */
  presence: number; presenceT: number;
  focus: number; focusT: number;
}

interface Tank extends Unit {
  slot: TankSlot;
  group: THREE.Group;
  shell: THREE.Mesh;
  shellMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.LineBasicMaterial;
  fill: THREE.Mesh;
  fillMat: THREE.MeshStandardMaterial;
  lidMat: THREE.MeshStandardMaterial | null;
  frosted: boolean;
  shown: boolean;
  /** A measured zero: the fill stands at the film, muted by `PLANT_LOOK.plate`. */
  plate: boolean;
}

interface Frame extends Unit {
  lines: THREE.LineSegments;
  mat: THREE.LineBasicMaterial;
  slab: THREE.Mesh;
}

export class SupplyView implements SceneView {
  /** The view root. ⚠️ Its `visible` is the ENGINE's (rule 6) — never written here. */
  readonly group: THREE.Group;

  private readonly _fades = new FadeSet();
  private _colors: SceneColors;
  private _layout: PlantLayout | null = null;
  private _tanks: Tank[] = [];
  private _frames: Frame[] = [];
  /** The scale lines: their materials ride the FadeSet, built once per layout. */
  private _scale: THREE.LineSegments[] = [];
  private readonly _scaleMat: THREE.LineBasicMaterial;
  /** Geometry every tank shares (one size, `TANK_SIZE`), built per layout. */
  private _geo: THREE.BufferGeometry[] = [];
  /** The invisible material the pick slabs carry (a raycast ignores `visible`, the slab is never drawn). */
  private readonly _slabMat = new THREE.MeshBasicMaterial();
  /** What a raycast may hit: the shown tanks' shells and every bracket's slab. Mutated in place. */
  private readonly _pickables: THREE.Object3D[] = [];
  private _anchors: ReadonlyMap<PlantId, Vec3> = new Map();
  /** The last levels handed in, re-applied after a re-layout. */
  private _levels: ReadonlyMap<PlantId, number | null> = new Map();
  private _subject: PlantId | null = null;
  /** The emphasis or the alpha changed since the last material write. */
  private _dirty = true;
  private _alphaSeen = -1;

  constructor(scene: THREE.Scene, colors: SceneColors) {
    this._colors = colors;
    this.group = new THREE.Group();
    scene.add(this.group);
    this._scaleMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
    this._fades.register(this._scaleMat, PLANT_LOOK.scale);
    this.setLayout([]);
  }

  /** Build the plant from the layout (event-time: construction, a change of the fee networks). */
  setLayout(feeNets: readonly string[]): void {
    this._clear();
    const L = layoutPlant(feeNets);
    this._layout = L;

    // The one tank's geometry: a box standing on its base (the layout's y is the base centre).
    const { w, h, d } = L.tanks[0];
    const shellGeo = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0); // event-time
    const edgeGeo = new THREE.EdgesGeometry(shellGeo); // event-time
    const fillGeo = new THREE.BoxGeometry(w * PLANT_LOOK.inset, 1, d * PLANT_LOOK.inset).translate(0, 0.5, 0); // event-time
    const lidGeo = new THREE.BoxGeometry(w * 1.04, 0.2, d * 1.04).translate(0, h + 0.1, 0); // event-time
    this._geo.push(shellGeo, edgeGeo, fillGeo, lidGeo);

    for (const slot of L.tanks) {
      const frosted = slot.plane === "staked";
      const g = new THREE.Group(); // event-time
      g.position.set(slot.x, slot.y, slot.z);
      g.visible = false;
      const shellMat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }); // event-time
      const shell = new THREE.Mesh(shellGeo, shellMat); // event-time
      shell.renderOrder = 2;
      shell.userData.pick = { kind: "plant", id: slot.id } satisfies PickDescriptor;
      const edgeMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }); // event-time
      const edges = new THREE.LineSegments(edgeGeo, edgeMat); // event-time
      edges.renderOrder = 3;
      const fillMat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.8, metalness: 0 }); // event-time
      const fill = new THREE.Mesh(fillGeo, fillMat); // event-time
      fill.renderOrder = 1;
      fill.visible = false;
      g.add(fill, shell, edges);
      let lidMat: THREE.MeshStandardMaterial | null = null;
      if (slot.plane === "locked") {
        lidMat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.6, metalness: 0 }); // event-time
        const lid = new THREE.Mesh(lidGeo, lidMat); // event-time
        lid.renderOrder = 3;
        g.add(lid);
      }
      this.group.add(g);
      const bracket = isBracketId(slot.id) ? slot.id : bracketOf(slot.id);
      this._tanks.push({
        id: slot.id, bracket, slot, group: g, shell, shellMat, edgeMat, fill, fillMat, lidMat, frosted, shown: false, plate: false,
        presence: 1, presenceT: 1, focus: 0, focusT: 0,
      });
    }

    for (const f of L.brackets) this._frames.push(this._buildFrame(f));

    // The scale lines: 25% and 50% of a tank's height, across each plane behind its tanks, so a
    // level compares to its neighbours on one scale.
    for (const sl of L.scaleLines) {
      const row = L.tanks.filter((t) => t.plane === sl.plane);
      const x0 = Math.min(...row.map((t) => t.x - t.w / 2)), x1 = Math.max(...row.map((t) => t.x + t.w / 2));
      const z = Math.min(...row.map((t) => t.z - t.d / 2));
      for (const y of [sl.y25, sl.y50]) {
        const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z, x1, y, z], 3)); // event-time
        this._geo.push(geo);
        const line = new THREE.LineSegments(geo, this._scaleMat); // event-time
        this._scale.push(line);
        this.group.add(line);
      }
    }

    this._restyle();
    this.setLevels(this._levels);
    this._applySubject();
  }

  /** A bracket frame: its box as lines, and an invisible slab on its floor that picks it. */
  private _buildFrame(f: BracketFrame): Frame {
    const sx = f.max[0] - f.min[0], sy = f.max[1] - f.min[1], sz = f.max[2] - f.min[2];
    const cx = (f.min[0] + f.max[0]) / 2, cy = (f.min[1] + f.max[1]) / 2, cz = (f.min[2] + f.max[2]) / 2;
    const box = new THREE.BoxGeometry(sx, sy, sz); // event-time
    const edgeGeo = new THREE.EdgesGeometry(box); // event-time
    box.dispose();
    const slabGeo = new THREE.BoxGeometry(sx, SLAB_H, sz); // event-time
    this._geo.push(edgeGeo, slabGeo);
    const mat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }); // event-time
    const lines = new THREE.LineSegments(edgeGeo, mat); // event-time
    lines.position.set(cx, cy, cz);
    const slab = new THREE.Mesh(slabGeo, this._slabMat); // event-time
    slab.position.set(cx, f.min[1] + SLAB_H / 2, cz);
    slab.visible = false;
    slab.userData.pick = { kind: "plant", id: f.id } satisfies PickDescriptor;
    this.group.add(lines, slab);
    this._pickables.push(slab);
    return { id: f.id, bracket: f.id, lines, mat, slab, presence: 1, presenceT: 1, focus: 0, focusT: 0 };
  }

  /** The tanks' readings as shares of the ledger supply (event-time: a reading landed). A tank
   *  absent from the map is not on the stage; `null` is a tank whose reading has not landed — its
   *  shell stands empty. */
  setLevels(shares: ReadonlyMap<PlantId, number | null>): void {
    this._levels = shares;
    let changed = false;
    for (const t of this._tanks) {
      const shown = shares.has(t.id);
      if (shown !== t.shown) { t.shown = shown; t.group.visible = shown; changed = true; }
      const share = shares.get(t.id);
      // Three states: no reading (null) is the empty shell; a measured zero is a PLATE, the film
      // drawn muted; anything else is its level.
      const plate = shown && share === 0;
      if (plate !== t.plate) { t.plate = plate; this._dirty = true; }
      const level = share == null ? 0 : plate ? FILM_MIN : levelOf(share);
      t.fill.visible = shown && level > 0;
      t.fill.scale.y = Math.max(level, 1e-4) * t.slot.h;
    }
    // A tank newly shown has never had its materials written: the next `update` writes them.
    if (changed) this._dirty = true;
    if (!changed && this._anchors.size) return;
    // The shown set moved: the pick list and the label anchors follow it.
    this._pickables.length = 0;
    for (const t of this._tanks) if (t.shown) this._pickables.push(t.shell);
    for (const f of this._frames) this._pickables.push(f.slab);
    this._anchors = this._labelAnchors();
  }

  /** Where each label stands: a shown tank's readout over its top, a bracket's name at its foot
   *  (front edge, floor). The deck's two frames are one subject with one name, centred between
   *  them. A fresh map only when the shown set changes — the projector compares by reference. */
  labelAnchors(): ReadonlyMap<PlantId, Vec3> {
    return this._anchors;
  }

  private _labelAnchors(): Map<PlantId, Vec3> {
    const out = new Map<PlantId, Vec3>();
    const L = this._layout;
    if (!L) return out;
    for (const t of this._tanks) if (t.shown) {
      const a = L.anchors.get(t.id);
      if (a) out.set(t.id, a);
    }
    const feet = new Map<BracketId, { x0: number; x1: number; y: number; z: number }>();
    for (const f of L.brackets) {
      const cur = feet.get(f.id);
      if (!cur) feet.set(f.id, { x0: f.min[0], x1: f.max[0], y: f.min[1], z: f.max[2] });
      else { cur.x0 = Math.min(cur.x0, f.min[0]); cur.x1 = Math.max(cur.x1, f.max[0]); cur.y = Math.min(cur.y, f.min[1]); cur.z = Math.max(cur.z, f.max[2]); }
    }
    for (const [id, f] of feet) out.set(id, [(f.x0 + f.x1) / 2, f.y, f.z]);
    return out;
  }

  /** What the pointer may land on: the shown tanks and the brackets' floors. A stable array. */
  pickables(): THREE.Object3D[] {
    return this._pickables;
  }

  /** The committed part (else bracket), the hovered one, and the network in view. Event-time.
   *  `filterNet` is accepted and unused until the fee lines are drawn (Task 10): a network has no
   *  part of the plant of its own before then. */
  setEmphasis(sel: PlantId | null, hover: PlantId | null, filterNet: string | null): void {
    void filterNet;
    const subject = hover ?? sel;
    if (subject === this._subject) return;
    this._subject = subject;
    this._applySubject();
  }

  /** Resolve each unit's emphasis target from the subject (the hover previews at full strength):
   *  a bracket subject lights its whole column; a part lights itself and its bracket's frame. */
  private _applySubject(): void {
    const s = this._subject;
    const back = FOCUS_ROWS.supply.back;
    const sBracket = s == null ? null : isBracketId(s) ? s : bracketOf(s);
    for (const t of this._tanks) {
      const lit = s == null || (isBracketId(s) ? t.bracket === s : t.id === s);
      t.presenceT = lit ? 1 : back;
      t.focusT = s != null && t.id === s ? 1 : 0;
    }
    for (const f of this._frames) {
      f.presenceT = s == null || f.bracket === sBracket ? 1 : back;
      f.focusT = s != null && f.id === s ? 1 : 0;
    }
    this._dirty = true;
  }

  /** The transition's furniture alpha. */
  setViewAlpha(a: number): void {
    this._fades.apply(a);
    if (a !== this._alphaSeen) { this._alphaSeen = a; this._dirty = true; }
  }

  /** Per frame while the plant is on screen: ease the emphasis and write the materials. Returns
   *  before writing anything while the alpha and every unit hold still. Allocation-free (rule 5). */
  update(dt: number): void {
    const k = emphasisK(dt);
    let moving = false;
    for (const t of this._tanks) moving = this._ease(t, k) || moving;
    for (const f of this._frames) moving = this._ease(f, k) || moving;
    if (!moving && !this._dirty) return;
    this._dirty = false;
    const a = this._fades.alpha;
    const boost = FOCUS_ROWS.supply.boost;
    for (const t of this._tanks) {
      if (!t.shown) continue;
      const p = t.presence * a;
      const lift = t.presence + boost * t.focus;
      t.shellMat.opacity = (t.frosted ? PLANT_LOOK.frostShell : PLANT_LOOK.shell) * p;
      t.edgeMat.opacity = Math.min(1, PLANT_LOOK.edge * lift) * a;
      const plate = t.plate ? PLANT_LOOK.plate : 1;
      t.fillMat.opacity = (t.frosted ? PLANT_LOOK.frost : PLANT_LOOK.fill) * p * plate;
      t.fillMat.emissiveIntensity = PLANT_LOOK.emissive * lift * plate;
      if (t.lidMat) t.lidMat.opacity = PLANT_LOOK.lid * p;
    }
    for (const f of this._frames) f.mat.opacity = Math.min(1, PLANT_LOOK.bracket * (f.presence + boost * f.focus)) * a;
  }

  /** One unit's eased step toward its targets; true while it is still moving. */
  private _ease(u: Unit, k: number): boolean {
    let moving = false;
    if (u.presence !== u.presenceT) {
      u.presence += (u.presenceT - u.presence) * k;
      if (Math.abs(u.presenceT - u.presence) < EASE_EPS) u.presence = u.presenceT;
      moving = true;
    }
    if (u.focus !== u.focusT) {
      u.focus += (u.focusT - u.focus) * k;
      if (Math.abs(u.focusT - u.focus) < EASE_EPS) u.focus = u.focusT;
      moving = true;
    }
    return moving;
  }

  /** The theme flip. */
  setColors(c: SceneColors): void {
    this._colors = c;
    this._restyle();
  }

  /** Every material's colour for the ground it is on (event-time: construction, a theme flip, a
   *  re-layout). Lines are the structure ink (what hyper's hoops are made of); the contents are
   *  the muted ink, neutral, glowing a little by themselves. */
  private _restyle(): void {
    const ink = structureInk(this._colors);
    const body = this._colors.muted;
    this._scaleMat.color.setHex(ink);
    for (const t of this._tanks) {
      t.shellMat.color.setHex(ink);
      t.edgeMat.color.setHex(ink);
      t.fillMat.color.setHex(body);
      t.fillMat.emissive.setHex(body);
      if (t.lidMat) t.lidMat.color.setHex(ink);
    }
    for (const f of this._frames) f.mat.color.setHex(ink);
    this._dirty = true;
  }

  /** Tear the plant down to an empty root (a re-layout, and dispose). */
  private _clear(): void {
    for (const t of this._tanks) {
      t.shellMat.dispose(); t.edgeMat.dispose(); t.fillMat.dispose(); t.lidMat?.dispose();
      t.group.removeFromParent();
    }
    for (const f of this._frames) {
      f.mat.dispose();
      f.lines.removeFromParent();
      f.slab.removeFromParent();
    }
    for (const l of this._scale) l.removeFromParent();
    for (const g of this._geo) g.dispose();
    this._tanks = [];
    this._frames = [];
    this._scale = [];
    this._geo = [];
    this._pickables.length = 0;
    this._anchors = new Map();
  }

  dispose(): void {
    this._clear();
    this._scaleMat.dispose();
    this._slabMat.dispose();
    this.group.removeFromParent();
  }
}
