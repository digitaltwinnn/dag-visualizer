import { MINT_CLASSES, MINT_PER_EPOCH, MINT_SPLIT, type MintClass } from "@/src/data/supplyFacts";
import type { SupplyStocks } from "@/src/data/supplyStocks";
import { isEpochPace, netInflation, secondsPerEpoch, type EpochMark } from "@/src/data/supplyWindow";
import type { PipeId } from "@/src/engine/domain/plantLayout";

// THE SUPPLY'S LAST 30 DAYS (user, 2026-12-07: "if we know exact across 30 days, use that instead of
// saying 'since…' x epochs. Skip the entire short-term numbers and present information based on the 30
// measurement"). One reading, served by `/api/live/supply` (`app/api/supply/month.ts`), over the last 720
// WHOLE HOURS ending an hour back (so History's sampler has covered every one):
//   · `from` / `to`: the last global snapshot before each hour edge, with its epoch — so the epochs in
//     the span are exact (`to.epoch − from.epoch`, every mint landing inside it);
//   · `fees`: the store's hourly buckets over the SAME hours (History's own samples, exact per snapshot):
//     each listed network's snapshot fees, the unlisted chains' summed, and the DAG's transfer fees, in
//     $DAG; `measured` of `hours` were fully read (a bucket short of its coverage marks is a floor), and
//     `measuredFees` is every fee paid in those measured hours alone — the fee RATE's numerator;
//   · `tipEpoch`: the newest global's epoch — the fallback the ledger is carried back from when the
//     stocks reading does not say which epoch its ledger figure stands at.
// ISSUED is the exact epoch count under the protocol's rule — every epoch mints `MINT_PER_EPOCH` of the
// ledger supply (`supplyFacts.ts`, the rule's one home) — compounded back from the ledger reading
// (`monthIssued`): from THE EPOCH THE LEDGER FIGURE STANDS AT (`SupplyStocks.ledgerEpoch`, the global
// `/dag/total-supply` answered at in the ledger's pass, resolved by the route — user, 2026-12-10, after the
// check found ~210 $DAG of a 537 $DAG shortfall in placing a 10-minute-old reading at the tip), else from
// `tipEpoch`, to the span's end, then every epoch's mint in the span; its split is the rule's own
// (`MINT_SPLIT`). The store keeps no mint and no upstream serves a past supply, so this is the one
// derivation, and it is the rule's, not a heuristic. THE EPOCH COUNT IS EXACT, THE AMOUNT IS BY THE RULE:
// the ledger does not follow the 2% curve exactly — the fees debit it, and a withdrawal that drops its
// rewards lowers it — so compounding backwards from a later ledger reads each earlier epoch's base a
// little low (measured 2026-12-09: 327 $DAG under the decoded mints over 30 days, 0.005%). Pure.

export type MonthFees = { byNet: Record<string, number>; unlisted: number; transfers: number };
export type MonthRead = { from: EpochMark; to: EpochMark; tipEpoch: number; hours: number; measured: number; measuredFees: number; fees: MonthFees };

const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** A well-formed 30-day reading. */
export function isMonthRead(x: unknown): x is MonthRead {
  if (!isEpochPace(x)) return false;
  const o = x as unknown as Record<string, unknown>;
  if (!isAmount(o.tipEpoch) || !isAmount(o.hours) || !isAmount(o.measured) || o.measured > o.hours || !isAmount(o.measuredFees)) return false;
  const f = o.fees && typeof o.fees === "object" ? (o.fees as Record<string, unknown>) : null;
  const by = f?.byNet && typeof f.byNet === "object" ? (f.byNet as Record<string, unknown>) : null;
  return !!f && !!by && isAmount(f.unlisted) && isAmount(f.transfers) && Object.values(by).every(isAmount);
}

/** The epochs in the span: every mint that landed inside it. */
export const monthEpochs = (m: MonthRead): number => m.to.epoch - m.from.epoch;

/** Everything removed over the span, in $DAG: every network's snapshot fees and the transfer fees. */
export function monthRemoved(m: MonthRead): number {
  return Object.values(m.fees.byNet).reduce((a, b) => a + b, 0) + m.fees.unlisted + m.fees.transfers;
}

/** THE FEES BY FEE LINE, as the plant draws them (`supplyEvents.feesByLine`'s keys): each listed fee
 *  network on its own `fee.<id>`, the transfers on theirs; a zero line is left out. The card's Removed
 *  tab and the band's Fees cell both read it. A fee no line carries — an unlisted chain's, a network
 *  the plant lays no line for — stays in `monthRemoved` (it left the supply) and is listed nowhere
 *  (user, 2026-12-10: the plant draws no unlisted line; the last 30 days held none). */
export function monthFeeLines(m: MonthRead, feeNets: readonly string[]): Map<PipeId, number> {
  const out = new Map<PipeId, number>();
  const add = (pipe: PipeId, v: number) => { if (v > 0) out.set(pipe, (out.get(pipe) ?? 0) + v); };
  const listed = new Set(feeNets);
  for (const [net, v] of Object.entries(m.fees.byNet)) if (listed.has(net)) add(`fee.${net}`, v);
  add("fee.transfers", m.fees.transfers);
  return out;
}

/** ISSUED over the span, in $DAG: the ledger supply carried to the span's end from the epoch it stands
 *  at — `ledgerEpoch` when the reading says (the ledger's own global; a reading older than the span's
 *  end is carried FORWARD by the same rule), else the newest global's epoch, `tipEpoch` (the sampler's
 *  reading is served no older than a day, `LEDGER_MAX_AGE_MS`, so at that limit the fallback stands at
 *  most a day's mint behind, ~0.006% of the ledger) — then every epoch's mint in the span compounded
 *  backward. Null with no ledger read. */
export function monthIssued(m: MonthRead, stocks: Pick<SupplyStocks, "ledger" | "ledgerEpoch"> | null | undefined): number | null {
  if (!stocks || !(stocks.ledger > 0)) return null;
  const ledger = stocks.ledger;
  const standsAt = stocks.ledgerEpoch ?? m.tipEpoch;
  const atEnd = ledger * Math.pow(1 + MINT_PER_EPOCH, m.to.epoch - standsAt);
  return atEnd * (1 - Math.pow(1 + MINT_PER_EPOCH, -monthEpochs(m)));
}

/** Issued split by who receives it, by the protocol's own split. */
export function monthIssuedBy(issued: number): Record<MintClass, number> {
  return Object.fromEntries(MINT_CLASSES.map((c) => [c, issued * MINT_SPLIT[c]])) as Record<MintClass, number>;
}

/** THE NET INFLATION over the 30 days, a year: the mint at the span's measured epoch pace less its fees
 *  per measured hour — the fees paid IN the measured hours over their count, so a partly read hour adds
 *  to neither — as a share of the ledger supply (`netInflation`). Null with no reading, no measured hour
 *  or no ledger (rule 10). */
export function monthInflation(m: MonthRead | null | undefined, ledger: number | null | undefined): number | null {
  if (!m || m.measured === 0) return null;
  return netInflation(m.measuredFees / m.measured, ledger, secondsPerEpoch(m));
}
