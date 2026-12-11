import { describe, expect, it } from "vitest";
import { familyOf } from "@/src/engine/domain/plantLayout";
import { unbondingFractions } from "./holderCards";
import { partitionHolders, type SupplyReading, type WalletReading } from "./holderGroups";
import { plantShares, plantUnbonding } from "./plantReadings";
import { STAKING_TANKS } from "./supplyFacts";
import { HOLDER_TANKS, tankReadings, type SupplyStocks } from "./supplyStocks";

const S: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, excess: 0.084e9, ledgerAt: 0, total: 3.956e9, circulated: 2.9247e9, at: 0 };
const w = (address: string, label: string | null, liquid: number, stake: [number, number, number] = [0, 0, 0]): WalletReading => ({
  address, label, meta: null, liquid, staked: stake[0], accrued: stake[1], unbonding: stake[2],
});
const WALLETS = [
  w("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", "Treasury", 10e6),
  w("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", "Team Foundation", 9e6, [16e6, 2e6, 1e6]),
  w("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange", 500e6),
];
const H = partitionHolders(S, WALLETS, true);
const READ: SupplyReading = { stocks: S, holders: H };

describe("the plant's levels", () => {
  it("before any reading stands every liquid tank as an empty shell and no staked tank at all", () => {
    const m = plantShares(null);
    expect([...m.keys()].filter((id) => familyOf(id) === "stk")).toEqual([]);
    for (const id of HOLDER_TANKS) if (familyOf(id) === "liq") expect(m.get(id)).toBeNull();
  });
  it("stocks without holders keep the liquid shells standing", () => {
    const m = plantShares({ stocks: S, holders: null });
    for (const id of HOLDER_TANKS) if (familyOf(id) === "liq") expect(m.has(id)).toBe(true);
  });
  it("a holders reading hands each read tank its share, the one reading the readouts state", () => {
    const m = plantShares(READ);
    const r = tankReadings(S, H);
    expect([...m.keys()].sort()).toEqual([...r.keys()].sort());
    for (const [id, t] of r) expect(m.get(id)).toBe(t && !t.disagree ? t.share : null);
    expect(m.get("stk.foundation")).toBeGreaterThan(0);
  });
});

describe("the plant's unbonding bands", () => {
  it("states none without a holders reading", () => {
    expect(plantUnbonding(null, null).size).toBe(0);
    expect(plantUnbonding({ stocks: S, holders: null }, []).size).toBe(0);
  });
  it("hands each staking tank its fraction and no tank that cannot stake", () => {
    const m = plantUnbonding(READ, []);
    const f = unbondingFractions(H, []);
    expect([...m.keys()].sort()).toEqual(STAKING_TANKS.map((t) => `stk.${t}`).sort());
    for (const t of STAKING_TANKS) expect(m.get(`stk.${t}`)).toBe(f[t]);
    expect(m.get("stk.foundation")).toBeGreaterThan(0);
  });
});
