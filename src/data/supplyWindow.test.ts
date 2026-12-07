import { describe, expect, it } from "vitest";
import { inflationFigure, inflationPercent, netInflation, windowAmount, windowNote, burnShare, burnSharePercent, burnedOf, foldWindow, lastFeeAt, ratePerHour, settledWindow } from "./supplyWindow";
import type { SnapshotExact } from "./types";

const ex = (ordinal: number, totalFee: number, blockFee: number[], mint?: number): SnapshotExact =>
  ({
    ordinal,
    totalFee,
    blocks: blockFee.map((fee) => ({ fee })),
    ...(mint != null ? { mint: { byClass: { protocol: mint * 0.3, stardust: mint * 0.25, validators: mint * 0.135, delegators: mint * 0.315 }, recipients: 2, delegators: mint * 0.315 } } : {}),
  }) as unknown as SnapshotExact;

const TICKS = [
  { ordinal: 3, ts: 300 },
  { ordinal: 2, ts: 200 },
  { ordinal: 1, ts: 100 },
];
const EXACT: Record<number, SnapshotExact> = {
  3: ex(3, 2e8, [0.5, 0.25]),
  2: ex(2, 1e8, [], 100),
  1: ex(1, 0, [1], 50),
};

describe("foldWindow", () => {
  it("sums mint by class and burns in $DAG", () => {
    const t = foldWindow(TICKS, EXACT);
    expect(t.minted).toBeCloseTo(150, 8);
    expect(t.mintedByClass.protocol).toBeCloseTo(45, 8);
    expect(t.burned.snapshots).toBeCloseTo(3, 8);
    expect(t.burned.transfers).toBeCloseTo(1.75, 8);
    expect(burnedOf(t)).toBeCloseTo(4.75, 8);
    expect(t.read).toBe(3);
    expect(t.complete).toBe(true);
  });
  it("counts each ordinal once, however often it is folded", () => {
    const t = foldWindow(TICKS, EXACT);
    expect(foldWindow([...TICKS, ...TICKS], EXACT)).toEqual(t);
  });
  it("starts at the oldest LANDED read and is a floor while any is missing", () => {
    const { 1: _drop, ...rest } = EXACT;
    const t = foldWindow(TICKS, rest);
    expect(t.since).toBe(200);
    expect(t.ticks).toBe(3);
    expect(t.read).toBe(2);
    expect(t.complete).toBe(false);
  });
  it("net is minted − burned, counted", () => {
    const t = foldWindow(TICKS, EXACT);
    expect(t.net).toBeCloseTo(t.minted - t.burned.snapshots - t.burned.transfers, 8);
  });
  it("a read without a mint contributes fees only", () => {
    const t = foldWindow([TICKS[0]], EXACT);
    expect(t.minted).toBe(0);
    expect(t.burned.snapshots).toBeCloseTo(2, 8);
  });
  it("an empty window has no start and is not complete", () => {
    const t = foldWindow([], {});
    expect(t.since).toBeNull();
    expect(t.complete).toBe(false);
  });
});

describe("burnShare", () => {
  const T = { minted: 0, burned: { snapshots: 0, transfers: 0 } };
  it("burn share is burned over minted, and null before any mint", () => {
    expect(burnShare({ ...T, minted: 1000, burned: { snapshots: 1.5, transfers: 0.5 } })).toBeCloseTo(0.002);
    expect(burnShare({ ...T, minted: 0 })).toBeNull();
    expect(burnShare({ ...T, minted: 100 })).toBe(0);
  });
});

describe("burnSharePercent", () => {
  const t = (minted: number, snapshots: number, transfers = 0) => ({ minted, burned: { snapshots, transfers } });
  it("states a small share with enough precision to be non-zero", () => {
    expect(burnSharePercent(t(1000, 1.8))).toBe("0.18%");
    expect(burnSharePercent(t(1000, 0.0123))).toBe("0.0012%");
    expect(burnSharePercent(t(100, 12, 0.3))).toBe("12%");
  });
  it("a measured zero burn is 0%, and no mint is no reading", () => {
    expect(burnSharePercent(t(100, 0))).toBe("0%");
    expect(burnSharePercent(t(0, 5))).toBeNull();
  });
});

describe("ratePerHour", () => {
  const H = 3_600_000;
  it("leaves the oldest read out: its amounts arrived before the span begins", () => {
    // Two reads an hour apart, each minting 100: one hour holds one read's mint, 100 per hour.
    const ticks = [{ ordinal: 1, ts: 0 }, { ordinal: 2, ts: H }];
    const exact = { 1: ex(1, 1e8, [], 100), 2: ex(2, 2e8, [0.5], 100) };
    const r = ratePerHour(ticks, exact)!;
    expect(r.minted).toBeCloseTo(100, 8);
    expect(r.burned).toBeCloseTo(2.5, 8);
  });
  it("is no reading with fewer than two landed reads or a zero span", () => {
    expect(ratePerHour([{ ordinal: 1, ts: 0 }, { ordinal: 2, ts: H }], { 1: ex(1, 0, [], 10) })).toBeNull();
    expect(ratePerHour([{ ordinal: 1, ts: 5 }, { ordinal: 2, ts: 5 }], { 1: ex(1, 0, []), 2: ex(2, 0, []) })).toBeNull();
  });
  it("counts each tick once and ignores unread ticks", () => {
    const ticks = [{ ordinal: 2, ts: 2 * H }, { ordinal: 1, ts: 0 }, { ordinal: 2, ts: 2 * H }, { ordinal: 3, ts: 3 * H }];
    const r = ratePerHour(ticks, { 1: ex(1, 0, [], 50), 2: ex(2, 0, [], 100) })!;
    expect(r.minted).toBeCloseTo(50, 8);
  });
});

describe("windowNote", () => {
  it("names the reads that landed only while the window is incomplete", () => {
    expect(windowNote({ read: 3, ticks: 5, complete: false })).toBe("3 of 5 snapshots read");
    expect(windowNote({ read: 5, ticks: 5, complete: true })).toBeNull();
    expect(windowNote({ read: 0, ticks: 5, complete: false })).toBeNull();
  });
});

describe("windowAmount", () => {
  const t = { since: 100, read: 2 };
  it("is absent before any read, or without an amount", () => {
    expect(windowAmount(5, { since: null, read: 0 })).toEqual({ state: "absent" });
    expect(windowAmount(null, t)).toEqual({ state: "absent" });
    expect(windowAmount(undefined, t)).toEqual({ state: "absent" });
  });
  it("states a measured zero with the window's start", () => {
    expect(windowAmount(0, t)).toEqual({ state: "zero", since: 100 });
  });
  it("is the amount otherwise", () => {
    expect(windowAmount(3, t)).toEqual({ state: "amount", amount: 3 });
  });
});

describe("netInflation — the mint rule less the fees at the window's rate (2026-12-07)", () => {
  it("is null without a fee rate or a supply (rule 10)", () => {
    expect(netInflation(null, 4e9)).toBeNull();
    expect(netInflation(14, null)).toBeNull();
    expect(netInflation(14, 0)).toBeNull();
  });
  it("is the 2% rule with no fees", () => {
    expect(netInflation(0, 4e9)).toBeCloseTo(0.02, 12);
  });
  it("takes the fees a year off as a share of the same supply", () => {
    // 100 $DAG an hour over 8,766 hours is 876,600 $DAG, 0.0219% of 4B.
    expect(netInflation(100, 4e9)).toBeCloseTo(0.02 - 876_600 / 4e9, 12);
  });
  it("is written to two decimals, said to be approximate", () => {
    expect(inflationPercent(0.0187)).toBe("Approx. 1.9% a year");
    expect(inflationPercent(0.02)).toBe("Approx. 2% a year");
    expect(inflationPercent(0.01997)).toBe("Approx. 2% a year");
    expect(inflationPercent(0.0203)).toBe("Approx. 2% a year");
    expect(inflationFigure(0.0187)).toBe("1.9%");
    expect(inflationFigure(0.02)).toBe("2%");
  });
});

describe("settledWindow — reading until the window's reads have settled, then whole (2026-12-04)", () => {
  const ticks = [5, 4, 3, 2, 1].map((ordinal) => ({ ordinal }));
  const ords = (r: Record<number, unknown>, m: Record<number, unknown> = {}) => settledWindow(ticks, r, m).map((t) => t.ordinal);
  it("is empty while the fill (newest first) has not reached the oldest tick", () => {
    expect(ords({})).toEqual([]);
    expect(ords({ 5: 1, 4: 1, 3: 1, 2: 1 })).toEqual([]);
  });
  it("is the whole window on the read that settles the oldest", () => {
    expect(ords({ 5: 1, 4: 1, 3: 1, 2: 1, 1: 1 })).toEqual([1, 2, 3, 4, 5]);
  });
  it("leaves out a newer tick whose read is in flight, and one behind it that landed out of order", () => {
    expect(ords({ 3: 1, 2: 1, 1: 1 })).toEqual([1, 2, 3]);
    expect(ords({ 5: 1, 3: 1, 2: 1, 1: 1 })).toEqual([1, 2, 3]);
  });
  it("counts a missed read as settled", () => {
    expect(ords({ 5: 1, 4: 1, 2: 1, 1: 1 }, { 3: 1 })).toEqual([1, 2, 3, 4, 5]);
    expect(foldWindow(settledWindow([{ ordinal: 1, ts: 0 }, { ordinal: 2, ts: 1 }], { 2: ex(2, 0, [], 1) }, { 1: 1 }), { 2: ex(2, 0, [], 1) }).complete).toBe(false);
  });
});

describe("lastFeeAt", () => {
  it("is the newest read snapshot that carried a snapshot fee or a transfer fee", () => {
    expect(lastFeeAt(TICKS, EXACT)).toBe(300);
    expect(lastFeeAt(TICKS, { ...EXACT, 3: ex(3, 0, [0]) })).toBe(200);
    expect(lastFeeAt(TICKS, { 1: ex(1, 0, [1]) })).toBe(100);
  });
  it("is null while no read snapshot carried a fee", () => {
    expect(lastFeeAt(TICKS, {})).toBeNull();
    expect(lastFeeAt(TICKS, { 2: ex(2, 0, []) })).toBeNull();
  });
});
