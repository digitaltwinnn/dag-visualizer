// WHO HOLDS THE SUPPLY (2026-12-02, the Supply view's holder groups): one rule placing a wallet in
// ONE group, and the one partition that cuts the stocks into the plant's tanks so every $DAG is
// counted exactly once. Pure: the reads live in `app/api/supply/labels.ts` and `wallets.ts`.
//
// ONE WALLET, ONE GROUP (the spec's order, so a wallet two sources name is counted once):
//   1. the protocol's locked set → no group (Locked stands outside every bracket);
//   2. the protocol's own team list (`TEAM_WALLETS`) → team, its named tank;
//   3. a listed metagraph's owner or staking wallet (first-party, its own snapshot records) → Metagraphs;
//   4. its one DAGScan label through `LABEL_GROUPS` → Exchanges, Bridge, or Team Foundation;
//   5. anything else — an unknown label or none → Community.
//
// THE PARTITION. A named tank holds its wallets' LIQUID balances; Community's liquid tank is circulated
// supply less every named one (the remainder, so the liquid tanks sum to circulated by construction).
// Each liquid tank's STAKED tank (one per container, so Team has three) holds its wallets' stake principal, accrued rewards and unbonding
// withdrawals (L0 `/delegated-stakes/{a}/info`); Community staked is the staked plane less the others —
// the plane cut with the locked set's balances read here (`stockPlanes`), so it holds the rest of the
// ledger's excess over the total, every pending withdrawal's rewards among it (`supplyStocks.ts`).
// Rule 10 throughout:
//   · readings taken a moment apart can disagree — Community never goes negative; the excess is
//     stated as `mismatch`;
//   · a wallet whose read failed is LEFT OUT of its tank's sum and counted in `unread`, so that tank
//     is a floor ("at least") and the card says how many wallets it could not read — and a tank NONE
//     of whose wallets was read is not read at all (`read` counts them; `tankReadings` says null);
//   · the stake is sampled apart and stored (`app/api/supply/stakeSample.ts`), hours older than the balances:
//     `stakeAt` is when the oldest stake reading the staked tanks sum was made;
//   · Locked's two kinds are null (unknown, never 0) unless every wallet of that kind was read;
//   · when DAGScan's labels cannot be read (`labelsOk` false) no label is trusted: exchanges, the
//     bridge and Team Foundation fold back into Community, and the reader leaves their tanks off the
//     stage. The team's protocol-named tanks and the Metagraphs tank still stand.
import type { HolderGroup, LiquidTank } from "./supplyFacts";
import type { MonthRead } from "./supplyMonth";
import { LIQUID_TANKS, LOCKED_ADDRESSES, STRANDED_STARDUST, TEAM_WALLETS } from "./supplyFacts";
import { lockedHoldings, stockPlanes, type StakedRewards, type SupplyStocks } from "./supplyStocks";

/**
 * DAGScan's labels, one table (the spec's "one table with a test"). The strings are DAGScan's own,
 * read from `https://api.dagscan.io/wallets?q=<term>` on 2026-12-02:
 *   exchanges  "Kucoin Exchange" ×6, "Gate Exchange", "MEXC Exchange", "BitForex Exchange",
 *              "Uphold Exchange" (10 wallets; no CoinEx label exists today)
 *   bridge     "Bridge Cold Wallet", "Bridge Hot Wallet" ×2
 *   foundation "Team Foundation" ×7 (`DAG1ZieM…` holds all but 7.7 $DAG of it)
 *   treasury   "Data Pool Distribution" (~390K $DAG on 2026-12-09) and "Softnode Reward Distribution"
 *              (4 $DAG): the reward pools' payout wallets, beside the protocol-named pools the Treasury
 *              container already holds (user, 2026-12-09, the data verification: "Treasury container",
 *              "Put the Softnode wallet with the pools too")
 * Other labels the searches return — "Treasury" and "Stardust Collective" (the protocol's own team
 * wallets, placed by rule 2 before any label), "Lattice Treasury" (an ecosystem project's wallet:
 * Community, by the spec's ruling) — match no row.
 */
export const LABEL_GROUPS: readonly { match: RegExp; group: "exchanges" | "bridge" | "foundation" | "treasury" }[] = [
  { match: /\bexchange$/i, group: "exchanges" },
  { match: /^bridge\b/i, group: "bridge" },
  { match: /^team foundation$/i, group: "foundation" },
  { match: /^(data pool|softnode reward) distribution$/i, group: "treasury" },
];

/** A listed metagraph's wallet, from its newest snapshot record on the block explorer. */
export type MetagraphWallet = { netId: string; role: "owner" | "staking"; address: string };

const LOCKED: ReadonlySet<string> = new Set(LOCKED_ADDRESSES);
const TEAM_TANK: ReadonlyMap<string, LiquidTank> = new Map(TEAM_WALLETS.map((w) => [w.address, w.tank]));
const NO_META: ReadonlyMap<string, MetagraphWallet> = new Map();

/** The group and liquid tank a wallet counts in, by the spec's precedence; null for the locked set. */
export function groupOf(
  address: string,
  label: string | null,
  metaWallets: ReadonlyMap<string, MetagraphWallet> = NO_META,
): { group: HolderGroup; tank: LiquidTank } | null {
  if (LOCKED.has(address)) return null;
  const team = TEAM_TANK.get(address);
  if (team) return { group: "team", tank: team };
  if (metaWallets.has(address)) return { group: "metagraphs", tank: "metagraphs" };
  const row = label ? LABEL_GROUPS.find((g) => g.match.test(label)) : undefined;
  // Team Foundation, the Bridge and a labelled Treasury wallet are Team's containers (the bridge by
  // the user's statement, 2026-12-05: "The bridge is also owned by the team").
  if (row?.group === "foundation" || row?.group === "bridge" || row?.group === "treasury") return { group: "team", tank: row.group };
  if (row) return { group: row.group, tank: row.group };
  return { group: "community", tank: "community" };
}

/** One wallet as read: its label (DAGScan's, or null), its metagraph role (or null), its liquid
 *  balance and its stake, in $DAG. A null amount was NOT read (the read failed, or — for the stake —
 *  was never asked: a locked or Community wallet's stake is no tank's). */
export type WalletReading = {
  address: string;
  label: string | null;
  meta: MetagraphWallet | null;
  liquid: number | null;
  staked: number | null;
  accrued: number | null;
  unbonding: number | null;
  /** When the stake was read (ms epoch) — it is cached hours longer than the balance; null or
   *  absent when unknown. */
  stakeAt?: number | null;
};

const zeros = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/** DAGScan's count of the addresses holding $DAG (`count`, frozen ones left out) and of the frozen
 *  holders it leaves out (`frozen`) — read with the labels (`app/api/supply/labels.ts`). */
export type HolderCount = { count: number; frozen: number };

/** The stocks cut into the plant's tanks. Amounts in $DAG. */
export type HolderPartition = {
  liquid: Record<LiquidTank, number>;
  staked: Record<LiquidTank, number>;
  /** Locked's two kinds: the address no key can sign for, and the six the protocol freezes. Null
   *  when a wallet of that kind was not read. */
  locked: { noKey: number | null; frozen: number | null };
  labelsOk: boolean;
  /** How far the named liquid tanks exceed circulated supply (readings a moment apart), else null. */
  mismatch: number | null;
  /** How far the named staked tanks exceed the staked plane, else null (the mirror of `mismatch`) —
   *  never against a FLOOR plane (the locked set unread, `StockPlanes.stakedFloor`), which cannot be
   *  exceeded. */
  stakedMismatch: number | null;
  wallets: WalletReading[];
  /** Wallets DAGScan labels that no group claims: Community's "labelled, not grouped". */
  ungrouped: { address: string; label: string }[];
  /** Wallets with a failed read, per tank (a tank with any is a floor) and in all. */
  unread: { liquid: Record<LiquidTank, number>; staked: Record<LiquidTank, number>; wallets: number };
  /** Wallets READ per tank: a tank with wallets none of which was read is not read at all. */
  read: { liquid: Record<LiquidTank, number>; staked: Record<LiquidTank, number> };
  /** When the oldest stake reading the staked tanks sum was made (ms epoch); null when none was. */
  stakeAt: number | null;
  /** The same, per staked tank: the oldest stake reading that tank sums. */
  stakeAtOf: Record<LiquidTank, number | null>;
  /** When the wallets' balances were read (ms epoch); null when not stated. A partition served from
   *  an earlier pass says so by this. */
  holdersAt: number | null;
  /** Every listed metagraph's wallets by role, as its newest record names them (one address may
   *  hold both roles; it is one wallet in `wallets`). */
  metagraphs: MetagraphWallet[];
  /** Listed networks whose record could not be read: their wallets are unknown, so Metagraphs is a
   *  floor. */
  unreadNets: string[];
  /** Some read did not land: a tank, or Locked, is a floor or unknown. */
  partial: boolean;
  /** DAGScan's holder count, read with the labels; null when unread, absent from a body served
   *  before it was carried (read as null). */
  holderCount?: HolderCount | null;
};

/** What the supply feed answers: the stocks, and the holder groups cut from them (null while the
 *  holder reads have not landed or failed wholesale — the plant then stands as `READ_TANKS`). */
/** `month`: the last 30 days — epochs and fees — the inflation and the Inflation card read
 *  (`supplyMonth.MonthRead`), absent until the route has served one. */
export type SupplyReading = { stocks: SupplyStocks; holders: HolderPartition | null; month?: MonthRead; staking?: StakedRewards };

/** What the reads add beside the wallets: every metagraph wallet by role, and the networks whose
 *  record could not be read. */
export type MetagraphReads = { metagraphs?: readonly MetagraphWallet[]; unreadNets?: readonly string[]; at?: number | null; holderCount?: HolderCount | null };

/** Cut the stocks into the tanks, every $DAG once (see the header for the rules). */
export function partitionHolders(stocks: SupplyStocks, wallets: readonly WalletReading[], labelsOk: boolean, reads: MetagraphReads = {}): HolderPartition {
  const metas = new Map<string, MetagraphWallet>();
  for (const w of wallets) if (w.meta) metas.set(w.address, w.meta);
  const liquid = zeros(LIQUID_TANKS);
  const staked = zeros(LIQUID_TANKS);
  const unread = { liquid: zeros(LIQUID_TANKS), staked: zeros(LIQUID_TANKS), wallets: 0 };
  const read = { liquid: zeros(LIQUID_TANKS), staked: zeros(LIQUID_TANKS) };
  let stakeAt: number | null = null;
  const stakeAtOf = Object.fromEntries(LIQUID_TANKS.map((t) => [t, null])) as Record<LiquidTank, number | null>;
  const ungrouped: { address: string; label: string }[] = [];
  let noKey: number | null = null;
  let frozen: number | null = 0;
  let frozenSeen = 0;

  for (const w of wallets) {
    const label = labelsOk ? w.label : null;
    const at = groupOf(w.address, label, metas);
    if (!at) {
      // The locked set: Locked's two kinds, never a group's.
      if (w.address === STRANDED_STARDUST) noKey = w.liquid;
      else {
        frozenSeen++;
        frozen = frozen == null || w.liquid == null ? null : frozen + w.liquid;
      }
      if (w.liquid == null) unread.wallets++;
      continue;
    }
    if (at.group === "community") {
      if (label) ungrouped.push({ address: w.address, label });
      continue; // counted by the remainder
    }
    let missed = false;
    if (w.liquid == null) { unread.liquid[at.tank]++; missed = true; } else { liquid[at.tank] += w.liquid; read.liquid[at.tank]++; }
    if (w.staked == null || w.accrued == null || w.unbonding == null) { unread.staked[at.tank]++; missed = true; }
    else {
      staked[at.tank] += w.staked + w.accrued + w.unbonding;
      read.staked[at.tank]++;
      if (w.stakeAt != null) {
        stakeAt = stakeAt == null ? w.stakeAt : Math.min(stakeAt, w.stakeAt);
        const g = stakeAtOf[at.tank];
        stakeAtOf[at.tank] = g == null ? w.stakeAt : Math.min(g, w.stakeAt);
      }
    }
    if (missed) unread.wallets++;
  }
  // A frozen wallet missing from the list is as unread as one whose read failed.
  if (frozenSeen < LOCKED_ADDRESSES.length - 1) frozen = null;

  let named = 0;
  for (const t of LIQUID_TANKS) if (t !== "community") named += liquid[t];
  liquid.community = Math.max(0, stocks.circulated - named);
  let namedStake = 0;
  for (const t of LIQUID_TANKS) if (t !== "community") namedStake += staked[t];
  const planes = stockPlanes(stocks, lockedHoldings({ noKey, frozen }));
  const plane = planes.staked;
  staked.community = Math.max(0, plane - namedStake);
  // A FLOOR plane (the locked set unread: the total's part alone) cannot be exceeded — the excess it
  // could not cut may hold the rest — so named stake above it is no disagreement, and the remainder's
  // clamp alone says what is known (`tankReadings` states that remainder as unread then).
  const stakedMismatch = !planes.stakedFloor && namedStake > plane ? namedStake - plane : null;

  return {
    liquid,
    staked,
    locked: { noKey, frozen },
    labelsOk,
    mismatch: named > stocks.circulated ? named - stocks.circulated : null,
    stakedMismatch,
    wallets: [...wallets],
    ungrouped,
    unread,
    read,
    stakeAt,
    stakeAtOf,
    holdersAt: reads.at ?? null,
    metagraphs: reads.metagraphs ? [...reads.metagraphs] : [...metas.values()],
    unreadNets: [...(reads.unreadNets ?? [])],
    partial: unread.wallets > 0 || noKey == null || frozen == null || (reads.unreadNets?.length ?? 0) > 0,
    holderCount: reads.holderCount ?? null,
  };
}

/** THE GROUP ANY ADDRESS COUNTS IN, by the partition's own reads (2026-12-09): a wallet the partition
 *  read is placed with its label (trusted only while the labels were read) and its metagraph role, an
 *  address it did not read by the protocol's lists alone — the label searches found every labelled
 *  wallet, so an address outside them is a team wallet or Community. Null for the locked set. The one
 *  rule `partitionHolders` places by, for an address seen elsewhere (an unbonding queue's source). */
export function addressGroupOf(h: Pick<HolderPartition, "wallets" | "labelsOk">): (address: string) => HolderGroup | null {
  const metas = new Map<string, MetagraphWallet>();
  const labels = new Map<string, string | null>();
  for (const w of h.wallets) {
    if (w.meta) metas.set(w.address, w.meta);
    labels.set(w.address, h.labelsOk ? w.label : null);
  }
  return (address) => groupOf(address, labels.get(address) ?? null, metas)?.group ?? null;
}

/** The entries of a queue (anything with a `source` wallet) whose source counts in `group`
 *  (`addressGroupOf`): a group's own unbonding withdrawals, the locked set's in none. */
export function queueOfGroup<T extends { source: string }>(h: Pick<HolderPartition, "wallets" | "labelsOk">, queue: readonly T[], group: HolderGroup): T[] {
  const of = addressGroupOf(h);
  return queue.filter((u) => of(u.source) === group);
}

/** Does this wallet hold any $DAG — liquid or staked? Null when a part that would decide it was not read. */
function holds(w: WalletReading): boolean | null {
  if (w.liquid == null) return null;
  if (w.liquid > 0) return true;
  const stake = [w.staked, w.accrued, w.unbonding];
  if (stake.some((v) => v != null && v > 0)) return true;
  return stake.some((v) => v == null) ? null : false;
}

/** COMMUNITY'S ADDRESSES (user, 2026-12-07: "can we show the number of addresses perhaps?"): DAGScan's
 *  holder count less every address it counts that a group or Locked holds — a group's wallet that
 *  holds $DAG (a LABELLED one always: DAGScan's own search returned it as a holder), and the locked
 *  wallets holding $DAG — by balance, their stake is never read — past the frozen ones DAGScan
 *  already leaves out (on 2026-12-07 five locked wallets held, and DAGScan left out five). A wallet whose holding was
 *  not read, and that no label vouches for, could be either: the count is then `atMost`. Null without
 *  the count, or with the labels unavailable (Community is then not cut from the named groups). */
export function communityAddresses(h: HolderPartition): { count: number; atMost: boolean } | null {
  const hc = h.holderCount;
  if (!hc || !h.labelsOk) return null;
  const metas = new Map<string, MetagraphWallet>();
  for (const w of h.wallets) if (w.meta) metas.set(w.address, w.meta);
  let named = 0, locked = 0, atMost = false;
  for (const w of h.wallets) {
    const at = groupOf(w.address, w.label, metas);
    if (!at) {
      // A locked wallet's stake is never read (it is no tank's): its balance decides.
      if (w.liquid == null) atMost = true;
      else if (w.liquid > 0) locked++;
      continue;
    }
    const has = holds(w);
    if (at.group === "community") continue;
    if (has === true || (has == null && w.label)) named++;
    else if (has == null) atMost = true;
  }
  return { count: Math.max(0, hc.count - named - Math.max(0, locked - hc.frozen)), atMost };
}

const isObj = (v: unknown): v is Record<string, unknown> => v != null && typeof v === "object";
const numbersAt = (v: unknown, keys: readonly string[]): boolean =>
  isObj(v) && keys.every((k) => typeof v[k] === "number" && Number.isFinite(v[k]));
const numberOrNull = (v: unknown): boolean => v === null || (typeof v === "number" && Number.isFinite(v));

/** Is this a partition every reader can use — everything `tankReadings`, the scene and the cards
 *  dereference? A body that is not is read as no partition (`holders: null`), never half-used. */
export function isHolderPartition(v: unknown): v is HolderPartition {
  if (!isObj(v)) return false;
  const { unread, read, locked } = v;
  return numbersAt(v.liquid, LIQUID_TANKS) && numbersAt(v.staked, LIQUID_TANKS)
    && isObj(unread) && numbersAt(unread.liquid, LIQUID_TANKS) && numbersAt(unread.staked, LIQUID_TANKS) && typeof unread.wallets === "number"
    && isObj(read) && numbersAt(read.liquid, LIQUID_TANKS) && numbersAt(read.staked, LIQUID_TANKS)
    && isObj(locked) && numberOrNull(locked.noKey) && numberOrNull(locked.frozen)
    && typeof v.labelsOk === "boolean" && typeof v.partial === "boolean"
    && numberOrNull(v.mismatch) && numberOrNull(v.stakedMismatch) && numberOrNull(v.stakeAt) && numberOrNull(v.holdersAt)
    && isObj(v.stakeAtOf) && LIQUID_TANKS.every((g) => numberOrNull((v.stakeAtOf as Record<string, unknown>)[g]))
    && Array.isArray(v.wallets) && Array.isArray(v.ungrouped) && Array.isArray(v.metagraphs) && Array.isArray(v.unreadNets);
}

/** The partition's wallets cut again against fresher stocks — how a reading of the wallets that is
 *  older than the stocks is kept (the remainders follow the stocks; the named tanks keep their read). */
export function repartition(stocks: SupplyStocks, h: HolderPartition): HolderPartition {
  return partitionHolders(stocks, h.wallets, h.labelsOk, { metagraphs: h.metagraphs, unreadNets: h.unreadNets, at: h.holdersAt, holderCount: h.holderCount ?? null });
}

/** An exchange as DAGScan names it, less the word "Exchange" ("Kucoin Exchange" → "Kucoin"). */
export function exchangeName(label: string): string {
  return label.replace(/\s+exchange$/i, "").trim() || label;
}

/** The share of a metagraph's snapshot fee its staking balance takes off: the fee rule charges
 *  `1 ÷ (1 + balance × 2e-7)` of the base fee, so the discount is one minus that (0..1). */
export function feeDiscount(stakingBalance: number): number {
  return 1 - 1 / (1 + Math.max(0, stakingBalance) * 2e-7);
}
