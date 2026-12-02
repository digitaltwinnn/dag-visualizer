import { describe, expect, it } from "vitest";
import { READ_TANKS, sharePercent, stockPlanes, tankReadings, type SupplyStocks } from "./supplyStocks";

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

describe("tankReadings", () => {
  it("reads the three tanks with a source, each as an amount and its share of the ledger", () => {
    const r = tankReadings(S);
    expect([...r.keys()]).toEqual([...READ_TANKS]);
    expect(r.get("liq.community")!.amount).toBe(2.9247e9);
    expect(r.get("liq.community")!.share).toBeCloseTo(2.9247e9 / 4.04e9);
    const p = stockPlanes(S);
    expect(r.get("stk.community")!.share).toBeCloseTo(p.staked / S.ledger);
    expect(r.get("locked")!.amount).toBeCloseTo(p.locked);
  });
  it("before the first reading, and on a ledger that reads nothing, every tank is unread — never a number", () => {
    for (const r of [tankReadings(null), tankReadings({ ...S, ledger: 0 })]) {
      expect([...r.keys()]).toEqual([...READ_TANKS]);
      for (const v of r.values()) expect(v).toBeNull();
    }
  });
  it("a measured zero stays a reading (a plate), not an absence", () => {
    expect(tankReadings({ ...S, total: 4.1e9 }).get("locked")).toEqual({ amount: 0, share: 0 });
  });
});

describe("sharePercent", () => {
  it("states a share of the ledger to one decimal, the plant's readout and the cards' alike", () => {
    expect(sharePercent(0.7239)).toBe("72.4%");
    expect(sharePercent(0)).toBe("0.0%");
    expect(sharePercent(1)).toBe("100.0%");
  });
});
