import { TEAM_WALLETS, type HolderGroup } from "@/src/data/supplyFacts";
import type { MetagraphWallet } from "@/src/data/holderGroups";
import { feesByLine, payerOf, transferSource } from "@/src/data/supplyEvents";
import { classifyTransfers, type PlaceOf } from "@/src/data/supplyTransfers";
import type { SnapshotExact } from "@/src/data/types";
import { payoutsBetween, withdrawalAmount, type Unbonding } from "@/src/data/unbonding";
import { UNLISTED_FEE_LINE } from "@/src/engine/domain/plantLayout";
import { plantRowName } from "@/src/data/plantNames";

// THE SUPPLY VIEW'S RAW RECORDS (2026-12-03, Task 20): the live window's supply events as ROWS, one per
// reward, fee payment, cross-bracket transfer and staking event, newest global first. Pure; amounts in
// $DAG. The rule is the plant's own, so the table and the scene can never disagree:
//  - REWARDS: a TimeTrigger global's mint, one row per recipient (the protocol and Stardust wallets,
//    each validator's reward address) from "mint", and ONE row for the delegators' share (carried
//    by the snapshot as one sum, so it has no address: it accrues in stake). A read cached before the
//    validators were listed (`validatorRewards` absent) says its validators as one row, never invents
//    recipients.
//  - FEES: one row per network that paid a snapshot fee in the global (`feesByLine`, the plant's own
//    split of listed and unlisted), and one for the global's transfer fees, each into "burn".
//  - TRANSFERS: a $DAG transfer that CROSSES brackets, or enters a locked wallet (`classifyTransfers`'
//    own rule — a within-bracket transfer moves no bracket's total and is no row). With no placement
//    (labels unavailable, holders not read) nothing can be classified: NO transfer rows, and the
//    caller says why.
//  - STAKING: each lock, node collateral lock, delegation (amount = what it delegates), withdrawal
//    (its amount is the unbonding queue's, null when it names none: "amount not known"), and each
//    PAYOUT, detected between consecutive read globals' epochs when the queue is read.
// A tick whose exact read has not landed lists no record and is reported in `unread`.

export type RecordKind = "reward" | "fee" | "transfer" | "lock" | "collateral" | "delegation" | "withdrawal" | "payout";
export type RecordFromGroup = HolderGroup | "mint" | "unbonding" | null;
export type RecordToGroup = HolderGroup | "burn" | "locked" | "staked" | null;

export type SupplyRecord = {
  ordinal: number;
  kind: RecordKind;
  from: string | null;
  to: string | null;
  fromGroup: RecordFromGroup;
  toGroup: RecordToGroup;
  /** $DAG; null when the amount is not known (a withdrawal the queue does not name). */
  amount: number | null;
  /** The words for an end with no address (a network's name, "Transfer fees", the delegators' share). */
  note?: string;
};

export type SupplyRecordsCtx = {
  feeNets: readonly string[];
  /** Every listed network's wallets (the owner pays its snapshot fee); absent before the holders land. */
  metaWallets?: readonly MetagraphWallet[];
  /** Null when transfers cannot be classified: no transfer row is then listed. */
  placeOf: PlaceOf | null;
  /** The unbonding queue; null while not read (a withdrawal's amount is then unknown, no payout is said). */
  queue: readonly Unbonding[] | null;
  netName: (netId: string) => string;
};

export type SupplyRecords = {
  /** Newest global first; within a global: rewards, fees, transfers, staking. */
  records: SupplyRecord[];
  /** Ticks whose exact read has not landed, newest first. */
  unread: number[];
};

const TEAM_BY_ADDRESS: ReadonlyMap<string, string> = new Map(TEAM_WALLETS.map((w) => [w.address, w.name]));
const PROTOCOL = TEAM_WALLETS.find((w) => w.name === "Protocol wallet")!.address;
const STARDUST = TEAM_WALLETS.find((w) => w.name === "Stardust primary")!.address;
export const DELEGATORS_NOTE = "delegators' rewards, accrued in stake";

const positive = (v: number) => Number.isFinite(v) && v > 0;

export function supplyRecords(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
  ctx: SupplyRecordsCtx,
): SupplyRecords {
  const ordinals = [...new Set(ticks.map((t) => t.ordinal))].sort((a, b) => b - a);
  const groupOf = (address: string): HolderGroup | null => {
    if (TEAM_BY_ADDRESS.has(address)) return "team";
    return ctx.placeOf ? (ctx.placeOf(address)?.group ?? "community") : null;
  };
  const payouts = payoutRows(ordinals, exact, ctx.queue, groupOf);
  const records: SupplyRecord[] = [];
  const unread: number[] = [];
  for (const ordinal of ordinals) {
    const e = exact[ordinal];
    if (!e) {
      unread.push(ordinal);
      continue;
    }
    const row = (r: Omit<SupplyRecord, "ordinal">) => records.push({ ordinal, ...r });
    rewardRows(e, groupOf, row);
    feeRows(ordinal, e, ctx, groupOf, row);
    transferRows(e, ctx.placeOf, groupOf, row);
    stakingRows(ordinal, e, ctx.queue, groupOf, row);
    for (const p of payouts.get(ordinal) ?? []) row(p);
  }
  return { records, unread };
}

type Push = (r: Omit<SupplyRecord, "ordinal">) => void;

function rewardRows(e: SnapshotExact, groupOf: (a: string) => HolderGroup | null, push: Push) {
  const mint = e.mint;
  if (!mint) return;
  const to = (address: string, amount: number) =>
    push({ kind: "reward", from: null, to: address, fromGroup: "mint", toGroup: groupOf(address), amount });
  if (positive(mint.byClass.protocol)) to(PROTOCOL, mint.byClass.protocol);
  if (positive(mint.byClass.stardust)) to(STARDUST, mint.byClass.stardust);
  if (mint.validatorRewards) {
    for (const r of mint.validatorRewards) if (positive(r.amount)) to(r.address, r.amount);
  } else if (positive(mint.byClass.validators)) {
    push({ kind: "reward", from: null, to: null, fromGroup: "mint", toGroup: null, amount: mint.byClass.validators, note: "validators' rewards" });
  }
  if (positive(mint.byClass.delegators)) {
    push({ kind: "reward", from: null, to: null, fromGroup: "mint", toGroup: "staked", amount: mint.byClass.delegators, note: DELEGATORS_NOTE });
  }
}

function feeRows(
  ordinal: number,
  e: SnapshotExact,
  ctx: SupplyRecordsCtx,
  groupOf: (a: string) => HolderGroup | null,
  push: Push,
) {
  for (const [pipe, amount] of feesByLine([{ ordinal }], { [ordinal]: e }, { feeNets: ctx.feeNets })) {
    if (pipe === "fee.transfers") {
      // The plant's own rule (`transferSource`): a group only when every fee-paying sender shares one,
      // and none at all without a placement (no sender can be placed).
      const src = ctx.placeOf ? transferSource(e, { feeNets: ctx.feeNets, groupOf: (a) => groupOf(a) ?? "community" }) : {};
      push({ kind: "fee", from: null, to: null, fromGroup: src.fromGroup ?? null, toGroup: "burn", amount, note: "Transfer fees" });
    } else if (pipe === UNLISTED_FEE_LINE) {
      push({ kind: "fee", from: null, to: null, fromGroup: ctx.metaWallets ? "community" : null, toGroup: "burn", amount, note: plantRowName(pipe, ctx.netName) });
    } else {
      const net = pipe.slice(4);
      const payer = payerOf(net, ctx.metaWallets) ?? null;
      // An owner wallet is a Metagraphs wallet BY CONSTRUCTION (`holderGroups.groupOf` places every
      // metagraph wallet there), so it is true even with no placement; no payer known is Community's.
      const fromGroup = payer ? "metagraphs" : ctx.metaWallets ? "community" : null;
      push({ kind: "fee", from: payer, to: null, fromGroup, toGroup: "burn", amount, note: ctx.netName(net) });
    }
  }
}

function transferRows(e: SnapshotExact, placeOf: PlaceOf | null, groupOf: (a: string) => HolderGroup | null, push: Push) {
  if (!placeOf) return;
  for (const b of e.blocks ?? []) {
    for (const t of b.transfers ?? []) {
      const c = classifyTransfers([{ transfers: [t] }], placeOf);
      if (c.crossings.length) push({ kind: "transfer", from: t.from, to: t.to, fromGroup: groupOf(t.from), toGroup: groupOf(t.to), amount: t.amount });
      else if (c.toLocked.length) push({ kind: "transfer", from: t.from, to: t.to, fromGroup: groupOf(t.from), toGroup: "locked", amount: t.amount });
    }
  }
}

function stakingRows(
  ordinal: number,
  e: SnapshotExact,
  queue: readonly Unbonding[] | null,
  groupOf: (a: string) => HolderGroup | null,
  push: Push,
) {
  const s = e.staking;
  if (!s) return;
  for (const l of s.locks) push({ kind: "lock", from: l.source, to: null, fromGroup: groupOf(l.source), toGroup: "staked", amount: l.amount });
  for (const l of s.collateral.locks) push({ kind: "collateral", from: l.source, to: null, fromGroup: groupOf(l.source), toGroup: "staked", amount: l.amount, note: "node collateral" });
  // A delegation moves no $DAG: it points an existing lock at a node, so its amount is what it delegates.
  for (const d of s.delegations) push({ kind: "delegation", from: d.source, to: d.node, fromGroup: groupOf(d.source), toGroup: null, amount: d.amount });
  for (const w of s.withdrawals) {
    const hit = queue ? withdrawalAmount(w, queue, ordinal) : null;
    push({ kind: "withdrawal", from: w.source, to: null, fromGroup: groupOf(w.source), toGroup: null, amount: hit ? hit.principal : null, note: "unbonding" });
  }
  for (const w of s.collateral.withdrawals) push({ kind: "withdrawal", from: w.source, to: null, fromGroup: groupOf(w.source), toGroup: null, amount: w.amount, note: "node collateral" });
}

/** The payouts the epoch step INTO each read global released: queue entries whose end epoch falls in
 *  (the previous read global's epoch, this one's]. Only with the queue read, and only between globals
 *  that state their epoch (a gap of unread globals puts the payout on the next read one). */
function payoutRows(
  ordinals: readonly number[],
  exact: Readonly<Record<number, SnapshotExact>>,
  queue: readonly Unbonding[] | null,
  groupOf: (a: string) => HolderGroup | null,
): Map<number, Omit<SupplyRecord, "ordinal">[]> {
  const out = new Map<number, Omit<SupplyRecord, "ordinal">[]>();
  if (!queue) return out;
  let prev: number | null = null;
  for (const ordinal of [...ordinals].reverse()) {
    const epoch = exact[ordinal]?.epoch;
    if (epoch == null || !Number.isFinite(epoch)) continue;
    if (prev != null && epoch > prev) {
      const rows = payoutsBetween(queue, prev, epoch)
        .map((u) => ({ kind: "payout" as const, from: null, to: u.source, fromGroup: "unbonding" as const, toGroup: groupOf(u.source), amount: u.principal + u.rewards, note: "unbonding queue" }))
        .filter((r) => positive(r.amount));
      if (rows.length) out.set(ordinal, rows);
    }
    prev = Math.max(prev ?? epoch, epoch);
  }
  return out;
}

/** What names one end of a record, in the order the row's KIND decides. */
export type PartyCtx = {
  metaWallets?: readonly MetagraphWallet[];
  netName: (netId: string) => string;
  /** A validator's (or a node id's) registered alias. */
  alias: (address: string) => string | null;
  /** DAGScan's label for an exchange, bridge or foundation wallet. */
  label: (address: string) => string | null;
};

/** THE ONE PLACE A ROW'S PARTY IS NAMED (null: the caller shows the short address). The kind decides,
 *  never lookup order: a fee's payer is "<Network> owner wallet" whatever else the address is (an
 *  owner wallet may also be a validator's); a reward's recipient is the protocol or Stardust wallet,
 *  else its validator's alias; a transfer's or staking event's party is its team wallet name, DAGScan's
 *  label, the network's owner or staking wallet, else an alias. */
export function recordPartyLabel(r: SupplyRecord, side: "from" | "to", ctx: PartyCtx): string | null {
  const address = side === "from" ? r.from : r.to;
  if (!address) return null;
  if (r.kind === "fee") return r.note ? `${r.note} owner wallet` : null;
  const team = TEAM_BY_ADDRESS.get(address);
  if (team) return team;
  if (r.kind === "reward") return ctx.alias(address);
  const roles = (ctx.metaWallets ?? []).filter((w) => w.address === address);
  if (roles.length) return [...new Set(roles.map((w) => `${ctx.netName(w.netId)} ${w.role} wallet`))].join(" and ");
  return ctx.label(address) ?? ctx.alias(address);
}
