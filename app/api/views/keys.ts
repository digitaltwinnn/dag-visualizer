// The visitor-counts store family (`views:`) — the daily unique/view tallies the 2-hourly cron
// fingerprints onto Digital Evidence (docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md).
// OUTSIDE the `t:mainnet:*` tiers on purpose: a trends rebuild wipes that prefix, and these counts
// cannot be re-derived. Keeps the fixed `mainnet` segment (`STORE_NS`) like every other family.
import { STORE_NS } from "../trends/keys";

/** Day's unique visitors: a HyperLogLog of HMAC visitor keys (it keeps registers, never the keys themselves). */
export const uvKey = (day: string) => `views:${STORE_NS}:uv:${day}`;
/** Day's view counter. */
export const pvKey = (day: string) => `views:${STORE_NS}:pv:${day}`;
/** Counter of fingerprints sent that UTC month (the MONTH_CAP ceiling). */
export const monthKey = (month: string) => `views:${STORE_NS}:month:${month}`;
/** Sent marker for one two-hour slot (idempotency). */
export const sentKey = (slotStartIso: string) => `views:${STORE_NS}:sent:${slotStartIso}`;
/** Hash: day -> "uniques,views". */
export const DAYS_KEY = `views:${STORE_NS}:days`;
/** Sent records log. */
export const RECORDS_KEY = `views:${STORE_NS}:records`;
