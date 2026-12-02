// THE SUPPLY EXPLORER'S ROWS, as plain data (2026-12-02): which subjects each level lists (the ONE
// lists in `ladderLevels.ts`, never re-derived) and the share of the ledger supply a row can state.
// The component dresses a row (glyph, bar, click, pairing); this module decides only membership,
// order and whether a figure exists. Pure: plain values in, plain rows out.
//
// HONESTY (rule 10): a subject with no reading source carries NO share — not 0. The deck and the bus
// are flows, never a share of anything. A bracket's share is the sum of its read tanks, and only when
// every one of them has landed (a half-read Community would state a share that is not its own).
import type { BracketId, PartId, PlantId } from "@/src/engine/domain/plantLayout";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import type { TankReading } from "./supplyStocks";

/** The tanks whose readings make up a bracket's share; a bracket not listed has no reading source. */
const BRACKET_TANKS: Partial<Record<BracketId, readonly PlantId[]>> = {
  community: ["liq.community", "stk.community"],
  locked: ["locked"],
};

export type PlantRow = { id: PlantId; share: number | null };

type Readings = ReadonlyMap<PlantId, TankReading | null>;

/** A bracket's share of the ledger supply (0..1), or null where it has no reading (yet). */
export function bracketShare(bracket: BracketId, readings: Readings): number | null {
  const tanks = BRACKET_TANKS[bracket];
  if (!tanks) return null;
  let sum = 0;
  for (const t of tanks) {
    const r = readings.get(t);
    if (!r) return null;
    sum += r.share;
  }
  return sum;
}

/** THE BRACKET LEVEL: every bracket in plant order, with the share it can state. */
export function supplyBracketRows(readings: Readings): PlantRow[] {
  return PLANT_BRACKETS.map((id) => ({ id, share: bracketShare(id, readings) }));
}

/** THE PARTS LEVEL of an open bracket: its parts in the layout's order, a tank's share where it has
 *  a reading and none otherwise. Empty for a bracket that holds no parts (Locked, the bus). */
export function supplyPartRows(bracket: BracketId, feeNets: readonly string[], readings: Readings): PlantRow[] {
  return plantPartsLevel(bracket, feeNets).map((id: PartId) => ({ id, share: readings.get(id)?.share ?? null }));
}
