import { UNLISTED_ID } from "@/src/data/unlistedId";
import { utcDayKey } from "@/src/util/localTime";
import { roleKey } from "@/src/data/composition";
import { fact, type ChainReads } from "@/src/data/noteFacts";
import { bannedWords, undash } from "@/src/data/noteHonesty";
import { geoFacts } from "@/src/data/noteFactsGeo";
import { comboWords, hyperFacts } from "@/src/data/noteFactsHyper";
import { ledgerFacts } from "@/src/data/noteFactsLedger";
import { BLOCK_NOTE_HOURS, blocksFacts } from "@/src/data/noteFactsBlocks";
import { dataFacts } from "@/src/data/noteFactsData";
import { supplyNoteFacts } from "@/src/data/noteFactsSupply";
import { isHolderPartition, type SupplyReading } from "@/src/data/holderGroups";
import { isSupplyStocks } from "@/src/data/supplyStocks";
import { isMonthRead } from "@/src/data/supplyMonth";
import { SITE_ORIGIN } from "@/src/data/site";
import { readDataWindow, type DataWindowRead } from "./dataWindow";
import { BLOCKS_WHOLE, DATA_WHOLE, SUPPLY_WHOLE } from "./prompts";
import { currentIdOf, isTracked } from "@/src/net/lineage";
import { rangeNotableCap } from "@/src/data/notableDays";
import { trendFacts, trendSilent, type TrendFactsInput } from "@/src/data/noteFactsTrend";
import type { Fact, NotableDay, NoteChange, NoteView, NoteLead, NoteNamed } from "@/src/data/noteTypes";
import { leadingTrim, pickRangeTier, type TrendsWindowData } from "@/src/data/trendWindow";
import { measuredTx } from "@/src/data/trendSeries";
import { METAGRAPHS } from "@/src/engine/config";
import { assembleSpan, WINDOWS } from "../trends/assemble";
import { explorerReader, locateRows, type ChainReader } from "./snapshotAt";
import { chainReadsOf, cursorKeyOf, geoSitesSlotOf, geoSlotOf, ispNamesKeyOf, slotsInWindow, type Tier } from "../trends/keys";
import { readStore, type StoredHash, type TrendsStore } from "../trends/store";
import type { SubmittersWindow } from "../submitters/assemble";
import { readSubmitters } from "../submitters/read";
import { SUBMITTERS } from "@/src/data/submitters";
import { CC_TAIL_RE, ISP_TAIL_RE, TYPE_TAIL_RE, isSubjectNote, subjectKindOf, type NoteSpan, type SubjectKind } from "./keys";

// THE SOURCES OF AI NOTES — the impure half of the facts: which stored payloads each view's note
// is written from, read and handed to that view's pure builder (`src/data/noteFacts*.ts`). The
// per-view parts are ONE TABLE keyed by `NoteView` (`VIEW_SOURCES`), so adding a view is one row,
// not a branch in the generator.
//
// The reads REUSE the trends store's own read path rather than re-implementing it: `readSpan` is
// the tile route's body (`slotsInWindow` + `hgetall` + `assembleSpan`, on the READ-ONLY token),
// and the payload is the store's, UNFOLDED — every builder folds the unlisted channels itself.
// `factsFor` takes its reads as an injected dependency, so tests never touch Upstash.
//
// HONESTY (rule 10): a read that throws propagates, so the generator answers `unavailable` (a store
// outage is an instrument state), never a guess from a partial read; a builder with nothing to
// describe answers null, and so does this.
//
// The ONE number this module adds to a builder's facts is the span's own length (R20): a
// `duration` fact, so a note that names its window ("the last 7 days") is backed by the gate, while
// the builders' labels stay digit-free.

const H = 3_600_000;
const D = 86_400_000;

/** A hash read: the one store command the notes' sources use. */
export type HashReader = Pick<TrendsStore, "hgetall">;

export interface GeoDaysRead {
  /** "YYYY-MM-DD" → that day's geo fields (`f.cc.*`, `f.isp.*`, per network `f.cc.<id>.*`, `f.isp.<id>.*`). */
  geoDays: Record<string, Record<string, number>>;
  /** provider key → display name (`geo:mainnet:isp`). */
  providerNames: Record<string, string>;
  /** "YYYY-MM-DD" → that day's `f.site.<cc>.<city>.<key>` (`geoSitesSlotOf`), where it was sampled. */
  siteDays?: Record<string, Record<string, number>>;
}

/** No explorer to ask: every row keeps its network. */
const NO_CHAIN: ChainReader = { latest: async () => null, at: async () => null };

/** What `factsFor` reads through. The default is the trends store's read client. */
export interface NoteReads {
  span(tier: Tier, fromMs: number, toMs: number): Promise<TrendsWindowData>;
  geoDays(fromMs: number, toMs: number): Promise<GeoDaysRead>;
  /** When the sampler last read each chain. */
  chainReads(): Promise<ChainReads>;
  /** The explorer's records, for a row that names one snapshot. Absent, a row keeps its network. */
  chain?(): ChainReader;
  /** The newest window of exact reads (`dataWindow.ts`). Absent, the data note is not written. */
  dataWindow?(): Promise<DataWindowRead>;
  /** WHO SUBMITTED A NETWORK'S DATA over [fromMs, toMs) (the `sub:` family, ruling R5), or null for
   *  a network with no submitter table. Absent, no note states who. */
  submitters?(net: string, fromMs: number, toMs: number): Promise<SubmittersWindow | null>;
  /** The Supply view's stocks, holder groups and last 30 days, as the view itself reads them
   *  (`readSupply`), or null when there is no reading. Absent, the Supply note is not written. */
  supply?(): Promise<SupplyReading | null>;
}

/** THE SUPPLY READING, FOR THE SUPPLY NOTE: this deployment's own `/api/live/supply` answer, the one
 *  every visitor's tab polls — asked over HTTP, through the CDN, and never rebuilt here, so the note
 *  reads the stocks, the holders and the 30 days the screen shows (the route's held readings and its
 *  memos included) and adds no reader of its own on any upstream. Production asks the site's own
 *  origin, a local dev server its own port. A failed or malformed answer is no reading: no note, never
 *  a guess; a malformed or absent `month` is none (`month: null`), and the note is not written. */
export async function readSupply(origin: string = selfOrigin()): Promise<SupplyReading | null> {
  try {
    const r = await fetch(`${origin}/api/live/supply`, { headers: { Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!r.ok) return null;
    const body = (await r.json()) as { stocks?: unknown; holders?: unknown; month?: unknown };
    if (!isSupplyStocks(body.stocks)) return null;
    return {
      stocks: body.stocks,
      holders: isHolderPartition(body.holders) ? body.holders : null,
      ...(isMonthRead(body.month) ? { month: body.month } : {}),
    };
  } catch {
    return null;
  }
}

/** Where this server answers: the production site, else the local dev server's own port. */
export function selfOrigin(env: Record<string, string | undefined> = process.env): string {
  return env.VERCEL_ENV === "production" ? SITE_ORIGIN : `http://localhost:${env.PORT ?? "3000"}`;
}

/** ONE TIER over [fromMs, toMs): the tile route's body, at any span. */
export async function readSpan(
  tier: Tier, fromMs: number, toMs: number,
  store: HashReader = readStore(), nowMs: number = Date.now(),
): Promise<TrendsWindowData> {
  // `slotsInWindow` is end-INCLUSIVE and the span half-open, as `assembleSpan` reads it.
  const keys = [...new Set(slotsInWindow(tier, fromMs, toMs - 1).map((s) => s.key))];
  const hashes: Record<string, StoredHash> = {};
  await Promise.all(keys.map(async (k) => {
    const h = await store.hgetall(k);
    if (h) hashes[k] = h;
  }));
  const { buckets, stepMs, series, now } = assembleSpan("tile", tier, fromMs, toMs, nowMs, hashes);
  return { buckets, stepMs, series, now };
}


/** THE GEO FAMILY over the UTC days [fromMs's day, toMs]: one `geo:mainnet:{YYYY}` hash per year the
 *  window touches and one sites hash per month (fields `MM-DD|<series>`), regrouped by day, plus the
 *  provider names. */
export async function readGeoDays(
  fromMs: number, toMs: number, store: HashReader = readStore(),
): Promise<GeoDaysRead> {
  const firstDay = Math.floor(fromMs / D) * D;
  const years: number[] = [];
  for (let y = new Date(firstDay).getUTCFullYear(); y <= new Date(toMs).getUTCFullYear(); y++) years.push(y);
  const months: number[] = [];
  for (const d = new Date(firstDay); d.getTime() <= toMs; d.setUTCMonth(d.getUTCMonth() + 1, 1)) months.push(d.getTime());
  const [names, yearHashes, monthHashes] = await Promise.all([
    store.hgetall(ispNamesKeyOf()),
    Promise.all(years.map((y) => store.hgetall(geoSlotOf(Date.UTC(y, 0, 1)).key))),
    Promise.all(months.map((m) => store.hgetall(geoSitesSlotOf(m).key))),
  ]);
  /** A hash's fields into `out`, by day, inside the window. */
  const regroup = (h: StoredHash | null, year: number, out: Record<string, Record<string, number>>) => {
    for (const [field, raw] of Object.entries(h ?? {})) {
      const bar = field.indexOf("|");
      if (bar < 0) continue;
      const date = `${year}-${field.slice(0, bar)}`;
      const ms = Date.parse(`${date}T00:00:00Z`);
      const n = Number(raw);
      if (!(ms >= firstDay && ms <= toMs) || !Number.isFinite(n)) continue;
      (out[date] ??= {})[field.slice(bar + 1)] = n;
    }
  };
  const geoDays: Record<string, Record<string, number>> = {};
  yearHashes.forEach((h, i) => regroup(h, years[i]!, geoDays));
  const siteDays: Record<string, Record<string, number>> = {};
  monthHashes.forEach((h, i) => regroup(h, new Date(months[i]!).getUTCFullYear(), siteDays));
  const providerNames: Record<string, string> = {};
  for (const [k, v] of Object.entries(names ?? {})) if (v != null) providerNames[k] = String(v);
  return { geoDays, providerNames, siteDays };
}

/** GEOGRAPHY'S READ — the geo family's days and the tiers' daily fleet `f.cc` (`ccDays`, pivoted by
 *  day) over `GEO_READ_MS`. The geo note's facts and the warm pass's country plan both read through
 *  it, so the countries warmed are the countries a note states (M5). */
export async function geoInputs(nowMs: number, reads: NoteReads): Promise<GeoDaysRead & { ccDays: Record<string, Record<string, number>> }> {
  const from = nowMs - GEO_READ_MS;
  const [{ geoDays, providerNames, siteDays }, tiers] = await Promise.all([
    reads.geoDays(from, nowMs),
    reads.span("1d", from, nowMs),
  ]);
  const ccDays: Record<string, Record<string, number>> = {};
  tiers.buckets.forEach((b, i) => {
    for (const [k, pts] of Object.entries(tiers.series)) {
      const v = pts[i];
      if (k.startsWith("f.cc.") && v != null) (ccDays[utcDayKey(b)] ??= {})[k] = v;
    }
  });
  return { geoDays, providerNames, ...(siteDays ? { siteDays } : {}), ccDays };
}

/** The default reads for ONE note, or one warm pass: the trends store's read client, each hash read
 *  at most once (a History note's span and its days can read the same daily year-hash). */
export function storeReads(nowMs: number, store: HashReader & Partial<Pick<TrendsStore, "mget">> = readStore()): NoteReads {
  const seen = new Map<string, Promise<StoredHash | null>>();
  const once: HashReader = {
    hgetall(key) {
      let p = seen.get(key);
      if (!p) seen.set(key, (p = store.hgetall(key)));
      return p;
    },
  };
  // Dor's devices are sketches read by MGET (R22): a store without it has no device read, and the
  // throw is the note's "no submitter data" (`submittersOrNone`).
  const mget = (keys: string[]): Promise<(string | null)[]> => {
    if (!store.mget) throw new Error("no string reads on this store");
    return store.mget(keys);
  };
  // ONE live window per pass (2026-11-20): every network's Data blocks note in a warm pass reads the
  // same newest window, so the per-network notes cost no read beyond the whole network's.
  let dataWin: Promise<DataWindowRead> | null = null;
  return {
    span: (tier, fromMs, toMs) => readSpan(tier, fromMs, toMs, once, nowMs),
    geoDays: (fromMs, toMs) => readGeoDays(fromMs, toMs, once),
    chainReads: async () => chainReadsOf(await once.hgetall(cursorKeyOf())),
    chain: explorerReader,
    // …but only a window that READ (review, 2026-11-20): a failed or empty read is dropped, so one
    // upstream blip does not cost every network's Data blocks note in the pass.
    dataWindow: () =>
      (dataWin ??= readDataWindow().then(
        (w) => { if (!w.ticks.length) dataWin = null; return w; },
        (e) => { dataWin = null; throw e; },
      )),
    supply: () => readSupply(),
    // The store itself, never the HTTP route; no all-time palette (`years: false`), which no note reads.
    submitters: async (net, fromMs, toMs) =>
      Object.hasOwn(SUBMITTERS, net)
        ? readSubmitters({ hgetall: once.hgetall, mget }, net, { fromMs, toMs }, nowMs, { years: false })
        : null,
  };
}

// ── The catalog the builders and the gate name networks by ─────────────────────────────────────

/** The DAG core's display name as the app shows it (`DAG_CFG` in `src/data/network.ts`, which is
 *  a client module: it imports the store). */
const DAG_NAME = "DAG";

/** catalog id → display name, the DAG core included. Current ids only: a former address is folded
 *  into its network on the read path (`assembleSpan`), so it never needs a name of its own. */
function namesOf(): Record<string, string> {
  return { dag: DAG_NAME, ...Object.fromEntries(METAGRAPHS.map((m) => [m.id, m.name])) };
}
/** A catalog blurb as the model may see it. Blurbs are the networks' own copy (the live
 *  directory's descriptions) and do not follow the house voice: a dash clause becomes a comma and a
 *  sentence holding a word the gate bans ("feeless", "decentralized") is dropped, so the model is
 *  never handed a word it would echo into a rejected note. Empty when nothing is left. */
export function cleanBlurb(blurb: string): string {
  return undash(blurb)
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence.trim() && bannedWords(sentence).length === 0)
    .join(" ")
    .trim();
}

function blurbsOf(): Record<string, string> {
  return Object.fromEntries(METAGRAPHS.map((m) => [m.id, cleanBlurb(m.blurb)]).filter(([, b]) => b));
}

const isNetwork = (id: string) => id === "dag" || METAGRAPHS.some((m) => m.id === id);
/** A subject History can describe: a network, or the unlisted set the sampler measures. */
const isTrendSubject = (id: string) => id === UNLISTED_ID || isNetwork(id);
/** History's subject without its span facet: `dor/span` → `dor` (keys.ts `SubjectKind` "span"). */
const trendBaseOf = (subject: string) => (subject.endsWith("/span") ? subject.slice(0, -"/span".length) : subject);
const RANGE_RE = /^r(\d+)-(\d+)$/;

function rangeOf(span: string): { fromMs: number; toMs: number } | null {
  const m = RANGE_RE.exec(span);
  if (!m) return null;
  const fromMs = Number(m[1]);
  const toMs = Number(m[2]);
  return fromMs < toMs ? { fromMs, toMs } : null;
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
function countryName(cc: string): string {
  try {
    return regionNames.of(cc) ?? cc;
  } catch {
    return cc;
  }
}

type GeoSelection = { cc: string; net?: string } | { isp: string; net?: string };

/** A GEOGRAPHY SELECTION as the builder takes it: a fleet country `cc:XX`, and the subject notes
 *  `<net>/cc:XX`, `isp:<key>`, `<net>/isp:<key>`, whose scope is `dag` or a network this catalog
 *  tracks (`params.ts` validates the request; this says whether the view writes it). Null for
 *  anything else, a network's own note included. */
function geoSelectionOf(subject: string): GeoSelection | null {
  const scoped = isSubjectNote(subject) && subject.includes("/");
  const scope = scoped ? subject.slice(0, subject.indexOf("/")) : undefined;
  if (scope != null && !isNetwork(scope)) return null;
  const tail = scope != null ? subject.slice(scope.length + 1) : subject;
  const cc = CC_TAIL_RE.exec(tail)?.[1];
  const isp = ISP_TAIL_RE.exec(tail)?.[1];
  const at = scope != null ? { net: scope } : {};
  return cc ? { cc, ...at } : isp ? { isp, ...at } : null;
}

/** A Geography subject note's prompt label and display name, SCOPE FIRST (the gate attributes a
 *  sentence's ratios to the names in it): a network's nodes in a country or with a provider, else
 *  the provider itself. The provider is called as its facts call it (`provider`, the builder's
 *  merged stem: "Hetzner Online", never the stored "Hetzner Online GmbH", or the gate finds no fact
 *  label holding the subject and rejects a nameless sentence about it). */
function geoSubjectLabel(sel: GeoSelection, names: Record<string, string>, provider: string | undefined): { label: string; subjectName: string } {
  const what = "cc" in sel ? countryName(sel.cc) : (provider ?? sel.isp);
  if (sel.net == null) return { label: what, subjectName: what };
  const netName = names[sel.net] ?? sel.net;
  // No possessive: "Dor Technologies's" is what the model would copy (final review M2).
  return { label: `${netName} nodes ${"cc" in sel ? "in" : "with"} ${what}`, subjectName: netName };
}

type HyperSelection = { net: string; type: string };

/** A HYPERGRAPH SELECTION as the builder takes it: the subject note `<net>/type:<roleKey>`, a
 *  network's make-up, scoped to `dag` or a network this catalog tracks and spelled as `roleKey`
 *  spells it (one make-up, one key). Null for anything else, a network's own note included.
 *  `dag/type:*` is accepted: the sampler has written `f.type.dag.*` since PR #80. */
function hyperSelectionOf(subject: string): HyperSelection | null {
  if (!isSubjectNote(subject) || subjectKindOf(subject) !== "type") return null;
  const scope = subject.slice(0, subject.indexOf("/"));
  const type = TYPE_TAIL_RE.exec(subject.slice(scope.length + 1))?.[1];
  // The DAG core's groups included (2026-10-30; `f.type.dag.*` is stored since 2026-10-29, PR #80).
  if (!type || !isNetwork(scope) || roleKey({ roles: type.split("+") }) !== type) return null;
  return { net: scope, type };
}

// ── The per-view table ─────────────────────────────────────────────────────────────────────────

/** What one view's builder produced, before the span-length facts are appended. */
interface Built {
  facts: Fact[];
  names: string[];
  blurbs?: string[];
  days?: NotableDay[];
  changes?: NoteChange[];
  setKey?: string;
  driftKeys?: Record<string, string>;
  /** Snapshots only (R71): which question the prompt asks. */
  lead?: NoteLead;
  /** Geography's provider notes: the provider as the facts spell it, the label's to name it by. */
  subjectName?: string;
  /** The organisations the facts name: the gate's actors (`CheckOptions.actors`). */
  actors?: string[];
}

interface Read {
  built: Built | null;
  spanFrom: number;
  spanTo: number;
  /** The windows the note may name (R20): label → seconds, appended as `duration` facts. */
  windows: [string, number][];
  /** The prompt's label and the subject's display name when the read knows them better than the
   *  row's `label` (a Geography subject note names its provider as its built facts spell it). */
  label?: string;
  subjectName?: string;
}

interface Ctx {
  subject: string;
  span: NoteSpan;
  nowMs: number;
  reads: NoteReads;
  names: Record<string, string>;
  blurbs: Record<string, string>;
}

interface ViewSource {
  /** Whether this view writes a note for this subject over this span. */
  accepts(subject: string, span: NoteSpan): boolean;
  /** The prompt's subject label. */
  label(subject: string, names: Record<string, string>): string;
  /** Is this subject the whole network? Its own ratios are then the unattributed ones; any other
   *  subject's carry its name (R39). Hyper and Geography read `dag` as the DAG core, a network;
   *  the ledger and History read it as the whole. */
  whole(subject: string): boolean;
  read(c: Ctx): Promise<Read | null>;
}

const WHOLE = "the whole network";
/** Geography's read: the week its changes are read over, its one-day slack, and the 6 days the
 *  earliest candidate's own week needs before it (R29). */
const GEO_READ_MS = (7 + 1 + 6) * D;
const secondsOf = (fromMs: number, toMs: number) => (toMs - fromMs) / 1000;

type TrendPill = "1h" | "24h" | "7d" | "30d" | "90d" | "1y";
/** History's pills: the tier each is read at — its CHART's own (`ZOOMS`, `src/data/trendWindow.ts`),
 *  so the note's start and end are the chart's (user, 2026-11-27) — its length, and whether it gets
 *  notable days (whose daily read carries a 30-day lead-in before the span, R13). `all` and a
 *  brushed range are their own cases below (a range reads `pickRangeTier`, as its chart does). */
const TREND_PILLS: Record<TrendPill, { tier: Tier; ms: number; daily: boolean }> = {
  "1h": { tier: "5m", ms: H, daily: false },
  "24h": { tier: "5m", ms: WINDOWS["24h"].ms, daily: false },
  "7d": { tier: "1h", ms: WINDOWS["7d"].ms, daily: true },
  "30d": { tier: "1h", ms: WINDOWS["30d"].ms, daily: true },
  "90d": { tier: "1d", ms: WINDOWS["90d"].ms, daily: true },
  "1y": { tier: "1d", ms: WINDOWS["1y"].ms, daily: true },
};
const LEAD_IN_MS = 30 * D;
const isPill = (span: string): span is TrendPill => span in TREND_PILLS;

/** A FAILED `sub:` READ IS NO SUBMITTER DATA, never a failed note (ruling R5): the note is written
 *  as it was before the family existed, without who submitted, rather than going `unavailable`. A
 *  pass that hits it stores the note without organisation or device facts until its next due
 *  rewrite. */
function submittersOrNone(read: Promise<SubmittersWindow | null>, net: string): Promise<SubmittersWindow | null> {
  return read.catch((e: unknown) => {
    console.warn(`[notes] submitters read failed for ${net}, writing the note without it: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  });
}

async function readTrend(c: Ctx): Promise<Read | null> {
  const { span, nowMs, reads } = c;
  // THE SPAN FACET reads the base network's facts in their `shape`: no notable days to caption.
  const subject = trendBaseOf(c.subject);
  const facet = subject !== c.subject;
  let zoom: TrendFactsInput["zoom"];
  let cur: TrendsWindowData;
  let gauges: TrendsWindowData | null = null;
  let daily: TrendsWindowData | null;
  let fromMs: number;
  let toMs: number;

  if (span === "all") {
    // EVERYTHING THE STORE HOLDS, from where measuring began (the History page's leading trim):
    // the window opens years before the first measured day, and those years are not the span.
    zoom = "all";
    const raw = await reads.span("1d", nowMs - WINDOWS.all.ms, nowMs);
    cur = leadingTrim(raw);
    if (!cur.buckets.length) return null;
    fromMs = cur.buckets[0]!;
    toMs = nowMs;
    daily = raw; // its unmeasured years are the (empty) lead-in
  } else {
    const range = isPill(span) ? null : rangeOf(span);
    const pill = isPill(span) ? TREND_PILLS[span] : null;
    if (!pill && !range) return null;
    zoom = pill ? (span as TrendPill) : "range";
    fromMs = range ? range.fromMs : nowMs - pill!.ms;
    toMs = range ? range.toMs : nowMs;
    const tier = pill ? pill.tier : pickRangeTier(fromMs, toMs);
    const len = toMs - fromMs;
    [cur, gauges, daily] = await Promise.all([
      reads.span(tier, fromMs, toMs),
      // The 5-minute tier holds no node count: the gauges are read where they are written.
      tier === "5m" ? reads.span("1h", fromMs, toMs) : Promise.resolve(null),
      // Through today, even for a range that ended before it: what came after says who really stopped.
      pill?.daily || rangeNotableCap(len) > 0 ? reads.span("1d", fromMs - LEAD_IN_MS, nowMs) : Promise.resolve(null),
    ]);
  }
  // The whole daily record, for what a silent span can still say (`trendFacts`): always the unlisted
  // set's, and a network's only when its span is silent, so an active note reads nothing more.
  const silent = trendSilent(subject, cur);
  // WHO SUBMITTED THE DATA, for a network whose updates name it — not in the span facet, which reads
  // the range's shape and states no move.
  const subs = !facet && Object.hasOwn(SUBMITTERS, subject) && reads.submitters ? submittersOrNone(reads.submitters(subject, fromMs, toMs), subject) : null;
  const [history, chainReads, submitters] = await Promise.all([
    subject === UNLISTED_ID || silent ? reads.span("1d", nowMs - WINDOWS.all.ms, nowMs) : null,
    silent ? reads.chainReads() : null,
    subs,
  ]);
  const built = trendFacts({ subject, zoom, span: { fromMs, toMs }, cur, gauges, daily, history, chainReads, submitters, shape: facet, names: c.names, blurbs: c.blurbs });
  return {
    built,
    spanFrom: fromMs,
    spanTo: toMs,
    windows: [["Span length", secondsOf(fromMs, toMs)]],
    // The facts' own spelling (`noteFactsTrend`): the gate cites a ratio by the name in its label.
    ...(subject === UNLISTED_ID ? { subjectName: "Unlisted networks" } : {}),
  };
}

const VIEW_SOURCES: Record<NoteView, ViewSource> = {
  // WHO / WHAT: the fleet's hourly gauges over the last WEEK (user, 2026-10-29: one change range for
  // Hypergraph and Geography); the daily tier over 37 days (a 30-day lead-in, so a start is a start).
  hyper: {
    accepts: (subject, span) => span === "day" && (subject === "all" || isNetwork(subject) || hyperSelectionOf(subject) != null),
    label: (subject, names) => (subject === "all" ? WHOLE : (names[subject] ?? subject)),
    whole: (subject) => subject === "all",
    async read({ subject, nowMs, reads, names, blurbs }) {
      const sel = hyperSelectionOf(subject);
      const span = { fromMs: nowMs - 7 * D, toMs: nowMs };
      const [fleet, daily] = await Promise.all([
        reads.span("1h", span.fromMs, nowMs),
        reads.span("1d", span.fromMs - LEAD_IN_MS, nowMs),
      ]);
      const built = hyperFacts({ subject: sel ?? subject, fleet, daily, span, names, blurbs });
      // The facts speak of the last day and the last week (the span, activity, started / stopped),
      // so each window the note may name is stated.
      const windows: [string, number][] = [["Span length", secondsOf(span.fromMs, nowMs)], ["Day", D / 1000], ["Week", (7 * D) / 1000]];
      // A make-up's note is labelled as its facts name it, and attributed to its network (the gate
      // scopes a sentence's ratios by the network's name in it).
      const netName = sel ? (names[sel.net] ?? sel.net) : "";
      return { built, spanFrom: span.fromMs, spanTo: nowMs, windows, ...(sel ? { label: `${netName} nodes ${comboWords(sel.type)}`, subjectName: netName } : {}) };
    },
  },
  // WHERE: the geo family's days and the tiers' daily country counts. The note's span is the WEEK
  // its changes are read over (now against the measured day nearest 7 days back, within a day),
  // but the READ reaches further (R29): the builder judges each day against the week ending on it
  // (R22), so the earliest day the comparison may use, 8 days back, needs the 6 days before it,
  // or a partial outage at the read's head is judged against itself and becomes the week-ago anchor.
  geo: {
    accepts: (subject, span) => span === "day" && (subject === "all" || isNetwork(subject) || geoSelectionOf(subject) != null),
    label: (subject, names) => {
      const cc = CC_TAIL_RE.exec(subject)?.[1];
      return subject === "all" ? WHOLE : cc ? countryName(cc) : (names[subject] ?? subject);
    },
    whole: (subject) => subject === "all",
    async read({ subject, nowMs, reads, names }) {
      const { geoDays, providerNames, siteDays, ccDays } = await geoInputs(nowMs, reads);
      const ccs = new Set<string>();
      for (const day of [...Object.values(geoDays), ...Object.values(ccDays)])
        for (const k of Object.keys(day)) if (k.startsWith("f.cc.")) ccs.add(k.slice(k.lastIndexOf(".") + 1));
      const sel = geoSelectionOf(subject);
      if (sel && "cc" in sel) ccs.add(sel.cc);
      const countryNames = Object.fromEntries([...ccs].map((c) => [c, countryName(c)]));
      const subjectNote = isSubjectNote(subject);
      const built = geoFacts({ subject: sel ?? subject, geoDays, siteDays, ccDays, providerNames, countryNames, names });
      const spanFrom = nowMs - 7 * D;
      const windows: [string, number][] = [["Span length", secondsOf(spanFrom, nowMs)], ["Week", (7 * D) / 1000]];
      return { built, spanFrom, spanTo: nowMs, windows, ...(subjectNote && sel ? geoSubjectLabel(sel, names, built?.subjectName) : {}) };
    },
  },
  // WHEN (live): the last 24 HOURS of the 5-minute tier against the last week of the hourly one
  // (user, 2026-10-29: "last 24h instead of last 6h" — the same day the vitals band reads).
  ledger: {
    // Its whole network is `all` alone: `dag` here would be the same facts under a second key, so a
    // second identical note an hour (the routes and the client fold `dag` into `all`).
    accepts: (subject, span) => span === "hours" && (subject === "all" || (subject !== "dag" && isNetwork(subject))),
    label: (subject, names) => (subject === "all" ? WHOLE : (names[subject] ?? subject)),
    whole: (subject) => subject === "all",
    async read({ subject, nowMs, reads, names }) {
      const recentFrom = nowMs - 24 * H;
      const weekFrom = nowMs - 7 * D;
      const [recent, week, chainReads] = await Promise.all([
        reads.span("5m", recentFrom, nowMs),
        reads.span("1h", weekFrom, nowMs),
        reads.chainReads(),
      ]);
      const built = ledgerFacts({ subject, recent, week, names, chainReads });
      if (built?.changes) built.changes = await locateRows(built.changes, reads.chain?.() ?? NO_CHAIN);
      return {
        built,
        spanFrom: recentFrom,
        spanTo: nowMs,
        windows: [["Recent window", secondsOf(recentFrom, nowMs)], ["Usual window", secondsOf(weekFrom, nowMs)]],
      };
    },
  },
  // THE BLOCK DAG (the Snapshots view's Blocks register): the blocks each chain accepted over the
  // last 24 WHOLE hours of the hourly tier — the sampler's own `g.blocks` / `m.<id>.blocks`, the
  // series History's Blocks measure draws — and the transfers they carried (`g.tx` / `m.<id>.tx`).
  // ONE NETWORK'S TOO (user, 2026-11-20: the Gate AI card "should respond to the filter" in every
  // register): a network's note reads its own token blocks alone, and a network that accepted none
  // over the span has no note (no model call) — a network running no currency layer among them.
  // The DAG folds into `all` (params), as the ledger's.
  blocks: {
    accepts: (subject, span) => span === "hours" && (subject === "all" || (subject !== "dag" && isNetwork(subject))),
    // The blocks, not "the block DAG": the label is the prompt's Subject, and the model echoed it as
    // the sentence's actor (user, 2026-11-09). The DAG accepts them, as the question says.
    label: (subject, names) => (subject === "all" ? BLOCKS_WHOLE : (names[subject] ?? subject)),
    whole: (subject) => subject === "all",
    async read({ subject, nowMs, reads, names }) {
      const toMs = Math.floor(nowMs / H) * H;
      const fromMs = toMs - BLOCK_NOTE_HOURS * H;
      const { series } = await reads.span("1h", fromMs, toMs);
      // The DAG's blocks are a field of each global's record: a covered hour (`g.ticks`, the store's
      // one marker) without the field read none; an uncovered one was not measured.
      const ticks = series["g.ticks"] ?? [];
      const one = subject === "all" ? null : subject;
      const blocks: Record<string, (number | null)[]> = one ? {} : { dag: ticks.map((t, i) => (t == null ? null : (series["g.blocks"]?.[i] ?? 0))) };
      for (const id of Object.keys(names)) {
        if (one && id !== one) continue;
        const points = id === "dag" ? null : series[`m.${id}.blocks`];
        if (points) blocks[id] = points;
      }
      // Their transfers, counted where the sampler read the transfer lists (`measuredTx`, `x.cov`).
      const transfers: Record<string, (number | null)[]> = {};
      for (const id of Object.keys(blocks)) transfers[id] = measuredTx(series[id === "dag" ? "g.tx" : `m.${id}.tx`], series);
      const built = blocksFacts({ blocks, transfers, names });
      // A network whose token blocks were all zero states nothing: no note rather than one about nothing.
      if (one && !built?.facts.length) return null;
      return { built, spanFrom: fromMs, spanTo: toMs, windows: [["Span length", secondsOf(fromMs, toMs)]] };
    },
  },
  // THE DATA BLOCKS (the Snapshots view's Data blocks register, 2026-11-07): the live window the
  // chamber holds — its newest ticks' exact reads — which networks carried data blocks over those
  // minutes, how many, with how many updates. Read live when the note is written (option 2: no
  // sampled series holds a data-block count).
  data: {
    accepts: (subject, span) => span === "hours" && (subject === "all" || (subject !== "dag" && isNetwork(subject))),
    label: (subject, names) => (subject === "all" ? DATA_WHOLE : (names[subject] ?? subject)),
    whole: (subject) => subject === "all",
    async read({ subject, nowMs, reads, names }) {
      if (!reads.dataWindow) return null;
      // An organisation's NAME, for a network whose submitters are organisations: the names hash, read
      // with the last 24 hours of the `sub:` family (the names are the same in every window).
      const named = SUBMITTERS[subject]?.kind === "organisation" && reads.submitters ? submittersOrNone(reads.submitters(subject, nowMs - 24 * H, nowMs), subject) : null;
      const [w, sub] = await Promise.all([reads.dataWindow(), named]);
      // ONE NETWORK'S (2026-11-20): its own data blocks over the same window, and no note when it
      // carried none — a network running no data layer among them (`dataFacts`' `only`).
      const built = dataFacts({
        ticks: w.ticks, names, keyOf: (id) => (isTracked(id) ? currentIdOf(id) : null), endMs: w.toMs,
        ...(subject === "all" ? {} : { only: subject }),
        ...(sub ? { submitterNames: sub.names } : {}),
      });
      const spanFrom = w.fromMs ?? nowMs;
      const spanTo = w.toMs ?? nowMs;
      return { built, spanFrom, spanTo, windows: [["Span length", secondsOf(spanFrom, spanTo)]] };
    },
  },
  // HOW MUCH, AND WHERE IT SITS (the Supply view, 2026-12-05; the last 30 days since 2026-12-08): the
  // stocks, the holder groups and the last 30 days, all from the view's own answer (`readSupply`) —
  // the figures the Issued and removed card, the band and the explorer state. The plant is read
  // whole: one subject, `all`.
  supply: {
    accepts: (subject, span) => span === "hours" && subject === "all",
    label: () => SUPPLY_WHOLE,
    whole: () => true,
    async read({ reads, names }) {
      if (!reads.supply) return null;
      const s = await reads.supply();
      if (!s?.month) return null;
      const built = supplyNoteFacts({ stocks: s.stocks, holders: s.holders, month: s.month, names });
      // The span's hour edges: `to` is the last global before the end edge, so the edge is the next hour.
      const spanTo = Math.ceil(s.month.to.ts / H) * H;
      const spanFrom = spanTo - s.month.hours * H;
      return { built, spanFrom, spanTo, windows: [["Span length", secondsOf(spanFrom, spanTo)]] };
    },
  },
  // HOW IT CHANGED: the pill's (or the brushed range's) span at its chart's tier, the hourly gauges
  // beside a five-minute read, and for the long pills the daily tier the notable days are picked from.
  trend: {
    // …or a network's SPAN FACET (`<net>/span`, keys.ts), over a pill only: a brush has its own note.
    accepts: (subject, span) =>
      subject.endsWith("/span")
        ? (isPill(span) || span === "all") && isTrendSubject(trendBaseOf(subject))
        : (isPill(span) || span === "all" || rangeOf(span) != null) && isTrendSubject(subject),
    label: (subject, names) => {
      const base = trendBaseOf(subject);
      return base === "dag" ? "the hypergraph" : base === UNLISTED_ID ? "the unlisted networks" : (names[base] ?? base);
    },
    whole: (subject) => trendBaseOf(subject) === "dag",
    read: readTrend,
  },
};

/** Whether a note exists for this request at all: the view's own subjects and spans, never an
 *  unlisted network (its identity is unknown; the model would invent one). */
export function noteSupported(view: NoteView, subject: string, span: NoteSpan): boolean {
  return VIEW_SOURCES[view]?.accepts(subject, span) ?? false;
}

/** The geo builder's countries and providers (`noteMarks.ts`); every other view names none. */
const subjectsOf = (built: object): NoteNamed[] => ("subjects" in built && Array.isArray(built.subjects) ? (built.subjects as NoteNamed[]) : []);

export interface NoteFacts {
  facts: Fact[];
  /** Every name the gate strips and scopes by. */
  names: string[];
  /** The countries and providers among those names, by kind (geo only), for the card's marks. */
  subjects?: NoteNamed[];
  /** "<name> is: <blurb>" lines, shown to the model beside the facts (never as facts). */
  blurbs: string[];
  days: NotableDay[];
  changes: NoteChange[];
  spanFrom: number;
  spanTo: number;
  /** The prompt's subject label ("the whole network", "the hypergraph", a network, a country, or a
   *  subject note's scope-first label: "USDC.dag nodes in Germany", "USDC.dag nodes running L0
   *  and cL1"). */
  label: string;
  /** The subject's display name when it is one network, one country or one provider (a scoped
   *  subject note's is its network's), absent for the whole network: the gate reads a sentence
   *  naming no one as speaking of it (R39). */
  subjectName?: string;
  /** Which QUESTION the prompt asks, not the subject's shape: a subject note's kind
   *  (`subjectKindOf`) asks a country, a provider or a make-up its own question; every other note,
   *  the warmed fleet country `cc:XX` included, is "view" and asks its view's question. */
  kind: SubjectKind;
  /** Hyper `all` only: the networks with nodes (the warmer rewrites the digest when it changes). */
  setKey?: string;
  /** Hyper `all` only: what the warm pass compares a note against (`HyperFacts.driftKeys`). */
  driftKeys?: Record<string, string>;
  /** Snapshots only (R71): "change" when a pair moved, else "now" — the prompt's question follows. */
  lead?: NoteLead;
  /** The organisations the facts name (History's and the Data blocks' DED notes): the gate's
   *  ACTORS, so a share or a change is said only of the organisation it belongs to. */
  actors?: string[];
}

/** THE FACTS FOR ONE NOTE: that view's reads, its builder, and the span's length. Null when the
 *  request is not one a note exists for, or the builder has nothing to describe. */
export async function factsFor(
  view: NoteView, subject: string, span: NoteSpan, nowMs: number,
  reads?: NoteReads,
): Promise<NoteFacts | null> {
  const row = VIEW_SOURCES[view];
  if (!row?.accepts(subject, span)) return null;
  const names = namesOf();
  const r = await row.read({ subject, span, nowMs, reads: reads ?? storeReads(nowMs), names, blurbs: blurbsOf() });
  if (!r?.built) return null;
  const { built } = r;
  const subjectName = r.subjectName ?? (row.whole(subject) ? undefined : row.label(subject, names));
  return {
    facts: [
      ...built.facts,
      ...r.windows.map(([label, s]) => fact(label, s, "duration")),
      // A brushed range's first and last UTC day (the Range card's title), so the note may name
      // them (`spanWords`; the gate accepts a date only when a date fact holds it).
      ...(rangeOf(span) ? [fact("Span start", r.spanFrom, "date"), fact("Span end", r.spanTo - 1, "date")] : []),
    ],
    names: built.names,
    ...(subjectsOf(built).length ? { subjects: subjectsOf(built) } : {}),
    blurbs: built.blurbs ?? [],
    days: built.days ?? [],
    changes: built.changes ?? [],
    spanFrom: r.spanFrom,
    spanTo: r.spanTo,
    label: r.label ?? row.label(subject, names),
    // A COUNTRY IS ASKED THE COUNTRY'S QUESTION, the warmed fleet country (`cc:XX`) too (user,
    // 2026-11-03, reading "Hosting held steady across 5 countries" on Germany's card): Geography's own
    // question asks the whole network's count and the places that moved, which a country note answered
    // with the network's figures. Its facts are the country's place in the whole network, which is what
    // the country question asks for.
    kind: isSubjectNote(subject) || subjectKindOf(subject) === "country" ? subjectKindOf(subject) : "view",
    ...(subjectName != null ? { subjectName } : {}),
    ...(built.setKey != null ? { setKey: built.setKey } : {}),
    ...(built.driftKeys != null ? { driftKeys: built.driftKeys } : {}),
    ...(built.lead != null ? { lead: built.lead } : {}),
    ...(built.actors?.length ? { actors: built.actors } : {}),
  };
}
