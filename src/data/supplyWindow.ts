import { MINT_RATE, type MintClass } from "@/src/data/supplyFacts";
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

/** THE WINDOW'S RATES PER HOUR, minted and burned, over the LANDED reads. A read's amounts are what
 *  arrived since the global before it, so the span from the oldest landed read to the newest holds
 *  every read but the oldest: the oldest read's amounts are left out of the numerator (counting them
 *  over that span overstated the rate — doubled it at two reads). Null with fewer than two landed
 *  reads or a zero span: no span, no rate (rule 10). */
export function ratePerHour(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): { minted: number; burned: number } | null {
  const seen = new Set<number>();
  const landed: { ordinal: number; ts: number }[] = [];
  for (const t of ticks) {
    if (seen.has(t.ordinal) || !exact[t.ordinal]) continue;
    seen.add(t.ordinal);
    landed.push(t);
  }
  if (landed.length < 2) return null;
  landed.sort((a, b) => a.ts - b.ts);
  const hours = (landed[landed.length - 1]!.ts - landed[0]!.ts) / 3_600_000;
  if (!(hours > 0)) return null;
  const after = foldWindow(landed.slice(1), exact);
  return { minted: after.minted / hours, burned: burnedOf(after) / hours };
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

/** THE NET INFLATION, the Issued and removed card's title (user, 2026-12-07: "what about inflation, then
 *  the issued vs removed can show a percentage (2% minus the fees distributed)"): the protocol's mint
 *  rule, `MINT_RATE` a year of the supply, less the fees at the live window's rate as a share of the
 *  same supply a year. The mint is the RULE (paid once an epoch, a few minutes' window holds it whole or
 *  not at all, so its measured rate is no annual reading); the fees are MEASURED. Null with no fee rate
 *  (fewer than two landed reads) or no supply read (rule 10). */
export function netInflation(feesPerHour: number | null | undefined, ledgerSupply: number | null | undefined): number | null {
  if (feesPerHour == null || !Number.isFinite(feesPerHour) || ledgerSupply == null || !(ledgerSupply > 0)) return null;
  return MINT_RATE - (feesPerHour * HOURS_PER_YEAR) / ledgerSupply;
}

/** The net inflation written as the card states it, a title: "Approx. 1.9% a year" — ONE decimal, and
 *  none when that decimal is 0, "Approx. 2% a year" (user, 2026-12-07: "now that we say approx, go to 1
 *  digit and if that digit is 0 go to 0 digits"): a projection of the window's fee rate, rounded, so it
 *  says so. */
export const inflationPercent = (v: number): string => `Approx. ${inflationFigure(v)} a year`;
/** The net inflation's FIGURE alone, "2%" / "1.9%" — the band's large number (user, 2026-12-07: "show
 *  inflation also … otherwise, just a large number"), the card's title wraps it in words. */
export function inflationFigure(v: number): string {
  const one = (v * 100).toFixed(1);
  return `${one.endsWith(".0") ? one.slice(0, -2) : one}%`;
}
