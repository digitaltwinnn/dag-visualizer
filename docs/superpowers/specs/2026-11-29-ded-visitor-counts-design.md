# Visitor counts on Digital Evidence — design

2026-11-29. Short design (it replaces one route's job): the conversation's decisions, written down.
Supersedes the sending half of `2026-11-28-ded-page-views-design.md`; the browser half stays.

## Intent

The app still wants to show as an ACTIVE organisation on Digital Evidence (DED) — dagscan, DED's
explorer, our own Data blocks view — but the plan is **500 free fingerprints a month** (user), and
one fingerprint per view spends that in days. So the app COUNTS visitors and sends one fingerprint
on a fixed clock, each carrying the count and a running total (user: "batching the visits in a
single fingerprint … and a total count along with it").

What we learned reading live DED snapshots (2026-11-29): a fingerprint never reaches the chain
itself. DED gathers an organisation's fingerprints into a BATCH and writes the batch's Merkle root
as one data update (`MetagraphBatchMessage { batchId, batchRoot, orgId, timestamp }`); the
metagraph's `onChainState` is DED's own and always empty. So the chain shows an organisation's
batches, and a record's content is PROVABLE (anyone holding it can check it against its
fingerprint) but published only where we publish it. DED's commitment ran ~25 hours behind for
every organisation that day — a record lands on chain a day late, which is DED's queue, not ours.

## Goals, non-goals, anti-goals

- **Goal:** a fixed number of fingerprints a day, whatever the traffic, each an honest count of
  unique visitors and views so far that UTC day plus all-time totals.
- **Non-goals:** all-time unique visitors (needs a lasting id in the browser — consent territory);
  any UI now (the stored records make a page possible later); a metagraph of our own.
- **Anti-goals:** anything about a visitor in a record or in the store (no IP, no raw key); a
  preview or local server counting or sending; a record that states a number we did not measure.

## Approaches

1. **Count in Redis, send on a 2-hour cron (chosen).** Fixed cost (12 a day, ≤ 372 a month),
   a fresh record every 2 hours keeps the organisation present all day.
2. One record a day. 30 a month, but present once a day only. Dropped.
3. A visitor id kept in the browser (localStorage). All-time uniques, but a lasting identifier
   needs consent in the EU. Dropped (user agreed the server-side daily key).
4. Queue each view and send in bulk. Still one fingerprint per view. Dropped.

## The design

- **Browser — unchanged.** `components/viewBeacon.ts` beacons `{ path, id }` from `RouteSync`,
  100 a session. Nothing stored on the visitor's device beyond that session counter.
- **`POST /api/views` counts.** Production only (`viewsWritable`, as now); the same body checks.
  It no longer calls DED. It derives a visitor key `HMAC-SHA256(CRON_SECRET, day | ip | user-agent)`
  (the notes limiter's idiom; `x-forwarded-for` is set by Vercel) and, in one round trip, adds the
  key to the day's HyperLogLog and increments the day's view counter. The key never leaves the
  function; the HLL keeps registers, not keys. A store failure is logged and the beacon still
  answers 204.
- **Key family `views:${STORE_NS}:`** — outside `t:` (a rebuild wipes that) like `sub:`/`geo:`:
  `uv:<day>` (HLL), `pv:<day>` (counter), `days` (hash: one `uniques,views` field per day, the
  totals' source — rewritten idempotently by every run, so a missed run loses nothing), `records` (the records sent, keep-forever), `month:<YYYY-MM>` (fingerprints sent).
  Pinned by a `keys.test.ts`, like the other families.
- **`GET /api/views/send` — a Vercel cron at `0 */2 * * *`**, `CRON_SECRET` auth, production
  only, fail-closed like the samplers. Each run builds ONE record:
  `{ day, through, uniques, views, visitorDays, viewsAllTime }` — today so far, and all-time
  totals including today — signs it with the existing SDK path (`ded.ts`) and submits it.
  `documentId` `visitors:<day>`, tags `kind: visitors`, `day`, `uniques`, `views`.
  `eventId` is a fixed UUID derived from the 2-hour slot, so a retry or a double cron fire cannot
  make a second record. It sends even when there were no visitors ("0" is measured, and keeps the
  organisation active). Every run first folds yesterday's and today's figures into `days` (before the config check,
  so a missing key never lets a day's 3-day keys expire unfolded).
  The record sent is appended to `records`.
- **Budget guard:** the run refuses once `month:<YYYY-MM>` reaches 450 — a ceiling on spend if a
  schedule is ever misconfigured, not a traffic limit.
- **Retries:** the existing transient-retry (2 s, 8 s, same signed submission) stays.
- **Env:** the four `DED_*` (Production only). `DED_SIGNING_KEY` was removed 2026-11-29 to stop
  per-view sending and goes back when this ships (local copy `~/.config/ded/signing-key`).
- **Docs:** `app/api/CLAUDE.md`'s `/api/views` entry rewritten, the cron added to its list;
  root `CLAUDE.md`'s Deploying paragraph names the new cron.

## Left to the builder

The exact UUID derivation for the slot's `eventId`, log wording, whether the HLL key expires once
its day is closed (it can — the totals hold the figure), and how the cron reads the per-day
estimate (`PFCOUNT` on the write token, which allows it).

## Order of shipping

Code first, with `DED_SIGNING_KEY` still absent (the cron then logs "not configured" and sends
nothing, while `/api/views` already counts). Then the key goes back and the next even hour sends
the first record — on the user's go.
