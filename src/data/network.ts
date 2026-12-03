import { useStore } from "@/src/store/store";
import { getPastWindow } from "@/src/data/pastWindow";
import type { Anchor, ChannelSnapRow, GlobalSnapshot, MetaInfo, NodeRow } from "@/src/data/types";
import { NetworkData, shortHash } from "@/src/data/api";
import { feedInUse, onFeedUse } from "@/src/data/feedUse";
import { COLORS as RAW_COLORS, DEFAULT_META_COLOR as RAW_DEFAULT_META, METAGRAPHS } from "@/src/engine/config";
import { identityHudCss, identityHudNumber } from "@/src/palette/identity";
import { UNLISTED_ID, UNLISTED_HUE } from "@/src/data/unlistedId";  // the LEAF, not unlisted.ts: importing the
// network module here would close an import cycle (see src/data/unlistedId.ts).
import { pickNetId } from "@/src/engine/domain/pickActions";
import { retiredAtOf } from "@/src/net/lineage";

export { shortHash };
export const COLORS = RAW_COLORS;

// The fallback hub colour for a metagraph the config doesn't know yet.
export const DEFAULT_META_COLOR = RAW_DEFAULT_META as number;

let net: NetworkData | null = null;

// Idempotent: NetworkData is a singleton living for the app's lifetime. The guard
// makes React StrictMode's double-mount (dev) a no-op rather than a second poller.
export function initNetwork(): NetworkData | null {
  if (typeof window === "undefined") return net;
  if (net) return net;

  net = new NetworkData();
  net.gateSupply(() => feedInUse("api-supply"), onFeedUse); // the supply poll runs only while the feed is held
  net.gateUnstakes(() => feedInUse("api-unstakes"), onFeedUse); // so does the unbonding queue's
  const { setLive, setNodes, setLatestSnapshot, setActivity } =
    useStore.getState();


  // Activity is scoped to the current filter — a metagraph reads its own snapshot stream,
  // "all"/"dag" the global L0 ledger. Recompute on new snapshots, on anchor-index updates
  // (per-metagraph fees), and whenever the selection changes.
  const refreshActivity = () => setActivity(net!.getActivity(useStore.getState().filter));

  net.on("status", ({ live, lastGoodAt }: { live: boolean; lastGoodAt: number | null }) => setLive(live, lastGoodAt ?? undefined));
  net.on("cluster", ({ l0, l1 }: { l0: unknown[]; l1: unknown[] }) =>
    setNodes(l0.length, l1.length),
  );
  net.on("global", (evt: { latest: GlobalSnapshot | null }) => {
    if (evt.latest) {
      setLatestSnapshot(evt.latest);
      refreshActivity();
    }
  });
  net.on("anchor", () => refreshActivity());
  useStore.subscribe((st, prev) => {
    if (st.filter !== prev.filter) refreshActivity();
  });

  net.init();
  return net;
}

// Exposed for later phases (engine subscribes for Lane A; panels read the store).
export function getNetwork(): NetworkData | null {
  return net;
}

// Per-tick derived DAG fee + anchored metagraph set (null until polled).
export function getAnchor(ts: string): Anchor | null {
  return net?.getAnchor(ts) ?? null;
}

// The same read through the LEDGER SOURCE (`pastWindow.ts`): an old pin's anchors live in its past
// window, not the live index — what a Snapshots surface asks about the tick on screen.
export function ledgerAnchor(ts: string): Anchor | null {
  return (getPastWindow() ?? net)?.getAnchor(ts) ?? null;
}

// How long after a tick's identified count last grew we treat it as "settled". Until then its
// breakdown is still filling in (metagraphs anchor over a few seconds + our poll catches up), so a
// surface reading the POLLED per-id counts must not commit to a number yet. The snapshot card
// sidesteps this entirely — it reads the exact snapshot and has no polled fallback — so the one
// consumer is the subject callout's global lead, which reads the polled counts on purpose (to
// agree with the LiveStrip). See CLAUDE.md → "The tick lifecycle".
export const ANCHOR_SETTLE_MS = 7000;

// True while the tick `ts` is still gathering anchors (count below the authoritative total AND it
// grew within the settle window). `total` is the global snapshot's metagraphSnapshotCount.
export function isAnchorSettling(ts: string, total: number | null): boolean {
  const a = net?.getAnchor(ts);
  if (!a || total == null) return false;
  return total > a.count && Date.now() - a.touched < ANCHOR_SETTLE_MS;
}

// A metagraph snapshot's `signers` (decodeChannel.ts's shortSigner — the proof list's node ids,
// truncated to SIGNER_LEN chars server-side to keep the payload small) live in the SAME id space
// as a live node's `NodeInfo.id` (the cluster-info hash) — but the scene's glow set keys
// metagraph nodes by `nodeId = node.ip` (Globe.ts's MetaNodeRecord construction; validators use
// `node.id` instead, an existing asymmetry — see Engine._pickNodeId). So a truncated signer can
// never be compared directly against the glow key: it has to be resolved to the matching node's
// IP first. This is that resolution, over the live per-metagraph node list the store already
// carries (`store.metaList`) — a prefix match against each candidate's ids.
//
// ⚠️ Against EVERY layer id, not just `id`: a hybrid machine runs one process per layer, each
// with its own keypair, so its dL1 id differs from its l0 id (verified live 2026-08-09). Snapshot
// proofs are signed by the l0 cluster and data blocks by the dL1 cluster, so matching `id` alone
// silently failed for every data-block signer on a hybrid machine.
const idsOfNode = (n: { id?: string | null; ids?: string[] }): string[] =>
  n.ids?.length ? n.ids : n.id ? [n.id] : [];
const carriesSigner = (n: { id?: string | null; ids?: string[] }, prefix: string): boolean =>
  idsOfNode(n).some((full) => full.startsWith(prefix));

export function resolveSignerIps(
  metaList: MetaInfo[],
  metaId: string,
  signers: readonly string[] | null,
): string[] | null {
  const prefixes = signers?.filter(Boolean);
  if (!prefixes?.length) return null;
  const meta = metaList.find((m) => m.id === metaId);
  if (!meta) return null;
  const ips: string[] = [];
  for (const n of meta.nodes) {
    if (!n.ip) continue;
    if (prefixes.some((p) => carriesSigner(n, p))) ips.push(n.ip);
  }
  return ips.length ? ips : null;
}

/** A PROBABLE NEW ADDRESS of a known network (2026-10-08 — BioFi re-registered twice, and the second
 *  time was found by accident, as History's only "unlisted" snapshots in a month). An untracked chain
 *  whose every signer is a node of ONE catalog network is that network's operator anchoring under
 *  another address — the evidence that settled BioFi's `DAG3eCKB…` (its sole signer was BioFi's own
 *  node). It is EVIDENCE, not a decision: the dev warning names it, a human adds it to `formerIds`.
 *  One home for the signer match (`carriesSigner`, the signerMatchBoundary rule). */
export function probableLineage(
  rows: readonly { metaId: string; signers?: readonly string[] }[],
  metaList: readonly MetaInfo[],
  isListed: (id: string) => boolean,
): { address: string; networkId: string; networkName: string }[] {
  const out = new Map<string, { address: string; networkId: string; networkName: string }>();
  for (const r of rows) {
    if (isListed(r.metaId) || out.has(r.metaId)) continue;
    const signers = (r.signers ?? []).filter(Boolean);
    if (!signers.length) continue;
    // EXACTLY ONE owner: co-located networks can share a machine (`coLocatedNetworks`), and two
    // candidates are no evidence for either (the review, 2026-10-08).
    const owners = metaList.filter((m) => m.id !== r.metaId && signers.every((p) => m.nodes.some((n) => carriesSigner(n, p))));
    if (owners.length === 1) out.set(r.metaId, { address: r.metaId, networkId: owners[0]!.id, networkName: owners[0]!.name });
  }
  return [...out.values()];
}

/** Whether ONE node is among a snapshot proof's signers, given the proof's truncated signer
 *  ids — the membership read behind the node card's "signed" relation (user, 2026-08-15).
 *  Matches across every LAYER id (`ids`), per the ⚠️ above — a proof is sealed by the L0
 *  layer, whose id differs from a hybrid's other layers. */
export function nodeSigned(
  node: { id?: string | null; ids?: string[] },
  signers: readonly string[] | null | undefined,
): boolean {
  return !!signers?.some((p) => !!p && carriesSigner(node, p));
}

// The card-side twin of resolveSignerIps: given ONE signer's truncated id, find the matching// live NODE ROW (the same rows the ledger explorer/roster browse — `store.selNodes`) so the
// metagraph-snapshot card can render a clickable/hoverable row per signer instead of a bare
// hash. Scoped to the snapshot's own network first (a truncated prefix could theoretically
// collide across metagraphs; pickNetId keeps the match honest), then prefix-matched like
// resolveSignerIps — across every layer id, per the ⚠️ above. Returns the first match or null
// (not every signer resolves — a node can have rotated off the live set since it signed).
export function matchSignerRow(selNodes: NodeRow[], metaId: string, signerPrefix: string): NodeRow | null {
  if (!signerPrefix) return null;
  for (const r of selNodes) {
    if (pickNetId(r.pick) !== metaId) continue;
    if (carriesSigner(r, signerPrefix)) return r;
  }
  return null;
}

/** CO-LOCATION — every OTHER network with a node at this machine's IP (user, 2026-08-16:
 *  the Upsider pair runs a Global L0 validator AND their metagraph's l0+cl1 on one machine,
 *  reusing one keypair across both L0 processes — 2 such machines fleet-wide today, could
 *  grow). ONE home for the read, consumed by the node card's Co-located row and the roster's
 *  Co-located column so the two can't disagree. It reads the FULL `metaList` — the DAG core
 *  is prepended there, so one scan covers validator↔metagraph tenancy both ways — and never
 *  `selNodes`, because a committed filter must not hide a co-tenant. Excludes the node's OWN
 *  network: the row states what ELSE the machine runs. */
export function coLocatedNetworks(
  ip: string | null | undefined,
  ownNetId: string | null,
  metaList: readonly MetaInfo[],
): { id: string; name: string }[] {
  if (!ip) return [];
  const out: { id: string; name: string }[] = [];
  for (const m of metaList) {
    if (m.id === ownNetId) continue;
    if (m.nodes.some((n) => n.ip === ip)) out.push({ id: m.id, name: m.name });
  }
  return out;
}

/** Whether a snapshot's signer names a machine this app can show — and if not, WHY.
 *
 *  Every proof id names a real machine: a metagraph seals its snapshots with its own L0 cluster.
 *  But the app only knows the machines the CATALOG publishes, so a signer can fail to resolve, and
 *  for an `unlisted` channel every one of them does (user, 2026-08-09 — "the unlisted metagraph has
 *  also nodes that signed the snapshot that we don't know about"). This is the ONE place that
 *  decides which, so every route that lists signers — the ledger explorer's signer depth, the
 *  metagraph-snapshot card's rows, any future one — says the same thing about the same id.
 *
 *  **It is keyed on the DATA, never on the network id.** The unlisted case is simply the branch
 *  every network takes when nothing about its cluster is known, which is why this is a general rule
 *  and not an unlisted special case (and why it needs no second home in `src/data/unlisted.ts`).
 *
 *  The answer to "should an unknown signer get a node card?" is NO. It has no IP, no geolocation,
 *  no roles and no status — a card would be a card of ghosts, and rule 10 forbids inventing them.
 *  So an unresolved signer stays a SIGNATURE that states what it is: no card, and no click
 *  affordance either (affordance follows the data). Only the resolved arm carries a node. */
export type SignerResolution =
  | { known: true; row: NodeRow }
  /** `network`: no row for this network is here at all — nothing about its machines is knowable
   *  (always the unlisted case; also a network this view hasn't published).
   *  `node`: the network's rows ARE here, but none carries this signer's prefix. */
  | { known: false; reason: "network" | "node" };

export function resolveSigner(selNodes: NodeRow[], metaId: string, signerPrefix: string): SignerResolution {
  const row = matchSignerRow(selNodes, metaId, signerPrefix);
  if (row) return { known: true, row };
  return { known: false, reason: selNodes.some((r) => pickNetId(r.pick) === metaId) ? "node" : "network" };
}

/** One node's signatures on one metagraph snapshot, across both producing layers. */
export interface SignerRosterRow {
  key: string;
  res: SignerResolution;
  /** The signer prefix this node signed the DATA blocks with (dL1), or null where it did not. */
  data: string | null;
  /** The signer prefix this node signed the SNAPSHOT with (L0), or null where it did not. */
  proof: string | null;
}

/** THE SIGNERS AS ONE ROSTER (user, 2026-10-08, design D1): the raw pane listed the dL1 and L0
 *  signatures as two tables of `Node | Signer id`, and on a normal snapshot both held the same
 *  three nodes with a signer id that was the node id's first 8 characters — the tab said one thing
 *  four times. A row per NODE, a mark per LAYER, and a signer id only where it differs. Rows key
 *  on the resolved node (its id), so a node that signed both layers is one row; an unresolved
 *  signer keys on its prefix (the same prefix in both layers is the same unknown machine). Order is
 *  the production order, as before: the data signers first, then any snapshot-only signer.
 *  THE ROW IS THE NODE ID AND NOTHING ELSE (user, 2026-10-19). A peer id belongs to a LAYER
 *  (app/api/CLAUDE.md): a hybrid signs its data blocks with its dL1 key and the snapshot with its
 *  L0 key, and the app's "node id" everywhere — the explorer's row, the node card — is the L0
 *  layer's. The roster said the dL1 key under the id for a day ("signed as …", then "other
 *  layer's key …") and both wordings read as a second, unexplained identity; the one matcher has
 *  already resolved it to the node, and the key itself is in the proofs' JSON for anyone who
 *  wants it. */
export function signerRoster(
  selNodes: NodeRow[],
  metaId: string,
  dataIds: readonly string[],
  proofIds: readonly string[],
): SignerRosterRow[] {
  const rows = new Map<string, SignerRosterRow>();
  const add = (prefix: string, lane: "data" | "proof") => {
    const res = resolveSigner(selNodes, metaId, prefix);
    const key = res.known && res.row.id ? res.row.id : `?${prefix}`;
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, res, data: null, proof: null }));
    row[lane] ??= prefix;
  };
  for (const p of dataIds) add(p, "data");
  for (const p of proofIds) add(p, "proof");
  return [...rows.values()];
}

const NO_SIGNERS: readonly string[] = [];

/** WHO SIGNED ONE METAGRAPH SNAPSHOT — its signer ids from the tick's EXACT read, the one source
 *  the explorer's signer level, the snapshot card and the node rung under it all read (user,
 *  2026-09-29: "they should be aligned"). Never the ~2.5 MB deep read: a browse must not become a
 *  fetch. A payload the quick decoder couldn't read carries ordinal 0, and its network's row still
 *  carries the proofs — so an exact miss falls back to that row. */
export function snapshotSigners(
  rows: readonly ChannelSnapRow[] | null | undefined,
  metaId: string,
  ordinal: number,
): readonly string[] {
  if (!rows) return NO_SIGNERS;
  const r = rows.find((x) => x.metaId === metaId && x.ordinal === ordinal) ?? rows.find((x) => x.metaId === metaId && x.ordinal === 0);
  return r?.signers ?? NO_SIGNERS;
}

/** …and the NODES behind those signatures: the known ones, in signature order (the explorer's row
 *  order), each once. A signature no node carries has no node to commit, so it is absent here —
 *  the explorer still SHOWS it as an unknown row, but a ladder step and a pager can only land on a
 *  node. */
export function snapshotSignerRows(
  selNodes: NodeRow[],
  rows: readonly ChannelSnapRow[] | null | undefined,
  sel: { metaId: string; ordinal: number },
): NodeRow[] {
  const out: NodeRow[] = [];
  for (const sid of snapshotSigners(rows, sel.metaId, sel.ordinal)) {
    const r = resolveSigner(selNodes, sel.metaId, sid);
    if (r.known && !out.includes(r.row)) out.push(r.row);
  }
  return out;
}

/** The words for an unresolved signer — one home, so the two render sites can't describe the same
 *  id differently. Both phrase what WE know, never what the network DID: we cannot tell a
 *  rotated-out node from an id-space miss, and a network's rows can be absent merely because this
 *  view didn't publish them. */
export const SIGNER_UNKNOWN: Record<"network" | "node", { label: string }> = {
  network: { label: "unknown node" },
  node: { label: "not in live set" },
};

/** WHICH LAYER produced a group of signatures — one home, so the surfaces that count or list signers
 *  (the raw layer's SIGNERS lane, the two snapshot cards, the ledger explorer's signer depth) name
 *  the same layer in the same words.
 *
 *  ⚠️ **A VALIDATOR IS A LAYER, NEVER A MACHINE.** The app's vocabulary has three levels and one word
 *  each: a **node** is the host (one machine, one IP, one city, one status); a **layer** is a process
 *  it runs (L0 / cL1 / dL1, each with its own keypair and therefore its own peer id — which is why
 *  `signerMatchesNode` matches against `ids`, not `id`); a node's **composition** is the set of layers
 *  it runs. A layer ACTING is a **validator**, and the word is always layer-qualified — "L0 validator",
 *  "dL1 validator". So there is no such thing as a "hybrid validator": a hybrid is a NODE that runs an
 *  L0 validator and a dL1 validator. Anything counting signatures is counting validators; anything
 *  counting machines is counting nodes. Use `who` rather than writing either word inline.
 *
 *  This exists because the counts are confusing without it (user, 2026-08-09 — DOR's "signed by" is
 *  always 3 while DOR runs 20 machines). Both facts are verified live: a metagraph's snapshot proof
 *  is sealed by its **L0** cluster, which for DOR *is* exactly its 3 hybrid nodes, so the count is
 *  constant by construction; its data blocks are produced by the **dL1** cluster, each block by a
 *  rotating subset of that fleet, so that count varies per snapshot (3 and 6 both observed) and can
 *  be 0 on an idle snapshot. Naming the layer is what turns a constant 3 from a suspicious number
 *  into a structural one. */
export const SIGNER_GROUPS = {
  proof: {
    /** The group's noun (the raw lane's group header) — the THING signed, always singular, and
        it references the pane's own TABS (user, 2026-08-14, twice: the header names what got
        signed, the chip says who; and the groups should speak the tab names — the seal covers
        both payload tabs, which the parenthetical states). */
    label: "snapshot (state & data blocks)",
    /** The producing cluster, terse enough for an instrument note. */
    layer: "L0 cluster",
    /** What the counted things ARE, read after a number ("3 L0 validators"). */
    who: "L0 validators",
  },
  dataBlocks: {
    /** Matches the DATA BLOCKS tab's name 1:1 (user, 2026-08-14 — consistency in the tabs' direction);
        the label stays the tab's word. */
    label: "data blocks",
    layer: "dL1, rotating",
    who: "dL1 validators",
  },
  /** The GLOBAL snapshot's own seal. The DAG is a metagraph-shaped core under the unified node model,
   *  so its proof group is the same shape as a metagraph's — its own L0 cluster — and reads with the
   *  same words. */
  globalProof: {
    label: "snapshot proof",
    layer: "L0 cluster",
    who: "L0 validators",
  },
} as const;

// The DAG modelled as a core, resolvable like a metagraph config (its live nodes come from
// the metaList; this is just its identity for the filter/dossier/top-bar).
// The DAG core carries its own logo (it isn't in the live metaList). Uses the official $DAG mark
// from the same Stargazer asset bucket the metagraph icons come from (monogram is the fallback).
// `color` is the fallback before the identity hue resolves (metagraphById overrides it below) —
// the DAG is itself a metagraph-shaped "core" (it has a logo, a site, its own validator nodes)
// and gets its own brand hue, distinct from "All"/the structural-cyan core sphere.
const DAG_CFG: MetagraphConfig = {
  id: "dag", name: "DAG", ticker: "DAG", color: COLORS.core,
  iconUrl: "https://stargazer-assets.s3.us-east-2.amazonaws.com/logos/dag.png",
  // The DAG isn't in the live metaList's siteUrl lane (Engine publishes it with
  // `siteUrl: undefined`), so its dossier ExternalLink resolves from THIS config fallback.
  siteUrl: "https://constellationnetwork.io",
};

// Config core (id → {color, ticker, name, …}) — a metagraph or the DAG; null for "all".
// The color field is resolved through the identity HUD map so every downstream HUD read
// (the Engine-built metaList[].color, and anything sourced from this accessor) gets the
// identity hue at once — the DAG flips through the same lane as any other metagraph now (see
// palette/identity.ts's resolve()); "All" stays structural cyan via filterAccent's own fallback
// below, and the central core sphere reads COLORS.core directly. filterAccent itself no longer
// reads this field — it rides the CSS-token lane directly via identityHudCss (Task 6).
export function metagraphById(id: string): MetagraphConfig | null {
  if (id === "dag") return { ...DAG_CFG, color: identityHudNumber(id) };
  // …by its current id OR a former address (`src/net/lineage.ts`): a re-registered network's
  // old chain is still that network, never an unknown one.
  const cfg = (METAGRAPHS as MetagraphConfig[]).find((m) => m.id === id || m.formerIds?.includes(id) === true);
  // The retirement is the row's own or the bake's (`retiredAtOf`), so every reader sees one answer.
  return cfg ? { ...cfg, color: identityHudNumber(id), retiredAt: retiredAtOf(cfg) ?? undefined } : null;
}

// The accent colour for the active network filter, as a CSS colour string — the selected
// core's colour (metagraph or the DAG's own brand hue), the unlisted set's neutral gray, or
// the network cyan for "all". (The unlisted import is a deferred-call cycle with unlisted.ts's
// own metagraphById import — both only dereference inside function bodies, so module init is
// safe; the id-literal boundary test requires importing rather than re-stating the string.)
export function filterAccent(filter: string): string {
  if (filter === UNLISTED_ID) return UNLISTED_HUE;
  const cfg = metagraphById(filter);
  if (cfg) return identityHudCss(cfg.id);
  return "var(--primary)";
}


export interface MetagraphConfig {
  id: string;
  name: string;
  ticker: string;
  color: number;
  iconUrl?: string;
  siteUrl?: string; // config-level site (the DAG core; metagraphs get theirs from the live metaList)
  /** Addresses the network used before `id` (config `MetaConfig.formerIds`). */
  formerIds?: string[];
  /** The date the network stopped (config `MetaConfig.retiredAt`) — kept for its history. */
  retiredAt?: string;
}
