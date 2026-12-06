import { sameTickNet } from "@/src/engine/domain/tickNet";
import { create } from "zustand";
import type { GlobalSnapshot, LeaderboardData, MetaInfo, NodeRow, PickDescriptor, SnapshotExact, MetaSnapSel, TickNetSel, ChannelSnapDeep, BlockSel, DataBlockSel } from "@/src/data/types";
import { metaSnapDeepKey } from "@/src/data/types";
import type { HoverSubject } from "@/src/data/hoverSubject";
// Type-only — the store may not import domain VALUES (layerBoundaries rule), but a type-only
// import of a domain type is legal and keeps CohortSel defined in exactly one place.
import type { CohortSel, CompositionSel, FocusLevel } from "@/src/engine/domain/focusLadder";
import type { BracketId, PartId, PlantId, PlantSide } from "@/src/engine/domain/plantLayout";
import { isHolderSide } from "@/src/engine/domain/plantLayout";
import type { ThemePref, Theme } from "@/src/theme/resolve";
// Type-only, like the domain imports above: the window vocabulary has ONE home
// (src/data/trendWindow.ts, read by the document's picker and by the stack), and a type-only
// import keeps the store from holding a data-layer VALUE.
import type { ZoomId } from "@/src/data/trendWindow";
import { entryFocus, focusOnReturn, planeOfChain, scrollToKeep } from "@/src/engine/domain/trendStack";
import { DEFAULT_REGISTER, VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
// The catalog and the unlisted id, for the one fold the return path needs (`planeOfChain`): both
// are static data — the catalog is config's, `unlistedId` is the import-free leaf.
import { METAGRAPHS } from "@/src/engine/config";
import { UNLISTED_ID } from "@/src/data/unlistedId";

// The active view. `hyper`/`geo`/`ledger`/`trend` all drive the 3D scene (every switch among
// them runs the gather choreography); `soon` is THE one flat placeholder view (consolidated
// 2026-09-04 — three separate soon modes said the same nothing three times; the Blueprint
// gallery inside it still previews each coming feature). `trend` (2026-09-18) is the measured
// history view — chart planes as the scene, convention 12's MEASURED HISTORY rung made a view.
import type { Mode, LedgerRegister } from "@/src/store/mode";
export type { Mode, LedgerRegister };

// The stored metric every trend plane draws — one picker, one column (see `trendMetric` below).
import type { LedgerMeasure } from "@/src/data/ledgerMeasure";
import type { BlockMeasure } from "@/src/data/blockMeasure";
import { exactEvictions, type HeldBlockRead } from "@/src/data/blockReads";
import { heldOrdinals } from "@/src/data/pastWindow";
import type { GeoMeasure } from "@/src/data/geoMeasure";
import type { HyperMeasure } from "@/src/data/hyperMeasure";
import type { SupplyMeasure } from "@/src/data/supplyMeasure";
// WHY the scene is moving — the motion hint's cause (2026-09-26), stamped by the gesture's owner
// and read by `components/MotionHint` through `domain/motionHint.ts`, which turns it into words.
// DATA about the gesture, never copy. Defined here, beside its channel, because the domain module
// that reads it already imports this file's types and a type import back would close a cycle.
export type MotionCause =
  | { kind: "view"; from: Mode; to: Mode }
  | { kind: "filter"; id: string }
  | { kind: "network"; id: string } // the view stands on a network, the filter untouched
  | { kind: "focus"; id: string | null }
  // A node pick's `title` is its NETWORK's name and `sub` its place (Globe builds the pick so).
  | { kind: "node"; title: string | null; sub?: string | null }
  | { kind: "snapshot"; ordinal: number | null }
  | { kind: "metaSnap"; metaId: string | null; ordinal?: number }
  // A block in the Blocks register — a slot under its tick, so the cause says only on or off.
  | { kind: "block"; on: boolean }
  | { kind: "dataBlock"; on: boolean }
  // The Supply view's plant: the finest rung the commit left standing (null = released).
  | { kind: "plant"; level: "bracket" | "part" | null }
  | { kind: "country"; cc: string | null }
  | { kind: "cohort"; on: boolean }
  | { kind: "composition"; on: boolean }
  | { kind: "range"; span: { fromMs: number; toMs: number } | null }
  | { kind: "window"; id: ZoomId }
  | { kind: "measure"; id: TrendMetric }
  | { kind: "register"; id: LedgerRegister }
  | { kind: "page" }
  | { kind: "orbit" }
  // A rail card asking to be framed (`requestFocusRung`): the ladder rung, named by the reader.
  | { kind: "rung"; level: FocusLevel };
// `globals` = the GLOBAL snapshots (2026-10-26): the DAG's own L0 count (dagscan's "snapshots"), and
// per network the global snapshots that carried its snapshots. `snapshots` stays the metagraph
// snapshots anchored — the two differ ~10× on the DAG row, which is why both are measures.
// One block the Snapshots view's Blocks register has selected — homed in `src/data/types.ts` beside
// the block pick that carries it.
export type { BlockSel, DataBlockSel } from "@/src/data/types";
export type TrendMetric = "snapshots" | "globals" | "blocks" | "fees" | "kb" | "nodes" | "continuity" | "transfers";

// One slot in the right-rail card stack (extend with future card types — e.g. "tx").
export type SelSlot = "network" | "node" | "snap" | "metaSnap" | "block" | "dataBlock" | "country" | "cohort" | "composition" | "range" | "instant" | "bracket" | "part";

// Move `slot` to the FRONT of the recency stack when it becomes active, or drop it when cleared.
//
// ⚠️ A NO-OP WRITE IS A NO-OP REFERENCE (2026-09-19). `selStack` is subscribed by `useLadderFocus`,
// which every explorer row and the whole facts rail read — so rebuilding the array on every call
// re-rendered both rails for a list that had not moved. That is free for a channel written once per
// click and it is not free for `setTrendCursor`, which writes at BUCKET frequency during a scrub
// with `instant` already at the front. Returning the incoming array unchanged when nothing moved
// costs one comparison over a list that is never longer than the ladder.
const sameDataBlockSel = (a: DataBlockSel, b: DataBlockSel): boolean =>
  a.snap.metaId === b.snap.metaId && a.snap.ordinal === b.snap.ordinal && a.index === b.index;

function bumpStack(stack: SelSlot[], slot: SelSlot, active: boolean): SelSlot[] {
  const without = stack.filter((s) => s !== slot);
  const next = active ? [slot, ...without] : without;
  if (next.length === stack.length && next.every((s, i) => s === stack[i])) return stack;
  return next;
}

// Per-hour rates + per-snapshot series from NetworkData.getActivity(). ONE HOME: this was a
// hand-copied duplicate of the data layer's interface and drifted the moment a field was added
// there (2026-08-12) — the store's own copy silently kept the old shape, so a component reading
// the new field type-errored against a type that no longer described the value it held.
import type { Activity } from "@/src/data/api";
import { snapRange } from "@/src/data/trendWindow";

// Panel-facing state only (Lane B). The 60fps scene + per-snapshot visuals subscribe
// to NetworkData directly (Lane A) and never touch this store, so React renders stay
// bounded. Filled by the network service in src/data/network.ts.
interface AppState {
  live: boolean;
  lastGoodAt: number | null;
  // Fires once, after the engine's first rendered frame — lets the boot overlay cross-fade
  // into the live scene instead of fading on a timer/guess.
  engineReady: boolean;
  // Fires once the hypergraph scene is structurally COMPLETE — metagraph nodes AND the DAG core's
  // own validator nodes have both been placed. The boot overlay holds until this (not just the first
  // feed read) so the scene reveals fully-formed, with no node pop-in on top of an already-shown core.
  sceneReady: boolean;
  // Set if the engine couldn't start (e.g. WebGL unavailable / context creation threw). Without
  // this the boot phase would sit on "booting" forever — engineReady never arrives — even though
  // data is flowing. It routes the overlay to a distinct "3D unavailable" state instead of a wedge.
  engineFailed: boolean;
  nodes: { l0: number; l1: number };
  latestSnapshot: GlobalSnapshot | null;
  activity: Activity | null;
  // Baked metagraphs (with engine-computed country counts) — for filter chips + pane.
  metaList: MetaInfo[];
  // The right rail is a STACK of independent selections — each shows its own card, and you can
  // hold several at once (a node AND a snapshot AND, later, more). `inspect` is the selected
  // **node** (a 3D/geo pick); `snap` is the selected **snapshot** (bottom bar-chart / ribbon).
  // `selStack` lists the currently-active slots most-recent-FIRST, so the rail renders the cards
  // top-to-bottom in that order (the one you picked last sits on top). Add a future card type by
  // adding a slot field + a `setSel(...)` call + a registry entry in Inspector — nothing else.
  inspect: PickDescriptor | null;
  /** The view the committed node was picked in: Snapshots keeps a node it picked (`useNodeHere`). */
  inspectView: Mode | null;
  snap: Extract<PickDescriptor, { kind: "snapshot" }> | null;
  // The selected METAGRAPH SNAPSHOT (a tile on the ledger's upper floor). LEDGER-SCOPED like
  // `snap`: Engine.setMode clears it on the way out of the view. A selStack slot like `snap`.
  metaSnap: MetaSnapSel | null;
  // THE NETWORK INSIDE THE PINNED TICK (2026-10-02) — the ledger's Metagraph rung as a commit of
  // its own, NOT the app filter (`domain/tickNet.ts`). Ledger-scoped like `snap`, and it carries
  // its tick, so `ledgerNetwork` only honours it while that tick is on screen. It rides the
  // "network" selStack slot — the same card slot a committed filter fills.
  tickNet: TickNetSel | null;
  // THE NETWORK THE RAIL IS BROWSING (`domain/viewNetwork.ts`), NOT the app filter. One view's, and
  // it rides the "network" selStack slot as `tickNet` does.
  railNet: string | null;
  // How many commits the reader has made (`applyClickActions`): how the rail tells one from what a
  // view entry commits, inside the entry's grace window.
  readerCommits: number;
  selStack: SelSlot[];
  // Ordinal of the snapshot the cursor is hovering in the LiveStrip bar-chart (transient highlight —
  // the ledger re-colours that snapshot's tiles). null = not hovering.
  hoverSnapOrd: number | null;
  // ONE metagraph snapshot the cursor is hovering — `metaSnapHoverKey(metaId, ordinal)`. Its own
  // channel, separate from `hoverSnapOrd`, because a snapshot is not its tick: keying the hover to
  // the global ordinal lit every sibling that anchored into the same tick (user, 2026-08-09). The
  // scene lights that ONE tile; the explorer/raw row pairs back. null = not hovering.
  hoverMetaSnap: string | null;
  // Filter chip the cursor is hovering (All/DAG/metagraph id) — a transient PREVIEW highlight of that
  // selection's nodes in any view, without committing the actual `filter`. null = not hovering.
  hoverFilter: string | null;
  // Node id/ip the cursor is hovering in the geo explorer list — glows that node's shells on the globe
  // (same pairing as a 3D raycast hover). null = not hovering a list row.
  hoverNodeId: string | null;
  // Country code (cc) the cursor is hovering in the geo explorer list — previews that country's
  // border outline on the globe at a whisper level (the committed drill is `country` below).
  hoverCountry: string | null;
  // Node ids of a hovered explorer COHORT row — the whole 3D honeycomb stack glows together.
  hoverCohort: string[] | null;
  // The UTC day (ms) of a hovered AI-note day — a caption on the note card or a diamond on the
  // History timeline. The pair previews each other and neither commits (convention 9). null = none.
  hoverNoteDay: number | null;
  /** The preview came from a chart's coin, which labels itself, so the band's mark stays quiet. */
  hoverNoteChart: boolean;
  // The hovered GROUP RUNG's identity, as a scalar key — the pairing twin of `hoverCohort`
  // (which carries member ids for the 3D glow and can't be compared by `subjectPairing`).
  // Both group rungs share this ONE channel because no view shows both: geo's provider cohort
  // keys as `${cc}|${city}|${isp}`, hyper's composition group as `${netId}|${key}`. Gives the
  // group cards the same bidirectional card↔row pairing the country/node/network subjects have
  // (user, 2026-08-02: hovering the composition card lit nothing in the explorer). null = none.
  hoverGroup: string | null;
  // (The `ledgerHilite` / `layer` channels are RETIRED, 2026-08-06 — the chamber's floors and
  // node containers are pure visual aid; the ledger's subjects are the snapshots themselves.)
  // Snapshot card follows the latest relevant snapshot (heartbeat live) vs pinned.
  following: boolean;
  // The lean hover-tooltip subject for the currently-hovered 3D object (identity ticker + short
  // name + hue). Set by the engine raycast only when the hovered target changes. null = nothing.
  hover: HoverSubject | null;
  // Country drill-down within the network filter (geo view), or null.
  country: string | null;
  // Committed city×provider COHORT selection (geo, country-scoped) — the focus-ladder rung
  // between a node and its country (finerLevels("geo","country") = ["node","cohort"]). Matches
  // GeoExplore's cohort key fields (cc/city/isp); a selStack slot like `country`.
  cohort: CohortSel | null;
  // Committed COMPOSITION group (hyper, network-scoped) — the focus-ladder rung between a node
  // and its network: HyperExplore's middle browse level (Hybrid [L0][cL1][dL1] / Data / …).
  // `{netId, key}` only — the card re-resolves the group's members off `selNodes` each render,
  // so a data refresh can never leave it showing a stale count. A selStack slot like `cohort`.
  composition: CompositionSel | null;
  // Per-country breakdown + distribution score for the active filter (engine-pushed).
  leaderboard: LeaderboardData | null;
  // The active selection's nodes, for the geo node browser (engine-pushed; [] off geo).
  // EVERY placed node row, across the whole catalog, whatever the filter (2026-09-26) — what the
  // Hypergraph explorer's per-network countries / providers are counted from. Published by the
  // Engine beside `selNodes`, from the same `listNodes`, only where the view lists nodes.
  allNodes: NodeRow[];
  selNodes: NodeRow[];
  // EXACT per-snapshot totals (fee + listed/unlisted), keyed by ordinal — populated by
  // RawSnapshotBridge from /api/snapshot/[ordinal] for the live + selected ticks, so ANY view
  // can read final fees without the polling floor. Missing key = not fetched / read not landed.
  snapshotExact: Record<number, SnapshotExact>;
  // Ordinals whose exact read FAILED (non-OK / network), stamped with the attempt time. This is
  // the give-up signal the acquiring states terminate on (rule 10: a "reading…"/node-stars slot
  // with nothing in flight is a fabricated state): the bridge records the miss, the fee stars and
  // "resolving" rows turn into honest words, and the entry is deleted the moment the exact read
  // lands (a later trigger — reselecting, the next live tick — still retries as before).
  exactMiss: Record<number, number>;
  /** THE SNAPSHOTS VIEW'S PAST WINDOW — its status only (`src/data/pastWindow.ts` holds the data;
   *  `components/PastWindowBridge.tsx` is the one writer). `ordinal` is the pin it was asked for;
   *  `from`/`to` the global snapshots it holds once ready. Null while the view reads the live feed. */
  /** The Blocks register's window status (`BlockWindowBridge` alone writes it; the data lives in
   *  `pastWindow.ts`). `unread`: the filter is the unlisted set, whose blocks the trail does not read. */
  blockWindowStatus: { around: number | null; status: "loading" | "ready" | "failed" | "beyond" | "unread" } | null;
  pastWindow: { ordinal: number; from: number | null; to: number | null; status: "loading" | "ready" | "failed" } | null;
  // Deep channel reads (full decode of one metagraph snapshot), keyed by metaSnapDeepKey(globalOrdinal, metaId).
  // Immutably cached — fetched from /api/snapshot/[ordinal]/channel/[address] on explicit gesture,
  // never on poll or mass reads.
  metaSnapDeep: Record<string, ChannelSnapDeep>;
  // The ONE outstanding request for a deep read, as a `metaSnapDeepKey` — set by the metagraph
  // snapshot card's `Read this snapshot` button, consumed by RawSnapshotBridge.
  //
  // It exists because the read's cost MULTIPLIES, and the gate used to sit on the wrong gesture
  // (user, 2026-08-10 — "when I read the 1st metagraph snapshot and I use the swipe to go to 2nd,
  // 3rd etc it starts doing it automatically"). Gating on `following` alone meant every pinned
  // metaSnap change fetched: one tick measured live anchors 20 DOR snapshots, so a swipe through
  // that pager was 20 × ~2.5 MB against Constellation's public L0 LB at ~1.8s cold each — for a
  // SKIM. A stale key simply stops matching, so no explicit clear is needed.
  deepWanted: string | null;

  // Active view. The scene is one persistent canvas; the engine morphs between hyper
  // and geo and hides it for the flat views, all driven by this.
  mode: Mode;
  // The DOC OVERLAY (2026-09-04): /about and /design render INSIDE the app as a scrollable
  // document layer over the live scene (DocLayer), instead of separate static pages that
  // rebooted the WebGL engine on every footer navigation. A presentation axis like `section`,
  // never a Mode — a document is over the network, not a view of it. While set, the HUD's
  // scene furniture stands down (DocGate) and RouteSync publishes the doc page's own path.
  docPage: "about" | null;
  // ONE-SHOT HANDOFF down the observation ladder (convention 12, 2026-09-09): a /trends chart
  // range handed to the anchor log's search. The trends page writes it as it closes; the log
  // consumes it on sight (prefills the date criteria, seeks when it can) and clears it — a
  // navigation bridge, not a selection (the network commit itself rides the pickActions table).
  /** A door's hand-off to the anchor log: a span to land in, or — with `snapshot` — one metagraph
   *  snapshot to find (its card's "Show the raw data", 2026-10-04). */
  logSeek: { metaId: string | null; fromMs: number; toMs: number; snapshot?: number; tick?: number; label?: string } | null;
  /** THE SPAN THE RAW LOG IS CUT TO BY THE READER'S OWN DATE SEARCH (2026-10-09) — the reverse of
   *  `logSeek`: the log writes it, and closing a log a History door opened takes it back as the
   *  committed RANGE, the way a committed network comes back as the plane in front (one selection,
   *  every surface; user: "when we close the raw page I would expect the range to be updated").
   *  A door's own span never writes it — that span came FROM History. `toMs` null = open to now. */
  logCut: { fromMs: number; toMs: number | null } | null;
  // The doc overlay's STAGE-READY signal, written by the Engine (the one clock that knows the
  // choreography's real boundary — frame-driven, so ?slowmo and low FPS stretch it correctly,
  // where a wall-clock wait in the HUD desynced). DEFAULT TRUE so a document never waits on a
  // scene that isn't there (cold flat boots, WebGL-unavailable); the Engine sets it false only
  // when a doc opens OVER a live 3D view, and true again the frame the gather completes —
  // DocLayer holds its entrance on it.
  docStageReady: boolean;
  // The CLOSE side's beat (user, 2026-09-04): the doc's roll-out is its own OUT phase, so the
  // engine holds the flat stage until it finishes — `docClosing` is true from the close gesture
  // until DocLayer's exit animation completes (it clears this), and only then does the engine
  // begin the destination view's entry, with the fleet back at the parked grids for the flight.
  docClosing: boolean;
  // Shared network filter ("all" | "dag" | <metagraph id>) — one unified core model, no
  // separate L0/L1 filters (the DAG is just another metagraph-shaped core).
  filter: string;
  // PHONE ONLY: which bottom sheet (if any) is open — "explore" (ExploreRail) or "details"
  // (Inspector), or null when both are closed. Phone has no room to stack two bottom sheets
  // (unlike tablet's two independent side sheets), so this is the single source of truth both
  // docks read `open` from: a dock is open iff `phoneDock === its own id`, and opening one
  // (`setPhoneDock("explore" | "details" | "vitals")`) automatically closes the others by flipping its
  // `open` to false — the two components never need to know about each other. Never set by a
  // scene pick (`setInspect`/`setSnap`) — only by the user tapping a button or dismissing a
  // sheet: tapping the ACTIVE bar half again (toggle), tapping the grabber (`.sheet-grabber`,
  // now a real tap-to-collapse button — see RailDock), or Escape → `setPhoneDock(null)`.
  // (Outside-tap does NOT dismiss it — `onInteractOutside` is `preventDefault`-blocked so the
  // scene/other dock stays interactive underneath.) Unused on tablet/desktop.
  phoneDock: "explore" | "details" | "vitals" | null;
  // Which of the two shell LAYERS is presented (spec 2026-08-01): "scene" = the 3D shell + HUD,
  // "data" = the per-view raw-data table that surfaces out of the scene's depth over it. Written
  // by the command bar's RAW switch (and Escape); SectionShell owns the GSAP timeline that
  // realizes it. UI state, not selection (the selection boundary rule doesn't apply);
  // session-only, like phoneDock.
  section: "scene" | "data";
  /** THE VIEW A DOOR LEFT to open the records (2026-09-26; user: closing the raw layer "should
   *  always go back to wherever opened the page"). `openRecords` switches the mode to Snapshots
   *  so the raw layer shows the anchor log; when the layer closes, `setSection("scene")` returns
   *  to this view and clears it. A view switch made while the layer is open clears it too — the
   *  reader has chosen a view, and there is nothing to return to. */
  rawReturnMode: Mode | null;
  /** …and the History plane that was in front when the door was taken, restored with the view
   *  (the tester pass, 2026-10-07: the round trip lost it). */
  rawReturnFocus: string | null;
  // DESKTOP ONLY (card-redesign follow-up, 2026-08-08): collapse the HUD's card rails to their
  // THREADS — BOTH rails together (user: the rails are symmetric and the motive, "spotlight the
  // scene", is whole-HUD; one command-bar toggle beats two subtle per-rail chevrons). Cards fade
  // out visibility-hidden (layout preserved so the threads keep measuring — their dots remain
  // as the minimized rails/possibility map). UI state like `section`, session-only.
  railsHidden: boolean;
  // TRUE while the user is DIRECTLY manipulating the scene (OrbitControls' `start`→`end`, which
  // fire on real pointer/touch/wheel input only — Engine tweens and programmatic camera moves
  // never set this). The rails dim while it holds, so direct manipulation pushes the HUD back
  // without moving any layout. Written by the Engine (debounced on the trailing edge).
  sceneDragging: boolean;
  // TRUE while the ENGINE is flying the camera in answer to a commit — the counterpart to
  // `sceneDragging`'s "the user's hand is on the scene" (user, 2026-08-12: "when we swipe a card
  // or click another one in the card hierarchy the scene moves the camera accordingly; during
  // this short animation period can we apply a similar effect to the cards/panels as when we
  // manually use the camera controls"). Consumed by the PHONE dock sheet only — every wider tier
  // has its own way to step the HUD aside (desktop's SCENE toggle, the tablet edge tab), so they
  // opt out (user, 2026-08-13 — the ⚠️ block in RailShade.tsx has the reasoning). Written by the
  // Engine on the tween's edges only (never per frame), and NOT during a view transition: that
  // choreography is its own 3.9s answer to the user's gesture, so a 1.4s dim inside it would read
  // as a blink.
  cameraFlying: boolean;
  // THE MOTION HINT's two channels (2026-09-26). `sceneMoving` is ENGINE → REACT: derived each
  // frame from the structures that drive motion (the view transition, the camera flight, the
  // controls' drag, the trend stack's ease) and written on edges only. `motionCause` is WHY —
  // stamped once per gesture by whoever owns it: the click executor for every selection, the
  // setters below for the settings that move the scene, the Engine for a drag. `MotionHint`
  // turns the pair into one sentence (`domain/motionHint.ts`); nothing else reads them.
  sceneMoving: boolean;
  motionCause: MotionCause | null;
  // The view transition's phase while one runs — OUT is the teardown, IN the build — so a view
  // switch can say "leaving A" and then "entering B" (user, 2026-09-26). Engine-written, edges only.
  motionPhase: "out" | "in" | null;
  // THE BRIEFING (`domain/briefing.ts`): the stop on screen, or null when no tour runs. One channel:
  // the HUD stands down on it (`useBootStage`), the URL holds (`RouteSync`), and the Engine reads it
  // for the tour's pace and the scene's lift. `components/Briefing.tsx` is its one writer.
  briefing: number | null;
  /** The ending's second beat: the words have gone and the scene is landing, so the lift lets go
   *  while `briefing` still holds the HUD down. Cleared with `briefing`. */
  briefingLanding: boolean;
  /** THE HAND-OVER (`domain/briefing.ts`): a tour played to its end leaves its sign-off on the live
   *  view until the reader's first gesture or `HANDOVER_MS`. Set by the Briefing's "done" ending,
   *  cleared by `components/TourHandover.tsx`. */
  handover: boolean;
  // Where the view transition's STAGING BAND ends, in canvas-local CSS px from the top (2026-09-29)
  // — the lowest row of the gathered grids — so the motion hint can stand clear of it while a
  // switch runs. Engine-written on change only; null until a transition has measured one.
  gatherBottom: number | null;
  // Which rail slot is the materialized BOX right now (the expanded card — "context", "node",
  // "snap", …), or null when nothing is boxed. A PRESENTATION channel, written by Inspector
  // from the same state that renders the box, read by the subject callout so the scene label
  // mirrors the box exactly as the camera does (user, 2026-08-15: clicking a committed node's
  // hub re-boxes the metagraph card — the callout must step up with it). Never a selection
  // channel: committing/deselecting stays with the ladder.
  boxedCard: string | null;
  // PHONE ONLY: the bottom sheet's height under the finger, in px, WHILE A DRAG IS LIVE (null =
  // the sheet stands at its content's fit, under RailDock's 60% section ceiling). A release
  // clears it (2026-10-04 — the resting detents went with the ceiling), and so does a full close.
  phoneSheetPx: number | null;
  // How many px of the CANVAS each side is covered by an open rail sheet, left and right (0 =
  // nothing covering that side). Below 1100px the rails stop sitting BESIDE the canvas and become
  // sheets that OVERLAY it, while the canvas itself stays viewport-sized underneath — so anything
  // the Engine places against the canvas rect is placing against a box the user can't fully see.
  // The subject callout is the one consumer today: it measures its panel against the free band
  // `[left + sceneCoverL, right - sceneCoverR]` and declines rather than render a fragment in a
  // gap too narrow to hold it (`domain/calloutPlacement.ts`). Published by whoever OWNS the dock —
  // RailDock stays store-free and reports its measured width through an `onCoverPx` prop, so this
  // is written by ExploreRail and Inspector. TWO SCALARS ON PURPOSE, never one object: they are
  // written independently and read per frame, so a shared object would churn its reference every
  // time either side moved. Always 0 on desktop (rails are inline) and on phone (bottom sheets
  // take height, not width — and the callout declines there outright anyway).
  sceneCoverL: number;
  sceneCoverR: number;
  // THE BOTTOM COVER, per phone dock (2026-09-28): the height the open bottom sheet takes off the
  // canvas, published as the sheet's TARGET height (the dock's own `heightPx` — 0 while it arms
  // its grow and while it exits) so the Engine eases one shift on its own clock rather than
  // chasing thirty ResizeObserver ticks. The Engine reads the larger of the two and moves the
  // scene's framing centre up into the band that remains (`domain/sheetShift.ts`, a projection
  // offset, never a camera move). TWO SCALARS, one per dock, for the same reason the sides are:
  // the docks are mutually exclusive but their exits LAG (a closing sheet shrinks for 420ms and
  // publishes 0 when it unmounts), so one shared scalar would let the closing dock clobber the
  // opening one. Always 0 on desktop and tablet. Three docks, three scalars (the Vitals sheet
  // was missed on the first cut — user: "for vitals it's a bit too close to the bottom section").
  sceneCoverBExplore: number;
  sceneCoverBDetails: number;
  sceneCoverBVitals: number;
  // Per-slot rail-card collapse OVERRIDES (slot id → collapsed), written by a user's +/− toggle
  // or the rail-top minimize/expand-all controls. A slot with NO entry falls back to the rail's
  // AUTO default (Inspector: ladder ancestors of the focused rung rest collapsed) — so `null`
  // via setRailCollapse returns a slot to auto. UI state, not selection (the selection boundary
  // rule doesn't apply); session-only, like phoneDock.
  railCollapse: Record<string, boolean>;
  // HOW the current rail state was reached (user, 2026-09-11 — "solve it structurally", ending
  // the timer-based roll suppression): true when the latest navigation was a QUIET gesture —
  // the plank's ladder steps and any manual expand/collapse (the About card's never-roll-on-a-
  // manual-expand rule) — so a card mounting from it, however late its data arrives, skips the
  // title roll-in. The one executor resets it to false on every ordinary commit; CardHead
  // freezes the answer per mount. UI state, not selection.
  navQuiet: boolean;
  // THE CAMERA FRAMES THE BOXED RUNG (user, 2026-08-09: "when we click the card, can we also
  // update the view camera position, we do the same when we click a row in the explorer"). The
  // rail's open plank and the camera name the same subject, so opening a rung asks the Engine to
  // re-walk its focus ladder FROM that rung, skipping the finer ones — the same resolvers, the
  // same poses a row click lands on. NOT a selection write (nothing is committed or released), so
  // it stays outside the pickActions table: only the finest COMMITTED rung is selection, and this
  // channel deliberately lets the camera sit at a coarser one while the selection stands.
  // An OBJECT, not a bare level, because it is a one-shot REQUEST: re-opening the same rung must
  // fire again, and a fresh reference is what the Engine's `!==` bridge sees.
  focusRung: { level: FocusLevel } | null;

  /** THE SHARED TIME CURSOR (2026-09-18) — one instant, read by every plane and by the right
   *  rail's "all layers at cursor" list. It is a COMMIT, not a hover: it drives rail content,
   *  so it survives a pointer leaving the timeline. null = no instant picked, and the rail says
   *  so rather than inventing one. */
  trendCursorMs: number | null;
  /** Which stored metric every plane draws. One picker, one column — the planes are a
   *  comparison, so a per-plane metric would make the stack meaningless. */
  trendMetric: TrendMetric;
  // What the Snapshots explorer's tick rows lead with — fee, anchors, metagraphs or size
  // (`src/data/ledgerMeasure.ts`). A setting, like `trendMetric`; its control is the card's heading.
  ledgerMeasure: LedgerMeasure;
  // What the Data blocks register's rows lead with — the Snapshots measures with "Data updates" first
  // (`DATA_MEASURE_ORDER`, D6). Its own pick, as the Blocks register's is, so entering the register
  // reads its data updates whatever the Snapshots register was left on. A setting.
  dataMeasure: LedgerMeasure;
  // Which REGISTER the Snapshots view reads — its metagraph snapshots, the transaction blocks inside
  // them or the data blocks they carry (`viewPolicy.registers`). A setting, like the measures: it moves the scene, so it stamps a cause.
  ledgerRegister: LedgerRegister;
  // What the Blocks register's rows lead with (`src/data/blockMeasure.ts`). A setting.
  blockMeasure: BlockMeasure;
  // The committed block — a SELECTION (written by the click executor only). Cleared on leaving the view.
  block: BlockSel | null;
  // The committed DATA block (the Data blocks register, 2026-11-07) — a selection under its metagraph
  // snapshot, in exactly one snapshot: it goes when that snapshot does (`advanceMetaSnap`, the
  // builders' release, the view switch).
  dataBlock: DataBlockSel | null;
  // The block the cursor is hovering (its hash) — a hover channel: previews, never commits.
  hoverBlock: string | null;
  // THE SUPPLY VIEW'S PLANT (2026-12-02) — a SELECTION written by the click executor only: a bracket
  // of the plant, and the part inside it (a part never stands without its bracket). Cleared on
  // leaving the view (`setMode`), as the plant exists nowhere else.
  plantBracket: BracketId | null;
  plantPart: PartId | null;
  /** Which terminal the deck's commit was taken on (`plantLayout.DeckSide`): the scene lights that
   *  side alone. Null for the whole deck and for every other subject. */
  plantSide: PlantSide | null;
  /** The same for the hover: the side of the deck under the pointer, null off the scene's terminals. */
  hoverPlantSide: PlantSide | null;
  // The bracket or part the cursor is hovering — a hover channel: previews, never commits.
  hoverPlant: PlantId | null;
  // The DATA BLOCK the cursor is hovering (`dataBlockHoverKey`) — its own channel (2026-11-09): the
  // Data block card hovered its snapshot's, so the snapshot lit for a data block.
  hoverDataBlock: string | null;
  // The ORGANISATION the cursor is hovering (a DED submitter id, 2026-11-27): the Data block card's
  // organisation rows preview it and the chamber lights its bands in the data columns. Previews only.
  hoverSubmitter: string | null;
  // THE ORGANISATION PALETTE the chamber's bands are coloured from (the read route's `palette`: up
  // to seven DED organisations, busiest of all time first). A React → Engine PUBLISH CHANNEL with
  // one writer, `components/SubmitterPaletteBridge.tsx`; the Engine hands it to the chamber as plain
  // data and no component renders from it (`components/publishChannelBoundary.test.ts`).
  submitterPalette: readonly string[];
  // Block reads, keyed `${chain}:${ordinal}`; "dag:<ord>" mirrors `snapshotExact`'s blocks.
  blockReads: Record<string, HeldBlockRead>;
  // Block reads that FAILED (retry spent): the tick stays, its blocks draw with no links (rule 10).
  blockReadMiss: Record<string, true>;
  // What the Geography explorer's country rows count — nodes, metagraphs or providers
  // (`src/data/geoMeasure.ts`). A setting, like the two above.
  geoMeasure: GeoMeasure;
  // What the Hypergraph explorer's network rows count — nodes, countries or providers
  // (`src/data/hyperMeasure.ts`). A setting, like the two above.
  hyperMeasure: HyperMeasure;
  // What the Supply explorer's rows state — a share of the supply or the amount (`src/data/supplyMeasure.ts`).
  supplyMeasure: SupplyMeasure;
  /** How far the stack is scrolled through the roster, in planes. The catalog is longer than the
   *  visible window, so the stack pages rather than capping at a top-N. */
  trendScroll: number;
  /** The plane brought forward (5b). View-scoped: it clears on leaving the view, like the other
   *  view-scoped ladder levels, and History's arrival seats its entry plane here UNRANKED
   *  (`setMode` → `focusPatch`, R70): only a row's click ranks a plane in `selStack`. */
  trendFocus: string | null;
  /** How many cards a vertical swipe has turned the deck by (`trendStack.rotateOrder`): a VIEW
   *  SETTING like `trendScroll`, not a selection — the front card is simply whichever the rotation
   *  puts first. Clears with the focus on leaving the view. */
  trendRotation: number;
  /** ONE SCALE OR EACH ITS OWN — the Trends document's 2026-09-14 rule, carried into the view.
   *  A column of per-network charts that each autoscale answers "how did THIS network's week go?"
   *  beautifully and "which of these is bigger?" with a flat lie: a chain anchoring three a day and
   *  one anchoring forty draw the same silhouette. A depth STACK is read AS a column before it is
   *  read one plane at a time, so `shared` is the default and the honest reading needs no gesture;
   *  `own` is the reader's escape when a small network's own shape is what they want. NOT
   *  view-scoped — it is how the reader likes their charts drawn, not a rung, so `setMode` leaves
   *  it alone. */
  trendScale: "shared" | "own";
  /** THE STACK'S WINDOW (2026-09-18) — the same vocabulary the Trends document's picker and the
   *  vitals rim already wear (`ZOOMS`, src/data/trendWindow.ts; user, 2026-09-09: the ranges stay
   *  consistent across surfaces). The stack and the document are two registers of ONE rung, so a
   *  window means the same thing in both — but each holds its own: the document's zoom is local
   *  component state, because the window a reader picks while reading the page is the page's.
   *  NOT view-scoped: `setMode` leaves it alone, like `trendScale`. */
  trendWindow: ZoomId;
  /** THE STACK'S COMMITTED RANGE — a brushed span that replaces the window's cut entirely, and
   *  auto-tiers to the finest grain its start can honestly carry (`planTrendFetch`). NO `metaId`,
   *  unlike the document's: the stack's range is the WHOLE stack's, every plane cut to the same
   *  span, which is the comparison a depth stack exists to make. null = the window stands. */
  trendRange: { fromMs: number; toMs: number } | null;
  /** THE RANKED ROSTER — a REACT → ENGINE publish channel (2026-09-18), the fourth.
   *  Which networks the stack shows, busiest first, is decided from FETCHED trends data that only
   *  React holds (`rankByLast` over the stored series), and the engine's projector needs exactly
   *  that list to place one plane per id. One-way and single-publisher by construction:
   *  `components/TrendStack.tsx` writes it, `TrendStackSync` reads it through the Engine's bridge,
   *  and nothing writes back — an engine writer would be a feedback loop, re-ranking from the list
   *  it had just set (`components/publishChannelBoundary.test.ts` makes that executable).
   *  ⚠️ BRIDGED BY REFERENCE, like `focusRung`: the publisher passes a FRESH array only when the
   *  list's CONTENT changes, because the Engine's `!==` is the whole change signal. A fresh array
   *  every render would retarget the ease every frame and the stack would never settle; a mutated
   *  array would never reach the Engine at all.
   *  `[]` whenever the stack is not mounted — honest: no planes, nothing to place. */
  trendIds: readonly string[];
  /** THE PLANE IN FRONT (2026-10-08) — what the Metagraph card stands on under All (`cardNetwork`).
   *  Published by the same pass that renders the planes (`TrendStack`, beside `trendIds`), so the
   *  card and the deck cannot disagree; unlike `trendIds` it is FOR React — `trendIds` is the
   *  Engine's one-way channel, which no component may render from (publishChannelBoundary). Null
   *  while the stack is not mounted, which leaves the card its ghost. */
  trendFront: string | null;

  setLive: (live: boolean, lastGoodAt?: number) => void;
  setEngineReady: (v: boolean) => void;
  setSceneReady: (v: boolean) => void;
  setEngineFailed: (v: boolean) => void;
  setNodes: (l0: number, l1: number) => void;
  setLatestSnapshot: (snap: GlobalSnapshot | null) => void;
  setActivity: (activity: Activity | null) => void;
  setMode: (mode: Mode) => void;
  setDocPage: (docPage: "about" | null) => void;
  setLogSeek: (logSeek: { metaId: string | null; fromMs: number; toMs: number; snapshot?: number; tick?: number; label?: string } | null) => void;
  setLogCut: (logCut: { fromMs: number; toMs: number | null } | null) => void;
  setDocStageReady: (ready: boolean) => void;
  setDocClosing: (closing: boolean) => void;
  setFilter: (filter: string) => void;
  setMetaList: (list: MetaInfo[]) => void;
  setInspect: (pick: PickDescriptor | null) => void;
  setSnap: (snap: Extract<PickDescriptor, { kind: "snapshot" }> | null) => void;
  advanceSnap: (snap: Extract<PickDescriptor, { kind: "snapshot" }> | null) => void;
  setMetaSnap: (sel: MetaSnapSel | null) => void;
  setTickNet: (sel: TickNetSel | null) => void;
  setRailNet: (id: string | null) => void;
  noteReaderCommit: () => void;
  /** The follow system's heartbeat advance for the metagraph-snapshot card — non-bumping, like
   *  advanceSnap: a live tick is never a "new selection" (the card recency/collapse order holds). */
  advanceMetaSnap: (sel: MetaSnapSel | null) => void;
  setHoverSnapOrd: (ordinal: number | null) => void;
  setHoverMetaSnap: (key: string | null) => void;
  setHoverFilter: (filter: string | null) => void;
  setHoverNodeId: (id: string | null) => void;
  setHoverCountry: (cc: string | null) => void;
  setHoverCohort: (ids: string[] | null) => void;
  setHoverNoteDay: (dayMs: number | null, chart?: boolean) => void;
  setHoverGroup: (key: string | null) => void;
  setFollowing: (following: boolean) => void;
  setHover: (hover: HoverSubject | null) => void;
  setCountry: (cc: string | null) => void;
  setCohort: (c: CohortSel | null) => void;
  setComposition: (c: CompositionSel | null) => void;
  setLeaderboard: (lb: LeaderboardData | null) => void;
  setSelNodes: (nodes: NodeRow[]) => void;
  setAllNodes: (rows: NodeRow[]) => void;
  setSnapshotExact: (data: SnapshotExact) => void;
  /** Record a FAILED exact read for this ordinal — the acquiring states' give-up signal. */
  setExactMiss: (ordinal: number) => void;
  setPastWindowStatus: (w: AppState["pastWindow"]) => void;
  setBlockWindowStatus: (w: AppState["blockWindowStatus"]) => void;
  /** `key` defaults to the decode's own identity; the bridge passes the REQUESTED key when
   *  the route fell back to another entry (an undecodable row asks with ordinal 0). */
  setMetaSnapDeep: (d: ChannelSnapDeep, key?: string) => void;
  setDeepWanted: (key: string | null) => void;
  setPhoneDock: (dock: "explore" | "details" | "vitals" | null) => void;
  setSection: (section: "scene" | "data") => void;
  setRawReturnMode: (mode: Mode | null, focus?: string | null) => void;
  setRailsHidden: (hidden: boolean) => void;
  setSceneDragging: (dragging: boolean) => void;
  setCameraFlying: (flying: boolean) => void;
  setSceneMoving: (moving: boolean) => void;
  setMotionPhase: (phase: "out" | "in" | null) => void;
  setBriefing: (stop: number | null) => void;
  setBriefingLanding: (landing: boolean) => void;
  setHandover: (on: boolean) => void;
  setGatherBottom: (px: number | null) => void;
  setMotionCause: (cause: MotionCause | null) => void;
  setPhoneSheetPx: (px: number | null) => void;
  /** Publish how many px of the canvas an open rail sheet covers on one side (0 when closed). */
  setSceneCover: (side: "left" | "right" | "explore" | "details" | "vitals", px: number) => void;
  setBoxedCard: (id: string | null) => void;
  setRailCollapse: (id: string, collapsed: boolean | null) => void;
  setNavQuiet: (navQuiet: boolean) => void;
  setRailCollapseMany: (entries: Record<string, boolean | null>) => void;
  /** Ask the Engine to frame this ladder rung (see `focusRung`). One-shot; the Engine reads it
   *  on change and never clears it — the value IS the last request, not a pending queue. */
  requestFocusRung: (level: FocusLevel) => void;
  setTrendCursor: (ms: number | null) => void;
  setTrendMetric: (metric: TrendMetric) => void;
  setLedgerRegister: (r: LedgerRegister) => void;
  setBlockMeasure: (m: BlockMeasure) => void;
  setBlock: (b: BlockSel | null) => void;
  setDataBlock: (b: DataBlockSel | null) => void;
  /** The follow system's heartbeat advance for the Block card (the Blocks register's LIVE, D3) —
   *  non-bumping, like advanceSnap: a block arriving is never a "new selection". */
  advanceBlock: (b: BlockSel | null) => void;
  /** The Data blocks register's heartbeat advance for the Data block card — non-bumping likewise:
   *  the live snapshot's first data block arriving is no reader's pick (2026-11-08). */
  advanceDataBlock: (b: DataBlockSel | null) => void;
  setHoverBlock: (hash: string | null) => void;
  /** Commit the plant's bracket and part together (the executor's `plant` action — rule 2). */
  setPlant: (bracket: BracketId | null, part: PartId | null, side?: PlantSide | null) => void;
  setHoverPlant: (id: PlantId | null, side?: PlantSide | null) => void;
  setHoverDataBlock: (key: string | null) => void;
  setHoverSubmitter: (id: string | null) => void;
  /** Publish the organisation palette (see `submitterPalette`). Pass a fresh array only on a
   *  content change: the Engine's change signal is `!==`. */
  publishSubmitterPalette: (ids: readonly string[]) => void;
  setBlockRead: (key: string, v: HeldBlockRead) => void;
  setBlockReadMiss: (key: string) => void;
  /** Drop every block read and miss outside `keep`. Data-bridge setter. */
  retainBlockReads: (keep: Set<string>) => void;
  setLedgerMeasure: (measure: LedgerMeasure) => void;
  setDataMeasure: (measure: LedgerMeasure) => void;
  setGeoMeasure: (measure: GeoMeasure) => void;
  setHyperMeasure: (measure: HyperMeasure) => void;
  setSupplyMeasure: (measure: SupplyMeasure) => void;
  setTrendScroll: (offset: number) => void;
  setTrendFocus: (id: string | null) => void;
  setTrendRotation: (r: number) => void;
  setTrendScale: (scale: "shared" | "own") => void;
  /** Pick the stack's window. It CLEARS any committed range — a window IS a range statement, the
   *  Trends document's own rule for its zoom pills. */
  setTrendWindow: (window: ZoomId) => void;
  setTrendRange: (range: { fromMs: number; toMs: number } | null) => void;
  /** Publish the ranked roster (see `trendIds`). Pass a fresh array only on a content change. */
  setTrendIds: (ids: readonly string[]) => void;
  setTrendFront: (id: string | null) => void;
  // THEME (light/dark spec §2). Unlike the network (a frozen page parameter), theme is genuine
  // runtime state: the resolved value drives the Engine's colour re-thread and any component
  // that renders theme-conditionally. ONE writer: ThemeController. `theme` boots "dark" (the
  // SSR-safe default); the controller corrects it on mount before the engine constructs.
  themePref: ThemePref;
  theme: Theme;
  setTheme: (pref: ThemePref, resolved: Theme) => void;
}

// Keep the exact-snapshot cache bounded (one small object per ordinal); drop the oldest.
const EXACT_MAX = 120;
const DEEP_MAX = 24;

/** A PLANE FOCUS, AS STATE — one home for what committing it writes (PR review, 2026-10-26): the
 *  focus and, for a subject, its Range card brought up the stack. `setTrendFocus` and the view
 *  switch's arrival both write it, so arriving on a plane and clicking its row cannot drift.
 *  `chosen` is the one difference between them (R70, user 2026-10-29): a click RANKS the plane's
 *  Range card (it is a commit, and the rail opens a commit's own card), the arrival does not — the
 *  entry plane is the view's own doing, and a card nobody chose must not take the resting box from
 *  the AI notes card (`focusSlotId` reads `selStack` as "what was picked"). */
function focusPatch(
  s: { selStack: SelSlot[]; trendRange: { fromMs: number; toMs: number } | null },
  id: string | null,
  chosen = true,
): { trendFocus: string | null; selStack: SelSlot[] } {
  // THE MOMENT KEEPS THE BOX (user, 2026-10-30): a plane focus made from the Moment card's rows
  // ranked the Range card over it and took the box away from the card the reader was using. The
  // Moment is the finer rung and the reader's own commit, so the Range is ranked in BEHIND a Moment
  // that leads the stack, and the box stays where the gesture was made.
  if (id != null && chosen) {
    const ranked = bumpStack(s.selStack, "range", true);
    return { trendFocus: id, selStack: s.selStack[0] === "instant" ? ["instant", ...ranked.filter((x) => x !== "instant")] : ranked };
  }
  // A focus released, or a plane seated unranked, takes its Range rank with it — else the rank a
  // click left behind kept the Range card the box over the note after the release, and on the
  // next visit (review, 2026-10-29). A BRUSHED range is the reader's own and keeps the rank.
  return { trendFocus: id, selStack: s.trendRange != null ? s.selStack : bumpStack(s.selStack, "range", false) };
}

export const useStore = create<AppState>((set) => ({
  live: false,
  lastGoodAt: null,
  engineReady: false,
  sceneReady: false,
  engineFailed: false,
  nodes: { l0: 0, l1: 0 },
  latestSnapshot: null,
  activity: null,
  mode: "geo",
  docPage: null,
  logSeek: null,
  logCut: null,
  docStageReady: true,
  docClosing: false,
  filter: "all",
  metaList: [],
  inspect: null,
  inspectView: null,
  snap: null,
  metaSnap: null,
  tickNet: null,
  railNet: null,
  readerCommits: 0,
  selStack: [],
  hoverSnapOrd: null,
  hoverMetaSnap: null,
  hoverFilter: null,
  hoverNodeId: null,
  hoverCountry: null,
  hoverCohort: null,
  hoverNoteDay: null,
  hoverNoteChart: false,
  hoverGroup: null,
  following: false,
  hover: null,
  country: null,
  cohort: null,
  composition: null,
  leaderboard: null,
  selNodes: [],
  allNodes: [],
  snapshotExact: {},
  exactMiss: {},
  pastWindow: null,
  setPastWindowStatus: (pastWindow) => set({ pastWindow }),
  blockWindowStatus: null,
  setBlockWindowStatus: (blockWindowStatus) => set({ blockWindowStatus }),
  metaSnapDeep: {},
  deepWanted: null,
  phoneDock: null,
  section: "scene",
  rawReturnMode: null,
  rawReturnFocus: null,
  railsHidden: false,
  sceneDragging: false,
  cameraFlying: false,
  sceneMoving: false,
  motionCause: null,
  motionPhase: null,
  briefing: null,
  briefingLanding: false,
  handover: false,
  gatherBottom: null,
  railCollapse: {},
  navQuiet: false,
  focusRung: null,
  trendCursorMs: null,
  trendMetric: "snapshots",
  ledgerMeasure: "fee",
  dataMeasure: "data",
  ledgerRegister: DEFAULT_REGISTER,
  blockMeasure: "amount",
  block: null,
  dataBlock: null,
  hoverBlock: null,
  plantBracket: null,
  plantPart: null,
  plantSide: null,
  hoverPlantSide: null,
  hoverPlant: null,
  hoverDataBlock: null,
  hoverSubmitter: null,
  submitterPalette: [],
  blockReads: {},
  blockReadMiss: {},
  geoMeasure: "nodes",
  hyperMeasure: "nodes",
  supplyMeasure: "share",
  trendScroll: 0,
  trendFocus: null,
  trendRotation: 0,
  trendScale: "shared",
  // 30 days by default (user, 2026-09-29): recent enough to read day by day, long enough to show a
  // trend. The pills reach back to ALL.
  trendWindow: "30d" as ZoomId,
  trendRange: null,
  trendIds: [],
  trendFront: null,
  phoneSheetPx: null,
  sceneCoverL: 0,
  sceneCoverR: 0,
  sceneCoverBExplore: 0,
  sceneCoverBDetails: 0,
  sceneCoverBVitals: 0,
  boxedCard: null,
  themePref: "dark" as ThemePref, // the default (`src/theme/resolve.ts`); the controller adopts the stored choice on mount
  theme: "dark" as Theme,

  setLive: (live, lastGoodAt) => set((s) => ({ live, lastGoodAt: lastGoodAt ?? s.lastGoodAt })),
  setEngineReady: (engineReady) => set({ engineReady }),
  setSceneReady: (sceneReady) => set({ sceneReady }),
  setEngineFailed: (engineFailed) => set({ engineFailed }),
  setNodes: (l0, l1) => set({ nodes: { l0, l1 } }),
  setLatestSnapshot: (latestSnapshot) => set({ latestSnapshot }),
  setActivity: (activity) => set({ activity }),
  // A view switch CLOSES any open doc overlay: the switch is a statement of where you want to
  // be, and the two publish to one address bar (RouteSync derives the path from doc ?? mode).
  // Closing (either route) arms `docClosing` — the doc's exit animation is its OUT phase, and
  // the engine waits on it before entering the destination view.
  // A view switch is a LOUD navigation (the no-pop rule rolls view-scoped content on arrival),
  // so it clears any standing quiet mark from a rail gesture. `trendFocus` clears with it (to the
  // destination's entry plane, below) — it's view-scoped, like the other ladder levels; `trendCursorMs` does NOT (an instant is a
  // universal subject and carries, the way `node` and `network` do in `LEVEL_CARRY`).
  // A view switch stamps its own motion cause (the hint says what it builds).
  // …AND ARRIVES ON THE VIEW'S ENTRY PLANE (2026-10-26, `viewPolicy.entryPlane`): History opens with
  // the DAG's chart brought forward under All — the same focus a click on its row commits, but
  // UNRANKED (`focusPatch`'s `chosen: false`, R70): the arrival is the view's own doing, so the AI
  // notes card keeps the resting box and the Range card stands as an entry under it.
  // The arrival starts at the TOP of the deck (`trendScroll: 0`, beside the rotation's reset —
  // PR review, 2026-10-26): the entry plane joins the stack at its front, and a window paged down
  // on an earlier visit would hold it out of sight. A switch to the view you are ALREADY in (the
  // footer's link, Back from /about) is no arrival: it keeps the deck exactly as it stands.
  setMode: (mode) =>
    set((s) => {
      const nav = { mode, navQuiet: false, docPage: null, docClosing: s.docPage != null || s.docClosing, rawReturnMode: null, motionCause: { kind: "view" as const, from: s.mode, to: mode } };
      if (mode === s.mode) return nav;
      // The block leaves with its view, and its recency rank with it (the way `setBlock(null)` drops
      // it) — the focus patch reads the stack it is handed, so it is handed the stack without it.
      // …and so does the Supply view's plant, which exists in that view alone (LEVEL_CARRY view-scoped).
      const selStack = (["block", "dataBlock", "bracket", "part"] as const).reduce((st, slot) => bumpStack(st, slot, false), s.selStack);
      return { ...nav, block: null, dataBlock: null, hoverBlock: null, hoverDataBlock: null, hoverSubmitter: null, plantBracket: null, plantPart: null, plantSide: null, hoverPlant: null, hoverPlantSide: null, trendRotation: 0, trendScroll: 0, ...focusPatch({ ...s, selStack }, entryFocus(VIEW_POLICIES[mode].entryPlane, s.filter), false) };
    }),
  // Opening a doc also SURFACES THE SCENE POSE: the overlay sits at z-8, under the raw layer's
  // z-9 — a doc opened from the RAW pose rendered beneath the still-interactive table, with the
  // RAW toggle that could exit it hidden by the doc's own control gating (review find,
  // 2026-09-05). The doc covers the SCENE by design, so the pose comes home with it.
  setDocPage: (docPage) =>
    set((s) => ({
      docPage,
      section: docPage != null ? "scene" : s.section,
      docClosing: docPage == null ? s.docPage != null || s.docClosing : false,
    })),
  setDocStageReady: (docStageReady) => set({ docStageReady }),
  setDocClosing: (docClosing) => set({ docClosing }),
  setLogSeek: (logSeek) => set({ logSeek }),
  setLogCut: (logCut) => set({ logCut }),
  // Committing a network IS a user gesture (user, 2026-08-14 — changing the filter or paging
  // the dossier left the snapshot card as the box): it bumps the recency stack like every
  // other selection, so the facts rail focuses the metagraph card. "all" clears the entry.
  setFilter: (filter) => set((s) => ({ filter, selStack: bumpStack(s.selStack, "network", filter !== "all" || !!s.tickNet || !!s.railNet) })),
  setMetaList: (metaList) => set({ metaList }),
  setInspect: (inspect) => set((s) => ({ inspect, inspectView: inspect ? s.mode : null, selStack: bumpStack(s.selStack, "node", !!inspect) })),
  setSnap: (snap) => set((s) => ({ snap, selStack: bumpStack(s.selStack, "snap", !!snap) })),
  // FollowController's heartbeat advance: re-point the followed snapshot WITHOUT bumping the
  // selection recency — a tick is not a user act, and the facts rail's collapse rule reads
  // `selStack` recency (item 8, 2026-08-06). NOT IN THE STACK AT ALL (R70, user 2026-10-29; it
  // used to be appended at the end, "present but unranked"): the stack is what the reader picked,
  // and a live tick nobody picked must not take the resting box from the AI notes card. A pinned
  // tick (`setSnap`) ranks as every commit does; the live one is the rail's "finest present"
  // fallback where no note stands. A tick going away still drops a pin that named it.
  advanceSnap: (snap) =>
    set((s) => ({
      snap,
      // A NEW tick arriving is an ARRIVAL, never part of a quiet gesture — it lifts the
      // navQuiet provenance so the loud default governs the next title freeze (review find,
      // 2026-09-11: this path bypasses applyClickActions, the flag's usual reset, so a stale
      // quiet from a manual expand suppressed every later live-advance roll). Same-ordinal
      // re-points leave the flag alone — a poll is not an arrival.
      navQuiet: snap && s.snap?.data.ordinal !== snap.data.ordinal ? false : s.navQuiet,
      selStack: !snap ? s.selStack.filter((x) => x !== "snap") : s.selStack,
    })),
  // A data block is in exactly one snapshot (the `advanceMetaSnap` rule, 2026-11-08: a pin from the
  // explorer released the snapshot and left its live-seated data block in the store): a snapshot
  // commit, or release, that is not the data block's own drops it, and its rank.
  setMetaSnap: (metaSnap) =>
    set((s) => {
      const keeps = !!(s.dataBlock && metaSnap && metaSnap.metaId === s.dataBlock.snap.metaId && metaSnap.ordinal === s.dataBlock.snap.ordinal);
      const selStack = bumpStack(s.selStack, "metaSnap", !!metaSnap);
      return { metaSnap, dataBlock: keeps ? s.dataBlock : null, selStack: keeps ? selStack : selStack.filter((x) => x !== "dataBlock") };
    }),
  // A NO-OP WRITE IS A NO-OP REFERENCE: the Engine's subscription re-resolves the chamber's lens
  // and the camera on a change, so re-committing the same network in the same tick (a tile under
  // an already-open network) must not hand it a fresh object.
  noteReaderCommit: () => set((s) => ({ readerCommits: s.readerCommits + 1 })),
  setRailNet: (railNet) =>
    // Re-picking the network the view stands on still brings its card forward, as a filter write does.
    set((s) => ({ railNet, selStack: bumpStack(s.selStack, "network", !!railNet || s.filter !== "all") })),
  setTickNet: (tickNet) =>
    set((s) =>
      sameTickNet(s.tickNet, tickNet)
        ? s
        : { tickNet, selStack: bumpStack(s.selStack, "network", !!tickNet || s.filter !== "all") },
    ),
  advanceMetaSnap: (metaSnap) =>
    set((s) => ({
      metaSnap,
      // A data block is in exactly one snapshot: a live advance onto another drops it.
      dataBlock: s.dataBlock && metaSnap && metaSnap.metaId === s.dataBlock.snap.metaId && metaSnap.ordinal === s.dataBlock.snap.ordinal ? s.dataBlock : null,
      // Same arrival rule as advanceSnap above — identity is metaId+ordinal (sameMetaSnap's).
      navQuiet:
        metaSnap && !(s.metaSnap && s.metaSnap.metaId === metaSnap.metaId && s.metaSnap.ordinal === metaSnap.ordinal)
          ? false
          : s.navQuiet,
      // …and the same stack rule (R70): a live advance never enters the stack; a pin
      // (`setMetaSnap`) ranks, and a snapshot going away drops its pin — and its data block's.
      selStack: (!metaSnap ? s.selStack.filter((x) => x !== "metaSnap") : s.selStack).filter(
        (x) => x !== "dataBlock" || !!(s.dataBlock && metaSnap && metaSnap.metaId === s.dataBlock.snap.metaId && metaSnap.ordinal === s.dataBlock.snap.ordinal),
      ),
    })),
  setHoverSnapOrd: (hoverSnapOrd) => set({ hoverSnapOrd }),
  setHoverMetaSnap: (hoverMetaSnap) => set({ hoverMetaSnap }),
  setHoverFilter: (hoverFilter) => set({ hoverFilter }),
  setHoverNodeId: (hoverNodeId) => set({ hoverNodeId }),
  setHoverCountry: (hoverCountry) => set({ hoverCountry }),
  setHoverCohort: (hoverCohort) => set({ hoverCohort }),
  setHoverNoteDay: (hoverNoteDay, chart = false) => set({ hoverNoteDay, hoverNoteChart: chart }),
  setHoverGroup: (hoverGroup) => set({ hoverGroup }),
  setFollowing: (following) => set({ following }),
  setHover: (hover) => set({ hover }),
  setCountry: (country) => set((s) => ({ country, selStack: bumpStack(s.selStack, "country", !!country) })),
  setCohort: (cohort) => set((s) => ({ cohort, selStack: bumpStack(s.selStack, "cohort", !!cohort) })),
  setComposition: (composition) =>
    set((s) => ({ composition, selStack: bumpStack(s.selStack, "composition", !!composition) })),
  setLeaderboard: (leaderboard) => set({ leaderboard }),
  setSelNodes: (selNodes) => set({ selNodes }),
  setAllNodes: (allNodes) => set({ allNodes }),
  setSnapshotExact: (data) =>
    set((s) => {
      if (s.snapshotExact[data.ordinal]) return {}; // immutable per ordinal — keep the first
      const next = { ...s.snapshotExact, [data.ordinal]: data };
      // Bounded, but never past a HELD window's ordinals (review I3, `exactEvictions`).
      for (const k of exactEvictions(Object.keys(next).map(Number), EXACT_MAX, heldOrdinals())) delete next[k];
      // A landed read supersedes any recorded miss for its ordinal — the give-up state must
      // never outlive the data it was giving up on.
      if (s.exactMiss[data.ordinal] == null) return { snapshotExact: next };
      const miss = { ...s.exactMiss };
      delete miss[data.ordinal];
      return { snapshotExact: next, exactMiss: miss };
    }),
  setExactMiss: (ordinal) =>
    set((s) => {
      // Bounded like the data it shadows: keep only the newest EXACT_MAX miss stamps.
      const next = { ...s.exactMiss, [ordinal]: Date.now() };
      const keys = Object.keys(next);
      if (keys.length > EXACT_MAX) {
        for (const k of keys
          .map(Number)
          .sort((a, b) => a - b)
          .slice(0, keys.length - EXACT_MAX)) {
          delete next[k];
        }
      }
      return { exactMiss: next };
    }),
  setMetaSnapDeep: (d, key) => set((s) => {
    key ??= metaSnapDeepKey(d.globalOrdinal, d.metaId, d.ordinal);
    if (s.metaSnapDeep[key]) return {}; // a decoded snapshot is immutable
    const next = { ...s.metaSnapDeep, [key]: d };
    const keys = Object.keys(next);
    if (keys.length > DEEP_MAX) delete next[keys[0]];
    return { metaSnapDeep: next };
  }),
  setDeepWanted: (deepWanted) => set({ deepWanted }),
  // Fully closing the dock also drops the drag-chosen sheet height, so the next open starts at
  // the default; switching halves (a non-null → non-null transition) keeps it.
  // ANY change drops the held height (review, 2026-10-18): the FULL detent is written here, and an
  // exchange from one dock to another must open the other at its own content's fit, not at the
  // previous sheet's full height.
  setPhoneDock: (phoneDock) => set((s) => (s.phoneDock === phoneDock ? { phoneDock } : { phoneDock, phoneSheetPx: null })),
  // Closing the raw layer RETURNS to the view a door left (see `rawReturnMode`): the mode step a
  // door took is undone here, with the same arrival the bar's switch would announce, and the
  // view's own state (a focus, a range) is left as it was — this is a return, not a new visit.
  setSection: (section) =>
    set((s) => {
      const back = section === "scene" ? s.rawReturnMode : null;
      // THE COMMIT MADE IN THE LOG COMES BACK AS THE PLANE IN FRONT (2026-10-09, `focusOnReturn`):
      // one selection, every surface — the snapshot picked in the raw log is the app's commit, and
      // History shows a committed network as its focus. Read BEFORE the mode flips: the Engine's
      // view switch clears the ledger-scoped snapshot and tick-network on the way out.
      const focus = focusOnReturn(s.metaSnap?.metaId ?? s.tickNet?.metaId ?? null, s.rawReturnFocus, (id) => planeOfChain(id, METAGRAPHS, UNLISTED_ID));
      // …AND THE SPAN THE READER SEARCHED IN THE LOG COMES BACK AS THE RANGE (`logCut`, the same
      // rule): snapped exactly as a brush is (`setTrendRange`), an open end closing at now. With no
      // search of the reader's own, the range is left as it was.
      const now = Date.now();
      const range = s.logCut ? snapRange({ fromMs: s.logCut.fromMs, toMs: s.logCut.toMs ?? now }, now) : s.trendRange;
      // Both come back RANKED, as the commits they are (`setFilter`'s and `setTrendRange`'s own
      // bumps): the searched span last, so its Range card is the box. Unranked, the Range card
      // came back folded under the open note (review, 2026-10-29).
      // The plane first, the searched span last, so its Range card is the box.
      const planed = focus != null ? bumpStack(s.selStack, "network", true) : s.selStack;
      const ranked = s.logCut && range ? bumpStack(planed, "range", true) : planed;
      return back != null && back !== s.mode
        ? {
            section,
            mode: back,
            rawReturnMode: null,
            // The plane that was in front comes back with the view, as the card it names.
            trendFocus: focus,
            trendRange: range,
            rawReturnFocus: null,
            selStack: ranked,
            motionCause: { kind: "view", from: s.mode, to: back },
          }
        : { section, rawReturnMode: section === "scene" ? null : s.rawReturnMode };
    }),
  setRawReturnMode: (rawReturnMode, focus = null) => set({ rawReturnMode, rawReturnFocus: focus }),
  setRailsHidden: (railsHidden) => set({ railsHidden }),
  setSceneDragging: (sceneDragging) => set({ sceneDragging }),
  setCameraFlying: (cameraFlying) => set({ cameraFlying }),
  setSceneMoving: (sceneMoving) => set({ sceneMoving }),
  setMotionPhase: (motionPhase) => set({ motionPhase }),
  setBriefing: (briefing) => set(briefing == null ? { briefing, briefingLanding: false } : { briefing }),
  setBriefingLanding: (briefingLanding) => set({ briefingLanding }),
  setHandover: (handover) => set({ handover }),
  setGatherBottom: (gatherBottom) => set({ gatherBottom }),
  setMotionCause: (motionCause) => set({ motionCause }),
  setNavQuiet: (navQuiet) => set({ navQuiet }),
  setRailCollapse: (id, collapsed) =>
    set((s) => {
      const railCollapse = { ...s.railCollapse };
      if (collapsed === null) delete railCollapse[id];
      else railCollapse[id] = collapsed;
      return { railCollapse };
    }),
  // The batch form of setRailCollapse, same null-returns-a-slot-to-auto semantics — so
  // "collapse all" / "expand all" / the clear-all reset are each ONE store write.
  setRailCollapseMany: (entries) =>
    set((s) => {
      const railCollapse = { ...s.railCollapse };
      for (const [id, collapsed] of Object.entries(entries)) {
        if (collapsed === null) delete railCollapse[id];
        else railCollapse[id] = collapsed;
      }
      return { railCollapse };
    }),
  setPhoneSheetPx: (phoneSheetPx) => set({ phoneSheetPx }),
  // Guarded so a re-measure reporting the same width is a no-op — this fires on every sheet
  // open/close and the Engine reads it per frame.
  setSceneCover: (side, px) =>
    set((s) => {
      const key =
        side === "left" ? "sceneCoverL"
        : side === "right" ? "sceneCoverR"
        : side === "explore" ? "sceneCoverBExplore"
        : side === "details" ? "sceneCoverBDetails"
        : "sceneCoverBVitals";
      return s[key] === px ? s : { [key]: px };
    }),
  setBoxedCard: (boxedCard) => set({ boxedCard }),
  // A fresh object every call — the request is the EVENT, so re-opening the same rung must reach
  // the Engine's reference-compare bridge again.
  // A rail card's framing is a camera flight with no click-table action behind it, so the
  // request stamps its own motion cause — the hint would otherwise show the previous gesture's.
  requestFocusRung: (level) => set({ focusRung: { level }, motionCause: { kind: "rung", level } }),
  // THE CURSOR IS A COMMITTED SUBJECT OF ITS VIEW (2026-09-19), so it takes a place in the
  // recency stack like every other card slot: the facts rail's collapse rule reads `selStack` to
  // decide which present card is the ACTIVE one, and without a rung here the cursor card would
  // rest as an entry under a dossier committed minutes earlier — a click on the timeline that
  // populates a card nobody can see. It is NOT a selection rung (no camera pose, no deselect
  // step, and `setTrendCursor` deliberately stays outside the pickActions table — clearing it is
  // the card's × and nothing cascades), and a SCRUB bumps at most once per bucket, because the
  // timeline is its one writer and quantises there.
  // `navQuiet: false` for the same reason every ordinary commit clears it: an instant ARRIVING is
  // exactly the moment the card's title roll and edge pulse exist to announce, and a stale quiet
  // mark left by an earlier manual expand would swallow the first one.
  setTrendCursor: (ms) =>
    set((s) => ({ trendCursorMs: ms, navQuiet: false, selStack: bumpStack(s.selStack, "instant", ms != null) })),
  // The settings that MOVE the scene stamp their cause (the hint reads it while the stack eases).
  setTrendMetric: (metric) => set({ trendMetric: metric, motionCause: { kind: "measure", id: metric } }),
  setLedgerMeasure: (measure) => set({ ledgerMeasure: measure }),
  setDataMeasure: (dataMeasure) => set({ dataMeasure }),
  // A REGISTER IS ENTERED ON ITS NOTE, AND THE NOTE FOLDS ONTO ITS SEAT (user, 2026-11-08 and
  // 2026-11-09 — `REGISTER_SEAT`): a tick ranked in another register (a pin, a row click) loses its
  // rank here, so the card under the note is the register's own subject, not a Global snapshot card
  // carried in; the pin itself stays. The switch is an ENTRY (Inspector's, like a view's).
  setLedgerRegister: (ledgerRegister) =>
    set((s) => ({
      ledgerRegister,
      motionCause: { kind: "register", id: ledgerRegister },
      selStack: bumpStack(s.selStack, "snap", false),
    })),
  setBlockMeasure: (blockMeasure) => set({ blockMeasure }),
  // A block is a committed subject like the tile: it ranks in the recency stack, so its card is the
  // box once committed (`focusSlotId`).
  setBlock: (block) => set((s) => ({ block, selStack: bumpStack(s.selStack, "block", !!block) })),
  // A data block ranks like the block: its card is the box once committed.
  setDataBlock: (dataBlock) => set((s) => ({ dataBlock, selStack: bumpStack(s.selStack, "dataBlock", !!dataBlock) })),
  // LIVE IN THE BLOCKS REGISTER FOLLOWS THE NEWEST BLOCK (D3, user 2026-11-07: "live mode should be
  // applied to the block and not the snapshot"). `followLatest`'s heartbeat write, advanceSnap's
  // twin: the arrival rule (a NEW block lifts a stale quiet gesture, a re-point does not) and the
  // stack rule (a live block never enters it; a block going away drops a pin that named it).
  advanceBlock: (block) =>
    set((s) => ({
      block,
      navQuiet: block && !(s.block && s.block.chain === block.chain && s.block.hash === block.hash) ? false : s.navQuiet,
      selStack: !block ? s.selStack.filter((x) => x !== "block") : s.selStack,
    })),
  advanceDataBlock: (dataBlock) =>
    set((s) => ({
      dataBlock,
      navQuiet: dataBlock && !(s.dataBlock && sameDataBlockSel(s.dataBlock, dataBlock)) ? false : s.navQuiet,
      selStack: !dataBlock ? s.selStack.filter((x) => x !== "dataBlock") : s.selStack,
    })),
  setHoverBlock: (hoverBlock) => set({ hoverBlock }),
  // The plant's two rungs in one write: the finest committed one ranks (its card is the box), a part
  // released drops its slot, and a release drops both.
  setPlant: (plantBracket, plantPart, side = null) =>
    set((s) => ({
      plantBracket,
      plantPart,
      // A deck side stands on the deck alone; the staked half on any holder subject.
      plantSide: plantBracket == null ? null : isHolderSide(side) ? (plantBracket === "deck" ? null : side) : plantBracket === "deck" && plantPart == null ? side : null,
      selStack: plantPart
        ? bumpStack(s.selStack, "part", true)
        : bumpStack(bumpStack(s.selStack, "part", false), "bracket", plantBracket != null),
    })),
  setHoverPlant: (hoverPlant, side = null) => set({ hoverPlant, hoverPlantSide: hoverPlant == null || side == null ? null : isHolderSide(side) !== (hoverPlant === "deck") ? side : null }),
  setHoverDataBlock: (hoverDataBlock) => set({ hoverDataBlock }),
  setHoverSubmitter: (hoverSubmitter) => set({ hoverSubmitter }),
  publishSubmitterPalette: (submitterPalette) => set({ submitterPalette }),
  setBlockRead: (key, v) =>
    set((s) => {
      if (s.blockReadMiss[key] == null) return { blockReads: { ...s.blockReads, [key]: v } };
      const miss = { ...s.blockReadMiss };
      delete miss[key];
      return { blockReads: { ...s.blockReads, [key]: v }, blockReadMiss: miss };
    }),
  setBlockReadMiss: (key) => set((s) => ({ blockReadMiss: { ...s.blockReadMiss, [key]: true } })),
  retainBlockReads: (keep) =>
    set((s) => {
      const reads = Object.keys(s.blockReads).filter((k) => !keep.has(k));
      const miss = Object.keys(s.blockReadMiss).filter((k) => !keep.has(k));
      if (!reads.length && !miss.length) return {};
      const blockReads = { ...s.blockReads };
      const blockReadMiss = { ...s.blockReadMiss };
      for (const k of reads) delete blockReads[k];
      for (const k of miss) delete blockReadMiss[k];
      return { blockReads, blockReadMiss };
    }),
  setGeoMeasure: (measure) => set({ geoMeasure: measure }),
  setHyperMeasure: (measure) => set({ hyperMeasure: measure }),
  setSupplyMeasure: (measure) => set({ supplyMeasure: measure }),
  setTrendScroll: (offset) => set({ trendScroll: offset, motionCause: { kind: "page" } }),
  // A plane focus OPENS THE RANGE CARD (user, 2026-10-25: a row click "focuses on the metagraph
  // card, makes sense but in this situation the range is more interesting"). The rule is the one
  // every commit follows — a selection opens its own card — and the focused plane's own card is
  // the Range: a plane IS its network's chart over the span on screen, which is exactly what the
  // Range card states (its lead names the network the deck stands on, `trendStack.cardNetwork`).
  // The Metagraph card still names that network — it stands above the Range as its parent, an
  // entry one click away — so nothing is lost and no view compare is added: this setter is
  // History's own. From 2026-10-07 until then the focus bumped the network slot instead. A
  // release drops the Range rank unless a brushed range holds it (`focusPatch`); the filter's own
  // rank, the dossier's, is untouched either way.
  setTrendFocus: (id) => set((s) => focusPatch(s, id)),
  setTrendRotation: (r) => set({ trendRotation: r, motionCause: { kind: "page" } }),
  setTrendScale: (scale) => set({ trendScale: scale }),
  // A window and a range are the SAME statement about what is on screen, so picking one retires
  // the other (the document's zoom pills do exactly this).
  // The RANGE is History's other committed subject (2026-10-07 — the Range card, the Moment's
  // parent), so it takes a place in the recency stack exactly as the cursor does; a window pick
  // retires the range and so drops it.
  setTrendWindow: (trendWindow) =>
    set((s) => ({ trendWindow, trendRange: null, selStack: bumpStack(s.selStack, "range", false), motionCause: { kind: "window", id: trendWindow } })),
  // A range of two days or more is WHOLE UTC DAYS (`snapRange`): it is labelled by its days.
  setTrendRange: (range) =>
    set((s) => {
      const trendRange = range ? snapRange(range, Date.now()) : null;
      return { trendRange, selStack: bumpStack(s.selStack, "range", trendRange != null), motionCause: { kind: "range", span: trendRange } };
    }),
  // Stored BY REFERENCE — the array the publisher hands in is the one the Engine compares with
  // `!==`. No copy, no sort, no normalising: any of those would mint a fresh reference per call
  // and turn a no-op publish into a retarget (see the channel note on `trendIds`).
  // ONE set, so the Engine never sees the new order under the old window: a focus the reader had
  // in front is kept on screen through a re-rank (`scrollToKeep`), and two writes would release the
  // camera's lean and re-apply it in the same tick.
  setTrendIds: (trendIds) => set((s) => ({ trendIds, trendScroll: scrollToKeep(s.trendIds, trendIds, s.trendFocus, s.trendScroll) })),
  setTrendFront: (trendFront) => set((s) => (s.trendFront === trendFront ? s : { trendFront })),
  setTheme: (pref, resolved) => set({ themePref: pref, theme: resolved }),
}));

// A DEV HANDLE on the store (2026-10-24), the `__dagPerf` idiom: headless verification drives the
// real UI and needs to read what a gesture wrote (a hover channel, the committed filter) without
// reaching into React internals. Never in a production bundle.
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __dagStore?: unknown }).__dagStore = useStore;
}
