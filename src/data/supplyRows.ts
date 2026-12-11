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
import { containerStakeOf, familyOf, isPlantSubject, tailOf, type BracketId, type PartId, type PlantId } from "@/src/engine/domain/plantLayout";
import { bracketHoldings, exchangeRows, lockedWallets, metagraphRows, tankWallets } from "./holderCards";
import { communityAddresses, type HolderPartition } from "./holderGroups";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import type { LiquidTank } from "./supplyFacts";
import type { TankReading } from "./supplyStocks";
import { plural } from "@/src/util/format";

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

/** THE EXPLORER'S LIST OF SUBJECTS (user, 2026-12-07: "do the same for the explorer" — the plant names Team's
 *  containers, not "Team"): the holders, a group with containers of its own (Team) SPELLED AS THEM,
 *  each with its liquid and its stake; every other group one row, Locked one row (a holder again since 2026-12-11). The same ids the rail's
 *  ghost and pager step, flattened. SORTED HIGH TO LOW (user, same day: "Sort the
 *  explorer and vitals from high to low") by share; a row with no reading (no share) goes last, and
 *  ties and unread rows keep plant order. Under a committed holder the explorer opens `insideRows`. */
export function supplyHolderRows(feeNets: readonly string[], readings: Readings): PlantRow[] {
  // Only a subject is a row: Team is spelled as its containers (`isPlantSubject`).
  const rows = PLANT_BRACKETS.flatMap((b) => {
    const parts = plantPartsLevel(b, feeNets);
    return parts.length ? parts.map((p) => row(p, containerShare(p, readings))) : isPlantSubject(b) ? [row(b, bracketShare(b, readings))] : [];
  });
  return rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.share ?? -1) - (a.r.share ?? -1) || a.i - b.i).map((x) => x.r);
}

/** One row of WHAT IS INSIDE a holder: its name (an address's short form where it has none — `mono`), a
 *  qualifier, its amount in $DAG (null: not read) and whether that amount is a floor. */
export type InsideRow = { key: string; name: string; mono?: true; tag?: string; amount: number | null; floor?: true };

/** WHAT IS INSIDE A HOLDER — the explorer's second level (user, 2026-12-10: "do the explorer row change"),
 *  the same rows the Holders card tables, LARGEST FIRST: a container's named wallets (`tankWallets`),
 *  Exchanges by exchange (`exchangeRows`, how many wallets each; a wallet not read makes its exchange a
 *  floor), Metagraphs by wallet (`metagraphRows`: its network and what it does there), and Community its
 *  Liquid and its Staked (`readings`, the one source), its addresses counted beside the liquid since its
 *  30,000 addresses cannot be listed, Locked by wallet (`lockedWallets`, 2026-12-11). READING ROWS, never subjects: nothing here commits, pairs or pages,
 *  so `ladderLevels` lists nothing for this level. Null until the holder pass has landed (rule 10: no
 *  wallet is known, so no row is drawn, never an empty list), and null for an id that is no holder. */
export function insideRows(holder: PlantId, holders: HolderPartition | null, readings: Readings, netName: (netId: string) => string): InsideRow[] | null {
  if (!holders) return null;
  const amountOf = (r: TankReading | null | undefined): Pick<InsideRow, "amount" | "floor"> =>
    r && !r.disagree ? { amount: r.amount, ...(r.floor ? { floor: true as const } : {}) } : { amount: null };
  switch (holder) {
    case "exchanges":
      if (!holders.labelsOk) return [];
      return exchangeRows(holders).map((r) => ({
        key: r.name, name: r.name, tag: `${r.wallets.toLocaleString()} ${plural(r.wallets, "wallet")}`,
        amount: r.balance, ...(r.unread > 0 ? { floor: true as const } : {}),
      }));
    case "metagraphs":
      return metagraphRows(holders).map((r) => ({ key: r.address, name: netName(r.netId), tag: r.roles.join(" · "), amount: r.balance }));
    case "community": {
      const a = communityAddresses(holders);
      return [
        { key: "liquid", name: "Liquid", ...(a ? { tag: `${a.atMost ? "at most " : ""}${a.count.toLocaleString()} addresses` } : {}), ...amountOf(readings.get("liq.community")) },
        { key: "staked", name: "Staked", ...amountOf(readings.get("stk.community")) },
      ];
    }
    case "locked":
      return lockedWallets(holders).map((w) => ({ key: w.address, name: w.name ?? w.address, ...(w.name ? {} : { mono: true as const }), amount: w.balance }));
    default: {
      if (!isPlantSubject(holder) || familyOf(holder) !== "liq") return null;
      const tank = tailOf(holder) as LiquidTank;
      return tankWallets(holders, tank).map((w) => ({ key: w.address, name: w.name ?? w.address, ...(w.name ? {} : { mono: true as const }), amount: w.balance }));
    }
  }
}
