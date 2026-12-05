import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { LANE_REST, cardOnDagBlock, exploreCards, detailsCards, isSubjectSlot, metagraphCardNetwork, noteCardAbsent, parentHolds, focusSlotId, ladderLevelOfSlot, ladderSlotIds, type RailManifestState } from "@/components/railCards";
import { LADDERS } from "@/src/engine/domain/focusLadder";
import type { PickDescriptor } from "@/src/data/types";

// Present card kinds in render order — the exact set/order both the rail and the tray consume.
const presentKinds = (cards: { kind: string; present: boolean }[]) =>
  cards.filter((c) => c.present).map((c) => c.kind);

import type { Mode } from "@/src/store/store";

const nodePick = { kind: "metanode", node: { ip: "9.9.9.9" } } as unknown as PickDescriptor;
const snapPick = { kind: "snapshot", data: { ordinal: 42 } } as unknown as Extract<
  PickDescriptor,
  { kind: "snapshot" }
>;

const details = (over: Partial<RailManifestState>): RailManifestState => ({
  mode: "ledger",
  filter: "all",
  inspect: null,
  snap: null,
  country: null,
  cohort: null,
  composition: null,
  selNodesCount: 10,
  filterLabel: null,
  // The AI notes card stands in every note view by default; the selection cases below are about
  // the ladder's own slots, so the fixture states no note unless a case asks for one.
  noteAbsent: true,
  ...over,
});

// The ghosted slots (view can produce the card, nothing selected) — the hint-state cards.
const ghostIds = (cards: { id: string; present: boolean; hint: string | null }[]) =>
  cards.filter((c) => !c.present && c.hint != null).map((c) => c.id);

describe("exploreCards — LEFT rail (Explore)", () => {
  // The About orientation card left the rail on 2026-09-28 (the command bar's ABOUT row is its
  // door now), so every 3D view hosts exactly its tool card and the placeholder hosts nothing.
  it.each(["hyper", "geo", "ledger", "trend", "supply"] as const)("%s hosts its one tool card", (mode) => {
    expect(presentKinds(exploreCards({ mode }))).toEqual(["tool"]);
  });
  it.each(["soon"] as const)("placeholder %s hosts no card", (mode) => {
    expect(presentKinds(exploreCards({ mode }))).toEqual([]);
  });
  it("left cards carry stable (non-updating) subjectKeys", () => {
    const cards = exploreCards({ mode: "geo" });
    expect(cards.map((c) => c.subjectKey)).toEqual(["tool"]);
  });
});

describe("detailsCards — RIGHT rail (Details): fixed slots + ghost hints", () => {
  it("all filter, nothing picked → no POPULATED cards", () => {
    expect(presentKinds(detailsCards(details({ filter: "all" })))).toEqual([]);
  });
  it("a metagraph filter → Context dossier populated", () => {
    expect(presentKinds(detailsCards(details({ filter: "dor" })))).toEqual(["context"]);
  });
  it("the DAG filter → Context dossier populated", () => {
    expect(presentKinds(detailsCards(details({ filter: "dag" })))).toEqual(["context"]);
  });
  it("slots come in ONE fixed order (snap, context, country, cohort, composition, metaSnap, node)", () => {
    // The manifest agrees with the display lane: the ledger reads tick → dossier → that tick's
    // metagraph snapshot → node (user, 2026-09-15). This order also drives the phone flat stack
    // and the tray icons, so the two can never disagree.
    const ids = detailsCards(details({ filter: "dor", inspect: nodePick, snap: snapPick })).map((c) => c.id);
    // …with Snapshots' Metagraph card at the FOOT, as its lane draws it (2026-11-20).
    expect(ids).toEqual(["notes", "snap", "range", "submitters", "instant", "country", "cohort", "composition", "metaSnap", "block", "dataBlock", "supply", "deck", "bracket", "part", "node", "context"]);
    expect(detailsCards(details({ mode: "geo", filter: "dor" })).map((c) => c.id)[1]).toBe("snap"); // no foot elsewhere: the fixed order
  });
  // THE AI NOTES CARD (2026-10-27): its own card, first, in every view whose policy opts in
  // (`aiNotes`) — present unless the note is absent (no subject, or the server answered `none`).
  it.each(["hyper", "geo", "ledger", "trend"] as const)("%s hosts a present AI notes card, first", (mode) => {
    const cards = detailsCards(details({ mode, noteAbsent: false }));
    const notes = cards.find((c) => c.id === "notes")!;
    expect(notes.present).toBe(true);
    expect(notes.kind).toBe("notes");
    expect(notes.hint).toBeNull(); // no ghost: an absent note is no card at all
    expect(cards[0]!.id).toBe("notes");
  });
  it.each(["hyper", "geo", "ledger", "trend"] as const)("%s: the AI notes card is the TOP slot of the lane, not a rung", (mode) => {
    expect(ladderSlotIds(mode)[0]).toBe("notes");
    expect(ladderLevelOfSlot("notes")).toBeNull();
  });
  it("a caller that states nothing gets no notes slot (review M2) — never a focus on a card that may not exist", () => {
    const st = { ...details({ mode: "hyper" }) };
    delete st.noteAbsent;
    expect(detailsCards(st).find((c) => c.id === "notes")!.present).toBe(false);
    expect(focusSlotId(st)).toBeNull();
  });
  it("an absent note (no subject, or `none`) stands the AI notes card down", () => {
    const notes = detailsCards(details({ mode: "hyper", noteAbsent: true })).find((c) => c.id === "notes")!;
    expect(notes.present).toBe(false);
  });
  // User, 2026-11-19: "each view has a note, if no data you can just mention that" — retiring R67's
  // stand-down. The card is absent only where the view's subject has no note at all (no request);
  // `none` and an `unavailable` read keep it, and it says "No note right now" on its surface.
  it("the AI note is absent only with no request; `none`, `unavailable`, a first fetch and an answer all keep the card", () => {
    expect(noteCardAbsent(false)).toBe(true);
    expect(noteCardAbsent(true)).toBe(false);
  });
  it("the placeholder hosts no AI notes card", () => {
    expect(detailsCards(details({ mode: "soon", noteAbsent: false })).some((c) => c.id === "notes")).toBe(false);
  });
  it("the AI notes card keeps one subject key, so a view switch never lights the tray", () => {
    const keys = (["hyper", "geo", "ledger", "trend"] as const).map(
      (mode) => detailsCards(details({ mode, filter: "dor", noteAbsent: false })).find((c) => c.id === "notes")!.subjectKey,
    );
    expect(new Set(keys).size).toBe(1);
  });
  it("ledger ghosts: snapshot + context + metaSnap — no node (the card left the Snapshots view, 2026-11-08)", () => {
    expect(ghostIds(detailsCards(details({})))).toEqual(["snap", "metaSnap", "context"]);
  });
  it("hyper ghosts: context + composition + node (the snapshot slot is ledger-scoped, spec 2026-08-01)", () => {
    expect(ghostIds(detailsCards(details({ mode: "hyper" })))).toEqual(["context", "composition", "node"]);
  });
  it("geo ghosts cover the whole ladder: context + country + cohort + node invites (snapshot ledger-only)", () => {
    expect(ghostIds(detailsCards(details({ mode: "geo" })))).toEqual([
      "context", "country", "cohort", "node",
    ]);
  });
  it("the composition card never ghosts outside hyper (its rung is hyper-scoped)", () => {
    for (const mode of ["geo", "ledger"] as const) {
      expect(detailsCards(details({ mode })).find((c) => c.id === "composition")?.hint).toBeNull();
    }
  });
  it("country/cohort cards never ghost outside geo", () => {
    for (const mode of ["hyper", "ledger"] as const) {
      const s = details({ mode });
      for (const id of ["country", "cohort"]) {
        expect(detailsCards(s).find((c) => c.id === id)?.hint).toBeNull();
      }
    }
  });
  it("geo node ghost turns HONEST when the filtered network plots nothing", () => {
    const cards = detailsCards(details({ mode: "geo", filter: "tbc", selNodesCount: 0, filterLabel: "TBC" }));
    const node = cards.find((c) => c.id === "node")!;
    expect(node.hint).toContain("TBC has no locatable nodes");
  });
  it("geo node ghost is SILENT during boot (all filter, 0 nodes — no false invite)", () => {
    const cards = detailsCards(details({ mode: "geo", filter: "all", selNodesCount: 0, filterLabel: null }));
    expect(cards.find((c) => c.id === "node")!.hint).toBeNull();
  });
  // A placeholder view has NO FACTS SCOPE AT ALL (user, 2026-08-10) — not just no ghosts. Its
  // canvas is a wireframe captioned `preview · in development` that deliberately shows no numbers;
  // a live populated card beside it reads as data FROM it. The selection itself is untouched, so
  // this only asserts the view stops speaking for it.
  it.each(["soon"] as const)("placeholder %s hosts NO details cards", (mode) => {
    expect(detailsCards(details({ mode }))).toEqual([]);
    // …including when every subject a 3D view could commit is still selected.
    const held = details({ mode, filter: "dor", inspect: nodePick, snap: snapPick, country: "US" });
    expect(detailsCards(held)).toEqual([]);
  });
  it("a populated slot loses its ghost", () => {
    const cards = detailsCards(details({ mode: "hyper", filter: "dor" }));
    expect(cards.find((c) => c.id === "context")!.present).toBe(true);
    expect(ghostIds(cards)).toEqual(["composition", "node"]); // context populated → no context ghost
  });
  it("subjectKeys track each card's EdgePulse subject (filter / node ip / snapshot ordinal)", () => {
    const s = details({ mode: "ledger", filter: "dor", inspect: nodePick, snap: snapPick });
    const byId = Object.fromEntries(detailsCards(s).map((c) => [c.id, c.subjectKey]));
    expect(byId.context).toBe("dor");
    expect(byId.node).toBe("9.9.9.9");
    expect(byId.snap).toBe(42);
  });
  it("a committed country/cohort populates its slot with a stable joined subjectKey", () => {
    const cards = detailsCards(
      details({ mode: "geo", country: "de", cohort: { cc: "de", city: "Falkenstein", isp: "Hetzner" } }),
    );
    const country = cards.find((c) => c.id === "country")!;
    const cohort = cards.find((c) => c.id === "cohort")!;
    expect(country.present).toBe(true);
    expect(country.subjectKey).toBe("de");
    expect(cohort.present).toBe(true);
    expect(cohort.subjectKey).toBe("de|Falkenstein|Hetzner");
  });
});

describe("the metagraph snapshot slot", () => {
  const base = {
    mode: "ledger" as const, filter: "all", inspect: null, snap: null,
    metaSnap: null, selNodesCount: 0, filterLabel: "All networks",
    country: null, cohort: null, composition: null,
  };
  it("sits under the tick and above the Metagraph card at the lane's foot (2026-11-20)", () => {
    const ids = detailsCards(base).map((c) => c.id);
    expect(ids.indexOf("metaSnap")).toBeGreaterThan(ids.indexOf("snap"));
    expect(ids.indexOf("metaSnap")).toBeLessThan(ids.indexOf("context"));
  });
  it("is ledger-scoped, and its hint names the STOREY that separates it from the byte bar", () => {
    const inLedger = detailsCards(base).find((c) => c.id === "metaSnap")!;
    expect(inLedger.hint).toBe("Click a tile on a plane above the floor.");
    const inGeo = detailsCards({ ...base, mode: "geo" }).find((c) => c.id === "metaSnap")!;
    expect(inGeo.hint).toBeNull();
  });
  it("is present once a tile is selected", () => {
    const sel = { metaId: "DAG0", ordinal: 745190, hash: "abc", globalOrdinal: 42, ts: "t" };
    const c = detailsCards({ ...base, metaSnap: sel }).find((x) => x.id === "metaSnap")!;
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe("DAG0:745190");
  });
  it("stands down under a global snapshot it did not anchor into (user, 2026-10-08)", () => {
    const sel = { metaId: "DAG0", ordinal: 745190, hash: "abc", globalOrdinal: 42, ts: "t" };
    const snapAt = (ordinal: number) => ({ kind: "snapshot", title: "", data: { ordinal } }) as unknown as typeof base.snap;
    const at = (ordinal: number) => detailsCards({ ...base, metaSnap: sel, snap: snapAt(ordinal) }).find((x) => x.id === "metaSnap")!;
    expect(at(42).present).toBe(true);
    expect(at(43).present).toBe(false);
  });
});

// THE BLOCK SLOT (the Blocks register, 2026-11-05): a card slot with no rung, the snapshot slots'
// precedent, standing under the Global snapshot card in the one register that draws blocks.
describe("the block slot", () => {
  const block = { chain: "dag", hash: "abc", ordinal: 42, anchorOrd: 42 };
  const blocks = (over: Partial<RailManifestState> = {}) => details({ mode: "ledger", ledgerRegister: "blocks", ...over });
  const slot = (s: RailManifestState) => detailsCards(s).find((c) => c.id === "block")!;
  it("is no rung", () => {
    expect(ladderLevelOfSlot("block")).toBeNull();
  });
  it("ghosts in the Blocks register with the gesture that fills it", () => {
    expect(slot(blocks()).present).toBe(false);
    expect(slot(blocks()).hint).toBe("Click one on a bar or a tile.");
    expect(slot(blocks({ coarse: true })).hint).toBe("Tap one on a bar or a tile.");
  });
  it("is present once a block is committed under its own tick", () => {
    const c = slot(blocks({ snap: snapPick, block }));
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe("dag:abc");
  });
  it("is absent in the Snapshots register — no card, no ghost — whatever the store holds", () => {
    for (const s of [details({ mode: "ledger" }), details({ mode: "ledger", ledgerRegister: "snapshots", snap: snapPick, block })]) {
      expect(slot(s).present).toBe(false);
      expect(slot(s).hint).toBeNull();
    }
  });
  it("is absent outside Snapshots", () => {
    for (const mode of ["hyper", "geo", "trend"] as const) {
      expect(slot(details({ mode, ledgerRegister: "blocks", block })).present).toBe(false);
      expect(slot(details({ mode, ledgerRegister: "blocks" })).hint).toBeNull();
    }
  });
  it("states its parent: under another tick it stands down", () => {
    const other = { kind: "snapshot", data: { ordinal: 43 } } as unknown as typeof snapPick;
    expect(slot(blocks({ snap: other, block })).present).toBe(false);
  });
  it("a block commit is the focus slot", () => {
    expect(focusSlotId({ ...blocks({ snap: snapPick, block }), selStack: ["block", "snap"] })).toBe("block");
  });
  it("under a network FILTER the live block stays the box — the filter is a lens, its card folds above (2026-11-08)", () => {
    const s = { ...blocks({ snap: snapPick, block, filter: "dor", filterLabel: "DOR" }), selStack: ["network" as const] };
    expect(focusSlotId(s)).toBe("block");
    // The same stack in Metagraph snapshots boxes the Metagraph card as it always did.
    expect(focusSlotId({ ...details({ mode: "ledger", ledgerRegister: "snapshots", snap: snapPick, filter: "dor", filterLabel: "DOR" }), selStack: ["network" as const] })).toBe("context");
  });
  // User, 2026-11-09: "Each view opens on the Gate AI cards, each sub-view should do the same" — the
  // 2026-11-07 rule that boxed the live block ahead of the note is retired; the seat is what the note
  // folds onto, and the box only where no note stands.
  it("every register rests on the note; the live seat (unranked) is the focus only with no note", () => {
    expect(focusSlotId({ ...blocks({ snap: snapPick, block, noteAbsent: false }), selStack: [] })).toBe("notes");
    expect(focusSlotId({ ...blocks({ snap: snapPick, block, noteAbsent: true }), selStack: [] })).toBe("block");
    // A card the reader picked still wins.
    expect(focusSlotId({ ...blocks({ snap: snapPick, block, noteAbsent: false }), selStack: ["snap"] })).toBe("snap");
    // Metagraph snapshots' (and Data blocks') card under the note is the GLOBAL snapshot (user,
    // 2026-11-09: "changed my mind … should be the global snapshot"), a live snapshot under it or not.
    const metaSnap = { metaId: "dor", ordinal: 5, hash: "", globalOrdinal: 42, ts: "t" };
    expect(focusSlotId({ ...details({ mode: "ledger", snap: snapPick, metaSnap, noteAbsent: false }), selStack: [] })).toBe("notes");
    expect(focusSlotId({ ...details({ mode: "ledger", snap: snapPick, metaSnap, noteAbsent: true }), selStack: [] })).toBe("snap");
  });
  it("a network committed INSIDE the tick is the reader's choice, never a lens: its card is the box over the seat", () => {
    const metaSnap = { metaId: "dor", ordinal: 5, hash: "", globalOrdinal: 42, ts: "t" };
    const s = { ...details({ mode: "ledger", snap: snapPick, metaSnap, tickNet: { metaId: "dor", globalOrdinal: 42 } }), selStack: ["network" as const] };
    expect(focusSlotId(s)).toBe("context");
  });
  it("Blocks' ghosts: the tick's, the network's, the tile's and the block's — no node's", () => {
    expect(ghostIds(detailsCards(blocks()))).toEqual(["snap", "metaSnap", "block", "context"]); // no node (no signer rung there); the data block ghosts in its own register alone
  });
});

describe("parentHolds (a child card states its parent or does not render)", () => {
  const none = { snap: null, metaSnap: null, country: null, cohort: null };
  it("a cohort belongs to the committed country", () => {
    const cohort = { cc: "de", city: null, isp: null };
    expect(parentHolds({ ...none, country: "de", cohort }, "cohort")).toBe(true);
    expect(parentHolds({ ...none, country: "fr", cohort }, "cohort")).toBe(false);
    expect(parentHolds({ ...none, cohort }, "cohort")).toBe(true);
  });
  it("no parent on screen is no disagreement", () => {
    const metaSnap = { metaId: "DAG0", ordinal: 1, hash: "", globalOrdinal: 9, ts: "t" };
    expect(parentHolds({ ...none, metaSnap }, "metaSnap")).toBe(true);
  });
  it("a block stands only in its place (2026-11-08): a DAG block under the global alone, a token block under its own snapshot", () => {
    const dag = { chain: "dag", hash: "d", ordinal: 9, anchorOrd: 9 };
    const tok = { chain: "dor", hash: "t", ordinal: 5, anchorOrd: 9 };
    const snapAt = (ordinal: number) => ({ kind: "snapshot", data: { ordinal } }) as unknown as RailManifestState["snap"];
    const dorSnap = { metaId: "dor", ordinal: 5, hash: "", globalOrdinal: 9, ts: "t" };
    const dedSnap = { metaId: "ded", ordinal: 7, hash: "", globalOrdinal: 9, ts: "t" };
    expect(parentHolds({ ...none, snap: snapAt(9), block: dag }, "block")).toBe(true);
    expect(parentHolds({ ...none, snap: snapAt(8), block: dag }, "block")).toBe(false);
    expect(parentHolds({ ...none, snap: snapAt(9), metaSnap: dedSnap, block: dag }, "block")).toBe(false);
    expect(parentHolds({ ...none, snap: snapAt(9), tickNet: { metaId: "ded", globalOrdinal: 9 }, block: dag }, "block")).toBe(false);
    expect(parentHolds({ ...none, snap: snapAt(9), metaSnap: dorSnap, tickNet: { metaId: "dor", globalOrdinal: 9 }, block: tok }, "block")).toBe(true);
    expect(parentHolds({ ...none, snap: snapAt(9), metaSnap: dedSnap, block: tok }, "block")).toBe(false);
    expect(parentHolds({ ...none, block: null }, "block")).toBe(true);
  });
});

// ── THE HISTORY VIEW'S CURSOR SLOT (2026-09-19) ─────────────────────────────────────────────
// `instant` is a card slot with NO focus rung — the two snapshot slots' precedent
// (`railLadderBoundary` asserts rung → slot, never the reverse). Its subject is the committed
// time cursor, which the timeline writes once per bucket, so the tray highlight and the title
// roll fire once per bucket change rather than once per pointermove.
describe("the instant slot — History's cursor card", () => {
  const trend = (over: Partial<RailManifestState> = {}) => details({ mode: "trend", ...over });

  it("sits under the network dossier in History's lane, and is not a rung", () => {
    expect(ladderSlotIds("trend")).toEqual(["notes", "context", "range", "submitters", "instant"]);
    expect(ladderLevelOfSlot("instant")).toBeNull();
  });

  it("ghosts with the GESTURE and nothing else while no instant is picked", () => {
    const c = detailsCards(trend()).find((x) => x.id === "instant")!;
    expect(c.present).toBe(false);
    expect(c.hint).toBe("Click a chart, or the timeline below.");
  });

  it("is History-scoped — no other view can produce it", () => {
    for (const mode of ["hyper", "geo", "ledger"] as const) {
      expect(detailsCards(details({ mode })).find((c) => c.id === "instant")?.hint).toBeNull();
    }
  });

  it("populates on a committed cursor, keyed on the instant the timeline wrote", () => {
    const c = detailsCards(trend({ trendCursorMs: 1_726_704_000_000 })).find((x) => x.id === "instant")!;
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe(1_726_704_000_000);
  });

  it("History ghosts are the network dossier and the cursor — the range always stands (the window)", () => {
    expect(ghostIds(detailsCards(trend()))).toEqual(["context", "instant"]);
  });
});

// THE RANGE (user, 2026-10-07): a brushed span is a committed subject of History like the cursor,
// and the cursor's PARENT — so it sits between the dossier and the Moment, and like the Moment it
// is a card slot with no rung.
describe("the range slot — History's brushed span", () => {
  const trend = (over: Partial<RailManifestState> = {}) => details({ mode: "trend", ...over });
  const R = { fromMs: 1_726_000_000_000, toMs: 1_726_600_000_000 };

  it("sits between the dossier and the Moment, and is not a rung", () => {
    expect(ladderLevelOfSlot("range")).toBeNull();
  });
  it("stands on the window while no range is brushed, keyed on the window pill", () => {
    const c = detailsCards(trend({ trendWindow: "30d" })).find((x) => x.id === "range")!;
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe("window:30d");
    expect(c.hint).toBe("Drag across a chart or the timeline.");
  });
  it("is History-scoped", () => {
    for (const mode of ["hyper", "geo", "ledger"] as const) {
      expect(detailsCards(details({ mode, trendRange: R })).find((c) => c.id === "range")?.present).toBe(false);
      expect(detailsCards(details({ mode })).find((c) => c.id === "range")?.hint).toBeNull();
    }
  });
  it("populates on a brushed range, keyed on its two ends", () => {
    const c = detailsCards(trend({ trendRange: R })).find((x) => x.id === "range")!;
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe(`${R.fromMs}-${R.toMs}`);
  });
  it("is the focus slot when it is the most recent commit, and yields to a later moment", () => {
    expect(focusSlotId({ ...trend({ trendRange: R }), selStack: ["range"] })).toBe("range");
    expect(focusSlotId({ ...trend({ trendRange: R, trendCursorMs: R.fromMs }), selStack: ["instant", "range"] })).toBe("instant");
  });
});

// THE DATA SUBMITTERS CARD (2026-11-27): who sent the range's data blocks — a reading of the span
// the Range card states, so it sits under it, and like the Range a card slot with no rung that
// always stands in History (its own body says when the network on the deck carries no data).
describe("the submitters slot — History's Data submitters card", () => {
  const trend = (over: Partial<RailManifestState> = {}) => details({ mode: "trend", ...over });
  it("sits under the Range card in History's lane, and is not a rung", () => {
    expect(ladderSlotIds("trend")).toEqual(["notes", "context", "range", "submitters", "instant"]);
    expect(ladderLevelOfSlot("submitters")).toBeNull();
  });
  it("always stands in History, under All and under a network alike", () => {
    for (const over of [{}, { trendFocus: "dor" }, { filter: "up" }] as Partial<RailManifestState>[]) {
      const c = detailsCards(trend(over)).find((x) => x.id === "submitters")!;
      expect(c.present).toBe(true);
      expect(c.kind).toBe("submitters");
    }
  });
  it("is History-scoped — no other view can produce it", () => {
    for (const mode of ["hyper", "geo", "ledger"] as const) {
      const c = detailsCards(details({ mode })).find((x) => x.id === "submitters")!;
      expect(c.present).toBe(false);
      expect(c.hint).toBeNull();
    }
  });
  it("is keyed on the span on screen, as the Range card is", () => {
    const R = { fromMs: 1, toMs: 2 };
    expect(detailsCards(trend({ trendWindow: "7d" })).find((x) => x.id === "submitters")!.subjectKey).toBe("window:7d");
    expect(detailsCards(trend({ trendRange: R })).find((x) => x.id === "submitters")!.subjectKey).toBe("1-2");
  });
  it("is never the box by itself: with no note and nothing chosen the Range card is", () => {
    expect(focusSlotId(details({ mode: "trend", trendFront: "dag" }))).toBe("range");
    expect(focusSlotId(details({ mode: "trend" }))).toBe("range");
  });
});

describe("ladderSlotIds — the descent-spine lane (display order = reversed rung order)", () => {
  it("mirrors focusLadder.LADDERS coarsest→coarsest per 3D view", () => {
    // Every note view's lane is topped by the AI notes card (R57) — a slot, not a rung.
    expect(ladderSlotIds("geo")).toEqual(["notes", "context", "country", "cohort", "node"]);
    expect(ladderSlotIds("hyper")).toEqual(["notes", "context", "composition", "node"]);
    // Ledger: the SNAPSHOT CHAIN rides the display lane between the network and the node —
    // GLOBAL SNAPSHOT ABOVE the metagraph snapshot it anchors (user, 2026-08-08, settled with
    // the slab): once the lane's committed cards abut as ONE body, adjacency reads as
    // CONTAINMENT, so the pair runs coarse→fine like every other rung — the tick carries the
    // metagraph snapshot. Card slots, not focus rungs.
    // Ledger: the TICK LEADS (user, 2026-09-15) — tick → metagraph → that tick's metagraph
    // snapshot → node. The lane is a containment claim and neither order is literally true, but
    // a tick at least contains the network's ANCHOR, and its card already lists exactly that;
    // the old lane asserted that a network contains a global tick. It also opens with a card
    // that speaks, since the tick follows live without any commit. Card slots, not focus rungs.
    // The Blocks register's BLOCK slot sits under the metagraph snapshot: a block stands on its
    // accepting snapshot, the tile's or the tick's own (2026-11-05). A slot, no rung. NO NODE SLOT
    // (user, 2026-11-08): a node is a snapshot's signer here, the explorer's and the card's reading.
    // THE METAGRAPH CARD STANDS AT THE FOOT (user, 2026-11-20): the network is a reading about the
    // snapshots and blocks above it, not a rung between them.
    expect(ladderSlotIds("ledger")).toEqual(["notes", "snap", "metaSnap", "block", "dataBlock", "context"]);
  });
  it("flat views have no ladder", () => {
    expect(ladderSlotIds("soon")).toEqual([]);
  });
  it("every ladder slot id exists in the details manifest (the lane can't invent a slot)", () => {
    const ids = detailsCards(details({ mode: "geo" })).map((c) => c.id);
    for (const view of ["geo", "hyper", "ledger", "trend", "supply"] as const)
      for (const slot of ladderSlotIds(view)) expect(ids).toContain(slot);
  });
});

describe("ladderLevelOfSlot — the inverse read (which RUNG does a slot stand for)", () => {
  it("names the rung of every slot that is one", () => {
    expect(ladderLevelOfSlot("context")).toBe("network");
    expect(ladderLevelOfSlot("country")).toBe("country");
    expect(ladderLevelOfSlot("cohort")).toBe("cohort");
    expect(ladderLevelOfSlot("composition")).toBe("composition");
    expect(ladderLevelOfSlot("node")).toBe("node");
    expect(ladderLevelOfSlot("bracket")).toBe("bracket");
    expect(ladderLevelOfSlot("part")).toBe("part");
  });
  it("slots that are NOT rungs answer null — the camera can only be asked for a real pose", () => {
    // The two snapshot slots ride the lane without being focus rungs, and the tool card isn't
    // in the lane at all. Expanding one of these must not request a camera flight.
    expect(ladderLevelOfSlot("snap")).toBeNull();
    expect(ladderLevelOfSlot("metaSnap")).toBeNull();
    expect(ladderLevelOfSlot("block")).toBeNull();
    expect(ladderLevelOfSlot("tool")).toBeNull();
    // The Supply view's top card is the view itself, read whole: no rung, no pose of its own.
    expect(ladderLevelOfSlot("supply")).toBeNull();
    // …and the AI notes card, which tops the lane without being a subject: opening it asks no pose.
    expect(ladderLevelOfSlot("notes")).toBeNull();
  });
  it("every lane slot either names a rung or is a known non-rung slot", () => {
    for (const view of ["geo", "hyper", "ledger", "trend", "supply"] as const)
      for (const slot of ladderSlotIds(view)) {
        const level = ladderLevelOfSlot(slot);
        if (!level) expect(["notes", "snap", "metaSnap", "block", "dataBlock", "range", "submitters", "instant", "supply", "deck"]).toContain(slot);
        // Supply's Metagraph card stands on a fee line's network and is no rung: the plant has one pose.
        else if (!(view === "supply" && slot === "context")) expect(LADDERS[view].some((r) => r.level === level)).toBe(true);
      }
  });
  it("supply's Metagraph card has no rung in the ladder (the exemption above stays true)", () => {
    const level = ladderLevelOfSlot("context");
    expect(level).not.toBeNull();
    expect(LADDERS.supply.some((r) => r.level === level)).toBe(false);
  });
});

describe("focusSlotId — the focus rung both rails read", () => {
  const cohortSel = { cc: "DE", city: "Nuremberg", isp: "Hetzner" };
  it("is null with nothing committed", () => {
    expect(focusSlotId(details({ mode: "geo" }))).toBeNull();
  });
  it("walks to the FINEST committed rung in geo", () => {
    expect(focusSlotId(details({ mode: "geo", filter: "dag" }))).toBe("context");
    expect(focusSlotId(details({ mode: "geo", filter: "dag", country: "DE" }))).toBe("country");
    expect(focusSlotId(details({ mode: "geo", filter: "dag", country: "DE", cohort: cohortSel }))).toBe("cohort");
    expect(
      focusSlotId(details({ mode: "geo", filter: "dag", country: "DE", cohort: cohortSel, inspect: nodePick })),
    ).toBe("node");
  });
  it("uses hyper's composition rung", () => {
    expect(focusSlotId(details({ mode: "hyper", filter: "dag", composition: { netId: "dag", key: "Hybrid|l0" } }))).toBe(
      "composition",
    );
  });
  it("a pinned snapshot IS a ledger lane slot now (item 8) — and recency decides the active card", () => {
    expect(focusSlotId(details({ mode: "ledger", snap: snapPick }))).toBe("snap");
    // With both a node and a snapshot present, the most recently selected one is active — in a view
    // that holds a node slot (Geography); Snapshots has none, so a carried node never takes the box.
    expect(
      focusSlotId({ ...details({ mode: "geo", filter: "dag", snap: snapPick, inspect: nodePick }), selStack: ["node", "network"] }),
    ).toBe("node");
    expect(
      focusSlotId({ ...details({ mode: "ledger", filter: "dag", snap: snapPick, inspect: nodePick }), selStack: ["node", "snap"] }),
    ).toBe("snap");
    // …and with no recency data, the register's REST card (`REGISTER_REST`, 2026-11-09: the global
    // snapshot in Metagraph snapshots), not the finest present slot — the card the note folds onto.
    expect(focusSlotId(details({ mode: "ledger", filter: "dag", snap: snapPick, inspect: nodePick }))).toBe("snap");
  });
  it("a filter commit focuses the CONTEXT dossier over a follow-pinned snapshot (2026-08-14)", () => {
    // The user's gesture was the network; the snap/metaSnap pins arrived from the live follow
    // (advance*, non-bumping) — so "network" leads the stack and the dossier is the box.
    expect(
      focusSlotId({ ...details({ mode: "ledger", filter: "dor", snap: snapPick }), selStack: ["network", "snap"] }),
    ).toBe("context");
    // A later explicit snapshot click still wins — recency is the rule, filter is just IN it now.
    expect(
      focusSlotId({ ...details({ mode: "ledger", filter: "dor", snap: snapPick }), selStack: ["snap", "network"] }),
    ).toBe("snap");
  });

  it("flat views have no focus rung", () => {
    expect(focusSlotId(details({ mode: "soon", filter: "dag", inspect: nodePick }))).toBeNull();
  });
});

// The ghost-hint COPY RULE, made executable (2026-08-12). The prose rule lives in railCards.ts;
// what a test can hold is the two failure modes it has now hit twice — a refrain shared down the
// stack, and a hint spending its subject on the noun its own slot label already says. Both were
// re-introduced by the very edit that fixed the first version of them, which is why they are here
// rather than in a comment. The exact wording stays free: only the SHAPE is pinned.
describe("ghost hints — the copy rule", () => {
  // Every STACK a reader can see: each view, and the Snapshots view's Blocks register (2026-11-05),
  // whose block ghost exists in no other stack — a sweep of the default register alone never saw it.
  const VIEWS = ["hyper", "geo", "ledger", "ledger/blocks", "trend", "supply"] as const;
  const stack = (v: (typeof VIEWS)[number]): Partial<RailManifestState> =>
    v === "ledger/blocks" ? { mode: "ledger", ledgerRegister: "blocks" } : { mode: v };
  // The noun each slot's own eyebrow already carries. A hint that repeats it has spent its one
  // sentence restating the label ("Country — Drill a country on the globe.").
  const OWN_NOUN: Record<string, string> = {
    context: "network", country: "country", cohort: "provider",
    composition: "composition", snap: "snapshot", metaSnap: "snapshot", node: "node",
    instant: "instant", range: "range", block: "block",
    supply: "supply", bracket: "bracket", part: "part",
  };
  const hintsIn = (mode: (typeof VIEWS)[number]) =>
    detailsCards(details(stack(mode))).filter((c) => !c.present && c.hint).map((c) => ({ id: c.id, hint: c.hint! }));

  it.each(VIEWS)("%s: no two ghosts in one stack share a trailing clause", (mode) => {
    const tails = hintsIn(mode).map(({ hint }) => hint.toLowerCase().split(/\s+/).slice(-3).join(" "));
    expect(new Set(tails).size).toBe(tails.length);
  });
  it.each(VIEWS)("%s: no ghost restates the noun its own slot label carries", (mode) => {
    for (const { id, hint } of hintsIn(mode)) {
      // The no-locatable-nodes variant is an honest STATEMENT, not an invite — it has to name the
      // network it is reporting on, so it is exempt.
      if (hint.includes("has no locatable nodes")) continue;
      // The defect is the noun standing as the hint's OBJECT ("Drill a country…", "Click a node…"),
      // which spends the sentence on what the eyebrow just said. The same word used as a DESCRIPTOR
      // is fine and sometimes necessary: "Open any provider · city row" names the row's own two
      // columns so you can spot it in the list, and the object is the row.
      expect(hint.toLowerCase(), `${mode}/${id}`).not.toMatch(
        new RegExp(`\\b(a|an|the|one)\\s+${OWN_NOUN[id]}\\b`),
      );
    }
  });
  it("no ghost carries the retired ', or in the explorer.' refrain", () => {
    for (const mode of VIEWS) {
      for (const { hint } of hintsIn(mode)) expect(hint).not.toMatch(/in the explorer\.?$/);
    }
  });

  // ── The pointer's own verb (2026-09-04) ──────────────────────────────────────────────────────
  const coarseHintsIn = (mode: (typeof VIEWS)[number]) =>
    detailsCards({ ...details(stack(mode)), coarse: true }).filter((c) => !c.present && c.hint).map((c) => ({ id: c.id, hint: c.hint! }));

  it.each(VIEWS)("%s: a coarse pointer is never told to Click — the hints say Tap", (mode) => {
    for (const { id, hint } of coarseHintsIn(mode)) {
      expect(hint, `${mode}/${id}`).not.toMatch(/\bclick\b/i);
    }
    // …and the default (fine/unspecified) hints never say Tap, so the two registers can't blur.
    for (const { id, hint } of hintsIn(mode)) {
      expect(hint, `${mode}/${id}`).not.toMatch(/\btap\b/i);
    }
  });

  it("EXACTLY ONE hint advertises the long-press preview, on touch, in geo", () => {
    // The advertisement exists because long-press has no visible affordance (railCards' node-hint
    // note); ONE mention is the rule — a refrain across slots would be the shared-tail defect.
    const mentions = VIEWS.flatMap((mode) => coarseHintsIn(mode).filter(({ hint }) => /press and hold/i.test(hint)).map(({ id }) => `${mode}/${id}`));
    expect(mentions).toEqual(["geo/node"]);
    // Never on a fine pointer, whose preview is the resting hover itself.
    for (const mode of VIEWS) {
      for (const { hint } of hintsIn(mode)) expect(hint).not.toMatch(/press and hold/i);
    }
  });
});

// ── THE LEDGER LANE OPENS ON A CARD THAT SPEAKS (user, 2026-09-15) ──────────────────────────
// The reorder is what fixes the leading ghost, structurally: the tick needs no commit to be
// populated, so putting it at the head means the pile never opens by inviting. An earlier cut
// suppressed the leading ghost instead; it was retired here rather than kept, because a second
// mechanism for a problem the order already solves is what convention 8 forbids.
describe("the ledger lane leads with the tick", () => {
  it.each([true, false])("at 'all' with a live tick, the head SUBJECT card is populated and no ghost sits above it (note absent: %s)", (noteAbsent) => {
    const cards = detailsCards(details({ mode: "ledger", filter: "all", snap: snapPick, noteAbsent }));
    const lane = ladderSlotIds("ledger");
    // The AI notes card tops every note view's lane (R57) but is no subject; the tick leads the subjects.
    expect(lane.filter(isSubjectSlot)[0]).toBe("snap");
    expect(cards.find((c) => c.id === "snap")!.present).toBe(true);
    // Nothing above the tick renders a ghost — whether the note stands or not (review M3).
    for (const id of lane.slice(0, lane.indexOf("snap"))) {
      const c = cards.find((x) => x.id === id)!;
      expect(!c.present && c.hint != null, `${id} ghosts above the tick`).toBe(false);
    }
  });

  it("the snapshot chain runs unbroken from the tick, and the Metagraph card stands at the foot (2026-11-20)", () => {
    const lane = ladderSlotIds("ledger").filter(isSubjectSlot);
    expect(lane.slice(0, 2)).toEqual(["snap", "metaSnap"]);
    expect(lane[lane.length - 1]).toBe("context");
  });

  it("hyper and geo are untouched — their coarsest subject still needs a commit", () => {
    expect(ladderSlotIds("hyper")[1]).toBe("context");
    expect(ladderSlotIds("geo")[1]).toBe("context");
  });
});

// History's Metagraph card stands on the plane brought forward (2026-10-07), never on a written filter.
describe("the Metagraph card in History follows the plane focus", () => {
  const trend = (over: Partial<RailManifestState> = {}) => details({ mode: "trend", ...over });
  it("a focus under All populates it, keyed on the focused network", () => {
    const c = detailsCards(trend({ trendFocus: "dor" })).find((x) => x.id === "context")!;
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe("dor");
  });
  it("the RANGE is the focus slot after a plane click (the store bumps the range slot, 2026-10-25); the dossier when the network slot leads", () => {
    expect(focusSlotId({ ...trend({ trendFocus: "dor" }), selStack: ["range"] })).toBe("range");
    expect(focusSlotId({ ...trend({ trendFocus: "dor" }), selStack: ["network"] })).toBe("context");
  });
  it("no focus and no filter stands on the plane in front, and is the ghost only while no stack is mounted", () => {
    expect(detailsCards(trend()).find((x) => x.id === "context")!.present).toBe(false);
    const c = detailsCards(trend({ trendFront: "ded" })).find((x) => x.id === "context")!;
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe("ded");
    expect(detailsCards(trend({ filter: "up", trendFront: "ded" })).find((x) => x.id === "context")!.subjectKey).toBe("up");
  });
});

// ── THE AI NOTES CARD IN THE PILE (R57, user 2026-10-27: "a top card, part of the stack … if there
// is a true subject card … by default that will have the focus still, with the AI card header
// subtly sitting on top") ─────────────────────────────────────────────────────────────────────
describe("focusSlotId with the AI notes card on top of the lane", () => {
  const withNote = (over: Partial<RailManifestState>) => details({ ...over, noteAbsent: false });
  it.each(["hyper", "geo"] as const)("%s at rest: the notes card is the focus — the one box", (mode) => {
    expect(focusSlotId(withNote({ mode }))).toBe("notes");
  });
  it("a CHOSEN subject card takes the focus the moment it is present; the notes card rests above it", () => {
    // Every commit bumps `selStack` (the store's setters), which is what "chosen" reads.
    expect(focusSlotId({ ...withNote({ mode: "hyper", filter: "dor" }), selStack: ["network"] })).toBe("context");
    expect(focusSlotId({ ...withNote({ mode: "geo", filter: "dag", country: "DE" }), selStack: ["country", "network"] })).toBe("country");
    expect(focusSlotId({ ...withNote({ mode: "geo", filter: "dag", country: "DE", inspect: nodePick }), selStack: ["node", "country"] })).toBe("node");
    // Snapshots: a PINNED tick is a chosen subject, so it keeps the box with the note on top.
    expect(focusSlotId({ ...withNote({ mode: "ledger", snap: snapPick }), selStack: ["snap"] })).toBe("snap");
    expect(focusSlotId(withNote({ mode: "ledger" }))).toBe("notes");
    // History: a brushed range, and a plane brought forward, are chosen.
    expect(focusSlotId({ ...withNote({ mode: "trend", trendFront: "dag", trendRange: { fromMs: 1, toMs: 2 } }), selStack: ["range"] })).toBe("range");
    expect(focusSlotId({ ...withNote({ mode: "trend", trendFocus: "dor" }), selStack: ["network"] })).toBe("context");
  });
  // R70 (user, 2026-10-29): the cards a view seats BY ITSELF are not a choice, and the note the
  // reader came for must not arrive folded above them.
  it("the note outranks every card nobody chose: History's window range and front plane, Snapshots' live tick", () => {
    // History at rest: the Metagraph card stands on the front plane, the Range card on the window.
    expect(focusSlotId(withNote({ mode: "trend", trendFront: "dag" }))).toBe("notes");
    // Snapshots at rest: the live tick arrives by `advanceSnap`, which never bumps the stack.
    expect(focusSlotId(withNote({ mode: "ledger", snap: snapPick }))).toBe("notes");
    // …and with no note in the lane, the view's own card is the focus as it always was.
    expect(focusSlotId(details({ mode: "ledger", snap: snapPick }))).toBe("snap");
    expect(focusSlotId(details({ mode: "trend", trendFront: "dag" }))).toBe("range");
  });
  it("no note request, no notes slot — the focus is what it always was", () => {
    expect(focusSlotId(details({ mode: "hyper" }))).toBeNull();
    expect(detailsCards(details({ mode: "geo" })).find((c) => c.id === "notes")!.present).toBe(false);
  });
});

// A CARD THE VIEW CAN'T PRODUCE (user, 2026-10-31, option B of four): a card speaks only in a view
// whose lane holds it. The selection stays, so going back restores it, as the placeholder views do.
describe("a card leaves the rail in a view that can't show it", () => {
  const cards = (mode: Mode, over: Partial<RailManifestState> = {}) =>
    detailsCards({ mode, filter: "all", inspect: nodePick, ...over } as RailManifestState);
  const node = (mode: Mode, over: Partial<RailManifestState> = {}) => cards(mode, over).find((c) => c.id === "node")?.present;
  it("a node stands in Hypergraph and Geography, and never in History or Snapshots (2026-11-08)", () => {
    expect(node("hyper")).toBe(true);
    expect(node("geo")).toBe(true);
    expect(node("trend")).toBe(false);
    expect(node("ledger")).toBe(false);
  });
  it("the focus passes to what the view holds", () => {
    const stack = { selStack: ["node"] } as Partial<RailManifestState>;
    expect(focusSlotId({ mode: "trend", filter: "all", inspect: nodePick, trendWindow: "30d", ...stack } as Parameters<typeof focusSlotId>[0])).not.toBe("node");
  });
  it("no present card is ever off its view's lane", () => {
    for (const mode of ["hyper", "geo", "ledger", "trend", "supply"] as const) {
      const full = cards(mode, { snap: snapPick, country: "DE", composition: { netId: "dag", key: "k" } } as Partial<RailManifestState>);
      for (const c of full.filter((x) => x.present)) expect(ladderSlotIds(mode)).toContain(c.id);
    }
  });
});

// THE METAGRAPH CARD WITHOUT THE FILTER (user, 2026-10-31: "open the 1st of that set and allow
// left/right swipe without setting the filter").
describe("the Metagraph card in Hypergraph", () => {
  it("stands on the browsed network, else the filter", () => {
    expect(metagraphCardNetwork({ mode: "hyper", filter: "all", railNet: "dor" })).toBe("dor");
    expect(metagraphCardNetwork({ mode: "hyper", filter: "dag", railNet: "dor" })).toBe("dor");
    expect(metagraphCardNetwork({ mode: "hyper", filter: "dag" })).toBe("dag");
  });
  it("is present on a browsed network with the filter on All, and takes the focus", () => {
    const s = details({ mode: "hyper", filter: "all", railNet: "dor" });
    expect(detailsCards(s).find((c) => c.id === "context")?.present).toBe(true);
    expect(focusSlotId({ ...s, selStack: ["network"] })).toBe("context");
  });
});

describe("the Metagraph card in Geography", () => {
  const node = { kind: "metanode", node: { ip: "9.9.9.9" }, meta: { id: "bio" } } as unknown as PickDescriptor;
  it("stands on the browsed network over a node's, else as it did", () => {
    expect(metagraphCardNetwork({ mode: "geo", filter: "all", railNet: "dor", inspect: node })).toBe("dor");
    expect(metagraphCardNetwork({ mode: "geo", filter: "all", inspect: node })).toBe("bio");
  });
});

// THE DATA BLOCK SLOT (2026-11-07): the Data blocks register's own, under the metagraph snapshot that
// carried it, the block slot's precedent one register over.
describe("the data block slot", () => {
  const ms = { metaId: "dor", ordinal: 5, hash: "m5", globalOrdinal: 42, ts: "t" };
  const dataBlock = { snap: ms, index: 2 };
  const data = (over: Partial<RailManifestState> = {}) => details({ mode: "ledger", ledgerRegister: "data", ...over });
  const slot = (s: RailManifestState) => detailsCards(s).find((c) => c.id === "dataBlock")!;
  it("is no rung, and ghosts in the Data blocks register with the snapshot it needs", () => {
    expect(ladderLevelOfSlot("dataBlock")).toBeNull();
    expect(slot(data()).present).toBe(false);
    expect(slot(data()).hint).toBe("Click a metagraph snapshot that carried data.");
  });
  it("is present once a data block is committed under its own snapshot, and stands down under another", () => {
    const c = slot(data({ snap: snapPick, metaSnap: ms, dataBlock }));
    expect(c.present).toBe(true);
    expect(c.subjectKey).toBe("dor:5:2");
    expect(slot(data({ snap: snapPick, metaSnap: { ...ms, ordinal: 6 }, dataBlock })).present).toBe(false);
    expect(slot(data({ snap: snapPick, metaSnap: null, dataBlock })).present).toBe(false);
  });
  it("is absent in the other two registers — no card, no ghost", () => {
    for (const r of ["snapshots", "blocks"] as const) {
      const s = details({ mode: "ledger", ledgerRegister: r, snap: snapPick, metaSnap: ms, dataBlock });
      expect(slot(s).present).toBe(false);
      expect(slot(s).hint).toBeNull();
    }
  });
  it("a data block commit is the focus slot", () => {
    expect(focusSlotId({ ...data({ snap: snapPick, metaSnap: ms, dataBlock }), selStack: ["dataBlock", "metaSnap", "snap"] })).toBe("dataBlock");
  });
});

// NO NODE CARD IN TRANSACTION BLOCKS (2026-11-07): the register draws no metagraph snapshot, so its
// signer rung has nothing to hang from — no card, no ghost; the selection itself is untouched.
describe("the node slot in Snapshots", () => {
  it("is absent, card and ghost, in every register (2026-11-07 Transaction blocks; 2026-11-08 the whole view)", () => {
    for (const r of ["snapshots", "blocks", "data"] as const) {
      const c = detailsCards(details({ mode: "ledger", ledgerRegister: r, inspect: nodePick })).find((x) => x.id === "node")!;
      expect(c.present, r).toBe(false);
      expect(ghostIds(detailsCards(details({ mode: "ledger", ledgerRegister: r }))), r).not.toContain("node");
    }
  });
});

// THE LANE HOLDS STILL IN TRANSACTION BLOCKS (2026-11-08): a DAG block commits no metagraph snapshot,
// and its empty slot used to ghost BELOW the block card (a ghost waits under the chosen cards), which
// read as the two cards swapping places. With a block committed the snapshot slot is card or nothing.
describe("the metagraph snapshot slot under a committed block", () => {
  const block = { chain: "dag", hash: "abc", ordinal: 42, anchorOrd: 42 };
  const ms = { metaId: "dor", ordinal: 5, hash: "m5", globalOrdinal: 42, ts: "t" };
  const slot = (s: RailManifestState) => detailsCards(s).find((c) => c.id === "metaSnap")!;
  it("ghosts with no block, is nothing under a DAG block, and is the card under a token block", () => {
    expect(slot(details({ mode: "ledger", ledgerRegister: "blocks", snap: snapPick })).hint).not.toBeNull();
    const dag = slot(details({ mode: "ledger", ledgerRegister: "blocks", snap: snapPick, block }));
    expect(dag.present).toBe(false);
    expect(dag.hint).toBeNull();
    const tok = slot(details({ mode: "ledger", ledgerRegister: "blocks", snap: snapPick, block: { ...block, chain: "dor", ordinal: 5 }, metaSnap: ms }));
    expect(tok.present).toBe(true);
  });
  it("the other registers keep their ghost whatever is held", () => {
    expect(slot(details({ mode: "ledger", ledgerRegister: "snapshots", snap: snapPick, block })).hint).not.toBeNull();
  });
});

// THE METAGRAPH CARD ON A DAG BLOCK (user, 2026-11-20): under All, Transaction blocks' DAG block names
// the DAG — derived, never committed, and never over a network the reader committed in the tick.
describe("metagraphCardNetwork — a DAG block names the DAG", () => {
  const snap = { data: { ordinal: 42 } };
  const dagBlock = { chain: "dag", hash: "h", ordinal: 0, anchorOrd: 42 };
  it("stands on the DAG under All with a DAG block in its own tick", () => {
    expect(cardOnDagBlock({ snap, block: dagBlock })).toBe(true);
    expect(metagraphCardNetwork({ mode: "ledger", filter: "all", snap, block: dagBlock })).toBe("dag");
  });
  it("not for a token block, another tick's block, or under a network committed in the tick", () => {
    expect(metagraphCardNetwork({ mode: "ledger", filter: "all", snap, block: { ...dagBlock, chain: "dor" } })).toBe("all");
    expect(metagraphCardNetwork({ mode: "ledger", filter: "all", snap, block: { ...dagBlock, anchorOrd: 41 } })).toBe("all");
    expect(metagraphCardNetwork({ mode: "ledger", filter: "all", snap, block: dagBlock, tickNet: { metaId: "dor", globalOrdinal: 42 } })).toBe("dor");
  });
  it("a filter keeps its own card", () => {
    expect(metagraphCardNetwork({ mode: "ledger", filter: "dor", snap, block: dagBlock })).toBe("dor");
  });
});

// THE SUPPLY VIEW'S LANE (2026-12-02): the view's own card on top, then the plant's two rungs, then
// a carried node. The bracket and part cards stand when committed, else as ghosts with their gesture.
describe("the Supply view's lane", () => {
  const plant = (over: Partial<RailManifestState> = {}) => detailsCards(details({ mode: "supply", ...over }));
  const card = (id: string, over: Partial<RailManifestState> = {}) => plant(over).find((c) => c.id === id)!;
  it("runs supply → Input and output → holders → part, and rests on the Supply card", () => {
    expect(ladderSlotIds("supply")).toEqual(["notes", "supply", "deck", "bracket", "part"]);
    expect(LANE_REST.supply).toBe("supply");
  });
  it("the Supply card always stands, never a ghost, keyed on the view", () => {
    const c = card("supply");
    expect(c.present).toBe(true);
    expect(c.hint).toBeNull();
    expect(c.subjectKey).toBe("supply");
    // …and no other view's lane holds it.
    for (const mode of ["hyper", "geo", "ledger", "trend"] as const) expect(detailsCards(details({ mode })).find((x) => x.id === "supply")!.present).toBe(false);
  });
  it("Input and output always stands in its own slot above the holders; a committed deck never fills the holders slot", () => {
    expect(card("deck")).toMatchObject({ present: true, hint: null, subjectKey: "deck" });
    expect(card("deck", { plantBracket: "team" } as Partial<RailManifestState>).present).toBe(true);
    const onDeck = { plantBracket: "deck" } as Partial<RailManifestState>;
    expect(card("bracket", onDeck)).toMatchObject({ present: false, subjectKey: null });
    expect(card("bracket", onDeck).hint).not.toBeNull();
    expect(focusSlotId({ ...details({ mode: "supply", plantBracket: "deck" }), selStack: ["bracket"] })).toBe("deck");
    for (const mode of ["hyper", "geo", "ledger", "trend"] as const) expect(detailsCards(details({ mode })).find((x) => x.id === "deck")!.present).toBe(false);
  });
  it("a bracket and a part stand when committed, keyed on their ids, else ghost with their gesture", () => {
    expect(card("bracket").present).toBe(false);
    expect(card("part").present).toBe(false);
    expect(ghostIds(plant())).toEqual(["bracket", "part"]);
    const held = { plantBracket: "team", plantPart: "liq.treasury" } as Partial<RailManifestState>;
    expect(card("bracket", held)).toMatchObject({ present: true, subjectKey: "team" });
    expect(card("part", held)).toMatchObject({ present: true, subjectKey: "liq.treasury" });
    // The bracket's gesture names no bracket: its eyebrow already says it (the copy rule below).
    expect(card("bracket").hint).toBe("Click one in the plant.");
    expect(card("part").hint).toBe("Click a Team tank, or a pipe.");
    expect(card("node").hint).toBeNull();
    // A group that is one container holds nothing finer: no ghost under it. Team and the deck do.
    expect(card("part", { plantBracket: "exchanges" } as Partial<RailManifestState>).hint).toBeNull();
    expect(card("part", { plantBracket: "locked" } as Partial<RailManifestState>).hint).toBeNull();
    expect(card("part", { plantBracket: "team" } as Partial<RailManifestState>).hint).not.toBeNull();
    expect(card("part", { plantBracket: "deck" } as Partial<RailManifestState>).hint).not.toBeNull();
  });
  it("the Supply card's head has no eyebrow, so folded it reads as one row naming \"Supply\" once", () => {
    // The folded-entry grammar is slot + name on one row; a head with no eyebrow (the AI card's) is its
    // marked title alone. An eyebrow "Supply" over the title "Supply" said the word twice.
    const src = readFileSync("components/inspector/SupplyPane.tsx", "utf8");
    const head = src.slice(src.indexOf("<CardHead"), src.indexOf("/>", src.indexOf("titleKey=")));
    expect(head).not.toMatch(/\beyebrow=/);
    expect(head.match(/>Supply</g) ?? []).toHaveLength(1);
  });
  it("the plant's ghosts stand only in the view that draws the plant", () => {
    for (const mode of ["hyper", "geo", "ledger", "trend"] as const) {
      const ids = ghostIds(detailsCards(details({ mode })));
      expect(ids).not.toContain("bracket");
      expect(ids).not.toContain("part");
    }
  });
  it("the focus is the Supply card at rest, the newest plant commit once chosen", () => {
    expect(focusSlotId(details({ mode: "supply" }))).toBe("supply");
    expect(focusSlotId({ ...details({ mode: "supply", plantBracket: "team", plantPart: "liq.treasury" }), selStack: ["part", "bracket"] })).toBe("part");
    expect(focusSlotId({ ...details({ mode: "supply", plantBracket: "team" }), selStack: ["bracket"] })).toBe("bracket");
  });
});

describe("the Supply lane holds no Metagraph and no Node card", () => {
  it("neither card stands nor invites, whatever is carried in", () => {
    const cards = detailsCards(details({ mode: "supply", filter: "dor", plantBracket: "deck", plantPart: "fee.dor" }));
    for (const id of ["context", "node"]) {
      const c = cards.find((x) => x.id === id)!;
      expect(c.present, id).toBe(false);
    }
    expect(ladderSlotIds("supply")).toEqual(["notes", "supply", "deck", "bracket", "part"]);
  });
});
