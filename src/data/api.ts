// Data layer: reads live snapshots through the app's own edge-cached routes (`/api/live*`), which
// read the Constellation block explorer once for every tab. No simulation — if the feed is
// unreachable the app shows a "no data" state and keeps polling, recovering on its own once it
// responds again (`live` reflects this).

import { dataTime } from "./liveAge";
import { isHolderPartition, repartition, type SupplyReading } from "./holderGroups";
import { isStakedRewards, isSupplyStocks, newerStocks } from "./supplyStocks";
import { isMonthRead } from "./supplyMonth";
import type { Unbonding } from "./unbonding";
import { META_CATCHUP_MAX, chainNeedsCatchUp, chainToRecord, globalsToAppend, missedGlobals, nextCatchUpLimit } from "./liveMerge";
import type { LiveAnswer } from "@/src/data/types";
import { UNLISTED_ID } from "@/src/data/unlistedId";
import { mergeDagClusters } from "@/src/data/dagCore";
import { COLORS, POLL, METAGRAPHS } from "@/src/engine/config";
import type { Anchor, ClusterNode, DagCore, GlobalSnapshot, RawMetaSnapshot } from "@/src/data/types";
import { activeRows } from "@/src/net/lineage";


// ── POLL HEALTH — the pulse strip's read (user, 2026-08-30: clicking the heartbeat should show
// "when did it last poll successfully? which polls do we have?"). One row per FEED, updated by
// the fetch sites themselves (this module's three, plus /api/metagraphs from the Engine's
// refreshMeta and /api/geo from geoResolve via reportPoll). Read-only measured facts — last
// success, last error, counts, the feed's own cadence (null = on demand / mount) — never a
// fabricated status: the strip derives ok/stale from the stamps and the interval.
export interface PollHealth {
  id: string;
  label: string;
  everyMs: number | null; // the feed's own cadence; null = no fixed cadence (see `when`)
  /** The honest trigger words for a null-cadence feed (user, 2026-09-11 — "on demand" claimed a
   *  user gesture neither feed answers to: the geo map loads once at engine boot, and trends
   *  re-pulls on its own clock while its charts are shown). Null on scheduled feeds. */
  when: string | null;
  lastOkAt: number | null;
  lastErrAt: number | null;
  /** When THIS TAB last polled, on its own clock — the anchor of the strip's "next poll due" mark.
   *  Apart from `lastOkAt`/`lastErrAt` because those carry the DATA's time (edge Age + memo age),
   *  which runs up to a cache period behind the tab's timer: a due mark drawn from the data's time
   *  sat seconds early and the cadence read out of sync (user, 2026-10-25). */
  lastAttemptAt: number | null;
  /** The last attempt's OUTCOME and the wall time of the last success — the STATUS reads these,
   *  never the data times above (review, 2026-10-25): an ok beat carries the data's backdated
   *  time, so `lastErrAt > lastOkAt` read a recovered feed as failing, and a success a cache
   *  window old read a healthy feed as late. Status is about this tab's polls; the age is the data's. */
  lastWasOk: boolean | null;
  lastOkWallAt: number | null;
  ok: number;
  err: number;
  /** How fast this feed answers when it is healthy — the pulse strip's ORDER (fastest first), so
   *  the lanes read as tempo from top to bottom. The cadence where there is one; the tick for the
   *  per-tick reads; null for once-per-visit, which sorts last. */
  tempoMs: number | null;
  /** Each outcome WITH THE TIME IT LANDED, oldest first — the pulse strip draws them on one real
   *  time axis (2026-10-25, rhythm lanes: a run of equal marks drew a 4-second feed and a 5-minute
   *  feed as the same picture, so "late" could only be read off a number). Kept for
   *  `BEAT_KEEP_MS` and at most `BEAT_CAP` entries. Empty until the feed has an outcome. */
  beats: { at: number; ok: boolean }[];
}
/** How long each feed's beats are kept — a little over the strip's two-minute window, so the
 *  oldest visible beat never blinks out at the edge. */
export const BEAT_KEEP_MS = 150_000;
/** The most beats any feed keeps, whatever its rate — a per-tick feed in a burst cannot grow it. */
export const BEAT_CAP = 120;
// THE FEEDS TABLE — the one home for each feed's descriptor (2026-08-30, same-day structural
// fix): the first cut passed (label, interval) at every reportPoll call site, which is
// the two-homes drift class this repo keeps re-catching — change a label at the success site
// and not its error twin and the registry silently grows two rows. Call sites pass the ID alone.
const SUPPLY_POLL_MS = 60_000;
const UNSTAKES_POLL_MS = 300_000; // the queue changes by the epoch (~6 min); the route's edge window is 5 min
const FEEDS = {
  global: { label: "Global snapshots", everyMs: POLL.pollMs, when: null, tempoMs: POLL.pollMs },
  metasnaps: { label: "Metagraph snapshots", everyMs: POLL.pollMs, when: null, tempoMs: POLL.pollMs },
  clusters: { label: "DAG nodes", everyMs: POLL.clusterMs, when: null, tempoMs: POLL.clusterMs },
  "api-metagraphs": { label: "Metagraph directory", everyMs: POLL.metaRefreshMs, when: null, tempoMs: POLL.metaRefreshMs },
  // Loaded ONCE per page load (Engine._loadData at boot), then localStorage fills misses —
  // nothing the user does re-fires it, so the chip must not say "on demand" (user, 2026-09-11;
  // "page load" is the user's own clearer word for it, same day).
  "api-geo": { label: "Validator geo map", everyMs: null, when: "page load", tempoMs: null },
  // everyMs null on purpose: the feed polls POLL.trendsMs only WHILE a consumer is mounted
  // (the ledger band's cards, the /trends doc) — a fixed cadence here would derive STALE in
  // every other view. The chip states the cadence alone: its "while shown" condition was
  // dropped (user, 2026-10-04: "not very relevant").
  "api-trends": { label: "Trends history", everyMs: null, when: `${Math.round(POLL.trendsMs / 60_000)} min`, tempoMs: POLL.trendsMs },
  // The exact read behind the snapshot card's breakdown (/api/snapshot/[ordinal]) — once per live
  // tick and per pinned one, so it has no cadence of its own (2026-10-04: a run of failed reads
  // showed on the card while every row here still read healthy, because this feed had no row).
  // "per snapshot", not "each tick" (user, 2026-10-25: "what does 'each tick' mean?") — the read
  // fires once for every new global snapshot, and "tick" is code vocabulary no reader sees.
  exact: { label: "Snapshot reads", everyMs: null, when: "per snapshot", tempoMs: POLL.pollMs },
  // The Blocks register's reads — its trail (/api/blocks/trail) and the block-bearing snapshots' full
  // reads: read only while the Snapshots view is shown (either register: the switch states the Blocks
  // span), the trail refreshed at the live edge every 30 s in Transaction blocks
  // and every 5 min in the other registers (`blockRefreshMs`; the tempo below is the fast one, for
  // the lane order alone), so it has no cadence of its own to go STALE on. Nothing polls beside it (the per-chain frontier read left with the open
  // tips, D5 2026-11-07).
  "api-blocks": { label: "Block reads", everyMs: null, when: "while shown", tempoMs: 30_000 },
  // Who submits a metagraph's data (/api/submitters) — read only while the History card or the chamber asks.
  "api-submitters": { label: "Data submitters", everyMs: null, when: "while shown", tempoMs: POLL.trendsMs },
  // The supply view's stocks (/api/live/supply): polled once a minute, but only WHILE a reader holds
  // the feed (the Supply view's HUD and scene), so every other view pays nothing for it.
  "api-supply": { label: "Supply stocks", everyMs: SUPPLY_POLL_MS, when: "while shown", tempoMs: SUPPLY_POLL_MS },
  // The unbonding queue (/api/supply/unstakes, DAGScan): every pending stake withdrawal and its release
  // epoch, polled every 5 min only while the Supply view holds it. A failed read is NO SIGNAL.
  "api-unstakes": { label: "Unstake queue", everyMs: UNSTAKES_POLL_MS, when: "while shown", tempoMs: UNSTAKES_POLL_MS },
} as const;
export type FeedId = keyof typeof FEEDS;
const POLL_HEALTH = new Map<string, PollHealth>();
/** Report one fetch outcome into the registry — exported for the two fetch sites outside this
 *  module (/api/metagraphs in Engine.refreshMeta, /api/geo in geoResolve). */
export function reportPoll(id: FeedId, ok: boolean, at: number = Date.now()): void {
  let r = POLL_HEALTH.get(id);
  if (!r) { r = freshRow(id); POLL_HEALTH.set(id, r); }
  // `at` may be the data's own (older) time, so a late beat never moves an age backwards and the
  // list stays sorted; trimming is against the NEWEST beat, not the incoming one.
  r.lastAttemptAt = Date.now();
  r.lastWasOk = ok;
  if (ok) r.lastOkWallAt = r.lastAttemptAt;
  if (ok) { r.lastOkAt = Math.max(r.lastOkAt ?? at, at); r.ok++; } else { r.lastErrAt = Math.max(r.lastErrAt ?? at, at); r.err++; }
  let i = r.beats.length;
  while (i > 0 && r.beats[i - 1]!.at > at) i--;
  r.beats.splice(i, 0, { at, ok });
  const newest = r.beats[r.beats.length - 1]!.at;
  while (r.beats.length > BEAT_CAP || (r.beats.length && newest - r.beats[0]!.at > BEAT_KEEP_MS)) r.beats.shift();
}
function freshRow(id: FeedId): PollHealth {
  const d = FEEDS[id];
  return { id, label: d.label, everyMs: d.everyMs, when: d.when, tempoMs: d.tempoMs, lastOkAt: null, lastErrAt: null, lastAttemptAt: null, lastWasOk: null, lastOkWallAt: null, ok: 0, err: 0, beats: [] };
}
/** Ensure a feed has a ROW without recording an outcome.
 *
 *  A feed that has been reached but has never delivered anything usable still belongs in the strip
 *  — as "acquiring", which is exactly what `pollStatusOf` returns for a row with no `lastOkAt`.
 *  Without this, a first response that is reachable but STALE reports nothing at all and the feed
 *  is simply absent from the panel: the same silent denial this registry exists to prevent, one
 *  level up. */
export function touchPoll(id: FeedId): void {
  if (!POLL_HEALTH.has(id)) POLL_HEALTH.set(id, freshRow(id));
}

/** EVERY FEED, in the FEEDS table's order — the pulse strip's one read (user, 2026-10-25: "show all
 *  apis by default … it won't show trends history on hyper view because it doesn't even know it
 *  exists"). A feed with no outcome yet reads as a fresh row (status "acquiring", no beats) without
 *  being registered, so listing it claims nothing. */
export function pollHealthRows(): PollHealth[] {
  return (Object.keys(FEEDS) as FeedId[]).map((id) => POLL_HEALTH.get(id) ?? freshRow(id));
}

/** The anchor-index keys to drop when it is over `max`: the CHRONOLOGICALLY oldest, which is not
 *  the insertion-oldest (see the cap in _recordMetaSnaps for why they diverge). Pure, for the test.
 *
 *  ⚠️ Sorts the keys as STRINGS. That is chronological only because every key is the explorer's
 *  own `timestamp` in the one format it emits — ISO-8601 UTC, millisecond precision, `Z` suffix,
 *  so all keys are equal-length and lexicographic order IS time order. If the feed ever returns a
 *  numeric offset or variable precision this must become a Date.parse comparison; the test pins
 *  the assumption so that change fails loudly rather than silently evicting the wrong ticks. */
export function staleTickKeys(keys: Iterable<string>, max: number): string[] {
  const all = [...keys];
  if (all.length <= max) return [];
  return all.sort().slice(0, all.length - max);
}

/** Fan one event out to its listeners, each ISOLATED.
 *
 *  These reach the scene, the store and the panels, and an unguarded `forEach` let ONE throwing
 *  consumer silence every listener registered after it — for that event, for the rest of the
 *  session — surfacing as unrelated frozen UI far from the cause. Rethrow-free but never silent:
 *  the error still reaches the console. Pure enough to test; exported for that reason. */
export function fanOut<T>(listeners: ReadonlyArray<(p: T) => void>, payload: T, evt = ""): void {
  for (const f of listeners) {
    try {
      f(payload);
    } catch (err) {
      console.error(`NetworkData: a "${evt}" listener threw`, err);
    }
  }
}

/** Did a whole metagraph refresh CYCLE succeed? One row per FEED means the row must answer for the
 *  feed, not for whichever member reported last: reporting per metagraph let a single persistently
 *  failing one hide behind its healthy siblings refreshing `lastOkAt` in the same cycle. A settled
 *  rejection counts as failure, and so does an explicit `false` from `_refreshOneMeta`. */
export function cycleOk(results: ReadonlyArray<PromiseSettledResult<boolean>>): boolean {
  return results.every((r) => r.status === "fulfilled" && r.value !== false);
}

export interface NetworkEvents {
  global: { reset: boolean; snapshots?: GlobalSnapshot[]; snapshot?: GlobalSnapshot; latest: GlobalSnapshot | null };
  status: { live: boolean; lastGoodAt: number | null };
  cluster: { l0: ClusterNode[]; l1: ClusterNode[]; dag: DagCore };
  anchor: { metaId: string; timestamps: string[]; seed: boolean };
  supply: SupplyReading;
  unstakes: Unbonding[];
}

// One record in a metagraph's rolling snapshot buffer (metaSnaps).
export interface MetaSnapRecord {
  ordinal: number;
  hash: string;
  parent: string;
  ts: string;
  fee: number;
  sizeInKB: number;
  height: number;        // the metagraph's OWN block-DAG depth
  subHeight: number;     // orders snapshots that share a height
  blocks: number;        // rare on mainnet; an honest 0 beats omitting it
  /** The block hashes this snapshot accepted: the explorer lists them, the Blocks register draws them. */
  blockHashes: string[];
  epochProgress: number;
  /** The chain the record is from, set only when it is not the map key it is filed under: a past
   *  window files a network's FORMER address under its current id (the chamber's lane), and a
   *  selection must still name the real chain (`src/data/pastWindow.ts`, review 2026-11-03). */
  chain?: string;
}

/** The block hashes a snapshot record carries. Only strings are hashes: an absent list, or a
 *  non-string entry, is no hash rather than a fabricated one. */
export function blockHashesOf(r: { blocks?: unknown }): string[] {
  return Array.isArray(r.blocks) ? r.blocks.filter((b): b is string => typeof b === "string") : [];
}

/** One explorer metagraph snapshot as the rolling buffer records it (fee/size kept, blocks counted). */
export function metaSnapRecord(s: RawMetaSnapshot): MetaSnapRecord {
  return {
    ordinal: s.ordinal, hash: s.hash, parent: s.lastSnapshotHash,
    ts: s.timestamp, fee: s.fee || 0, sizeInKB: s.sizeInKB || 0,
    height: s.height || 0, subHeight: s.subHeight || 0,
    blocks: Array.isArray(s.blocks) ? s.blocks.length : 0,
    blockHashes: blockHashesOf(s),
    epochProgress: s.epochProgress || 0,
  };
}

export interface Activity {
  snapsPerHour: number;
  anchorsPerHour: number;
  blocksPerHour: number;
  feesPerHour: number;
  /** The window every rate above is extrapolated FROM: how many snapshots, over how long. The
   *  numbers are shown to the user (the vitals state their own basis) — a rate is honest only
   *  while you can see the span it was measured over. Measured 2026-08-12 over 60 live ticks,
   *  mainnet global L0 averages ~28 s between ticks but ranges 4.6 s to 115 s, so the 50-tick
   *  buffer spans ~24 min and /hr is a ×2.5 reach. Read from the buffer's own timestamps, never
   *  assumed, so the sentence survives a cadence change — and the VARIANCE is why it must be. */
  samples: number;
  spanHr: number;
  /** ⚠️ HOW OLD THE NEWEST SAMPLE IS, so a rate can never be presented as a CURRENT one when the
   *  window it was measured over has passed. A per-hour figure claims the present tense by its own
   *  units; without this the claim is unfalsifiable from the reading alone. Null on the global
   *  stream, which is live by construction — if IT stops, the app's own NO SIGNAL says so. */
  staleMs?: number;
  cadenceSeries: number[];
  anchoredSeries: number[];
  blocksSeries: number[];
  feesSeries: number[];
}

// Which activity stream a filter reads — the ONE home for the split `getActivity` branches on,
// so a surface that must SAY which one it is showing (the ledger vitals label their scope) can
// never disagree with the data layer about it.
export function isGlobalActivityScope(filter?: string): boolean {
  return !filter || filter === "all" || filter === "dag";
}

type Listener<K extends keyof NetworkEvents> = (payload: NetworkEvents[K]) => void;// Internal storage is pragmatically loose (a Map keyed by event name can't express the
// per-key payload type without a mapped-type dance); the public on/off surface below is
// fully typed and is the only thing consumers see.
type ListenerMap = { [K in keyof NetworkEvents]: Array<Listener<K>> };

export class NetworkData {
  live: boolean;            // true once a real fetch succeeds
  lastGoodAt: number | null; // ms epoch of the last successful poll
  latest: GlobalSnapshot | null; // most recent global snapshot
  globalSnapshots: GlobalSnapshot[]; // rolling buffer, oldest -> newest

  // Shared per-metagraph snapshot history + the anchor index that joins them to
  // the Global L0 spine. Both the ribbon's derived DAG fee and the ledger view
  // read from these. Keyed by metagraph id.
  metaSnaps: Map<string, MetaSnapRecord[]>; // id -> [{ ordinal, hash, parent, ts, fee, sizeInKB, height, subHeight, blocks, epochProgress }] oldest->newest
  // global snapshot timestamp -> aggregate of the metagraph snapshots anchored into that tick
  // (from the catalog's chains AND the polled unlisted ones, the latter under `UNLISTED_ID`). The
  // authoritative anchored COUNT is the global snapshot's own `metagraphSnapshotCount`; `count`
  // here is how many of those WE identified (the rest = a chain the server's hourly unlisted list
  // has not caught, or a poll still catching up). To keep `count` accurate even when a fast
  // metagraph (Dor) batches 20+ snapshots into one tick, the shared answer carries a deep tail per
  // chain (POLL.metaSnapTail) and a gap past it is read through the per-chain catch-up — a
  // too-shallow tail used to drop them and inflate the "unlisted" gap. The summed fee is "from tracked metagraphs".
  anchorIndex: Map<string, Anchor>; // ts -> { fee (datum), count, metaIds:Set, metaCounts:Map(id->n) }
  // THE UNLISTED CHAINS, POLLED LIKE THE CATALOG'S (user, 2026-10-08: "why treat it differently?").
  // The shared answer's `unlisted` (the explorer's chain list less every tracked address, less the
  // chains the server found quiet), each chain read every tick exactly as a listed one is, into its
  // OWN buffer keyed by address — kept apart from `metaSnaps` because every reader of that map
  // assumes a catalog network. In the anchor index their snapshots count under ONE key,
  // `UNLISTED_ID`, the lane the scene draws.
  unlistedSnaps: Map<string, MetaSnapRecord[]>;

  metagraphCount: number;
  clusters: { l0: ClusterNode[]; l1: ClusterNode[] }; // live validator membership (raw, two clusters)
  // The DAG modelled as a metagraph-shaped CORE: the l0 + l1 clusters merged by node id
  // into one node-list with `roles` (a machine in both is one hybrid node). Roles stay
  // `l0`/`l1` to match the rest of the app; the DAG's L1 IS its currency-L1, displayed as
  // "cL1" by the UI (it has no data-L1). Same shape metagraphs use → treat it as a core.
  dagCore: DagCore | null;
  private listeners: ListenerMap;
  /** The last shared answer — the metagraph tails and the unlisted ids come from it — and the time
   *  its DATA was true (the metasnaps beat's stamp). */
  private _lastLive: LiveAnswer | null = null;
  private _lastLiveAt = 0;
  get lastLive(): LiveAnswer | null {
    return this._lastLive;
  }
  private _timer: ReturnType<typeof setInterval> | null;
  private _clusterTimer: ReturnType<typeof setInterval> | null = null;
  /** The supply stocks and their holder groups, null until a read lands; the poll runs only while
   *  `api-supply` is held. */
  private _supply: SupplyReading | null = null;
  private _supplyTimer: ReturnType<typeof setInterval> | null = null;
  private _unsubSupply: (() => void) | null = null;
  /** Whether anything holds `api-supply`, and how to hear that change. Injected (`gateSupply`),
   *  not imported: `feedUse` type-imports this module, and a cycle here is a rule (noImportCycles). */
  private _supplyGate: { inUse: () => boolean; subscribe: (l: () => void) => () => void } | null = null;

  /** The unbonding queue, null until a read lands; polled only while `api-unstakes` is held (the
   *  supply poll's shape, its own gate). A failed read keeps the last queue. */
  private _unstakes: Unbonding[] | null = null;
  private _unstakesTimer: ReturnType<typeof setInterval> | null = null;
  private _unsubUnstakes: (() => void) | null = null;
  private _unstakesGate: { inUse: () => boolean; subscribe: (l: () => void) => () => void } | null = null;

  constructor() {
    this.live = false;
    this.lastGoodAt = null;
    this.latest = null;
    this.globalSnapshots = [];

    this.metaSnaps = new Map();
    this.anchorIndex = new Map();
    this.unlistedSnaps = new Map();

    this.metagraphCount = METAGRAPHS.length;
    this.clusters = { l0: [], l1: [] };
    this.dagCore = null;
    this.listeners = { global: [], status: [], cluster: [], anchor: [], supply: [], unstakes: [] };
    this._timer = null;
  }

  on<K extends keyof NetworkEvents>(evt: K, fn: (p: NetworkEvents[K]) => void): this {
    this.listeners[evt].push(fn);
    return this;
  }
  off<K extends keyof NetworkEvents>(evt: K, fn: (p: NetworkEvents[K]) => void): this {
    this.listeners[evt] = (this.listeners[evt] || []).filter((f) => f !== fn) as ListenerMap[K];
    return this;
  }
  private _emit<K extends keyof NetworkEvents>(evt: K, payload: NetworkEvents[K]): void {
    fanOut(this.listeners[evt], payload, evt);
  }

  /** One shared-live read: the body plus the time its DATA was true (edge Age + memo age). */
  async _fetchLive(path: string): Promise<{ json: any; at: number }> {
    const ctrl = new AbortController();
    // 10 s: past the route's own worst miss (its parallel reads time out at 4 s, the unlisted
    // chains a round trip after their list), so a slow upstream answers late rather than flapping.
    const t = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const res = await fetch(path, { signal: ctrl.signal });
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      return { json, at: dataTime(Date.now(), res.headers.get("age"), json?.memoAgeMs) };
    } finally {
      clearTimeout(t);
    }
  }

  // ---- bootstrap: seed the spine with recent history ----
  async init(): Promise<void> {
    try {
      const { json, at } = await this._fetchLive(`/api/live/globals?limit=${POLL.maxSnapshots}`);
      const list: GlobalSnapshot[] = ((json.globals || []) as GlobalSnapshot[]).slice().reverse(); // oldest -> newest
      if (!list.length) throw new Error("empty");
      this.globalSnapshots = list;
      this.latest = list[list.length - 1];
      this._setLive(true, Date.now());
      reportPoll("global", true, at);
    } catch (e) {
      // No simulation — a real site stays factual. Show "no data" and recover on a
      // later poll once the API responds again.
      this._setLive(false);
      // The SEED reports too. Without this the pulse strip had no "Global snapshots" row at all
      // until the first _tick a poll-interval later, and — worse — a failed boot fetch left no
      // trace: the strip is measured facts only (rule 10), so an error it never counted is an
      // error it silently denies happened.
      reportPoll("global", false);
    }
    this._emit("global", { reset: true, snapshots: this.globalSnapshots, latest: this.latest });
    // The seed is best-effort; POLLING IS NOT. Whatever the seed manages, the timers must start,
    // or the module cannot honour its own header ("keeps polling, recovering on its own once it
    // responds again") — and `initNetwork` calls this without awaiting or catching, so a throw
    // here would be an unhandled rejection that silently leaves the app frozen on boot data.
    try {
      await this._fetchClusters();
      // One shared read seeds the metagraph tails; cold chains seed deeper through the per-chain
      // route (`_refreshOneMeta`). If it fails, the first tick seeds them instead.
      try {
        const { json, at } = await this._fetchLive(`/api/live`);
        if (json && typeof json === "object" && json.metas) { this._lastLive = json as LiveAnswer; this._lastLiveAt = at; }
        // A failed globals seed takes the shared answer's window (newest-first) rather than
        // sitting on "no data" until the first tick.
        const shared = (json?.globals ?? []) as GlobalSnapshot[];
        if (!this.globalSnapshots.length && shared.length) {
          this.globalSnapshots = shared.slice().reverse(); // oldest -> newest
          this.latest = this.globalSnapshots[this.globalSnapshots.length - 1];
          this._setLive(true, Date.now());
          reportPoll("global", true, at);
          this._emit("global", { reset: true, snapshots: this.globalSnapshots, latest: this.latest });
        }
      } catch { /* the first tick seeds */ }
      if (this._lastLive) await this._refreshMeta();
    } finally {
      this.start(); // idempotent — guards on _timer
    }
  }

  // ---- validator membership (the real ~160-node clusters) ----
  async _fetchClusters(): Promise<void> {
    try {
      const { json, at } = await this._fetchLive("/api/live/clusters");
      const l0 = json?.l0;
      const l1 = json?.l1;
      if (Array.isArray(l0) && Array.isArray(l1) && l0.length && l1.length) {
        this.clusters = { l0, l1 };
        this.dagCore = this._buildDagCore(l0, l1);
        this._emit("cluster", { l0, l1, dag: this.dagCore });
        reportPoll("clusters", true, at);
        return;
      }
      reportPoll("clusters", false);
    } catch (e) {
      reportPoll("clusters", false);
      /* keep whatever real membership we already have (maybe none) */
    }
  }

  // The L0 + L1 validator clusters merged into one node-list with `roles` — turning the DAG into
  // the same hybrid/dedicated structure metagraphs use. The rule is `mergeDagClusters`
  // (`src/data/dagCore.ts`), shared with the trends sampler's DAG tallies.
  private _buildDagCore(l0: ClusterNode[], l1: ClusterNode[]): DagCore {
    const nodes = mergeDagClusters(l0, l1);
    return {
      id: "dag", name: "DAG", symbol: "DAG", isRoot: true, color: COLORS.core, nodes,
      description:
        "The DAG is the Hypergraph's base network — its Global L0 runs PRO consensus and " +
        "settles every metagraph's snapshots, and its currency-L1 carries $DAG. It's the root " +
        "every metagraph anchors into, secured by $DAG-staked nodes.",
    };
  }

  private _setLive(v: boolean, at?: number): void {
    if (v === true && at) this.lastGoodAt = at;
    if (this.live !== v) {
      this.live = v;
      this._emit("status", { live: v, lastGoodAt: this.lastGoodAt });
    } else if (this.latest === null) {
      this._emit("status", { live: v, lastGoodAt: this.lastGoodAt });
    }
  }

  start(): void {
    if (this._timer) return;
    this._timer = setInterval(() => this._tick(), POLL.pollMs);
    this._clusterTimer = setInterval(() => this._fetchClusters(), POLL.clusterMs);
    this._attachSupplyGate();
    this._attachUnstakesGate();
  }
  /** Gate the supply poll on `api-supply` use: it runs only while something holds the feed. */
  gateSupply(inUse: () => boolean, subscribe: (l: () => void) => () => void): void {
    this._supplyGate = { inUse, subscribe };
    if (this._timer) this._attachSupplyGate();
  }
  private _attachSupplyGate(): void {
    const g = this._supplyGate;
    if (!g || this._unsubSupply) return;
    this._unsubSupply = g.subscribe(() => this._syncSupplyPoll());
    this._syncSupplyPoll();
  }
  /** The supply stocks and their holder groups (null when the holder reads failed), or null before
   *  the first read lands (never a placeholder number). */
  supply(): SupplyReading | null {
    return this._supply;
  }
  /** Start or stop the supply poll to match whether anything holds `api-supply`. A fresh hold
   *  reads at once; the last release stops the timer and keeps the last reading. */
  private _syncSupplyPoll(): void {
    const used = this._supplyGate?.inUse() ?? false;
    if (used && !this._supplyTimer) {
      void this._fetchSupply();
      this._supplyTimer = setInterval(() => void this._fetchSupply(), SUPPLY_POLL_MS);
    } else if (!used && this._supplyTimer) {
      clearInterval(this._supplyTimer);
      this._supplyTimer = null;
    }
  }
  async _fetchSupply(): Promise<void> {
    try {
      const { json, at } = await this._fetchLive("/api/live/supply");
      const s: unknown = json?.stocks;
      if (isSupplyStocks(s)) {
        // A LEVEL MOVES ONLY WHEN A NEWER READING LANDS (rule 10). The route may answer a HELD reading
        // (its pass could not complete) or another instance's older one: each part — the ledger
        // (`ledgerAt`) and the flow (`at`) — is taken only when newer than the part held.
        const prev = this._supply;
        const stocks = newerStocks(prev?.stocks ?? null, s);
        // The holder groups ride beside the stocks; a body without a well-formed partition reads as
        // none, never as a half-read one. An incoming partition replaces the held one only when its
        // wallets were read STRICTLY later (`holdersAt`), or at the same time beside stocks that moved;
        // otherwise the held partition stays, cut again against the stocks kept when they moved (so
        // the remainders follow the stocks and the named tanks keep their read, dated by `holdersAt`).
        const h: unknown = json?.holders;
        const prevH = prev?.holders ?? null;
        const stocksMoved = stocks !== prev?.stocks;
        const valid = isHolderPartition(h);
        const age = (p: { holdersAt: number | null }) => p.holdersAt ?? -Infinity;
        const newerH = valid && (!prevH || age(h) > age(prevH));
        const sameAgeH = valid && prevH != null && age(h) === age(prevH);
        let holders: SupplyReading["holders"];
        if (newerH) holders = stocks === s ? h : repartition(stocks, h);
        else if (!stocksMoved || !prevH) holders = prevH;
        else holders = sameAgeH && stocks === s ? h : repartition(stocks, prevH);
        // The last 30 days ride beside them (`supplyMonth.MonthRead`): a well-formed reading replaces the
        // held one when its span ends later, else the held one stays.
        const mj: unknown = json?.month;
        const prevM = prev?.month;
        const month = isMonthRead(mj) && (!prevM || mj.to.ts > prevM.to.ts) ? mj : prevM;
        // And the rewards inside Staked (`supplyStocks.StakedRewards`, DAGScan's reading): a well-formed
        // one replaces the held one when it stands at a later global, else the held one stays.
        const rj: unknown = json?.staking;
        const prevR = prev?.staking;
        const staking = isStakedRewards(rj) && (!prevR || rj.asOfOrdinal > prevR.asOfOrdinal) ? rj : prevR;
        if (stocksMoved || holders !== prevH || month !== prevM || staking !== prevR) {
          const next: SupplyReading = { stocks, holders };
          if (month) next.month = month;
          if (staking) next.staking = staking;
          this._supply = next;
          this._emit("supply", this._supply);
        }
        // Dated by the reading's own time, never by "now": a held reading ages, and the pulse strip's
        // row goes stale by its own rule.
        reportPoll("api-supply", true, Math.min(at, s.at));
        return;
      }
      reportPoll("api-supply", false);
    } catch {
      reportPoll("api-supply", false); // a 503 or a failed poll keeps the last reading, stocks and holders
    }
  }
  /** Gate the unbonding-queue poll on `api-unstakes` use, like `gateSupply`. */
  gateUnstakes(inUse: () => boolean, subscribe: (l: () => void) => () => void): void {
    this._unstakesGate = { inUse, subscribe };
    if (this._timer) this._attachUnstakesGate();
  }
  private _attachUnstakesGate(): void {
    const g = this._unstakesGate;
    if (!g || this._unsubUnstakes) return;
    this._unsubUnstakes = g.subscribe(() => this._syncUnstakesPoll());
    this._syncUnstakesPoll();
  }
  /** The unbonding queue, or null before the first read lands (never a placeholder). */
  unstakes(): Unbonding[] | null {
    return this._unstakes;
  }
  private _syncUnstakesPoll(): void {
    const used = this._unstakesGate?.inUse() ?? false;
    if (used && !this._unstakesTimer) {
      void this._fetchUnstakes();
      this._unstakesTimer = setInterval(() => void this._fetchUnstakes(), UNSTAKES_POLL_MS);
    } else if (!used && this._unstakesTimer) {
      clearInterval(this._unstakesTimer);
      this._unstakesTimer = null;
    }
  }
  async _fetchUnstakes(): Promise<void> {
    try {
      const { json, at } = await this._fetchLive("/api/supply/unstakes");
      const q: unknown = json?.queue;
      if (Array.isArray(q) && q.every((u) => u && typeof u.source === "string" && [u.principal, u.rewards, u.endEpoch].every((n) => typeof n === "number" && Number.isFinite(n)) && (u.acceptedOrdinal === undefined || (typeof u.acceptedOrdinal === "number" && Number.isFinite(u.acceptedOrdinal))))) {
        this._unstakes = q as Unbonding[];
        this._emit("unstakes", this._unstakes);
        reportPoll("api-unstakes", true, at);
        return;
      }
      reportPoll("api-unstakes", false);
    } catch {
      reportPoll("api-unstakes", false); // keep the last queue
    }
  }
  stop(): void {
    if (this._unstakesTimer) clearInterval(this._unstakesTimer);
    this._unstakesTimer = null;
    this._unsubUnstakes?.();
    this._unsubUnstakes = null;
    if (this._supplyTimer) clearInterval(this._supplyTimer);
    this._supplyTimer = null;
    this._unsubSupply?.();
    this._unsubSupply = null;
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    if (this._clusterTimer) clearInterval(this._clusterTimer);
    this._clusterTimer = null;
  }

  /** A tick in flight. The next one finding it set returns at once (another is a poll away):
   *  two overlapping ticks would compute their appends from the same `latest` and push twice. */
  private _ticking = false;

  private async _tick(): Promise<void> {
    if (this._ticking) return;
    this._ticking = true;
    // Always attempt the live fetch (even while "down"), so the app recovers on its
    // own when the API comes back — no simulation in between.
    try {
      const { json, at } = await this._fetchLive(`/api/live`);
      const live = json as LiveAnswer;
      if (!live.globals?.length) throw new Error("no globals");
      // An answer without `metas` keeps the last good one: the meta refresh skips this tick rather
      // than sending every chain to the per-chain route.
      const hasMetas = !!live.metas && typeof live.metas === "object";
      if (hasMetas) { this._lastLive = live; this._lastLiveAt = at; }
      // The shared window is newest-first. A tab that fell behind it reads the cached catch-up list
      // once — the whole retained buffer, the route's one catch-up rung; a failed catch-up keeps
      // the shared append rather than failing the tick. The catch-up
      // MERGES with the shared window: its own cache can lag the shared answer by a poll, and a
      // replace would drop the newest shared snapshot for that tick.
      const prev = this.latest?.ordinal ?? null;
      const { needCatchUp, append: shared } = globalsToAppend(prev, live.globals);
      let append = shared;
      if (needCatchUp != null) {
        try {
          const c = await this._fetchLive(`/api/live/globals?limit=${POLL.maxSnapshots}`);
          const filled = missedGlobals(prev, [...((c.json.globals ?? []) as GlobalSnapshot[]), ...live.globals]);
          if (filled.length) append = filled;
        } catch { /* keep the shared append */ }
      }
      for (const s of append) this._pushGlobal(s);
      this._setLive(true, Date.now());
      reportPoll("global", true, at);
      // Every metagraph's newest snapshots ride the same shared answer, every tick.
      if (hasMetas) this._refreshMeta();
    } catch (e) {
      this._setLive(false);
      reportPoll("global", false);
      // One request carries both feeds: a failed answer is a failed metagraph cycle too.
      reportPoll("metasnaps", false);
    } finally {
      this._ticking = false;
    }
  }

  private _pushGlobal(snap: GlobalSnapshot): void {
    if (this.latest && snap.ordinal <= this.latest.ordinal) return; // never twice, never backwards
    this.latest = snap;
    this.globalSnapshots.push(snap);
    if (this.globalSnapshots.length > POLL.maxSnapshots) this.globalSnapshots.shift();
    this._emit("global", { reset: false, snapshot: snap, latest: snap });
  }

  // ---- metagraphs ----
  // Every chain's newest snapshots come from the SHARED answer (`_lastLive.metas`, one edge-cached
  // read for every tab); a chain whose tail leaves a gap in this tab's buffer reads its own cached
  // catch-up through `/api/live/meta/[id]`.
  /** One metagraph cycle at a time (review, 2026-10-25): `_tick` fires the cycle unawaited, so a
   *  slow catch-up overlapped the next tick's, repeating its reads from the same stale buffer and
   *  reporting outcomes out of order. A cycle that finds one in flight skips; the next tick runs. */
  private _metaRefreshing = false;
  private async _refreshMeta(): Promise<void> {
    const live = this._lastLive;
    if (!live || this._metaRefreshing) return;
    this._metaRefreshing = true;
    try {
    const at = this._lastLiveAt;
    const metas = live.metas ?? {};
    // allSettled, NOT all: `_refreshOneMeta` catches its own fetch, but it can still throw on
    // MALFORMED data that gets past that (a null entry makes `list[list.length - 1].ordinal`
    // a TypeError). Under Promise.all one such metagraph rejects the whole batch, and in `init`
    // that await sits BEFORE `start()` — so a single bad response would mean the poll timers
    // never start and the app sits silently frozen forever, which is the exact opposite of this
    // module's contract ("keeps polling, recovering on its own"). It also stops the un-awaited
    // call in `_tick` from raising an unhandled rejection every tick.
    //
    // The feed reports ONCE PER CYCLE, from the aggregate. Reporting inside _refreshOneMeta made
    // ~12 calls per tick against `global`'s one, and — the real defect — a single persistently
    // failing metagraph was MASKED: its eleven healthy siblings refreshed `lastOkAt` in the same
    // cycle, so the strip's derived dot stayed green while a feed was down. One row per FEED means
    // the row must answer for the whole feed — so a chain the SERVER could not read (`failed`,
    // including the "@unlisted" marker for the list itself) fails the cycle too.
    // A RETIRED network is not polled (`activeRows`): it has stopped, and its history is the store's.
    const results = await Promise.allSettled([
      ...activeRows(METAGRAPHS).map((m) => this._refreshOneMeta(m.id, metas[m.id], false)),
      ...(live.unlisted ?? []).map((id) => this._refreshOneMeta(id, metas[id], true)),
    ]);
    reportPoll("metasnaps", cycleOk(results) && !live.failed?.length, at);
    } finally {
      this._metaRefreshing = false;
    }
  }

  /** One chain's cycle: the shared tail, plus a per-chain catch-up when that tail leaves a gap.
   *  Returns false when the catch-up failed — `_refreshMeta` aggregates the cycle's verdict into
   *  the one poll-health row. An empty or absent list is NOT a failure. */
  private async _refreshOneMeta(id: string, shared: RawMetaSnapshot[] | undefined, unlisted: boolean): Promise<boolean> {
    if (!id) return true;
    // The newest ordinal we already hold for this metagraph.
    const have = (unlisted ? this.unlistedSnaps : this.metaSnaps).get(id);
    const haveTo = have && have.length ? have[have.length - 1].ordinal : -1;

    let catchUp: RawMetaSnapshot[] | null = null;
    if (chainNeedsCatchUp(haveTo, shared)) {
      // SELF-HEALING CATCH-UP. A fast metagraph (Dor) can dump dozens of snapshots into one global
      // tick — more than any fixed tail. So instead of trusting a magic number, we GROW the read
      // until the batch reaches back to the last ordinal we already have — i.e. there is provably
      // no gap. An uncounted gap is exactly what mislabels listed anchors as "unlisted", so this
      // makes the anchored count correct regardless of burst size. Capped (and stops when the
      // route returns fewer than asked = nothing more to get, or on a cold buffer where the seed
      // limit is enough). A failed catch-up records nothing — the gap stays open for the next poll.
      // A warm chain starts ONE RUNG PAST the shared tail (review, same day): the gap exists because
      // that tail did not reach back far enough, so asking for the same depth again is wasted.
      let lim = haveTo < 0 ? POLL.metaSnapSeed : nextCatchUpLimit(POLL.metaSnapTail);
      let list: RawMetaSnapshot[] = [];
      for (let i = 0; i < 6; i++) {
        let json;
        try {
          ({ json } = await this._fetchLive(`/api/live/meta/${encodeURIComponent(id)}?limit=${lim}`));
        } catch {
          return false; // no data this tick — stay factual, try again next poll
        }
        list = json?.snapshots || [];
        if (!list.length) break;
        const oldest = list[list.length - 1].ordinal; // newest-first → last is oldest
        if (haveTo < 0 || oldest <= haveTo + 1 || list.length < lim || lim >= META_CATCHUP_MAX) break;
        lim = nextCatchUpLimit(lim); // gap not yet covered — read deeper and retry (every limit is a rung of the route's ladder)
      }
      catchUp = list;
    }
    // The catch-up comes from its own cache and can predate the shared tail: the tail is taken
    // only when the two meet, else it waits a poll (`chainToRecord`) — never a silent gap.
    const records = chainToRecord(haveTo, catchUp, shared);
    if (records.length) this._recordMetaSnaps(id, unlisted, records.map(metaSnapRecord));
    return true;
  }

  // Append new snapshot records (dedup by ordinal) to a metagraph's rolling buffer
  // and fold them into the anchor index (grouped by the global-tick timestamp the
  // explorer stamps them with). Emits "anchor" with the timestamps touched so a
  // consumer can refresh a ribbon chip whose fee filled in after it arrived.
  private _recordMetaSnaps(id: string, unlisted: boolean, records: MetaSnapRecord[]): void {
    const store = unlisted ? this.unlistedSnaps : this.metaSnaps;
    const key = unlisted ? UNLISTED_ID : id; // the anchor index's network: one lane for the whole set
    const buf = store.get(id) || [];
    const lastOrd = buf.length ? buf[buf.length - 1].ordinal : -1;
    const fresh = records
      .filter((r) => r.ordinal > lastOrd)
      .sort((a, b) => a.ordinal - b.ordinal); // oldest -> newest
    if (!fresh.length) return;

    for (const r of fresh) {
      buf.push(r);
      const a: Anchor = this.anchorIndex.get(r.ts) || { fee: 0, count: 0, metaIds: new Set(), metaCounts: new Map(), touched: 0 };
      a.fee += r.fee; a.count += 1; a.metaIds.add(key);
      a.metaCounts.set(key, (a.metaCounts.get(key) || 0) + 1);
      a.touched = Date.now(); // last time this tick's identified count grew → drives "settling"
      this.anchorIndex.set(r.ts, a);
    }
    if (buf.length > POLL.metaSnapBuffer) buf.splice(0, buf.length - POLL.metaSnapBuffer);
    store.set(id, buf);

    // Cap the anchor index by TICK AGE. This used to walk Map insertion order on the belief that
    // it was chronological; it is not, and the gap is not theoretical. Metagraphs seed in
    // PARALLEL, so completion order decides insertion order, and several catalog metagraphs are
    // DORMANT — measured live 2026-08-31, their newest snapshot is months old (one 2025-09-05).
    // A dormant one's 60 ancient timestamps therefore land AFTER a live one's recent ticks, and
    // an insertion-order cap then evicts the recent ticks and keeps the year-old ones. Measured
    // the same day: the seed inserts 428 distinct timestamps against a 400 cap spanning ~8,600
    // hours, so this evicts on every cold load. Every consumer looks the index up by a GLOBAL
    // SNAPSHOT's timestamp, and that buffer is the 50 most recent ticks — so the evicted entries
    // were the only ones anyone would ever read, and the tick went on to read as unidentified
    // while we were holding its anchors (rule 10).
    for (const k of staleTickKeys(this.anchorIndex.keys(), POLL.anchorIndexMax)) {
      this.anchorIndex.delete(k);
    }
    this._emit("anchor", { metaId: key, timestamps: fresh.map((r) => r.ts), seed: lastOrd === -1 });
  }

  // Aggregate fee + count of the metagraph snapshots anchored into a given global
  // tick (by timestamp), summed over the metagraphs we track. Returns datum fee
  // (1 DAG = 1e8 datum) — a near-complete lower bound (see anchorIndex note).
  getAnchor(ts: string): Anchor | null {
    return this.anchorIndex.get(ts) || null;
  }

  // Header activity rates + per-snapshot trend series, computed from the global
  // snapshot buffer's real timestamps (so they're stable and correct from first
  // load). Rates are extrapolated to per-HOUR from the buffered window:
  //   snapshots/hr, anchors/hr (Σ metagraphSnapshotCount), blocks/hr (Σ blocks).
  // Series are per-snapshot for sparklines: cadence, anchored, blocks, fees (shape
  // only — unit-independent).
  //
  // ⚠️ THE WINDOW IS MEASURED, NEVER ASSUMED, and the UI states it. POLL.maxSnapshots ticks
  // is a duration only once you know the cadence, and the cadence is not what a reading of
  // the poll interval suggests: measured 2026-08-12 over 60 live ticks, mainnet's global L0
  // averages ~28 s between ticks (the tab polls every POLL.pollMs to catch each one promptly), so 50 ticks
  // is a ~24-MINUTE window and a /hr figure is a ×2.5 extrapolation, not a leap. But that is
  // today's chain, not a law — and it is not even a STEADY cadence today: those same 60 ticks
  // ran 4.6 s to 115 s apart. That variance is exactly why `spanHr` and `samples` ride the
  // result and the vitals render them: an assumed span would be wrong within the hour, while
  // a stated one moves with the chain and the number stays honest.
  // Widening the buffer is NOT the tuning knob — maxSnapshots also caps the LiveStrip's bar
  // count, so it is a visual change too.
  getActivity(filter?: string): Activity | null {
    // A metagraph selection reads ITS own snapshot stream (cadence + fees it pays), not the
    // global L0 ledger. "all" and the DAG core itself ("dag") are the global L0 view.
    if (!isGlobalActivityScope(filter)) return this._metaActivity(filter!);
    const s = this.globalSnapshots;
    if (s.length < 2) return null;
    const anchored = s.map((x) => (typeof x.metagraphSnapshotCount === "number" ? x.metagraphSnapshotCount : 0));
    const blocks = s.map((x) => (Array.isArray(x.blocks) ? x.blocks.length : 0));
    const t0 = new Date(s[0].timestamp).getTime();
    const t1 = new Date(s[s.length - 1].timestamp).getTime();
    const spanHr = Math.max((t1 - t0) / 3600000, 1 / 3600);
    const cadence: number[] = [];
    for (let i = 1; i < s.length; i++) {
      const dt = (new Date(s[i].timestamp).getTime() - new Date(s[i - 1].timestamp).getTime()) / 1000;
      cadence.push(dt > 0 ? 3600 / dt : 0);
    }
    // DAG settlement fees per tick (from the anchor index; ~93% lower bound, see
    // anchorIndex note). Drives the header "Fees/hr" stat + its sparkline.
    const feesDag = s.map((x) => { const a = this.anchorIndex.get(x.timestamp); return a ? a.fee / 1e8 : 0; });
    const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
    return {
      snapsPerHour: (s.length - 1) / spanHr,
      anchorsPerHour: sum(anchored) / spanHr,
      blocksPerHour: sum(blocks) / spanHr,
      feesPerHour: sum(feesDag) / spanHr,
      samples: s.length,
      spanHr,
      cadenceSeries: cadence,
      anchoredSeries: anchored,
      blocksSeries: blocks,
      feesSeries: feesDag,
    };
  }

  // Per-metagraph activity, the same shape as the global getActivity() but computed from one
  // metagraph's own snapshot buffer: its snapshot cadence, how many distinct global ticks it
  // anchored into, and the $DAG fees it paid. So the Ledger view scopes to the selection.
  //
  // ⚠️ NO BYTE RATE HERE, DELIBERATELY (user, 2026-08-12: "I want facts not guestimates"). The
  // buffer carries `sizeInKB` per record, so a KB/hr looks one line away — but POLL.metaSnapBuffer
  // caps the buffer by SNAPSHOT COUNT, not by time, and it fills DURING a burst. A batching
  // network (DOR anchored 56 snapshots into one tick, measured 2026-08-12) therefore holds a
  // window that is deep in count and shallow in time, and any rate taken from it propagates burst
  // density across the hour. Measured against the exact reads, that read 21,273 KB/hr against a
  // true ~10,672 — twice the complete figure, from a quantity labelled a lower bound. Mean size ×
  // rate is better conditioned but still an estimate, and a vitals slot states facts. The honest
  // source is a historical series the app does not keep yet; until it does, the vital stands by.
  // ⚠️ A DEAD CHAIN HAS NO RATE, AND THE BUFFER CANNOT TELL YOU SO (user, 2026-09-01: "why does
  // BIOFI (no identified nodes) say it has 358 snapshots/hour? looks wrong"). It was right, and the
  // cause is that this measures `(samples − 1) / span` over WHATEVER THE BUFFER HOLDS. For a live
  // network the buffer is the recent past and the reading is current. For a stopped one it is the
  // last snapshots it ever made — BIOFI's newest is 2026-08-16, sixteen days before this was
  // reported — and those were produced quickly, so a short span over a full buffer extrapolated to
  // a confident, entirely historical, present-tense rate.
  //
  // The buffer's own timestamps carry the answer; the fix is to REPORT the age rather than to
  // guess a threshold here. A rate stated per HOUR is only current if something arrived within the
  // hour, and the surface that prints the units is the one that decides — see VitalsBand's `rate`.
  private _metaActivity(id: string): Activity | null {
    const buf = this.metaSnaps.get(id) || [];
    if (buf.length < 2) return null;
    const t0 = new Date(buf[0].ts).getTime();
    const t1 = new Date(buf[buf.length - 1].ts).getTime();
    const spanHr = Math.max((t1 - t0) / 3600000, 1 / 3600);
    const cadence: number[] = [];
    for (let i = 1; i < buf.length; i++) {
      const dt = (new Date(buf[i].ts).getTime() - new Date(buf[i - 1].ts).getTime()) / 1000;
      cadence.push(dt > 0 ? 3600 / dt : 0);
    }
    const feesDag = buf.map((r) => (r.fee || 0) / 1e8);
    const ticks = new Set(buf.map((r) => r.ts)); // distinct global snapshots it landed in
    const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
    return {
      staleMs: Date.now() - t1,
      snapsPerHour: (buf.length - 1) / spanHr,
      // ⚠️ NOT THE SAME QUANTITY AS THE GLOBAL anchorsPerHour, which is Σ metagraphSnapshotCount
      // — snapshots. This is distinct TICKS LANDED IN, and for a batching network the two differ
      // by an order of magnitude. That is why the vitals do not show it under a filter: one
      // label over two quantities is the drift, and for a single network the honest reading is
      // near-redundant with Snaps/hr anyway, since every metagraph snapshot anchors.
      anchorsPerHour: ticks.size / spanHr,
      blocksPerHour: 0,
      feesPerHour: sum(feesDag) / spanHr,
      samples: buf.length,
      spanHr,
      cadenceSeries: cadence,
      anchoredSeries: cadence, // shape only — its anchoring tracks its snapshot cadence
      blocksSeries: buf.map(() => 0),
      feesSeries: feesDag,
    };
  }

}

export function shortHash(h?: string): string {
  if (!h) return "—";
  return `${h.slice(0, 8)}…${h.slice(-6)}`;
}
