import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BREAKER_MS, DelegatedStakes, LEDGER_EVERY_MS, PathRefused, STAKE_BATCH, STAKE_GAP_MS, delegatedStakes } from "./delegatedStakes";

const L0 = "https://l0.test";
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";
const FOUNDATION = "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U";
const stakeInfo = { address: "x", activeDelegatedStakes: [{ amount: 16e14, rewardAmount: 287e12, totalBalance: 0 }], pendingWithdrawals: [{ amount: 1e14, rewardAmount: 1e13, totalBalance: 0 }] };
const noStake = { address: "x", activeDelegatedStakes: [], pendingWithdrawals: [] };
const rewards = { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 };
const T0 = 1_000_000;

beforeEach(() => {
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

describe("the instance's one gateway", () => {
  it("exists as a module singleton, its breaker closed", () => {
    expect(delegatedStakes).toBeInstanceOf(DelegatedStakes);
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
      await expect(g.stake(KUCOIN, f, L0)).rejects.toThrow("breaker open");
    }
    expect(f).toHaveBeenCalledTimes(1);
    vi.setSystemTime(T0 + BREAKER_MS);
    expect(g.breakerOpenUntil()).toBeNull();
    await expect(g.stake(KUCOIN, f, L0)).rejects.toThrow(); // the one allowed request — refused again
    expect(f).toHaveBeenCalledTimes(2);
    expect(g.breakerOpenUntil()).toBe(T0 + 2 * BREAKER_MS);
    await expect(g.stake(KUCOIN, f, L0)).rejects.toThrow("breaker open");
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("a 429 on a wallet's stake opens it for the ledger too", async () => {
    const g = new DelegatedStakes();
    await expect(g.stake(KUCOIN, async (u) => { throw new Error(`429 ${u}`); }, L0)).rejects.toThrow();
    const f = vi.fn(async (_u: string) => rewards);
    vi.setSystemTime(T0 + LEDGER_EVERY_MS);
    expect(await g.ledgerIfDue(f, null, L0)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it("a stored refusal holds the path as its own would: `holdFrom`", async () => {
    const g = new DelegatedStakes();
    g.holdFrom(T0 - 10 * 60_000);
    expect(g.breakerOpenUntil()).toBe(T0 + BREAKER_MS - 10 * 60_000);
    const f = vi.fn(async () => noStake);
    await expect(g.stake(KUCOIN, f, L0)).rejects.toBeInstanceOf(PathRefused);
    expect(f).not.toHaveBeenCalled();
    g.holdFrom(T0 - 2 * BREAKER_MS); // an older refusal never shortens the hold
    expect(g.breakerOpenUntil()).toBe(T0 + BREAKER_MS - 10 * 60_000);
  });
});

describe("a wallet's stake — one request, parsed", () => {
  it("sums principal, accrued rewards and unbonding withdrawals, in $DAG", async () => {
    const f = vi.fn(async (_u: string) => stakeInfo);
    const got = await new DelegatedStakes().stake(FOUNDATION, f, L0);
    expect(f.mock.calls.map((c) => c[0])).toEqual([`${L0}/delegated-stakes/${FOUNDATION}/info`]);
    expect(got).toEqual({ staked: expect.closeTo(16e6, 4), accrued: expect.closeTo(2.87e6, 4), unbonding: expect.closeTo(1.1e6, 4) });
    expect(await new DelegatedStakes().stake(KUCOIN, async () => noStake, L0)).toEqual({ staked: 0, accrued: 0, unbonding: 0 });
  });
  it("a malformed answer throws (never a zero), and is no refusal", async () => {
    const g = new DelegatedStakes();
    await expect(g.stake(KUCOIN, async () => ({ address: "x" }), L0)).rejects.toThrow("malformed");
    await expect(g.stake(KUCOIN, async () => ({ activeDelegatedStakes: [{ amount: "x", rewardAmount: 1 }], pendingWithdrawals: [] }), L0)).rejects.toThrow("not an amount");
    expect(g.breakerOpenUntil()).toBeNull();
  });
  it("the sampler's pace: 2 requests a run, at least a second apart", () => {
    expect(STAKE_BATCH).toBe(2);
    expect(STAKE_GAP_MS).toBeGreaterThanOrEqual(1000);
  });
});
