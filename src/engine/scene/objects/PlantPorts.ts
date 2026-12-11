// THE SUPPLY PLANT'S TWO CIRCLES, ISSUED AND REMOVED (user, 2026-12-04, option B: the words on the pointed
// plates were "hard to read" and the two ends "need attention"). A round glass port at each end of the deck,
// facing the front, touching its pipe: a film of glass, a dim rim and a hub, both picking the deck. ISSUED's
// rim FILLS clockwise from the top as the epoch runs out (`setEpochClock`; the mint is paid once an epoch) and
// stands empty unmeasured; REMOVED's rim LIGHTS when a fee lands (`feeLanded`, `arrive`; fees have no
// schedule). Their names and clocks are signs over them, at `plantFit.portWords`'s heights. The protocol has
// no burn operation, so nothing here is a flame.
//
// The circles are emphasis units (`plantEmphasis.EmphasisPort`): the view resolves their targets and eases
// them with the rest of the plant; `update` runs their own clocks per frame and `write` their materials.
import * as THREE from "three";
import { IO_PORT, type PlantLayout } from "../../domain/plantLayout";
import { PORT_WORDS, portWords } from "../../domain/plantFit";
import type { EmphasisPort } from "../../domain/plantEmphasis";
import type { PickDescriptor } from "@/src/data/types";
import type { SceneColors } from "../../sceneColors";
import { epochProgress, type EpochClock } from "@/src/data/supplyStaking";
import { ageWords } from "@/src/util/relativeAge";
import { joinBloom } from "../SceneContext";
import { PLANT_LOOK } from "./plantLook";
import { makeLiveSign, makeSign, setSignText } from "./PlantSign";

// THE EPOCH'S FILL READS (user, 2026-12-06: "the filling of the mint circle based on epoch is hard
// to see, needs a bit more design / contrast"): Mint's lit rim is wider than the track it runs over
// (`arcT`), the face fills behind it as a sector (`pie`), and a bright head (`headR`)
// marks where the epoch stands now, the one part that glows; the track steps back (`track`) so the two read apart.
// Fees answers the same way (user, same day: "same outer ring width and color … good contrast like
// you fixed for the mint"): a landing fee lights the same wide rim whole in its network's colour,
// over the same faint face.
/** THE PORTS' LOOK: the rim's width `t` (world), the lit rim's `arcT`, its segments, the dim rim's
 *  opacity `track`, the lit rim's `arc`, the face's sector `pie`, the epoch head's radius `headR`, the
 *  hub's radius, how long a fee's light holds before it cuts out (`flashS`; a tank's entering-bead light
 *  fades over the same) and how far along its ride a bead has ARRIVED (`arriveT`). Where the names and
 *  clocks stand over the ports is layout data (`plantFit.PORT_WORDS`, `portWords`). */
export const PORT: Readonly<{ t: number; arcT: number; seg: number; track: number; arc: number; pie: number; headR: number; hub: number; flashS: number; arriveT: number }> =
  { t: 0.2, arcT: 0.34, seg: 64, track: 0.18, arc: 1, pie: 0.14, headR: 0.2, hub: 0.24, flashS: 1.4, arriveT: 0.97 };

/** A circle, picking the deck: its glass disc (`mesh`), the dim rim and hub (`rimMat`) and the lit rim over
 *  it (`arc`) — Issued's the epoch's fill, Removed's a fee's flash; Issued's alone, the face's filled sector
 *  and the bright head at the fill's leading edge. */
export interface Port extends EmphasisPort {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  rimMat: THREE.MeshBasicMaterial;
  arc: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
  pie: THREE.Mesh | null;
  pieMat: THREE.MeshBasicMaterial | null;
  head: THREE.Mesh | null;
}

export class PlantPorts {
  /** The two circles (Issued, then Removed, in the layout's order), as emphasis units. */
  units: Port[] = [];
  private _geo: THREE.BufferGeometry[] = [];
  private _clock: EpochClock | null = null;
  /** Seconds left of Removed's light. */
  private _flash = 0;
  /** THE CLOCKS, signs in the scene: the epoch's number at Issued, and at Removed how long ago a fee last
   *  ARRIVED. THE FEES CLOCK RESETS WHEN A FEE'S BEAD ENTERS THE PORT (user, 2026-12-06: "should go to
   *  0", chosen over the fee's on-chain age, which is ~15 s older because a fee is replayed once its
   *  snapshot is read): until a bead has arrived it states the last fee's paid time (`setFeeAt`; unread,
   *  no words — rule 10), from the first arrival on, the arrivals alone (`_feeArrived`), so a read
   *  landing ahead of its bead never moves the words. `_ageS` is the whole seconds the sign states. */
  private _epochSign: THREE.Mesh | null = null;
  private _ageSign: THREE.Mesh | null = null;
  private _feeAt: number | null = null;
  private _feeArrived = false;
  private _ageS = -1;
  /** Whose fee Removed's light is showing: the fee line of the last bead that reached it, null when no
   *  bead ran (reduced motion) — then the accent. Its colour is read per frame (`_flashCol`), so a theme
   *  flip mid-flash re-tints it with the line's hue or the accent of the new ground. */
  private _flashBy: { hue: number } | null = null;
  private readonly _flashCol = new THREE.Color();
  /** The colour of the fee line that is the subject (`write`'s `line`), per frame. */
  private readonly _lineCol = new THREE.Color();
  /** Issued's fill as last drawn, in segments. */
  private _arcSegs = -1;

  /** A layout's two circles (event-time), in `group`; their names and clocks are signs pushed onto `signs`
   *  (the view fades, retints and disposes its signs as one). */
  build(L: PlantLayout, group: THREE.Group, colors: SceneColors, signs: THREE.Mesh[]): void {
    const r = IO_PORT.r;
    const disc = new THREE.CircleGeometry(r, PORT.seg), hub = new THREE.CircleGeometry(PORT.hub, 24); // event-time
    const ring = new THREE.RingGeometry(r - PORT.t, r, PORT.seg, 1); // event-time
    // The lit rim is the same width on both ports (Fees lights it whole when a fee lands); Mint's
    // copy draws only the epoch's fill, with the face's sector inside it and the head at its edge.
    const wideRing = new THREE.RingGeometry(r - PORT.arcT, r + 0.03, PORT.seg, 1); // event-time
    const fillRing = wideRing.clone(); // event-time
    const sector = new THREE.CircleGeometry(r - PORT.arcT, PORT.seg); // event-time
    const headGeo = new THREE.CircleGeometry(PORT.headR, 20); // event-time
    fillRing.setDrawRange(0, 0);
    sector.setDrawRange(0, 0);
    this._geo.push(disc, hub, ring, wideRing, fillRing, sector, headGeo);
    for (const t of L.terminals) {
      const out = t.id === "io.out";
      const basic = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); // event-time
      const mat = basic(), rimMat = basic(), arcMat = basic();
      const mesh = new THREE.Mesh(disc, mat); // event-time
      mesh.position.set(t.at[0], t.at[1], t.at[2]);
      mesh.renderOrder = 3;
      mesh.userData.pick = { kind: "plant", id: "deck", side: out ? "out" : "in" } satisfies PickDescriptor;
      const track = new THREE.Mesh(ring, rimMat), dot = new THREE.Mesh(hub, rimMat); // event-time
      // The lit rim has its own geometry (its draw range is the epoch's fill), turned to start at
      // the top and run clockwise.
      const arc = new THREE.Mesh(out ? wideRing : fillRing, arcMat); // event-time
      arc.rotation.set(0, Math.PI, Math.PI / 2);
      track.renderOrder = dot.renderOrder = 4;
      arc.renderOrder = 5;
      mesh.add(track, dot, arc);
      let pie: THREE.Mesh | null = null, pieMat: THREE.MeshBasicMaterial | null = null, head: THREE.Mesh | null = null;
      if (!out) {
        pieMat = basic();
        pie = new THREE.Mesh(sector, pieMat); // event-time
        pie.rotation.copy(arc.rotation);
        pie.renderOrder = 4;
        head = new THREE.Mesh(headGeo, arcMat); // event-time
        head.position.z = 0.01;
        head.renderOrder = 6;
        head.visible = false;
        arc.add(head);
        mesh.add(pie);
        joinBloom(head);
      }
      group.add(mesh);
      this.units.push({ id: "deck", bracket: "deck", mesh, mat, rimMat, arc, arcMat, pie, pieMat, head, out, presence: 1, presenceT: 1, focus: 0, focusT: 0 });
      // What the deck SHOWS is $DAG entering and leaving the supply; the mint and the fees are what move it
      // (user, 2026-12-06, option A: "Issued" / "Removed"; the mechanism's words left the scene later that day).
      // Centred over its circle (user, 2026-12-06: "should be centered above the circle").
      const words = portWords(t.at, L.arrangement);
      const sign = makeSign(colors, out ? "Removed" : "Issued", t.at[0], words.nameY, t.at[2], PORT_WORDS.signH, "center");
      signs.push(sign);
      group.add(sign);
      // Its clock, where the layout stands its label.
      const at = L.labels.get(t.id);
      if (at) {
        // The clock alone ("epoch N", "N seconds ago"): the mechanism's words ("by the mint" / "as
        // fees") left the scene (user, 2026-12-06: "we'll mention those details elsewhere"). OVER its
        // name, centred, on both plants: nothing but the name stands above a circle. On a phone at the
        // name's own size (`clockHTall`; user, 2026-12-08: "The 'epoch' and 'seconds ago' text is very
        // small on phone" — beside the circle it had no room to grow, Issued's ran to the screen's edge).
        const live = makeLiveSign(colors, t.at[0], words.clockY, at[2], words.clockH, "center");
        signs.push(live);
        group.add(live);
        if (out) this._ageSign = live; else this._epochSign = live;
      }
    }
    this._ageS = -1;
    this._writeEpoch();
    this._arcSegs = -1;
  }

  /** The epoch's clock (event-time: a read landed): when the epoch on screen began and how long an
   *  epoch runs; unmeasured, the ring stands empty (rule 10, `epochProgress`). */
  setEpochClock(clock: EpochClock | null): void {
    this._clock = clock;
    this._writeEpoch();
  }

  private _writeEpoch(): void {
    if (this._epochSign) setSignText(this._epochSign, this._clock ? `epoch ${this._clock.epoch.toLocaleString("en-US")}` : "");
  }

  /** When the last fee was paid (event-time: a read landed); null while none is read. Stands only
   *  until a fee has arrived at the port. */
  setFeeAt(at: number | null): void {
    if (this._feeArrived) return;
    this._feeAt = at;
    this._ageS = -1;
  }

  /** A fee landed (event-time, reduced motion: no bead runs): Removed's rim lights, in the accent. */
  feeLanded(): void {
    this.arrive(null);
  }

  /** A fee's bead reached Removed, on the fee line `by` (whose hue its light wears; null — a plain line, or none: the accent): the
   *  rim lights and the Fees clock starts again from now. */
  arrive(by: { hue: number } | null): void {
    this._flash = PORT.flashS;
    this._flashBy = by;
    this._feeArrived = true;
    this._feeAt = Date.now();
    this._ageS = -1;
  }

  /** Every bead was dropped (the view was left, or motion is reduced): the Fees clock goes back to the
   *  last fee read until a bead arrives again. */
  resetArrivals(): void {
    this._feeArrived = false;
  }

  /** Per frame: Issued's rim draws the epoch's fill (a draw range, no material write), Removed's light runs
   *  down, and the fee's age counts up in whole seconds, its words redrawn only when the second changes.
   *  True while Removed's light runs (its materials need writing). Allocation-free (rule 5). */
  update(dt: number): boolean {
    const span = this._clock ? epochProgress(this._clock, Date.now()) ?? 0 : 0;
    const segs = Math.round(span * PORT.seg);
    if (segs !== this._arcSegs) {
      this._arcSegs = segs;
      // The head stands at the fill's leading edge, mid-rim, in the arc's own (turned) frame.
      const ang = (segs / PORT.seg) * Math.PI * 2, hr = IO_PORT.r - PORT.arcT / 2 + 0.015;
      for (const m of this.units) {
        if (m.out) continue;
        m.arc.geometry.setDrawRange(0, segs * 6);
        m.pie?.geometry.setDrawRange(0, segs * 3);
        if (m.head) { m.head.visible = segs > 0; m.head.position.set(hr * Math.cos(ang), hr * Math.sin(ang), 0.01); }
      }
    }
    let moving = false;
    if (this._flash > 0) { this._flash = Math.max(0, this._flash - dt); moving = true; }
    if (this._ageSign) {
      const s = this._feeAt == null ? -2 : Math.max(0, Math.floor((Date.now() - this._feeAt) / 1000));
      if (s !== this._ageS) {
        this._ageS = s;
        setSignText(this._ageSign, s < 0 ? "" : `${s === 0 ? "0 seconds" : ageWords(s * 1000)} ago`);
      }
    }
    return moving;
  }

  /** The circles' materials for this frame: each on its own side's arrival alpha (`alphaIn`, `alphaOut`:
   *  the furniture's × the entry's `portIn`), lifted by the row's `boost` with its focus, turning from the
   *  plant's `ink` to the `accent` with it. REMOVED POPS, IT DOES NOT FADE (user, 2026-12-06: "drop the
   *  fade to make it more pop"): full colour for `PORT.flashS` in the arriving fee's colour, then straight
   *  back to rest; under a fee line as the subject (`line`) it wears that line's colour (user, 2026-12-08:
   *  "When we hover a fee pipe, also color the removed circle the same way"), eased in with its focus — a
   *  bead landing meanwhile still shows its own fee's colour. Allocation-free (rule 5). */
  write(alphaIn: number, alphaOut: number, boost: number, ink: THREE.Color, accent: THREE.Color, line: { plain: boolean; hue: number } | null): void {
    const flash = this._flash > 0 ? 1 : 0;
    if (line) { if (line.plain) this._lineCol.copy(accent); else this._lineCol.setHex(line.hue); }
    for (const m of this.units) {
      const lift = m.presence + boost * m.focus;
      const lit = m.out && line && !flash ? Math.min(1, m.focus) : 0;
      const glow = m.out ? Math.max(flash, lit) : 0;
      const ca = m.out ? alphaOut : alphaIn;
      m.mat.opacity = Math.min(1, PLANT_LOOK.machine * lift + PORT.pie * glow * m.presence) * ca;
      m.rimMat.opacity = Math.min(1, PORT.track * lift) * ca;
      m.arcMat.opacity = PORT.arc * m.presence * ca * (m.out ? glow : 1);
      if (m.pieMat) m.pieMat.opacity = PORT.pie * m.presence * ca;
      // The circle rests in the plant's ink and turns to the accent with the deck's focus.
      m.mat.color.copy(ink).lerp(accent, Math.min(1, m.focus));
      m.rimMat.color.copy(m.mat.color);
      // Removed wears the arriving fee's colour while its light holds: the rim whole, the face blended
      // back to the structure ink.
      if (m.out) {
        const col = !flash ? this._lineCol : this._flashBy ? this._flashCol.setHex(this._flashBy.hue) : accent;
        m.arcMat.color.copy(col);
        m.mat.color.lerp(col, glow);
      }
    }
  }

  /** The ground's colours (event-time): the circles in the plant's ink, Issued's epoch fill a live
   *  instrument in the accent (Removed's rim is the fee's colour per frame). */
  restyle(ink: number, accent: THREE.Color): void {
    for (const m of this.units) { m.mat.color.setHex(ink); m.rimMat.color.setHex(ink); m.arcMat.color.copy(accent); m.pieMat?.color.copy(accent); }
  }

  /** Tear the circles down (a re-layout, and dispose); their signs are the view's to dispose. */
  clear(): void {
    for (const m of this.units) { m.mat.dispose(); m.rimMat.dispose(); m.arcMat.dispose(); m.pieMat?.dispose(); m.mesh.removeFromParent(); }
    for (const g of this._geo) g.dispose();
    this.units = [];
    this._geo = [];
    this._epochSign = this._ageSign = null;
    this._flashBy = null;
  }
}
