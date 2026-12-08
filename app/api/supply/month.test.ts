import { describe, expect, it } from "vitest";
import { METAGRAPHS } from "@/src/engine/config";
import type { TrendsPayload } from "../trends/assemble";
import { fieldOf, slotsInWindow } from "../trends/keys";
import type { StoredHash } from "../trends/store";
import { MONTH_HOURS, foldMonthFees, globalBefore, monthEdges, readMonth } from "./month";

const H = 3_600_000;

describe("monthEdges — the 720 whole hours ending an hour before the current one", () => {
  it("ends at the previous hour's start and spans 720 hours", () => {
    const now = Date.UTC(2026, 11, 7, 19, 25);
    const { fromMs, toMs } = monthEdges(now);
    expect(toMs).toBe(Date.UTC(2026, 11, 7, 18, 0));
    expect(toMs - fromMs).toBe(MONTH_HOURS * H);
  });
});

describe("globalBefore — the last global before an hour edge", () => {
  // An uneven chain: a global every 9 s for the first half, every 12 s after.
  const T0 = 1_000_000_000;
  const tsOf = (o: number) => (o <= 50_000 ? T0 + o * 9_000 : T0 + 50_000 * 9_000 + (o - 50_000) * 12_000);
  const mark = (o: number) => ({ ordinal: o, epoch: Math.floor(o / 6), ts: tsOf(o) });
  const tip = mark(100_000);
  it("finds it exactly, in a handful of reads", async () => {
    for (const edge of [tsOf(12_345) + 1, tsOf(77_777), tsOf(50_000) + 4_000]) {
      let reads = 0;
      const got = await globalBefore(async (o) => { reads++; return mark(o); }, edge, tip);
      expect(got.ts).toBeLessThan(edge);
      expect(tsOf(got.ordinal + 1)).toBeGreaterThanOrEqual(edge);
      expect(reads).toBeLessThan(25);
    }
  });
  it("is the tip when the edge is past it", async () => {
    expect(await globalBefore(async () => { throw new Error("no read"); }, tip.ts + 1, tip)).toBe(tip);
  });
});

describe("foldMonthFees — the span's fees from the store's hourly payload", () => {
  const listed = METAGRAPHS.find((m) => m.formerIds?.length) ?? METAGRAPHS[0]!;
  const former = listed.formerIds?.[0];
  const payload = (series: TrendsPayload["series"]): TrendsPayload => ({ v: 1, window: "tile", tier: "1h", stepMs: H, now: 0, buckets: [0, H, 2 * H], series });
  it("sums each listed network under its current id, the rest as unlisted, and the transfer fees, in $DAG", () => {
    const series: TrendsPayload["series"] = {
      [`m.${listed.id}.fee`]: [1e8, null, 2e8],
      "m.DAGnotacatalogaddressxxxxxxxxxxxxxxxxxx.fee": [5e7, 5e7, 0],
      "m.DAGnotacatalogaddressxxxxxxxxxxxxxxxxxx.feeMax": [9e9, 9e9, 9e9],
      "g.txFee": [1e7, 1e7, 1e7],
      "g.ticks": [1, 1, 1], "u.cov": [1, 1, 1], "x.cov": [1, null, 1],
    };
    if (former) series[`m.${former}.fee`] = [1e8, 0, 0];
    const got = foldMonthFees(payload(series));
    expect(got.fees.byNet[listed.id]).toBeCloseTo(former ? 4 : 3, 9);
    expect(got.fees.unlisted).toBeCloseTo(1, 9);
    expect(got.fees.transfers).toBeCloseTo(0.3, 9);
    expect(got.hours).toBe(3);
    expect(got.measured).toBe(2); // the middle hour's transfer lists were not read
    expect(got.measuredFees).toBeCloseTo((former ? 4 : 3) + 0.5 + 0.2, 9); // the measured hours alone: the middle hour adds nothing
  });
});

describe("readMonth — the whole reading, end to end", () => {
  // A chain of a global every 10 s, six to an epoch; every hour of the store covered, 1 $DAG of DOR's
  // fees and 0.1 $DAG of transfer fees an hour.
  const now = Date.UTC(2026, 11, 7, 19, 25);
  const T0 = now - 40 * 24 * H;
  const at = (o: number) => ({ data: { ordinal: o, epochProgress: Math.floor(o / 6), timestamp: new Date(T0 + o * 10_000).toISOString() } });
  const tipOrd = Math.floor((now - T0) / 10_000);
  const dor = METAGRAPHS.find((m) => m.id.length > 10)!.id;
  const getJson = async (u: string): Promise<unknown> => {
    const tail = u.split("/global-snapshots/")[1]!;
    return at(tail === "latest" ? tipOrd : Number(tail));
  };
  const { fromMs, toMs } = monthEdges(now);
  const store: Record<string, StoredHash> = {};
  for (const s of slotsInWindow("1h", fromMs - 24 * H, toMs + 24 * H)) {
    const h = (store[s.key] ??= {});
    for (const [name, v] of [["g.ticks", 360], ["u.cov", 1], ["x.cov", 1], [`m.${dor}.fee`, 1e8], ["g.txFee", 1e7]] as const) h[fieldOf(s.bucket, name)] = v;
  }
  it("reads 720 hours, their exact epochs and their fees", async () => {
    const m = await readMonth(getJson, async (k) => store[k] ?? null, now, "https://be");
    expect(m.hours).toBe(MONTH_HOURS);
    expect(m.measured).toBe(MONTH_HOURS);
    expect(m.to.ts).toBeLessThan(toMs);
    expect(m.to.ts + 10_000).toBeGreaterThanOrEqual(toMs);
    expect(m.from.ts).toBeLessThan(fromMs);
    expect(m.from.ts + 10_000).toBeGreaterThanOrEqual(fromMs);
    expect(m.to.epoch - m.from.epoch).toBe(Math.floor(m.to.ordinal / 6) - Math.floor(m.from.ordinal / 6));
    expect(m.tipEpoch).toBe(Math.floor(tipOrd / 6));
    expect(m.fees.byNet[dor]).toBeCloseTo(720, 6);
    expect(m.fees.transfers).toBeCloseTo(72, 6);
    expect(m.measuredFees).toBeCloseTo(792, 6);
  });
  it("throws when the store holds no measured hour of the span (the route keeps its last reading)", async () => {
    await expect(readMonth(getJson, async () => null, now, "https://be")).rejects.toThrow(/no measured hour/);
  });
});
