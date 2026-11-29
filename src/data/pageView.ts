// ONE VIEW OPENED, AS A BEACON (2026-11-28; the record it once became was replaced 2026-11-29 by
// the visitor counts, `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`). Every view a
// visitor opens beacons `{ path, id }` to `/api/views`, which counts it. This module is the pure half
// the browser's beacon and its check share: what a beacon may say and the per-session cap. The
// record DED receives is built by the cron (`app/api/views/visitors.ts`), not here.
//
// ⚠️ NOTHING ABOUT THE VISITOR IS EVER A FIELD. `parsePageView` keeps the two fields it knows and
// drops whatever else a body holds.

/** What the browser sends for one view. */
export type PageView = { path: string; id: string };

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
