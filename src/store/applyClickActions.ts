// The ONE executor for the pick decision table (src/engine/domain/pickActions): every caller
// — the Engine's scene clicks, GeoExplore's country/node rows, LiveStrip's bars — applies its
// actions through here, so an action kind always maps to exactly one store effect. New action
// kinds get their effect HERE (and a test in applyClickActions.test.ts), never inline in a
// caller.
import { registerHasSubject } from "@/src/data/composition";
import { heldOut } from "@/src/engine/domain/viewNetwork";
import { useStore } from "./store";
import { finestRung } from "@/src/engine/domain/focusLadder";
import { registerSwitchActions, type ClickAction } from "@/src/engine/domain/pickActions";
import type { LedgerRegister } from "@/src/store/mode";
import { drawsDataBlocks, readsBlockWindow } from "@/src/engine/domain/viewPolicy";
import { snapshotIsSubject } from "@/src/data/ladderLevels";
import { REGISTER_SUBJECTS } from "@/src/data/ledgerMeasure";
import { tickBlockSnaps } from "@/src/data/blockWindow";
import { getBlockWindow } from "@/src/data/pastWindow";
import { is3D } from "@/src/engine/domain/viewTransition";
import { scrollToShow } from "@/src/engine/domain/trendStack";
import { viewNetwork } from "@/src/engine/domain/viewNetwork";
import type { MotionCause } from "@/src/store/store";

/** A released focus or a new filter turns the deck back to its front: under All that is the DAG
 *  (`deckOf`). One home, so no path can leave a rotation behind it. */
function turnDeckBack(st: ReturnType<typeof useStore.getState>): void {
  if (st.trendScroll) st.setTrendScroll(0);
  if (st.trendRotation) st.setTrendRotation(0);
}

export function applyClickActions(actions: ClickAction[], opts?: { quiet?: boolean; arrival?: boolean }): void {
  const st = useStore.getState();
  // `arrival` is a view entry committing a carried node's ancestry: every other commit is the reader.
  if (!opts?.arrival) st.noteReaderCommit();
  // Every commit states HOW it was reached (user, 2026-09-11 — the structural end of the
  // timer-based roll suppression): LOUD by default — a new subject announces itself with the
  // title roll — and QUIET only when the caller says so (the plank's first-child ∨, whose
  // gesture reads as the pile unfolding, not an arrival). CardHead freezes this per mount, so
  // a card mounting late off this commit still knows its provenance.
  st.setNavQuiet(opts?.quiet ?? false);
  for (const a of actions) {
    switch (a.kind) {
      case "filter":
        // A NEW LENS CLEARS WHAT WAS PICKED UNDER THE OLD ONE (user, 2026-10-07: "if I change the
        // filter … it should clear the details pane"): the metagraph snapshot and the network
        // picked inside a tick belonged to the previous lens. Every filter writer runs through
        // here, so the rule holds for all of them; a later step of the same click re-sets them.
        if (a.id !== st.filter) {
          if (st.metaSnap != null) st.setMetaSnap(null);
          if (st.tickNet != null) st.setTickNet(null);
          // …and History's plane focus, which names the Metagraph card and scopes RAW there (I6).
          if (st.trendFocus != null) st.setTrendFocus(null);
          turnDeckBack(st);
        }
        st.setFilter(a.id);
        // A committed network replaces a browsed one, after the write: on the same network the
        // view stands where it stood, so the Engine sees no change and the camera holds.
        if (st.railNet != null) st.setRailNet(null);
        // COMMITTING a filter in the ledger (re-)enters live mode (2026-08-08 — moved here
        // from FollowController's filter-dep effect, which fired AFTER any pin whose actions
        // included a filter change and stomped the pin: the release rule's step-to-"all" and
        // a cross-network pin's filter-first both hit it). As an ORDERED action effect it
        // composes correctly: a later {kind:"snapshot", follow:false} in the same click
        // re-decides, so pins win and bare commits go live.
        if (st.mode === "ledger") st.setFollowing(true);
        break;
      case "country":
        st.setCountry(a.cc);
        break;
      case "cohort":
        st.setCohort(a.sel);
        break;
      case "composition":
        st.setComposition(a.sel);
        break;
      case "inspect":
        st.setInspect(a.pick);
        break;
      case "snapshot":
        // Selecting a snapshot sets the card subject AND the follow state (live tip
        // re-follows, older pins — snapshotSelectActions); a CLEAR (pick null, follow
        // omitted) leaves following to the FollowController.
        if (a.follow !== undefined) st.setFollowing(a.follow);
        st.setSnap(a.pick);
        break;
      case "tickNet":
        // The network INSIDE the pinned tick — the ledger's Metagraph rung. One store effect, and
        // deliberately NOT the filter's: it never re-enters live (its builders pin the tick
        // themselves) and it never leaves the Snapshots view.
        st.setTickNet(a.sel);
        break;
      case "railNet":
        // The filter's own network is no browse: the view already stands on it. Another network is
        // none either, whichever surface asked: a filter holds the view (`viewNetwork.heldOut`).
        if (a.id == null || !heldOut(st.filter, a.id)) st.setRailNet(a.id === st.filter ? null : a.id);
        break;
      case "metaSnap":
        st.setMetaSnap(a.sel);
        break;
      case "block":
        // THE BLOCKS REGISTER'S SUBJECT — the one writer of `store.block` (rule 2). Its tick is
        // pinned by the table's own snapshot action ahead of it, never here.
        st.setBlock(a.sel);
        break;
      case "dataBlock":
        // THE DATA BLOCKS REGISTER'S SUBJECT — the one writer of `store.dataBlock` (rule 2).
        st.setDataBlock(a.sel);
        break;
      case "trendFocus":
        // THE HISTORY VIEW'S PLANE FOCUS — one store effect, plus the paging that makes it
        // visible. `stackPoses` moves nothing for a focus outside the visible window (its own
        // tested rule), so a plane the reader scrolled past would focus INVISIBLY: the window
        // pages to it first, by the minimum that brings it in. This is also the ONE place allowed
        // to read `trendIds` back — it is React's publish channel, off limits to components, and
        // the executor is neither React nor a second publisher.
        if (a.id !== null) {
          const scroll = scrollToShow(st.trendIds, a.id, st.trendScroll);
          if (scroll !== st.trendScroll) st.setTrendScroll(scroll);
        } else if (st.trendFocus != null) {
          turnDeckBack(st);
        }
        st.setTrendFocus(a.id);
        break;
      case "trendCursor":
        st.setTrendCursor(a.ms);
        break;
      case "plant":
        // THE SUPPLY VIEW'S PLANT — the one writer of `plantBracket`/`plantPart` (rule 2): both in
        // one write, the finest committed rung ranked so its card is the box.
        st.setPlant(a.bracket, a.part, a.side ?? null);
        break;
    }
  }
  // THE MOTION CAUSE, stamped ONCE per click (2026-09-26): the hint (`domain/motionHint.ts`) says
  // what the scene is doing while it answers this commit, and a click that carries several
  // actions (a filter plus the snapshot under it) is about its FINEST one — the last in the
  // table's coarse→fine order. Here rather than in the setters because a setter cannot tell a
  // commit from the housekeeping around it (the paging a focus asks for is not the gesture).
  const cause = motionCauseOf(actions);
  if (cause) st.setMotionCause(landingCause(cause, useStore.getState()));
}

/** A RELEASE names where the camera LANDS, in the same words a select uses (user, 2026-09-26:
 *  "don't say 'stepping back', use the same language as when stepping in"): deselecting a node
 *  under a committed network is "Framing Dor Technologies", exactly what the network row says.
 *  The landing rung is the finest one still active AFTER the writes, so it is read off the store
 *  here rather than inferred from the actions. Releases that already name their destination
 *  (a country, a snapshot, a tile) keep their own sentence. */
function landingCause(cause: MotionCause, st: ReturnType<typeof useStore.getState>): MotionCause {
  const release =
    (cause.kind === "node" && cause.title === null) ||
    (cause.kind === "cohort" && !cause.on) ||
    (cause.kind === "composition" && !cause.on);
  if (!release || !is3D(st.mode)) return cause;
  const level = finestRung(st.mode, {
    inspectIsNode: !!st.inspect && (st.inspect.kind === "l0" || st.inspect.kind === "l1" || st.inspect.kind === "metanode"),
    cohort: st.cohort,
    composition: st.composition,
    country: st.country,
    filter: viewNetwork(st),
    plantBracket: st.plantBracket,
    plantPart: st.plantPart,
  });
  return { kind: "rung", level };
}

/** The cause the hint names for a click — the finest action's, or null for a click that moves nothing. */
function motionCauseOf(actions: readonly ClickAction[]): MotionCause | null {
  for (let i = actions.length - 1; i >= 0; i--) {
    const a = actions[i]!;
    switch (a.kind) {
      case "filter": return { kind: "filter", id: a.id };
      case "country": return { kind: "country", cc: a.cc };
      case "cohort": return { kind: "cohort", on: a.sel != null };
      case "composition": return { kind: "composition", on: a.sel != null };
      case "inspect": return { kind: "node", title: a.pick?.title ?? null, sub: a.pick?.sub ?? null };
      case "snapshot": return { kind: "snapshot", ordinal: a.pick?.data.ordinal ?? null };
      // The tick-local network frames the same subject a committed network does, so it speaks
      // the filter's sentence ("Framing Dor Technologies").
      case "tickNet": return { kind: "filter", id: a.sel?.metaId ?? "all" };
      case "railNet": return { kind: "network", id: viewNetwork(useStore.getState()) };
      case "metaSnap": return a.sel ? { kind: "metaSnap", metaId: a.sel.metaId, ordinal: a.sel.ordinal } : { kind: "metaSnap", metaId: null };
      case "block": return { kind: "block", on: a.sel != null };
      case "dataBlock": return { kind: "dataBlock", on: a.sel != null };
      case "trendFocus": return { kind: "focus", id: a.id };
      // A cursor step moves no scene — the planes' line and the card answer it.
      case "trendCursor": return null;
      // The plant's finest rung the commit leaves standing: the part, else its bracket, else none.
      case "plant": return { kind: "plant", level: a.part ? "part" : a.bracket ? "bracket" : null };
    }
  }
  return null;
}

/** SWITCH THE SNAPSHOTS VIEW'S REGISTER (the one door: the footer, the URL and the tour all come
 *  here). A register is a setting, but it RELEASES what the one it leaves drew and the other cannot
 *  (`registerSwitchActions`), so the release goes through the executor BEFORE the field is set. The
 *  store's own setter cannot do it: the executor imports the store, and the store importing it back
 *  would be a cycle. The hover preview of a block goes with its register (a channel, not a commit);
 *  the pin and the committed network stay. */
export function switchLedgerRegister(to: LedgerRegister): void {
  const st = useStore.getState();
  if (st.ledgerRegister === to) return;
  // Whether the held metagraph snapshot is a subject the register entered draws (`REGISTER_SUBJECTS`):
  // judged against the exact read and the block window the store and the window singleton hold.
  // A register whose subjects come from a layer the filtered network does not run (`registerHasSubject`:
  // DED runs no cL1, so Transaction blocks has nothing under it) holds no snapshot either — but never
  // one whose subjects are every anchored snapshot (`REGISTER_SUBJECTS` "all": Data blocks; review) — its window is never read, so
  // the snapshot test would answer "unknown" and keep the one the previous register's follow seated,
  // and the scene labelled it (user, 2026-11-29: "clicking the transaction blocks button shows a
  // metagraph anchor").
  const ms = st.metaSnap;
  const isSubject = !ms
    ? undefined
    : REGISTER_SUBJECTS[to] !== "all" && !registerHasSubject(to, st.filter, st.metaList)
      ? false
      : snapshotIsSubject(REGISTER_SUBJECTS[to], ms, st.snapshotExact[ms.globalOrdinal]?.rows.find((r) => r.metaId === ms.metaId && r.ordinal === ms.ordinal), tickBlockSnaps(getBlockWindow(), ms.globalOrdinal));
  const actions = registerSwitchActions(to, { block: st.block, metaSnap: st.metaSnap, dataBlock: st.dataBlock }, isSubject);
  if (actions.length) applyClickActions(actions);
  // Only Transaction blocks draws a block, so every other register drops its hover preview.
  if (!readsBlockWindow(to) && st.hoverBlock) st.setHoverBlock(null);
  // …and only Data blocks draws a data block's mark.
  if (!drawsDataBlocks(to) && st.hoverDataBlock) st.setHoverDataBlock(null);
  st.setLedgerRegister(to);
}
