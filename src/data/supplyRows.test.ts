import { describe, expect, it } from "vitest";
import type { PlantId } from "@/src/engine/domain/plantLayout";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import { bracketShare, supplyBracketRows, supplyFlowRows, supplyPartRows } from "./supplyRows";
import { tankReadings, type SupplyStocks } from "./supplyStocks";
import { partitionHolders } from "./holderGroups";

const stocks: SupplyStocks = { ledger: 1000, delegated: 200, locked: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
const read = tankReadings(stocks);
const none = tankReadings(null);

describe("the supply explorer's rows", () => {
  it("the bracket rows are the one list, in plant order", () => {
    expect(supplyBracketRows(read).map((r) => r.id)).toEqual([...PLANT_BRACKETS]);
    expect(supplyBracketRows(none).map((r) => r.id)).toEqual([...PLANT_BRACKETS]);
  });
  it("the part rows are the bracket's list, the deck's fee lines included", () => {
    for (const b of PLANT_BRACKETS) {
      expect(supplyPartRows(b, ["n1", "n2"], read).map((r) => r.id)).toEqual([...plantPartsLevel(b, ["n1", "n2"])]);
    }
    expect(supplyPartRows("locked", [], read)).toEqual([]);
  });
  it("a bracket with a reading states its share; one without states none, never 0", () => {
    const rows = new Map(supplyBracketRows(read).map((r) => [r.id, r.share]));
    expect(rows.get("community")).toBeCloseTo(0.9, 9);
    expect(rows.get("locked")).toBeCloseTo(0.1, 9);
    for (const id of ["team", "exchanges", "bridge", "metagraphs"] as const) expect(rows.get(id)).toBeNull();
    for (const r of supplyBracketRows(none)) expect(r.share).toBeNull();
  });
  it("the deck and the bus are flows and never carry a share", () => {
    expect(bracketShare("input", read)).toBeNull();
    expect(bracketShare("output", read)).toBeNull();
    expect(bracketShare("bus", read)).toBeNull();
  });
  it("a flow row states its amount over the window and its share of its own side's total", () => {
    const win = { mintedByClass: { protocol: 10, stardust: 10, validators: 60, delegators: 20 }, feesByLine: new Map([["fee.n1", 3], ["fee.transfers", 1]]) };
    const input = supplyFlowRows("input", ["n1", "n2"], win);
    expect(input.map((r) => r.id)).toEqual([...plantPartsLevel("input", ["n1", "n2"])]);
    expect(input.find((r) => r.id === "drop.validators")).toEqual({ id: "drop.validators", amount: 60, share: 0.6 });
    // The manifold is a stop on the validators' drop, never a fifth destination.
    expect(input.find((r) => r.id === "manifold")).toEqual({ id: "manifold", share: null });
    const output = supplyFlowRows("output", ["n1", "n2"], win);
    expect(output.find((r) => r.id === "fee.n1")).toEqual({ id: "fee.n1", amount: 3, share: 0.75 });
    // A line that took nothing is a measured 0.
    expect(output.find((r) => r.id === "fee.n2")).toEqual({ id: "fee.n2", amount: 0, share: 0 });
    expect(output.reduce((s, r) => s + (r.share ?? 0), 0)).toBeCloseTo(1, 9);
  });
  it("a flow row states nothing before the window settles, and 0 shares over an empty side", () => {
    for (const r of supplyFlowRows("output", ["n1"], null)) expect(r).toEqual({ id: r.id, share: null });
    const empty = { mintedByClass: { protocol: 0, stardust: 0, validators: 0, delegators: 0 }, feesByLine: new Map<string, number>() };
    for (const r of supplyFlowRows("output", ["n1"], empty)) expect(r).toEqual({ id: r.id, amount: 0, share: 0 });
  });
  it("a Community whose liquid tank is not read states no share; a staked tank not read makes it a floor; a measured zero is a reading", () => {
    expect(bracketShare("community", new Map([["liq.community", null], ["stk.community", { amount: 1, share: 0.1 }]]))).toBeNull();
    expect(bracketShare("community", new Map<PlantId, { amount: number; share: number } | null>([["liq.community", { amount: 1, share: 0.1 }], ["stk.community", null]]))).toEqual({ share: 0.1, floor: true });
    const zero = tankReadings({ ...stocks, locked: 0 });
    expect(bracketShare("locked", zero)).toEqual({ share: 0 });
  });
  it("a part's share is its tank's reading, else none", () => {
    const rows = new Map(supplyPartRows("community", [], read).map((r) => [r.id, r.share]));
    expect(rows.get("liq.community")).toBeCloseTo(0.6, 9);
    expect(rows.get("stk.community")).toBeCloseTo(0.3, 9);
    expect(rows.get("valve.community")).toBeNull();
  });
  it("with the holder groups, each bracket's share is the sum of its tanks on both planes", () => {
    const big: SupplyStocks = { ledger: 1000, delegated: 200, locked: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
    const wallets = [
      { address: "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", label: null, meta: null, liquid: 10, staked: 0, accrued: 0, unbonding: 0 },
      { address: "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", label: "Team Foundation", meta: null, liquid: 5, staked: 20, accrued: 2, unbonding: 3 },
      { address: "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", label: "Kucoin Exchange", meta: null, liquid: 100, staked: 0, accrued: 0, unbonding: 0 },
    ];
    const r = tankReadings(big, partitionHolders(big, wallets, true));
    expect(bracketShare("team", r)!.share).toBeCloseTo(0.04, 9); // 10 + 5 liquid, 25 staked
    expect(bracketShare("exchanges", r)!.share).toBeCloseTo(0.1, 9); // a staked plate adds 0
    expect(bracketShare("bridge", r)).toEqual({ share: 0 });
    expect(bracketShare("community", r)!.share).toBeCloseTo((600 - 115 + 300 - 25) / 1000, 9);
    const all = supplyBracketRows(r).reduce((a, x) => a + (x.share ?? 0), 0);
    expect(all).toBeCloseTo(1, 9); // every $DAG once
    // Labels unavailable: Exchanges' tanks are off the stage, so the bracket states no share.
    const folded = tankReadings(big, partitionHolders(big, wallets, false));
    expect(bracketShare("exchanges", folded)).toBeNull();
    expect(bracketShare("team", folded)!.share).toBeCloseTo(0.01, 9);
  });
  it("floors and ceilings survive the rollups: the bracket row and the part row carry them", () => {
    const big: SupplyStocks = { ledger: 1000, delegated: 200, locked: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
    const wallets = [
      { address: "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", label: null, meta: null, liquid: 10, staked: null, accrued: null, unbonding: null },
      { address: "DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", label: null, meta: null, liquid: null, staked: 0, accrued: 0, unbonding: 0 },
    ];
    const r = tankReadings(big, partitionHolders(big, wallets, true));
    const rows = new Map(supplyBracketRows(r).map((x) => [x.id, x]));
    expect(rows.get("team")).toEqual({ id: "team", share: 0.01, floor: true }); // one treasury balance unread
    expect(rows.get("community")!.ceiling).toBe(true); // the unread wallets are still in the remainder
    const parts = new Map(supplyPartRows("team", [], r).map((x) => [x.id, x]));
    expect(parts.get("liq.treasury")).toEqual({ id: "liq.treasury", share: 0.01, floor: true });
    expect(new Map(supplyPartRows("community", [], r).map((x) => [x.id, x])).get("liq.community")!.ceiling).toBe(true);
  });
});
