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
import type { TankReading } from "./supplyStocks";

/** A row's share of the ledger supply (0..1, null: none) and whether it is a floor or a ceiling. */
export type PlantRow = { id: PlantId; share: number | null; floor?: true; ceiling?: true };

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

/** THE FIRST LEVEL: the holders in plant order (`PLANT_BRACKETS`), each with the share it can state. */
export function supplyBracketRows(readings: Readings): PlantRow[] {
  return PLANT_BRACKETS.map((id) => row(id, bracketShare(id, readings)));
}

/** THE PARTS LEVEL of an open bracket: its parts in the layout's order, a tank's share where it has
 *  a reading and none otherwise. Empty for a bracket that holds no parts (Locked, the bus). */
export function supplyPartRows(bracket: BracketId, feeNets: readonly string[], readings: Readings): PlantRow[] {
  return plantPartsLevel(bracket, feeNets).map((id: PartId) => row(id, readings.get(id)));
}
