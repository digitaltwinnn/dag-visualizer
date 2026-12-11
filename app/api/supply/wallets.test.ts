import { beforeEach, describe, expect, it, vi } from "vitest";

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
import { POOL, datumOf, pooled, readHolderWallets, readMetagraphWallets, readStakeWanted, readWallets, stakeWanted, walletSeeds, withStakes } from "./wallets";

beforeEach(() => { cache.clear(); cacheKeys.length = 0; });

const BE = "https://be.test";
const DOR = "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM";
const SWAP = "DAG7X5idd4aLfp4XC6WQdG1eDfR3LGPVEwtUUB2W";
const DOR_OWNER = "DAG0o6WSyvc7XfzujwJB1e25mfyzgXoLYDD6wqnk";
const SWAP_OWNER = "DAG1AfmXNYCbjutqSzoSvEap76erpZZE42sPzvEg";
const SWAP_STAKING = "DAG6w5m3bBG1VQKRyJdULzTGWT3azidb5w7eoHrb";
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";
const FOUNDATION = "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U";
const LATTICE = "DAG4nBMH7KwFAnpfB6VaFRaKEwACNSidzeMuPtgV";

const balance = (datum: number | string) => ({ data: { ordinal: 1, balance: datum, address: "x" } });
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

describe("readStakeWanted — the sampler's queue", () => {
  const be = "https://be-mainnet.constellationnetwork.io";
  it("names the stake queue without reading a balance or a stake, and says when the list is short", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const asked: string[] = [];
    const getJson = (labelsDown: boolean) => async (u: string) => {
      asked.push(u);
      if (u.includes("dagscan")) {
        if (labelsDown) throw new Error("503");
        return { matchCount: 0, holders: [] };
      }
      if (u.startsWith(`${be}/currency/`)) return { data: [{ ownerAddress: DOR_OWNER }] };
      throw new Error(`unexpected ${u}`);
    };
    expect((await readStakeWanted([DOR], getJson(true))).complete).toBe(false); // the labels unread: a short list
    const whole = await readStakeWanted([DOR], getJson(false));
    expect(whole).toEqual({ wanted: [...TEAM_WALLETS.map((w) => w.address), DOR_OWNER], complete: true });
    expect(asked.some((u) => u.endsWith("/balance"))).toBe(false);
    err.mockRestore();
  });
});
