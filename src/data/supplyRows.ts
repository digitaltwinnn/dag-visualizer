// THE SUPPLY EXPLORER'S ROWS, as plain data (2026-12-02): which subjects each level lists (the ONE
// lists in `ladderLevels.ts`, never re-derived) and the share of the ledger supply a row can state.
// The component dresses a row (glyph, bar, click, pairing); this module decides only membership,
// order and whether a figure exists. Pure: plain values in, plain rows out.
//
// HONESTY (rule 10): a subject with no reading source carries NO share — not 0. The deck
// are flows, never a share of anything. A bracket's share is `holderCards.bracketHoldings`' — the sum
// of its tanks' readings (`tankReadings`, the one source): a tank ABSENT from the readings is off the
// stage and adds nothing; a liquid tank not read leaves the bracket without a share; a staked tank not
// read leaves it a FLOOR of the tanks read; a floor or a ceiling on any tank carries into the sum.
import { containerStakeOf, isPlantSubject, type BracketId, type PartId, type PlantId } from "@/src/engine/domain/plantLayout";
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
  if (bracket === "deck") return null;
  const h = bracketHoldings(bracket, readings);
  if (!h) return null;
  return { share: h.share, ...(h.owns.floor ? { floor: true as const } : {}), ...(h.owns.ceiling ? { ceiling: true as const } : {}) };
}

const row = (id: PlantId, r: BoundShare | TankReading | null | undefined): PlantRow =>
  r ? { id, share: r.share, ...(r.floor ? { floor: true as const } : {}), ...(r.ceiling ? { ceiling: true as const } : {}) } : { id, share: null };

/** A CONTAINER'S share: its liquid tank and its stake together, the container card's own pair. No
 *  share where the liquid tank is not read; a stake not read makes it a FLOOR; a stake off the stage
 *  (a measured zero is not drawn) adds nothing. */
export function containerShare(id: PartId, readings: Readings): BoundShare | null {
  const liq = readings.get(id);
  if (!liq) return null;
  let share = liq.share, floor = liq.floor === true, ceiling = liq.ceiling === true;
  const stk = containerStakeOf(id);
  if (stk && readings.has(stk)) {
    const r = readings.get(stk);
    if (!r) floor = true;
    else { share += r.share; floor ||= r.floor === true; ceiling ||= r.ceiling === true; }
  }
  return { share, ...(floor ? { floor: true as const } : {}), ...(ceiling ? { ceiling: true as const } : {}) };
}

/** THE EXPLORER'S ONE LIST (user, 2026-12-07: "do the same for the explorer" — the plant names Team's
 *  containers, not "Team"): the holders, a group with containers of its own (Team) SPELLED AS THEM,
 *  each with its liquid and its stake; every other group one row (Locked is no subject, so no row). The same ids the rail's
 *  ghost and pager step, flattened: no second level. SORTED HIGH TO LOW (user, same day: "Sort the
 *  explorer and vitals from high to low") by share; a row with no reading (no share) goes last, and
 *  ties and unread rows keep plant order. */
export function supplyHolderRows(feeNets: readonly string[], readings: Readings): PlantRow[] {
  // Only a subject is a row: Team is spelled as its containers, and Locked is none (`isPlantSubject`).
  const rows = PLANT_BRACKETS.flatMap((b) => {
    const parts = plantPartsLevel(b, feeNets);
    return parts.length ? parts.map((p) => row(p, containerShare(p, readings))) : [row(b, bracketShare(b, readings))];
  }).filter((r) => isPlantSubject(r.id));
  return rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.share ?? -1) - (a.r.share ?? -1) || a.i - b.i).map((x) => x.r);
}
