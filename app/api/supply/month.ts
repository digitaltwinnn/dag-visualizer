import { HOSTS } from "@/src/engine/config";
import { currentIdOf, isTracked } from "@/src/net/lineage";
import type { EpochMark } from "@/src/data/supplyWindow";
import type { MonthFees, MonthRead } from "@/src/data/supplyMonth";
import { assembleSpan, type TrendsPayload } from "../trends/assemble";
import { slotsInWindow } from "../trends/keys";
import type { StoredHash } from "../trends/store";
import type { GetJson } from "./stocks";

// THE SUPPLY'S LAST 30 DAYS, READ (2026-12-07; the reading's meaning is `src/data/supplyMonth.ts`). The
// span is the 720 whole hours ending an hour before the current one, so History's sampler (every 15
// minutes) has covered every hour in it. Two reads make it:
//   · the EPOCHS, from the block explorer — never L0: the newest global, then for each hour edge the
//     last global before it, found by interpolating over the per-ordinal records (`globalBefore`: a
//     handful of ~330 B reads; the list's crafted cursor needs a record's own timestamp, so it cannot
//     seek a time);
//   · the FEES, from the trends store's hourly tier over the same hours (`assembleSpan` — the read
//     route's own assembly, former addresses folded into their network), summed by `foldMonthFees`.
// ALL OR NOTHING: a read that fails or lacks a field throws, and the route keeps the last reading.

const HOUR = 3_600_000;
/** The span, in whole hours. */
export const MONTH_HOURS = 720;
/** The most reads one hour edge may take. */
const MAX_PROBES = 40;
const DATUM = 1e8;

function markOf(j: unknown): EpochMark {
  const d = j && typeof j === "object" ? (j as Record<string, unknown>).data : null;
  const o = d && typeof d === "object" ? (d as Record<string, unknown>) : null;
  const ts = typeof o?.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
  if (!o || typeof o.ordinal !== "number" || typeof o.epochProgress !== "number" || !Number.isFinite(ts)) {
    throw new Error("month: a global snapshot without its ordinal, epoch or time");
  }
  return { ordinal: o.ordinal, epoch: o.epochProgress, ts };
}

/** THE EPOCH A LEDGER READING STANDS AT (2026-12-10): the stored reading carries the global
 *  `/dag/total-supply` answered at (`LedgerReading.ordinal`), and the live route reads that global's
 *  record from the block explorer for its epoch — one ~330 B read per new reading per instance (the
 *  sampler writes one every 10 minutes), memoised by ordinal. Throws while the explorer has not indexed
 *  it yet (the route retries on its next poll). */
export async function ledgerEpochOf(getJson: GetJson, ordinal: number, be: string = HOSTS.be): Promise<number> {
  return markOf(await getJson(`${be}/global-snapshots/${ordinal}`)).epoch;
}

/** The span's hour edges for a clock reading: [from, to), `to` an hour before the current hour. */
export function monthEdges(now: number): { fromMs: number; toMs: number } {
  const toMs = Math.floor(now / HOUR) * HOUR - HOUR;
  return { fromMs: toMs - MONTH_HOURS * HOUR, toMs };
}

/** THE LAST GLOBAL BEFORE `edge`: a bracket [lo, hi) narrowed by interpolating on the timestamps (the
 *  cadence is a live variable, so the first guess is only a guess), bisecting every third step so it
 *  always ends. `tip` is the newest global. */
export async function globalBefore(read: (ordinal: number) => Promise<EpochMark>, edge: number, tip: EpochMark): Promise<EpochMark> {
  if (tip.ts < edge) return tip;
  let hi = tip;
  let lo: EpochMark | null = null;
  let guess = tip.ordinal - Math.ceil((tip.ts - edge) / 10_000);
  for (let i = 0; i < MAX_PROBES; i++) {
    const floor = lo ? lo.ordinal + 1 : 1;
    guess = Math.min(hi.ordinal - 1, Math.max(floor, guess));
    const g = await read(guess);
    if (g.ts < edge) lo = g;
    else hi = g;
    if (lo && hi.ordinal === lo.ordinal + 1) return lo;
    if (!lo) guess = hi.ordinal - Math.max(1, Math.ceil(((hi.ts - edge) / 10_000) * 1.5));
    else if (i % 3 === 2) guess = Math.floor((lo.ordinal + hi.ordinal) / 2);
    else guess = lo.ordinal + Math.round(((edge - lo.ts) / (hi.ts - lo.ts)) * (hi.ordinal - lo.ordinal));
  }
  throw new Error("month: no global found at an hour edge");
}

/** The span's fees from the store's hourly payload: each tracked network's snapshot fees under its
 *  current id, every other chain's as unlisted, the DAG's transfer fees, in $DAG; the hours whose
 *  every coverage mark is present (the global spine, the unlisted chains, the transfer lists); and
 *  every fee paid IN those hours (`measuredFees`) — the rate's numerator, over the same hours as its
 *  denominator (a partly read hour's fees would inflate a per-measured-hour rate). */
export function foldMonthFees(p: TrendsPayload): { fees: MonthFees; hours: number; measured: number; measuredFees: number } {
  const fees: MonthFees = { byNet: {}, unlisted: 0, transfers: 0 };
  const marks = ["g.ticks", "u.cov", "x.cov"].map((k) => p.series[k]);
  const whole = p.buckets.map((_, i) => marks.every((s) => s?.[i] != null));
  let measuredFees = 0;
  const sum = (s: readonly (number | null)[] | undefined) => (s ?? []).reduce<number>((a, v, i) => {
    if (whole[i]) measuredFees += (v ?? 0) / DATUM;
    return a + (v ?? 0);
  }, 0) / DATUM;
  for (const [name, s] of Object.entries(p.series)) {
    const m = /^m\.([^.]+)\.fee$/.exec(name);
    if (!m) continue;
    const v = sum(s);
    if (isTracked(m[1]!)) {
      const id = currentIdOf(m[1]!);
      fees.byNet[id] = (fees.byNet[id] ?? 0) + v;
    } else fees.unlisted += v;
  }
  fees.transfers = sum(p.series["g.txFee"]);
  return { fees, hours: p.buckets.length, measured: whole.filter(Boolean).length, measuredFees };
}

export async function readMonth(
  getJson: GetJson,
  hgetall: (key: string) => Promise<StoredHash | null>,
  now: number,
  be: string = HOSTS.be,
): Promise<MonthRead> {
  const { fromMs, toMs } = monthEdges(now);
  const read = async (o: number) => markOf(await getJson(`${be}/global-snapshots/${o}`));
  const tip = markOf(await getJson(`${be}/global-snapshots/latest`));
  const to = await globalBefore(read, toMs, tip);
  const from = await globalBefore(read, fromMs, to);
  const keys = [...new Set(slotsInWindow("1h", fromMs, toMs).map((s) => s.key))];
  const hashes: Record<string, StoredHash> = {};
  await Promise.all(keys.map(async (k) => {
    const h = await hgetall(k);
    if (h) hashes[k] = h;
  }));
  const { fees, hours, measured, measuredFees } = foldMonthFees(assembleSpan("tile", "1h", fromMs, toMs, now, hashes));
  if (hours !== MONTH_HOURS || !(to.epoch > from.epoch)) throw new Error("month: the span did not read whole");
  if (measured === 0) throw new Error("month: the store holds no measured hour in the span");
  return { from, to, tipEpoch: tip.epoch, hours, measured, measuredFees, fees };
}
