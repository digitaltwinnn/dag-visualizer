import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { decodeRewards } from "./decodeRewards";

const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/timetrigger-global.json", import.meta.url), "utf8")).value;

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
  it("tolerates a missing delegateRewards", () => {
    const { mint } = decodeRewards({ rewards: [{ destination: "DAGx", amount: 1e8 }] });
    expect(mint!.byClass.delegators).toBe(0);
    expect(mint!.byClass.validators).toBe(1);
  });
});
