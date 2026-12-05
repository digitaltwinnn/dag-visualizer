import { describe, it, expect } from "vitest";
import {
  boxedSlotOf, displayOrder, isCollapsed, openBoxes, openDefaultOf, overridesOnNoteFold, overridesOnNoteStandDown, overridesOnSelection, overridesOnViewEntry, railSelectionKey, subjectRunEnd,
  type LaneCollapseState, type SelectionKeyState,
} from "@/components/railCollapse";
import { detailsCards, entryRestOf, focusSlotId, ladderSlotIds, laneFootOf, type RailManifestState } from "@/components/railCards";
import type { PickDescriptor } from "@/src/data/types";

// THE RAIL'S COLLAPSE MACHINE BY OUTCOME (review M5, 2026-10-27). Each case builds the rail state the
// way Inspector does — the manifest's presence, `focusSlotId`, the store's overrides — and checks the
// one invariant the grammar rests on: whenever a lane card is present, EXACTLY ONE is the open box.
// I1 and I2 are the two ways the AI notes card (R57) broke it, driven through here end to end.

const snapPick = { kind: "snapshot", data: { ordinal: 42 } } as unknown as Extract<PickDescriptor, { kind: "snapshot" }>;
const nodePick = { kind: "metanode", node: { ip: "9.9.9.9" }, meta: { id: "dor" } } as unknown as PickDescriptor;

const manifest = (over: Partial<RailManifestState>): RailManifestState => ({
  mode: "hyper",
  filter: "all",
  inspect: null,
  snap: null,
  country: null,
  cohort: null,
  composition: null,
  selNodesCount: 10,
  filterLabel: null,
  noteAbsent: false,
  ...over,
});

type Overrides = Record<string, boolean | undefined>;
/** The rail state Inspector derives for this store slice and these overrides. */
function rail(m: RailManifestState, overrides: Overrides = {}, selStack: readonly string[] = []): LaneCollapseState {
  const cards = detailsCards(m);
  const present = (id: string) => cards.find((c) => c.id === id)?.present ?? false;
  return { lane: ladderSlotIds(m.mode), present, focusId: focusSlotId({ ...m, selStack }), overrides, rest: entryRestOf(m.mode) };
}
/** `store.setRailCollapseMany`: null deletes, a boolean sets. */
function apply(o: Overrides, writes: Record<string, boolean | null>): Overrides {
  const out = { ...o };
  for (const [id, v] of Object.entries(writes)) {
    if (v === null) delete out[id];
    else out[id] = v;
  }
  return out;
}
/** The rail's own accordion: open `id`, fold the other present lane cards (`openRailCard`). */
function openByHand(s: LaneCollapseState, id: string): Overrides {
  const folds = s.lane.filter((x) => x !== id && s.present(x));
  return { ...s.overrides, ...Object.fromEntries(folds.map((x) => [x, true])), [id]: false };
}

describe("the default box", () => {
  it("at rest the AI notes card is the one box (R57)", () => {
    const s = rail(manifest({}));
    expect(openDefaultOf(s)).toBe("notes");
    expect(openBoxes(s)).toEqual(["notes"]);
  });
  it("a subject card takes the box; the note rests folded above it", () => {
    const s = rail(manifest({ filter: "dor" }), {}, ["network"]);
    expect(openBoxes(s)).toEqual(["context"]);
    expect(isCollapsed(s, "notes")).toBe(true);
  });
  it("Snapshots: the LIVE tick leaves the note the box (R70); a PINNED tick takes it, under a folded note", () => {
    const live = rail(manifest({ mode: "ledger", snap: snapPick }));
    expect(boxedSlotOf(live)).toBe("notes");
    expect(openBoxes(live)).toEqual(["notes"]);
    const pinned = rail(manifest({ mode: "ledger", snap: snapPick }), {}, ["snap"]);
    expect(boxedSlotOf(pinned)).toBe("snap");
    expect(openBoxes(pinned)).toEqual(["snap"]);
  });
  it("History: the window's range and the front plane leave the note the box (R70); a brushed range takes it", () => {
    const rest = rail(manifest({ mode: "trend", trendFront: "dag" }));
    expect(openBoxes(rest)).toEqual(["notes"]);
    const brushed = rail(manifest({ mode: "trend", trendFront: "dag", trendRange: { fromMs: 1, toMs: 2 } }), {}, ["range"]);
    expect(openBoxes(brushed)).toEqual(["range"]);
  });
  it("opening the notes entry by hand makes it the one box", () => {
    const before = rail(manifest({ filter: "dor" }), {}, ["network"]);
    const s = { ...before, overrides: openByHand(before, "notes") };
    expect(openBoxes(s)).toEqual(["notes"]);
  });
});

describe("a view switch (`overridesOnViewEntry`)", () => {
  // R78 (user, 2026-10-29): a view is entered on its note — filtered or not, the note is the one
  // box on arrival and the carried subject cards fold to their entries beneath it.
  it.each(["geo", "ledger", "trend"] as const)("R78: a committed network arrives in %s on the note, the subject cards folded, exactly one box", (to) => {
    const hyper = rail(manifest({ filter: "dor" }), {}, ["network"]);
    // The effect runs on the first render of the NEW view, with the departing overrides.
    const arriving = (o: Overrides) => rail(manifest({ mode: to, filter: "dor", ...(to === "ledger" ? { snap: snapPick } : {}) }), o, ["snap", "network"]);
    const after = apply(hyper.overrides, overridesOnViewEntry(arriving(hyper.overrides)));
    expect(openBoxes(arriving(after))).toEqual(["notes"]);
    expect(isCollapsed(arriving(after), "context")).toBe(true);
  });
  it("R78: a subject box the reader opened by hand still yields to the note on arrival (supersedes EXPANDED STATE SURVIVES A VIEW SWITCH there)", () => {
    const m = manifest({ filter: "dor", inspect: nodePick });
    const hyper = rail(m, {}, ["node", "network"]);
    const opened = openByHand(hyper, "context");
    const arriving = (o: Overrides) => rail({ ...m, mode: "geo" }, o, ["node", "network"]);
    const after = apply(opened, overridesOnViewEntry(arriving(opened)));
    expect(openBoxes(arriving(after))).toEqual(["notes"]);
    expect(isCollapsed(arriving(after), "node")).toBe(true);
  });
  it("R78: the arrival pins are a selection moment's to drop — a click after it opens its own card and the note folds", () => {
    const geo = rail(manifest({ mode: "geo", filter: "dor" }), {}, ["network"]);
    const pinned = apply({}, overridesOnViewEntry(geo));
    expect(openBoxes(rail(manifest({ mode: "geo", filter: "dor" }), pinned, ["network"]))).toEqual(["notes"]);
    const clicked = rail(manifest({ mode: "geo", filter: "dor", country: "DE" }), pinned, ["country", "network"]);
    const dropped = apply(pinned, overridesOnSelection(clicked));
    expect(openBoxes(rail(manifest({ mode: "geo", filter: "dor", country: "DE" }), dropped, ["country", "network"]))).toEqual(["country"]);
  });
  it("R78: at Snapshots' entry the note stands alone and is pinned open; the late live tick lands folded under it, and a pinned tick still takes the box once the pins drop", () => {
    const entry = rail(manifest({ mode: "ledger" }));
    const after = apply({}, overridesOnViewEntry(entry));
    expect(after.notes).toBe(false);
    expect(openBoxes(rail(manifest({ mode: "ledger", snap: snapPick }), after))).toEqual(["notes"]);
    const pinnedTick = rail(manifest({ mode: "ledger", snap: snapPick }), after, ["snap"]);
    expect(openBoxes(rail(manifest({ mode: "ledger", snap: snapPick }), apply(after, overridesOnSelection(pinnedTick)), ["snap"]))).toEqual(["snap"]);
  });
  // User, 2026-11-09: "each sub-view should do the same" — a register is entered on its note like a
  // view; its live subject lands a beat later, unpinned, and the auto rule folds it under the note.
  it("a register is entered on its note: the note alone, then the live block lands folded beneath it", () => {
    const block = { chain: "dag", hash: "h", ordinal: 42, anchorOrd: 42 };
    const blocks = (over: Partial<RailManifestState>) => manifest({ mode: "ledger", ledgerRegister: "blocks", ...over });
    const hyper = rail(manifest({}), {});
    const after = apply(hyper.overrides, overridesOnViewEntry(rail(blocks({}), hyper.overrides)));
    expect(openBoxes(rail(blocks({}), after))).toEqual(["notes"]);
    expect(openBoxes(rail(blocks({ snap: snapPick, block }), after))).toEqual(["notes"]);
  });
  it("without a note (none for the subject), a subject box the reader opened survives the switch, and nothing is pinned when the departing box was no subject", () => {
    const m = manifest({ filter: "dor", inspect: nodePick, noteAbsent: true });
    const hyper = rail(m, {}, ["node", "network"]);
    const opened = openByHand(hyper, "context");
    const arriving = (o: Overrides) => rail({ ...m, mode: "geo" }, o, ["node", "network"]);
    expect(openBoxes(arriving(apply(opened, overridesOnViewEntry(arriving(opened)))))).toEqual(["context"]);
    // The departing box was the note (in a view that had one); the arriving view has none: no pin, the auto rule.
    const withNote = rail(manifest({ filter: "dor" }), {}, ["network"]);
    const noteOpen = openByHand(withNote, "notes");
    const arrivingBare = (o: Overrides) => rail(manifest({ mode: "geo", filter: "dor", noteAbsent: true }), o, ["network"]);
    expect(openBoxes(arrivingBare(apply(noteOpen, overridesOnViewEntry(arrivingBare(noteOpen)))))).toEqual(["context"]);
  });
  // User, 2026-11-19: "open de node card, go back to geo: both provider AND node card are opened". The
  // departing open pin and the arriving default named two different cards, and both were pinned open.
  const geoNode = (over: Partial<RailManifestState> = {}) =>
    manifest({ mode: "geo", inspect: nodePick, country: "DE", cohort: { cc: "DE", city: null, isp: "Hetzner" }, noteAbsent: true, ...over });
  it("without a note, a card the reader opened by hand survives as the ONE box, even where the arriving default is another card", () => {
    const departing: Overrides = { context: true, composition: true, node: false };
    const arriving = (o: Overrides) => rail(geoNode(), o, ["cohort", "country", "node"]);
    expect(openBoxes(arriving(apply(departing, overridesOnViewEntry(arriving(departing)))))).toEqual(["node"]);
  });
  it("without a note, a hand-opened card the arriving lane does not hold leaves the arriving default the box, never none", () => {
    // Hypergraph's Composition opened by hand, the node folded: Geography has no composition slot.
    const departing: Overrides = { context: true, composition: false, node: true };
    const arriving = (o: Overrides) => rail(geoNode(), o, ["node", "cohort", "country"]);
    expect(openBoxes(arriving(apply(departing, overridesOnViewEntry(arriving(departing)))))).toEqual(["node"]);
  });
});

// User, 2026-11-09: "when we close the AI card … the actual called out subject should be shown".
describe("folding the note (`overridesOnNoteFold`)", () => {
  const block = { chain: "dag", hash: "h", ordinal: 42, anchorOrd: 42 };
  const blocks = manifest({ mode: "ledger", ledgerRegister: "blocks", snap: snapPick, block });
  it("opens the card under it — the register's seat — and drops the entry's pins: one box, the subject's", () => {
    const entered = apply({}, overridesOnViewEntry(rail(blocks, {})));
    const r = rail(blocks, entered);
    expect(openBoxes(r)).toEqual(["notes"]);
    const folded = apply(entered, overridesOnNoteFold(r, "notes", "block"));
    expect(openBoxes(rail(blocks, folded))).toEqual(["block"]);
    expect(folded.notes).toBe(true);
  });
  it("with nothing under the note (or the note itself named) it only folds", () => {
    const r = rail(manifest({ mode: "ledger" }), { notes: false });
    expect(overridesOnNoteFold(r, "notes", null)).toEqual({ notes: true });
    expect(overridesOnNoteFold(r, "notes", "notes")).toEqual({ notes: true });
  });
});

describe("the note's stand-down (`overridesOnNoteStandDown`)", () => {
  it("a view entered while its note is read pins the note open and the subjects folded; when the read then answers none, the pins drop and the focus rung is the box", () => {
    const m = manifest({ filter: "dor", inspect: nodePick });
    const arrive = (o: Overrides, over: Partial<RailManifestState> = {}) => rail({ ...m, mode: "geo", ...over }, o, ["node", "network"]);
    const pinned = apply({}, overridesOnViewEntry(arrive({})));
    expect(openBoxes(arrive(pinned))).toEqual(["notes"]);
    // The read answers none: the notes slot leaves the lane, and the pins alone leave NO box.
    const standDown = arrive(pinned, { noteAbsent: true });
    expect(openBoxes(standDown)).toEqual([]);
    const after = arrive(apply(pinned, overridesOnNoteStandDown(standDown)), { noteAbsent: true });
    expect(after.focusId).not.toBeNull();
    expect(openBoxes(after)).toEqual([after.focusId]);
  });

  it("writes nothing while the note stands, and nothing when no open pin rests on the notes slot", () => {
    const m = manifest({ filter: "dor", inspect: nodePick });
    expect(overridesOnNoteStandDown(rail(m, { node: true }, ["node", "network"]))).toEqual({});
    expect(overridesOnNoteStandDown(rail({ ...m, noteAbsent: true }, { node: true }, ["node", "network"]))).toEqual({});
    expect(overridesOnNoteStandDown(rail({ ...m, noteAbsent: true }, {}, ["node", "network"]))).toEqual({});
  });
});

describe("a new selection moment (`railSelectionKey` + `overridesOnSelection`)", () => {
  const key = (over: Partial<SelectionKeyState>): string =>
    railSelectionKey({
      mode: "ledger", filter: "all", railNet: null, country: null, cohort: null, composition: null, inspect: null,
      trendCursorMs: null, trendRange: null, trendFocus: null, tickNet: null, following: false, snap: snapPick, metaSnap: null,
      ...over,
    });

  // I2 (review, 2026-10-27): a pinned tick, the notes entry opened by hand, then a step into one of
  // the tick's networks. The step re-pins the same ordinal, so without `tickNet` in the key nothing
  // moved, the overrides survived, and the note stayed open beside the arriving Metagraph card.
  it("I2: a network committed inside the pinned tick is a new moment, and the rail lands on one box", () => {
    const tickNet = { metaId: "dor", globalOrdinal: 42 };
    expect(key({ tickNet })).not.toBe(key({}));
    const pinned = rail(manifest({ mode: "ledger", snap: snapPick }), {}, ["snap"]);
    const opened = openByHand(pinned, "notes");
    const stepped = (o: Overrides) => rail(manifest({ mode: "ledger", snap: snapPick, tickNet }), o, ["network", "snap"]);
    // The failure the key change prevents: kept overrides leave two boxes.
    expect(openBoxes(stepped(opened))).toEqual(["notes", "context"]);
    const after = apply(opened, overridesOnSelection({ overrides: opened }));
    expect(openBoxes(stepped(after))).toEqual(["context"]);
  });
  it("a data block's commit is a new selection moment, and so is its neighbour (user, 2026-11-08: the snapshot box stayed open)", () => {
    const snap = { metaId: "dor", ordinal: 7, hash: "h", globalOrdinal: 42, ts: "t" };
    const d1 = { snap, index: 0, digest: "d1", updates: 3, kinds: {}, signers: 1, bytes: 10 } as unknown as NonNullable<SelectionKeyState["dataBlock"]>;
    const d2 = { ...d1, index: 1 };
    expect(key({ dataBlock: d1 })).not.toBe(key({}));
    expect(key({ dataBlock: d2 })).not.toBe(key({ dataBlock: d1 }));
  });
  // User, 2026-11-09: in Data blocks, live, the reader opened the Global snapshot card and the next
  // tick's data block dropped it — the callout fell back to the register's seat.
  it("while following in Data blocks, the live DATA BLOCK advancing is not a new moment; a pinned one's is", () => {
    const d1 = { snap: { metaId: "dor", ordinal: 7, hash: "h", globalOrdinal: 42, ts: "t" }, index: 0 } as unknown as NonNullable<SelectionKeyState["dataBlock"]>;
    const d2 = { snap: { metaId: "dor", ordinal: 8, hash: "h2", globalOrdinal: 43, ts: "t2" }, index: 0 } as unknown as NonNullable<SelectionKeyState["dataBlock"]>;
    expect(key({ following: true, dataBlock: d1 })).toBe(key({ following: true, dataBlock: d2 }));
    expect(key({ following: false, dataBlock: d1 })).not.toBe(key({ following: false, dataBlock: d2 }));
  });
  it("while following, the live ordinals are not a new moment", () => {
    expect(key({ following: true, snap: snapPick })).toBe(key({ following: true, snap: { data: { ordinal: 43 } } }));
    expect(key({ following: false, snap: snapPick })).not.toBe(key({ following: false, snap: { data: { ordinal: 43 } } }));
  });
  it("while following in the Blocks register, the live BLOCK advancing is not a new moment either (D3); a pinned block's is", () => {
    const a = { chain: "dag", hash: "a", ordinal: 1, anchorOrd: 1 };
    const b = { ...a, hash: "b" };
    expect(key({ following: true, block: a })).toBe(key({ following: true, block: b }));
    expect(key({ following: false, block: a })).not.toBe(key({ following: false, block: b }));
  });
  it("clears every standing override", () => {
    expect(overridesOnSelection({ overrides: { notes: false, snap: true } })).toEqual({ notes: null, snap: null });
  });
});

describe("subjectRunEnd — the run the next-rung step reads", () => {
  it("skips the notes slot: it neither starts the run nor ends it", () => {
    const present = (ids: string[]) => (id: string) => ids.includes(id);
    expect(subjectRunEnd(ladderSlotIds("hyper"), present(["notes", "context"]))).toBe("context");
    expect(subjectRunEnd(ladderSlotIds("ledger"), present(["notes", "snap"]))).toBe("snap");
    expect(subjectRunEnd(ladderSlotIds("hyper"), present(["notes"]))).toBeNull();
    // A gap after the run still ends it.
    expect(subjectRunEnd(ladderSlotIds("geo"), present(["notes", "context", "node"]))).toBe("context");
  });
  it("a slot the rail does not draw at all is no gap: the Snapshots register's block slot", () => {
    const metaSnap = { metaId: "dor", ordinal: 7, hash: "h", globalOrdinal: 42, ts: "t" };
    const m = manifest({ mode: "ledger", filter: "dor", snap: snapPick, metaSnap, inspect: nodePick, noteAbsent: true });
    const cards = detailsCards(m);
    const present = (id: string) => cards.find((c) => c.id === id)?.present ?? false;
    const ghosted = (id: string) => cards.find((c) => c.id === id)?.hint != null;
    for (const id of ["snap", "metaSnap", "context"]) expect(present(id), id).toBe(true);
    expect(present("block") || ghosted("block")).toBe(false);
    // The run passes the undrawn block and data block slots to the Metagraph card at the foot.
    expect(subjectRunEnd(ladderSlotIds("ledger"), present, ghosted)).toBe("context");
    // In the Blocks register the same empty slot is a ghost, so it is a gap there.
    const b = detailsCards({ ...m, ledgerRegister: "blocks" });
    expect(subjectRunEnd(ladderSlotIds("ledger"), (id) => b.find((c) => c.id === id)?.present ?? false, (id) => b.find((c) => c.id === id)?.hint != null)).toBe("metaSnap");
  });
});

// GHOSTS SINK (user, 2026-10-31, option B of four): a ghost holding its ladder slot could sit above
// a real card and split the stack, so the chosen cards close up and the ghosts wait below them. The
// ghost that is the next step leads them: the slot under the deepest card is where a step is drawn.
describe("displayOrder", () => {
  const present = (ids: string[]) => (id: string) => ids.includes(id);
  const geo = ladderSlotIds("geo");
  it("draws the chosen cards first, in lane order, then the ghosts", () => {
    expect(displayOrder(geo, present(["notes", "country"]), [])).toEqual(["notes", "country", "context", "cohort", "node"]);
  });
  it("the next step's ghost leads the ghosts", () => {
    expect(displayOrder(geo, present(["notes", "country"]), ["cohort"])).toEqual(["notes", "country", "cohort", "context", "node"]);
  });
  it("closes a gap in the stack", () => {
    const lane = ladderSlotIds("ledger");
    expect(displayOrder(lane, present(["notes", "snap", "dataBlock"]), ["metaSnap"])).toEqual(["notes", "snap", "dataBlock", "metaSnap", "block", "context"]);
  });
  it("the next step never passes another step ghost: the Block ghost keeps its place under the snapshot", () => {
    const lane = ladderSlotIds("ledger");
    expect(displayOrder(lane, present(["notes", "snap", "context"]), ["metaSnap", "block"])).toEqual(["notes", "snap", "context", "metaSnap", "block", "dataBlock"]);
    expect(displayOrder(lane, present(["notes", "snap"]), ["metaSnap", "block", "context"])).toEqual(["notes", "snap", "metaSnap", "block", "dataBlock", "context"]);
    expect(displayOrder(lane, present(["notes", "snap"]), ["dataBlock", "block"])).toEqual(["notes", "snap", "metaSnap", "block", "dataBlock", "context"]);
    // The Metagraph ghost's own step never climbs past a step ghost above it in the lane.
    expect(displayOrder(lane, present(["notes", "snap", "metaSnap"]), ["context", "block"])).toEqual(["notes", "snap", "metaSnap", "block", "context", "dataBlock"]);
  });
  it("the lane's FOOT is drawn last, card or ghost — never closed up into a gap in the chain above (2026-11-20)", () => {
    const lane = ladderSlotIds("ledger");
    const foot = laneFootOf("ledger");
    expect(foot).toBe("context");
    // A full rung carried into Data blocks loses its snapshot (it carried no data): the Metagraph card
    // stays under the chain's ghosts rather than closing up under the Global card.
    expect(displayOrder(lane, present(["notes", "snap", "context"]), ["metaSnap"], foot)).toEqual(["notes", "snap", "metaSnap", "block", "dataBlock", "context"]);
    // The foot's own ghost step never climbs above the chain's ghosts either.
    expect(displayOrder(lane, present(["notes", "snap", "metaSnap"]), ["context", "block"], foot)).toEqual(["notes", "snap", "metaSnap", "block", "dataBlock", "context"]);
    // The live follow's full chain: the foot ghost waits last.
    expect(displayOrder(lane, present(["notes", "snap", "metaSnap", "dataBlock"]), ["context"], foot)).toEqual(["notes", "snap", "metaSnap", "dataBlock", "block", "context"]);
    // Lanes with no foot are untouched.
    expect(laneFootOf("geo")).toBeNull();
    expect(laneFootOf("hyper")).toBeNull();
    expect(laneFootOf("trend")).toBeNull();
  });
  it("is the lane itself with nothing chosen, and with everything", () => {
    expect(displayOrder(geo, present([]), [])).toEqual(geo);
    expect(displayOrder(geo, present(geo), [])).toEqual(geo);
  });
});

// A BROWSED NETWORK IS A CHOICE (user, 2026-10-31: "the AI card does not collapse"): arriving in a
// view pins the note open, and only a new selection moment drops that pin.
describe("railSelectionKey and the browsed network", () => {
  const state = { mode: "hyper", filter: "all", railNet: null, country: null, cohort: null, composition: null, inspect: null, trendCursorMs: null, trendRange: null, trendFocus: null, tickNet: null, following: false, snap: null, metaSnap: null } as SelectionKeyState;
  it("browsing a network is a new moment, and so is each swipe", () => {
    const rest = railSelectionKey(state);
    const dag = railSelectionKey({ ...state, railNet: "dag" });
    expect(dag).not.toBe(rest);
    expect(railSelectionKey({ ...state, railNet: "dor" })).not.toBe(dag);
  });
});

// THE BLOCK CARD (the Blocks register, 2026-11-05): a block commit pins its tick and commits the
// block, and the block's card is the box — under a folded Global snapshot entry, the note folded
// above both. And the commit is a selection moment, so a hand-opened card above does not stay open
// beside it.
describe("a block commit opens its card", () => {
  const block = { chain: "dag", hash: "abc", ordinal: 42, anchorOrd: 42 };
  const blocks = (over: Partial<RailManifestState> = {}) => manifest({ mode: "ledger", ledgerRegister: "blocks", snap: snapPick, ...over });
  it("the block slot is the box", () => {
    const s = rail(blocks({ block }), {}, ["block", "snap"]);
    expect(openBoxes(s)).toEqual(["block"]);
    expect(boxedSlotOf(s)).toBe("block");
    expect(isCollapsed(s, "snap")).toBe(true);
    expect(isCollapsed(s, "notes")).toBe(true);
  });
  it("it stands under the Global snapshot card, ahead of every ghost", () => {
    const s = rail(blocks({ block }), {}, ["block", "snap"]);
    const order = displayOrder(s.lane, s.present, []);
    expect(order.slice(0, 3)).toEqual(["notes", "snap", "block"]);
  });
  it("the commit is a new selection moment, and so is another block", () => {
    const key = (b: typeof block | null): string =>
      railSelectionKey({
        mode: "ledger", filter: "all", railNet: null, country: null, cohort: null, composition: null, inspect: null,
        trendCursorMs: null, trendRange: null, trendFocus: null, tickNet: null, following: false, snap: snapPick, metaSnap: null, block: b,
      });
    expect(key(block)).not.toBe(key(null));
    expect(key({ ...block, hash: "def" })).not.toBe(key(block));
  });
  it("with the box opened by hand on the tick, the commit's moment drops the pin and the block opens", () => {
    const before = rail(blocks(), {}, ["snap"]);
    const opened = openByHand(before, "snap");
    const after = rail(blocks({ block }), opened, ["block", "snap"]);
    const dropped = apply(opened, overridesOnSelection(after));
    expect(openBoxes(rail(blocks({ block }), dropped, ["block", "snap"]))).toEqual(["block"]);
  });
});

// THE SUPPLY VIEW'S LANE (2026-12-02; the live check's two boxes, fix round 1). The Supply card is the
// lane's REST card (`LANE_REST.supply`): the box only while nothing finer is committed. A view switch
// with no note pins the departing box's state on the present subject cards — the Supply card open —
// and the plant's two rungs were missing from the selection key, so a commit was no new moment, the
// pin stood, and the committed rung's card opened beside it.
describe("the Supply view: the rest card yields the box to a committed rung", () => {
  const supply = (over: Partial<RailManifestState> = {}) => manifest({ mode: "supply", noteAbsent: true, ...over });
  const keyOf = (over: Partial<SelectionKeyState>): string =>
    railSelectionKey({
      mode: "supply", filter: "all", railNet: null, country: null, cohort: null, composition: null, inspect: null,
      trendCursorMs: null, trendRange: null, trendFocus: null, tickNet: null, following: false, snap: null, metaSnap: null,
      ...over,
    });
  it("with nothing committed the box is the Supply card", () => {
    const s = rail(supply());
    expect(openBoxes(s)).toEqual(["supply"]);
  });
  it("a committed bracket is the box; the Supply card rests as an entry above it", () => {
    const s = rail(supply({ plantBracket: "community" }), {}, ["bracket"]);
    expect(openBoxes(s)).toEqual(["bracket"]);
    expect(isCollapsed(s, "supply")).toBe(true);
  });
  it("a committed part is the box; the Supply and bracket cards are entries", () => {
    const s = rail(supply({ plantBracket: "community", plantPart: "liq.community" }), {}, ["part", "bracket"]);
    expect(openBoxes(s)).toEqual(["part"]);
    expect(isCollapsed(s, "supply")).toBe(true);
    expect(isCollapsed(s, "bracket")).toBe(true);
  });
  it("a plant commit is a new selection moment, and so is each step to another bracket or part", () => {
    const rest = keyOf({});
    const bracket = keyOf({ plantBracket: "community" });
    const part = keyOf({ plantBracket: "community", plantPart: "liq.community" });
    expect(bracket).not.toBe(rest);
    expect(part).not.toBe(bracket);
    expect(keyOf({ plantBracket: "team" })).not.toBe(bracket);
    expect(keyOf({ plantBracket: "community", plantPart: "stk.community" })).not.toBe(part);
  });
  it("entered with the Supply card pinned open, a part commit drops the pin and lands on one box (the live check)", () => {
    // The view entry while no note stands (none written yet) pins the present subject: the Supply card open.
    const entered = apply({}, overridesOnViewEntry(rail(supply())));
    expect(entered).toEqual({ supply: false, deck: true });
    const held = supply({ plantBracket: "community", plantPart: "liq.community" });
    // The failure: the pin kept, two boxes.
    expect(openBoxes(rail(held, entered, ["part", "bracket"]))).toEqual(["supply", "part"]);
    // The commit is a new moment (the key moved), so the pins drop and the auto rule governs.
    const dropped = apply(entered, overridesOnSelection({ overrides: entered }));
    expect(openBoxes(rail(held, dropped, ["part", "bracket"]))).toEqual(["part"]);
  });
  it("a node carried in from another view enters on the Supply card, and its cards do not stand", () => {
    const m = supply({ inspect: nodePick, filter: "dor" });
    const geo = rail(manifest({ mode: "geo", inspect: nodePick, filter: "dor", noteAbsent: true }), {}, ["node", "network"]);
    const arriving = (o: Overrides) => rail(m, o, ["node", "network"]);
    // Without the rest rule the node card, the finest present, would be the box.
    const after = apply(geo.overrides, overridesOnViewEntry(arriving(geo.overrides)));
    expect(openBoxes(arriving(after))).toEqual(["supply"]);
    // The Supply lane holds no Node and no Metagraph card (user, 2026-12-04).
    const cards = detailsCards({ ...m, selNodesCount: 0, filterLabel: null });
    for (const id of ["node", "context"]) expect(cards.find((c) => c.id === id)!.present).toBe(false);
  });
  it("a view with a note is entered on the note, never on a rest card — the Supply view too, since its note (2026-12-05)", () => {
    for (const mode of ["hyper", "geo", "ledger", "trend", "supply"] as const) expect(entryRestOf(mode)).toBeNull();
    // The one view with no note has no rest card either.
    expect(entryRestOf("soon")).toBeNull();
    const trend = manifest({ mode: "trend" });
    const after = apply({}, overridesOnViewEntry(rail(trend)));
    expect(after.notes).toBe(false);
    expect(openBoxes(rail(trend, after))).toEqual(["notes"]);
  });
  it("the reader can still open the Supply entry by hand: it becomes the one box", () => {
    const before = rail(supply({ plantBracket: "community", plantPart: "liq.community" }), {}, ["part", "bracket"]);
    const s = { ...before, overrides: openByHand(before, "supply") };
    expect(openBoxes(s)).toEqual(["supply"]);
  });
});
