// THE SUPPLY VIEW'S STOCKS — the readings of the ledger the three planes are cut from, and the one
// partition that cuts them. Pure: the server read lives in `app/api/supply/stocks.ts`.
//
// All in $DAG (the L0 answers in datum, 1e8 per $DAG; the conversion is the server's).
//   ledger     — every $DAG the ledger holds, staked or not (`totalDagAmount`)
//   delegated  — the $DAG delegated to validators (`totalDelegatedAmount`)
//   excess     — the ledger's excess over the total, both read IN THE LEDGER'S PASS (held as a value)
//   ledgerAt   — ms epoch the three above were read
//   ledgerEpoch — the EPOCH the ledger figure stands at (the global `/dag/total-supply` answered at in the
//                ledger's pass, resolved to its epoch by the route; 2026-12-10) — what the issued amount
//                compounds back from (`supplyMonth.monthIssued`); absent on a reading stored before, or
//                while the explorer has not indexed that global
//   total      — the protocol's total supply (`total`)
//   circulated — the supply that is liquid (`circulated`)
//   at         — ms epoch total and circulated were read
//
// WHAT THE EXCESS HOLDS (read in Tessellation v3.6.2, 2026-12-09). `rewards-info`'s `totalDagAmount`
// (CurrentDagSupply, `ledgerSupply` on) sums EVERY balance — the protocol's locked set included — every
// token lock, the native allow-spend escrow, the active stakes' rewards and the PENDING WITHDRAWALS'
// rewards; `/dag/total-supply` sums the balances and token locks and the active rewards with the locked
// set LEFT OUT and no pending-withdrawal reward; `/dag/circulated-supply` the balances, locked set left
// out. So the excess is NOT Locked: it is the locked set's own holdings, plus every delegator's
// pending-withdrawal rewards (they wait in the unbonding queue beside their principal), plus the
// allow-spend escrow and the locked set's own token locks (measured 2026-12-09: 83.15M = 81.25M of the
// locked set's balances + 1.90M of the queue's rewards + ~5.6K). LOCKED is the locked set's own
// balances, the exact reads the holder pass makes (`holderGroups.HolderPartition.locked`,
// `lockedHoldings`), and the rest of the excess is STAKED (`stockPlanes`), so Liquid + Staked + Locked
// is still the ledger. Without the locked set's balances Locked is not read, and Staked is a floor: it
// cannot say how much of the excess is stake.
//
// TWO PASSES OF DIFFERENT AGES (2026-12-03). The ledger figure comes from L0's rate-limited
// `/delegated-stakes/rewards-info`, read once every 10 minutes by the supply's sampler and stored
// (`app/api/supply/stakeSample.ts`); total and circulated come from an open path and keep the
// feed's window. So a reading is two readings, each dated. `excess` is HELD from the ledger's pass —
// never `ledgerOld − totalNew`, which would drift by every $DAG minted since and read the mint as
// excess. Liquid and the total's part of Staked come from the fresh pass, and every share takes the
// held ledger as its denominator. Σ planes = total_now + excess = ledger + the mint since `ledgerAt`:
// the planes may exceed the held ledger by that much, which is expected, not a mismatch, and nothing
// clamps or flags it.
import { familyOf, tailOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { LIQUID_TANKS, type LiquidTank } from "./supplyFacts";
import { compactDag, percentWords } from "@/src/util/format";

export type SupplyStocks = {
  ledger: number;
  delegated: number;
  excess: number;
  ledgerAt: number;
  ledgerEpoch?: number;
  total: number;
  circulated: number;
  at: number;
};

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Is this a stocks reading every reader can use — every amount and both times finite numbers? A
 *  body that is not is no reading, never a half-used one. */
export function isSupplyStocks(v: unknown): v is SupplyStocks {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return [o.ledger, o.delegated, o.excess, o.ledgerAt, o.total, o.circulated, o.at].every(finite) && (o.ledgerEpoch === undefined || finite(o.ledgerEpoch));
}

/** The newest of two readings, part by part: the ledger part (ledger, delegated, excess, ledgerAt)
 *  from whichever was read later, the flow part (total, circulated, at) likewise. A reading no newer
 *  than what is held in either part moves nothing (rule 10: a level moves only when a reading lands):
 *  the held object itself is answered, so a caller can tell; the incoming one is answered whole when
 *  neither of its parts is older. */
export function newerStocks(held: SupplyStocks | null, incoming: SupplyStocks): SupplyStocks {
  if (!held) return incoming;
  if (incoming.ledgerAt <= held.ledgerAt && incoming.at <= held.at) return held;
  // A part read at the same instant is the same reading: the incoming object stands whole when
  // neither of its parts is older.
  const l = incoming.ledgerAt >= held.ledgerAt ? incoming : held;
  const f = incoming.at >= held.at ? incoming : held;
  if (l === incoming && f === incoming) return incoming;
  return { ledger: l.ledger, delegated: l.delegated, excess: l.excess, ledgerAt: l.ledgerAt, ...(l.ledgerEpoch != null ? { ledgerEpoch: l.ledgerEpoch } : {}), total: f.total, circulated: f.circulated, at: f.at };
}

/** The three planes the ledger is cut into. They sum to `ledger` plus the mint since `ledgerAt`.
 *  `locked` is null when the locked set's balances were not read; `staked` is then a FLOOR
 *  (`stakedFloor`): the part of the excess that is stake cannot be told from the locked set's.
 *  `lockedOver` is how far the locked set's balances EXCEED the excess (the readings disagree: Staked
 *  takes none of the excess and the three parts overrun the ledger by this), else null — stated, never
 *  silently clamped, like the partition's `mismatch`. */
export type StockPlanes = { liquid: number; staked: number; locked: number | null; stakedFloor: boolean; lockedOver: number | null };

/** The locked set's own holdings, from the holder pass's exact balances: its two kinds summed, null
 *  when either was not read (or the pass has not landed) — unknown, never a part of it. */
export function lockedHoldings(locked: { noKey: number | null; frozen: number | null } | null | undefined): number | null {
  return locked && locked.noKey != null && locked.frozen != null ? locked.noKey + locked.frozen : null;
}

/** Cut the ledger once: liquid is the circulating supply; locked is the locked set's own holdings
 *  (`lockedHoldings`); staked is what the total holds beyond circulation plus the rest of the excess
 *  (the pending withdrawals' rewards, the allow-spend escrow, the locked set's token locks — see the
 *  header). With the locked set not read, locked is null and staked the total's part alone, a floor.
 *  Readings taken a moment apart can disagree; then a part clamps at 0 rather than going negative, and
 *  the locked set's balances beyond the excess are carried as `lockedOver` so the disagreement is
 *  stated (`tankReadings` marks Locked and the staked remainder `disagree`). */
export function stockPlanes(s: SupplyStocks, locked: number | null): StockPlanes {
  const fromTotal = Math.max(0, s.total - s.circulated);
  if (locked == null) return { liquid: s.circulated, staked: fromTotal, locked: null, stakedFloor: true, lockedOver: null };
  const held = Math.max(0, locked);
  const over = held - s.excess;
  return { liquid: s.circulated, staked: fromTotal + Math.max(0, -over), locked: held, stakedFloor: false, lockedOver: over > 0 ? over : null };
}

/** What a holder partition gives the tanks (`holderGroups.HolderPartition` is one): each tank's
 *  amount, whether DAGScan's labels were read, and the wallets and networks not read. Stated here, not
 *  imported, so this module stays a leaf the partition builds on. */
export type HolderLevels = {
  liquid: Readonly<Record<LiquidTank, number>>;
  staked: Readonly<Record<LiquidTank, number>>;
  labelsOk: boolean;
  unread: { liquid: Readonly<Record<LiquidTank, number>>; staked: Readonly<Record<LiquidTank, number>> };
  read: { liquid: Readonly<Record<LiquidTank, number>>; staked: Readonly<Record<LiquidTank, number>> };
  unreadNets: readonly string[];
  mismatch: number | null;
  stakedMismatch: number | null;
  /** The locked set's two kinds as the holder pass read them (null: not read) — Locked's reading. */
  locked: { noKey: number | null; frozen: number | null };
};

/** The tanks that have a reading source WITHOUT the holder groups: the liquid plane as ONE tank
 *  (Community, all of circulated supply), the staked plane as one (Community staked, the total's part of
 *  the staked plane — a floor, `stockPlanes`), and Locked (not read: its balances are the holder
 *  pass's). In this order, which is the plant's left to right. */
export const READ_TANKS = ["liq.community", "stk.community", "locked"] as const satisfies readonly PlantId[];

/** Every tank the holder groups read, in the plant's order: the seven liquid tanks, the staked tank
 *  under each, Locked. */
export const HOLDER_TANKS: readonly PlantId[] = [
  ...LIQUID_TANKS.map((t): PlantId => `liq.${t}`),
  ...LIQUID_TANKS.map((t): PlantId => `stk.${t}`),
  "locked",
];

/** The tanks whose membership rests on DAGScan's labels alone: off the stage when the labels cannot
 *  be read (folded into Community, never drawn as a zero). */
const LABEL_TANKS: ReadonlySet<PlantId> = new Set<PlantId>(["liq.exchanges", "liq.bridge", "liq.foundation", "stk.exchanges", "stk.bridge", "stk.foundation"]);

/** One tank's reading: its amount in $DAG and its share of the LEDGER supply (0..1). `floor` marks a
 *  sum some of whose wallets were not read: it is "at least" that. `ceiling` marks a REMAINDER some of
 *  whose named wallets were not read — they are still in it, so it is "at most" that. `disagree` marks
 *  a remainder the readings drove below zero (the named tanks exceed the whole): it is clamped, no
 *  level to draw, and the card states by how much. */
export type TankReading = { amount: number; share: number; floor?: true; ceiling?: true; disagree?: true };

/** THE ONE WORDING of a disagreement (rule 10): what a tank's panel, a Holders card's side, the Supply
 *  card's cut and the band's Supply cell all say where readings taken apart cannot be reconciled. */
export const DISAGREE_WORDS = "readings disagree";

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
  const locked = holders ? lockedHoldings(holders.locked) : null;
  const p = stockPlanes(s, locked);
  /** A reading, a floor when any of the wallets it sums was not read. */
  const reading = (amount: number, unread = 0): TankReading =>
    unread > 0 ? { amount, share: amount / s.ledger, floor: true } : { amount, share: amount / s.ledger };
  /** A reading that is a floor for a reason other than unread wallets: a plane the stocks alone cannot cut whole. */
  const floorReading = (amount: number): TankReading => ({ ...reading(amount), floor: true });
  if (!holders) {
    out.set("liq.community", reading(p.liquid));
    out.set("stk.community", floorReading(p.staked)); // the total's part alone, the excess uncut: a floor
    out.set("locked", null);
    return out;
  }
  // A named tank: null when it has wallets and none of them was read (a cold stake cache), a floor
  // when some were not, else its sum.
  const named = (amount: number, unread: number, read: number, extra: number): TankReading | null =>
    unread > 0 && read === 0 ? null : reading(amount, unread + extra);
  // A network whose record was not read hides its wallets: Metagraphs is then a floor on both planes.
  const nets = holders.unreadNets.length;
  for (const id of ids) {
    // Locked beyond the excess it is cut from: its figure stands, marked as disagreeing (`lockedOver`).
    if (id === "locked") { out.set(id, p.locked == null ? null : p.lockedOver != null ? { ...reading(p.locked), disagree: true } : reading(p.locked)); continue; }
    const name = tailOf(id);
    if (name === "community") {
      // The remainder: a ceiling while any named wallet (or network) it subtracts was not read.
      const liq = familyOf(id) === "liq";
      const missing = nets + sumNamed(liq ? holders.unread.liquid : holders.unread.staked);
      // Staked disagrees when the named tanks exceed the plane, or when the plane's own excess part was
      // clamped under the locked set (`lockedOver`): the same clamp, stated the same way.
      const mismatch = liq ? holders.mismatch != null : holders.stakedMismatch != null || p.lockedOver != null;
      // Staked over a plane that is itself a floor (the locked set not read): a floor while nothing
      // else bounds it, no reading once a ceiling would stand beside it. A floor plane is never
      // disagreed with (`partitionHolders` states no `stakedMismatch` against one).
      if (!liq && p.stakedFloor) {
        out.set(id, missing > 0 ? null : floorReading(holders.staked.community));
        continue;
      }
      const r = reading(liq ? holders.liquid.community : holders.staked.community);
      if (missing > 0) r.ceiling = true;
      if (mismatch) r.disagree = true;
      out.set(id, r);
      continue;
    }
    const extra = name === "metagraphs" ? nets : 0;
    if (familyOf(id) === "liq") {
      const t = name as LiquidTank;
      out.set(id, named(holders.liquid[t], holders.unread.liquid[t], holders.read.liquid[t], extra));
    } else {
      const t = name as LiquidTank;
      out.set(id, named(holders.staked[t], holders.unread.staked[t], holders.read.staked[t], extra));
    }
  }
  return out;
}

// WHAT STAKED IS MADE OF (2026-12-10). The Staked plane is exact, but it is more than stake: measured at
// global 7,528,998 it was the delegated principal (87.65%), the ACCRUED, UNPAID REWARDS (10.26%), the
// unbonding queue's principal and rewards (1.79%), the plain $DAG token locks (0.30%) and the locked
// set's own locks — zero residue. The name stays "Staked" and the Supply card STATES THE REWARDS'
// SHARE (user, 2026-12-10: "State the rewards share on the card, keep the name"). The figure is
// DAGScan's `/stats/staking` (`app/api/supply/staking.ts`): `accruedRewards` is every stake's unpaid
// reward, the queue's included — exactly the rewards inside Staked — and `totalLocked` the rest
// (principal, the queue's principal, the plain locks), so the SHARE is accrued ÷ (locked + accrued),
// one record at one ordinal, never our Staked plane of another age under DAGScan's figure.

/** DAGScan's staking reading: the accrued rewards and the locked principal, in $DAG, as of one global. */
export type StakedRewards = { accrued: number; locked: number; asOfOrdinal: number; at: number };

export function isStakedRewards(v: unknown): v is StakedRewards {
  const o = v as Partial<StakedRewards> | null;
  if (!o || typeof o !== "object") return false;
  const finite = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0;
  return [o.accrued, o.locked, o.asOfOrdinal, o.at].every(finite) && o.locked! + o.accrued! > 0;
}

/** The rewards inside Staked, as the Supply card states them: the amount, and its share of Staked
 *  from the same reading ("107M $DAG", "10.4%"). */
export function rewardsWords(r: StakedRewards): { amount: string; share: string } {
  return { amount: `${compactDag(r.accrued)} $DAG`, share: sharePercent(r.accrued / (r.locked + r.accrued)) };
}

/** THE SUPPLY CARD'S TITLE (user, 2026-12-07: "for title say 4.x Billion $DAG"): the ledger supply
 *  spelled in billions to one decimal — millions under a billion, so a small figure never reads "0.0". */
export function supplyTitle(ledger: number): string {
  return ledger >= 1e9 ? `${(ledger / 1e9).toFixed(1)} Billion $DAG` : `${(ledger / 1e6).toFixed(1)} Million $DAG`;
}

/** A share of the ledger supply in words, to one decimal ("72.4%") — the plant's readouts and the
 *  rail's cards state a share the same way. */
export function sharePercent(share: number): string {
  return percentWords(share);
}

/** A TANK'S PANEL IN THE SCENE (user, 2026-12-06: "a front panel to each place to show the amount +
 *  percentage"): its amount over its share, from the one reading every surface states. Unread is
 *  "reading…" and disagreeing readings say so, with no share (rule 10); a floor or a ceiling says so in
 *  the amount (`boundWords`); a measured zero is "0" at "0.0%". */
export function panelWords(r: TankReading | null | undefined): { amount: string; share: string | null } {
  if (!r) return { amount: "reading…", share: null };
  if (r.disagree) return { amount: DISAGREE_WORDS, share: null };
  return { amount: boundWords(r, compactDag(r.amount)), share: sharePercent(r.share) };
}

