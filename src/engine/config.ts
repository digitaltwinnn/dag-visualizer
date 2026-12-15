// Central configuration — PURE STATIC DATA the app is parameterized by: API endpoints, the
// palette mirror, the metagraph catalog, and data-polling tuning. Nothing else lives here.
//
// The structural principles (kept deliberately, see also CLAUDE.md → "Engine layer rules"):
//   • NO math and NO derived tables here — per-view layout geometry + layout math live in ONE
//     domain module per view: src/engine/domain/hyperLayout.ts, ledgerLayout.ts, geoLayout.ts.
//   • NO UI copy here — display strings live UI-side (e.g. src/data/ledgerLayers.ts); picks and
//     scene objects carry ids only.
//   • Groups are single-concern: POLL is data cadence/retention, COLORS is the palette mirror.

// The Constellation mainnet's host set: the block explorer, the two load balancers and the DAG
// Explorer directory.
export interface Hosts {
  /** Block-explorer API (snapshot reads, node-params). */
  be: string;
  /** Global L0 load balancer — cluster info, raw global snapshots. */
  l0: string;
  /** DAG L1 load balancer — cluster info. */
  l1: string;
  /** The DAG Explorer metagraph directory. */
  directory: string;
}

export const HOSTS: Hosts = {
  be: "https://be-mainnet.constellationnetwork.io",
  l0: "https://l0-lb-mainnet.constellationnetwork.io",
  l1: "https://l1-lb-mainnet.constellationnetwork.io",
  directory: "https://production.dagexplorer-api.constellationnetwork.net/mainnet",
};

/** DAGScan's public API (a community explorer, third-party): the wallet labels the Supply view's
 *  holder groups read. Labels only — every balance is read from `HOSTS.be`. */
export const DAGSCAN_API = "https://api.dagscan.io";
/** DAGScan's site, which the cards that credit its labels and queue link to. */
export const DAGSCAN_SITE = "https://dagscan.io";
/** The protocol's own source, where the team list and the locked set the Supply view reads are named
 *  (`supplyFacts.TEAM_WALLETS`, `LOCKED_ADDRESSES`): the Holders cards credit it as their source. */
export const TESSELLATION_SOURCE = "https://github.com/Constellation-Labs/tessellation";
/** The chains Constellation's own bridge carries $DAG to, as its docs list them
 *  (docs.constellationnetwork.io/bridge/tokens-and-wallets, read 2026-12-07): one row per chain, the
 *  $DAG token's contract there. The Bridge's DAG wallets are DAGScan's "Bridge" labels. Ethereum is
 *  back (user, 2026-12-15, over 2026-12-07's "Drop eth"): its WDAG is paid out by the same Safe as on
 *  Ink and Base (0x38Ec515F…), from the same reserve wallet, with the same 0.5% fee — a 43,437.72828
 *  $DAG deposit into the hot wallet on 2026-12-13 left that Safe on Ethereum as 43,220.5396386 WDAG
 *  plus a 217.1886414 fee — and without it the bridge's native $DAG and the wrapped $DAG it issued do
 *  not reconcile (`docs/superpowers/specs/2026-12-15-bridge-sources-design.md`). */
export const BRIDGE_CHAINS: readonly { readonly name: string; readonly token: string }[] = [
  { name: "Base", token: "0xEcFf4D80f54CF55c626E52F304a8891645961e72" },
  { name: "Ink", token: "0x1467d31ab00F986d0e0e764365d999972289CD03" },
  { name: "Ethereum", token: "0x2E3CFE45E3EE7C017277f22e35d2f29edC99d570" },
];

// The STATIC mirror of the structural colour tokens in app/globals.css (`:root`). These three values
// equal --primary / --core / --background respectively.
//
// ⚠️ globals.css is the SINGLE SOURCE OF TRUTH. The live 3D scene does NOT read these — it reads the
// actual CSS tokens at boot via src/engine/sceneColors.ts (readSceneColors), so the rendered scene
// always matches the stylesheet. This mirror exists ONLY for the one place that needs a static hex
// with no DOM available: the data/palette layer (src/data, src/palette — SSR + bake scripts).
// sceneColors does NOT fall back to it — readColorToken throws if a token doesn't resolve, rather
// than silently substituting an off-palette hex. Keep it in sync with globals.css; the Engine logs a
// dev-mode warning if the live tokens ever drift from these (see Engine constructor). Scene-only
// derived tones (the geo hologram, node-dim, etc.) are NOT here — they're derived from these bases in
// sceneColors.ts, since nothing outside the DOM scene needs them.
// These are the RESOLVED sRGB values of the oklch tokens (what the browser actually renders — the
// HUD already uses them). NB: they differ slightly from the aspirational hex in the globals.css
// comments (e.g. --primary's oklch resolves to 0x53f2f2, a touch greener than the "#2af5ff" note) —
// the token is canonical, so these mirror the token, not the comment. Update both together if a token
// changes; the Engine dev-warns on drift.
export const COLORS = {
  core: 0x53f2f2,    // = --primary   (accent cyan — the DAG spine)
  dagCore: 0x618df3, // = --core      (DAG hypergraph-core blue — ONE hue; L0/L1 not distinguished)
  bg: 0x010207,      // = --background (scene clear colour)
};

// Fallback hub colour for a metagraph the config doesn't know yet (one not in METAGRAPHS).
export const DEFAULT_META_COLOR = 0x8affc1;

export interface MetaConfig {
  name: string;
  ticker: string;
  color: number;
  id: string;
  /** Addresses this network used BEFORE its current `id`, oldest first. A metagraph's id is its
   *  state-channel address, and a re-registration gives it a new one; listing the old ones here
   *  is what keeps it one network with one history (`src/net/lineage.ts`). */
  formerIds?: string[];
  /** RETIRED (user, 2026-10-07: "inactive networks … will be removed … how can we ensure that we
   *  can still view these networks in trend view history etc and keep their colors"). The UTC date
   *  a network stopped (YYYY-MM-DD). A retired row is NEVER deleted — it keeps the network's name,
   *  ticker, colour and history (`src/net/catalogKeeps.test.ts` fails if a row disappears); it only
   *  stops being read: the trends sampler and the live poll skip it (`src/net/lineage.ts`). History
   *  still lists it, tagged "retired", and the raw log still pages its chain. To retire a network,
   *  add this date to its row — nothing else. */
  retiredAt?: string;
  blurb: string;
}

// The real mainnet metagraphs (source: dagexplorer). Each pulls live snapshots via its id. Keep
// this list in sync with the live route's directory — there is no baked copy to diff it against
// (data/metagraphs.json was deleted deliberately), so a metagraph the directory lists and this
// file doesn't is only visible as a raw address in the UI. `scripts/bake-brand-hues.ts` now reads
// that same live directory, so re-running it is the other half of adding a row here.
export const METAGRAPHS: MetaConfig[] = [
  // ⚠️ BioFi was MISSING here while the live route listed it (found 2026-08-12), and the symptom
  // is what "keep this in sync" is guarding: HyperExplore renders `metagraphById(m.id)?.name ?? m.id`,
  // so its row read as a raw address next to ten real names. `color` is only the SEED
  // for `configPins()`, which the baked `data/brand-hues.json` overlay shadows for every listed
  // metagraph (`identityPins()` — brand WINS), so it is inert wherever a bake exists: BioFi's
  // identity is the baked `#00c050`, not this pink, exactly as every other row here diverges from
  // its own brand read. `blurb` is likewise the route's own `description`, the fallback shown only
  // until `/api/metagraphs` answers.
  // ⚠️ …AND THEN ITS ID WENT STALE (found 2026-10-02 — user: "it could be a new metagraph is also
  // registered but just not 'baked' by us yet"). BioFi's first chain (`DAG2JaVh5…`) stopped on
  // 2026-08-16 and a NEW chain began on 2026-09-18 under a new address, which is the one the live
  // directory lists. With the old id baked here, every surface keyed on the catalog — the
  // Snapshots lanes, the anchor log, the exact-read decode, the trends sampler — read BioFi's
  // snapshots as `unlisted`, while the route-driven surfaces (the filter, the Hypergraph hub)
  // showed it by name. A re-registered metagraph is a NEW id: move the old one to `formerIds`
  // (so its history stays the network's — `src/net/lineage.ts`) and re-key `data/brand-hues.json`. The Engine warns in dev when the live directory lists an id
  // this catalog does not (`_publishMetaList`).
  { name: "BioFi",               ticker: "BIOFI",    color: 0xed9bf4, id: "DAG6A8Dw78yWv9z8pHqjJ4JVwSqq9V9Ha7CRUQnY",
    // Oldest first. The SECOND address is a two-snapshot chain begun 2026-09-09 (snapshots 0 and 1,
    // then silence) and signed by BioFi's own node `9002807a9913` (135.181.37.178, which signs the
    // current chain too) — found 2026-10-08 as History's only "unlisted" snapshots in a month.
    formerIds: [
      "DAG2JaVh5yYiPCGLLEFi6tfkKk77WA4FzivVdBek", // its first chain, 2026-07-17 → 2026-08-16
      "DAG3eCKB9FgkjM3s8yoCJzGtp8niQ4WqTxhzun7s", // a short restart, 2026-09-09 (two snapshots)
    ],
    blurb: "A utility token uniting an ecosystem focused on safeguarding personal data and protecting users from fraud." },
  { name: "Digital Evidence",    ticker: "DED",      color: 0x36e29a, id: "DAG0eQr94qUQSUhmYGNXt6CoBKWu5K6htvRMGC6M",
    blurb: "DoD-vetted data-fingerprinting as a service — immutable proof of data authenticity, anchored to the Global L0." },
  { name: "Cyberlete",           ticker: "LEET",     color: 0xff7ad9, id: "DAG0rgR8sdn8u2YBYb5Ftjy4zmuqUX3v9XsE2j94",
    blurb: "A competitive-gaming metagraph turning player performance into verifiable on-chain rewards." },
  { name: "PacaSwap",            ticker: "SWAP",     color: 0xffd166, id: "DAG7X5idd4aLfp4XC6WQdG1eDfR3LGPVEwtUUB2W",
    blurb: "A decentralized exchange metagraph for swapping Constellation-ecosystem assets." },
  { name: "USDC.dag",            ticker: "USDC.dag", color: 0x2a9df4, id: "DAG0S16WDgdAvh8VvroR6MWLdjmHYdzAF5S181xh",
    blurb: "A USDC representation issued as a metagraph for fast, feeless transfers on the Hypergraph." },
  { name: "The Upsider AI",      ticker: "UP",       color: 0xff9f5b, id: "DAG7Ghth1WhWK83SB3MtXnnHYZbCsmiRTwJrgaW1",
    blurb: "An AI-insights metagraph validating and settling its data on the Global L0." },
  { name: "National Digifoundry", ticker: "NDT",     color: 0x6be0ff, id: "DAG06z64ifT2HzXoHfMexRfrcnpYFEwMqjFiPKze",
    blurb: "A government & enterprise digital-infrastructure metagraph built on Constellation." },
  { name: "Toughbook Connect",   ticker: "TBC",      color: 0x9b8cff, id: "DAG6oJ5BgUbxjeSYKxgjT1YEUZ3QBS1MN5XkstfT",
    blurb: "Rugged-device connectivity & telemetry validated through a dedicated metagraph." },
  { name: "Common Crawl",        ticker: "CMC",      color: 0x8affc1, id: "DAG7fwxZJpqBpXeHqjomVkvUfC9NgZeQ11qjmB5e",
    blurb: "Open web-crawl data, validated and anchored to the Hypergraph for provenance." },
  { name: "El Paca",             ticker: "PACA",     color: 0xffe066, id: "DAG7ChnhUF7uKgn8tXy45aj4zn9AFuhaZr8VXY43",
    blurb: "A community rewards metagraph — its own token and reward logic, secured by the Global L0." },
  { name: "Dor Technologies",    ticker: "DOR",      color: 0xff5a3c, id: "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM",
    blurb: "Foot-traffic & commerce data from the Dor Traffic Miner, validated on its own metagraph." },
];


// Data polling cadence + retention (was `VIS`, renamed: this group is DATA tuning, not visuals).
export const POLL = {
  maxSnapshots: 50,        // how many global snapshots to keep in the stream (also caps the
                           // LiveStrip bar count — the strip fills with this whole retained window)
                           // 50 since 2026-11-19 (user: "Why did we decide on 52 blocks? Why not 50?" —
                           // 52 had no recorded reason); the block window and the Data blocks note read it.
  pollMs: 5000,            // how often to poll for new snapshots — 4000 until 2026-10-25 (user:
                           // "5s and 30s … are more common values"); global snapshots land every
                           // ~4–30s, so a poll is at most 5s behind the newest
  clusterMs: 30000,        // how often to refresh validator membership — 25000 until the same day
  metaRefreshMs: 5 * 60_000, // /api/metagraphs re-pull — matches the route's 5-min revalidate.
                           // ONE home (2026-08-31): Engine.metaTimer and the pulse strip's FEEDS
                           // row both read it, so a cadence retune can't leave the liveliness
                           // instrument deriving STALE from a stale interval (rule 10 by drift).
  trendsMs: 5 * 60_000,    // /api/trends re-pull — matches that route's s-maxage=300. Same
                           // one-home rule: useTrendsWindow's TTL/refresh and its FEEDS row
                           // both read it.

  // Per-metagraph snapshot history (the shared data layer behind the ribbon's
  // derived DAG fee and the Snapshot DAG / ledger view).
  metaSnapSeed: 60,        // snapshots fetched per metagraph on first load (history);
                           // deep enough that fast metagraphs cover the visible ribbon
  // Snapshots fetched per metagraph on EACH live poll (newest). Must cover the fastest
  // metagraph's output between polls — Dor is extreme: it has put 83 snapshots into ONE global
  // tick (~26 per 4s poll). A small tail made the app miss most of them and mislabel them as
  // "unlisted" anchors. 50 leaves comfortable margin over the worst observed burst so the anchor
  // count stays accurate (an under-count is what inflated the unlisted gap).
  metaSnapTail: 50,
  metaSnapBuffer: 160,     // max snapshots retained per metagraph (rolling) — deep for fast ones
  anchorIndexMax: 400,     // max global-tick timestamps kept in the anchor index
};
