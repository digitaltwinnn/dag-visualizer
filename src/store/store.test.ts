import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "./store";
import { metaSnapDeepKey } from "@/src/data/types";

describe("store.live / lastGoodAt", () => {
  it("records lastGoodAt on a live read and keeps it through a drop", () => {
    useStore.getState().setLive(true, 1000);
    expect(useStore.getState().live).toBe(true);
    expect(useStore.getState().lastGoodAt).toBe(1000);
    useStore.getState().setLive(false); // drop — no new timestamp
    expect(useStore.getState().live).toBe(false);
    expect(useStore.getState().lastGoodAt).toBe(1000); // preserved
  });
});

describe("store.engineReady", () => {
  it("defaults false and flips true once", () => {
    expect(useStore.getState().engineReady).toBe(false);
    useStore.getState().setEngineReady(true);
    expect(useStore.getState().engineReady).toBe(true);
  });
});

describe("the metagraph-snapshot slot", () => {
  it("holds one metagraph snapshot and bumps the selection stack like every other slot", () => {
    const sel = { metaId: "DAG0", ordinal: 745190, hash: "abc", globalOrdinal: 4200, ts: "t" };
    useStore.getState().setMetaSnap(sel);
    expect(useStore.getState().metaSnap).toEqual(sel);
    expect(useStore.getState().selStack[0]).toBe("metaSnap");
    useStore.getState().setMetaSnap(null);
    expect(useStore.getState().metaSnap).toBeNull();
    expect(useStore.getState().selStack).not.toContain("metaSnap");
  });
});

describe("the deep channel read cache", () => {
  it("keys a decode by tick + metagraph + the snapshot's OWN ordinal, keeping the first value", () => {
    const d = {
      globalOrdinal: 42, metaId: "DAG0", ordinal: 7, height: 8, subHeight: 9, epochProgress: 10,
      lastSnapshotHash: "h", fee: 1, bytes: 2, blocks: 0, signers: ["04917e4b"],
      stateKeys: [{ key: "updates", count: 3 }], stateBytes: 929, stateProof: "p",
      state: "{}", dataBlockSigners: [], dataTxCount: 0, dataTx: "",
    };
    expect(metaSnapDeepKey(42, "DAG0", 7)).toBe("42:DAG0:7");
    useStore.getState().setMetaSnapDeep(d);
    expect(useStore.getState().metaSnapDeep[metaSnapDeepKey(42, "DAG0", 7)]).toEqual(d);
    useStore.getState().setMetaSnapDeep({ ...d, bytes: 999 });
    expect(useStore.getState().metaSnapDeep[metaSnapDeepKey(42, "DAG0", 7)].bytes).toBe(2);
  });
});

describe("the trends view's channels", () => {
  // Each test is self-contained: reset the trend channels (and mode) here rather than relying
  // on ordering between tests — a shared singleton store persists state across `it` blocks.
  beforeEach(() => {
    useStore.setState({
      mode: "hyper",
      trendCursorMs: null,
      trendMetric: "snapshots",
      trendScroll: 0,
      trendFocus: null,
      trendScale: "shared",
      trendWindow: "30d",
      trendRange: null,
      trendIds: [],
    });
  });

  it("defaults to no cursor, the snapshots metric and a stacked layout", () => {
    const s = useStore.getState();
    expect(s.trendCursorMs).toBeNull();
    expect(s.trendMetric).toBe("snapshots");
    expect(s.trendScroll).toBe(0);
    expect(s.trendFocus).toBeNull();
    // SHARED IS THE DEFAULT (the document's own rule): a column of charts is read AS a column
    // first, and autoscaled per-plane it says "these are the same size" about networks that are
    // nothing of the kind. The honest reading is the one that needs no gesture.
    expect(s.trendScale).toBe("shared");
    // THIRTY DAYS, and no brushed range (user, 2026-09-29: "make 30d the default range") — read
    // from the store's REAL initial state, since this suite's beforeEach sets its own fixture.
    expect(useStore.getInitialState().trendWindow).toBe("30d");
    expect(s.trendRange).toBeNull();
    // The ranked roster starts EMPTY — no view is mounted, so there is genuinely nothing to place.
    expect(s.trendIds).toEqual([]);
  });

  it("the ranked roster is published by reference", () => {
    // ⚠️ The Engine's change signal is `!==` on this array (the fourth React → Engine publish
    // channel). A setter that copied, sorted or normalised would mint a fresh reference on every
    // publish and retarget the projector's ease every frame — so the stored value must BE the
    // array handed in.
    const ids = ["dor-metagraph", "pacaswap"];
    useStore.getState().setTrendIds(ids);
    expect(useStore.getState().trendIds).toBe(ids);
    useStore.getState().setTrendIds([]);
    expect(useStore.getState().trendIds).toEqual([]);
  });

  it("the scale preference flips, and a view switch leaves it alone", () => {
    useStore.getState().setTrendScale("own");
    expect(useStore.getState().trendScale).toBe("own");
    // NOT view-scoped, unlike `trendFocus`: it is how the reader likes their charts drawn, not a
    // rung of the ladder, so leaving and returning must not silently undo their choice.
    useStore.getState().setMode("hyper");
    expect(useStore.getState().trendScale).toBe("own");
    useStore.getState().setTrendScale("shared");
    expect(useStore.getState().trendScale).toBe("shared");
  });

  it("picking a window CLEARS the committed range — a window is a range statement too", () => {
    useStore.getState().setTrendRange({ fromMs: 1_700_000_000_000, toMs: 1_700_003_600_000 });
    expect(useStore.getState().trendRange).toEqual({ fromMs: 1_700_000_000_000, toMs: 1_700_003_600_000 });
    useStore.getState().setTrendWindow("7d");
    expect(useStore.getState().trendWindow).toBe("7d");
    // The document's own rule for its zoom pills, carried into the view: the two say the same
    // kind of thing about what is on screen, so the newer statement retires the older.
    expect(useStore.getState().trendRange).toBeNull();
  });

  it("the window and the range are NOT view-scoped — a view switch leaves both standing", () => {
    useStore.getState().setTrendWindow("24h");
    useStore.getState().setTrendRange({ fromMs: 1_700_000_000_000, toMs: 1_700_003_600_000 });
    useStore.getState().setMode("hyper");
    expect(useStore.getState().trendWindow).toBe("24h");
    expect(useStore.getState().trendRange).toEqual({ fromMs: 1_700_000_000_000, toMs: 1_700_003_600_000 });
    // And clearing a range is its own gesture, not a side effect of anything else.
    useStore.getState().setTrendRange(null);
    expect(useStore.getState().trendRange).toBeNull();
    expect(useStore.getState().trendWindow).toBe("24h");
  });

  it("committing a focus does not move the cursor", () => {
    useStore.getState().setTrendCursor(1_700_000_000_000);
    useStore.getState().setTrendFocus("dor-metagraph");
    expect(useStore.getState().trendCursorMs).toBe(1_700_000_000_000);
    expect(useStore.getState().trendFocus).toBe("dor-metagraph");
  });

  it("leaving the trends view clears the focus but keeps the cursor", () => {
    useStore.getState().setMode("trend");
    useStore.getState().setTrendCursor(1_700_000_000_000);
    useStore.getState().setTrendFocus("dor-metagraph");
    useStore.getState().setMode("hyper");
    expect(useStore.getState().trendFocus).toBeNull();
    expect(useStore.getState().trendCursorMs).toBe(1_700_000_000_000);
  });
});

describe("History arrives on the DAG's plane (2026-10-26)", () => {
  // Each test ARRIVES, so each starts outside History with nothing focused.
  beforeEach(() => useStore.setState({ mode: "hyper", trendFocus: null, trendScroll: 0, trendRotation: 0 }));
  it("entering under All brings the DAG's plane forward, unranked (R70: the note keeps the resting box), and starts at the top of the deck", () => {
    useStore.setState({ filter: "all", trendScroll: 4, selStack: [] });
    useStore.getState().setMode("trend");
    const s = useStore.getState();
    expect(s.trendFocus).toBe("dag");
    expect(s.trendScroll).toBe(0);
    expect(s.selStack).toEqual([]);
  });
  it("a committed filter arrives as itself", () => {
    useStore.setState({ filter: "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM" });
    useStore.getState().setMode("trend");
    expect(useStore.getState().trendFocus).toBeNull();
  });
  it("a switch to the view you are already in keeps the deck as it stands (the footer link, Back from /about)", () => {
    useStore.setState({ filter: "all" });
    useStore.getState().setMode("trend");
    useStore.getState().setTrendFocus("dor-metagraph");
    useStore.setState({ trendScroll: 3, trendRotation: 2 });
    useStore.getState().setMode("trend");
    const s = useStore.getState();
    expect([s.trendFocus, s.trendScroll, s.trendRotation]).toEqual(["dor-metagraph", 3, 2]);
  });
});

describe("the raw layer returns to the view a door left (2026-09-26)", () => {
  it("closing the layer restores the door's view and clears the return", () => {
    const st = useStore.getState();
    st.setMode("trend");
    st.setMode("ledger");
    st.setRawReturnMode("trend");
    st.setSection("data");
    expect(useStore.getState().mode).toBe("ledger");
    st.setSection("scene");
    expect(useStore.getState().mode).toBe("trend");
    expect(useStore.getState().rawReturnMode).toBeNull();
  });

  it("a view switch while the layer is open forgets the return", () => {
    const st = useStore.getState();
    st.setMode("ledger");
    st.setRawReturnMode("trend");
    st.setSection("data");
    st.setMode("geo");
    st.setSection("scene");
    expect(useStore.getState().mode).toBe("geo");
  });

  it("closing a layer nobody door-opened changes nothing", () => {
    const st = useStore.getState();
    st.setMode("ledger");
    st.setSection("data");
    st.setSection("scene");
    expect(useStore.getState().mode).toBe("ledger");
  });
});

// A re-pick is a real commit (user-visible since `railNet` took Hypergraph's clicks, the review of
// 2026-11-02): under a boxed node, the network's own hub brings its card forward.
describe("setRailNet", () => {
  it("re-picking the network the view stands on still brings its card forward", () => {
    useStore.setState({ filter: "dor", railNet: null, selStack: ["node", "network"] as never });
    useStore.getState().setRailNet(null);
    expect(useStore.getState().selStack[0]).toBe("network");
    useStore.setState({ filter: "all", railNet: "dor", selStack: ["node", "network"] as never });
    useStore.getState().setRailNet("dor");
    expect(useStore.getState().selStack[0]).toBe("network");
    useStore.setState({ railNet: null, selStack: [] });
  });
});

describe("store.ledgerRegister / block", () => {
  it("holds the ledger register as a setting with a motion cause, and a block selection", () => {
    useStore.getState().setLedgerRegister("blocks");
    expect(useStore.getState().ledgerRegister).toBe("blocks");
    expect(useStore.getState().motionCause).toEqual({ kind: "register", id: "blocks" });
    useStore.getState().setBlock({ chain: "dag", hash: "h", ordinal: 7241523, anchorOrd: 7241523 });
    expect(useStore.getState().block?.hash).toBe("h");
    useStore.getState().setBlockRead("dag:7241523", { blocks: [] });
    expect(useStore.getState().blockReads["dag:7241523"]).toEqual({ blocks: [] });
  });
  it("leaving the view takes the block's rank with it", () => {
    useStore.setState({ mode: "ledger", block: null, selStack: ["snap"] });
    useStore.getState().setBlock({ chain: "dag", hash: "h", ordinal: 1, anchorOrd: 1 });
    useStore.getState().setMode("geo");
    expect(useStore.getState().block).toBeNull();
    expect(useStore.getState().selStack).not.toContain("block");
    useStore.setState({ selStack: [] });
  });
  it("a block commit ranks in the recency stack, and its release leaves it", () => {
    useStore.setState({ block: null, selStack: ["snap"] });
    useStore.getState().setBlock({ chain: "dag", hash: "h", ordinal: 1, anchorOrd: 1 });
    expect(useStore.getState().selStack).toEqual(["block", "snap"]);
    useStore.getState().setBlock(null);
    expect(useStore.getState().selStack).toEqual(["snap"]);
    useStore.setState({ selStack: [] });
  });
  it("retainBlockReads drops every read and miss outside the window — no key is exempt", () => {
    const st = useStore.getState();
    for (const k of ["dag:1", "dag:2", "DOR:frontier"]) st.setBlockRead(k, { blocks: [] });
    st.setBlockReadMiss("dag:2");
    useStore.getState().retainBlockReads(new Set(["dag:1"]));
    const n = useStore.getState();
    expect(Object.keys(n.blockReads).sort()).toEqual(["dag:1"]);
    expect(n.blockReadMiss["dag:2"]).toBeUndefined();
  });
  it("leaving the Snapshots view clears the block, as it clears the pin", () => {
    useStore.getState().setMode("ledger");
    useStore.getState().setBlock({ chain: "dag", hash: "h", ordinal: 1, anchorOrd: 1 });
    useStore.getState().setHoverBlock("h");
    useStore.getState().setMode("geo");
    expect(useStore.getState().block).toBeNull();
    expect(useStore.getState().hoverBlock).toBeNull();
  });
  it("the block measure is a plain setting", () => {
    useStore.getState().setBlockMeasure("fee");
    expect(useStore.getState().blockMeasure).toBe("fee");
  });
  it("the Data blocks register's measure is its own plain setting, and starts on its data updates (D6)", () => {
    expect(useStore.getInitialState().dataMeasure).toBe("data");
    useStore.getState().setDataMeasure("fee");
    expect(useStore.getState().dataMeasure).toBe("fee");
    expect(useStore.getState().ledgerMeasure).toBe(useStore.getInitialState().ledgerMeasure);
    useStore.getState().setDataMeasure("data");
  });
  it("the block window's status is a plain data-bridge setting", () => {
    useStore.getState().setBlockWindowStatus({ around: 5, status: "beyond" });
    expect(useStore.getState().blockWindowStatus).toEqual({ around: 5, status: "beyond" });
    useStore.getState().setBlockWindowStatus(null);
    expect(useStore.getState().blockWindowStatus).toBeNull();
  });
});

// The plant's two rungs and its hover channel are the Supply view's own (LEVEL_CARRY view-scoped):
// leaving the view clears them, and their ranks with them.
describe("leaving the Supply view", () => {
  it("clears plantBracket, plantPart and hoverPlant, and drops their slots", () => {
    useStore.setState({ mode: "supply", plantBracket: "team", plantPart: "liq.treasury", hoverPlant: "liq.stardust", selStack: ["part", "bracket", "node"] });
    useStore.getState().setMode("hyper");
    const s = useStore.getState();
    expect(s.plantBracket).toBeNull();
    expect(s.plantPart).toBeNull();
    expect(s.hoverPlant).toBeNull();
    expect(s.selStack).toEqual(["node"]);
  });
  it("the hover channel previews only: it writes no selection", () => {
    useStore.setState({ mode: "supply", plantBracket: null, plantPart: null, selStack: [] });
    useStore.getState().setHoverPlant("exchanges");
    const s = useStore.getState();
    expect(s.hoverPlant).toBe("exchanges");
    expect(s.plantBracket).toBeNull();
    expect(s.selStack).toEqual([]);
    useStore.getState().setHoverPlant(null);
  });
  it("a holder's side (a staked tank, a staking pipe) rides a holder's hover, a deck side the deck's", () => {
    const st = useStore.getState();
    st.setHoverPlant("community", "valve");
    expect(useStore.getState().hoverPlantSide).toBe("valve");
    st.setHoverPlant("community", "staked");
    expect(useStore.getState().hoverPlantSide).toBe("staked");
    st.setHoverPlant("community", "in");
    expect(useStore.getState().hoverPlantSide).toBeNull();
    st.setHoverPlant("deck", "valve");
    expect(useStore.getState().hoverPlantSide).toBeNull();
    st.setHoverPlant("deck", "out");
    expect(useStore.getState().hoverPlantSide).toBe("out");
    st.setHoverPlant(null);
  });
});
