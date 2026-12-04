import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { feesByLine, payerOf, payerlessNets, payoutEvents, payoutStep, supplyEvents, transferSource } from "./supplyEvents";
import type { Unbonding } from "./unbonding";
import { decodeStaking } from "@/app/api/snapshot/decodeStaking";
import type { SnapshotExact } from "./types";
import type { MetagraphWallet } from "./holderGroups";
import { METAGRAPHS } from "@/src/engine/config";

// A global's exact read, as much of it as the events read: per-network fees in DATUM (the wire's
// unit, `cachedExact.ts`), the total fee their sum, blocks' fees and the mint already in $DAG.
const ex = (o: { ordinal?: number; perMeta?: Record<string, number>; blocks?: number[]; mint?: Record<string, number> }): SnapshotExact => {
  const perMeta = Object.fromEntries(Object.entries(o.perMeta ?? {}).map(([id, fee]) => [id, { count: 1, fee, bytes: 0 }]));
  const totalFee = Object.values(o.perMeta ?? {}).reduce((a, b) => a + b, 0);
  return {
    ordinal: o.ordinal ?? 1,
    totalFee,
    perMeta,
    blocks: (o.blocks ?? []).map((fee) => ({ fee })),
    ...(o.mint ? { mint: { byClass: o.mint, recipients: 4, delegators: 10 } } : {}),
  } as unknown as SnapshotExact;
};

// Owner wallets for the listed networks the tests read fees from: with none, a line is Community's.
const OWNER_DOR = "DAGdorownerdorownerdorownerdorownerdorow", OWNER_DED = "DAGdedownerdedownerdedownerdedownerdedow";
const WALLETS: MetagraphWallet[] = [
  { netId: "dor", role: "owner", address: OWNER_DOR },
  { netId: "ded", role: "owner", address: OWNER_DED },
  { netId: "dor", role: "staking", address: "DAGdorstakingdorstakingdorstakingdorstak" },
];
const NETS = { feeNets: ["dor", "ded"], metaWallets: WALLETS };

const MINT = { protocol: 30, stardust: 25, validators: 13.5, delegators: 31.5 };
const EXACT_WITH_MINT = ex({ mint: MINT, perMeta: { dor: 2e7 }, blocks: [0.25] });
const amountOn = (evs: ReturnType<typeof supplyEvents>, pipe: string) => evs.find((e) => e.pipe === pipe)?.amount;

describe("supplyEvents", () => {
  it("a TimeTrigger global releases the four drops by class", () => {
    const ev = supplyEvents(EXACT_WITH_MINT, { feeNets: ["dor"], metaWallets: WALLETS });
    expect(ev.filter((e) => e.pipe.startsWith("drop.")).map((e) => e.pipe).sort())
      .toEqual(["drop.delegators", "drop.protocol", "drop.stardust", "drop.validators"]);
    expect(amountOn(ev, "drop.validators")).toBe(13.5);
    expect(ev.find((e) => e.pipe === "drop.stardust")!.part).toBe("drop.stardust");
  });
  it("the mint header carries the epoch's whole train", () => {
    const ev = supplyEvents(EXACT_WITH_MINT, { feeNets: ["dor"], metaWallets: WALLETS });
    expect(amountOn(ev, "mint.header")).toBeCloseTo(100, 10);
    expect(ev.find((e) => e.pipe === "mint.header")!.part).toBe("deck");
  });
  it("a global without a mint releases nothing on the mint's pipes", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 1e8 } }), { feeNets: ["dor"], metaWallets: WALLETS });
    expect(ev.some((e) => e.pipe === "mint.header" || e.pipe.startsWith("drop."))).toBe(false);
  });
  it("each metagraph's fee runs on its own line; transfer fees on fee.transfers", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 3e7, ded: 1e6 }, blocks: [0.5, 0.25] }), NETS);
    expect(amountOn(ev, "fee.dor")).toBeCloseTo(0.3, 10);
    expect(amountOn(ev, "fee.ded")).toBeCloseTo(0.01, 10);
    expect(amountOn(ev, "fee.transfers")).toBeCloseTo(0.75, 10);
    expect(ev.find((e) => e.pipe === "fee.dor")!.part).toBe("fee.dor");
  });
  it("a network with no fee line (unlisted) joins fee.unlisted", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 1e8, DAGx: 2e7, DAGy: 3e7 } }), { feeNets: ["dor"], metaWallets: WALLETS });
    expect(amountOn(ev, "fee.unlisted")).toBeCloseTo(0.5, 10);
    expect(ev.some((e) => e.pipe === "fee.DAGx")).toBe(false);
  });
  it("a retired chain's fees burn on its network's own line, never as unlisted", () => {
    const net = METAGRAPHS.find((m) => m.formerIds?.length)!;
    const former = net.formerIds![0]!;
    const ev = supplyEvents(ex({ perMeta: { [net.id]: 1e8, [former]: 5e7 } }), { feeNets: METAGRAPHS.map((m) => m.id), metaWallets: METAGRAPHS.map((m): MetagraphWallet => ({ netId: m.id, role: "owner", address: `DAG${m.id}` })) });
    expect(amountOn(ev, `fee.${net.id}`)).toBeCloseTo(1.5, 10);
    expect(ev.some((e) => e.pipe === "fee.unlisted")).toBe(false);
  });
  it("the burn header carries the global's whole burn: snapshot fees plus transfer fees", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 1e8, DAGx: 2e7 }, blocks: [0.5] }), { feeNets: ["dor"], metaWallets: WALLETS });
    expect(amountOn(ev, "burn.header")).toBeCloseTo(1.7, 10);
    expect(ev.at(-1)!.pipe).toBe("burn.header");
  });
  it("amounts are not floored, and a zero is no event", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 1, ded: 0 } }), NETS);
    expect(amountOn(ev, "fee.dor")).toBe(1e-8);
    expect(ev.map((e) => e.pipe)).toEqual(["fee.dor", "burn.header"]);
    expect(supplyEvents(ex({}), { feeNets: ["dor"], metaWallets: WALLETS })).toEqual([]);
  });
});

describe("feesByLine", () => {
  it("sums the window's burn per fee line, counting each tick once and skipping unread ones", () => {
    const exact = {
      1: ex({ ordinal: 1, perMeta: { dor: 1e8, DAGx: 1e7 }, blocks: [0.5] }),
      2: ex({ ordinal: 2, perMeta: { dor: 2e8 } }),
    };
    const lines = feesByLine([{ ordinal: 1 }, { ordinal: 2 }, { ordinal: 2 }, { ordinal: 3 }], exact, { feeNets: ["dor", "ded"] });
    expect(lines.get("fee.dor")).toBeCloseTo(3, 10);
    expect(lines.get("fee.unlisted")).toBeCloseTo(0.1, 10);
    expect(lines.get("fee.transfers")).toBeCloseTo(0.5, 10);
    expect(lines.has("fee.ded")).toBe(false);
  });
});

describe("who pays a fee line", () => {
  const block = (transfers: { from: string; fee: number }[]) =>
    ({ fee: transfers.reduce((a, t) => a + t.fee, 0), transfers: transfers.map((t) => ({ ...t, to: "x", amount: 1 })) });
  const withBlocks = (blocks: ReturnType<typeof block>[]): SnapshotExact => ({ ...ex({ perMeta: {} }), blocks } as unknown as SnapshotExact);

  it("a listed network's fee rises from the Metagraphs tank, paid by its owner wallet", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 3e7 } }), NETS).find((e) => e.pipe === "fee.dor")!;
    expect(ev.fromGroup).toBe("metagraphs");
    expect(ev.payer).toBe(OWNER_DOR);
  });
  it("a network with no owner wallet read rises from Community on its own variant, naming no payer", () => {
    const ev = supplyEvents(ex({ perMeta: { pacaswap: 3e7, DAGx: 1e7 } }), { feeNets: ["pacaswap"], metaWallets: WALLETS });
    const own = ev.find((e) => e.pipe === "fee.pacaswap.community")!;
    expect(own.part).toBe("fee.pacaswap");
    expect(own.fromGroup).toBe("community");
    expect(own.payer).toBeUndefined();
    expect(ev.some((e) => e.pipe === "fee.pacaswap")).toBe(false);
    const unlisted = ev.find((e) => e.pipe === "fee.unlisted")!;
    expect(unlisted.fromGroup).toBe("metagraphs");
    expect(unlisted.payer).toBeUndefined();
  });
  it("without a holders reading every listed line is the Community variant", () => {
    const ev = supplyEvents(ex({ perMeta: { dor: 3e7 } }), { feeNets: ["dor"] });
    expect(ev.find((e) => e.part === "fee.dor")!.pipe).toBe("fee.dor.community");
    expect(payerlessNets(["dor", "ded"], undefined)).toEqual(["dor", "ded"]);
  });
  it("payerOf reads the owner role only, and payerlessNets lists the networks without one", () => {
    expect(payerOf("dor", WALLETS)).toBe(OWNER_DOR);
    expect(payerOf("pacaswap", WALLETS)).toBeUndefined();
    expect(payerOf("dor", [{ netId: "dor", role: "staking", address: "DAGs" }])).toBeUndefined();
    expect(payerlessNets(["dor", "ded", "pacaswap"], WALLETS)).toEqual(["pacaswap"]);
  });
  it("transfer fees name a group only when every sender shares one", () => {
    const groupOf = (a: string) => (a === "A" || a === "B" ? "exchanges" : "community");
    const same = supplyEvents(withBlocks([block([{ from: "A", fee: 0.1 }]), block([{ from: "B", fee: 0.2 }])]), { feeNets: [], groupOf });
    expect(same.find((e) => e.pipe === "fee.transfers")!.fromGroup).toBe("exchanges");
    const mixed = supplyEvents(withBlocks([block([{ from: "A", fee: 0.1 }, { from: "C", fee: 0.1 }])]), { feeNets: [], groupOf });
    const t = mixed.find((e) => e.pipe === "fee.transfers")!;
    expect(t.fromGroup).toBeUndefined();
    expect(t.payer).toBeUndefined();
  });
  it("transfer fees name no group when no sender lookup exists yet", () => {
    const ev = supplyEvents(withBlocks([block([{ from: "A", fee: 0.1 }])]), { feeNets: [] });
    expect(ev.find((e) => e.pipe === "fee.transfers")!.fromGroup).toBeUndefined();
  });
});

describe("supplyEvents: the transfer bus", () => {
  const xfers = (rows: [string, string, number][]) =>
    ({ ordinal: 1, totalFee: 0, perMeta: {}, blocks: [{ fee: 0, transfers: rows.map(([from, to, amount]) => ({ from, to, amount, fee: 0 })) }] }) as unknown as SnapshotExact;
  const placeOf = (a: string) => (a === "T" ? { group: "team" as const, tank: "treasury" as const } : a === "S" ? { group: "team" as const, tank: "stardust" as const } : a === "K" ? { group: "exchanges" as const, tank: "exchanges" as const } : null);
  it("a crossing is one bus event between its two tanks; a move within is none", () => {
    const ev = supplyEvents(xfers([["T", "K", 10], ["T", "K", 5], ["T", "S", 99]]), { feeNets: [], placeOf });
    expect(ev.filter((e) => e.pipe === "bus")).toEqual([{ pipe: "bus", amount: 15, part: "bus", from: "treasury", to: "exchanges" }]);
  });
  it("without a placement no bus event is emitted", () => {
    const ev = supplyEvents(xfers([["T", "K", 10]]), { feeNets: [] });
    expect(ev.some((e) => e.pipe === "bus")).toBe(false);
  });
});

// THE STAKING VALVES, from the REAL staking globals (`app/api/snapshot/fixtures/staking-*-global.json`,
// decoded by the exact read's own decoder): 7465851 locks 17,805 $DAG from DAG8natv…, 7465860
// delegates that lock to node c9c4e6d1…, 7457171 starts DAG0bNEy…'s withdrawal.
describe("supplyEvents: the staking valves", () => {
  const fixture = (n: string) => JSON.parse(readFileSync(new URL(`../../app/api/snapshot/fixtures/staking-${n}-global.json`, import.meta.url), "utf8")).value;
  const exactOf = (n: string): SnapshotExact => {
    const v = fixture(n);
    return { ...ex({ ordinal: v.ordinal }), epoch: v.epochProgress, ...decodeStaking(v) } as SnapshotExact;
  };
  const EXACT_LOCK_FOUNDATION = exactOf("lock");
  const EXACT_DELEGATION = exactOf("delegation");
  const EXACT_WITHDRAWAL = exactOf("withdrawal");
  const STAKER = "DAG8natv4F8eFmpbXGavfrQTsgDoon5zetYWxmCt";
  const WITHDRAWER = "DAG0bNEyf2gYocbbnL4h1rytaXnPkZy9DS5c6mvS";
  // The staker placed as Team Foundation (a team wallet) for the test; every other address unknown.
  const placeOf = (a: string) => (a === STAKER ? { group: "team" as const, tank: "foundation" as const } : null);
  const CTX = { feeNets: [], placeOf };

  it("a team wallet's lock runs down the team's lock valve", () => {
    expect(supplyEvents(EXACT_LOCK_FOUNDATION, CTX)).toContainEqual(expect.objectContaining({ pipe: "lock.foundation", kind: "lock", amount: 17805, part: "valve.foundation" }));
  });
  it("a delegation moves no $DAG: amount 0 on its group's lock valve, naming the node", () => {
    const d = supplyEvents(EXACT_DELEGATION, CTX).filter((e) => e.kind === "delegation");
    expect(d).toHaveLength(1);
    expect(d.every((e) => e.amount === 0)).toBe(true);
    expect(d[0]).toMatchObject({ pipe: "lock.foundation", part: "valve.foundation", node: expect.stringMatching(/^c9c4e6d1/) });
  });
  it("a withdrawal is a move inside the staked tank: no beads, the tank its part; an unknown wallet is Community's", () => {
    const w = supplyEvents(EXACT_WITHDRAWAL, CTX).filter((e) => e.kind === "withdrawal");
    expect(w).toEqual([{ pipe: "lock.community", amount: 0, part: "stk.community", kind: "withdrawal", source: WITHDRAWER, stakeRef: "35fa9e52af10d9047c4344e318d267a892027b4235eeb5e78d1d0acd1f0b4fb6" }]);
  });
  it("without a placement no staking event is said at all", () => {
    for (const e of [EXACT_LOCK_FOUNDATION, EXACT_DELEGATION, EXACT_WITHDRAWAL]) expect(supplyEvents(e, { feeNets: [] }).some((x) => x.kind != null)).toBe(false);
  });
  it("a node collateral lock rides the same valve, labelled collateral", () => {
    const e = { ...ex({}), staking: { locks: [], delegations: [], withdrawals: [], collateral: { locks: [{ source: STAKER, amount: 250000 }], withdrawals: [] } } } as SnapshotExact;
    expect(supplyEvents(e, CTX)).toContainEqual(expect.objectContaining({ pipe: "lock.foundation", kind: "collateral", amount: 250000 }));
  });
  it("the burn header stays the last event", () => {
    const e = { ...EXACT_LOCK_FOUNDATION, perMeta: { dor: { count: 1, fee: 1e8, bytes: 0 } }, totalFee: 1e8 } as SnapshotExact;
    expect(supplyEvents(e, { feeNets: ["dor"], placeOf }).at(-1)!.pipe).toBe("burn.header");
  });
});

describe("payoutEvents", () => {
  const Q: Unbonding[] = [
    { source: "DAGteam", principal: 100, rewards: 5, endEpoch: 2981106 },
    { source: "DAGnobody", principal: 40, rewards: 2, endEpoch: 2981107 },
    { source: "DAGlater", principal: 9, rewards: 1, endEpoch: 2981200 },
  ];
  const placeOf = (a: string) => (a === "DAGteam" ? { group: "team" as const, tank: "treasury" as const } : null);
  it("an entry whose end epoch passes runs principal + rewards up its bracket's payout valve", () => {
    expect(payoutEvents(Q, 2981105, 2981107, placeOf)).toEqual([
      { pipe: "payout.treasury", amount: 105, part: "valve.treasury", kind: "payout", source: "DAGteam" },
      { pipe: "payout.community", amount: 42, part: "valve.community", kind: "payout", source: "DAGnobody" },
    ]);
  });
  it("a payout is detected ONCE across consecutive globals (each from the previous global's epoch)", () => {
    const epochs = [2981105, 2981106, 2981106, 2981107, 2981110];
    const seen: string[] = [];
    for (let i = 1; i < epochs.length; i++) for (const e of payoutEvents(Q, epochs[i - 1]!, epochs[i]!, placeOf)) seen.push(e.source!);
    expect(seen).toEqual(["DAGteam", "DAGnobody"]);
  });
  it("an empty queue (read, nothing pending) releases nothing", () => {
    expect(payoutEvents([], 2981105, 2981200, placeOf)).toEqual([]);
  });
});

describe("payoutStep (the Engine's epoch cursor)", () => {
  const Q: Unbonding[] = [{ source: "DAGteam", principal: 100, rewards: 5, endEpoch: 11 }];
  const placeOf = (a: string) => (a === "DAGteam" ? { group: "team" as const, tank: "treasury" as const } : null);
  it("releases the entries the epoch passed since the cursor, and advances it", () => {
    const r = payoutStep(10, 12, Q, placeOf, true);
    expect(r.cursor).toBe(12);
    expect(r.events.map((e) => e.pipe)).toEqual(["payout.treasury"]);
  });
  it("a read with no epoch does not advance the cursor", () => {
    expect(payoutStep(10, undefined, Q, placeOf, true)).toEqual({ cursor: 10, events: [] });
    expect(payoutStep(10, null, Q, placeOf, true)).toEqual({ cursor: 10, events: [] });
  });
  it("an out-of-order or repeated epoch is no step", () => {
    expect(payoutStep(12, 11, Q, placeOf, true)).toEqual({ cursor: 12, events: [] });
    expect(payoutStep(12, 12, Q, placeOf, true)).toEqual({ cursor: 12, events: [] });
  });
  it("the first epoch only seats the cursor", () => {
    expect(payoutStep(null, 12, Q, placeOf, true)).toEqual({ cursor: 12, events: [] });
  });
  it("reduced motion advances without releasing, so nothing replays later", () => {
    const r = payoutStep(10, 12, Q, placeOf, false);
    expect(r).toEqual({ cursor: 12, events: [] });
    expect(payoutStep(r.cursor, 13, Q, placeOf, true).events).toEqual([]);
  });
  it("a payout with no queue reading (null) releases nothing (NO SIGNAL), and the cursor still advances", () => {
    expect(payoutStep(10, 12, null, placeOf, true)).toEqual({ cursor: 12, events: [] });
  });
  it("no placement: nothing is classifiable, nothing released", () => {
    expect(payoutStep(10, 12, Q, undefined, true)).toEqual({ cursor: 12, events: [] });
  });
});

describe("transferSource", () => {
  const e = (froms: string[]) => ({ blocks: [{ fee: 1, transfers: froms.map((from) => ({ from, to: "x", amount: 1, fee: 0.1 })) }] }) as unknown as SnapshotExact;
  it("names a group only when every fee-paying sender shares it", () => {
    const groupOf = (a: string) => (a === "t" ? ("team" as const) : ("community" as const));
    expect(transferSource(e(["t", "t"]), { feeNets: [], groupOf })).toEqual({ fromGroup: "team" });
    expect(transferSource(e(["t", "c"]), { feeNets: [], groupOf })).toEqual({});
    expect(transferSource(e(["t"]), { feeNets: [] })).toEqual({});
  });
});
