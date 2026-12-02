// THE SUPPLY VIEW'S STOCKS — the four readings of the ledger the three planes are cut from, and
// the one partition that cuts them. Pure: the server read lives in `app/api/supply/stocks.ts`.
//
// All in $DAG (the L0 answers in datum, 1e8 per $DAG; the conversion is the server's).
//   ledger     — every $DAG the ledger holds, staked or not (`totalDagAmount`)
//   total      — the protocol's total supply (`total`)
//   circulated — the supply that is liquid (`circulated`)
//   delegated  — the $DAG delegated to validators (`totalDelegatedAmount`)
//   at         — ms epoch the four were read
import type { PlantId } from "@/src/engine/domain/plantLayout";

export type SupplyStocks = { ledger: number; total: number; circulated: number; delegated: number; at: number };

/** The three planes the ledger is cut into. They sum to `ledger` whenever the readings agree. */
export type StockPlanes = { liquid: number; staked: number; locked: number };

/** Cut the ledger once: liquid is the circulating supply, staked is what the total holds beyond
 *  it, and locked is the ledger's excess over the total — the $DAG the protocol itself holds out
 *  of supply. Readings taken a moment apart can disagree; then staked clamps at 0 rather than
 *  going negative (and likewise locked), and the planes simply stop summing to the ledger. */
export function stockPlanes(s: SupplyStocks): StockPlanes {
  return {
    liquid: s.circulated,
    staked: Math.max(0, s.total - s.circulated),
    locked: Math.max(0, s.ledger - s.total),
  };
}

/** The tanks that have a reading source before the holder groups are read: the liquid plane is ONE
 *  tank (Community, all of circulated supply), the staked plane one (Community staked, the whole
 *  staked plane), and Locked. The holder groups split the first two (Task 13); every other tank of
 *  the layout stays off the stage until then. In this order, which is the plant's left to right. */
export const READ_TANKS = ["liq.community", "stk.community", "locked"] as const satisfies readonly PlantId[];

/** One tank's reading: its amount in $DAG and its share of the LEDGER supply (0..1). */
export type TankReading = { amount: number; share: number };

/** Each read tank's reading, or null where there is none yet: before the first reading lands, and
 *  on a ledger that reads nothing (no share can be taken of it). One home for the scene's levels
 *  and the HUD's readouts, so a level and its number can never disagree. A measured zero is a
 *  reading of 0, never null (rule 10: a plate, not an omission). */
export function tankReadings(s: SupplyStocks | null): Map<PlantId, TankReading | null> {
  const out = new Map<PlantId, TankReading | null>();
  if (!s || !(s.ledger > 0)) {
    for (const id of READ_TANKS) out.set(id, null);
    return out;
  }
  const p = stockPlanes(s);
  const amount: Record<(typeof READ_TANKS)[number], number> = {
    "liq.community": p.liquid,
    "stk.community": p.staked,
    locked: p.locked,
  };
  for (const id of READ_TANKS) out.set(id, { amount: amount[id], share: amount[id] / s.ledger });
  return out;
}

/** A share of the ledger supply in words, to one decimal ("72.4%") — the plant's readouts and the
 *  rail's cards state a share the same way. */
export function sharePercent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
