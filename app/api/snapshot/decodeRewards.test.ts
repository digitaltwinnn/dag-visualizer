import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PROTOCOL_WALLET } from "@/src/data/supplyFacts";
import { carriesMint, decodeRewards } from "./decodeRewards";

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
  it("states no payout on the protocol's one-time reward epochs (configured wallets were paid through the list)", () => {
    expect(decodeRewards({ epochProgress: 1928500, rewards: [{ destination: "DAGx", amount: 1e8 }] }).payouts).toBeUndefined();
  });
});
