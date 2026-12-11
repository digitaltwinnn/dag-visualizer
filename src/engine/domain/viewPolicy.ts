// The per-view policy table — ONE source of truth for what each `Mode` turns on.
//
// This is the allow-list from CLAUDE.md's "Per-view behaviour" made data: a new view is inert (no
// canvas, no sims, no picks, no DoF) until its row opts it in, instead of a growing pile of
// `mode === "x" || mode === "y"` guards scattered through the render loop. The Engine reads
// `VIEW_POLICIES[this.mode]` each frame and translates the flags into the scene state it already
// owned imperatively — the values here reproduce the previous hand-written gates exactly.
//
// Mostly the ENGINE's table, but not exclusively: a gate the HUD owns belongs here too when it is
// the same per-view question (`vitalsLane` below). The module is pure data with no THREE, scene or
// store-value imports, so a React component may read it as freely as the render loop does.
//
// This lives in domain/ (pure data, no THREE / no scene / no store VALUE import) so it stays
// testable and side-effect-free; it only imports the `Mode` string-union TYPE from the store.
import type { Mode, LedgerRegister } from "@/src/store/mode";

export interface ViewPolicy {
  // Is the 3D canvas shown at all? false = a flat placeholder view (Blueprint schematic); the
  // globe group + background mesh hide. (Equivalent to the old `!flat`.)
  canvas: boolean;
  // Where the morph eases each frame. "toHyper" → 0, "toGeo" → 1, "frozen" keeps the current
  // value (ledger pins morph at whatever view it was entered from and flies nodes into lanes).
  morph: "toHyper" | "toGeo" | "frozen";
  // View-derived halves of the per-frame sim gates (each still ANDs with its own runtime clause):
  //  - arcs:      travelling-packet arcs step + write (Globe ANDs with `morph > 0.5`).
  //  - hubOrbits: HyperView hub orbit / spin (folds into its `frozen`; the focusId freeze is separate).
  //  - globeSpin: Globe's idle group spin (replaces the old `!this.ledger` gate on it).
  sims: { arcs: boolean; hubOrbits: boolean; globeSpin: boolean };
  // What geometry is shown:
  //  - hyperFurniture: the Hypergraph hub furniture + core participate in the morph-driven visibility
  //                    (false → root/core are force-managed: ledger keeps root as the meta-L0 row,
  //                    flat hides both).
  //  - globeSurface:   the globe group (shared nodes + earth surface) is visible.
  //  - ledger:         the ledger chamber group is visible (and it keeps the hyper root as its
  //                    metagraph-L0 row).
  //  - trendGround:    the trends view's GROUND GRID (scene/views/TrendsView) is visible — the one
  //                    thing that view draws in WebGL, the depth axis its DOM chart planes stand
  //                    on. A row rather than a `mode === "trend"` in the Engine, because root-group
  //                    visibility is the Engine's (rule 6) and scene modules are mode-agnostic: the
  //                    view has to be TOLD it is on, and this allow-list is where a fifth view
  //                    would answer the same question for itself (convention 7).
  // (There is no skydome/starfield — the scene's solid clear colour + fog are the whole backdrop.)
  show: { hyperFurniture: boolean; globeSurface: boolean; ledger: boolean; trendGround: boolean; supplyPlant: boolean };
  // Which mesh pools this view raycasts — resolved to `THREE.Object3D[]` by `Picking.pickablesFor`.
  // Unlisted = pick nothing. Order is immaterial (the raycaster sorts hits by distance).
  pickSources: Array<"globe" | "baseRing" | "layers" | "ledger" | "supply">;
  // May depth-of-field run here at all? (Still ANDs with a single metagraph being selected +
  // the morph window.) Only hyper.
  dofEligible: boolean;
  // Does pointer-moving over the globe SURFACE resolve the country under the cursor (the scene
  // side of the bidirectional country hover pairing)? Only geo — the drill it previews is a
  // geo-only concept.
  countryHover: boolean;
  // OrbitControls zoom floor (camera→TARGET distance) — the stock dolly clamp.
  minCamDist: number;
  // Minimum camera ALTITUDE from the world origin (null = no clamp), enforced by the Engine
  // after each controls update. Geo needs this because its orbit target is NOT the globe
  // centre (the resting target is offset, and country/node focus moves it near the surface),
  // so a target-distance floor alone is inconsistent — too tight on one side of the globe,
  // inside the surface on the other (user bug). 18 clears the land plateau (R 16 + LAND_H 1)
  // and the raised hex stacks.
  minCamAlt: number | null;
  // OrbitControls minPolarAngle (radians from +Y). The globe views keep the ~0.25 "no pole
  // crossing" clamp; the Hypergraph relaxes it so the ring layout can be viewed straight from the
  // TOP (user). Applied by the Engine on a view change.
  minPolarAngle: number;
  // The orbit's other two limits, held only while no flight or transition runs (the Engine opens
  // them for a flight, whose start pose may lie outside). `maxPolarAngle`: how low the camera may
  // go (radians from +Y; the stock clamp is π − 0.25, the pole on the far side). `azimuthSpan`:
  // how far the camera may swing to either side of the resting bearing, null = all the way round.
  // The Supply plant holds liquid, so it is never seen from under its floor or from behind (user,
  // 2026-12-03): the liquid answers a camera move with a slosh and nothing more is asked of it.
  maxPolarAngle: number;
  azimuthSpan: number | null;
  // ON A PHONE (the Engine gates the tier — user, 2026-12-06: "do the camera fixation only for
  // phone"; tablet and desktop keep the stock orbit): is the camera's PITCH held at the resting
  // pose's, so a drag turns the scene sideways only? The
  // Supply plant (user, 2026-12-05: "Make the scene only draggable horizontally, not vertically
  // (especially on phone … it should allow the scene to move up/down by finger"): its tanks are read
  // level, and on a phone the tall plant is a column the finger moves UP AND DOWN — there a touch
  // drag's vertical travel slides the camera along the plant's height (`cameraRig.panRise`) instead
  // of tilting it. The lock leaves `PITCH_PLAY` either side of the resting pitch (user, 2026-12-08:
  // "on phone allow for a bit of vertical camera movement").
  pitchLocked: boolean;
  // Does the framing centre stand in the GAP BETWEEN THE RAILS rather than the canvas's middle
  // (user, 2026-12-07: "fit the plant" — the Supply plant ran under the explorer)? A horizontal
  // projection offset (`gatherLayout.railGapShiftPx`), so no pose changes; only where the rails are
  // inline columns. The plant's resting distance is fitted to the same gap (`cameraRig.plantFit`).
  railGapCentre: boolean;
  // Does the camera rest LEVEL and frame its subject by a vertical LENS SHIFT (user, 2026-12-07:
  // "ensure they are perfectly horizontal or vertical")? A pitched camera leans every vertical
  // toward a vanishing point below; a level one shifted down keeps the view from above and every
  // vertical vertical (`cameraRig.plantFit` solves the shift; the Engine applies it with the others).
  levelLens: boolean;
  // Does a pointer drag ORBIT the camera here? The stock controls everywhere but History
  // (user, 2026-09-26: "disable camera control, maybe keep zoom only, and always keep the trend
  // cards fixed in their implied 3D position — let the clicking of a background card do the
  // movement work"). Its cards are billboards hosting text: an orbit slid the deck about without
  // ever showing another side of it, and the one movement that view has a meaning for — a card
  // coming to the front — is already the focus RE-DEAL. Zoom stays (a dolly toward the front
  // card, the pose's target). A BOUNDED orbit (±35° / ±11°) was built and removed the same day.
  rotate: boolean;
  // Does a one-pointer drag orbit the camera about the committed SUBJECT (the node, the cohort,
  // the country — else the globe centre) instead of about OrbitControls' look-at? (2026-10-19,
  // `domain/subjectOrbit.ts` has the design.) Geography's poses look at a composed point in the
  // sky rather than at the subject, so the stock orbit swung the node out of the frame there
  // ("counter intuitive", user). A view that answers true also answers `rotate: false`: the two
  // would otherwise both move.
  dragOrbitsSubject: boolean;
  // WHAT THE METAGRAPH CARD STANDS ON (PR review, 2026-10-19 — it was three `mode === "geo"`
  // compares, against convention 7): the top-bar filter; the committed NODE's network while the
  // filter is All (Geography — a node there never writes the filter); the network committed
  // inside the pinned tick (Snapshots, `tickNet`); the plane brought forward (History,
  // `cardNetwork`). One rule across the views — the Metagraph card is the committed subject's
  // network — and each view names its subject here. `railCards.metagraphCardNetwork` resolves
  // it; the card's × and the slot's hint read the same row.
  // A network the rail is browsing outranks it (`viewNetwork.ts`).
  metagraphCard: "filter" | "node" | "tickNet" | "plane";
  // Does this view publish the selection's flat node list (`store.selNodes`) for its explorer
  // card? geo (Country breakdown) + hyper (Network breakdown); elsewhere the list empties so the
  // browsers stay quiet.
  nodeList: boolean;
  // Does the bottom VITALS BAND mount? (2026-08-30 — the vitals leave the crowded command bar
  // for a slim bottom instrument band; docs/superpowers/plans/2026-08-30-vitals-bottom-band.md.)
  // This deliberately widens the old `timeLane` (snapshots-only, 2026-08-12): the band shows each
  // 3D view's OWN vitals — the exact numbers the bar's vitals region showed for that view — so
  // the old rule's reasoning ("structure is already the subject of the view above") is answered
  // by keeping every cell view-scoped. The declicked tick bar-chart rides along as one of the
  // ledger's cells. `BottomStream` is the one reader: it mounts the band and publishes
  // `--bottom-reserve` from this flag, so presence and reserved space can never disagree. Flat
  // views stay false — numbers beside a `preview` wireframe would be the mixed signal rule 10
  // exists to prevent.
  vitalsLane: boolean;
  // WHAT the mounted band CONTAINS (2026-09-18). The band is ONE surface with a fixed height and
  // one set of edges, and `vitalsLane` above says whether it mounts and reserves space — a
  // question that stays the same. What it HOLDS is a different question, and the trends view
  // answers it differently: its bottom lane is the shared TIMELINE (the overview track, the brush
  // that is `trendRange`, the cursor that is `trendCursorMs`, the window pills), not a row of
  // read-only vitals cells. A row rather than a `mode === "trend"` inside VitalsBand, because
  // that is the deny-list shape convention 7 exists to prevent: a sixth view would inherit
  // "vitals" by silence instead of answering for itself. Both presentations (the desktop band and
  // the phone dock's Vitals sheet) read it through the ONE `ViewCells` dispatch, so a band's
  // content can never differ between them.
  bandContent: "vitals" | "timeline";
  // THE WINDOW THE BAND'S CARDS SHARE, if they share one (user, 2026-10-03: "each vital repeats
  // 'last 24 hours', is there a better way?"). The Snapshots band's four cards are all cut from
  // one measured window, and each said so in its own corner — the same three words three times in
  // one row. A band with a shared window says it ONCE, as a chip above its right corner (where the
  // History band's range pills stand: the band's time scope has one place), and a card speaks only
  // when its own reach DIFFERS (the live fallback). `null` where the cards are live readings with
  // no window to state. A row, so a new view answers the question rather than inheriting a chip.
  bandWindow: "24h" | null;
  // Does this view anchor the SUBJECT CALLOUT (user, 2026-08-15) — the HUD-layer label the Engine
  // positions over the committed subject's projected anchor each frame? Two readers: SceneCallout
  // mounts on it, the Engine's per-frame sync gates on it — one flag, so the label and its
  // positioning can't disagree. The three STRUCTURAL 3D views carry it; the flat placeholders stay
  // false, and so does History — every one of its chart planes already carries its own header
  // strip, so a floating label over a projected anchor would be a second name for the same thing.
  callout: boolean;
  // Per-view bloom (UnrealBloomPass strength/radius/threshold), applied by the Engine each frame.
  // Hyper/geo run CALMER than ledger on purpose: their dense, bright emitters (the core, hundreds
  // of nodes, the additive coastal walls) piled up an additive veil + a strength-driven "black
  // halo" ring + fuzzy walls, worst on OLED/HDR; ledger (thin lines, sparse emitters) keeps the
  // fuller bloom the design wants. strength is the dominant lever (the halo "vanishes with
  // strength"). All three are read live by UnrealBloomPass.render, so a per-frame set is enough.
  bloom: { strength: number; radius: number; threshold: number };
  // Multiplier on the chip materials' env-sheen intensity (NodeFabric's ENV_INT × this), applied
  // by the Engine on a view change. The ledger runs LOW: its trays hold COPLANAR flat chips, so at
  // the chamber's resting pose every chip mirrors the env's bright region at once and full sheen
  // washes the whole tray toward white (user, 2026-08-30: "the nodes are much lighter than in the
  // other views") — geo's chips sit on a curved globe at varied normals, so the same intensity
  // reads as a sweeping sheen there, not a wash. But ZERO overshot (user, same day: colors "very
  // bland", and the parked grids "completely loose their bloom" at the boundary — on paper the env
  // reflection also feeds the selective bloom layer): the ledger keeps HALF, enough liveliness to
  // match the other views without the wash, and the boundary flip becomes a half-step instead of a
  // cliff on chips that are in plain view at the staging grids.
  chipEnv: number;
  // Does the shared node population get PLACED in this view, or gathered to the staging grids
  // and faded out? The three structural views place it; the trends view is made of chart planes
  // and has nowhere honest to put a node, so it reuses the doc overlay's park+fade path
  // (NodeFabric.tickFleetFade, the DOC_ROLL clock) rather than inventing node poses.
  fleet: "placed" | "parked";
  // What the RAW half of the `section` presentation axis does in this view. RAW IS THE RECORDS
  // in every view (user, 2026-10-07 — History's measured-history document was retired: the scene
  // had replaced it). A structural view shows its OWN records in the layer ("records": the anchor
  // log, the node roster); History's records are the STORED BUCKETS of the measured history
  // ("buckets" — `TrendBucketsSurface`, user 2026-10-08: "just show upstash records"), for the
  // span on screen and the scope its cards stand on. (It was a door onto the anchor log for one
  // day, 2026-10-07; the cards' "Snapshot records" still is.)
  rawSurface: "records" | "buckets";
  // The REGISTERS this view offers — ways of reading the same scene (2026-11-05). Only the
  // Snapshots chamber has more — "blocks" and, since D6 (2026-11-07), "data"; every other row reads one.
  registers: readonly LedgerRegister[];
  // Does this view carry an AI NOTE — the written context card (`components/notes/`) for the
  // subject on screen? The four 3D views do; the placeholder gallery shows no data, so no note.
  aiNotes: boolean;
  // How this view's note folds the rung's network: as it stands, with the DAG core read as the whole
  // chamber ("chamber"), with All read as the hypergraph's plane ("history"), or not at all: one
  // note for the whole view, whatever the filter ("whole", the Supply plant).
  noteScope: "network" | "chamber" | "history" | "whole";
  // Do this view's selections live inside a global snapshot? A network then commits inside the tick
  // and never writes the filter, and a node card stands only where it belongs to what is shown.
  tickScoped: boolean;
  // Does the rail BROWSE (`viewNetwork.ts`)? Its Metagraph ghost and swipe then look around the view
  // and leave the filter alone.
  railBrowses: boolean;
  // How deep the left rail's EXPLORER stands (user, 2026-10-07). The rule: the explorer shows the
  // OPEN card's children (`components/explorer/boxLevel.ts`) — "follow" — UNLESS the view's first
  // level is its own AXIS: N records along it rather than a set of scopes to choose one of. Then
  // the explorer RESTS on that list — "axis" — a selection is a highlighted row on its page, and
  // drilling is the reader's own click. Snapshots is the axis view: its root is the global
  // snapshots in time, the view's most valuable list, and following a selection down replaced it
  // with one snapshot's contents. Countries and networks are scopes, so those views follow.
  explorerDepth: "follow" | "axis";
  // Does this view mount the DOM chart-plane stack (`components/TrendStack.tsx` gates on this —
  // convention 7: gate on the view a behaviour is FOR, never `mode === "x"`)?
  chartStack: boolean;
  // Does this view read the WHOLE live window's exact reads on arrival (rather than one tick's)?
  // The supply view's plant reads every exact balance it draws, so it asks for the window up front.
  exactWindow: boolean;
  // The PLANE a chart-stack view brings forward ON ARRIVAL, as its plane focus (user, 2026-10-26:
  // "when we enter the view, set DAG the default in explorer (and thereby also the charts, cards
  // etc)"). History opens on the hypergraph's own chart — the whole network, the reading that
  // answers "how is the DAG doing" before any one network is picked — and its row, Metagraph card
  // and Range card follow from the focus like any row click's. Applied only under the All filter
  // (`trendStack.entryFocus`): a committed filter already scopes the stack to its network. Null =
  // the view arrives with nothing brought forward.
  entryPlane: string | null;
  // Does the camera idle-ORBIT in this view (OrbitControls.autoRotate)? A row rather than the
  // `mode !== "geo"` deny-list the Engine carried until 2026-09-18 — which is exactly the shape
  // convention 7 exists to prevent, and it had already gone wrong: the fourth view inherited
  // hyper's spin by default and nobody decided it. The question a row makes each view answer is
  // "is this a thing you LOOK AT, or a thing you READ?" — an idling orbit keeps a structure alive
  // and shows its far side, and it makes a page of text slide sideways forever.
  // ⚠️ This is the view's DEFAULT, applied when the destination layout lands. A framing resolver
  // may still switch the orbit off afterwards for a subject it is aiming at (CameraDirector's
  // `focusFilter`, the geo node/cohort resolvers) — those are selection state, not view state,
  // and they are why a row can read `true` while the view's camera is in practice still.
  autoRotate: boolean;
  // Whether a NODE select commits the node's network as the filter (2026-09-29). Only hyper's does:
  // a node there is a bead on its hub's shell, and the filter is what frames the network the node
  // rung inherits. In geo a node is a PLACE (user, 2026-09-26: "navigation sets the filter
  // automatically sometimes and that feels unexpected"); in the ledger the filter is the chamber's
  // LENS, which no explorer row may move (user, 2026-09-29: the signer row set it). Was a
  // `mode !== "geo"` deny-list in `pickActions`, which handed the ledger hyper's answer by default.
  nodeCommitsNetwork: boolean;
  // THE LABEL COLUMN OF A FOLDED CARD (user, 2026-10-31: "right align the titles in hyper also"), so
  // every entry's title starts on one x. It fits the view's longest slot noun: METAGRAPH, and
  // Hypergraph's COMPOSITION. Snapshots keeps the short one: GLOBAL SNAPSHOT and METAGRAPH SNAPSHOT
  // would leave a title too little room, so those two run past it. In em of the label step.
  entryColumn: string;
}

// The calm bloom the ledger view uses — the reference the design likes (thin lines, sparse
// emitters). Shared so ledger + the canvas-hidden FLAT views read identically. strength values
// across the views are the EFFECTIVE strengths (an earlier global gain was folded in so the numbers
// read at a glance — bump them here directly for more/less overall glow).
const BLOOM_CALM = { strength: 0.40, radius: 0.35, threshold: 0.13 };

// THE flat placeholder view ("soon" — one consolidated mode): the canvas is hidden and the view
// is fully inert. Shared so the three rows stay identical by construction.
const FLAT: ViewPolicy = {
  canvas: false,
  morph: "toHyper",
  sims: { arcs: false, hubOrbits: false, globeSpin: false },
  show: { hyperFurniture: false, globeSurface: false, ledger: false, trendGround: false, supplyPlant: false },
  pickSources: [],
  dofEligible: false,
  countryHover: false,
  minCamDist: 12,
  minCamAlt: null,
  minPolarAngle: 0.25,
  maxPolarAngle: Math.PI - 0.25,
  azimuthSpan: null,
  pitchLocked: false,
  railGapCentre: false,
  levelLens: false,
  rotate: true,
  dragOrbitsSubject: false,
  metagraphCard: "filter",
  nodeList: false,
  vitalsLane: false,
  bandContent: "vitals",
  bandWindow: null,
  callout: false,
  bloom: BLOOM_CALM,
  chipEnv: 1,
  fleet: "placed",
  rawSurface: "records",
  registers: ["snapshots"],
  aiNotes: false,
  noteScope: "network",
  tickScoped: false,
  railBrowses: false,
  explorerDepth: "follow",
  chartStack: false,
  exactWindow: false,
  entryPlane: null,
  // Never read today — a flat view PARKS the fleet and applies no destination layout, so it is
  // the only row nothing consults. It keeps the value the old `mode !== "geo"` line would have
  // given it, so wiring one up later changes nothing by accident.
  autoRotate: true,
  nodeCommitsNetwork: false,
  entryColumn: "7.1em",
};

/** How far a pitch-locked view may still tilt either side of the pitch its pose rests at (radians,
 *  ~10°): the phone's Supply plant (user, 2026-12-08: "on phone allow for a bit of vertical camera
 *  movement"). The finger's vertical travel still slides the plant; this is the stock orbit's tilt. */
export const PITCH_PLAY = 0.17;

export const VIEW_POLICIES: Record<Mode, ViewPolicy> = {
  // Architecture: the core + orbiting hubs, the shared node shells, hover/click + DoF on a selection.
  // globeSpin stays on (the shells idle-spin exactly as before — the old idle gate was `!ledger`).
  hyper: {
    canvas: true,
    morph: "toHyper",
    // globeSpin OFF: the redesigned tilted rings must stay registered with the cyan hoops (drawn in
    // the unrotated frame) — an idle group spin would rotate the nodes off them. The camera
    // autoRotate provides the motion instead.
    sims: { arcs: false, hubOrbits: true, globeSpin: false },
    show: { hyperFurniture: true, globeSurface: true, ledger: false, trendGround: false, supplyPlant: false },
    pickSources: ["globe", "layers"],
    // ⚠️ DoF IS BACK (user, 2026-09-13: "add background blur effect again to hyper when a
    // metagraph is selected"). It was dropped on 2026-07-17 because "the bokeh read as FUZZ on
    // the selected atom" — and the two things that caused that have both since been fixed
    // elsewhere, which is why the re-tune the old note anticipated turns out to be a flag:
    //   · the SHARP ZONE was widened for exactly this complaint (SceneContext's dofParams: a low
    //     0.00028 aperture, so the selected hub's own shells — a few units of depth either side
    //     of the focal plane — stay inside it while the core and the far hubs saturate);
    //   · the fuzziness on the selected hub itself traced to OVER-STRONG BLOOM, not to the
    //     bokeh (see the UnrealBloomPass note), and hyper's strength has come down to 0.27 since.
    // Still ANDed in the Engine with a single metagraph committed and the morph window, so it
    // says exactly what the user asked for: blur the background when a network is the subject.
    dofEligible: true,
    countryHover: false,
    minCamDist: 12,
    minCamAlt: null,
    minPolarAngle: 0.25, // standard clamp: the structure is TILTED (HYPER_TILT), not the camera —
    maxPolarAngle: Math.PI - 0.25,
    azimuthSpan: null,
    pitchLocked: false,
    railGapCentre: false,
    levelLens: false,
    // so hyper shares the overview pose with the other views and never needs the pole-crossing relax
    rotate: true,
    dragOrbitsSubject: false,
    metagraphCard: "filter",
    nodeList: true,
    vitalsLane: true,
    bandContent: "vitals",
    bandWindow: null,
    callout: true, // first consumer of the subject callout (rolling out view by view)
    // Calmer than ledger: the core + dense node field piled up an additive bleed on OLED/HDR.
    bloom: { strength: 0.27, radius: 0.32, threshold: 0.14 },
    chipEnv: 1,
    fleet: "placed",
    rawSurface: "records",
    registers: ["snapshots"],
    aiNotes: true,
    noteScope: "network",
    tickScoped: false,
    railBrowses: true,
    explorerDepth: "follow",
    chartStack: false,
    exactWindow: false,
    entryPlane: null,
    // TRUE, which is what the old `mode !== "geo"` line gave it — and it stays the row's answer
    // even though hyper's camera does not in fact idle-orbit today: `CameraDirector.focusFilter`
    // switches it off for EVERY filter, "all" included, because the structure spins itself
    // (setHyperSpin) and two rotations over one subject read as neither. The view's default and
    // the framing's override are different facts and they live in different places.
    autoRotate: true,
    nodeCommitsNetwork: true,
    entryColumn: "8.3em",
    },
  // Footprint: the holographic globe + travelling packets; picks the globe nodes only.
  geo: {
    canvas: true,
    morph: "toGeo",
    sims: { arcs: true, hubOrbits: false, globeSpin: true },
    show: { hyperFurniture: true, globeSurface: true, ledger: false, trendGround: false, supplyPlant: false },
    pickSources: ["globe", "baseRing"], // the rings under the globe pick only where they are drawn (the raycaster ignores `visible`)
    dofEligible: false,
    countryHover: true, // pointer over a drillable country previews its border (pairs both ways)
    minCamDist: 12,
    minCamAlt: 18, // above the land plateau (R 16 + LAND_H 1.0) + chip stacks — no zooming inside
    minPolarAngle: 0.25,
    maxPolarAngle: Math.PI - 0.25,
    azimuthSpan: null,
    pitchLocked: false,
    railGapCentre: false,
    levelLens: false,
    rotate: false, // the drag orbits the subject (next line); two movers would fight
    dragOrbitsSubject: true,
    metagraphCard: "node",
    nodeList: true,
    vitalsLane: true,
    bandContent: "vitals",
    bandWindow: null,
    callout: true, // node > cohort > country anchors; the distributed network rung has none
    // The lowest bloom of the three views: strength drives the "black halo" ring the saturated
    // node/wall hues cast on the globe, and the additive coastal walls read fuzzy under bloom.
    bloom: { strength: 0.20, radius: 0.30, threshold: 0.16 },
    // 1 → 0.55 (2026-09-28, user: "geo, DAG, Falkenstein provider — the brightest place in all of
    // our app"): measured on that stack, the studio reflection on 31 co-located caps was the one
    // term that moved the column's colour — the lamp and the rig each bought a point or two,
    // halving the env took the red channel 139 → 114. The ledger's own argument, one view over:
    // dense stacks mirror the env in unison and wash at full sheen. Then 0.55 → 0.35 the same
    // day ("it's also a bit too shiny still"): below the ledger's half now — a co-located stack
    // of thirty caps is denser than a tray — and the test ranks the two dense-chip views low
    // together rather than the ledger alone.
    chipEnv: 0.35,
    fleet: "placed",
    rawSurface: "records",
    registers: ["snapshots"],
    aiNotes: true,
    noteScope: "network",
    tickScoped: false,
    railBrowses: true,
    explorerDepth: "follow",
    chartStack: false,
    exactWindow: false,
    entryPlane: null,
    // OFF: the globe does its own spinning (sims.globeSpin) and it turns to face a selection —
    // a camera orbiting a spinning globe is two rotations fighting over one subject.
    autoRotate: false,
    nodeCommitsNetwork: false,
    entryColumn: "7.1em",
    },
  // Snapshots: the settlement chamber. Morph frozen (nodes fly into lanes); picks the centred
  // snapshot + the reused producer dots. (The ledger-specific depth-fog recency treatment was
  // removed — the shared scene fog applies everywhere.)
  ledger: {
    canvas: true,
    morph: "frozen",
    sims: { arcs: false, hubOrbits: false, globeSpin: false },
    show: { hyperFurniture: false, globeSurface: true, ledger: true, trendGround: false, supplyPlant: false },
    pickSources: ["ledger", "globe"],
    dofEligible: false,
    countryHover: false,
    minCamDist: 12,
    minCamAlt: null,
    minPolarAngle: 0.25,
    maxPolarAngle: Math.PI - 0.25,
    azimuthSpan: null,
    pitchLocked: false,
    railGapCentre: false,
    levelLens: false,
    rotate: true,
    dragOrbitsSubject: false,
    metagraphCard: "tickNet",
    // RAW's SIGNERS lane (ChannelStatePanel's signer roster) names a snapshot's signers against
    // store.selNodes. LedgerPanel no longer reads it — its signer level left on 2026-11-09 (review M4).
    nodeList: true,
    vitalsLane: true,
    bandContent: "vitals",
    bandWindow: "24h",
    callout: true, // the pinned snapshot — the lane lead tile, or the global tick's bar
    bloom: BLOOM_CALM, // the reference look the design likes — unchanged
    chipEnv: 0.5, // low, not zero — coplanar trays wash at full sheen, go bland at none (field note)
    fleet: "placed",
    rawSurface: "records",
    registers: ["snapshots", "blocks", "data"],
    aiNotes: true,
    noteScope: "chamber",
    tickScoped: true,
    railBrowses: false,
    explorerDepth: "axis",
    chartStack: false,
    exactWindow: false,
    entryPlane: null,
    // OFF, and it always was: the chamber's branch in `_applyDestLayout` returns before the
    // generic line, so `mode !== "geo"` never reached it. The trail reads as a TIME axis running
    // away from the reader, and an orbit turns that axis into a shape being inspected.
    autoRotate: false,
    nodeCommitsNetwork: false,
    entryColumn: "7.1em",
  },
  // MEASURED HISTORY (2026-09-18) — the charts ARE the scene: DOM planes driven by
  // TrendStackSync, so almost every engine-side switch here is OFF. The canvas stays on because
  // TrendsView still owns real WebGL (the shared time cursor and the ground); nothing shared is
  // shown, nothing is raycast (the planes take DOM clicks and route them through pickActions),
  // and the fleet parks. No stage light: StagedView is an explicit Extract of the other three,
  // so claiming one here is a compile error rather than a silent no-op.
  trend: {
    canvas: true,
    morph: "frozen",
    sims: { arcs: false, hubOrbits: false, globeSpin: false },
    // The ONE thing shown: the ground grid TrendsView draws, so the DOM chart planes recede over
    // a visible depth axis instead of floating in a void. Nothing SHARED is shown — no nodes, no
    // hubs, no chamber.
    show: { hyperFurniture: false, globeSurface: false, ledger: false, trendGround: true, supplyPlant: false },
    pickSources: [],
    dofEligible: false,
    countryHover: false,
    minCamDist: 12,
    minCamAlt: null,
    minPolarAngle: 0.25,
    maxPolarAngle: Math.PI - 0.25,
    azimuthSpan: null,
    pitchLocked: false,
    railGapCentre: false,
    levelLens: false,
    rotate: false,
    dragOrbitsSubject: false,
    metagraphCard: "plane",
    nodeList: false,
    // The band is MOUNTED but its content is this view's TIMELINE, not the vitals cells — the
    // reserve it publishes is the same either way, which is why the two are separate rows.
    vitalsLane: true,
    bandContent: "timeline",
    bandWindow: null,
    // The planes carry their own headers, so a floating label over a projected anchor would be
    // a second name for the same thing.
    callout: false,
    bloom: BLOOM_CALM,
    chipEnv: 1,
    fleet: "parked",
    rawSurface: "buckets",
    registers: ["snapshots"],
    aiNotes: true,
    noteScope: "history",
    tickScoped: false,
    railBrowses: false,
    explorerDepth: "follow",
    chartStack: true,
    exactWindow: false,
    entryPlane: "dag",
    // ⚠️ OFF, and this row is why the field exists (2026-09-18). The planes are TEXT — a chart you
    // are reading has to hold still, and an idle orbit slid the whole stack sideways forever. It
    // also defeats `TrendStackSync`'s idle skip outright: a camera that never stops moving means
    // five DOM style writes every frame, in the one view that already runs five composited layers.
    autoRotate: false,
    nodeCommitsNetwork: false,
    entryColumn: "7.1em",
  },
  // The SUPPLY view: the plant, drawn by `SupplyView` (WebGL; the cards are DOM). Parks the fleet like
  // History and shows nothing shared; the plant is the one thing drawn, and it is the one view that
  // reads the whole live window's exact reads on arrival.
  supply: {
    canvas: true,
    morph: "frozen",
    sims: { arcs: false, hubOrbits: false, globeSpin: false },
    show: { hyperFurniture: false, globeSurface: false, ledger: false, trendGround: false, supplyPlant: true },
    pickSources: ["supply"],
    dofEligible: false,
    countryHover: false,
    minCamDist: 12,
    minCamAlt: null,
    minPolarAngle: 0.25,
    // The resting camera is LEVEL (`levelLens`); off a phone the orbit is looser (user, 2026-12-07: "on
    // normal mode, i should be able to move the scene cam around more freely"): ~26° under level and
    // ~83° to either side, still never round the back or under the plant.
    maxPolarAngle: Math.PI / 2 + 0.45,
    azimuthSpan: 1.45,
    pitchLocked: true,
    railGapCentre: true,
    levelLens: true,
    rotate: true,
    dragOrbitsSubject: false,
    metagraphCard: "filter", // the Supply lane holds no Metagraph card (user, 2026-12-04)
    nodeList: true, // the Validators card names its recipients from the node list.
    vitalsLane: true,
    bandContent: "vitals",
    bandWindow: null,
    callout: true, // the boxed card's subject: a container's tank, a group's column, the deck
    bloom: BLOOM_CALM,
    chipEnv: 1,
    fleet: "parked",
    rawSurface: "records",
    registers: ["snapshots"],
    aiNotes: true, // the plant read whole (2026-12-05)
    noteScope: "whole",
    tickScoped: false,
    railBrowses: false,
    explorerDepth: "follow",
    chartStack: false,
    exactWindow: true,
    entryPlane: null,
    autoRotate: false,
    nodeCommitsNetwork: false,
    entryColumn: "7.1em",
  },
  soon: FLAT,
};

/** THE SNAPSHOTS VIEW OPENS ON DATA BLOCKS (user, 2026-11-23: "default sub-view for snapshots, use
 *  data blocks?"): the register the app starts in, and the one the tour shows. `/snapshots` still
 *  names Metagraph snapshots — a URL says what it shows; only an arrival with no register named
 *  takes this one. */
export const DEFAULT_REGISTER: LedgerRegister = "data";

/** THE REGISTER THE VIEW ON SCREEN READS (D3, 2026-11-07): the store's setting where the view's row
 *  offers it, else the row's first — its only one. The register is a setting of the Snapshots view
 *  that persists across views (the `/blocks` route seeds it), so a surface that behaves per register
 *  asks this rather than comparing `mode` and the field itself (convention 7). */
export function registerOf(mode: Mode, register: LedgerRegister): LedgerRegister {
  const offered = VIEW_POLICIES[mode].registers;
  return offered.includes(register) ? register : offered[0]!;
}

/** WHICH LEDGER SOURCE A REGISTER READS — the one behavioural question the three registers differ
 *  on below presentation (refactor round R1, P2). Metagraph snapshots and Data blocks read the
 *  snapshot source (the live buffer, or a past window around an old pin — `src/data/pastWindow.ts`);
 *  Transaction blocks reads the block window (`src/data/blockWindow.ts`), and its subjects are
 *  blocks. A keyed row, so a fourth register is a compile error here rather than a register that
 *  silently inherits "not blocks, so act like snapshots" at every call site (convention 7). It lives
 *  in the domain because the pick table and the scene's feed set ask it too, and the domain reads no
 *  `src/data` value (rule 1); the scene keeps its own row (`LedgerView`'s `REGISTER_CARGO`). */
export type RegisterSource = "snapshots" | "blocks";
export const REGISTER_SOURCE: Readonly<Record<LedgerRegister, RegisterSource>> = {
  snapshots: "snapshots",
  blocks: "blocks",
  data: "snapshots",
};
/** Does this register read the block window (and draw blocks as its subjects)? */
export function readsBlockWindow(register: LedgerRegister): boolean {
  return REGISTER_SOURCE[register] === "blocks";
}
/** THE LAYER A REGISTER'S SUBJECT NEEDS (user, 2026-11-19: "what to do when we filter on … UP and are
 *  looking at transaction blocks … or use the switcher?"). A transaction block is a cL1's, a data
 *  block a dL1's; a network that runs neither makes none, so under its filter the register has no
 *  subject. Metagraph snapshots need no row: every metagraph has an L0 by definition, and the app
 *  cannot always SEE it (BioFi's nodes are located only as cL1), so it is never gated. */
export const REGISTER_LAYER: Readonly<Record<LedgerRegister, "cl1" | "dl1" | null>> = {
  snapshots: null,
  blocks: "cl1",
  data: "dl1",
};
/** DOES A NETWORK RUNNING `layers` MAKE THIS REGISTER'S SUBJECT? `null` or no layers at all is
 *  UNKNOWN (no node located), and unknown is yes: the register stays open and states what it finds,
 *  never a guessed absence (rule 10). */
export function registerRuns(register: LedgerRegister, layers: readonly string[] | null): boolean {
  const need = REGISTER_LAYER[register];
  return need == null || layers == null || layers.length === 0 || layers.includes(need);
}
/** WHICH REGISTERS DRAW DATA BLOCKS as subjects (review M8, 2026-11-09): a keyed row like
 *  `REGISTER_SOURCE`, so the data-block release, the hover clear and the callout subject ask it
 *  rather than comparing `register === "data"` — a fourth register is a compile error here. */
export const REGISTER_DATA_BLOCKS: Readonly<Record<LedgerRegister, boolean>> = {
  snapshots: false,
  blocks: false,
  data: true,
};
/** Does this register draw data blocks (and commit them as its subjects)? */
export function drawsDataBlocks(register: LedgerRegister): boolean {
  return REGISTER_DATA_BLOCKS[register];
}
