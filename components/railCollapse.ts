import type { BlockSel, DataBlockSel, PickDescriptor, MetaSnapSel, TickNetSel } from "@/src/data/types";
import type { CohortSel, CompositionSel } from "@/src/engine/domain/focusLadder";
import type { Mode } from "@/src/store/store";
import type { LedgerRegister } from "@/src/store/mode";
import type { BracketId, PartId } from "@/src/engine/domain/plantLayout";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import { isSubjectSlot } from "@/components/railCards";

// THE RAIL'S COLLAPSE MACHINE, as pure functions (review M5, 2026-10-27). Inspector held every one of
// these decisions inline and untested — which card is the box, what a view switch pins, what counts
// as a new selection moment — and the AI notes card (R57) was the first slot to break the "exactly
// one box" invariant in ways no test could see (I1: a view switch left no box; I2: a step into a
// tick's network left two). Inspector now asks these and only renders the answer; the colocated
// test drives them through those scenarios by outcome.
//
// The vocabulary is the store's: `overrides` is `store.railCollapse` (slot → true folded / false
// open; absent = the auto rule), and the auto rule is "only the default card is open".

export interface LaneCollapseState {
  /** The view's display lane (`ladderSlotIds(mode)`), coarsest → finest. */
  lane: readonly string[];
  /** Does this slot render POPULATED right now (the manifest's `present`)? */
  present: (id: string) => boolean;
  /** The focus slot (`focusSlotId`). */
  focusId: string | null;
  /** `store.railCollapse`. */
  overrides: Readonly<Record<string, boolean | undefined>>;
  /** The view's entry rest card (`entryRestOf`): the top card of a lane that has no note — set only
   *  for a view with no AI note, so a view that has one is entered on it as before. */
  rest?: string | null;
}

/** The card open by default: the focus, else (nothing focusable) the first present lane card. */
export function openDefaultOf(s: LaneCollapseState): string | null {
  return s.focusId ?? s.lane.find(s.present) ?? null;
}

/** Is this card folded? Its override, else the auto rule: a present lane card other than the
 *  default rests as an entry. (A non-lane card has no auto fold.) */
export function isCollapsed(s: LaneCollapseState, id: string): boolean {
  const o = s.overrides[id];
  if (o !== undefined) return o;
  return s.lane.includes(id) && s.present(id) && id !== openDefaultOf(s);
}

/** Every open box in the lane — the invariant is that this holds exactly one card whenever any lane
 *  card is present. */
export function openBoxes(s: LaneCollapseState): string[] {
  return s.lane.filter((id) => s.present(id) && !isCollapsed(s, id));
}

/** THE BOX (`store.boxedCard`): the first open present lane card. */
export function boxedSlotOf(s: LaneCollapseState): string | null {
  return openBoxes(s)[0] ?? null;
}

/** Every standing override, cleared — a new selection moment drops the reader's +/− state and the
 *  auto rule governs again. */
export function overridesOnSelection(s: Pick<LaneCollapseState, "overrides">): Record<string, null> {
  return Object.fromEntries(Object.keys(s.overrides).map((id) => [id, null]));
}

/** WHAT A VIEW SWITCH WRITES (Inspector's mode-entry snapshot), given the ARRIVING lane with the
 *  departing overrides still standing.
 *
 *  A VIEW IS ENTERED ON ITS NOTE (user, 2026-10-29, R78: "always have the AI notes as the expanded
 *  card when entering a view … even if filtered, the note is specific so very relevant. Otherwise …
 *  no new info is actually presented"). A switch is an arrival, not a choice: the subject cards are
 *  the carried selection, the same dossier in every view, and the note is this view's reading of
 *  it — the one thing new on arrival. So when the notes slot stands, it is pinned OPEN and every
 *  present subject card pinned FOLDED to its entry (its one line still names the subject). The pins
 *  are the usual ones: a selection after the grace window clears them, and the clicked card opens
 *  by the auto rule (`focusSlotId`) with the note folding above it — a click is still answered by
 *  its own card. This supersedes, for views with a note, "EXPANDED STATE SURVIVES A VIEW SWITCH"
 *  (2026-09-04), whose point was the collapse-and-reopen cycle on every switch; the note arriving
 *  open folds a subject card once and leaves it, so that cycle does not return.
 *
 *  WITHOUT A NOTE (a view whose subject has none — the unlisted set outside History; since
 *  2026-11-19 a `none` answer keeps the card, saying "No note right now") the
 *  earlier rule holds: the departing open/closed state is pinned on the present SUBJECT cards, so
 *  the arrival's re-derive can shuffle the focus under an unchanged pile — except when the departing
 *  box was no subject card — read off the overrides, an open pin on a non-subject slot — where
 *  nothing is pinned (review I1: pinning every subject card folded beside an unpinned note left no
 *  box). A view with no note at all rests on its top card instead (`LaneCollapseState.rest`). Absent slots keep no pin either way (2026-10-18: a late
 *  live tick pinned shut stayed shut). */
export function overridesOnViewEntry(s: LaneCollapseState): Record<string, boolean | null> {
  const cleared = overridesOnSelection(s);
  // A REGISTER is entered here too (user, 2026-11-09: "each sub-view should do the same"); its live
  // subject lands a beat later with no pin, and the auto rule folds it under the note (`focusSlotId`).
  const subjects = s.lane.filter((id) => isSubjectSlot(id) && s.present(id));
  const note = s.lane.find((id) => !isSubjectSlot(id) && s.present(id));
  if (note != null) return { ...cleared, [note]: false, ...Object.fromEntries(subjects.map((id) => [id, true])) };
  // A lane with no note is entered on its REST card, the view's top card (the Supply view's Supply
  // card): pinned open, the carried subject cards folded to their entries.
  if (s.rest != null && s.present(s.rest)) return { ...cleared, [s.rest]: false, ...Object.fromEntries(subjects.filter((id) => id !== s.rest).map((id) => [id, true])) };
  // The departing box was the note (its open pin, `false`, stands on a non-subject slot) and this
  // lane has none: pin nothing (I1).
  if (Object.entries(s.overrides).some(([id, v]) => v === false && !isSubjectSlot(id))) return cleared;
  // EXACTLY ONE BOX (user, 2026-11-19: "both provider AND node card are opened"). The departing open
  // pin and the arriving default could name two different cards, and a pin on a card the arriving
  // lane does not hold could leave none: the card the reader opened survives when it stands here,
  // else the arriving default is the box, and every other subject folds.
  const open = subjects.find((id) => s.overrides[id] === false) ?? openDefaultOf(s);
  return { ...cleared, ...Object.fromEntries(subjects.map((id) => [id, id !== open])) };
}

/** WHAT FOLDING THE NOTE WRITES (user, 2026-11-09: "when we close the AI card … the actual called
 *  out subject should be shown"). The note is the box on arrival and the callout meanwhile names the
 *  subject under it — a register's seat, a chosen card — so the fold OPENS that card: the entry's pins
 *  drop, the note is pinned folded, and `next` (the focus the lane has without its note,
 *  `focusSlotId` with `noteAbsent`) is pinned open. With nothing under the note it only folds. */
export function overridesOnNoteFold(s: LaneCollapseState, note: string, next: string | null): Record<string, boolean | null> {
  return { ...overridesOnSelection(s), [note]: true, ...(next && next !== note && s.present(next) ? { [next]: false } : {}) };
}

/** WHAT THE NOTE'S STAND-DOWN WRITES (review 2026-10-29). A view is entered while its note is still
 *  being READ — the slot stands, reading — and the entry pins it open with every present subject
 *  card folded. If that read then answers `none` or `unavailable`, the notes slot leaves the lane
 *  and the pins alone would hold a lane of folded cards with NO BOX, a state nothing else can
 *  produce (the invariant `openBoxes` states), until the next selection moment dropped them. So
 *  when no notes slot is present and an open pin still stands on one — the entry's — every
 *  override is dropped and the auto rule governs: the focus rung opens. Nothing is written while
 *  the note stands, or when no such pin rests on it. */
export function overridesOnNoteStandDown(s: LaneCollapseState): Record<string, null> {
  if (s.lane.some((id) => !isSubjectSlot(id) && s.present(id))) return {};
  if (!Object.entries(s.overrides).some(([id, v]) => v === false && !isSubjectSlot(id))) return {};
  return overridesOnSelection(s);
}

/** The deepest card of the UNBROKEN RUN OF SUBJECT CARDS from the first present one (Inspector's
 *  next-rung step: the ghost directly below it opens its first child). The AI notes card tops the
 *  lane but is no subject, so it neither starts the run nor leaves a gap that ends it.
 *  `ghosted` says which empty slots the rail DRAWS (as a ghost): a slot that is neither present nor
 *  ghosted is not on screen at all — the Blocks register's block slot in the Snapshots register —
 *  so it is no gap either. Omitted, every empty slot is one. */
export function subjectRunEnd(lane: readonly string[], present: (id: string) => boolean, ghosted: (id: string) => boolean = () => true): string | null {
  let deepest: string | null = null;
  for (const id of lane) {
    if (!isSubjectSlot(id)) continue;
    if (!present(id) && !ghosted(id)) continue;
    if (present(id)) deepest = id;
    else if (deepest !== null) break;
  }
  return deepest;
}

/** THE ORDER THE LANE IS DRAWN IN (user, 2026-10-31, option B of four: a Node card "detached from
 *  the stack"). Chosen cards close up in lane order and the ghosts wait below them, so a ghost can
 *  never split the stack. The NEXT STEP's ghost (`stepIds[0]`, the deepest card's next rung) leads
 *  the ghosts — it opens that card's first child, so it belongs directly under the stack — but it
 *  never passes another ghost that is itself a step (`stepIds[1…]`: the Transaction blocks
 *  register's Block ghost, which opens the tick's first block — user, 2026-11-07: the node "sits
 *  above it"); those keep their lane place. The lane stays the one order of the ladder; this is only
 *  how it is laid out. */
export function displayOrder(lane: readonly string[], present: (id: string) => boolean, stepIds: readonly string[], foot: string | null = null): string[] {
  // THE LANE'S FOOT IS DRAWN LAST, card or ghost (user, 2026-11-20: "data blocks still has metagraph
  // card right under global snapshot" — a full rung carried in from Metagraph snapshots lost its
  // snapshot, which carried no data, and the Metagraph card closed up under the Global card while
  // the ghosts sank beneath it). The foot is a reading ABOUT the chain above (`laneFootOf`), so it
  // never closes up into a gap in that chain: the chain's own ghosts stand between them.
  if (foot && lane.includes(foot)) return [...displayOrder(lane.filter((id) => id !== foot), present, stepIds.filter((id) => id !== foot)), foot];
  const waiting = lane.filter((id) => !present(id));
  const primary = stepIds[0];
  const at = primary ? waiting.indexOf(primary) : -1;
  if (at < 0) return [...lane.filter(present), ...waiting];
  // The last step ghost ahead of the primary in the lane: the primary moves up to just after it.
  let floor = -1;
  for (let i = 0; i < at; i++) if (stepIds.includes(waiting[i]!)) floor = i;
  const rest = waiting.filter((id) => id !== primary);
  rest.splice(floor + 1, 0, primary);
  return [...lane.filter(present), ...rest];
}

/** The slice of the store a SELECTION MOMENT is made of. */
export interface SelectionKeyState {
  mode: Mode;
  filter: string;
  railNet: string | null;
  country: string | null;
  cohort: CohortSel | null;
  composition: CompositionSel | null;
  inspect: PickDescriptor | null;
  trendCursorMs: number | null;
  trendRange: { fromMs: number; toMs: number } | null;
  trendFocus: string | null;
  tickNet: TickNetSel | null;
  following: boolean;
  snap: { data: { ordinal: number } } | null;
  metaSnap: MetaSnapSel | null;
  /** The committed block (the Blocks register). Optional: every other caller has none. */
  block?: BlockSel | null;
  /** The committed data block (the Data blocks register). Optional likewise. */
  dataBlock?: DataBlockSel | null;
  /** The Snapshots view's register (2026-11-08): a switch is a new moment, so a hand-opened box in
   *  one register does not hold the next register's own card folded. Optional likewise. */
  ledgerRegister?: LedgerRegister;
  /** The Supply view's committed plant — a bracket and the part inside it. Optional likewise. */
  plantBracket?: BracketId | null;
  plantPart?: PartId | null;
}

/** THE SELECTION MOMENT — when this key changes, the rail's +/− overrides are dropped (after a view
 *  switch's grace window) and the auto "only the focus card is open" rule governs again. The
 *  overrides are scoped to ONE moment (user, 2026-08-02: they used to be permanent, in every view).
 *  Every committed subject is in it; the two live-advancing ordinals are guarded while following, so
 *  the heartbeat never drops the reader's +/−. */
export function railSelectionKey(s: SelectionKeyState): string {
  return [
    s.mode,
    s.filter,
    // A browsed network is a choice like a filter: without it the note a view was entered on stayed
    // pinned open beside the card (user, 2026-10-31: "the AI card does not collapse").
    s.railNet ?? "",
    s.country ?? "",
    s.cohort ? `${s.cohort.cc}|${s.cohort.city}|${s.cohort.isp}` : "",
    s.composition ? `${s.composition.netId}|${s.composition.key}` : "",
    s.inspect ? (hoverKeyOf(s.inspect) ?? "") : "",
    // HISTORY'S OWN SUBJECT (2026-09-19). Picking an instant is a new selection moment like any
    // other, and it has to be IN this key or the mode-entry snapshot pins the cursor card shut
    // forever: that snapshot writes `instant: true` on arrival (the slot is not yet present), and
    // nothing else in this view is a selection change that would drop it. Unguarded on purpose,
    // unlike the two live-advancing ordinals below — a cursor never advances by itself, and the
    // timeline writes it at most once per bucket.
    s.trendCursorMs ?? "",
    // …and the RANGE, the cursor's parent (2026-10-07), for the same reason.
    s.trendRange ? `${s.trendRange.fromMs}-${s.trendRange.toMs}` : "",
    // …and the PLANE FOCUS, which names the Metagraph card here (2026-10-07): a row click is a
    // new selection moment, or a fold override from before it keeps the card shut.
    s.trendFocus ?? "",
    // THE NETWORK COMMITTED INSIDE A PINNED TICK (review I2, 2026-10-27): a selection commit like
    // the plane focus. Missing, a step into the tick's network re-pinned the same ordinal and moved
    // nothing here, so a hand-opened notes box survived beside the arriving Metagraph card — two
    // boxes. A pinned tick's ordinal never advances, so it needs no follow guard.
    s.tickNet ? `${s.tickNet.metaId}@${s.tickNet.globalOrdinal}` : "",
    // While FOLLOWING, the auto-advancing ordinals are NOT a new selection moment — the heartbeat
    // must not drop the user's +/− overrides every ~4s (item 8; advanceSnap already keeps the
    // recency stack still for the same reason). Guards BOTH live-advanced cards: the global
    // (advanceSnap) AND the metagraph snapshot (advanceMetaSnap — found live 2026-08-08: its
    // unguarded ordinal re-materialized the focus card on every heartbeat in live metagraph mode).
    s.following ? (s.snap ? "live" : "") : (s.snap?.data.ordinal ?? ""),
    s.following ? (s.metaSnap ? "live" : "") : s.metaSnap ? `${s.metaSnap.metaId}:${s.metaSnap.ordinal}` : "",
    // THE BLOCK (2026-11-05): a commit like the tile's. Missing, a hand-opened Global snapshot box
    // stayed open beside the arriving Block card. Guarded while following like the two above (D3):
    // in the Blocks register LIVE advances the block itself (`advanceBlock`), and a heartbeat must
    // not drop the reader's +/−; a pinned block is a new moment.
    s.following ? (s.block ? "live" : "") : s.block ? `${s.block.chain}:${s.block.hash}` : "",
    // THE DATA BLOCK (user, 2026-11-08: "when I click a data block it does not collapse its parent
    // metagraph snapshot"): a commit like the block's. Missing, the ghost's own open override and a
    // hand-opened snapshot box survived the commit, and the Data block card arrived beside them. A
    // data block is picked — and since 2026-11-08 also ADVANCED by the Data blocks register's live
    // follow, so it takes the same follow guard (user, 2026-11-09: "Live mode, click the global
    // snapshot card, the callout leaves the global snapshot and goes to the sub-view's default card
    // anchor when a new live tick arrives" — the heartbeat's data block dropped the reader's open card).
    s.following ? (s.dataBlock ? "live" : "") : s.dataBlock ? `${s.dataBlock.snap.metaId}:${s.dataBlock.snap.ordinal}:${s.dataBlock.index}` : "",
    // THE REGISTER (user, 2026-11-08: entering Transaction blocks showed the Global snapshot card
    // where the block's was due): a switch is a new moment — the register seats its own box.
    s.ledgerRegister ?? "",
    // THE PLANT'S TWO RUNGS (2026-12-02, fix round 1 — the live check found two boxes): a bracket or a
    // part commit is a moment like any other. Missing, the Supply view's entry pin (its rest card held
    // open, `overridesOnViewEntry`) survived the commit and the committed rung's card opened beside it.
    s.plantBracket ?? "",
    s.plantPart ?? "",
  ].join("§");
}
