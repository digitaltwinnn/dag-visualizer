// THE SEND RUN — the two-hourly cron's body (docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md,
// `GET /api/views/send` and the budget guard). One run, in this order:
//   1. FOLD yesterday's and today's per-day figures (`dayFigures` of the day's visitor hash: uniques
//      exact, each visitor's views capped at SESSION_CAP) into the keep-forever `days` hash — BEFORE the
//      config check, so a missing DED key never lets a day's 3-day keys expire unfolded, and at
//      midnight yesterday's FINAL figures (beacons after the 22:00 run) still land.
//   2. The four DED variables; without them nothing is claimed or sent (`unconfigured`).
//   3. CLAIM the two-hour slot (SET NX): a double cron fire answers `duplicate` and sends nothing.
//   4. Count the attempt into the UTC month; past MONTH_CAP the run refuses (`capped`) — a ceiling
//      on spend should a schedule be misconfigured, not a traffic limit. Every claimed attempt
//      counts, sent or not.
//   5. Build today's record (all-time totals include today) and submit it under the slot's own
//      event id; an accepted record is appended to `records` with its hash.
// Zero visitors still sends: "0" is measured, and it keeps the organisation active.
import { submitDoc, dedConfig, type Env, type Submit } from "./ded";
import { SESSION_CAP } from "@/src/data/pageView";
import { DAYS_KEY, monthKey, RECORDS_KEY, sentKey, vvKey } from "./keys";
import type { ViewsStore } from "./store";
import { dayFigures, dayOf, dayValue, MONTH_CAP, monthOf, slotStartOf, totalsOf, visitorDoc, type VisitorRecord } from "./visitors";

/** A slot's sent marker outlives any retry or double fire of that slot. */
export const SENT_KEY_TTL_S = 604_800;
/** A month's counter outlives its month. */
export const MONTH_KEY_TTL_S = 3_456_000;
const DAY_MS = 86_400_000;

export type SendResult =
  | { state: "unconfigured"; missing: string[] }
  | { state: "duplicate"; slot: string }
  | { state: "capped"; month: string; sent: number }
  | { state: "sent" | "rejected" | "failed"; slot: string; line: string; record: VisitorRecord };

export async function runSend(deps: {
  store: ViewsStore;
  env: Env;
  nowMs: number;
  submit?: Submit;
  sleep?: (ms: number) => Promise<void>;
}): Promise<SendResult> {
  const { store, env, nowMs } = deps;
  const today = dayOf(nowMs);

  // 1. Fold, yesterday first. A store error here propagates (the route answers 500).
  const todays = { uniques: 0, views: 0 };
  for (const d of [dayOf(nowMs - DAY_MS), today]) {
    const f = dayFigures(await store.hgetall(vvKey(d)), SESSION_CAP);
    if (f.views <= 0) continue;
    await store.hset(DAYS_KEY, { [d]: dayValue(f.uniques, f.views) });
    if (d === today) Object.assign(todays, f);
  }

  // 2. Configured?
  const conf = dedConfig(env);
  if (!conf.ok) return { state: "unconfigured", missing: conf.missing };

  // 3. One record per slot.
  const slot = slotStartOf(nowMs);
  if (!(await store.claim(sentKey(slot), SENT_KEY_TTL_S))) return { state: "duplicate", slot };

  // 4. The monthly ceiling.
  const month = monthOf(nowMs);
  const sent = await store.incr(monthKey(month), MONTH_KEY_TTL_S);
  if (sent > MONTH_CAP) return { state: "capped", month, sent };

  // 5. The record, then the submission.
  const totals = totalsOf(await store.hgetall(DAYS_KEY));
  const record: VisitorRecord = {
    day: today,
    through: new Date(nowMs).toISOString(),
    uniques: todays.uniques,
    views: todays.views,
    visitorDays: totals.visitorDays,
    viewsAllTime: totals.views,
  };
  const line = await submitDoc(visitorDoc(record, slot), conf.cfg, deps.submit, deps.sleep);
  // `accepted <eventId> <hash>[ (attempt N)]` — the hash is the third token, the suffix dropped.
  const accepted = /^accepted \S+ (\S+)/.exec(line);
  if (accepted) {
    try {
      await store.rpush(RECORDS_KEY, JSON.stringify({ ...record, slot, hash: accepted[1] }));
    } catch (e) {
      // DED accepted it: the line is the only trace left, so it goes to the log (error NAME only).
      console.warn(`[visitors] records write failed: ${e instanceof Error ? e.name : "unknown"} — ${line}`);
    }
    return { state: "sent", slot, line, record };
  }
  return { state: /^rejected /.test(line) ? "rejected" : "failed", slot, line, record };
}
