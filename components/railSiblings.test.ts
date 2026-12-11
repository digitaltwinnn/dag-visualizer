import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHILD_OF, blockStep, childStep, contextStep, positionMarks, rootStep, siblingSet, type SiblingState } from "@/components/railSiblings";
import {
  cohortToggleActions,
  compositionToggleActions,
  countryToggleActions,
  metaSnapSelectActions,
  tickNetSelectActions,
  nodeSelectActions,
  snapshotSelectActions,
  plantSelectActions,
} from "@/src/engine/domain/pickActions";
import { compositionGroups } from "@/src/data/composition";
import { rangeBuckets } from "@/src/data/trendWindow";
import { PLANT_BRACKETS, cohortsLevel, countriesLevel, countryNodes, networksLevel, nodesByCountry, plantPartsLevel, tickNetworksLevel } from "@/src/data/ladderLevels";
import { plantName } from "@/src/data/plantNames";
import type { ChannelSnapRow, GlobalSnapshot, MetaInfo, NodeRow, PickDescriptor } from "@/src/data/types";
import { isPlantSubject, type PlantId } from "@/src/engine/domain/plantLayout";

// ---------------------------------------------------------------------------
// Fixtures — realistic shapes, cast where the full interface carries scene baggage.

const meta = (id: string, name: string, located: number, symbol?: string, nodes = 0) =>
  ({ id, name, symbol, located, nodes: Array.from({ length: nodes }, () => ({})) } as unknown as MetaInfo);

// Fleet sizes order the networks differently from `located` (ded, dor, tbc vs dor, ded, tbc), so a
// pager that kept the filter strip's order fails the Hypergraph one-list assertion.
const metaList = [meta("ded", "Dedicated Energy", 3, "DED", 5), meta("dor", "DOR Technologies", 22, "DOR", 2), meta("tbc", "TBC", 0, undefined, 1)];

const node = (opts: {
  ip: string;
  id?: string;
  cc?: string;
  country?: string;
  city?: string;
  isp?: string;
  roles?: string[];
}): NodeRow =>
  ({
    pick: {
      kind: "metanode",
      node: { ip: opts.ip, id: opts.id ?? `id-${opts.ip}`, roles: opts.roles ?? ["l0", "dl1"] },
      geo: { cc: opts.cc, city: opts.city, isp: opts.isp },
    },
    label: opts.ip,
    id: opts.id ?? `id-${opts.ip}`,
    cc: opts.cc ?? null,
    country: opts.country ?? null,
    city: opts.city ?? null,
    layer: "l0",
    roles: opts.roles ?? ["l0", "dl1"],
  } as unknown as NodeRow);

const deA = node({ ip: "1.1.1.1", id: "a1", cc: "de", country: "Germany", city: "Falkenstein", isp: "Hetzner" });
const deB = node({ ip: "1.1.1.2", id: "a2", cc: "de", country: "Germany", city: "Falkenstein", isp: "Hetzner" });
const deC = node({ ip: "1.1.1.3", id: "a3", cc: "de", country: "Germany", city: "Berlin", isp: "AWS" });
const fiA = node({ ip: "2.2.2.1", id: "b1", cc: "fi", country: "Finland", city: "Helsinki", isp: "Hetzner" });

const snapPick = { kind: "snapshot", data: { ordinal: 42, timestamp: "T" } } as unknown as Extract<
  PickDescriptor,
  { kind: "snapshot" }
>;

// The retained global window, oldest→newest like the LiveStrip's buffer. `live` marks the tip.
const tick = (ordinal: number, live = false) => ({
  data: { ordinal, timestamp: `T${ordinal}` } as unknown as GlobalSnapshot,
  isLiveTip: live,
  inStory: true,
  locked: false,
});

const base = (over: Partial<SiblingState>): SiblingState => ({
  mode: "geo",
  filter: "all",
  tickNet: null,
  country: null,
  cohort: null,
  composition: null,
  inspect: null,
  snap: null,
  metaSnap: null,
  selNodes: [deA, deB, deC, fiA],
  metaList,
  countries: [
    { cc: "de", country: "Germany", count: 3 },
    { cc: "fi", country: "Finland", count: 1 },
  ],
  exactRows: null,
  following: false,
  ticks: [],
  geoMeasure: "nodes",
  hyperMeasure: "nodes",
  allNodes: [deA, deB, deC, fiA],
  tickNets: null,
  trendRange: null,
  trendWindow: "7d",
  trendCursorMs: null,
  ...over,
});

// A ledger state whose tick networks are built by the SAME level function the hook calls, from the
// fixture's exact rows (no polled rows: the tests' ids are not in the app catalog, so `isListed`
// is the fixture's metaList, as `keyOf` already assumes).
const isListed = (id: string) => metaList.some((m) => m.id === id);
const ledger = (over: Partial<SiblingState>): SiblingState => {
  const s = base({ mode: "ledger", ...over });
  const t = s.snap ?? null;
  const tickNets = t ? tickNetworksLevel(t.data, [], (s.exactRows ?? null) as never, isListed) : null;
  return { ...s, isListed, tickNets };
};

// ---------------------------------------------------------------------------

describe("siblingSet — context (network) rung", () => {
  it("steps the explorer's network order (the picked figure), with the committed network at index", () => {
    const s = base({ mode: "hyper", railNet: "ded" });
    const set = siblingSet("context", s)!;
    expect(set.items.map((i) => i.key)).toEqual(networksLevel(metaList, s.allNodes, "nodes").map((x) => x.m.id));
    expect(set.items[set.index]!.key).toBe("ded");
    expect(set.parentLabel).toBe("Networks");
  });
  it("a step to a DIFFERENT network browses it", () => {
    const set = siblingSet("context", base({ railNet: "ded" }))!;
    const other = set.items.find((i) => i.key !== "ded")!;
    expect(other.actions).toEqual([{ kind: "railNet", id: other.key }]);
  });
  it("no committed filter → no set", () => {
    expect(siblingSet("context", base({}))).toBeNull();
  });
});

describe("siblingSet — country rung", () => {
  it("steps the leaderboard order and agrees with countryToggleActions", () => {
    const s = base({ mode: "geo", country: "de" });
    const set = siblingSet("country", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["de", "fi"]);
    expect(set.index).toBe(0);
    expect(set.items[1]!.actions).toEqual(
      countryToggleActions("fi", { country: "de", hasInspect: false, cohort: null }),
    );
    expect(set.parentLabel).toBe("All networks");
  });
  it("committed country missing from the leaderboard (stale state) → no set", () => {
    expect(siblingSet("country", base({ country: "xx" }))).toBeNull();
  });
});

describe("siblingSet — cohort (provider) rung", () => {
  const cohort = { cc: "de", city: "Falkenstein", isp: "Hetzner" };
  it("steps the committed country's cohorts, count-desc, other countries excluded", () => {
    const set = siblingSet("cohort", base({ mode: "geo", country: "de", cohort }))!;
    expect(set.items.map((i) => i.label)).toEqual(["Hetzner, Falkenstein", "AWS, Berlin"]);
    expect(set.index).toBe(0);
    expect(set.parentLabel).toBe("Germany");
  });
  it("agrees with cohortToggleActions for the step target", () => {
    const set = siblingSet("cohort", base({ mode: "geo", country: "de", cohort }))!;
    expect(set.items[1]!.actions).toEqual(
      cohortToggleActions({ cc: "de", city: "Berlin", isp: "AWS" }, { cohort, hasInspect: false }),
    );
  });
  // User, 2026-11-09: swiping the provider with a node held emptied the Metagraph card above it.
  // The fixture nodes are metanodes; give the held one and its Berlin peer a network.
  const onNet = (r: typeof deA, id: string) => ({ ...r, pick: { ...r.pick, meta: { id } } }) as typeof deA;
  it("with a node held, a step carries the new provider's node of the SAME network, the provider committed last", () => {
    const held = onNet(deA, "dor");
    const peer = onNet(deC, "dor");
    const s = base({ mode: "geo", country: "de", cohort, inspect: held.pick, selNodes: [held, deB, peer, fiA], allNodes: [held, deB, peer, fiA] });
    expect(siblingSet("cohort", s)!.items[1]!.actions).toEqual([
      { kind: "inspect", pick: peer.pick },
      { kind: "cohort", sel: { cc: "de", city: "Berlin", isp: "AWS" } },
    ]);
  });
  it("…and where the new provider has none of that network, closes the node and keeps the network as the browse", () => {
    const held = onNet(deA, "dor");
    const s = base({ mode: "geo", country: "de", cohort, inspect: held.pick, selNodes: [held, deB, deC, fiA], allNodes: [held, deB, deC, fiA] });
    expect(siblingSet("cohort", s)!.items[1]!.actions).toEqual([
      { kind: "inspect", pick: null },
      { kind: "railNet", id: "dor" },
      { kind: "country", cc: "de" },
      { kind: "cohort", sel: { cc: "de", city: "Berlin", isp: "AWS" } },
    ]);
  });
});

describe("siblingSet — composition rung (hyper)", () => {
  // deA/deB/deC/fiA are hybrids (l0·dl1); one dedicated data node splits the groups.
  const dataOnly = node({ ip: "3.3.3.3", id: "c1", roles: ["dl1"] });
  const rows = [deA, deB, deC, fiA, dataOnly];
  const groups = compositionGroups(rows);
  it("steps the explorer's size-desc group order", () => {
    const sel = { netId: "dor", key: groups[0]!.key };
    const set = siblingSet("composition", base({ mode: "hyper", filter: "dor", composition: sel, selNodes: rows }))!;
    expect(set.items.map((i) => i.key)).toEqual(groups.map((g) => g.key));
    expect(set.index).toBe(0);
    expect(set.items[1]!.actions).toEqual(
      compositionToggleActions(
        { netId: "dor", key: groups[1]!.key },
        { composition: sel, hasInspect: false, filter: "dor" },
      ),
    );
  });
});

describe("siblingSet — node rung", () => {
  it("scopes to the committed COHORT and steps its machines only", () => {
    const cohort = { cc: "de", city: "Falkenstein", isp: "Hetzner" };
    const s = base({ mode: "geo", country: "de", cohort, inspect: deA.pick });
    const set = siblingSet("node", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["1.1.1.1", "1.1.1.2"]);
    expect(set.index).toBe(0);
    expect(set.parentLabel).toBe("Hetzner, Falkenstein");
    expect(set.items[1]!.actions).toEqual(
      nodeSelectActions(deB.pick, { mode: "geo", currentFilter: "all", deselect: false, compositionSel: undefined }),
    );
  });
  it("names a step by the node's registered ALIAS where it has one, else its id (user, 2026-11-30)", () => {
    const cohort = { cc: "de", city: "Falkenstein", isp: "Hetzner" };
    const s = base({ mode: "geo", country: "de", cohort, inspect: deA.pick, nodeNames: { [deB.id!]: "Validator B" } });
    const set = siblingSet("node", s)!;
    expect(set.items.map((i) => i.label)).toEqual([deA.label, "Validator B"]);
  });
  it("scopes to the committed COUNTRY when no cohort is committed", () => {
    const s = base({ mode: "geo", country: "de", inspect: deC.pick });
    const set = siblingSet("node", s)!;
    // GeoExplore's within-country order: city asc → Berlin before Falkenstein.
    expect(set.items.map((i) => i.key)).toEqual(["1.1.1.3", "1.1.1.1", "1.1.1.2"]);
    expect(set.index).toBe(0);
    expect(set.parentLabel).toBe("Germany");
  });
  it("network scope dedupes to machines (a hybrid's shells are one step)", () => {
    const dupe = { ...deA }; // second layer-row of the same machine (same ip)
    const s = base({ mode: "geo", selNodes: [deA, dupe, fiA], inspect: fiA.pick });
    const set = siblingSet("node", s)!;
    expect(set.items).toHaveLength(2);
    expect(set.parentLabel).toBe("All networks");
  });
  it("hyper steps within the committed composition group, carrying it as ancestry", () => {
    const dataOnly = node({ ip: "3.3.3.3", id: "c1", roles: ["dl1"] });
    const rows = [deA, deB, dataOnly];
    const groups = compositionGroups(rows);
    const sel = { netId: "dor", key: groups[0]!.key }; // the 2-machine hybrid group
    const s = base({ mode: "hyper", filter: "dor", composition: sel, selNodes: rows, inspect: deA.pick });
    const set = siblingSet("node", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["1.1.1.1", "1.1.1.2"]);
    expect(set.parentLabel).toBe(groups[0]!.label);
    expect(set.items[1]!.actions).toEqual(
      nodeSelectActions(deB.pick, { mode: "hyper", currentFilter: "dor", deselect: false, compositionSel: sel }),
    );
  });
  it("hyper with NO composition committed walks every group in explorer order, each row carrying ITS group", () => {
    const dataOnly = node({ ip: "3.3.3.3", id: "c1", roles: ["dl1"] });
    const rows = [deA, deB, dataOnly];
    const groups = compositionGroups(rows);
    const s = base({ mode: "hyper", filter: "dor", selNodes: rows, inspect: dataOnly.pick });
    const set = siblingSet("node", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["1.1.1.1", "1.1.1.2", "3.3.3.3"]);
    expect(set.index).toBe(2);
    expect(set.items[2]!.actions).toEqual(
      nodeSelectActions(dataOnly.pick, {
        mode: "hyper",
        currentFilter: "dor",
        deselect: false,
        compositionSel: { netId: "dor", key: groups[1]!.key },
      }),
    );
  });
  // A STEP BELOW THE NETWORK CARD NEVER MOVES THE FILTER (user, 2026-10-30: "click a ghost card
  // that opens a node related to its parent card and the app filter is automatically set; that
  // should not happen"). Hyper's scene click commits a node's network by policy
  // (`nodeCommitsNetwork`), but in the rail the network is the node's ANCESTOR: under the DAG core
  // a hybrid's row carries its metagraph, and the step was re-filtering the whole app to it.
  it("hyper: a node step or a composition's ghost never writes the filter, even for a hybrid of another network", () => {
    const dorHybrid = { ...deA, pick: { ...deA.pick, meta: { id: "dor" } } } as unknown as NodeRow;
    const rows = [dorHybrid, deB];
    const groups = compositionGroups(rows);
    const sel = { netId: "dag", key: groups[0]!.key };
    const s = base({ mode: "hyper", filter: "dag", composition: sel, selNodes: rows, inspect: deB.pick });
    const set = siblingSet("node", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["1.1.1.1", "1.1.1.2"]);
    expect(set.items.flatMap((i) => i.actions).some((a) => a.kind === "filter")).toBe(false);
    expect(childStep("composition", base({ mode: "hyper", filter: "dag", composition: sel, selNodes: rows }))!.actions.some((a) => a.kind === "filter")).toBe(false);
    // The scene's own click stands the view on the network, and writes no filter either.
    expect(nodeSelectActions(dorHybrid.pick, { mode: "hyper", currentFilter: "dag", deselect: false })[0]).toEqual({ kind: "railNet", id: "dor" });
  });

  it("nothing inspected → no set", () => {
    expect(siblingSet("node", base({}))).toBeNull();
  });
});

describe("siblingSet — metagraph snapshot rung", () => {
  const row = (metaId: string, ordinal: number): ChannelSnapRow => ({
    metaId, ordinal, decoded: ordinal > 0, fee: 1, bytes: 10,
    signers: [], blocks: 0, hasState: false, stateBytes: 0, stateProof: null,
  });
  // One tick with two DED snapshots (a fast metagraph batches several into one global), one DOR,
  // and one undecodable unlisted channel.
  const rows: ChannelSnapRow[] = [row("ded", 100), row("dor", 900), row("DAG5unknownaddr", 0), row("ded", 101)];
  const cur = { metaId: "ded", ordinal: 100, hash: "h", globalOrdinal: 42, ts: "T" };
  const s = ledger({ filter: "ded", metaSnap: cur, snap: snapPick, exactRows: rows });

  // ⚠️ OLDEST → NEWEST, so `›` MEANS FORWARD IN TIME. This asserted ordinal DESC until
  // 2026-09-01, when the user named what that cost: "forward swipe goes to the parent, which is
  // earlier on the timeline of the chain — that's inverse logic". It also put the two snapshot
  // pagers in one rail on opposite headings, the global one already stepping oldest→newest so its
  // `›` walks the way the bars do. The rows are consecutive links of one chain (each snapshot's
  // `lastSnapshotHash` IS the previous one's hash, verified live), so the direction is the chain's
  // own, not a preference: `‹` follows the parent links back, `›` follows them forward.
  it("is scoped to the SUBJECT'S OWN metagraph, oldest first so a step goes FORWARD in time", () => {
    const set = siblingSet("metaSnap", s)!;
    expect(set.items.map((i) => i.label)).toEqual(["100", "101"]);
    expect(set.index).toBe(0);
    expect(set.parentLabel).toBe("DED in global 42");
  });
  it("excludes the tick's OTHER networks — a step must never move the coarser network rung", () => {
    const set = siblingSet("metaSnap", s)!;
    const stepped = set.items.flatMap((i) => i.actions);
    expect(stepped.some((a) => a.kind === "filter" && a.id !== "ded")).toBe(false);
    expect(stepped.every((a) => a.kind !== "metaSnap" || !a.sel || a.sel.metaId === "ded")).toBe(true);
  });
  it("a step agrees with metaSnapSelectActions", () => {
    const set = siblingSet("metaSnap", s)!;
    // The NEXT item — index 0 is now the subject itself (it is the oldest of the two), and
    // committing the subject is a deselect, which would test the wrong builder.
    expect(set.items[1]!.actions).toEqual(
      metaSnapSelectActions(
        { metaId: "ded", ordinal: 101, hash: "", globalOrdinal: 42, ts: "T" },
        snapPick,
        { block: null, metaSnap: cur },
      ),
    );
  });
  // THE DAG CORE IS THE WHOLE TICK (user, 2026-10-30: "treat DAG as a wildcard"; the chamber's
  // own reading since 2026-08-13, `ledgerStory`: every global tick IS a DAG snapshot). Under the
  // DAG filter the rung spans every network's snapshots in the tick, in the explorer's order
  // (busiest network first, each oldest → newest), each item naming its network, and a step to
  // another network's snapshot commits that network INSIDE the tick, never the filter.
  it("under the DAG filter the set is every snapshot in the tick, named by network, and spans a step across networks", () => {
    const dag = ledger({ filter: "dag", metaSnap: cur, snap: snapPick, exactRows: rows });
    const set = siblingSet("metaSnap", dag)!;
    expect(set.items.map((i) => i.label)).toEqual(["DED 100", "DED 101", "DOR 900", "Unlisted undecoded"]);
    expect(set.index).toBe(0);
    expect(set.parentLabel).toBe("Global 42");
    const toDor = set.items[2]!.actions;
    expect(toDor.some((a) => a.kind === "filter")).toBe(false);
    expect(toDor).toEqual(metaSnapSelectActions({ metaId: "dor", ordinal: 900, hash: "", globalOrdinal: 42, ts: "T" }, snapPick, { block: null, metaSnap: cur }));
    // Standing on DOR's snapshot inside the tick, the set is still the whole tick's.
    const onDor = ledger({ filter: "dag", metaSnap: { ...cur, metaId: "dor", ordinal: 900 }, tickNet: { metaId: "dor", globalOrdinal: 42 }, snap: snapPick, exactRows: rows });
    expect(siblingSet("metaSnap", onDor)!.index).toBe(2);
  });

  it("a metagraph with a single snapshot in the tick gets NO pager", () => {
    const only = { ...cur, metaId: "dor", ordinal: 900 };
    expect(siblingSet("metaSnap", ledger({ ...s, filter: "dor", metaSnap: only }))).toBeNull();
  });
  it("undecodable rows say so and get position-unique keys", () => {
    const two = [row("ded", 0), row("ded", 0)];
    const undec = { ...cur, ordinal: 0 };
    const set = siblingSet("metaSnap", ledger({ ...s, metaSnap: undec, exactRows: two }))!;
    expect(set.items.map((i) => i.label)).toEqual(["undecoded", "undecoded"]);
    const keys = set.items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("needs the pinned global of the SAME tick — mismatch or no exact read → no set", () => {
    expect(siblingSet("metaSnap", ledger({ ...s, snap: null }))).toBeNull();
    expect(siblingSet("metaSnap", ledger({ ...s, exactRows: null }))).toBeNull();
    const otherTick = { kind: "snapshot", data: { ordinal: 41 } } as unknown as SiblingState["snap"];
    expect(siblingSet("metaSnap", ledger({ ...s, snap: otherTick }))).toBeNull();
  });
});

describe("siblingSet — global snapshot slot (the OPEN set)", () => {
  // A window of four retained ticks with #44 live; the card is pinned to #42 (snapPick).
  const ticks = [tick(41), tick(42), tick(43), tick(44, true)];
  const s = ledger({ filter: "all", snap: snapPick, ticks });

  it("steps the retained window in the LiveStrip's own order (oldest→newest), index at the pin", () => {
    const set = siblingSet("snap", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["41", "42", "43", "44"]);
    expect(set.index).toBe(1);
    expect(set.items.map((i) => i.label)).toEqual(["41", "42", "43", "44"]);
  });
  it("is OPEN — the chain is ongoing, so the plank shows no n / N", () => {
    expect(siblingSet("snap", s)!.open).toBe(true);
    expect(siblingSet("snap", s)!.parentLabel).toBe("Snapshot stream");
    // Every other rung stays a counted set under a real parent.
    expect(siblingSet("context", base({ railNet: "ded" }))!.open).toBeUndefined();
  });
  it("a step agrees with snapshotSelectActions — the same descriptor the LiveStrip bar builds", () => {
    const set = siblingSet("snap", s)!;
    expect(set.items[0]!.actions).toEqual(
      snapshotSelectActions(
        { kind: "snapshot", title: "Global snapshot #41", data: ticks[0]!.data },
        false,
        { pinnedOrdinal: 42, metaSnap: null },
      ),
    );
  });
  it("stepping onto the LIVE tip resumes following; older ticks pin", () => {
    const set = siblingSet("snap", s)!;
    expect(set.items[3]!.actions).toEqual([{ kind: "snapshot", pick: expect.anything(), follow: true }]);
    expect(set.items[0]!.actions).toEqual([{ kind: "snapshot", pick: expect.anything(), follow: false }]);
  });
  it("while FOLLOWING there is no pin, so even the current item is a plain select", () => {
    const set = siblingSet("snap", base({ ...s, snap: snapPick, following: true }))!;
    // pinnedOrdinal: null → the tip-of-window rule alone decides `follow`, and re-selecting the
    // shown tick is not the deselect-toggle it would be under a pin.
    expect(set.items[set.index]!.actions).toEqual([{ kind: "snapshot", pick: expect.anything(), follow: false }]);
  });
  it("stepping to a tick the committed network sat out leaves the filter alone", () => {
    const away = [{ ...tick(41), inStory: false }, tick(42)];
    const set = siblingSet("snap", base({ ...s, filter: "ded", snap: snapPick, ticks: away }))!;
    expect(set.items[0]!.actions.some((a) => a.kind === "filter")).toBe(false);
  });
  it("no shown tick, a window too short to step, or a pin aged OUT of it → no set", () => {
    expect(siblingSet("snap", base({ ticks }))).toBeNull();
    expect(siblingSet("snap", base({ snap: snapPick, ticks: [tick(42, true)] }))).toBeNull();
    expect(siblingSet("snap", base({ snap: snapPick, ticks: [tick(60), tick(61, true)] }))).toBeNull();
  });
});

describe("siblingSet — non-pager slots", () => {
  it("the tool card never pages", () => {
    expect(siblingSet("tool", base({}))).toBeNull();
  });
  it("a single-member set is no set (nothing to step to)", () => {
    const s = base({ mode: "geo", country: "de", cohort: { cc: "de", city: "Berlin", isp: "AWS" }, inspect: deC.pick });
    expect(siblingSet("node", s)).toBeNull(); // Berlin·AWS holds one machine
  });
});

// ---------------------------------------------------------------------------

// The plank's DOWN step where nothing finer is committed (user, 2026-09-11): the FIRST child
// of the boxed rung, in the explorer's own order, through the same pickActions builders a
// click uses. Leaves and rungs with no child vocabulary answer null — the control hides.
describe("childStep — the first-child DOWN step", () => {
  it("geo network opens the first country (the explorer's count-desc order)", () => {
    const step = childStep("context", base({ filter: "ded" }))!;
    expect(step.label).toBe("Germany");
    expect(step.actions).toEqual(countryToggleActions("de", { country: null, hasInspect: false, cohort: null }));
  });
  it("hyper network opens the first composition group (size-desc)", () => {
    const s = base({ mode: "hyper", filter: "ded" });
    const g = compositionGroups(s.selNodes)[0]!;
    const step = childStep("context", s)!;
    expect(step.key).toBe(g.key);
    expect(step.actions).toEqual(
      compositionToggleActions({ netId: "ded", key: g.key }, { composition: null, hasInspect: false, filter: "ded" }),
    );
  });
  it("the ledger network and 'all' have no first child to open", () => {
    expect(childStep("context", ledger({ filter: "ded" }))).toBeNull();
    expect(childStep("context", base({}))).toBeNull();
  });
  it("a country opens its first cohort (count-desc then city)", () => {
    const step = childStep("country", base({ country: "de" }))!;
    expect(step.label).toBe("Hetzner, Falkenstein"); // 2 machines beat Berlin's 1
    expect(step.actions).toEqual(
      cohortToggleActions({ cc: "de", city: "Falkenstein", isp: "Hetzner" }, { cohort: null, hasInspect: false }),
    );
  });
  it("a cohort opens its first machine (the node pager's own order)", () => {
    const s = base({ country: "de", cohort: { cc: "de", city: "Falkenstein", isp: "Hetzner" } });
    const step = childStep("cohort", s)!;
    expect(step.label).toBe(deA.label);
    expect(step.actions).toEqual(nodeSelectActions(deA.pick, { mode: "geo", currentFilter: "all", deselect: false }));
  });
  // ⚠️ THE TICK'S CHILD IS ITS METAGRAPH SNAPSHOT (user, 2026-11-20: "we're looking at
  // blocks/snapshots as the main subjects, so metagraph is additional information and should not be
  // at the top levels of the rung"). The Metagraph card left the slot between the tick and its
  // snapshot (2026-09-15 → 2026-11-20) for the lane's foot, so the tick steps straight to a
  // snapshot — whose builder commits that snapshot's network INSIDE the tick, never the filter
  // (user, 2026-10-02), and pins the tick.
  const row = (metaId: string, ordinal: number) =>
    ({ metaId, ordinal, decoded: true, fee: 1, bytes: 10, signers: [], blocks: 0, hasState: false, stateBytes: 0, stateProof: null });
  it("the global tick opens its first snapshot as the explorer lists it — the network inside the tick, never the filter", () => {
    const rows = [row("dor", 900), row("dor", 901), row("ded", 500)] as unknown as SiblingState["exactRows"];
    const s = ledger({ snap: snapPick, exactRows: rows });
    const step = childStep("snap", s)!;
    expect(step.key).toBe("dor:901"); // the busiest network's newest row
    expect(step.actions).toEqual(
      metaSnapSelectActions({ metaId: "dor", ordinal: 901, hash: "", globalOrdinal: 42, ts: "T" }, snapPick, { block: null, metaSnap: null }),
    );
    expect(step.actions.some((a) => a.kind === "tickNet" && a.sel != null)).toBe(true); // its network, inside the tick
    expect(step.actions.some((a) => a.kind === "filter")).toBe(false);
    // The tick stays PINNED through the step (it used to re-enter live: a filter commit does).
    expect(step.actions).toContainEqual({ kind: "snapshot", pick: snapPick, follow: false });
  });

  it("a network committed inside the tick: the tick opens THAT network's snapshot; the card's pager moves the network", () => {
    const rows = [row("dor", 900), row("ded", 500)] as unknown as SiblingState["exactRows"];
    const ord = snapPick.data.ordinal;
    const s = ledger({ snap: snapPick, exactRows: rows, tickNet: { metaId: "ded", globalOrdinal: ord } });
    expect(childStep("snap", s)!.key).toBe("ded:500");
    // …the card at the lane's foot has no child, and its ghost no step while it stands…
    expect(childStep("context", s)).toBeNull();
    expect(contextStep(s)).toBeNull();
    // …and its own ‹ › move the tick-local commit, never the filter.
    const set = siblingSet("context", s)!;
    expect(set.items.every((i) => i.actions.every((a) => a.kind !== "filter"))).toBe(true);
  });

  // ⚠️ THE BUSIEST LISTED ONE (review find, 2026-09-15): the explorer lists an unlisted channel last.
  it("an unlisted leader is listed last, as the explorer lists it — the tick opens the top listed network's snapshot", () => {
    const rows = [row("DAG-not-in-catalog", 1), row("DAG-not-in-catalog", 2), row("DAG-not-in-catalog", 3), row("ded", 500)] as unknown as SiblingState["exactRows"];
    const s = ledger({ snap: snapPick, exactRows: rows });
    expect(childStep("snap", s)!.key).toBe("ded:500");
    expect(contextStep(s)!.key).toBe("ded");
  });

  it("a tick holding only an unlisted channel still opens its snapshot, under the unlisted network", () => {
    const rows = [row("DAG-not-in-catalog", 7)] as unknown as SiblingState["exactRows"];
    const tick = ledger({ snap: snapPick, exactRows: rows });
    expect(childStep("snap", tick)!.key).toBe("DAG-not-in-catalog:7");
    expect(contextStep(tick)!.key).toBe("unlisted");
    const under = { ...tick, tickNet: { metaId: "unlisted", globalOrdinal: snapPick.data.ordinal } };
    expect(childStep("snap", under)!.key).toBe("DAG-not-in-catalog:7");
  });

  it("under a committed filter the tick opens the filtered network's own snapshot — the lens is never stepped out of", () => {
    const rows = [row("dor", 900), row("ded", 500)] as unknown as SiblingState["exactRows"];
    const step = childStep("snap", ledger({ filter: "ded", snap: snapPick, exactRows: rows }))!;
    expect(step.label).toContain("500");
    expect(step.actions).toEqual(
      metaSnapSelectActions({ metaId: "ded", ordinal: 500, hash: "", globalOrdinal: 42, ts: "T" }, snapPick, { block: null, metaSnap: null }),
    );
    // A filter whose network did not anchor here (verdict unknown) opens nothing rather than another's.
    expect(childStep("snap", ledger({ filter: "paca", snap: snapPick, exactRows: rows }))).toBeNull();
  });

  it("…and where the read PROVES the filter's network sat this tick out, the tick opens whole", () => {
    const rows = [row("dor", 900)] as unknown as SiblingState["exactRows"];
    const ticks = [{ data: snapPick.data, inStory: false }] as unknown as SiblingState["ticks"];
    expect(childStep("snap", ledger({ filter: "ded", snap: snapPick, exactRows: rows, ticks }))!.key).toBe("dor:900");
  });

  it("the DAG filter opens the tick's first snapshot, whichever network's (DAG is the whole tick)", () => {
    const rows = [row("dor", 900), row("ded", 55), row("ded", 56)] as unknown as SiblingState["exactRows"];
    const step = childStep("snap", ledger({ filter: "dag", snap: snapPick, exactRows: rows }))!;
    expect(step.label).toBe("DED 56"); // the busiest network's newest row, as the explorer lists it
    expect(step.actions.some((a) => a.kind === "filter")).toBe(false);
  });

  it("no ledger step moves the filter", () => {
    const rows = [row("ded", 500)] as unknown as SiblingState["exactRows"];
    for (const filter of ["all", "ded", "dag"]) {
      const s = ledger({ filter, snap: snapPick, exactRows: rows });
      for (const step of [childStep("snap", s), childStep("metaSnap", s), contextStep(s)]) {
        for (const a of step?.actions ?? []) expect(a.kind).not.toBe("filter");
      }
    }
  });

  it("an unread tick and the leaf rungs answer null", () => {
    expect(childStep("snap", ledger({ snap: snapPick, exactRows: [] }))).toBeNull();
    expect(contextStep(ledger({ snap: snapPick, exactRows: [] }))).toBeNull();
    expect(childStep("node", base({ inspect: deA.pick }))).toBeNull();
    expect(childStep("metaSnap", base({}))).toBeNull();
  });
});

// ⚠️ A GLOBAL SNAPSHOT'S CHILDREN ARE THE NETWORKS IT HOLDS (user, 2026-09-29: "I should only be
// able to swipe the metagraphs that are part of that global snapshot … there must be a
// parent-child relation that determines what can be swiped"). In the ledger the metagraph card
// hangs under the tick, so its pager steps the tick's own networks — the same set the tick's ∨
// opens the first of — and a pinned tick stays pinned across the swipe.
describe("siblingSet — context rung under a ledger tick", () => {
  const rows = [
    { metaId: "dor", ordinal: 1 },
    { metaId: "unlisted-x", ordinal: 1 },
    { metaId: "ded", ordinal: 9 },
    { metaId: "dor", ordinal: 2 },
    { metaId: "unlisted-x", ordinal: 2 },
    { metaId: "unlisted-x", ordinal: 3 },
  ] as unknown as SiblingState["exactRows"];
  const s = ledger({ filter: "ded", snap: snapPick, exactRows: rows });

  it("steps the tick's own networks, busiest first, the unlisted set LAST — never the whole catalog", () => {
    const set = siblingSet("context", s)!;
    expect(set.items.map((i) => i.key)).toEqual(["dor", "ded", "unlisted"]); // tbc never anchored here
    expect(set.index).toBe(1);
  });
  it("a swipe commits the neighbour INSIDE the tick and pins it — never the filter", () => {
    const set = siblingSet("context", s)!;
    expect(set.items.find((i) => i.key === "dor")!.actions).toEqual(tickNetSelectActions("dor", snapPick, { block: null, metaSnap: null }));
    expect(set.items.every((i) => i.actions.every((a) => a.kind !== "filter"))).toBe(true);
  });
  it("…and from LIVE a swipe pins the tick it steps inside (a network in a tick needs its tick)", () => {
    const set = siblingSet("context", { ...s, following: true })!;
    expect(set.items.find((i) => i.key === "dor")!.actions).toContainEqual({ kind: "snapshot", pick: snapPick, follow: false });
  });
  it("the Metagraph ghost opens the FIRST of the same set while the tick stands alone", () => {
    const step = contextStep({ ...s, filter: "all" })!;
    expect(step.key).toBe(siblingSet("context", s)!.items[0]!.key);
  });
  it("…and the network of the snapshot on screen when one stands — never the busiest instead", () => {
    const ms = { metaId: "ded", ordinal: 9, hash: "", globalOrdinal: snapPick.data.ordinal, ts: "T" };
    const step = contextStep({ ...s, filter: "all", metaSnap: ms, following: true })!;
    expect(step.key).toBe("ded");
    expect(step.actions).toEqual(tickNetSelectActions("ded", snapPick, { metaSnap: ms, block: null }));
  });
  it("a token block names its chain's network; a DAG block, the global's own, offers no network", () => {
    const ord = snapPick.data.ordinal;
    expect(contextStep({ ...s, filter: "all", block: { chain: "dor", hash: "h", ordinal: 2, anchorOrd: ord } })!.key).toBe("dor");
    expect(contextStep({ ...s, filter: "all", block: { chain: "dag", hash: "h", ordinal: 0, anchorOrd: ord } })).toBeNull();
  });
  it("no tick read yet → no pager rather than the catalog", () => {
    expect(siblingSet("context", ledger({ ...s, exactRows: null }))).toBeNull();
    expect(siblingSet("context", ledger({ ...s, snap: null }))).toBeNull();
  });
});

// ∨ FROM A METAGRAPH SNAPSHOT OPENS ITS VALIDATORS (user, 2026-09-29), and the node card under it
// pages ONLY the nodes that signed it — the explorer's signer level, row for row.
describe("the ledger's metagraph snapshot is its last rung (2026-11-08: the node card left the Snapshots view)", () => {
  const signer = (id: string) =>
    ({ ...deA, id, label: id, pick: { kind: "metanode", meta: { id: "ded" }, node: { id, ip: id, roles: ["l0"] }, geo: {} } } as unknown as NodeRow);
  const s1 = signer("aa11ffff"), s2 = signer("bb22ffff");
  const rows = [{ metaId: "ded", ordinal: 500, signers: ["bb22", "aa11", "zz99"] }] as unknown as SiblingState["exactRows"];
  const ms = { metaId: "ded", ordinal: 500, hash: "", globalOrdinal: 42, ts: "T" };
  const s = ledger({ filter: "ded", snap: snapPick, metaSnap: ms, exactRows: rows, selNodes: [s1, s2] });
  it("has no child step: its signers are the explorer's reading, not a card", () => {
    expect(childStep("metaSnap", s)).toBeNull();
    expect(CHILD_OF.ledger?.metaSnap).toBeUndefined();
  });
});

describe("positionMarks", () => {
  // Every card's pager DRAWS its position (user, 2026-10-04: "make it consistent with all the
  // other cards" — Geography's 28-node set was the one card still writing "1 of 28"). A set
  // longer than the run slides a fixed-width window that keeps the current mark in view, and an
  // end mark with more beyond it is drawn small.
  it("a set that fits draws every mark, none small", () => {
    expect(positionMarks(2, 5, 15)).toEqual({ start: 0, end: 5, fadeStart: false, fadeEnd: false });
  });
  it("a long set's window starts at the front while the current mark is near it", () => {
    expect(positionMarks(0, 28, 15)).toEqual({ start: 0, end: 15, fadeStart: false, fadeEnd: true });
  });
  it("mid-set the window centres the current mark and both ends fade", () => {
    expect(positionMarks(14, 28, 15)).toEqual({ start: 7, end: 22, fadeStart: true, fadeEnd: true });
  });
  it("at the back the window clamps to the end", () => {
    expect(positionMarks(27, 28, 15)).toEqual({ start: 13, end: 28, fadeStart: true, fadeEnd: false });
  });
  it("the window is always the run's width, so the strip never re-composes", () => {
    for (let i = 0; i < 213; i++) {
      const w = positionMarks(i, 213, 15);
      expect(w.end - w.start).toBe(15);
      expect(i >= w.start && i < w.end).toBe(true);
    }
  });
});

// ONE LIST PER LEVEL (2026-10-07): the next ghost opens the FIRST row the explorer lists, and the
// pager steps the explorer's list in the explorer's order. A future copy cannot drift silently.
describe("one list per level — the rail steps the explorer's own lists", () => {
  // The leaderboard's count order (Finland first) and the PROVIDERS order (Germany's two beat
  // Finland's one) disagree, so a rail that kept count order fails here.
  const countries = [
    { cc: "fi", country: "Finland", count: 5 },
    { cc: "de", country: "Germany", count: 3 },
  ];
  it("geo: the network's ghost opens the explorer's top country, under a non-default figure too", () => {
    for (const geoMeasure of ["nodes", "metagraphs", "providers"] as const) {
      const s = base({ mode: "geo", filter: "ded", geoMeasure, countries });
      const top = countriesLevel(s.countries, nodesByCountry(s.selNodes), geoMeasure)[0]!.c.cc;
      expect(childStep("context", s)!.key).toBe(top);
    }
  });
  it("geo: the country pager steps the explorer's countries in order", () => {
    const s = base({ mode: "geo", country: "de", geoMeasure: "providers", countries });
    expect(siblingSet("country", s)!.items.map((i) => i.key)).toEqual(
      countriesLevel(s.countries, nodesByCountry(s.selNodes), "providers").map((x) => x.c.cc),
    );
  });
  it("geo: the country's ghost opens its top provider", () => {
    const s = base({ mode: "geo", country: "de" });
    const g = cohortsLevel(countryNodes("de", s.countries, nodesByCountry(s.selNodes)))[0]!;
    expect(childStep("country", s)!.key).toBe(`de|${g.city}|${g.isp}`);
  });
  it("ledger: the tick's ghost and the Metagraph card's pager step the explorer's networks", () => {
    const rows = [
      { metaId: "dor", ordinal: 1 },
      { metaId: "unlisted-x", ordinal: 1 },
      { metaId: "ded", ordinal: 9 },
      { metaId: "dor", ordinal: 2 },
    ] as unknown as SiblingState["exactRows"];
    const s = ledger({ snap: snapPick, exactRows: rows });
    const ids = s.tickNets!.map((n) => n.id);
    expect(contextStep(s)!.key).toBe(ids[0]);
    const under = ledger({ snap: snapPick, exactRows: rows, tickNet: { metaId: "ded", globalOrdinal: snapPick.data.ordinal } });
    expect(siblingSet("context", under)!.items.map((i) => i.key)).toEqual(ids);
  });
  it("ledger: the tick's ghost opens the explorer's newest snapshot; the snapshot pager steps the same list oldest first", () => {
    const rows = [
      { metaId: "ded", ordinal: 100 },
      { metaId: "ded", ordinal: 102 },
      { metaId: "ded", ordinal: 101 },
    ] as unknown as SiblingState["exactRows"];
    const s = ledger({ filter: "ded", snap: snapPick, exactRows: rows });
    expect(childStep("snap", s)!.key).toBe("ded:102");
    const cur = { metaId: "ded", ordinal: 101, hash: "", globalOrdinal: 42, ts: "T" };
    const set = siblingSet("metaSnap", ledger({ filter: "ded", snap: snapPick, exactRows: rows, metaSnap: cur }))!;
    expect(set.items.map((i) => i.label)).toEqual(["100", "101", "102"]);
  });
  // THE SUPPLY VIEW (2026-12-02; one holder rung since 2026-12-07): the ghost under Issued and removed
  // opens the first holder of the explorer's list, and the Holders pager steps that same list — every
  // Team container its own step, Team never one.
  const plant = (over: Partial<SiblingState>) => base({ mode: "supply", feeNets: ["n1", "n2"], ...over });
  const flat = PLANT_BRACKETS.flatMap((b): PlantId[] => (plantPartsLevel(b, ["n1", "n2"]).length ? [...plantPartsLevel(b, ["n1", "n2"])] : [b])).filter(isPlantSubject);
  it("supply: with no sorted list given, the ghost and the pager step the holders in plant order, Team spelled as its containers", () => {
    const s = plant({});
    expect(childStep("supply", s)).toBeNull();
    expect(flat).not.toContain("team");
    expect(flat).not.toContain("deck");
    // Locked is a holder (2026-12-11): a step like any group's.
    expect(flat).toContain("locked");
    expect(siblingSet("bracket", plant({ plantBracket: "exchanges" }))!.items.map((i) => i.key)).toContain("locked");
    // The deck is no holder: its card carries no pager, nor does a line held under it.
    expect(siblingSet("bracket", plant({ plantBracket: "deck" }))).toBeNull();
    expect(siblingSet("bracket", plant({ plantBracket: "deck", plantPart: "fee.n1" }))).toBeNull();
    expect(childStep("deck", s)).toEqual({ key: flat[0], label: plantName(flat[0]!), actions: plantSelectActions(flat[0]!, { bracket: null, part: null }) });
    const set = siblingSet("bracket", plant({ plantBracket: "exchanges" }))!;
    expect(set.items.map((i) => i.key)).toEqual(flat);
    expect(set.index).toBe(flat.indexOf("exchanges"));
    expect(set.items.map((i) => i.label)).toEqual(flat.map((b) => plantName(b)));
    // A container is a step of its own, committed through the table.
    const onTeam = siblingSet("bracket", plant({ plantBracket: "team", plantPart: "liq.stardust" }))!;
    expect(onTeam.index).toBe(flat.indexOf("liq.stardust"));
    expect(onTeam.items[flat.indexOf("liq.treasury")]!.actions).toEqual([{ kind: "plant", bracket: "team", part: "liq.treasury" }]);
  });
  it("supply: the ghost and the pager step the explorer's own sorted list when given (one list per level)", () => {
    const top: PlantId[] = ["community", "exchanges", "liq.bridge"];
    const holders: PlantId[] = [...top, ...flat.filter((h) => !top.includes(h))];
    expect(childStep("deck", plant({ holders }))!.key).toBe("community");
    const set = siblingSet("bracket", plant({ holders, plantBracket: "team", plantPart: "liq.bridge" }))!;
    expect(set.items.map((i) => i.key)).toEqual(holders);
    expect(set.index).toBe(2);
  });
  it("supply: a holder is the lane's last rung — no ghost step under it", () => {
    expect(childStep("bracket", plant({ plantBracket: "locked" }))).toBeNull();
    expect(childStep("bracket", plant({ plantBracket: "team", plantPart: "liq.treasury" }))).toBeNull();
  });
  it("every parent with a child step is covered above or by the per-rung tests", () => {
    // A tripwire: a new CHILD_OF entry must earn a one-list assertion here.
    const pairs = Object.entries(CHILD_OF).flatMap(([mode, m]) => Object.keys(m ?? {}).map((k) => `${mode}:${k}`));
    expect(pairs.sort()).toEqual(
      ["geo:context", "geo:country", "geo:cohort", "hyper:context", "hyper:composition", "ledger:snap", "trend:range", "trend:submitters", "supply:deck"].sort(),
    );
  });
});

// THE MOMENTS OF A RANGE (user, 2026-10-07: "range -> moment is also a logical parent - child
// relation … swipe through the moments within the range"). The Moment card's ‹ › steps the range's
// buckets, oldest → newest, at the tier the range's charts are cut in (`rangeBuckets`), and the
// Range card's next ghost opens the first of them.
describe("siblingSet — context in Geography, standing on a node (2026-10-18)", () => {
  // One machine at 1.2.3.4 that validates the DAG and runs UP: two rows, one IP.
  const dagRow = { ...deA, pick: { kind: "l0", title: "n", node: { id: "dagid", ip: "1.2.3.4" } } as unknown as PickDescriptor };
  const upRow = { ...deB, pick: { kind: "metanode", title: "n", meta: { id: "up" }, node: { id: "upid", ip: "1.2.3.4" } } as unknown as PickDescriptor };
  const metaList = [{ id: "up", name: "The Upsider AI" }] as unknown as SiblingState["metaList"];
  it("steps the machine's networks, the committed row current, without the filter", () => {
    const set = siblingSet("context", base({ mode: "geo", filter: "all", inspect: dagRow.pick, allNodes: [dagRow, upRow, deC], metaList }))!;
    expect(set.items.map((i) => i.key)).toEqual(["dag", "up"]);
    expect(set.index).toBe(0);
    expect(set.items[1]!.actions.some((a) => a.kind === "filter")).toBe(false);
    expect(set.items[1]!.actions.some((a) => a.kind === "inspect")).toBe(true);
  });
  it("one network is no set", () => {
    expect(siblingSet("context", base({ mode: "geo", filter: "all", inspect: dagRow.pick, allNodes: [dagRow, deC], metaList }))).toBeNull();
  });
});

describe("the Range card's next ghost — the span's first moment (2026-10-18)", () => {
  it("opens the first bucket of the WINDOW when no range is brushed, and none for All", () => {
    const step = childStep("range", base({ mode: "trend", trendRange: null, trendWindow: "7d" }));
    expect(step).not.toBeNull();
    expect(step!.actions).toEqual([{ kind: "trendCursor", ms: expect.any(Number) }]);
    expect(childStep("range", base({ mode: "trend", trendRange: null, trendWindow: "all" }))).toBeNull();
  });
});

// THE DATA SUBMITTERS CARD stands between the Range and the Moment (2026-11-27) and always stands in
// History, so the lane's subject run ends on it: its next ghost is the Range's own — the span's first
// moment — or the Moment ghost under it would lose its step.
describe("the Data submitters card's next ghost — the same span's first moment", () => {
  it("is the Range card's step, for a window and for a brushed range", () => {
    for (const over of [{ trendRange: null, trendWindow: "7d" }, { trendRange: { fromMs: Date.UTC(2026, 9, 1), toMs: Date.UTC(2026, 9, 8) }, trendWindow: "30d" }] as const) {
      const s = base({ mode: "trend", ...over });
      expect(childStep("submitters", s)).toEqual(childStep("range", s));
      expect(childStep("submitters", s)).not.toBeNull();
    }
  });
});

describe("siblingSet — range (the same span paged through time)", () => {
  const NOW = Date.UTC(2026, 9, 23, 17, 0);
  beforeEach(() => { vi.spyOn(Date, "now").mockReturnValue(NOW); });
  afterEach(() => { vi.restoreAllMocks(); });
  it("on a live window: an open set — the previous span behind, nothing ahead", () => {
    const set = siblingSet("range", base({ mode: "trend", trendWindow: "30d" }))!;
    expect(set.open).toBe(true);
    expect(set.index).toBe(1);
    expect(set.items).toHaveLength(2);
    expect(set.items[0]!.setting).toEqual({ trendRange: { fromMs: Date.UTC(2026, 7, 24), toMs: Date.UTC(2026, 8, 23) } });
    expect(set.items[0]!.actions).toEqual([]);
    expect(set.items[1]!.label).toBe("last 30 days");
  });
  it("on the stepped-back span: › is the release back to the live window", () => {
    const set = siblingSet("range", base({ mode: "trend", trendWindow: "30d", trendRange: { fromMs: Date.UTC(2026, 7, 24), toMs: Date.UTC(2026, 8, 23) } }))!;
    expect(set.items[2]!.setting).toEqual({ trendRange: null });
    expect(set.items[2]!.label).toBe("last 30 days");
    expect(set.items[0]!.setting).toEqual({ trendRange: { fromMs: Date.UTC(2026, 6, 25), toMs: Date.UTC(2026, 7, 24) } });
  });
  it("the All window has no span, so no plank", () => {
    expect(siblingSet("range", base({ mode: "trend", trendWindow: "all" }))).toBeNull();
  });
});

describe("siblingSet — instant (a moment inside the committed range)", () => {
  const H = 3_600_000;
  const R = { fromMs: Date.UTC(2026, 8, 10), toMs: Date.UTC(2026, 8, 13) }; // 3 days: the hourly tier
  const trend = (over: Partial<SiblingState>) => base({ mode: "trend", trendRange: R, ...over });

  it("steps every bucket of the range, with the cursor's bucket at index", () => {
    const set = siblingSet("instant", trend({ trendCursorMs: R.fromMs + 2 * H + 1_000 }))!;
    expect(set.items.map((i) => Number(i.key))).toEqual(rangeBuckets(R).buckets);
    expect(set.index).toBe(2);
    expect(set.items[4]!.actions).toEqual([{ kind: "trendCursor", ms: R.fromMs + 4 * H }]);
  });
  it("has no pager without a range, or for a cursor outside it", () => {
    expect(siblingSet("instant", trend({ trendRange: null, trendCursorMs: R.fromMs }))).toBeNull();
    expect(siblingSet("instant", trend({ trendCursorMs: R.toMs + H }))).toBeNull();
  });
  it("the range's next ghost opens its first moment", () => {
    expect(childStep("range", trend({}))!.actions).toEqual([{ kind: "trendCursor", ms: R.fromMs }]);
  });
});

describe("siblingSet — History's Metagraph card on a plane focus", () => {
  it("has no pager: History has no browse, and its order is the stack's roster", () => {
    expect(siblingSet("context", base({ mode: "trend", filter: "all" }))).toBeNull();
  });
});

// THE RAIL BROWSES IN HYPERGRAPH (user, 2026-10-31): the Metagraph ghost opens the first network, a
// swipe steps the explorer's list, and neither writes the filter. What hangs under it reads the
// card's network, so it never needs one either.
describe("the Hypergraph rail never writes the filter", () => {
  const nets = [
    { id: "dag", name: "DAG", nodes: [{ ip: "1.1.1.1" }, { ip: "1.1.1.2" }], located: 2 },
    { id: "dor", name: "Dor", nodes: [{ ip: "2.2.2.1" }], located: 1 },
  ] as unknown as SiblingState["metaList"];
  const hyper = (over: Partial<SiblingState>) => base({ mode: "hyper", filter: "all", metaList: nets, hyperMeasure: "nodes", ...over });
  const noFilter = (acts: { kind: string }[]) => expect(acts.some((a) => a.kind === "filter")).toBe(false);
  it("the ghost's first step is the explorer's first network", () => {
    const step = rootStep(hyper({}))!;
    expect(step.actions).toEqual([{ kind: "railNet", id: step.key }]);
  });
  it("Hypergraph and Geography have a root step, the other views none", () => {
    expect(rootStep(base({ mode: "ledger", filter: "all", metaList: nets }))).toBeNull();
    expect(rootStep(base({ mode: "trend", filter: "all", metaList: nets }))).toBeNull();
  });
  it("a swipe steps the list from the browsed network", () => {
    const set = siblingSet("context", hyper({ railNet: "dor" }))!;
    expect(set.items.map((i) => i.key).sort()).toEqual(["dag", "dor"]);
    expect(set.items[set.index]!.key).toBe("dor");
    set.items.forEach((i) => noFilter(i.actions));
  });
  it("a layer group opens under the browsed network with no filter write", () => {
    const row = { id: "n1", label: "n1", pick: { kind: "metanode", node: { ip: "2.2.2.1", roles: ["l0"] }, meta: { id: "dor" } } };
    const s = hyper({ railNet: "dor", selNodes: [row] as unknown as SiblingState["selNodes"] });
    const step = childStep("context", s)!;
    noFilter(step.actions);
    expect(step.actions).toContainEqual({ kind: "composition", sel: { netId: "dor", key: step.key } });
  });
});

// GEOGRAPHY BROWSES TOO (user, 2026-10-31: "geo metagraph ghost should also be opening all cards").
describe("the Geography rail never writes the filter", () => {
  const nets = [
    { id: "dor", name: "Dor", nodes: [], located: 1 },
    { id: "dag", name: "DAG", nodes: [], located: 9 },
  ] as unknown as SiblingState["metaList"];
  const geo = (over: Partial<SiblingState>) => base({ mode: "geo", filter: "all", metaList: nets, ...over });
  it("the ghost's first step is the most located network", () => {
    expect(rootStep(geo({}))).toMatchObject({ key: "dag", actions: [{ kind: "railNet", id: "dag" }] });
  });
  it("the ghost takes no step over a held country, provider or node: a new network would drop them", () => {
    expect(rootStep(geo({ country: "DE" }))).toBeNull();
    expect(rootStep(geo({ cohort: {} as SiblingState["cohort"] }))).toBeNull();
    expect(rootStep(geo({ inspect: {} as SiblingState["inspect"] }))).toBeNull();
  });
  it("a swipe steps every network from the browsed one, no filter", () => {
    const set = siblingSet("context", geo({ railNet: "dag" }))!;
    expect(set.items.map((i) => i.key)).toEqual(["dag", "dor"]);
    expect(set.items[set.index]!.key).toBe("dag");
    expect(set.items.find((i) => i.key === "dor")!.actions).toEqual([{ kind: "railNet", id: "dor" }]);
  });
  it("a country opens under the browsed network", () => {
    const step = childStep("context", geo({ railNet: "dag" }))!;
    expect(step.actions.some((a) => a.kind === "filter")).toBe(false);
    expect(step.actions.some((a) => a.kind === "country")).toBe(true);
  });
  it("a node under a browsed network still steps networks, not that machine's", () => {
    const pick = { kind: "l0", node: { ip: "1.1.1.1" } };
    const set = siblingSet("context", geo({ railNet: "dag", inspect: pick as unknown as SiblingState["inspect"] }))!;
    expect(set.parentLabel).toBe("Networks");
  });
});

// REVIEW 2026-10-31: what hangs under a browsed network reads that network, never the filter.
describe("the node pager under a browsed network", () => {
  const row = (ip: string) => ({ id: ip, label: ip, pick: { kind: "metanode", node: { ip, roles: ["l0"] }, meta: { id: "dor" } } });
  const rows = [row("2.2.2.1"), row("2.2.2.2")] as unknown as SiblingState["selNodes"];
  const metaList = [{ id: "dor", name: "Dor", nodes: [], located: 2 }] as unknown as SiblingState["metaList"];
  const set = () =>
    siblingSet("node", base({ mode: "hyper", filter: "all", railNet: "dor", metaList, selNodes: rows, allNodes: rows, inspect: rows[0]!.pick }))!;
  it("steps under its own network, not All", () => {
    const acts = set().items[1]!.actions;
    expect(acts).toContainEqual(expect.objectContaining({ kind: "composition", sel: expect.objectContaining({ netId: "dor" }) }));
  });
  it("names that network", () => {
    expect(set().parentLabel).toBe("Dor");
  });
});

// user, 2026-11-02: with a filter on, you stay inside that network until the top bar changes it.
describe("a filter holds the Metagraph card", () => {
  const onFilter = (over: Partial<SiblingState>) => base({ filter: "dor", ...over });

  it.each(["geo", "hyper", "trend"] as const)("%s: the card has no pager", (mode) => {
    expect(siblingSet("context", onFilter({ mode }))).toBeNull();
  });
  it("a browse under All still swipes", () => {
    expect(siblingSet("context", base({ mode: "geo", filter: "all", railNet: "dor" }))).not.toBeNull();
  });
  it("Snapshots keeps its pager: the tick's own networks, a parent the filter chose", () => {
    const snap = { data: { ordinal: 7, timestamp: "T7" } } as unknown as SiblingState["snap"];
    const set = siblingSet("context", onFilter({ mode: "ledger", snap, tickNets: metaList.slice(0, 2) as unknown as SiblingState["tickNets"] }));
    expect(set?.items.map((i) => i.key)).toEqual(metaList.slice(0, 2).map((m) => m.id));
  });
  it("offers no first network to step to", () => {
    expect(rootStep(onFilter({ mode: "hyper" }))).toBeNull();
    expect(rootStep(onFilter({ mode: "geo" }))).toBeNull();
  });
});

describe("a filter holds the global snapshot pager", () => {
  const snap = { data: { ordinal: 42, timestamp: "T42" } } as unknown as SiblingState["snap"];
  const ledger = (ticks: SiblingState["ticks"]) => base({ mode: "ledger", filter: "dor", snap, ticks });

  it("skips a tick the read proves does not hold the filter", () => {
    const set = siblingSet("snap", ledger([tick(41), { ...tick(42) }, { ...tick(43), locked: true }, tick(44)]));
    expect(set?.items.map((i) => i.key)).toEqual(["41", "42", "44"]);
  });
  it("keeps the tick on screen, or a locked one could not say where it is", () => {
    const set = siblingSet("snap", ledger([tick(41), { ...tick(42), locked: true }, tick(43)]));
    expect(set?.items.map((i) => i.key)).toEqual(["41", "42", "43"]);
    expect(set?.index).toBe(1);
  });
});

describe("blockStep — the Block ghost opens the shown tick's first block (2026-11-07)", () => {
  const snap = { kind: "snapshot", data: { ordinal: 300, timestamp: "T300" } } as unknown as SiblingState["snap"];
  it("steps the first block through the block click's builder, its snapshot with it", () => {
    const sel = { chain: "dor", hash: "t1", ordinal: 5, anchorOrd: 300 };
    const ms = { metaId: "dor", ordinal: 5, hash: "m5", globalOrdinal: 300, ts: "T300" };
    // The tick already pinned: the network and the snapshot, then the block (the box).
    const step = blockStep(base({ mode: "ledger", snap, tickBlocks: [{ sel, snap: ms }] }));
    expect(step?.key).toBe("dor:t1");
    expect(step?.actions.map((a) => a.kind)).toEqual(["tickNet", "metaSnap", "block"]);
    // Following, the tick is pinned first.
    expect(blockStep(base({ mode: "ledger", snap, following: true, tickBlocks: [{ sel, snap: ms }] }))?.actions.map((a) => a.kind)).toEqual(["snapshot", "tickNet", "metaSnap", "block"]);
  });
  it("offers only a block IN PLACE under what the rail shows (2026-11-08): never a DAG block under a metagraph snapshot or network card; that snapshot's own instead", () => {
    const dag = { sel: { chain: "dag", hash: "d", ordinal: 300, anchorOrd: 300 }, snap: null };
    const dorSel = { chain: "dor", hash: "t1", ordinal: 5, anchorOrd: 300 };
    const dorSnap = { metaId: "dor", ordinal: 5, hash: "m5", globalOrdinal: 300, ts: "T300" };
    const dedSnap = { metaId: "ded", ordinal: 7, hash: "m7", globalOrdinal: 300, ts: "T300" };
    const blocks = [dag, { sel: dorSel, snap: dorSnap }];
    expect(blockStep(base({ mode: "ledger", snap, tickBlocks: blocks }))?.key).toBe("dag:d");
    expect(blockStep(base({ mode: "ledger", snap, metaSnap: dedSnap, tickBlocks: blocks }))).toBeNull();
    expect(blockStep(base({ mode: "ledger", snap, metaSnap: dorSnap, tickBlocks: blocks }))?.key).toBe("dor:t1");
    expect(blockStep(base({ mode: "ledger", snap, tickNet: { metaId: "dor", globalOrdinal: 300 }, tickBlocks: blocks }))?.key).toBe("dor:t1");
    expect(blockStep(base({ mode: "ledger", snap, tickNet: { metaId: "ded", globalOrdinal: 300 }, tickBlocks: blocks }))).toBeNull();
  });
  it("nothing with no tick, no window, or a tick holding no block", () => {
    expect(blockStep(base({ mode: "ledger", snap: null, tickBlocks: [{ sel: { chain: "dag", hash: "d", ordinal: 300, anchorOrd: 300 }, snap: null }] }))).toBeNull();
    expect(blockStep(base({ mode: "ledger", snap, tickBlocks: null }))).toBeNull();
    expect(blockStep(base({ mode: "ledger", snap, tickBlocks: [] }))).toBeNull();
  });
});

// User, 2026-11-09: "Global snapshot 7274965 has 3 blocks, but the 'transaction block' card has no
// swipe left/right … ensure they have the range to swipe of >1 blocks in its parent global snapshot".
describe("siblingSet — the block cards page their global snapshot", () => {
  const snap = { kind: "snapshot", data: { ordinal: 300, timestamp: "T300" } } as unknown as SiblingState["snap"];
  const d = (h: string) => ({ sel: { chain: "dag", hash: h, ordinal: 300, anchorOrd: 300 }, snap: null });
  it("the Block card steps every block of its tick, through the block click's builder", () => {
    const set = siblingSet("block", base({ mode: "ledger", snap, block: d("b").sel, tickBlocks: [d("a"), d("b"), d("c")] }))!;
    expect(set.items.map((i) => i.key)).toEqual(["dag:a", "dag:b", "dag:c"]);
    expect(set.index).toBe(1);
    expect(set.items[2]!.actions.at(-1)).toMatchObject({ kind: "block", sel: { hash: "c" } });
  });
  it("one block in the tick is no set, and a block of another tick pages nothing", () => {
    expect(siblingSet("block", base({ mode: "ledger", snap, block: d("a").sel, tickBlocks: [d("a")] }))).toBeNull();
    const other = { chain: "dag", hash: "z", ordinal: 299, anchorOrd: 299 };
    expect(siblingSet("block", base({ mode: "ledger", snap, block: other, tickBlocks: [d("a"), d("b")] }))).toBeNull();
  });
  it("the Data block card steps every data block of its tick, across its snapshots, oldest snapshot first", () => {
    const row = (metaId: string, ordinal: number, n: number) => ({ metaId, ordinal, dataBlockRows: Array.from({ length: n }, (_, i) => ({ digest: `${metaId}${ordinal}${i}` })) });
    const exactRows = [row("ded", 9, 1), row("ded", 8, 2), row("dor", 4, 0)] as unknown as SiblingState["exactRows"];
    const cur = { snap: { metaId: "ded", ordinal: 9, hash: "", globalOrdinal: 300, ts: "T300" }, index: 0 };
    const set = siblingSet("dataBlock", base({ mode: "ledger", snap, dataBlock: cur, exactRows, metaList: [{ id: "ded" }, { id: "dor" }] as unknown as SiblingState["metaList"] }))!;
    expect(set.items.map((i) => i.key)).toEqual(["ded:8:0", "ded:8:1", "ded:9:0"]);
    expect(set.index).toBe(2);
    // A step into the other snapshot commits that snapshot, then the data block (the click's builder).
    expect(set.items[0]!.actions.at(-1)).toMatchObject({ kind: "dataBlock", sel: { snap: { ordinal: 8 }, index: 0 } });
  });
});
