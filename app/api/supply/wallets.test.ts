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

import { LOCKED_ADDRESSES, TEAM_WALLETS } from "@/src/data/supplyFacts";
import type { MetagraphWallet } from "@/src/data/holderGroups";
import { POOL, STAKE_BATCH, STAKE_GAP_MS, STAKE_RETRY_MS, STAKE_TTL_MS, StakeBook, datumOf, pooled, readHolderWallets, readMetagraphWallets, readWallets, stakeWanted, walletSeeds, withStakes } from "./wallets";

beforeEach(() => { cache.clear(); cacheKeys.length = 0; });

const BE = "https://be.test", L0 = "https://l0.test";
const DOR = "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM";
const SWAP = "DAG7X5idd4aLfp4XC6WQdG1eDfR3LGPVEwtUUB2W";
const DOR_OWNER = "DAG0o6WSyvc7XfzujwJB1e25mfyzgXoLYDD6wqnk";
const SWAP_OWNER = "DAG1AfmXNYCbjutqSzoSvEap76erpZZE42sPzvEg";
const SWAP_STAKING = "DAG6w5m3bBG1VQKRyJdULzTGWT3azidb5w7eoHrb";
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";
const FOUNDATION = "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U";
const LATTICE = "DAG4nBMH7KwFAnpfB6VaFRaKEwACNSidzeMuPtgV";

const balance = (datum: number | string) => ({ data: { ordinal: 1, balance: datum, address: "x" } });
const stakeInfo = { address: "x", activeDelegatedStakes: [{ amount: 16e14, rewardAmount: 287e12, totalBalance: 0 }], pendingWithdrawals: [{ amount: 1e14, rewardAmount: 1e13, totalBalance: 0 }] };
const noStake = { address: "x", activeDelegatedStakes: [], pendingWithdrawals: [] };

describe("datumOf", () => {
  it("reads a datum number or a numeric string as $DAG, and nothing else", () => {
    expect(datumOf(899982110000000)).toBeCloseTo(8999821.1, 4);
    expect(datumOf("50008429474927300")).toBeCloseTo(500084294.749273, 2);
    for (const v of [null, undefined, "x", -1, "1.5", Infinity]) expect(datumOf(v)).toBeNull();
  });
});

describe("pooled", () => {
  it("never has more than the limit in flight, and settles each task on its own", async () => {
    let live = 0, peak = 0;
    const tasks = Array.from({ length: 20 }, (_, i) => async () => {
      live++; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 1));
      live--;
      if (i === 3) throw new Error("no");
      return i;
    });
    const got = await pooled(tasks);
    expect(peak).toBe(POOL);
    expect(got[3]!.status).toBe("rejected");
    expect(got[5]).toEqual({ status: "fulfilled", value: 5 });
  });
});

describe("readMetagraphWallets", () => {
  it("reads each network's owner and staking wallet off its newest record", async () => {
    const getJson = vi.fn(async (u: string) => {
      if (u === `${BE}/currency/${DOR}/snapshots?limit=1`) return { data: [{ ordinal: 9, ownerAddress: DOR_OWNER, stakingAddress: null }] };
      if (u === `${BE}/currency/${SWAP}/snapshots?limit=1`) return { data: [{ ordinal: 9, ownerAddress: SWAP_OWNER, stakingAddress: SWAP_STAKING }] };
      throw new Error(`404 ${u}`);
    });
    expect(await readMetagraphWallets([DOR, SWAP, "DAG7ChnhUF7uKgn8tXy45aj4zn9AFuhaZr8VXY43"], getJson, BE)).toEqual({
      wallets: [
        { netId: DOR, role: "owner", address: DOR_OWNER },
        { netId: SWAP, role: "owner", address: SWAP_OWNER },
        { netId: SWAP, role: "staking", address: SWAP_STAKING },
      ],
      unread: [], // a 404 is a network with no record: it publishes neither
    });
  });
  it("names a network whose read failed, and keeps the others", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const getJson = async (u: string) => (u.includes(SWAP) ? Promise.reject(new Error(`503 ${u}`)) : { data: [{ ownerAddress: DOR_OWNER }] });
    expect(await readMetagraphWallets([DOR, SWAP], getJson, BE)).toEqual({ wallets: [{ netId: DOR, role: "owner", address: DOR_OWNER }], unread: [SWAP] });
    err.mockRestore();
  });
});

describe("walletSeeds", () => {
  it("lists every wallet once: the team list, the metagraph wallets, the labelled ones, the locked set", () => {
    const metas: MetagraphWallet[] = [
      { netId: DOR, role: "owner", address: DOR_OWNER },
      { netId: DOR, role: "staking", address: DOR_OWNER }, // one wallet, two roles: read once
    ];
    const seeds = walletSeeds([{ address: KUCOIN, label: "Kucoin Exchange" }, { address: TEAM_WALLETS[0]!.address, label: "Treasury" }], metas);
    expect(seeds.length).toBe(TEAM_WALLETS.length + 1 + 1 + LOCKED_ADDRESSES.length);
    expect(seeds.find((s) => s.address === DOR_OWNER)).toEqual({ address: DOR_OWNER, label: null, meta: metas[0] });
    expect(seeds.find((s) => s.address === TEAM_WALLETS[0]!.address)?.label).toBe("Treasury");
    expect(walletSeeds(null, []).every((s) => s.label === null)).toBe(true);
  });
});

describe("the stake queue's order", () => {
  it("reads the team's nine, then Team Foundation's wallets, then exchanges, the bridge and the metagraphs", () => {
    const BRIDGE = "DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge";
    const metas: MetagraphWallet[] = [{ netId: DOR, role: "owner", address: DOR_OWNER }];
    const labels = [
      { address: LATTICE, label: "Lattice Treasury" },
      { address: KUCOIN, label: "Kucoin Exchange" },
      { address: BRIDGE, label: "Bridge Cold Wallet" },
      { address: FOUNDATION, label: "Team Foundation" },
    ];
    const seeds = walletSeeds(labels, metas);
    const want = stakeWanted(seeds);
    expect(want.slice(0, TEAM_WALLETS.length)).toEqual(TEAM_WALLETS.map((w) => w.address));
    expect(want.slice(TEAM_WALLETS.length)).toEqual([FOUNDATION, KUCOIN, BRIDGE, DOR_OWNER]);
    expect(seeds.length).toBe(TEAM_WALLETS.length + 4 + 1 + LOCKED_ADDRESSES.length); // each wallet still once
  });
});

describe("readWallets", () => {
  it("reads every balance from the block explorer and never a stake", async () => {
    const getJson = vi.fn(async (u: string) => balance(u.includes(KUCOIN) ? "50008429474927300" : 899982110000000));
    const seeds = [
      { address: FOUNDATION, label: "Team Foundation", meta: null },
      { address: KUCOIN, label: "Kucoin Exchange", meta: null },
    ];
    const got = await readWallets(seeds, getJson, BE);
    expect(getJson.mock.calls.map((c) => c[0])).toEqual([`${BE}/addresses/${FOUNDATION}/balance`, `${BE}/addresses/${KUCOIN}/balance`]);
    expect(got[0]).toEqual({ address: FOUNDATION, label: "Team Foundation", meta: null, liquid: 8999821.1, staked: null, accrued: null, unbonding: null, stakeAt: null });
    expect(got[1]!.liquid).toBeCloseTo(500084294.749273, 2);
  });
  it("a failed or malformed balance is a null in its own reading, never a 0", async () => {
    const getJson = async (u: string) => {
      if (u.includes(KUCOIN)) throw new Error("503");
      return balance("bad");
    };
    const got = await readWallets([{ address: KUCOIN, label: "Kucoin Exchange", meta: null }, { address: FOUNDATION, label: "Team Foundation", meta: null }], getJson, BE);
    expect(got.map((w) => w.liquid)).toEqual([null, null]);
  });
});

describe("stakeWanted and withStakes", () => {
  const seeds = [
    { address: FOUNDATION, label: "Team Foundation", meta: null },
    { address: KUCOIN, label: "Kucoin Exchange", meta: null },
    { address: LATTICE, label: "Lattice Treasury", meta: null },
    { address: LOCKED_ADDRESSES[1]!, label: null, meta: null },
    { address: DOR_OWNER, label: null, meta: { netId: DOR, role: "owner" as const, address: DOR_OWNER } },
  ];
  it("wants the stake of a team, exchange, bridge or metagraph wallet only", () => {
    expect(stakeWanted(seeds)).toEqual([FOUNDATION, KUCOIN, DOR_OWNER]);
  });
  it("fills a wanted wallet's stake and its time from the book, and leaves the rest unread", () => {
    const book = { get: (a: string) => (a === FOUNDATION ? { staked: 16, accrued: 2, unbonding: 1, at: 7 } : null) };
    const wallets = seeds.map((x) => ({ ...x, liquid: 1, staked: null, accrued: null, unbonding: null, stakeAt: null }));
    const got = withStakes(wallets, stakeWanted(seeds), book);
    expect(got[0]).toMatchObject({ staked: 16, accrued: 2, unbonding: 1, stakeAt: 7 });
    expect(got[1]).toMatchObject({ staked: null, stakeAt: null });
    expect(withStakes(wallets, [], book)[0]!.staked).toBeNull(); // not wanted: no stake, whatever the book holds
  });
});

describe("StakeBook — the stake, read rarely and gently", () => {
  beforeEach(() => { cache.clear(); cacheKeys.length = 0; vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
  afterEach(() => vi.useRealTimers());
  const A = [FOUNDATION, KUCOIN, DOR_OWNER];

  it("reads one wallet at a time, at least the gap apart, and nothing in parallel", async () => {
    const at: number[] = [];
    let live = 0, peak = 0;
    const getJson = vi.fn(async (_u: string) => {
      at.push(Date.now()); live++; peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 50));
      live--;
      return stakeInfo;
    });
    const book = new StakeBook();
    const run = book.refresh(A, getJson, L0)!;
    expect(book.refresh(A, getJson, L0)).toBeNull(); // one in flight
    await vi.runAllTimersAsync();
    await run;
    expect(getJson.mock.calls.map((c) => c[0])).toEqual(A.map((a) => `${L0}/delegated-stakes/${a}/info`));
    expect(peak).toBe(1);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(50 + STAKE_GAP_MS);
    expect(book.get(FOUNDATION)).toMatchObject({ staked: expect.closeTo(16e6, 4), accrued: expect.closeTo(2.87e6, 4), unbonding: expect.closeTo(1.1e6, 4) });
    expect(book.get(FOUNDATION)!.at).toBeGreaterThanOrEqual(1_000_000); // when its request answered
    expect(cacheKeys[0]).toEqual(["stake-info-v1", FOUNDATION, String(Math.floor(1_000_000 / STAKE_TTL_MS))]);
  });
  it("a cache hit serves without a request and without a wait", async () => {
    const getJson = vi.fn(async () => noStake);
    const warm = new StakeBook().refresh(A, getJson, L0)!; // warms the shared data cache
    await vi.runAllTimersAsync();
    await warm;
    getJson.mockClear();
    const fresh = new StakeBook(); // another instance, the same data cache
    await fresh.refresh(A, getJson, L0);
    expect(getJson).not.toHaveBeenCalled();
    expect(fresh.get(KUCOIN)).toEqual({ staked: 0, accrued: 0, unbonding: 0, at: 1_000_000 + STAKE_GAP_MS }); // the cached reading's own time
  });
  it("is due again only after six hours, and starts at most one refresh per retry gap", async () => {
    const getJson = vi.fn(async () => noStake);
    const book = new StakeBook();
    const first = book.refresh(A, getJson, L0)!;
    await vi.runAllTimersAsync();
    await first;
    expect(book.due(A)).toEqual([]);
    expect(book.refresh(A, getJson, L0)).toBeNull(); // nothing due
    vi.setSystemTime(1_000_000 + STAKE_TTL_MS + 10 * STAKE_GAP_MS);
    expect(book.due(A)).toEqual(A);
  });
  it("a failed read keeps the last value; a limiter's 403 ends the refresh", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const book = new StakeBook();
    const ok = vi.fn(async () => noStake);
    const warm = book.refresh(A, ok, L0)!;
    await vi.runAllTimersAsync();
    await warm;
    vi.setSystemTime(2 * STAKE_TTL_MS + STAKE_RETRY_MS); // a new bucket: every wallet is due and a miss
    const blocked = vi.fn(async (u: string) => { throw new Error(`403 ${u}`); });
    const run = book.refresh(A, blocked, L0)!;
    await vi.runAllTimersAsync();
    await run;
    expect(blocked).toHaveBeenCalledTimes(1); // the first refusal ends it
    expect(book.get(KUCOIN)).toEqual({ staked: 0, accrued: 0, unbonding: 0, at: 1_000_000 + STAKE_GAP_MS }); // the last value stands
    expect(book.refresh(A, ok, L0)).toBeNull(); // and the next waits its turn
    vi.restoreAllMocks();
  });
  it("a failure other than a limiter's is cached for the bucket as unread: not asked again until it turns", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = vi.fn(async (u: string) => { throw new Error(`500 ${u}`); });
    const book = new StakeBook();
    const run = book.refresh([KUCOIN], broken, L0)!;
    await vi.runAllTimersAsync();
    await run;
    expect(book.get(KUCOIN)).toBeNull(); // unread, never a zero
    expect(book.due([KUCOIN])).toEqual([]); // not due again in this bucket
    expect(cache.get(["stake-info-v1", KUCOIN, String(Math.floor(1_000_000 / STAKE_TTL_MS))].join("|"))).toMatchObject({ unread: true });
    // Another instance hits the cached failure: no request.
    const other = new StakeBook();
    await other.refresh([KUCOIN], broken, L0);
    expect(broken).toHaveBeenCalledTimes(1);
    // A limiter's refusal is not cached: the next bucket's book asks again.
    const limited = vi.fn(async (u: string) => { throw new Error(`429 ${u}`); });
    vi.setSystemTime(STAKE_TTL_MS * 3);
    await new StakeBook().refresh([KUCOIN], limited, L0);
    expect([...cache.values()].filter((v) => (v as { unread?: true }).unread).length).toBe(1);
    vi.restoreAllMocks();
  });
  it("makes at most STAKE_BATCH requests a refresh: a cold book fills over several refreshes", async () => {
    const many = Array.from({ length: STAKE_BATCH + 5 }, (_, i) => `DAG${String(i).padStart(37, "w")}`);
    const getJson = vi.fn(async () => noStake);
    const book = new StakeBook();
    const first = book.refresh(many, getJson, L0)!;
    await vi.runAllTimersAsync();
    await first;
    expect(getJson).toHaveBeenCalledTimes(STAKE_BATCH);
    expect(book.due(many).length).toBe(5);
    expect(book.refresh(many, getJson, L0)).toBeNull(); // the next waits the retry gap
    vi.setSystemTime(Date.now() + STAKE_RETRY_MS);
    const second = book.refresh(many, getJson, L0)!;
    await vi.runAllTimersAsync();
    await second;
    expect(getJson).toHaveBeenCalledTimes(STAKE_BATCH + 5);
    expect(book.due(many)).toEqual([]);
  });
  it("a wallet with no reading and a failed read stays unread", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const book = new StakeBook();
    const run = book.refresh([KUCOIN], async () => { throw new Error("503 x"); }, L0)!;
    await vi.runAllTimersAsync();
    await run;
    expect(book.get(KUCOIN)).toBeNull();
    vi.restoreAllMocks();
  });
});

describe("readHolderWallets", () => {
  const be = "https://be-mainnet.constellationnetwork.io";
  it("reads the labels unavailable rather than failing when DAGScan does", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const getJson = async (u: string) => {
      if (u.includes("dagscan")) throw new Error("503");
      if (u.startsWith(`${be}/currency/`)) return { data: [{ ownerAddress: DOR_OWNER }] };
      if (u.endsWith("/balance")) return balance(1e8);
      return noStake;
    };
    const r = await readHolderWallets([DOR], getJson);
    expect(r.labelsOk).toBe(false);
    expect(r.stakeWanted).toEqual([...TEAM_WALLETS.map((w) => w.address), DOR_OWNER]);
    expect(r.metagraphs).toEqual([{ netId: DOR, role: "owner", address: DOR_OWNER }]);
    expect(r.wallets.length).toBe(TEAM_WALLETS.length + 1 + LOCKED_ADDRESSES.length);
    expect(r.wallets.every((w) => w.label === null && w.liquid === 1)).toBe(true);
    err.mockRestore();
  });
  it("fails the pass when no balance landed at all", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(readHolderWallets([], () => Promise.reject(new Error("down")))).rejects.toThrow();
    err.mockRestore();
  });
});
