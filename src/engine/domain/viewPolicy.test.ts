import { describe, it, expect } from "vitest";
import type { Mode } from "@/src/store/store";
import type { LedgerRegister } from "@/src/store/mode";
import { DEFAULT_REGISTER, REGISTER_DATA_BLOCKS, REGISTER_LAYER, REGISTER_SOURCE, VIEW_POLICIES, drawsDataBlocks, readsBlockWindow, registerOf, registerRuns, PITCH_PLAY } from "./viewPolicy";
import { is3D } from "./viewTransition";

const MODES: Mode[] = ["hyper", "geo", "ledger", "trend", "supply", "soon"];
const CANVAS_MODES: Mode[] = ["hyper", "geo", "ledger", "trend", "supply"];
const FLAT_MODES: Mode[] = ["soon"];

describe("VIEW_POLICIES", () => {
  it("a pitch-locked view keeps a little tilt either side of its pitch (2026-12-08)", () => {
    expect(VIEW_POLICIES.supply.pitchLocked).toBe(true);
    expect(PITCH_PLAY).toBeGreaterThan(0);
    expect(PITCH_PLAY).toBeLessThan(0.3); // a bit, never the free orbit
  });
  it("the supply row parks the fleet, draws the plant, picks the plant", () => {
    const p = VIEW_POLICIES.supply;
    expect(p.canvas).toBe(true);
    expect(p.fleet).toBe("parked");
    expect(p.show.supplyPlant).toBe(true);
    expect(p.pickSources).toEqual(["supply"]);
    expect(p.rawSurface).toBe("records");
    expect(p.bandContent).toBe("vitals");
    // Its note is one for the whole plant, whatever the filter (2026-12-05).
    expect(p.aiNotes).toBe(true);
    expect(p.noteScope).toBe("whole");
    expect(p.metagraphCard).toBe("filter");
    expect(p.exactWindow).toBe(true);
  });
  it("no other view draws the plant or reads the exact window", () => {
    for (const m of MODES.filter((m) => m !== "supply")) {
      expect(VIEW_POLICIES[m].show.supplyPlant).toBe(false);
      expect(VIEW_POLICIES[m].exactWindow).toBe(false);
    }
  });

  it("defines exactly the six modes", () => {
    expect(Object.keys(VIEW_POLICIES).sort()).toEqual([...MODES].sort());
  });

  it("gives canvas ONLY to the five 3D modes", () => {
    for (const m of CANVAS_MODES) expect(VIEW_POLICIES[m].canvas).toBe(true);
    for (const m of FLAT_MODES) expect(VIEW_POLICIES[m].canvas).toBe(false);
  });

  it("enables travelling-packet arcs ONLY in geo", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].sims.arcs).toBe(m === "geo");
  });

  // DoF was dropped on 2026-07-17 (the bokeh read as fuzz on the selection) and restored on
  // 2026-09-13 once the sharp zone and hyper's bloom had both been re-tuned — see the policy
  // row's own note. What the rule has always been is that DoF is HYPER'S ALONE: geo's globe
  // doesn't need it, the ledger's chamber is coplanar, and a flat view has no depth to blur.
  it("makes only hyper dofEligible", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].dofEligible).toBe(m === "hyper");
  });

  it("morphs hyper→toHyper, geo→toGeo, ledger→frozen, flat→toHyper", () => {
    expect(VIEW_POLICIES.hyper.morph).toBe("toHyper");
    expect(VIEW_POLICIES.geo.morph).toBe("toGeo");
    expect(VIEW_POLICIES.ledger.morph).toBe("frozen");
    for (const m of FLAT_MODES) expect(VIEW_POLICIES[m].morph).toBe("toHyper");
  });

  it("shows the ledger chamber ONLY in ledger", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].show.ledger).toBe(m === "ledger");
  });

  // The trends GROUND is the one thing TrendsView draws in WebGL, and it belongs to that view
  // alone — the DOM chart planes would otherwise stand in a void. It is a `show` row rather than
  // a `mode === "trend"` in the Engine for convention 7's reason: the Engine owns root-group
  // visibility (rule 6), so the view has to be TOLD whether it is on, and the allow-list is where
  // a fifth view answers that question for itself.
  it("shows the trends ground ONLY in trend", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].show.trendGround).toBe(m === "trend");
  });

  // The bottom vitals band (2026-08-30 — the vitals leave the command bar) mounts in every 3D
  // view and never beside a flat view's `preview` wireframe (rule 10). Pinned here rather than
  // left to `BottomStream` because the flag governs TWO things that must agree: whether the band
  // mounts, and whether `--bottom-reserve` reserves any space for it.
  it("mounts the bottom vitals band in every 3D view and no flat one", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].vitalsLane).toBe(VIEW_POLICIES[m].canvas);
  });

  // The band is ONE mounted surface whose CONTENT is per view (2026-09-18): `vitalsLane` says
  // whether it mounts and reserves space, `bandContent` says what it holds. Pinned as an
  // allow-list rather than "everything except trend", which is the deny-list shape convention 7
  // exists to prevent — a sixth view must answer for itself.
  it("fills the band with vitals cells everywhere but the trends view, which gets the timeline", () => {
    expect(VIEW_POLICIES.trend.bandContent).toBe("timeline");
    for (const m of MODES) {
      if (m === "trend") continue;
      expect(VIEW_POLICIES[m].bandContent, `${m} should still show the vitals cells`).toBe("vitals");
    }
  });

  it("states a band's shared window once — only the Snapshots band has one", () => {
    // Its cards are all cut from one measured window, so the band says it once above its corner
    // and the cards stay quiet; every other band holds live readings, or (History) its own range.
    expect(VIEW_POLICIES.ledger.bandWindow).toBe("24h");
    for (const m of ["hyper", "geo", "trend", "soon"] as const) {
      expect(VIEW_POLICIES[m].bandWindow, `${m} has no shared window to state`).toBeNull();
    }
  });

  it("gives flat views NO sims, NO picks, NO DoF, NO canvas, NO show", () => {
    for (const m of FLAT_MODES) {
      const p = VIEW_POLICIES[m];
      expect(p.canvas).toBe(false);
      expect(p.dofEligible).toBe(false);
      expect(p.pickSources).toEqual([]);
      expect(Object.values(p.sims).every((v) => v === false)).toBe(true);
      expect(Object.values(p.show).every((v) => v === false)).toBe(true);
    }
  });

  it("resolves pick sources per the pick registry", () => {
    expect(VIEW_POLICIES.hyper.pickSources).toEqual(["globe", "layers"]);
    expect(VIEW_POLICIES.geo.pickSources).toEqual(["globe", "baseRing"]); // the rings pick only where they are drawn
    expect(VIEW_POLICIES.ledger.pickSources).toEqual(["ledger", "globe"]);
  });

  it("freezes hub orbits everywhere except hyper", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].sims.hubOrbits).toBe(m === "hyper");
  });

  // The chip env sheen is per-view, and the RELATION is the design (the numbers may move):
  // the ledger runs LOWER than every other view — its trays hold coplanar flat chips, so at the
  // resting pose full sheen mirrors on every chip at once and washes the tray toward white — but
  // NOT zero: zero went bland and dropped the parked grids' bloom in one visible step at the
  // transition boundary (user, 2026-08-30, both directions the same day).
  // …and geo joined it low on 2026-09-28 (a co-located stack of thirty caps is denser than a
  // tray, and read as "too shiny" at the ledger's half): the two DENSE-chip views run below the
  // rest, both above zero. Hyper's spheres skip the env and its row states the full gain.
  it("keeps the two dense-chip views' sheen low but above zero, below every other view", () => {
    const dense = ["ledger", "geo"] as const;
    for (const d of dense) expect(VIEW_POLICIES[d].chipEnv).toBeGreaterThan(0);
    const ceiling = Math.max(...dense.map((d) => VIEW_POLICIES[d].chipEnv));
    for (const m of MODES) {
      if (!(dense as readonly string[]).includes(m)) expect(VIEW_POLICIES[m].chipEnv).toBeGreaterThan(ceiling);
    }
  });
});

describe("the trends view is registered and inert", () => {
  it("is a 3D view", () => {
    expect(is3D("trend")).toBe(true);
  });

  it("shows no shared geometry and picks nothing", () => {
    const p = VIEW_POLICIES.trend;
    expect(p.canvas).toBe(true);
    expect(p.show).toEqual({ hyperFurniture: false, globeSurface: false, ledger: false, trendGround: true, supplyPlant: false });
    expect(p.pickSources).toEqual([]);
    expect(p.sims).toEqual({ arcs: false, hubOrbits: false, globeSpin: false });
  });

  it("parks the fleet rather than placing it", () => {
    expect(VIEW_POLICIES.trend.fleet).toBe("parked");
    expect(VIEW_POLICIES.hyper.fleet).toBe("placed");
  });

  // The explorer follows the open card down — except in a view whose first level is its own AXIS
  // (Snapshots: the global snapshots in time), where it rests on that list (user, 2026-10-07).
  it("rests the explorer on the axis only where the root list IS the view's axis", () => {
    expect(VIEW_POLICIES.ledger.explorerDepth).toBe("axis");
    for (const m of ["hyper", "geo", "trend", "soon"] as const) expect(VIEW_POLICIES[m].explorerDepth).toBe("follow");
  });

  it("answers RAW with a door onto the records, which History has none of its own", () => {
    expect(VIEW_POLICIES.trend.rawSurface).toBe("buckets");
    expect(VIEW_POLICIES.ledger.rawSurface).toBe("records");
  });

  // The AI note opts in per view (convention 7): the five 3D views carry one, the placeholder none.
  it("opts the five 3D views into AI notes and the placeholder out", () => {
    for (const m of ["hyper", "geo", "ledger", "trend", "supply"] as const) expect(VIEW_POLICIES[m].aiNotes).toBe(true);
    expect(VIEW_POLICIES.soon.aiNotes).toBe(false);
  });

  it("scopes selections to a global snapshot in Snapshots alone", () => {
    expect(VIEW_POLICIES.ledger.tickScoped).toBe(true);
    for (const m of ["hyper", "geo", "trend", "soon"] as const) expect(VIEW_POLICIES[m].tickScoped).toBe(false);
  });

  it("lets the rail browse in Hypergraph and Geography alone", () => {
    for (const m of ["hyper", "geo"] as const) expect(VIEW_POLICIES[m].railBrowses).toBe(true);
    for (const m of ["ledger", "trend", "soon"] as const) expect(VIEW_POLICIES[m].railBrowses).toBe(false);
  });

  it("says what each view's note reads its subject from", () => {
    expect(VIEW_POLICIES.ledger.noteScope).toBe("chamber");
    expect(VIEW_POLICIES.trend.noteScope).toBe("history");
    for (const m of ["hyper", "geo", "soon"] as const) expect(VIEW_POLICIES[m].noteScope).toBe("network");
  });

  // `chartStack` is the flag `components/TrendStack.tsx` gates its mount on (convention 7 — gate
  // on the view a behaviour is FOR, never `mode === "x"`).
  it("mounts the chart-plane stack only in trend", () => {
    expect(VIEW_POLICIES.trend.chartStack).toBe(true);
    // History arrives on the DAG's own plane; nothing else has a plane to bring forward.
    expect(VIEW_POLICIES.trend.entryPlane).toBe("dag");
    for (const m of ["hyper", "geo", "ledger", "soon"] as const) expect(VIEW_POLICIES[m].entryPlane).toBeNull();
    expect(VIEW_POLICIES.hyper.chartStack).toBe(false);
  });

  // ⚠️ THE IDLE ORBIT IS A ROW, NOT A DENY-LIST (2026-09-18). `Engine._applyDestLayout` carried
  // `controls.autoRotate = mode !== "geo"` — the shape convention 7 exists to prevent — and it had
  // already gone wrong: the trends view inherited hyper's spin by default, which slid a page of
  // charts sideways forever and kept `TrendStackSync`'s idle skip from ever engaging. Every value
  // below is what the old expression GAVE that view, so this pins the preservation as much as the
  // rule: `ledger` is false because its branch in `_applyDestLayout` returns before the generic
  // line ever ran, and `hyper` is true because that line did run for it — even though its camera
  // does not in fact orbit, `CameraDirector.focusFilter` having switched it off a moment later.
  // Measured in the browser after the change: camera drift over 1.5s idle is 0 in all four views.
  it("switches the pointer orbit off in trend (its billboard deck moves by the focus re-deal) and in geo (the drag orbits the subject); zoom stays", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].rotate).toBe(m !== "trend" && m !== "geo");
  });
  // A DRAG ORBITS THE SUBJECT IN GEOGRAPHY ALONE (2026-10-19, `domain/subjectOrbit.ts`), and a
  // view that does never also runs the stock orbit — two movers under one pointer would fight.
  // THE METAGRAPH CARD STANDS ON EACH VIEW'S OWN SUBJECT (2026-10-19): the node's network in geo,
  // the tick's in the ledger, the plane in front in History, the filter elsewhere.
  it("names what the Metagraph card stands on, per view", () => {
    expect(VIEW_POLICIES.geo.metagraphCard).toBe("node");
    expect(VIEW_POLICIES.ledger.metagraphCard).toBe("tickNet");
    expect(VIEW_POLICIES.trend.metagraphCard).toBe("plane");
    expect(VIEW_POLICIES.hyper.metagraphCard).toBe("filter");
    // A folded card's title starts on one x: the column fits the view's longest slot noun, and
    // Snapshots' two long ones do not set theirs (user, 2026-10-31).
    expect(VIEW_POLICIES.hyper.entryColumn).toBe("8.3em");
    for (const mode of ["geo", "ledger", "trend"] as const) expect(VIEW_POLICIES[mode].entryColumn).toBe("7.1em");
    expect(VIEW_POLICIES.soon.metagraphCard).toBe("filter");
  });
  it("the subject orbit is geo's alone, and never alongside the stock camera orbit", () => {
    for (const m of MODES) {
      expect(VIEW_POLICIES[m].dragOrbitsSubject).toBe(m === "geo");
      expect(VIEW_POLICIES[m].dragOrbitsSubject && VIEW_POLICIES[m].rotate).toBe(false);
    }
  });

  // ⚠️ A NODE COMMITS ITS NETWORK ONLY IN HYPER (user, 2026-09-26 for geo, 2026-09-29 for the
  // ledger's explorer signer row). Was a `mode !== "geo"` deny-list in pickActions, which handed
  // the ledger hyper's filter-first by default.
  it("lets only hyper's node select commit the network filter", () => {
    for (const m of MODES) expect(VIEW_POLICIES[m].nodeCommitsNetwork).toBe(m === "hyper");
  });

  it("says per view whether the camera idles in an orbit", () => {
    expect(VIEW_POLICIES.hyper.autoRotate).toBe(true);
    expect(VIEW_POLICIES.geo.autoRotate).toBe(false);
    expect(VIEW_POLICIES.ledger.autoRotate).toBe(false);
    expect(VIEW_POLICIES.trend.autoRotate).toBe(false);
    // The flat placeholder never applies a destination layout, so nothing reads its row — it keeps
    // the old expression's answer so wiring one up later changes nothing by accident.
    expect(VIEW_POLICIES.soon.autoRotate).toBe(true);
  });

  it("only the Snapshots view offers more than one register — three, in the switch's order", () => {
    expect(VIEW_POLICIES.ledger.registers).toEqual(["snapshots", "blocks", "data"]);
    for (const m of ["hyper", "geo", "trend", "soon"] as const) expect(VIEW_POLICIES[m].registers).toEqual(["snapshots"]);
  });

  it("registerOf: the setting where the view offers it, else the view's only register", () => {
    expect(registerOf("ledger", "blocks")).toBe("blocks");
    expect(registerOf("ledger", "snapshots")).toBe("snapshots");
    expect(registerOf("ledger", "data")).toBe("data");
    // The setting persists across views; a view without the register reads its own.
    for (const m of ["hyper", "geo", "trend", "soon"] as const) {
      expect(registerOf(m, "blocks")).toBe("snapshots");
      expect(registerOf(m, "data")).toBe("snapshots");
    }
  });

  it("REGISTER_SOURCE: every register names its ledger source — only Transaction blocks reads the block window", () => {
    // Exhaustive by type: a register missing from this literal (or from the map) is a compile error.
    const every: Record<LedgerRegister, true> = { snapshots: true, blocks: true, data: true };
    expect(Object.keys(REGISTER_SOURCE).sort()).toEqual(Object.keys(every).sort());
    expect(REGISTER_SOURCE).toEqual({ snapshots: "snapshots", blocks: "blocks", data: "snapshots" });
    // Every register the Snapshots view offers is in the map.
    for (const r of VIEW_POLICIES.ledger.registers) expect(REGISTER_SOURCE[r]).toBeDefined();
    expect(readsBlockWindow("blocks")).toBe(true);
    expect([drawsDataBlocks("data"), drawsDataBlocks("snapshots"), drawsDataBlocks("blocks")]).toEqual([true, false, false]);
    expect(Object.keys(REGISTER_DATA_BLOCKS).sort()).toEqual(Object.keys(REGISTER_SOURCE).sort());
    expect(readsBlockWindow("snapshots")).toBe(false);
    expect(readsBlockWindow("data")).toBe(false);
  });
});

describe("REGISTER_LAYER / registerRuns — a register's subject needs a layer (user, 2026-11-19)", () => {
  it("Transaction blocks needs a cL1, Data blocks a dL1; Metagraph snapshots is never gated", () => {
    expect(REGISTER_LAYER).toEqual({ snapshots: null, blocks: "cl1", data: "dl1" });
    expect(registerRuns("snapshots", ["cl1"])).toBe(true); // BioFi: its L0 is not located, it still anchors
  });
  it("a network without the layer makes none: UP (L0 + cL1) has no data blocks, Digital Evidence (L0 + dL1) no transaction blocks", () => {
    expect(registerRuns("data", ["l0", "cl1"])).toBe(false);
    expect(registerRuns("blocks", ["l0", "cl1"])).toBe(true);
    expect(registerRuns("blocks", ["l0", "dl1"])).toBe(false);
    expect(registerRuns("data", ["l0", "dl1"])).toBe(true);
  });
  it("unknown layers (no node located) are never a guessed absence", () => {
    for (const r of ["snapshots", "blocks", "data"] as const) {
      expect(registerRuns(r, null)).toBe(true);
      expect(registerRuns(r, [])).toBe(true);
    }
  });
});

describe("the default register", () => {
  // user, 2026-11-23: "default sub-view for snapshots, use data blocks?"
  it("is Data blocks, one the Snapshots view offers", () => {
    expect(DEFAULT_REGISTER).toBe("data");
    expect(VIEW_POLICIES.ledger.registers).toContain(DEFAULT_REGISTER);
  });
});
