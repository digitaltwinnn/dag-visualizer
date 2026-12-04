// The FOCUS card's SIBLING SET — the pure resolver behind the pager/swipe on the materialized
// box (card redesign, 2026-08-08). Given the focus slot and the committed selection state, it
// answers: what are the OTHER subjects at this rung inside the same committed parent, where does
// the current subject sit among them, and what tested actions step to each one?
//
// Design rules (settled with the slab):
// - PURE data-in/data-out, sibling to railCards.ts — no store reads, no React. Every step's
//   actions come from the pickActions BUILDERS (one selection write path: the pager applies them
//   through applyClickActions, so a pager step and the equivalent explorer click can't drift).
// - The item at `index` is the CURRENT subject: its builder output is a DESELECT-toggle by
//   construction (every toggle builder deselects when handed the committed subject) — the pager
//   must never invoke it. Stepping to a DIFFERENT sibling always resolves to a select, and the
//   toggles' own drop-the-finer-rungs behaviour is exactly the wanted step semantics.
// - Sibling ORDER IS the explorer's: every rung reads its level from `src/data/ladderLevels.ts`
//   (one list per level, 2026-10-07), the picked figure included, so paging right walks the same
//   sequence the left rail lists. Two projections are declared where applied: time steps oldest →
//   newest, and the node pager steps nodes, not layer rows (`machinesOf`).
// - The GLOBAL snapshot's set is OPEN (user, 2026-08-09: "it should always have the swipe
//   left/right functionality only without 1/x count because it's ongoing"). Time has no parent and
//   no total, so the set carries `open: true` and the plank drops its position readout: two
//   chevrons that step one tick, nothing that claims to measure the chain. That is what keeps it
//   from rivalling the LiveStrip — the strip is the time INSTRUMENT (scale, window, cadence), the
//   card's plank is a nudge to the adjacent tick.
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import type { Mode } from "@/src/store/store";
import { ledgerNetwork } from "@/src/engine/domain/tickNet";
import { blockSelectActions, dataBlockSelectActions, globalPick, tickContextOf, blockInPlace } from "@/src/engine/domain/pickActions";
import { shortBlockHash } from "@/src/util/format";
import { tickerOf } from "@/components/explorer/nodeRow";
import { nodeName } from "@/components/useNodeNames";
import type { BlockSel, DataBlockSel, TickNetSel } from "@/src/data/types";
import type { CohortSel, CompositionSel } from "@/src/engine/domain/focusLadder";
import type {
  ChannelSnapRow,
  CountryStat,
  GlobalSnapshot,
  MetaInfo,
  MetaSnapSel,
  NodeRow,
  PickDescriptor,
} from "@/src/data/types";
import {
  type ClickAction,
  cohortStepActions,
  countryStepActions,
  compositionToggleActions,
  railNetActions,
  metaSnapSelectActions,
  tickNetSelectActions,
  nodeSelectActions,
  pickNetId,
  sameCohort,
  snapshotSelectActions,
  plantSelectActions,
} from "@/src/engine/domain/pickActions";
import type { BracketId, PartId, PlantId } from "@/src/engine/domain/plantLayout";
import { plantName } from "@/src/data/plantNames";
import { compositionGroups, type CompGroup } from "@/src/data/composition";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import { UNLISTED_ID } from "@/src/data/unlisted";
import type { RailCardKind } from "@/components/railCards";
import { rangeBuckets, spanPhrase, spanStep, windowSpan, type SpanStep, type ZoomId } from "@/src/data/trendWindow";
import { stampInstant } from "@/src/data/trendTimeline";
import { PLANT_BRACKETS, cohortsLevel, countriesLevel, countryNodes, machinesOf, networksLevel, nodeOrder, nodesByCountry, plantPartsLevel, type Cohort, type TickNetwork, type TickSnap } from "@/src/data/ladderLevels";
import type { GeoMeasure } from "@/src/data/geoMeasure";
import type { HyperMeasure } from "@/src/data/hyperMeasure";

/** Everything the resolver needs, read from the store BY THE CALLER (this module stays pure). */
export interface SiblingState {
  mode: Mode;
  filter: string;
  country: string | null;
  cohort: CohortSel | null;
  composition: CompositionSel | null;
  inspect: PickDescriptor | null;
  snap: Extract<PickDescriptor, { kind: "snapshot" }> | null;
  /** The network committed inside the pinned tick (ledger) — see `domain/tickNet.ts`. */
  tickNet: TickNetSel | null;
  metaSnap: MetaSnapSel | null;
  /** The committed block (the Blocks register) — a step onto another tick releases it. Absent (tests), none. */
  block?: BlockSel | null;
  /** THE SHOWN TICK'S BLOCKS (the Transaction blocks register, from its window — the caller's, since
   *  the window lives outside this module), newest first, each with the metagraph snapshot that
   *  accepted it (null for a DAG block). The Block ghost's step opens the first (user, 2026-11-07:
   *  the ghost "when clicked nothing happens"). Absent or null: no window, or not that register. */
  tickBlocks?: { sel: BlockSel; snap: MetaSnapSel | null }[] | null;
  /** The committed data block (the Data blocks register). Absent (tests), none. */
  dataBlock?: DataBlockSel | null;
  selNodes: NodeRow[];
  metaList: MetaInfo[];
  /** Is this channel a CATALOGUED network? The caller's answer (the app catalog — `LISTED_IDS`),
   *  because `metaList` is the server route's list and can name a channel the catalog does not:
   *  found live 2026-10-02, where the unlisted card got no pager because its address was "known".
   *  Absent (tests), membership in `metaList` stands in. */
  isListed?: (metaId: string) => boolean;
  /** store.leaderboard?.countries ?? [] — already count-desc, the geo explorer's own order. */
  countries: CountryStat[];
  /** The selected tick's exact-read rows (store.snapshotExact[globalOrdinal]?.rows ?? null). */
  exactRows: ChannelSnapRow[] | null;
  /** The network the rail is browsing (`domain/viewNetwork.ts`). */
  railNet?: string | null;
  /** The node-name registry (`useNodeNames`): a node step is named by its ALIAS where one is
   *  registered (user, 2026-11-30), else its id. Absent (tests), the id. */
  nodeNames?: Record<string, string> | null;
  /** store.following — a followed chain has no pin, which is what `pinnedOrdinal` must say. */
  following: boolean;
  /** The retained global tick window, OLDEST→NEWEST (the LiveStrip's own buffer and order), each
   *  row carrying the two live reads the snapshot builder needs — resolved BY THE CALLER, since
   *  both come from the network singleton and this module stays pure. `inStory` is
   *  ledgerStory.tickInStory: whether the committed network anchored into that tick, with
   *  `undefined` meaning NO VERDICT (settling or unmeasured) — passed through untouched, because
   *  the story rule's own contract is to never release a filter on lag. `locked` is
   *  ledgerStory.tickLocked: a read proves the filter's network is not in that tick. */
  ticks: { data: GlobalSnapshot; isLiveTip: boolean; inStory: boolean | undefined; locked: boolean }[];
  /** The explorers' picked figures — a level's ORDER follows them (one list per level, 2026-10-07). */
  geoMeasure: GeoMeasure;
  hyperMeasure: HyperMeasure;
  /** The whole fleet — Hypergraph's networks level counts over it, not the selection. */
  allNodes: NodeRow[];
  /** The shown global snapshot's networks (`tickNetworksLevel`), filled by the caller because the
   *  polled half lives in the network singleton. Null outside the ledger or with no tick shown. */
  tickNets: TickNetwork[] | null;
  /** History's brushed range and time cursor — the Range card and the Moment under it. */
  trendRange: { fromMs: number; toMs: number } | null;
  /** The window the stack shows while no range stands — the Range card's own set (`siblingSet`). */
  trendWindow: ZoomId;
  trendCursorMs: number | null;
  /** The Supply view's committed plant — a bracket and the part inside it. Absent (tests), none. */
  plantBracket?: BracketId | null;
  plantPart?: PartId | null;
  /** The deck's fee-line networks, in catalog order — a bracket's parts are `plantPartsLevel`'s
   *  over them. The caller's (the catalog is static, but the order is the caller's to state). */
  feeNets?: readonly string[];
}

export interface SiblingStep {
  key: string;
  label: string;
  actions: ClickAction[];
  /** A SETTING step, not a selection (2026-10-18): the Range card's steps write the stack's own
   *  setters, as the pickers and the timeline do — so the pager applies this instead of `actions`,
   *  which stay empty. It stepped the WINDOW pills (`trendWindow`) until 2026-10-23; now it pages
   *  the SAME SPAN through time (`trendRange` — a span behind or ahead, or `null` for the live
   *  window, `spanStep`'s "live"). The window arm stays in the type for the setter it names. */
  setting?: { trendWindow: ZoomId } | { trendRange: { fromMs: number; toMs: number } | null };
}

export interface SiblingSet {
  slot: RailCardKind;
  items: SiblingStep[];
  /** Position of the CURRENT subject in `items` — the one step the pager must never invoke. */
  index: number;
  /** The committed parent scope the set steps within — the pager's caption. */
  parentLabel: string;
  /** An ONGOING sequence rather than a set under a parent (the global chain): the pager steps but
   *  shows no `n / N`, because the window is a slice of something unbounded, not a total. */
  open?: true;
}

// ---------------------------------------------------------------------------

/** The machine behind a pick — its IP, the one thing a validator row and a metagraph-node row of
 *  the same box share (their ids are per layer). */
const machineIp = (p: PickDescriptor): string | null => ("node" in p && p.node && "ip" in p.node ? ((p.node as { ip?: string }).ip ?? null) : null);

const networkLabel = (s: SiblingState): string => {
  const net = s.railNet ?? s.filter;
  return net === "all" ? "All networks" : (s.metaList.find((m) => m.id === net)?.name ?? net);
};

/** A provider cohort's one label — PROVIDER FIRST (user, 2026-09-29), with the unknowns NAMED
 *  rather than dropped. The rail's pager and the Geography explorer's crumb both read this, so a
 *  cohort can never be "Berlin" in one and "Unknown provider, Berlin" in the other. */
export const cohortLabel = (c: { city: string | null; isp: string | null }): string =>
  // A comma, not a mid-dot (user, 2026-10-03): a provider in a place reads as one name.
  `${c.isp ?? "Unknown provider"}, ${c.city ?? "Unlocated"}`;

// A finished set — or null when a pager would be useless (nothing to step to) or the current
// subject can't be located among its own siblings (stale state; a pager pointing nowhere lies).
function finish(
  slot: RailCardKind,
  items: SiblingStep[],
  index: number,
  parentLabel: string,
  open?: true,
): SiblingSet | null {
  if (items.length < 2 || index < 0) return null;
  return open ? { slot, items, index, parentLabel, open } : { slot, items, index, parentLabel };
}

// ---------------------------------------------------------------------------
// ONE item builder per rung, shared by that rung's sibling set and its parent's childStep —
// the two surfaces commit the same subject through the same pickActions builder, so the shape
// lives once (review fix, 2026-09-11: the pair had already begun to drift — the node key's
// fallback differed between the two copies).

// THE NODE A STEP CARRIES (user, 2026-11-09 — `pickActions.cohortStepActions`): with a node held, a
// provider or country step lands on a node of the SAME network in the new scope, so the Metagraph card
// above it keeps its subject; where the scope has none, the node closes and the network stays as the
// rail's browse (`keepNetOf` — "close the node, don't switch the network"). Only the sibling SET
// carries: a parent's first-child step (`childStep`) opens a rung with nothing held below.
const carryIn = (s: SiblingState, groups: readonly Cohort[]): { pick: PickDescriptor; cohort: Cohort } | null => {
  if (!s.inspect) return null;
  const net = pickNetId(s.inspect);
  for (const g of groups) for (const r of g.rows) if (net && pickNetId(r.pick) === net) return { pick: r.pick, cohort: g };
  return null;
};
/** The held node's network, to keep as the browse when the step closes the node — none under a
 *  committed filter, which already holds the card's network. */
const keepNetOf = (s: SiblingState): string | null => (s.inspect && s.filter === "all" ? pickNetId(s.inspect) : null);

const countryItem = (c: CountryStat, s: SiblingState, carry = false): SiblingStep => {
  const hit = carry ? carryIn(s, cohortsIn(s, c.cc)) : null;
  return {
    key: c.cc,
    label: c.country,
    actions: hit
      ? countryStepActions(c.cc, { country: s.country, hasInspect: !!s.inspect, cohort: s.cohort }, { pick: hit.pick, cohort: { cc: c.cc, city: hit.cohort.city, isp: hit.cohort.isp } })
      : countryStepActions(c.cc, { country: s.country, hasInspect: !!s.inspect, cohort: s.cohort }, null, carry ? keepNetOf(s) : null),
  };
};

const cohortItem = (cc: string, g: Cohort, s: SiblingState, carry = false): SiblingStep => {
  const sel = { cc, city: g.city, isp: g.isp };
  const hit = carry ? carryIn(s, [g]) : null;
  return {
    key: `${cc}|${g.city}|${g.isp}`,
    label: cohortLabel(g),
    actions: cohortStepActions(sel, { cohort: s.cohort, hasInspect: !!s.inspect }, hit?.pick ?? null, carry ? keepNetOf(s) : null),
  };
};

const compositionItem = (g: CompGroup, s: SiblingState): SiblingStep => ({
  key: g.key,
  label: g.label,
  actions: compositionToggleActions(
    { netId: netOf(s), key: g.key },
    { composition: s.composition, hasInspect: !!s.inspect, filter: netOf(s) },
  ),
});

// A row without a hover key isn't steppable/pairable; its label is only a React-key fallback.
// A RAIL STEP NEVER WRITES THE FILTER (user, 2026-10-30: "click a ghost card that opens a node
// related to its parent card and the app filter is automatically set; that should not happen").
// Hyper's SCENE click commits a node's network by policy (`nodeCommitsNetwork`: the hub frames
// it), but in the rail the network is the node's ANCESTOR, two cards up — under the DAG core a
// hybrid's row carries its metagraph, and the step re-filtered the whole app to it. The RAW
// table's rule (`commitNetwork: false`), for the same reason: a rail inspects what its parent
// already scopes, and the top bar stays the one place to commit a network.
const nodeItem = (r: NodeRow, s: SiblingState, compositionSel?: CompositionSel | null): SiblingStep => ({
  key: hoverKeyOf(r.pick) ?? r.label,
  label: nodeName(s.nodeNames ?? null, r) ?? r.label,
  actions: nodeSelectActions(r.pick, {
    mode: s.mode,
    currentFilter: s.filter,
    deselect: false,
    compositionSel: compositionSel ?? undefined,
    commitNetwork: false,
  }),
});

/** One plant subject as a step: named as its card names it, committed through the plant's table. */
const plantItem = (id: PlantId, s: SiblingState): SiblingStep => ({
  key: id,
  label: plantName(id),
  actions: plantSelectActions(id, { bracket: s.plantBracket ?? null, part: s.plantPart ?? null }),
});
/** The committed bracket's parts, as the explorer will list them (one list per level). */
const plantPartsOf = (s: SiblingState): readonly PartId[] => (s.plantBracket ? plantPartsLevel(s.plantBracket, s.feeNets ?? []) : []);

// A level's snapshot as a MetaSnapSel + its bare ordinal label — the undecoded-ordinal contract is
// load-bearing (sameMetaSnap keys on metaId+ordinal; the route reports an undecodable payload as
// ordinal 0), so both live once. `hash` is the polled row's where it had one, "" off the exact read.
const metaSnapSelOf = (r: TickSnap, globalOrdinal: number): MetaSnapSel => ({
  metaId: r.metaId,
  ordinal: r.ordinal,
  hash: r.hash,
  globalOrdinal,
  ts: r.ts,
});
const ordinalLabel = (r: { ordinal: number }): string =>
  r.ordinal > 0 ? r.ordinal.toLocaleString() : "undecoded";

/** THE DAG CORE IS THE WHOLE TICK (user, 2026-10-30: "treat DAG as a wildcard"). The chamber has
 *  read the committed DAG as the whole ledger since 2026-08-13 (`ledgerStory`: every global tick
 *  IS a DAG snapshot, so DAG is the base ledger, not a lane), and the rail's metagraph-snapshot
 *  rung follows: under the DAG filter it spans every network's snapshots in the tick rather than
 *  looking for the core's own, which no tick holds. The rows are the explorer's, in its order:
 *  the busiest network first, the unlisted set last, each network's rows as `tickNets` lists them
 *  (newest first; callers reverse for a pager). An item names its network, since the set crosses
 *  them. A step is still `metaSnapSelectActions`, which commits the row's network INSIDE the tick
 *  and never the filter. */
const DAG_CORE = "dag";
const tickWideRows = (s: SiblingState): { r: TickSnap; who: string }[] =>
  (s.tickNets ?? []).flatMap((tn) => {
    const meta = s.metaList.find((m) => m.id === tn.id);
    const who = meta?.symbol || tn.name;
    return tn.snaps.map((r) => ({ r, who }));
  });

// ---------------------------------------------------------------------------

/** A channel's NETWORK KEY against the networks this state knows: its own id, else the unlisted
 *  set's (the pager's twin of the click table's own key rule, read off `metaList` so it stays pure). */
const keyOf = (s: SiblingState, metaId: string): string =>
  ((s.isListed ? s.isListed(metaId) : s.metaList.some((m) => m.id === metaId)) ? metaId : UNLISTED_ID);

/** The network a ledger card stands on: the one committed inside the pinned tick, else the app
 *  filter (`domain/tickNet.ledgerNetwork`). Outside the ledger it is the filter. */
const netOf = (s: SiblingState): string =>
  s.railNet ? s.railNet : s.mode === "ledger" ? ledgerNetwork({ filter: s.filter, tickNet: s.tickNet, snapOrdinal: s.snap?.data.ordinal ?? null }) : s.filter;

// The explorer's own lists (src/data/ladderLevels.ts) — so a step, a ghost and a row agree.
const byCountryOf = (s: SiblingState) => nodesByCountry(s.selNodes);
const countriesOf = (s: SiblingState) => countriesLevel(s.countries, byCountryOf(s), s.geoMeasure).map((x) => x.c);
const cohortsIn = (s: SiblingState, cc: string) => cohortsLevel(countryNodes(cc, s.countries, byCountryOf(s)));

/** The networks a Metagraph card steps. Hypergraph has its explorer's list, in the picked figure's
 *  order; elsewhere the card has no explorer level above it and keeps the filter strip's located
 *  order (0-located rows stay steppable, as the strip keeps them clickable). */
const stepNetworks = (s: SiblingState) =>
  s.mode === "hyper"
    ? networksLevel(s.metaList, s.allNodes, s.hyperMeasure).map((x) => x.m)
    : [...s.metaList].sort((a, b) => (b.located ?? 0) - (a.located ?? 0));

export function siblingSet(slot: RailCardKind, s: SiblingState): SiblingSet | null {
  switch (slot) {
    case "context": {
      // GEOGRAPHY, STANDING ON A NODE (2026-10-18): the card is the committed node's network, so
      // its siblings are THAT MACHINE's other networks — a hybrid validating the DAG and running a
      // metagraph is two rows at one IP — each step the same node select the row's click runs
      // (place and provider re-committed, the filter untouched). One network is no set.
      if (s.mode === "geo" && s.filter === "all" && s.inspect && !s.railNet) {
        const ip = machineIp(s.inspect);
        const cur = pickNetId(s.inspect);
        if (!ip || !cur) return null;
        const seen = new Set<string>();
        const rows = s.allNodes.filter((r) => {
          const n = pickNetId(r.pick);
          if (!n || machineIp(r.pick) !== ip || seen.has(n)) return false;
          seen.add(n);
          return true;
        });
        if (rows.length < 2) return null;
        const items = rows.map((r) => ({
          key: pickNetId(r.pick)!,
          label: s.metaList.find((m) => m.id === pickNetId(r.pick))?.name ?? pickNetId(r.pick)!,
          actions: nodeSelectActions(r.pick, { mode: "geo", currentFilter: s.filter }),
        }));
        return finish(slot, items, rows.findIndex((r) => pickNetId(r.pick) === cur), "This node's networks");
      }
      // The card's subject: the app filter — or, in the ledger, the network the chamber resolves
      // against (the tick-local commit wins inside its tick).
      const net = netOf(s);
      if (net === "all") return null;
      // UNDER A LEDGER TICK the metagraph card is the tick's CHILD, so it steps the tick's own
      // networks (`tickNets` — the explorer's own list, the set the tick's ghost opens the first of),
      // never the catalog;
      // and a pinned tick stays pinned, since a filter commit in the ledger otherwise re-enters
      // live (the executor's rule) and a swipe would move the PARENT. Live stays live.
      // ⚠️ The DAG's own card has NO siblings here, deliberately: the base ledger is what the
      // tick IS, not one of the networks that anchored into it, so it is never in that set and
      // stepping from it to a metagraph would change the parent's meaning, not its child.
      if (s.mode === "ledger") {
        const nets = s.tickNets;
        if (!nets?.length) return null;
        // ⚠️ A STEP IS ALWAYS THE TICK-LOCAL COMMIT (2026-10-02, twice the same day): first for a
        // card opened from the tick, then for one standing on the top bar's filter too — "a filter
        // should not be changed from the explorer", and a pager is the same kind of gesture. The
        // step pins the tick and commits the neighbour INSIDE it; the filter is the reader's lens
        // and stays what they set.
        const items = nets.map((m) => ({ key: m.id, label: m.name, actions: tickNetSelectActions(m.id, s.snap!, { metaSnap: s.metaSnap, block: s.block ?? null }) }));
        return finish(slot, items, nets.findIndex((m) => m.id === net), `Global ${s.snap!.data.ordinal.toLocaleString()}`);
      }
      // A FILTER HOLDS THE CARD (`domain/viewNetwork.heldOut`): only the top bar leaves it. So what
      // reaches here is a browse from All, in a view that browses, and a swipe leaves the filter
      // alone. History has no browse, so a card on a plane focus has no pager: its network order
      // is the stack's roster, which only React holds.
      if (s.filter !== "all") return null;
      const nets = stepNetworks(s);
      const items = nets.map((m) => ({ key: m.id, label: m.name, actions: railNetActions(m.id, s.filter) }));
      return finish(slot, items, nets.findIndex((m) => m.id === net), "Networks");
    }

    case "country": {
      if (!s.country) return null;
      const cs = countriesOf(s);
      const items = cs.map((c) => countryItem(c, s, c.cc !== s.country));
      return finish(slot, items, cs.findIndex((c) => c.cc === s.country), networkLabel(s));
    }

    case "cohort": {
      if (!s.cohort) return null;
      const cc = s.cohort.cc;
      const groups = cohortsIn(s, cc);
      const index = groups.findIndex((g) => sameCohort(s.cohort, { cc, city: g.city, isp: g.isp }));
      const items = groups.map((g, i) => cohortItem(cc, g, s, i !== index));
      const parent = s.countries.find((c) => c.cc === cc)?.country ?? cc;
      return finish(slot, items, index, parent);
    }

    case "composition": {
      if (!s.composition) return null;
      const groups = compositionGroups(s.selNodes);
      const items = groups.map((g) => compositionItem(g, s));
      return finish(slot, items, groups.findIndex((g) => g.key === s.composition!.key), networkLabel(s));
    }

    case "node": {
      const curKey = hoverKeyOf(s.inspect);
      if (!curKey) return null;

      // Scope = the FINEST committed parent (cohort > country > composition > network) — the
      // same containment the ancestry rules commit, so the pager steps inside the lit group.
      let rows: NodeRow[];
      let parent: string;
      let groupOf: ((r: NodeRow) => CompositionSel | null) | null = null;
      if (s.cohort) {
        const c = s.cohort;
        rows = machinesOf(cohortsIn(s, c.cc).find((g) => sameCohort(c, { cc: c.cc, city: g.city, isp: g.isp }))?.rows ?? []);
        parent = cohortLabel(c);
      } else if (s.country) {
        rows = machinesOf(countryNodes(s.country, s.countries, byCountryOf(s)));
        parent = s.countries.find((c) => c.cc === s.country)?.country ?? s.country;
      } else if (s.mode === "hyper") {
        // Hyper steps the explorer's own sequence — composition groups in size order, each row
        // carrying ITS group as ancestry (exactly what a click on that explorer row commits).
        const groups = compositionGroups(s.selNodes);
        const scoped = s.composition ? groups.filter((g) => g.key === s.composition!.key) : groups;
        rows = scoped.flatMap((g) => g.rows);
        const byKey = new Map(scoped.flatMap((g) => g.rows.map((r) => [r, g.key] as const)));
        groupOf = (r) => ({ netId: netOf(s), key: byKey.get(r)! });
        parent = s.composition
          ? (scoped[0]?.label ?? networkLabel(s))
          : networkLabel(s);
      } else {
        // (The Snapshots view paged a snapshot's SIGNERS here until 2026-11-08, when its node card
        // and rung left; the signer level is the explorer's reading now.)
        // A network-wide node list has no explorer level; today's order is kept.
        rows = machinesOf([...s.selNodes].sort(nodeOrder));
        parent = networkLabel(s);
      }

      const items = rows.map((r) => nodeItem(r, s, groupOf ? groupOf(r) : undefined));
      return finish(slot, items, items.findIndex((it) => it.key === curKey), parent);
    }

    // THE TWO BLOCK CARDS PAGE THEIR GLOBAL SNAPSHOT (user, 2026-11-09: "Global snapshot 7274965 has 3
    // blocks, but the 'transaction block' card has no swipe left/right. Check the block cards (tx,
    // data) and ensure they have the range to swipe of >1 blocks in its parent global snapshot"). The
    // Block card had no set at all, and the Data block card's stopped at its own metagraph snapshot.
    // A step to a block of another snapshot in the tick commits that snapshot with it — the click's
    // own builder, so the rungs above stay true.
    case "block": {
      const cur = s.block;
      if (!cur || !s.snap || s.snap.data.ordinal !== cur.anchorOrd) return null;
      const items = (s.tickBlocks ?? []).map((b) => ({
        key: `${b.sel.chain}:${b.sel.hash}`,
        label: `${tickerOf(b.sel.chain)} ${shortBlockHash(b.sel.hash)}`,
        actions: blockSelectActions(b.sel, s.snap!, { ...tickContextOf({ following: s.following, snap: s.snap, metaSnap: s.metaSnap, tickNet: s.tickNet, block: s.block }) }, b.snap),
      }));
      return finish(slot, items, items.findIndex((it) => it.key === `${cur.chain}:${cur.hash}`), `Global ${cur.anchorOrd.toLocaleString()}`);
    }
    case "dataBlock": {
      const cur = s.dataBlock;
      if (!cur) return null;
      const items = tickDataBlocksOf(s);
      const at = items.findIndex((it) => it.key === `${cur.snap.metaId}:${cur.snap.ordinal}:${cur.index}`);
      return finish(slot, items, at, `Global ${cur.snap.globalOrdinal.toLocaleString()}`);
    }
    case "metaSnap": {
      const cur = s.metaSnap;
      if (!cur) return null;
      // The step re-pins the same global, so the resolver needs the pinned global pick — and it
      // must BE that tick (whenever a metaSnap is committed the executor pinned its global, so a
      // mismatch is stale state, not a case to paper over).
      if (!s.snap || s.snap.data.ordinal !== cur.globalOrdinal) return null;
      // The parent scope here is the PAIR — this metagraph × this tick (user, 2026-08-09) — so the
      // set is the SUBJECT'S OWN channel rows, not every network's. A cross-network step would move
      // a COARSER rung (metaSnapSelectActions filter-firsts), i.e. a swipe would silently
      // re-commit the network. The explorer still browses every contributor under a tick, because
      // there the network is a deliberate click of its own with its own chamber hover preview;
      // the pager stays inside the committed story.
      //
      // ⚠️ OLDEST → NEWEST, so `›` MEANS FORWARD IN TIME (user, 2026-09-01: "forward swipe goes to
      // the parent, which is earlier on the timeline of the chain — that's inverse logic"). It was
      // ordinal-DESC, mirroring the explorer's leaves, and that put the two snapshot pagers in this
      // same rail on OPPOSITE headings: the global one steps the window oldest→newest so `›` walks
      // the way the bars do, while this one walked backwards down the chain. `lastSnapshotHash`
      // makes the direction concrete rather than a matter of taste — these rows are consecutive
      // links (verified live: within one tick each snapshot's parent IS the previous one's hash),
      // so `‹` now follows the parent links back and `›` follows them forward.
      //
      // The explorer's LIST keeps its newest-first order, which is right for a list and not in
      // conflict: a log reads back from now, a stepper advances.
      // Under the UNLISTED network the parent is "unlisted × this tick", which can hold several
      // addresses — so the set is the unlisted level's every row.
      // THE ONE LIST, REVERSED: the explorer lists newest first, the pager steps OLDEST → NEWEST so
      // `›` means forward in time — a declared projection, not a second order (2026-10-07).
      // UNDER THE DAG FILTER the set is the whole tick's (`tickWideRows`): every network's rows,
      // each network oldest → newest, and the item names its network since the set crosses them.
      if (s.filter === DAG_CORE) {
        const wide = (s.tickNets ?? []).flatMap((tn) => tickWideRows({ ...s, tickNets: [{ ...tn, snaps: [...tn.snaps].reverse() }] }));
        const items = wide.map(({ r, who }, i) => ({
          key: `${r.metaId}:${r.ordinal}:${i}`,
          label: `${who} ${ordinalLabel(r)}`,
          actions: metaSnapSelectActions(metaSnapSelOf(r, cur.globalOrdinal), s.snap!, { metaSnap: cur, following: s.following, block: s.block ?? null }),
        }));
        const index = wide.findIndex(({ r }) => r.metaId === cur.metaId && r.ordinal === cur.ordinal);
        return finish(slot, items, index, `Global ${cur.globalOrdinal.toLocaleString()}`);
      }
      const tn = s.tickNets?.find((x) => x.id === keyOf(s, cur.metaId));
      if (!tn) return null;
      const rows = [...tn.snaps].reverse();
      const meta = s.metaList.find((m) => m.id === cur.metaId);
      const who = meta?.symbol || meta?.name || `${cur.metaId.slice(0, 6)}…`;
      const items = rows.map((r, i) => ({
        // ordinal 0 marks an undecodable payload — several can share it, so the position
        // disambiguates the React key without inventing an identity.
        key: `${r.metaId}:${r.ordinal}:${i}`,
        // The group names the metagraph, so an item is its ordinal alone — bare, like every
        // other rendered ordinal — and an undecodable payload says so rather than claiming 0
        // (the route's contract).
        label: ordinalLabel(r),
        actions: metaSnapSelectActions(metaSnapSelOf(r, cur.globalOrdinal), s.snap!, { metaSnap: cur, following: s.following, block: s.block ?? null }),
      }));
      const index = rows.findIndex((r) => r.metaId === cur.metaId && r.ordinal === cur.ordinal);
      return finish(slot, items, index, `${who} in global ${cur.globalOrdinal.toLocaleString()}`);
    }

    // The GLOBAL snapshot — the one OPEN set: time, stepped one tick at a time. The window is the
    // LiveStrip's own buffer in the strip's own order (oldest→newest), so `›` walks the same way
    // the bars do and the two controls can't disagree about direction. Every step runs the SAME
    // snapshotSelectActions a bar click runs, including its two rules: reaching the live tip
    // RE-FOLLOWS the heartbeat, and stepping onto a tick the committed network never anchored into
    // releases the filter (a filter is a story). While following there is no pin, which is exactly
    // what `pinnedOrdinal: null` says — so stepping back from the live front pins the tick before it.
    case "snap": {
      const cur = s.snap;
      if (!cur) return null;
      // A locked tick is not a step (`ledgerStory.tickLocked`), unless it is the one on screen.
      const ticks = s.ticks.filter((t) => !t.locked || t.data.ordinal === cur.data.ordinal);
      const items = ticks.map((t) => ({
        key: String(t.data.ordinal),
        label: t.data.ordinal.toLocaleString(),
        actions: snapshotSelectActions(
          globalPick(t.data),
          t.isLiveTip,
          tickContextOf(s),
        ),
      }));
      // A pin that has aged out of the retained window can't be located, so it gets no pager
      // rather than a plank whose "adjacent" tick would be a guess (finish's index rule).
      return finish(slot, items, ticks.findIndex((t) => t.data.ordinal === cur.data.ordinal), "Snapshot stream", true);
    }

    // THE SAME SPAN, PAGED THROUGH TIME (user, 2026-10-23: "keep the range and just select the
    // next/previous window … Sept–Oct (30 days)"): ‹ is the span of this length ending where
    // this one begins, › the one starting where it ends, and the step that reaches the present
    // is the live window again (`spanStep`, src/data/trendWindow.ts, has the three rules). An
    // OPEN set, like the global snapshot's: the chain back has no end to count, so no n / N.
    // The All window has no span, so no plank. (From 2026-10-18 until then the card stepped the
    // six window pills instead — "change the range itself", which the user did not want.)
    case "range": {
      const span = spanOf(s);
      if (!span) return null;
      const now = Date.now();
      const item = (st: SpanStep): SiblingStep =>
        st.kind === "live"
          ? { key: "live", label: spanPhrase(s.trendWindow, null), actions: [], setting: { trendRange: null } }
          : { key: `${st.range.fromMs}-${st.range.toMs}`, label: spanPhrase(s.trendWindow, st.range), actions: [], setting: { trendRange: st.range } };
      const cur = item(s.trendRange ? { kind: "range", range: s.trendRange } : { kind: "live" });
      const prev = spanStep(span, -1, s.trendWindow, now);
      const next = spanStep(span, 1, s.trendWindow, now);
      const items = [...(prev ? [item(prev)] : []), cur, ...(next ? [item(next)] : [])];
      return finish(slot, items, prev ? 1 : 0, "earlier and later spans", true);
    }

    // THE MOMENTS OF THE RANGE (user, 2026-10-07): under a brushed range the Moment card steps its
    // buckets, oldest → newest. No range, or a cursor outside it, is no set — the Moment then has
    // no committed parent to step within.
    case "instant": {
      // …and the window's span when no range is brushed (2026-10-18), the same span the step
      // above opens the first bucket of.
      const span = spanOf(s);
      if (!span || s.trendCursorMs == null) return null;
      const { buckets, stepMs } = rangeBuckets(span);
      const cur = s.trendCursorMs;
      return finish(slot, momentItems(buckets, stepMs), buckets.findIndex((b) => cur >= b && cur < b + stepMs), s.trendRange ? "Range" : "Window");
    }

    // THE PLANT'S TWO RUNGS (2026-12-02): the bracket card steps the brackets in plant order, the part
    // card the parts of its own bracket — a step to another bracket drops the part, the table's rule.
    case "bracket": {
      const cur = s.plantBracket;
      // The holders, the explorer's own list: the deck stands in its own slot above and the
      // transfers' bus is no holder, so neither is stepped (and the bus's card carries no pager).
      if (!cur || !PLANT_BRACKETS.includes(cur)) return null;
      return finish(slot, PLANT_BRACKETS.map((b) => plantItem(b, s)), PLANT_BRACKETS.indexOf(cur), plantName("deck"));
    }
    case "part": {
      const cur = s.plantPart;
      if (!cur || !s.plantBracket) return null;
      const parts = plantPartsOf(s);
      return finish(slot, parts.map((p) => plantItem(p, s)), parts.indexOf(cur), plantName(s.plantBracket));
    }

    // About and the tool card never focus, so they never page.
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------

/** The plank's DOWN step where nothing finer is committed: the FIRST child of the boxed rung,
 *  in the explorer's own order (user, 2026-09-11 — "I do like to be able to open a finer rung,
 *  can just pick the 1st one"). Pure like siblingSet, and every step's actions come from the
 *  pickActions builders, so the button and the equivalent explorer click can't drift (rule 2).
 *  Null where a rung has no first child to open — no children in the data, or no child
 *  vocabulary at all (a node, a metagraph snapshot, the ledger's network — whose finer
 *  subjects belong to the tick axis) — and the plank DIMS the ∨ (the inactive-at-the-edge
 *  rule; only a card with no ladder step in EITHER direction shows no pair at all — see
 *  RailPager). A finer COMMITTED rung never reaches here: the caller steps the pile instead. */
/** ONE child step: the first candidate at the slot directly BELOW this one in the view's lane.
 *
 *  ⚠️ EACH ENTRY DECLARES WHERE IT GOES (`to`), and `railLadderBoundary.test.ts` checks that it is
 *  the next slot in `DISPLAY_LANE` for that view. That is the whole point of writing this as a
 *  table: "a ∨ commits a finer subject, never a coarser one" has been the rule all along, and it
 *  has been enforced by comments and by whoever remembered it — the ledger's tick used to reach two
 *  levels down and drag the filter with it, which is that rule broken twice over. Declared, a step
 *  that skips a rung or reaches back up fails a test.
 *
 *  The step FUNCTIONS stay small and named, and they keep using this file's shared item builders,
 *  so a rung's sibling set and its parent's child step still commit the same subject through the
 *  same pickActions builder. */
/** A rung's CHILDREN in the explorer's own order — the first `n` of them. The pager's old ∨ took the
 *  first, and so does the NEXT GHOST card that replaced it (user, 2026-10-07 — a click on it opens
 *  the first child, as ∨ did; the 2026-10-04 quick-pick list is retired). */
interface ChildEntry { to: RailCardKind; steps: (s: SiblingState, n: number) => SiblingStep[] }

/** The moments of a range as steps: each one moves the cursor into that bucket (one builder for
 *  the Moment's pager and the Range's next ghost). */
function momentItems(buckets: readonly number[], stepMs: number): SiblingStep[] {
  return buckets.map((b) => ({ key: String(b), label: stampInstant(b, stepMs), actions: [{ kind: "trendCursor", ms: b }] }));
}

/** THE SPAN THE RANGE CARD STANDS ON: the brushed range, else the window's own span (user,
 *  2026-10-18: "with a range the Moment card does not open the first entry" — the card said
 *  "last 30 days" and its next ghost had no step, because the step read only a brushed range).
 *  Null for the All window, which has no trailing span to bucket. */
function spanOf(s: SiblingState): { fromMs: number; toMs: number } | null {
  return s.trendRange ?? windowSpan(s.trendWindow, null, Date.now());
}

/** trend: the span's first moment. */
const momentOfRangeChildren = (s: SiblingState, n: number): SiblingStep[] => {
  const span = spanOf(s);
  if (!span) return [];
  const { buckets, stepMs } = rangeBuckets(span);
  return momentItems(buckets.slice(0, n), stepMs);
};

// geo: the explorer's own first rows, in the picked figure's order. Like every child-of-the-dossier step
// it states its own precondition — the dossier only exists under a committed network, so at "all"
// there is no card to open anything FROM (the same shape `cohortChildren` asserts with `s.country`).
const countryChildren = (s: SiblingState, n: number): SiblingStep[] => {
  if (netOf(s) === "all") return [];
  return countriesOf(s).slice(0, n).map((c) => countryItem(c, s));
};
// geo: the committed country's cohorts.
const cohortChildren = (s: SiblingState, n: number): SiblingStep[] => {
  if (!s.country) return [];
  const cc = s.country;
  return cohortsIn(s, cc).slice(0, n).map((g) => cohortItem(cc, g, s));
};
// geo: the committed cohort's machines.
const nodeOfCohortChildren = (s: SiblingState, n: number): SiblingStep[] => {
  const c = s.cohort;
  if (!c) return [];
  const g = cohortsIn(s, c.cc).find((x) => sameCohort(c, { cc: c.cc, city: x.city, isp: x.isp }));
  return g ? machinesOf(g.rows).slice(0, n).map((r) => nodeItem(r, s)) : [];
};
// hyper: the explorer leads with the composition groups, size-desc (same dossier precondition).
const compositionChildren = (s: SiblingState, n: number): SiblingStep[] => {
  if (netOf(s) === "all") return [];
  return compositionGroups(s.selNodes).slice(0, n).map((g) => compositionItem(g, s));
};
// hyper: the committed group's own row order — the same sequence the node pager steps.
const nodeOfCompositionChildren = (s: SiblingState, n: number): SiblingStep[] => {
  if (!s.composition) return [];
  const g = compositionGroups(s.selNodes).find((x) => x.key === s.composition!.key);
  return g ? machinesOf(g.rows).slice(0, n).map((r) => nodeItem(r, s, { netId: netOf(s), key: g.key })) : [];
};
/** ledger: the networks that anchored into this tick, in the explorer's own order (`tickNets` —
 *  busiest first, the unlisted set last). Opening the Metagraph card under a tick commits that network INSIDE the tick
 *  (`tickNetSelectActions`), never the app filter (user, 2026-10-02 — reversing 2026-09-15's "the
 *  filter IS the step": a card's pager re-scoped the whole app, and it dropped the pin on the way
 *  because a filter commit in the ledger re-enters live). An UNLISTED channel names no network,
 *  so there is nothing to commit. */
const anchoringNetworkChildren = (s: SiblingState, n: number): SiblingStep[] => {
  if (!s.snap) return [];
  // A network already stands under the tick — unless it is the FILTER's and this tick holds nothing
  // of it, where its card has stood down (`ledgerCardNetwork`) and the step goes into the tick's
  // own networks instead of going dead.
  const stoodDown = s.tickNet == null && s.ticks.find((t) => t.data.ordinal === s.snap!.data.ordinal)?.inStory === false;
  if (netOf(s) !== "all" && !stoodDown) return [];
  const snap = s.snap;
  return (s.tickNets ?? []).slice(0, n).map((meta) => ({
    key: meta.id,
    label: meta.name,
    actions: tickNetSelectActions(meta.id, snap, { metaSnap: s.metaSnap, block: s.block ?? null }),
  }));
};
/** ledger: THE TICK'S CHILD IS ITS METAGRAPH SNAPSHOT (user, 2026-11-20: "we're looking at
 *  blocks/snapshots as the main subjects, so metagraph is additional information and should not be
 *  at the top levels of the rung" — the Metagraph card left the slot between the two snapshots for
 *  the lane's foot). The network the tick resolves against (`ledgerNetwork`: the one committed
 *  inside the tick, else the filter) opens its OWN newest snapshot here — never another network's
 *  row, so a lens is never stepped out of (review find, 2026-09-11). Under All, the DAG, or a filter
 *  this tick holds nothing of (its card stood down — `ledgerCardNetwork`), the tick opens whole:
 *  its first row as the explorer lists it. The builder commits the snapshot's network inside the
 *  tick with it (`tickNetOf`), so the Metagraph card fills at the lane's foot — never the filter. */
const metaSnapOfTickChildren = (s: SiblingState, n: number): SiblingStep[] => {
  if (!s.snap) return [];
  const snap = s.snap;
  const stoodDown = s.tickNet == null && s.ticks.find((t) => t.data.ordinal === snap.data.ordinal)?.inStory === false;
  const net = stoodDown ? "all" : netOf(s);
  // The DAG core's card, and a tick with no network resolved, open the tick's first snapshot,
  // whichever network's (`tickWideRows`).
  if (net === "all" || net === DAG_CORE) {
    return tickWideRows(s).slice(0, n).map(({ r, who }) => ({
      key: `${r.metaId}:${r.ordinal}`,
      label: `${who} ${ordinalLabel(r)}`,
      actions: metaSnapSelectActions(metaSnapSelOf(r, snap.data.ordinal), snap, { metaSnap: s.metaSnap, block: s.block ?? null }),
    }));
  }
  // The explorer's own list for this network in this tick, NEWEST first — the ghost opens its top
  // row. By network KEY: the unlisted set's snapshots carry their own raw addresses.
  const tn = s.tickNets?.find((x) => x.id === net);
  if (!tn) return [];
  return tn.snaps.slice(0, n).map((r) => ({
    key: `${r.metaId}:${r.ordinal}`,
    label: ordinalLabel(r),
    actions: metaSnapSelectActions(metaSnapSelOf(r, snap.data.ordinal), snap, { metaSnap: s.metaSnap, block: s.block ?? null }),
  }));
};


export const CHILD_OF: Partial<Record<Mode, Partial<Record<RailCardKind, ChildEntry>>>> = {
  geo: {
    context: { to: "country", steps: countryChildren },
    country: { to: "cohort", steps: cohortChildren },
    cohort: { to: "node", steps: nodeOfCohortChildren },
  },
  hyper: {
    context: { to: "composition", steps: compositionChildren },
    composition: { to: "node", steps: nodeOfCompositionChildren },
  },
  ledger: {
    snap: { to: "metaSnap", steps: metaSnapOfTickChildren },
    // The metagraph snapshot is the ledger's last rung: its signers are the explorer's reading and the
    // card's fact, no card of their own (2026-11-08); the block and the data block have steps of their
    // own, and so does the Metagraph card at the lane's foot (`contextStep`, 2026-11-20).
  },
  // THE SUPPLY VIEW (2026-12-02): the Input and output card always stands, so the ghost under it
  // opens the first group of holders in plant order; a group's opens its first part (a group that is
  // one container, Locked and the bus hold none, so no step).
  supply: {
    deck: { to: "bracket", steps: (s, n) => PLANT_BRACKETS.slice(0, n).map((b) => plantItem(b, s)) },
    bracket: { to: "part", steps: (s, n) => plantPartsOf(s).slice(0, n).map((p) => plantItem(p, s)) },
  },
  trend: {
    range: { to: "instant", steps: momentOfRangeChildren },
    // The Data submitters card reads the Range's own span and always stands under it (2026-11-27),
    // so the lane's subject run ends on it: its step is the Range's — the span's first moment.
    submitters: { to: "instant", steps: momentOfRangeChildren },
  },
};

/** A VIEW'S OWN FIRST STEP (user, 2026-10-31): with nothing chosen there is no parent card to step
 *  from, so a view can name the slot its first ghost opens and the set it opens the first of. */
const rootNetworks: ChildEntry = {
  to: "context",
  steps: (s, n) => stepNetworks(s).slice(0, n).map((m) => ({ key: m.id, label: m.name, actions: railNetActions(m.id, s.filter) })),
};
export const rootOf = (mode: Mode): ChildEntry | null => (VIEW_POLICIES[mode].railBrowses ? rootNetworks : null);

/** Nothing while a drill is held: a network change clears a country and a provider, and in
 *  Hypergraph it would drop the node. The ghost then only opens its hint. */
/** THE BLOCK GHOST'S STEP (the Transaction blocks register, 2026-11-07): the shown tick's first
 *  block, through the block click's own builder — the block last so its card is the box, a token
 *  block's snapshot with it. A block is a sibling subject of the tick, not a child of the snapshot
 *  (`railLadderBoundary`'s `PASSES_OVER`), so it is not `CHILD_OF`'s step but its own, and the ghost
 *  stays where the lane puts it — above the node. Null with no tick, or no block in it. */
export function blockStep(s: SiblingState): SiblingStep | null {
  if (!s.snap) return null;
  // Only a block IN PLACE under what the rail shows (`blockInPlace`, 2026-11-08): under the Global
  // alone the tick's first block; under a Metagraph card that network's; under a Metagraph snapshot
  // card that snapshot's own — a DAG block is never offered under a metagraph snapshot.
  const ord = s.snap.data.ordinal;
  const first = s.tickBlocks?.find((b) => blockInPlace(b.sel, { globalOrdinal: ord, metaSnap: s.metaSnap, tickNet: s.tickNet })) ?? null;
  if (!first) return null;
  return {
    key: `${first.sel.chain}:${first.sel.hash}`,
    label: `${tickerOf(first.sel.chain)} ${shortBlockHash(first.sel.hash)}`,
    actions: blockSelectActions(first.sel, s.snap, { ...tickContextOf({ following: s.following, snap: s.snap, metaSnap: s.metaSnap, tickNet: s.tickNet, block: s.block }) }, first.snap),
  };
}

/** THE METAGRAPH GHOST'S STEP IN THE LEDGER (2026-11-20): the card stands at the lane's foot — the
 *  network is a reading ABOUT the subject chain above it, not a rung of it — so its ghost is a step of
 *  its own, like the block's, never `CHILD_OF`'s. It opens the network of the subject on screen: the
 *  metagraph snapshot's (the live follow seats one without its network), else a token block's chain;
 *  with the tick alone, the tick's first network (`anchoringNetworkChildren`, the explorer's order).
 *  A DAG block is the global's own and has no network between (`blockInPlace`), and opening one would
 *  release it, so there is no step. Null with no tick, or a network already standing. */
export function contextStep(s: SiblingState): SiblingStep | null {
  if (!s.snap) return null;
  const ord = s.snap.data.ordinal;
  const ms = s.metaSnap && s.metaSnap.globalOrdinal === ord ? s.metaSnap : null;
  const block = s.block && s.block.anchorOrd === ord ? s.block : null;
  if (!ms && block?.chain === DAG_CORE) return null;
  const own = ms ? keyOf(s, ms.metaId) : block ? keyOf(s, block.chain) : null;
  const nets = anchoringNetworkChildren(s, Number.POSITIVE_INFINITY);
  return (own ? nets.find((x) => x.key === own) : nets[0]) ?? null;
}

/** THE COMMITTED METAGRAPH SNAPSHOT'S DATA BLOCKS, as its exact row summarises them (the Data block
 *  card's set): one step per block, in the snapshot's order. Empty with no snapshot, no read, or none. */
function dataBlocksOf(s: SiblingState): SiblingStep[] {
  const ms = s.metaSnap;
  if (!ms || !s.snap || s.snap.data.ordinal !== ms.globalOrdinal) return [];
  const row = s.exactRows?.find((r) => r.metaId === ms.metaId && r.ordinal === ms.ordinal);
  const rows = row?.dataBlockRows ?? [];
  return rows.map((_b, i) => ({
    key: `${ms.metaId}:${ms.ordinal}:${i}`,
    label: `${i + 1} of ${rows.length}`,
    actions: dataBlockSelectActions({ snap: ms, index: i }, s.snap!, { dataBlock: s.dataBlock ?? null, metaSnap: s.metaSnap, following: s.following, block: s.block ?? null }),
  }));
}

/** EVERY DATA BLOCK IN THE SHOWN GLOBAL SNAPSHOT (the Data block card's set, 2026-11-09): each
 *  data-carrying snapshot of the tick in turn, oldest first, and its blocks in order — under a
 *  network filter, that network's alone (a filter holds the view). Empty with no tick or no read. */
function tickDataBlocksOf(s: SiblingState): SiblingStep[] {
  const snap = s.snap;
  if (!snap) return [];
  const g = snap.data.ordinal;
  const net = s.filter === "all" || s.filter === DAG_CORE ? null : keyOf(s, s.filter);
  const rows = (s.exactRows ?? [])
    .filter((r) => (r.dataBlockRows?.length ?? 0) > 0 && (net == null || keyOf(s, r.metaId) === net))
    .sort((a, b) => (a.metaId === b.metaId ? a.ordinal - b.ordinal : a.metaId < b.metaId ? -1 : 1));
  return rows.flatMap((r) => {
    const polled = s.tickNets?.flatMap((tn) => tn.snaps).find((x) => x.metaId === r.metaId && x.ordinal === r.ordinal);
    const ms: MetaSnapSel = { metaId: r.metaId, ordinal: r.ordinal, hash: polled?.hash ?? "", globalOrdinal: g, ts: polled?.ts ?? snap.data.timestamp };
    return r.dataBlockRows!.map((b, i) => ({
      key: `${r.metaId}:${r.ordinal}:${i}`,
      label: `${tickerOf(r.metaId)} ${shortBlockHash(b.digest)}`,
      actions: dataBlockSelectActions({ snap: ms, index: i }, snap, { dataBlock: s.dataBlock ?? null, metaSnap: s.metaSnap, following: s.following, block: s.block ?? null }),
    }));
  });
}

/** THE DATA BLOCK GHOST'S STEP (the Data blocks register, 2026-11-07): the committed metagraph
 *  snapshot's first data block; null with no snapshot pinned, or none carried. */
export function dataBlockStep(s: SiblingState): SiblingStep | null {
  return s.following ? null : (dataBlocksOf(s)[0] ?? null);
}

export function rootStep(s: SiblingState): SiblingStep | null {
  if (s.inspect || s.country || s.cohort || s.filter !== "all") return null;
  return rootOf(s.mode)?.steps(s, 1)[0] ?? null;
}

/** The rung's first child, or null when there is nothing finer to open.
 *  A node and a metagraph snapshot are leaves; About and the tool card never focus. */
export function childStep(slot: RailCardKind, s: SiblingState): SiblingStep | null {
  return CHILD_OF[s.mode]?.[slot]?.steps(s, 1)[0] ?? null;
}

/** Which of a sibling set's position marks the pager draws (user, 2026-10-04 — every card's pager
 *  draws its position; none writes "n of N"). A set of at most `max` draws them all. A longer one
 *  draws a `max`-wide window that keeps `index` in view — centred where it can be, clamped at
 *  either end — and an end of the window with more marks beyond it is drawn small (`fadeStart` /
 *  `fadeEnd`), which is how the strip says "this continues" without a number. The window's width
 *  never changes, so stepping through a long set never re-composes the plank. */
export function positionMarks(
  index: number,
  n: number,
  max: number,
): { start: number; end: number; fadeStart: boolean; fadeEnd: boolean } {
  if (n <= max) return { start: 0, end: n, fadeStart: false, fadeEnd: false };
  const start = Math.min(Math.max(0, index - Math.floor(max / 2)), n - max);
  const end = start + max;
  return { start, end, fadeStart: start > 0, fadeEnd: end < n };
}
