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
import type { Placement } from "./teamSpending";
import { unbondingTotals, type Unbonding } from "./unbonding";

type Readings = ReadonlyMap<PlantId, TankReading | null>;

/** An amount, and whether it is a floor (some of what it sums was not read) or a ceiling (a remainder
 *  that still holds named wallets not read). */
export type Figure = { amount: number; floor: boolean; ceiling: boolean };

const liquidOf = (id: PlantId) => id.slice(0, 4) === "liq.";
/** A bracket's tanks (its vessel parts; the manifold holds none). */
export const bracketTanks = (b: BracketId): readonly PlantId[] => PARTS_OF[b].filter((id) => id !== "manifold" && cardKindOf(id) === "vessel");

/** A bracket's holdings: CAN SPEND (its liquid tanks — Locked's own tank for Locked), OWNS (those and
 *  its staked tank) and its SHARE of the ledger supply (what it owns). Rule 10:
 *    · a liquid tank not read (or none on the stage) leaves the bracket without a reading: null;
 *    · a staked tank not read (the stored stake set not yet round) leaves Owns and the share a FLOOR built from the
 *      tanks that were read — Can spend stands whole;
 *    · a floor or a ceiling on any tank it sums carries into the sum. */
export type Holdings = { owns: Figure; canSpend: Figure; share: number };

export function bracketHoldings(bracket: BracketId, readings: Readings): Holdings | null {
  const tanks = bracket === "locked" ? (["locked"] as const) : bracketTanks(bracket);
  const canSpend: Figure = { amount: 0, floor: false, ceiling: false };
  let share = 0, primary = 0;
  for (const t of tanks) {
    if (!(t === "locked" || liquidOf(t)) || !readings.has(t)) continue;
    const r = readings.get(t);
    if (!r) return null;
    primary++;
    canSpend.amount += r.amount;
    share += r.share;
    canSpend.floor ||= r.floor === true;
    canSpend.ceiling ||= r.ceiling === true;
  }
  if (!primary) return null;
  const owns: Figure = { ...canSpend };
  for (const t of tanks) {
    if (t === "locked" || liquidOf(t) || !readings.has(t)) continue;
    const r = readings.get(t);
    if (!r) { owns.floor = true; continue; } // its stake not read yet: what was read, at least
    owns.amount += r.amount;
    share += r.share;
    owns.floor ||= r.floor === true;
    owns.ceiling ||= r.ceiling === true;
  }
  return { owns, canSpend, share };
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

/** One wallet on the Metagraphs card: its network, its roles there (the owner pays the network's
 *  snapshot fees; the staking wallet's balance earns the fee rule's discount, `feeDiscount`, 0..1) and
 *  its balance (null: not read). */
export type MetagraphRow = {
  netId: string;
  address: string;
  roles: ("owner" | "staking")[];
  balance: number | null;
  discount: number | null;
};

/** The Metagraphs card's rows: every wallet the PARTITION placed in the Metagraphs tank, each address
 *  once with every role it holds, so the rows sum to the tank. A wallet the protocol's team list
 *  claims first is the team's, not listed here. */
export function metagraphRows(h: HolderPartition): MetagraphRow[] {
  const place = placeOf(h);
  const roles = new Map<string, ("owner" | "staking")[]>();
  for (const m of h.metagraphs) {
    const r = roles.get(m.address) ?? [];
    if (!r.includes(m.role)) r.push(m.role);
    roles.set(m.address, r);
  }
  const out: MetagraphRow[] = [];
  const seen = new Set<string>();
  for (const w of h.wallets) {
    if (seen.has(w.address) || place(w)?.tank !== "metagraphs" || !w.meta) continue;
    seen.add(w.address);
    const rs = roles.get(w.address) ?? [w.meta.role];
    out.push({
      netId: w.meta.netId,
      address: w.address,
      roles: rs,
      balance: w.liquid,
      discount: rs.includes("staking") && w.liquid != null ? feeDiscount(w.liquid) : null,
    });
  }
  return out;
}

/** A group's stake as the L0 states it, summed over its wallets: principal, accruing rewards and
 *  unbonding withdrawals; how many wallets were read for it and how many were not. */
export type StakeFacts = { principal: number; accruing: number; unbonding: number; read: number; unread: number };

export function stakeFacts(h: HolderPartition, group: HolderGroup): StakeFacts {
  if (group === "community") return { principal: 0, accruing: 0, unbonding: 0, read: 0, unread: 0 };
  return stakeOver(h, (at) => at?.group === group);
}

/** A CONTAINER'S STAKE (user, 2026-12-04: a container's card states "both liquid + staked"): the same
 *  facts over the wallets one liquid tank sums — Treasury's, Stardust Collective's, Team Foundation's. */
export function tankStakeFacts(h: HolderPartition, tank: LiquidTank): StakeFacts {
  return stakeOver(h, (at) => at?.tank === tank);
}

function stakeOver(h: HolderPartition, mine: (at: ReturnType<ReturnType<typeof placeOf>>) => boolean): StakeFacts {
  const place = placeOf(h);
  const out: StakeFacts = { principal: 0, accruing: 0, unbonding: 0, read: 0, unread: 0 };
  for (const w of h.wallets) {
    if (!mine(place(w))) continue;
    if (w.staked == null || w.accrued == null || w.unbonding == null) { out.unread++; continue; }
    out.read++;
    out.principal += w.staked;
    out.accruing += w.accrued;
    out.unbonding += w.unbonding;
  }
  return out;
}

const NAMED_GROUPS: readonly HolderGroup[] = ["team", "exchanges", "bridge", "metagraphs"];

/** A group's unbonding as the card states it: the amount (null when it is not read, or when the readings
 *  disagree), "at least" (`floor`: some of a named group's wallets' stake was not read), "at most"
 *  (`ceiling`: Community's remainder still holds named wallets whose stake was not read) and
 *  `disagree` (the named groups' unbonding exceeds the queue: no figure is stated, never a silent 0). */
export type UnbondingFigure = { amount: number | null; floor?: true; ceiling?: true; disagree?: true };

/** EACH STAKED TANK'S UNBONDING (Task 18), in $DAG. UNBONDING = THE PENDING WITHDRAWALS' PRINCIPAL PLUS
 *  THEIR REWARDS, ON BOTH SIDES: L0's per-wallet `unbonding` is Σ pending `amount + rewardAmount`
 *  (`app/api/supply/wallets.ts`), DAGScan's queue states each entry's `principal` and `rewards`, and a
 *  staked tank's level sums principal + accrued + unbonding — so the band is a share of the same kind
 *  of quantity it is cut from.
 *    · a named group's is its wallets' own (`stakeFacts`); null when none of its wallets' stake was
 *      read, a floor when some were not;
 *    · Community's is the QUEUE's principal + rewards less the named groups' (DAGScan's queue,
 *      `unbonding.ts`); null when the queue is not read (NO SIGNAL — the compartment is not drawn).
 *      A named wallet whose stake read failed is in no named sum, so its queue entries stay in
 *      Community's remainder: it is then a CEILING ("at most"), the staked remainder's own rule. When
 *      the named groups exceed the queue the readings disagree: no amount, `disagree` — never 0.
 *  The partition already carries every wallet's `unbonding`, so no second sum is kept on the server. */
export function unbondingByGroup(h: HolderPartition, queue: readonly Unbonding[] | null): Record<HolderGroup, UnbondingFigure> {
  const out = {} as Record<HolderGroup, UnbondingFigure>;
  let named = 0, missing = 0;
  for (const g of NAMED_GROUPS) {
    const f = stakeFacts(h, g);
    missing += f.unread;
    if (f.read === 0) { out[g] = { amount: null }; continue; }
    out[g] = f.unread > 0 ? { amount: f.unbonding, floor: true } : { amount: f.unbonding };
    named += f.unbonding;
  }
  if (!queue) out.community = { amount: null };
  else {
    const t = unbondingTotals(queue);
    const rest = t.principal + t.rewards - named;
    out.community = rest < 0 ? { amount: null, disagree: true } : missing > 0 ? { amount: rest, ceiling: true } : { amount: rest };
  }
  return out;
}

/** The unbonding compartment's height as a fraction of its staked tank's fill (0..1), PER STAKED TANK
 *  (one under each liquid tank): a named tank's own wallets' unbonding (`tankStakeFacts`) and
 *  Community's remainder of the queue (`unbondingByGroup`), each over its tank's reading (`h.staked`,
 *  which sums principal, accrued and unbonding). Null where the unbonding is not stated (no wallet's
 *  stake read, or the readings disagree) or the tank holds nothing to draw it in. */
export function unbondingFractions(h: HolderPartition, queue: readonly Unbonding[] | null): Record<LiquidTank, number | null> {
  const out = {} as Record<LiquidTank, number | null>;
  for (const t of Object.keys(h.staked) as LiquidTank[]) {
    let v: number | null;
    if (t === "community") v = unbondingByGroup(h, queue).community.amount;
    else {
      const f = tankStakeFacts(h, t);
      v = f.read === 0 ? null : f.unbonding;
    }
    const tank = h.staked[t];
    out[t] = v == null || !(tank > 0) ? null : Math.min(1, Math.max(0, v / tank));
  }
  return out;
}

/** A GROUP'S STAKED READING, summed over its staked tanks (Team's three; every other group's one):
 *  `undefined` when none of them has a reading source (off the stage), null while any is not read
 *  yet, else the sum with every bound and `disagree` carried. The group card's "Staked" line. */
export function groupStaked(group: HolderGroup, readings: Readings): TankReading | null | undefined {
  const tanks = bracketTanks(group).filter((t) => t.slice(0, 4) === "stk." && readings.has(t));
  if (!tanks.length) return undefined;
  const out: TankReading = { amount: 0, share: 0 };
  for (const t of tanks) {
    const r = readings.get(t);
    if (!r) return null;
    out.amount += r.amount;
    out.share += r.share;
    if (r.floor) out.floor = true;
    if (r.ceiling) out.ceiling = true;
    if (r.disagree) out.disagree = true;
  }
  return out;
}

/** The oldest stake reading a group's staked tanks sum (ms epoch), null when none was made. */
export function groupStakeAt(h: HolderPartition, group: HolderGroup): number | null {
  let at: number | null = null;
  for (const t of bracketTanks(group)) {
    if (t.slice(0, 4) !== "stk.") continue;
    const v = h.stakeAtOf[t.slice(4) as LiquidTank];
    if (v != null) at = at == null ? v : Math.min(at, v);
  }
  return at;
}

/** What a tank or a holder bracket could not read: its wallets with a read missing, and (on
 *  Metagraphs) the listed networks whose record was not read — each said in its own noun. */
export type Unread = { wallets: number; networks: number };

export function unreadOf(h: HolderPartition, id: PlantId): Unread {
  const networks = (name: string) => (name === "metagraphs" ? h.unreadNets.length : 0);
  if (id === "team" || id === "exchanges" || id === "bridge" || id === "metagraphs") {
    const place = placeOf(h);
    const wallets = h.wallets.filter((w) => place(w)?.group === id && (w.liquid == null || w.staked == null)).length;
    return { wallets, networks: networks(id) };
  }
  const dot = id.indexOf(".");
  const name = id.slice(dot + 1);
  if (name === "community") return { wallets: 0, networks: 0 };
  if (id.slice(0, dot) === "liq") return { wallets: h.unread.liquid[name as LiquidTank], networks: networks(name) };
  if (id.slice(0, dot) === "stk") return { wallets: h.unread.staked[name as LiquidTank], networks: networks(name) };
  return { wallets: 0, networks: 0 };
}

/** An `Unread` in words — "3 wallets", "1 network's record", "3 wallets and 1 network's record" —
 *  or null when nothing was missed. */
export function unreadWords(u: Unread): string | null {
  const parts: string[] = [];
  if (u.wallets > 0) parts.push(`${u.wallets.toLocaleString()} ${u.wallets === 1 ? "wallet" : "wallets"}`);
  if (u.networks > 0) parts.push(u.networks === 1 ? "1 network's record" : `${u.networks.toLocaleString()} networks' records`);
  return parts.length ? parts.join(" and ") : null;
}

/** Where an address sits for the team cards' sent lists: its group and its name — the protocol's name
 *  for a team wallet, DAGScan's label for an exchange, bridge or Team Foundation wallet, a listed
 *  network's name and role ("Dor owner") for a metagraph's. An address the partition does not hold is
 *  null (the caller folds it into Community). `netName` names a network (a component's `networkMark`). */
export function sentPlacement(h: HolderPartition, netName: (netId: string) => string): (address: string) => Placement {
  const place = placeOf(h);
  const roles = new Map<string, string[]>();
  for (const m of h.metagraphs) {
    const r = roles.get(m.address) ?? [];
    if (!r.includes(m.role)) r.push(m.role);
    roles.set(m.address, r);
  }
  const by = new Map<string, NonNullable<Placement>>();
  for (const w of h.wallets) {
    const p = place(w);
    if (!p) continue;
    const label = TEAM_NAME.get(w.address)
      ?? (p.group === "metagraphs" && w.meta ? `${netName(w.meta.netId)} ${(roles.get(w.address) ?? [w.meta.role]).join(" and ")}` : w.label);
    by.set(w.address, { group: p.group, label });
  }
  return (address) => by.get(address) ?? null;
}

/** Where an address sits for the TRANSFER BUS: its group and liquid tank, from the same partition and
 *  the same rule as `sentPlacement` (`groupOf`, through the one `placeOf`), without the names. An
 *  address the partition does not hold (an unnamed wallet, or a locked one) is null; the caller's
 *  rule says what that means (`supplyTransfers`: Community; Locked has its own list).
 *
 *  THE ONE RULE FOR MISSING LABELS: without DAGScan's labels the exchanges' and the bridge's wallets
 *  fall to Community, so every transfer would be misread (team → exchange as team → Community). The
 *  transfers are then NOT CLASSIFIABLE: the builder returns null, and no surface states a figure. */
export function tankPlacement(h: HolderPartition): ((address: string) => { group: HolderGroup; tank: LiquidTank } | null) | null {
  if (!h.labelsOk) return null;
  const place = placeOf(h);
  const by = new Map<string, { group: HolderGroup; tank: LiquidTank }>();
  for (const w of h.wallets) {
    const p = place(w);
    if (p) by.set(w.address, p);
  }
  return (address) => by.get(address) ?? null;
}

/** A listed network's fee line card: the wallet that pays its snapshot fees (its owner wallet, `null`
 *  when the records publish none) and the staking wallet whose balance earns the discount (`null`
 *  when none is published; a balance `null` when the wallet was not read — then no discount is
 *  stated, never a zero). One address may hold both roles. */
export type FeePayerFacts = {
  owner: string | null;
  staking: { address: string; balance: number | null; discount: number | null } | null;
};
export function feePayerFacts(h: HolderPartition, netId: string): FeePayerFacts {
  const of = (role: "owner" | "staking") => h.metagraphs.find((m) => m.netId === netId && m.role === role)?.address ?? null;
  const owner = of("owner");
  const stakingAddress = of("staking");
  const balance = stakingAddress == null ? null : h.wallets.find((w) => w.address === stakingAddress)?.liquid ?? null;
  return {
    owner,
    staking: stakingAddress == null ? null : { address: stakingAddress, balance, discount: balance == null ? null : feeDiscount(balance) },
  };
}
