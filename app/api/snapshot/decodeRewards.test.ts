import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PROTOCOL_WALLET } from "@/src/data/supplyFacts";
import { ONE_TIME_REWARDS, carriesMint, decodeRewards } from "./decodeRewards";

const TT = JSON.parse(readFileSync(new URL("./fixtures/timetrigger-global.json", import.meta.url), "utf8"));
const FIXTURE = TT.value;
/** The signers of global 7467788, the snapshot before the fixture's. */
const PREV: string[] = TT.facilitators;

const PAYOUT = JSON.parse(readFileSync(new URL("./fixtures/unstake-payout-global.json", import.meta.url), "utf8"));

describe("decodeRewards", () => {
  it("classes the fixture's rewards by destination", () => {
    const { mint, payouts } = decodeRewards(FIXTURE, PREV);
    const total = Object.values(mint!.byClass).reduce((a, b) => a + b, 0);
    expect(mint!.byClass.protocol / total).toBeCloseTo(0.3, 2);
    expect(mint!.byClass.stardust / total).toBeCloseTo(0.25, 2);
    expect(mint!.byClass.validators / total).toBeCloseTo(0.135, 2);
    expect(mint!.byClass.delegators / total).toBeCloseTo(0.315, 2);
    expect(mint!.delegators).toBe(mint!.byClass.delegators);
    expect(total).toBeCloseTo(166.35229451, 6);
    expect(payouts).toBeUndefined(); // every non-reserved entry is a previous signer's
  });
  it("counts the validator reward transactions: one per signer of the previous snapshot", () => {
    expect(PREV).toHaveLength(35);
    expect(decodeRewards(FIXTURE, PREV).mint!.recipients).toBe(35);
  });
  it("lists who the validator rewards went to, in $DAG", () => {
    const list = decodeRewards(FIXTURE, PREV).mint!.validatorRewards!;
    expect(list).toHaveLength(35);
    expect(list.every((r) => /^DAG/.test(r.address) && r.amount > 0)).toBe(true);
    expect(list.reduce((a, r) => a + r.amount, 0)).toBeCloseTo(decodeRewards(FIXTURE, PREV).mint!.byClass.validators, 6);
    expect(list[0]).toEqual({ address: "DAG0MiKaMdywByYKfegkiT4ir9LiirhyKa5gaozc", amount: 0.85097584 });
  });
  it("a snapshot with no rewards has no mint", () => {
    expect(decodeRewards({ rewards: [] }).mint).toBeUndefined();
    expect(decodeRewards(undefined).mint).toBeUndefined();
  });
  it("a snapshot with rewards but no mint pays unstake rewards only: every entry is a payout, no signers needed", () => {
    const r = decodeRewards({ rewards: [{ destination: "DAGx", amount: 1e8 }] });
    expect(r.mint).toBeUndefined();
    expect(r.payouts).toEqual([{ address: "DAGx", amount: 1 }]);
  });
  it("carriesMint: a reserved reward or delegateRewards", () => {
    expect(carriesMint(FIXTURE)).toBe(true);
    expect(carriesMint({ rewards: [{ destination: PROTOCOL_WALLET, amount: 1 }] })).toBe(true);
    expect(carriesMint({ rewards: [{ destination: "DAGx", amount: 1 }] })).toBe(false);
    expect(carriesMint(undefined)).toBe(false);
  });
  it("a mint without the previous snapshot's signers is not classed by guess: it throws", () => {
    expect(() => decodeRewards(FIXTURE)).toThrow();
    expect(() => decodeRewards(FIXTURE, [])).toThrow();
  });
  it("a destination that is no previous signer's wallet is a payout, whatever its amount", () => {
    const amount = FIXTURE.rewards.find((r: { destination: string }) => r.destination === "DAG0MiKaMdywByYKfegkiT4ir9LiirhyKa5gaozc").amount;
    const value = { ...FIXTURE, rewards: [...FIXTURE.rewards, { destination: "DAGnotASigner", amount }] };
    const r = decodeRewards(value, PREV);
    expect(r.mint).toEqual(decodeRewards(FIXTURE, PREV).mint);
    expect(r.payouts).toEqual([{ address: "DAGnotASigner", amount: amount / 1e8 }]);
  });
  // Global 7489284 (2026-12-05): the epoch's mint plus one unstake's accrued rewards, 23,313.8 $DAG,
  // paid through the same list to a wallet that is no node's. `facilitators` are 7489283's signers.
  it("leaves an unstake's reward payout out of the mint and lists it", () => {
    const { mint, payouts } = decodeRewards(PAYOUT.value, PAYOUT.facilitators);
    const total = Object.values(mint!.byClass).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(160);
    expect(total).toBeLessThan(170);
    expect(mint!.byClass.validators / total).toBeCloseTo(0.135, 2);
    expect(mint!.recipients).toBe(36);
    expect(payouts).toEqual([{ address: "DAG0HhyfGzAZhGcSSXQ1Zo9TB4auzv7ZTZ6BYSfG", amount: 23313.79845645 }]);
  });
  // Global 5330032 (2025-11-08), epoch 2518521: the protocol's third one-time mint, 37.8M $DAG to three
  // configured wallets, paid beside two real unstake payouts. Until v18 all five read as payouts.
  const BRIDGE = "DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge";
  const MINT_2518521 = [
    { destination: "DAG0qE5tkz6cMUD5M2dkqgfV4TQCzUUdAP5MFM9P", amount: 1_053_611_409 },
    { destination: BRIDGE, amount: 1_219_027_780_692_726 },
    { destination: "DAG4ARHfARnth2EW94GNVhWwwtZV6hqMkYYAEf46", amount: 352_568_463_988_921 },
    { destination: "DAG6bg5PHo9etT9wbnbxyDbnRdv7ge12RujwfeKR", amount: 2_208_890_468_069_284 },
    { destination: "DAG8jE4CHy9T2izWFEv8K6rp5hNJq11SyLEVYnt8", amount: 3_863_241_835 },
  ];
  it("lists the protocol's configured one-time rewards apart, and keeps the real payouts beside them", () => {
    const r = decodeRewards({ epochProgress: 2518521, rewards: MINT_2518521 });
    expect(r.oneTime).toEqual([
      { address: BRIDGE, amount: 12_190_277.80692726 },
      { address: "DAG4ARHfARnth2EW94GNVhWwwtZV6hqMkYYAEf46", amount: 3_525_684.63988921 },
      { address: "DAG6bg5PHo9etT9wbnbxyDbnRdv7ge12RujwfeKR", amount: 22_088_904.68069284 },
    ]);
    expect(r.payouts).toEqual([
      { address: "DAG0qE5tkz6cMUD5M2dkqgfV4TQCzUUdAP5MFM9P", amount: 10.53611409 },
      { address: "DAG8jE4CHy9T2izWFEv8K6rp5hNJq11SyLEVYnt8", amount: 38.63241835 },
    ]);
  });
  it("matches a one-time reward on its epoch, wallet AND exact amount", () => {
    const entry = { destination: BRIDGE, amount: 1_219_027_780_692_726 };
    expect(decodeRewards({ epochProgress: 2518522, rewards: [entry] })).toEqual({ payouts: [{ address: BRIDGE, amount: 12_190_277.80692726 }] });
    expect(decodeRewards({ epochProgress: 2518521, rewards: [{ ...entry, amount: 1e8 }] })).toEqual({ payouts: [{ address: BRIDGE, amount: 1 }] });
    expect(decodeRewards({ epochProgress: 2518521, rewards: [entry, entry] })).toEqual({
      oneTime: [{ address: BRIDGE, amount: 12_190_277.80692726 }],
      payouts: [{ address: BRIDGE, amount: 12_190_277.80692726 }], // each configured entry is paid once
    });
  });
  it("keeps a one-time reward to a reserved wallet out of the epoch's mint", () => {
    // Epoch 1928500 paid 150M to the protocol wallet by configuration, in the same list as its mint.
    const mint = { destination: PROTOCOL_WALLET, amount: 5_000_000_000 };
    const r = decodeRewards({ ...FIXTURE, epochProgress: 1928500, rewards: [...FIXTURE.rewards, { destination: PROTOCOL_WALLET, amount: 15_000_000_000_000_000 }, mint] }, PREV);
    const base = decodeRewards(FIXTURE, PREV).mint!.byClass.protocol;
    expect(r.mint!.byClass.protocol).toBeCloseTo(base + 50, 6);
    expect(r.oneTime).toEqual([{ address: PROTOCOL_WALLET, amount: 150_000_000 }]);
    expect(r.payouts).toBeUndefined();
  });
  it("holds the protocol's seven configured one-time rewards, over three epochs", () => {
    expect(ONE_TIME_REWARDS.map((o) => o.epoch)).toEqual([1353745, 1928500, 1928500, 1928500, 2518521, 2518521, 2518521]);
    const sum = (e: number) => ONE_TIME_REWARDS.filter((o) => o.epoch === e).reduce((a, o) => a + o.datum, 0) / 1e8;
    expect(sum(1928500)).toBe(450_000_000);
    expect(sum(2518521)).toBeCloseTo(37_804_867.12750931, 6);
  });
});
