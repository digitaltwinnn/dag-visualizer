import type { SnapshotExact } from "@/src/data/types";
import type { Unbonding } from "@/src/data/unbonding";

// THE STAKING CLOCK (Supply view, 2026-12-03): the live window's epochs — the epoch now and its
// measured length — and the unbonding queue's next payouts they time. Pure. The same window as every
// other Supply card (`components/useSupplyWindow.ts` is the one derivation): a tick is counted once, a
// tick whose read has not landed adds nothing. (The window's per-group staking lines left the Holders
// card on 2026-12-07 — user: "Remove 'live window' and related staking activity" — and their fold
// with them.)

/** The fewest epochs between two SEEN epoch starts before an epoch's length is stated. The live window
 *  holds about eight epochs (measured 2026-12-04: 53 snapshots, epochs 2,984,292 → 2,984,300), so the
 *  length is timed start to start — each end is out by one snapshot gap at most, where timing the
 *  window's first read to its last was out by up to an epoch at each end. Below it the surfaces state
 *  the end epoch instead. */
export const MIN_EPOCH_SPAN = 3;

/** THE WINDOW'S EPOCHS: the first and newest epoch the landed reads state (each tick once), and the
 *  epoch's length measured from them — the time from the START of the earliest epoch whose start was
 *  seen (the first read stating it; never the window's first epoch, which may have begun before the
 *  window) to the start of the newest, over the epochs between. Null under `MIN_EPOCH_SPAN`. */
export type WindowEpochs = { first: number | null; now: number | null; secondsPerEpoch: number | null };

/** Each epoch the landed reads state, with the time of the earliest read stating it. */
function epochStarts(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): Map<number, number> {
  const starts = new Map<number, number>();
  for (const t of ticks) {
    const epoch = exact[t.ordinal]?.epoch;
    if (epoch == null || !Number.isFinite(epoch)) continue;
    const at = starts.get(epoch);
    if (at == null || t.ts < at) starts.set(epoch, t.ts);
  }
  return starts;
}

export function windowEpochs(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): WindowEpochs {
  const starts = epochStarts(ticks, exact);
  if (!starts.size) return { first: null, now: null, secondsPerEpoch: null };
  const epochs = [...starts.keys()].sort((x, y) => x - y);
  const first = epochs[0]!, now = epochs.at(-1)!;
  // The earliest epoch whose start was seen is the second the window states.
  const from = epochs[1];
  const span = from != null ? now - from : 0;
  return {
    first,
    now,
    secondsPerEpoch: span >= MIN_EPOCH_SPAN ? (starts.get(now)! - starts.get(from!)!) / 1000 / span : null,
  };
}

/** THE EPOCH CLOCK the plant's Input terminal shows (user, 2026-12-04: "count/show the epoch + a bar
 *  filling"): the newest epoch the landed reads state, WHEN IT BEGAN — the earliest read stating it,
 *  null when the window holds no read of an earlier epoch (the window may have opened mid-epoch, so
 *  its start was not seen) — and the epoch's measured length (`windowEpochs`). Null before any read
 *  states an epoch. */
export type EpochClock = { epoch: number; since: number | null; secondsPerEpoch: number | null };

export function epochClock(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): EpochClock | null {
  const e = windowEpochs(ticks, exact);
  if (e.now == null) return null;
  const since = e.first != null && e.first < e.now ? epochStarts(ticks, exact).get(e.now) ?? null : null;
  return { epoch: e.now, since, secondsPerEpoch: e.secondsPerEpoch };
}

/** How far the clock's epoch has run at `now`, 0 to 1 (held at 1 until the next epoch's read lands);
 *  null while its start or its length is not measured — the ring then stands empty (rule 10). */
export function epochProgress(c: EpochClock, now: number): number | null {
  if (c.since == null || c.secondsPerEpoch == null || !(c.secondsPerEpoch > 0)) return null;
  return Math.min(1, Math.max(0, (now - c.since) / (c.secondsPerEpoch * 1000)));
}

/** One coming payout: its end epoch, what it releases, and how long until then in ms (null when the
 *  epoch's length is not measured — the card then states the end epoch). */
export type ComingPayout = { source: string; endEpoch: number; amount: number; inMs: number | null };

/** The queue's next `n` payouts after `epochNow`, soonest first. */
export function nextPayouts(queue: readonly Unbonding[], epochNow: number | null, secondsPerEpoch: number | null, n = 3): ComingPayout[] {
  const after = epochNow ?? -Infinity;
  return queue
    .filter((u) => u.endEpoch > after)
    .sort((a, b) => a.endEpoch - b.endEpoch)
    .slice(0, n)
    .map((u) => ({
      source: u.source,
      endEpoch: u.endEpoch,
      amount: u.principal + u.rewards,
      inMs: epochNow != null && secondsPerEpoch != null ? (u.endEpoch - epochNow) * secondsPerEpoch * 1000 : null,
    }));
}

const HOUR = 3_600_000;
/** How long until a payout, in words, units spelled out (user, 2026-12-07: "≈ in 32 h" looked "very
 *  ugly"): "5 hours" under two days, else "3 days"; under an hour "under an hour". An estimate at the
 *  measured epoch pace — the table's column head says "In about". */
export function etaWords(ms: number): string {
  if (ms < HOUR) return "under an hour";
  if (ms < 48 * HOUR) {
    const h = Math.round(ms / HOUR);
    return `${h} ${h === 1 ? "hour" : "hours"}`;
  }
  return `${Math.round(ms / (24 * HOUR))} days`;
}
