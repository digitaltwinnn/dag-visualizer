import { describe, expect, it } from "vitest";
import {
  EPOCHS_PER_YEAR,
  LIQUID_TANKS,
  STAKING_TANKS,
  LOCKED_ADDRESSES,
  MINT_CLASSES,
  MINT_CLASS_NAME,
  TEAM_TANKS,
  MINT_PER_EPOCH,
  MINT_RATE,
  MINT_SPLIT,
  STRANDED_STARDUST,
  PROTOCOL_WALLET,
  STARDUST_WALLET,
  TEAM_WALLETS,
} from "./supplyFacts";

describe("supplyFacts", () => {
  it("states the mint rate and the epochs per year", () => {
    expect(MINT_RATE).toBe(0.02);
    expect(EPOCHS_PER_YEAR).toBe(485_502);
  });
  it("the split sums to the whole mint, one class each in the deck's order", () => {
    expect(Object.values(MINT_SPLIT).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(MINT_CLASSES).toEqual(["protocol", "stardust", "validators", "delegators"]);
    expect([...MINT_CLASSES].sort()).toEqual(Object.keys(MINT_SPLIT).sort());
    expect(MINT_CLASSES.map((c) => MINT_CLASS_NAME[c])).toEqual(["Treasury", "Stardust", "Validators", "Delegators"]);
  });
  it("Team's four containers are liquid tanks, the Bridge among them", () => {
    expect(TEAM_TANKS).toEqual(["treasury", "stardust", "foundation", "bridge"]);
    for (const t of TEAM_TANKS) expect(LIQUID_TANKS).toContain(t);
  });
  it("lists every liquid tank once: Team's four containers and the three groups", () => {
    expect(new Set(LIQUID_TANKS).size).toBe(LIQUID_TANKS.length);
    expect([...LIQUID_TANKS].sort()).toEqual(["bridge", "community", "exchanges", "foundation", "metagraphs", "stardust", "treasury"]);
    // Every liquid tank but Exchanges' and the Bridge's stakes (user, 2026-12-11: "they will not stake, like locked also won't stake"; the Bridge "not an active tokenomics participant").
    expect([...STAKING_TANKS].sort()).toEqual(["community", "foundation", "metagraphs", "stardust", "treasury"]);
  });
  it("mints ≈166 $DAG per epoch at 4.04B", () => {
    expect(MINT_PER_EPOCH).toBeCloseTo(0.02 / 485_502, 15);
    expect(Math.round(MINT_PER_EPOCH * 4.04e9)).toBe(166);
  });
  it("names the protocol and Stardust wallets the mint pays", () => {
    expect(PROTOCOL_WALLET).toBe("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX");
    expect(STARDUST_WALLET).toBe("DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh");
    expect(TEAM_WALLETS.find((w) => w.address === PROTOCOL_WALLET)?.name).toBe("Protocol wallet");
    expect(TEAM_WALLETS.find((w) => w.address === STARDUST_WALLET)?.name).toBe("Stardust primary");
    expect(TEAM_WALLETS.find((w) => w.address === "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX")?.tank).toBe("treasury");
    expect(TEAM_WALLETS.find((w) => w.address === "DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh")?.tank).toBe("stardust");
  });
  it("every team address is key-derived (40 chars) and unique", () => {
    for (const w of TEAM_WALLETS) expect(w.address).toMatch(/^DAG[0-9][1-9A-HJ-NP-Za-km-z]{36}$/);
    expect(new Set(TEAM_WALLETS.map((w) => w.address)).size).toBe(TEAM_WALLETS.length);
  });
  it("the locked set is seven, holds the stranded address, and shares no wallet with the team", () => {
    expect(LOCKED_ADDRESSES).toHaveLength(7);
    expect(LOCKED_ADDRESSES).toContain(STRANDED_STARDUST);
    expect(STRANDED_STARDUST).toHaveLength(51);
    for (const w of TEAM_WALLETS) expect(LOCKED_ADDRESSES).not.toContain(w.address);
  });
});
