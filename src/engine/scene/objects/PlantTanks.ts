import * as THREE from "three";
import { sloshOmega } from "../../domain/plantSlosh";
import type { PlantUnit } from "../../domain/plantEmphasis";
import { bracketOf, isBracketId, tailOf, tankBase, TANK_BASE, type PlantId, type PlantLayout, type TankSlot } from "../../domain/plantLayout";
import type { SceneColors } from "../../sceneColors";
import type { PickDescriptor } from "@/src/data/types";
import { LIQUID_TANKS, type LiquidTank } from "@/src/data/supplyFacts";
import { PORT } from "./PlantPorts";
import { PLANT_LOOK, type PlantGround } from "./plantLook";
import { sloshes, vesselGlass, type GlassMaterial } from "./plantGlass";

// THE PLANT'S VESSELS (split out of `views/SupplyView.ts`, beside `PlantPipes` and `PlantPorts`): every
// tank's meshes and materials, built per layout, coloured per ground (`restyle`) and written per frame
// (`write`). The view keeps what a tank MEANS — its level, its reading, its place in the entry, its
// emphasis target, its words — and hands this the frame's numbers. The rules are
// `src/engine/scene/CLAUDE.md`'s "Supply — the plant", "The look".

/** The vessels' round segments. */
const ROUND_SEG = 64;

/** A staked tank's holder-group index (the pulse timers'), -1 for every other tank. */
export const groupIndex = (id: string): number => LIQUID_TANKS.indexOf(tailOf(id) as LiquidTank);

/** One vessel: its slot, its meshes and materials, and the state the view eases on it. Its `presence`/
 *  `focus` come from `PlantUnit`, so the emphasis treats a tank exactly as it treats a pipe or a port. */
export interface Tank extends PlantUnit {
  slot: TankSlot;
  group: THREE.Group;
  shell: THREE.Mesh;
  shellMat: GlassMaterial;
  /** The surface disc on the contents, and the base and rim band. */
  capMat: THREE.MeshBasicMaterial;
  trimMat: THREE.MeshStandardMaterial;
  /** The contents' Fresnel skin (a child of the fill, so the level places it). */
  rindMat: GlassMaterial;
  /** The slosh's uniform (shared by the fill, its surface and its rind), null on a frozen tank; the
   *  surface's slope and its speed along x and z; this tank's own frequency. */
  slosh: { value: THREE.Vector2 } | null;
  tx: number; tz: number; vx: number; vz: number; omega: number;
  edgeMat: THREE.LineBasicMaterial;
  fill: THREE.Mesh;
  fillMat: THREE.MeshStandardMaterial;
  /** Its contents are FROZEN: a staked tank's stake, pale, under a clear coat, wearing a rind; it does
   *  not slosh. */
  frosted: boolean;
  shown: boolean;
  /** A measured zero: the fill stands at the film, muted by `PLANT_LOOK.plate`. */
  plate: boolean;
  /** Its panel (`makePanel`, its share, words from `setReadings`) and a staked tank's lock
   *  (`PlantLayout.locks`), both shown while it stands; null where the layout hangs none. */
  panel: THREE.Mesh | null;
  lock: THREE.Mesh | null;
  /** A staked tank's holder-group index (the pulse timers'), -1 for every other tank. */
  gi: number;
  /** A staked tank's unbonding compartment (null on every other tank), and its share of the fill. */
  unb: THREE.Mesh | null;
  unbMat: THREE.MeshStandardMaterial | null;
  unbFrac: number;
  /** Seconds left of an entering bead's light (`rideEnd`), counted down from `PORT.flashS`. */
  arrive: number;
  /** THE ENTRY: this tank's start into each step (seconds, `entryStarts`), its vessel's presence as it
   *  falls into place (0..1, 1 at rest), how far its contents have grown up from the vessel's bottom
   *  toward their level (0..1, 1 at rest) and their presence (0..1). */
  entryStart: number; land: number; grow: number; entry: number;
  /** Seconds into the entry when this tank came on the stage (0 when it stood from the start): a tank a
   *  reading puts on the stage mid-entry falls in from then. */
  onAt: number;
}

/** The per-frame colours a vessel turns between: the plant's ink, the accent, the ground's pale end. */
export interface VesselInks { ink: THREE.Color; accent: THREE.Color; pale: THREE.Color }

export class PlantTanks {
  tanks: Tank[] = [];
  /** Each tank by its id, for the bead that enters it. */
  readonly by = new Map<PlantId, Tank>();
  /** Geometry every tank shares (one size, `TANK_SIZE`), built per layout. */
  private _geo: THREE.BufferGeometry[] = [];

  constructor(private readonly _keyDir: THREE.Vector3, private readonly _env: THREE.Texture) {}

  /** Build every vessel of the layout under `parent`, hidden until a level puts it on the stage. `starts`
   *  is each tank's start into the entry (`entryStarts`). */
  build(L: PlantLayout, starts: ReadonlyMap<PlantId, number>, parent: THREE.Object3D): void {
    // The one vessel's geometry: a round wall standing on its base (the layout's y is the base
    // centre; `w` is the diameter), its two rim circles as hairlines, the contents a unit-high
    // cylinder scaled to the level with a surface disc at its top, a base, a rim band.
    const { w, h } = L.tanks[0];
    const r = w / 2, ri = r * PLANT_LOOK.inset;
    const shellGeo = new THREE.CylinderGeometry(r, r, h, ROUND_SEG, 1, true).translate(0, h / 2, 0); // event-time
    const edgeGeo = new THREE.EdgesGeometry(shellGeo, 30); // event-time
    const fillGeo = new THREE.CylinderGeometry(ri, ri, 1, ROUND_SEG).translate(0, 0.5, 0); // event-time
    const rindGeo = new THREE.CylinderGeometry(ri * 1.004, ri * 1.004, 1, ROUND_SEG, 1, true).translate(0, 0.5, 0); // event-time
    const capGeo = new THREE.CircleGeometry(ri, ROUND_SEG).rotateX(-Math.PI / 2).translate(0, 1, 0); // event-time
    const baseGeo = new THREE.CylinderGeometry(r * TANK_BASE.over, r * TANK_BASE.over, TANK_BASE.h, ROUND_SEG).translate(0, -TANK_BASE.h / 2, 0); // event-time
    // The stack's tanks stand on a flat SLAB, square in plan, the dish's reach to a side (`tankBase`).
    const slabGeo = new THREE.BoxGeometry(w * TANK_BASE.over, TANK_BASE.h, w * TANK_BASE.over).translate(0, -TANK_BASE.h / 2, 0); // event-time
    const bandGeo = new THREE.CylinderGeometry(r * TANK_BASE.band, r * TANK_BASE.band, 0.16, ROUND_SEG, 1, true).translate(0, h - 0.08, 0); // event-time
    this._geo.push(shellGeo, edgeGeo, fillGeo, rindGeo, capGeo, baseGeo, slabGeo, bandGeo);

    for (const slot of L.tanks) {
      // A staked tank holds frozen $DAG and has an unbonding compartment.
      const frosted = slot.plane !== "liquid";
      const g = new THREE.Group(); // event-time
      g.position.set(slot.x, slot.y, slot.z);
      g.visible = false;
      const shellMat = vesselGlass(this._keyDir, false);
      const shell = new THREE.Mesh(shellGeo, shellMat); // event-time
      shell.renderOrder = 2;
      shell.userData.pick = { kind: "plant", id: slot.id, ...(slot.plane === "staked" ? { side: "staked" as const } : {}) } satisfies PickDescriptor;
      const edgeMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }); // event-time
      const edges = new THREE.LineSegments(edgeGeo, edgeMat); // event-time
      edges.renderOrder = 3;
      const fillMat = new THREE.MeshPhysicalMaterial({ // event-time
        transparent: true, depthWrite: false, metalness: 0, envMap: this._env,
        roughness: frosted ? PLANT_LOOK.roughFrozen : PLANT_LOOK.rough, clearcoat: frosted ? PLANT_LOOK.coat : 0, clearcoatRoughness: 0.12,
      });
      const fill = new THREE.Mesh(fillGeo, fillMat); // event-time
      fill.renderOrder = 1;
      fill.visible = false;
      // The surface rides the contents (a child of the unit fill, so the level's scale places it).
      const capMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); // event-time
      const cap = new THREE.Mesh(capGeo, capMat); // event-time
      cap.renderOrder = 2;
      const rindMat = vesselGlass(this._keyDir, false);
      const rind = new THREE.Mesh(rindGeo, rindMat); // event-time
      rind.renderOrder = 2;
      fill.add(cap, rind);
      const slosh = frosted ? null : rindMat.uniforms.uSlosh;
      if (slosh) { sloshes(fillMat, slosh); sloshes(capMat, slosh); }
      const trimMat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, envMap: this._env, metalness: PLANT_LOOK.metal, roughness: PLANT_LOOK.trimRough }); // event-time
      const base = new THREE.Mesh(tankBase(slot.id) === "slab" ? slabGeo : baseGeo, trimMat), band = new THREE.Mesh(bandGeo, trimMat); // event-time
      // THE DISH PAINTS FIRST (user, 2026-12-10: hovered, "the bottom dish is too much to the front"): nothing
      // here writes depth, so paint order is depth, and a dish painted after the fill and the glass laid its
      // top face over the liquid's bottom — a plate in front of the tank once the focus lit its trim. Under
      // them the liquid stands on it and the glass closes over it, which is what a dish is.
      base.renderOrder = 0;
      band.renderOrder = 3;
      g.add(fill, shell, edges, base, band);
      let unb: THREE.Mesh | null = null, unbMat: THREE.MeshStandardMaterial | null = null;
      if (slot.plane === "staked") {
        unbMat = new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, metalness: 0, envMap: this._env, roughness: PLANT_LOOK.rough, clearcoat: PLANT_LOOK.coat * 0.5, clearcoatRoughness: 0.12 }); // event-time
        unb = new THREE.Mesh(fillGeo, unbMat); // event-time
        unb.renderOrder = 1;
        unb.visible = false;
        g.add(unb);
      }
      parent.add(g);
      const bracket = isBracketId(slot.id) ? slot.id : bracketOf(slot.id);
      const tank: Tank = {
        id: slot.id, bracket, slot, group: g, shell, shellMat, edgeMat, fill, fillMat, capMat, trimMat, rindMat, frosted, shown: false, plate: false, panel: null, lock: null,
        gi: slot.plane === "staked" ? groupIndex(slot.id) : -1, unb, unbMat, unbFrac: 0,
        slosh, tx: 0, tz: 0, vx: 0, vz: 0, omega: sloshOmega(this.tanks.length),
        presence: 1, presenceT: 1, focus: 0, focusT: 0, arrive: 0,
        entryStart: starts.get(slot.id) ?? 0, land: 1, grow: 1, entry: 1, onAt: 0,
      };
      this.tanks.push(tank);
      this.by.set(slot.id, tank);
    }
  }

  /** Every vessel's colour for the ground (event-time: a theme flip, a re-layout). The glass and its
   *  lines are the plant's ink; the contents the accent — liquid as it is, the stake frozen toward the
   *  pale end of the ground (white on dark, the page on paper), its unbonding band part-way back. */
  restyle(colors: SceneColors, ink: number, pale: THREE.Color, G: Readonly<PlantGround>, light: boolean): void {
    // On dark the contents keep only `diffuse` of the lit colour (the rig would wash the level to
    // white); on paper they are ink and keep it all.
    const lit = light ? 1 : PLANT_LOOK.diffuse;
    for (const t of this.tanks) {
      // The glass is the structure ink; its glint is the pale end of either ground, so on paper it
      // shows only over what the vessel holds.
      t.shellMat.uniforms.uColor.value.setHex(ink);
      t.shellMat.uniforms.uHi.value.copy(pale);
      t.shellMat.uniforms.uSpec.value = G.glint;
      // The rind: white edges on dark, deeper accent edges on paper (thick ice is bluer at its rim).
      t.rindMat.uniforms.uColor.value.setHex(light ? colors.core : colors.fg);
      if (light) t.rindMat.uniforms.uColor.value.lerp(pale, 0.6);
      t.rindMat.uniforms.uHi.value.copy(pale);
      t.rindMat.uniforms.uRim.value = t.frosted ? PLANT_LOOK.rindFrozen : 0;
      t.rindMat.uniforms.uPow.value = PLANT_LOOK.rindPow;
      t.rindMat.uniforms.uSpec.value = G.glint * (t.frosted ? 1 : 0.5);
      t.fillMat.envMapIntensity = G.env;
      t.trimMat.envMapIntensity = G.env;
      if (t.unbMat) t.unbMat.envMapIntensity = G.env;
      t.shellMat.uniforms.uBody.value = G.glassBody;
      t.shellMat.uniforms.uRim.value = G.glassRim;
      t.edgeMat.color.setHex(ink);
      t.trimMat.color.setHex(ink).lerp(pale, 0.45);
      const tone = _tone.setHex(colors.core);
      if (t.frosted) tone.lerp(pale, G.frozen);
      t.fillMat.emissive.copy(tone);
      t.fillMat.color.copy(tone).multiplyScalar(lit);
      // A frozen surface lifts as on dark: on paper only the liquid's keeps the accent (`capLiftPaper`).
      t.capMat.color.copy(tone).lerp(pale, t.frosted ? PLANT_LOOK.capLift : G.capLift);
      if (t.unbMat) {
        tone.lerp(_core.setHex(colors.core), PLANT_LOOK.thaw);
        t.unbMat.emissive.copy(tone);
        t.unbMat.color.copy(tone).multiplyScalar(lit);
      }
    }
  }

  /** The frame's write of every standing vessel (rule 5): its glass, lines and trim on the furniture's
   *  alpha `a` × its landing, taking the focus and an entering bead's light; its contents on the entry's
   *  beat, at rest. `tankPulse` / `unbPulse` are each holder group's seconds left of a delegation's and a
   *  withdrawal's pulse. */
  write(a: number, G: Readonly<PlantGround>, c: VesselInks, tankPulse: Float32Array, unbPulse: Float32Array): void {
    const pulseS = PLANT_LOOK.pulseS, pulseK = PLANT_LOOK.pulse;
    for (const t of this.tanks) {
      if (!t.shown) continue;
      const p = t.presence * a * t.land;
      // The vessel takes the focus; its contents keep their resting light (`ring`, `shine`).
      const lift = t.presence;
      // An entering bead's light: the vessel's rim, outline and glass, never its contents.
      const arrive = PLANT_LOOK.arrive * (t.arrive / PORT.flashS) * t.presence;
      const ring = t.presence + G.ring * t.focus + arrive;
      // The vessel turns from the plant's ink to the accent as it takes the focus or a bead.
      const hot = Math.min(1, t.focus + arrive / PLANT_LOOK.arrive);
      t.shellMat.uniforms.uColor.value.copy(c.ink).lerp(c.accent, hot);
      t.edgeMat.color.copy(c.ink).lerp(c.accent, hot);
      t.trimMat.color.copy(c.ink).lerp(c.accent, hot).lerp(c.pale, 0.45);
      t.shellMat.uniforms.uOp.value = p;
      t.shellMat.uniforms.uRim.value = G.glassRim * (1 + G.shine * t.focus + arrive);
      t.trimMat.opacity = Math.min(1, PLANT_LOOK.trim * ring) * a * t.land;
      // A delegation pulses the outline; a withdrawal with no compartment standing pulses it too.
      const unbP = t.gi >= 0 ? unbPulse[t.gi] / pulseS : 0;
      const edgePulse = t.gi >= 0 ? Math.max(tankPulse[t.gi] / pulseS, t.unb?.visible ? 0 : unbP) : 0;
      t.edgeMat.opacity = Math.min(1, PLANT_LOOK.edge * ring * (1 + pulseK * edgePulse)) * a * t.land;
      // The contents arrive on the beat (`entry`), inside a vessel that has landed.
      const pc = t.presence * a * t.entry;
      if (t.unbMat) {
        t.unbMat.opacity = Math.min(1, PLANT_LOOK.unbonding * G.body * pc * (1 + pulseK * unbP));
        t.unbMat.emissiveIntensity = PLANT_LOOK.emissive * lift * (1 + pulseK * unbP);
      }
      const plate = t.plate ? PLANT_LOOK.plate : 1;
      t.fillMat.opacity = Math.min(1, (t.frosted ? PLANT_LOOK.frost : PLANT_LOOK.fill) * G.body) * pc * plate;
      t.capMat.opacity = G.cap * pc * plate;
      t.rindMat.uniforms.uOp.value = pc * plate;
      t.fillMat.emissiveIntensity = PLANT_LOOK.emissive * lift * plate;
    }
  }

  /** Tear every vessel down (a re-layout, and dispose). */
  clear(): void {
    for (const t of this.tanks) {
      t.shellMat.dispose(); t.edgeMat.dispose(); t.fillMat.dispose(); t.capMat.dispose(); t.trimMat.dispose(); t.rindMat.dispose(); t.unbMat?.dispose();
      t.group.removeFromParent();
    }
    for (const g of this._geo) g.dispose();
    this.tanks = [];
    this.by.clear();
    this._geo = [];
  }
}

const _tone = new THREE.Color();
const _core = new THREE.Color();
