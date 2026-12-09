import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeRewards } from "@/app/api/snapshot/decodeRewards";
import { decodeStaking } from "@/app/api/snapshot/decodeStaking";
import type { MetagraphWallet } from "./holderGroups";
import { DELEGATORS_NOTE, recordPartyLabel, supplyRecords, type SupplyRecordsCtx } from "./supplyRecords";
import type { PlaceOf } from "./supplyTransfers";
import type { SnapshotExact } from "./types";
import { WITHDRAWAL_TIME_LIMIT, type Unbonding } from "./unbonding";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../app/api/snapshot/fixtures/${name}.json`, import.meta.url), "utf8")).value;
const base = (ordinal: number, o: Partial<SnapshotExact> = {}) => ({ ordinal, totalFee: 0, perMeta: {}, ...o }) as unknown as SnapshotExact;

// The REAL TimeTrigger global (37 reward transactions: protocol, Stardust and 35 validators) and the
// REAL staking globals: 7465851 locks 17,805 $DAG from DAG8natv…, 7465860 delegates it, 7457171 starts
// DAG0bNEy…'s withdrawal.
const MINT_GLOBAL = fixture("timetrigger-global");
/** The signers of the global before it: the validators its mint rewards. */
const MINT_SIGNERS: string[] = JSON.parse(readFileSync(new URL("../../app/api/snapshot/fixtures/timetrigger-global.json", import.meta.url), "utf8")).facilitators;
const mintExact = base(MINT_GLOBAL.ordinal, { ...decodeRewards(MINT_GLOBAL, MINT_SIGNERS), epoch: MINT_GLOBAL.epochProgress });
const stakingExact = (n: string) => {
  const v = fixture(`staking-${n}-global`);
  return base(v.ordinal, { epoch: v.epochProgress, ...decodeStaking(v) });
};
const STAKER = "DAG8natv4F8eFmpbXGavfrQTsgDoon5zetYWxmCt";
const WITHDRAWER = "DAG0bNEyf2gYocbbnL4h1rytaXnPkZy9DS5c6mvS";
const TEAM = "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX";
const EXCHANGE = "DAGexchangeexchangeexchangeexchangeexcha";
const LOCKED = "DAG0qgcEbMk8vQL6VrnbhMreNeEFXk12v1BvERCb";
const OWNER_DOR = "DAGdorownerdorownerdorownerdorownerdorow";
const placeOf: PlaceOf = (a) => (a === TEAM ? { group: "team", tank: "treasury" } : a === EXCHANGE ? { group: "exchanges", tank: "exchanges" } : a === OWNER_DOR ? { group: "metagraphs", tank: "metagraphs" } : null);
const WALLETS: MetagraphWallet[] = [{ netId: "dor", role: "owner", address: OWNER_DOR }];
const CTX: SupplyRecordsCtx = { feeNets: ["dor", "ded"], metaWallets: WALLETS, placeOf, queue: [], netName: (id) => id.toUpperCase() };
const tick = (ordinal: number, ts = 0) => ({ ordinal, ts });
const records = (exact: Record<number, SnapshotExact>, ords: number[], ctx: SupplyRecordsCtx = CTX) =>
  supplyRecords(ords.map((o) => tick(o)), exact, ctx);
const ex = (e: SnapshotExact) => ({ [e.ordinal]: e });

describe("supplyRecords: rewards", () => {
  const { records: rows } = records(ex(mintExact), [mintExact.ordinal]);
  const rewards = rows.filter((r) => r.kind === "reward");
  it("lists one row per reward recipient plus the delegators' sum row (37 + 1 on the real mint)", () => {
    expect(rewards).toHaveLength(38);
    expect(rewards.filter((r) => r.to != null)).toHaveLength(37);
  });
  it("every reward comes from the mint; the protocol and Stardust wallets are Team's", () => {
    expect(rewards.every((r) => r.fromGroup === "mint" && r.from === null)).toBe(true);
    expect(rewards.find((r) => r.to === TEAM)).toMatchObject({ toGroup: "team" });
    expect(rewards.find((r) => r.to === "DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh")).toMatchObject({ toGroup: "team" });
  });
  it("the delegators' share is one row into stake, with no address", () => {
    const d = rewards.filter((r) => r.to === null);
    expect(d).toEqual([expect.objectContaining({ toGroup: "staked", note: DELEGATORS_NOTE, amount: mintExact.mint!.byClass.delegators })]);
  });
  it("the rows' amounts add up to the epoch's mint", () => {
    const sum = rewards.reduce((a, r) => a + (r.amount ?? 0), 0);
    expect(sum).toBeCloseTo(Object.values(mintExact.mint!.byClass).reduce((a, b) => a + b, 0), 6);
  });
  it("a read without the validators' list says them as one row, inventing no recipient", () => {
    const old = base(5, { mint: { ...mintExact.mint!, validatorRewards: undefined } });
    const r = records(ex(old), [5]).records.filter((x) => x.kind === "reward");
    expect(r).toHaveLength(4);
    expect(r.find((x) => x.note === "validators' rewards")?.amount).toBe(mintExact.mint!.byClass.validators);
  });
});

describe("supplyRecords: fees", () => {
  const fees = base(10, {
    perMeta: { dor: { count: 1, fee: 2e7, bytes: 0 }, DAGunlistedunlistedunlistedunlistedunli: { count: 1, fee: 3e7, bytes: 0 } },
    blocks: [{ hash: "h", fee: 0.25, transfers: [] }] as never,
  });
  const rows = records(ex(fees), [10]).records.filter((r) => r.kind === "fee");
  it("one row per network that paid, from its owner wallet when the holders have it, into the burn", () => {
    expect(rows.find((r) => r.note === "DOR")).toMatchObject({ from: OWNER_DOR, fromGroup: "metagraphs", toGroup: "burn", amount: 0.2 });
  });
  it("the unlisted networks are one row, and the transfer fees another", () => {
    expect(rows.find((r) => r.note === "Unlisted networks")).toMatchObject({ from: null, toGroup: "burn", amount: 0.3 });
    expect(rows.find((r) => r.note === "Transfer fees")).toMatchObject({ amount: 0.25, toGroup: "burn" });
    expect(rows).toHaveLength(3);
  });
  it("a network that paid nothing has no row; with no wallets read the payer is not guessed", () => {
    expect(rows.some((r) => r.note === "DED")).toBe(false);
    const noWallets = records(ex(fees), [10], { ...CTX, metaWallets: undefined }).records.filter((r) => r.kind === "fee");
    expect(noWallets.find((r) => r.note === "DOR")).toMatchObject({ from: null, fromGroup: null });
  });
});

describe("supplyRecords: transfers", () => {
  const xfer = (from: string, to: string, amount: number) => ({ from, to, amount, fee: 0 });
  const withTransfers = (ts: ReturnType<typeof xfer>[]) => base(20, { blocks: [{ hash: "h", fee: 0, transfers: ts }] as never });
  const e = withTransfers([xfer(TEAM, EXCHANGE, 5), xfer(EXCHANGE, EXCHANGE, 7), xfer(STAKER, "DAGother", 9), xfer(TEAM, LOCKED, 3)]);
  it("a cross-bracket transfer is a row; a within-bracket one is not; a transfer into a locked wallet is", () => {
    const rows = records(ex(e), [20]).records.filter((r) => r.kind === "transfer");
    expect(rows.map((r) => r.amount)).toEqual([5, 3]);
    expect(rows[0]).toMatchObject({ from: TEAM, to: EXCHANGE, fromGroup: "team", toGroup: "exchanges" });
    expect(rows[1]).toMatchObject({ toGroup: "locked" });
  });
  it("an unnamed wallet is Community's; a transfer between two unnamed wallets is within Community", () => {
    const r = records(ex(withTransfers([xfer("DAGa", EXCHANGE, 4), xfer("DAGa", "DAGb", 6)])), [20]).records.filter((x) => x.kind === "transfer");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ fromGroup: "community", toGroup: "exchanges" });
  });
  it("without a placement there are no transfer rows at all", () => {
    expect(records(ex(e), [20], { ...CTX, placeOf: null }).records.filter((r) => r.kind === "transfer")).toEqual([]);
  });
});

describe("supplyRecords: staking, from the real staking globals", () => {
  const lock = stakingExact("lock"), delegation = stakingExact("delegation"), withdrawal = stakingExact("withdrawal");
  const all = { ...ex(lock), ...ex(delegation), ...ex(withdrawal) };
  const rows = records(all, [lock.ordinal, delegation.ordinal, withdrawal.ordinal]).records;
  it("a lock is a row from its source into stake", () => {
    expect(rows.find((r) => r.kind === "lock")).toMatchObject({ ordinal: lock.ordinal, from: STAKER, toGroup: "staked", amount: 17805, fromGroup: "community" });
  });
  it("a delegation names its node and the amount it delegates", () => {
    expect(rows.find((r) => r.kind === "delegation")).toMatchObject({ from: STAKER, to: expect.stringMatching(/^c9c4e6d1/), amount: 17805 });
  });
  it("a withdrawal's amount is the queue's, and not known when the queue names none", () => {
    expect(rows.find((r) => r.kind === "withdrawal")).toMatchObject({ from: WITHDRAWER, amount: null });
    // The queue entry of the withdrawal 7457171 carries: released WITHDRAWAL_TIME_LIMIT epochs after its epoch.
    const queue: Unbonding[] = [{ source: WITHDRAWER, principal: 12_400, rewards: 300, endEpoch: withdrawal.epoch! + WITHDRAWAL_TIME_LIMIT }];
    const withQueue = records(all, [withdrawal.ordinal], { ...CTX, queue }).records.find((r) => r.kind === "withdrawal");
    expect(withQueue?.amount).toBe(12_400);
    expect(records(all, [withdrawal.ordinal], { ...CTX, queue: null }).records.find((r) => r.kind === "withdrawal")?.amount).toBeNull();
    // The same wallet's entry of another epoch is another withdrawal: not this one's amount.
    const other: Unbonding[] = [{ ...queue[0]!, endEpoch: queue[0]!.endEpoch + 1 }];
    expect(records(all, [withdrawal.ordinal], { ...CTX, queue: other }).records.find((r) => r.kind === "withdrawal")?.amount).toBeNull();
  });
  it("a node collateral lock is a row too", () => {
    const c = base(30, { staking: { locks: [], delegations: [], withdrawals: [], collateral: { locks: [{ source: STAKER, amount: 250000 }], withdrawals: [] } } });
    expect(records(ex(c), [30]).records).toEqual([expect.objectContaining({ kind: "collateral", amount: 250000, from: STAKER, toGroup: "staked" })]);
  });
  it("an unlock and an unstake's reward payout are rows from stake to their wallet, in the global that carries them", () => {
    const g = base(31, { payouts: [{ address: WITHDRAWER, amount: 50 }], staking: { locks: [], unlocks: [{ source: WITHDRAWER, amount: 1_000 }], delegations: [], withdrawals: [], collateral: { locks: [], withdrawals: [] } } });
    const rows = records(ex(g), [31], { ...CTX, queue: null }).records;
    expect(rows).toContainEqual(expect.objectContaining({ ordinal: 31, kind: "unlock", to: WITHDRAWER, amount: 1_000, fromGroup: "staked" }));
    expect(rows).toContainEqual(expect.objectContaining({ ordinal: 31, kind: "payout", to: WITHDRAWER, amount: 50, fromGroup: "staked" }));
  });
});

describe("supplyRecords: the window", () => {
  const a = base(1, { mint: { byClass: { protocol: 1, stardust: 0, validators: 0, delegators: 0 }, recipients: 0, delegators: 0, validatorRewards: [] } });
  const b = base(2, { mint: { byClass: { protocol: 2, stardust: 0, validators: 0, delegators: 0 }, recipients: 0, delegators: 0, validatorRewards: [] } });
  it("lists the newest global first and counts a repeated ordinal once", () => {
    const out = supplyRecords([tick(1), tick(2), tick(2), tick(1)], { 1: a, 2: b }, CTX);
    expect(out.records.map((r) => [r.ordinal, r.amount])).toEqual([[2, 2], [1, 1]]);
  });
  it("a tick whose read has not landed yields no record and is reported unread, newest first", () => {
    const out = supplyRecords([tick(1), tick(3), tick(2)], { 1: a }, CTX);
    expect(out.unread).toEqual([3, 2]);
    expect(out.records.map((r) => r.ordinal)).toEqual([1]);
  });
  it("within a global the order is rewards, fees, transfers, staking", () => {
    const e = base(9, {
      mint: { byClass: { protocol: 1, stardust: 0, validators: 0, delegators: 0 }, recipients: 0, delegators: 0, validatorRewards: [] },
      perMeta: { dor: { count: 1, fee: 1e7, bytes: 0 } },
      blocks: [{ hash: "h", fee: 0, transfers: [{ from: TEAM, to: EXCHANGE, amount: 1, fee: 0 }] }] as never,
      staking: { locks: [{ source: STAKER, amount: 2 }], delegations: [], withdrawals: [], collateral: { locks: [], withdrawals: [] } },
    });
    expect(records(ex(e), [9]).records.map((r) => r.kind)).toEqual(["reward", "fee", "transfer", "lock"]);
  });
});

describe("supplyRecords: transfer-fee source and party names", () => {
  const blk = (ts: { from: string; fee: number }[]) =>
    base(40, { blocks: [{ hash: "h", fee: 0.5, transfers: ts.map((t) => ({ to: "DAGz", amount: 1, ...t })) }] as never });
  const fromGroup = (e: SnapshotExact, ctx: SupplyRecordsCtx = CTX) =>
    records(ex(e), [40], ctx).records.find((r) => r.note === "Transfer fees")?.fromGroup;
  it("names a group only when every fee-paying sender shares one; none otherwise or without a placement", () => {
    expect(fromGroup(blk([{ from: TEAM, fee: 0.1 }, { from: TEAM, fee: 0.1 }]))).toBe("team");
    expect(fromGroup(blk([{ from: TEAM, fee: 0.1 }, { from: EXCHANGE, fee: 0.1 }]))).toBeNull();
    expect(fromGroup(blk([{ from: TEAM, fee: 0.1 }]), { ...CTX, placeOf: null })).toBeNull();
  });
  const party: Parameters<typeof recordPartyLabel>[2] = {
    metaWallets: [{ netId: "dor", role: "owner", address: OWNER_DOR }, { netId: "usdc", role: "staking", address: "DAGstk" }],
    netName: (id) => id.toUpperCase(),
    alias: (a) => (a === OWNER_DOR ? "DOR - Node 1" : null),
    label: (a) => (a === EXCHANGE ? "KuCoin" : null),
  };
  const rec = (o: object) => ({ ordinal: 1, kind: "transfer", from: null, to: null, fromGroup: null, toGroup: null, amount: 1, ...o }) as never;
  it("a fee payer is its network's owner wallet even when the address is also a validator's", () => {
    expect(recordPartyLabel(rec({ kind: "fee", from: OWNER_DOR, note: "DOR" }), "from", party)).toBe("DOR owner wallet");
  });
  it("a reward recipient: team wallet name, else alias, else the short address (null)", () => {
    expect(recordPartyLabel(rec({ kind: "reward", to: TEAM }), "to", party)).toBe("Protocol wallet");
    expect(recordPartyLabel(rec({ kind: "reward", to: OWNER_DOR }), "to", party)).toBe("DOR - Node 1");
    expect(recordPartyLabel(rec({ kind: "reward", to: "DAGx" }), "to", party)).toBeNull();
  });
  it("transfer and staking parties: team name, network role, exchange label, else alias or the short address", () => {
    expect(recordPartyLabel(rec({ from: OWNER_DOR }), "from", party)).toBe("DOR owner wallet");
    expect(recordPartyLabel(rec({ kind: "lock", from: "DAGstk" }), "from", party)).toBe("USDC staking wallet");
    expect(recordPartyLabel(rec({ to: EXCHANGE }), "to", party)).toBe("KuCoin");
    expect(recordPartyLabel(rec({ to: "DAGx" }), "to", party)).toBeNull();
  });
});
