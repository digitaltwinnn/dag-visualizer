# app/api

> 2026-11-07 — `app/api/snapshot/cachedExact.ts` holds the exact read's fetcher and its day-long
> `unstable_cache` (moved out of `[ordinal]/route.ts`, which stays route exports only), so the Data
> blocks note's live-window reader (`app/api/notes/dataWindow.ts`, 50 ticks, 8 in flight) and the
> route fill ONE cache per ordinal. The notes' hourly warm (`warm.ts`) writes four kinds now: the
> ledger's, the block DAG's, the data blocks' (`data:hours`, `KIND_TIMING.data` = the ledger's clock)
> and History's 24h. Cost of the data note: one model call an hour plus up to 50 exact reads, most of
> them already cached by visitors' tabs (3.5 s cold, measured locally). — working notes

The server-side routes.

Split out of the root `CLAUDE.md` (2026-08-31) so it loads when you work here rather
than on every session. The root file holds what this is, the twelve rules, run & test,
the architecture map and the dev workflow; **its rules govern this file too**.

## Data — server-side routes

Metagraph cluster endpoints are plain HTTP on custom ports with **no CORS**, so the browser can't fetch
them — but the Next Node server can.

Every route reads the mainnet hosts (`HOSTS`, `src/engine/config.ts`). ⚠️ **A static-path GET that
reads nothing of its request calls `connection()`** (`/api/metagraphs`, `/api/geo`, `/api/live`,
`/api/live/clusters`, `/api/archive`, `/api/node-names`, `/api/network/unlisted`): it keeps the route
per-request (`ƒ`) — without it a `revalidate` export would prerender it at build — and the CDN caches
it by its own `Cache-Control`. Never `dynamic = "force-dynamic"` for that: in Next 16 it sets
`fetchCache = 'force-no-store'`, which bypasses every `unstable_cache` the route leans on. A test
calling such a handler mocks `connection` (`app/api/live/routes.test.ts`): it throws outside a
request scope. ⚠️ **Every store key embeds the fixed `mainnet` segment** — one constant, `STORE_NS`
in `app/api/trends/keys.ts`, which the notes, submitters and views keys import; the store is shared with production and
holds years of history under it, and the four `keys.test.ts` files (trends, notes, submitters, views) pin the strings.

- **`/api/metagraphs`** lists the directory, fetches each cluster's info server-side, geolocates IPs,
  computes identity hues, and returns `{ metagraphs, geo }`. **On failure it answers an honest 503** —
  no pre-baked fallback; the client keeps its last good data and re-pulls next cycle. The inner fetches
  are `no-store`, which alone would make the route dynamic, so the live fetch is wrapped in
  `unstable_cache` at a 5-minute revalidate (was 10 — halved 2026-08-14: a node-set restart read as "unknown node" for most of a cycle) (throwing on an empty result keeps a blip from being
  cached). A `maxDuration` and a per-fetch timeout keep a slow cluster LB from blowing the function
  budget.
  **A layer whose listed address does not answer is asked of a PEER** (`metagraphs/peerRoster.ts`,
  2026-11-23): the directory lists one address per layer, usually one of the network's own nodes,
  and when that node's layer process is down the roster read failed and the layer came back empty —
  BioFi's listed L0 node answered 502 while its other two nodes sealed snapshots, and every surface
  read "cL1 only". `clusterNodes` answers `null` on a failed read (not an empty list), and the
  machines the answering layers named are tried on the failed layer's own port, up to three, 2.5 s
  each. A layer no peer answers for is still unread and drawn as no nodes; the declared `layers` is
  what says it exists.
- **`/api/live`, `/api/live/globals`, `/api/live/meta/[id]`, `/api/live/clusters`** (2026-10-25) are the
  shared live feed: one upstream read serves every tab (design:
  `docs/superpowers/specs/2026-10-25-shared-live-feed-design.md`). `/api/live` is the assembled
  answer (12 globals, each chain's newest `POLL.metaSnapTail`, the unlisted chain ids, `failed`) at
  `public, s-maxage=4, stale-while-revalidate=2`; `/globals` and `/meta/[id]` are the catch-up reads at
  the same header; `/clusters` is the L0 + L1 node lists at `s-maxage=25, stale-while-revalidate=5`.
  Each body carries `memoAgeMs`, which with the edge `Age` header dates the data (the client's
  `dataTime`). **Every window is derived from the client's poll in ONE home**, `windows.ts`
  (2026-10-25 — the routes held a second copy of the cadence, and the cluster poll moved 25 → 30s
  under them): the edge a little under the poll (4s for the 5s feeds, 25s for the 30s one), the
  memo at most 5s, because the two caches STACK — the oldest answer a tab can get is memo + edge +
  stale-while-revalidate, 10s and 35s today (`worstAgeMs`, tested). Each route holds a
  **module-level memo** (`upstream.ts`) that checks its own
  timestamp and shares one in-flight promise between concurrent misses;
  never `unstable_cache`, whose revalidate is too coarse for a 4 s window. The memo drops an expired
  entry when it is read and sweeps expired entries once it holds more than 256. **`?limit=` rounds UP
  to a fixed ladder** (`limit.ts`'s `clampLimit` — the client's own limits, `META_LADDER` derived from
  `POLL` and the catch-up's growth, `GLOBALS_LADDER` = {12, `POLL.maxSnapshots`}), so an odd caller
  costs a few extra records, never a fresh upstream read and a memo entry of its own. **A miss runs
  its reads in parallel** — globals, the unlisted list and the listed chains at once, the unlisted
  chains as soon as their list lands — so its worst case is two 4 s upstream timeouts, under the
  client's 10 s abort. An upstream failure of the
  global read (or an empty cluster list) is a **503 with `no-store`**, so a blip is never cached; a
  failed chain read leaves the answer 200 and lists the chain in `failed`, and a failed unlisted-list
  read marks it with the `"@unlisted"` entry. `/api/live/meta/[id]` is **not an open proxy**: the id
  must be a tracked chain or a listed unlisted one, else 404 with no upstream read (503 when the
  unlisted list itself cannot be read).
- **`/api/geo`** serves the validator IP→geo map live (cached 1h, 503 on failure) so the globe plots
  from one request; the client-side resolver fills any misses.
- **`/api/trends`** serves tiered timeseries windows (`?window=24h|7d|30d|1y|all`) assembled
  from Upstash Redis; **`/api/trends/tile/[tier]/[unit]`** (2026-09-10) serves one calendar
  unit of a fine tier — a day of 5m buckets (`/tile/5m/2026-09-08`) or a month of hourly ones
  (`/tile/1h/2026-08`) — the range zoom's map-tile reads: user ranges are snowflakes, their
  units are shared, and a COMPLETE unit is immutable history shipped with a year of s-maxage
  (one Upstash read per CDN region ever — how keep-forever retention stays readable without
  touching the read-bandwidth watch-item). **Every tier keeps forever since 2026-09-10**
  (TTL_S all-null; the finite era's pending expiries were PERSISTed away one-time); history's
  FLOORS — where fine grain begins to exist — live in `src/data/trendWindow.ts` TIER_SINCE; **`/api/trends/sample`** is the Vercel-Cron sampler (15 min,
  `CRON_SECRET` auth) that pages the explorer stream since a Redis cursor and
  merge-writes 5m/1h/1d hash tiers. The cursor hash also keeps `read.<id>`, when a run last read
  each catalog chain, new records or none: the cursor itself only moves on a record, so this is the
  one thing that tells a silent chain from a failed one (a note states silence only past it,
  `chainReadThrough`). It also samples the UNLISTED chains — the explorer's `/currency`
  list less every tracked address — for their own counts, outside the fee/size floors, marking the
  buckets it measured them in with `u.cov` (History's unlisted figure is measured, not derived).
  **The largest global snapshot** (`g.anchorsMax`, 2026-11-02): each bucket's widest
  `metagraphSnapshotCount`, a field of the global's own record, so `fill` writes it too.
  **A notable row's exact snapshot is found when its note is written** (`app/api/notes/snapshotAt.ts`,
  2026-11-02): the store keeps the largest global and a chain's widest gap per bucket, never which snapshot it was, so the explorer is read by ordinal, best effort, and a row that cannot be resolved keeps
  its network. Nothing new is stored in the trends family.
  **Transfers** (2026-11-04): the DAG's own (`g.tx` / `g.txAmt` in DAG / `g.txFee`) and each
  chain's token (`m.<id>.tx` / `.txAmt` in its own token / `.txFee`), read from the explorer's
  transfer lists for exactly the snapshot ordinals the walks beside them passed — a list keys a
  transfer by the snapshot that sealed it — on their own cursors (`x`/`xTs`, `x.<id>`/`xTs.<id>`),
  so a failed transfer read never stalls the spine or a chain's snapshots. `x.cov` (a `set`
  marker) is the buckets the DAG list was read for: before it shipped, transfers are NOT MEASURED,
  and `fill --from=2025-05-20 --to=<yesterday> --recompute --transfers` writes the past (every
  fill walks them too; a `rebuild` does not — follow one with that fill). The deploy day's daily
  bucket is the cron's partial count until that fill runs.
  **Delegated stake** (2026-11-04, `stake.ts`): once an hour, on its own `f.stake` slot, the
  Global L0's registry (`/node-params`) as `f.stake` / `.live` / `.delegations` / `.validators`
  in the hourly and daily tiers, and each validator's reading in its own keep-forever family
  `stake:mainnet:{YYYY-MM}` with names in `stake:mainnet:validators` (`keys.ts` `stakeSlotOf`).
  No upstream keeps the registry's past, so stake begins the day it shipped. Nothing reads either
  yet beyond History's RAW records.
  **Where the fleet runs has its own key family** (2026-10-27): once an hour, beside the fleet
  gauges, the sampler stores the whole fleet and each network by country and by hosting provider
  into `geo:mainnet:{YYYY}` (day buckets, `f.cc.*` / `f.isp.*`, `fleetGeo.ts`), with provider names
  in `geo:mainnet:isp` and the fleet by city and provider in `geo:mainnet:sites:{YYYY-MM}` (`f.site.*`,
  2026-10-31, each network's nodes added up, one hash per month since a note reads a week of it). ⚠️ **It lives outside `t:mainnet:*` on purpose:** a rebuild wipes that prefix
  and a location gauge can never be re-derived, and `/api/trends` ships every series a tier hash
  holds, so ~50 location series a day would ride every History payload undrawn. Nothing reads it
  yet; it exists so Geography has a past when something does (the AI notes design).
  **The DAG's nodes are tallied like a metagraph's** (since 2026-10-29): `f.nodes.dag`,
  `f.layer.dag.<role>` and `f.type.dag.<key>` all come from ONE read of its two validator clusters,
  merged by the live Hypergraph's own rule (`src/data/dagCore.ts`) and tallied by the one tally
  every network uses (`fleetTally.ts`), so the DAG's stack sums to its line. Two small
  `cluster/info` reads an hour; a failure is logged and leaves `f.nodes.dag`, `f.nodes` and the
  DAG's layer and type fields ABSENT for that sample (one field, one definition — never a
  fallback to a smaller count), the rest of the fleet still written. Before 2026-10-29
  `f.nodes.dag` is the geo map's LOCATED validators, so the stored series steps up once there.
  The FLEET-WIDE `f.layer.<role>` lines are metagraph-only. `typeBands` is null for every bucket
  before the first sample, so the DAG plane's stack starts where the data does.
  ⚠️ **A PRESENCE MARKER MUST NOT BE A COUNTER.** The read route zero-fills an absent ADD field in
  every covered bucket (an honest "measured, none"), so a marker classed as a counter reads 0 where
  it is missing — the same value it has where it is present. `u.cov` is classed `set` in
  `merge.ts` `opOf` for exactly that reason; any new marker must be too. Spec:
  `docs/superpowers/specs/2026-09-05-trends-timeseries-design.md` — the key/field grammar,
  command budget, honesty rules (null = not measured, 0 = measured none; `g.ticks` is the
  coverage marker) and the Upstash usage contract (single region, eviction OFF, read-only
  token on the read route) live there. The pure modules beside the routes are the
  specification-by-test (keys/merge/bucketing/fetchSince/runSample/assemble).
  **`scripts/rebuild-trends.ts` is the recovery tool — and the ONLY store-repair route**
  (user, 2026-09-10: "use existing sweep functionality … even if it replays a day"): a
  whole-day replay beats any surgical write, because the sweep rebuilds the day from the
  chain's own records and is authoritative over whatever it overwrites. Never hand-write store
  fields. **One verb, `fill`** (user, 2026-10-30: "fill buckets, resilient, and with the ability
  to make data fixes or partial reloads if needed but not as the default"; the design is
  `docs/superpowers/specs/2026-10-30-trends-fill-design.md`, the pure decisions
  `app/api/trends/fillPlan.ts`): `fill --from=<day>` extends history backward in ONE walk —
  catalog chains, unlisted chains, floors, the global spine and the unlisted coverage marker —
  deriving its own end (the store's oldest covered day, recomputed whole); `fill --from --to
  --recompute` is the DATA FIX, rewriting covered days (`--chain=<prefix>` for one chain's own
  fields); `rebuild --days=N` (≤ 400) is the wipe-and-rebuild and the bootstrap of an empty store,
  `wipe` the wipe alone, both asking first. A fill checkpoints and resumes by itself, retries every
  read and write, takes NO sampler lock (a cursor pre-flight refuses while the cron is still inside
  the span) and never touches a cron cursor or today. ⚠️ The explorer's cursors are CRAFTABLE but
  two-dialected: global `{created_at, ordinal}`, currency `{hash}`, and a crafted cursor lands ON
  its record where server-issued ones are exclusive. ⚠️ **The explorer's paged global list has a
  FLOOR the per-ordinal endpoint does not** (2026-10-30): nothing older than 2025-05-20 pages,
  while ordinal 1 (2022-09-28) is served on its own. The global spine is History's coverage
  marker (`g.ticks`), so days below that floor stay uncovered however many chains a fill walked
  — the store holds the metagraph chains back to 2024-07-01, and History shows from 2025-05-20,
  **accepted as History's start** (user, 2026-10-30: fetching the spine per ordinal would be
  millions of calls); the fill says so in its dry run and its summary. Fleet gauges aren't backfillable (no upstream
  history exists). **Cron fires on the production
  deployment only; previews share the store read-only** — `CRON_SECRET` is deliberately absent
  from the Preview scope and the sampler fails closed. Self-heal: the cursor lives in Redis, a
  catch-up reaches 30K records per chain (~a day of DOR); beyond that the gap is ACCEPTED
  (rule 10) and `fill --from=<day> --to=<day> --recompute` repairs. A chain the store has never read (a new network, or a
  network's new address) is read back to its FIRST snapshot within the same depth
  (`fetchSince.ts`), not just its newest page. The History view (`/trends`) is the read route's
  consumer.
- **`/api/submitters`** (2026-11-27) is the READ route for who sent a network's data blocks: `?net=` (DED or
  Dor, anything else 400) with either `window=24h` (the 24 whole hours ending at the CURRENT
  hour — anchored at now, so a stalled sampler's missing hours read as not measured, never days-old
  figures as the last 24 hours) or `from`/`to` epoch ms (within ten years), each ON AN HOUR EDGE —
  anything else is a 400 `no-store` (PR review I3): the HUD asks whole hours (`querySpan`), and an
  arbitrary millisecond would be a fresh CDN key and a fresh read per request. Answers a `SubmittersWindow` (`assemble.ts`):
  per-bucket organisation tallies (or Dor's device counts, sketch ESTIMATES — `estimate: true`,
  ~1.6% standard error, R22: each measured bucket's count field from the same tier hashes, and the
  range's figure from the union of the measured buckets' `…:sketch:1h|1d:…` strings by MGET, so no
  device id leaves the store), the names hash, the busiest-of-all-time
  `palette`, and the measured span — a bucket outside it is null. Same idiom as `/api/trends`: reading
  searchParams keeps it per-request, `public, s-maxage=300, stale-while-revalidate=600`, the read-only
  token, 503 `no-store` when the store is down. **What a range costs** (ruling R24, 2026-11-28): each
  hash it needs read once (at the daily tier the window's hashes are the year hashes the palette reads,
  so the union is read once), and for Dor one ~5.5 KB sketch per measured bucket on the wire (7.3 KB
  until `@upstash/redis` 1.40 stopped base64-encoding responses) — about 2 MB for an uncached year at
  the daily tier, cached per URL. There is no monthly sketch tier: if Dor
  ranges get heavy, the lever is a `sketch:1mo:YYYY-MM` written by the day recompute (additive, read as
  12 sketches plus the edges' days), not a cap on the range. **It needs only HGETALL and MGET** on that token
  (probed 2026-11-28 — GET and MGET answer, PFCOUNT is refused `NOPERM`, Redis classing it a write,
  which is why R22 replaced R19's Redis HyperLogLogs with our own sketch). Which hashes and sketches a
  range reads is `readSubmitters` (`read.ts`), shared with the notes.
- **`/api/submitters/sample`** (2026-11-27) is the Vercel-Cron sampler (quarter-hourly at 3,18,33,48,
  `CRON_SECRET` auth) for WHO SUBMITS a data block: Digital Evidence's organisations (`orgId`) and Dor's
  devices (`publicId`), the two networks in `src/data/submitters.ts`. Its own key family `sub:mainnet:`
  (1h and 1d tiers, `app/api/submitters/keys.ts`; Dor's devices are a SKETCH per UTC hour and day, our
  own HyperLogLog stored as a plain `hll12:` string, R22 — one hour of Dor is ~1,400 devices, too many to
  keep a field each: each run GETs the touched sketches, adds its ids, and SETs them with the bucket's
  count field in its one transaction; a stored sketch that will not decode fails Dor's run alone,
  `unreadable` in the answer, never overwritten with an empty one). The family's store commands are
  hashes (HSET / HGETALL / HMGET / HDEL), strings (SET / GET / MGET) and EXPIRE — no PF command
  anywhere. It sits outside `t:` on purpose: a rebuild wipes `t:`, and
  per-organisation series would ride every History payload. Its own lock and cursor, so it never waits on
  the trends sampler. It pages the explorer's snapshot list since the cursor, then reads each snapshot
  from the network's OWN L0 by ordinal (200 s read budget inside `maxDuration` 300; the prefix read is
  committed, a failed read stops there and resumes next run). The measured span (`sub:…:span`) is what
  History reads as measured. **A gap is a HOLE, never a restart** (ruling R20): a run that cannot
  read contiguously from its cursor (the list's `gap`, an ordinal skipped) keeps the span's `from`
  and records the hours it could not read, `[hour of the old to, end of the hour of the first new
  record)`, in `sub:…:holes` (field = start ms, value = end ms; `bucket.holeOf`); the read side nulls
  every bucket overlapping one. DED's names come from DED's public API (`/v1/fingerprints/latest`), once a
  run. ⚠️ **A hash value comes back PARSED** (PR review I1, 2026-11-28): `@upstash/redis` JSON-parses
  every HGETALL and HMGET value, so a count is a number and a stored name an OBJECT. The store's
  `hgetall` is typed `StoredHash` (`unknown` values) for that reason, `names.ts` `storedName` reads a
  name in either form, and the tests share `app/api/trends/fakeStore.ts`, which hands values back the
  client's way and is held to the real client by `fakeStore.test.ts` — a fake that returns strings
  hides a reader that assumes them. Production-only and fail-closed like the trends sampler; no
  `force-dynamic`, which would bypass the `unstable_cache` behind `cachedL0Url`.
  **Back-filling submitters** is `scripts/walk-submitters.ts --net=ded|dor [--from=YYYY-MM-DD]`
  (defaults: DED 2025-09-15, Dor today − 90 days), a thin CLI over `walkRange` (`runSubmitters.ts`,
  where the discipline is tested): oldest hour first up to the span's `from` and NEVER past it — the
  sampler owns those hours; each hour written as a SET of its full tally (Dor's: the hour's sketch
  built from its ids alone and SET with its count), so a rerun is idempotent;
  each day's 1d recomputed from ALL its stored 1h fields (1d = Σ1h; Dor's day sketch the merge of its
  24 hour sketches, day = ∪ hours — the boundary day's sampler hours included, under the sampler's
  lock); `from` lowered to the walk's start only once the walk reaches it
  contiguously, under the same lock. A day's records are found by seeking (`seekBoundary` + a crafted
  `{hash}` cursor, the trends fill's), since the list pages only from its tip. A read that still fails
  after `retrying` stops the walk at its hour; the state file (`.walk-submitters.<net>.json`,
  gitignored) resumes it. Run it AFTER the sampler's first run (no span, it refuses).
  An undecodable Dor hour sketch fails the day's flush (R22, never replaced by an empty one); before
  span.from it is the walk's own territory, so re-walking that day from its start (`--from=<day>`,
  deleting the state file) SETs a fresh sketch and the flush succeeds — only sampler-owned hours and
  Dor's sampler-side keys need a hand fix.
  **`--holes`** walks the holes instead (`walkHoles`): each hole the sampler has moved past, its hours
  SET to their full tally, then under the lock its days' 1d recomputed and its field deleted in one
  transaction; a hole the sampler is still inside is left for a later run. DED's names
  for organisations that stopped before the sampler started come from `scripts/seed-ded-names.ts`, a
  one-off read of dagscan's evidence summary merged as source `dagscan` (never over a `ded` name).
- **`/api/views`** (2026-11-28, 2026-11-29, `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`)
  COUNTS visitors and views; it no longer calls DED. POST only; the browser beacons `{ path, id }` from
  `RouteSync` (`components/viewBeacon.ts`) on the first load, every view it publishes and every
  back/forward step, at most 100 a session (sessionStorage). ⚠️ **Production only** (`viewsWritable`,
  `VERCEL_ENV === "production"`): a preview or a local server answers 204 and writes nothing. The route
  checks, right after that gate and before the body, that the beacon is **same-origin**: an `Origin`
  that is absent (`sendBeacon` always sends one on a POST) or is neither `https://` + the request's
  host (`x-forwarded-host`'s first entry, else `host`) nor `SITE_ORIGIN` is answered 204 and counted
  nowhere. Then the body (≤ 1 KB, an exact path from `PAGE_VIEW_PATHS`, a v4 uuid —
  `src/data/pageView.ts`); it answers 204, and in `after()` writes ONE MULTI: an HINCRBY of the
  visitor's field in the day's hash and its 3-day EXPIRE. The visitor is `HMAC-SHA256(CRON_SECRET,
  day|ip)` — the ip ALONE (a script rotates its user-agent for free), so a shared NAT counts as one
  visitor: an undercount, never an inflation — and the field is that key's first 16 hex characters.
  It needs `CRON_SECRET` (absent, the route warns by NAME and answers 204). A store failure is logged
  by error name only and the route still answers 204. **Nothing about a visitor is sent** — counts
  only. A day's `uniques` is the hash's field count, EXACT; its `views` is Σ min(count,
  `SESSION_CAP`) (`dayFigures`, `visitors.ts`), so one visitor adds at most 100 views a day however
  many beacons it sends. Rotating `CRON_SECRET` mid-day splits that day's uniques. ⚠️ The honest
  limit: anything outside a browser can forge `Origin`, so the origin rule only stops drive-by
  scripts, and a botnet with many ips can still inflate both figures — only a stronger witness of a
  real visit could stop that.
  The family is `views:mainnet:` (`keys.ts`, outside `t:`): `vv:<day>` (hash: visitor field → its
  views, 3-day TTL), `days` (hash of `uniques,views` per day), `records` (list of sent records),
  `month:<YYYY-MM>` (counter, 40-day TTL) and `sent:<slot>` (the slot claim, 7-day TTL). HINCRBY is
  atomic on the server, so concurrent beacons lose nothing. With `automaticDeserialization: false`
  HGETALL answers a flat array; `recordOfPairs` (`store.ts`) builds the record.
- **`/api/views/send`** is the Vercel Cron at `0 */2 * * *` (`vercel.json`), `maxDuration` 60. It fails
  closed without `CRON_SECRET` (401) and answers `{ state: "off" }` off production. In order: (1) fold
  yesterday's and today's figures (`dayFigures` of each `vv:<day>`) into `days` — BEFORE the config check, so a missing DED key never
  lets a day's counters expire unfolded; (2) check the DED config, answering `unconfigured` and
  claiming nothing if incomplete; (3) claim the slot, a second run in the same slot answering
  `duplicate`; (4) INCR the month counter, above 450 answering `capped` (it counts every attempt past
  the claim); (5) build `{ day, through, uniques, views, visitorDays, viewsAllTime }`; (6) submit with
  `submitDoc` (`ded.ts`): `eventId` a UUID derived from the slot, `documentId` `visitors:<day>`, tags
  kind/day/uniques/views. A transient failure (network, timeout, 5xx, 429) is retried at 2 s then 8 s;
  a refusal is final. An accepted record is appended to `records` with its slot and hash. One
  `[visitors]` log line per run, and the result as JSON. Env (Production scope only): `DED_API_KEY`,
  `DED_ORG_ID`, `DED_TENANT_ID`, `DED_SIGNING_KEY` (a secp256k1 key made with the SDK's
  `generateKeyPair`; DED needs no registration of it); a missing one is named, nothing is sent.
  `scripts/ded-view-check.ts` is validate only (no credits).
- **`/api/notes`, `/api/notes/request`, `/api/notes/warm`** (2026-10-27) are the AI notes: a few
  sentences a paid model (the Constellation Gate, `GATE_API_KEY`, `GATE_MODEL`, default `z-ai/glm-5-3-flash` with thinking held low, `gate.ts`) writes about the
  figures a view is showing. Notes live in
  their OWN key family, `ai:mainnet:v{NOTES_VERSION}:{view}:{subject}:{span}` (`keys.ts`), never under
  `t:` (a rebuild wipes that prefix) or `geo:`: a note is a losable cache entry, and the families
  must not share a fate. The five notes the Briefing reads (`isBriefingNote`; Supply's since 2026-12-10) also carry its one short `line`, asked for in
  the same answer and held to the same gate; a line that fails is dropped, never retried, and the
  tour reads the note's opening. ⚠️ **A prompt or a facts change bumps `NOTES_VERSION`**, which orphans every
  stored note at once (their TTLs reap them). Timing is `KIND_TIMING` in `keys.ts`: hyper and
  geography refresh daily (3-day TTL), the ledger, the block DAG and History's 24-hour note hourly (6 hours),
  History's daily pills daily, the 1-hour pill only when asked through its door (15 minutes) and a
  brushed range when its card opens (30 days); a subject note (below) lives a day and is never warmed. `GET /api/notes` reads: `ok` and `none` are `public, s-maxage=300,
  stale-while-revalidate=600`; `request`, `pending`, `unavailable` and a 400 are `no-store` (a
  well-formed brush with no whole bucket in it is `none`, not a 400; a `request` held by the CDN
  would show the 1h door to every visitor for 15 minutes after one of them wrote the note). The ledger's `dag` is folded into `all`
  (the same facts: one note). `POST /api/notes/request` writes the on-request kinds (the 1h pill, a
  brushed range and a subject note), and
  `GET /api/notes/warm` is the quarter-hourly cron (three items at a time, 0.5 s between call
  starts, so the 122 warmed notes fill in one pass).
  **The block DAG's note** (view `blocks`, subject `all` — or ONE network since 2026-11-20, its own token blocks alone with the one-network question `questionOne`, no note when it accepted none, warmed hourly with the rest; the Data blocks note the same, its window read once per pass — span `hours`, 2026-11-06) is the Snapshots view's Blocks register's own card note, warmed beside the ledger's and not a Briefing note (the tour is one stop per view, so `isBriefingNote` drops it and it carries no tour `line`; the key family and `NOTES_VERSION` are untouched): a
  register, not a Mode, so it is its own `NoteView` with the ledger's timing and is warmed beside
  it (`dag` folds into `all`, as the ledger's). Its facts (`src/data/noteFactsBlocks.ts`) are the
  blocks each chain accepted over the last 24 whole hours of the hourly tier — the sampler's own
  `g.blocks` / `m.<id>.blocks`, the series History's Blocks measure draws — and the TRANSFERS those
  blocks carried (`g.tx` / `m.<id>.tx` through `measuredTx`, so an hour whose transfer lists were not
  read makes the sum a floor; counted, never their amount, since the tokens are not one unit). It
  states no open tips (design round D5, 2026-11-07) and NO DAG HEIGHT (user, 2026-11-09,
  `NOTES_VERSION` 76: a technical confirmation "of no use to the reader; focus on the core message" —
  the live height read, `notes/dagHeight.ts`, is deleted); no measured block series is no note. Its
  Subject is "transaction blocks" and its actor the DAG — "the DAG accepted N transaction blocks
  carrying M transfers", never "the block DAG", which the model echoed from the old label as the
  sentence's subject (user, 2026-11-09: "sounds strange"; `NOTES_VERSION` 80). **The
  same round's rule for every note: each sentence is a finding** — VOICE forbids describing the view
  or confirming what was counted or read, the data blocks' facts state their read count only when a
  read is missing (the floor's label), and Hypergraph names a network that started or stopped only
  when one did. A new KIND needs no version bump:
  its keys collide with nothing, and a bump would rewrite every warmed note for no gain. The
  facts are pinned by
  `src/data/noteFactsBlocks.test.ts`. **The data blocks' note** (view `data`) states its window's END
  as a fact (`noteFactsData`'s "Window end", the `time` kind: a UTC clock time, "14:05 UTC") and its
  question asks for the window and that end, never "right now" — it is written hourly and read for up
  to an hour after (user, 2026-11-10; `NOTES_VERSION` 81). The gate strips a clock time a `time` fact
  holds, as it strips a fact's date. **An amount of the token is "$DAG"** (user, 2026-11-20, `NOTES_VERSION` 84): the facts label fees "Fees in $DAG per hour", "$DAG per day", "$DAG in fees that day", VOICE asks the model to write it so, the gate reads `$?DAG` after a number as the unit, and `noteNames` never colours a name after "$"; bare "DAG" is the network. **The honesty gate (rule 10) is mechanical**
  (`src/data/noteHonesty.ts`, the colocated test is its specification): every number the note
  states must match a fact the model was shown, within the precision it was written to, and a
  failing note is asked for once more with the reasons, then dropped and counted. A note that
  passes with a FORM slip (`styleSlips`: an earlier figure, a change with no current figure beside
  it, "held" beside a change) is asked for once more too, and the checked note stands if the second answer fails; a
  change's percentage is read only beside a verb going its way (`Fact.move`), and a notable-change
  row's line must name the subject its click commits (`namesSubject`). **A rise of tenfold or
  more is a multiple** (user, 2026-11-27: "can't you say 10x?"; `noteFacts.moveOf`): "rose 13x to
  852", a percentage below 10x, no change at all from 100x (the start was almost nothing), and a
  fall stays a percentage; the gate reads a multiple as a change, like a percentage, never scoped by
  the names. **A History note says what its chart shows** (user, 2026-11-27, `NOTES_VERSION` 85):
  it reads the chart's own tier (`TREND_PILLS` = `ZOOMS`; a 5m read takes its nodes from the hourly
  tier, where they are written), and every measure moves from the START to the END inside the
  range (`noteFactsTrend.edgeLevels`: the rate over the first and last 5% of the buckets, widened
  until each pair of edges holds 20 of what the measure rides on, up to a quarter of the range) —
  never against the range before it, which is no longer read. The range's average is stated only
  while the move is under 20% (user: above it "the average is just one-time"). Nothing is ever
  stored unchecked, and the model's text is untrusted (a plain string, never markup). **A failure
  holds its key** (`failKeyOf`, `FAIL_TTL_S` = 15 minutes): a read or request whose write failed
  leaves a marker, and the next read or request of that key answers `unavailable` without a model
  call, so a cache-buster or a 429 run cannot turn visitors into unbounded calls; the warm pass
  ignores the marker and never writes one. **Limits
  apply to a brushed range (the one unbounded key space) and to a subject note**: 60 an hour per visitor, keyed by
  the first 16 hex characters of HMAC-SHA256(`CRON_SECRET`, ip), plain sha256(ip) where no secret
  is set (the raw address and the secret are never stored or logged; on Vercel
  `x-forwarded-for` is set by the platform, which is why the hash can be trusted there), and a
  2,000 a day tripwire; a cached note is served without counting, and **the count is spent only on a
  write** (`GenerateOptions.spend`, asked by the generator once the facts are in hand, inside the
  lock): `none` and `pending` cost nothing, and a visitor already at the limit is refused before any
  work is done for them. Every other kind is bounded by
  its key and a singleflight lock. **The warm pass is paced**: three items at a time, at least 0.5 s
  between Gate call starts, no new item after 210 s (the worst item, two attempts at the 20 s timeout,
  still ends inside the 300 s `maxDuration`). The cron fails closed without
  `CRON_SECRET`, like the sampler (and a preview has none). ⚠️ **Notes are written by production
  only** (R66/R69, `notesWritable()` in `notes/store.ts` — it fails closed): a preview shares the
  store, so there every route serves what is cached and answers a miss `none` — no note, no
  failure hold, no stats, and the warm pass writes nothing even with the secret. The one other
  writer is a local `next dev` with `NOTES_STORE=memory`, which writes into its own process memory;
  a plain `next dev`, a local `next start` and a Vercel deployment with no `VERCEL_ENV` are all
  read-only, because `.env.local`'s token would otherwise write into the shared store. **Each UTC day's outcomes are counted** in
  `ai:mainnet:stats:{day}` (`NOTE_STATS` in `generate.ts`: `ok`, `gateFail`, `rate`, `http`,
  `timeout`, `empty`, `nokey`, `store`, `error`, `capped`, then the volumes `calls`, every Gate
  call, and `retried`, every note that needed its second attempt), and
  `npx tsx scripts/notes-stats.ts` prints the last 14 days on the read-only token: it is the
  instrument for how the model is holding up.
  **The Supply note** (view `supply`, subject `all` only, span `hours`, 2026-12-05; a new kind, no
  `NOTES_VERSION` bump) is warmed hourly on the ledger's clock (`KIND_TIMING.supply`) and, since
  2026-12-10, is a Briefing note too (the tour's third stop, after Snapshots), so it carries the tour's
  `line` — a note written before carries none and the stop reads its opening. Its facts (`src/data/noteFactsSupply.ts`, on THE LAST 30 DAYS since 2026-12-08) are
  the Issued and removed card's own: what the 30 days issued and its split by who receives it, what
  they removed in fees by fee line, and the net inflation a year (`supplyMonth`'s functions), then the
  supply, its cut and each holder's whole share as the explorer lists them (`supplyHolderRows`, Team's
  containers each their own). All of it is read by a SELF-FETCH of `/api/live/supply` (`readSupply`,
  `selfOrigin`, its `month` included) — never the supply modules directly, so the note adds no reader
  of its own on any upstream; it reads no exact snapshot. Its span is the 30 days' hour edges and its
  span words "the last 30 days". No stocks, no ledger or no 30-day reading is no note; fees over hours
  not all read are labelled ", at least" beside the hours read; a holder whose share is a floor or a
  ceiling is not stated; the note states readings, never a rise.
  **Submitter facts** (2026-11-27): a DED or Dor History/Data note also states who submitted — DED's
  organisations (named, with their start/end inside the span, `readSubmitters` through
  `NoteReads.submitters`) and Dor's active devices (counted, never named; over a History span an
  estimate, its facts labelled "about" and the prompt asking for "about N", R19; read from the
  sketches, R22). A failed or absent
  `sub:` read is no submitter data, and the note is written as before; the Data blocks note states no
  organisation when no names were read. The gate is actor-scoped for SHARES AND CHANGES only: a share
  or a % / multiplier labelled with an organisation is held to the sentence that names that
  organisation, and the network's own to a sentence that names none; the retry reason says which
  sentence the figure belongs in, and `SUBMITTER_WORDS` asks for an organisation's share or change in
  a sentence of its own. A plain count is NOT actor-scoped: the gate checks that the figure is one the
  facts hold, never whose count the prose says it is.
  **Subject notes** (user, 2026-10-29) are a card's own note: a country, a provider, a node make-up.
  The grammar has ONE home, `notes/keys.ts` — `CC_TAIL_RE`, `ISP_TAIL_RE`, `TYPE_TAIL_RE`,
  `subjectKindOf`, `isSubjectNote`: `cc:XX` (fleet country), `<net>/cc:XX`, `isp:<key>`,
  `<net>/isp:<key>` (the provider across the scope, named network-wide), `<net>/type:<roleKey>`,
  with `<net>` a tracked network id or `dag`. `NoteFacts.kind` is the QUESTION kind: every view
  note is `"view"`, except the fleet country `cc:XX`, which asks the country question (2026-11-03); `PROMPTS[view].questions[kind]` asks a subject kind's own
  question. Hypergraph and Geography notes carry no activity sentence (user, 2026-11-09: activity is the
  Snapshots and History views' subject; the R74 common reading is retired). `KIND_TIMING.subject` is `{ refreshMs: null, ttlS: 24h }` and
  `timingOf` lets the subject decide first, so a subject note has one timing whatever its view:
  never warmed, written when someone first asks and rewritten at most once a day. The fleet
  country `cc:XX` is the exception that stays warmed. **A subject note is the request route's
  second limited kind** (`isLimitedNote` in `notes/params.ts`, beside a brushed range): its key
  space is bounded (countries, providers and types times networks) but the Gate's burst limit is
  not, and one visitor drilling through twenty countries should pace themselves, not the cron — the
  same per-visitor (60 an hour) and daily (2,000) limits, a cached note served without counting.
  A
  network-scoped country or provider note, and a provider note at fleet scope, read the geo family
  for their week ago, so they state no change until a week of it exists (from 2026-10-27). The
  subject cards ask AFTER A DWELL (`ASK_DWELL_MS`, `components/notes/SubjectNote.tsx`): a key that
  changes under paging or a deck rotation is never written, so browsing cannot burst the Gate.
- **`/api/live/supply`** (2026-12-02) is the Supply view's stocks and holder groups (`app/api/supply/`):
  the stocks (`/dag/total-supply` and `/dag/circulated-supply` on every pass, under the shared feed's
  memo and a 60 s poll's edge window; the ledger figure from `rewards-info`, read by the sampler and
  STORED, below) and beside them the
  holder partition — DAGScan's labels (a day's `unstable_cache`, key `supply-labels-v3` — v3 added the "distribution" search, 2026-12-09; a label search
  past its page cap throws, never a partial group; the same read keeps its pages' `holderCount` and
  `frozenHolders`, carried as the partition's `holderCount` for Community's address count — 2026-12-07), each listed network's owner and staking wallet (a day), every grouped
  wallet's balance from the block explorer (~50 wallets, 8 in flight, its own memo as long as the edge
  window, 6.5 s budget from the request's start). **The view stays up on its last reading** (2026-12-03):
  a pass that cannot complete is answered 200 with the last COMPLETE stocks reading the instance holds
  (`StocksHold`, `supply/stocks.ts`, in memory), its parts dated (`at` for total and circulated,
  `ledgerAt` for the ledger, delegated and `excess`); a 503 `no-store` only when the instance has never
  held one. The ledger part is the STORED reading (`stake:mainnet:ledger`, read with the read-only token
  under a memo as long as the edge window; a failed store read, or a hash that lost its reading, is
  answered with the last reading the instance read), so a cold start completes as soon as total and
  circulated land, and with no reading stored yet (before the sampler's first run with this code) no
  pass can complete and the route answers 503. **A ledger reading more than a day old is none**
  (`LEDGER_MAX_AGE_MS`, `supply/stakeStore.ts` `ledgerCurrent`, 2026-12-08): the sampler has stopped,
  so the stored reading, the instance's last one and the held stocks standing on it are all treated as
  absent — the same 503 as an empty store, and a tab keeps its own last reading, aging on the pulse
  strip. The
  client reports the poll's data time from the reading's own `at` (`NetworkData._fetchSupply`), so a
  held reading ages and the pulse strip's row goes stale by its own rule; it takes each part only when
  newer than the one it holds, and a partition only when its wallets were read strictly later (a
  repeat answer moves and announces nothing). The band's Supply cell is dated by `ledgerAt`, the time of
  the figure it shows; the Supply card states both times when they differ. The holder side
  failing, slow or throwing never makes a 503. **A level moves only when a reading lands**: each
  instance keeps the last wallet pass that landed and, while a new pass runs late or after one fails,
  answers with it re-partitioned against the stocks served and dated (`holdersAt`); `holders: null` only
  when no pass has ever landed on the instance, and the client keeps its last partition through a null.
  The answer carries `limits` — `{ ledgerAt, stakeAt, breakerOpenUntil | null }`, the last from the
  refusals the sampler stored on either key (`pathShutUntil`) — so the path's condition is visible. **And `month`** (2026-12-07, `supply/month.ts`; its meaning is `src/data/supplyMonth.ts`): THE LAST
  30 DAYS — the 720 whole hours ending an hour before the current one. The epochs from the BLOCK
  EXPLORER, never L0: the newest global, then the last global before each hour edge, found by
  interpolating over the per-ordinal records (`globalBefore`, a handful of ~330 B reads; the list's
  crafted cursor needs a record's own timestamp, so it cannot seek a time). The fees from the trends
  store's hourly tier over the same hours (`assembleSpan`, the read-only token; `measured` counts the
  hours whose `g.ticks`, `u.cov` and `x.cov` are all present). Once an hour per instance under its own
  memo, waiting no longer than the holder budget (a slower read lands through `after` for the next
  answer), all or nothing — a failed read or a span with no measured hour throws and the last reading
  is held, the read itself retried after two minutes (the memo's own failure hold, `{ ok, fail }`), not
  the hour; `null` before one has landed. The issued amount is the protocol's rule over the exact
  epochs, compounded from THE EPOCH THE LEDGER READING STANDS AT (2026-12-10, `supply/month.ts`
  `ledgerEpochOf`: the stored reading's `ordinal` read from the block explorer, one ~330 B read per new
  reading per instance, memoised a day, a failure held 30 s; it runs beside the holder pass under the same
  budget, a slow one landing through `after`, and is ATTACHED to the stocks served as `ledgerEpoch` when it
  is the served ledger part's — else the stocks carry none and the client compounds from the tip); the
  net inflation annualises at the span's measured epoch pace (~60 s against the 65 s the
  rule's 485,502 a year assumes).
  ⚠️ **L0's `/delegated-stakes/*` is rate-limited BY PATH at its CDN, and the limit is UNKNOWN — do not
  probe it.** Measured twice: on 2026-12-02 ~30 per-wallet stake reads every ~55 s drew a CloudFront
  403 "Request blocked" on the whole path, `rewards-info` included, while `/dag/total-supply` and
  `/dag/circulated-supply` on the same host answered 200; on 2026-12-03 it blocked again under the
  pacing then in force (each wallet cached 6 h, 12 stake requests per 15-minute refresh, `rewards-info`
  once a ~55 s supply window, and dev-server restarts resetting the in-memory refresh clock). Both
  times the stocks read threw and the view had no levels. So **every request on that path goes through
  ONE gateway, `supply/delegatedStakes.ts`, and ONE caller, the sampler** — held so by
  `supply/delegatedStakesBoundary.test.ts`: the token `delegated-stakes` in exactly that one non-test
  module's code under `app/`, `src/`, `components/`, `lib/` and `scripts/`, `.ts`/`.tsx`/`.js`/`.mjs`,
  and a value import of the gateway only in `supply/stakeSample.ts` and its cron route — followed
  TRANSITIVELY, so no other module reaches the gateway through any chain of value imports. The route
  reads the stored readings through `supply/stakeStore.ts` (the parse, the stored breaker, what may be
  served), which imports nothing from the gateway; the sampler module is the cron's alone. **No instance
  of this route asks anything on that path** (2026-12-08 — user: the ledger read moves to the cron): the budget is **6 `rewards-info` and 12 stake requests an hour IN ALL**, the sampler's
  (below). `excess` is taken in the sampler's pass — the ledger less the total read just before it —
  and carried as a value until the next ledger read; it is NOT Locked (the locked set's balances, read
  with the holder wallets, plus the pending withdrawals' rewards — `src/data/supplyStocks.ts`). A reading
  stored before 2026-12-09 names it `locked`, and `stakeStore.storedLedger` reads either name.
  **Each wallet's stake is SAMPLED AND STORED** (2026-12-03, user: "can't we schedule this and store it
  as a complete fact in upstash"; `supply/stakeSample.ts`): no instance of this route asks L0 for a
  wallet's stake. The route reads the stored set (`stake:mainnet:wallets`, the read-only token, a memo
  as long as the edge window; a failed store read is answered with the last set the instance read) and
  hands the partition each wanted wallet's reading — and NONE until the set has first been round
  (`_cycle`), so the staked tanks say "reading…" during the one first fill, never a partial sum. After
  that a wallet with no reading (a new label, a read that keeps failing) is its group's stated floor.
  The partition dates each group's stake (`stakeAtOf`). **One breaker for the path**: any 403 or 429
  shuts it for 60 minutes in the gateway, and the sampler stores the refusal (`_refused`, on the key
  whose read drew it) so every later run — a cold instance each — holds for the same hour. **Never add a
  per-poll read on that path** — the gateway makes it impossible by construction, and the boundary test
  keeps it so. The trends sampler's hourly stake read and `/api/node-names` read the delegated-stake
  REGISTRY (`/node-params`), a different path on the same host.
- **`/api/supply/stakes/sample`** (2026-12-03) is the Vercel Cron behind those stored readings, every 10
  minutes (`1,11,21,31,41,51 * * * *`, `CRON_SECRET` auth, failing closed, `maxDuration` 60). **A run
  first takes its CLAIM** (2026-12-08): `stake:mainnet:lock`, SET NX with a 120 s expiry
  (`STAKE_LOCK_TTL_S`, above `maxDuration` so the unconditional release can never drop a later run's
  claim), released when the run ends; a run that finds it held answers `{ state: "busy" }` and asks
  nothing, so two runs at once (a cron retry beside a manual hit) never both read the same due wallets.
  **Then it reads the LEDGER** (2026-12-08, `readLedger`): `/dag/total-supply` on the open path, then
  `rewards-info` through the gateway, paired into `{ ledger, delegated, excess, at, ordinal }` — `ordinal`
  the global the total was answered at, since 2026-12-10, so the issued amount compounds from the figure's
  own epoch (a reading stored before has none) — and written as
  `reading` in `stake:mainnet:ledger` with `tried` — unless it was asked under 5 minutes ago
  (`LEDGER_GAP_MS`: every 10-minute run reads one, a re-run or a manual hit reads none); a total that
  does not land spends no `rewards-info`, and a failed read keeps the last reading. Then it reads
  the stake queue (`readStakeWanted`: the labels and the metagraph records, both cached a day — about
  42 wallets: the team list's 9, Team Foundation's, the exchanges, the bridge, the metagraphs' owner and
  staking wallets, in that order; no balance read), asks L0 through the gateway for the 2 wallets asked
  longest ago, 1 s apart, and writes one transaction: each reading as JSON under its address
  (`{ staked, accrued, unbonding, at }` in $DAG) and `tried.<address>`, so the set goes round in about
  three and a half hours and a wallet whose read fails keeps its last reading and still takes its turn; one left with no reading is asked again on the next run, in one slot only.
  `_cycle` is written once, when every wanted wallet has been asked (never on a short list — the labels
  or a network's record unread). A refusal ends the run (a refused ledger read asks no wallet), is
  stored as `_refused` on the key whose read drew it, and every run answers `held` for the next 60
  minutes on either key's: the sampler's breaker is stored because each run may be a cold instance. Production only by its secret (a preview has none). **To fill the set before a first
  production run**, ask the route on a local dev server with the secret, once every 10 minutes — the
  same pace; never faster.
- **`/api/supply/unstakes`** (2026-12-03) is the unbonding queue, DAGScan's `/unstakes` (100 a page, paged by
  offset until `total`) mapped to `{ queue: Unbonding[] }` (`supply/unstakes.ts`): `s-maxage=300`, no
  identifying headers, a failed, malformed or short read a 502 `no-store`. The walk is held per instance
  under a memo (four minutes, a failure 30 s) and starts no page past `UNSTAKES_BUDGET_MS` (20 s), so it
  ends inside `maxDuration` (30 s) and a cut walk is a 502 like a short one.
  It stands in for L0's `/delegated-stakes/{source}/info` on the exact read: a decoded withdrawal carries
  no amount (`snapshot/decodeStaking.ts`), and the client matches it to the queue (`src/data/unbonding.ts`).
- **`/api/ledger/window?ordinal=N`** (2026-11-03) is the Snapshots view's PAST WINDOW around an old
  pin (`window.ts`; the client side is in `src/data/CLAUDE.md`): the global snapshots 41 before to 10
  after it (one crafted-cursor list read, per-ordinal below the list's 2025-05-20 floor) and every
  catalog chain's records anchored in that span. Cached a year once its newest global is an hour old,
  a minute before; a hole in the global chain or ANY chain read that fails answers 503 `no-store`, so
  one upstream timeout is never cached as "that network anchored nothing".
- **`/api/blocks/trail?around=<ordinal|live>&n=50&chain=<id>`** (2026-11-05) is the Snapshots view's BLOCKS
  REGISTER window (`blocks/trail.ts`; the client side is in `src/data/CLAUDE.md`): the newest `n`
  global snapshots at or below `around` that hold a block, each with its DAG block hashes and the
  block-bearing metagraph snapshots anchored into it (a former chain address folded under its
  network's current id). ⚠️ **The explorer's TRANSFER lists are the index**, and their cursor is a
  row hash only (an ordinal or a timestamp cursor answers 500 or an empty page), so a window in the
  past is found by walking each list from its tip — at most `TRAIL_PAGES_MAX` (12) pages a chain.
  ONE `TRAIL_DEADLINE_MS` (45 s) deadline bounds the WHOLE request, the walk and the record reads
  after it (every upstream read races what is left of it), under `maxDuration = 60`. So a block
  with no transfer is not found, and the reach is the DAG's walk, about three months: a pin the
  DAG's cap cannot reach answers **beyond reach**, a 200 `{ ticks: [], chains: [], beyond: true }`
  at `s-maxage=3600` (deeper only gets deeper), which the client states and never retries. A TOKEN
  chain past its cap contributes what it reached: its older blocks are the walk's floor, never a
  void of the whole window, and the answer NAMES it (`partial`: the network's current id, when the
  window is short or the chain's walk stopped at or above the window's oldest tick), which the
  explorer's floor line states. **`chain`** (2026-11-07, the top bar's network filter: `dag` or a
  listed network's id, a former address mapped to the current one; an untracked id is a 400 — an
  unlisted network's blocks are not read) makes the window THAT network's newest `n` block ticks,
  reaching back as far as its walk goes (days, for a quiet chain), and echoes `chain` in the answer.
  Only that network's own lists are walked: the DAG blocks sharing its ticks come from each chosen
  global's own record (`blocks`), read anyway for its stamp, so they cost no upstream read — walking
  the DAG's list down to a quiet chain's oldest tick would cost pages per day and hit its cap within
  a week. Under its own filter a token chain whose capped walk reached no tick is beyond reach. The
  CDN keys each `chain` apart (a query parameter); the cache rules are the same. `live` is
  `s-maxage=30, stale-while-revalidate=30`; an explicit window a year once its newest tick is an hour
  old, a minute before. A lineage address whose list answers 404 contributes no rows; any other failed
  read, or the deadline hit anywhere, is a 503 `no-store` — a short answer would read as "no blocks
  there". Pinned
  by `blocks/trail.test.ts`.
- **`/api/global/at?ts=`** binary-searches ~23 tiny per-ordinal records to find the global carrying
  that exact stamp (the anchor join is timestamp EQUALITY — which has exceptions: see the
  timestamp note in `src/data/CLAUDE.md`; such a row answers 404 here, honestly). Its one consumer is the anchor log's
  ANCHORED INTO column resolution. ⚠️ An `?ordinal=` mode was added and then **removed** the same day
  (2026-09-01): it existed only to let the raw log's anchored-into search fall back to a timestamp
  walk for globals the payload host no longer serves, and that fallback was cut as a second mechanism
  for a case two other columns already cover. Don't re-add it without a consumer.
- **`/api/snapshot/[ordinal]`** reads the raw L0 global snapshot (~2.5 MB) and returns a tiny exact
  summary plus one row per anchored channel entry (`exactRow.ts`, its own module so the route stays route
  exports only — `exactRow.test.ts`). **An `ordinal: 0` marks a payload the decoder
  couldn't read, which the UI must show as undecoded rather than as zero.** Each row carries the DATA
  UPDATES its data blocks hold (`dataTxCount`) and how many data blocks those were (`dataBlocks`), both
  absent on an undecodable payload (unknown, never zero), and `perMeta` their sum per address —
  absent too when any of that address's rows could not be decoded (`dataUpdatesOf`, review
  M5: the network level says what the row level says — its one home is `src/data/ledgerMeasure.ts`,
  which the tick row and the Data blocks band ask too) (D6, 2026-11-07): the decoder already inflates every anchored channel per tick, so the count costs
  nothing more here, and the metagraph snapshot card and the Data blocks register read it from this
  row rather than from the deep read below. Cached per ordinal
  (immutable; a transient upstream failure throws so it retries). The pull (`fetchGlobal.ts`) tries the L0 LB first and falls back to the archival nodes on ANY LB failure — a 404, a CDN block, a 5xx or a timeout (2026-10-04: the LB's CDN 403'd one source IP while the archives served) — and after a non-404 failure skips the LB for `LB_BACKOFF_MS` (10 min), so a blocked source stops knocking on the shut door every tick. It's called for the live and
  selected tick only — never the whole chain, never a poll loop — plus a one-time paced backfill on a
  cold load, because the trail otherwise opens with its unmeasured rows drawing no bars. Each ordinal
  is immutable and cached, so the backfill costs at most once per ordinal ever. **The fallback asks
  the nodes whose MEASURED FLOOR covers the ordinal** (2026-10-18, user: "we do know the depth a
  node serves … can't we query the nodes that we know actually have the snapshot?"): the census
  (`/api/archive`) records every global node's floor..latest, and the fallback used only its
  "archival" subset — on a day no node reached the 2023 floor (archivalCount 0 while three nodes
  served from Aug 2024) a year-old snapshot failed although nodes held it. Shallowest sufficient
  floor first; the shuffled archival list is the last resort. The route also sends `s-maxage` now:
  the live tip and the backfill are the same ordinals for every visitor.
- **`/api/snapshot/[ordinal]/channel/[address]`** is the deep read behind the metagraph-snapshot card's
  third tier: it reads the same ~2.5 MB global to reach ONE channel entry. **The pull is shared with
  the exact read** (2026-10-19, user: "I feel we're always pulling the snapshots already"): the data
  cache cannot hold the parsed global, so `fetchGlobal.ts` keeps the last few per instance for two
  minutes (`GLOBAL_KEEP_MS`) and shares an in-flight pull — a deep read on the live or just-pinned
  tick costs no second trip to the L0 nodes when it lands on the instance that pulled it; a failed
  pull is forgotten at once. Beyond that the cost is accepted
  deliberately — cached immutably and run only from the two surfaces that ask for it (the card's
  `Read this snapshot` button, and arrival in the raw layer), never on a
  poll, never across the chain. The key includes **the snapshot's own ordinal**, because a fast
  metagraph batches dozens into one tick and a (tick, address) key would make every row share one
  decode. **A deterministic miss (the channel provably isn't in this immutable global) is cached
  like a success** — throwing it made every repeat of the same bad `(ordinal, address)` re-download
  the whole global, an anonymous amplification loop; only transient failures throw and retry.
- **`/api/snapshot/[ordinal]`** also answers the snapshot's `blocks` (parents by height and hash, the transfer totals in DAG and each transfer's `{ from, to, amount, fee }` in `transfers`, signature count; hashes paired by index from the explorer record, `""` where it lists none) — never its `tips`, which nothing reads (`decodeBlocks.ts`; cache key `snapshot-exact-v18` — v7 added the rows' data updates, the hashes read apart and cached on success only; v8 re-keys after an undecodable row's data updates became unknown rather than 0, so no cached entry still states the 0; v9 the state's shape and dL1 signers; v10 one summary per data block; v11 an unreadable data block is `unread` and its snapshot's data updates unknown; v12 each data block's submitters; v13 the mint, decoded from rewards; v14 the staking events (`decodeStaking.ts`) and the global's `epoch`; v15 the validators rewarded by address (`mint.validatorRewards`); v16 an unstake's reward payout, which rides the same `rewards` list, is no longer counted as validators' mint (`decodeRewards.ts`); v17 the validators an epoch rewards are the previous snapshot's signers, every other non-reserved entry an unstake's payout (`payouts`), and the unlocks listed; v18 the protocol's configured one-time rewards matched by epoch, wallet and exact amount and listed in `oneTime`, never a payout or the epoch's mint (`decodeRewards.ONE_TIME_REWARDS`) — `cachedExact.ts` keeps the history).
- **`/api/network/[address]/snapshots/[ordinal]/blocks`** is a metagraph snapshot's blocks, read from the chain's own L0 (`urls.l0` from the directory, 5 min; `network/metaL0.ts`) through the same `decodeBlocks` (cache key `metagraph-snap-blocks-v3`); the snapshots route's address gate (catalog + unlisted), `public, max-age=86400, s-maxage=86400, immutable`, 503 `no-store` on upstream failure (its
  `route.test.ts` and `snapshot/decodeBlocks.test.ts` pin the answer). The ordinal is a number; anything else, `latest` included, is a 400 — the chain's newest snapshot is read nowhere.
- **`/api/network/unlisted`** lists the UNLISTED chains — the explorer's `/currency` list less every
  tracked address — cached an hour (`app/api/network/unlistedChains.ts`, also the gate below).
- **`/api/network/[address]/snapshots`** pages one CATALOG chain (retired networks and former
  addresses included) or one of those unlisted chains — never an arbitrary address — for the anchor log: no params is the live tip, fetched fresh; `?before=N` is
  the ~25 ordinals below N as individual records, cached immutably (a day). Under All the client
  merges these chains itself (`components/datasection/useMergedLog.ts`), and under the Unlisted
  lens it merges the unlisted chains the same way.
  **`/api/network/[address]/snapshots/[ordinal]`** is one record of ANY currency chain, catalog or
  not (immutable, a day), and **`/api/network/[address]/chain`** is any chain's span — genesis date
  and newest ordinal (5 min); those two are gated by address shape only.
- **`/api/archive`** is the archive census behind the node card's Archive fact (1h,
  stale-while-revalidate 6h); **`/api/node-names`** is the Global L0's delegated-staking registry —
  validator names, opt-in, each entry's total delegated stake in $DAG and its derived wallet address (`{ names, delegated, wallets }`, 1h `s-maxage` + 2h stale-while-revalidate, cache key `node-names-v4`; the wallet is `src/data/nodeAddress.ts`'s rule, which is how a mint's reward recipient finds its node); **`/api/dev/css-stamp`** is the dev CSS canary's
  source hash (404 in production). All answer 503 on upstream failure.

⚠️ **The snapshot routes' PAST bound is DROPPED** (user, 2026-08-14 — the anchor log pages a
network's whole history and the payload follows the rows; "if abused I'll switch to Pro for DDoS
protection"). `app/api/snapshot/ordinalWindow.ts` remains the one home and still bounds the FUTURE
(+5, nonsense is not history) and **fails open** when its reference read fails. The accepted cost:
any historical ordinal is a valid anonymous ~2.5 MB pull + decode + cache write — once per ordinal
ever, since they're immutable. (The LB's serving depth varies per request — see the payload-depth
note above — so the band is no cost bound.) Re-tighten here when the plan changes.
- The client fetches `/api/metagraphs` on mount **and re-pulls every 5 min** — Vercel never restarts
  and ISR only freshens the *server* cache, so an idle tab must re-pull. Snapshot and cluster feeds are
  polled by the client through the `/api/live*` routes above.

⚠️ **Adding geo FIELDS does not invalidate `unstable_cache`/localStorage** — bump the cache keys when
the field set changes.

⚠️ **`ip-api.com` is free-tier: HTTP-only, rate-limited per source IP, non-commercial use only.** Fine
at one batched call per 5-minute regeneration; **for a commercial product switch to a licensed HTTPS
provider.**

**There is intentionally no `$DAG` price networking** — don't add a market-data fetch unless something
in the UI actually consumes it.

**`data/` holds only baked BUILD artifacts.** `retired.json` is written by the same brand bake
(see `src/net/CLAUDE.md`, retirement). `brand-hues.json` is baked offline by
`scripts/bake-brand-hues.ts` (run manually whenever the metagraph set changes) — it extracts each
metagraph's hue from its real brand, snapped into the palette's allowed zones, with
`brand-hue-overrides.json` as the manual escape hatch. `country-codes.json` is baked by
`scripts/bake-country-codes.ts` and effectively never needs re-running. `bridge-sources.json` is the Bridge card's dated study (its backing and where its $DAG came
from), baked by hand by `scripts/bake-bridge-sources.ts` at one global snapshot (cache `.bridge-sources/<ordinal>/`, gitignored;
never `/delegated-stakes/*`); re-bake to re-date it, never hand-edit it.

### Metagraph reality worth knowing

It drives the dossier and inspector text:

- Nodes are **hybrid** (several layers on one machine) or **dedicated**. On mainnet most metagraphs are
  3 hybrid nodes; DOR is the outlier with 3 hybrid + 19 dedicated dL1 nodes.
- ⚠️ **A peer id belongs to a LAYER, not to a machine** — each layer process runs its own keypair, so a
  hybrid answers with a different id on its l0 port than on its dl1 port (verified live 2026-08-09).
  `/api/metagraphs` therefore emits **`NodeInfo.ids`**, every layer's id for that IP in LAYERS order
  (`ids[0] === id`, the primary), and **signer matching reads `ids`, never `id` alone** — one matcher in
  `src/data/network.ts`, kept the only one by `src/data/signerMatchBoundary.test.ts`, because a local
  prefix compare looks like an ordinary string test and reintroduces the blind spot for that surface
  alone. Matching the primary only left every hybrid data-block signer rendering as `not in live set`
  while the machine sat right there in the list — the id set is per layer and so are the signatures.
- **cL1 is never a standalone node** — every cL1 node is also an L0 node, so the outer cL1
  shell is effectively always empty.
- **A metagraph has a real token only if it runs a cL1 cluster.** The `symbol` field is
  *always* set, so it is not a token signal (DED has a "DED" symbol but no token). The dossier's type
  descriptor derives from node roles, and a 0-node metagraph says just "metagraph" — type is unknowable
  without nodes.
- **The directory API lists l0/cl1/dl1 URLs for every metagraph whether or not that layer runs**, so
  URL presence means nothing. Only node presence does.
- Keep `config.METAGRAPHS` in sync with what the route returns, matched by `id`.
