import { describe, expect, it } from "vitest";
import { isMonthRead, monthEpochs, monthFeeLines, monthInflation, monthIssued, monthIssuedBy, monthRemoved, type MonthRead } from "./supplyMonth";

const H = 3_600_000;
const month = (over: Partial<MonthRead> = {}): MonthRead => ({
  from: { ordinal: 7_260_000, epoch: 2_945_000, ts: 0 },
  to: { ordinal: 7_510_000, epoch: 2_988_200, ts: 720 * H },
  tipEpoch: 2_988_200,
  hours: 720,
  measured: 720,
  measuredFees: 12_312,
  fees: { byNet: { dor: 9_000, ded: 3_000 }, unlisted: 290, transfers: 22 },
  ...over,
});

describe("the 30-day reading", () => {
  it("accepts a well-formed reading only", () => {
    expect(isMonthRead(month())).toBe(true);
    expect(isMonthRead(month({ measured: 721 }))).toBe(false);
    expect(isMonthRead({ ...month(), fees: { byNet: { dor: -1 }, unlisted: 0, transfers: 0 } })).toBe(false);
    expect(isMonthRead({ ...month(), tipEpoch: undefined })).toBe(false);
    expect(isMonthRead({ ...month(), measuredFees: undefined })).toBe(false);
    expect(isMonthRead(null)).toBe(false);
  });
  it("counts the epochs in the span and everything removed", () => {
    expect(monthEpochs(month())).toBe(43_200);
    expect(monthRemoved(month())).toBeCloseTo(12_312, 9);
  });
  it("splits the fees by fee line: listed networks their own, the transfers theirs; a network with no line and the unlisted chains stay in the total only (no unlisted line, user 2026-12-10)", () => {
    const lines = monthFeeLines(month({ fees: { byNet: { dor: 9_000, ded: 3_000 }, unlisted: 290, transfers: 22 } }), ["dor"]);
    expect([...lines]).toEqual([["fee.dor", 9_000], ["fee.transfers", 22]]);
    expect(monthRemoved(month({ fees: { byNet: { dor: 9_000, ded: 3_000 }, unlisted: 290, transfers: 22 } }))).toBe(12_312);
  });
  it("issues each epoch's share of the supply, compounded back from the ledger read", () => {
    const r = 0.02 / 485_502;
    // At the span's end the ledger is L; 43,200 epochs before it the supply was L(1+r)^-43200.
    expect(monthIssued(month(), { ledger: 4e9 })).toBeCloseTo(4e9 * (1 - Math.pow(1 + r, -43_200)), 3);
    // A ledger read 100 epochs after the span's end is carried back first — from ITS epoch when the
    // reading says it, else from the tip's.
    const L100 = 4e9 * Math.pow(1 + r, 100);
    expect(monthIssued(month({ tipEpoch: 2_988_300 }), { ledger: L100 })).toBeCloseTo(4e9 * (1 - Math.pow(1 + r, -43_200)), 3);
    expect(monthIssued(month({ tipEpoch: 2_988_400 }), { ledger: L100, ledgerEpoch: 2_988_300 })).toBeCloseTo(4e9 * (1 - Math.pow(1 + r, -43_200)), 3);
    // A reading older than the span's end is carried forward by the same rule.
    expect(monthIssued(month({ tipEpoch: 2_988_400 }), { ledger: 4e9 * Math.pow(1 + r, -50), ledgerEpoch: 2_988_150 })).toBeCloseTo(4e9 * (1 - Math.pow(1 + r, -43_200)), 3);
    expect(monthIssued(month(), null)).toBeNull();
    expect(monthIssued(month(), { ledger: 0 })).toBeNull();
  });
  it("splits the issued by the protocol's own shares", () => {
    const by = monthIssuedBy(1_000);
    expect(by).toEqual({ protocol: 300, stardust: 250, validators: 135, delegators: 315 });
  });
  it("annualises the mint at the span's pace less its fees per measured hour", () => {
    // 720 hours over 43,200 epochs is exactly 60 seconds an epoch.
    const mint = (0.02 * 8766 * 3600) / 60 / 485_502;
    expect(monthInflation(month(), 4e9)).toBeCloseTo(mint - ((12_312 / 720) * 8766) / 4e9, 12);
    // A partly read span: the rate is the measured hours' fees over the measured hours, never every
    // hour's fees over the measured ones.
    expect(monthInflation(month({ measured: 360, measuredFees: 6_000 }), 4e9)).toBeCloseTo(mint - ((6_000 / 360) * 8766) / 4e9, 12);
    expect(monthInflation(month({ measured: 0 }), 4e9)).toBeNull();
    expect(monthInflation(null, 4e9)).toBeNull();
    expect(monthInflation(month(), null)).toBeNull();
  });
});
