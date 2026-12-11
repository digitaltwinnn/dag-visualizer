import { describe, expect, it } from "vitest";
import { plantFigure } from "./plantFigures";
import { tankReadings, type SupplyStocks, type TankReading } from "./supplyStocks";
import type { PlantId } from "@/src/engine/domain/plantLayout";

const stocks: SupplyStocks = { ledger: 1000, delegated: 200, excess: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
const read = tankReadings(stocks);
const of = (rows: [PlantId, TankReading | null][]) => new Map<PlantId, TankReading | null>(rows);

describe("a plant subject's figures", () => {
  it("a tank states its amount and its share", () => {
    expect(plantFigure("liq.community", of([["liq.community", { amount: 100, share: 0.1 }]]))).toEqual({ text: "100 $DAG", chip: "10.0%" });
    expect(plantFigure("liq.community", of([["liq.community", { amount: 5, share: 0.5, floor: true }]]))).toEqual({ text: "at least 5 $DAG", chip: "50.0%" });
  });
  it("a group states what it owns and its share", () => {
    const f = plantFigure("community", read)!;
    expect(f.text.startsWith("Owns ")).toBe(true);
    expect(f.chip).toBe("90.0%");
  });
  it("a container states its liquid balance, then its stake where it has one", () => {
    const r = of([["liq.foundation", { amount: 9, share: 0.09 }], ["stk.foundation", { amount: 19, share: 0.19 }], ["liq.treasury", { amount: 3, share: 0.03 }], ["stk.treasury", { amount: 0, share: 0 }]]);
    expect(plantFigure("liq.foundation", r, true)).toEqual({ text: "9 $DAG liquid", chip: "19 staked" });
    expect(plantFigure("liq.treasury", r, true)).toEqual({ text: "3 $DAG liquid", chip: "3.0%" });
    expect(plantFigure("liq.foundation", r)).toEqual({ text: "9 $DAG", chip: "9.0%" });
  });
  it("is null while a reading has not landed, says when readings disagree, and is undefined where there is no balance", () => {
    expect(plantFigure("locked", tankReadings(null))).toBeNull();
    // Locked is one tank (2026-12-11): its amount and share, or the readings' disagreement.
    expect(plantFigure("locked", of([["locked", { amount: 70, share: 0.07 }]]))).toEqual({ text: "70 $DAG", chip: "7.0%" });
    expect(plantFigure("locked", of([["locked", { amount: 70, share: 0.07, disagree: true }]]))).toEqual({ text: "readings disagree" });
    expect(plantFigure("liq.community", of([["liq.community", { amount: 5, share: 0.5, disagree: true }]]))).toEqual({ text: "readings disagree" });
    expect(plantFigure("team", read)).toBeNull();
    for (const id of ["deck", "valve.community", "fee.transfers"] as PlantId[]) expect(plantFigure(id, read)).toBeUndefined();
    expect(plantFigure("liq.exchanges", read)).toBeUndefined();
  });
});
