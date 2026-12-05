import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PROTOCOL_WALLET } from "@/src/data/supplyFacts";
import { decodeRewards } from "./decodeRewards";

const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/timetrigger-global.json", import.meta.url), "utf8")).value;

const PAYOUT = JSON.parse(readFileSync(new URL("./fixtures/unstake-payout-global.json", import.meta.url), "utf8"));

describe("decodeRewards", () => {
  it("classes the fixture's rewards by destination", () => {
    const { mint } = decodeRewards(FIXTURE);
    const total = Object.values(mint!.byClass).reduce((a, b) => a + b, 0);
    expect(mint!.byClass.protocol / total).toBeCloseTo(0.3, 2);
    expect(mint!.byClass.stardust / total).toBeCloseTo(0.25, 2);
    expect(mint!.byClass.validators / total).toBeCloseTo(0.135, 2);
    expect(mint!.byClass.delegators / total).toBeCloseTo(0.315, 2);
    expect(mint!.delegators).toBe(mint!.byClass.delegators);
    expect(total).toBeCloseTo(166.35229451, 6);
  });
  it("counts the validator reward transactions", () => {
    expect(decodeRewards(FIXTURE).mint!.recipients).toBe(35);
  });
  it("lists who the validator rewards went to, in $DAG", () => {
    const list = decodeRewards(FIXTURE).mint!.validatorRewards!;
    expect(list).toHaveLength(35);
    expect(list.every((r) => /^DAG/.test(r.address) && r.amount > 0)).toBe(true);
    expect(list.reduce((a, r) => a + r.amount, 0)).toBeCloseTo(decodeRewards(FIXTURE).mint!.byClass.validators, 6);
    expect(list[0]).toEqual({ address: "DAG0MiKaMdywByYKfegkiT4ir9LiirhyKa5gaozc", amount: 0.85097584 });
  });
  it("a snapshot with no rewards has no mint", () => {
    expect(decodeRewards({ rewards: [] }).mint).toBeUndefined();
    expect(decodeRewards(undefined).mint).toBeUndefined();
  });
  it("a snapshot whose rewards are unstake payouts alone has no mint (no reserved reward, no delegateRewards)", () => {
    expect(decodeRewards({ rewards: [{ destination: "DAGx", amount: 1e8 }] }).mint).toBeUndefined();
  });
  it("tolerates a missing delegateRewards", () => {
    const { mint } = decodeRewards({ rewards: [{ destination: PROTOCOL_WALLET, amount: 3e8 }, { destination: "DAGa", amount: 1e8 }, { destination: "DAGb", amount: 1e8 }] });
    expect(mint!.byClass.delegators).toBe(0);
    expect(mint!.byClass.validators).toBe(2); // the repeated amount is the validators' static reward
  });
  // Global 7489284 (2026-12-05): the epoch's mint plus one unstake's accrued rewards, 23,313.8 $DAG,
  // paid through the same list to a wallet that is no node's.
  it("leaves an unstake's reward payout out of the mint", () => {
    const { mint } = decodeRewards(PAYOUT.value, PAYOUT.proofs.map((p: { id: string }) => p.id));
    const total = Object.values(mint!.byClass).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(160);
    expect(total).toBeLessThan(170);
    expect(mint!.byClass.validators / total).toBeCloseTo(0.135, 2);
    expect(mint!.recipients).toBe(36);
    expect(mint!.validatorRewards!.some((r) => r.address === "DAG0HhyfGzAZhGcSSXQ1Zo9TB4auzv7ZTZ6BYSfG")).toBe(false);
  });
  it("the snapshot's own unlock names the payout: a wallet it unlocks is not a validator, whatever its amount", () => {
    const rewards = [{ destination: PROTOCOL_WALLET, amount: 3e8 }, { destination: "DAGa", amount: 1e8 }, { destination: "DAGb", amount: 1e8 }, { destination: "DAGc", amount: 1e8 }];
    const artifacts = [{ TokenUnlock: { tokenLockRef: "x", amount: 5e8, currencyId: null, source: "DAGc" } }];
    expect(decodeRewards({ rewards, artifacts }).mint!.byClass.validators).toBe(2);
    expect(decodeRewards({ rewards }).mint!.byClass.validators).toBe(3);
    expect(PAYOUT.value.artifacts[0].TokenUnlock.source).toBe("DAG0HhyfGzAZhGcSSXQ1Zo9TB4auzv7ZTZ6BYSfG");
  });
  it("classes the same snapshot the same way without its signers (staked nodes and the static reward)", () => {
    expect(decodeRewards(PAYOUT.value).mint).toEqual(decodeRewards(PAYOUT.value, PAYOUT.proofs.map((p: { id: string }) => p.id)).mint);
  });
});
