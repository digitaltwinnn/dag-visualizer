// THE HOLDER CARDS' FACTS, as plain data (2026-12-02): what a Vessel card states about a holder
// bracket, a tank or Locked, read off ONE partition (`holderGroups.partitionHolders`) and ONE set of
// readings (`supplyStocks.tankReadings`). No share is taken here: a share is the readings', so the
// card, the scene's level and the explorer's row can never disagree. Pure: plain values in, rows out.
//
// Rule 10 throughout: a sum over wallets some of which were not read is a FLOOR (`floor: true`, the
// card says "at least") and states how many were not read; a tank the readings do not name is off the
// stage and has no figure (null), never a 0.
import { PARTS_OF, cardKindOf, type BracketId, type PlantId } from "@/src/engine/domain/plantLayout";
import { exchangeName, feeDiscount, groupOf, type HolderPartition, type MetagraphWallet, type WalletReading } from "./holderGroups";
import { TEAM_WALLETS, type HolderGroup, type LiquidTank } from "./supplyFacts";
import type { TankReading } from "./supplyStocks";

type Readings = ReadonlyMap<PlantId, TankReading | null>;

/** An amount, and whether it is a floor (some of what it sums was not read). */
export type Figure = { amount: number; floor: boolean };

const liquidOf = (id: PlantId) => id.slice(0, 4) === "liq.";
/** A bracket's tanks (its vessel parts; the manifold holds none). */
export const bracketTanks = (b: BracketId): readonly PlantId[] => PARTS_OF[b].filter((id) => id !== "manifold" && cardKindOf(id) === "vessel");

/** A holder bracket's OWNS (its tanks on both planes) and CAN SPEND (its liquid tanks), from the
 *  readings; null where a tank it holds is unread or none of its tanks is on the stage. */
export function bracketHoldings(bracket: HolderGroup, readings: Readings): { owns: Figure; canSpend: Figure } | null {
  const owns: Figure = { amount: 0, floor: false };
  const canSpend: Figure = { amount: 0, floor: false };
  let seen = 0;
  for (const t of bracketTanks(bracket)) {
    if (!readings.has(t)) continue;
    const r = readings.get(t);
    if (!r) return null;
    seen++;
    owns.amount += r.amount;
    owns.floor ||= r.floor === true;
    if (liquidOf(t)) { canSpend.amount += r.amount; canSpend.floor ||= r.floor === true; }
  }
  return seen ? { owns, canSpend } : null;
}

const metaMap = (h: HolderPartition) => {
  const m = new Map<string, MetagraphWallet>();
  for (const w of h.wallets) if (w.meta) m.set(w.address, w.meta);
  return m;
};
const placeOf = (h: HolderPartition) => {
  const metas = metaMap(h);
  return (w: WalletReading) => groupOf(w.address, h.labelsOk ? w.label : null, metas);
};
const TEAM_NAME = new Map(TEAM_WALLETS.map((w) => [w.address, w.name]));

/** One wallet as a card lists it: its name (the protocol's for a team wallet, else DAGScan's label,
 *  else null), its address and its liquid balance (null: not read). */
export type WalletRow = { address: string; name: string | null; balance: number | null };

/** The wallets a liquid tank sums, in the partition's order. */
export function tankWallets(h: HolderPartition, tank: LiquidTank): WalletRow[] {
  const place = placeOf(h);
  return h.wallets
    .filter((w) => place(w)?.tank === tank)
    .map((w) => ({ address: w.address, name: TEAM_NAME.get(w.address) ?? w.label, balance: w.liquid }));
}

/** One row of a labelled breakdown: a name, its balance over the wallets read, how many wallets it
 *  holds and how many of them were not read (then the balance is a floor). */
export type LabelRow = { name: string; balance: number; wallets: number; unread: number };

function byName(rows: readonly WalletRow[], name: (r: WalletRow) => string): LabelRow[] {
  const out = new Map<string, LabelRow>();
  for (const r of rows) {
    const k = name(r);
    const row = out.get(k) ?? { name: k, balance: 0, wallets: 0, unread: 0 };
    row.wallets++;
    if (r.balance == null) row.unread++;
    else row.balance += r.balance;
    out.set(k, row);
  }
  return [...out.values()].sort((a, b) => b.balance - a.balance);
}

/** The Exchanges card's table: one row per exchange as DAGScan names it ("Kucoin"), busiest first. */
export function exchangeRows(h: HolderPartition): LabelRow[] {
  return byName(tankWallets(h, "exchanges"), (r) => exchangeName(r.name ?? "Exchange"));
}

/** The Bridge card's table: its wallets by DAGScan's label ("Bridge Cold Wallet"), largest first. */
export function bridgeRows(h: HolderPartition): LabelRow[] {
  return byName(tankWallets(h, "bridge"), (r) => r.name ?? "Bridge");
}

/** One network's wallets on the Metagraphs card: its owner (it pays the network's snapshot fees)
 *  and its staking wallet with the fee discount its balance earns (`feeDiscount`, 0..1). A role the
 *  record does not publish is null; a balance not read is null. */
export type MetagraphRow = {
  netId: string;
  owner: { address: string; balance: number | null } | null;
  staking: { address: string; balance: number | null; discount: number | null } | null;
};

/** The Metagraphs card's rows, one per network whose record names a wallet, in the catalog's order
 *  the reads kept. */
export function metagraphRows(h: HolderPartition): MetagraphRow[] {
  const bal = new Map(h.wallets.map((w) => [w.address, w.liquid]));
  const out = new Map<string, MetagraphRow>();
  for (const m of h.metagraphs) {
    const row = out.get(m.netId) ?? { netId: m.netId, owner: null, staking: null };
    const balance = bal.get(m.address) ?? null;
    if (m.role === "owner") row.owner = { address: m.address, balance };
    else row.staking = { address: m.address, balance, discount: balance == null ? null : feeDiscount(balance) };
    out.set(m.netId, row);
  }
  return [...out.values()];
}

/** A group's stake as the L0 states it, summed over its wallets: principal, accruing rewards and
 *  unbonding withdrawals; how many wallets were read for it and how many were not. */
export type StakeFacts = { principal: number; accruing: number; unbonding: number; read: number; unread: number };

export function stakeFacts(h: HolderPartition, group: HolderGroup): StakeFacts {
  const place = placeOf(h);
  const out: StakeFacts = { principal: 0, accruing: 0, unbonding: 0, read: 0, unread: 0 };
  for (const w of h.wallets) {
    if (place(w)?.group !== group || group === "community") continue;
    if (w.staked == null || w.accrued == null || w.unbonding == null) { out.unread++; continue; }
    out.read++;
    out.principal += w.staked;
    out.accruing += w.accrued;
    out.unbonding += w.unbonding;
  }
  return out;
}

/** How many of a tank's wallets were not read (its figure is then a floor); for a holder bracket, its
 *  wallets with any read missing. A listed network whose record was not read counts once on
 *  Metagraphs (its wallets are unknown). */
export function unreadOf(h: HolderPartition, id: PlantId): number {
  if (id === "team" || id === "exchanges" || id === "bridge" || id === "metagraphs") {
    const place = placeOf(h);
    const missing = h.wallets.filter((w) => place(w)?.group === id && (w.liquid == null || w.staked == null)).length;
    return missing + (id === "metagraphs" ? h.unreadNets.length : 0);
  }
  const dot = id.indexOf(".");
  const name = id.slice(dot + 1);
  if (name === "community") return 0;
  const nets = name === "metagraphs" ? h.unreadNets.length : 0;
  if (id.slice(0, dot) === "liq") return h.unread.liquid[name as LiquidTank] + nets;
  if (id.slice(0, dot) === "stk") return h.unread.staked[name as HolderGroup] + nets;
  return 0;
}
