import { describe, expect, it } from "vitest";
import type { PlantId } from "@/src/engine/domain/plantLayout";
import { PLANT_BRACKETS, plantPartsLevel } from "./ladderLevels";
import { bracketShare, containerShare, supplyHolderRows } from "./supplyRows";
import { tankReadings, type SupplyStocks } from "./supplyStocks";
import { partitionHolders } from "./holderGroups";
import { LOCKED_ADDRESSES, STRANDED_STARDUST } from "./supplyFacts";

const stocks: SupplyStocks = { ledger: 1000, delegated: 200, excess: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
const read = tankReadings(stocks);
const none = tankReadings(null);

describe("the supply explorer's rows", () => {
  it("the explorer's one list is the holders, Team spelled as its containers; no Input and output, no transfers", () => {
    const flat = PLANT_BRACKETS.filter((b) => b !== "locked").flatMap((b) => (plantPartsLevel(b, ["n1"]).length ? [...plantPartsLevel(b, ["n1"])] : [b]));
    for (const r of [read, none]) {
      const ids = supplyHolderRows(["n1"], r).map((x) => x.id);
      expect([...ids].sort()).toEqual([...flat].sort());
      expect(ids).not.toContain("team");
      expect(ids).not.toContain("locked");
      expect(ids).not.toContain("deck");
      expect(ids).not.toContain("bus");
    }
    expect(flat.slice(0, 4)).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge"]);
  });
  it("sorts high to low by share (2026-12-07); a row with no reading goes last, and ties keep plant order", () => {
    // Locked is no row (2026-12-07: "No holder card for protocol … Vitals is enough").
    const flat = PLANT_BRACKETS.filter((b) => b !== "locked").flatMap((b) => (plantPartsLevel(b, []).length ? [...plantPartsLevel(b, [])] : [b]));
    // No readings: every share null, so plant order stands.
    expect(supplyHolderRows([], none).map((x) => x.id)).toEqual(flat);
    const rows = supplyHolderRows([], read);
    const shares = rows.map((r) => r.share);
    const known = shares.filter((v): v is number => v != null);
    expect(known).toEqual([...known].sort((a, b) => b - a));
    expect(shares.slice(known.length).every((v) => v == null)).toBe(true);
    expect(rows[0]!.id).toBe("community");
  });
  it("a row with a reading states its share; one without states none, never 0", () => {
    const rows = new Map(supplyHolderRows([], read).map((r) => [r.id, r.share]));
    expect(rows.get("community")).toBeCloseTo(0.9, 9);
    expect(rows.has("locked")).toBe(false);
    for (const id of ["liq.treasury", "exchanges", "metagraphs"] as const) expect(rows.get(id)).toBeNull();
    for (const r of supplyHolderRows([], none)) expect(r.share).toBeNull();
  });
  it("the deck is a flow and never carries a share", () => {
    expect(bracketShare("deck", read)).toBeNull();
  });
  it("a Community whose liquid tank is not read states no share; a staked tank not read makes it a floor; a measured zero is a reading", () => {
    expect(bracketShare("community", new Map([["liq.community", null], ["stk.community", { amount: 1, share: 0.1 }]]))).toBeNull();
    expect(bracketShare("community", new Map<PlantId, { amount: number; share: number } | null>([["liq.community", { amount: 1, share: 0.1 }], ["stk.community", null]]))).toEqual({ share: 0.1, floor: true });
    // Nothing staked beyond circulation, before the holder pass: the staked tank reads 0 as a floor (the
    // excess's stake is unknown until the locked set is read), and Community's share is a floor too.
    const zero = tankReadings({ ...stocks, total: stocks.circulated });
    expect(zero.get("stk.community")).toEqual({ amount: 0, share: 0, floor: true });
    expect(bracketShare("community", zero)).toEqual({ share: stocks.circulated / stocks.ledger, floor: true });
  });
  it("a container's share is its liquid and its stake together; a stake not read makes it a floor", () => {
    const m = (e: [PlantId, { amount: number; share: number } | null][]) => new Map(e);
    expect(containerShare("liq.foundation", m([["liq.foundation", { amount: 1, share: 0.1 }], ["stk.foundation", { amount: 2, share: 0.2 }]]))!.share).toBeCloseTo(0.3, 9);
    expect(containerShare("liq.foundation", m([["liq.foundation", { amount: 1, share: 0.1 }], ["stk.foundation", null]]))).toEqual({ share: 0.1, floor: true });
    expect(containerShare("liq.foundation", m([["liq.foundation", { amount: 1, share: 0.1 }]]))).toEqual({ share: 0.1 });
    expect(containerShare("liq.foundation", m([["liq.foundation", null]]))).toBeNull();
  });
  it("with the holder groups, each bracket's share is the sum of its tanks on both planes", () => {
    const big: SupplyStocks = { ledger: 1000, delegated: 200, excess: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
    const wallets = [
      { address: "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", label: null, meta: null, liquid: 10, staked: 0, accrued: 0, unbonding: 0 },
      { address: "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", label: "Team Foundation", meta: null, liquid: 5, staked: 20, accrued: 2, unbonding: 3 },
      { address: "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", label: "Kucoin Exchange", meta: null, liquid: 100, staked: 0, accrued: 0, unbonding: 0 },
      // The locked set holds 70 of the 100 excess; the other 30 (pending rewards, escrow) are stake.
      ...LOCKED_ADDRESSES.map((a) => ({ address: a, label: null, meta: null, liquid: a === STRANDED_STARDUST ? 40 : 5, staked: null, accrued: null, unbonding: null })),
    ];
    const r = tankReadings(big, partitionHolders(big, wallets, true));
    expect(bracketShare("team", r)!.share).toBeCloseTo(0.04, 9); // 10 + 5 liquid, 25 staked
    expect(bracketShare("exchanges", r)!.share).toBeCloseTo(0.1, 9); // a staked plate adds 0
    expect(bracketShare("community", r)!.share).toBeCloseTo((600 - 115 + 300 + 30 - 25) / 1000, 9);
    expect(r.get("locked")).toEqual({ amount: 70, share: 0.07 });
    // Every $DAG once: the rows and Locked (the vitals' alone) make the whole ledger.
    const all = supplyHolderRows([], r).reduce((a, x) => a + (x.share ?? 0), 0) + r.get("locked")!.share;
    // Locked is no subject: no row, and no holding.
    expect(supplyHolderRows([], r).map((x) => x.id)).not.toContain("locked");
    expect(all).toBeCloseTo(1, 9);
    // Labels unavailable: Exchanges' tanks are off the stage, so the bracket states no share.
    const folded = tankReadings(big, partitionHolders(big, wallets, false));
    expect(bracketShare("exchanges", folded)).toBeNull();
    expect(bracketShare("team", folded)!.share).toBeCloseTo(0.01, 9);
  });
  it("floors and ceilings survive the rollups: the group's share and the container row carry them", () => {
    const big: SupplyStocks = { ledger: 1000, delegated: 200, excess: 100, ledgerAt: 1, total: 900, circulated: 600, at: 1 };
    const wallets = [
      { address: "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", label: null, meta: null, liquid: 10, staked: null, accrued: null, unbonding: null },
      { address: "DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", label: null, meta: null, liquid: null, staked: 0, accrued: 0, unbonding: 0 },
    ];
    const r = tankReadings(big, partitionHolders(big, wallets, true));
    const rows = new Map(supplyHolderRows([], r).map((x) => [x.id, x]));
    expect(bracketShare("team", r)).toEqual({ share: 0.01, floor: true }); // one treasury balance unread
    expect(rows.get("community")!.ceiling).toBe(true); // the unread wallets are still in the remainder
    expect(rows.get("liq.treasury")).toEqual({ id: "liq.treasury", share: 0.01, floor: true });
  });
});
