// THE SUPPLY VIEW'S PLANT — the tanks, their measuring marks, the pipes and their beads, the two ports
// and the plant's words (2026-12-02; the vessels' look is design round 1's, 2026-12-03). The design is the spec's "The plant" and "Encodings"
// (docs/superpowers/specs/2026-12-01-supply-view-design.md); every position and size is
// `domain/plantLayout.ts`'s, so this module draws a layout and decides none of it.
//
// EVERY TANK IS THE SAME SIZE AND THE LEVEL IS ITS SHARE of the ledger supply, one scale on both
// planes — a full tank is the WHOLE supply (user, 2026-12-08), so the level is the share itself,
// and a measuring mark on each vessel's glass at each round step of $DAG, its amount beside it (`scaleMarks`). `levelOf`: a share under
// the film's minimum is drawn at the film, and the readout states the real figure.
//
// GLASS AND LIQUID (design round 1, user 2026-12-03: "glass and liquid", then option C, then the round
// vessel). Every tank is ONE round glass vessel on a base with a rim band (`vesselGlass`: a clear body
// that firms toward the sides seen at an angle, so the vessel reads without an outline). What it holds
// says the KIND: LIQUID is the accent, translucent, under a paler surface disc; STAKED is the same
// $DAG FROZEN — the accent lifted toward the pale end of the ground, denser, no lid; its UNBONDING
// band, at the top of the block, is halfway back to liquid (it is thawing). A bracket draws nothing
// of its own: its column, its names under it and an invisible pick slab are the bracket. LOCKED IS ONE
// TANK NO PIPE REACHES (user, 2026-12-11: "on the right next to exchanges (no pipes)"; out of the scene
// 2026-12-06 → 12-11): frozen like a stake, on a slab, and A HOLDER LIKE ANY OTHER (user, same day:
// "treat it again like any other container") — its shell picks, hovers and commits as a group's tank does.
//
// PLAIN LIGHT, FROZEN MATERIAL (round 1's lighting; user 2026-12-03: "simple lights and it's the
// material (not all, just the staked ones) that should look frozen"). The plant's rig row is neutral.
// Every vessel's GLASS takes one GLINT down its near wall from the rig's key direction (the one
// vector, handed in by reference) and its contents are glossy, mirroring the studio env the chips use.
// Only the STAKED CONTENTS are frozen — a near-white block; the glass is the same clear glass on
// every vessel (frost on the wall was built and removed the same day: it read as dirt). The block
// sits under a clear coat and wears a RIND, the glass's Fresnel skin, that whitens its edges on dark
// and deepens them on paper. The base and rim band are lit metal. The STAGE LIGHT is claimed for the
// subject TANK (hovered, else committed): a pool on one vessel.
//
// ⚠️ A TANK WITH NO READING SOURCE IS NOT ON THE STAGE. With the holder groups read every tank has
// one; without them (their reads failed wholesale) only two do — Community (all of circulated
// supply) and Community staked (the whole staked plane) — and with DAGScan's labels
// unavailable the label-borne tanks (Exchanges, Bridge, Team Foundation) fold into Community and
// leave the stage. `setLevels` is the one door: a tank absent from its map is hidden,
// unpickable and unlabelled; a tank present with `null` stands EMPTY, its shell only, while its
// reading is acquired (rule 10: never a number it does not have). A tank whose reading is a measured
// ZERO is a PLATE: its film drawn muted, so it never looks like a tank not yet read — except a STAKED
// tank, which at a measured zero LEAVES THE STAGE with its valve pair (`plantLayout.tankOnStage`, user
// 2026-12-04): nothing is staked there, so there is no tank to lock into. Its slot stays. A level
// moves only when a reading lands — it is set, never eased toward a value nobody measured; a plate
// becomes a tank when its next reading is above zero.
//
// EMPHASIS rides the dim vocabulary (`FOCUS_ROWS.supply`): the subject — the hovered part, else the
// committed one — keeps its presence and takes the `boost` (on the vessel, never its contents); the
// tanks and pipes it reaches light with it (`plantLayout.pipeLit`, `tankOfSubject`, `litTerminals`);
// everything else steps back by `back`. Eased at the one shared rate (`emphasisK`).
//
// THE PIPES AND THE BEADS. Every pipe of the layout is a GLASS TUBE swept along its path, its corners
// elbow fittings and its splits tees, in the plant's neutral ink — a fee line in its network's identity
// hue (the hues are plain data from the Engine, `setSceneColors`) — with an invisible, thicker PICK
// PROXY along each segment (a tube is a poor ray target; the bracket slabs' device): a mint drop or a
// fee line picks as its part, the mint and fee headers as the deck, a valve's run as its valve. The two
// PORTS, Issued and Removed, are round glass discs at the deck's two ends, both picking the deck.
// The BEADS are one `BeadFlow` (the accounting, `domain/beads.ts`) drawn by one `BeadPool`; `release`
// takes a global's events (`src/data/supplyEvents.ts`) and releases ONE bead per event on its pipe
// (a bead is an event, never an amount; the amounts are the cards'). Under a committed FILTER that network's fee line and its
// beads keep full strength and every other fee line steps back by the row's `dim`; the mint is
// unaffected (its pipes are no network's).
//
// THE STAKING VALVES. A lock runs a bead down its container's `lock.<tank>` staking pipe; a snapshot's
// unlock, and the rewards it pays an unstaking wallet, each run one back up the same tube as
// `payout.<tank>` (`PlantLayout.reverse`; the snapshot's own records, `supplyEvents.stakingEvents`). Every valve line stands DIM (`PLANT_LOOK.idle`) while idle and wakes to
// full strength while beads ride it or within `PLANT_LOOK.wakeS` of a release, eased in `update`. A
// DELEGATION moves no $DAG: its event pulses its bracket's staked tank OUTLINE for `pulseS`; a
// WITHDRAWAL pulses the tank's UNBONDING COMPARTMENT — the thin band at the top of a staked tank's fill
// whose height is the group's unbonding share of that tank (`setUnbonding`, from the holders reading
// and DAGScan's queue; not drawn while that reading is absent or zero, so with the queue unread
// Community's has none — NO SIGNAL), or the outline when no compartment stands. The pulses are one
// bounded timer per group in typed arrays. A level never moves on an event: a lock wakes its valve,
// and the tank's level moves when the next holders reading lands (rule 10). Reduced motion: the Engine
// releases nothing, so nothing wakes or pulses.
//
// ⚠️ IT NEVER WRITES ITS ROOT'S `visible` (rule 6): the Engine owns it, from
// `viewPolicy.show.supplyPlant`. A tank's own group, a fill or a pick slab is this module's to show
// or hide.

import * as THREE from "three";
import { FOCUS_ROWS, emphasisK } from "../../domain/dimModel";
import { STAGE_LIGHTS } from "../../domain/stageLight";
import { BeadFlow, feePace, ridePace } from "../../domain/beads";
import { ENTRY_FALL } from "../../domain/entryBeat";
import { LAID, PlantEntry, tankEntry } from "../../domain/plantEntry";
import { sloshCam, sloshKick, sloshOmega, sloshStep } from "../../domain/plantSlosh";
import { LAY_TOL, layAt, layPhases, segmentsNear } from "../../domain/pipeLay";
import { pointAt } from "../../domain/polyline";
import { EASE_EPS, easeUnit, plantEmphasis, type PlantUnit } from "../../domain/plantEmphasis";
import { SIGN_H, flowFrameBox, holderFitBox, plantFitBox, type FitBox } from "../../domain/plantFit";
import {
  FILM_MIN, IO_PORT, rideEnd, entryStarts, containerStakeOf, bracketOf, tankBase, tailOf, feeLineOfNet, feeNetOf, isBracketId, isCommunityLine, isPlantSubject, layoutPlant, levelOf, pipeSide, TANK_BASE, stubStands, tankOnStage, valveTankOf,
  type BracketFrame, type PlantSide, type LabelId, type PartId, type PipeId, type PlantArrangement, type PlantId, type PlantLayout, type RideId, type TankSlot, type Terminal, type Vec3,
} from "../../domain/plantLayout";
import { isLightGround, structureInk, type SceneColors } from "../../sceneColors";
import type { PickDescriptor } from "@/src/data/types";
import { LIQUID_TANKS, type LiquidTank } from "@/src/data/supplyFacts";
import type { SupplyEvent } from "@/src/data/supplyEvents";
import { BEAD_LOOK, BeadPool } from "../objects/BeadPool";
import { FadeSet } from "../objects/FadeSet";
import { PORT, PlantPorts } from "../objects/PlantPorts";
import { PlantPipes, type PlantPipe } from "../objects/PlantPipes";
import { ScaleMarks } from "../objects/ScaleMarks";
import { PLANT_LOOK } from "../objects/plantLook";
import { sloshes, vesselGlass, type GlassMaterial } from "../objects/plantGlass";
import { disposeSign, makeLock, makePanel, makeSign, setPanelText, retintSign, wordInk } from "../objects/PlantSign";
import { panelWords, type TankReading } from "@/src/data/supplyStocks";
import { plantSceneName } from "@/src/data/plantNames";
import type { EpochClock } from "@/src/data/supplyStaking";
import type { StageLight } from "../objects/StageLight";
import type { SceneView } from "./SceneView";

/** Where the stage light stands over its tank: above, and toward the resting camera's side. */
const SPOT_NORMAL = new THREE.Vector3(0.2, 0.82, 0.54).normalize();
const _spotPos = new THREE.Vector3();
/** A round part's segments: enough that the rim is a circle at the resting pose. */
const ROUND_SEG = 64;


/** A plant id's staked-tank index, the per-tank timers' slot: its place in `LIQUID_TANKS`, one staked
 *  tank under each liquid tank (`stk.treasury`, `valve.treasury`, `lock.treasury` → 0), -1 for none. */
const groupIndex = (id: string): number => LIQUID_TANKS.indexOf(tailOf(id) as LiquidTank);

/** A layout's terminal by id, with no closure: the callout asks it every frame. */
function terminalOf(L: PlantLayout, id: Terminal["id"]): Terminal | null {
  for (const t of L.terminals) if (t.id === id) return t;
  return null;
}

/** The signs: their plane's height (`plantFit.SIGN_H`) and their strength. Where each stands is the
 *  layout's (`PlantLayout.signs`). */
const SIGN: Readonly<{ h: number; op: number }> = { h: SIGN_H, op: 0.9 };
/** The pick slab under a bracket: how thick it stands off the frame's floor (world units). */
const SLAB_H = 0.25;
/** THE FLOW'S FRAME (user, 2026-12-11: "issues -> removed is a ecosystem so that gets the frame"): one
 *  DOTTED, axis-aligned boundary round everything the mint and the fees touch (`plantFit.flowFrameBox`),
 *  in the words' ink at `op` of the legend's alpha, its dots `dash` long and `gap` apart (world units).
 *  Exchanges and Locked stand outside it, unframed: they are unrelated to the flow and to each other.
 *  Furniture — never picked, never emphasised. */
const FLOW_FRAME_LOOK: Readonly<{ op: number; opPaper: number; inkPaper: number; dash: number; gap: number }> = { op: 0.55, opPaper: 1, inkPaper: 0.45, dash: 0.16, gap: 0.34 };
/** THE FRAME ON PAPER (user, 2026-12-11: "the frame line in light mode is too thin, make it a bit more
 *  visible"): a GL line is one device pixel on every ground, so on paper it is carried by its ink alone —
 *  at full opacity (`opPaper`) and `inkPaper` of the way from the words' ink to the foreground, where
 *  dark keeps the words' ink at `op`. */
const frameInk = (colors: SceneColors): number =>
  isLightGround(colors) ? _frameC.setHex(wordInk(colors)).lerp(_frameFg.setHex(colors.fg), FLOW_FRAME_LOOK.inkPaper).getHex() : wordInk(colors);
const frameOp = (colors: SceneColors): number => (isLightGround(colors) ? FLOW_FRAME_LOOK.opPaper : FLOW_FRAME_LOOK.op);
const _frameC = new THREE.Color(), _frameFg = new THREE.Color();

/** One drawn unit the emphasis reaches (`plantEmphasis.PlantUnit`): a tank, a bracket's pick slab, a pipe
 *  or a port. */
interface Tank extends PlantUnit {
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

interface Frame extends PlantUnit {
  slab: THREE.Mesh;
}

/** The pick list while the plant is still arriving: empty, and never written. */
const NO_PICKS: THREE.Object3D[] = [];

/** A pipe of the plant (`PlantPipes`), a bead entering it lighting a tank. */
type Pipe = PlantPipe<Tank>;

export class SupplyView implements SceneView {
  /** The view root. ⚠️ Its `visible` is the ENGINE's (rule 6) — never written here. */
  readonly group: THREE.Group;

  private readonly _fades = new FadeSet();
  private _colors: SceneColors;
  private _layout: PlantLayout | null = null;
  private _tanks: Tank[] = [];
  /** Each tank by its id, for the bead that enters it. */
  private readonly _tankBy = new Map<PlantId, Tank>();
  /** Does this tank stand on the stage (shown)? The pipes' lit rule asks it. A stable closure. */
  private _standing = (id: PartId): boolean => this._tankBy.get(id)?.shown === true;
  private _frames: Frame[] = [];
  /** Every tank's measuring marks (`objects/ScaleMarks`): built per layout, placed when a reading lands;
   *  their materials ride the legend's FadeSet. */
  private readonly _marks: ScaleMarks;
  /** The ledger supply in $DAG the marks' amounts are taken of; null while it is not read. */
  private _ledger: number | null = null;
  /** Geometry every tank shares (one size, `TANK_SIZE`) and the brackets' slabs, built per layout. */
  private _geo: THREE.BufferGeometry[] = [];
  /** The invisible material the pick slabs carry (a raycast ignores `visible`, the slab is never drawn). */
  private readonly _slabMat = new THREE.MeshBasicMaterial();
  /** What a raycast may hit: the shown tanks' shells and every bracket's slab. Mutated in place. */
  private readonly _pickables: THREE.Object3D[] = [];
  private _anchors: ReadonlyMap<LabelId, Vec3> = new Map();
  /** The plant's words in the scene: each column's name under it, the staked tanks' locks, the tanks'
   *  panels, the ports' names and their clocks. */
  private _signs: THREE.Mesh[] = [];
  /** The flow's dotted frame (`FLOW_FRAME_LOOK`), built per layout; null before one. */
  private _frameLine: THREE.Line | null = null;
  private _readings: ReadonlyMap<PlantId, TankReading | null> = new Map();
  /** The last levels handed in, re-applied after a re-layout. */
  private _levels: ReadonlyMap<PlantId, number | null> = new Map();
  private _subject: PlantId | null = null;
  /** The pipework (`objects/PlantPipes`): every pipe, its fittings, the pieces lit on their own rule
   *  (header pieces, the staked row's header and stubs, the tees, the fillers and the last bend) and the
   *  rides its beads take; built per layout. */
  private readonly _pipework: PlantPipes<Tank>;
  /** The two circles, Issued and Removed, with their clocks (`objects/PlantPorts`). */
  private readonly _ports = new PlantPorts();
  /** The identity scene map (network → hue), handed in by the Engine. */
  private _sceneMap: Readonly<Record<string, number>> = {};
  /** The fee line the network in view keeps lit (null under All). */
  private _filterLine: PipeId | null = null;
  /** The listed networks the layout drew a fee line for. */
  private _feeNets: readonly string[] = [];
  /** The networks whose payer wallet is unread: their line is the Community variant. */
  private _payerless: ReadonlySet<string> = new Set();
  // The beads: the simulation and its drawing.
  private readonly _flow = new BeadFlow(BEAD_LOOK.capacity, BEAD_LOOK.pitch, BEAD_LOOK.speed);
  private readonly _beads: BeadPool;
  /** The beads' two per-frame lookups, bound once (rule 5). */
  private readonly _beadPath: (pipe: RideId, t: number, out: THREE.Vector3) => void;
  private readonly _beadTint: (pipe: RideId, out: THREE.Color, trail: THREE.Color) => number;
  private readonly _beadLen: (pipe: RideId) => number;
  /** Per holder group: seconds left of a delegation's pulse on the staked tank's outline, and of a
   *  withdrawal's on its unbonding compartment. Bounded, allocated once (rule 5). */
  private readonly _tankPulse = new Float32Array(LIQUID_TANKS.length);
  private readonly _unbPulse = new Float32Array(LIQUID_TANKS.length);
  /** The last unbonding shares handed in, re-applied after a re-layout. */
  private _unbonding: ReadonlyMap<PlantId, number | null> = new Map();
  /** The per-frame live-bead walk's callback, bound once (rule 5): marks the valves beads ride. */
  private readonly _markLive: (slot: number, pipe: RideId, t: number) => void;
  /** The app's one stage light (claimed for the subject tank), the rig's key direction (the glass's
   *  glint reads it by reference) and the shared studio env the contents mirror. */
  private readonly _spot: StageLight;
  private readonly _keyDir: THREE.Vector3;
  private readonly _env: THREE.Texture;
  /** The camera the slosh reads (its turn between frames), its last bearing and pitch, and whether
   *  motion is reduced. */
  private readonly _camera: THREE.Camera;
  private readonly _sloshCam = sloshCam();
  private _still = false;
  /** The fee line that is the subject (hovered or committed), whose colour the Removed circle wears
   *  as a landing bead's (user, 2026-12-08: "When we hover a fee pipe, also color the removed circle
   *  the same way (like when a bead enters it)"); null otherwise. */
  private _feeSubject: Pipe | null = null;
  /** The plant's neutral ink, the accent it turns to under focus, and the pale end of the ground
   *  (event-time, `_restyle`; read per frame). */
  private readonly _inkC = new THREE.Color();
  private readonly _pipeInkC = new THREE.Color();
  /** What a lit plain pipe turns to: the accent on dark, the page's cyan on paper (where the plain
   *  pipe already stands in it). */
  private readonly _pipeLitC = new THREE.Color();
  private readonly _accentC = new THREE.Color();
  private readonly _paleC = new THREE.Color();
  /** The words' ink, the locks' at rest (event-time, `_restyle`). */
  private readonly _wordC = new THREE.Color();
  /** The tank the stage light is claimed for: the subject, when it is a shown tank. */
  private _spotTank: Tank | null = null;
  /** The ground is paper (`_restyle`, event-time): which of the look's two numbers the frame reads. */
  private _light = false;
  /** The emphasis or the alpha changed since the last material write. */
  private _dirty = true;
  private _alphaSeen = -1;
  /** The mint lines' bead pace, a multiple of the plant's (`ridePace`; a layout's). */
  private _mintPace = 1;
  /** The pipes' alpha: the furniture's build (`setViewAlpha`). */
  private _pipeA = 1;
  /** The pipes' lay front, one uniform every pipe's glass shares (`update`, the entry's second step),
   *  and where it ends. */
  private readonly _layU = { value: LAID };
  /** THE ENTRY's clock (`domain/plantEntry`): its four steps, armed by `beginEntry`. */
  private readonly _entry = new PlantEntry();
  /** Whether the levels in hand come from a reading — the plant's cast is known (`CAST_WAIT_S`). */
  private _castKnown = false;
  /** The transition's furniture alpha (`setViewAlpha`): the vessels and the pipes build on it; the
   *  legend (`_fades`) on it × its own step. */
  private _furnA = 1;

  constructor(scene: THREE.Scene, colors: SceneColors, spot: StageLight, keyDir: THREE.Vector3, env: THREE.Texture, camera: THREE.Camera) {
    this._camera = camera;
    this._colors = colors;
    this._spot = spot;
    this._keyDir = keyDir;
    this._env = env;
    this.group = new THREE.Group();
    scene.add(this.group);
    this._pipework = new PlantPipes(this.group, this._slabMat, keyDir);
    this._marks = new ScaleMarks(this._fades);
    this._beads = new BeadPool(this.group, BEAD_LOOK.capacity);
    this._beads.setColors(colors);
    this._beadPath = (pipe, t, out) => {
      const r = this._pipework.rideOf(pipe);
      if (r) pointAt(r.path, t, out); else out.set(0, 0, 0);
    };
    this._beadLen = (pipe) => this._pipework.rideOf(pipe)?.path.len ?? 0;
    this._beadTint = (pipe, out, trail) => {
      const p = this._pipework.rideOf(pipe)?.p;
      // THE BEAD IS THE ACCENT ITSELF on both grounds (user, 2026-12-08: "The colored beads in light
      // mode don't look good, need to be vibrant"): on paper the structure ink is the muted teal the
      // furniture wears, so a bead there takes the vivid accent, as a lit paper pipe does.
      if (!p) { out.setHex(this._colors.core); trail.copy(out); return 1; }
      // The trail wears the pipe's own colour: a fee line's network, the bead's accent elsewhere.
      if (p.plain) trail.setHex(this._colors.core); else trail.setHex(p.hue);
      // EVERY BEAD IS $DAG, SO EVERY BEAD IS ONE COLOUR (user, 2026-12-06): a fee line's network is
      // its pipe's colour and the Fees port's light, not the bead's.
      out.setHex(this._colors.core);
      return Math.min(1, p.presence * p.filterMul + FOCUS_ROWS.supply.boost * p.focus);
    };
    this._markLive = (_slot, pipe, t) => {
      // The ride and the tube it runs in: an unstake's ride is its staking pipe's unit, ridden backwards.
      const r = this._pipework.rideOf(pipe);
      const p = r?.p;
      if (p && p.valve) p.live = true;
      // A FEE REACHING THE PORT LIGHTS IT IN ITS NETWORK'S COLOUR (user, 2026-12-06): the bead is
      // $DAG, one colour everywhere; whose fee it is is the pipe's colour and then the port's.
      if (t >= PORT.arriveT) {
        // The plain line (the transfers') lights it in the accent, as its hover does (null: the accent).
        if (p && p.fee) this._ports.arrive(p.plain ? null : p);
        // A bead entering a tank lights it, and the light fades as the Fees port's does: the ride's own
        // end (an unstake's, the liquid tank).
        const tank = r?.end;
        if (tank) tank.arrive = PORT.flashS;
      }
    };
    // NOTHING IS BUILT UNTIL THE FIRST LAYOUT: the Engine lays the plant at once, with its fee networks
    // and its arrangement, so a build here (an empty plant, its lay baked) would be thrown away.
    this._restyle();
  }

  /** Build the plant from the layout (event-time: the Engine's first layout, a change of the fee
   *  networks, a resize that changes the arrangement). */
  setLayout(feeNets: readonly string[], arrangement: PlantArrangement = "wide"): void {
    this._clear();
    this._feeNets = feeNets;
    const L = layoutPlant(feeNets, arrangement);
    this._layout = L;
    this._span = [Math.min(...L.tanks.map((t) => t.y)), Math.max(...L.tanks.map((t) => t.y + t.h))];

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
    // Exchanges' tanks stand on a flat SLAB, square in plan, the dish's reach to a side (`tankBase`).
    const slabGeo = new THREE.BoxGeometry(w * TANK_BASE.over, TANK_BASE.h, w * TANK_BASE.over).translate(0, -TANK_BASE.h / 2, 0); // event-time
    const bandGeo = new THREE.CylinderGeometry(r * TANK_BASE.band, r * TANK_BASE.band, 0.16, ROUND_SEG, 1, true).translate(0, h - 0.08, 0); // event-time
    this._geo.push(shellGeo, edgeGeo, fillGeo, rindGeo, capGeo, baseGeo, slabGeo, bandGeo);

    const starts = entryStarts(L.tanks, arrangement);
    const entryEnd = Math.max(0, ...starts.values()) + ENTRY_FALL;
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
      this.group.add(g);
      const bracket = isBracketId(slot.id) ? slot.id : bracketOf(slot.id);
      this._tanks.push({
        id: slot.id, bracket, slot, group: g, shell, shellMat, edgeMat, fill, fillMat, capMat, trimMat, rindMat, frosted, shown: false, plate: false, panel: null, lock: null,
        gi: slot.plane === "staked" ? groupIndex(slot.id) : -1, unb, unbMat, unbFrac: 0,
        slosh, tx: 0, tz: 0, vx: 0, vz: 0, omega: sloshOmega(this._tanks.length),
        presence: 1, presenceT: 1, focus: 0, focusT: 0, arrive: 0,
        entryStart: starts.get(slot.id) ?? 0, land: 1, grow: 1, entry: 1, onAt: 0,
      });
      this._tankBy.set(slot.id, this._tanks[this._tanks.length - 1]);
    }

    // NOTHING STANDS UNDER THE TANKS (user, 2026-12-07: the pads, the uprights and the panes between
    // them "look distracting at times"): the columns, the signs and the staking pipe say the groups.
    // THE SIGNS (user, 2026-12-04): each column's name stands under its staked tags, centred on its
    // tanks — Team's columns by their containers' names — text in the scene, not over it. No row is
    // named. Furniture: never picked, never emphasised.
    for (const sg of L.signs) this._signs.push(makeSign(this._colors, plantSceneName(sg.name), sg.at[0], sg.at[1], sg.at[2], SIGN.h, sg.align));
    // EACH STAKED TANK'S LOCK stands beside it (`PlantLayout.locks`; user, 2026-12-08: no "Liquid" /
    // "Staked" words, and the lock "large and next to the container"), shown with its tank.
    for (const [id, at] of L.locks) {
      const t = this._tankBy.get(id);
      if (!t) continue;
      const lock = t.lock = makeLock(this._colors, at[0], at[1], at[2], L.lockSize);
      lock.visible = false;
      this._signs.push(lock);
    }
    // EACH TANK'S PANEL hangs under its base's front edge (`PlantLayout.tags`): its share.
    for (const t of this._tanks) {
      const at = L.tags.get(t.id);
      if (!at) continue;
      const panel = t.panel = makePanel(this._colors, at[0], at[1], at[2] + 0.02, t.slot.w * L.tagW, L.tagH, L.tagType);
      panel.visible = false;
      this._signs.push(panel);
    }
    this._writePanels();
    for (const sg of this._signs) this.group.add(sg);
    // THE FLOW'S FRAME: a dotted rectangle in the plant's plane round the ecosystem (`flowFrameBox`).
    const fb = flowFrameBox(L);
    if (fb) {
      const fz = (fb.min[2] + fb.max[2]) / 2;
      // A LINE, its first corner repeated, never a LineLoop: `computeLineDistances` writes one distance
      // per point, so a loop's closing edge runs from the whole perimeter back to 0 and its dashes come
      // out compressed to a near-solid line (user, 2026-12-11: "left dotted line looks different").
      const fgeo = new THREE.BufferGeometry().setFromPoints([ // event-time
        new THREE.Vector3(fb.min[0], fb.min[1], fz), new THREE.Vector3(fb.max[0], fb.min[1], fz),
        new THREE.Vector3(fb.max[0], fb.max[1], fz), new THREE.Vector3(fb.min[0], fb.max[1], fz),
        new THREE.Vector3(fb.min[0], fb.min[1], fz),
      ]);
      this._geo.push(fgeo);
      const fmat = new THREE.LineDashedMaterial({ color: frameInk(this._colors), transparent: true, opacity: 0, depthWrite: false, dashSize: FLOW_FRAME_LOOK.dash, gapSize: FLOW_FRAME_LOOK.gap }); // event-time
      const line = this._frameLine = new THREE.Line(fgeo, fmat); // event-time
      line.computeLineDistances();
      line.frustumCulled = false;
      this.group.add(line);
    }
    for (const f of L.brackets) this._frames.push(this._buildFrame(f));
    this._pipework.build(L, (ride) => this._endOf(ride));
    // One bead speed for this plant, set so the LONGEST fee ride takes `FEE_TRIP_S` (`feePace`): the
    // tall plant's fee lines run far longer than the wide one's, so one fixed speed crawled on a phone.
    let longestFee = 0;
    // A payer-less network's Community variant is drawn only while its owner wallet is unread, so it
    // does not set the pace.
    for (const [id, unit] of this._pipework.pipeBy) if (unit.fee && !isCommunityLine(id)) longestFee = Math.max(longestFee, unit.path.len);
    const pace = feePace(longestFee, BEAD_LOOK);
    this._flow.setPace(pace.pitch, pace.speed);
    // THE MINT'S RIDES TAKE THE SAME TRIP (`ridePace`): every mint line, and the delegators' rides on
    // along the staked row, at the one multiple that runs the longest of them in `FEE_TRIP_S`.
    let longestMint = 0;
    for (const [id, unit] of this._pipework.pipeBy) if (pipeSide(id) === "in" && id !== "mint.header") longestMint = Math.max(longestMint, unit.path.len);
    for (const [, r] of this._pipework.rides) if (pipeSide(r.p.pipe) === "in") longestMint = Math.max(longestMint, r.path.len);
    this._mintPace = ridePace(longestMint, pace.speed);
    this._ports.build(L, this.group, this._colors, this._signs);

    // The MEASURING MARKS on each vessel's glass (`ScaleMarks`), placed when a reading lands.
    this._marks.build(r, this._tanks.map((t) => ({ group: t.group, h: t.slot.h })));

    this._applyRouting();
    this._restyle();
    const lay = this._bakeLay(L);
    this._entry.setLayout(entryEnd, lay.layIn, lay.layTotal);
    this.setLevels(this._levels);
    this.setUnbonding(this._unbonding);
    this._applySubject();
  }

  /** A bracket: an invisible slab on its floor that picks it. It draws NOTHING — its column and the
   *  names under it say it. */
  private _buildFrame(f: BracketFrame): Frame {
    const sx = f.max[0] - f.min[0], sz = f.max[2] - f.min[2];
    const cx = (f.min[0] + f.max[0]) / 2, cz = (f.min[2] + f.max[2]) / 2;
    const slabGeo = new THREE.BoxGeometry(sx, SLAB_H, sz); // event-time
    this._geo.push(slabGeo);
    const slab = new THREE.Mesh(slabGeo, this._slabMat); // event-time
    slab.position.set(cx, f.min[1] + SLAB_H / 2, cz);
    slab.visible = false;
    slab.userData.pick = { kind: "plant", id: f.id, side: f.side } satisfies PickDescriptor;
    this.group.add(slab);
    // Team's slab picks nothing (`isPlantSubject`: Team is no holder, its containers are).
    if (isPlantSubject(f.id)) this._pickables.push(slab);
    return { id: f.id, bracket: f.id, slab, presence: 1, presenceT: 1, focus: 0, focusT: 0 };
  }

  /** The tank a ride ends in (`rideEnd`), as drawn (event-time: the tanks are built before the pipes). */
  private _endOf(ride: RideId): Tank | null {
    const end = rideEnd(ride);
    return end != null ? this._tankBy.get(end) ?? null : null;
  }

  /** WHICH OF EACH FEE LINE'S TWO PATHS A NETWORK USES (event-time: the wallets reading changed): a
   *  network named here rises from Community (its owner wallet is unread), every other listed one from
   *  the Metagraphs tank. Only the drawn path changes, never the pipe set. */
  setPayerless(nets: readonly string[]): void {
    this._payerless = new Set(nets);
    this._applyRouting();
  }

  private _applyRouting(): void {
    let changed = false;
    for (const p of this._pipework.pipes) {
      const net = feeNetOf(p.id);
      if (net == null || !this._feeNets.includes(net)) continue;
      const community = isCommunityLine(p.pipe);
      const on = community === this._payerless.has(net);
      if (this._pipework.setOn(p, on)) changed = true;
    }
    if (!changed) return;
    this._syncPickables();
    this._dirty = true;
  }

  /** The pick list: the shown tanks, the brackets' floors, the drawn pipes' proxies and standing
   *  pieces', the circles. */
  private _syncPickables(): void {
    this._pickables.length = 0;
    // Only a subject's tank answers the pointer (`isPlantSubject`: every tank's does; Team's slab is the
    // one plant piece that does not).
    for (const t of this._tanks) if (t.shown && isPlantSubject(t.id)) this._pickables.push(t.shell);
    for (const f of this._frames) if (isPlantSubject(f.id)) this._pickables.push(f.slab);
    for (const p of this._pipework.pipes) if (p.on) for (const x of p.proxies) this._pickables.push(x);
    for (const st of this._pipework.pieces) if (st.proxy && st.tube.visible) this._pickables.push(st.proxy);
    for (const m of this._ports.units) this._pickables.push(m.mesh);
  }

  /** The epoch's clock (event-time: a read landed): Issued's fill and its words (`PlantPorts`). */
  setEpochClock(clock: EpochClock | null): void {
    this._ports.setEpochClock(clock);
  }

  /** When the last fee was paid (event-time: a read landed); null while none is read. Stands only
   *  until a fee has arrived at the port. */
  setFeeAt(at: number | null): void {
    this._ports.setFeeAt(at);
  }

  /** A fee landed (event-time, reduced motion: no bead runs): Removed's rim lights. */
  feeLanded(): void {
    this._ports.feeLanded();
  }

  /** A global's events (event-time: an exact read arrived for a global newer than the view's entry).
   *  ONE BEAD PER EVENT: a bead says something moved on this pipe, every bead the same; the amount is
   *  the cards' (user, 2026-12-03). An event of no amount releases none; a pipe the layout does not
   *  hold carries nothing. */
  release(events: readonly SupplyEvent[]): void {
    // NOTHING IS RELEASED WHILE THE PLANT ARRIVES. Its beads are drawn at nothing through the entry, yet
    // they would still run and ARRIVE: a fee's would restart Removed's clock and light its circle, a
    // drop's light a vessel, for an arrival nobody saw. The events are not lost: the cards and the
    // vitals count them, and Removed's clock keeps the last fee's paid time from the read (`setFeeAt`)
    // until a bead the reader sees arrives.
    if (this._entry.entering) return;
    for (const e of events) {
      const p = this._pipework.pipeBy.get(e.pipe);
      // A pipe that is not drawn (a valve whose staked tank is off the stage) carries nothing.
      if (!p || !p.on) continue;
      // A staking event: a delegation pulses its staked tank's outline (nothing moves, so no beads
      // and no valve wakes — the pulse is its acknowledgement); a withdrawal pulses the tank's
      // unbonding compartment (a move inside the tank, no pipe). Locks, collateral, unlocks and payouts run
      // beads below and wake their valve.
      if (e.kind === "delegation" || e.kind === "withdrawal") {
        const gi = groupIndex(e.pipe);
        if (gi >= 0) (e.kind === "delegation" ? this._tankPulse : this._unbPulse)[gi] = PLANT_LOOK.pulseS;
        this._dirty = true;
        continue;
      }
      if (p.valve) p.hold = PLANT_LOOK.wakeS;
      // The headers run no bead of their own: a mint drop's bead and a fee line's ride through them
      // (`beadPaths`), so the element that leaves the Input is the one that turns down into its tank.
      if (e.pipe === "mint.header" || e.pipe === "burn.header") continue;
      if (!(e.amount > 0)) continue;
      // WHERE THE TUBE BECOMES TWO THE BEAD PARTS (user, 2026-12-05): one bead per standing tank's
      // ride, released together, so they travel as one until the tee where their ways part. A pipe
      // with no standing branch runs its own path.
      let parted = false;
      // A mint line's beads ride at the mint's pace (`ridePace`), every other at the plant's.
      const k = pipeSide(e.pipe) === "in" ? this._mintPace : 1;
      for (const br of this._layout?.branches.get(e.pipe) ?? []) {
        const r = this._pipework.rides.get(br.ride);
        if (!r || !this._standing(br.to)) continue;
        this._flow.release(br.ride, 1, r.path.len, 0, 1, k);
        parted = true;
      }
      if (!parted) this._flow.release(e.pipe, 1, p.path.len, 0, 1, k);
    }
  }

  /** Drop every bead (the view was left, or motion is reduced). */
  clearBeads(): void {
    this._flow.clear();
    this._tankPulse.fill(0);
    this._unbPulse.fill(0);
    for (const p of this._pipework.pipes) { p.hold = 0; p.live = false; p.wakeT = 0; }
    for (const t of this._tanks) t.arrive = 0;
    this._ports.resetArrivals();
    this._dirty = true;
  }

  /** The tanks' readings as shares of the ledger supply (event-time: a reading landed). A tank
   *  absent from the map is not on the stage; `null` is a tank whose reading has not landed — its
   *  shell stands empty. */
  setLevels(shares: ReadonlyMap<PlantId, number | null>, ledger: number | null = this._ledger, castKnown = this._castKnown): void {
    this._levels = shares;
    this._castKnown = castKnown;
    this._ledger = ledger;
    // One scale for every tank: a full tank is the whole supply. The marks move only here, when the
    // ledger reading lands.
    if (this._marks.place(this._ledger)) this._dirty = true;
    let changed = false;
    for (const t of this._tanks) {
      const share = shares.get(t.id);
      const shown = tankOnStage(t.id, share);
      if (shown !== t.shown) {
        t.shown = shown;
        t.group.visible = shown;
        // A tank a reading puts on the stage mid-entry falls in from now.
        if (shown && this._entry.entering) t.onAt = this._entry.t;
        if (this._entry.entering) this._entryStep(t);
        changed = true;
      }
      if (t.panel) t.panel.visible = shown;
      if (t.lock) t.lock.visible = shown;
      // Three states: no reading (null) is the empty shell; a measured zero is a PLATE, the film
      // drawn muted; anything else is its level.
      const plate = shown && share === 0;
      if (plate !== t.plate) { t.plate = plate; this._dirty = true; }
      const level = this._levelOf(t);
      t.fill.visible = shown && level > 0;
      this._placeFill(t, level);
    }
    // The staked row's header and stubs reach only the tanks that stand (`stubStands`).
    const stands = (id: PlantId): boolean => tankOnStage(id, shares.get(id));
    for (const st of this._pipework.pieces) {
      if (st.always) continue;
      const on = stubStands(st, stands);
      if (on !== st.tube.visible) { st.tube.visible = on; changed = true; }
    }
    // A valve pair is drawn only while its staked tank stands.
    for (const p of this._pipework.pipes) {
      const tank = p.valve ? valveTankOf(p.id) : null;
      if (tank == null) continue;
      const on = tankOnStage(tank, shares.get(tank));
      if (this._pipework.setOn(p, on)) changed = true;
    }
    // THE SHOWN SET MOVED, SO THE EMPHASIS IS RESOLVED AGAIN: what is lit under the subject asks which
    // tanks stand (`pipeLit`'s `standing`, the stubs' tanks, `litTerminals`), so a reading that brings a
    // staked tank on or off the stage under a hovered or committed holder re-lights its pipes, stubs and
    // circles now, not at the next change of subject. It also marks the materials dirty: a tank newly
    // shown has never had them written.
    if (changed) this._applySubject();
    if (!changed && this._anchors.size) return;
    // The shown set moved: the pick list and the label anchors follow it.
    this._syncPickables();
    this._anchors = this._labelAnchors();
  }

  /** EACH TANK'S READING for its panel (event-time: a supply reading landed) — `tankReadings`, the one
   *  source the levels are drawn from too. */
  setReadings(readings: ReadonlyMap<PlantId, TankReading | null>): void {
    this._readings = readings;
    this._writePanels();
  }

  private _writePanels(): void {
    for (const t of this._tanks) {
      if (!t.panel) continue;
      const w = panelWords(this._readings.get(t.id));
      // The share alone: the scale marks already state the amount.
      setPanelText(t.panel, w.share, w.amount);
    }
  }

  /** EACH STAKED TANK'S UNBONDING, as its share of the tank's fill (event-time: a holders reading or
   *  the unbonding queue landed). A tank absent, null or at 0 draws no compartment (NO SIGNAL while
   *  the queue is unread — never a guessed band). */
  setUnbonding(fracs: ReadonlyMap<PlantId, number | null>): void {
    this._unbonding = fracs;
    for (const t of this._tanks) {
      if (!t.unb) continue;
      const f = fracs.get(t.id);
      const frac = f != null && f > 0 ? Math.min(1, f) : 0;
      if (frac !== t.unbFrac) { t.unbFrac = frac; this._dirty = true; }
      this._placeFill(t, this._levelOf(t));
    }
  }

  /** A tank's drawn level from the last readings (a fraction of its height): none unread, the film for
   *  a plate, else its share (`levelOf`). The one expression `setLevels` and `setUnbonding` read. */
  private _levelOf(t: Tank): number {
    const share = this._levels.get(t.id);
    return share == null ? 0 : t.plate ? FILM_MIN : levelOf(share);
  }

  /** A tank's fill at `level` (a fraction of its height): a staked tank's unbonding share stands as a
   *  separate band at the fill's top, the rest of the fill below it, so the two sum to the level. */
  private _placeFill(t: Tank, level: number): void {
    const h = Math.max(level * t.grow, 1e-4) * t.slot.h;
    const band = t.unb && t.shown && level > 0 && !t.plate ? t.unbFrac * h : 0;
    t.fill.scale.y = Math.max(h - band, 1e-4);
    if (!t.unb) return;
    t.unb.visible = band > 0;
    t.unb.scale.y = Math.max(band, 1e-4);
    t.unb.position.y = h - band;
  }

  /** THE BOX THE CAMERA FITS (`cameraRig.plantFit`; layout data, rule 6): `plantFit.plantFitBox`. Null
   *  before a layout. */
  fitBox(): FitBox | null {
    return this._layout ? plantFitBox(this._layout) : null;
  }

  /** THE BOX THE CAMERA FITS FOR A HOLDER (layout data, rule 6): `plantFit.holderFitBox` over the tanks
   *  that stand. Null for a holder none of whose tanks stand, or before a layout. */
  holderBox(holder: PlantId): FitBox | null {
    return this._layout ? holderFitBox(this._layout, holder, this._shownTank) : null;
  }
  /** Does this tank stand (shown)? A stable closure. */
  private readonly _shownTank = (id: PlantId): boolean => this._tankBy.get(id)?.shown === true;

  /** The plant's own height, floor to the tallest tank's top (layout data): what a vertical pan of
   *  the camera stays inside. */
  heightSpan(): readonly [number, number] {
    return this._span;
  }
  private _span: [number, number] = [0, 0];
  /** Which side of the deck the subject was taken on (`DeckSide`); null: the whole deck. */
  private _side: PlantSide | null = null;
  /** THE SUPPLY CARD'S EMPHASIS (user, 2026-12-07: "supply should (only) highlight all containers"):
   *  with no subject, every tank lit and every pipe and circle stepped back. */
  private _allTanks = false;

  /** Where each DOM label stands (`PlantLayout.labels`): a shown tank's, and the two terminals'. A
   *  fresh map only when the shown set changes — the projector compares by reference. */
  labelAnchors(): ReadonlyMap<LabelId, Vec3> {
    return this._anchors;
  }

  private _labelAnchors(): Map<LabelId, Vec3> {
    const out = new Map<LabelId, Vec3>();
    const L = this._layout;
    if (!L) return out;
    // Where a label stands is the layout's (`PlantLayout.labels`): a shown tank's, and the terminals'.
    for (const t of this._tanks) if (t.shown) {
      const at = L.labels.get(t.id);
      if (at) out.set(t.id, at);
    }
    for (const t of L.terminals) {
      const at = L.labels.get(t.id);
      if (at) out.set(t.id, at);
    }
    return out;
  }

  /** WHERE THE SUBJECT CALLOUT POINTS for a plant subject, in world space (layout data, rule 6): a
   *  tank's top, a group's liquid tanks' tops at their middle, the deck between its terminals. False
   *  when the subject has nothing on the stage — the label then stays down. */
  calloutAnchor(id: PlantId, v: THREE.Vector3): boolean {
    const L = this._layout;
    if (!L) return false;
    // A HOLDER'S LEG MEETS ITS TANK'S RIM AT THE SIDE (user, 2026-12-08: "the callout for holders should
    // connect the line to the side of the top of container, too much going on already at the center" —
    // the pipes enter there): the right edge of the top rim, the side the label stands on.
    if (isBracketId(id) && id !== "deck") {
      let found = false;
      for (const t of this._tanks) {
        if (!t.shown || t.bracket !== id || t.slot.plane === "staked") continue;
        if (found && t.slot.x <= v.x) continue; // the group's rightmost liquid tank (Locked's one tank)
        found = this._rimSide(t, v) || found;
      }
      if (!found) return false;
    } else if (id === "deck") {
      // ISSUED AND REMOVED CROWNS ITS LINE (user, 2026-12-10: "inflation callout, why not in the middle
      // of the issued and removed circles?", and of the mid-line anchor with the corner standoff: the
      // line to both circles and the centred card were both "wrong now"): the anchor is the layout's own
      // deck point, the middle of the header line, lifted to the tube's top; the panel stands centred
      // over it (`calloutCrowns`, no leader to the line) and `calloutLegs` reaches each circle.
      const at = L.anchors.get("deck");
      if (!at) return false;
      v.set(at[0], at[1] + PLANT_LOOK.tubeR, at[2]);
    } else {
      const t = this._tankBy.get(id);
      if (!t?.shown || !this._rimSide(t, v)) return false;
    }
    this.group.localToWorld(v); // event-time read of the plant's own placement. render-state OK
    return true;
  }

  /** The right edge of a tank's top rim, plant-local, into `v` (layout data); false with no anchor. */
  private _rimSide(t: Tank, v: THREE.Vector3): boolean {
    const a = this._layout?.anchors.get(t.id);
    if (!a) return false;
    v.set(a[0] + t.slot.w / 2, a[1], a[2]);
    return true;
  }

  /** Whether a plant subject's label stands CENTRED over its anchor (`calloutPlacement.calloutCrowns`):
   *  Issued and removed, whose anchor is the middle of a line between two circles (user, 2026-12-10). */
  calloutCrowns(id: PlantId): boolean {
    return id === "deck";
  }

  /** THE CALLOUT'S EXTRA LEGS (the multi-leader, `CalloutSync._syncCalloutMulti`), world points into
   *  `out`, their count: Issued and removed reaches BOTH circles (user, 2026-12-08: "draw the line to
   *  both issued & removed circle"; its panel crowns the line between them, 2026-12-10, so the primary
   *  leader is gone and the legs are its only ties), and a holder that holds staked $DAG
   *  reaches its staked tank too (same day: "holders with both liquid and staked $DAG should be drawn to
   *  both containers") — a group's standing staked tanks, a Team container's own. None for the rest. */
  calloutLegs(id: PlantId, out: readonly THREE.Vector3[]): number {
    const L = this._layout;
    if (!L) return 0;
    let n = 0;
    if (id === "deck") {
      for (const t of ["io.in", "io.out"] as const) {
        const io = terminalOf(L, t);
        if (io && n < out.length) out[n++]!.set(io.at[0], io.at[1] + IO_PORT.r, io.at[2]);
      }
    } else {
      const stake = isBracketId(id) ? null : this._containerStake(id);
      for (const t of this._tanks) {
        if (n >= out.length) break;
        if (!t.shown || t.slot.plane !== "staked") continue;
        if (stake != null ? t.id !== stake : !isBracketId(id) || t.bracket !== id) continue;
        if (this._rimSide(t, out[n]!)) n++;
      }
    }
    for (let i = 0; i < n; i++) this.group.localToWorld(out[i]!); // event-time read of the plant's own placement. render-state OK
    return n;
  }

  /** `containerStakeOf`, once per id: the callout asks it every frame, and the domain's answer builds
   *  strings (rule 5's spirit — nothing allocated per frame). */
  private readonly _stakeOf = new Map<PlantId, PlantId | null>();
  private _containerStake(id: PlantId): PlantId | null {
    let s = this._stakeOf.get(id);
    if (s === undefined) this._stakeOf.set(id, (s = containerStakeOf(id)));
    return s;
  }

  /** What the pointer may land on: the shown tanks and the brackets' floors. A stable array.
   *  NOTHING WHILE THE PLANT ARRIVES: through its own entry the vessels are still falling, the pipes
   *  unlaid and the legend down, so a proxy or a shell would answer for a part not yet drawn. Under
   *  reduced motion everything stands from the start (nothing falls, the pipes stand laid), so it picks. */
  pickables(): THREE.Object3D[] {
    return this._entry.entering && !this._still ? NO_PICKS : this._pickables;
  }

  /** The committed part (else bracket), the hovered one, and the network in view (the filter, or
   *  null/"all" for every network). Event-time. A network's own part of the plant is its fee line:
   *  under a filter it keeps full strength and the other fee lines step back. */
  setEmphasis(sel: PlantId | null, hover: PlantId | null, filterNet: string | null, side: PlantSide | null = null, allTanks = false): void {
    const subject = hover ?? sel;
    const line = feeLineOfNet(filterNet, this._feeNets);
    if (subject === this._subject && line === this._filterLine && side === this._side && allTanks === this._allTanks) return;
    this._allTanks = allTanks;
    this._subject = subject;
    this._side = side;
    this._filterLine = line;
    this._applySubject();
  }

  /** Resolve each unit's emphasis target from the subject (`plantEmphasis`; the hover previews at full
   *  strength), and the look each lit piece wears. Event-time. */
  private _applySubject(): void {
    const { spot, feeSubject } = plantEmphasis({
      subject: this._subject, side: this._side, allTanks: this._allTanks, backShare: this._light ? PLANT_LOOK.backPaper : 1,
      filterLine: this._filterLine, standing: this._standing,
      tanks: this._tanks, tankBy: this._tankBy, frames: this._frames, pipes: this._pipework.pipes, pipeBy: this._pipework.pipeBy, ports: this._ports.units, pieces: this._pipework.pieces,
    });
    this._spotTank = spot;
    this._feeSubject = feeSubject;
    for (const st of this._pipework.pieces) st.viaPipe = st.via != null ? this._pipework.pipeBy.get(st.via) : st.own;
    this._dirty = true;
  }

  /** THE PIPES' LAY, baked (event-time: a layout). Every pipe's glass — its runs, elbows, tees, header
   *  pieces and caps: the vessel glass standing straight in the plant's group, not in a tank's — shares
   *  the one lay uniform and carries, per vertex, how far along the flow that point is (`pipeLay.layAt`
   *  over every ride the beads take and every pipe's own path), so the front reveals each pipe from its
   *  source. */
  private _bakeLay(L: PlantLayout): { layIn: number; layTotal: number } {
    // Two phases (`pipeLay.layPhases`): the Removed side's rides start on the front past the Issued side's
    // end and its tip, so the front lays them second.
    const phases = layPhases(L), segs = phases.segs;
    const tanks = new Set<THREE.Object3D>(this._tanks.map((t) => t.group));
    const box = new THREE.Box3(), m = new THREE.Matrix4(), v = new THREE.Vector3(); // event-time
    const bake = (mesh: THREE.Mesh, toGroup: THREE.Matrix4) => {
      const mat = mesh.material as GlassMaterial;
      if (!mat.uniforms?.uLay) return;
      mat.uniforms.uLay = this._layU;
      const pos = mesh.geometry.getAttribute("position");
      box.setFromBufferAttribute(pos as THREE.BufferAttribute).applyMatrix4(toGroup);
      const near = segmentsNear(segs, [box.min.x, box.min.y, box.min.z], [box.max.x, box.max.y, box.max.z], 0.6);
      const lay = new Float32Array(pos.count); // event-time
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(toGroup);
        lay[i] = layAt(near, v.x, v.y, v.z, LAY_TOL);
      }
      mesh.geometry.setAttribute("aLay", new THREE.BufferAttribute(lay, 1)); // event-time
    };
    for (const child of this.group.children) {
      if (tanks.has(child) || !(child instanceof THREE.Mesh)) continue;
      child.updateMatrix();
      bake(child, child.matrix);
      for (const cap of child.children) {
        if (!(cap instanceof THREE.Mesh)) continue;
        cap.updateMatrix();
        bake(cap, m.multiplyMatrices(child.matrix, cap.matrix));
      }
    }
    return phases;
  }

  /** The furniture's build (`a`: the vessels and the pipes' presence, and under the legend's own step
   *  the signs, marks and circles). */
  setViewAlpha(a: number): void {
    this._furnA = a;
    this._applyLegend();
    if (a !== this._alphaSeen) { this._alphaSeen = a; this._pipeA = a; this._dirty = true; }
  }

  /** THE PLANT'S WORDS' PRESENCE, 0..1 — the legend's alpha, which every word the scene draws fades on.
   *  The DOM words over the canvas (`components/PlantLabels.tsx`) read it too, so a name never stands
   *  before the scene's own words: they are one legend, one step of the entry (user, 2026-12-08: the
   *  Community label "is drawn before anything else … its just another label"). */
  wordsAlpha(): number {
    return this._fades.alpha;
  }

  /** The legend's alpha: the furniture's, held at 0 through the entry until the contents stand, then
   *  eased in over `LEGEND_S`. */
  private _applyLegend(): void {
    const la = this._furnA * this._entry.legend();
    if (la !== this._fades.alpha) { this._fades.apply(la); this._dirty = true; }
  }

  /** THE ENTRY and its SUBJECT-ARRIVAL BEAT (the Engine's begin/release contract,
   *  `entryBeatBoundary.test.ts`), armed as the view's layout lands, in four steps (`domain/plantEntry`'s
   *  `PlantEntry`): the vessels fall into place, the pipes lay, then — once the pipes are laid and the
   *  choreography has released the beat — the contents GROW UP FROM THE VESSEL'S BOTTOM to their level
   *  on the shared beat (`entryBeat.entryStep`, eased out), column after column (`entryStarts`), and last
   *  the legend fades in. Then the beads flow. The level they grow to is the measured one, and every later reading lands whole
   *  (rule 10). */
  beginEntry(): void {
    this._entry.begin();
    this._layU.value = this._entry.layFront(this._still);
    this._applyLegend();
    for (const t of this._tanks) { t.onAt = 0; this._entryStep(t); }
    this._dirty = true;
  }

  /** The choreography settled (or there was none) — the contents may grow once the pipes are laid. */
  releaseEntry(): void {
    this._entry.release();
  }

  /** One tank's place in the entry (`PlantEntry.tank`): its vessel's fall, how far above its place it
   *  stands, and how far its contents have grown and their presence. */
  private _entryStep(t: Tank): void {
    const e = this._entry.tank(t.entryStart, t.onAt, this._still, _tankEntry);
    t.land = e.land;
    t.group.visible = t.shown && e.stands;
    const y = t.slot.y + e.lift * t.slot.h;
    if (t.group.position.y !== y) t.group.position.y = y;
    t.entry = e.entry;
    if (e.grow !== t.grow) { t.grow = e.grow; this._placeFill(t, this._levelOf(t)); }
  }

  /** Per frame while the plant is on screen: ease the emphasis and write the materials. Returns
   *  before writing anything while the alpha and every unit hold still. Allocation-free (rule 5). */
  update(dt: number): void {
    const k = emphasisK(dt);
    // The stage light: claimed every frame the subject is a tank (not claiming IS off), at the
    // tank's own eased focus, so the pool arrives with the boost.
    const lit = this._spotTank;
    if (lit && lit.shown) this._spot.claim("supply", _spotPos.set(lit.slot.x, lit.slot.y + lit.slot.h * 0.5, lit.slot.z), SPOT_NORMAL, STAGE_LIGHTS.supply.height, lit.focus);
    let moving = false;
    for (const t of this._tanks) moving = easeUnit(t, k) || moving;
    for (const f of this._frames) moving = easeUnit(f, k) || moving;
    for (const p of this._pipework.pipes) moving = easeUnit(p, k) || moving;
    for (const m of this._ports.units) moving = easeUnit(m, k) || moving;
    // The entry (see beginEntry): the vessels fall, the pipes lay, and the contents' beat runs once
    // the pipes are laid and the choreography has released it.
    if (this._entry.step(dt, this._castKnown, this._still)) {
      this._applyLegend();
      this._layU.value = this._entry.layFront(this._still);
      for (const t of this._tanks) this._entryStep(t);
      moving = true;
    }
    // The beads move every frame they exist; an empty flow writes an empty pool once and rests.
    this._flow.step(dt);
    // The valves: awake while beads ride them or within `wakeS` of a release, eased like emphasis.
    for (const p of this._pipework.pipes) if (p.valve) p.live = false;
    this._flow.forEachLive(this._markLive);
    for (const p of this._pipework.pipes) {
      if (!p.valve) continue;
      if (p.hold > 0) p.hold = Math.max(0, p.hold - dt);
      p.wakeT = p.live || p.hold > 0 ? 1 : 0;
      if (p.wake !== p.wakeT) {
        p.wake += (p.wakeT - p.wake) * k;
        if (Math.abs(p.wakeT - p.wake) < EASE_EPS) p.wake = p.wakeT;
        moving = true;
      }
    }
    // The pulses: bounded timers, run down; a running one rewrites the materials.
    for (let i = 0; i < LIQUID_TANKS.length; i++) {
      if (this._tankPulse[i] > 0) { this._tankPulse[i] = Math.max(0, this._tankPulse[i] - dt); moving = true; }
      if (this._unbPulse[i] > 0) { this._unbPulse[i] = Math.max(0, this._unbPulse[i] - dt); moving = true; }
    }
    // The circles: Issued's epoch fill, Removed's light and its clock.
    if (this._ports.update(dt)) moving = true;
    for (const t of this._tanks) if (t.arrive > 0) { t.arrive = Math.max(0, t.arrive - dt); moving = true; }
    // The beads ride the pipes' alpha, and wait out the entry.
    this._beads.write(this._flow, this._beadPath, this._beadTint, this._beadLen, this._entry.entering ? 0 : this._pipeA);
    this._slosh(dt);
    if (!moving && !this._dirty) return;
    this._dirty = false;
    const a = this._furnA, la = this._fades.alpha, pa = this._pipeA;
    for (const sg of this._signs) (sg.material as THREE.MeshBasicMaterial).opacity = SIGN.op * la;
    if (this._frameLine) (this._frameLine.material as THREE.LineDashedMaterial).opacity = frameOp(this._colors) * la;
    // A STAKED TANK'S LOCK ANSWERS ITS TANK (user, 2026-12-08: "dim/highlight the lock icon as well"):
    // it steps back with the vessel's presence and turns from the words' ink to the accent with its
    // eased focus, the vessel's own two channels — so a lit holder's lock lights with it.
    // A tank's panel states its contents' share, so it never stands before them.
    for (const t of this._tanks) {
      if (t.lock) {
        const m = t.lock.material as THREE.MeshBasicMaterial;
        m.opacity = SIGN.op * la * t.entry * Math.min(1, t.presence + t.focus);
        m.color.copy(this._wordC).lerp(this._accentC, Math.min(1, t.focus));
      }
      if (t.panel) (t.panel.material as THREE.MeshBasicMaterial).opacity = SIGN.op * la * t.entry;
    }
    const boost = FOCUS_ROWS.supply.boost;
    const pulseS = PLANT_LOOK.pulseS, pulseK = PLANT_LOOK.pulse;
    const g = this._light;
    const body = g ? PLANT_LOOK.paperFill : 1;
    const capOp = g ? PLANT_LOOK.capPaper : PLANT_LOOK.cap;
    const rimBase = g ? PLANT_LOOK.glassRimPaper : PLANT_LOOK.glassRim;
    const ringK = g ? PLANT_LOOK.ringPaper : PLANT_LOOK.ring;
    const shineK = g ? PLANT_LOOK.shinePaper : PLANT_LOOK.shine;
    for (const t of this._tanks) {
      if (!t.shown) continue;
      const p = t.presence * a * t.land;
      // The vessel takes the focus; its contents keep their resting light (`ring`, `shine`).
      const lift = t.presence;
      // An entering bead's light: the vessel's rim, outline and glass, never its contents.
      const arrive = PLANT_LOOK.arrive * (t.arrive / PORT.flashS) * t.presence;
      const ring = t.presence + ringK * t.focus + arrive;
      // The vessel turns from the plant's ink to the accent as it takes the focus or a bead.
      const hot = Math.min(1, t.focus + arrive / PLANT_LOOK.arrive);
      t.shellMat.uniforms.uColor.value.copy(this._inkC).lerp(this._accentC, hot);
      t.edgeMat.color.copy(this._inkC).lerp(this._accentC, hot);
      t.trimMat.color.copy(this._inkC).lerp(this._accentC, hot).lerp(this._paleC, 0.45);
      t.shellMat.uniforms.uOp.value = p;
      t.shellMat.uniforms.uRim.value = rimBase * (1 + shineK * t.focus + arrive);
      t.trimMat.opacity = Math.min(1, PLANT_LOOK.trim * ring) * a * t.land;
      // A delegation pulses the outline; a withdrawal with no compartment standing pulses it too.
      const unbPulse = t.gi >= 0 ? this._unbPulse[t.gi] / pulseS : 0;
      const edgePulse = t.gi >= 0 ? Math.max(this._tankPulse[t.gi] / pulseS, t.unb?.visible ? 0 : unbPulse) : 0;
      t.edgeMat.opacity = Math.min(1, PLANT_LOOK.edge * ring * (1 + pulseK * edgePulse)) * a * t.land;
      // The contents arrive on the beat (`entry`), inside a vessel that has landed.
      const pc = t.presence * a * t.entry;
      if (t.unbMat) {
        t.unbMat.opacity = Math.min(1, PLANT_LOOK.unbonding * body * pc * (1 + pulseK * unbPulse));
        t.unbMat.emissiveIntensity = PLANT_LOOK.emissive * lift * (1 + pulseK * unbPulse);
      }
      const plate = t.plate ? PLANT_LOOK.plate : 1;
      t.fillMat.opacity = Math.min(1, (t.frosted ? PLANT_LOOK.frost : PLANT_LOOK.fill) * body) * pc * plate;
      t.capMat.opacity = capOp * pc * plate;
      t.rindMat.uniforms.uOp.value = pc * plate;
      t.fillMat.emissiveIntensity = PLANT_LOOK.emissive * lift * plate;
    }
    const idle = PLANT_LOOK.idle;
    const tubeBody = g ? PLANT_LOOK.tubeBodyPaper : PLANT_LOOK.tubeBody;
    const tubeLit = PLANT_LOOK.tubeLit;
    for (const p of this._pipework.pipes) {
      // A valve run is awake while beads ride it, and while it is the subject's (its focus).
      p.op = Math.min(1, PLANT_LOOK.pipe * (p.presence * p.filterMul + boost * p.focus)) * pa * (p.valve ? idle + (1 - idle) * Math.max(p.wake, p.focus) : 1);
      p.tubeMat.uniforms.uOp.value = p.op;
      // The highlight: a lit pipe's glass fills with its colour — a plain pipe's turning to the accent.
      const lit = p.focus;
      p.tubeMat.uniforms.uBody.value = tubeBody + tubeLit * lit;
      if (p.plain) p.tubeMat.uniforms.uColor.value.copy(this._pipeInkC).lerp(this._pipeLitC, Math.min(1, lit));
    }
    // A header piece follows its pipe while it is lit with the subject, else it stands back.
    const stepBack = 1 - FOCUS_ROWS.supply.back;
    for (const st of this._pipework.pieces) {
      const own = st.own;
      if (!own) continue;
      const p = st.lit ? st.viaPipe ?? own : own;
      st.mat.uniforms.uOp.value = st.lit ? p.op : PLANT_LOOK.pipe * stepBack * pa;
      st.mat.uniforms.uColor.value.copy(p.tubeMat.uniforms.uColor.value);
      st.mat.uniforms.uBody.value = st.lit ? p.tubeMat.uniforms.uBody.value : tubeBody;
    }
    // Each circle arrives with its own side's pipes (`PlantEntry.portIn`), on the furniture's alpha; under a
    // fee line as the subject Removed wears its colour.
    this._ports.write(a * this._entry.portIn(false, this._still), a * this._entry.portIn(true, this._still), boost, this._inkC, this._accentC, this._feeSubject);
  }

  /** Reduced motion: the liquid stands level. */
  setStill(still: boolean): void {
    this._still = still;
  }

  /** The slosh's frame (see `SLOSH`): read the camera's turn, kick every liquid surface, step its
   *  spring and write its slope. Allocation-free (rule 5). */
  private _slosh(dt: number): void {
    sloshKick(this._camera.matrixWorld.elements, this._sloshCam, this._still, _kick);
    for (const t of this._tanks) if (t.slosh) sloshStep(t, _kick, dt, t.fill.scale.y, t.slot.w / 2, t.slot.h, this._still, t.slosh.value);
  }

  /** The theme flip. */
  setColors(c: SceneColors): void {
    this._colors = c;
    this._beads.setColors(c);
    this._restyle();
    this._applySubject(); // the step back is the ground's (`backPaper`)
  }

  /** The identity scene map (network → hue): a fee line and its beads wear their network's hue.
   *  Event-time: construction, a new metagraph set, a theme flip. */
  setSceneColors(map: Readonly<Record<string, number>>): void {
    this._sceneMap = map;
    this._restyle();
  }

  /** Every material's colour for the ground it is on (event-time: construction, a theme flip, a
   *  re-layout). Lines and glass are the structure ink (what hyper's hoops are made of); the contents
   *  are the accent — liquid as it is, the stake frozen toward the pale end of the ground (white on
   *  dark, the page on paper), its unbonding band part-way back. */
  private _restyle(): void {
    for (const sg of this._signs) retintSign(sg, this._colors);
    if (this._frameLine) (this._frameLine.material as THREE.LineDashedMaterial).color.setHex(frameInk(this._colors));
    // THE GROUND IS DECIDED HERE, ONCE PER THEME FLIP: the frame reads `_light` and the look's own
    // numbers, never `isLightGround` again.
    const light = this._light = isLightGround(this._colors);
    this._pipework.fitFill = light ? PLANT_LOOK.fitPaper : PLANT_LOOK.fit;
    this._accentC.setHex(structureInk(this._colors));
    this._wordC.setHex(wordInk(this._colors));
    this._inkC.setHex(this._colors.muted).lerp(this._accentC, light ? PLANT_LOOK.inkTintPaper : PLANT_LOOK.inkTint);
    const ink = this._inkC.getHex();
    if (light) this._pipeInkC.setHex(this._colors.core);
    else this._pipeInkC.setHex(this._colors.muted).lerp(this._accentC, PLANT_LOOK.pipeTint);
    if (light) this._pipeLitC.setHex(this._colors.core); else this._pipeLitC.copy(this._accentC);
    const pale = _pale.setHex(light ? this._colors.bg : this._colors.fg);
    this._paleC.copy(pale);
    // On dark the contents keep only `diffuse` of the lit colour (the rig would wash the level to
    // white); on paper they are ink and keep it all.
    const lit = light ? 1 : PLANT_LOOK.diffuse;
    this._marks.restyle(ink, this._colors.fg);
    for (const t of this._tanks) {
      // The glass is the structure ink; its glint is the pale end of either ground, so on paper it
      // shows only over what the vessel holds.
      t.shellMat.uniforms.uColor.value.setHex(ink);
      t.shellMat.uniforms.uHi.value.copy(pale);
      t.shellMat.uniforms.uSpec.value = light ? PLANT_LOOK.glintPaper : PLANT_LOOK.glint;
      // The rind: white edges on dark, deeper accent edges on paper (thick ice is bluer at its rim).
      t.rindMat.uniforms.uColor.value.setHex(light ? this._colors.core : this._colors.fg);
      if (light) t.rindMat.uniforms.uColor.value.lerp(pale, 0.6);
      t.rindMat.uniforms.uHi.value.copy(pale);
      t.rindMat.uniforms.uRim.value = t.frosted ? PLANT_LOOK.rindFrozen : 0;
      t.rindMat.uniforms.uPow.value = PLANT_LOOK.rindPow;
      t.rindMat.uniforms.uSpec.value = (light ? PLANT_LOOK.glintPaper : PLANT_LOOK.glint) * (t.frosted ? 1 : 0.5);
      const envInt = light ? PLANT_LOOK.envPaper : PLANT_LOOK.env;
      t.fillMat.envMapIntensity = envInt;
      t.trimMat.envMapIntensity = envInt;
      if (t.unbMat) t.unbMat.envMapIntensity = envInt;
      t.shellMat.uniforms.uBody.value = light ? PLANT_LOOK.glassBodyPaper : PLANT_LOOK.glassBody;
      t.shellMat.uniforms.uRim.value = light ? PLANT_LOOK.glassRimPaper : PLANT_LOOK.glassRim;
      t.edgeMat.color.setHex(ink);
      t.trimMat.color.setHex(ink).lerp(pale, 0.45);
      const tone = _tone.setHex(this._colors.core);
      if (t.frosted) tone.lerp(pale, light ? PLANT_LOOK.frozenPaper : PLANT_LOOK.frozen);
      t.fillMat.emissive.copy(tone);
      t.fillMat.color.copy(tone).multiplyScalar(lit);
      t.capMat.color.copy(tone).lerp(pale, t.frosted || !light ? PLANT_LOOK.capLift : PLANT_LOOK.capLiftPaper);
      if (t.unbMat) {
        tone.lerp(_ground.setHex(this._colors.core), PLANT_LOOK.thaw);
        t.unbMat.emissive.copy(tone);
        t.unbMat.color.copy(tone).multiplyScalar(lit);
      }
    }
    // The pipes: structural ink, and a fee line in its network's hue. EVERY OTHER PIPE IS ONE COLOUR
    // (user, 2026-12-05: the staking pipes "the same color as the rest" — they wore a paler frost).
    for (const p of this._pipework.pipes) {
      // The transfers' line is the DAG's, in the structural colour (the spec's: transfer fees join the
      // header in the structural colour).
      const net = p.pipe === "fee.transfers" ? null : feeNetOf(p.id);
      const hue = net != null ? this._sceneMap[net] : undefined;
      p.plain = hue == null;
      p.hue = hue ?? this._pipeInkC.getHex();
      p.tubeMat.uniforms.uColor.value.setHex(p.hue);
      p.tubeMat.uniforms.uBody.value = light ? PLANT_LOOK.tubeBodyPaper : PLANT_LOOK.tubeBody;
      p.tubeMat.uniforms.uRim.value = light ? PLANT_LOOK.tubeRimPaper : PLANT_LOOK.tubeRim;
    }
    for (const st of this._pipework.pieces) {
      const p = st.own;
      if (!p) continue;
      st.mat.uniforms.uColor.value.setHex(p.hue);
      st.mat.uniforms.uRim.value = light ? PLANT_LOOK.tubeRimPaper : PLANT_LOOK.tubeRim;
    }
    // Issued's epoch fill is a live instrument and keeps the accent; Removed's rim is the fee's colour.
    this._ports.restyle(ink, this._accentC);
    this._dirty = true;
  }

  /** Tear the plant down to an empty root (a re-layout, and dispose). */
  private _clear(): void {
    for (const t of this._tanks) {
      t.shellMat.dispose(); t.edgeMat.dispose(); t.fillMat.dispose(); t.capMat.dispose(); t.trimMat.dispose(); t.rindMat.dispose(); t.unbMat?.dispose();
      t.group.removeFromParent();
    }
    for (const f of this._frames) {
      f.slab.removeFromParent();
    }
    this._marks.clear();
    for (const sg of this._signs) disposeSign(sg);
    this._signs = [];
    if (this._frameLine) {
      (this._frameLine.material as THREE.Material).dispose();
      this._frameLine.removeFromParent();
      this._frameLine = null;
    }
    this._pipework.clear();
    this._ports.clear();
    for (const g of this._geo) g.dispose();
    // A re-layout's pipes are new: beads on the old ones are dropped with them.
    this._flow.clear();
    this._tanks = [];
    this._tankBy.clear();
    this._frames = [];
    this._geo = [];
    this._pickables.length = 0;
    this._anchors = new Map();
  }

  dispose(): void {
    this._clear();
    this._beads.dispose();
    this._marks.dispose();
    this._slabMat.dispose();
    this.group.removeFromParent();
  }
}

/** A tank's place in the entry, written per frame (`PlantEntry.tank`, rule 5). */
const _tankEntry = tankEntry();
/** The camera's turn this frame, as the slosh's kick (`sloshKick`, rule 5). */
const _kick = { x: 0, z: 0 };
const _pale = new THREE.Color();
const _ground = new THREE.Color();
const _tone = new THREE.Color();

