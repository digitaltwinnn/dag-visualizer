import { EPOCHS_PER_YEAR, MINT_RATE, MINT_SPLIT, type MintClass } from "@/src/data/supplyFacts";
import { isEpochPace, netInflation, secondsPerEpoch, type EpochMark } from "@/src/data/supplyWindow";
import { UNLISTED_FEE_LINE, type PipeId } from "@/src/engine/domain/plantLayout";

// THE SUPPLY'S LAST 30 DAYS (user, 2026-12-07: "if we know exact across 30 days, use that instead of
// saying 'since…' x epochs. Skip the entire short-term numbers and present information based on the 30
// measurement"). One reading, served by `/api/live/supply` (`app/api/supply/month.ts`), over the last 720
// WHOLE HOURS ending an hour back (so History's sampler has covered every one):
//   · `from` / `to`: the last global snapshot before each hour edge, with its epoch — so the epochs in
//     the span are exact (`to.epoch − from.epoch`, every mint landing inside it);
//   · `fees`: the store's hourly buckets over the SAME hours (History's own samples, exact per snapshot):
//     each listed network's snapshot fees, the unlisted chains' summed, and the DAG's transfer fees, in
//     $DAG; `measured` of `hours` were fully read (a bucket short of its coverage marks is a floor);
//   · `tipEpoch`: the newest global's epoch, to carry the ledger supply back to `to`.
// ISSUED is the exact epoch count under the protocol's rule — every epoch mints `MINT_RATE / EPOCHS_PER_YEAR`
// of the ledger supply, verified against a decoded epoch (166.40171 $DAG minted against 166.40166 by the
// rule, 2026-12-07) — compounded back from the ledger read (`monthIssued`); its split is the rule's own
// (`MINT_SPLIT`). The store keeps no mint and no upstream serves a past supply, so this is the one
// derivation, and it is the rule's, not a heuristic. Pure.

export type MonthFees = { byNet: Record<string, number>; unlisted: number; transfers: number };
export type MonthRead = { from: EpochMark; to: EpochMark; tipEpoch: number; hours: number; measured: number; fees: MonthFees };

const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** A well-formed 30-day reading. */
export function isMonthRead(x: unknown): x is MonthRead {
  if (!isEpochPace(x)) return false;
  const o = x as unknown as Record<string, unknown>;
  if (!isAmount(o.tipEpoch) || !isAmount(o.hours) || !isAmount(o.measured) || o.measured > o.hours) return false;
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
 *  network on its own `fee.<id>`, every other network on the unlisted line, the transfers on theirs; a
 *  zero line is left out. The card's Removed tab and the band's Fees cell both read it. */
export function monthFeeLines(m: MonthRead, feeNets: readonly string[]): Map<PipeId, number> {
  const out = new Map<PipeId, number>();
  const add = (pipe: PipeId, v: number) => { if (v > 0) out.set(pipe, (out.get(pipe) ?? 0) + v); };
  const listed = new Set(feeNets);
  for (const [net, v] of Object.entries(m.fees.byNet)) add(listed.has(net) ? `fee.${net}` : UNLISTED_FEE_LINE, v);
  add(UNLISTED_FEE_LINE, m.fees.unlisted);
  add("fee.transfers", m.fees.transfers);
  return out;
}

/** The share of the ledger supply one epoch mints. */
const PER_EPOCH = MINT_RATE / EPOCHS_PER_YEAR;

/** ISSUED over the span, in $DAG: the ledger supply carried back from its read to the span's end
 *  (`tipEpoch − to.epoch` epochs), then every epoch's mint in the span compounded backward. Null with no
 *  ledger read. */
export function monthIssued(m: MonthRead, ledger: number | null | undefined): number | null {
  if (ledger == null || !(ledger > 0)) return null;
  const atEnd = ledger / Math.pow(1 + PER_EPOCH, Math.max(0, m.tipEpoch - m.to.epoch));
  return atEnd * (1 - Math.pow(1 + PER_EPOCH, -monthEpochs(m)));
}

/** Issued split by who receives it, by the protocol's own split. */
export function monthIssuedBy(issued: number): Record<MintClass, number> {
  return { protocol: issued * MINT_SPLIT.protocol, stardust: issued * MINT_SPLIT.stardust, validators: issued * MINT_SPLIT.validators, delegators: issued * MINT_SPLIT.delegators };
}

/** THE NET INFLATION over the 30 days, a year: the mint at the span's measured epoch pace less its fees
 *  per measured hour, as a share of the ledger supply (`netInflation`). Null with no reading, no measured
 *  hour or no ledger (rule 10). */
export function monthInflation(m: MonthRead | null | undefined, ledger: number | null | undefined): number | null {
  if (!m || m.measured === 0) return null;
  return netInflation(monthRemoved(m) / m.measured, ledger, secondsPerEpoch(m));
}
