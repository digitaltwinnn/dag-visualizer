// Shapes coming off the data layer (src/data/api.ts, typed). Loose where the source is loose.
import type { MintClass } from "@/src/data/supplyFacts";
import type { BlockRead } from "@/src/engine/domain/blockBraid";
import type { PlantId, PlantSide } from "@/src/engine/domain/plantLayout";

/** The full decode of ONE anchored metagraph snapshot (spec §7.3). Fetched only on a deliberate
 *  gesture — it re-downloads the ~2.5 MB global to reach one entry. */
export interface ChannelSnapDeep {
  globalOrdinal: number;
  metaId: string;
  ordinal: number;
  height: number;
  subHeight: number;
  epochProgress: number;
  lastSnapshotHash: string;
  fee: number;
  bytes: number;
  blocks: number;
  signers: string[];
  stateKeys: { key: string; count: number }[];
  stateBytes: number;
  stateProof: string | null;
  state: string;
  dataBlockSigners: string[];
  /** The data transactions inside the blocks — a data metagraph's real payload (batch
   *  commitments etc.); count + decoded values as JSON for the raw tree (2026-08-07). */
  dataTxCount: number;
  dataTx: string;
  /** The data blocks' measured serialized size (Σ block byte lengths) — the same bytes-as-carried
   *  reading `stateBytes` gives the state, so the card's two payload sections share one unit.
   *  Optional because the browser's immutable HTTP cache can serve a pre-field body for up to a
   *  day after deploy — absent is "not in this read", never 0. */
  dataBytes?: number;
}

/** Keyed by tick + address + the snapshot's OWN ordinal (2026-08-07): a fast metagraph batches
 *  many snapshots into one tick — DOR routinely dozens — so (tick, address) alone made every
 *  row of the tick share one decode. */
export const metaSnapDeepKey = (globalOrdinal: number, metaId: string, snapOrdinal: number): string =>
  `${globalOrdinal}:${metaId}:${snapOrdinal}`;

/** The HOVER key of ONE metagraph snapshot (user, 2026-08-09 — hovering a snapshot used to write
 *  the tick channel, so its whole global tick lit up: "it automatically selects all that are in the
 *  same global snapshot; that is not logical"). Keyed by metagraph + its own ordinal, which is
 *  unique across the buffer, so the scene lights exactly one tile and the explorer pairs exactly
 *  one row. Deliberately NOT the deep key: hover is per snapshot, not per (tick, snapshot) decode. */
export const metaSnapHoverKey = (metaId: string, snapOrdinal: number): string =>
  `${metaId}|${snapOrdinal}`;

/** The HOVER key of ONE data block (user, 2026-11-09: "hover on 'data block' card but metagraph
 *  snapshot gets the hover; fix structurally") — its snapshot's key and its place in it, so the
 *  key names the block and still says which snapshot's mark stands for it in the scene. */
export const dataBlockHoverKey = (metaId: string, snapOrdinal: number, index: number): string =>
  `${metaSnapHoverKey(metaId, snapOrdinal)}|${index}`;

/** The snapshot a data block's hover key belongs to, as `metaSnapHoverKey` — the scene's mark is
 *  per snapshot, so it compares this exactly. */
export const dataBlockSnapKey = (key: string): string => key.slice(0, key.lastIndexOf("|"));

export interface GlobalSnapshot {
  ordinal: number;
  timestamp: string;
  hash: string;
  height?: number;
  subHeight?: number;
  /** The parent global snapshot's hash — the chain link (present on the explorer feed). */
  lastSnapshotHash?: string;
  epochProgress?: number;
  metagraphSnapshotCount?: number;
  blocks?: string[];
}

/** One anchored metagraph snapshot inside a global tick, from the exact read (spec §7.2 tier 2). */
export interface ChannelSnapRow {
  metaId: string;      // the state-channel address
  ordinal: number;     // the metagraph snapshot's own ordinal (0 when the payload can't be decoded)
  decoded: boolean;
  fee: number;
  bytes: number;
  signers: string[];   // truncated validator ids
  blocks: number;
  hasState: boolean;
  stateBytes: number;
  stateProof: string | null;
  /** Measured size of this snapshot's data blocks (Σ block byte lengths) — 0 when it carried
   *  none, or on rows cached before the field existed (an absent lane, not a reading). */
  dataBytes?: number;
  /** The DATA UPDATES this snapshot's data blocks carry (D6, 2026-11-07 — the data transactions the
   *  dL1 validated; cache key `snapshot-exact-v8`, now v11 — `cachedExact.ts` carries the history). Absent where the payload could not be decoded:
   *  unknown, never zero. The card's count and the Data blocks register's tile marks read it. */
  dataTxCount?: number;
  /** How many data blocks (app blocks) it carried; absent where undecodable. */
  dataBlocks?: number;
  /** The application state's SHAPE — top-level keys and record counts — and the dL1 signers of its
   *  data blocks (2026-11-07, user: "'decompress this snapshot', is it still needed?" — the decoder
   *  already had both, so the card reads them here and the deep read is the RAW pane's alone).
   *  Absent where undecodable, and on rows cached before the fields existed. */
  stateKeys?: { key: string; count: number }[];
  dataBlockSigners?: string[];
  /** ONE SUMMARY PER DATA BLOCK, in the snapshot's own order (the Data block card, 2026-11-07, user:
   *  "a data block is just like a tx block"): its updates by kind (`payloadKinds`' mechanical
   *  names), its dL1 signers, its bytes, and a DIGEST the server takes over its bytes — the chain
   *  publishes no hash for a data block, so it is never called one. Absent where undecodable. */
  dataBlockRows?: DataBlockSummary[];
}

export interface DataBlockSummary {
  /** The block's updates — 0 when `unread`, which a surface states as unread, never as 0. */
  updates: number;
  /** The decoder could not read this block (review M3): its updates, kinds and signers are unknown. */
  unread?: true;
  kinds: { kind: string; count: number }[];
  signers: number;
  bytes: number;
  digest: string;
  /** Updates per submitter (DED's organisations, Dor's devices), busiest first — absent for a network
   *  that names no submitter and for an `unread` block. */
  submitters?: { id: string; updates: number }[];
}

// EXACT per-tick anchor totals read straight from the raw L0 snapshot's stateChannelSnapshots
// (every anchored metagraph snapshot carries its own `value.fee`), via /api/snapshot/[ordinal].
// Unlike the polled `Anchor` (a settling floor), this is final + complete the instant it's
// available — it INCLUDES unlisted metagraphs (no directory needed). Served only inside the
// route's ordinal window (app/api/snapshot/ordinalWindow.ts); a tick whose read fails or falls
// outside it stays on the polled floor.
/** What a TimeTrigger global MINTS, decoded from its `rewards[]` and `delegateRewards` (all in $DAG).
 *  `byClass` sums to the whole mint; `delegators` is the same number as `byClass.delegators`;
 *  `recipients` counts the reward transactions to validator wallets; `validatorRewards` lists them
 *  (address and $DAG paid; absent on entries cached before v15). */
export interface MintRead {
  byClass: Record<MintClass, number>;
  recipients: number;
  delegators: number;
  validatorRewards?: { address: string; amount: number }[];
}

/** The staking EVENTS a global snapshot carries (all amounts in $DAG; a withdrawal's `amount` and
 *  `rewards` are null from the decoder and resolved from the unbonding queue, `src/data/unbonding.ts`). */
export interface StakingRead {
  locks: { source: string; amount: number }[];
  /** The $DAG this global UNLOCKS (its `TokenUnlock` artifacts): a lock released back to its wallet,
   *  whether an unstake's waiting period ended or a plain lock reached its unlock epoch — the
   *  snapshot does not say which, and nothing here guesses. Absent on entries cached before v17. */
  unlocks?: { source: string; amount: number }[];
  delegations: { source: string; node: string; amount: number }[];
  withdrawals: { source: string; stakeRef: string; amount: number | null; rewards: number | null }[];
  collateral: {
    locks: { source: string; amount: number }[];
    withdrawals: { source: string; ref: string; amount: number | null }[];
  };
}

export interface SnapshotExact {
  ordinal: number;
  /** The epoch this global sits in (`epochProgress`); absent on entries cached before v14. */
  epoch?: number;
  /** The staking events this global carries, absent when it carries none. */
  staking?: StakingRead;
  anchored: number; // total metagraph snapshots (== metagraphSnapshotCount)
  channels: number; // distinct metagraphs that anchored
  totalFee: number; // datum — EXACT, including unlisted. The fee itself, not derived from anything.
  totalSizeKB: number; // measured serialized size (Σ content byte-array length), NOT derived from fee
  /** The mint this global carries, absent when it carries no rewards (not a TimeTrigger). */
  mint?: MintRead;
  /** The rewards this global PAYS OUT to unstaking wallets (minted when they accrued, so no mint):
   *  the `rewards` entries that are neither reserved nor a validator's. Absent when it pays none. */
  payouts?: { address: string; amount: number }[];
  /** The protocol's CONFIGURED one-time rewards this global pays (new supply by configuration, neither
   *  the epoch's mint nor a payout — `decodeRewards.ONE_TIME_REWARDS`). Absent when it pays none, and
   *  on entries cached before v18. */
  oneTime?: { address: string; amount: number }[];
  rewardsDatum: number; // total rewards distributed by this snapshot, in datum (0 if absent/unverified)
  listedFee: number; // datum from metagraphs we track
  unlistedFee: number; // datum from metagraphs outside the public catalog
  listedCount: number;
  unlistedCount: number;
  /** How many validators SIGNED the global snapshot (`proofs.length` on the raw L0 read) — the
   *  same Signed[] structure the metagraph snapshots carry, exposed for the snapshot card's
   *  structure rows (item 10, 2026-08-06). 0 on entries cached before the field existed. */
  signerCount?: number;
  // Per-metagraph breakdown by address/id → {count, fee, bytes}. Addresses matching config.METAGRAPHS
  // are "listed" (named/coloured pills); the rest are the genuinely-unlisted ones (aggregated as
  // unlistedCount). This is the exact, complete answer to "which metagraphs anchored here". `bytes`
  // is that metagraph's measured serialized size (Σ content byte length), shown as KB on the
  // expanded row — NOT derived from the fee.
  // `dataTxCount` is its snapshots' data updates summed (D6; absent on entries cached before v7).
  perMeta: Record<string, { count: number; fee: number; bytes: number; dataTxCount?: number }>;
  rows: ChannelSnapRow[];
  /** The snapshot's blocks (hashes from the explorer, "" where it lists none). */
  blocks?: BlockRead[];
}

/** A selected METAGRAPH SNAPSHOT — a tile on the upper floor (redesign 2026-08-04, spec §7.1).
 *  A card SLOT, not a focus-ladder rung: like the global snapshot it has its own store channel
 *  and a fixed rail slot, and appears in no LADDER. `metaId` is the metagraph's id, which IS its
 *  state-channel address, so it keys `SnapshotExact.perMeta` directly. */
export interface MetaSnapSel {
  metaId: string;
  ordinal: number;       // the metagraph snapshot's OWN ordinal
  hash: string;
  globalOrdinal: number; // the global tick it anchored into
  ts: string;            // that tick's timestamp — the anchor join
  /** A step the reader took INSIDE the live pair (user, 2026-11-03: swiping the metagraph snapshots
   *  of the live global "should not become pinned"): the global stays live, and the follow keeps
   *  this snapshot until the next global arrives (`followLatest`). Absent on every other selection. */
  held?: true;
}

/** THE NETWORK INSIDE A TICK — the ledger's Metagraph rung as a commit of its own (2026-10-02).
 *  A metagraph committed UNDER a global tick: it fills the rung between the tick and a metagraph
 *  snapshot, dims the chamber and tilts the camera exactly as a committed network does there — and
 *  it is NOT the app filter, which stays the top bar's (and the Hypergraph's) gesture. It carries
 *  the tick it sits in, so it can never outlive that tick: `domain/tickNet.ledgerNetwork` only
 *  honours it while that tick is the one on screen. */
export interface TickNetSel {
  metaId: string;
  globalOrdinal: number; // the global tick it is committed inside
}


// Per-tick anchor aggregate from NetworkData.anchorIndex (see getAnchor).
export interface Anchor {
  fee: number; // datum (1 DAG = 1e8 datum)
  count: number; // tracked/identified metagraph snapshots
  metaIds: Set<string>;
  metaCounts: Map<string, number>;
  touched: number; // ms timestamp this entry's count last changed (for "settling" detection)
}

export interface GlobalEvent {
  reset: boolean;
  snapshots?: GlobalSnapshot[];
  snapshot?: GlobalSnapshot;
  latest: GlobalSnapshot | null;
}

export interface NodeInfo {
  ip?: string;
  id?: string;
  /** EVERY layer id this machine answers to, primary first — a hybrid runs one process per layer
   *  and each carries its own keypair, so one machine has several peer ids (see the route's
   *  `idsOf`). Signer matching must use this, not `id` alone. */
  ids?: string[];
  state?: string;
  layer?: string;
  roles?: string[];
}
export interface GeoInfo {
  city?: string;
  country?: string;
  cc?: string;
  lat?: number;
  lon?: number;
  // Hosting provider, from the same IP lookup (ip-api `isp` + the ASN prefix of `as`;
  // ipwho.is `connection.isp/asn` on the https fallback). Absent = unknown host.
  isp?: string;
  asn?: string;
}

export type GeoMap = Record<string, GeoInfo>;

// A validator node from the NetworkData `cluster` event (always carries an IP).
export interface ClusterNode {
  ip: string;
  state?: string;
  id?: string;
}

// A metagraph as returned by /api/metagraphs (the shape the globe + meta list read).
export interface RouteNode {
  ip: string;
  state?: string;
  layer?: string;
  roles?: string[];
  id?: string;
  ids?: string[]; // every layer id (see NodeInfo.ids)
}
export interface RouteMetagraph {
  id: string;
  name: string;
  symbol?: string;
  description?: string;
  siteUrl?: string;
  iconUrl?: string;
  nodes: RouteNode[];
}

// The DAG modelled as a metagraph-shaped core (api.ts `_buildDagCore`): the L0+L1 validator
// clusters merged by node id into one node-list with `roles` (a hybrid runs several layers).
export interface DagCore {
  id: string;
  name: string;
  symbol?: string;
  description?: string;
  isRoot?: boolean;
  color: number;
  nodes: RouteNode[];
}

// A metagraph + engine-computed geo facts. `nodes` is the full node list (drives the
// context-pane Layers/Nodes/Make-up rows); `located` is how many have a geolocation
// (what the globe can plot — drives the filter chip count / disabled state).
export interface MetaInfo {
  id: string;
  name: string;
  symbol?: string;
  description?: string;
  siteUrl?: string;
  iconUrl?: string;
  color: number;
  nodes: NodeInfo[];
  located: number;
  countriesCount: number;
  isRoot?: boolean; // the DAG core (the root every metagraph anchors into)
  /** The layers the network DECLARES ("l0" / "cl1" / "dl1"): the directory's layer URLs for a
   *  metagraph, the protocol's own for the DAG. Absent or empty = unknown (2026-11-19). */
  layers?: string[];
}

export interface CountryStat {
  cc: string;
  country: string;
  count: number;
}

// One row in the geo node browser. `pick` is the node's existing inspector descriptor
// (clicking a row reuses the same card as clicking the node on the globe); the rest is
// what the browser groups/labels on. Built by globe.listNodes, pushed via setSelNodes.
export interface NodeRow {
  pick: PickDescriptor;
  label: string;
  id: string | null; // node ID when present (validators); null for id-less metagraph nodes
  /** Every layer id this machine answers to (NodeInfo.ids) — what signer matching reads, because
   *  a hybrid's dL1 id differs from the l0 id in `id`. Absent for validators, whose clusters
   *  share one id per machine (api.ts `_buildDagCore` merges BY id). */
  ids?: string[];
  cc: string | null;
  country: string | null;
  city: string | null; // resolved city — the row's location-first primary (country = the group)
  state?: string | null;
  layer: string;
  roles: string[];
}
// Per-country breakdown for the active filter (engine-computed).
export interface LeaderboardData {
  countries: CountryStat[];
}

export interface MetaCfg {
  id: string;
  name: string;
  ticker?: string;
  color: number;
  blurb?: string;
  iconUrl?: string; // logo for cores not in the live metaList (e.g. the DAG core)
  siteUrl?: string; // site for cores not in the live metaList (e.g. the DAG core)
}

// What the inspector renders. Emitted by the engine's picking (core/l0/l1/metanode)
// or set by the ribbon (snapshot). A "meta" descriptor drives the context pane.
//
// Discriminated on `kind` so each branch carries exactly the fields it needs — the
// consumer (InspectorCard) narrows on `kind` and gets the right shape with no `!`.
interface PickBase {
  title?: string;
  sub?: string;
  roles?: string[]; // layer(s) the node runs — shown as tooltip tags (hybrids list several)
}
export type PickDescriptor =
  | (PickBase & { kind: "core" })
  | (PickBase & { kind: "l0"; node?: NodeInfo; geo?: GeoInfo })
  | (PickBase & { kind: "l1"; node?: NodeInfo; geo?: GeoInfo })
  // `layer` is the shell the node is plotted in (l0 | dl1 | cl1) — the authoritative
  // per-node layer, used when the raw `node.roles` are absent/incomplete.
  | (PickBase & { kind: "metanode"; node?: NodeInfo; geo?: GeoInfo; meta?: MetaInfo; layer?: string })
  | (PickBase & { kind: "snapshot"; data: GlobalSnapshot })
  | (PickBase & { kind: "meta"; cfg: MetaCfg })
  // "geoLive" = Geography's signature detail card: the selected node's details (or a pick
  // hint). The selection's footprint summary lives in the top-bar vitals. Reads the store
  // itself (no payload).
  | (PickBase & { kind: "geoLive" })
  // A metagraph-snapshot TILE on the ledger's upper floor (redesign 2026-08-04, spec §7.1) — a
  // pickable 3D subject with its own store channel and card slot, not a focus rung. It carries
  // the selection payload plus the GLOBAL tick descriptor it anchored into, so the click table
  // can commit the pair (tile + its tick) without a second lookup.
  | (PickBase & { kind: "metaSnap"; sel: MetaSnapSel; global: Extract<PickDescriptor, { kind: "snapshot" }> })
  // A BLOCK in the Snapshots view's Blocks register — a slot under its accepting global, like the
  // tile above: it carries the global tick that holds it, so the table can pin the tick and commit
  // the block from one descriptor.
  // …and, for a TOKEN block, the metagraph snapshot that accepted it (user, 2026-11-07: a block click
  // also commits its snapshot, so the rail reads Metagraph → Metagraph snapshot → Block); absent on a
  // DAG block, whose accepting snapshot is the global itself.
  | (PickBase & { kind: "block"; sel: BlockSel; global: Extract<PickDescriptor, { kind: "snapshot" }>; snap?: MetaSnapSel })
  // A bracket or a part of the Supply view's PLANT (2026-12-02) — the id names it, and the layout
  // (`domain/plantLayout.ts`) says which bracket a part sits in, so the pick carries nothing more.
  | (PickBase & { kind: "plant"; id: PlantId; side?: PlantSide });

/** One block the Blocks register has selected: `chain` is "dag" or a metagraph id, `ordinal` the
 *  accepting snapshot's own, `anchorOrd` the global tick that carries it. Homed here beside the pick
 *  that carries it (the store re-exports it). */
export interface BlockSel { chain: string; hash: string; ordinal: number; anchorOrd: number }

/** One DATA BLOCK the Data blocks register has selected: the metagraph snapshot that carried it and
 *  its place in that snapshot's blocks (a data block has no published hash — `DataBlockSummary`). */
export interface DataBlockSel { snap: MetaSnapSel; index: number }

// Raw shape of a `/currency/{id}/snapshots` list entry (only the fields we read).
export interface RawMetaSnapshot {
  ordinal: number;
  hash: string;
  lastSnapshotHash: string;
  timestamp: string;
  fee?: number;
  sizeInKB?: number;
  height?: number;
  subHeight?: number;
  blocks?: string[];
  epochProgress?: number;
}

/** The shared live answer (`/api/live`): one type for the route that assembles it
 *  (app/api/live/assemble.ts) and the browser that reads it (`NetworkData`). */
export type LiveAnswer = {
  globals: GlobalSnapshot[];
  metas: Record<string, RawMetaSnapshot[]>;
  unlisted: string[];
  failed: string[];
  memoAgeMs: number;
};
