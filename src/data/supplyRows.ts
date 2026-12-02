// THE SUPPLY EXPLORER'S ROWS, as plain data (2026-12-02): which subjects each level lists (the ONE
// lists in `ladderLevels.ts`, never re-derived) and the share of the ledger supply a row can state.
// The component dresses a row (glyph, bar, click, pairing); this module decides only membership,
// order and whether a figure exists. Pure: plain values in, plain rows out.
//
// HONESTY (rule 10): a subject with no reading source carries NO share — not 0. The deck and the bus
// are flows, never a share of anything. A bracket's share is the sum of its tanks' readings
// (`tankReadings`, the one source): a tank ABSENT from the readings is not on the stage (folded into
// Community) and adds nothing; a tank present but unread makes the bracket unread (a half-read
// Community would state a share that is not its own); a bracket none of whose tanks is read has none.
import { PARTS_OF, cardKindOf, type BracketId, type PartId, type PlantId } from "@/src/engine/domain/plantLayout";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import type { TankReading } from "./supplyStocks";

/** A bracket's tanks: its vessel parts (the manifold holds none), or Locked itself. */
const tanksOf = (bracket: BracketId): readonly PlantId[] =>
  bracket === "locked" ? ["locked"] : PARTS_OF[bracket].filter((id) => id !== "manifold" && cardKindOf(id) === "vessel");

export type PlantRow = { id: PlantId; share: number | null };

type Readings = ReadonlyMap<PlantId, TankReading | null>;

/** A bracket's share of the ledger supply (0..1), or null where it has no reading (yet). */
export function bracketShare(bracket: BracketId, readings: Readings): number | null {
  let sum = 0, seen = 0;
  for (const t of tanksOf(bracket)) {
    if (!readings.has(t)) continue;
    const r = readings.get(t);
    if (!r) return null;
    sum += r.share;
    seen++;
  }
  return seen ? sum : null;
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
