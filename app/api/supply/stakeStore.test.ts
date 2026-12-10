import { describe, expect, it } from "vitest";
import { BREAKER_MS, LEDGER_MAX_AGE_MS, ledgerCurrent, pathShutUntil, servedStakes, storedLedger, storedStakes } from "./stakeStore";

const PART = { ledger: 4.04e9, delegated: 1e9, excess: 0.084e9 };
const [A, B, C] = ["DAGa", "DAGb", "DAGc"];

describe("pathShutUntil — either key's refusal", () => {
  it("is the newest refusal's hour, and null once it has passed or with none", () => {
    expect(pathShutUntil([null, null], 5)).toBeNull();
    expect(pathShutUntil([10, 100], 200)).toBe(100 + BREAKER_MS);
    expect(pathShutUntil([10, null], 10 + BREAKER_MS)).toBeNull();
  });
});

describe("the stored set, read back", () => {
  it("reads a reading in either form the client hands back, and drops what is not one", () => {
    const s = storedStakes({
      [A]: { staked: 1, accrued: 2, unbonding: 3, at: 4 },
      [B]: JSON.stringify({ staked: 5, accrued: 0, unbonding: 0, at: 6 }),
      [C]: { staked: "x", at: 1 },
      "tried.DAGa": 4, "tried.DAGc": "9", _cycle: 10, _refused: 11,
    });
    expect([...s.readings]).toEqual([[A, { staked: 1, accrued: 2, unbonding: 3, at: 4 }], [B, { staked: 5, accrued: 0, unbonding: 0, at: 6 }]]);
    expect([...s.tried]).toEqual([[A, 4], [C, 9]]);
    expect(s).toMatchObject({ cycleAt: 10, refusedAt: 11 });
    expect(storedStakes(null)).toMatchObject({ cycleAt: null, refusedAt: null });
  });
  it("reads the ledger hash in either form, and a reading that is not one is none", () => {
    expect(storedLedger({ reading: { ...PART, at: 4 }, tried: 4, _refused: 3 })).toEqual({ reading: { ...PART, at: 4 }, triedAt: 4, refusedAt: 3 });
    expect(storedLedger({ reading: JSON.stringify({ ...PART, at: 4 }) }).reading).toEqual({ ...PART, at: 4 });
    // The global the reading stands at rides along when stored (2026-12-10), in either form; a bad one is dropped, not the reading.
    expect(storedLedger({ reading: JSON.stringify({ ...PART, at: 4, ordinal: 7_533_000 }) }).reading).toEqual({ ...PART, at: 4, ordinal: 7_533_000 });
    expect(storedLedger({ reading: { ...PART, at: 4, ordinal: "7533000" } }).reading).toEqual({ ...PART, at: 4, ordinal: 7_533_000 });
    expect(storedLedger({ reading: { ...PART, at: 4, ordinal: 1.5 } }).reading).toEqual({ ...PART, at: 4 });
    expect(storedLedger({ reading: { ...PART, at: "x" } }).reading).toBeNull();
    expect(storedLedger(null)).toEqual({ reading: null, triedAt: null, refusedAt: null });
  });
  it("reads a reading stored before 2026-12-09, whose excess was named `locked`, as the same excess", () => {
    const before = { ledger: PART.ledger, delegated: PART.delegated, locked: PART.excess, at: 4 };
    expect(storedLedger({ reading: before }).reading).toEqual({ ...PART, at: 4 });
    expect(storedLedger({ reading: JSON.stringify(before) }).reading).toEqual({ ...PART, at: 4 });
  });
  it("serves no stake until the set has been round, then each wallet's reading", () => {
    const reading = { staked: 1, accrued: 2, unbonding: 3, at: 4 };
    expect(servedStakes(storedStakes({ [A]: reading })).get(A)).toBeNull();
    const round = servedStakes(storedStakes({ [A]: reading, _cycle: 9 }));
    expect(round.get(A)).toEqual(reading);
    expect(round.get(B)).toBeNull(); // no reading: that wallet is unread, never a zero
  });
});

describe("ledgerCurrent — the stored ledger reading's age limit", () => {
  it("serves a reading up to a day old, and none past it", () => {
    expect(LEDGER_MAX_AGE_MS).toBe(24 * 3_600_000);
    expect(ledgerCurrent(1_000, 1_000)).toBe(true);
    expect(ledgerCurrent(1_000, 1_000 + LEDGER_MAX_AGE_MS)).toBe(true);
    expect(ledgerCurrent(1_000, 1_000 + LEDGER_MAX_AGE_MS + 1)).toBe(false);
  });
});
