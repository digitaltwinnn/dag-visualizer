// THE HOLDER CARDS' FACTS, as plain data (2026-12-02): what a Vessel card states about a holder
// bracket, a tank or Locked, read off ONE partition (`holderGroups.partitionHolders`) and ONE set of
// readings (`supplyStocks.tankReadings`). No share is taken here: a share is the readings', so the
// card, the scene's level and the explorer's row can never disagree. Pure: plain values in, rows out.
//
// Rule 10 throughout: a sum over wallets some of which were not read is a FLOOR (`floor: true`, the
// card says "at least") and states how many were not read; a tank the readings do not name is off the
// stage and has no figure (null), never a 0.
import { PARTS_OF, cardKindOf, familyOf, tailOf, type BracketId, type PlantId } from "@/src/engine/domain/plantLayout";
import { exchangeName, feeDiscount, groupOf, queueOfGroup, type HolderPartition, type MetagraphWallet, type WalletReading } from "./holderGroups";
import { LOCKED_ADDRESSES, MINT_SPLIT, STRANDED_STARDUST, TEAM_WALLETS, type HolderGroup, type LiquidTank } from "./supplyFacts";
import type { TankReading } from "./supplyStocks";
import { unbondingTotals, type Unbonding } from "./unbonding";
import { plural } from "@/src/util/format";

type Readings = ReadonlyMap<PlantId, TankReading | null>;

/** An amount, and whether it is a floor (some of what it sums was not read) or a ceiling (a remainder
 *  that still holds named wallets not read). */
export type Figure = { amount: number; floor: boolean; ceiling: boolean };

const liquidOf = (id: PlantId) => familyOf(id) === "liq";
/** A bracket's tanks (its vessel parts); the deck holds flows, never a tank. LOCKED'S tank is the
 *  bracket's own id (one tank, no parts — `plantLayout`'s locked plane). */
export const bracketTanks = (b: BracketId): readonly PlantId[] => (b === "deck" ? [] : b === "locked" ? ["locked"] : PARTS_OF[b].filter((id) => cardKindOf(id) === "vessel"));

/** A bracket's holdings: CAN SPEND (its liquid tanks), OWNS (those and its staked tank) and its SHARE of the ledger supply (what it owns). Rule 10:
 *    · a liquid tank not read (or none on the stage) leaves the bracket without a reading: null;
 *    · a staked tank not read (the stored stake set not yet round) leaves Owns and the share a FLOOR built from the
 *      tanks that were read — Can spend stands whole;
 *    · a floor or a ceiling on any tank it sums carries into the sum. */
export type Holdings = { owns: Figure; canSpend: Figure; share: number };

export function bracketHoldings(bracket: BracketId, readings: Readings): Holdings | null {
  // LOCKED (a holder since 2026-12-11, user: "treat it again like any other container"): one tank, its
  // reading the locked set's own balances. The protocol refuses every transaction from its addresses
  // (`addresses.locked`, tessellation v3.6.2), so it can spend NOTHING — a fact by construction, not a
  // reading — and owns the whole of it; a reading that disagrees is no holding (`plantFigure` says so).
  if (bracket === "locked") {
    const r = readings.get("locked");
    if (!r || r.disagree) return null;
    const owns: Figure = { amount: r.amount, floor: r.floor === true, ceiling: r.ceiling === true };
    return { owns, canSpend: { amount: 0, floor: false, ceiling: false }, share: r.share };
  }
  const tanks = bracketTanks(bracket);
  const canSpend: Figure = { amount: 0, floor: false, ceiling: false };
  let share = 0, primary = 0;
  for (const t of tanks) {
    if (!liquidOf(t) || !readings.has(t)) continue;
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
    if (liquidOf(t) || !readings.has(t)) continue;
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

/** LARGEST FIRST (user, 2026-12-10: "Sort the table in the cards where it makes sense, treasury
 *  wallets are not sorted on size"): every table of the holders card orders its rows by balance, an
 *  unread one (no balance) last, ties in the partition's own order (`sort` is stable). */
export function bySize<R extends { balance: number | null }>(rows: readonly R[]): R[] {
  return [...rows].sort((a, b) => (b.balance ?? -Infinity) - (a.balance ?? -Infinity));
}

/** WHO RECEIVES THE MINT, as the protocol splits it (`MINT_SPLIT`, tessellation v3.6.2): the Treasury
 *  container the protocol share, Stardust its share, Community the validators' and the delegators'
 *  shares (their reward addresses are Community's wallets), and every other holder NOTHING — stated,
 *  never left out (user, 2026-12-10: the mint share "as the 1st section. If it does not receive a
 *  mint, mention that instead"). Team as a group has no card. */
export type MintShare = { share: number; parts: readonly { as: string; share: number }[] };
/** Community's share is two of the split's classes, each stated (user, 2026-12-10: "45% of each mint,
 *  as validators and delegators: show how much % for each type"). */
export function mintShareOf(holder: HolderGroup | LiquidTank | "locked"): MintShare | null {
  switch (holder) {
    case "treasury": return { share: MINT_SPLIT.protocol, parts: [] };
    case "stardust": return { share: MINT_SPLIT.stardust, parts: [] };
    case "community": return {
      share: MINT_SPLIT.validators + MINT_SPLIT.delegators,
      parts: [{ as: "validators", share: MINT_SPLIT.validators }, { as: "delegators", share: MINT_SPLIT.delegators }],
    };
    default: return null;
  }
}

/** The wallets a liquid tank sums, largest first (`bySize`). */
export function tankWallets(h: HolderPartition, tank: LiquidTank): WalletRow[] {
  const place = placeOf(h);
  return bySize(h.wallets
    .filter((w) => place(w)?.tank === tank)
    .map((w) => ({ address: w.address, name: TEAM_NAME.get(w.address) ?? w.label, balance: w.liquid })));
}

/** THE LOCKED SET'S WALLETS, largest first — Locked's own list (2026-12-11, the Holders card and the
 *  explorer's second level): the stranded Stardust address named as such (`STRANDED_STARDUST`), the six
 *  the protocol freezes by DAGScan's label where it has one, else bare. Every wallet of the list, read
 *  or not (an unread balance is its row's dash). */
export function lockedWallets(h: HolderPartition): WalletRow[] {
  const locked = new Set(LOCKED_ADDRESSES);
  return bySize(h.wallets
    .filter((w) => locked.has(w.address))
    .map((w) => ({ address: w.address, name: w.address === STRANDED_STARDUST ? STRANDED_NAME : (h.labelsOk ? w.label : null), balance: w.liquid })));
}
/** What the stranded Stardust address is called on the card (the protocol's own description). */
export const STRANDED_NAME = "Stranded Stardust address";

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
  return bySize(out);
}

/** A group's stake as the L0 states it, summed over its wallets: principal, accruing rewards and
 *  unbonding withdrawals; how many wallets were read for it and how many were not. */
export type StakeFacts = { principal: number; accruing: number; unbonding: number; read: number; unread: number };

export function stakeFacts(h: HolderPartition, group: HolderGroup): StakeFacts {
  if (group === "community") return { principal: 0, accruing: 0, unbonding: 0, read: 0, unread: 0 };
  return stakeOver(h, (at) => at?.group === group);
}

/** COMMUNITY'S STAKE IN THE STANDARD'S LINES (user, 2026-12-10: the card "has extra 'unstake queue'
 *  section for 'staked'; use the standard we agreed on (when stake is not 0 see 'team foundation')").
 *  Community's staked tank is a remainder, so its lines are remainders of EXACT totals, and only
 *  those: the ledger's delegated total (`rewards-info`'s `totalDelegatedAmount`) is every active
 *  delegation's principal WITH its accrued rewards — measured 2026-12-10: 1,000.1M against the staked
 *  plane's 87.65% principal + 10.26% accrued = 1,001M — and nothing reads the rewards apart, so the
 *  standard's first two lines are ONE here, "Principal and accruing": that total less every named
 *  group's read principal and accrued (an unread named wallet's stake is counted in Community's tank,
 *  so it stays in this figure too). UNSTAKING is Community's own entries of the unbonding queue,
 *  principal and issued rewards (what the scene's band reads, `unbondingByGroup`), null while the
 *  queue is not read. The tank's few million beyond the two (the plain token locks and the escrow the
 *  protocol counts in the staked plane, 0.3%, read nowhere) are stated nowhere — never a line that
 *  guesses (rule 10). */
export type CommunityStake = { active: number; unstaking: number | null };
export function communityStake(h: HolderPartition, delegated: number, queue: readonly Unbonding[] | null): CommunityStake {
  let named = 0;
  for (const g of NAMED_GROUPS) {
    const f = stakeFacts(h, g);
    named += f.principal + f.accruing;
  }
  let unstaking: number | null = null;
  if (queue) {
    const t = unbondingTotals(queueOfGroup(h, queue, "community"));
    unstaking = t.principal + t.rewards;
  }
  return { active: Math.max(0, delegated - named), unstaking };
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

const NAMED_GROUPS: readonly HolderGroup[] = ["team", "exchanges", "metagraphs"];

/** A group's unbonding as the card states it: the amount (null when it is not read) and "at least"
 *  (`floor`: some of a named group's wallets' stake was not read). Community's is never bounded: its
 *  figure is a sum over its own queue entries, each one exact. */
export type UnbondingFigure = { amount: number | null; floor?: true };

/** EACH STAKED TANK'S UNBONDING (Task 18), in $DAG. UNBONDING = THE PENDING WITHDRAWALS' PRINCIPAL PLUS
 *  THEIR REWARDS, ON BOTH SIDES: L0's per-wallet `unbonding` is Σ pending `amount + rewardAmount`
 *  (`app/api/supply/wallets.ts`), DAGScan's queue states each entry's `principal` and `rewards`, and a
 *  staked tank's level sums principal + accrued + unbonding — so the band is a share of the same kind
 *  of quantity it is cut from.
 *    · a named group's is its wallets' own (`stakeFacts`); null when none of its wallets' stake was
 *      read, a floor when some were not;
 *    · Community's is ITS OWN QUEUE ENTRIES' principal + rewards — the entries whose SOURCE the partition
 *      places in Community (`holderGroups.queueOfGroup`, the one rule the Community card's unstake queue
 *      reads too, 2026-12-09): a named or locked wallet's entry is never Community's, however old or
 *      absent that wallet's stake read, and with the labels down an exchange wallet's entry is
 *      Community's, as its balance is (the partition's own fold). Null when the queue is not read (NO
 *      SIGNAL — the compartment is not drawn). It was the queue's whole less the named groups' stake
 *      reads, hours older, and the two could disagree by that age: one home now.
 *  The partition already carries every wallet's `unbonding`, so no second sum is kept on the server. */
export function unbondingByGroup(h: HolderPartition, queue: readonly Unbonding[] | null): Record<HolderGroup, UnbondingFigure> {
  const out = {} as Record<HolderGroup, UnbondingFigure>;
  for (const g of NAMED_GROUPS) {
    const f = stakeFacts(h, g);
    out[g] = f.read === 0 ? { amount: null } : f.unread > 0 ? { amount: f.unbonding, floor: true } : { amount: f.unbonding };
  }
  if (!queue) out.community = { amount: null };
  else {
    const t = unbondingTotals(queueOfGroup(h, queue, "community"));
    out.community = { amount: t.principal + t.rewards };
  }
  return out;
}

/** The unbonding compartment's height as a fraction of its staked tank's fill (0..1), PER STAKED TANK
 *  (one under each liquid tank): a named tank's own wallets' unbonding (`tankStakeFacts`) and
 *  Community's own queue entries (`unbondingByGroup`), each over its tank's reading (`h.staked`,
 *  which sums principal, accrued and unbonding). Null where the unbonding is not stated (no wallet's
 *  stake read, the queue not read) or the tank holds nothing to draw it in. */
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
  const tanks = bracketTanks(group).filter((t) => familyOf(t) === "stk" && readings.has(t));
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

/** What a tank or a holder bracket could not read: its wallets with a read missing, and (on
 *  Metagraphs) the listed networks whose record was not read — each said in its own noun. */
export type Unread = { wallets: number; networks: number };

export function unreadOf(h: HolderPartition, id: PlantId): Unread {
  const networks = (name: string) => (name === "metagraphs" ? h.unreadNets.length : 0);
  if (id === "team" || id === "exchanges" || id === "metagraphs") {
    const place = placeOf(h);
    const wallets = h.wallets.filter((w) => place(w)?.group === id && (w.liquid == null || w.staked == null)).length;
    return { wallets, networks: networks(id) };
  }
  const name = tailOf(id);
  if (name === "community") return { wallets: 0, networks: 0 };
  if (familyOf(id) === "liq") return { wallets: h.unread.liquid[name as LiquidTank], networks: networks(name) };
  if (familyOf(id) === "stk") return { wallets: h.unread.staked[name as LiquidTank], networks: networks(name) };
  return { wallets: 0, networks: 0 };
}

/** An `Unread` in words — "3 wallets", "1 network's record", "3 wallets and 1 network's record" —
 *  or null when nothing was missed. */
export function unreadWords(u: Unread): string | null {
  const parts: string[] = [];
  if (u.wallets > 0) parts.push(`${u.wallets.toLocaleString()} ${plural(u.wallets, "wallet")}`);
  if (u.networks > 0) parts.push(u.networks === 1 ? "1 network's record" : `${u.networks.toLocaleString()} networks' records`);
  return parts.length ? parts.join(" and ") : null;
}


/** Where an address sits, as the partition knows it: its group and its name (null: no name). */
export type Placement = { group: HolderGroup; label: string | null } | null;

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

/** Where an address sits for the transfers' classification (the RAW records and the fee lines' `fromGroup`;
 *  the transfer bus itself left the plant on 2026-12-05): its group and liquid tank, from the same partition and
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

/** WHAT PLACES A HOLDER'S WALLETS, the Holders card's Source (user, 2026-12-11: the source "should also be
 *  in every holders card"): the protocol's own lists (`tessellation` — the team list, the locked set),
 *  DAGScan's labels (`dagscan` — Exchanges, the Bridge, Team Foundation, the Treasury's distribution
 *  wallets, and Community, the remainder whose address count is DAGScan's), and the listed metagraphs'
 *  own snapshot records (`records`, each network's owner and staking wallet). A label is a source only
 *  while the labels were read (`labelsOk`); untrusted, the labelled groups fold into Community and the
 *  card names no DAGScan. Every balance is Constellation's own block explorer's, on every card. */
export type HolderSource = "tessellation" | "dagscan" | "records";
export function holderSources(id: PlantId, labelsOk: boolean): HolderSource[] {
  const name = familyOf(id) === "liq" || familyOf(id) === "stk" ? tailOf(id) : id;
  const out: HolderSource[] = [];
  if (name === "treasury" || name === "stardust" || name === "locked") out.push("tessellation");
  if (name === "metagraphs") out.push("records");
  if (labelsOk && (name === "treasury" || name === "foundation" || name === "bridge" || name === "exchanges" || name === "community")) out.push("dagscan");
  return out;
}
