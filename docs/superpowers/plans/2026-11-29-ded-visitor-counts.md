# Visitor counts on Digital Evidence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/api/views` stops sending one DED fingerprint per view and instead counts unique visitors
and views per UTC day in Redis; a 2-hourly cron sends ONE fingerprint carrying today's figures and
all-time totals.

**Architecture:** The browser half is unchanged. The route adds a daily HMAC visitor key to a Redis
HyperLogLog and increments a view counter (in `after()`). A new cron route folds the per-day figures
into a keep-forever `days` hash, then — guarded by a per-slot claim and a monthly ceiling — signs and
submits one record through the existing DED SDK path (`ded.ts`, generalised from a page view to any
document).

**Tech Stack:** Next 16 route handlers, `@upstash/redis` (write token), `@constellation-network/digital-evidence-sdk@0.3.2`, vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`

## Global Constraints

- Production only: every write (count, fold, send) gated on `viewsWritable(env)` (`VERCEL_ENV === "production"`); the cron also fails closed without `CRON_SECRET` (the samplers' exact check).
- Nothing about a visitor is stored or logged: no IP, no user-agent, no visitor key in a log line or a record.
- Visitor key: `HMAC-SHA256(CRON_SECRET, `${day}|${ip}|${userAgent}`)` hex; ip = first `x-forwarded-for` entry, else `x-real-ip`, else `"unknown"`; user-agent absent → `""`.
- Key family `views:${STORE_NS}:` (`STORE_NS` from `app/api/trends/keys.ts`), outside `t:`.
- Cron schedule `0 */2 * * *` at path `/api/views/send`; slot = 2 hours (`SLOT_MS = 7_200_000`), UTC.
- Monthly ceiling `MONTH_CAP = 450` fingerprints (UTC month).
- Per-day keys `uv:` / `pv:` expire after 3 days (`DAY_KEY_TTL_S = 259_200`); `days`, `records` keep forever.
- Send even at zero visitors.
- Retries unchanged: `RETRY_WAITS_MS = [2000, 8000]`, the same signed submission each attempt.
- Tags: `kind: "visitors"`, `day`, `uniques`, `views` (values are strings ≤ 32 chars); `documentId` `visitors:<day>`.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A beacon with no `x-forwarded-for` (or no user-agent) still counts a view, under the `"unknown"` / `""` fallback — never a throw. (Task 3 test.)
2. Upstash down during a beacon: the route still answers 204, the failure is logged by error NAME only. (Task 3 test.)
3. The cron runs at 00:00 with beacons that arrived after 22:00 yesterday: yesterday's FINAL figures are folded into `days`, so the totals include them. (Task 4 test.)
4. `DED_SIGNING_KEY` absent (true in production today): the run still folds days (so the 3-day TTL never loses a day) and sends nothing, claims nothing. (Task 4 test.)
5. Vercel fires the cron twice for one slot: one fingerprint, the second run answers `duplicate`. (Task 4 test.)

---

### Task 1: The pure visitor module and its keys

**Files:**
- Create: `app/api/views/visitors.ts`, `app/api/views/visitors.test.ts`
- Create: `app/api/views/keys.ts`, `app/api/views/keys.test.ts`

**Interfaces:**
- Produces (`visitors.ts`):
  - `SLOT_MS = 7_200_000`, `MONTH_CAP = 450`, `DAY_KEY_TTL_S = 259_200`
  - `dayOf(ms: number): string` — UTC `YYYY-MM-DD`
  - `monthOf(ms: number): string` — UTC `YYYY-MM`
  - `slotStartOf(ms: number): string` — ISO of `floor(ms / SLOT_MS) * SLOT_MS`
  - `slotEventId(slotStartIso: string): string` — sha256 of `dagvisualizer-visitors:${slotStartIso}`, first 16 bytes, version nibble set to 5 (`b[6] = (b[6] & 0x0f) | 0x50`), variant (`b[8] = (b[8] & 0x3f) | 0x80`), formatted 8-4-4-4-12 lowercase
  - `type VisitorRecord = { day: string; through: string; uniques: number; views: number; visitorDays: number; viewsAllTime: number }`
  - `visitorRecordJson(r: VisitorRecord): string` — keys in exactly that order
  - `dayValue(uniques: number, views: number): string` → `"uniques,views"`
  - `totalsOf(days: Record<string, string> | null): { visitorDays: number; views: number }` — sums every field's `"u,v"`; a field that does not parse as two non-negative integers is skipped
- Produces (`keys.ts`): `uvKey(day)`, `pvKey(day)`, `monthKey(month)`, `sentKey(slotStartIso)`, `DAYS_KEY`, `RECORDS_KEY`

- [ ] **Step 1: Write the failing tests**

`visitors.test.ts`:
- `dayOf(Date.UTC(2026,10,29,23,59,59))` → `"2026-11-29"`; `monthOf` same instant → `"2026-11"`.
- `slotStartOf(Date.UTC(2026,10,29,1,59,59,999))` → `"2026-11-29T00:00:00.000Z"`; `slotStartOf(Date.UTC(2026,10,29,2))` → `"2026-11-29T02:00:00.000Z"`.
- `slotEventId("2026-11-29T02:00:00.000Z")` matches `/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/`, equals itself on a second call, differs from the `04:00` slot's.
- `visitorRecordJson({ viewsAllTime: 6, visitorDays: 5, views: 4, uniques: 3, through: "T", day: "D" })` → `'{"day":"D","through":"T","uniques":3,"views":4,"visitorDays":5,"viewsAllTime":6}'`.
- `totalsOf({ "2026-11-28": "3,10", "2026-11-29": "2,4", bad: "x" })` → `{ visitorDays: 5, views: 14 }`; `totalsOf(null)` → `{ visitorDays: 0, views: 0 }`.
- `dayValue(3, 10)` → `"3,10"`.

`keys.test.ts` pins the strings: `uvKey("2026-11-29")` = `"views:mainnet:uv:2026-11-29"`, `pvKey` = `"views:mainnet:pv:2026-11-29"`, `monthKey("2026-11")` = `"views:mainnet:month:2026-11"`, `sentKey("2026-11-29T02:00:00.000Z")` = `"views:mainnet:sent:2026-11-29T02:00:00.000Z"`, `DAYS_KEY` = `"views:mainnet:days"`, `RECORDS_KEY` = `"views:mainnet:records"`.

- [ ] **Step 2: Run** `npx vitest run app/api/views/visitors.test.ts app/api/views/keys.test.ts` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement both modules** (`node:crypto` `createHash` for the event id). File header comment names the spec and says the family sits outside `t:` on purpose.
- [ ] **Step 4: Run the same command** — Expected: PASS.
- [ ] **Step 5: Commit** `git add app/api/views/visitors* app/api/views/keys*` — "Visitor counts: the pure slot, record and key module".

### Task 2: `ded.ts` submits any document; the per-view record goes

**Files:**
- Modify: `app/api/views/ded.ts`, `app/api/views/ded.test.ts`
- Modify: `src/data/pageView.ts`, `src/data/pageView.test.ts` (drop `PageViewRecord`, `recordOf`, `recordJson` and their test block; update the header comment: the browser's beacon and its check, the record now built by the cron)
- Modify: `scripts/ded-view-check.ts`

**Interfaces:**
- Produces: `type DedDoc = { eventId: string; documentId: string; content: string; at: string; tags: Record<string, string> }`
- `buildSubmission(doc: DedDoc, cfg: DedConfig): Promise<FingerprintSubmission>` — `generateFingerprint({ orgId, tenantId, eventId: doc.eventId, documentId: doc.documentId, documentContent: doc.content, timestamp: new Date(doc.at), includeMetadata: true, tags: doc.tags }, cfg.signingKey)`
- `submitDoc(doc: DedDoc, cfg: DedConfig, submit?: Submit, sleep?): Promise<string>` — replaces `submitView`, same behaviour and line grammar with `doc.eventId` where `r.id` was (`accepted <eventId> <hash>`, `rejected <eventId>: …`, `failed <eventId>: …`, ` (attempt N)`).
- Unchanged: `viewsWritable`, `dedConfig`, `isTransient`, `RETRY_WAITS_MS`, `DedConfig`, `Env`, `Submit`.

- [ ] **Step 1: Update `ded.test.ts`** to a `DedDoc` fixture (`{ eventId: ID, documentId: "visitors:2026-11-29", content: '{"day":"2026-11-29"}', at: "2026-11-29T12:00:00.000Z", tags: { kind: "visitors", day: "2026-11-29", uniques: "3", views: "10" } }`); `buildSubmission`'s test asserts `documentRef === hashDocument(doc.content)`, `documentId`, `eventId`, and `metadata.tags` equal the doc's tags; every `submitView` test becomes `submitDoc` with the same expected lines. Remove the record block from `pageView.test.ts`.
- [ ] **Step 2: Run** `npx vitest run app/api/views/ded.test.ts src/data/pageView.test.ts` — Expected: FAIL (`submitDoc` missing).
- [ ] **Step 3: Implement**; header comment of `ded.ts` updated (the submission half of the visitor counts, cron-driven; no visitor data).
- [ ] **Step 4: Rewrite `scripts/ded-view-check.ts` as `validate` only** (submitting is the cron's job; a hand submit would spend the budget): it builds a `VisitorRecord` of zeros for now (`dayOf`, `slotStartOf`, `slotEventId` from Task 1), the same `DedDoc` the cron builds (export a `visitorDoc(r: VisitorRecord, slotStartIso: string): DedDoc` from `visitors.ts` in this step — add its test to `visitors.test.ts`: tags and `documentId` as in Global Constraints, `eventId = slotEventId(slotStartIso)`, `at = r.through`, `content = visitorRecordJson(r)`), and calls `client.fingerprints.validate`. Keeps the name-only catch.
- [ ] **Step 5: Run** `npx vitest run app/api/views src/data/pageView.test.ts && npm run typecheck` — Expected: PASS except `route.ts` / `route.test.ts` still on `submitView`, which Task 3 rewrites: if typecheck fails ONLY there, proceed and fix nothing else.
- [ ] **Step 6: Commit** — "Visitor counts: the DED submission takes any document".

### Task 3: The views store and counting on `/api/views`

**Files:**
- Create: `app/api/views/store.ts` (no test: a thin client wrapper, like `app/api/trends/store.ts`)
- Create: `app/api/views/count.ts`, `app/api/views/count.test.ts`, `app/api/views/fakeViewsStore.ts` (test-only fake shared by Task 4)
- Modify: `app/api/views/route.ts`, `app/api/views/route.test.ts`

**Interfaces:**
- Produces (`store.ts`):
  ```ts
  export interface ViewsStore {
    /** One MULTI: PFADD uv member, EXPIRE uv ttl, INCR pv, EXPIRE pv ttl. */
    count(uv: string, pv: string, member: string, ttlS: number): Promise<void>;
    pfcount(key: string): Promise<number>;
    /** A counter's value, 0 when absent. */
    getCount(key: string): Promise<number>;
    hset(key: string, map: Record<string, string>): Promise<void>;
    hgetall(key: string): Promise<Record<string, string> | null>;
    /** SET key "1" NX EX ttl → true when this call set it. */
    claim(key: string, ttlS: number): Promise<boolean>;
    /** INCR, then EXPIRE when ttlS is given; the new value. */
    incr(key: string, ttlS?: number): Promise<number>;
    rpush(key: string, value: string): Promise<void>;
  }
  export function viewsStore(): ViewsStore; // UPSTASH_KV_REST_API_URL + UPSTASH_KV_REST_API_TOKEN, automaticDeserialization: false
  ```
  Header comment: this family alone uses PF commands, on the WRITE token (the read-only token refuses them; nothing reads this family on that token). Native PFADD is used, not `submitters/sketch.ts`, because beacons arrive concurrently and a GET/SET sketch would lose adds.
- Produces (`count.ts`):
  - `visitorKey(headers: Headers, day: string, secret: string): string`
  - `countView(store: ViewsStore, headers: Headers, nowMs: number, secret: string): Promise<void>` — `store.count(uvKey(day), pvKey(day), visitorKey(...), DAY_KEY_TTL_S)` with `day = dayOf(nowMs)`
- Produces (`fakeViewsStore.ts`): `fakeViewsStore(): ViewsStore & { data: Map<string, unknown> }` — PF keys as `Set<string>`, counters as numbers, hashes as `Record<string,string>`, lists as arrays; `claim` honours NX.

- [ ] **Step 1: Write the failing tests**

`count.test.ts`:
- same ip + ua + day → same key; another day → different; another ip → different; the key never contains the ip string.
- uses the FIRST `x-forwarded-for` entry (`"1.1.1.1, 2.2.2.2"` keys like `"1.1.1.1"`); no ip headers and no user-agent → a key (no throw), equal to the one for ip `"unknown"`, ua `""`.
- `countView` on the fake at `Date.UTC(2026,10,29,10)` twice with the same headers and once with another ip → `pfcount(uvKey("2026-11-29")) === 2`, `getCount(pvKey("2026-11-29")) === 3`.

`route.test.ts` (rewrite around a mocked `./count` `countView` and `./store` `viewsStore`):
- off production → 204, nothing scheduled.
- production + valid beacon → 204, one `after()` callback; running it calls `countView` once with a `Headers` and a number. **No DED variable is needed** to count (stub none of them).
- the three 400 cases stay.
- production + no `CRON_SECRET` → 204, nothing scheduled, a warn naming `CRON_SECRET`.
- Review Focus 2: `countView` rejects with `new Error("redis down 10.0.0.1")` → the response is still 204 and the logged line contains `Error` and not `10.0.0.1`.

- [ ] **Step 2: Run** `npx vitest run app/api/views/count.test.ts app/api/views/route.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement `store.ts`, `count.ts`, the fake, and the route**: route keeps the production gate and body checks, needs `CRON_SECRET` (missing → warn by name, 204), then `after(async () => { try { await countView(viewsStore(), req.headers, Date.now(), secret) } catch (e) { console.warn("[views] count failed:", e instanceof Error ? e.name : "error") } })`. Read `req.headers` before `after()` (copy into a `new Headers(req.headers)`). Update the route's header comment.
- [ ] **Step 4: Run** `npx vitest run app/api/views src/data && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** — "Visitor counts: /api/views counts unique visitors and views per day".

### Task 4: The send run and its cron

**Files:**
- Create: `app/api/views/send.ts`, `app/api/views/send.test.ts`
- Create: `app/api/views/send/route.ts`, `app/api/views/send/route.test.ts`
- Modify: `vercel.json` (add `{ "path": "/api/views/send", "schedule": "0 */2 * * *" }`)

**Interfaces:**
- Consumes: Task 1 (`visitors.ts`, `keys.ts`), Task 2 (`submitDoc`, `dedConfig`, `Submit`, `DedConfig`), Task 3 (`ViewsStore`, `fakeViewsStore`).
- Produces:
  ```ts
  export type SendResult =
    | { state: "unconfigured"; missing: string[] }
    | { state: "duplicate"; slot: string }
    | { state: "capped"; month: string; sent: number }
    | { state: "sent" | "rejected" | "failed"; slot: string; line: string; record: VisitorRecord };
  export function runSend(deps: { store: ViewsStore; env: Env; nowMs: number; submit?: Submit; sleep?: (ms: number) => Promise<void> }): Promise<SendResult>;
  ```
  Order, which the tests pin:
  1. **Fold** yesterday and today: for each `d`, `pv = getCount(pvKey(d))`; when `pv > 0`, `hset(DAYS_KEY, { [d]: dayValue(pfcount(uvKey(d)), pv) })`.
  2. `dedConfig(env)`; not ok → `unconfigured` (nothing claimed).
  3. `claim(sentKey(slot), 7 days)`; false → `duplicate`.
  4. `incr(monthKey(month), 40 days)`; above `MONTH_CAP` → `capped`.
  5. Record: `day` today, `through` `new Date(nowMs).toISOString()`, `uniques`/`views` today's (0 when absent), `visitorDays`/`viewsAllTime` from `totalsOf(hgetall(DAYS_KEY))`.
  6. `line = submitDoc(visitorDoc(record, slot), cfg, submit, sleep)`; `accepted` → `rpush(RECORDS_KEY, JSON.stringify({ ...record, slot, hash }))` and `sent`; `rejected …` → `rejected`; else `failed`.
- Cron route `GET`: `maxDuration = 60`; the samplers' `CRON_SECRET` check (401); not `viewsWritable` → `{ state: "off" }` 200; else `runSend({ store: viewsStore(), env: process.env, nowMs: Date.now() })`, logs one `[visitors]` line (state + slot + figures + line; never a key) and answers the result as JSON (the record has nothing private). A thrown store error → 500 `{ error: name }`.

- [ ] **Step 1: Write the failing tests** (`send.test.ts`, fake store, a `vi.fn` submit answering `[{ accepted: true, hash: "h1" }]`, `noSleep`, `ENV` with the four DED vars):
- sends one record at `Date.UTC(2026,10,29,10,5)` after 2 counted visitors / 3 views today and `days` holding `"2026-11-28": "4,9"`: `submit` called once; record `{ day: "2026-11-29", uniques: 2, views: 3, visitorDays: 6, viewsAllTime: 12 }`; the submission's `eventId === slotEventId("2026-11-29T10:00:00.000Z")`; `RECORDS_KEY` holds one entry with `hash: "h1"`.
- zero visitors → still sends, `uniques: 0, views: 0`.
- second run in the same slot → `duplicate`, `submit` called once in total (Review Focus 5).
- `DED_SIGNING_KEY: ""` → `unconfigured` naming it, no submit, `sentKey` not set, and `DAYS_KEY` holds today's figures (Review Focus 4).
- `monthKey("2026-11")` pre-set to 450 → `capped` with `sent: 451`, no submit.
- at `Date.UTC(2026,10,30,0,0,30)` with beacons counted on the 29th at 23:30 → `DAYS_KEY["2026-11-29"]` includes them and the record's `visitorDays` counts them; record `day` is `"2026-11-30"` (Review Focus 3).
- submit answers `[{ accepted: false, errors: ["dup"] }]` → `rejected`, nothing appended.

`send/route.test.ts`: no `CRON_SECRET` → 401; wrong bearer → 401; right bearer off production → 200 `{ state: "off" }` and `runSend` not called (mock `../send`).

- [ ] **Step 2: Run** `npx vitest run app/api/views` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** `send.ts`, the cron route, and the `vercel.json` entry.
- [ ] **Step 4: Run** `npx vitest run app/api/views && npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** — "Visitor counts: one DED record every 2 hours, from a cron".

### Task 5: Docs, the full gate and the ledger

**Files:**
- Modify: `app/api/CLAUDE.md` (rewrite the `/api/views` entry: counting, the `views:mainnet:` family and why native PF on the write token, the `/api/views/send` cron, the slot claim, the 450 ceiling, folding before the config check, `scripts/ded-view-check.ts validate`)
- Modify: `CLAUDE.md` (Deploying: the crons list names `/api/views/send` every 2 hours; the DED vars sentence says they sign the visitor records)
- Create: `.superpowers/sdd/2026-11-29-ded-visitor-counts/progress.md` (per-task status, the calls made, and the shipping order: merge with `DED_SIGNING_KEY` absent, then re-add it on the user's go)

- [ ] **Step 1: Edit the docs** as listed; present tense, no history.
- [ ] **Step 2: Full gate** `npm run typecheck && npm test && npx next build` — Expected: all green; the build lists `/api/views/send` as `ƒ`.
- [ ] **Step 3: Commit** — "Visitor counts: docs and ledger".
