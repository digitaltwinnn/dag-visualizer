import { describe, expect, it } from "vitest";
import { DISAGREE_WORDS, HOLDER_TANKS, READ_TANKS, boundWords, isStakedRewards, isSupplyStocks, lockedHoldings, newerStocks, panelWords, rewardsWords, sharePercent, stockPlanes, supplyTitle, tankReadings, type SupplyStocks } from "./supplyStocks";
import { partitionHolders, type WalletReading } from "./holderGroups";
import { LOCKED_ADDRESSES, STRANDED_STARDUST } from "./supplyFacts";

const S: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, excess: 0.084e9, ledgerAt: 0, total: 3.956e9, circulated: 2.9247e9, at: 0 };

// The excess over the total (ledger − total, the ledger's own pass) is the locked set's balances AND the
// pending withdrawals' rewards and a little escrow: 84M held here, 82M of it the locked set's.
const HELD = 0.082e9;

describe("lockedHoldings", () => {
  it("is the locked set's two kinds summed, and unknown when either was not read", () => {
    expect(lockedHoldings({ noKey: 43e6, frozen: 38e6 })).toBe(81e6);
    expect(lockedHoldings({ noKey: 0, frozen: 0 })).toBe(0);
    expect(lockedHoldings({ noKey: null, frozen: 38e6 })).toBeNull();
    expect(lockedHoldings({ noKey: 43e6, frozen: null })).toBeNull();
    expect(lockedHoldings(null)).toBeNull();
    expect(lockedHoldings(undefined)).toBeNull();
  });
});

describe("stockPlanes", () => {
  it("partitions the ledger once: Locked is the locked set's balances, the rest of the excess is Staked", () => {
    const p = stockPlanes(S, HELD);
    expect(p.liquid).toBe(2.9247e9);
    expect(p.locked).toBe(HELD);
    expect(p.staked).toBeCloseTo(S.total - S.circulated + (S.excess - HELD), 0);
    expect(p.stakedFloor).toBe(false);
    expect(p.liquid + p.staked + p.locked!).toBeCloseTo(S.ledger, 0);
  });
  it("the live figures of 2026-12-09: the queue's rewards land in Staked, Locked is the locked set's own", () => {
    // live-supply-2.json: excess 83,150,999.63; the locked set's balances 43,430,294.88 + 37,818,762.05.
    const live: SupplyStocks = { ledger: 4_039_790_882.28, delegated: 1_001_073_549.85, excess: 83_150_999.63, ledgerAt: 0, total: 3_956_758_457.2, circulated: 2_935_965_939.42, at: 0 };
    const p = stockPlanes(live, lockedHoldings({ noKey: 43_430_294.88, frozen: 37_818_762.05 }));
    expect(p.locked).toBeCloseTo(81_249_056.93, 1);
    expect(p.staked - (live.total - live.circulated)).toBeCloseTo(1_901_942.7, 1); // the queue's 1,896,356.83 rewards and ~5.6K
  });
  it("without the locked set's balances Locked is not read and Staked is the total's part, a floor", () => {
    const p = stockPlanes(S, null);
    expect(p.locked).toBeNull();
    expect(p.staked).toBeCloseTo(S.total - S.circulated, 0);
    expect(p.stakedFloor).toBe(true);
  });
  it("never returns a negative plane", () => {
    const p = stockPlanes({ ...S, circulated: 3.99e9 }, HELD); // readings taken apart
    expect(p.staked).toBeGreaterThanOrEqual(0);
    expect(stockPlanes(S, -1).locked).toBe(0);
    expect(stockPlanes({ ...S, excess: 0 }, HELD).staked).toBeCloseTo(S.total - S.circulated, 0); // no excess to give
  });
  it("the locked set's balances beyond the excess are STATED (`lockedOver`), never clamped away in silence", () => {
    // Held 82M against an excess of 80M: Staked gets none of the excess, and the parts exceed the ledger by 2M.
    const p = stockPlanes({ ...S, excess: 0.080e9 }, HELD);
    expect(p.staked).toBeCloseTo(S.total - S.circulated, 0);
    expect(p.locked).toBe(HELD);
    expect(p.lockedOver).toBeCloseTo(2e6, 0);
    expect(stockPlanes(S, HELD).lockedOver).toBeNull(); // the excess holds the locked set: no disagreement
    expect(stockPlanes(S, S.excess).lockedOver).toBeNull(); // exactly the excess: none either
    expect(stockPlanes(S, null).lockedOver).toBeNull(); // a floor plane states nothing of it
  });
  it("holds the excess from the ledger's pass while the total moves: the planes may exceed the held ledger by the mint", () => {
    const later = { ...S, total: S.total + 3e6, at: 600_000 }; // the flow pass moved on; the ledger is held
    const p = stockPlanes(later, HELD);
    expect(p.locked).toBe(HELD); // never ledgerOld − totalNew
    expect(p.staked).toBeCloseTo(stockPlanes(S, HELD).staked + 3e6, 0);
    expect(p.liquid + p.staked + p.locked! - later.ledger).toBeCloseTo(3e6, 0); // the mint since ledgerAt
  });
});

describe("isSupplyStocks", () => {
  it("is every amount and both times as finite numbers", () => {
    expect(isSupplyStocks(S)).toBe(true);
    expect(isSupplyStocks(JSON.parse(JSON.stringify(S)))).toBe(true);
    for (const k of ["ledger", "delegated", "excess", "ledgerAt", "total", "circulated", "at"] as const) {
      expect(isSupplyStocks({ ...S, [k]: undefined })).toBe(false);
      expect(isSupplyStocks({ ...S, [k]: "1" })).toBe(false);
    }
    expect(isSupplyStocks(null)).toBe(false);
    expect(isSupplyStocks({ ...S, at: NaN })).toBe(false);
  });
});

describe("newerStocks", () => {
  const held: SupplyStocks = { ...S, ledgerAt: 100, at: 200 };
  it("takes the first reading", () => {
    expect(newerStocks(null, held)).toBe(held);
  });
  it("an answer no newer in either part moves nothing: the held object itself", () => {
    expect(newerStocks(held, { ...held, total: 1, circulated: 1, ledger: 1 })).toBe(held);
    expect(newerStocks(held, { ...held, ledgerAt: 50, at: 150, total: 1 })).toBe(held);
  });
  it("takes each part only from the reading that read it later", () => {
    const flow = newerStocks(held, { ...held, ledgerAt: 50, ledger: 1, excess: 1, delegated: 1, total: 9, circulated: 8, at: 300 });
    expect(flow).toEqual({ ...held, total: 9, circulated: 8, at: 300 });
    const ledger = newerStocks(held, { ...held, ledgerAt: 150, ledger: 7, excess: 6, delegated: 5, total: 1, at: 100 });
    expect(ledger).toEqual({ ...held, ledger: 7, excess: 6, delegated: 5, ledgerAt: 150 });
    const both = { ...held, ledgerAt: 150, at: 300, total: 2 };
    expect(newerStocks(held, both)).toBe(both);
    const sameLedger = { ...held, at: 300, total: 2 }; // the same ledger reading, a newer flow
    expect(newerStocks(held, sameLedger)).toBe(sameLedger);
    // The epoch the ledger stands at rides with the ledger part, and only when the reading has one.
    const dated = newerStocks({ ...held, ledgerEpoch: 2_990_000 }, { ...held, ledgerAt: 50, total: 9, at: 300 });
    expect(dated).toEqual({ ...held, ledgerEpoch: 2_990_000, total: 9, at: 300 });
    expect(newerStocks(held, { ...held, ledgerAt: 150, ledgerEpoch: 2_990_100, total: 1, at: 100 })).toEqual({ ...held, ledgerAt: 150, ledgerEpoch: 2_990_100 });
    expect(isSupplyStocks({ ...held, ledgerEpoch: 2_990_000 })).toBe(true);
    expect(isSupplyStocks({ ...held, ledgerEpoch: "x" })).toBe(false);
  });
});

describe("tankReadings", () => {
  it("without the holder pass: Community liquid, Community staked as a floor, Locked not read", () => {
    const r = tankReadings(S);
    expect([...r.keys()]).toEqual([...READ_TANKS]);
    expect(r.get("liq.community")!.amount).toBe(2.9247e9);
    expect(r.get("liq.community")!.share).toBeCloseTo(2.9247e9 / 4.04e9);
    expect(r.get("stk.community")).toEqual({ amount: expect.closeTo(S.total - S.circulated, 0), share: expect.closeTo((S.total - S.circulated) / S.ledger), floor: true });
    expect(r.get("locked")).toBeNull(); // the locked set's balances are the holder pass's: unread, never ledger − total
  });
  it("every share takes the HELD ledger as its denominator, the fresh pass's planes beside it", () => {
    const later = { ...S, total: S.total + 3e6, circulated: S.circulated + 1e6, at: 600_000 };
    const r = tankReadings(later);
    expect(r.get("liq.community")!.share).toBeCloseTo(later.circulated / S.ledger);
    expect(r.get("stk.community")!.disagree).toBeUndefined();
  });
  it("before the first reading, and on a ledger that reads nothing, every tank is unread — never a number", () => {
    for (const r of [tankReadings(null), tankReadings({ ...S, ledger: 0 })]) {
      expect([...r.keys()]).toEqual([...READ_TANKS]);
      for (const v of r.values()) expect(v).toBeNull();
    }
  });
});

describe("tankReadings with the holder groups", () => {
  const w = (address: string, label: string | null, liquid: number | null, staked: number | null = 0): WalletReading =>
    ({ address, label, meta: null, liquid, staked, accrued: staked == null ? null : 0, unbonding: staked == null ? null : 0 });
  const WALLETS = [
    w("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", null, 10e6),
    w("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", "Team Foundation", 9e6, 16e6),
    w("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange", 500e6),
    w("DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", "Bridge Cold Wallet", 400e6),
    // The locked set: 43M with no key, 6M in each of the six frozen wallets — 79M of the 84M excess.
    ...LOCKED_ADDRESSES.map((a) => w(a, null, a === STRANDED_STARDUST ? 43e6 : 6e6, null)),
  ];
  const H = partitionHolders(S, WALLETS, true);
  /** The staked plane the partition cuts: the total's part and the excess beyond the locked set. */
  const PLANE = S.total - S.circulated + (S.excess - 79e6);

  it("reads every tank of the plant, in its order, each share of the ledger", () => {
    const r = tankReadings(S, H);
    expect([...r.keys()]).toEqual([...HOLDER_TANKS]);
    expect(r.get("liq.exchanges")).toEqual({ amount: 500e6, share: 500e6 / S.ledger });
    expect(r.get("stk.foundation")!.amount).toBe(16e6);
    expect(r.get("stk.treasury")).toEqual({ amount: 0, share: 0 }); // a container with nothing staked: a measured zero
    expect(r.get("liq.community")!.amount).toBeCloseTo(S.circulated - 919e6, 0);
    expect(r.get("locked")).toEqual({ amount: 79e6, share: 79e6 / S.ledger }); // the locked set's own balances
    expect(r.get("stk.community")!.amount).toBeCloseTo(PLANE - 16e6, 0); // the excess beyond them is stake
  });
  it("a locked wallet not read leaves Locked unread and Community staked a floor of the total's part", () => {
    const r = tankReadings(S, partitionHolders(S, WALLETS.filter((x) => x.address !== STRANDED_STARDUST), true));
    expect(r.get("locked")).toBeNull();
    expect(r.get("stk.community")).toEqual({ amount: expect.closeTo(S.total - S.circulated - 16e6, 0), share: expect.any(Number), floor: true });
    // A floor plane under a remainder that is also a ceiling bounds nothing: no reading.
    const cold = WALLETS.filter((x) => x.address !== STRANDED_STARDUST).map((x) => (x.label === "Team Foundation" ? { ...x, staked: null } : x));
    expect(tankReadings(S, partitionHolders(S, cold, true)).get("stk.community")).toBeNull();
  });
  it("the liquid tanks sum to circulated supply and the staked ones to the staked plane", () => {
    const r = tankReadings(S, H);
    let liq = 0, stk = 0;
    for (const [id, v] of r) { if (id.slice(0, 4) === "liq.") liq += v!.amount; else if (id.slice(0, 4) === "stk.") stk += v!.amount; }
    expect(liq).toBeCloseTo(S.circulated, 0);
    expect(stk).toBeCloseTo(PLANE, 0);
  });
  it("a group with nothing staked is a measured zero, a plate", () => {
    expect(tankReadings(S, H).get("stk.exchanges")).toEqual({ amount: 0, share: 0 });
    expect(tankReadings(S, H).get("stk.bridge")).toEqual({ amount: 0, share: 0 });
  });
  it("without labels the label-borne tanks are absent, not zero, and Community holds them", () => {
    const r = tankReadings(S, partitionHolders(S, WALLETS, false));
    for (const id of ["liq.exchanges", "liq.bridge", "liq.foundation", "stk.exchanges", "stk.bridge"] as const) expect(r.has(id)).toBe(false);
    expect(r.get("liq.treasury")!.amount).toBe(10e6);
    expect(r.get("liq.community")!.amount).toBeCloseTo(S.circulated - 10e6, 0);
  });
  it("a tank with a wallet not read is a floor; a network not read floors Metagraphs", () => {
    const r = tankReadings(S, partitionHolders(S, WALLETS.map((x) => (x.label === "Kucoin Exchange" ? { ...x, liquid: null } : x)), true));
    expect(r.get("liq.exchanges")).toBeNull(); // its one wallet unread: not read, never a floor of 0
    const two = [...WALLETS, w("DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar", "Gate Exchange", null)];
    expect(tankReadings(S, partitionHolders(S, two, true)).get("liq.exchanges")).toEqual({ amount: 500e6, share: 500e6 / S.ledger, floor: true });
    expect(r.get("liq.bridge")!.floor).toBeUndefined();
    const nets = tankReadings(S, partitionHolders(S, WALLETS, true, { unreadNets: ["n"] }));
    expect(nets.get("liq.metagraphs")!.floor).toBe(true);
    expect(nets.get("stk.metagraphs")!.floor).toBe(true);
  });
  it("a named tank none of whose wallets was read is not read (a cold stake cache), never a 0", () => {
    const cold = WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null }));
    const r = tankReadings(S, partitionHolders(S, cold, true));
    expect(r.get("stk.foundation")).toBeNull();
    expect(r.get("stk.treasury")).toBeNull();
    expect(r.get("stk.exchanges")).toBeNull();
    expect(r.get("stk.community")!.amount).toBeCloseTo(PLANE, 0);
    expect(r.get("liq.exchanges")!.amount).toBe(500e6);
  });
  it("Community's remainders are a CEILING while named wallets or networks they subtract were not read", () => {
    const one = WALLETS.map((x) => (x.label === "Kucoin Exchange" ? { ...x, liquid: null } : x));
    const r = tankReadings(S, partitionHolders(S, one, true));
    expect(r.get("liq.community")!.ceiling).toBe(true);
    expect(r.get("stk.community")!.ceiling).toBeUndefined(); // every stake was read
    const cold = tankReadings(S, partitionHolders(S, WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null })), true));
    expect(cold.get("stk.community")).toEqual({ amount: expect.closeTo(PLANE, 0), share: expect.any(Number), ceiling: true });
    expect(tankReadings(S, partitionHolders(S, WALLETS, true, { unreadNets: ["n"] })).get("liq.community")!.ceiling).toBe(true);
    expect(tankReadings(S, H).get("liq.community")!.ceiling).toBeUndefined();
  });
  it("a remainder the readings drove below zero is marked: no level, the disagreement stated", () => {
    const r = tankReadings({ ...S, circulated: 1e6 }, partitionHolders({ ...S, circulated: 1e6 }, WALLETS, true));
    expect(r.get("liq.community")).toMatchObject({ amount: 0, disagree: true });
    const big = WALLETS.map((x) => (x.label === "Team Foundation" ? { ...x, staked: 5e9 } : x));
    expect(tankReadings(S, partitionHolders(S, big, true)).get("stk.community")).toMatchObject({ amount: 0, disagree: true });
  });
  it("the locked set beyond the excess: Locked and the staked remainder both read as disagreeing, the liquid side stands", () => {
    // The locked set's 79M against an excess of 70M (`stockPlanes.lockedOver`): the excess part of Staked was clamped.
    const over = { ...S, excess: 70e6 };
    const r = tankReadings(over, partitionHolders(over, WALLETS, true));
    expect(r.get("locked")).toMatchObject({ amount: 79e6, disagree: true });
    expect(r.get("stk.community")).toMatchObject({ disagree: true });
    expect(r.get("liq.community")!.disagree).toBeUndefined();
    expect(tankReadings(S, H).get("locked")!.disagree).toBeUndefined();
  });
  it("a bound is said in words: at least for a floor, at most for a ceiling", () => {
    expect(boundWords({ floor: true }, "5")).toBe("at least 5");
    expect(boundWords({ ceiling: true }, "5")).toBe("at most 5");
    expect(boundWords({}, "5")).toBe("5");
  });
  it("before the stocks land every tank is unread, the holder set included", () => {
    const r = tankReadings(null, H);
    expect([...r.keys()]).toEqual([...HOLDER_TANKS]);
    for (const v of r.values()) expect(v).toBeNull();
  });
});

describe("supplyTitle", () => {
  it("spells the ledger supply in billions to one decimal, millions under a billion", () => {
    expect(supplyTitle(4_312_000_000)).toBe("4.3 Billion $DAG");
    expect(supplyTitle(950_000_000)).toBe("950.0 Million $DAG");
  });
});

describe("sharePercent", () => {
  it("states a share of the ledger to one decimal, the plant's readout and the cards' alike", () => {
    expect(sharePercent(0.7239)).toBe("72.4%");
    expect(sharePercent(0)).toBe("0.0%");
    expect(sharePercent(1)).toBe("100.0%");
  });
});

describe("panelWords", () => {
  it("states a tank's amount over its share, from the one reading", () => {
    expect(panelWords({ amount: 1.8e9, share: 0.45 })).toEqual({ amount: "1.8B", share: "45.0%" });
    expect(panelWords({ amount: 0, share: 0 })).toEqual({ amount: "0", share: "0.0%" });
  });
  it("says a floor in the amount, and an unread or disagreeing reading with no share", () => {
    expect(panelWords({ amount: 33.1e6, share: 0.008, floor: true }).amount).toBe("at least 33.1M");
    expect(panelWords(null)).toEqual({ amount: "reading…", share: null });
    expect(panelWords({ amount: 5, share: 0, disagree: true })).toEqual({ amount: DISAGREE_WORDS, share: null });
    expect(DISAGREE_WORDS).toBe("readings disagree"); // the one wording every surface states a disagreement in
  });
});


describe("the rewards inside Staked (DAGScan's staking reading)", () => {
  const R = { accrued: 106_806_350.66, locked: 915_716_093.33, asOfOrdinal: 7_533_388, at: 1_765_353_646_757 };
  it("takes a well-formed reading with every figure finite and a stake to share", () => {
    expect(isStakedRewards(R)).toBe(true);
    expect(isStakedRewards({ ...R, accrued: -1 })).toBe(false);
    expect(isStakedRewards({ ...R, at: undefined })).toBe(false);
    expect(isStakedRewards({ ...R, accrued: 0, locked: 0 })).toBe(false); // nothing staked: no share
    expect(isStakedRewards(null)).toBe(false);
  });
  it("states the amount and its share of Staked from the one reading, accrued over locked + accrued", () => {
    expect(rewardsWords(R)).toEqual({ amount: "107M $DAG", share: "10.4%" });
    expect(rewardsWords({ accrued: 0, locked: 10, asOfOrdinal: 1, at: 1 })).toEqual({ amount: "0 $DAG", share: "0.0%" });
  });
});
