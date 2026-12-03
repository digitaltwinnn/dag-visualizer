import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A data cache that behaves like one: keyed by the key parts, a hit never calls the function.
const cache = new Map<string, unknown>();
const cacheKeys: string[][] = [];
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    cacheKeys.push(keys);
    const k = keys.join("|");
    if (cache.has(k)) return cache.get(k);
    const v = await fn(); // a throw caches nothing
    cache.set(k, v);
    return v;
  },
}));

import {
  BREAKER_MS, DelegatedStakes, LEDGER_EVERY_MS, STAKE_BATCH, STAKE_EVERY_MS, STAKE_GAP_MS, STAKE_TTL_MS,
  StakeBook, delegatedStakes, stakeBook,
} from "./delegatedStakes";

const L0 = "https://l0.test";
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";
const FOUNDATION = "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U";
const DOR_OWNER = "DAG0o6WSyvc7XfzujwJB1e25mfyzgXoLYDD6wqnk";
const A = [FOUNDATION, KUCOIN, DOR_OWNER];
const stakeInfo = { address: "x", activeDelegatedStakes: [{ amount: 16e14, rewardAmount: 287e12, totalBalance: 0 }], pendingWithdrawals: [{ amount: 1e14, rewardAmount: 1e13, totalBalance: 0 }] };
const noStake = { address: "x", activeDelegatedStakes: [], pendingWithdrawals: [] };
const rewards = { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 };
const T0 = 1_000_000;

beforeEach(() => {
  cache.clear();
  cacheKeys.length = 0;
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Every request the fake L0 answered, by path. */
const paths = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => new URL(String(c[0])).pathname);

describe("the instance's one gateway and stake book", () => {
  it("exist as module singletons, the book reading through the gateway", () => {
    expect(delegatedStakes).toBeInstanceOf(DelegatedStakes);
    expect(stakeBook).toBeInstanceOf(StakeBook);
    expect(delegatedStakes.breakerOpenUntil()).toBeNull();
  });
});

describe("the ledger read — at most once every 10 minutes", () => {
  it("asks rewards-info once across many calls within the interval, and again after it", async () => {
    const f = vi.fn(async (_u: string) => rewards);
    const g = new DelegatedStakes();
    expect(await g.ledgerIfDue(f, null, L0)).toEqual({ body: rewards, at: T0 });
    for (let i = 0; i < 20; i++) {
      vi.setSystemTime(T0 + i * 25_000); // a poll every 25 s for most of the interval
      expect(await g.ledgerIfDue(f, null, L0)).toBeNull();
    }
    expect(f).toHaveBeenCalledTimes(1);
    expect(paths(f)).toEqual(["/delegated-stakes/rewards-info"]);
    vi.setSystemTime(T0 + LEDGER_EVERY_MS);
    expect(await g.ledgerIfDue(f, null, L0)).not.toBeNull();
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("shares one request between concurrent callers", async () => {
    const f = vi.fn(async (_u: string) => rewards);
    const g = new DelegatedStakes();
    const [a, b] = await Promise.all([g.ledgerIfDue(f, null, L0), g.ledgerIfDue(f, null, L0)]);
    expect(a).toEqual(b);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("a failed read counts: the next is not asked before the interval", async () => {
    const f = vi.fn(async (u: string) => { throw new Error(`503 ${u}`); });
    const g = new DelegatedStakes();
    await expect(g.ledgerIfDue(f, null, L0)).rejects.toThrow("503");
    vi.setSystemTime(T0 + LEDGER_EVERY_MS - 1);
    expect(await g.ledgerIfDue(f, null, L0)).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    expect(g.breakerOpenUntil()).toBeNull(); // a 503 is not a limiter's refusal
  });
  it("a reading the caller holds that is younger than the interval is not re-read (a cold start's recalled one)", async () => {
    const f = vi.fn(async (_u: string) => rewards);
    const g = new DelegatedStakes();
    expect(await g.ledgerIfDue(f, T0 - LEDGER_EVERY_MS + 60_000, L0)).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(await g.ledgerIfDue(f, T0 - LEDGER_EVERY_MS, L0)).not.toBeNull();
  });
});

describe("the breaker — one for the whole path", () => {
  it("a 403 opens it for 60 minutes: nothing on the path is asked; then one request is allowed, and a second 403 re-opens it", async () => {
    const f = vi.fn(async (u: string): Promise<unknown> => { throw new Error(`403 ${u}`); });
    const g = new DelegatedStakes();
    await expect(g.ledgerIfDue(f, null, L0)).rejects.toThrow();
    expect(g.breakerOpenUntil()).toBe(T0 + BREAKER_MS);
    for (const dt of [LEDGER_EVERY_MS, 30 * 60_000, BREAKER_MS - 1]) {
      vi.setSystemTime(T0 + dt);
      expect(await g.ledgerIfDue(f, null, L0)).toBeNull();
      await expect(g.stakeInfo(KUCOIN, f, L0)).rejects.toThrow("breaker open");
    }
    expect(f).toHaveBeenCalledTimes(1);
    vi.setSystemTime(T0 + BREAKER_MS);
    expect(g.breakerOpenUntil()).toBeNull();
    await expect(g.stakeInfo(KUCOIN, f, L0)).rejects.toThrow(); // the one allowed request — refused again
    expect(f).toHaveBeenCalledTimes(2);
    expect(g.breakerOpenUntil()).toBe(T0 + 2 * BREAKER_MS);
    await expect(g.stakeInfo(KUCOIN, f, L0)).rejects.toThrow("breaker open");
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("a 429 on a wallet's stake opens it for the ledger too", async () => {
    const g = new DelegatedStakes();
    await expect(g.stakeInfo(KUCOIN, async (u) => { throw new Error(`429 ${u}`); }, L0)).rejects.toThrow();
    const f = vi.fn(async (_u: string) => rewards);
    vi.setSystemTime(T0 + LEDGER_EVERY_MS);
    expect(await g.ledgerIfDue(f, null, L0)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("a book does not start while it is open", async () => {
    const g = new DelegatedStakes();
    await expect(g.stakeInfo(KUCOIN, async (u) => { throw new Error(`403 ${u}`); }, L0)).rejects.toThrow();
    const book = new StakeBook(g);
    vi.setSystemTime(T0 + STAKE_EVERY_MS);
    const f = vi.fn(async () => noStake);
    expect(book.refresh(A, f, L0)).toBeNull();
    vi.setSystemTime(T0 + BREAKER_MS);
    expect(book.refresh(A, f, L0)).not.toBeNull();
  });
});

describe("StakeBook — the stake, read rarely and gently", () => {
  /** A book past its first interval, on its own gateway. */
  const ready = (g = new DelegatedStakes()) => {
    const b = new StakeBook(g);
    vi.setSystemTime(Date.now() + STAKE_EVERY_MS);
    return b;
  };

  it("a fresh book waits one whole interval before its first refresh: no burst at boot", () => {
    const f = vi.fn(async () => noStake);
    const book = new StakeBook(new DelegatedStakes());
    expect(book.refresh(A, f, L0)).toBeNull();
    vi.setSystemTime(T0 + STAKE_EVERY_MS - 1);
    expect(book.refresh(A, f, L0)).toBeNull();
    expect(f).not.toHaveBeenCalled();
    vi.setSystemTime(T0 + STAKE_EVERY_MS);
    expect(book.refresh(A, f, L0)).not.toBeNull();
  });
  it("makes 2 requests a refresh, one at a time, at least a second apart", async () => {
    const at: number[] = [];
    let live = 0, peak = 0;
    const getJson = vi.fn(async (_u: string) => {
      at.push(Date.now()); live++; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 50));
      live--;
      return stakeInfo;
    });
    const book = ready();
    const run = book.refresh(A, getJson, L0)!;
    expect(book.refresh(A, getJson, L0)).toBeNull(); // one in flight
    await vi.runAllTimersAsync();
    await run;
    expect(STAKE_BATCH).toBe(2);
    expect(getJson.mock.calls.map((c) => c[0])).toEqual(A.slice(0, 2).map((a) => `${L0}/delegated-stakes/${a}/info`));
    expect(peak).toBe(1);
    expect(at[1]! - at[0]!).toBeGreaterThanOrEqual(50 + STAKE_GAP_MS);
    expect(STAKE_GAP_MS).toBeGreaterThanOrEqual(1000);
    expect(book.get(FOUNDATION)).toMatchObject({ staked: expect.closeTo(16e6, 4), accrued: expect.closeTo(2.87e6, 4), unbonding: expect.closeTo(1.1e6, 4) });
    expect(book.get(DOR_OWNER)).toBeNull(); // the rest waits for the next refresh
    expect(cacheKeys[0]).toEqual(["stake-info-v2", FOUNDATION, String(Math.floor(Date.now() / STAKE_TTL_MS))]);
  });
  it("starts at most one refresh per 10 minutes; a cold book fills over several", async () => {
    const getJson = vi.fn(async () => noStake);
    const book = ready();
    const first = book.refresh(A, getJson, L0)!;
    await vi.runAllTimersAsync();
    await first;
    expect(getJson).toHaveBeenCalledTimes(2);
    expect(book.due(A)).toEqual([DOR_OWNER]);
    vi.setSystemTime(Date.now() + STAKE_EVERY_MS - 2 * STAKE_GAP_MS);
    expect(book.refresh(A, getJson, L0)).toBeNull(); // the floor holds
    vi.setSystemTime(Date.now() + 2 * STAKE_GAP_MS);
    const second = book.refresh(A, getJson, L0)!;
    await vi.runAllTimersAsync();
    await second;
    expect(getJson).toHaveBeenCalledTimes(3);
    expect(book.due(A)).toEqual([]);
  });
  it("a cache hit serves without a request and without a wait; a reading stands 24 hours", async () => {
    const getJson = vi.fn(async () => noStake);
    const warm = ready();
    const w = warm.refresh([KUCOIN], getJson, L0)!; // warms the shared data cache
    await vi.runAllTimersAsync();
    await w;
    const readAt = warm.get(KUCOIN)!.at;
    getJson.mockClear();
    const fresh = ready(); // another instance, the same data cache
    await fresh.refresh([KUCOIN], getJson, L0);
    expect(getJson).not.toHaveBeenCalled();
    expect(fresh.get(KUCOIN)).toEqual({ staked: 0, accrued: 0, unbonding: 0, at: readAt }); // the cached reading's own time
    expect(STAKE_TTL_MS).toBe(24 * 3_600_000);
    expect(warm.due([KUCOIN])).toEqual([]);
    vi.setSystemTime(readAt + STAKE_TTL_MS);
    expect(warm.due([KUCOIN])).toEqual([KUCOIN]);
  });
  it("a refusal ends the refresh, keeps the last value and is never cached; it opens the breaker", async () => {
    const g = new DelegatedStakes();
    const book = ready(g);
    const ok = vi.fn(async () => noStake);
    const warm = book.refresh([KUCOIN], ok, L0)!;
    await vi.runAllTimersAsync();
    await warm;
    vi.setSystemTime(2 * STAKE_TTL_MS + STAKE_EVERY_MS); // a new bucket: every wallet is due and a miss
    const blocked = vi.fn(async (u: string) => { throw new Error(`403 ${u}`); });
    const run = book.refresh([KUCOIN, FOUNDATION], blocked, L0)!;
    await vi.runAllTimersAsync();
    await run;
    expect(blocked).toHaveBeenCalledTimes(1); // the first refusal ends it
    expect(book.get(KUCOIN)).toMatchObject({ staked: 0 }); // the last value stands
    expect(cache.has(["stake-info-v2", KUCOIN, "2"].join("|"))).toBe(false); // nothing cached for the new bucket
    expect(g.breakerOpenUntil()).not.toBeNull();
  });
  it("a failure other than a refusal is cached for the bucket as unread: not asked again until it turns", async () => {
    const broken = vi.fn(async (u: string) => { throw new Error(`500 ${u}`); });
    const book = ready();
    const run = book.refresh([KUCOIN], broken, L0)!;
    await vi.runAllTimersAsync();
    await run;
    expect(book.get(KUCOIN)).toBeNull(); // unread, never a zero
    expect(book.due([KUCOIN])).toEqual([]); // not due again in this bucket
    expect(cache.get(["stake-info-v2", KUCOIN, String(Math.floor(Date.now() / STAKE_TTL_MS))].join("|"))).toMatchObject({ unread: true });
    const other = ready(); // another instance hits the cached failure: no request
    await other.refresh([KUCOIN], broken, L0);
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
