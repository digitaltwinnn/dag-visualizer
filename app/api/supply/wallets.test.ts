import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));

import { LOCKED_ADDRESSES, TEAM_WALLETS } from "@/src/data/supplyFacts";
import type { MetagraphWallet } from "@/src/data/holderGroups";
import { POOL, datumOf, pooled, readHolderWallets, readMetagraphWallets, readWallets, walletSeeds } from "./wallets";

const BE = "https://be.test", L0 = "https://l0.test";
const HOSTS = { be: BE, l0: L0 };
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

describe("readWallets", () => {
  it("reads every balance, and the stake only of a wallet a group's staked tank counts", async () => {
    const getJson = vi.fn(async (u: string) => {
      if (u.endsWith("/balance")) return balance(u.includes(KUCOIN) ? "50008429474927300" : 899982110000000);
      if (u === `${L0}/delegated-stakes/${FOUNDATION}/info`) return stakeInfo;
      return noStake;
    });
    const seeds = [
      { address: FOUNDATION, label: "Team Foundation", meta: null },
      { address: KUCOIN, label: "Kucoin Exchange", meta: null },
      { address: LATTICE, label: "Lattice Treasury", meta: null },
      { address: LOCKED_ADDRESSES[1]!, label: null, meta: null },
    ];
    const got = await readWallets(seeds, getJson, HOSTS);
    const stakeReads = getJson.mock.calls.map((c) => c[0]).filter((u) => u.includes("delegated-stakes"));
    expect(stakeReads).toEqual([`${L0}/delegated-stakes/${FOUNDATION}/info`, `${L0}/delegated-stakes/${KUCOIN}/info`]);
    expect(got[0]).toMatchObject({ address: FOUNDATION, label: "Team Foundation", liquid: 8999821.1 });
    expect(got[0]!.staked).toBeCloseTo(16e6, 4);
    expect(got[0]!.accrued).toBeCloseTo(2.87e6, 4);
    expect(got[0]!.unbonding).toBeCloseTo(1.1e6, 4);
    expect(got[1]).toMatchObject({ staked: 0, accrued: 0, unbonding: 0 });
    expect(got[1]!.liquid).toBeCloseTo(500084294.749273, 2);
    expect(got[2]).toMatchObject({ liquid: 8999821.1, staked: null }); // Community's: no stake read
    expect(got[3]).toMatchObject({ liquid: 8999821.1, staked: null }); // locked: no stake read
  });
  it("a failed or malformed read is a null in its own reading, never a 0", async () => {
    const getJson = async (u: string) => {
      if (u.includes(KUCOIN) && u.endsWith("/balance")) throw new Error("503");
      if (u.endsWith("/balance")) return balance("bad");
      if (u.includes(FOUNDATION)) return { address: "x" };
      return noStake;
    };
    const got = await readWallets([{ address: KUCOIN, label: "Kucoin Exchange", meta: null }, { address: FOUNDATION, label: "Team Foundation", meta: null }], getJson, HOSTS);
    expect(got[0]).toMatchObject({ liquid: null, staked: 0 });
    expect(got[1]).toMatchObject({ liquid: null, staked: null, accrued: null, unbonding: null });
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
