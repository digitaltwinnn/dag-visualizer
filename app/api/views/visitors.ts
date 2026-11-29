// Visitor counts, the pure half (docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md):
// day/slot arithmetic, the slot's deterministic DED event id, the record's fixed JSON and the
// day-hash totals. No store, no clock, no network. Its key family (`views:`, keys.ts) sits outside
// `t:` on purpose. UTC throughout.
import { createHash } from "node:crypto";
import type { DedDoc } from "./ded";

export const SLOT_MS = 7_200_000;
export const MONTH_CAP = 450;
export const DAY_KEY_TTL_S = 259_200;

export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const monthOf = (ms: number): string => new Date(ms).toISOString().slice(0, 7);

/** ISO start of the two-hour slot holding `ms`. */
export const slotStartOf = (ms: number): string => new Date(Math.floor(ms / SLOT_MS) * SLOT_MS).toISOString();

/** A slot's event id: sha256 of its name cut to a version-5-shaped UUID, so a retried slot is the same record. */
export function slotEventId(slotStartIso: string): string {
  const b = createHash("sha256").update(`dagvisualizer-visitors:${slotStartIso}`).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export type VisitorRecord = {
  day: string;
  through: string;
  uniques: number;
  views: number;
  visitorDays: number;
  viewsAllTime: number;
};

/** The record's JSON, keys in this exact order (the fingerprint hashes the bytes). */
export function visitorRecordJson(r: VisitorRecord): string {
  return JSON.stringify({
    day: r.day,
    through: r.through,
    uniques: r.uniques,
    views: r.views,
    visitorDays: r.visitorDays,
    viewsAllTime: r.viewsAllTime,
  });
}

/** The DED document of one slot's record: the slot's own event id, the day's document id, the record's JSON. */
export function visitorDoc(r: VisitorRecord, slotStartIso: string): DedDoc {
  return {
    eventId: slotEventId(slotStartIso),
    documentId: `visitors:${r.day}`,
    content: visitorRecordJson(r),
    at: r.through,
    tags: { kind: "visitors", day: r.day, uniques: String(r.uniques), views: String(r.views) },
  };
}

export const dayValue = (uniques: number, views: number): string => `${uniques},${views}`;

/** A day's figures from its visitor hash (field -> view count): `uniques` is the number of visitors,
 *  exact; `views` sums each visitor's count capped at `cap`, so one visitor adds at most `cap` views a
 *  day however many beacons it sends. A count that is not a positive integer is skipped — it counts
 *  toward neither figure. */
export function dayFigures(hash: Record<string, string> | null, cap: number): { uniques: number; views: number } {
  let uniques = 0, views = 0;
  for (const v of Object.values(hash ?? {})) {
    if (!/^[1-9]\d*$/.test(String(v))) continue;
    uniques += 1;
    views += Math.min(Number(v), cap);
  }
  return { uniques, views };
}

/** Sums every day field's "u,v"; a field that is not two non-negative integers is skipped. */
export function totalsOf(days: Record<string, string> | null): { visitorDays: number; views: number } {
  let visitorDays = 0, views = 0;
  for (const v of Object.values(days ?? {})) {
    const m = /^(\d+),(\d+)$/.exec(String(v));
    if (!m) continue;
    visitorDays += Number(m[1]);
    views += Number(m[2]);
  }
  return { visitorDays, views };
}
