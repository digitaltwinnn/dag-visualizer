// ONE VIEW OPENED, AS A RECORD (2026-11-28, `docs/superpowers/specs/2026-11-28-ded-page-views-design.md`).
// Every view a visitor opens beacons `{ path, id }` to `/api/views`, which on production writes one
// Digital Evidence fingerprint for it. This module is the pure half both ends share: what a beacon
// may say, the per-session cap, and the record's exact shape.
//
// ⚠️ NOTHING ABOUT THE VISITOR IS EVER A FIELD. A record is the path, the time and a random id —
// it is permanent and public on the ledger, so an IP, an agent string or a session id could never
// be taken back. `parsePageView` keeps the two fields it knows and drops whatever else a body holds.
// The time is the SERVER's (`recordOf`): a visitor's wrong clock can neither mis-date a record nor
// get it refused.

/** What the browser sends for one view. */
export type PageView = { path: string; id: string };
/** One view as it is fingerprinted: the beacon plus the server's time. */
export type PageViewRecord = PageView & { at: string };

/** Views a browser session beacons at most (user, 2026-11-28). */
export const SESSION_CAP = 100;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The view a beacon body names, or null: an exact path from `paths` and a v4 uuid, nothing else kept. */
export function parsePageView(body: unknown, paths: readonly string[]): PageView | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const { path, id } = body as Record<string, unknown>;
  if (typeof path !== "string" || !paths.includes(path)) return null;
  if (typeof id !== "string" || !UUID_V4.test(id)) return null;
  return { path, id };
}

/** The session's count after this view, or null once `SESSION_CAP` views were sent; an unreadable
 *  stored count starts over. */
export function nextCount(prev: string | null): number | null {
  const n = prev === null ? 0 : Number.parseInt(prev, 10);
  const count = Number.isFinite(n) && n >= 0 ? n : 0;
  return count >= SESSION_CAP ? null : count + 1;
}

/** The record for a view, stamped with the server's time. */
export function recordOf(view: PageView, nowMs: number): PageViewRecord {
  return { path: view.path, at: new Date(nowMs).toISOString(), id: view.id };
}

/** The record's JSON in a fixed key order — path, at, id — the bytes its fingerprint hashes. */
export function recordJson(r: PageViewRecord): string {
  return JSON.stringify({ path: r.path, at: r.at, id: r.id });
}
