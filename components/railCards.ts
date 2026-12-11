import type { LucideIcon } from "lucide-react";
import { ledgerCardNetwork } from "@/src/engine/domain/tickNet";
import { pickNetId, blockInPlace } from "@/src/engine/domain/pickActions";
import { cardNetwork } from "@/src/engine/domain/trendStack";
import type { TickNetSel } from "@/src/data/types";
import { AI_NOTES_ICON, BLOCK_ICON, EXPLORE_ICON, HOLDER_ICON, INFLATION_ICON, INSTANT_ICON, RANGE_ICON, SUBMITTERS_ICON, SUPPLY_ICON, iconForPick } from "@/components/icons";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import type { Mode } from "@/src/store/store";
import { VIEW_POLICIES, drawsDataBlocks, readsBlockWindow, registerOf } from "@/src/engine/domain/viewPolicy";
import type { BlockSel, DataBlockSel, MetaSnapSel, PickDescriptor } from "@/src/data/types";
import { REGISTER_ICONS } from "@/components/icons";
import type { LedgerRegister } from "@/src/store/mode";
import { REGISTER_REST, REGISTER_SEAT } from "@/src/store/mode";
// LADDERS is plain DATA (the domain focus-ladder rung tables) — importing it keeps this module
// data-only; CohortSel rides along type-only (the store mirrors the same import).
import { type FocusLevel, type CohortSel, type CompositionSel } from "@/src/engine/domain/focusLadder";
import { holderOf, type BracketId, type PartId } from "@/src/engine/domain/plantLayout";
// The ONE "is this Mode one of the 3D views" predicate, from the module that owns the type it
// narrows to (convention 8). It is pure arithmetic over a string, so it keeps this module
// data-only exactly as LADDERS does — and hand-rolling it here is the deny-list growth convention
// 7 warns about: both copies below had already grown a fourth disjunct for History, in two edits.
import { is3D } from "@/src/engine/domain/viewTransition";

// ─────────────────────────────────────────────────────────────────────────────────────────────
// The RAIL MANIFEST — ONE source of truth for "which cards does each rail host, in what order".
//
// Before this, the dock icon TRAYS (RailDock, via ExploreRail/Inspector) reconstructed the hosted
// card set with their OWN mode-conditionals — a parallel guess at what the rails actually render,
// which drifted (e.g. the Details tray always drew the Context icon even at the "all" filter where
// no Context card renders). Now the rails render FROM this manifest AND the trays derive their
// icons from it, so the two can never disagree.
//
// Each descriptor is presentation-agnostic (`{ id, kind, icon, subjectKey, present }`): the icon is
// the shared VIEW_ICONS / ABOUT / kind glyph; `subjectKey` is the SAME key that drives that card's
// EdgePulse/roll (the thing that changes when the card "updates"), so the tray's update-highlight
// can key off it per descriptor; `present` mirrors exactly whether that card renders right now.
// Hue + active-flag stay with the tray builders (per-rail presentation), not here.
// ─────────────────────────────────────────────────────────────────────────────────────────────

export type RailCardKind = "tool" | "context" | "range" | "submitters" | "instant" | "metaSnap" | "block" | "dataBlock" | "country" | "cohort" | "composition" | "node" | "snap" | "notes" | "supply" | "deck" | "bracket";

// ── The rail LADDER lane (Inspector's descent spine, variant-A redesign 2026-07-19) ──────────
// Which facts-rail slot stands for each FOCUS-LADDER rung. The lane's ORDER lives in
// `DISPLAY_LANE` below; this table is the rung↔slot mapping both directions read.
//
// ⚠️ The lane used to be DERIVED from `focusLadder.LADDERS` through this table, which is what kept
// the spine from disagreeing with the camera walk. It is a table now (see DISPLAY_LANE), so that
// agreement is ASSERTED instead — `railLadderBoundary.test.ts` requires every rung's slot to be in
// its view's lane, and the lane restricted to rung slots to run in the reverse of the rung order.
// A new rung therefore fails a test rather than silently missing the spine.
const LADDER_SLOT: Partial<Record<FocusLevel, string>> = {
  network: "context",
  country: "country",
  cohort: "cohort",
  composition: "composition",
  node: "node",
  bracket: "bracket",
};
// The inverse read of the table above: which ladder RUNG does this slot stand for (null = the slot
// is not a rung — the ledger's two snapshot slots, About, the tool card). The camera's "frame the
// boxed rung" request goes through this, so a slot can only ask for a pose that a real rung — and
// therefore a real resolver — already defines. One table, both directions.
export function ladderLevelOfSlot(id: string): FocusLevel | null {
  for (const [level, slot] of Object.entries(LADDER_SLOT)) {
    if (slot === id) return level as FocusLevel;
  }
  return WHOLE_SLOT[id] ?? null;
}
/** THE CARDS THAT STAND FOR THE WHOLE VIEW and frame its resting rung when boxed (user, 2026-12-07:
 *  "camera movement should follow the card rung"): the Supply lane's Supply card and Issued and removed
 *  are the plant read whole, so boxing either over a holder's card takes the camera back to the plant,
 *  and boxing Holders again frames the holder. Not rungs of their own: no deselect step, no ghost. */
const WHOLE_SLOT: Readonly<Record<string, FocusLevel>> = { supply: "all", deck: "all" };

/** The FACTS-RAIL DISPLAY LANE per view, coarsest→finest, top-down.
 *
 *  ⚠️ A TABLE, NOT A DERIVATION (2026-09-15). This was computed from `LADDERS` — reversed, mapped
 *  through `LADDER_SLOT` — and then patched for the ledger with two `indexOf` splices. The
 *  derivation looked like it was keeping the lane honest, and for hyper and geo it was; for the
 *  ledger it bought nothing, because BOTH entries it produced were repositioned by the splices.
 *  What it actually cost was legibility: the lane's reasoning — which card leads this view and why
 *  — lived in a comment attached to a mutation instead of in something you can read as data, next
 *  to the rung table it answers to.
 *
 *  The contract the derivation used to enforce for free is now ASSERTED instead, in
 *  `railLadderBoundary.test.ts`: every committable rung's slot appears in its view's lane, and the
 *  lane restricted to rung slots runs in the reverse of the rung order. A lane that drifts from the
 *  camera walk fails there rather than in a screenshot.
 *
 *  Members with no rung are card slots only (the ledger's two snapshot slots) — display hierarchy,
 *  no camera pose, no deselect step. `ladderLevelOfSlot` is the inverse read and stays the one
 *  place a slot can name a rung. */
// ⚠️ THE AI NOTES CARD TOPS EVERY NOTE VIEW'S LANE (user, 2026-10-27, R57: "a top card, part of
// the stack. Not as a so-called subject card, so if there is a true subject card … by default that
// will have the focus still, with the AI card header subtly sitting on top as per current stack
// design"). A lane slot with no rung — the snapshot slots' precedent — so it joins the slab and the
// thread like any card, takes the focus while no CHOSEN subject card stands (`focusSlotId`, R70: a
// card the view seated by itself is not a choice), and otherwise rests as the pile's top entry. It
// has no ghost: a view with no note has no slot (`detailsCards`' `notes`).
const DISPLAY_LANE: Partial<Record<Mode, readonly string[]>> = {
  hyper: ["notes", "context", "composition", "node"],
  geo: ["notes", "context", "country", "cohort", "node"],
  // ⚠️ THE TICK LEADS (user, 2026-09-15). The lane is a containment claim — the slab abuts
  // committed cards into one body, and adjacency is what says what holds what — so the question is
  // which claim is least wrong. Neither order is literally true: a tick does not contain a network,
  // and a network certainly does not contain a global tick, which is what the old lane asserted by
  // putting the dossier on top. What the tick DOES contain is that network's anchor, and the tick
  // card already lists exactly that (DOR 48 · DED 29 · …), so reading down the pile now follows the
  // card's own next step instead of contradicting it.
  //
  // It also seats a POPULATED card at the head in the one view whose coarsest subject needs no
  // commit — the tick follows live by itself — so the lane opens speaking rather than inviting.
  // (The chamber's storeys are unchanged: geometry still shows ribbons falling INTO the global
  // floor; the rail states the reading order.)
  // (The AI notes card sits above the tick — the one slot above it, and not a subject.)
  // THE BLOCK (the Blocks register, 2026-11-05) sits under the metagraph snapshot: a block stands on
  // its accepting snapshot — the tile's, or the tick's own — so it is the finest subject of the
  // tick's chain. A card slot with no rung, like the two snapshot slots, and present in that
  // register alone (`detailsCards`' `block`).
  // THE DATA BLOCK (the Data blocks register, 2026-11-07) sits under the metagraph snapshot too: it
  // is carried inside one, so it is that snapshot's finest subject. Present in its register alone.
  // NO NODE CARD IN SNAPSHOTS (user, 2026-11-08: "remove the node card entirely from the snapshots
  // view" — it left Transaction blocks on 2026-11-07 and the other two registers today): the
  // chamber's subjects are the snapshots and what they carry; a node is a signer, read on the
  // explorer's signer level and the snapshot card's "Signed by". The selection is untouched (a
  // carried node returns with its view); the ladder has no node rung here either (`LADDERS.ledger`).
  // THE METAGRAPH CARD STANDS AT THE FOOT (user, 2026-11-20: "we're looking at blocks/snapshots as
  // the main subjects, so metagraph is additional information and should not be at the top levels of
  // the rung"). It sat between the tick and its snapshot (2026-09-15) — but a network is no record in
  // time, and as the one card the live follow leaves a ghost, it waited below the chosen cards and
  // then jumped up between them on a click. At the foot it is the network the snapshot or block above
  // belongs to, read last, in every register; the tick's child is its snapshot (`CHILD_OF.ledger`) and
  // the card's ghost has its own step (`railSiblings.contextStep`).
  ledger: ["notes", "snap", "metaSnap", "block", "dataBlock", "context"],
  // HISTORY: the network dossier, then the INSTANT (2026-09-19). `instant` is a card slot with no
  // focus rung — the two snapshot slots' precedent, and `railLadderBoundary.test.ts` asserts
  // rung → slot rather than the reverse. It sits UNDER the dossier because the lane is a
  // containment claim read coarse→fine: a network is the subject, and the cursor is one moment of
  // it. (A focused PLANE's own card is the RANGE (user, 2026-10-25): a plane IS its network's
  // chart over the span on screen, which is what the Range card states — so the store's focus
  // bumps the `range` slot and the dossier stands above it, on the same network
  // (`trendStack.cardNetwork`). It is no ladder rung either way.)
  // The RANGE sits between them (user, 2026-10-07: "range -> moment is also a logical parent -
  // child relation"): a brushed span of the network, and the cursor one moment inside it. Like
  // `instant`, a card slot with no rung.
  // THE DATA SUBMITTERS card sits under the Range (2026-11-27): who sent the network's data blocks
  // over that same span — a reading of the range, so it stands inside it, above the one moment the
  // Moment card reads. A card slot with no rung, always present in History; its next ghost is the
  // Range's own (the span's first moment, `CHILD_OF.trend.submitters`).
  trend: ["notes", "context", "range", "submitters", "instant"],
  // THE SUPPLY VIEW (2026-12-02): the view's own card on top — the plant read whole, a slot with no
  // rung that always stands — then INPUT AND OUTPUT, which always stands too (user, 2026-12-04: "group
  // of holders should be a rung below input and output" — what comes in and goes out is read first,
  // who holds it under that), then the plant's ONE rung: the HOLDER — a group, Locked, or one of Team's
  // containers, each its own (user, 2026-12-07: "no 'team' grouping at all"). A mint or fee line held
  // under the deck is read on the deck's card (same day: "Open Issued and removed"), so the lane holds
  // no card for it. NO METAGRAPH AND NO NODE CARD (user, 2026-12-04:
  // "not relevant in this view"): a fee line names its network on the deck's card, the Validators line
  // names its recipients, and a carried node or filter keeps its selection for the views that show it.
  // THE GATE AI NOTE leads the lane like every noted view's (2026-12-05): one note for the whole plant.
  supply: ["notes", "supply", "deck", "bracket"],
};

export function ladderSlotIds(mode: Mode): string[] {
  return [...(DISPLAY_LANE[mode] ?? [])];
}

/** THE LANE'S FOOT — a card that is a reading ABOUT the subject chain above it rather than a rung
 *  of it, drawn last whatever is chosen (`railCollapse.displayOrder`), with a ghost step of its own
 *  (`railSiblings.contextStep`). Snapshots' Metagraph card (2026-11-20); every other lane has none. */
const LANE_FOOT: Partial<Record<Mode, string>> = { ledger: "context" };
export function laneFootOf(mode: Mode): string | null {
  return LANE_FOOT[mode] ?? null;
}

/** The lane slot the AI notes card stands in (R57). */
const NOTES_SLOT = "notes";
/** The lane slots that are NOT SUBJECT CARDS — written context, not a subject anything committed
 *  or the live follow put there. One home (convention 8) for every rule that reads the pile as a
 *  run of subjects: the next-rung step's run (`subjectRunEnd`), and the view-entry pin, which keeps
 *  only subjects (`overridesOnViewEntry`, `railCollapse.ts`). */
const NON_SUBJECT_SLOTS: ReadonlySet<string> = new Set([NOTES_SLOT]);
/** Is this lane slot a SUBJECT card (anything but the AI notes card today)? */
export function isSubjectSlot(id: string): boolean {
  return !NON_SUBJECT_SLOTS.has(id);
}

/** The selection fields the ladder derivation needs — the manifest state minus the ghost-copy
 *  inputs (which can't change a slot's presence). */
export type LadderState = Pick<
  RailManifestState,
  "mode" | "filter" | "railNet" | "tickNet" | "tickHasFilter" | "inspect" | "snap" | "metaSnap" | "ledgerRegister" | "block" | "dataBlock" | "country" | "cohort" | "composition" | "trendCursorMs" | "trendRange" | "trendFocus" | "noteAbsent" | "plantBracket" | "plantPart"
> & {
  /** The store's selection recency (most-recent-FIRST) — the collapse rule reads it (item 8):
   *  the most recently selected present card is the ACTIVE one; the rest rest collapsed. */
  selStack?: readonly string[];
};

// The FOCUS slot: the lane card that is the box by default — the most recently selected present
// card, else the AI notes card when it stands, else the finest present one (null = no lane card
// stands at all). ONE definition, two rails — the facts rail rests only this card expanded and
// gives its thread dot the halo, and the explorers render every COARSER committed row at ancestor
// strength (`selectedRow`), so both rails answer "where am I" the same way.
//
// THE NOTE OUTRANKS EVERY CARD NOBODY CHOSE (user, 2026-10-29; R70). Two views seat a subject card
// without a commit — History's Range card states the window's own span and its Metagraph card
// stands on the front plane, Snapshots' tick follows live — and under the old "finest present"
// fallback those took the box on arrival, so the note the reader came for sat folded (and a
// notable-day hover on History's timeline lit a row in a card that was shut). Every CHOSEN subject
// is in `selStack` — the store bumps it on each commit, and the live tick's `advanceSnap` on
// purpose does not — so the stack is the one honest reading of "picked": the note yields to a
// brushed range, a pinned tick, a plane brought forward, a committed filter, and rests open above
// the cards the view seated by itself.
export function focusSlotId(s: LadderState): string | null {
  // `selNodesCount`/`filterLabel` only feed ghost COPY — presence is unaffected, so the ladder
  // question can be answered from the selection alone.
  const cards = detailsCards({ ...s, selNodesCount: 0, filterLabel: null });
  const lane = ladderSlotIds(s.mode);
  const present = lane.filter((id) => cards.find((c) => c.id === id)?.present);
  if (!present.length) return null;
  const seat = s.mode === "ledger" ? REGISTER_SEAT[s.ledgerRegister ?? "snapshots"] : null;
  // The ACTIVE card is the most recently selected present one (store.selStack, item 8 —
  // "keep the active card open, collapse the others"); the slot ids match the SelSlot names
  // except the ladder's node slot.
  for (const slot of s.selStack ?? []) {
    // The stack speaks selection slots; the lane speaks card slots — two renames:
    // the network selection's card is the CONTEXT dossier (user, 2026-08-14: a filter
    // commit focuses the metagraph card, not whatever snapshot the follow pinned).
    // …and the plant's deck is committed on the bracket channel but stands in its own slot.
    const id = slot === "network" ? "context" : slot === "bracket" && s.plantBracket === "deck" ? "deck" : slot;
    // WHERE A REGISTER SEATS ITS OWN SUBJECT THE FILTER IS A LENS, NOT THE BOX (user, 2026-11-08:
    // "filter on DOR, transaction blocks, live → the right card rung layout breaks" — the Metagraph
    // dossier opened as the box, 550px tall, and pushed the register's own subject, the live block,
    // out of the rail). The seated card stays the box while the filter's network card stands folded
    // at the lane's foot; a card chosen INSIDE the view (a pin, a snapshot, a network inside a tick — `tickNet`,
    // the reader's own) still ranks as it does everywhere.
    if (id === "context" && seat && !s.tickNet && present.includes(seat)) continue;
    if (present.includes(id)) return id;
  }
  // Nothing chosen: the note (R70) — in every register too (user, 2026-11-09: "each sub-view should
  // do the same"; the 2026-11-08 rule that sat the register's own card ahead of it is retired) —
  // else the card under the register's note (`REGISTER_REST`: the card the note folds onto, the
  // subject the callout names meanwhile), else the finest present slot.
  if (present.includes(NOTES_SLOT)) return NOTES_SLOT;
  const rest = s.mode === "ledger" ? REGISTER_REST[s.ledgerRegister ?? "snapshots"] : (LANE_REST[s.mode] ?? null);
  if (rest && present.includes(rest)) return rest;
  return present[present.length - 1];
}

/** THE CARD A VIEW RESTS ON when no note stands and nothing is chosen — the subject the lane is about,
 *  where the finest present card is a reading of it rather than its subject (History: the Range, not
 *  the Data submitters card under it, which always stands). The Snapshots view's rest is per register
 *  (`REGISTER_REST`). The Supply view rests on its own top card, the plant read whole. */
export const LANE_REST: Partial<Record<Mode, string>> = { trend: "range", supply: "supply" };

/** THE CARD A VIEW IS ENTERED ON WHEN IT HAS NO NOTE: its rest card, for a view whose policy carries
 *  no AI note (`aiNotes`) — a view with a note is entered on the note (`overridesOnViewEntry`). */
export function entryRestOf(mode: Mode): string | null {
  return VIEW_POLICIES[mode].aiNotes ? null : (LANE_REST[mode] ?? null);
}

export interface RailCard {
  /** Stable id within the rail (also the tray-icon key + the render-map key). */
  id: string;
  kind: RailCardKind;
  icon: LucideIcon;
  /** The card's EdgePulse/roll subject — changes iff the card's content is a NEW subject. */
  subjectKey: string | number | null;
  /** Whether this card currently renders POPULATED (⇔ whether its tray icon shows). */
  present: boolean;
  /** The slot's GHOST hint (user design, 2026-07-10): when the view can produce this card but
   *  nothing is selected yet, the rail renders a quiet hint-state card carrying this copy —
   *  what to interact with, and what it will uncover. `null` = the view can't produce this
   *  card (no ghost; a populated card still renders anywhere — e.g. a pinned snapshot carried
   *  into another view). The availability is an ALLOW-LIST mirroring the engine's pick
   *  registry + the card scopes, exactly like the old single pick-invite it replaces. */
  hint: string | null;
}

// The slice of the store the rails branch on. Kept as a plain object so the derivations are pure
// and unit-testable (per mode × selection state → expected card set) without a live store.
// `selNodesCount` + `filterLabel` feed the geo node ghost's honest no-locatable variant (the
// old pickHintText rule, preserved verbatim).
export interface RailManifestState {
  mode: Mode;
  /** The touch tier (useTouch — a coarse pointer on the phone or tablet tier, the same rule the
   *  `touch:` floors ride): the hints say the gesture the reader's device actually has — Tap, not Click.
   *  Optional so every fine-pointer caller and test reads unchanged. */
  coarse?: boolean;
  filter: string;
  /** The network committed INSIDE the pinned tick (ledger only) — fills the Metagraph rung there
   *  without being the app filter (`domain/tickNet.ts`). Optional: every other view reads none. */
  tickNet?: TickNetSel | null;
  /** Ledger only: whether the FILTERED network anchored into the tick on screen. `false` stands
   *  the Metagraph card down under that tick (`ledgerCardNetwork`); undefined = unknown. */
  tickHasFilter?: boolean;
  /** The network Hypergraph's rail is browsing (`domain/viewNetwork.ts`). */
  railNet?: string | null;
  inspect: PickDescriptor | null;
  snap: Extract<PickDescriptor, { kind: "snapshot" }> | null;
  /** How many nodes the current selection plots in geo (store.selNodes.length). */
  selNodesCount: number;
  /** The filtered network's display ticker/name (for the honest geo variant). */
  filterLabel: string | null;
  /** The committed country drill (cc code), or null — geo's coarse focus-ladder rung. */
  country: string | null;
  /** The committed city×provider cohort — geo's rung between a country and a node. */
  cohort: CohortSel | null;
  /** The committed composition group — hyper's rung between a network and a node. */
  composition: CompositionSel | null;
  /** THE PLANE IN FRONT (`store.trendFront`, published by the stack): it stands the Metagraph card
   *  up under All (`cardNetwork`). Optional: every other view reads none. */
  trendFront?: string | null;
  /** History's window pill (`store.trendWindow`) — the Range card's subject while no range is brushed. */
  trendWindow?: string;
  /** THE COMMITTED TIME CURSOR (History, 2026-09-19) — `store.trendCursorMs`. Optional like
   *  `metaSnap`: no other view can produce the card, so every existing caller reads unchanged.
   *  ⚠️ It is the INSTANT, not a stamp, and that is safe as a subject key because the timeline is
   *  its ONE writer and quantises to the bucket (`sameBucket`, components/TrendTrack.tsx) — two
   *  pointer positions inside one bucket name the same reading to every surface, so the tray
   *  highlight and the title roll fire once per bucket rather than once per pointermove. */
  trendCursorMs?: number | null;
  /** THE BRUSHED RANGE (History, 2026-10-07) — `store.trendRange`, the Moment's parent. Optional
   *  for the same reason as the cursor: only History produces its card. */
  trendRange?: { fromMs: number; toMs: number } | null;
  /** History's plane focus (`store.trendFocus`) — the network its Metagraph card stands on. */
  trendFocus?: string | null;
  /** The selected metagraph-snapshot TILE — ledger's own card slot (spec 2026-08-04), not a
   *  ladder rung. Optional: the ladder derivation (`LadderState`) and its callers never carry
   *  this field, so `detailsCards` treats an absent key the same as `null`. */
  metaSnap?: MetaSnapSel | null;
  /** Which register the Snapshots view reads (`store.ledgerRegister`). The block slot's presence
   *  reads it — never `mode`. Optional: absent reads as the Snapshots register. */
  ledgerRegister?: LedgerRegister;
  /** The committed block (`store.block`) — the Blocks register's own card slot, no rung. */
  block?: BlockSel | null;
  /** The committed data block (`store.dataBlock`) — the Data blocks register's own card slot, no rung. */
  dataBlock?: DataBlockSel | null;
  /** The Supply view's committed plant (`store.plantBracket` / `store.plantPart`) — its two rungs.
   *  Optional: no other view produces their cards. */
  plantBracket?: BracketId | null;
  plantPart?: PartId | null;
  /** THE AI NOTE IS ABSENT (2026-10-27): the view's subject has no note (`noteSubjectOf` answered
   *  null — the unlisted network) or the server answered `none` (not mainnet). The note itself is
   *  fetched in React (`useNote`), so the caller states the answer (`noteCardAbsent`), as it states
   *  `tickHasFilter`. ⚠️ Only an explicit `false` stands the card: a caller that states nothing gets
   *  NO notes slot (review M2) — never a focus on a card that may not exist. */
  noteAbsent?: boolean;
}

const isNodePick = (p: PickDescriptor | null): boolean =>
  !!p && (p.kind === "l0" || p.kind === "l1" || p.kind === "metanode");

// LEFT rail (Explore): the view's single tool card, only where the view has one (hyper →
// HyperExplore, geo → GeoExplore, ledger → LedgerPanel, trend → TrendExplore). A STATIC tool:
// its subjectKey is a constant so it never reads as "updated" (the tray stays a quiet legend;
// view switches ride the separate switch-signal, not a per-card update highlight). The About
// orientation card that led this manifest until 2026-09-28 moved to the command bar's ABOUT
// row (topbar/AboutStrip.tsx) — prose is not an instrument, and neither rail is a place for it.
export function exploreCards(s: Pick<RailManifestState, "mode">): RailCard[] {
  const hasTool = is3D(s.mode);
  // The tray shows the tool card's OWN head mark (the ONE standard EXPLORE_ICON) — it used to
  // show VIEW_ICONS[mode], which in ledger put a Layers glyph on the left tab that read as the
  // snapshot card's mark (user bug report); card head and tray icon must agree.
  return [
    { id: "tool", kind: "tool", icon: EXPLORE_ICON, subjectKey: "tool", present: hasTool, hint: null },
  ];
}

// Per-slot ghost hint copy — view + slot → the invite (or null = the view can't produce the
// card). The 3D views only; the flat placeholder views pick nothing → no ghosts (same allow-list
// rule the old single pick-invite followed). The geo node hint keeps the honest no-locatable
// variant: inviting a click when the filtered network plots nothing would be a dead hint, and
// "all" with 0 nodes is just boot (no ghost rather than a false one flashing at startup).
//
// COPY RULE (2026-08-02, sharpened 2026-08-12): a hint is the GESTURE and nothing else — the slot
// label beside it already names the subject, and the dashed frame already says "nothing here yet".
// Two rules fall out of that, and BOTH were violated by the first cut:
//
//  1. NEVER RESTATE THE LABEL'S NOUN. "Country — Drill a country…", "Node — Click a node…" spends
//     the sentence's subject on a word the eyebrow just said. The label IS the subject; the hint
//     names the OBJECT you aim at (the land, a chip, a bar, a tile) and where it is.
//  2. NO SHARED TAIL. Every hint ended "… to inspect it." until 2026-08-02; the fix then grew a new
//     one, ", or in the explorer.", on three slots at once, so a stacked rail read as one sentence
//     repeated with the verb swapped — the same defect one clause down. The explorer is a visible
//     list of rows and needs no invitation; a ghost's job is the SCENE route, which you cannot
//     discover by reading. So the explorer is named only where it is the ONLY route (the provider
//     and composition rungs), where it is the distinguishing fact rather than a refrain.
//
// Where a subject is reached from a PARENT the hint still says which ("under a country", "under a
// network") — the containment the rail's thread encodes, said in words. Ledger's three openers stay
// "Click" on purpose: they are three real clicks, and the objects (bar / tile / chip) plus their
// storeys (on the floor / on a plane above it / in a tray) diverge inside four words, so the stack
// reads as a legend rather than a chant.
//
// ⚠️ 3. NAME THE THING IN THE NETWORK'S OWN WORDS, NOT THE SCENE'S FURNITURE (user, 2026-08-12 —
//    "the ghost cards are not in constellation / dag terminology"). Two hints had drifted into
//    vocabulary that exists nowhere else the reader can see it: "a make-up group" is invented (the
//    rows it points at say Hybrid / Consensus / Currency / Data over L0 · cL1 · dL1 pills, and the
//    house word for those is LAYER), and "a ring around a hub" named two pieces of internal scene
//    geometry — `hub` appears in no user-facing copy at all, while every other hint names its parent
//    as a "country" or a "network". Both now do: "a layer group", "a layer ring around a network".
//    Hyper's rings genuinely ARE one layer each (L0 inner, dL1 middle, cL1 outer), so the word is
//    accurate and teaches the shell shape in passing, the same way metaSnapHint teaches the chamber's
//    two storeys. The three NODE hints lost their geometry nouns (sphere / chip) with it and refer
//    back to the label instead — "Click ONE …", contextHint's own device — which reads as one legend
//    across the views rather than three different objects for one subject.
// 4. PLAIN SENTENCES, NO DASH CLAUSE (user, 2026-08-12 — "remove the - text that ai often uses").
//    A statement that needs two clauses gets two sentences ("… has no locatable nodes. Explore it in
//    the Hypergraph view."). This is an app-wide copy rule, not a ghost-hint one; it applies to every
//    surface the reader reads (the About cards, the explorer hints, the empty states). Comments and
//    docs like this one are dev-facing and keep their dashes.
// The pointer's own verb (2026-09-04): "Click" taught a mouse to a thumb. One helper so no hint
// can pick its own word.
const CLICK = (s: RailManifestState) => (s.coarse ? "Tap" : "Click");
function contextHint(s: RailManifestState): string | null {
  if (!is3D(s.mode)) return null;
  // No noun at all: the slot label reads "Metagraph" while the app's broader word is "network", and
  // this hint used to put BOTH in one line ("Metagraph — Pick a network…").
  // The filter IS set, and its card stood down: this tick holds nothing of that network.
  if (s.mode === "ledger" && s.filter !== "all" && s.snap && s.tickHasFilter === false && s.filterLabel)
    return `${s.filterLabel} did not anchor into this snapshot.`;
  if (VIEW_POLICIES[s.mode].metagraphCard === "node") return "Pick one in the top-bar filter, or select a node.";
  return "Pick one in the top-bar filter.";
}
function nodeHint(s: RailManifestState): string | null {
  // NB the hypergraph's HUBS commit the filter (the metagraph slot) — only nodes fill this one,
  // so the hint no longer offers a hub click it can't honour.
  if (s.mode === "hyper") return `${CLICK(s)} one on a layer ring around a network.`;
  if (s.mode === "geo") {
    if (s.selNodesCount === 0) {
      if (!s.filterLabel) return null; // boot — the data simply hasn't landed yet
      return `${s.filterLabel} has no locatable nodes. Explore it in the Hypergraph view.`;
    }
    // No "…on the globe" here: the COUNTRY ghost one slot up already ends that way, and two
    // ghosts in one rail sharing a trailing clause is the refrain rule 2 exists to prevent
    // (the tail test catches it). The stack is only ever on the globe anyway.
    // ⚠️ The long-press advertisement rides the NODE ghost, on touch only, in geo alone (one
    // mention — every 3D object previews the same way, and a refrain across three node hints
    // would be the shared-tail defect at sheet scale). It exists because long-press is the one
    // gesture with no visible affordance: nothing in the scene says a still press previews.
    return s.coarse ? "Tap one in a stack — or press and hold to preview it." : "Click one in a stack.";
  }
  return null; // Snapshots holds no node slot (its lane); History and Supply none either
}
function snapHint(s: RailManifestState): string | null {
  // LEDGER-SCOPED (spec 2026-08-01, a deliberate reversal of the old carry-across-views rule):
  // leaving the view clears the pin (Engine.setMode), so the slot invites — and exists — only
  // there. ⚠️ ONE route (test pass, 2026-10-03): it ended ", or in the strip below", but the
  // band's tick chart has taken no pointer events since 2026-08-30 — the hint had been naming a
  // gesture that does nothing for five weeks. No explorer clause in its place: that is the
  // retired refrain every ghost would then repeat (`railCards.test.ts` pins it).
  return s.mode === "ledger" ? `${CLICK(s)} a bar on the floor.` : null;
}
// Country/cohort are geo-only focus-ladder rungs (the drill + the city×provider commit) — their
// ghosts only ever invite in geo, same allow-list idiom as every other slot.
function countryHint(s: RailManifestState): string | null {
  return s.mode === "geo" ? `${CLICK(s)} the land on the globe.` : null;
}
function cohortHint(s: RailManifestState): string | null {
  // Explorer-only rung: no 3D cohort exists to click, so naming the row IS the route.
  return s.mode === "geo" ? "Open any row under a country." : null;
}
// Composition is hyper's own middle rung (2026-08-02) — the layer groups under a network in
// the explorer. Hyper-only, same allow-list idiom; explorer-only like the cohort above.
function compositionHint(s: RailManifestState): string | null {
  return s.mode === "hyper" ? "Open a layer group under a network." : null;
}
// A metagraph snapshot is a ledger-only card SLOT (spec 2026-08-04) — not a ladder rung. Naming the
// STOREY does the work here: the line above it aims at a bar ON the floor, so "a plane above the
// floor" separates the two subjects and teaches the chamber's two-storey shape in passing.
// The INSTANT is History's own card slot (2026-09-19) — not a ladder rung. The hint is the
// GESTURE and nothing else: the band's timeline is the one control that commits an instant, and
// naming where it is ("below") is the same work the metagraph-snapshot hint's storey does.
function instantHint(s: RailManifestState): string | null {
  return s.mode === "trend" ? `${CLICK(s)} a chart, or the timeline below.` : null;
}
// The RANGE's gesture: a drag, on either surface that brushes one.
function rangeHint(s: RailManifestState): string | null {
  return s.mode === "trend" ? "Drag across a chart or the timeline." : null;
}
function metaSnapHint(s: RailManifestState): string | null {
  if (s.mode !== "ledger") return null;
  // IN TRANSACTION BLOCKS A COMMITTED BLOCK SETTLES THE SLOT (user, 2026-11-08: the Metagraph
  // snapshot and Transaction block cards "switch places" — with a DAG block committed the snapshot
  // slot stood as a ghost, and a ghost waits BELOW the chosen cards, so it dropped under the block it
  // precedes in the lane). A token block commits its snapshot, so the card is present; a DAG block
  // has none to commit, so no ghost: the slot is neither card nor ghost, and the lane holds still.
  if (inBlocks(s) && s.block) return null;
  return `${CLICK(s)} a tile on a plane above the floor.`;
}
/** Does the view on screen read the Blocks register? The register is a setting of the Snapshots
 *  view, so the question is the view's register list and the register — never a `mode` compare. */
const inBlocks = (s: Pick<RailManifestState, "mode" | "ledgerRegister">): boolean =>
  readsBlockWindow(registerOf(s.mode, s.ledgerRegister ?? "snapshots"));
// A BLOCK — the Blocks register's own slot. The house shape: "one" for the label's noun, the
// device's verb, and the scene PLACE — a DAG block stands on its global's bar, a token block on its
// tile (controller ruling, 2026-11-06).
function blockHint(s: RailManifestState): string | null {
  return inBlocks(s) ? `${CLICK(s)} one on a bar or a tile.` : null;
}
/** Does the view on screen read the Data blocks register? */
const inData = (s: Pick<RailManifestState, "mode" | "ledgerRegister">): boolean =>
  drawsDataBlocks(registerOf(s.mode, s.ledgerRegister ?? "snapshots"));
// A DATA BLOCK — the Data blocks register's own slot: its ghost opens the committed snapshot's first
// data block (`railSiblings.dataBlockStep`), so the hint names the snapshot it needs.
function dataBlockHint(s: RailManifestState): string | null {
  return inData(s) ? `${CLICK(s)} a metagraph snapshot that carried data.` : null;
}
/** Does the view on screen hold this slot in its lane? The plant's ghosts invite only where the
 *  plant is drawn, and the lane is where a view says so — never a `mode` compare. */
const laneHolds = (s: Pick<RailManifestState, "mode">, id: string): boolean => (DISPLAY_LANE[s.mode] ?? []).includes(id);
// The Supply view's holder rung (2026-12-02; one rung since 2026-12-07). Its gesture names no holder —
// its eyebrow does (rule 1) — so it says "one", the house device.
function bracketHint(s: RailManifestState): string | null {
  return laneHolds(s, "bracket") ? `${CLICK(s)} one in the plant.` : null;
}

// RIGHT rail (Details): FIXED slots in a stable order — the Context dossier, then country,
// cohort, composition, the snapshot chain (global, then the metagraph snapshot that anchors into
// it), then node (coarse→fine, matching the focus ladders + the ledger's display lane). Each slot
// renders its populated card when selected, else its GHOST hint when the view can produce it (see
// `hint` above) — so the rail always shows the view's full possibility space, the ghosts below the
// chosen cards (`displayOrder`). Callers filter to `present` for the tray icons.
/** THE NETWORK THE METAGRAPH CARD STANDS ON — one home for the manifest and the card itself (the
 *  branch review's M7: the same three-way rule was written in both). In the ledger, the network
 *  committed inside the pinned tick (else the filter, standing down under a tick it did not anchor
 *  into); in History, the plane brought forward (else the filter); everywhere else, the filter. */
export function metagraphCardNetwork(s: {
  mode: Mode;
  filter: string;
  railNet?: string | null;
  tickNet?: TickNetSel | null;
  snap?: { data: { ordinal: number } } | null;
  tickHasFilter?: boolean;
  trendFocus?: string | null;
  trendFront?: string | null;
  inspect?: PickDescriptor | null;
  block?: BlockSel | null;
}): string {
  // A network the rail is browsing is the card's in the views that browse (`viewNetwork.ts`).
  if (s.railNet) return s.railNet;
  const from = VIEW_POLICIES[s.mode].metagraphCard;
  if (from === "tickNet") {
    const net = ledgerCardNetwork({ filter: s.filter, tickNet: s.tickNet ?? null, snapOrdinal: s.snap?.data.ordinal ?? null, tickHasFilter: s.tickHasFilter });
    return net === "all" && cardOnDagBlock(s) ? "dag" : net;
  }
  if (from === "plane") return cardNetwork(s.filter, s.trendFocus ?? null, s.trendFront ?? null);
  // IN GEOGRAPHY it is the committed NODE's network while the filter is All (2026-10-18, user:
  // "click a node: it should also populate the dossier card"). A geo node never writes the filter
  // (the view's own rule), so the card had stayed a ghost under a committed node; it now stands on
  // the node's network the way Snapshots' stands on the tick's — ONE rule across the views: the
  // Metagraph card is the committed subject's network. A machine on two networks pages between
  // them (`siblingSet("context")`).
  if (from === "node" && s.filter === "all" && s.inspect) return pickNetId(s.inspect) ?? s.filter;
  return s.filter;
}

/** THE METAGRAPH CARD STANDS ON A DAG BLOCK'S NETWORK, THE DAG (user, 2026-11-20: "transaction blocks,
 *  for all we have the $DAG tx snapshots so we can also populate the metagraph card already"): under
 *  All, with no network committed inside the tick, a committed DAG block in its own tick names its
 *  network — the DAG — the way a token block's commit names its own through its snapshot. DERIVED,
 *  never committed: the live follow seats the block alone, and the filter is never written. The card
 *  has no × there (nothing of its own to clear; the block's × releases the block). */
export function cardOnDagBlock(s: { tickNet?: TickNetSel | null; snap?: { data: { ordinal: number } } | null; block?: BlockSel | null }): boolean {
  return !s.tickNet && s.block?.chain === "dag" && s.snap?.data.ordinal === s.block.anchorOrd;
}

/** A CHILD CARD STATES ITS PARENT OR IT DOES NOT RENDER (user, 2026-10-08: "I had a metagraph
 *  snapshot card show that was no longer related to the global snapshot … it must be related to
 *  the parent"). The action builders commit a child with its parent (`metaSnapArrivalActions`,
 *  `cohortToggleActions`), but a path that writes one without the other — a live advance, a
 *  stale write — would otherwise leave a card under a parent it does not belong to, presenting
 *  facts as that parent's. Here the relation is checked where the card is decided: a child whose
 *  stored parent key disagrees with the parent on screen stands down, exactly as it does when the
 *  parent is cleared. No parent on screen is no disagreement (the ledger's global card can be a
 *  ghost while its metagraph snapshot is populated — `MetaSnapPane`'s `sameTick` note). */
export function parentHolds(s: Pick<RailManifestState, "snap" | "metaSnap" | "tickNet" | "country" | "cohort" | "block" | "dataBlock">, child: "metaSnap" | "block" | "dataBlock" | "cohort"): boolean {
  if (child === "metaSnap") return !s.snap || !s.metaSnap || s.snap.data.ordinal === s.metaSnap.globalOrdinal;
  // A block stands only IN ITS PLACE (`pickActions.blockInPlace`, 2026-11-08): its own tick, a DAG
  // block under no metagraph snapshot or foreign network, a token block under its own snapshot.
  if (child === "block") return !s.block || blockInPlace(s.block, { globalOrdinal: s.snap?.data.ordinal ?? null, metaSnap: s.metaSnap, tickNet: s.tickNet });
  // A data block is in exactly one metagraph snapshot: the one on screen must be its own.
  if (child === "dataBlock") return !!s.dataBlock && !!s.metaSnap && s.metaSnap.metaId === s.dataBlock.snap.metaId && s.metaSnap.ordinal === s.dataBlock.snap.ordinal;
  return !s.country || !s.cohort || s.country === s.cohort.cc;
}

/** Which path an AI note's answer came by: a READ (the GET, and its poll) or the reader's REQUEST
 *  gesture (the POST, and its poll). */
export type NoteVia = "read" | "request";

/** IS THE AI NOTE ABSENT? — only where the view's subject has NO NOTE AT ALL (no request: the
 *  unlisted set outside History, a subject `noteSubjectOf` answers none for). Every view has a note
 *  (user, 2026-11-19: "each view has a note, if no data you can just mention that right?"), so the
 *  server's `none` and an `unavailable` read keep the card, which says "No note right now" on its
 *  surface (`NotesCard`) — retiring R67, where those stood the slot down and the view arrived with
 *  no note card and no word about why. A first fetch in flight stands, reading (2026-10-27). */
export function noteCardAbsent(hasRequest: boolean): boolean {
  return !hasRequest;
}

export function detailsCards(s: RailManifestState): RailCard[] {
  // A PLACEHOLDER VIEW HAS NO FACTS SCOPE (user, 2026-08-10). `status`/`transactions`/`staking`
  // draw a wireframe captioned `preview · in development` and deliberately show no numbers, so
  // they never read as live data — but the ladder lane is empty there (`ladderSlotIds` → []), which
  // dropped every present card into Inspector's trailing non-ladder pass. The result was a fully
  // populated node card — status pill, ASN, real id — sitting beside the wireframe with nothing to
  // say it isn't FROM it, which is the exact reading rule 10 exists to prevent. It also arrived
  // half-formed: `nonLadder` excludes the context kind (ContextCard is only ever mounted inside its
  // rung, to keep its EdgePulse alive across the dossier⇄nothing swap), so the node showed with no
  // network above it and no ancestry pile — fall-out, not a decision.
  // The SELECTION IS UNTOUCHED: this only stops the view speaking for it, so returning to a 3D view
  // restores the whole pile in place. Gated on the views the facts scope is FOR (convention 7),
  // and it matches what the left rail already does here — no tool card, so no card at all.
  if (!is3D(s.mode)) return [];
  // IN THE LEDGER the Metagraph rung is the network the chamber resolves against — the one
  // committed inside the pinned tick, else the app filter (`ledgerNetwork`; user, 2026-10-02: a
  // snapshot row left this rung a ghost above its own snapshot card, because the rung had no
  // state but the filter). Everywhere else it is the filter, as it always was.
  // IN HISTORY it is the plane brought forward, else the filter (`trendStack.cardNetwork`, user
  // 2026-10-07) — a network row there names the card without writing the top bar.
  const net = metagraphCardNetwork(s);
  const context: RailCard = {
    id: "context",
    kind: "context",
    icon: iconForPick("meta"),
    subjectKey: net,
    // Mirrors ContextCard's own branches: every non-"all" filter renders a card — catalog
    // metagraphs + "dag" via the dossier, "unlisted" via its honest pseudo-network pane
    // (2026-08-08; before that pane, unlisted left this slot a hole — present suppressed the
    // ghost while the card self-nulled).
    present: net !== "all",
    hint: contextHint(s),
  };
  const instant: RailCard = {
    id: "instant",
    kind: "instant",
    icon: INSTANT_ICON,
    subjectKey: s.trendCursorMs ?? null,
    // ⚠️ VIEW-SCOPED PRESENCE (2026-09-19): an instant is a reading OF THIS STACK — outside History
    // there is no chart it names and no roster it ranks, so a card stating it there would be facts
    // from a view you left.
    // The cursor itself survives the switch (store `trendCursorMs`, deliberately not view-scoped);
    // only the card stands down.
    present: s.mode === "trend" && s.trendCursorMs != null,
    hint: instantHint(s),
  };
  const range: RailCard = {
    id: "range",
    kind: "range",
    icon: RANGE_ICON,
    // THE WINDOW STANDS WHEN NO RANGE IS BRUSHED (user, 2026-10-08: "range card should be populated
    // by default (default range is 30d)"): the card is the span on screen, which is always one —
    // the brushed range, else the window pill's own span. Keyed so a brush and a pill hop each
    // pulse once.
    subjectKey: s.trendRange ? `${s.trendRange.fromMs}-${s.trendRange.toMs}` : `window:${s.trendWindow ?? ""}`,
    // View-scoped like the instant: a span is a reading OF THIS STACK.
    present: s.mode === "trend",
    hint: rangeHint(s),
  };
  // THE DATA SUBMITTERS card (2026-11-27): who sent the network's data blocks over the span on
  // screen — the Range card's own span, so it shares its key and pulses with it. Always present in
  // History (its body states a network that carries no data), so it has no ghost.
  const submitters: RailCard = {
    id: "submitters",
    kind: "submitters",
    icon: SUBMITTERS_ICON,
    subjectKey: range.subjectKey,
    present: s.mode === "trend",
    hint: null,
  };
  const metaSnap: RailCard = {
    id: "metaSnap",
    kind: "metaSnap",
    icon: iconForPick("metaSnap"),
    subjectKey: s.metaSnap ? `${s.metaSnap.metaId}:${s.metaSnap.ordinal}` : null,
    present: !!s.metaSnap && parentHolds(s, "metaSnap"),
    hint: metaSnapHint(s),
  };
  // THE BLOCK (2026-11-05): a card slot with no rung, under its tick — present in the Blocks
  // register alone (the register is the only one that draws blocks; `inBlocks` reads the register,
  // never the mode), and only under the tick that accepted it (`parentHolds`).
  const block: RailCard = {
    id: "block",
    kind: "block",
    icon: BLOCK_ICON,
    subjectKey: s.block ? `${s.block.chain}:${s.block.hash}` : null,
    present: !!s.block && inBlocks(s) && parentHolds(s, "block"),
    hint: blockHint(s),
  };
  // THE DATA BLOCK (2026-11-07): a card slot with no rung under its metagraph snapshot — present in
  // the Data blocks register alone, and only under the snapshot that carried it (`parentHolds`).
  const dataBlock: RailCard = {
    id: "dataBlock",
    kind: "dataBlock",
    icon: REGISTER_ICONS.data,
    subjectKey: s.dataBlock ? `${s.dataBlock.snap.metaId}:${s.dataBlock.snap.ordinal}:${s.dataBlock.index}` : null,
    present: !!s.dataBlock && inData(s) && parentHolds(s, "dataBlock"),
    hint: dataBlockHint(s),
  };
  const country: RailCard = {
    id: "country",
    kind: "country",
    icon: iconForPick("country"),
    subjectKey: s.country,
    present: s.country != null,
    hint: countryHint(s),
  };
  const cohort: RailCard = {
    id: "cohort",
    kind: "cohort",
    icon: iconForPick("cohort"),
    subjectKey: s.cohort ? `${s.cohort.cc}|${s.cohort.city}|${s.cohort.isp}` : null,
    present: s.cohort != null && parentHolds(s, "cohort"),
    hint: cohortHint(s),
  };
  const composition: RailCard = {
    id: "composition",
    kind: "composition",
    icon: iconForPick("composition"),
    subjectKey: s.composition ? `${s.composition.netId}|${s.composition.key}` : null,
    present: s.composition != null,
    hint: compositionHint(s),
  };
  // The node card: Hypergraph's and Geography's (the lane gate below states it absent in Snapshots
  // and History — `DISPLAY_LANE`).
  const node: RailCard = {
    id: "node",
    kind: "node",
    icon: iconForPick("geoLive"),
    subjectKey: hoverKeyOf(s.inspect),
    present: isNodePick(s.inspect),
    hint: nodeHint(s),
  };
  const snap: RailCard = {
    id: "snap",
    kind: "snap",
    icon: iconForPick("snapshot"),
    subjectKey: s.snap ? s.snap.data.ordinal : null,
    present: !!s.snap,
    hint: snapHint(s),
  };
  // THE SUPPLY VIEW'S CARDS (2026-12-02). The view's own top card is the plant read whole: always
  // present where the lane holds it, never a ghost, keyed on the view so it never reads as updated.
  // The plant's two rungs stand when committed, keyed on their ids, else ghost with their gesture.
  const supply: RailCard = {
    id: "supply",
    kind: "supply",
    icon: SUPPLY_ICON,
    subjectKey: "supply",
    present: laneHolds(s, "supply"),
    hint: null,
  };
  // Input and output: always standing where the lane holds it, like the Supply card above it. The
  // deck is still committed on the bracket channel (the scene lights it), but its card is this slot.
  const deck: RailCard = {
    id: "deck",
    kind: "deck",
    icon: INFLATION_ICON,
    subjectKey: "deck",
    present: laneHolds(s, "deck"),
    hint: null,
  };
  // The HOLDER: a group, Locked or one of Team's containers — each its own (user, 2026-12-07: "holders
  // (=each individual container, no 'team' grouping at all)"). A line held under the deck is the deck
  // card's, so it holds no card here.
  const held = holderOf(s.plantBracket ?? null, s.plantPart ?? null);
  const bracket: RailCard = {
    id: "bracket",
    kind: "bracket",
    icon: HOLDER_ICON,
    subjectKey: held,
    present: held != null,
    hint: bracketHint(s),
  };
  // THE AI NOTES CARD (2026-10-27) — written context about the view's subject, not a subject of
  // its own: the TOP slot of the lane (R57), no ladder rung, no ghost (an absent note is no card
  // at all). Gated on the view it is FOR (`aiNotes`, convention 7).
  // ⚠️ A STATIC subject key, the tool card's precedent: the note follows the selection and the
  // view, so keying the tray on its subject would light the dock on every view switch and every
  // filter change — announcing the selection a second time, through a card that is not it.
  const notes: RailCard = {
    id: "notes",
    kind: "notes",
    icon: AI_NOTES_ICON,
    subjectKey: "notes",
    present: VIEW_POLICIES[s.mode].aiNotes && s.noteAbsent === false,
    hint: null,
  };
  // The manifest order drives the tablet/phone flat stack + tray icons and MUST agree with the
  // desktop lane above: tick → dossier → the tick's own metagraph snapshot → node. History's
  // `instant` sits directly under the dossier, which is exactly where its own lane puts it —
  // every slot between them is unreachable in that view, so the two orders agree. The notes card
  // leads both: it is the top slot of every note view's lane (R57).
  // ⚠️ A CARD SPEAKS ONLY IN A VIEW WHOSE LANE HOLDS IT (user, 2026-10-31, option B of four: a node
  // carried into History "has no relevance to the view"; it replaced a divider above a full card
  // running off the rail). The SELECTION IS UNTOUCHED, the placeholder views' own rule above: this
  // only stops the view speaking for it, so going back restores the card in place.
  const lane = ladderSlotIds(s.mode);
  const cards = [notes, snap, context, range, submitters, instant, country, cohort, composition, metaSnap, block, dataBlock, supply, deck, bracket, node].map((c) =>
    // …and it does not invite there either: a slot outside the lane has no ghost.
    !lane.includes(c.id) && (c.present || c.hint != null) ? { ...c, present: false, hint: null } : c,
  );
  // …and a lane's FOOT is the manifest's last card too (review, 2026-11-20: the tray and the flat
  // stack listed Snapshots' Metagraph card second while the lane drew it last).
  const foot = laneFootOf(s.mode);
  return foot ? [...cards.filter((c) => c.id !== foot), ...cards.filter((c) => c.id === foot)] : cards;
}

