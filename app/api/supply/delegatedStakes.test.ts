import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DelegatedStakes, PathRefused, STAKE_BATCH, STAKE_GAP_MS, delegatedStakes } from "./delegatedStakes";
import { BREAKER_MS } from "./stakeStore";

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

describe("the ledger read — one request, as L0 sent it", () => {
  it("asks rewards-info once per call and answers its body (the sampler's pace is the sampler's)", async () => {
    const f = vi.fn(async (_u: string) => rewards);
    const g = new DelegatedStakes();
    expect(await g.ledger(f, L0)).toEqual(rewards);
    expect(paths(f)).toEqual(["/delegated-stakes/rewards-info"]);
  });
  it("a failed read throws, and is no refusal", async () => {
    const g = new DelegatedStakes();
    await expect(g.ledger(async (u) => { throw new Error(`503 ${u}`); }, L0)).rejects.toThrow("503");
    expect(g.breakerOpenUntil()).toBeNull(); // a 503 is not a limiter's refusal
  });
});

describe("the breaker — one for the whole path", () => {
  it("a 403 opens it for 60 minutes: nothing on the path is asked; then one request is allowed, and a second 403 re-opens it", async () => {
    const f = vi.fn(async (u: string): Promise<unknown> => { throw new Error(`403 ${u}`); });
    const g = new DelegatedStakes();
    await expect(g.ledger(f, L0)).rejects.toBeInstanceOf(PathRefused);
    expect(g.breakerOpenUntil()).toBe(T0 + BREAKER_MS);
    for (const dt of [10 * 60_000, 30 * 60_000, BREAKER_MS - 1]) {
      vi.setSystemTime(T0 + dt);
      await expect(g.ledger(f, L0)).rejects.toThrow("breaker open");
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
    vi.setSystemTime(T0 + 10 * 60_000);
    await expect(g.ledger(f, L0)).rejects.toBeInstanceOf(PathRefused);
    expect(f).not.toHaveBeenCalled();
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
