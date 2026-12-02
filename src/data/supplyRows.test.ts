import { describe, expect, it } from "vitest";
import type { PlantId } from "@/src/engine/domain/plantLayout";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import { bracketShare, supplyBracketRows, supplyPartRows } from "./supplyRows";
import { tankReadings, type SupplyStocks } from "./supplyStocks";

const stocks: SupplyStocks = { ledger: 1000, total: 900, circulated: 600, delegated: 200, at: 1 };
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
    expect(bracketShare("deck", read)).toBeNull();
    expect(bracketShare("bus", read)).toBeNull();
  });
  it("a half-read Community states no share; a measured zero is a reading", () => {
    const half = new Map<PlantId, { amount: number; share: number } | null>([["liq.community", { amount: 1, share: 0.1 }], ["stk.community", null]]);
    expect(bracketShare("community", half)).toBeNull();
    const zero = tankReadings({ ...stocks, total: 1000 });
    expect(bracketShare("locked", zero)).toBe(0);
  });
  it("a part's share is its tank's reading, else none", () => {
    const rows = new Map(supplyPartRows("community", [], read).map((r) => [r.id, r.share]));
    expect(rows.get("liq.community")).toBeCloseTo(0.6, 9);
    expect(rows.get("stk.community")).toBeCloseTo(0.3, 9);
    expect(rows.get("valve.community")).toBeNull();
  });
});
