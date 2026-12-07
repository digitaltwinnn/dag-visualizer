import {
  Orbit,
  Globe,
  Layers,
  HardDrive,
  Hexagon,
  ArrowLeftRight,
  HeartPulse,
  CircleDashed,
  Info,
  Compass,
  Box,
  Boxes,
  MapPin,
  Server,
  Component,
  Database,
  Blocks,
  Coins,
  Percent,
  CircleHelp,
  Shapes,
  ChartSpline,
  Gauge,
  CalendarRange,
  Crosshair,
  Sparkles,
  ChevronsUp,
  ChevronUp,
  ChevronsDown,
  ChevronDown,
  Play,
  Square,
  Pause,
  Hourglass,
  Network,
  Clock,
  Users,
  Gem,
  type LucideIcon,
  Minus,
  Plus,
} from "lucide-react";
import type { NotableKind, NoteChangeKind } from "@/src/data/noteTypes";
import type { Mode } from "@/src/store/store";
import type { PickDescriptor } from "@/src/data/types";
import { bracketOf, isBracketId, type PlantId } from "@/src/engine/domain/plantLayout";
import type { TrendMetric } from "@/src/store/store";
import type { HyperMeasure } from "@/src/data/hyperMeasure";
import type { SupplyMeasure } from "@/src/data/supplyMeasure";
import type { GeoMeasure } from "@/src/data/geoMeasure";
import type { LedgerMeasure } from "@/src/data/ledgerMeasure";
import type { BlockMeasure } from "@/src/data/blockMeasure";
import type { LedgerRegister } from "@/src/store/mode";

// ONE source of truth for the interface's VOCABULARY glyphs — each view kind → its lucide icon.
// Consumed by the top-bar view switch (TopBar), the card-head kind marks (inspector/cards.tsx),
// and the tablet/phone dock icon trays (ExploreRail/Inspector → RailDock). All three surfaces
// MUST read this so a view's mark is identical wherever it appears. Monochrome by default —
// lucide inherits `currentColor`, so the accent/identity tinting rides on the parent's text
// colour.
export const VIEW_ICONS: Record<Mode, LucideIcon> = {
  hyper: Orbit,
  geo: Globe,
  ledger: Layers,
  // The measured-history view: a spline through data points. ONE MARK FOR ONE DESTINATION
  // (2026-09-18) — the Trends doc page's own ChartLine retired with the page, so every surface
  // that offers the measured history (the bar's view switch, the footer) wears this.
  trend: ChartSpline,
  // The supply view: a gauge reading how much there is (the spec's default mark, final in Phase 2).
  supply: Gauge,
  // The one consolidated placeholder view: a dashed circle — not yet formed, the same dashed
  // grammar the Blueprint wireframes speak. The coming features' own marks (Radar,
  // ArrowLeftRight, HandCoins) moved into the Blueprint gallery that previews them.
  soon: CircleDashed,
};

// The view explainer's mark (user-confirmed): it is not a view SUBJECT, so it gets a dedicated
// icon rather than borrowing a view's. Info (not BookOpen — at 14px the open book reads as noise;
// the circled i is the universal "about" mark and stays crisp). Used by the command bar's ABOUT
// button and the About row it opens (the left-rail About card it first marked retired 2026-09-28).
export const ABOUT_ICON: LucideIcon = Info;

// The left-rail TOOL cards' ONE mark (GeoExplore, LedgerPanel — user decision: the SAME standard
// icon in every view; an earlier per-view icon split read as neither exploring nor
// learning). Compass (user's pick, 2026-09-28 — "not sure I like the telescope"; the candidates
// were Compass, Binoculars, ScanSearch and Waypoints): the plain "explore" glyph, calm at 14px,
// and it reads as WAYFINDING, which is what a breakdown path is. The Telescope it replaces was
// an instrument that said investigate. A tool card isn't itself a view subject (unlike the
// detail cards' Globe/Box/Orbit marks), so it doesn't reuse a view icon. Used in the card head,
// the dock icon trays (railCards.ts), and the phone dock's Explore half — head, tray, and dock
// must agree.
export const EXPLORE_ICON: LucideIcon = Compass;

// A SNAPSHOT's mark (the snapshot detail card + dock tray): a snapshot renders as a solid BLOCK
// in the settlement chamber, so it wears the cube — deliberately distinct from VIEW_ICONS.ledger
// (the whole stacked view) and LAYER_ICON (one stratum), which previously made the snapshot and
// layer cards near-identical at a glance (user feedback).
export const SNAPSHOT_ICON: LucideIcon = Box;


// A metagraph SNAPSHOT's mark (spec 2026-08-04 — a tile on the ledger's upper floor, its own card
// slot): a metagraph snapshot is one of the many sealed states a single global tick carries, so it
// wears the plural cube — distinct from SNAPSHOT_ICON (the ONE global block it anchors into).
export const METASNAP_ICON: LucideIcon = Boxes;

// A BLOCK's mark (the Blocks register's card, ghost and dock tray, 2026-11-05): the same glyph the
// History view's Blocks measure wears — one subject, one mark. Not the cubes: Box is the global
// snapshot's, Boxes the metagraph snapshot's, and both stand in the same rail.
export const BLOCK_ICON: LucideIcon = Blocks;

/** THE SUPPLY VIEW'S CARDS (2026-12-02; marks 2026-12-07): the Supply card, titled by the $DAG in the
 *  ledger, wears the coins — the $DAG amount's own mark (the explorer's "$DAG" measure); Issued and
 *  removed and its lines the gauge, a rate (user: "Inflation says something about a rate, what about the
 *  icon used by supply already? Supply mentions $DAG so maybe something related to currency there"); a
 *  HOLDER — a group, Locked or one of Team's containers, liquid or staked — the gem (user: "for holders,
 *  use a diamond icon"). */
export const SUPPLY_ICON: LucideIcon = Coins;
export const HOLDER_ICON: LucideIcon = Gem;
export const INFLATION_ICON: LucideIcon = Gauge;
/** A plant subject's mark — the card it opens, wherever it is shown (the card head, the hover card). */
export function iconForPlant(id: PlantId): LucideIcon {
  return id === "deck" || (!isBracketId(id) && bracketOf(id) === "deck") ? INFLATION_ICON : HOLDER_ICON;
}

/** THE SNAPSHOTS VIEW'S THREE REGISTERS, one mark each (the register switch on the scene): Metagraph
 *  snapshots wears the metagraph snapshot's cubes, Transaction blocks the block's mark, Data blocks the
 *  database (D6, 2026-11-07 — the metagraph kind "data" already wears `Blocks`, the transaction
 *  block's own glyph, so the two halves would read alike; `Database` is the app's mark for what a
 *  chain stores). Typed on the register vocabulary, so a new register without a glyph is a compile
 *  error here. */
export const REGISTER_ICONS: Readonly<Record<LedgerRegister, LucideIcon>> = {
  // The metagraph snapshot's own cubes (user, 2026-11-19: "cubes everywhere") — the card, its rail
  // entry and the register wear one mark; the stacked layers stay the Snapshots VIEW's.
  snapshots: METASNAP_ICON,
  blocks: BLOCK_ICON,
  data: Database,
};

// THE COMMITTED INSTANT's mark (History's cursor card, 2026-09-19): the crosshair — one moment
// marked across every plane at once, which is exactly what the timeline's cursor draws. Named
// like ABOUT_ICON/EXPLORE_ICON: a dedicated non-view mark gets a constant here. Deliberately not
// the view's own ChartSpline (that is the whole measured history) and not a clock (the subject is
// a place in the data, not a time of day).
export const INSTANT_ICON: LucideIcon = Crosshair;

// THE BRUSHED RANGE's mark (History's Range card, 2026-10-07): a span of dates — the Moment's
// parent, so a calendar span beside the crosshair's single point.
export const RANGE_ICON: LucideIcon = CalendarRange;

// THE DATA SUBMITTERS card's mark (History, 2026-11-27): the people behind a network's data — its
// organisations, or its devices, counted.
export const SUBMITTERS_ICON: LucideIcon = Users;

// THE AI NOTES card's mark (2026-10-27): the sparkles, the common sign for written-by-a-model, so
// the card says what kind of text it holds before a word of it is read — and never mistakes itself
// for a measured reading. Card head and dock tray (railCards.ts) wear the same glyph.
export const AI_NOTES_ICON: LucideIcon = Sparkles;

// The NODE's mark — card head, ghost, callout, dock tray, and the explorers' Nodes measure tile:
// the honeycomb's HEXAGON, the cell the Geography view stacks a node as. It was the Globe (the
// Geography VIEW's own mark) until 2026-10-24 (user: the node card "is actually showing a sphere
// now which is incorrect … use the same" as the explorer control) — a view mark says WHERE the
// subject lives, a hexagon says WHAT it is, and one node must wear one glyph everywhere.
export const NODE_ICON: LucideIcon = Hexagon;

// The COUNTRY drill's mark (the geo focus ladder's country rung — card head, ghost, dock tray):
// a place pin — distinct from VIEW_ICONS.geo (the whole globe) and the node's hexagon (NODE_ICON).
export const COUNTRY_ICON: LucideIcon = MapPin;

// The PROVIDER (internal id: cohort — city × hosting-provider rung) mark: a server rack, reading
// as "hosting infrastructure" — distinct from the country pin and the node's hexagon (NODE_ICON).
export const PROVIDER_ICON: LucideIcon = Server;

// The COMPOSITION group's mark (hyper's make-up rung — the machines in a network that run the
// same set of layers). Component: a shape assembled from smaller ones, reading as "made up of" —
// distinct from LAYER_ICON (one stratum of the ledger stack), which it would otherwise be
// confused with, since both talk about layers.
export const COMPOSITION_ICON: LucideIcon = Component;

// The ONE size every card-head/title KIND MARK renders at — About's Info, the tool cards'
// Compass, the node card's hexagon, the snapshot card's Box (CardHead's panel `icon` + the inspector
// titles in inspector/cards.tsx). 16px (`size-4`): the old 14px read timid next to the 15px
// text-title headline (user follow-up on Task 23). Single-sourced here so the heads can't drift;
// the dock TRAYS and the top-bar view switch deliberately keep their own sizes (this constant is
// only the head/title mark).
export const KIND_MARK_CLASS = "flex-none size-4";

/** A METAGRAPH TYPE's mark (the vitals band's metagraphs card, 2026-08-30): what the network
 *  anchors — data rides in DATA BLOCKS (the same Blocks the raw pane's data lane wears — one
 *  vocabulary for one concept), currency is the coin (Coins, distinct from the staking view's
 *  HandCoins), an UNKNOWN type (a 0-node network whose roles can't be read) the circled ?, and
 *  the unlisted MIXED SET the mixed shapes. A "data + currency" network deliberately has NO
 *  third metaphor — it wears the data+currency PAIR side by side, which is what it is. */
export const METATYPE_ICONS: Record<"data" | "currency" | "unknown" | "mixed", LucideIcon> = {
  data: Blocks,
  currency: Coins,
  unknown: CircleHelp,
  mixed: Shapes,
};

// The inspector card KINDS map onto one glyph set shared with the dock icon trays: the metagraph
// dossier is the Hypergraph subject (Orbit), a node is the honeycomb's cell (NODE_ICON), a snapshot
// is the BLOCK (SNAPSHOT_ICON), a layer is one stratum (LAYER_ICON).
export function iconForPick(
  // Not a plant pick: a bracket and a part wear different marks, so theirs is `iconForPlant(id)`.
  kind: Exclude<PickDescriptor["kind"], "plant"> | "l0" | "l1" | "metanode" | "country" | "cohort" | "composition",
): LucideIcon {
  switch (kind) {
    case "snapshot":
      return SNAPSHOT_ICON; // the block, not the whole-stack view mark (see its constant above)
    case "metaSnap":
      return METASNAP_ICON; // a metagraph snapshot tile (see its constant above)
    case "block":
      return BLOCK_ICON; // a block of the block DAG (the Blocks register, see its constant above)
    case "country":
      return COUNTRY_ICON; // the geo drill rung (see its constant above)
    case "cohort":
      return PROVIDER_ICON; // the geo city×provider rung (see its constant above); user copy "provider"
    case "composition":
      return COMPOSITION_ICON; // hyper's make-up rung (see its constant above)

    case "geoLive":
    case "l0":
    case "l1":
    case "metanode":
      return NODE_ICON; // the hexagon, the same mark the explorers' Nodes tile wears
    case "meta":
    default:
      return VIEW_ICONS.hyper;
  }
}

/** EVERY EXPLORER'S MEASURES, ONE MARK EACH (user, 2026-10-23: the measure dropdown "doesn't
 *  actually clearly say to the user there is a lot of different data here to visualize" — the
 *  measures are TILES on every explorer card now, design B of the explorer-sections mock, so each
 *  needs a glyph the reader can tell apart at 14px). Keyed by the measure ids the four measure
 *  modules declare (`src/data/{hyper,geo,ledger}Measure.ts`, `trendSeries`). Reused where the app
 *  already has the mark: the snapshots anchored the Snapshots view's anchor boxes, the global
 *  snapshots its layers (the global ledger's strata), blocks the data lane's blocks,
 *  fees the currency coin, a layer count the ledger stack's one stratum, metagraphs the
 *  Hypergraph subject's orbit, providers the provider card's server, anchors the metagraph
 *  snapshot's boxes. Data and size (bytes) are the drive, not the state lane's database; nodes
 *  the honeycomb's hexagon — the geo view stacks them as cells — never the provider's server (a
 *  node is not its host). Cadence (`continuity`) is a heartbeat: the chain's rhythm. */
export type MeasureId = TrendMetric | HyperMeasure | GeoMeasure | LedgerMeasure | BlockMeasure | SupplyMeasure;
/** Typed on the four measure vocabularies (review, 2026-10-24), so a new measure id without a glyph
 *  is a compile error here — the tune-schema idiom — while `measureIcon` keeps the lookup by the
 *  option's string id lenient for the tiles. */
export const MEASURE_ICONS: Readonly<Record<MeasureId, LucideIcon>> = {
  // History (`TrendMetric`)
  // The metagraph snapshots ANCHORED — the Snapshots view's own `anchors` boxes; the GLOBAL
  // snapshots are that view's strata, the global ledger's layers.
  snapshots: Boxes,
  globals: Layers,
  blocks: Blocks,
  // A move from one address to another (2026-11-04).
  transfers: ArrowLeftRight,
  fees: Coins,
  kb: HardDrive,
  nodes: NODE_ICON,
  // A HEARTBEAT (user, 2026-10-26): cadence is the chain's rhythm — the timer read as a duration.
  continuity: HeartPulse,
  // Hypergraph (`HyperMeasure`): nodes above, then the three layers
  l0: Layers,
  cl1: Layers,
  dl1: Layers,
  // Geography (`GeoMeasure`): nodes above, then
  metagraphs: Orbit,
  providers: Server,
  // Snapshots (`LedgerMeasure`): metagraphs above, then
  fee: Coins,
  anchors: Boxes,
  size: HardDrive,
  // The Data blocks register's lead measure (D6): its register's own mark, what a chain stores.
  data: Database,
  // The Blocks register (`BlockMeasure`): fees above, then the amount a block moved — a move from
  // one address to another, the transfers' own mark.
  amount: ArrowLeftRight,
  // Supply (`SupplyMeasure`): a holder's share of the supply, or the same holding as an amount.
  share: Percent,
  dag: Coins,
};

/** A measure option's glyph by its id — undefined for an id no vocabulary declares. */
export const measureIcon = (id: string): LucideIcon | undefined => (MEASURE_ICONS as Readonly<Record<string, LucideIcon | undefined>>)[id];

/** A NOTABLE DAY'S KIND, as a mark (the AI notes card's day rows, design B 2026-10-30: "date and
 *  kind lead"). The thresholded events are the doubled chevrons (a spike, a dip), the range's own
 *  extremes the single ones (its busiest, quietest day); a first day is the play mark, a last day
 *  the stop square, a pause the pause bars; the longest gap an hourglass, the day the most
 *  networks anchored the network mark. Monochrome via currentColor, tinted the day's network hue. */
export const NOTE_KIND_ICONS: Record<NotableKind | NoteChangeKind, LucideIcon> = {
  high: ChevronsUp,
  peak: ChevronUp,
  low: ChevronsDown,
  trough: ChevronDown,
  first: Play,
  last: Square,
  pause: Pause,
  longest: Hourglass,
  broadest: Network,
  // The notable changes' rows speak the same language: what arrives or starts is the play, what
  // leaves or stops the square, a pace the double chevrons.
  gained: Plus,
  lost: Minus,
  new: Play,
  gone: Square,
  active: Play,
  quiet: Pause,
  faster: ChevronsUp,
  slower: ChevronsDown,
};

/** THE BUCKET'S WIDTH (the Moment card's chip, user 2026-10-30: "'5-min' with an icon, shorter"):
 *  a clock face, the width of one reading in time. The crosshair beside it is the instant. */
export const BUCKET_ICON: LucideIcon = Clock;
