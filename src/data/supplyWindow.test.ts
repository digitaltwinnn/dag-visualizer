import { describe, expect, it } from "vitest";
import { INFLATION_BASIS, inflationFigure, inflationPercent, isEpochPace, mintRate, netInflation, paceDays, secondsPerEpoch, windowAmount, windowNote, burnShare, burnSharePercent, burnedOf, epochSpan, foldSpan, foldWindow, lastFeeAt, settledWindow, spanRates } from "./supplyWindow";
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

describe("epochSpan, foldSpan and spanRates — the window is whole epochs", () => {
  const H = 3_600_000;
  // A mint every third global (ordinals 2, 5, 8), a fee in every one; each global 20 minutes apart.
  const withEpoch = (e: SnapshotExact, epoch: number) => ({ ...e, epoch }) as SnapshotExact;
  const ticks = Array.from({ length: 9 }, (_, i) => ({ ordinal: i + 1, ts: (i * H) / 3 }));
  const exact: Record<number, SnapshotExact> = {};
  for (const t of ticks) {
    const mint = t.ordinal % 3 === 2 ? 30 : undefined;
    exact[t.ordinal] = withEpoch(ex(t.ordinal, 1e8, [], mint), Math.floor((t.ordinal + 1) / 3));
  }
  it("opens on the oldest mint (left out), closes on the newest (kept): whole epochs, same globals for both", () => {
    const s = epochSpan(ticks, exact)!;
    expect(s.from.ordinal).toBe(2);
    expect(s.to.ordinal).toBe(8);
    expect(s.ticks.map((t) => t.ordinal)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(s.epochs).toBe(2);
    const w = foldSpan(s, exact);
    // Two mints (5 and 8), six globals' fees, dated from the span's opening.
    expect(w.minted).toBeCloseTo(60, 8);
    expect(burnedOf(w)).toBeCloseTo(6, 8);
    expect(w.since).toBe(ticks[1]!.ts);
    // Two hours from `from` to `to`: 30 minted and 3 burned an hour.
    const r = spanRates(s, w)!;
    expect(r.minted).toBeCloseTo(30, 8);
    expect(r.burned).toBeCloseTo(3, 8);
  });
  it("where the window starts does not change the mint it holds: one global more or less, the same epochs", () => {
    const a = foldSpan(epochSpan(ticks, exact)!, exact);
    const b = foldSpan(epochSpan(ticks.slice(1), exact)!, exact);
    const c = foldSpan(epochSpan(ticks.slice(0, 8), exact)!, exact);
    expect(a.minted).toBe(b.minted);
    expect(a.minted).toBe(c.minted);
  });
  it("counts epochs by the reads' own epoch numbers, else by the mints; counts each tick once", () => {
    const noEpoch: Record<number, SnapshotExact> = { 2: ex(2, 0, [], 30), 5: ex(5, 0, [], 30), 8: ex(8, 0, [], 30) };
    expect(epochSpan([...ticks, ticks[4]!], noEpoch)!.epochs).toBe(2);
    expect(epochSpan([...ticks, ticks[4]!], noEpoch)!.ticks.filter((t) => t.ordinal === 5)).toHaveLength(1);
  });
  it("is no span before a second mint has landed (no whole epoch yet), and no rate over a zero span", () => {
    expect(epochSpan(ticks.slice(0, 4), exact)).toBeNull();
    expect(spanRates({ from: { ts: 5 }, to: { ts: 5 } }, { minted: 1, burned: { snapshots: 0, transfers: 0 } })).toBeNull();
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

// The rule's own pace: 8,766 hours a year over 485,502 epochs, ~65.0 seconds an epoch.
const RULE_S = (8766 * 3600) / 485_502;
const mark = (ordinal: number, epoch: number, ts: number) => ({ ordinal, epoch, ts });

describe("the epoch pace — two globals a month apart (2026-12-07)", () => {
  const pace = { from: mark(7_260_288, 1_000_000, Date.UTC(2026, 10, 7)), to: mark(7_510_288, 1_041_667, Date.UTC(2026, 11, 7)) };
  it("accepts two marks only when the later one is later in ordinal, epoch and time", () => {
    expect(isEpochPace(pace)).toBe(true);
    expect(isEpochPace({ from: pace.to, to: pace.from })).toBe(false);
    expect(isEpochPace({ from: pace.from, to: { ...pace.to, epoch: pace.from.epoch } })).toBe(false);
    expect(isEpochPace({ from: pace.from })).toBe(false);
    expect(isEpochPace(null)).toBe(false);
  });
  it("measures the seconds an epoch takes over the span, and the span in days", () => {
    expect(secondsPerEpoch(pace)).toBeCloseTo((30 * 86_400) / 41_667, 9);
    expect(secondsPerEpoch(null)).toBeNull();
    expect(paceDays(pace)).toBe(30);
  });
  it("issues the rule's 2% at the rule's pace, and more when epochs run faster", () => {
    expect(mintRate(RULE_S)).toBeCloseTo(0.02, 12);
    expect(mintRate(RULE_S / 1.1)).toBeCloseTo(0.022, 12);
    expect(mintRate(null)).toBeNull();
    expect(mintRate(0)).toBeNull();
  });
});

describe("netInflation — the mint at the measured pace less the fees at the window's rate (2026-12-07)", () => {
  it("is null without a pace, a fee rate or a supply (rule 10)", () => {
    expect(netInflation(14, 4e9, null)).toBeNull();
    expect(netInflation(null, 4e9, RULE_S)).toBeNull();
    expect(netInflation(14, null, RULE_S)).toBeNull();
    expect(netInflation(14, 0, RULE_S)).toBeNull();
  });
  it("is the 2% rule with no fees at the rule's pace", () => {
    expect(netInflation(0, 4e9, RULE_S)).toBeCloseTo(0.02, 12);
  });
  it("takes the fees a year off as a share of the same supply", () => {
    // 100 $DAG an hour over 8,766 hours is 876,600 $DAG, 0.0219% of 4B.
    expect(netInflation(100, 4e9, RULE_S)).toBeCloseTo(0.02 - 876_600 / 4e9, 12);
  });
  it("is written to two decimals, said to be approximate", () => {
    expect(inflationPercent(0.0187)).toBe("Approx. 1.9% a year");
    expect(inflationPercent(0.02)).toBe("Approx. 2% a year");
    expect(inflationPercent(0.01997)).toBe("Approx. 2% a year");
    expect(inflationPercent(0.0203)).toBe("Approx. 2% a year");
    expect(inflationFigure(0.0187)).toBe("1.9%");
    expect(inflationFigure(0.02)).toBe("2%");
    expect(INFLATION_BASIS).toBe("Based on 30-day issuance");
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
