import { describe, expect, it } from "vitest";
import { stockPlanes, type SupplyStocks } from "./supplyStocks";

const S: SupplyStocks = { ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9, at: 0 };

describe("stockPlanes", () => {
  it("partitions the ledger once", () => {
    const p = stockPlanes(S);
    expect(p.liquid).toBe(2.9247e9);
    expect(p.locked).toBeCloseTo(0.084e9, 0);
    expect(p.liquid + p.staked + p.locked).toBeCloseTo(S.ledger, 0);
  });
  it("never returns a negative plane", () => {
    const p = stockPlanes({ ...S, circulated: 3.99e9 }); // readings taken apart
    expect(p.staked).toBeGreaterThanOrEqual(0);
    expect(stockPlanes({ ...S, total: 4.1e9 }).locked).toBe(0);
  });
});
