import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A data cache that behaves like one: keyed by the function's source and the key parts (as
// `unstable_cache` keys), a hit never calls the function, a throw caches nothing.
const cache = new Map<string, unknown>();
let cacheDown = false;
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    if (cacheDown) throw new Error("data cache down");
    const k = `${fn.toString()}-${keys.join(",")}`;
    if (cache.has(k)) return cache.get(k);
    const v = await fn();
    cache.set(k, v);
    return v;
  },
}));

import { DelegatedStakes, LEDGER_EVERY_MS } from "./delegatedStakes";
import { PERSIST_SLOT_MS, RECALL_SLOTS, StocksHold, readStocks } from "./stocks";
import type { SupplyStocks } from "@/src/data/supplyStocks";

const L0 = "https://l0.test";
const answers: Record<string, unknown> = {
  "/dag/total-supply": { ordinal: 1, total: 395600000000000000 },
  "/dag/circulated-supply": { ordinal: 1, circulated: 292470000000000000 },
  "/delegated-stakes/rewards-info": { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 },
};
const byPath = vi.fn((url: string) => Promise.resolve(answers[new URL(url).pathname]));
const T0 = 1_000_000;

beforeEach(() => {
  cache.clear();
  cacheDown = false;
  byPath.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const READ: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, locked: 4.04e9 - 3.956e9, ledgerAt: T0, total: 3.956e9, circulated: 2.9247e9, at: T0 };

describe("readStocks", () => {
  it("converts datum to $DAG, each field from its own endpoint; locked from the ledger and the SAME pass's total", async () => {
    const s = await readStocks(byPath, null, new DelegatedStakes(), L0);
    expect(s).toEqual({ ...READ, locked: expect.closeTo(READ.locked, 0) });
  });
  it("throws when total or circulated fails, never a mixed reading", async () => {
    for (const bad of ["/dag/total-supply", "/dag/circulated-supply"]) {
      const f = (u: string) => (new URL(u).pathname === bad ? Promise.reject(new Error(`503 ${u}`)) : byPath(u));
      await expect(readStocks(f, READ, new DelegatedStakes(), L0)).rejects.toThrow("503");
    }
  });
  it("throws on a body that is not an amount", async () => {
    await expect(readStocks((u) => (u.endsWith("total-supply") ? Promise.resolve({ total: "x" }) : byPath(u)), null, new DelegatedStakes(), L0)).rejects.toThrow();
    await expect(readStocks(() => Promise.resolve(null), null, new DelegatedStakes(), L0)).rejects.toThrow();
  });
  it("between ledger reads, holds the ledger part — locked included — while the total moves", async () => {
    const g = new DelegatedStakes();
    const first = await readStocks(byPath, null, g, L0);
    vi.setSystemTime(T0 + 5 * 60_000);
    const minted = (u: string) => (u.endsWith("total-supply") ? Promise.resolve({ total: 395700000000000000 }) : byPath(u));
    const later = await readStocks(minted, first, g, L0);
    expect(later.total).toBeCloseTo(3.957e9, 0);
    expect(later.at).toBe(T0 + 5 * 60_000);
    expect({ ledger: later.ledger, delegated: later.delegated, locked: later.locked, ledgerAt: later.ledgerAt })
      .toEqual({ ledger: first.ledger, delegated: first.delegated, locked: first.locked, ledgerAt: T0 });
    expect(later.locked).not.toBeCloseTo(later.ledger - later.total, 0); // never ledgerOld − totalNew
    expect(byPath.mock.calls.filter((c) => String(c[0]).includes("rewards-info")).length).toBe(1);
    // The next ledger read pairs with ITS pass's total.
    vi.setSystemTime(T0 + LEDGER_EVERY_MS);
    const next = await readStocks(minted, later, g, L0);
    expect(next.ledgerAt).toBe(T0 + LEDGER_EVERY_MS);
    expect(next.locked).toBeCloseTo(4.04e9 - 3.957e9, 0);
  });
  it("a failed ledger read keeps the held ledger part; with none held the pass cannot complete", async () => {
    const down = (u: string) => (u.includes("rewards-info") ? Promise.reject(new Error(`500 ${u}`)) : byPath(u));
    const held = { ...READ, ledgerAt: T0 - LEDGER_EVERY_MS, at: T0 - 60_000 };
    const s = await readStocks(down, held, new DelegatedStakes(), L0);
    expect(s).toMatchObject({ ledger: held.ledger, locked: held.locked, ledgerAt: held.ledgerAt, at: T0 });
    await expect(readStocks(down, null, new DelegatedStakes(), L0)).rejects.toThrow("no ledger reading");
    const refused = (u: string) => (u.includes("rewards-info") ? Promise.reject(new Error(`403 ${u}`)) : byPath(u));
    expect((await readStocks(refused, held, new DelegatedStakes(), L0)).ledgerAt).toBe(held.ledgerAt);
  });
  it("a malformed ledger answer is no reading: the held one stands", async () => {
    const odd = (u: string) => (u.includes("rewards-info") ? Promise.resolve({ totalDagAmount: "x" }) : byPath(u));
    const held = { ...READ, ledgerAt: T0 - LEDGER_EVERY_MS };
    expect((await readStocks(odd, held, new DelegatedStakes(), L0)).ledgerAt).toBe(held.ledgerAt);
  });
});

describe("StocksHold — the last complete reading", () => {
  it("keeps a newer reading, part by part, and never moves back", async () => {
    const h = new StocksHold();
    expect(h.held()).toBeNull();
    await h.keep(READ);
    expect(h.held()).toBe(READ);
    await h.keep({ ...READ, at: T0 - 1, total: 1 });
    expect(h.held()).toBe(READ);
    await h.keep({ ...READ, at: T0 + 1, ledgerAt: T0 - 1, ledger: 1 });
    expect(h.held()).toEqual({ ...READ, at: T0 + 1 });
  });
  it("a cold instance recalls the newest persisted slot, once, and never over one it holds", async () => {
    const warm = new StocksHold();
    await warm.keep(READ);
    vi.setSystemTime(T0 + 30 * 60_000); // three slots later
    const cold = new StocksHold();
    expect(await cold.recall()).toEqual(READ);
    expect(cold.held()).toEqual(READ);
    // A newer ledger read persists in its own slot, and a later cold start takes the newest.
    const newer = { ...READ, ledgerAt: T0 + 30 * 60_000, at: T0 + 30 * 60_000, ledger: 4.05e9 };
    await warm.keep(newer);
    expect(await new StocksHold().recall()).toEqual(newer);
    // Nothing in the last RECALL_SLOTS slots: no reading, and no second scan.
    vi.setSystemTime(T0 + 30 * 60_000 + RECALL_SLOTS * PERSIST_SLOT_MS);
    const colder = new StocksHold();
    expect(await colder.recall()).toBeNull();
    await warm.keep({ ...newer, ledgerAt: Date.now(), at: Date.now() });
    expect(await colder.recall()).toBeNull(); // recalled once
  });
  it("concurrent first callers share ONE recall", async () => {
    await new StocksHold().keep(READ);
    vi.setSystemTime(T0 + 60_000);
    const cold = new StocksHold();
    const reads = cache.size;
    const [a, b] = await Promise.all([cold.recall(), cold.recall()]);
    expect(a).toEqual(READ);
    expect(b).toEqual(READ);
    expect(cache.size).toBe(reads); // one lookup, which hit
  });
  it("ignores a malformed persisted entry", async () => {
    await new StocksHold().keep({ ...READ, at: NaN } as SupplyStocks); // a reading no reader could use
    expect(await new StocksHold().recall()).toBeNull();
  });
  it("persists only when the ledger part is new: at most once per ledger read", async () => {
    const h = new StocksHold();
    await h.keep(READ);
    const size = cache.size;
    await h.keep({ ...READ, at: T0 + 60_000 }); // a fresh flow, the same ledger
    expect(cache.size).toBe(size);
    await h.keep({ ...READ, ledgerAt: T0 + PERSIST_SLOT_MS, at: T0 + PERSIST_SLOT_MS });
    expect(cache.size).toBe(size + 1);
  });
  it("a data-cache failure never fails a keep or a recall", async () => {
    const h = new StocksHold();
    cacheDown = true;
    await expect(h.keep(READ)).resolves.toBeUndefined();
    expect(h.held()).toBe(READ);
    await expect(new StocksHold().recall()).resolves.toBeNull();
    cacheDown = false;
  });
});
