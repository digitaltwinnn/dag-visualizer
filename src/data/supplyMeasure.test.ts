import { describe, expect, it } from "vitest";
import { SUPPLY_MEASURE_OPTIONS } from "./supplyMeasure";

describe("SUPPLY_MEASURE_OPTIONS", () => {
  it("offers the share first, then the same holding as an amount of $DAG", () => {
    expect(SUPPLY_MEASURE_OPTIONS.map((o) => o.id)).toEqual(["share", "dag"]);
    expect(SUPPLY_MEASURE_OPTIONS.map((o) => o.label)).toEqual(["Share", "Amount"]);
  });
});
