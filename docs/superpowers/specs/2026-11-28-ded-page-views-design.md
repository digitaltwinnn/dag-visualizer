# One Digital Evidence record per view — design

2026-11-28. Short design (a small feature): the conversation's decisions, written down.

## Intent

Every view a visitor opens writes one fingerprint to Digital Evidence (DED) under the app's own
organisation, so the visualizer shows up as an ACTIVE organisation wherever DED's organisations are
listed — dagscan's evidence summary (5 organisations active in the last 24 h on 2026-11-28), DED's
own explorer, and this app's own Data blocks view and Data submitters card. Visibility is the goal
(user: "If our views go up, so will the … visibility on the explorers").

What it does NOT do: add metagraph snapshots. DED already snapshots continuously (~455K batches a
day); our records ride inside snapshots that happen anyway and raise the batch counts.

## Goals, non-goals, anti-goals

- **Goal:** one record per view opened, landing within seconds of the view.
- **Non-goals:** a durable queue, a stored copy of each view, an Upstash queue, a rate limit of our own
  (user: "DED will already have a cap, no need to build one extra in our app"), any UI.
- **Anti-goals:** anything about the visitor in a record (it is permanent and public); a preview or
  local build writing records; any change to how the app ranks or colours DED's organisations — our
  organisation is ranked by the same rules as every other.

## Approaches

1. **Straight through (chosen).** The browser beacons each view to our own route; the route answers
   at once and submits to DED in `after()`. Fewest parts, records land in seconds so "last seen"
   stays current. A transient failure is retried inside the same `after()` call (user, 2026-11-28:
   "there could just be some network / API outage"); an outage longer than the retries loses that
   view's record, logged — acceptable for a visibility goal.
2. Queue in Upstash, submit on the quarter-hourly cron. Loses nothing in a DED outage, but records
   land up to 15 minutes late and it is one more job. Not needed for visibility.
3. Build records from Vercel Analytics counts. Dropped: the records would be made from a total,
   not from real views (convention 10).

## What counts as a view (user: option B)

Every view opened: the first page load, plus every URL change `RouteSync` publishes or follows —
the four 3D views, the Snapshots registers (`/blocks`, `/data-blocks`), `/about`, `/soon`, and
back/forward steps onto another path. The same unit Vercel Analytics counts. Tour stops do not
count (the tour holds the URL; `RouteSync` already returns on `briefing`), and the view the tour
ends on counts as it publishes. *(Builder's call recorded here: registers and back/forward count.)*

**Cap: 100 views per browser session** (user), counted in `sessionStorage`; past it the browser
sends nothing.

## The record

A view is `{ path, at, id }`: the path from a fixed allow-list of the app's routes, the ISO time,
and a fresh UUIDv4. Nothing about the visitor. The browser sends `{ path, id }`; the SERVER stamps
`at` when the beacon arrives (planning call, 2026-11-28: a visitor's wrong clock can then neither
mis-date a record nor get it rejected by a skew window).

The DED submission (from DED's docs, `sign-and-submit-data` + its signing reference):

- `POST https://de-api.constellationnetwork.io/v1/fingerprints`, header `X-API-Key`, body an array
  of one submission (the docs show `/fingerprint` singular in one example — confirm against the
  live API).
- `content`: `orgId`, `tenantId` (ours, from the DED dashboard), `eventId` = the view's `id`,
  `documentId` = `view:<path>`, `documentRef` = SHA-256 hex of the view's canonical JSON,
  `timestamp` = `at`, `version: 1`.
- `metadata.tags`: `{ kind: "page-view", path }` (≤ 6 tags, values ≤ 32 chars). Treat as public.
- Signed with secp256k1, algorithm `SECP256K1_RFC8785_V1`, through the official SDK
  `@constellation-network/digital-evidence-sdk` (0.3.2 on npm; `generateFingerprint`, `DedClient`
  from `/network`) rather than hand-rolled signing.
- Success is per item: a 200 carries `accepted` per submission; `accepted: false`, 401 and 402
  (inactive subscription, insufficient credits) are logged.

## Where it lives

- **Browser:** one call beside `RouteSync`'s existing `track("view-switch")`, one on the first
  load, one on a popstate path change — `navigator.sendBeacon("/api/views", …)`. The cap and the
  payload are a pure module with a colocated test (rule 4).
- **Route `POST /api/views`:** writes only on PRODUCTION (`VERCEL_ENV === "production"`; preview
  and local answer 204 and write nothing — the `notesWritable()` precedent). Validates the body
  (path in the allow-list, a UUIDv4 id), answers 204, then in
  `after()` builds, signs and submits. **Retry (user, 2026-11-28):** up to 3 attempts, waiting 2 s then
  8 s, only on a transient failure — a network error or timeout, a 5xx, a 429. A 400/401/402 or an
  `accepted: false` is final. Every attempt sends the SAME signed submission (same `eventId`), so a
  retry after a lost reply cannot make a second record. The record builder is pure and tested; the route gets a test
  for the production gate and the validation.
- **Environment, Production scope only:** `DED_API_KEY`, `DED_ORG_ID`, `DED_TENANT_ID`,
  `DED_SIGNING_KEY` (a secp256k1 private key, hex). Never committed, never in a preview.
- `app/api/CLAUDE.md` gets the route's entry.

## Open, before code ships

- **Cost per record.** DED bills submissions against credits; the docs give no per-fingerprint
  credit cost for an API key (x402's pay-as-you-go price is $0.02 per fingerprint). The user's plan
  decides what 100 views a session costs.
- **The signing key — SETTLED 2026-11-28.** DED: "Each submitter needs a SECP256K1 keypair. The SDK
  can generate one" — no registration. One was generated with the SDK's `generateKeyPair()`; the
  private key is in Vercel as `DED_SIGNING_KEY` (Production) and in `~/.config/ded/signing-key`
  (mode 600, the local copy the first hand-sent record signs with). Public key
  `0425517c…385d60d`, address `DAG44D1gPrHvoBoYkaBqi8XMgRJtNaVJ7rb2FrxA`. All four variables are
  set, Production scope only. The organisation id is `e9d5ffbf-c6f3-44cc-a58f-599baa4765ad`.
- **First submission is a deliberate step.** One real record sent by hand (a script, on the user's
  go), then looked up at `GET /v1/fingerprints/{hash}` and on the DED explorer, before the route
  goes to production.

## Left to the builder

The exact allow-list source (`components/views.ts`' pages plus the doc paths), the time-skew
window, log wording, and whether the SDK's `DedClient` or a plain `fetch` sends the request.
