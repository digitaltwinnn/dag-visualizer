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
import type { HolderGroup, LiquidTank } from "./supplyFacts";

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

/** What a holder partition gives the tanks (`holderGroups.HolderPartition` is one): each tank's
 *  amount, whether DAGScan's labels were read, and the wallets and networks not read. Stated here, not
 *  imported, so this module stays a leaf the partition builds on. */
export type HolderLevels = {
  liquid: Readonly<Record<LiquidTank, number>>;
  staked: Readonly<Record<HolderGroup, number>>;
  labelsOk: boolean;
  unread: { liquid: Readonly<Record<LiquidTank, number>>; staked: Readonly<Record<HolderGroup, number>> };
  read: { liquid: Readonly<Record<LiquidTank, number>>; staked: Readonly<Record<HolderGroup, number>> };
  unreadNets: readonly string[];
  mismatch: number | null;
  stakedMismatch: number | null;
};

/** The tanks that have a reading source WITHOUT the holder groups: the liquid plane as ONE tank
 *  (Community, all of circulated supply), the staked plane as one (Community staked, the whole
 *  staked plane), and Locked. In this order, which is the plant's left to right. */
export const READ_TANKS = ["liq.community", "stk.community", "locked"] as const satisfies readonly PlantId[];

const LIQUID_ORDER: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "exchanges", "bridge", "metagraphs", "community"];
const GROUP_ORDER: readonly HolderGroup[] = ["team", "exchanges", "bridge", "metagraphs", "community"];

/** Every tank the holder groups read, in the plant's order: the seven liquid tanks, the five staked
 *  ones, Locked. */
export const HOLDER_TANKS: readonly PlantId[] = [
  ...LIQUID_ORDER.map((t): PlantId => `liq.${t}`),
  ...GROUP_ORDER.map((g): PlantId => `stk.${g}`),
  "locked",
];

/** The tanks whose membership rests on DAGScan's labels alone: off the stage when the labels cannot
 *  be read (folded into Community, never drawn as a zero). */
const LABEL_TANKS: ReadonlySet<PlantId> = new Set<PlantId>(["liq.exchanges", "liq.bridge", "liq.foundation", "stk.exchanges", "stk.bridge"]);

/** One tank's reading: its amount in $DAG and its share of the LEDGER supply (0..1). `floor` marks a
 *  sum some of whose wallets were not read: it is "at least" that. `ceiling` marks a REMAINDER some of
 *  whose named wallets were not read — they are still in it, so it is "at most" that. `disagree` marks
 *  a remainder the readings drove below zero (the named tanks exceed the whole): it is clamped, no
 *  level to draw, and the card states by how much. */
export type TankReading = { amount: number; share: number; floor?: true; ceiling?: true; disagree?: true };

/** A reading's amount as words: "at least …" for a floor, "at most …" for a ceiling. */
export function boundWords(r: { floor?: boolean; ceiling?: boolean }, figure: string): string {
  return `${r.floor ? "at least " : r.ceiling ? "at most " : ""}${figure}`;
}

const sumNamed = (r: Readonly<Record<string, number>>): number => {
  let n = 0;
  for (const k in r) if (k !== "community") n += r[k]!;
  return n;
};

/** Each tank's reading, or null where there is none yet: before the first reading lands, and on a
 *  ledger that reads nothing (no share can be taken of it). THE ONE SOURCE of every tank's amount
 *  and share — the scene's levels, the labels' readouts, the cards and the explorer rows — so a level
 *  and its number can never disagree. With the holder groups: every tank of the plant (the
 *  label-borne ones absent when the labels could not be read); without: `READ_TANKS`, the others
 *  absent. A tank ABSENT from the map is not on the stage; a measured zero is a reading of 0, never
 *  null (rule 10: a plate, not an omission). */
export function tankReadings(s: SupplyStocks | null, holders: HolderLevels | null = null): Map<PlantId, TankReading | null> {
  const out = new Map<PlantId, TankReading | null>();
  const ids = holders ? HOLDER_TANKS.filter((id) => holders.labelsOk || !LABEL_TANKS.has(id)) : READ_TANKS;
  if (!s || !(s.ledger > 0)) {
    for (const id of ids) out.set(id, null);
    return out;
  }
  const p = stockPlanes(s);
  const reading = (amount: number, unread = 0): TankReading =>
    unread > 0 ? { amount, share: amount / s.ledger, floor: true } : { amount, share: amount / s.ledger };
  if (!holders) {
    out.set("liq.community", reading(p.liquid));
    out.set("stk.community", reading(p.staked));
    out.set("locked", reading(p.locked));
    return out;
  }
  // A named tank: null when it has wallets and none of them was read (a cold stake cache), a floor
  // when some were not, else its sum.
  const named = (amount: number, unread: number, read: number, extra: number): TankReading | null =>
    unread > 0 && read === 0 ? null : reading(amount, unread + extra);
  // A network whose record was not read hides its wallets: Metagraphs is then a floor on both planes.
  const nets = holders.unreadNets.length;
  for (const id of ids) {
    if (id === "locked") { out.set(id, reading(p.locked)); continue; }
    const dot = id.indexOf(".");
    const name = id.slice(dot + 1);
    if (name === "community") {
      // The remainder: a ceiling while any named wallet (or network) it subtracts was not read.
      const liq = id.slice(0, dot) === "liq";
      const missing = nets + sumNamed(liq ? holders.unread.liquid : holders.unread.staked);
      const r = reading(liq ? holders.liquid.community : holders.staked.community);
      if (missing > 0) r.ceiling = true;
      if ((liq ? holders.mismatch : holders.stakedMismatch) != null) r.disagree = true;
      out.set(id, r);
      continue;
    }
    const extra = name === "metagraphs" ? nets : 0;
    if (id.slice(0, dot) === "liq") {
      const t = name as LiquidTank;
      out.set(id, named(holders.liquid[t], holders.unread.liquid[t], holders.read.liquid[t], extra));
    } else {
      const g = name as HolderGroup;
      out.set(id, named(holders.staked[g], holders.unread.staked[g], holders.read.staked[g], extra));
    }
  }
  return out;
}

/** A share of the ledger supply in words, to one decimal ("72.4%") — the plant's readouts and the
 *  rail's cards state a share the same way. */
export function sharePercent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}
