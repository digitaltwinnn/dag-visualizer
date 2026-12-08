import { MINT_PER_EPOCH, type MintClass } from "@/src/data/supplyFacts";
import type { SnapshotExact } from "@/src/data/types";

// THE SUPPLY VIEW'S WINDOW TOTALS: minted, burned and net over the live window's exact reads. Pure.
// All amounts are $DAG. A snapshot's own fee (`totalFee`) is datum on the wire; a block's `fee` is
// already $DAG. The surfaces fold the SETTLED window (`settledWindow`), so a total is whole unless a
// read FAILED (`complete` says which, and `windowNote` states it).

const DATUM = 1e8;

/** THE WINDOW ONCE ITS READS HAVE SETTLED (user, 2026-12-04: say "reading" while the reads come in,
 *  "and then at once show final result without 'at least'"). The ticks from the OLDEST upward while
 *  each one's read has landed or missed. The reads are asked newest first, so while the window fills
 *  this is empty (the surfaces say "reading…") and it is the whole window on the read that settles
 *  the oldest tick. After that a new global snapshot joins when its own read settles, in order: a
 *  read in flight is arriving, never a floor. A MISSED read is settled: the window goes on without
 *  it, and `windowNote` says how many were read. */
export function settledWindow<T extends { ordinal: number }>(
  ticks: readonly T[],
  reads: Readonly<Record<number, unknown>>,
  missed: Readonly<Record<number, unknown>> = {},
): T[] {
  const out: T[] = [];
  for (const t of [...ticks].sort((a, b) => a.ordinal - b.ordinal)) {
    if (reads[t.ordinal] == null && missed[t.ordinal] == null) break;
    out.push(t);
  }
  return out;
}

export type SupplyWindowTotals = {
  since: number | null;
  ticks: number;
  read: number;
  minted: number;
  mintedByClass: Record<MintClass, number>;
  burned: { snapshots: number; transfers: number };
  net: number;
  complete: boolean;
};

/** Everything burned: snapshot fees plus transfer fees. */
export const burnedOf = (t: Pick<SupplyWindowTotals, "burned">): number => t.burned.snapshots + t.burned.transfers;

export function foldWindow(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): SupplyWindowTotals {
  const seen = new Set<number>();
  const mintedByClass: Record<MintClass, number> = { protocol: 0, stardust: 0, validators: 0, delegators: 0 };
  const burned = { snapshots: 0, transfers: 0 };
  let since: number | null = null;
  let read = 0;
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const e = exact[t.ordinal];
    if (!e) continue;
    read++;
    if (since == null || t.ts < since) since = t.ts;
    burned.snapshots += e.totalFee / DATUM;
    for (const b of e.blocks ?? []) burned.transfers += b.fee;
    if (e.mint) for (const c of Object.keys(mintedByClass) as MintClass[]) mintedByClass[c] += e.mint.byClass[c];
  }
  const minted = mintedByClass.protocol + mintedByClass.stardust + mintedByClass.validators + mintedByClass.delegators;
  return {
    since,
    ticks: seen.size,
    read,
    minted,
    mintedByClass,
    burned,
    net: minted - burned.snapshots - burned.transfers,
    complete: seen.size > 0 && read === seen.size,
  };
}

/** WHEN THE WINDOW'S LAST FEE WAS PAID: the time of the newest read snapshot that carried one — a
 *  network's snapshot fee or a transfer's. Null while no read snapshot carried a fee: the plant's
 *  Output then states no age (rule 10). Fees have no schedule, so this looks back, never forward. */
export function lastFeeAt(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): number | null {
  let at: number | null = null;
  for (const t of ticks) {
    const e = exact[t.ordinal];
    if (!e || (at != null && t.ts <= at)) continue;
    if (e.totalFee > 0 || (e.blocks ?? []).some((b) => b.fee > 0)) at = t.ts;
  }
  return at;
}

/** THE NOTE THE WINDOW CARRIES WHEN A READ FAILED: how many of its snapshots were read. Every figure
 *  is shown bare and this says, once, what it is over (rule 10: the gap is stated in the read's own
 *  terms). Null when every read landed, and before any has (nothing to qualify). */
export function windowNote(t: Pick<SupplyWindowTotals, "read" | "ticks" | "complete">): string | null {
  return t.read > 0 && !t.complete ? `${t.read} of ${t.ticks} snapshots read` : null;
}

/** THE BURN AS A FRACTION OF THE MINT: burned ÷ minted, the one home of the ratio (the deck card's
 *  words and the band's bar both read it). Null when nothing was minted: a ratio over no mint is no
 *  reading, never 0 or ∞ (rule 10). A burn of exactly 0 against a mint is a measured 0. */
export function burnShare(t: Pick<SupplyWindowTotals, "minted" | "burned">): number | null {
  return t.minted > 0 ? burnedOf(t) / t.minted : null;
}

/** THE BURN AS A SHARE OF THE MINT ("fees ÷ mint"), in words with two significant digits so a small
 *  share is never "0%" ("0.18%", "12%"). Null when nothing was minted: a ratio over no mint is no
 *  reading, never "0%" or "∞" (rule 10). A burn of exactly 0 against a mint is a measured "0%". */
export function burnSharePercent(t: Pick<SupplyWindowTotals, "minted" | "burned">): string | null {
  const share = burnShare(t);
  if (share == null) return null;
  const pct = share * 100;
  if (pct === 0) return "0%";
  return `${Number(pct.toPrecision(2)).toLocaleString("en-US", { maximumSignificantDigits: 2 })}%`;
}

/** THE WINDOW IS WHOLE EPOCHS (user, 2026-12-07: "we need to ensure that the comparison is valid and take
 *  into account they operate at different cadences"). The mint is paid ONCE AN EPOCH, on the first global
 *  of the next epoch (measured live: every sixth global, the same amount each time); fees arrive in nearly
 *  every global. A window cut at arbitrary globals holds a varying number of mints — 8 or 9 in a
 *  50-global window, the Issued figure off by an eighth from where it started — so a mint set against the
 *  fees over it compared unlike things. The span is therefore cut at the mints: it OPENS on the oldest
 *  mint-carrying read (`from`, whose own amounts arrived before the span and are left out) and CLOSES on
 *  the newest (`to`, included), so it holds whole epochs, each with its one mint, and the fees of exactly
 *  the same globals. `ticks` are the span's own globals, oldest first. `epochs` counts them by the reads'
 *  own epoch numbers where both ends carry one (a missed read inside the span cannot shift it), else by
 *  the mints. Null with fewer than two mint-carrying reads: no whole epoch yet (rule 10 — acquiring). */
export type EpochSpan<T> = { from: T; to: T; ticks: T[]; epochs: number };
export function epochSpan<T extends { ordinal: number; ts: number }>(
  ticks: readonly T[],
  exact: Readonly<Record<number, SnapshotExact>>,
): EpochSpan<T> | null {
  const seen = new Set<number>();
  const sorted: T[] = [];
  for (const t of [...ticks].sort((a, b) => a.ordinal - b.ordinal)) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    sorted.push(t);
  }
  const mints = sorted.filter((t) => exact[t.ordinal]?.mint);
  if (mints.length < 2) return null;
  const from = mints[0]!, to = mints[mints.length - 1]!;
  const ef = exact[from.ordinal]?.epoch, et = exact[to.ordinal]?.epoch;
  return {
    from,
    to,
    ticks: sorted.filter((t) => t.ordinal > from.ordinal && t.ordinal <= to.ordinal),
    epochs: ef != null && et != null ? et - ef : mints.length - 1,
  };
}

/** THE SPAN'S TOTALS: `foldWindow` over its own globals, dated from the span's opening (`from`'s time —
 *  the first global folded arrived after it). */
export function foldSpan(span: EpochSpan<{ ordinal: number; ts: number }>, exact: Readonly<Record<number, SnapshotExact>>): SupplyWindowTotals {
  return { ...foldWindow(span.ticks, exact), since: span.from.ts };
}

/** THE SPAN'S RATES PER HOUR, minted and burned: its totals over its own length, `from` to `to`. Null
 *  over a zero span (rule 10). */
export function spanRates(
  span: Pick<EpochSpan<{ ts: number }>, "from" | "to">,
  w: Pick<SupplyWindowTotals, "minted" | "burned">,
): { minted: number; burned: number } | null {
  const hours = (span.to.ts - span.from.ts) / 3_600_000;
  if (!(hours > 0)) return null;
  return { minted: w.minted / hours, burned: burnedOf(w) / hours };
}

/** ONE LINE'S OR ONE CLASS'S AMOUNT OVER THE WINDOW, as a card states it: no read landed yet is
 *  absent (never a 0); a measured 0 is a statement ("Nothing … since <time>"); anything else is the
 *  amount. */
export type WindowAmount =
  | { state: "absent" }
  | { state: "zero"; since: number }
  | { state: "amount"; amount: number };

export function windowAmount(amount: number | null | undefined, t: Pick<SupplyWindowTotals, "since" | "read">): WindowAmount {
  if (t.read === 0 || t.since == null || amount == null) return { state: "absent" };
  if (amount === 0) return { state: "zero", since: t.since };
  return { state: "amount", amount };
}

/** Hours in a year, the Julian year (365.25 days) — the unit a per-hour rate is stated a year in. */
const HOURS_PER_YEAR = 8766;

/** One global snapshot's place in time: its ordinal, its epoch (`epochProgress`) and its timestamp (ms). */
export type EpochMark = { ordinal: number; epoch: number; ts: number };
/** THE EPOCH PACE (user, 2026-12-07: "so its more than 2% inflation?" → "yes"): two global snapshots
 *  about 30 days apart — the 30-day reading's two ends (`supplyMonth.MonthRead`), read from the block
 *  explorer by the supply route (`app/api/supply/month.ts`). */
export type EpochPace = { from: EpochMark; to: EpochMark };

const isMark = (x: unknown): x is EpochMark => {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
  return !!o && [o.ordinal, o.epoch, o.ts].every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
};
/** A well-formed pace: both marks, the later one later in ordinal, epoch and time. */
export function isEpochPace(x: unknown): x is EpochPace {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
  return !!o && isMark(o.from) && isMark(o.to) && o.to.ordinal > o.from.ordinal && o.to.epoch > o.from.epoch && o.to.ts > o.from.ts;
}

/** The MEASURED seconds an epoch takes over the pace's span; null with no pace (rule 10). */
export function secondsPerEpoch(p: EpochPace | null | undefined): number | null {
  if (!p || !isEpochPace(p)) return null;
  return (p.to.ts - p.from.ts) / 1000 / (p.to.epoch - p.from.epoch);
}

/** The pace's span in whole days, as the card states it ("the last 30 days"). */
export function paceDays(p: EpochPace): number {
  return Math.round((p.to.ts - p.from.ts) / 86_400_000);
}

/** THE MINT A YEAR, as a share of the supply, at a measured epoch pace: the epochs a year at that pace
 *  times what one mints (`MINT_PER_EPOCH`) — 2% a year only if an epoch takes the 65 seconds the rule's
 *  `EPOCHS_PER_YEAR` assumes. A faster network fits more epochs in a calendar year and issues more. */
export function mintRate(secPerEpoch: number | null | undefined): number | null {
  if (secPerEpoch == null || !(secPerEpoch > 0) || !Number.isFinite(secPerEpoch)) return null;
  return ((HOURS_PER_YEAR * 3600) / secPerEpoch) * MINT_PER_EPOCH;
}

/** THE NET INFLATION, the Issued and removed card's title (user, 2026-12-07: "what about inflation, then
 *  the issued vs removed can show a percentage (2% minus the fees distributed)"): the mint a year at the
 *  MEASURED 30-day epoch pace (`mintRate` — the rule's 2% assumes a pace the network does not keep;
 *  user, same day, "so its more than 2% inflation?" → "yes"), less the fees a year at the given hourly
 *  rate, as a share of the same supply. Its one caller is `supplyMonth.monthInflation`, which hands it
 *  the 30 days' own fee rate (the fees paid in the measured hours over their count). Null with no pace,
 *  no fee rate or no supply read (rule 10). */
export function netInflation(feesPerHour: number | null | undefined, ledgerSupply: number | null | undefined, secPerEpoch: number | null | undefined): number | null {
  const mint = mintRate(secPerEpoch);
  if (mint == null || feesPerHour == null || !Number.isFinite(feesPerHour) || ledgerSupply == null || !(ledgerSupply > 0)) return null;
  return mint - (feesPerHour * HOURS_PER_YEAR) / ledgerSupply;
}

/** What the net inflation rests on, said under it on the vital and the card (user, 2026-12-07: "mention
 *  underneath based on 30 day issuance (or similar wording)"; then "so add 'last'"). */
export const INFLATION_BASIS = "Based on last 30-day issuance";

/** The net inflation written as the card states it, a title: "1.9% a year" — ONE decimal, and none
 *  when that decimal is 0, "2% a year" (user, 2026-12-07: "go to 1 digit and if that digit is 0 go to 0
 *  digits"; the "Approx." went the same day — "Remove 'approx' from card also": the subtitle says what
 *  it rests on). */
export const inflationPercent = (v: number): string => `${inflationFigure(v)} a year`;
/** The net inflation's FIGURE alone, "2%" / "1.9%" — the band's large number (user, 2026-12-07: "show
 *  inflation also … otherwise, just a large number"), the card's title wraps it in words. */
export function inflationFigure(v: number): string {
  const one = (v * 100).toFixed(1);
  return `${one.endsWith(".0") ? one.slice(0, -2) : one}%`;
}
