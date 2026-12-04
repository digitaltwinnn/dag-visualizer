import { describe, it, expect } from "vitest";
import { LADDERS, LEVEL_CARRY, finerLevels, finestRung, hasLevel, sceneShowsNode, type SelectionSnapshot } from "./focusLadder";

const sel = (over: Partial<SelectionSnapshot> = {}): SelectionSnapshot => ({
  inspectIsNode: false, cohort: null, composition: null, country: null, filter: "all", plantBracket: null, plantPart: null, ...over,
});
const COHORT = { cc: "DE", city: "Falkenstein", isp: "Hetzner" };
const COMP = { netId: "dor", key: "Hybrid|L0·dL1" };

describe("focusLadder — the per-view rung tables (spec 2026-07-18)", () => {
  it("pins each view's rung order, finest→coarsest", () => {
    expect(LADDERS.geo.map((r) => r.level)).toEqual(["node", "cohort", "country", "network", "all"]);
    expect(LADDERS.hyper.map((r) => r.level)).toEqual(["node", "composition", "network", "all"]);
    // The ledger's LAYER rung is retired (2026-08-06): floors/containers are visual aid; its NODE
    // rung too (2026-11-08: the node card left the Snapshots view), so its one committable level is
    // the network.
    expect(LADDERS.ledger.map((r) => r.level)).toEqual(["network", "all"]);
  });

  it("supply's ladder runs part → bracket → all, one pose, with no node rung", () => {
    expect(LADDERS.supply.map((r) => r.level)).toEqual(["part", "bracket", "all"]);
    expect(new Set(LADDERS.supply.map((r) => r.resolver))).toEqual(new Set(["supplyOverview"]));
  });

  it("active() truth table — supply", () => {
    const [part, bracket] = LADDERS.supply;
    // A carried node is no rung here.
    expect(finestRung("supply", sel({ inspectIsNode: true }))).toBe("all");
    expect(part.active(sel({ plantBracket: "team", plantPart: "liq.treasury" }))).toBe(true);
    expect(part.active(sel({ plantBracket: "team" }))).toBe(false);
    expect(bracket.active(sel({ plantBracket: "team" }))).toBe(true);
    expect(bracket.active(sel())).toBe(false);
    // The plant is supply's alone: a held bracket moves no other view's walk.
    expect(finestRung("hyper", sel({ plantBracket: "team", plantPart: "liq.treasury" }))).toBe("all");
  });

  it("every ladder ends in an unconditional 'all' rung (the walk always resolves)", () => {
    for (const rungs of Object.values(LADDERS)) {
      const last = rungs[rungs.length - 1];
      expect(last.level).toBe("all");
      expect(last.active(sel())).toBe(true);
    }
  });

  it("active() truth table — geo", () => {
    const [node, cohort, country, network] = LADDERS.geo;
    expect(node.active(sel({ inspectIsNode: true }))).toBe(true);
    expect(node.active(sel())).toBe(false);
    expect(cohort.active(sel({ cohort: COHORT }))).toBe(true);
    expect(cohort.active(sel())).toBe(false);
    expect(country.active(sel({ country: "DE" }))).toBe(true);
    expect(country.active(sel())).toBe(false);
    expect(network.active(sel({ filter: "dor" }))).toBe(true);
    expect(network.active(sel({ filter: "all" }))).toBe(false);
  });

  it("active() truth table — hyper and ledger", () => {
    expect(LADDERS.hyper[0].active(sel({ inspectIsNode: true }))).toBe(true);
    expect(LADDERS.hyper[1].active(sel({ composition: COMP }))).toBe(true);
    expect(LADDERS.hyper[1].active(sel())).toBe(false);
    expect(LADDERS.hyper[2].active(sel({ filter: "dag" }))).toBe(true);
    expect(LADDERS.hyper[2].active(sel())).toBe(false);
    expect(LADDERS.ledger[0].active(sel({ filter: "dor" }))).toBe(true);
    expect(LADDERS.ledger[0].active(sel({ filter: "all" }))).toBe(false);
  });

  it("resolver keys are view-prefixed and unique within a view", () => {
    for (const [view, rungs] of Object.entries(LADDERS)) {
      const keys = rungs.map((r) => r.resolver);
      // Supply's four rungs share its ONE pose (camera principle 2), so the key repeats there alone.
      if (view !== "supply") expect(new Set(keys).size).toBe(keys.length);
      for (const k of keys) expect(k.startsWith(view === "hyper" ? "hyper" : view)).toBe(true);
    }
  });

  it("finerLevels — the deselect-stepping data pickActions consumes", () => {
    expect(finerLevels("geo", "country")).toEqual(["node", "cohort"]);
    expect(finerLevels("geo", "cohort")).toEqual(["node"]);
    expect(finerLevels("geo", "node")).toEqual([]);
    expect(finerLevels("ledger", "network")).toEqual([]);
    expect(finerLevels("hyper", "network")).toEqual(["node", "composition"]);
    expect(finerLevels("hyper", "composition")).toEqual(["node"]);
  });

  it("hasLevel — a rung exists only where its view's ladder lists it", () => {
    expect(hasLevel("hyper", "composition")).toBe(true);
    expect(hasLevel("geo", "composition")).toBe(false);
    expect(hasLevel("ledger", "composition")).toBe(false);
    expect(hasLevel("geo", "cohort")).toBe(true);
    expect(hasLevel("ledger", "node")).toBe(false);
    expect(hasLevel("supply", "bracket")).toBe(true);
    expect(hasLevel("hyper", "part")).toBe(false);
  });

  it("carry policy — universal subjects carry, view-scoped rungs clear (spec Part 2)", () => {
    expect(LEVEL_CARRY.node).toBe("always");
    expect(LEVEL_CARRY.network).toBe("always");
    expect(LEVEL_CARRY.cohort).toBe("view-scoped");
    expect(LEVEL_CARRY.composition).toBe("view-scoped");
    expect(LEVEL_CARRY.country).toBe("view-scoped");
    // The plant's rungs are the Supply view's own: leaving clears them (the store's `setMode`).
    expect(LEVEL_CARRY.bracket).toBe("view-scoped");
    expect(LEVEL_CARRY.part).toBe("view-scoped");
  });
});

describe("finestRung — where a deselect lands", () => {
  it("answers the finest active rung, down to the unconditional all", () => {
    expect(finestRung("hyper", sel({ inspectIsNode: true, filter: "dor" }))).toBe("node");
    expect(finestRung("hyper", sel({ composition: COMP, filter: "dor" }))).toBe("composition");
    expect(finestRung("geo", sel({ cohort: COHORT, country: "DE" }))).toBe("cohort");
    expect(finestRung("geo", sel({ country: "DE" }))).toBe("country");
    expect(finestRung("ledger", sel({ filter: "dor" }))).toBe("network");
    expect(finestRung("trend", sel())).toBe("all");
    expect(finestRung("supply", sel({ plantBracket: "team", plantPart: "liq.treasury" }))).toBe("part");
    expect(finestRung("supply", sel({ plantBracket: "team" }))).toBe("bracket");
  });
});

// A NODE CARRIED INTO SNAPSHOTS IS SHOWN NOWHERE THERE (user, 2026-11-10; final review 4, I1): the
// selection survives (LEVEL_CARRY.node), but the scene emphasises it only in a view whose ladder has
// the node rung — the same allow-list the click table reads, never a view name.
describe("sceneShowsNode — the scene's node emphasis follows the ladder", () => {
  it("a settled view shows the node exactly when its ladder has the node rung", () => {
    for (const v of Object.keys(LADDERS) as (keyof typeof LADDERS)[]) {
      expect(sceneShowsNode(v, v)).toBe(hasLevel(v, "node"));
    }
    expect(sceneShowsNode("geo", "geo")).toBe(true);
    expect(sceneShowsNode("hyper", "hyper")).toBe(true);
    expect(sceneShowsNode("ledger", "ledger")).toBe(false);
    expect(sceneShowsNode("trend", "trend")).toBe(false);
  });
  it("leaving a node view keeps the node until the boundary hands the scene over", () => {
    expect(sceneShowsNode("geo", "ledger")).toBe(true); // the OUT phase: geo's layout is still drawn
    expect(sceneShowsNode("ledger", "ledger")).toBe(false); // the boundary: the chamber holds it
  });
  it("entering a node view restores it at the click, beside the ancestry it re-commits", () => {
    expect(sceneShowsNode("ledger", "geo")).toBe(true);
    expect(sceneShowsNode("ledger", "hyper")).toBe(true);
    expect(sceneShowsNode("ledger", "trend")).toBe(false);
  });
  it("a flat destination enters nothing: the parked grids keep what the view that left them showed", () => {
    expect(sceneShowsNode("geo", null)).toBe(true);
    expect(sceneShowsNode("ledger", null)).toBe(false);
    expect(sceneShowsNode(null, null)).toBe(false); // boot, before any 3D layout
  });
});
