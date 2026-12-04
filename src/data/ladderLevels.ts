// ONE LIST PER LADDER LEVEL (user, 2026-10-07 — `docs/superpowers/specs/2026-10-07-one-list-per-level-design.md`).
// Each function answers one level's question: which subjects it holds, in which order. The
// explorer lists that list, the rail's next ghost opens its first item, and the card's ‹ › pager
// steps through it — so the three can never disagree about what is under a card. They did: the
// rail kept its own copies, and four had drifted (countries by node count while the explorer
// sorted by the picked figure, …).
//
// Pure: plain values in, plain subjects out — no React, no store, no singleton reads. A level's
// ROW (glyph, bar, click) is the explorer's business; a level's STEP (label, actions) is the
// rail's. Only membership and order live here.
import { buildChannelLog, type AnchorLogRow } from "./anchorLog";
import type { MetaSnapRecord } from "./api";
import { countryMeasure, networkOfRow, type GeoMeasure } from "./geoMeasure";
import { hoverKeyOf } from "./hoverSubject";
import { networkMeasure, type HyperMeasure } from "./hyperMeasure";
import { metagraphById } from "./network";
import { providerKey } from "./providerKey";
import type { CountryStat, GlobalSnapshot, MetaInfo, NodeRow } from "./types";
import { UNLISTED_HUE, UNLISTED_ID, UNLISTED_LABEL } from "./unlisted";
import { identityHudCss } from "@/src/palette/identity";
import { METAGRAPHS } from "@/src/engine/config";
import { carriesData } from "@/src/engine/domain/dataMark";
import type { RegisterSubjects } from "./ledgerMeasure";
import { cardPartsOf, type BracketId, type PartId } from "@/src/engine/domain/plantLayout";

// ── Geography ───────────────────────────────────────────────────────────────────────────────

/** A node list's order: city (label fallback), then id. */
export const nodeOrder = (a: NodeRow, b: NodeRow): number =>
  (a.city || a.label).localeCompare(b.city || b.label, undefined, { sensitivity: "base" }) || (a.id || "").localeCompare(b.id || "");

/** The selection's nodes by country NAME — the key both the leaderboard and the node list derive
 *  from `geo.country` (`cc` can be absent, the name can't) — each country's rows in node-list order. */
export function nodesByCountry(selNodes: readonly NodeRow[]): Map<string, NodeRow[]> {
  const m = new Map<string, NodeRow[]>();
  for (const r of selNodes) {
    const key = r.country || "Unknown";
    (m.get(key) ?? m.set(key, []).get(key)!).push(r);
  }
  for (const rows of m.values()) rows.sort(nodeOrder);
  return m;
}

/** THE COUNTRIES under the network, by the picked figure, node count then code breaking a tie —
 *  a TOTAL order, so the explorer and the rail agree whatever order their inputs arrive in. */
export function countriesLevel(
  countries: readonly CountryStat[],
  byCountry: ReadonlyMap<string, readonly NodeRow[]>,
  measure: GeoMeasure,
): { c: CountryStat; v: number }[] {
  return countries
    .map((c) => ({ c, v: countryMeasure(measure, c.count, byCountry.get(c.country) ?? []) }))
    .sort((a, b) => b.v - a.v || b.c.count - a.c.count || a.c.cc.localeCompare(b.c.cc));
}

/** One country's nodes, joined by NAME through the leaderboard (a node can carry a country and no code). */
export function countryNodes(cc: string, countries: readonly CountryStat[], byCountry: ReadonlyMap<string, readonly NodeRow[]>): NodeRow[] {
  const name = countries.find((c) => c.cc === cc)?.country;
  return name ? [...(byCountry.get(name) ?? [])] : [];
}

/** A country's city × provider group. */
export interface Cohort {
  key: string;
  city: string | null;
  isp: string | null;
  rows: NodeRow[];
}

/** THE PROVIDERS in a country: city × provider, most nodes first, then city (unlocated last).
 *  `|| null` on both fields — `sameCohort`'s strict === needs an unresolved value to be null. */
export function cohortsLevel(rows: readonly NodeRow[]): Cohort[] {
  const by = new Map<string, Cohort>();
  for (const r of rows) {
    const geo = "geo" in r.pick ? r.pick.geo : undefined;
    const city = r.city || null;
    const isp = geo?.isp || null;
    const key = `${city ?? ""}|${isp ?? ""}`;
    (by.get(key) ?? by.set(key, { key, city, isp, rows: [] }).get(key)!).rows.push(r);
  }
  return [...by.values()].sort((a, b) => b.rows.length - a.rows.length || (a.city ?? "￿").localeCompare(b.city ?? "￿"));
}

/** THE LIVE GROUP OF A PROVIDER'S NODES an AI card row opens: the place the note named while it
 *  still has nodes, else the provider's biggest. Keyed by the stored provider keys, since a row
 *  comes from the store; the rows are live, so a provider with no nodes left has none. */
export function cohortOfProvider(
  rows: readonly NodeRow[],
  keys: readonly string[],
  cc: string | null,
  city: string | null,
): { cc: string; city: string | null; isp: string; rows: NodeRow[] } | null {
  const want = new Set(keys);
  const by = new Map<string, { cc: string; city: string | null; isp: string; rows: NodeRow[] }>();
  for (const r of rows) {
    const isp = "geo" in r.pick ? r.pick.geo?.isp : undefined;
    const key = providerKey(isp);
    if (!isp || !key || !want.has(key) || !r.cc) continue;
    const at = `${r.cc}|${r.city ?? ""}|${isp}`;
    (by.get(at) ?? by.set(at, { cc: r.cc, city: r.city || null, isp, rows: [] }).get(at)!).rows.push(r);
  }
  const groups = [...by.values()].sort((a, b) => b.rows.length - a.rows.length || a.cc.localeCompare(b.cc));
  return groups.find((g) => g.cc === cc && g.city === city) ?? groups[0] ?? null;
}

/** The newest global snapshot a network anchored into, within the buffers: where an AI card row
 *  opens that network in Snapshots, which commits a network INSIDE a tick (`tickNetSelectActions`). */
export function latestTickOf(
  metaSnaps: ReadonlyMap<string, readonly MetaSnapRecord[]>,
  globals: readonly GlobalSnapshot[],
  id: string,
): GlobalSnapshot | null {
  const anchored = new Set((metaSnaps.get(id) ?? []).map((r) => r.ts));
  for (let i = globals.length - 1; i >= 0; i--) if (anchored.has(globals[i]!.timestamp)) return globals[i]!;
  return null;
}

/** THE NODE PAGER'S PROJECTION: a node that runs two layers is two explorer rows (one per layer) but
 *  ONE pager stop — deduped by the shared hover key, the rule `hoverKeyOf` encodes for pairing.
 *  A row without a key is neither pairable nor steppable. */
export function machinesOf(rows: readonly NodeRow[]): NodeRow[] {
  const seen = new Set<string>();
  const out: NodeRow[] = [];
  for (const r of rows) {
    const k = hoverKeyOf(r.pick);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

// ── Hypergraph ──────────────────────────────────────────────────────────────────────────────

/** THE NETWORKS, by the picked figure, fleet size breaking a tie — the explorer's root list and the
 *  Metagraph card's pager in this view. Counted over the whole fleet (`allNodes`), not the selection. */
export function networksLevel(metaList: readonly MetaInfo[], allNodes: readonly NodeRow[], measure: HyperMeasure): { m: MetaInfo; v: number }[] {
  const byNet = new Map<string, NodeRow[]>();
  for (const r of allNodes) {
    const n = networkOfRow(r);
    if (n) (byNet.get(n) ?? byNet.set(n, []).get(n)!).push(r);
  }
  return metaList
    .map((m) => ({ m, v: networkMeasure(measure, m, byNet.get(m.id) ?? []) }))
    .sort((a, b) => b.v - a.v || b.m.nodes.length - a.m.nodes.length || a.m.id.localeCompare(b.m.id));
}

// ── Snapshots ───────────────────────────────────────────────────────────────────────────────

/** One metagraph snapshot anchored into a global snapshot. */
export interface TickSnap {
  metaId: string;
  ordinal: number;
  hash: string;
  ts: string;
  fee: number;
  sizeInKB: number;
}

/** One network that anchored into a global snapshot, with its snapshots there, NEWEST FIRST. */
export interface TickNetwork {
  id: string;
  name: string;
  hue: string;
  unlisted: boolean;
  snaps: TickSnap[];
}

const newestFirst = (a: TickSnap, b: TickSnap) => (a.metaId === b.metaId ? b.ordinal - a.ordinal : a.ts === b.ts ? b.ordinal - a.ordinal : a.ts < b.ts ? 1 : -1);
const snapOf = (r: AnchorLogRow): TickSnap => ({ metaId: r.metaId!, ordinal: r.ordinal, hash: r.hash, ts: r.ts, fee: r.fee, sizeInKB: r.sizeInKB });

/** ONE TICK'S POLLED ROWS — the per-network buffers' records stamped with this global's timestamp
 *  (the anchor join is exact: a record's `ts` IS its anchoring global's), each joined to it. The ONE
 *  polled input both the explorer and the rail hand `tickNetworksLevel` (final review, 2026-10-07:
 *  they had fed it two different ones), and a walk over ~10 short buffers rather than the whole log. */
export function tickPolledRows(metaSnaps: ReadonlyMap<string, readonly MetaSnapRecord[]>, tick: GlobalSnapshot): AnchorLogRow[] {
  const rows: AnchorLogRow[] = [];
  for (const [metaId, recs] of metaSnaps) {
    for (const rec of recs) {
      if (rec.ts !== tick.timestamp) continue;
      // A record's own chain where it is filed under another key (a past window's former address).
      rows.push({ metaId: rec.chain ?? metaId, ordinal: rec.ordinal, hash: rec.hash, fee: rec.fee, sizeInKB: rec.sizeInKB, ts: rec.ts, global: tick });
    }
  }
  return rows;
}

/** THE NETWORKS IN A GLOBAL SNAPSHOT — the explorer's level under a tick, the Metagraph card's
 *  pager under it, and the tick ghost's first child.
 *
 *  ONE TICK'S ROWS, from both sources, POLLED FIRST: the polled row wins where both hold the same
 *  (metaId, ordinal) — it carries the snapshot's own `hash`, which the exact read lacks — and the
 *  exact read supplies everything the per-network buffer has aged out. ⚠️ THE BREAKDOWN IS THE
 *  UNION, and only the exact read makes it COMPLETE (user, 2026-09-14: "DED is missing"): the
 *  polled buffers hold `POLL.metaSnapBuffer` rows PER NETWORK — a depth in rows, not ticks.
 *  Listed networks by snapshot count, then name; the UNLISTED set last, one entry for every
 *  uncatalogued address (its polled rows united with the exact read's, the same rule) — the set is tick-local, so an
 *  unregistered metagraph has a card to step to (user, 2026-10-02). It lists what is KNOWN: polled
 *  rows alone before the exact read lands, exact rows alone once the buffer has aged out. */
export function tickNetworksLevel(
  tick: GlobalSnapshot,
  polled: readonly AnchorLogRow[],
  exactRows: readonly { metaId: string; ordinal: number; fee: number; bytes: number }[] | null | undefined,
  isListed: (metaId: string) => boolean,
): TickNetwork[] {
  const byOrd = exactRows ? { [tick.ordinal]: { rows: exactRows } } : {};
  const mine = polled.filter((r) => r.metaId != null && isListed(r.metaId) && r.global.ordinal === tick.ordinal);
  const seen = new Set(mine.map((r) => `${r.metaId}|${r.ordinal}`));
  const extra = buildChannelLog([tick], byOrd, isListed).filter((r) => !seen.has(`${r.metaId}|${r.ordinal}`));
  const by = new Map<string, TickNetwork>();
  for (const r of [...mine, ...extra]) {
    const id = r.metaId!;
    let n = by.get(id);
    if (!n) {
      n = { id, name: metagraphById(id)?.name ?? id, hue: identityHudCss(id), unlisted: false, snaps: [] };
      by.set(id, n);
    }
    n.snaps.push(snapOf(r));
  }
  const listed = [...by.values()].sort((a, b) => b.snaps.length - a.snaps.length || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  for (const n of listed) n.snaps.sort(newestFirst);
  // The unlisted set by the SAME union: its polled rows first (they carry the hash), then what
  // only the exact read knows.
  const unlPolled = polled.filter((r) => r.metaId != null && !isListed(r.metaId) && r.global.ordinal === tick.ordinal);
  const unlSeen = new Set(unlPolled.map((r) => `${r.metaId}|${r.ordinal}`));
  const unl = [...unlPolled, ...buildChannelLog([tick], byOrd, (id) => !isListed(id)).filter((r) => !unlSeen.has(`${r.metaId}|${r.ordinal}`))]
    .map(snapOf)
    .sort(newestFirst);
  return unl.length ? [...listed, { id: UNLISTED_ID, name: UNLISTED_LABEL, hue: UNLISTED_HUE, unlisted: true, snaps: unl }] : listed;
}

/** THE DATA BLOCKS REGISTER'S TICK NETWORKS (user, 2026-11-07: a snapshot that anchored but carried no
 *  data block is not shown): the level above, kept to the snapshots whose exact row says they carried
 *  data blocks (`domain/dataMark.carriesData`, the rule's one home), a network with none dropped. The
 *  exact read is the ONLY source of that fact, so before it lands nothing is known to carry data and
 *  the level is empty — unknown, never a guess (rule 10). */
export function dataCarryingNetworks(
  nets: readonly TickNetwork[],
  exactRows: readonly { metaId: string; ordinal: number; dataBlocks?: number; dataTxCount?: number }[] | null | undefined,
): TickNetwork[] {
  if (!exactRows) return [];
  const out: TickNetwork[] = [];
  for (const n of nets) {
    const snaps = n.snaps.filter((s) => carriesData(exactRows.find((r) => r.metaId === s.metaId && r.ordinal === s.ordinal)));
    if (snaps.length) out.push({ ...n, snaps });
  }
  return out;
}

/** THE TRANSACTION BLOCKS REGISTER'S TICK NETWORKS (2026-11-08): the level kept to the snapshots the
 *  block window says carried a block (`blockWindow.tickBlockSnaps`), a network with none dropped —
 *  the register's tiles, so a Global snapshot holding only DAG blocks opens no metagraph. The window
 *  is the only source of that fact: before it lands (`null`) nothing is known, and the level is empty. */
export function blockCarryingNetworks(nets: readonly TickNetwork[], blockSnaps: readonly { metaId: string; ordinal: number }[] | null): TickNetwork[] {
  if (!blockSnaps) return [];
  const out: TickNetwork[] = [];
  for (const n of nets) {
    const snaps = n.snaps.filter((s) => blockSnaps.some((b) => b.metaId === s.metaId && b.ordinal === s.ordinal));
    if (snaps.length) out.push({ ...n, snaps });
  }
  return out;
}

/** IS THIS METAGRAPH SNAPSHOT A SUBJECT OF THE REGISTER (2026-11-08)? Every anchored one in Metagraph
 *  snapshots; a block-carrying one in Transaction blocks (the window's word); a data-carrying one in
 *  Data blocks (the exact read's). UNKNOWN KEEPS: with no read or window to judge by, `undefined` — a
 *  register switch releases only a snapshot KNOWN not to be its subject (`registerSwitchActions`),
 *  never one whose read has not landed. */
export function snapshotIsSubject(
  subjects: RegisterSubjects,
  sel: { metaId: string; ordinal: number },
  exactRow: { dataBlocks?: number; dataTxCount?: number } | null | undefined,
  blockSnaps: readonly { metaId: string; ordinal: number }[] | null,
): boolean | undefined {
  if (subjects === "all") return true;
  if (subjects === "data") return exactRow === undefined || exactRow === null ? undefined : carriesData(exactRow);
  return blockSnaps ? blockSnaps.some((b) => b.metaId === sel.metaId && b.ordinal === sel.ordinal) : undefined;
}

/** ONE TICK LEVEL PER REGISTER (`REGISTER_SUBJECTS`): every anchored snapshot, the block-carrying
 *  ones, or the data-carrying ones — the explorer's level and the rail's steps and pagers all ask
 *  this, so they list what the chamber draws. */
export function registerNetworks(
  subjects: RegisterSubjects,
  nets: readonly TickNetwork[],
  exactRows: readonly { metaId: string; ordinal: number; dataBlocks?: number; dataTxCount?: number }[] | null | undefined,
  blockSnaps: readonly { metaId: string; ordinal: number }[] | null,
): TickNetwork[] {
  if (subjects === "data") return dataCarryingNetworks(nets, exactRows);
  if (subjects === "blocks") return blockCarryingNetworks(nets, blockSnaps);
  return [...nets];
}

// ── Supply ──────────────────────────────────────────────────────────────────────────────────

/** THE PLANT'S HOLDERS in plant order: the five holder brackets left to right, then Locked. HOLDERS
 *  ONLY (user, 2026-12-04: "Input and output should not be in the subject of the explorer, focus on
 *  the holders only") — the deck has its own card above them and the transfers' bus is a flow, both
 *  reached from the scene. The explorer's first level lists these, the rail's ghost under the Input
 *  and output card opens the first, the holders card's pager steps them. */
export const PLANT_BRACKETS: readonly BracketId[] = ["team", "exchanges", "bridge", "community", "metagraphs", "locked"];

/** THE DECK'S FEE-LINE NETWORKS: the listed metagraphs, in catalog order — the one list the rail's
 *  levels and the scene's layout (the Engine's `setLayout`) both take, so a fee line is laid where
 *  it is listed. */
export const PLANT_FEE_NETS: readonly string[] = METAGRAPHS.map((m) => m.id);

/** A BRACKET'S PARTS THAT HAVE A CARD, in the layout's own order (`cardPartsOf`): Team's three
 *  containers; the deck's mint lines, then its fee lines one per network in `feeNets`' order, then the
 *  unlisted networks' and the transfers' lines. A group that is one container, Locked and the bus hold none. */
export function plantPartsLevel(bracket: BracketId, feeNets: readonly string[]): readonly PartId[] {
  return cardPartsOf(bracket, feeNets);
}
