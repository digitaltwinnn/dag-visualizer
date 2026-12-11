import * as THREE from "three";
import Stats from "stats.js";
import { useStore, type Mode } from "@/src/store/store";
import { applyClickActions } from "@/src/store/applyClickActions";
import { metagraphById, initNetwork, getNetwork, DEFAULT_META_COLOR, resolveSignerIps } from "@/src/data/network";
import { getBlockWindow, getPastWindow, ledgerSource, onBlockWindow, onPastWindow } from "@/src/data/pastWindow";
import { windowReadsSettled } from "@/src/data/blockReads";
import { REGISTER_BEAT } from "@/src/engine/domain/entryBeat";
import { blockChainOf, blockWindowContinues } from "@/src/data/blockWindow";
import { ledgerLens } from "@/src/data/ledgerStory";
import { reportPoll, touchPoll } from "@/src/data/api";
import { holdFeed } from "@/src/data/feedUse";
import { STALE_FACTOR } from "@/src/data/pollStatus";
import { UNLISTED_ID, UNLISTED_SCENE_HEX_BY_THEME, unlistedLog } from "@/src/data/unlisted";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import { identityMap, identitySceneHex } from "@/src/palette/identity";
import { createScene, type SceneCtx } from "./scene/SceneContext";
import { HyperView, type MetaHubRec } from "./scene/views/HyperView";
import { Globe } from "./scene/Globe";
import { LedgerView } from "./scene/views/LedgerView";
import { TrendsView } from "./scene/views/TrendsView";
import { SupplyView } from "./scene/views/SupplyView";
import { UNLISTED_KEY } from "./domain/ledgerBands";

import { StageLight } from "./scene/objects/StageLight";
import { SceneRig } from "./scene/objects/SceneRig";
import { loadGeoCache, resolveMissing } from "@/src/data/geoResolve";
import { COLORS, POLL, METAGRAPHS } from "@/src/engine/config";
import { BYTE_SCALE_KB, type RailGroup } from "./domain/ledgerLayout";
import { HYPER_TILT, HYPER_TILT_FOCUS } from "./domain/hyperLayout";
import { readSceneColors, type SceneColors, LIGHT_LOOK } from "./sceneColors";
import { setNodeDimTarget, setNodeEnv } from "./scene/objects/NodeFabric";
import { THEME_KEY, parseThemePref, resolveTheme, type Theme } from "@/src/theme/resolve";
import { PITCH_PLAY, VIEW_POLICIES, type ViewPolicy } from "./domain/viewPolicy";
import { sceneFeeds } from "./domain/sceneFeeds";
import { liveArrivals } from "./domain/arrivals";
import { BRIEFING_COVER, BRIEFING_PACE, BRIEFING_RELEASE_MS, BRIEFING_SETTLE_MS, liftSettling } from "./domain/briefing";
import { SHEET_SHIFT_K, chromeShiftPx, sheetShiftPx, stripShiftPx } from "./domain/sheetShift";
import { ChromeBounds } from "./ChromeBounds";
import { FOCI, HOLDER_FIT, HOLDER_FIT_TALL, PLANT_FIT, nodeFraming, cohortFraming, trendFocusPush, trendFit, panRise, plantFit } from "./domain/cameraRig";
import { elevationCap, isDrag, orbitAbout, orbitAllowed, orbitAngles } from "./domain/subjectOrbit";
import { countryFraming } from "./domain/countryShape";
import { R as GEO_R, LAND_H } from "./domain/geoLayout";
import { ledgerNetwork } from "./domain/tickNet";
import { globalPick, pickNetId, viewEntryActions } from "./domain/pickActions";
import { viewNetwork } from "./domain/viewNetwork";
import { ViewTransition, is3D, fleetFaded, fleetHolder, type FleetPlacement, type View3D } from "./domain/viewTransition";
import { clearGapPx, gatherBand, railGapPx, railGapShiftPx, type GatherBand } from "./domain/gatherLayout";
import { calloutRoomShift } from "./domain/calloutPlacement";
import { LADDERS, LEVEL_CARRY, hasLevel, sceneShowsNode, type CohortSel, type CompositionSel, type FocusLevel, type SelectionSnapshot, type ResolverKey } from "./domain/focusLadder";
import { compositionGroups, compositionKey, compositionRows, registerHasSubject } from "@/src/data/composition";
import type { LedgerRegister } from "@/src/store/mode";
import { metaSnapDeepKey } from "@/src/data/types";
import { snapsAtTick } from "@/src/data/anchorLog";
// The tap RECOGNIZER stays here — it is input plumbing. The step it triggers is the
// CameraDirector's (see its header).
import { type Tap, DOUBLE_TAP_SLOP, LONG_PRESS_MS, LONG_PRESS_LINGER_MS, isDoubleTap } from "./domain/tapZoom";
import { auditInstances, findingKey, type InstanceFinding } from "./scene/instanceAudit";
import { CalloutSync, type CalloutState } from "./CalloutSync";
import { Picking } from "./Picking";
import { TrendStackSync, type TrendStackState } from "./TrendStackSync";
import { PlantLabelSync, type PlantLabelRect } from "./PlantLabelSync";
import { feeLineOfNet, holderOf, plantArrangement, type LabelId, type PlantArrangement, type PlantId } from "./domain/plantLayout";
import { HOLDER_TANKS, tankReadings } from "@/src/data/supplyStocks";
import type { SupplyReading } from "@/src/data/holderGroups";
import { payerlessNets, supplyEvents } from "@/src/data/supplyEvents";
import { epochClock } from "@/src/data/supplyStaking";
import { lastFeeAt, settledWindow } from "@/src/data/supplyWindow";
import { sentPlacement, tankPlacement, unbondingFractions } from "@/src/data/holderCards";
import type { Unbonding } from "@/src/data/unbonding";
import type { PlaceOf } from "@/src/data/supplyTransfers";
import type { HolderPartition, MetagraphWallet } from "@/src/data/holderGroups";
import { STAKING_TANKS, type HolderGroup, type LiquidTank, type StakingTank } from "@/src/data/supplyFacts";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { fitDistance, focusDepth, stackPoses, windowCount } from "./domain/trendStack";
import { stackRoster } from "@/src/data/trendScope";
import { DevTunePanel } from "./DevTunePanel";
import { CameraDirector } from "./CameraDirector";
import type { TickNetSel, GlobalSnapshot, NodeRow, PickDescriptor, SnapshotExact } from "@/src/data/types";
import type { ClusterNode, DagCore, GeoMap, RouteMetagraph } from "@/src/data/types";
import { breakpointOf } from "@/src/data/breakpoint";


// View-transition staging plane (the gather grids the nodes fly to at the top of the viewport).
// GATHER_DIST is the plane's depth in front of the camera; WHERE the band sits and how wide it
// may run is `gatherBand` (domain/gatherLayout), which measures the HUD rather than guessing —
// the top edge lines up with the rail cards' own top, and the band spans the whole viewport
// when the rails are hidden (user, 2026-08-12). Camera-anchored, so it reads the same at any pose.
/** How often the dev instance audit sweeps — every Nth frame, one mesh per sweep. ~1s of coverage
 *  per mesh at 60fps, which finds a corrupt buffer promptly while costing nothing measurable. */
const AUDIT_EVERY = 15;
/** The blur the out-of-focus structure saturates to in Hypergraph while a metagraph is the subject
 *  (see the frame's depth-of-field block for the number's history). */
const DOF_MAX = 0.14;
/** Dev, or `?audit` in any build — the `?stats` idiom, so a deployed instance can be checked
 *  without shipping the pass to every visitor. */
const AUDIT_ON =
  process.env.NODE_ENV === "development" ||
  (typeof window !== "undefined" && /[?#&]audit/.test(window.location.search + window.location.hash));

const GATHER_DIST = 34;

// id[] -> { id: sceneColorNumber }, resolved through the identity map (Task 1). The scene
// layer never imports the TS generator — the Engine owns the map and hands scene colors
// over as plain data.
// localStorage throws in a hardened/private context; a missing pref is the System state, which is
// exactly what parseThemePref answers for null — so a failed read degrades to System, not to a crash.
const safeRead = (key: string): string | null => {
  try { return window.localStorage.getItem(key); } catch { return null; }
};

const sceneColorsFor = (ids: string[], theme: Theme): Record<string, number> => {
  const out: Record<string, number> = {};
  // identityMap ASSIGNS the hues (the guard-band walk over the whole id set), so it still runs;
  // only each hue's L/C themes, which is what identitySceneHex(id, theme) resolves.
  for (const [id] of identityMap(ids)) out[id] = parseInt(identitySceneHex(id, theme).slice(1), 16);
  // The unlisted pseudo-network rides every map with its NEUTRAL gray (one home: unlisted.ts,
  // 2026-08-08) — so the lane/band/ribbon/tile machinery colors it like any catalog id and the
  // scene needs no special case (ByteBar/Ribbons' UNLISTED_KEY→neutral branch was retired with
  // this). Harmless in maps whose consumer never draws it (HyperView's hub map).
  out[UNLISTED_ID] = UNLISTED_SCENE_HEX_BY_THEME[theme];
  return out;
};

// loadGeoCache/resolveMissing are real typed TS (src/data/geoResolve.ts) — aliased here only
// for the shorter call-site names used below, no cast needed.
const loadGeo = loadGeoCache;
const resolveGeo = resolveMissing;

// Camera presets + framing math + the global CAM_ZOOM dolly all live in ./domain/cameraRig —
// pure, allocation-free (writes into caller-provided out structs); the Engine only orchestrates.

// Imperative engine: owns the scene, the Hypergraph + globe, the render loop, the
// camera-focus tweens, and the command surface React drives via the store. Ports
// main.js's render loop + ui.js's camera focus, decoupled from any DOM/panels.
export class Engine {
  /** The subject callout's per-frame placement — see CalloutSync. */
  private callout!: CalloutSync;
  /** The raycast, the hover channels and the click's table — see Picking. */
  private picking!: Picking;
  /** The trend view's chart planes, projected per frame — see TrendStackSync. */
  private trendStack!: TrendStackSync;
  /** This frame's clamped delta (slowmo applied) — read by the DOM-side projectors. */
  private _frameDt = 0;
  /** The dev tuning panel (?tune / the dev switch) — see DevTunePanel. */
  private devTune!: DevTunePanel;
  /** Camera motion — pose tweens and the double-tap dolly. See CameraDirector. */
  private cam!: CameraDirector;
  private ctx: SceneCtx;
  private layers: HyperView;
  private globe: Globe;
  private ledger: LedgerView;
  /** The trends view's WebGL half — its ground grid, and nothing else (scene/views/TrendsView). */
  private trends: TrendsView;
  /** The Supply view's plant — tanks, bracket frames, scale lines (scene/views/SupplyView). */
  private plant: SupplyView;
  /** The plant's DOM readouts, projected per frame — see PlantLabelSync. */
  private readonly plantLabels = new PlantLabelSync();
  // THE stage light — one shared SpotLight the focused view CLAIMS per frame (scene/objects/
  // StageLight). Constructed after the scene exists, so it is assigned in the constructor.
  private _stageLight!: StageLight;
  // THE LIGHTING RIG — the app's one ambient + three-point directional set (scene/objects/SceneRig).
  // Sibling of the StageLight: that one is a CLAIM (one subject, strongest wins), this one a BLEND
  // (every view lights the scene, weighted by the same per-view presences).
  private _rig!: SceneRig;
  private _ledgerDirty = false; // rebuild the ledger geometry next frame (set on data events)
  // The frame timer — THREE.Timer (THREE.Clock was deprecated in r180). Unlike Clock it must be
  // updated once per frame before reading the delta; the render loop does that.
  private clock = new THREE.Timer();
  private raf = 0;
  private disposed = false;
  private _dofTmp = new THREE.Vector3();
  /** Scratch for the follow-spot's per-frame anchor hand-off (Globe records → HyperView's claim). */
  private _stageNodeTmp = new THREE.Vector3();
  // The multi-leader's scratch + state (rule 5: allocated once). `_calloutNodeAnchor` is set by
  // _hyperCalloutAnchor: only the NODE branch anchors a machine, and only a machine has sibling
  // layer beads to point at.
  // Geo callout anchors, cached EVENT-TIME (latLonToVec3 allocates and ring extraction is
  // heavy — neither may run per frame): the node anchor recomputes when the pick REFERENCE
  // changes, the country centroid when the cc string does; the cohort dir is already
  // event-time in Globe and read through its getter.

  private mode: Mode = "hyper";
  // This frame's view-policy row (domain/viewPolicy.ts), resolved once in _integrateInputs and
  // read by every later phase this frame — a table-row reference, no allocation.
  private _policy: ViewPolicy = VIEW_POLICIES.hyper;
  private filter = "all";
  /** The network committed INSIDE the pinned tick, and that tick's ordinal — the two inputs of
   *  `ledgerNetwork`, bridged from the store so the chamber's lens resolves
   *  against the ledger's own network rather than the app filter (2026-10-02). */
  private tickNet: TickNetSel | null = null;
  private snapOrd: number | null = null;
  private _hoverFilter: string | null = null; // previewed filter (chip/hub hover); drives the core dim
  private country: string | null = null;
  // Committed cohort (city×provider) selection, mirrored from the store — read by
  // `_handleClick`'s `clickActions` call (kept in sync by the subscription below; Task 3 also
  // reads it for camera resolution).
  private cohortSel: CohortSel | null = null;
  private morph = 0; // 0 = hypergraph, 1 = globe (eased each frame)
  private _hyperSpinY = 0; // shared hyper-structure spin angle (globe group + root + core, in lockstep)
  // The shared structure TILT, eased per frame: HYPER_TILT at rest → HYPER_TILT_FOCUS while a
  // metagraph is committed (the structure flattens so the side-on hub pose sees horizontal discs).
  private _hyperTiltX = HYPER_TILT;

  // The ONE view-transition state machine (domain/viewTransition). Every 3D↔3D view switch runs the
  // staged gather choreography through it; the render loop advances it + feeds the furniture alphas,
  // and the boundary (tick() true once) applies the destination layout while the nodes are gathered.
  private transition = new ViewTransition();
  private _gatherO = new THREE.Vector3(); // scratch: staging-plane origin (world), per frame
  private _gatherR = new THREE.Vector3(); // scratch: staging-plane right (world)
  private _gatherU2 = new THREE.Vector3(); // scratch: staging-plane up (world)
  private _gatherBand: GatherBand = { topFrac: 0, halfWidthFrac: 0, heightFrac: 0 }; // scratch: the measured band
  private _pendingBoundary: Mode | null = null; // destination whose layout applies at the boundary
  private _sceneView: View3D | null = null; // the 3D view whose layout the scene draws — adopted at the boundary (`_syncSceneNode`)
  // The DOC overlay's deferred bare-stage hide: armed by the doc fold, applied by the frame loop
  // the first frame the transition is past its OUT phase (see the tick site).
  private _docHideArmed = false;
  // The DOC overlay's half of the fleet fade, once the hide above has actually fired. The other
  // half is the destination view's `fleet` policy row, and `_fleetFade` below is the one place
  // the two compose (domain/viewTransition.fleetFaded) — so closing About over a view that PARKS
  // the fleet can't hand it back, and closing it over one that places it always does.
  private _docFleetFaded = false;
  // Set when a 3D→3D retarget reverses straight back to its origin mid-OUT (no boundary will
  // fire, so the held camera never replays a mid-flight commit) — re-resolve focus once the
  // transition settles. See _integrateInputs' completion-edge check below.
  private _resettleFocus = false;
  private _wasTransitionActive = false; // last frame's transition.active(), for the completion-edge check

  private geoMap: GeoMap = {};
  private dagCore: DagCore | null = null;
  private metaData: RouteMetagraph[] | null = null;
  // Metagraph ids with locatable nodes (selectable hubs); null until counts load (all allowed).
  // EMPTY until the live directory answers, never null ("all active"): before data no hub is
  // clickable, and none is drawn (`setMetaPresent`, 2026-10-25 — the real data decides).
  private _activeMetaIds: Set<string> | null = new Set();
  private _sceneFeedHolds: (() => void)[] = [];
  private _lastFlashOrdinal = -1; // de-dupes the core flash to genuinely new global snapshots
  /** THE SUPPLY BEADS' ENTRY (see `_syncSupplyFlow`): whether a view with `show.supplyPlant` is
   *  current, the newest global ordinal known when it was entered (null until the live buffer has
   *  answered — then its newest), and the globals whose trains already left. Only an exact read that
   *  ARRIVES for a newer global releases beads; the reads already held, and the backlog of the
   *  buffered window, feed the card's totals alone. */
  private _supplyIn = false;
  /** The holders' metagraph wallets and address→group lookup the fee events read (`_feePayers`). */
  private _feeHolders: HolderPartition | null | undefined = undefined;
  private _metaWallets: readonly MetagraphWallet[] | undefined;
  private _groupOf: ((address: string) => HolderGroup) | undefined;
  /** The address → group and tank lookup the bus events are classified with (same event-time build). */
  private _placeOf: PlaceOf | undefined;
  private _supplyEntryOrd: number | null = null;
  private readonly _supplyReleased = new Set<number>();
  // The focused metagraph's hub record, cached on filter/mode change — kills the per-frame
  // `metas.find` the DoF read used to do every frame (Task 15 allocation fix).
  private _dofMeta: MetaHubRec | null = null;
  /** The blur's eased level, and the subject it last stood on — whether it was the DAG, and its
   *  identity hue — kept through the fade after the subject is released. */
  private _dofMix = 0;
  private _dofDag = false;
  private _dofHue = 0;
  private _warnedUnbaked = false;

  // Land-sphere hit scratch for the scene country hover/click (ray→sphere analytically —
  // the sphere is rotation-invariant, so no mesh raycast is needed).
  private canvas: HTMLCanvasElement;
  private onClick = (e: MouseEvent) => this._handleClick(e);
  private onMove = (e: MouseEvent) => {
    this._globeDragMove(e);
    this._panMove(e);
    this._handleMove(e);
  };
  // ── A DRAG ORBITS THE SUBJECT (domain/subjectOrbit.ts has the design; viewPolicy
  // .dragOrbitsSubject the gate). OrbitControls' rotate is OFF in that view, so the one-pointer
  // drag is this: armed on a solo press while no flight runs, a drag once it travels past the
  // slop, each move's delta a rigid turn of the camera's (pos, target) pair about the committed
  // subject's own position — the node's chip, the cohort's centroid, the country's — else the
  // globe centre. The pair moves as OrbitControls would move it, so `_freeOrbit` claims the camera
  // exactly as its `start` did, `sceneDragging` and the hint's cause ride it, and `_handleClick`'s
  // travel gate keeps the release from picking. A second pointer is a pinch and ends it;
  // OrbitControls still dollies the pinch and the wheel toward the (moved) target.
  private _gDrag: { x: number; y: number; on: boolean } | null = null;
  // ── A FINGER'S VERTICAL TRAVEL SLIDES A PITCH-LOCKED VIEW (viewPolicy.pitchLocked, the Supply
  // plant): the stock orbit still turns it sideways, its pitch is pinned (the camera phase), and a
  // solo touch drag's vertical part moves the camera and its look-at up or down together, inside
  // the plant's own height (`cameraRig.panRise`). `_panY` is the finger's last height while armed.
  private _panY: number | null = null;
  private _lockedPolar: number | null = null;
  private _panMove(e: MouseEvent): void {
    if (this._panY == null) return;
    if (this._ptrDown !== 1 || this.cam.flying || this.transition.active()) { this._panY = null; return; }
    if (!isDrag(e.clientX - this._downX, e.clientY - this._downY)) return;
    const cam = this.ctx.camera, tgt = this.ctx.controls.target;
    const span = this.plant.heightSpan();
    const rise = panRise(e.clientY - this._panY, cam.position.distanceTo(tgt), cam.fov, this.canvas.clientHeight, tgt.y, span[0], span[1]);
    this._panY = e.clientY;
    cam.position.y += rise;
    tgt.y += rise;
  }
  private readonly _pivot = new THREE.Vector3();
  private readonly _oPos = new THREE.Vector3();
  private readonly _oTgt = new THREE.Vector3();
  private _ccPivot: { cc: string; ok: boolean; dir: THREE.Vector3 } = { cc: "", ok: false, dir: new THREE.Vector3() };
  private _globeDragMove(e: MouseEvent): void {
    const g = this._gDrag;
    if (!g) return;
    if (e.buttons === 0) { this._globeDragEnd(); return; }
    if (!g.on) {
      if (!isDrag(e.clientX - this._downX, e.clientY - this._downY)) return;
      g.on = true;
      this._freeOrbit = true; // the hand holds the camera (the SCENE⇄HUD toggle then leaves it)
      const st = useStore.getState();
      if (!st.sceneDragging) {
        st.setSceneDragging(true);
        st.setMotionCause({ kind: "orbit" });
      }
    }
    this._dragPivot(this._pivot);
    const cam = this.ctx.camera, tgt = this.ctx.controls.target;
    orbitAbout(cam.position, tgt, this._pivot, orbitAngles(e.clientX - g.x, e.clientY - g.y, this.canvas.clientHeight), this._oPos, this._oTgt);
    const pol = VIEW_POLICIES[this.mode];
    if (orbitAllowed(this._oPos, this._oTgt, pol.minCamAlt, elevationCap(pol.minPolarAngle))) {
      cam.position.copy(this._oPos);
      tgt.copy(this._oTgt);
    }
    g.x = e.clientX;
    g.y = e.clientY;
  }
  private _globeDragEnd(): void {
    const g = this._gDrag;
    this._gDrag = null;
    if (!g?.on) return;
    useStore.getState().setSceneDragging(false);
  }
  /** The drag's pivot, in WORLD space: the finest committed subject's own anchor — the same
   *  resolution the subject callout points at — else the globe centre. */
  private _dragPivot(out: THREE.Vector3): void {
    const st = useStore.getState();
    const p = st.inspect;
    const lift = GEO_R + LAND_H;
    let ok = false;
    if (p && "geo" in p && this.globe.selectedNodeAnchor(out)) ok = true;
    else if (st.cohort && this.globe.cohortAnchorDir) { out.copy(this.globe.cohortAnchorDir).multiplyScalar(lift); ok = true; }
    else if (this.country != null) {
      const c = this._ccPivot;
      if (c.cc !== this.country) { c.cc = this.country; c.ok = this.globe.countryAnchorDir(this.country, c.dir); } // event-time
      if (c.ok) { out.copy(c.dir).multiplyScalar(lift); ok = true; }
    }
    if (!ok) { out.set(0, 0, 0); return; }
    this.globe.group.localToWorld(out); // the globe's aim, read for a gesture's pivot. render-state OK
  }
  // Leaving the canvas (onto a card/rail) stops pointermoves, so transient hovers would
  // otherwise linger — clear them all at the boundary.
  private onLeave = () => this.picking.clearHover();
  // DRAG SUPPRESSION: a "click" that ends a camera-orbit drag must pick NOTHING (with the floor
  // planes pickable, almost every orbit would otherwise end by committing a layer + a camera
  // flight). Record where the pointer went down; _handleClick ignores clicks that travelled
  // further than a small threshold, and _handleMove skips hover-picking while the button is held
  // (no highlight flicker mid-orbit). A stationary click keeps full pick behaviour.
  private onDown = (e: PointerEvent) => {
    this._downX = e.clientX;
    this._downY = e.clientY;
    this._ptrDown++;
    // A stale eat-flag would swallow the NEXT real click, so every gesture starts clean.
    this._eatClick = false;
    this._panY = VIEW_POLICIES[this.mode].pitchLocked && breakpointOf(window.innerWidth) === "phone" && e.pointerType === "touch" && this._ptrDown === 1 ? e.clientY : null;
    // The subject orbit arms on a SOLO primary press (above); a second pointer ends it.
    if (this._ptrDown > 1) this._globeDragEnd();
    else if (VIEW_POLICIES[this.mode].dragOrbitsSubject && (e.pointerType !== "mouse" || e.button === 0) && !this.transition.active() && !this.cam.flying) {
      this._gDrag = { x: e.clientX, y: e.clientY, on: false };
    }
    // ── Long-press = touch's hover (domain/tapZoom's LONG_PRESS_MS — its note has the design).
    // Armed only for a SOLO touch; a second finger, travel past the fingertip slop (checked in
    // _handleMove, where the moves arrive) or the release disarms it. On fire it runs the one
    // hover path at the press point — `buttons: 0` so _handleMove's mid-drag gate lets a held
    // finger through this one deliberate route.
    this._lpCancel();
    if (e.pointerType !== "mouse" && this._ptrDown === 1) {
      this._lpTimer = setTimeout(() => {
        this._lpTimer = undefined;
        if (this._ptrDown !== 1 || this.transition.active()) return;
        this._lpFired = true;
        this._handleMove({ clientX: this._downX, clientY: this._downY, buttons: 0 } as MouseEvent);
      }, LONG_PRESS_MS);
    }
    if (this._ptrDown > 1) {
      // Two fingers down is a pinch, not a tap pair: drop any half-recognized pair, and drop a
      // running step too — pinch dollies the same axis, and the two would fight for 0.4s. A
      // single-finger orbit is left alone (it rotates, it doesn't dolly) and a pan re-anchors for
      // free, because the step measures against the live `controls.target` every frame.
      this._lastTap = null;
      this.cam.cancelZoom();
      this._lpCancel(); // two fingers is a pinch — never a press
    }
  };
  private _downX = 0;
  private _downY = 0;
  // ── Double-tap zoom (domain/tapZoom) ──────────────────────────────────────────
  // TOUCH ONLY (the `pointerType` gate below, the `RailScroll` idiom): a mouse already has the
  // wheel, and a double CLICK would fight click-select — the second click of the pair would toggle
  // off what the first committed.
  private _ptrDown = 0; //             pointers currently down, for the multi-touch invalidation
  private _lastTap: Tap | null = null; // the unpaired tap waiting for its partner
  private _eatClick = false; //        set when a pair fires; `_handleClick` spends it
  private _lpTimer: ReturnType<typeof setTimeout> | undefined; // the armed long-press
  private _lpFired = false; //         a preview is standing (eat the release click, then linger)
  private _lpLinger: ReturnType<typeof setTimeout> | undefined; // the post-release read window
  private _lpCancel = () => {
    if (this._lpTimer !== undefined) clearTimeout(this._lpTimer);
    this._lpTimer = undefined;
  };
  private onCancelTap = () => {
    this._ptrDown = 0;
    this._lastTap = null;
    this._lpCancel();
    this._lpFired = false;
  };
  private onUp = (e: PointerEvent) => {
    this._globeDragEnd();
    const solo = this._ptrDown === 1; // a pinch's two ups are not two taps
    this._ptrDown = Math.max(0, this._ptrDown - 1);
    this._lpCancel();
    if (e.pointerType === "mouse") return;
    if (this._lpFired) {
      // The press previewed; the release must neither COMMIT (hovers preview, never commit —
      // rule 9) nor start a tap pair. The preview outlives the finger by the read window — the
      // fingertip covered the tooltip while pressed — then clears like a mouse-leave.
      this._lpFired = false;
      this._eatClick = true;
      this._lastTap = null;
      if (this._lpLinger !== undefined) clearTimeout(this._lpLinger);
      this._lpLinger = setTimeout(() => this.picking.clearHover(), LONG_PRESS_LINGER_MS);
      return;
    }
    // A tap is a touch that didn't travel — same fingertip tolerance the pair itself gets.
    if (!solo || Math.hypot(e.clientX - this._downX, e.clientY - this._downY) > DOUBLE_TAP_SLOP) {
      this._lastTap = null;
      return;
    }
    const now: Tap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (isDoubleTap(this._lastTap, now)) {
      this._lastTap = null; // a pair is spent — a third tap starts a fresh first one
      // ⚠️ THE SECOND TAP MUST NOT PICK. `click` fires after this handler, and while a scene click
      // never deselects a NODE, hub / country / cohort / tile / band clicks all TOGGLE — so an
      // unsuppressed second tap would undo exactly what the first one just committed.
      this._eatClick = true;
      this.cam.tapZoom();
      return;
    }
    this._lastTap = now;
  };

  private unsub: Array<() => void> = [];
  private metaTimer: ReturnType<typeof setInterval> | undefined;
  // Trailing debounce for the direct-manipulation signal (see the constructor's controls
  // listeners): wheel-zoom fires start/end per notch, so `sceneDragging` only drops after a
  // quiet 350ms. A POINTER gesture doesn't wait for it — see `_onPointerRelease`.
  private _dragEndT: ReturnType<typeof setTimeout> | undefined;
  // Store mirror for the rails-hidden camera lean — _tweenTo composes railsLean into every
  // dolly-eligible destination while it holds (see the subscription note). Seeded at boot.
  private railsHidden = false;
  private _leansOnRails(): boolean {
    return this.railsHidden && breakpointOf(window.innerWidth) === "desktop";
  }
  // The user holds the camera (a free orbit/dolly since the last pose flight) — the SCENE⇄HUD
  // toggle then leaves it alone. Set by _onControlsStart, cleared by _resolveFocus and setMode.
  private _freeOrbit = false;
  // The running flight moves the camera but not the subject (the rails toggle's lean, the
  // aspect re-frame) — CalloutSync keeps the label up through it instead of the flight blackout.
  private _sameSubjectFlight = false;
  private _onControlsStart = () => {
    // A user gesture CLAIMS the camera (2026-09-11): any orbit/dolly marks the pose as freely
    // held, and the SCENE⇄HUD toggle then leaves the camera alone (see the railsHidden branch)
    // instead of flying it back to the canonical pose. Cleared by _resolveFocus — the next
    // real pose flight re-takes the camera for the pose system. Auto-rotate never fires this
    // (it is frame-driven), so resting drift keeps the designed lean behaviour.
    this._freeOrbit = true;
    clearTimeout(this._dragEndT);
    this._dragEndT = undefined;
    const st = useStore.getState();
    if (!st.sceneDragging) {
      st.setSceneDragging(true);
      st.setMotionCause({ kind: "orbit" }); // the hint's cause for a drag: the reader's own hand
    }
  };
  private _onControlsEnd = () => {
    clearTimeout(this._dragEndT);
    this._dragEndT = setTimeout(() => {
      this._dragEndT = undefined;
      useStore.getState().setSceneDragging(false);
    }, 350);
  };
  // ⚠️ THE DEBOUNCE IS FOR THE WHEEL, AND A DRAG MUST NOT PAY IT (user, 2026-08-13 — "there is a
  // slight delay before it re-appears"). A wheel gesture has no end: OrbitControls dispatches
  // start+end synchronously PER NOTCH, so only a quiet window can say the hand is done, and 350ms
  // of it sat in front of every fade-back. A drag's end is known exactly — the pointer lifting —
  // so this handler collapses the wait to zero for that case, leaving the debounce to the one
  // input that needs it.
  //
  // It is gated on a PENDING drop rather than on `sceneDragging`, which is what keeps a pinch
  // intact: lifting one finger of two makes OrbitControls re-dispatch `start` for the remaining
  // pointer (its own document-level handler runs before this window-level one), so `_onControlsStart`
  // has already cleared the timer and this is correctly a no-op. Only a gesture that really ended
  // leaves a timer standing.
  private _onPointerRelease = () => {
    this._globeDragEnd(); // a release off the canvas ends the globe drag too
    if (this._dragEndT === undefined) return;
    clearTimeout(this._dragEndT);
    this._dragEndT = undefined;
    useStore.getState().setSceneDragging(false);
  };
  private onResize = () => {
    this.ctx.resize?.();
    this._canvasBoxOk = false;
    // RE-FRAME ON A MATERIAL ASPECT CHANGE (2026-09-03, closing the portrait-fit gap): the
    // aspectFit lever composes the live aspect into every pose, but resize alone only writes the
    // projection — so rotating a phone held the landscape framing until the next commit. A
    // debounced, thresholded re-resolve runs the ladder walk again at the new aspect: the 4%
    // gate means a desktop window nudge (same-pose → the commit NUDGE's bob) never fires, while
    // a rotation (aspect roughly inverts) always does. Skipped mid-transition — the boundary
    // re-derives the pose itself, and tweenTo is a no-op under holdCamera anyway.
    if (this._resizeReframeT !== undefined) clearTimeout(this._resizeReframeT);
    this._lpCancel();
    if (this._lpLinger !== undefined) clearTimeout(this._lpLinger);
    this._resizeReframeT = setTimeout(() => {
      this._resizeReframeT = undefined;
      const relaid = this._relayPlant();
      const aspect = this.ctx.camera.aspect;
      // A plant that changed arrangement takes its other pose, whatever the aspect did.
      if (!relaid && Math.abs(aspect - this._framedAspect) / this._framedAspect < 0.04) return;
      this._framedAspect = aspect;
      if (VIEW_POLICIES[this.mode].canvas && !this.transition.active()) {
        this._resolveFocus();
        this._sameSubjectFlight = true; // an aspect re-frame moves the camera, never the subject
      }
    }, 250);
  };
  private _resizeReframeT: ReturnType<typeof setTimeout> | undefined;
  /** The plant's arrangement on screen: tall on a phone, wide everywhere else. */
  private _plantArrangement: PlantArrangement = "wide";
  /** RE-LAY THE PLANT WHEN THE SCREEN CHANGES TIER (event-time: a resize settled). The view keeps its
   *  levels, its unbonding and its subject across a re-layout; what the Engine feeds it is fed again.
   *  True when the arrangement changed. */
  private _relayPlant(): boolean {
    const next = plantArrangement(breakpointOf(window.innerWidth));
    if (next === this._plantArrangement) return false;
    this._plantArrangement = next;
    this.plant.setLayout(PLANT_FEE_NETS, next);
    this.plant.setSceneColors(this._sceneColorMap);
    this.plant.setPayerless(payerlessNets(PLANT_FEE_NETS, this._metaWallets));
    this._syncPlantClock();
    return true;
  }
  /** THE PHONE SHEET'S SHIFT (`domain/sheetShift.ts`): the eased offset, in px, and what the camera
   *  was last given — so the projection is rewritten only when the shift, or the canvas, moved. */
  private _sheetShift = 0;
  /** Read per frame (a MediaQueryList's `matches` is live and allocation-free). */
  private _reduceMotion: MediaQueryList =
    typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : ({ matches: false } as MediaQueryList);
  private _sheetShiftApplied = 0;
  // The HUD bars' edges, read once for every engine consumer (`ChromeBounds`): the framing shift
  // here and the callout's placement.
  private _chrome = new ChromeBounds();
  private _chromeShift(): number {
    const c = this._chrome.read();
    // With the band in the lane the bar's bottom edge already includes an open row; without it
    // (the phone) the row pushes on its own — the bottom sheet's rule, mirrored.
    return c.bandOn ? chromeShiftPx(c.top, window.innerHeight - c.bandTop) : stripShiftPx(c.strip, window.innerHeight);
  }
  private _sheetShiftW = 0;
  /** The framing centre's sideways shift into the rail gap (px), eased, and the value last applied. */
  private _gapShift = 0;
  private _gapShiftApplied = 0;
  // The level camera's LENS SHIFT (viewPolicy.levelLens): the fit's px over the canvas height it was
  // solved for (`_lensFrac`), eased on the same clock as the others (`_lensShift`, px).
  private _lensFrac = 0;
  /** THE HOLDER FRAMING'S ROOM FOR ITS CALLOUT (px, `calloutPlacement.calloutRoomShift`): how far the
   *  framed column stands left of the gap's middle so the label fits on its right. 0 at the plant's
   *  own pose; applied with the gap shift, so only where `viewPolicy.railGapCentre` reads. */
  private _roomShift = 0;
  private _lensShift = 0;
  private _lensShiftApplied = 0;
  private _sheetShiftH = 0;
  /** The Briefing's lift on a phone: standing, and until when it outlives the tour (`BRIEFING_RELEASE_MS`). */
  private _lifting = false;
  private _liftHeldUntil = 0;
  /** Where the lift stood when it let go and when it did, while it eases out (`liftSettling`). */
  private _settleFrom: number | null = null;
  private _settleAt = 0;
  /** The aspect the current pose was resolved at — seeds from the boot camera, updated per re-frame. */
  private _framedAspect = typeof window !== "undefined" ? window.innerWidth / Math.max(1, window.innerHeight) : 16 / 9;
  // FPS/ms monitor — dev only, or in prod via `?stats`/`#stats` for ad-hoc checks, so
  // it never shows for real users. Click the panel to cycle FPS → ms → MB.
  private stats?: Stats;
  // Transition slow-motion — dev only, or via `?slowmo=4` in prod (like ?stats): scales the
  // choreography clock so mid-flight states are screenshotable WITHOUT hand-stretching the
  // DUR_* constants in source (spec C#4 — three separate hand-stretch-and-revert rounds).
  // Clamped to [0.1, 20]; applies to the transition machine AND the camera tween while a
  // transition is live, so the flight and the camera stay in sync. Values <1 SPEED UP the
  // choreography instead (e.g. `?slowmo=0.3` for a quick UI/UX pass — the ~3.9s 3D↔3D switch
  // completes in ~1.2s) — dt is divided by `_slowmo` at both call sites, so a fraction grows dt.
  // No param → stays 1 → the whole mechanism is a no-op, so the parse itself is the dev/prod gate
  // (unlike `stats`, which toggles a visible DOM panel and so needs an explicit environment check).
  private _slowmo = 1;
  /** The choreography clock's divisor: `?slowmo`, and the Briefing's faster pace while it runs. */
  private _choreoScale(): number {
    return useStore.getState().briefing != null ? this._slowmo / BRIEFING_PACE : this._slowmo;
  }
  /** `?clickdebug` — log why each click resolved as it did. Dev instrument; see the parse site. */
  private _clickDebug = false;
  // The live-tuning panel's handle (devTune.ts) — dev tooling, disposed with the engine.
  // Its dev-only DOM switch (user, 2026-08-18 — "can't we just add a switch and show it only for
  // dev?"). `?tune` still opens the panel anywhere, which is what makes it usable against a
  // DEPLOYED build; the switch is the everyday route and exists in `next dev` alone, so nothing
  // here reaches a real user. It sits beside the stats panel bottom-left, outside the four HUD
  // zones — dev chrome is not view chrome, and the same reasoning that keeps Stats out of React
  // keeps this out of it. Grayscale only, per the colour rule: dev tooling states nothing about
  // the palette.
  // Fired once, after the first frame actually renders (see start()'s loop) — lets callers
  // (SceneCanvas → store.engineReady) know the scene has painted, not just constructed.
  private _onReady?: () => void;
  // Fired once the hypergraph scene is structurally complete — metagraph nodes AND the DAG core's
  // own validator nodes both placed. SceneCanvas → store.sceneReady, which holds the boot overlay
  // until then (a fully-formed reveal, no node pop-in). Tracked via the two _*NodesPlaced flags.
  private _onSceneReady?: () => void;
  private _metaNodesPlaced = false;
  private _coreNodesPlaced = false;

  // ---- theme -------------------------------------------------------------------------------
  // The resolved theme the SCENE currently wears. Resolved at construction from the same two
  // inputs ThemeController reads (stored pref + the media query), because the store's own `theme`
  // may not have been corrected yet when the engine is built; kept current by _refreshTheme.
  private _theme: Theme = "dark";
  // The ONE structural palette object every scene module was threaded at construction. A theme
  // flip mutates it IN PLACE (Object.assign), so every per-frame reader repaints next frame with
  // no call at all — only the construction-time captures need the _colorConsumers fan-out.
  private _colors!: SceneColors;
  // The ONE identity scene map, likewise threaded once and mutated in place. Holds every config
  // metagraph, every live one, "dag" and "unlisted".
  private _sceneColorMap!: Record<string, number>;
  // Adapters holding construction-time captures of either palette. Registered once, in
  // construction order; a flip calls both setters on each.
  private _colorConsumers: {
    setColors(c: SceneColors): void;
    setSceneColors(m: Record<string, number>): void;
  }[] = [];
  // The dark mark pass's gain on the view policy's bloom strength: 1 on dark. On paper it is
  // `LIGHT_LOOK.bloomMul`, which is 0 — a highpass keeps what is brighter than its threshold, and
  // a ~0.94-L page clears any threshold by itself, so a highpassed bloom returns a blurred copy of
  // the PAGE and lifts every dark mark toward white (measured 2026-08-21). Paper's marks halo
  // through `renderFrame`'s own paper branch instead (`LIGHT_LOOK.sel*`), which reads none of this.
  private _bloomMul = 1;

  constructor(canvas: HTMLCanvasElement, onReady?: () => void, onSceneReady?: () => void) {
    this.canvas = canvas;
    this._onReady = onReady;
    this._onSceneReady = onSceneReady;
    // Read the structural palette from the CSS design tokens (app/globals.css) — the single source
    // of truth. Every scene module below is fed these; none hardcodes a structural colour. In dev,
    // warn if config.COLORS (the static mirror the non-DOM data/palette layer needs) drifts from the
    // live tokens, so the two can't silently diverge.
    const colors = readSceneColors();
    this._colors = colors;
    // Resolve the theme the way ThemeController does. The pre-paint stamp has already run, so the
    // tokens read above are ALREADY the right theme's — this only tells us WHICH one they are, for
    // the identity lane (which resolves in JS, not CSS) and the drift gate below.
    this._theme = resolveTheme(
      parseThemePref(safeRead(THEME_KEY)),
      typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
    );
    this._bloomMul = this._theme === "light" ? LIGHT_LOOK.bloomMul : 1; // silver: calm pass (see the field)
    if (process.env.NODE_ENV === "development" && this._theme === "dark") {
      // Tolerant compare (±2 per channel): oklch→sRGB resolution rounds, so only a genuine token
      // change (a different colour) should warn — not a 1-bit rounding wobble.
      const near = (a: number, b: number) =>
        Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) <= 2 &&
        Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) <= 2 &&
        Math.abs((a & 255) - (b & 255)) <= 2;
      // The mirror mirrors :root. config.COLORS stays the DARK mirror (spec §4) — its consumers
      // (SSR, the bake scripts) have no DOM and no theme — so the whole comparison is gated on dark
      // above: dark is the one state `:root` fully describes, and on paper every row would "drift"
      // by design.
      const drift = ([["core", COLORS.core, colors.core] as const,
        ["dagCore", COLORS.dagCore, colors.dagCore] as const,
        ["bg", COLORS.bg, colors.bg] as const])
        .filter(([, a, b]) => !near(a, b)).map(([k]) => k);
      if (drift.length) console.warn(
        `[sceneColors] config.COLORS drifts from globals.css tokens: ${drift.join(", ")} — update config.ts to match.`,
      );
    }
    setNodeDimTarget(colors); // the fabrics' shared mute target follows the ground (see NodeFabric)
    this.ctx = createScene(canvas, colors);
    // The reframe gate's baseline is the aspect the poses actually resolve against — the
    // camera's, which createScene measures from the CANVAS BOX, not the window (the two
    // diverge by the browser-chrome band on mobile; see SceneContext's boxOf note).
    this._framedAspect = this.ctx.camera.aspect;
    // The shared chip studio env, handed over before any fabric builds a material — every chip
    // material born after this carries it (see NodeFabric's note for the physics).
    setNodeEnv(this.ctx.nodeEnv());
    // HyperView builds all its hubs synchronously from config.METAGRAPHS inside its
    // constructor (before any API data exists), so the identity scene-color map has to be
    // handed in at construction — passing it as a 2nd ctor arg (read by _buildMetagraphs) means
    // the hubs are born in the identity color with no recolor pass and no first-paint flash.
    // HyperView only ever has these 10 config hubs, so this map never GAINS keys — but its VALUES
    // theme (each hue's L/C is per-theme, spec §4), so it is the same mutated-in-place object the
    // globe and the ledger hold rather than a private build of its own.
    this._sceneColorMap = sceneColorsFor([...METAGRAPHS.map((m) => m.id), "dag"], this._theme);
    this._stageLight = new StageLight(this.ctx.scene);
    // The scene's own key/fill/rim. Constructed here beside the StageLight and for the same reason:
    // both are LIGHTS staged per frame from per-view domain rows, and SceneContext is the render
    // pipeline's home, not the lighting's. The rig is set to the boot ground immediately so the
    // first frame is lit for the theme the pre-paint stamp already chose.
    this._rig = new SceneRig(this.ctx.scene);
    this._rig.setGround(this._theme === "light");
    this._stageLight.setGround(this._theme === "light");
    this.layers = new HyperView(this.ctx.scene, colors, this._stageLight, this._sceneColorMap);
    this.globe = new Globe(this.ctx.scene, this.layers, this.ctx.camera, colors, this._stageLight);
    // The Globe reads the transition machine each frame (geo furniture alpha + the node gather).
    this.globe.transition = this.transition;
    // ONE identity colour system everywhere: the ledger + globe are handed the same identity
    // SCENE map the hubs were born with, at construction, so nothing anywhere is built from a raw
    // config colour ("dag" included — its own brand hue, distinct from structural cyan; see
    // palette/identity.ts). refreshMeta below refreshes/extends both once the live set is known.
    this.ledger = new LedgerView(this.ctx.scene, colors, this._sceneColorMap, this._stageLight);
    // The trends GROUND — static furniture, built once. It takes no identity map and no stage light:
    // the view draws no per-network geometry and stages no light (StagedView excludes it).
    this.trends = new TrendsView(this.ctx.scene, colors);
    // The Supply view's PLANT — built once; its levels arrive with the stocks (`_onSupply`), and
    // until the first reading lands its read tanks stand empty, acquiring (rule 10).
    this.plant = new SupplyView(this.ctx.scene, colors, this._stageLight, this._rig.keyDir, this.ctx.nodeEnv(), this.ctx.camera);
    // The fee lines are the catalog's networks, from the one list the rail's levels read too.
    // A phone stands the plant TALL (`plantArrangement`); `onResize` re-lays it when the tier changes.
    this._plantArrangement = plantArrangement(breakpointOf(window.innerWidth));
    this.plant.setLayout(PLANT_FEE_NETS, this._plantArrangement);
    this.plant.setSceneColors(this._sceneColorMap);
    this.plant.setLevels(Engine._plantShares(null));

    const engineSelf = this;
    // Bound ONCE (rule 5: nothing per frame). The host carries the stable view refs plus getters
    // for the few values that change, so `sync` allocates nothing.
    this.picking = new Picking({
      canvas: this.canvas,
      ctx: this.ctx,
      globe: this.globe,
      layers: this.layers,
      ledger: this.ledger,
      supply: this.plant,
      get mode() { return engineSelf.mode; },
      get filter() { return engineSelf.filter; },
      get morph() { return engineSelf.morph; },
      get activeMetaIds() { return engineSelf._activeMetaIds; },
      get cohortSel() { return engineSelf.cohortSel; },
      compositionOf: (p) => this._compositionOf(p),
    });
    this.callout = new CalloutSync({
      ctx: this.ctx,
      chrome: this._chrome,
      globe: this.globe,
      ledger: this.ledger,
      layers: this.layers,
      get plant() { return engineSelf.plant; },
      get mode() { return engineSelf.mode; },
      get filter() { return engineSelf.filter; },
      get ledgerNet() { return engineSelf._ledgerNet(); },
      transitionActive: () => this.transition.active(),
      flyingNow: () => useStore.getState().cameraFlying,
      sameSubjectFlight: () => this._sameSubjectFlight,
      calloutAllowed: () => this._policy.callout,
      dofMeta: () => this._dofMeta,
    });
    // The trend stack's projector — CalloutSync's sibling, bound the same way (rule 5: the host is
    // built ONCE, its getters carry the few values that change). It owns no DOM query of its own:
    // element resolution is this host's, so `querySelector` stays in the one layer that touches the
    // document and the projector can be tested with no DOM at all.
    this.trendStack = new TrendStackSync({
      camera: this.ctx.camera,
      width: () => this.ctx.renderer.domElement.clientWidth || window.innerWidth,
      height: () => this.ctx.renderer.domElement.clientHeight || window.innerHeight,
      dt: () => this._frameDt,
      plane: (id) => this._planeEl(id),
      root: () => this._trendRoot(),
      // Convention 7: the policy flag, never a `mode === "trend"` compare. The second clause is the
      // callout's own judgement — a view mid-transition has a camera in flight and furniture still
      // building, so a plane placed against that pose is placed against nothing yet. `furnitureAlpha`
      // completes on FURN_IN (1s into the IN phase), not at the end of the ~3.9s choreography, so the
      // stack arrives with the room rather than long after it.
      active: () =>
        this._policy.chartStack && is3D(this.mode) && this.transition.furnitureAlpha(this.mode) > 0.999,
    });
    this.cam = new CameraDirector({
      ctx: this.ctx,
      layers: this.layers,
      transition: this.transition,
      get mode() { return engineSelf.mode; },
      policy: () => this._policy,
      // The lean buys width by spending height, and only the desktop's rails free any: a tablet's
      // are sheets over the canvas, and a portrait frame has no height to spend.
      railsHidden: () => this._leansOnRails(),
      slowmo: () => this._choreoScale(),
      setFlying: (v) => useStore.getState().setCameraFlying(v),
      flyingNow: () => useStore.getState().cameraFlying,
    });
    this.devTune = new DevTunePanel({
      ctx: this.ctx,
      refreshTheme: () => this._refreshTheme(this._theme),
      disposed: () => this.disposed,
    });
    // The theme fan-out, in construction order. Each holds construction-time captures of one or
    // both palettes (materials, shader uniforms, baked vertex colours, canvas-texture labels);
    // everything else in the scene reads the mutated objects per frame and needs no call.
    this._colorConsumers = [this.layers, this.globe, this.ledger, this.plant];
    // A tile's identity comes from the POLLED feed (spec §6.1) — the Engine is the store/data
    // bridge, so the lookup lives here and the model stays pure. A tile the buffer can't name is
    // anonymous: drawn, but not pickable. `k` is the tile's index within ITS TICK.
    this.ledger.setTileResolver((metaId, ts, k) => {
      // The LEDGER SOURCE — the past window around an old pin, else the live buffer.
      const net = this._ledgerHasSubject ? ledgerSource(getNetwork(), useStore.getState().ledgerRegister) : null;
      if (!net) return null;
      const g = net.globalSnapshots.find((gs) => gs.timestamp === ts);
      if (!g) return null;
      const global = globalPick(g);
      if (metaId === UNLISTED_KEY) {
        // The UNKNOWN lane's tiles (user, 2026-08-07: inspectable like any other): tile `k` is
        // the k-th unlisted row of this tick — the polled rows united with the exact read's
        // (`unlistedLog`, the one source), whose real state-channel ADDRESS becomes the metaSnap
        // subject (the deep read works for any address; the card names it by its address).
        const row = unlistedLog([g], useStore.getState().snapshotExact, net.unlistedSnaps)[k];
        if (!row) return null;
        return {
          kind: "metaSnap",
          sel: { metaId: row.metaId, ordinal: row.ordinal, hash: row.hash, globalOrdinal: g.ordinal, ts },
          global,
        };
      }
      const s = snapsAtTick(net.metaSnaps, metaId, ts)[k];
      if (!s) return null;
      return {
        kind: "metaSnap",
        // The record's own chain where a past window filed a former address under this lane.
        sel: { metaId: s.chain ?? metaId, ordinal: s.ordinal, hash: s.hash, globalOrdinal: g.ordinal, ts },
        global,
      };
    });
    // The Blocks register's inputs as they stand at boot (a `/blocks` deep link seeds the register
    // before the Engine exists); the subscriptions below carry every later change.
    {
      const st = useStore.getState();
      this.ledger.setRegister(st.ledgerRegister);
      this._blockTo = getBlockWindow()?.to ?? null;
      this.ledger.setBlockWindow(getBlockWindow());
      this.ledger.setBlockReads(st.blockReads, windowReadsSettled(getBlockWindow(), st.blockReads, st.blockReadMiss, st.exactMiss));
      this.ledger.setSelectedBlock(st.block?.hash ?? null);
      this.ledger.setHoveredBlock(st.hoverBlock);
      this.ledger.setSubmitterPalette(st.submitterPalette);
      this.ledger.setHoveredSubmitter(st.hoverSubmitter);
    }
    // The globe colours the DAG's own validator nodes (the L0/cL1 shells) with sceneColors["dag"]
    // (see globe.js setNodes) — seed it here, synchronously, so it's populated before the first
    // setNodes call (which can fire from the "cluster" event before refreshMeta's API round-trip
    // resolves).
    this.globe.setSceneColors(this._sceneColorMap);
    canvas.addEventListener("click", this.onClick);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointerleave", this.onLeave);
    // Double-tap zoom (touch only — see onUp). On the CANVAS rather than the window, so a tap pair
    // that ends on a rail card can't zoom the scene behind it.
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onCancelTap);
    // The engine owns the resize handler (createScene no longer adds one) so it's
    // cleaned up on dispose — no leak across StrictMode remounts / HMR.
    window.addEventListener("resize", this.onResize);
    // DIRECT-MANIPULATION signal (rail dim, 2026-08-08): OrbitControls' `start`/`end` fire on
    // real pointer/touch/wheel input ONLY — Engine tweens and programmatic camera moves never
    // do — so `store.sceneDragging` is exactly "the user's hand is on the scene". The trailing
    // debounce keeps wheel-zoom bursts (start/end per notch) from strobing the rails.
    this.ctx.controls.addEventListener("start", this._onControlsStart);
    this.ctx.controls.addEventListener("end", this._onControlsEnd);
    // On WINDOW, so it runs after OrbitControls' own document-level pointerup — see the handler.
    window.addEventListener("pointerup", this._onPointerRelease);
    window.addEventListener("pointercancel", this._onPointerRelease);

    // THE ENGINE'S DEV HANDLE, the store's gate (`__dagStore`, store.ts): headless verification reads
    // what the scene holds. Never in a production bundle.
    if (process.env.NODE_ENV !== "production") (window as unknown as { __dagEngine?: unknown }).__dagEngine = this;
    const showStats =
      process.env.NODE_ENV === "development" ||
      /stats/.test(window.location.search + window.location.hash);
    if (showStats) {
      this.stats = new Stats();
      this.stats.showPanel(0); // 0 = fps
      const d = this.stats.dom;
      d.style.left = "8px";
      d.style.top = "auto";
      // RIDE THE BAND'S OWN RESERVE. A flat 56px predates the vitals band (2026-08-30) and put
      // this panel squarely ON its first card — which is how a card's donut total came to look
      // missing in dev when it was simply covered (user, 2026-08-31). `--bottom-reserve` is
      // BottomStream's one publish, so the meter now sits above the band when there is one and
      // drops back down when there isn't (rails hidden, the raw layer, phone).
      // +24, not +8: measured 2026-08-31 the band's cards render a little TALLER than the
      // reserve they publish (label baseline ~844 against the 858 a 92px reserve implies), so a
      // hairline clearance still clipped the first card's eyebrow. The overflow itself is worth a
      // look — BottomStream is meant to be the one publisher of both — but a dev meter should not
      // be what depends on that being exact.
      d.style.bottom = "calc(var(--bottom-reserve, 112px) + 24px)";
      document.body.appendChild(d);
      // ?stats also exposes a READ-ONLY perf handle for measurement sessions (2026-10-09, the
      // Edge perf spike): three's own render counters for the last frame, and the live pixel
      // ratio. Dev chrome, same gate as the meter — never reached by a real user, and it only
      // reads what the renderer already counts.
      (window as unknown as { __dagPerf?: unknown }).__dagPerf = {
        // ONE WHOLE FRAME's counters. three resets `info.render` on every `render()` call, and a
        // composed frame is several (the scene pass, the bloom's mips, the output quad), so a
        // read at an arbitrary moment sees only the last pass — one quad, one triangle. Hold the
        // auto-reset off across two animation frames and read the accumulation: every pass of
        // one full frame (occasionally two — stated, not hidden).
        frame: async () => {
          const info = this.ctx.renderer.info;
          const raf = () => new Promise<void>((res) => requestAnimationFrame(() => res()));
          await raf();
          info.autoReset = false;
          try {
            info.reset();
            await raf();
            await raf();
            const r = { calls: info.render.calls, triangles: info.render.triangles, lines: info.render.lines, points: info.render.points };
            return { ...r, programs: info.programs?.length ?? 0, geometries: info.memory.geometries, textures: info.memory.textures, pixelRatio: this.ctx.renderer.getPixelRatio() };
          } finally {
            info.autoReset = true; // never left off — the counters would accumulate forever
          }
        },
      };
    }

    // ?clickdebug — WHY a click did or did not select (the ?stats/?slowmo idiom). A discarded click
    // is silent by construction: three separate guards can eat one, and from the outside all three
    // look identical to "that thing isn't clickable". This prints which guard ran, so a report of
    // "the node spheres are not clickable" can be answered by measurement instead of by guesswork.
    this._clickDebug = /[?#&]clickdebug/.test(window.location.search + window.location.hash);

    const smMatch = /[?#&]slowmo=([\d.]+)/.exec(window.location.search + window.location.hash);
    const smVal = smMatch ? parseFloat(smMatch[1]) : NaN;
    this._slowmo = Number.isFinite(smVal) && smVal > 0 ? Math.min(20, Math.max(0.1, smVal)) : 1;

    // Live tuning panel — `?tune` (the ?stats idiom): tweakpane is dynamically imported so it
    // never enters the normal bundle; its knobs are declared in devTune.ts's manifest alone.
    // In `next dev` a switch offers the same thing without a reload (see _tuneBtn).
    if (/[?#&]tune/.test(window.location.search + window.location.hash)) void this.devTune.open();
    if (process.env.NODE_ENV === "development") this.devTune.mountSwitch();

    // Apply current store state, then react to changes (Lane B command bridge).
    const s = useStore.getState();
    // Seed the rails-lean mirror (an HMR/StrictMode remount can boot with the flag already on).
    this.railsHidden = s.railsHidden;
    // THE DOC OVERLAY IS A FLAT VIEW TO THE ENGINE (user, 2026-09-04 — "treat it as a 'soon'
    // page": the exact scene BACKDROP with the geometry gathered away, not the live scene
    // fighting the prose). While `docPage` is set the engine's effective view is a placeholder
    // — same policy row, same choreography, same parked fleet — while `store.mode` keeps naming
    // the view the reader returns to. Placeholder entries preserve every selection by design
    // (the flat-views rule in components/CLAUDE.md), so an about/close round trip clears
    // nothing. "soon" is the app's one flat placeholder row.
    this.mode = s.docPage || s.docClosing ? "soon" : s.mode;
    this.filter = s.filter;
    this.tickNet = s.tickNet;
    this.snapOrd = s.snap?.data?.ordinal ?? null;
    this.cohortSel = s.cohort;
    // A BOOT straight into a view that parks the fleet seeds the fade rather than easing it: the
    // node meshes are built lazily, when the first poll lands, so an ease from full would flash a
    // partly-lit fleet into a view with no poses for it — the very pop the fade exists to remove.
    // The doc overlay's own cold boot is NOT this case: its bare stage is armed below and applied
    // by the frame loop, which keeps the ease it has always had.
    this._fleetFade(null, VIEW_POLICIES[this.mode].fleet, true);
    // A cold doc boot arms the bare-stage hide; the frame loop applies it (no OUT phase runs).
    this._docHideArmed = s.docPage != null;
    // Booting straight into geo (deep link / persisted view): seed morph=1 so the boot layout
    // is the globe from the first frame.
    if (this.mode === "geo") this.morph = 1;
    // Seed a valid transition state before the first render frame. NB the `setMode(this.mode)`
    // call in the constructor tail runs `place(mode)` from this idle seed, so a fresh load into
    // a 3D view plays the staging-dissolve INTRO (nodes disperse from the top grids into the
    // view — user 2026-07-17: accepted as the boot animation, final layout is correct). A
    // flat/"soon" boot parks the fleet at the grids instead; the first 3D view entered later
    // runs step 2 from there — one choreography everywhere.
    if (is3D(this.mode)) this.transition.settle(this.mode);
    else this.transition.stageInstant();
    this.unsub.push(
      useStore.subscribe((st, prev) => {
        // The engine's EFFECTIVE view folds the doc overlay in (see the constructor seed): a doc
        // opening runs the same transition a switch to a "soon" view runs — the gather plays in
        // full, the fleet flies to the parked grids, the canvas keeps rendering the bare
        // backdrop — and the doc's own roll-out is its OUT phase on the way back: `docClosing`
        // holds the flat stage until DocLayer's exit animation completes, and only then does the
        // destination view's entry begin, with the fleet revealed AT THE GRIDS for the flight
        // (user, 2026-09-04: "location stays, it will be visible again for the next view to
        // use").
        const eff = st.docPage || st.docClosing ? ("soon" as Mode) : st.mode;
        const prevEff = prev.docPage || prev.docClosing ? ("soon" as Mode) : prev.mode;
        if (eff !== prevEff) this.setMode(eff);
        else if (st.ledgerRegister !== prev.ledgerRegister) this._holdSceneFeeds();
        // THE REGISTER IS THE TRAIL'S SOURCE (`ledgerSource`): the live buffer's ticks or the block
        // window's, two different stretches of the chain — the chamber switches its cargo and starts
        // a fresh history on the new one, exactly as a past window's arrival does. Between the two
        // registers that read the SAME source (Metagraph snapshots and Data blocks, D6) the trail is
        // the one on screen: only the cargo changes, and a refresh re-lays it.
        if (st.ledgerRegister !== prev.ledgerRegister) {
          const wasBlockTrail = this.ledger.readsBlockWindow;
          this.ledger.setRegister(st.ledgerRegister);
          if (wasBlockTrail !== this.ledger.readsBlockWindow) this._reseatLedger();
          else this._refreshLedger();
          // THE SWITCH'S OWN BEAT (user, 2026-11-07): the chamber's arrival drop at `REGISTER_BEAT`
          // tempo, released at once — there is no choreography to wait out inside a view.
          // …FOR A CHANGE OF SOURCE ONLY (user, 2026-11-23). Metagraph snapshots and Data blocks
          // draw the same chamber from the same source, so between them nothing drops but the
          // data columns, onto snapshots that never moved (`LedgerView.beginDataArrival`).
          if (this.mode === "ledger") {
            if (wasBlockTrail !== this.ledger.readsBlockWindow) {
              this.ledger.beginEntry(REGISTER_BEAT);
              this.ledger.releaseEntry();
            } else if (st.ledgerRegister === "data") {
              this.ledger.beginDataArrival();
            }
          }
        }
        // The bare stage ARMS rather than hides (user, 2026-09-04: "shouldn't their nodes still
        // move to the gathering section at the top like they always do?"): the gather is the OUT
        // phase's job whatever the destination, and hiding the fleet is the DOC "view"'s own
        // entry behaviour — so it lands at the OUT→IN boundary in the frame loop, never at the
        // click.
        if ((st.docPage != null) !== (prev.docPage != null)) {
          if (st.docPage) {
            this._docHideArmed = true;
            // Only a doc opening OVER A LIVE 3D VIEW makes the document wait — the gather is
            // then playing and the entrance holds until its boundary. Flat origins (a soon
            // view, a cold boot, a reopen mid-close) leave the default-true signal alone.
            if (is3D(prevEff)) st.setDocStageReady(false);
          } else {
            this._docHideArmed = false;
            // The reveal starts AT THE CLOSE GESTURE, not at the stage change (user, 2026-09-04):
            // the fleet's DOC_ROLL fade-in runs concurrently with the doc's own roll-out — both
            // on the one clock — so the grids stand fully lit the moment the document is gone,
            // ready for the entry flight that begins then.
            this._docFleetFaded = false;
            // …but only the DOC's half is released: the view underneath may be one that parks
            // the fleet, and there the reveal never comes (fleetFaded composes the two).
            this._fleetFade(VIEW_POLICIES[this.mode].fleet, VIEW_POLICIES[st.mode].fleet);
          }
        }
        // The engine learns of a theme flip the one allowed way (spec §3). The CSS has already
        // flipped on this same click — `data-theme` / `color-scheme` are stamped by
        // ThemeController before it writes the store — so the tokens re-read below resolve to the
        // new theme with no ordering handshake.
        if (st.theme !== prev.theme) this._refreshTheme(st.theme);
        // The rails-hidden camera LEAN (2026-08-08, review-hardened): the lean is composed into
        // EVERY tween destination by _tweenTo while the flag holds, so the toggle just mirrors
        // the flag and RE-RESOLVES the canonical pose — focus flights, transition landings and
        // the toggle all agree, and no inverse math can desync (holdCamera gates the OUT phase
        // internally; the boundary's own re-derive composes the lean on arrival).
        // ⚠️ UNLESS THE USER HOLDS THE CAMERA (user, 2026-09-11: "I'd like the user to freely
        // move around and decide to switch modes without being forced back") — a free orbit is
        // off-pose, where the lean is pose arithmetic about a pose the camera isn't at, so the
        // toggle re-resolving there reads as a reset, not a lean. `_freeOrbit` (set by the
        // controls' own start event, cleared by the next pose flight) gates it; a camera at
        // rest keeps today's exact behaviour.
        if (prev.briefing != null && !prev.briefingLanding && (st.briefing == null || st.briefingLanding)) this._liftHeldUntil = performance.now() + BRIEFING_RELEASE_MS;
        if (st.railsHidden !== prev.railsHidden) {
          this.railsHidden = st.railsHidden;
          if (breakpointOf(window.innerWidth) === "desktop" && VIEW_POLICIES[this.mode].canvas && !this._freeOrbit) {
            this._resolveFocus();
            // The lean flight keeps the callout (user, 2026-09-11: "when we switch between
            // HUD and Scene, the callout is always redrawn why is that?") — the toggle moves
            // the CAMERA, never the subject, so the wait-out-the-arrival rule has nothing to
            // wait for; the label rides the dolly on its per-frame projection instead of
            // blinking off and fading back.
            this._sameSubjectFlight = true;
          }
        }
        // THE CAMERA FRAMES THE BOXED RUNG (user, 2026-08-09). Opening a rail card asks for that
        // rung's pose — the same resolver its explorer row would have run, just entered from a
        // named rung instead of the finest committed one. It writes no selection, so a finer
        // commitment stands and the NEXT real state change re-derives from it as usual: this is a
        // one-shot gesture, exactly like a click on a row.
        if (st.focusRung !== prev.focusRung && st.focusRung && VIEW_POLICIES[this.mode].canvas) {
          this._resolveFocus(st.focusRung.level);
        }
        // THE NETWORK THE VIEW STANDS ON, the filter or the one the rail is browsing (`viewNetwork.ts`).
        // Read fresh: a view switch above (`setMode`) releases a browsed network while `st` still
        // holds it, and that is no network event, so nothing selected under it may drop.
        const standsOn = viewNetwork(useStore.getState());
        // Held or browsed (`dimModel.hideFrac`): a browse and a filter on the same network differ only here.
        this.globe.filterHeld = useStore.getState().filter !== "all";
        if (standsOn !== this.filter) {
          this.filter = standsOn;
          // Switching network clears any country drill-down (matches the old geo UX).
          this.country = null;
          if (prev.country != null) useStore.getState().setCountry(null);
          // A filter switch is a NETWORK-level event (focusLadder): it drops every finer
          // selection — node (any view; in geo the switch can hide the inspected node outright),
          // cohort, composition, country — so _resolveFocus lands on the network rung. The
          // ordering contract holds because nodeSelectActions emits filter FIRST and
          // inspect/cohort/composition AFTER it: this clear runs on the filter write, then the
          // later actions re-commit the new ancestry.
          if (st.inspect) useStore.getState().setInspect(null);
          if (st.cohort) useStore.getState().setCohort(null);
          if (st.composition) useStore.getState().setComposition(null);
          // A metagraph snapshot belongs to exactly ONE network, so a switch can only orphan it.
          if (st.metaSnap) useStore.getState().setMetaSnap(null);
          // The network committed inside a tick is the SAME rung as the filter, one commit finer:
          // a filter switch replaces it rather than standing under it.
          if (st.tickNet) useStore.getState().setTickNet(null);
          // …and the History view's PLANE FOCUS goes with them (2026-09-18). It is view-local
          // emphasis rather than a ladder rung, but it is finer than a network by construction —
          // it names ONE chain's chart — and the filter SCOPES the stack to a single plane, so a
          // focus left standing either points at a plane that is no longer shown or silently
          // re-lifts one when the filter clears. Clearing it here is also what keeps the camera to
          // ONE move: the clear and the filter's own resolve agree on the destination, where a
          // surviving focus made the roster's later arrival a second, contradicting flight.
          if (st.trendFocus) useStore.getState().setTrendFocus(null);
          this.applyFilter();
          // (Committing a METAGRAPH in the ledger turns LIVE MODE on for it — the
          // FollowController owns that flow now, 2026-08-07: following flips true and
          // followLatest rides the whole card chain on the heartbeat.)
        }
        // Country drill-down is geo-only — gate on the view so a re-entrant clear
        // (e.g. from setMode while switching away) can't run a geo focus in hyper.
        if (st.country !== prev.country && viewNetwork(st) === viewNetwork(prev) && st.mode === "geo") {
          this.country = st.country;
          this.globe.setCountry(st.country);
          this._resolveFocus();
        }
        // Keep the mirrored cohort field in sync so `_handleClick`'s clickActions call never
        // reads stale state; a geo cohort commit/clear re-walks the ladder (the geoCohort rung
        // is inert until Task 5, but the channel is live now).
        if (st.cohort !== prev.cohort) {
          this.cohortSel = st.cohort;
          this.globe.setSelectedCohort(st.cohort); // the glow is geo-gated by the fabric's morph ramps
          if (st.mode === "geo") this._resolveFocus();
        }
        // Hyper's twin channel: the committed COMPOSITION group holds the same steady group-tier
        // glow a cohort does in geo. Membership is re-resolved whenever EITHER the selection or
        // the published node list changes (selNodes lands asynchronously after a filter commit,
        // so resolving only on the selection change would leave the group unlit).
        if (st.composition !== prev.composition || st.selNodes !== prev.selNodes) {
          this.globe.setSelectedGroup(this._compositionIds(st.composition, st.selNodes));
          if (st.composition !== prev.composition && st.mode === "hyper") this._resolveFocus();
        }
        // The selected node card (geo or hyper) keeps that node's layer shells lit on the globe —
        // only where the scene's view has the node rung (`_syncSceneNode`).
        if (st.inspect !== prev.inspect) this._syncSceneNode();
        // A PLANE FOCUS is the History view's commit, and the camera answers it like any other
        // (camera principle 3): the settled pose leans in toward the front of the stack, and
        // releasing it leans back out. Gated on the policy row for the view the behaviour is FOR
        // (convention 7) — `chartStack` is the stack's own flag, so a view without planes can
        // never reach this. Focusing a DIFFERENT plane resolves to the pose already held and is
        // answered by the nudge, which is what `tweenTo` decides.
        //
        // ⚠️ THE TRIGGER IS THE DEPTH **OR** A FOCUS THAT MOVED, and both halves were bugs
        // (2026-09-18, one found live, one in review). They pull in opposite directions:
        //
        //   · Watching `trendFocus` ALONE resolved against state the stack had not caught up with.
        //     The depth is decided by FOUR channels — the focus, the published ROSTER, the LAYOUT
        //     and the paging SCROLL — so a filter commit, which scopes the roster one React commit after the store
        //     write this subscription reads, left the camera leaning toward a plane the scoped
        //     stack no longer shows (measured: the single plane sat at 1.085× its resting
        //     projection with nothing lifted).
        //   · Watching the DEPTH alone silently dropped the commit that needs the NUDGE. Moving a
        //     focus from plane A to plane B leaves the depth at `FOCUS_LEAN` either way, so the
        //     guard never fired, `_resolveFocus` never ran, and `tweenTo` — where the nudge is
        //     decided — was never entered. A click that visibly re-stacked the planes was answered
        //     by a camera that did not move at all, which is the dead-click reading camera
        //     principle 3 exists to prevent.
        //
        // So: resolve when the depth CHANGED (a real flight in or out), or when a standing focus
        // MOVED (same pose, hence the nudge). The depth is computed only when one of its four
        // inputs actually changed.
        // ⚠️ AND THE SCROLL IS ONE OF THE DEPTH'S INPUTS (2026-09-19). The pager does not clear
        // the focus, so paging a focused plane out of the visible window leaves the focus standing
        // with nothing re-dealt — `focusDepth` answers 0 there now, and watching `trendScroll` is
        // what lets the camera lean back OUT on that page and back IN when the plane returns.
        // Exactly one resolve each way: with no focus standing both depths are 0 and paging moves
        // no camera at all.
        if (
          (st.trendFocus !== prev.trendFocus || st.trendIds !== prev.trendIds ||
            st.trendScroll !== prev.trendScroll) &&
          VIEW_POLICIES[st.mode].chartStack
        ) {
          const was = focusDepth(prev.trendIds, prev.trendFocus, prev.trendScroll);
          const now = focusDepth(st.trendIds, st.trendFocus, st.trendScroll);
          if (now !== was || (now !== 0 && st.trendFocus !== prev.trendFocus)) this._resolveFocus();
        }
        // A node commit is answered by the camera in every 3D view (user, 2026-08-13). The pose is
        // the view's own business: geo flies to the node, hyper and the ledger resolve to a pose
        // they may already hold and answer with the NUDGE (_tweenTo). Hyper had no branch here at
        // all, so a node click there was the one commit the camera never acknowledged. An
        // allow-list, per convention 7 — the flat views have no camera to move.
        if (st.inspect !== prev.inspect && VIEW_POLICIES[st.mode].canvas) this._resolveFocus();
        // THE PLANT'S COMMIT AND HOVER. Both reach the plant's emphasis (the hover previews, never
        // commits — convention 9); a commit also re-resolves the camera: a holder frames its own column
        // (the ladder's `supplyHolder`), anything else the whole plant (`supplyOverview`), and a commit
        // that lands on the pose already held takes the same-pose nudge.
        // The network in view and a hovered network reach it too: a fee line IS its network
        // (convention 9), so the filter keeps its line lit and a network row's hover previews it.
        if (
          st.plantBracket !== prev.plantBracket || st.plantPart !== prev.plantPart || st.hoverPlant !== prev.hoverPlant ||
          st.plantSide !== prev.plantSide || st.hoverPlantSide !== prev.hoverPlantSide ||
          st.hoverFilter !== prev.hoverFilter || viewNetwork(st) !== viewNetwork(prev) || st.boxedCard !== prev.boxedCard
        ) {
          // THE BOXED INFLATION CARD LIGHTS THE DECK (user, 2026-12-07: "Inflation should also highlight
          // all tubes (works on card hover, but is lost after hover is gone)"): the card always stands
          // and boxing it commits no plant subject (it asks for the whole plant), so the deck is the
          // subject while it is the boxed card — as its callout already reads it — unless a line of the
          // deck is the commit, which keeps its own light.
          const sel = st.boxedCard === "deck" && st.plantBracket !== "deck" ? "deck" : st.plantPart ?? st.plantBracket;
          const selSide = sel === "deck" && st.plantBracket !== "deck" ? null : st.plantSide;
          // The deck's side is the hover's while the plant is hovered, else the commit's.
          // THE BOXED SUPPLY CARD LIGHTS EVERY CONTAINER, and only those (user, same day: "Likewise, supply
          // should (only) highlight all containers").
          this.plant.setEmphasis(sel, st.hoverPlant ?? Engine._feeLineHover(st.hoverFilter), viewNetwork(st), st.hoverPlant != null ? st.hoverPlantSide : selSide, st.boxedCard === "supply" && sel == null);
          if ((st.plantBracket !== prev.plantBracket || st.plantPart !== prev.plantPart) && VIEW_POLICIES[st.mode].show.supplyPlant) {
            this._resolveFocus();
          }
        }
        // THE LEDGER'S OWN NETWORK (2026-10-02): the one committed inside the pinned tick, else the
        // filter. It changes when that commit does or when the tick on screen does (the commit is
        // honoured only in its own tick), and the chamber answers exactly as it does to a filter:
        // the coloured dim, on the one ledger pose. Nothing app-wide moves.
        if (st.tickNet !== prev.tickNet || st.snap !== prev.snap) {
          const before = this._ledgerNet();
          this.tickNet = st.tickNet;
          this.snapOrd = st.snap?.data?.ordinal ?? null;
          const after = this._ledgerNet();
          if (after !== before && this.mode === "ledger") {
            this.globe.setFilter(after);
            this.ledger.setFilter(ledgerLens(after));
            this._resolveFocus();
          }
        }
        // Ledger: keep the hovered/selected snapshot coloured in the trail (hover wins, then the
        // clicked `snap`); everything else fades to the neutral background tone.
        if (st.hoverSnapOrd !== prev.hoverSnapOrd || st.snap !== prev.snap) {
          // COMMITTED and HOVER ride separate channels (user, 2026-08-07): the committed row is
          // the hot one, the hover is a colored-dim PREVIEW that never demotes it, and the
          // REWIND follows only the committed pin (a hover must never drag the trail).
          this.ledger.setSelected(st.snap?.data?.ordinal ?? null);
          this.ledger.setHovered(st.hoverSnapOrd ?? null);
          // The rewind tracks the shown snapshot in EVERY committed state (2026-08-07): a pin,
          // or the filtered live follow — where the card sits on the network's newest ANCHORED
          // tick, the trail holds that row at the front and only advances when the network
          // anchors again (following "all" the shown snap IS the lead, so the offset is 0).
          this.ledger.setPinned(st.snap?.data?.ordinal ?? null);
        }
        // ONE hovered metagraph snapshot (user, 2026-08-09) — its own channel, so a snapshot's
        // hover lights its own tile instead of every sibling anchored into the same tick.
        if (st.hoverMetaSnap !== prev.hoverMetaSnap) {
          this.ledger.setHoveredMetaSnap(st.hoverMetaSnap);
        }
        // THE BLOCKS REGISTER'S CHANNELS, mirroring the metagraph snapshot's: the committed block and
        // the hovered one (each its own channel — a hover previews, never commits), and the full
        // reads its links and tip states are drawn from.
        if (st.block !== prev.block) this.ledger.setSelectedBlock(st.block?.hash ?? null);
        if (st.hoverBlock !== prev.hoverBlock) this.ledger.setHoveredBlock(st.hoverBlock);
        // …and the hovered DATA BLOCK, which lights its snapshot's mark, never the tile (2026-11-09).
        if (st.hoverDataBlock !== prev.hoverDataBlock) this.ledger.setHoveredDataBlock(st.hoverDataBlock);
        // …and the hovered ORGANISATION, which lights its bands in the data columns (2026-11-27), and
        // the organisation palette those bands are coloured from (a publish channel: React writes it,
        // the chamber takes it as plain data).
        if (st.hoverSubmitter !== prev.hoverSubmitter) this.ledger.setHoveredSubmitter(st.hoverSubmitter);
        if (st.submitterPalette !== prev.submitterPalette) this.ledger.setSubmitterPalette(st.submitterPalette);
        // …with whether the window's reads are ALL in — the edge the DAG is laid out on, so a miss
        // (either map) re-hands them too.
        if (st.blockReads !== prev.blockReads || st.blockReadMiss !== prev.blockReadMiss || st.exactMiss !== prev.exactMiss) {
          this.ledger.setBlockReads(st.blockReads, windowReadsSettled(getBlockWindow(), st.blockReads, st.blockReadMiss, st.exactMiss));
        }
        // A landing EXACT read is what turns a tick from an unmeasured seam into a measured byte
        // bar (spec §6.3), so re-hand the map the moment it changes. Ledger-only: nothing else
        // reads it from the scene, and the view re-reads it on entry via _refreshLedger.
        // The forming block's GIVE-UP path (user, 2026-08-16 — every acquiring state needs
        // one): a FAILED exact read must stop the pulse, or it promises an arrival that isn't
        // coming (bounded by the next tick, but the card rules call that a hang).
        if (st.exactMiss !== prev.exactMiss) this.ledger.setExactMisses(st.exactMiss);
        if (st.snapshotExact !== prev.snapshotExact) {
          if (this.mode === "ledger") this.ledger.setExact(st.snapshotExact);
          if (this._supplyIn) { this._releaseSupply(st.snapshotExact, prev.snapshotExact); this._syncPlantClock(); }
          // event-time: one pass per landing exact read, over a ~30-entry record. Gated on the
          // dev-only scale check itself (`_scaleWatchOn`) so production never walks the record.
          if (this._scaleWatchOn()) {
            for (const [k, v] of Object.entries(st.snapshotExact)) {
              if (prev.snapshotExact[Number(k)] === undefined) this._noteTickKb(v.totalSizeKB);
            }
          }
        }
        // spec §5.3 — a selected metagraph snapshot lights the chips that SIGNED it on the ml0
        // rail (the pairing back is free: chips write hoverNodeId like any other node). Signers
        // are truncated node-id prefixes (decodeChannel.SIGNER_LEN); the shallow exact row
        // carries them too, so the glow lands before the deep fetch resolves and simply sharpens
        // after. The scene keys metagraph nodes by IP, not id (see resolveSignerIps), so the
        // prefixes are resolved against the live metaList before reaching the glow set.
        // A filter or a metagraph-list change can take a register's subject away (or give it back):
        // the chamber re-seats on the flip rather than drawing the other register's trail.
        if (this.mode === "ledger" && (st.filter !== prev.filter || st.metaList !== prev.metaList) && this._registerHasSubject(st) !== this._ledgerHasSubject) this._refreshLedger();
        if (st.metaSnap !== prev.metaSnap || st.metaSnapDeep !== prev.metaSnapDeep || st.metaList !== prev.metaList) {
          const sel = st.metaSnap;
          // The callout's tile anchor rides the same commit (see LedgerView.setSelectedTile).
          this.ledger.setSelectedTile(sel ? { metaId: sel.metaId, ordinal: sel.ordinal } : null);
          if (!sel) this.globe.setSignerIds(null);
          else {
            const deep = st.metaSnapDeep[metaSnapDeepKey(sel.globalOrdinal, sel.metaId, sel.ordinal)];
            const ex = st.snapshotExact[sel.globalOrdinal];
            const row = ex?.rows?.find((r) => r.metaId === sel.metaId && r.ordinal === sel.ordinal);
            const signers = deep?.signers ?? row?.signers ?? null;
            this.globe.setSignerIds(resolveSignerIps(st.metaList, sel.metaId, signers));
          }
        }
        // Filter-chip hover: PREVIEW that selection's dim in any view (same per-view effect as the
        // real filter), without committing it. null restores the committed filter. In the ledger
        // the preview is dim-ONLY — `setFilter` there also rearranges the lane field, which a hover
        // must never do, so the hover has its own entry point.
        if (st.hoverFilter !== prev.hoverFilter) {
          this._hoverFilter = st.hoverFilter;
          this.globe.setHoverFilter(st.hoverFilter);
          this.layers.previewId = st.hoverFilter; // the hubs preview the dim too (HyperView.previewId)
          // Through the ledger's own lens (ledgerLens): a hovered DAG chip previews the whole
          // chamber, exactly what committing it means there (user, 2026-08-13).
          this.ledger.setHoverFilter(st.hoverFilter == null ? null : ledgerLens(st.hoverFilter));
        }
        // Geo explorer list-row hover → glow that node's shells on the globe (same as a 3D hover).
        if (st.hoverNodeId !== prev.hoverNodeId) this.globe.setHoverNode(st.hoverNodeId);
        // Geo explorer country-row hover → preview that country's border outline (whisper level;
        // the committed drill's full hairline wins inside the Globe).
        if (st.hoverCountry !== prev.hoverCountry) this.globe.setHoverCountry(st.hoverCountry);
        // Explorer cohort-row hover → glow the whole 3D stack (every member id together).
        if (st.hoverCohort !== prev.hoverCohort) this.globe.setHoverCohort(st.hoverCohort);
        // (The layer-highlight subscription is RETIRED with the layer navigation, 2026-08-06 —
        // the floors and containers are pure visual aid now.)
      }),
    );

    this._loadData();
    this.setMode(this.mode); // also calls applyFilter()
    this.start();
  }

  // ---- data wiring (ports main.js loadGeoCache + metagraphs fetch + cluster) ----
  private async _loadData() {
    const net = initNetwork(); // idempotent; guarantees a NetworkData instance
    const n = net as unknown as { dagCore?: DagCore | null };
    if (n?.dagCore) this.dagCore = n.dagCore;
    // THE FEED LISTENERS COME OFF WITH THE ENGINE (perf review, 2026-11-07, dev-only: a recreated
    // Engine — a Fast Refresh remount of the shell — left the old one's handlers running against the
    // singleton, rebuilding its globe on every cluster poll and flashing its core on every tick).
    const onCluster = ({ dag }: { l0: ClusterNode[]; l1: ClusterNode[]; dag: DagCore }) => {
      this.dagCore = dag;
      this._buildGlobe();
      this._publishMetaList(); // the DAG core lives in the metaList — refresh it when clusters change
    };
    net?.on("cluster", onCluster);
    this.unsub.push(() => net?.off("cluster", onCluster));
    // Data-driven Hypergraph pulses: when a metagraph records a snapshot that anchored into a
    // global tick, fire a packet from its hub along the tether into the core; flash the core
    // itself on each new global snapshot (scaled by how many metagraphs it anchored).
    const onAnchor = ({ metaId, timestamps, seed }: { metaId: string; timestamps: string[]; seed: boolean }) => {
      // One packet per snapshot that ARRIVED — not per snapshot a catch-up batch recorded (the
      // history seed, and the backlog a background tab's throttled polls pile up: `liveArrivals`).
      const arrived = seed ? 0 : liveArrivals(timestamps ?? []);
      if (arrived > 0) this.layers.pulseMeta(metaId, arrived);
      if (this.mode === "ledger") this._ledgerDirty = true; // the per-tick breakdown filled in
    };
    net?.on("anchor", onAnchor);
    this.unsub.push(() => net?.off("anchor", onAnchor));
    // THE SOURCE SWITCH (`src/data/pastWindow.ts`, user 2026-11-03: an old pin goes "back in time"):
    // the live buffer ↔ a past window around the pin. A fresh chamber history (the model only ever
    // advances), the live edge frozen while past, and the pin re-applied so the rewind lands it.
    this.unsub.push(
      onPastWindow(() => this._reseatLedger()),
    );
    // THE BLOCK WINDOW (the Blocks register's trail, `components/BlockWindowBridge.tsx` its writer):
    // a window that CONTINUES the one held (a refold, one new block tick at the front) advances the
    // trail like a live tick; any other is another stretch, and the chamber starts fresh on it.
    // `ledgerSource` answers the window only in the Blocks register, so in the other the refresh
    // re-hands the live rows and moves nothing.
    // Outside the Blocks register the window is only held: the chamber's source is the live buffer
    // there, and the register flip itself re-seats (a Blocks → Snapshots flip used to re-seat twice).
    this.unsub.push(
      onBlockWindow(() => {
        const w = getBlockWindow();
        const continues = blockWindowContinues(this._blockTo, w);
        this._blockTo = w?.to ?? null;
        this.ledger.setBlockWindow(w);
        // A new window wants new reads: re-hand the reads with their settledness against IT.
        const st = useStore.getState();
        this.ledger.setBlockReads(st.blockReads, windowReadsSettled(w, st.blockReads, st.blockReadMiss, st.exactMiss));
        if (!this.ledger.readsBlockWindow) return;
        if (continues) this._refreshLedger();
        else this._reseatLedger();
      }),
    );
    const onGlobal = (evt: { latest: GlobalSnapshot | null }) => {
      if (this.mode === "ledger") this._ledgerDirty = true; // a new tick landed on the chain
      const ord = evt.latest?.ordinal;
      // The plant entered before the live buffer answered: its first answer is what was known.
      if (this._supplyIn && this._supplyEntryOrd == null && ord != null) this._supplyEntryOrd = ord;
      if (ord == null || ord === this._lastFlashOrdinal) return;
      this._lastFlashOrdinal = ord;
      const anchored = evt.latest?.metagraphSnapshotCount ?? 0;
      this.layers.flashCore(Math.min(1.3, 0.5 + anchored * 0.06)); // brighter when it anchored more
    };
    net?.on("global", onGlobal);
    this.unsub.push(() => net?.off("global", onGlobal));
    // THE SUPPLY STOCKS → the plant's levels. Event-time: a level moves only when a reading lands
    // (rule 10). Seeded from the singleton, which may already hold a reading this Engine missed.
    const onSupply = (supply: SupplyReading) => {
      this.plant.setLevels(Engine._plantShares(supply), supply.stocks && supply.stocks.ledger > 0 ? supply.stocks.ledger : null, true);
      this.plant.setReadings(tankReadings(supply.stocks ?? null, supply.holders ?? null));
      this._feePayers(supply);
      this.plant.setUnbonding(Engine._plantUnbonding(supply, net?.unstakes() ?? null));
    };
    net?.on("supply", onSupply);
    this.unsub.push(() => net?.off("supply", onSupply));
    // THE UNBONDING QUEUE → each staked tank's unbonding compartment (event-time: the queue landed).
    const onUnstakes = (queue: Unbonding[]) => {
      this.plant.setUnbonding(Engine._plantUnbonding(net?.supply() ?? null, queue));
    };
    net?.on("unstakes", onUnstakes);
    this.unsub.push(() => net?.off("unstakes", onUnstakes));
    const held = net?.supply() ?? null;
    if (held) onSupply(held);
    else this._feePayers(null);

    // Validator geo seed (instant plot); merged, not replaced, so it doesn't clobber
    // the metagraph IP geo that arrives from /api/metagraphs.
    loadGeo().then((m) => {
      this.geoMap = { ...this.geoMap, ...m };
      this._buildGlobe();
      this._applyMetagraphs();
    });

    // Live metagraphs + their geolocated node IPs (server-side; Phase 6 route).
    await this.refreshMeta(true);
    // Keep a long-open tab current. The snapshot/cluster/price feeds already poll
    // client-side (NetworkData), but the metagraph SET is fetched once — so re-pull
    // it on an interval too (Vercel never restarts; ISR only freshens the server
    // cache, not an idle client). Matches the route's revalidate window.
    this.metaTimer = setInterval(() => this.refreshMeta(false), POLL.metaRefreshMs); // one home with the FEEDS row
  }

  // Fetch the (server-cached, live) metagraph set + node geo. On the initial load we
  // build + frame as usual; on a periodic refresh we rebuild the nodes ONLY if the
  // set actually changed, and WITHOUT moving the camera (don't yank the user's view).
  /** Push the identity scene map at every holder. One home for the fan-out — refreshMeta (new
   *  metagraphs) and _refreshTheme (new L/C for the same hues) both go through it. */
  private _pushSceneColors(): void {
    for (const m of this._colorConsumers) m.setSceneColors(this._sceneColorMap);
  }

  /**
   * A theme flip, applied in one frame (spec §3). The CSS has already flipped, so the two palette
   * objects are swapped IN PLACE and every per-frame writer — the dimModel resolvers, the
   * instanced colour passes, the tile brightness — repaints next frame with no call at all. Only
   * the construction-time captures need the fan-out below.
   *
   * Deliberately an instant snap: a scene cross-fade synchronised against an atomic CSS repaint is
   * complexity with no payoff, and reduced motion is therefore a no-op by construction.
   */
  private _refreshTheme(theme: Theme): void {
    this._theme = theme;
    Object.assign(this._colors, readSceneColors()); // CSS already flipped — the tokens resolve new
    for (const id of Object.keys(this._sceneColorMap)) {
      this._sceneColorMap[id] =
        id === UNLISTED_ID
          // The unlisted network is neutral gray in both lanes and generates no hue, so it is not
          // in identityMap's domain — it carries its own per-theme pair (src/data/unlisted.ts).
          ? UNLISTED_SCENE_HEX_BY_THEME[theme]
          : parseInt(identitySceneHex(id, theme).slice(1), 16);
    }
    // Hue never themes (spec §4), so identityMap is NOT re-run here: the assignment is unchanged
    // and only each hue's L/C moved. refreshMeta stays the one place ids are assigned.
    this.ctx.setClearColor(this._colors.bg);
    this.ctx.setGround(theme === "light");
    this._rig.setGround(theme === "light"); // swap-in-place: the next frame multiplies by the other set
    this._stageLight.setGround(theme === "light"); // a lamp is a different instrument on paper
    setNodeDimTarget(this._colors);
    this._pushSceneColors();
    for (const m of this._colorConsumers) m.setColors(this._colors);
    // The trends ground takes the STRUCTURAL palette only and is deliberately NOT a
    // `_colorConsumers` member: that list's contract is both setters, and the grid names no
    // network, so a no-op `setSceneColors` would be ceremony standing in for a fact.
    this.trends.setColors(this._colors);
    this._bloomMul = theme === "light" ? LIGHT_LOOK.bloomMul : 1;
  }

  private async refreshMeta(initial: boolean) {
    try {
      const r = await fetch("/api/metagraphs");
      if (!r.ok) { reportPoll("api-metagraphs", false); return; }
      const { metagraphs, geo, ageMs } = await r.json();
      // A REACHED ROUTE IS NOT A FRESH FEED. Reporting `r.ok` counted a 200 as a success even when
      // the payload behind it was frozen, which is the masking class this registry keeps catching:
      // the strip's dot stayed green while the data underneath stopped moving. The route publishes
      // how old its payload is (server-side subtraction — see its ageMs note), so a stale one
      // simply does not refresh `lastOkAt`, and `pollStatusOf`'s existing rule surfaces it as STALE
      // on its own. Deliberately NOT reported as an error: the feed is reachable and the data is
      // real, just old, and "failing" is a different and louder claim. A route that doesn't publish
      // `ageMs` (an older deploy) counts as fresh — fail open, never invent staleness.
      const fresh = typeof ageMs !== "number" || ageMs <= POLL.metaRefreshMs * STALE_FACTOR;
      // The row must EXIST either way. If the very first response is reachable-but-stale, reporting
      // nothing would leave the feed missing from the strip entirely rather than showing its state
      // — silence standing in for a reading, which is the exact gap this change set closes
      // elsewhere. `touchPoll` creates it with no outcome, so it reads "acquiring" until a fresh
      // payload lands and then ages into STALE on its own.
      touchPoll("api-metagraphs");
      if (fresh) reportPoll("api-metagraphs", true);
      if (geo) this.geoMap = { ...this.geoMap, ...geo };
      const changed = JSON.stringify(metagraphs) !== JSON.stringify(this.metaData);
      this.metaData = metagraphs;
      this._publishMetaList(); // context-pane rows ready as soon as the route data is in
      // Globe colors nodes for ALL current metagraphs (incl. new ones the API adds later) AND the
      // DAG's own validator nodes, so rebuild the scene-color map over the live id set + "dag" on
      // every refresh, right before either path below calls setMetagraphs.
      // Mutated IN PLACE, never rebuilt: the same object was threaded into all three views at
      // construction and a theme flip mutates that same object, so a fresh one here would silently
      // strand whichever holder kept the old reference. The live set only ever ADDS ids to the
      // config set, so stale keys are impossible to reach and harmless to keep.
      Object.assign(
        this._sceneColorMap,
        sceneColorsFor([...(this.metaData || []).map((m) => m.id), "dag"], this._theme),
      );
      this._pushSceneColors(); // re-tints the dials/pulses too (incl. new metagraphs)
      if (initial) {
        this._applyMetagraphs();
      } else if (this.metaData && changed && Object.keys(this.geoMap).length) {
        this.globe.setMetagraphs(this.metaData, this.geoMap);
        this._pushRails();
        this._publishLeaderboard();
      }
    } catch {
      reportPoll("api-metagraphs", false);
      /* keep showing the last good data */
    }
  }

  // Fire onSceneReady exactly once, when the scene is structurally complete: the metagraph nodes
  // and the DAG core's own validator nodes have both been placed. Cheap to call on every placement
  // path — it self-guards after the first fire.
  private _maybeSceneReady() {
    if (!this._onSceneReady || !this._metaNodesPlaced || !this._coreNodesPlaced) return;
    const cb = this._onSceneReady;
    this._onSceneReady = undefined;
    cb();
  }

  private _buildGlobe() {
    if (!this.dagCore || !Object.keys(this.geoMap).length) return;
    this.globe.setNodes(this.dagCore, this.geoMap);
    this._coreNodesPlaced = true; // DAG core validator nodes are now in the scene
    this._applyMetagraphs(); // fires _maybeSceneReady once meta nodes are also placed
    const ips = this.dagCore.nodes.map((n) => n.ip);
    resolveGeo(this.geoMap, ips, (m) => {
      this.geoMap = m;
      if (this.dagCore) this.globe.setNodes(this.dagCore, this.geoMap);
      this._publishLeaderboard();
    });
    this._publishLeaderboard();
  }

  private _applyMetagraphs() {
    if (!this.metaData || !Object.keys(this.geoMap).length) return;
    this.globe.setMetagraphs(this.metaData, this.geoMap);
    this._pushRails();
    this._metaNodesPlaced = true; // metagraph node shells are now in the scene
    this.applyFilter(false); // re-assert the filter's dimming on the new nodes — but DON'T move
    // the camera (this runs on every cluster/meta poll; moving it would reset the user's view).
    // metaList is published in refreshMeta (metagraph geo arrives with the route), so
    // we don't re-publish here — this runs on every cluster poll.
    this._maybeSceneReady(); // reveal the boot overlay once the core nodes are also in
  }

  /** Hand the chamber the rail tally, event-time, after every node-record rebuild. The kinds are
   *  READ from Globe (it derives them while building the records the chips stand on) rather than
   *  mirrored in an Engine field, so the camera can never frame a rail the chips didn't populate. */
  private _pushRails() {
    for (const g of ["meta", "dag"] as RailGroup[]) this.ledger.setContainers(g, this.globe.containerSpecs(g));
  }

  // Push EVERY metagraph from the route data (not just the geo-filtered globe list) to
  // the store, so the context pane's Layers/Nodes/Make-up rows render from the raw node
  // data as soon as the route returns — independent of geolocation. `located` (count of
  // geolocatable nodes) + `countriesCount` come from the geo we have; the filter chips
  // use `located` for their count / disabled "(0)" state (what the globe can plot).
  private _publishMetaList() {
    const located = (nodes: { ip: string }[]) => nodes.filter((n) => this.geoMap[n.ip]).length;
    const countriesOf = (nodes: { ip: string }[]) =>
      new Set(nodes.map((n) => this.geoMap[n.ip]?.country).filter(Boolean)).size;
    const data: RouteMetagraph[] = this.metaData || [];
    // REGISTERED BUT NOT BAKED (2026-10-02): the live directory can list a metagraph the catalog
    // does not — a new one, or one re-registered under a new address (BioFi was). Its snapshots
    // then read as `unlisted` on every catalog-keyed surface. Say so once, in dev, by name.
    if (process.env.NODE_ENV !== "production" && !this._warnedUnbaked) {
      const unbaked = data.filter((m) => !metagraphById(m.id));
      if (data.length && unbaked.length) {
        this._warnedUnbaked = true;
        console.warn(`[catalog] the live directory lists ${unbaked.length} metagraph(s) missing from config METAGRAPHS — bake them: ${unbaked.map((m) => `${m.name} ${m.id}`).join(", ")}`);
      }
    }
    const metas = data.map((m) => {
      const nodes = m.nodes || [];
      return {
        id: m.id, name: m.name, symbol: m.symbol, description: m.description,
        siteUrl: m.siteUrl, iconUrl: m.iconUrl,
        color: metagraphById(m.id)?.color ?? DEFAULT_META_COLOR,
        nodes, located: located(nodes), countriesCount: countriesOf(nodes),
        // The directory's declared layers (absent from an older cached payload: unknown).
        layers: (m as { layers?: string[] }).layers,
      };
    });
    // The DAG is the root CORE — prepended so it's just another entry in the metaList that the
    // dossier / top-bar / leaderboard read uniformly (a metagraph-shaped network with roles).
    // `color` goes through the identity HUD map (like every other entry above) so the DAG shows
    // its own brand hue in the HUD, distinct from "All" — NOT `this.dagCore.color`, which api.js
    // hardcodes to structural COLORS.core for the (unrelated) 3D core-sphere default.
    const dag = this.dagCore
      ? [{
          id: "dag", name: "DAG", symbol: "DAG", description: this.dagCore.description,
          siteUrl: undefined, color: metagraphById("dag")?.color ?? this.dagCore.color, isRoot: true,
          nodes: this.dagCore.nodes, located: located(this.dagCore.nodes),
          countriesCount: countriesOf(this.dagCore.nodes),
          // STRUCTURAL, not read: the DAG runs a Global L0 and a currency L1, never a data L1.
          layers: ["l0", "cl1"],
        }]
      : [];
    const list = [...dag, ...metas];
    useStore.getState().setMetaList(list);
    // Tell the Hypergraph which hubs are live (have locatable nodes) so the rest render
    // dim + inactive; the engine also skips their picks (see _isPickActive).
    this._activeMetaIds = new Set(list.filter((m) => m.located > 0).map((m) => m.id));
    this.layers.setMetaActive(this._activeMetaIds);
    // The live list decides which hubs EXIST in the Hypergraph (see MetaHubRec.present).
    this.layers.setMetaPresent(new Set(list.map((m) => m.id)));
  }

  /** The newest tick of the block window last handed to the chamber (`blockWindowContinues`). */
  private _blockTo: number | null = null;

  /** Does the filtered network make this register's subject (`composition.registerHasSubject`, over
   *  the layers it declares)? The follow and the HUD's `useRegisterScope` ask the same question. */
  private _registerHasSubject(st: { ledgerRegister: LedgerRegister; filter: string; metaList: readonly { id: string; layers?: readonly string[] }[] }): boolean {
    return registerHasSubject(st.ledgerRegister, st.filter, st.metaList);
  }
  /** The answer the chamber was last laid with — a flip re-seats it (a fresh, empty or full, trail). */
  private _ledgerHasSubject = true;

  /** A SOURCE SWITCH (a past window, a block window, a register flip): a fresh chamber history —
   *  the model only ever advances — the live edge frozen while past, and the pin re-applied so the
   *  rewind lands it. */
  private _reseatLedger(): void {
    this.ledger.resetHistory();
    this.ledger.setFrozen(!!getPastWindow());
    this._refreshLedger();
    this.ledger.setSelected(useStore.getState().snap?.data?.ordinal ?? null);
  }

  // Re-read the ledger's live tick from the Global L0 buffer + the per-tick anchor index. Cheap
  // enough to call on each new tick / anchor fill, but only while the ledger view is showing.
  private _refreshLedger() {
    // The LEDGER SOURCE (`src/data/pastWindow.ts`): the past window around an old pin, else the
    // live buffer. A past window is fixed, so a live event re-hands the same rows and moves nothing.
    const st = useStore.getState();
    // A REGISTER WITH NO SUBJECT UNDER THE FILTER (user, 2026-11-19: Data blocks under UP stayed "in
    // live mode and view animated which makes no sense") has no trail: the chamber stands still and
    // empty, as Transaction blocks does for a network that runs no cL1 (no window read).
    const has = this._registerHasSubject(st);
    if (has !== this._ledgerHasSubject) {
      // The flip starts a fresh trail either way (a register switch or a filter change reaches here).
      this._ledgerHasSubject = has;
      this.ledger.resetHistory();
    }
    const src = has ? ledgerSource(getNetwork(), st.ledgerRegister) : null;
    // The Blocks register's FRONT RUN reaches to the live global — only while the window HELD is the
    // live one (a pinned past window, its own `around` set, makes no claim about now; asked of the
    // window, never the request in flight — review M1). With none held yet, the request says.
    // Under the unlisted filter no window is read, so there is no front run to draw either.
    const bw = getBlockWindow();
    const heldLive = bw ? bw.around == null : st.blockWindowStatus?.around == null;
    const liveRun = this.ledger.readsBlockWindow && heldLive && st.blockWindowStatus?.status !== "unread";
    this.ledger.setLiveGlobal(liveRun ? (getNetwork()?.latest ?? null) : null);
    this.ledger.setData(src?.globalSnapshots ?? [], (ts) => src?.getAnchor(ts) ?? null);
    // …and over a PINNED PAST window (the held window's own `around`) the front claims no now: its
    // age instead, read against this clock (user, 2026-11-10; `LedgerView.setPastFront`).
    this.ledger.setPastFront(this.ledger.readsBlockWindow && bw != null && bw.around != null ? Date.now() : null);
    // The byte bar measures ticks from the EXACT reads (spec §6.3) — re-hand the map on each
    // refresh so a tick that landed since the last one gets measured instead of staying a seam.
    this.ledger.setExact(useStore.getState().snapshotExact);
    this._ledgerDirty = false;
  }

  /** The byte bar's width reference is a BAKED p99 (spec §6.3). If the network's real traffic moves,
   *  the constant goes stale silently — so track the session's own p99 and warn in dev, the same
   *  idiom as the config.COLORS ↔ CSS-token drift check. */
  private _kbSamples: number[] = [];
  private _warnedScale = false;
  /** Whether the sampling is live at all — hoisted so the subscription can skip its whole
   *  Object.entries walk in production (and once the warning has fired). */
  private _scaleWatchOn(): boolean {
    return process.env.NODE_ENV !== "production" && !this._warnedScale;
  }
  private _noteTickKb(kb: number): void {
    if (!this._scaleWatchOn()) return;
    this._kbSamples.push(kb);
    if (this._kbSamples.length < 200) return;
    const sorted = [...this._kbSamples].sort((a, b) => a - b); // event-time: once per 200 ticks
    const p99 = sorted[Math.floor(sorted.length * 0.99)];
    if (p99 > BYTE_SCALE_KB * 1.6 || p99 < BYTE_SCALE_KB * 0.5) {
      this._warnedScale = true;
      console.warn(
        `[ledger] observed p99 ${p99.toFixed(0)} KB/tick vs baked BYTE_SCALE_KB ${BYTE_SCALE_KB} — ` +
        `re-run scripts/bake-ledger-scale.ts`,
      );
    }
    this._kbSamples.length = 0;
  }

  // ---- view + filter (ports ui.setMode / _applyFilter / camera focus) ----

  // The fleet's one visibility write path (domain/viewTransition.fleetFaded decides). `leaving` is
  // the view being left while it still owns the gathered fleet — null at the boundary, where the
  // destination has taken it over. Called at exactly two moments per switch plus the doc fold's
  // two edges, so the doc's bare stage and a parked view's row can never stomp each other.
  private _fleetFade(leaving: FleetPlacement | null, entering: FleetPlacement, snap = false): void {
    this.globe.setFleetVisible(!fleetFaded(leaving, entering, this._docFleetFaded), snap);
  }

  /** Holds the feeds the current view draws; the chamber's register is part of the answer, so a
   *  register flip re-holds too (the Blocks register adds the block trail). */
  private _holdSceneFeeds() {
    for (const r of this._sceneFeedHolds) r();
    this._sceneFeedHolds = sceneFeeds(VIEW_POLICIES[this.mode], useStore.getState().ledgerRegister).map((f) => holdFeed(f, "3D scene"));
  }

  setMode(mode: Mode) {
    const prevMode = this.mode; // capture BEFORE the reassignment — the choreography branches on it
    this.mode = mode;
    // THE SCENE'S READS FOR THE PULSE STRIP (src/data/feedUse.ts): the feeds this view draws, from
    // the same policy flags that switch the drawing on (`domain/sceneFeeds.ts`).
    this._holdSceneFeeds();
    // A view switch lands the camera on the destination's own pose (the boundary re-derive),
    // so a pre-switch free orbit no longer holds it — see _onControlsStart.
    this._freeOrbit = false;
    // A view switch re-lays the scene under a stationary pointer, so any in-flight hover
    // (tooltip + the hover channels) would linger re-projected at a wrong screen position
    // until the next pointermove — clear it as part of the switch.
    this.picking.clearHover();
    const policy = VIEW_POLICIES[mode];
    this._syncSupplyFlow(policy.show.supplyPlant);
    // View-derived sim gates → the scene modules (the render loop reads the rest of the policy).
    // These + the filter dim / country clear apply IMMEDIATELY (the choreography defers only the
    // destination LAYOUT + the camera flight to the mid-flight boundary).
    this.globe.setSimFlags(policy.sims);
    this.layers.setHubOrbits(policy.sims.hubOrbits);
    // Zoom floor: geo keeps the camera outside the globe surface (see viewPolicy.minCamDist).
    this.ctx.controls.minDistance = policy.minCamDist;
    // Polar clamp: globe views keep the "no pole crossing" limit; hyper relaxes it so the ring
    // layout can be viewed straight from the top (viewPolicy.minPolarAngle).
    this.ctx.controls.minPolarAngle = policy.minPolarAngle;
    // Rotate: per view (viewPolicy.rotate). The structural views are meant to be looked around;
    // History's billboard deck is not — there, a drag does nothing and the wheel/pinch still zooms.
    this.ctx.controls.enableRotate = policy.rotate;
    // View-scoped selections: LEVEL_CARRY names the levels that clear when leaving their view,
    // and the destination LADDER says whether this view is theirs (`hasLevel`) — read from the
    // table, never re-encoded as `mode !== "x"` here (focusLadder's own rule: "a consumer …
    // reads THAT instead of naming the view"), so a rung moving between ladders can't leave a
    // stale clear behind. Each level's clear is its own store write; country also owns scene
    // state (the drilled border), which is this bridge's half of the job.
    const st0 = useStore.getState();
    // A BROWSED NETWORK is a look around one view. Not a network event: the scene falls back to the
    // filter here, before the ancestry below, and what the reader selected under it carries as ever.
    if (mode !== prevMode && st0.railNet != null) {
      this.filter = st0.filter;
      st0.setRailNet(null);
      this.applyFilter(false);
    }
    const dest3D = is3D(mode) ? mode : null;
    const carries = (lvl: FocusLevel & keyof typeof LEVEL_CARRY): boolean =>
      LEVEL_CARRY[lvl] === "always" || (dest3D != null && hasLevel(dest3D, lvl));
    if (!carries("country")) {
      if (this.country != null) { this.country = null; this.globe.setCountry(null); }
      if (st0.country != null) st0.setCountry(null);
    }
    if (!carries("cohort") && st0.cohort != null) st0.setCohort(null);
    if (!carries("composition") && st0.composition != null) st0.setComposition(null);
    // …AND THE DESTINATION'S OWN ANCESTRY LANDS NOW, not at the boundary (user, 2026-10-24: with a
    // node selected "the explorer flashes and then goes to the node rung, it could go directly").
    // The clears above empty the carried node's parent rungs at the click, and the boundary's
    // re-derive used to put them back a second later, so the explorer stood on its root for the
    // whole OUT phase. The same table, the same executor, one tick earlier — and the ONE call
    // (the boundary's `_applyDestLayout` no longer repeats it). Camera reframes a HUD commit asks
    // for are held through the OUT phase anyway (the boundary re-derives the pose).
    // The scene's node emphasis answers the destination too, BEFORE its ancestry lands: entering a
    // view with the node rung restores it now, so the provider the entry re-commits never borrows
    // its members' glow first; leaving for one without it holds the node until the boundary.
    this._syncSceneNode();
    if (dest3D) this._commitViewEntryAncestry(mode);
    // The snapshot card is LEDGER-SCOPED too (spec 2026-08-01): the pin no longer carries out
    // of the view — leaving ledger clears it. `following` stays with the FollowController,
    // whose mode effect already flips it false outside ledger (no fight: with `following`
    // false its tick is a no-op, so the clear sticks).
    if (mode !== "ledger" && st0.snap != null) st0.setSnap(null);
    // A metagraph snapshot is a ledger subject too (spec §7.1) — a tile only exists on that floor,
    // so its card can't follow the view out. This also drops the signer glow (the store effect
    // below re-fires on the null), so a glow can never outlive its subject.
    if (mode !== "ledger" && st0.metaSnap != null) st0.setMetaSnap(null);
    // …and so is the network committed inside a tick: it has no meaning outside this view.
    if (mode !== "ledger" && st0.tickNet != null) st0.setTickNet(null);

    if (is3D(prevMode) && is3D(mode) && prevMode !== mode) {
      // 3D → 3D: run the staged gather choreography. The machine handles retargeting (a switch
      // mid-flight) without teleports; the render loop applies _pendingBoundary's layout + camera
      // at the OUT→IN boundary, while the nodes are gathered and both furnitures are dark.
      this.transition.start(prevMode, mode);
      // Reverse-to-origin retarget: the machine flips straight to IN (no boundary will
      // fire) and the origin's layout is still applied — clear the stale pending so no
      // later tick can mis-apply it (defensive; provably unreachable today).
      this._pendingBoundary = this.transition.phase === "in" ? null : mode;
      this._resettleFocus = this.transition.phase === "in"; // no boundary will fire — re-derive at settle
    } else if (!is3D(mode)) {
      // Entering a "soon"/placeholder view: STEP 1 ONLY (user, 2026-07-17) — the old view's
      // furniture fades and the nodes fly to the staging grids, where they PARK (the machine
      // ends in "staged", no boundary, no destination layout). SceneCanvas still cross-fades
      // the canvas out; the parked grids are the state the next 3D view resumes from. From a
      // flat/boot origin there is nothing to gather — the machine parks instantly.
      this._pendingBoundary = null;
      this._resettleFocus = false; // any pending reversal re-resolve is moot — this path resolves/parks on its own
      // The parked grids ride the flat rows' chipEnv (1): applied at switch time here — a flat
      // view has no boundary, and coming from the ledger the chips are already mid-gather, so
      // the scalar change rides the flight rather than popping a resting view.
      this.globe.setChipEnv(policy.chipEnv);
      if (is3D(prevMode)) this.transition.stage(prevMode);
      else this.transition.stageInstant();
    } else {
      // Flat/boot → 3D: STEP 2 from the parked grids — the nodes dissolve out of staging into
      // the destination. place() says whether the layout applies NOW (parked: it's invisible —
      // the boundary-equivalent) or at the normal boundary (still mid-gather toward the grids).
      this._resettleFocus = false; // any pending reversal re-resolve is moot — this path resolves/parks on its own
      if (this.transition.place(mode) === "immediate") {
        this._pendingBoundary = null;
        this._applyBoundary(mode);
      } else {
        this._pendingBoundary = mode;
      }
    }
    // THE PARKED FLEET, at the switch moment: entering a view with nowhere to put a node starts
    // the fade NOW, so it completes inside the shorter OUT phase and the group hides over nothing;
    // leaving one HOLDS the fade, and the reveal waits for the boundary, where the fleet stands at
    // the grids. Read off the policy rows, never a mode compare (convention 7). AFTER the branch
    // above, because `fleetHolder` reads the phase the machine settled into: a switch that will
    // reach no boundary (the reverse-to-origin retarget, place()'s "immediate") releases the hold
    // here, exactly as its boundary would have, or the hold never lifts.
    this._fleetFade(fleetHolder(this.transition.phase, VIEW_POLICIES[prevMode].fleet), policy.fleet);
  }

  // The boundary-equivalent layout application: morph snapped to the destination's value +
  // the per-view layout/camera. Called at the mid-flight OUT→IN boundary (render loop) and
  // immediately when step 2 starts from the parked grids (both moments are invisible: nodes
  // gathered, furnitures dark).
  private _applyBoundary(dest: Mode): void {
    if (dest === "geo") this.morph = 1;
    if (dest === "hyper") this.morph = 0;
    // The chip env sheen is per-view (viewPolicy.chipEnv — the ledger's coplanar trays zero it)
    // and flips HERE, not at switch time, so the from-view's chips hold their look through the
    // visible OUT phase (the setSimFlags orientation rule).
    this.globe.setChipEnv(VIEW_POLICIES[dest].chipEnv);
    // …and the fleet's own fade flips on the same frame, for the same reason: the from-view held
    // it through the visible OUT phase, and from here the DESTINATION's row owns it alone — so a
    // placed view reveals the fleet at the grids for its entry flight, and a parked one leaves
    // nothing to pop when the group hides.
    this._fleetFade(null, VIEW_POLICIES[dest].fleet);
    // ledger snaps nothing — it freezes morph at the source view's value.
    // Bring the DESTINATION's frame state up BEFORE any framing math reads it: the hyper
    // root's scale is still collapsed from geo's morph 1 at this instant (a hub
    // getWorldPosition would return ~the origin), and the globe group still carries the
    // source view's rotation (the hyper tilt+spin only reasserts later in the loop).
    this.layers.root.scale.setScalar(Math.max(0.0001, 1 - this.morph));
    if (dest === "hyper") {
      this.globe.setHyperSpin(this._hyperSpinY, this._hyperTiltX);
      this.layers.setHyperSpin(this._hyperSpinY, this._hyperTiltX);
    }
    this._applyDestLayout(dest);
  }

  // The per-view destination LAYOUT + camera framing, applied either immediately (flat/boot path)
  // or at the mid-flight transition boundary (3D↔3D). Moved here verbatim from setMode's per-mode
  // blocks; the ledger LAYOUT snaps (globe.applyLedgerLayout + layers.setLedger's hard hide) belong
  // at the boundary so the hyper furniture FADES out under the alpha instead of vanishing at switch
  // time, and the camera flies during the IN phase rather than at transition start.
  // Reached ONLY via _applyBoundary, whose `dest` is always a 3D view (hyper/geo/ledger/trend) —
  // flat/"soon" views never route here (they PARK the fleet and never apply a destination
  // layout, see setMode's !is3D branch). So there is no flat-view reset case below.
  // The per-view owner of the subject-arrival beat (see _applyDestLayout's note).
  private _entryViewFor(mode: Mode): { beginEntry(): void; releaseEntry(): void } | null {
    if (mode === "ledger") return this.ledger;
    if (mode === "geo") return this.globe;
    if (mode === "hyper") return this.layers;
    if (mode === "supply") return this.plant;
    return null;
  }

  private _applyDestLayout(mode: Mode) {
    // THE SUBJECT-ARRIVAL BEAT (user, 2026-08-16 — "give each view a place to animate their
    // view-specific subjects as the final view construction part"): every 3D view owns a
    // begin/release pair — armed here as the destination layout lands, held through the
    // choreography, RELEASED at the transition's completion edge as the scene's closing beat
    // (ledger: the snapshot drop; geo: the density glow breathing in under the stacks; hyper:
    // the tethers sweeping out from the core; supply: the vessels falling into place, the pipes
    // laying, each tank's contents growing, then the beads). A direct arrival with no transition releases
    // immediately. (⚠️ 2026-08-16: the ledger call was silently LOST once by an edit anchored
    // on a wrong parameter name — the effect ran nowhere while every test passed.)
    const entryView = this._entryViewFor(mode);
    if (entryView) {
      entryView.beginEntry();
      if (!this.transition.active()) entryView.releaseEntry();
    }
    // Snapshots view reuses the SAME hub/node meshes, laid into planar rows / lanes. These are the
    // boundary-only layout snaps (invisible: the nodes are gathered): the hyper furniture hard
    // hide/show and the node lane placement.
    const inLedger = mode === "ledger";
    this.layers.setLedger(inLedger);
    this.globe.applyLedgerLayout(inLedger);
    // The scene now draws THIS view, so the node emphasis is its ladder's alone (`_syncSceneNode`):
    // leaving Geography for Snapshots, the carried node stands down here, with every chip gathered.
    this._sceneView = is3D(mode) ? mode : null;
    this._syncSceneNode();
    // The Snapshots view: keep the reused meshes visible (the render loop places them into the
    // planar rows + shows the centered live snapshot); just dim non-selected columns and frame it.
    if (mode === "ledger") {
      this.layers.focusId = null;
      this.globe.focusDensest(false);
      // The same per-view row the generic branch below reads — this branch returns early, so it
      // needs its own write, but not its own OPINION (the hardcoded `false` here is what the
      // `mode !== "geo"` line never actually reached; convention 8, one home).
      this.ctx.controls.autoRotate = VIEW_POLICIES[mode].autoRotate;
      this.globe.setFilter(this._ledgerNet()); // dim non-selected metagraph columns (no camera move)
      this.ledger.setFilter(ledgerLens(this._ledgerNet())); // the chamber's COLOURED dim, through the ledger's lens (dag = the whole chamber)
      this._refreshLedger();
      // Ledger uses the SHARED overview camera — the group transform (config.viewRotY/viewScale)
      // frames the resting pose central/untilted, and it is the view's ONE pose: every rung
      // resolves to it, so arriving with a node or a network carried lands here too.
      this._resolveFocus();
      return;
    }
    // hyper / geo / trend (ledger returned above; flat views never reach here — see the method
    // note). trend falls through this generic branch too: applyFilter/_commitViewEntryAncestry
    // are both gated to hyper/geo internally and no-op for it (no shared nodes to dim or carry
    // ancestry for), and _resolveFocus still lands the camera correctly — LADDERS.trend has its
    // own rungs and resolvers, both landing on `FOCI.trend` plus its focus lean.
    // Convention 7: the per-view row, never a deny-list. `mode !== "geo"` sat here until
    // 2026-09-18 and had already gone wrong — the trends view inherited hyper's idle spin by
    // default, which slid a page of charts sideways forever and kept the projector awake.
    this.ctx.controls.autoRotate = VIEW_POLICIES[mode].autoRotate;
    this.applyFilter(false); // apply the filter's visuals, but leave the camera to _resolveFocus
    // The carried node's ancestry for THIS view (country + provider in geo, the composition
    // group in hyper) was committed at the click (`setMode`, 2026-10-24), so the focus walk below
    // already sees every parent rung and the finer node rung wins the camera.
    // A selection's camera position carries across view switches: frame the selected node in the
    // new view (geo → its globe spot, hyper → its shell point), else the filter's default framing.
    this._resolveFocus();
  }

  // Re-derive the destination view's own ancestry rungs for a node selection that carried into it
  // (domain/pickActions.viewEntryActions — the same table a click in this view runs), and apply
  // them through the ONE executor. View-scoped rungs are cleared on leaving their view, so this is
  // what puts the country/provider (geo) or the composition group (hyper) back under the carried
  // node instead of leaving its parent card slots on their ghosts.
  private _commitViewEntryAncestry(mode: Mode) {
    const st = useStore.getState();
    const acts = viewEntryActions({
      mode,
      filter: st.filter,
      pick: st.inspect,
      compositionSel: this._compositionOf(st.inspect),
    });
    if (acts.length) applyClickActions(acts, { arrival: true });
  }

  // `focusCamera` is false for BACKGROUND data refreshes (new cluster/meta/geo arriving) — they
  // must re-assert the filter's dimming/visibility on the freshly-built nodes WITHOUT yanking the
  // camera back to the filter preset (that was the "camera randomly resets" bug). Only a user
  // action (changing the view or the filter) moves the camera.
  applyFilter(focusCamera = true) {
    // Cache the focused hub record for the render loop's DoF read (killed the per-frame
    // `metas.find` — Task 15 allocation fix). `layers.metas` never gets rebuilt after
    // construction (config-driven, fixed 10 hubs), so this stays valid until the next filter/mode.
    this._dofMeta = this.layers.metas.find((x) => x.cfg.id === this.filter) ?? null;
    if (this.mode === "geo") {
      this.globe.setFilter(this.filter); // also clears globe.countryFilter
      // Re-assert a live country drill: setFilter clears the Globe's drill BY DESIGN for a
      // user filter switch (the subscription nulls this.country before calling us), but this
      // also runs on every background cluster/meta poll (_applyMetagraphs → applyFilter(false))
      // — without the re-assert, the poll silently wiped the drill's dim + border seconds
      // after every drill while the store/engine still said drilled (long-standing bug).
      if (this.country != null) this.globe.setCountry(this.country);
      if (focusCamera) this._resolveFocus();
    } else if (this.mode === "hyper") {
      // Dim the non-selected nodes ("the others") so the selected network stands out, on top
      // of the camera focus + DoF. "all" dims nothing (setFilter no-ops the dim).
      this.globe.setFilter(this.filter);
      if (focusCamera) this._resolveFocus();
    } else if (this.mode === "ledger") {
      // The committed network's COLOURED DIM: the other networks' ribbons, bands and tiles drop to
      // their own hue, this one's hold identity down the whole trail (four-tier emphasis). Geometry
      // never moves and the camera holds the one ledger pose: the per-lane and per-node framings were
      // retired (2026-08-09) and the commit tilt became that pose (2026-11-01), so the ladder's
      // NETWORK rung resolves to it, not a lane fly-to.
      this.globe.setFilter(this._ledgerNet());
      this.ledger.setFilter(ledgerLens(this._ledgerNet()));
      if (focusCamera) this._resolveFocus();
    }
    this._publishLeaderboard();
    // Tint the globe's land edge with the selected metagraph's SCENE colour (null → default
    // cyan). NOTE: globe.setEdgeColor currently ignores its argument and always uses the fixed
    // ice-blue rim (see scene/Globe.ts's setEdgeColor/`_edgeColor`) — kept here so a future
    // re-enable doesn't need call-site changes; "dag" now resolves to its own brand hue like
    // any other id, not structural cyan.
    const accent =
      this.filter && this.filter !== "all"
        ? new THREE.Color(identitySceneHex(this.filter, this._theme)).getHex()
        : null;
    this.globe.setEdgeColor(accent);
  }

  // The ladder walk (domain/focusLadder): first ACTIVE rung whose resolver succeeds wins the
  // camera; resolver failure (unlocatable subject, topology not loaded) falls through — the
  // per-view fallback chains, made uniform. Resolvers are the ONLY camera-framing entry points
  // for selection state; they keep their scene side effects (globe lean/spin, autoRotate).
  private _resolvers: Record<ResolverKey, () => boolean> = {
    geoNode: () => {
      const p = useStore.getState().inspect;
      if (!p || !("geo" in p) || !this.globe.focusNode(p.geo)) return false;
      this.ctx.controls.autoRotate = false;
      this._focusNode();
      return true;
    },
    geoCohort: () => {
      if (!this.globe.focusCohort()) return false;
      this.ctx.controls.autoRotate = false;
      cohortFraming(this.cam.out);
      // dolly-exempt like nodeFraming; structureMoves because the globe spins to the cohort while
      // this pose is fixed — a sibling swipe is a nudge over a real move (the dim gate's note).
      this.cam.tweenTo(this.cam.out.pos, this.cam.out.target, false, true);
      return true;
    },
    geoCountry: () => {
      if (this.country == null) return false;
      // Country drill: the country's SHAPE leads — spin to its polygon centroid and frame its
      // angular extent (domain countryShape), so the country itself sits centred regardless of
      // where its nodes cluster.
      const shape = this.globe.focusCountryShape(this.country);
      if (shape) {
        countryFraming(shape.latAngle, shape.angularRadius, this.cam.out);
        // structureMoves: the pose is shape-keyed, so two similar countries can same-pose while
        // the globe spins half the world between them.
        this.cam.tweenTo(this.cam.out.pos, this.cam.out.target, true, true);
        return true;
      }
      // Degraded mode while the countries topology loads: the node-mean concentration framing
      // (still a COUNTRY-level pose — this rung handles its own fallback, it does not fall to
      // the network rung; matches the pre-ladder behaviour).
      const R = this.globe.focusDensest(true);
      if (R == null) return false;
      this.cam.focusGeo(R, true); // structureMoves: densest-cluster spin under a radius-keyed pose
      return true;
    },
    geoNetwork: () => {
      const R = this.globe.focusDensest(true);
      if (R == null) return false;
      // ONE ANGLE ON THE GLOBE (user, 2026-10-25): the network rung inherits the REST pose — the
      // globe's spin to the densest cluster says "this network", and the camera holds —
      // `structureMoves` skips the nudge and dims the HUD for the turn (cameraRig's FOCI note).
      this.cam.focus("geo", true);
      return true;
    },
    geoOverview: () => {
      this.globe.focusDensest(false);
      this.cam.focus("geo");
      return true;
    },
    hyperNode: () => {
      // Hyper's node rung has no pose of its own — it frames the node's NETWORK, exactly as the
      // composition rung below it does (user, 2026-08-13: arriving here with a node selected "should
      // behave the same as when (only) a metagraph filter is selected"). The view's subject is the
      // structure; a node is one bead on a shell, and the retired per-node framing (cameraRig's hyper
      // block) dived past the hub and shells that say what the bead belongs to. The click is still
      // answered — the destination is the pose already held, so _tweenTo runs the commit NUDGE.
      return this._resolvers.hyperNetwork();
    },
    hyperComposition: () => {
      // A composition group is network-scoped by construction (its toggle commits the filter
      // first), so it has no pose of its own — it frames its NETWORK, the containment the card
      // describes. Same resolver body as the network rung, kept as its own key so the rung can
      // grow a pose later without touching the ladder.
      return this._resolvers.hyperNetwork();
    },
    hyperNetwork: () => {
      this.globe.focusDensest(false);
      this.cam.focusFilter(this.filter); // handles hub-not-found by falling to overview internally
      return true;
    },
    hyperOverview: () => {
      this.globe.focusDensest(false);
      this.cam.focusFilter("all"); // the existing "all" path: focusId cleared, tilt eased, overview pose
      return true;
    },
    // The Snapshots view has ONE camera POSE (user, 2026-08-09) — both finer rungs delegate to the
    // overview, so committing a network or a node is answered by COLOUR (plus the overview's own
    // commit orbit), never by a pose of its own. Two framings were tried here and RETIRED, for the
    // same reason in two shapes:
    //
    //   · `cameraRig.ledgerLaneNudge` shifted the pose a fraction toward the committed lane as a
    //     commit acknowledgement. But the field is FIXED and symmetric — every lane always owns its
    //     slice — so any lateral move pushes the far end out of frame, losing geometry the view
    //     just promised stays put. The colour tiers already say which network leads.
    //   · `cameraRig.ledgerNodeFraming` flew to the selected chip in its tray. The trays are visual
    //     aid: machines FILLING the chamber, not the actors in it. The snapshots are the subjects,
    //     so a node pick commits its cards and leaves the room where it is.
    //
    // The network rung keeps its own resolver key rather than leaving LADDERS.ledger — the rung
    // still drives deselect stepping and its rail slot — and it returns TRUE so the walk stops here.
    // View entry runs through `_resolveFocus`, so falling through would reach this very pose under
    // another name, and a `false` would read as "no pose available" when there is exactly one.
    // (The node rung left the ledger's ladder on 2026-11-08 with its card; it has no key.)
    ledgerNetwork: () => this._resolvers.ledgerOverview(),
    ledgerOverview: () => {
      this.cam.focus("ledger");
      return true;
    },
    // The History view has ONE camera POSE, exactly as the Snapshots chamber does — `FOCI.trend`,
    // the frontal resting pose — with ONE state-keyed variation, the focus LEAN below. The network
    // rung has no pose of its own and inherits its parent's (camera principle 2): with a filter
    // committed the stack holds a single plane, which `stackPoses` already CENTRES, so there is
    // nothing left for a camera to say about it.
    trendNetwork: () => this._resolvers.trendOverview(),
    trendOverview: () => {
      // The lean is keyed on the committed FOCUS, like the ledger's tilt is keyed on the filter, so
      // both rungs inherit it by delegating here and releasing the focus tweens back out on its own.
      // ⚠️ LAYOUT DATA (rule 6): `focusDepth` reads the published roster, the committed focus and
      // the SCROLL — exactly the three things `stackPoses` places the planes from — never a
      // projected plane or a scene matrix. An off-roster focus answers 0, and so does one the
      // visible window does not hold (nothing is re-dealt there), which is the resting pose exactly.
      const st = useStore.getState();
      const depth = focusDepth(st.trendIds, st.trendFocus, st.trendScroll);
      const f = FOCI.trend;
      // THE WIDTH FIT (2026-09-26): the resting distance is the one at which the front card spans
      // its share of the free band between the rails (`trendStack.fitDistance`, from the live
      // canvas box, the camera's lens and `railGapPx`) — the same 92% on every tier, where the √
      // aspect lever left tablet at 72% and phone clipped. It is this pose's whole dolly, so the
      // flight is `dolly: false`: the three global levers scale (pos − target) about the target,
      // which is exactly what the fit decided (see `trendFit`). The focus lean composes on top.
      const el = this.ctx.renderer.domElement;
      const dist = fitDistance(
        railGapPx(window.innerWidth, this.railsHidden),
        el.clientHeight || window.innerHeight,
        this.ctx.camera.fov,
        breakpointOf(window.innerWidth) === "phone",
      );
      trendFit(f.pos, f.target, dist, this.cam.out.pos);
      trendFocusPush(this.cam.out.pos, f.target, depth, this.cam.out.pos);
      this.cam.out.target.copy(f.target);
      // A commit that lands on the pose already held — focusing plane B while A is focused — takes
      // the NUDGE, since the lean is the same wherever the focus points (camera principle 3,
      // applied by `tweenTo`).
      this.cam.tweenTo(this.cam.out.pos, this.cam.out.target, false);
      return true;
    },
    // The whole plant's pose (the deck, a line, nothing committed); a holder has its own (`supplyHolder`).
    // THE WIDE PLANT IS FITTED (user, 2026-12-07: "fit the plant"): `FOCI.supply`'s axis, at the
    // distance where the plant's box (`SupplyView.fitBox`, layout data) spans its share of the gap
    // between the rails and of the band between the bars (`cameraRig.plantFit`) — History's species
    // of fit, so the flight is `dolly: false`. The phone's tall plant keeps its tuned pose.
    supplyOverview: () => {
      const box = this._plantArrangement === "wide" ? this.plant.fitBox() : null;
      this._roomShift = 0;
      if (!box) {
        this._lensFrac = 0;
        this.cam.focus(this._plantArrangement === "tall" ? "supplyTall" : "supply");
        return true;
      }
      this._fitPlant(box, PLANT_FIT);
      return true;
    },
    // THE HOLDER RUNG FRAMES THE HOLDER (user, 2026-12-07: "camera movement should follow the card rung.
    // When we navigate holders, focus the camera on the container"): the plant's own fit, over the
    // holder's standing tanks (`SupplyView.holderBox`, layout data) at `HOLDER_FIT` of the band — the
    // same level camera and heading, so stepping holder to holder slides along the plant. The deck, a
    // line and a holder with nothing on the stage answer false and fall through to the plant's pose. On a PHONE the tall plant's level camera frames the holder's ROW (user, 2026-12-08: "On
    // phone mode, the camera does not zoom on the container when a holder is selected"): no rise, on
    // `FOCI.supplyTall`'s heading, at `HOLDER_FIT_TALL`; the phone has no callout to make room for.
    supplyHolder: () => {
      const st = useStore.getState();
      const holder = holderOf(st.plantBracket, st.plantPart);
      const box = holder ? this.plant.holderBox(holder) : null;
      if (!box) return false;
      if (this._plantArrangement === "tall") {
        this._roomShift = 0;
        this._fitPlant(box, HOLDER_FIT_TALL, "supplyTall", 0);
        return true;
      }
      // The band the callout is placed in is the MEASURED one between the rails' inner edges
      // (`ChromeBounds`, CalloutSync's own band) — narrower than `clearGapPx`, which counts the gutters.
      const c = this._chrome.read();
      this._roomShift = calloutRoomShift(Number.isFinite(c.railR) ? c.railR - c.railL : clearGapPx(window.innerWidth, this.railsHidden));
      this._fitPlant(box, HOLDER_FIT);
      return true;
    },
  };


  /** Fly the wide plant's level camera to fit `box` at `fit` of the band between the rails and the bars
   *  (`cameraRig.plantFit`), with the lens shift it returns. History's species of fit: `dolly: false`. */
  private _fitPlant(box: { min: readonly number[]; max: readonly number[] }, fit: number, pose: "supply" | "supplyTall" = "supply", rise?: number): void {
    const el = this.ctx.renderer.domElement;
    const h = el.clientHeight || window.innerHeight;
    const c = this._chrome.read();
    const bandH = Math.max(1, (c.bandOn ? c.bandTop : h) - c.top);
    const f = FOCI[pose];
    this._lensFrac = plantFit(f.pos, f.target, box, this.ctx.camera.fov, clearGapPx(window.innerWidth, this.railsHidden), bandH, h, this.cam.out.pos, this.cam.out.target, fit, rise) / h;
    this.cam.tweenTo(this.cam.out.pos, this.cam.out.target, false);
  }

  // Resolve the camera for the CURRENT selection state by walking the current view's ladder  // (domain/focusLadder.LADDERS) — the one entry point every selection-driven camera flight
  // goes through (a filter/country/cohort/layer/inspect change, a view switch, a transition
  // boundary). No-ops outside the 3D views.
  //
  // `from` starts the walk at a COARSER rung, skipping the finer ones: the rail's boxed rung asking
  // to be framed (store.focusRung). Same rungs, same resolvers, same poses a row click lands on —
  // the only difference is where the walk begins, so a card and a row can't drift. Falling THROUGH
  // to coarser rungs stays intact, which is also the safety net if the named rung isn't active.
  private _resolveFocus(from?: FocusLevel): void {
    // A pose flight re-takes the camera from a free orbit (see _onControlsStart) — every
    // resolver path lands the camera on a canonical pose, so the next rails toggle may
    // compose its lean again. And a resolve is a SUBJECT flight unless the caller marks it
    // otherwise right after (the rails toggle, the aspect re-frame) — the callout hides
    // through subject flights and rides the same-subject ones.
    this._freeOrbit = false;
    this._sameSubjectFlight = false;
    const st = useStore.getState();
    if (!is3D(this.mode)) return;
    const sel: SelectionSnapshot = {
      inspectIsNode:
        !!st.inspect && (st.inspect.kind === "l0" || st.inspect.kind === "l1" || st.inspect.kind === "metanode"),
      cohort: st.cohort,
      composition: st.composition,
      country: this.country,
      filter: this.filter,
      plantBracket: st.plantBracket,
      plantPart: st.plantPart,
    };
    const rungs = LADDERS[this.mode];
    const start = from ? rungs.findIndex((r) => r.level === from) : 0;
    for (let i = Math.max(start, 0); i < rungs.length; i++) {
      const rung = rungs[i];
      if (rung.active(sel) && this._resolvers[rung.resolver]()) return;
    }
  }

  // Node framing: zoomed in, camera low in front of the node, line of sight skimming across the
  // globe surface toward the horizon. The look-at point sits ABOVE the node's apparent position,
  // which settles the node at the LOWER-third line (user; rule-of-thirds — centred read wrong)
  // with the horizon + sky filling the upper frame.
  private _focusNode() {
    // The one geo node pose (cameraRig.nodeFraming — latitude-independent via Globe.focusNode's
    // NODE_RAISE contract). Dolly-exempt: its numbers are absolute (see CAM_ZOOM's note).
    nodeFraming(this.cam.out);
    // structureMoves: one fixed pose over a globe spin, like the cohort rung (the dim gate's note).
    this.cam.tweenTo(this.cam.out.pos, this.cam.out.target, false, true);
  }

  // Compute the per-country leaderboard for the active filter and push it to the store
  // (the React Leaderboard reads it). Cheap.
  private _publishLeaderboard() {
    // Flat node list for the explorer node browsers (read-only; the policy says which views have
    // one — geo's Nodes-by-country, hyper's Nodes-by-network — so it empties elsewhere). Published
    // FIRST + unconditionally: a metagraph's rows come from metaNodes, which load independently of
    // the DAG core, so this must NOT be gated on the validator set (bug: "no nodes reported" while
    // the core was still loading).
    useStore.getState().setSelNodes(VIEW_POLICIES[this.mode].nodeList ? this.globe.listNodes(this.filter) : []);
    // The whole catalog's placed rows, for the Hypergraph explorer's per-network counts — the
    // same builder, unfiltered, on the same edges (a filter change, a poll).
    useStore.getState().setAllNodes(VIEW_POLICIES[this.mode].nodeList ? this.globe.listNodes("all") : []);
    // The per-country leaderboard needs the validator set — skip it until the core has loaded.
    if (!this.globe.nodes?.length) return;
    const countries = this.globe.countryStats(this.filter);
    useStore.getState().setLeaderboard({ countries });
  }

  // ---- picking → src/engine/Picking.ts (the split, review 2026-10-24) ----
  // The Engine keeps the GATES a pick runs behind — the long-press disarm, the mid-drag skip, the
  // transition's misleading window, a double-tap's eaten click, a drag's drift — and hands a
  // pick that passes them to `Picking`, which owns the raycast, the hover channels and the click's
  // decision table. `_pickSuppressed` stays here because the render loop and the tap recogniser
  // read it too.
  // THE SCENE'S NODE SELECTION (final review 4, I1; user 2026-11-10): a node carried into a view
  // whose ladder has no node rung — Snapshots — is shown nowhere there, though its selection holds
  // for the views that have it. So the globe gets the committed node only while the view the scene
  // draws (`_sceneView`, adopted at the boundary) or the one it is entering has the rung
  // (`focusLadder.sceneShowsNode`) — and with it go the chip's boost and swell, the trays'
  // dim-back and the signer glow's yield (`Globe._frameCtx`'s `ancestryGlow`). Re-run on an
  // `inspect` change, at the switch and at the boundary.
  private _syncSceneNode(): void {
    const entering = is3D(this.mode) ? this.mode : null;
    const id = sceneShowsNode(this._sceneView, entering) ? this._pickNodeId(useStore.getState().inspect) : null;
    this.globe.setSelectedNode(id);
  }

  // The stable per-machine id of a node pick (a validator by its node id, a metagraph node by
  // its ip) — keys the persistent selection glow, matching the hover-pairing in _handleMove.
  private _pickNodeId(p: PickDescriptor | null): string | null {
    if (!p) return null;
    if (p.kind === "l0" || p.kind === "l1") return p.node?.id ?? null;
    if (p.kind === "metanode") return p.node?.ip ?? null;
    return null;
  }

  // Picking stays suppressed while the transition MISLEADS — but not a moment longer (user,
  // 2026-08-16: "when I arrive in hyper I can't click a node ... at some moment it starts to
  // work"). The full choreography runs ~3.9s while the destination READS ready after ~1.9s
  // (furniture built, most nodes landed): the OUT phase and early IN stay suppressed (nodes
  // bunched at the staging grid — a ray there hits the wrong machine), but once the disperse
  // ramp passes 0.6 the fleet is in its ease-out tail, converging on real positions, and a
  // click means what it looks like. `settleAlpha` is the same ramp the geo glow rides.
  private _pickSuppressed(): boolean {
    // The Briefing's stage is look, don't touch: a drag orbits, but nothing behind the hidden HUD picks.
    if (useStore.getState().briefing != null) return true;
    if (!this.transition.active()) return false;
    if (this.transition.phase !== "in") return true;
    return !is3D(this.mode) || this.transition.settleAlpha(this.mode) < 0.6;
  }

  private _handleMove(e: MouseEvent) {
    // Travel past the fingertip slop is an orbit, not a press — disarm the pending long-press.
    if (this._lpTimer !== undefined && Math.hypot(e.clientX - this._downX, e.clientY - this._downY) > DOUBLE_TAP_SLOP) {
      this._lpCancel();
    }
    // Mid-drag (orbiting): no hover picking — raycasting the planes every move would flicker the
    // layer highlight across the stack while the user is just navigating.
    if (e.buttons !== 0) return;
    if (this._pickSuppressed()) return; // early flight only — see the note on _pickSuppressed
    this.picking.move(e);
  }

  private _handleClick(e: MouseEvent) {
    const drift = Math.hypot(e.clientX - this._downX, e.clientY - this._downY);
    const say = (verdict: string, extra?: Record<string, unknown>) => {
      if (this._clickDebug) console.log(`[clickdebug] ${verdict}`, { drift: Math.round(drift * 10) / 10, mode: this.mode, filter: this.filter, ...extra });
    };
    // The second tap of a double tap zoomed instead — see onUp. Spent here, so it can only ever
    // eat the one click its own pair produced.
    if (this._eatClick) {
      this._eatClick = false;
      say("EATEN — second tap of a double-tap zoom");
      return;
    }
    // A click that ends a drag (orbit/pan) is navigation, not selection — see onDown.
    if (drift > 5) { say("DISCARDED — pointer moved >5px between press and release (read as a drag)"); return; }
    if (this._pickSuppressed()) {
      say("SUPPRESSED — view transition still misleading", { phase: this.transition.phase });
      return;
    }
    this.picking.click(e, say);
  }

  /** The network the LEDGER resolves against — `domain/tickNet.ledgerNetwork`, one home. */
  private _ledgerNet(): string {
    return ledgerNetwork({ filter: this.filter, tickNet: this.tickNet, snapOrdinal: this.snapOrd });
  }

  // The composition group a PICK belongs to — network + make-up key. null when the pick isn't a
  // node, carries no role info (the group would be meaningless), or the CURRENT view's ladder has
  // no composition rung (today: hyper alone, but the ladder table says so, not this method).
  private _compositionOf(p: PickDescriptor | null): CompositionSel | null {
    if (!p || !is3D(this.mode) || !hasLevel(this.mode, "composition")) return null;
    const node = "node" in p ? p.node : null;
    const netId = pickNetId(p);
    if (!node || !netId) return null;
    const comp = compositionRows([node])[0]; // event-time (a click)
    if (!comp) return null;
    return { netId, key: compositionKey(comp.label, comp.codes) };
  }

  // Member ids of a committed composition group, resolved from the published node list the
  // explorer browses (one id per MACHINE — the same dedupe, so the 3D glow and the row count
  // can't disagree). null when the group has vanished from the current list.
  private _compositionIds(sel: CompositionSel | null, rows: NodeRow[]): string[] | null {
    if (!sel) return null;
    const g = compositionGroups(rows).find((x) => x.key === sel.key); // event-time
    if (!g) return null;
    return g.rows.map((r) => hoverKeyOf(r.pick)).filter((k): k is string => !!k);
  }


  // ---- render loop (ports main.js animate) ----
  private start() {
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.stats?.begin();
      this.clock.update(); // Timer: advance once per frame before reading the delta
      const dt = Math.min(this.clock.getDelta(), 0.05);
      // Published for the DOM-side projectors, which ease on their own clock rather than through a
      // phase argument. `?slowmo` divides it exactly as the choreography's tick does, so the debug
      // flag stretches the stack's travel with everything else instead of leaving it at full speed.
      this._frameDt = dt / this._choreoScale();
      // ---- THE FRAME ORDER CONTRACT (spec C#1) -------------------------------------------
      // Phases run in this order and NOTHING may mutate a pose after the phase that derives
      // from it: inputs/boundary → camera → motion (spin/rotation) → derived frames (staging
      // plane) → scene writes → render. Three staging bugs were same-frame ordering bugs
      // (consumer read state a later mutation changed: group matrix, camera pose, rotation
      // tween). New per-frame work goes in the phase whose inputs it needs — never earlier.
      this._integrateInputs(dt);   // policy/bloom + transition tick + boundary application
      this._integrateCamera(dt);   // tween → controls → altitude clamp (the camera settles HERE)
      const zoomedIn = this._integrateMotion(dt); // hyper spin/tilt ease + globe rotation (poses final after this)
      this._deriveFrames();        // staging plane from the SETTLED camera + rotation
      this._writeScene(dt, zoomedIn); // morph/alphas/visibility/view updates/DoF — reads only settled state
      this._publishMotion();       // one boolean for the HUD: is anything above still moving?
      this.ctx.renderFrame();
      if (this._onReady) {
        const cb = this._onReady;
        this._onReady = undefined;
        cb();
      }
      this.stats?.end();
    };
    loop();
  }

  private _integrateInputs(dt: number) {
    const policy = VIEW_POLICIES[this.mode];
    this._policy = policy;

    // Per-view bloom (ViewPolicy.bloom): hyper/geo run calmer than ledger — their dense, bright
    // emitters (core, node field, additive coastal walls) piled up an additive bleed + a
    // strength-driven "black halo" ring + fuzzy walls, worst on OLED/HDR. The mark pass's blur reads
    // strength/radius/threshold from these knobs each render (SceneContext.renderFrame), so a
    // per-frame set is enough (and it tracks a mode switch immediately).
    const pb = policy.bloom;
    // × the theme's level (spec §5). Strength alone: radius and threshold say WHAT blooms and how
    // wide the halo is — the pass's shape — while strength is how much of it lands, which is the
    // one thing a paper ground wants near-zero.
    this.ctx.bloom.strength = pb.strength * this._bloomMul;
    this.ctx.bloom.radius = pb.radius;
    // On silver the threshold floors high: only marks brighter than the ground may halo.
    this.ctx.bloom.threshold = this._bloomMul < 1 ? Math.max(pb.threshold, LIGHT_LOOK.bloomFloor) : pb.threshold;
    // Paper skips the pass outright rather than running it at zero strength — the composer's own
    // `enabled` flag, the same lever the DoF pass sits behind (SceneContext). A plain boolean
    // write, so the frame body still allocates nothing.
    this.ctx.bloom.enabled = this._bloomMul > 0;

    // ---- view-transition choreography ------------------------------------------------------
    // Advance the machine; tick() returns TRUE exactly once, at the OUT→IN boundary. The nodes
    // are then fully gathered and both furnitures are dark, so snapping the destination layout +
    // morph + starting the camera flight here is invisible.
    if (this.transition.tick(dt / this._choreoScale()) && this._pendingBoundary) {
      const dest = this._pendingBoundary;
      this._pendingBoundary = null;
      this._applyBoundary(dest);
    }
    // The DOC overlay's bare-stage hide fires here, FRAME-ALIGNED with the choreography (armed
    // by the doc fold): while the OUT phase runs the fleet must stay visible — the nodes flying
    // to the parked grids IS the exit animation, whatever the destination — and the first frame
    // past it (the boundary; or no transition at all: a cold flat boot, a doc opened from an
    // already-flat view) the gathered fleet blinks off as the document rises. Never a wall-clock
    // timer: at low FPS the dt clamp stretches the choreography, and a timer would hide the
    // fleet mid-flight.
    if (this._docHideArmed && this.transition.phase !== "out") {
      this._docHideArmed = false;
      this._docFleetFaded = true;
      this._fleetFade(null, VIEW_POLICIES[this.mode].fleet);
      // The same boundary frame releases the document's entrance (store.docStageReady) — the
      // fleet blinking off and the prose rising are one moment, on the choreography's own clock.
      useStore.getState().setDocStageReady(true);
    }
    // Reversal-gap completion edge: a 3D→3D retarget that flipped straight back to its origin
    // mid-OUT never fires a boundary, so a commit landing mid-flight only updated the store —
    // the camera was held (transition.holdCamera()) and never replayed. Re-derive it once the
    // transition settles.
    if (this._wasTransitionActive && !this.transition.active() && this._resettleFocus) {
      this._resettleFocus = false;
      this._resolveFocus(); // a mid-OUT commit's framing was held — re-derive from committed state
    }
    // The transition's completion edge releases the destination view's held subject-arrival
    // beat — the choreography is over, the closing beat may play (see _applyDestLayout).
    if (this._wasTransitionActive && !this.transition.active()) {
      this._entryViewFor(this.mode)?.releaseEntry();
    }
    this._wasTransitionActive = this.transition.active();
  }

  private _integrateCamera(dt: number) {
    const policy = this._policy;
    // Camera integration runs BEFORE the staging plane is derived: the plane is anchored to
    // the camera, and computing it from a pre-tween pose made every staged node trail the
    // camera by one frame — a visible drift-and-return on the hyper→geo flight (user,
    // 2026-07-17). Tween → roll ease → controls → altitude clamp, THEN the plane.
    this.cam.update(dt);
    // The view's orbit limits (viewPolicy.maxPolarAngle / azimuthSpan) hold only at rest: a flight
    // or a transition may start from a pose outside them, and a clamp there would snap the camera.
    const held = !this.cam.flying && !this.transition.active();
    const span = held ? policy.azimuthSpan : null;
    // A pitch-locked view pins both polar limits to the pitch the pose came to rest at.
    // ON A PHONE ONLY (user, 2026-12-06: "do the camera fixation only for phone").
    if (held && policy.pitchLocked && breakpointOf(window.innerWidth) === "phone") this._lockedPolar ??= this.ctx.controls.getPolarAngle();
    else this._lockedPolar = null;
    // It keeps `PITCH_PLAY` either side of that pitch (user, 2026-12-08: "allow for a bit of vertical
    // camera movement").
    this.ctx.controls.minPolarAngle = this._lockedPolar != null ? this._lockedPolar - PITCH_PLAY : policy.minPolarAngle;
    this.ctx.controls.maxPolarAngle = this._lockedPolar != null ? this._lockedPolar + PITCH_PLAY : (held ? policy.maxPolarAngle : Math.PI - 0.25);
    this.ctx.controls.minAzimuthAngle = span == null ? -Infinity : -span;
    this.ctx.controls.maxAzimuthAngle = span == null ? Infinity : span;
    this.ctx.controls.update();
    // Altitude clamp (policy.minCamAlt): OrbitControls' minDistance is target-relative, and
    // the geo target is off-centre — so after the controls settle, push the camera back out
    // to the minimum radius from the ORIGIN if a dolly/orbit carried it inside. In-place (no
    // alloc); grazing feel: past the floor the camera slides along the sphere to the target.
    const minAlt = policy.minCamAlt;
    if (minAlt != null && this.ctx.camera.position.lengthSq() < minAlt * minAlt) {
      this.ctx.camera.position.setLength(minAlt);
    }
    // ---- the phone sheet's shift (domain/sheetShift.ts) ------------------------------------
    // LAST in the camera phase, after the pose has settled: a projection offset that moves the
    // framing centre up into the band a bottom sheet leaves free. Eased here on the frame clock
    // toward the store's target (the larger of the two docks' covers — their exits lag), and
    // written through `setViewOffset` only when it or the canvas box changed, since that call
    // rebuilds the projection matrix every projector and the raycaster read this frame.
    {
      const st = useStore.getState();
      const el = this.ctx.renderer.domElement;
      const w = el.clientWidth || window.innerWidth;
      const h = el.clientHeight || window.innerHeight;
      // The Briefing's caption on a phone, the same lift. It outlives the tour while the HUD slides
      // back: the bars' edges are final only once they land, so the one ease runs to where the scene
      // rests. Wider tiers need no lift: the words fit under the framing the HUD's own bars measure.
      const lifting =
        breakpointOf(window.innerWidth) === "phone" &&
        ((st.briefing != null && !st.briefingLanding) || performance.now() < this._liftHeldUntil);
      if (lifting !== this._lifting) {
        this._lifting = lifting;
        this._settleFrom = null;
        if (!lifting) {
          this._chrome.refresh();
          this._settleFrom = this._sheetShift;
          this._settleAt = performance.now();
        }
      }
      const words = lifting ? h * BRIEFING_COVER : 0;
      const chromeShift = lifting ? 0 : this._chromeShift();
      const target =
        sheetShiftPx(Math.max(st.sceneCoverBExplore, st.sceneCoverBDetails, st.sceneCoverBVitals, words), h) + chromeShift;
      const d = target - this._sheetShift;
      const settling = this._settleFrom == null ? null : performance.now() - this._settleAt;
      if (settling != null && settling >= BRIEFING_SETTLE_MS) this._settleFrom = null;
      // REDUCED MOTION SNAPS (review, 2026-09-28): a whole-scene slide of up to half the viewport,
      // riding a sheet, is exactly the large-area motion the setting exists to remove. The sheet
      // itself is already instant there (its transition is motion-reduce:transition-none).
      this._sheetShift =
        this._reduceMotion.matches
          ? target
          : this._settleFrom != null
            ? liftSettling(this._settleFrom, target, settling!)
            : Math.abs(d) < 0.25
              ? target
              : this._sheetShift + d * (1 - Math.exp(-SHEET_SHIFT_K * dt));
      // THE RAIL GAP'S CENTRE (viewPolicy.railGapCentre, the Supply plant, 2026-12-07): the framing
      // centre moves sideways to the middle of the gap between the rails, eased with the same clock,
      // so the plant fitted to that gap (`cameraRig.plantFit`) stands in it.
      const gapX = VIEW_POLICIES[this.mode].railGapCentre ? -railGapShiftPx(window.innerWidth, this.railsHidden) + this._roomShift : 0;
      const dx = gapX - this._gapShift;
      this._gapShift = this._reduceMotion.matches || Math.abs(dx) < 0.25 ? gapX : this._gapShift + dx * (1 - Math.exp(-SHEET_SHIFT_K * dt));
      // THE LEVEL CAMERA'S LENS SHIFT (viewPolicy.levelLens, the Supply plant, 2026-12-07): the plant's
      // fit stands the camera level and returns how far down to shift the frame (`cameraRig.plantFit`),
      // so its verticals stay vertical; eased the same way, and released outside the view.
      const lensY = VIEW_POLICIES[this.mode].levelLens ? this._lensFrac * h : 0;
      const dl = lensY - this._lensShift;
      this._lensShift = this._reduceMotion.matches || Math.abs(dl) < 0.25 ? lensY : this._lensShift + dl * (1 - Math.exp(-SHEET_SHIFT_K * dt));
      if (this._sheetShift !== this._sheetShiftApplied || this._gapShift !== this._gapShiftApplied || this._lensShift !== this._lensShiftApplied || w !== this._sheetShiftW || h !== this._sheetShiftH) {
        const cam = this.ctx.camera;
        const offY = this._sheetShift + this._lensShift;
        if (offY === 0 && this._gapShift === 0) cam.clearViewOffset();
        else cam.setViewOffset(w, h, this._gapShift, offY, w, h);
        this._sheetShiftApplied = this._sheetShift;
        this._gapShiftApplied = this._gapShift;
        this._lensShiftApplied = this._lensShift;
        this._sheetShiftW = w;
        this._sheetShiftH = h;
      }
    }
  }

  /** THE ONE ANSWER TO "IS THE SCENE MOVING" (2026-09-26), for the motion hint. Read off the
   *  structures that already drive motion — never a second clock: the view transition's phase
   *  (teardown → build), the camera director's flight (a commit's pose flight, or a nudge over a
   *  structural move), the controls' drag, and the trend stack's ease (the re-deal, a page, a
   *  re-rank) where the view has a stack. Written on EDGES only, so the steady state costs a
   *  boolean compare. */
  private _publishMotion(): void {
    const st = useStore.getState();
    const moving =
      this.transition.active() ||
      this.cam.flying ||
      st.sceneDragging ||
      (this._policy.chartStack && !this.trendStack.settled());
    if (moving !== st.sceneMoving) st.setSceneMoving(moving);
    // The transition's two phases, for the view-switch sentence ("leaving A" → "entering B").
    const ph = this.transition.phase;
    const phase = ph === "out" ? "out" : ph === "in" ? "in" : null;
    if (phase !== st.motionPhase) st.setMotionPhase(phase);
  }

  private _integrateMotion(dt: number): boolean {
    // Freeze the overall sphere spin once the camera is zoomed in to inspect (hyper) — a close-up
    // reads still; the per-node axis spin keeps going. Threshold is well inside the resting pose.
    const zoomedIn = this.mode === "hyper" &&
      this.ctx.camera.position.distanceTo(this.ctx.controls.target) < 45;
    // Hyper resting: spin the whole TILTED structure about its own vertical axis so it reads as
    // slowly-rotating top-down rings (replaces camera autoRotate, which wobbles a tilted
    // structure). ONE shared angle → globe group + root + coreGroup can't desync from the hoops.
    // Frozen when a hub is focused (filter ≠ all) or the camera is zoomed in to inspect.
    //
    // NOT during the OUT phase (user, 2026-08-11 — "the globe jumps to another position when it
    // starts the fade effect"): the teardown still SHOWS the from-view, so writing the
    // destination's frame state there snaps it in plain sight. `mode` flips at switch time and
    // setMode applies the destination's sim gates immediately, which drops geo's `globeSpin` and
    // so un-gates Globe.setHyperSpin — on the very first faded frame the globe group left geo's
    // rotation for hyper's Euler rig. The boundary is where the destination's orientation belongs
    // and _applyBoundary already asserts it there, with the nodes gathered and both furnitures
    // dark. Same rule as the camera hold (viewTransition.holdCamera), one phase later than `mode`.
    if (this.mode === "hyper" && this.transition.phase !== "out") {
      // 0.06 → 0.12 → 0.08 rad/s (user, 2026-09-28, two rounds: "too slow", then "slower the
      // hyper rotation; the node rings can be a bit faster" — the rings' own orbit took the speed,
      // see HyperView's m.orbit): one turn in ~78s.
      // 0.08 rad/s — tried 0.11 on 2026-10-19 and reverted the same hour (user).
      if (this.filter === "all" && !zoomedIn) this._hyperSpinY += dt * 0.08;
      // Ease the shared structure tilt: near-flat while a metagraph is committed so its discs
      // read horizontal from the plain side-on hub framing (user, 2026-07-17 — the structure
      // moves, not the camera); back to the resting overview tilt otherwise.
      const tiltTarget = this.filter !== "all" && this.filter !== "dag" ? HYPER_TILT_FOCUS : HYPER_TILT;
      this._hyperTiltX += (tiltTarget - this._hyperTiltX) * Math.min(1, dt * 2.5);
      this.globe.setHyperSpin(this._hyperSpinY, this._hyperTiltX);
      this.layers.setHyperSpin(this._hyperSpinY, this._hyperTiltX);
    }
    // The globe group's rotation integrates HERE — before the staging-plane conversion — so
    // the world→group-local mapping always reflects THIS frame's final orientation (the geo
    // focusDensest tween otherwise lagged the staged nodes by one frame: the hyper→geo snap).
    this.globe.updateRotation(dt);
    return zoomedIn;
  }

  private _deriveFrames() {
    // The staging plane: a camera-anchored band across the TOP of the viewport (world space;
    // the Globe converts to group-local). Height from the frustum so the grids read the same at
    // any camera pose.
    if (this.transition.active()) {
      // The plane's basis comes from the camera's ACTUAL orientation (its quaternion), NOT
      // the raw camera.up — .up is only the lookAt CONSTRAINT and can diverge from the true
      // screen-up (any camera roll), which anchored the grid below the top of the view and
      // tilted it (user: focused NDT → geo). Local +X/+Y through the quaternion ARE
      // screen-right/screen-up, exactly, whatever the camera's orientation.
      this._gatherR.set(1, 0, 0).applyQuaternion(this.ctx.camera.quaternion); // screen-right
      this._gatherU2.set(0, 1, 0).applyQuaternion(this.ctx.camera.quaternion); // screen-up
      this.ctx.camera.getWorldDirection(this._gatherO); // forward (scratch reuse)
      this._gatherO.multiplyScalar(GATHER_DIST).add(this.ctx.camera.position);
      const h = Math.tan(THREE.MathUtils.degToRad(this.ctx.camera.fov / 2)) * GATHER_DIST;
      // The band clears the HUD it flies in front of: its top edge sits on the rail cards' own
      // top, and it spans the full viewport width when the rails are away. `_gatherO` is the
      // band's TOP EDGE (gatherLayout hangs every grid downward from it).
      const band = gatherBand(window.innerWidth, window.innerHeight, this.railsHidden, this._gatherBand);
      this._gatherO.addScaledVector(this._gatherU2, h * band.topFrac);
      this.globe.setGatherFrame(this._gatherO, this._gatherR, this._gatherU2);
      // The live band, and it decides the pack's DEPTH rather than the chip size: the Globe
      // measures it in capped chip pitches and packs the blocks to fit, so a presentation with
      // more width stages the same chips in fewer, longer rows. Measuring a RAILED band here to
      // size the chips (which is what this did) is no longer needed — nothing about the chip
      // depends on the presentation any more.
      const w = h * this.ctx.camera.aspect * 2;
      this.globe.setGatherFit(w * band.halfWidthFrac, h * band.heightFrac);
      // The band's BOTTOM edge in canvas-local px, for the motion hint to stand below (2026-09-29):
      // the top edge's pixel row plus the pack's depth as a share of the half-frustum. On change
      // only — the band moves on a resize, a rails toggle or a data re-pack, not per frame.
      const halfH = window.innerHeight / 2;
      const bottom = Math.round(halfH * (1 - band.topFrac) + halfH * (this.globe.gatherDepth() / h));
      const st = useStore.getState();
      if (bottom !== st.gatherBottom) st.setGatherBottom(bottom);
    }
  }

  private _writeScene(dt: number, zoomedIn: boolean) {
    const policy = this._policy;
    const show = policy.show;

    // Ledger freezes morph at the view we entered from, so the reused node meshes fly in from
    // THAT layout (globe.ledgerT drives the lane fly-in instead). hyper/geo ease as usual —
    // but a transition FREEZES morph (the boundary snaps it), so the OUT phase keeps the source
    // layout and the IN phase the destination one.
    const target = policy.morph === "toGeo" ? 1 : policy.morph === "frozen" ? this.morph : 0;
    if (!this.transition.active()) this.morph += (target - this.morph) * Math.min(1, dt * 1.1);
    // Keep the hyper root alive across a whole transition (its scale collapses at morph≈1, but the
    // gathered nodes live in globe.group; the furniture fades under setViewAlpha, not this flag).
    this.layers.root.visible = this.morph < 0.985 || this.transition.active();
    this.layers.root.scale.setScalar(Math.max(0.0001, 1 - this.morph));

    // Per-view furniture build/teardown alphas. geo's alpha is read inside globe.setMorph via
    // globe.transition; hyper + ledger read it here (each multiplies its own furniture opacity).
    const hyperAlpha = this.transition.furnitureAlpha("hyper");
    this.layers.setViewAlpha(hyperAlpha);
    const ledgerAlpha = this.transition.furnitureAlpha("ledger");
    this.ledger.setViewAlpha(ledgerAlpha);
    // The trends ground rides the same channel — it is furniture, so it builds and tears down with
    // the room like hyper's hoops and the chamber's labels.
    const trendAlpha = this.transition.furnitureAlpha("trend");
    this.trends.setViewAlpha(trendAlpha);
    // The plant is furniture too: it builds and tears down with the room.
    const plantAlpha = this.transition.furnitureAlpha("supply");
    this.plant.setViewAlpha(plantAlpha);
    // The floor follows the deck: its height rides the stagger of the cards that are there (a
    // no-op while that holds still, and skipped while the view is dark).
    if (trendAlpha > 0.001) {
      // The published window when there is one; until React publishes (boot, a refetch) the count
      // the SCOPE will hold — so the room is built around the floor it is about to have, and a
      // scope with nothing to draw (unlisted: `stackRoster` is empty) draws no floor at all
      // under the sentence that says so.
      const n = useStore.getState().trendIds.length;
      if (n === 0 && this._scopeFor !== this.filter) {
        this._scopeFor = this.filter;
        this._scopeCount = stackRoster(this.filter).length; // event-time: once per filter, never per frame — the SCENE's roster (the DAG has a plane here)
      }
      const count = windowCount(n > 0 ? n : this._scopeCount);
      // `_frameDt`, the projector's own clock (`?slowmo` included), so floor and cards ease as one.
      this.trends.face(count, this._frameDt, breakpointOf(window.innerWidth) === "phone");
      this._syncTrendHues();
    }
    // The stage light's per-view PRESENCE, published BEFORE the view updates that claim it: a claim
    // is scaled by its view's furniture alpha, so a fading view's light fades with its furniture and
    // a dark view's claim is worth nothing. That is the whole off-switch — not claiming IS off.
    this._stageLight.setPresence(hyperAlpha, this.transition.furnitureAlpha("geo"), ledgerAlpha, plantAlpha);
    // The RIG rides the same presences — one room's lighting cross-fading into the next,
    // rather than a cut at the transition boundary. Aimed from the camera (see domain/sceneRig),
    // so it is staged here, after the camera phase and before the views write their materials.
    this._rig.update(
      this.ctx.camera, this.ctx.controls.target,
      hyperAlpha, this.transition.furnitureAlpha("geo"), ledgerAlpha, plantAlpha,
    );

    // ONE LIGHT, TWO CONSUMERS: the rig's key IS geo's sun (see GeoViewHost.sunUniform). Pushed
    // after the rig has been staged for this frame, so the globe's day side and the chips standing
    // on it can never disagree about where the light comes from.
    this.globe.setSun(this._rig.keyDir);
    this.globe.setMorph(this.morph);
    // THE FOLLOW-SPOT's subject, resolved from the node RECORDS and handed to the view that stages
    // hyper's light. The records are the Globe's and the claim is HyperView's, so the Engine — the
    // one bridge between adapters — carries it across, before `layers.update` makes the claim.
    this.layers.setStageNode(
      this.globe.stageNodeHyperAnchor(this._stageNodeTmp) ? this._stageNodeTmp : null,
    );
    // Core-dim target: the DAG core fades back when a specific metagraph is the effective subject
    // (hover-preview wins over the committed filter), and stays lit for "all"/"dag".
    const coreSubj = this._hoverFilter ?? this.filter;
    const coreDim = coreSubj === "all" || coreSubj === "dag" ? 0 : 1;
    this.layers.update(dt, this.morph, coreDim, zoomedIn, this.ctx.camera, this.filter === "dag");
    this.globe.update(dt);

    // Geometry visibility, driven by the view policy's `show.*`:
    //  - !hyperFurniture: the hyper root + core are force-managed — ledger keeps the root as its
    //    metagraph-L0 row (show.ledger), flat hides it; the core is hidden in both (the ledger's
    //    centred snapshot stands in for Global L0). When hyperFurniture is on (hyper/geo) the
    //    morph-driven root.visible above + HyperView's own core reveal stand.
    //  - globeSurface: the shared node group (+ earth surface).
    //  - ledger: the settlement chamber.
    // (There is no skydome — the scene's solid clear colour + fog are the whole backdrop.)
    // Force-manage the hyper root/core ONLY in a settled non-hyper/geo view. During a transition
    // the morph collapse + furnitureAlpha (fed to HyperView above) govern the core/hub fade —
    // hard-hiding coreGroup here every frame would make the core VANISH at switch time (mode flips
    // to ledger immediately) instead of fading out under the alpha.
    if (!show.hyperFurniture && !this.transition.active()) {
      this.layers.root.visible = show.ledger; // ledger: hubs become the metagraph-L0 row; flat: hidden
      this.layers.coreGroup.visible = false;
    }
    // True for the three views that PLACE the shared fleet (the nodes never blink out
    // mid-flight). History PARKS it instead (`viewPolicy.fleet`) and the flat "soon" views set it
    // false — but the parked staging grids live in this group too, so the active/staged machine
    // keeps it visible through a transition and the fleet shows above the Blueprint.
    this.globe.group.visible = show.globeSurface || this.transition.active();
    // The base ring is the globe's sibling (it must not spin with it) and HARD-HIDES with the geo
    // SURFACE below, not with the fleet's group — the group stays visible in every 3D view for the
    // shared nodes, and the rings at opacity 0 were still ~3 draw calls per arc there (review,
    // 2026-10-24). `surfaceAlpha` is the same gate the surface subtree reads, one statement on.
    this.globe.baseRing.group.visible = this.globe.surfaceAlpha > 0.001;
    // The geo SURFACE subtree hard-hides as one unit whenever its fades are fully out (settled
    // ledger/hyper/flat) — the structural fix for the invisible-but-depth-writing furniture class
    // (2026-08-07): opacity handles the transitions, visibility handles the OFF state. The Engine
    // owns the flag; Globe.setMorph computes the alpha (one source, no drift).
    this.globe.surface.visible = this.globe.surfaceAlpha > 0.001;
    // Ledger chamber is live while settled in ledger OR a transition involving it is running (the
    // build/teardown must animate). The Engine is the SINGLE owner of ledger.group.visible —
    // LedgerView.setViewAlpha no longer writes it (the two would fight). The alpha gates whether it
    // currently shows; ledgerActive gates whether it CAN (so it hides in unrelated views/flights).
    const ledgerActive = this.mode === "ledger" ||
      (this.transition.active() && (this.transition.from === "ledger" || this.transition.to === "ledger"));
    this.ledger.group.visible = ledgerActive && ledgerAlpha > 0.001;
    // The trends ground, on exactly the ledger chamber's rule (and the same two owners: the Engine
    // writes `visible`, the view owns alpha — rule 6). `show.trendGround` is the policy row, and
    // BOTH SIDES of the transition read it too (2026-09-19) — the clause said "no mode compare
    // here" while comparing `from === "trend"` on the very next line, which is convention 7's
    // deny-list growth in miniature: a second view that drew this ground would have to be
    // remembered here as well. The clause keeps the grid alive while a switch INTO or OUT OF it is
    // still animating, or it would blink instead of fading.
    const groundSide = (m: Mode | null) => m != null && VIEW_POLICIES[m].show.trendGround;
    const trendActive = this._policy.show.trendGround ||
      (this.transition.active() && (groundSide(this.transition.from) || groundSide(this.transition.to)));
    this.trends.group.visible = trendActive && trendAlpha > 0.001;
    // The Supply plant, on the trends ground's rule exactly (rule 6: the Engine owns `visible`, the
    // view its alpha), from `show.supplyPlant` on either side of a transition (convention 7).
    const plantSide = (m: Mode | null) => m != null && VIEW_POLICIES[m].show.supplyPlant;
    const plantActive = this._policy.show.supplyPlant ||
      (this.transition.active() && (plantSide(this.transition.from) || plantSide(this.transition.to)));
    this.plant.group.visible = plantActive && plantAlpha > 0.001;
    if (this.plant.group.visible) {
      this.plant.setStill(this._reduceMotion.matches);
      this.plant.update(dt);
    }
    if (ledgerActive) {
      if (this._ledgerDirty) this._refreshLedger();
      this.ledger.setStill(this._reduceMotion.matches);
      this.ledger.update(dt);
    }
    // Resolve the frame's stage-light claim (hyper/geo made theirs in their update above): stage,
    // aim and ease the winner, then release. No claim = the light eases out.
    this._stageLight.update(dt);

    // Depth of field: only a single focused metagraph WITH A HUB to focus on, and only where the
    // policy allows it (hyper). Without a hub (the unlisted set, a network with no live nodes) the
    // blur had nothing in focus and smeared the whole scene (the Unlisted audit, 2026-10-07).
    // ⚠️ THE DAG TAKES THE BACKDROP'S COLOUR AND NO BLUR (tried 2026-11-22): its shells run 12.5
    // either side of the core, far outside the pass's sharp zone at any level that still blurs
    // the hubs, so its own nodes came out soft — the "fuzz on the selected atom" the blur was
    // once dropped for.
    const metaSel = this.filter !== "all" && this.filter !== "dag" && this._dofMeta != null;
    const dagSel = this.filter === "dag";
    // …AND ONLY ONCE THE SUBJECT HAS ARRIVED (user, 2026-10-25): the morph is written to 0 at the
    // boundary, so the blur used to cover the fleet while it still stood on the staging grids.
    // The mix rides hyper's subject-arrival beat (`entryProgress` — held through the choreography,
    // the tethers' sweep after it), the same stage the hubs' tethers reach their hubs on.
    const dofGate = THREE.MathUtils.clamp(1 - (this.morph - 0.4) / 0.2, 0, 1) * this.layers.entryProgress();
    // EASED (2026-11-22). The gate above is 0 or 1 at rest, so committing a network used to snap
    // the blur on. `_dofMix` follows it, and the backdrop's tint rides the same number, so the
    // background falls out of focus and takes the subject's colour as one move.
    const dofTarget = policy.dofEligible && (metaSel || dagSel) ? dofGate : 0;
    this._dofMix += (dofTarget - this._dofMix) * (1 - Math.exp(-4 * dt));
    if (Math.abs(dofTarget - this._dofMix) < 0.002) this._dofMix = dofTarget;
    const dofMix = this._dofMix;
    // The subject outlives its own release by the fade: the last one committed is what the blur
    // and the tint ease away from.
    if (metaSel || dagSel) {
      this._dofDag = dagSel;
      this._dofHue = this._sceneColorMap[this.filter] ?? 0;
    }
    this.ctx.dof.enabled = dofMix > 0.001 && !this._dofDag;
    if (this.ctx.dof.enabled) {
      const meta = this._dofMeta;
      // The bokeh focal-plane distance is a RENDER property — it needs the hub's actual
      // rendered world position, not a layout anchor (this is not framing math). render-state OK
      const focusTarget = meta ? meta.group.getWorldPosition(this._dofTmp) : this.ctx.controls.target;
      this.ctx.dof.uniforms["focus"].value = this.ctx.camera.position.distanceTo(focusTarget);
      // out-of-focus blur — the ceiling the background core/hubs saturate to. The selected
      // cluster stays crisp regardless (the wide sharp zone comes from the LOW aperture, not
      // this cap — see SceneContext's dofParams note); raised 0.08 → 0.16 (user 2026-07-17:
      // more background separation while focused), then eased back to 0.10 (user 2026-09-26:
      // "the blur / focus effect in hyper view is a bit too strong") — the background still
      // falls off, but a hub behind the focused one stays a hub rather than a smear — then up to
      // 0.14 with the closer hub framing (`HUB_CLOSE` 0.75; user 2026-10-04: "a bit more fuzzy, but
      // keep the selected metagraph clear"): nearer, the selection holds the sharp zone, so the
      // background can take more blur without the subject paying for it. Still under 0.16.
      this.ctx.dof.uniforms["maxblur"].value = DOF_MAX * dofMix;
    }
    // THE SUBJECT'S AIR (`BACKDROP_LOOK.subject`): the backdrop takes the subject's colour on the
    // same mix, so the two read as one change of focus.
    this.ctx.setBackdropTint(this._dofHue, dofMix);

    this._syncCallout();
    // The chart planes ride the SETTLED camera, so they are placed here in the scene-write phase —
    // last, beside the callout, for the same reason: both project this frame's final pose.
    this._syncTrendStack();
    // The plant's readouts ride the same settled camera.
    this._syncPlantLabels();
    this._syncBraidHint();
    if (AUDIT_ON) this._auditPass();
  }
  // ---- the instance audit (dev only) -------------------------------------------------------
  // Runs AFTER the scene writes, on what the frame actually put in the buffers. See
  // scene/instanceAudit.ts for what it checks and — as importantly — what it refuses to claim.
  //
  // Cheap by construction: every AUDIT_EVERY-th frame, one mesh per pass in rotation, capped
  // findings, and each distinct problem reported once for the session. A check that costs a frame
  // is a check that gets switched off.
  private _auditFrame = 0;
  private _auditSeen = new Set<string>();
  private _auditPass(): void {
    if (++this._auditFrame % AUDIT_EVERY !== 0) return;
    const meshes = this.globe?.auditMeshes();
    if (!meshes || !meshes.length) return;
    // One mesh per pass — the buffers are large and a full sweep every frame is the cost that
    // makes a dev check unwelcome.
    const pick = meshes[(this._auditFrame / AUDIT_EVERY) % meshes.length]!;
    const [label, mesh] = pick;
    if (!mesh) return;
    const found: InstanceFinding[] = auditInstances(
      label,
      mesh.instanceMatrix.array as unknown as ArrayLike<number>,
      mesh.count,
      (mesh.instanceColor?.array as unknown as ArrayLike<number>) ?? null,
    );
    for (const f of found) {
      const k = findingKey(f);
      if (this._auditSeen.has(k)) continue; // once per session, not once per frame
      this._auditSeen.add(k);
      console.error(
        `[instanceAudit] ${f.mesh} slot ${f.slot}: ${f.kind} — ${f.detail}. ` +
        `A corrupt instance transform renders as a MISSING object, not an error; ` +
        `this is that failure made loud. Reported once per mesh+kind per session.`,
      );
    }
  }

  // ---- the subject callout ---------------------------------------------------------------
  // Placement moved to CalloutSync (2026-08-31) — ten methods and ~270 lines of per-view anchor
  // resolution that shared nothing with the rest of the Engine. What stays here is the BRIDGE:
  // the Engine reads the store once and hands the callout the narrow slice it declares, so
  // rule 1's "Engine.ts is the only store bridge" survives the extraction.
  // ⚠️ MUTATED, NEVER RE-ALLOCATED (rule 5). This runs every frame, and the first cut built a fresh
  // eight-property literal each time — contradicting CalloutSync's own header and invisible to
  // `noFrameAllocations.test.ts`, which matches `new THREE.*`/`.clone()` and cannot see an object
  // literal. `CalloutSync` copies nothing out of it and holds it only for the duration of `sync`,
  // so one buffer is safe; nothing may retain the reference across frames.
  private _calloutState: CalloutState = {
    inspect: null, snap: null, metaSnap: null, following: false, boxedCard: null,
    country: null, cohort: null, sceneCoverL: 0, sceneCoverR: 0, sceneCoverB: 0,
  };
  private _syncCallout(): void {
    const st = useStore.getState();
    const c = this._calloutState;
    c.inspect = st.inspect; c.snap = st.snap; c.metaSnap = st.metaSnap; c.following = st.following;
    c.boxedCard = st.boxedCard; c.country = st.country; c.cohort = st.cohort;
    c.sceneCoverL = st.sceneCoverL; c.sceneCoverR = st.sceneCoverR;
    c.sceneCoverB = Math.max(st.sceneCoverBExplore, st.sceneCoverBDetails, st.sceneCoverBVitals);
    this.callout.sync(c);
  }

  // ---- the braid hint ----------------------------------------------------------------------
  // THE DAG BRAID IS ON ITS WAY (user, 2026-11-19: "the dag appeared many seconds later without a
  // hint … give a hint that it's coming"). The braid is laid out once, when every read has landed, so
  // the Transaction blocks register's pane stands empty meanwhile and one quiet label sits on it
  // (`components/BraidHint.tsx` owns the words; this places it, the callout's split). The Engine reads
  // the store once — which network's window is being read — and the view answers whether a braid
  // waits and where (`LedgerView.braidHintAnchor`, layout data: the DAG's pane, else the lane's). Projected like the callout,
  // and written only on a change: no allocation unless the label moves (rule 5).
  private _braidHintV = new THREE.Vector3();
  private _braidHintEl: HTMLElement | null = null;
  private _braidHintOn = false;
  private _braidHintX = NaN;
  private _braidHintY = NaN;
  private _syncBraidHint(): void {
    // Where the view offers no registers, or the register reads no block window, there is no hint to
    // place — and no per-frame lookup for an element that is not mounted (review).
    if (!this._braidHintOn && (this._policy.registers.length < 2 || !this.ledger.readsBlockWindow)) return;
    let el = this._braidHintEl;
    if (!el || !el.isConnected) el = this._braidHintEl = document.getElementById("braid-hint"); // event-time: a cache miss only
    if (!el) return;
    const st = useStore.getState();
    // The window being read, when it is not the one held (a first read, a filter change): a live
    // refresh of the held window is no braid on its way.
    const asked = blockChainOf(st.filter);
    const held = getBlockWindow();
    const coming = st.blockWindowStatus?.status === "loading" && (held == null || held.chain !== asked);
    this.ledger.setBraidExpected(coming ? (asked ?? "dag") : null);
    const v = this._braidHintV;
    // The view's own furniture fade gates it: zero outside the Snapshots view and mid-transition.
    let on = this.ledger.braidHintAnchor(v) > 0.5;
    if (on) {
      this.ledger.group.localToWorld(v); // the rendered chamber transform — a label read. render-state OK
      v.applyMatrix4(this.ctx.camera.matrixWorldInverse);
      if (v.z > -0.1) on = false; // behind the camera
      else {
        v.applyMatrix4(this.ctx.camera.projectionMatrix);
        const r = this._canvasRect();
        const x = Math.round(r.left + (v.x * 0.5 + 0.5) * r.width);
        const y = Math.round(r.top + (-v.y * 0.5 + 0.5) * r.height);
        if (x !== this._braidHintX || y !== this._braidHintY) {
          this._braidHintX = x;
          this._braidHintY = y;
          el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        }
      }
    }
    if (on !== this._braidHintOn) {
      this._braidHintOn = on;
      el.dataset.on = on ? "1" : "0";
      // An invisible status is not announced (review): it is read only while it shows.
      el.setAttribute("aria-hidden", on ? "false" : "true");
    }
  }

  // ---- the trend stack ---------------------------------------------------------------------
  // The same bridge, for the same reason (see the callout's note above): the Engine reads the store
  // once and hands the projector the narrow slice it declares. ⚠️ MUTATED, NEVER RE-ALLOCATED —
  // this runs every frame and `TrendStackSync` copies nothing out of it, so one buffer is safe;
  // `ids` rides in by REFERENCE, which is the projector's whole change signal (store `trendIds`).
  /** The scope's own roster size, memoised per filter — what the ground draws before React has
   *  published a roster (see `_writeScene`). */
  private _scopeFor: string | null = null;
  private _scopeCount = 0;
  // The floor's hues: which network's card stands on each rung, as its identity colour. The deck
  // is `stackPoses`' own (the projector's arithmetic, so floor and cards can never disagree about
  // who is in front); it is asked only when one of its inputs, or the theme, has changed — the
  // per-frame cost is five comparisons.
  private _hueIds: readonly string[] | null = null;
  private _hueFocus: string | null = null;
  private _hueScroll = -1;
  private _hueTheme = "";
  private readonly _hueOut: number[] = [];
  private _syncTrendHues(): void {
    const st = useStore.getState();
    if (st.trendIds === this._hueIds && st.trendFocus === this._hueFocus &&
        st.trendScroll === this._hueScroll && this._theme === this._hueTheme) return;
    this._hueIds = st.trendIds; this._hueFocus = st.trendFocus;
    this._hueScroll = st.trendScroll; this._hueTheme = this._theme;
    const poses = stackPoses(st.trendIds, { scroll: st.trendScroll, focus: st.trendFocus }); // nearest first
    this._hueOut.length = 0;
    for (const p of poses) this._hueOut.push(this._sceneColorMap[p.id] ?? 0);
    this.trends.setSlotHues(this._hueOut);
  }
  private _trendState: TrendStackState = { scroll: 0, focus: null, ids: [], gapShiftPx: 0, narrow: false, phone: false };
  private _syncTrendStack(): void {
    const st = useStore.getState();
    const t = this._trendState;
    t.scroll = st.trendScroll; t.focus = st.trendFocus; t.ids = st.trendIds;
    t.gapShiftPx = railGapShiftPx(window.innerWidth, this.railsHidden);
    // The canvas TIER decides the stagger (`trendStack.stepX`); the same read the ground makes.
    const tier = breakpointOf(window.innerWidth);
    t.narrow = tier !== "desktop";
    // …and the card's FORMAT (`trendStack.planeFormat`): the phone authors a narrower, squarer card.
    t.phone = tier === "phone";
    this.trendStack.sync(t);
  }

  // ---- the plant's beads ------------------------------------------------------------------------
  /** Entering a view with the plant notes the newest global known; leaving drops every bead and
   *  every pipe's fraction (event-time: a view switch). */
  private _syncSupplyFlow(on: boolean): void {
    if (on === this._supplyIn) return;
    this._supplyIn = on;
    this._supplyReleased.clear();
    if (!on) {
      this._supplyEntryOrd = null;
      this.plant.clearBeads();
      return;
    }
    const exact = useStore.getState().snapshotExact;
    let newest = getNetwork()?.latest?.ordinal ?? null;
    if (newest != null) for (const k of Object.keys(exact)) newest = Math.max(newest, Number(k));
    this._supplyEntryOrd = newest;
    this._syncPlantClock();
  }

  /** THE INPUT PORT'S CLOCK (event-time: an exact read landed, or the view was entered): the epoch
   *  clock over the settled window — the same fold the port's own words read (`epochClock`), so the
   *  rim and the number cannot disagree. */
  private _syncPlantClock(): void {
    const st = useStore.getState();
    const snaps = getNetwork()?.globalSnapshots.slice(-POLL.maxSnapshots) ?? [];
    const ticks = settledWindow(snaps.map((g) => ({ ordinal: g.ordinal, ts: Date.parse(g.timestamp) })), st.snapshotExact, st.exactMiss);
    this.plant.setEpochClock(epochClock(ticks, st.snapshotExact));
    this.plant.setFeeAt(lastFeeAt(ticks, st.snapshotExact));
  }

  /** THE BEADS LEAVE WHEN THE REAL EVENT HAPPENS (event-time: an exact read landed): each read that
   *  arrived for a global newer than the view's entry releases its events once. Reduced motion
   *  releases nothing — the beads stand still by not leaving, and the card's totals still count. */
  private _releaseSupply(now: Readonly<Record<number, SnapshotExact>>, before: Readonly<Record<number, SnapshotExact>>): void {
    const entry = this._supplyEntryOrd;
    if (entry == null) return;
    // Integer keys enumerate ascending, so the epochs are walked in order.
    for (const k of Object.keys(now)) {
      const ord = Number(k);
      if (ord <= entry || before[ord] !== undefined || this._supplyReleased.has(ord)) continue;
      this._supplyReleased.add(ord);
      const e = now[ord]!;
      // With motion the Fees port lights when a fee's bead reaches it, in that network's colour;
      // with motion reduced no bead runs, so the port lights as the fee lands.
      if (this._reduceMotion.matches) {
        if (e.totalFee > 0 || (e.blocks ?? []).some((b) => b.fee > 0)) this.plant.feeLanded();
        continue;
      }
      this.plant.release(supplyEvents(e, { feeNets: PLANT_FEE_NETS, metaWallets: this._metaWallets, groupOf: this._groupOf, placeOf: this._placeOf }));
    }
  }

  /** WHO PAYS EACH FEE LINE (event-time: a supply reading landed, or none yet): the metagraph wallets
   *  and the address→group lookup the events are attributed with, built once per reading, and the
   *  lines of the networks with no owner wallet moved to their Community path. No reading, no wallets:
   *  every line is then counted in Community. */
  private _feePayers(supply: SupplyReading | null): void {
    const h = supply?.holders ?? null;
    if (h === this._feeHolders) return;
    this._feeHolders = h;
    this._metaWallets = h?.metagraphs;
    if (h) {
      const place = sentPlacement(h, (id) => id);
      this._groupOf = (a) => place(a)?.group ?? "community";
      this._placeOf = tankPlacement(h) ?? undefined; // no labels: no classification, no bus events
    } else {
      this._groupOf = undefined;
      this._placeOf = undefined;
    }
    this.plant.setPayerless(payerlessNets(PLANT_FEE_NETS, this._metaWallets));
  }

  /** A hovered NETWORK's fee line, for the plant's hover — the one rule the filter's lit line reads
   *  (`feeLineOfNet`). */
  private static _feeLineHover(net: string | null): PlantId | null {
    return feeLineOfNet(net, PLANT_FEE_NETS) as PlantId | null;
  }

  // ---- the plant's readouts ---------------------------------------------------------------------
  /** The read tanks' shares of the ledger supply, for `SupplyView.setLevels` — the one reading
   *  (`tankReadings`) the HUD's readouts state as numbers. Event-time. */
  private static _plantShares(supply: SupplyReading | null): Map<PlantId, number | null> {
    const out = new Map<PlantId, number | null>();
    // A remainder the readings drove below zero has no level to draw: its shell stands, as unread.
    for (const [id, r] of tankReadings(supply?.stocks ?? null, supply?.holders ?? null)) {
      // BEFORE ANY READING no staked tank stands — Community's included (user, 2026-12-08: Foundation's
      // staked tank "enters later than the rest, another implementation issue"): the unread fallback
      // stood Community's as a shell from boot while every other staked tank waited for the reading,
      // so the row arrived in two parts. Whether a staked tank stands is a reading's to say, for all
      // of them alike.
      if (!supply && id.slice(0, 4) === "stk.") continue;
      out.set(id, r && !r.disagree ? r.share : null);
    }
    // A VESSEL IS FURNITURE (user, 2026-12-08: "does not need to wait on any data"): until the holders
    // are read, every liquid tank stands as its empty shell, acquiring (rule 10). A staked tank stands
    // only once a reading says it holds something, and falls in then.
    if (!supply?.holders) for (const id of HOLDER_TANKS) if (id.slice(0, 4) === "liq." && !out.has(id)) out.set(id, null);
    return out;
  }
  /** Each staked tank's unbonding share of its fill, for `SupplyView.setUnbonding` (`unbondingFractions`:
   *  a named group's from its wallets, Community's from the queue). Event-time. No holders reading: none. */
  private static _plantUnbonding(supply: SupplyReading | null, queue: readonly Unbonding[] | null): Map<PlantId, number | null> {
    const out = new Map<PlantId, number | null>();
    const h = supply?.holders;
    if (!h) return out;
    for (const [g, f] of Object.entries(unbondingFractions(h, queue)) as [LiquidTank, number | null][]) if ((STAKING_TANKS as readonly LiquidTank[]).includes(g)) out.set(`stk.${g as StakingTank}`, f);
    return out;
  }
  /** The `#plant-labels` root and its labels by id, cached the `[data-plane]` way: re-resolved
   *  (event-time) when the root leaves the document or its label count changes — React remounts the
   *  layer with the view, and a new reading never adds a label, only a new tank set does. The map
   *  is REPLACED on a rebuild, which is `PlantLabelSync`'s change signal. */
  private _plantRootEl: HTMLElement | null = null;
  private _plantEls: Map<LabelId, HTMLElement> = new Map();
  private _plantElCount = -1;
  /** The words' presence last written onto the layer (`SupplyView.wordsAlpha`). */
  private _plantWordsA = -1;
  /** THE CANVAS'S BOX ON THE PAGE, for the DOM placed over it late in the frame (the plant's labels and
   *  hover card, the braid hint). The canvas is fixed at the viewport's corner and sized to it
   *  (`.scene-canvas`), so its box moves only when the window resizes — the same assumption the camera's
   *  aspect and the render size rest on (`onResize`). Measured then, never per frame: a
   *  `getBoundingClientRect` after this frame's DOM writes forced a layout and allocated a DOMRect each
   *  frame (review, 2026-12-08). */
  private readonly _canvasBox: PlantLabelRect = { left: 0, top: 0, width: 0, height: 0 };
  private _canvasBoxOk = false;
  private _canvasRect(): PlantLabelRect {
    if (!this._canvasBoxOk) {
      const r = this.ctx.renderer.domElement.getBoundingClientRect(); // event-time: the first ask after a resize
      const b = this._canvasBox;
      b.left = r.left; b.top = r.top; b.width = r.width; b.height = r.height;
      this._canvasBoxOk = true;
    }
    return this._canvasBox;
  }
  private _syncPlantLabels(): void {
    let root = this._plantRootEl;
    // Outside the plant's view `PlantLabels` renders nothing: no per-frame lookup for an element
    // that is not mounted (the braid hint's guard). A root still connected is let through once, so
    // the leave writes its `data-on="0"`.
    if (!this._policy.show.supplyPlant && (!root || !root.isConnected)) return;
    if (!root || !root.isConnected) {
      root = this._plantRootEl = document.getElementById("plant-labels"); // event-time: a cache miss only, in the plant's view
      this._plantElCount = -1;
      this._plantWordsA = -1;
    }
    if (!root) return;
    // Convention 7: the policy flag. THE WORDS ARE THE LEGEND'S (`SupplyView.wordsAlpha`): the layer
    // takes the same presence as every word the scene draws, so it arrives in the entry's last step
    // with them and leaves with the furniture — never a clock of its own.
    const a = this._policy.show.supplyPlant && is3D(this.mode) ? this.plant.wordsAlpha() : 0;
    if (a !== this._plantWordsA) { this._plantWordsA = a; root.style.opacity = String(a); }
    const flag = a > 0 ? "1" : "0";
    if (root.dataset.on !== flag) root.dataset.on = flag;
    if (a <= 0) return;
    if (root.childElementCount !== this._plantElCount) {
      const els = new Map<LabelId, HTMLElement>(); // event-time
      for (const el of root.querySelectorAll<HTMLElement>("[data-plant-anchor]")) els.set(el.dataset.plantAnchor as LabelId, el);
      this._plantEls = els;
      this._plantElCount = root.childElementCount;
    }
    const rect = this._canvasRect();
    this.plantLabels.write(this.ctx.camera, rect, this.plant.labelAnchors(), this._plantEls);
    this._anchorHoverCard(rect);
  }

  /** THE HOVER CARD STANDS OVER ITS SUBJECT, NEVER ON IT (user, 2026-12-06: "the hover popup actually
   *  covers the subject very often"): following the pointer, the card sat on the tank under it. Over
   *  a tank or a holder group that stands on the stage it is pinned just above that subject's top
   *  (`SupplyView.calloutAnchor`, layout data); a pipe and the ports keep the pointer's place. The
   *  Tooltip skips its own placement while `data-anchored` is "1". */
  private _hoverCardEl: HTMLElement | null = null;
  private readonly _hoverAt = new THREE.Vector3();
  /** Where the hover card was last written (px): an unchanged place writes no style (rule 5's idle skip). */
  private _hoverX = NaN;
  private _hoverY = NaN;
  private _anchorHoverCard(r: PlantLabelRect): void {
    const hov = useStore.getState().hover;
    const id = hov?.kind === "plant" ? hov.plant ?? null : null;
    let el = this._hoverCardEl;
    if (id == null && (!el || !el.isConnected)) return;
    if (!el || !el.isConnected) {
      el = this._hoverCardEl = document.getElementById("tooltip"); // event-time: a cache miss only
      this._hoverX = this._hoverY = NaN;
    }
    if (!el) return;
    const v = this._hoverAt;
    const on = id != null && id !== "deck" && this.plant.calloutAnchor(id, v);
    if (on) {
      v.project(this.ctx.camera);
      const x = r.left + (v.x * 0.5 + 0.5) * r.width, y = r.top + (-v.y * 0.5 + 0.5) * r.height;
      if (x !== this._hoverX || el.dataset.anchored !== "1") el.style.left = x + "px";
      if (y !== this._hoverY || el.dataset.anchored !== "1") el.style.top = y + "px";
      this._hoverX = x;
      this._hoverY = y;
    }
    const flag = on ? "1" : "0";
    if (el.dataset.anchored !== flag) el.dataset.anchored = flag;
  }

  // The `[data-plane]` anchors, cached per network id. React mounts a plane a COMMIT after the store
  // change that asks for it and remounts the set when the roster moves, so the cache re-resolves
  // whenever its element has left the document — the `#callout` getElementById discipline, one level
  // up because there are five of them. The query itself is event-time, never per frame.
  // The stack's ROOT, cached the same way and for the same reason. `TrendStackSync` asks for it
  // whenever its cached one has left the document (a doc overlay unmounts the whole layer), so the
  // lookup must be a cache miss rather than a per-frame `getElementById`.
  private _trendRootEl: HTMLElement | null = null;
  private _trendRoot(): HTMLElement | null {
    if (this._trendRootEl && this._trendRootEl.isConnected) return this._trendRootEl;
    this._trendRootEl = document.getElementById("trend-stack"); // event-time
    return this._trendRootEl;
  }

  private _planeEls = new Map<string, HTMLElement>();
  private _planeEl(id: string): HTMLElement | null {
    const hit = this._planeEls.get(id);
    if (hit && hit.isConnected) return hit;
    const el = document.querySelector<HTMLElement>(`#trend-stack [data-plane="${CSS.escape(id)}"]`); // event-time
    if (el) this._planeEls.set(id, el);
    else this._planeEls.delete(id);
    return el;
  }






  dispose() {
    for (const r of this._sceneFeedHolds) r();
    this._sceneFeedHolds = [];
    this.disposed = true;
    if (this.metaTimer) clearInterval(this.metaTimer);
    this.canvas.removeEventListener("click", this.onClick);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onCancelTap);
    window.removeEventListener("resize", this.onResize);
    if (this._resizeReframeT !== undefined) clearTimeout(this._resizeReframeT);
    this._lpCancel();
    if (this._lpLinger !== undefined) clearTimeout(this._lpLinger);
    this.ctx.controls.removeEventListener("start", this._onControlsStart);
    this.ctx.controls.removeEventListener("end", this._onControlsEnd);
    window.removeEventListener("pointerup", this._onPointerRelease);
    window.removeEventListener("pointercancel", this._onPointerRelease);
    clearTimeout(this._dragEndT);
    // A dispose mid-drag must not leave the rails dimmed (StrictMode remount / HMR). Same for a
    // dispose mid-FLIGHT: nothing else clears the flag once the render loop stops.
    if (useStore.getState().sceneDragging) useStore.getState().setSceneDragging(false);
    if (useStore.getState().cameraFlying) useStore.getState().setCameraFlying(false);
    this.stats?.dom.remove();
    this.trends.dispose();
    this.plant.dispose();
    this.ledger.dispose(); // the chamber's pools (two block tiers, the marks) go with the engine
    this.devTune.dispose();
    this.unsub.forEach((u) => u());
    cancelAnimationFrame(this.raf);
    this.ctx.controls.dispose?.();
    this.ctx.renderer.dispose?.();
    this.ctx.dispose();
  }
}
