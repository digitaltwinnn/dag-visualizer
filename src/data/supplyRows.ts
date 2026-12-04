// THE SUPPLY EXPLORER'S ROWS, as plain data (2026-12-02): which subjects each level lists (the ONE
// lists in `ladderLevels.ts`, never re-derived) and the share of the ledger supply a row can state.
// The component dresses a row (glyph, bar, click, pairing); this module decides only membership,
// order and whether a figure exists. Pure: plain values in, plain rows out.
//
// HONESTY (rule 10): a subject with no reading source carries NO share — not 0. The deck and the bus
// are flows, never a share of anything. A bracket's share is `holderCards.bracketHoldings`' — the sum
// of its tanks' readings (`tankReadings`, the one source): a tank ABSENT from the readings is off the
// stage and adds nothing; a liquid tank not read leaves the bracket without a share; a staked tank not
// read leaves it a FLOOR of the tanks read; a floor or a ceiling on any tank carries into the sum.
import type { BracketId, PartId, PlantId } from "@/src/engine/domain/plantLayout";
import { bracketHoldings } from "./holderCards";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import type { MintClass } from "./supplyFacts";
import type { TankReading } from "./supplyStocks";

/** A row's share (0..1, null: none) and whether it is a floor or a ceiling: of the ledger supply for a
 *  holder's row, of its side's window total for a flow's row, which also states its `amount` ($DAG). */
export type PlantRow = { id: PlantId; share: number | null; floor?: true; ceiling?: true; amount?: number };

type Readings = ReadonlyMap<PlantId, TankReading | null>;

/** A share of the ledger supply (0..1) and its bound. */
export type BoundShare = { share: number; floor?: true; ceiling?: true };

/** A bracket's share of the ledger supply, with its bound, or null where it has no reading (yet). */
export function bracketShare(bracket: BracketId, readings: Readings): BoundShare | null {
  if (bracket === "deck" || bracket === "bus") return null;
  const h = bracketHoldings(bracket, readings);
  if (!h) return null;
  return { share: h.share, ...(h.owns.floor ? { floor: true as const } : {}), ...(h.owns.ceiling ? { ceiling: true as const } : {}) };
}

const row = (id: PlantId, r: BoundShare | TankReading | null | undefined): PlantRow =>
  r ? { id, share: r.share, ...(r.floor ? { floor: true as const } : {}), ...(r.ceiling ? { ceiling: true as const } : {}) } : { id, share: null };

/** THE BRACKET LEVEL: every bracket in plant order, with the share it can state. */
export function supplyBracketRows(readings: Readings): PlantRow[] {
  return PLANT_BRACKETS.map((id) => row(id, bracketShare(id, readings)));
}

/** THE PARTS LEVEL of an open bracket: its parts in the layout's order, a tank's share where it has
 *  a reading and none otherwise. Empty for a bracket that holds no parts (Locked, the bus). */
export function supplyPartRows(bracket: BracketId, feeNets: readonly string[], readings: Readings): PlantRow[] {
  return plantPartsLevel(bracket, feeNets).map((id: PartId) => row(id, readings.get(id)));
}

/** The window's two sides as the flow rows read them: what was minted to each class and what each
 *  fee line took, in $DAG; null while the window's reads have not settled. */
export type FlowWindow = { mintedByClass: Readonly<Record<MintClass, number>>; feesByLine: ReadonlyMap<string, number> } | null;

/** THE DECK'S ROWS (user, 2026-12-04: "show amount", the bar "how much of the total"): a mint line
 *  states what its class was minted over the window and a fee line what it took, each with its share
 *  of ITS side's total (the mint's, the fees'), so the mint lines' bars sum to one and the fee lines'
 *  do. A line that took nothing is a measured 0. The validators' stop is a stop on the validators'
 *  line, never a fifth destination: it carries no figure. Before the window settles no row carries
 *  one (rule 10). */
export function supplyFlowRows(feeNets: readonly string[], win: FlowWindow): PlantRow[] {
  const parts = plantPartsLevel("deck", feeNets);
  if (!win) return parts.map((id) => ({ id, share: null }));
  const fee = (id: PartId) => id.slice(0, 4) === "fee.";
  const amountOf = (id: PartId): number | null => {
    if (fee(id)) return win.feesByLine.get(id) ?? 0;
    return id.slice(0, 5) === "drop." ? win.mintedByClass[id.slice(5) as MintClass] ?? 0 : null;
  };
  const amounts = parts.map(amountOf);
  const total = (side: boolean) => parts.reduce<number>((sum, id, i) => sum + (fee(id) === side ? amounts[i] ?? 0 : 0), 0);
  const totals = { mint: total(false), fees: total(true) };
  return parts.map((id, i) => {
    const amount = amounts[i];
    const of = fee(id) ? totals.fees : totals.mint;
    return amount == null ? { id, share: null } : { id, amount, share: of > 0 ? amount / of : 0 };
  });
}
