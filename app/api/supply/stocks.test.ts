import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StocksHold, ledgerPartOf, readStocks, totalOf, type LedgerReading } from "./stocks";
import type { SupplyStocks } from "@/src/data/supplyStocks";

const L0 = "https://l0.test";
const answers: Record<string, unknown> = {
  "/dag/total-supply": { ordinal: 1, total: 395600000000000000 },
  "/dag/circulated-supply": { ordinal: 1, circulated: 292470000000000000 },
};
const byPath = vi.fn((url: string) => Promise.resolve(answers[new URL(url).pathname]));
const T0 = 1_000_000;

beforeEach(() => {
  byPath.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const rewards = { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 };
const LEDGER: LedgerReading = { ledger: 4.04e9, delegated: 1.0e9, excess: 4.04e9 - 3.95e9, at: T0 - 5 * 60_000 };
const READ: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, excess: 4.04e9 - 3.956e9, ledgerAt: T0, total: 3.956e9, circulated: 2.9247e9, at: T0 };

describe("the ledger part — as the sampler pairs it", () => {
  it("converts datum to $DAG; the excess is the ledger's excess over the SAME pass's total, never below 0", () => {
    const total = totalOf(answers["/dag/total-supply"]);
    expect(total).toBeCloseTo(3.956e9, 0);
    expect(ledgerPartOf(rewards, total)).toEqual({ ledger: 4.04e9, delegated: 1.0e9, excess: expect.closeTo(0.084e9, 0) });
    expect(ledgerPartOf(rewards, 5e9).excess).toBe(0);
  });
  it("throws on a body that is not an amount", () => {
    expect(() => totalOf({ total: "x" })).toThrow("not an amount");
    expect(() => totalOf(null)).toThrow();
    expect(() => ledgerPartOf({ totalDagAmount: "x" }, 1)).toThrow("not an amount");
  });
});

describe("readStocks", () => {
  it("reads total and circulated, and takes the stored ledger part as it stands — the excess included", async () => {
    const s = await readStocks(byPath, LEDGER, L0);
    expect(s).toEqual({ ledger: LEDGER.ledger, delegated: LEDGER.delegated, excess: LEDGER.excess, ledgerAt: LEDGER.at, total: expect.closeTo(3.956e9, 0), circulated: expect.closeTo(2.9247e9, 0), at: T0 });
    expect(s.excess).not.toBeCloseTo(s.ledger - s.total, 0); // never ledgerOld − totalNew
    expect(byPath.mock.calls.map((c) => new URL(String(c[0])).pathname).sort()).toEqual(["/dag/circulated-supply", "/dag/total-supply"]);
  });
  it("throws when total or circulated fails, never a mixed reading", async () => {
    for (const bad of ["/dag/total-supply", "/dag/circulated-supply"]) {
      const f = (u: string) => (new URL(u).pathname === bad ? Promise.reject(new Error(`503 ${u}`)) : byPath(u));
      await expect(readStocks(f, LEDGER, L0)).rejects.toThrow("503");
    }
    await expect(readStocks(() => Promise.resolve(null), LEDGER, L0)).rejects.toThrow();
  });
  it("with no ledger reading stored, the pass cannot complete, and spends no L0 read", async () => {
    const f = vi.fn(byPath);
    await expect(readStocks(f, null, L0)).rejects.toThrow("no ledger reading");
    expect(f).not.toHaveBeenCalled();
  });
});

describe("StocksHold — the last complete reading", () => {
  it("keeps a newer reading, part by part, and never moves back", () => {
    const h = new StocksHold();
    expect(h.held()).toBeNull();
    h.keep(READ);
    expect(h.held()).toBe(READ);
    h.keep({ ...READ, at: T0 - 1, total: 1 });
    expect(h.held()).toBe(READ);
    h.keep({ ...READ, at: T0 + 1, ledgerAt: T0 - 1, ledger: 1 });
    expect(h.held()).toEqual({ ...READ, at: T0 + 1 });
  });
});
