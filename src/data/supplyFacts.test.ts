import { describe, expect, it } from "vitest";
import {
  EPOCHS_PER_YEAR,
  LOCKED_ADDRESSES,
  MINT_RATE,
  MINT_SINCE,
  MINT_SPLIT,
  STRANDED_STARDUST,
  PROTOCOL_WALLET,
  STARDUST_WALLET,
  TEAM_WALLETS,
  mintPerEpoch,
} from "./supplyFacts";

describe("supplyFacts", () => {
  it("states the mint rate and the epochs per year", () => {
    expect(MINT_RATE).toBe(0.02);
    expect(EPOCHS_PER_YEAR).toBe(485_502);
  });
  it("names the UTC day the 2% rule began", () => {
    expect(MINT_SINCE).toBe("2026-10-16");
  });
  it("the split sums to the whole mint", () => {
    expect(Object.values(MINT_SPLIT).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
  it("mints ≈166 $DAG per epoch at 4.04B", () => {
    expect(mintPerEpoch(4.04e9)).toBeCloseTo((0.02 * 4.04e9) / 485_502, 6);
    expect(Math.round(mintPerEpoch(4.04e9))).toBe(166);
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
