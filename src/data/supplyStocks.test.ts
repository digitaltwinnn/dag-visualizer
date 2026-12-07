import { describe, expect, it } from "vitest";
import { HOLDER_TANKS, READ_TANKS, boundWords, isSupplyStocks, newerStocks, panelWords, sharePercent, stockPlanes, supplyTitle, tankReadings, type SupplyStocks } from "./supplyStocks";
import { partitionHolders, type WalletReading } from "./holderGroups";

const S: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, locked: 0.084e9, ledgerAt: 0, total: 3.956e9, circulated: 2.9247e9, at: 0 };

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
    expect(stockPlanes({ ...S, locked: -1 }).locked).toBe(0);
  });
  it("holds locked from the ledger's pass while the total moves: the planes may exceed the held ledger by the mint", () => {
    const later = { ...S, total: S.total + 3e6, at: 600_000 }; // the flow pass moved on; the ledger is held
    const p = stockPlanes(later);
    expect(p.locked).toBe(S.locked); // never ledgerOld − totalNew
    expect(p.staked).toBeCloseTo(stockPlanes(S).staked + 3e6, 0);
    expect(p.liquid + p.staked + p.locked - later.ledger).toBeCloseTo(3e6, 0); // the mint since ledgerAt
  });
});

describe("isSupplyStocks", () => {
  it("is every amount and both times as finite numbers", () => {
    expect(isSupplyStocks(S)).toBe(true);
    expect(isSupplyStocks(JSON.parse(JSON.stringify(S)))).toBe(true);
    for (const k of ["ledger", "delegated", "locked", "ledgerAt", "total", "circulated", "at"] as const) {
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
    const flow = newerStocks(held, { ...held, ledgerAt: 50, ledger: 1, locked: 1, delegated: 1, total: 9, circulated: 8, at: 300 });
    expect(flow).toEqual({ ...held, total: 9, circulated: 8, at: 300 });
    const ledger = newerStocks(held, { ...held, ledgerAt: 150, ledger: 7, locked: 6, delegated: 5, total: 1, at: 100 });
    expect(ledger).toEqual({ ...held, ledger: 7, locked: 6, delegated: 5, ledgerAt: 150 });
    const both = { ...held, ledgerAt: 150, at: 300, total: 2 };
    expect(newerStocks(held, both)).toBe(both);
    const sameLedger = { ...held, at: 300, total: 2 }; // the same ledger reading, a newer flow
    expect(newerStocks(held, sameLedger)).toBe(sameLedger);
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
  it("every share takes the HELD ledger as its denominator, the fresh pass's planes beside it", () => {
    const later = { ...S, total: S.total + 3e6, circulated: S.circulated + 1e6, at: 600_000 };
    const r = tankReadings(later);
    expect(r.get("liq.community")!.share).toBeCloseTo(later.circulated / S.ledger);
    expect(r.get("locked")).toEqual({ amount: S.locked, share: S.locked / S.ledger });
    expect(r.get("stk.community")!.disagree).toBeUndefined();
  });
  it("before the first reading, and on a ledger that reads nothing, every tank is unread — never a number", () => {
    for (const r of [tankReadings(null), tankReadings({ ...S, ledger: 0 })]) {
      expect([...r.keys()]).toEqual([...READ_TANKS]);
      for (const v of r.values()) expect(v).toBeNull();
    }
  });
  it("a measured zero stays a reading (a plate), not an absence", () => {
    expect(tankReadings({ ...S, locked: 0 }).get("locked")).toEqual({ amount: 0, share: 0 });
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
  ];
  const H = partitionHolders(S, WALLETS, true);

  it("reads every tank of the plant, in its order, each share of the ledger", () => {
    const r = tankReadings(S, H);
    expect([...r.keys()]).toEqual([...HOLDER_TANKS]);
    expect(r.get("liq.exchanges")).toEqual({ amount: 500e6, share: 500e6 / S.ledger });
    expect(r.get("stk.foundation")!.amount).toBe(16e6);
    expect(r.get("stk.treasury")).toEqual({ amount: 0, share: 0 }); // a container with nothing staked: a measured zero
    expect(r.get("liq.community")!.amount).toBeCloseTo(S.circulated - 919e6, 0);
    expect(r.get("locked")!.amount).toBeCloseTo(stockPlanes(S).locked, 0);
  });
  it("the liquid tanks sum to circulated supply and the staked ones to the staked plane", () => {
    const r = tankReadings(S, H);
    let liq = 0, stk = 0;
    for (const [id, v] of r) { if (id.slice(0, 4) === "liq.") liq += v!.amount; else if (id.slice(0, 4) === "stk.") stk += v!.amount; }
    expect(liq).toBeCloseTo(S.circulated, 0);
    expect(stk).toBeCloseTo(stockPlanes(S).staked, 0);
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
    expect(r.get("stk.community")!.amount).toBeCloseTo(stockPlanes(S).staked, 0);
    expect(r.get("liq.exchanges")!.amount).toBe(500e6);
  });
  it("Community's remainders are a CEILING while named wallets or networks they subtract were not read", () => {
    const one = WALLETS.map((x) => (x.label === "Kucoin Exchange" ? { ...x, liquid: null } : x));
    const r = tankReadings(S, partitionHolders(S, one, true));
    expect(r.get("liq.community")!.ceiling).toBe(true);
    expect(r.get("stk.community")!.ceiling).toBeUndefined(); // every stake was read
    const cold = tankReadings(S, partitionHolders(S, WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null })), true));
    expect(cold.get("stk.community")).toEqual({ amount: expect.closeTo(stockPlanes(S).staked, 0), share: expect.any(Number), ceiling: true });
    expect(tankReadings(S, partitionHolders(S, WALLETS, true, { unreadNets: ["n"] })).get("liq.community")!.ceiling).toBe(true);
    expect(tankReadings(S, H).get("liq.community")!.ceiling).toBeUndefined();
  });
  it("a remainder the readings drove below zero is marked: no level, the disagreement stated", () => {
    const r = tankReadings({ ...S, circulated: 1e6 }, partitionHolders({ ...S, circulated: 1e6 }, WALLETS, true));
    expect(r.get("liq.community")).toMatchObject({ amount: 0, disagree: true });
    const big = WALLETS.map((x) => (x.label === "Team Foundation" ? { ...x, staked: 5e9 } : x));
    expect(tankReadings(S, partitionHolders(S, big, true)).get("stk.community")).toMatchObject({ amount: 0, disagree: true });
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
    expect(panelWords({ amount: 5, share: 0, disagree: true })).toEqual({ amount: "readings disagree", share: null });
  });
});

