import { describe, expect, it } from "vitest";
import { BLOCK_MEASURE_LABELS, BLOCK_MEASURE_ORDER, BLOCK_MEASURE_ROWS, blockMeasureCounts, blockMeasureOptions, blockMeasureText, blockMeasureUnit, blockMeasureValue } from "./blockMeasure";
import { formatDag } from "./trendSeries";

const ticker = (id: string) => (id === "dag" ? "DAG" : id.toUpperCase());
const b = { hash: "h", height: 61636, parents: [], txCount: 1, amount: 8450.12, fee: 0.01, signers: 3, transfers: [] };

describe("blockMeasure", () => {
  it("orders amount · fee and formats each (no Height — user, 2026-11-30)", () => {
    expect(BLOCK_MEASURE_ORDER).toEqual(["amount", "fee"]);
    expect(blockMeasureValue("amount", b)).toBe(8450.12);
    expect(blockMeasureValue("fee", b)).toBe(0.01);
    expect(blockMeasureText("amount", b)).toBe(formatDag(8450.12));
    expect(blockMeasureText("fee", b)).toBe(formatDag(0.01));
  });
  it("labels every measure and lists them as options in order", () => {
    expect(BLOCK_MEASURE_LABELS).toEqual({ amount: "Amount", fee: "Fees" });
    const options = blockMeasureOptions(null, ticker);
    expect(options.map((o) => o.id)).toEqual([...BLOCK_MEASURE_ORDER]);
    for (const o of options) {
      expect(o.label).toBe(BLOCK_MEASURE_LABELS[o.id]);
      expect(o.unit.length).toBeGreaterThan(0);
    }
  });
  // ONE UNIT PER LIST (user, 2026-11-10): an amount or a fee is in its chain's unit, so the list
  // counts the window's own chain only — the DAG's under All, said on the tile as "DAG only".
  it("under All counts the DAG's own blocks' amounts and fees alone, and the tile says DAG only", () => {
    expect(blockMeasureCounts("dag", null)).toBe(true);
    expect(blockMeasureCounts("dor", null)).toBe(false);
    expect(blockMeasureUnit(null, ticker)).toBe("$DAG only");
  });
  it("under a filter the window's own chain counts, in its ticker", () => {
    expect(blockMeasureCounts("dag", "dag")).toBe(true);
    expect(blockMeasureUnit("dag", ticker)).toBe("$DAG");
    expect(blockMeasureCounts("dor", "dor")).toBe(true);
    expect(blockMeasureCounts("dag", "dor")).toBe(false);
    expect(blockMeasureUnit("dor", ticker)).toBe("DOR");
    expect(blockMeasureOptions("dor", ticker).map((o) => o.unit)).toEqual(["DOR", "DOR"]);
    // The two tiles share a half-width row, so "Amount  DAG only" is whole.
    expect(BLOCK_MEASURE_ROWS).toEqual([2]);
  });
});
