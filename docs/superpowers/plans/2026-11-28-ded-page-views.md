# One Digital Evidence record per view — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every view a visitor opens on production writes one signed fingerprint to Digital Evidence under the app's own organisation.

**Architecture:** The browser beacons `{ path, id }` to `POST /api/views` on every view `RouteSync` publishes, capped at 100 per session. The route (production only) validates, answers 204, and in `after()` stamps the time, builds and signs the fingerprint with the DED SDK and submits it, retrying a transient failure twice. No store, no queue.

**Tech Stack:** Next 16 route handler + `after()` from `next/server`, `@constellation-network/digital-evidence-sdk@0.3.2` (`generateFingerprint`, `DedClient` from `/network`), vitest.

**Spec:** `docs/superpowers/specs/2026-11-28-ded-page-views-design.md`

## Global Constraints

- Writes ONLY when `process.env.VERCEL_ENV === "production"`; every other environment answers 204 and sends nothing to DED.
- A record carries nothing about the visitor: path, server time, a random UUIDv4 — nothing else.
- Session cap: `SESSION_CAP = 100` views per browser session (`sessionStorage`).
- DED base URL `https://de-api.constellationnetwork.io` (the SDK appends `/v1/fingerprints`); `DedClient` `timeout: 10_000`.
- Env vars (Production scope, already set): `DED_API_KEY`, `DED_ORG_ID`, `DED_TENANT_ID`, `DED_SIGNING_KEY`. Never logged, never committed.
- `documentId` = `view:<path>`; tags `{ kind: "page-view", path }`; `documentContent` = the record's JSON `{"path","at","id"}` in that key order (the SDK hashes it into `documentRef`).
- No rate limit of our own (user: DED caps), no Upstash.
- Retry (user, 2026-11-28): `RETRY_WAITS_MS = [2000, 8000]` — 3 attempts; transient only (a thrown non-`DedApiError`, or a `DedApiError` with status ≥ 500 or 429); the same submission object every attempt.
- Rule 4: every value export of a new `src/data/*.ts` module is referenced by its sibling test.
- Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A path with a trailing slash, a query or an unknown route** (`/geography/`, `/x`) — rejected by the route (400), never submitted with a made-up documentId. Pinned in Task 1's `parsePageView` tests.
2. **DED answers 200 with `accepted: false`, or throws (401/402/timeout/503)** — logged as one line naming the outcome and the event id, never thrown out of `after()`; only the timeout and the 503 are retried, with the same signed submission. Pinned in Task 3's `submitView` tests.
3. **Production with a variable missing** — no submit, one `console.warn` naming WHICH variable (never its value). Pinned in Task 3's `dedConfig` test and Task 4's route test.
4. **`sessionStorage` throws** (storage disabled) — the beacon sends nothing rather than sending uncapped. Pinned in Task 1's `nextCount` contract; `sendPageView` catches and returns.
5. **An oversized or non-JSON body** — 400 without parsing more than 1 KB. Pinned in Task 4's route tests.

---

### Task 1: The view vocabulary — allowed paths and the pure view module

**Files:**
- Modify: `components/views.ts` (add `PAGE_VIEW_PATHS`)
- Modify: `components/views.test.ts`
- Create: `src/data/pageView.ts`
- Test: `src/data/pageView.test.ts`

**Interfaces:**
- Produces: `PAGE_VIEW_PATHS: readonly string[]` (in `components/views.ts`) — `"/"`, every `ROUTED_VIEWS` slug as `/<slug>` (includes `/soon`), every `REGISTER_PAGE_LIST` slug, every `DOC_PATHS` value; derived, never a second list.
- Produces (in `src/data/pageView.ts`):
  - `type PageView = { path: string; id: string }`
  - `type PageViewRecord = PageView & { at: string }`
  - `SESSION_CAP = 100`
  - `parsePageView(body: unknown, paths: readonly string[]): PageView | null`
  - `nextCount(prev: string | null): number | null` — the session count after this view, or `null` when the cap is reached.
  - `recordOf(view: PageView, nowMs: number): PageViewRecord` — `at` = `new Date(nowMs).toISOString()`.
  - `recordJson(r: PageViewRecord): string` — `JSON.stringify({ path, at, id })`, that key order.

- [ ] **Step 1: Write the failing tests**

`components/views.test.ts`, new `describe("PAGE_VIEW_PATHS")`: contains `"/"`, `"/geography"`, `"/hypergraph"`, `"/snapshots"`, `"/trends"`, `"/blocks"`, `"/data-blocks"`, `"/about"`, `"/soon"`; has no duplicates; every entry starts with `/` and, except `"/"`, does not end with `/`.

`src/data/pageView.test.ts`:
```ts
const PATHS = ["/", "/geography"];
const ID = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";
it("accepts a listed path and a v4 uuid", () => expect(parsePageView({ path: "/geography", id: ID }, PATHS)).toEqual({ path: "/geography", id: ID }));
it.each([
  [{ path: "/geography/", id: ID }], [{ path: "/geography?x=1", id: ID }], [{ path: "/nope", id: ID }],
  [{ path: "/", id: "not-a-uuid" }], [{ path: "/", id: "3f1c2a8e-5b7d-1c9e-8a1f-2b3c4d5e6f70" }], // v1, not v4
  [{ path: "/" }], [null], ["/"], [[]],
])("rejects %j", (b) => expect(parsePageView(b, PATHS)).toBeNull());
it("drops extra fields", () => expect(parsePageView({ path: "/", id: ID, ip: "1.2.3.4" }, PATHS)).toEqual({ path: "/", id: ID }));
it("counts up to the cap and stops", () => {
  expect(nextCount(null)).toBe(1); expect(nextCount("41")).toBe(42);
  expect(nextCount(String(SESSION_CAP - 1))).toBe(SESSION_CAP); expect(nextCount(String(SESSION_CAP))).toBeNull();
  expect(nextCount("garbage")).toBe(1);
});
it("stamps the server time", () => expect(recordOf({ path: "/", id: ID }, Date.UTC(2026, 10, 28, 12)).at).toBe("2026-11-28T12:00:00.000Z"));
it("serialises in a fixed key order", () => expect(recordJson({ id: ID, at: "T", path: "/" })).toBe(`{"path":"/","at":"T","id":"${ID}"}`));
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run components/views.test.ts src/data/pageView.test.ts`
Expected: FAIL — `PAGE_VIEW_PATHS` / module `./pageView` not found.

- [ ] **Step 3: Implement `PAGE_VIEW_PATHS` and `src/data/pageView.ts`**

UUIDv4 check: `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i`. Path check is exact membership in `paths`. A header comment states the module's one job and that nothing about the visitor is ever a field.

- [ ] **Step 4: Run tests, typecheck and the coverage rule**

Run: `npx vitest run components/views.test.ts src/data/pageView.test.ts src/data/dataExportCoverage.test.ts && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add components/views.ts components/views.test.ts src/data/pageView.ts src/data/pageView.test.ts
git commit -m "Page views: the allowed paths and the pure view record"
```

---

### Task 2: The browser beacon, wired into RouteSync

**Files:**
- Create: `components/viewBeacon.ts`
- Modify: `components/RouteSync.tsx` (mount effect ~line 44, the push branch ~line 81, `onPop` ~line 89)

**Interfaces:**
- Consumes: `nextCount`, `PageView` (Task 1).
- Produces: `sendPageView(path: string): void` — reads `sessionStorage["ded-views"]`, `nextCount` → `null` returns; else writes the new count, then `navigator.sendBeacon("/api/views", new Blob([JSON.stringify({ path, id: crypto.randomUUID() })], { type: "application/json" }))`. The whole body is in one `try { … } catch { /* storage or beacon unavailable: send nothing */ }`.

- [ ] **Step 1: Implement `sendPageView` in `components/viewBeacon.ts`**

Header comment: one beacon per view opened, 100 per session, the record and the write live server-side (`app/api/views`).

- [ ] **Step 2: Wire the three call sites in `RouteSync.tsx`**

1. First load: at the end of the first `useEffect` (the seeding one), `sendPageView(location.pathname)`.
2. In-app switch: directly after `track("view-switch", { to: path })`, `sendPageView(path)`.
3. Back/forward: in `onPop`, `sendPageView(location.pathname)` once at the top (a popstate is always a URL change).

Tour stops need nothing: the subscriber already returns on `state.briefing != null`.

- [ ] **Step 3: Verify in the running dev server**

Run the dev server (one, shared — root `CLAUDE.md`), open `/geography` in the chrome-devtools MCP, switch to Snapshots, then Data blocks, then press Back.
Expected: four `POST /api/views` requests in the network list (payload `{path,id}` with paths `/geography`, `/snapshots` or `/data-blocks` as published, then the popped path). Until Task 4 lands they answer 404 — that is fine here. Then `sessionStorage.setItem("ded-views","100")` and switch view: no new request.

- [ ] **Step 4: Typecheck and test**

Run: `npm run typecheck && npx vitest run components/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add components/viewBeacon.ts components/RouteSync.tsx
git commit -m "Page views: a beacon per view opened, 100 a session"
```

---

### Task 3: The DED submission — config, fingerprint, submit

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm i @constellation-network/digital-evidence-sdk@0.3.2`)
- Create: `app/api/views/ded.ts`
- Test: `app/api/views/ded.test.ts`

**Interfaces:**
- Consumes: `PageViewRecord`, `recordJson` (Task 1).
- Produces:
  - `type DedConfig = { apiKey: string; orgId: string; tenantId: string; signingKey: string }`
  - `viewsWritable(env: NodeJS.ProcessEnv): boolean` — `env.VERCEL_ENV === "production"`.
  - `dedConfig(env: NodeJS.ProcessEnv): { ok: true; cfg: DedConfig } | { ok: false; missing: string[] }` — `missing` lists the absent variable NAMES.
  - `buildSubmission(r: PageViewRecord, cfg: DedConfig): Promise<FingerprintSubmission>` — `generateFingerprint({ orgId, tenantId, eventId: r.id, documentId: \`view:${r.path}\`, documentContent: recordJson(r), timestamp: new Date(r.at), includeMetadata: true, tags: { kind: "page-view", path: r.path } }, cfg.signingKey)`.
  - `type Submit = (s: FingerprintSubmission[]) => Promise<FingerprintSubmissionResult[]>`
  - `RETRY_WAITS_MS: readonly number[] = [2000, 8000]`
  - `isTransient(e: unknown): boolean` — true for a thrown non-`DedApiError`, or a `DedApiError` with `status >= 500 || status === 429`.
  - `submitView(r: PageViewRecord, cfg: DedConfig, submit?: Submit, sleep?: (ms: number) => Promise<void>): Promise<string>` — builds the submission ONCE, then tries `submit([sub])` up to `RETRY_WAITS_MS.length + 1` times, sleeping `RETRY_WAITS_MS[i]` before retry i+1, only while the error `isTransient`. Default `submit` is `new DedClient({ baseUrl: "https://de-api.constellationnetwork.io", apiKey, timeout: 10_000 }).fingerprints.submit`; default `sleep` a `setTimeout` promise. Resolves to ONE log line and never rejects: `"accepted <eventId> <hash>"`, `"rejected <eventId>: <errors joined>"`, `"failed <eventId>: <status or message>"` (a `DedApiError` gives its `status`); after a retry the line ends ` (attempt N)`.

- [ ] **Step 1: Install the SDK**

Run: `npm i @constellation-network/digital-evidence-sdk@0.3.2`
Expected: added to `dependencies`.

- [ ] **Step 2: Write the failing tests**

Use a key from the SDK's own `generateKeyPair()` inside the test (never the real one).
- `viewsWritable`: true only for `{ VERCEL_ENV: "production" }`; false for `"preview"`, `"development"`, `{}`.
- `dedConfig`: all four set → `ok: true` with the values; `DED_TENANT_ID` and `DED_SIGNING_KEY` absent → `{ ok: false, missing: ["DED_TENANT_ID", "DED_SIGNING_KEY"] }`; an empty string counts as missing.
- `buildSubmission`: `validateSubmission(sub)` (SDK) does not throw; `sub.attestation.content` has `eventId === r.id`, `documentId === "view:/geography"`, `timestamp === r.at`, `orgId`/`tenantId` from cfg; `documentRef === hashDocument(recordJson(r))` (SDK); `sub.metadata?.tags` equals `{ kind: "page-view", path: "/geography" }`; the proof's `id` is the test key's public key id (`getPublicKeyId`).
- `submitView` with a fake `submit`: `[{accepted:true,eventId,hash:"ab",errors:[]}]` → `"accepted <id> ab"`; `[{accepted:false,…,errors:["duplicate"]}]` → `"rejected <id>: duplicate"`; a fake that throws `new DedApiError("x", 402)` → `"failed <id>: 402"` after ONE call; a fake that always throws `new Error("timeout")` → `"failed <id>: timeout (attempt 3)"` after 3 calls, with the fake `sleep` called with 2000 then 8000; a fake that throws `new DedApiError("x", 503)` once then accepts → `"accepted <id> ab (attempt 2)"`, and both calls received the SAME submission object (`toBe`); `isTransient` true for `new Error("x")`, 500, 503, 429 and false for 400, 401, 402. None reject.

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run app/api/views/ded.test.ts`
Expected: FAIL — module `./ded` not found.

- [ ] **Step 4: Implement `app/api/views/ded.ts`**

Header comment: production-only, what a record holds and does not, what is retried and why the same submission is resent. Never put `apiKey` or `signingKey` into a returned string or a thrown message.

- [ ] **Step 5: Run tests and typecheck**

Run: `npx vitest run app/api/views/ded.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json app/api/views/ded.ts app/api/views/ded.test.ts
git commit -m "Page views: build, sign and submit one DED fingerprint"
```

---

### Task 4: The route, and its docs

**Files:**
- Create: `app/api/views/route.ts`
- Test: `app/api/views/route.test.ts`
- Modify: `app/api/CLAUDE.md` (the route's entry), root `CLAUDE.md` (the Deploying paragraph's env-var sentence)

**Interfaces:**
- Consumes: `parsePageView`, `recordOf` (Task 1), `PAGE_VIEW_PATHS` (Task 1), `viewsWritable`, `dedConfig`, `submitView` (Task 3).
- Produces: `POST(req: Request): Promise<Response>`.

Flow: not `viewsWritable(process.env)` → 204. Read `await req.text()`; longer than 1024 chars or not JSON → 400. `parsePageView(json, PAGE_VIEW_PATHS)` null → 400. `dedConfig` not ok → `console.warn("[views] DED not configured, missing:", missing.join(", "))`, 204. Else `after(async () => console.log("[views]", await submitView(recordOf(view, Date.now()), cfg)))`, 204. `export const dynamic = "force-dynamic"` is not needed for POST; add nothing else.

- [ ] **Step 1: Write the failing route tests**

Mock `next/server`'s `after` to collect callbacks (`vi.mock("next/server", async (orig) => ({ ...(await orig()), after: (fn) => pending.push(fn) }))`) and `./ded`'s `submitView` (`vi.fn(async () => "accepted x y")`), keeping the real `viewsWritable`/`dedConfig`. Set `process.env` per test (`vi.stubEnv`).
- preview (`VERCEL_ENV=preview`, all four vars set) + valid body → 204, `pending` empty, `submitView` not called.
- production + valid body → 204; run `pending`; `submitView` called once with `{ path: "/geography", id: ID, at: <ISO string> }` and the config.
- production + `{ path: "/geography/", id: ID }` → 400; + `"not json"` → 400; + a 2 KB string → 400; none call `submitView`.
- production with `DED_SIGNING_KEY` unset → 204, `console.warn` called with a message containing `DED_SIGNING_KEY` and not the API key's value, `submitView` not called.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run app/api/views/route.test.ts`
Expected: FAIL — module `./route` not found.

- [ ] **Step 3: Implement `app/api/views/route.ts`**

- [ ] **Step 4: Run the whole suite, typecheck and a production build**

Run: `npm test && npm run typecheck && npx next build`
Expected: all PASS; the build lists `ƒ /api/views`.

- [ ] **Step 5: Verify the dev round trip**

With the dev server: a view switch's `POST /api/views` answers 204 (not production → nothing sent; no `[views]` log line).

- [ ] **Step 6: Write the docs**

`app/api/CLAUDE.md`: `/api/views` — POST only, production-only writes (`VERCEL_ENV`), one DED fingerprint per view, the record's fields and that nothing about the visitor is one, the 100-a-session cap living in the browser, the transient-only retry (no store or queue), the four env vars. Root `CLAUDE.md` Deploying: "the page views add `DED_API_KEY`, `DED_ORG_ID`, `DED_TENANT_ID` and `DED_SIGNING_KEY` (Production only — previews never write)".

- [ ] **Step 7: Commit**

```bash
git add app/api/views/route.ts app/api/views/route.test.ts app/api/CLAUDE.md CLAUDE.md
git commit -m "Page views: POST /api/views, production-only, one DED record per view"
```

---

### Task 5: The first record, by hand (needs the user's go)

**Files:**
- Create: `scripts/ded-view-check.ts`

**Interfaces:**
- Consumes: `recordOf` (Task 1), `buildSubmission`, `submitView` (Task 3).
- Produces: a CLI — `npx tsx scripts/ded-view-check.ts validate|submit`. Reads `DED_API_KEY`, `DED_ORG_ID`, `DED_TENANT_ID` from the environment and the signing key from `DED_SIGNING_KEY` or else the file `~/.config/ded/signing-key`. Builds one record for path `/` with a fresh UUID. `validate` calls `DedClient.fingerprints.validate` (no credits consumed) and prints the result; `submit` calls `submitView` and, on `accepted`, prints `https://digitalevidence.constellationnetwork.io/fingerprint/<hash>`. Never prints a key.

- [ ] **Step 1: Implement the script; typecheck**

Run: `npm run typecheck`
Expected: PASS (scripts/ is in the typecheck).

- [ ] **Step 2: Commit**

```bash
git add scripts/ded-view-check.ts
git commit -m "Page views: a hand check — validate, then one real record"
```

- [ ] **Step 3: The user runs `validate`** (their API key in their own shell, never pasted here)

`DED_API_KEY=… DED_ORG_ID=e9d5ffbf-c6f3-44cc-a58f-599baa4765ad DED_TENANT_ID=… npx tsx scripts/ded-view-check.ts validate`
Expected: `accepted: true`, no errors. If not, stop and read the errors before anything else.

- [ ] **Step 4: On the user's go, the user runs `submit`**

Expected: an `accepted` line and an explorer URL. Open it, and `GET https://de-api.constellationnetwork.io/v1/fingerprints/<hash>`; within about a minute the status reaches `FINALIZED_COMMITMENT`. Record the hash and the credits it cost in `.superpowers/sdd/progress.md`.

- [ ] **Step 5: Hand back for the PR**

The feature is complete on the branch; deploying to production (the merge) is the user's call.
