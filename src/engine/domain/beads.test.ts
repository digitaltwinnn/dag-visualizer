import { describe, expect, it } from "vitest";
import { DENOMS, MAX_TOP_BEADS, BeadFlow, BeadRemainders, accumulate, trainOf } from "./beads";

type Probe = { [k: string]: unknown };
const collect = (f: BeadFlow) => {
  const out: { slot: number; pipe: string; t: number; denom: number }[] = [];
  f.forEachLive((slot, pipe, t, denom) => out.push({ slot, pipe, t, denom }));
  return out;
};

describe("denominations", () => {
  it("are 10^0 to 10^9", () => {
    expect(DENOMS).toHaveLength(10);
    expect(DENOMS[0]).toBe(1);
    expect(DENOMS[9]).toBe(1e9);
  });
  it("releases an amount as its digits", () => {
    expect(trainOf(166)).toEqual([100, 10, 10, 10, 10, 10, 10, 1, 1, 1, 1, 1, 1]);
    expect(trainOf(850_000)).toEqual([...Array(8).fill(100_000), ...Array(5).fill(10_000)]);
  });
  it("carries nothing below one whole $DAG, or a non-amount", () => {
    expect(trainOf(0.99)).toEqual([]);
    expect(trainOf(-5)).toEqual([]);
    expect(trainOf(NaN)).toEqual([]);
    expect(trainOf(Infinity)).toEqual([]);
    expect(trainOf(3.9)).toEqual([1, 1, 1]);
  });
  it("carries an amount above the top denomination as repeated top beads", () => {
    expect(trainOf(2_000_000_005)).toEqual([1e9, 1e9, 1, 1, 1, 1, 1]);
  });
  it("bounds an absurd amount's train at MAX_TOP_BEADS top beads", () => {
    const t = trainOf(1e300);
    expect(t.length).toBeLessThanOrEqual(MAX_TOP_BEADS + 9 * (DENOMS.length - 1));
    expect(t.filter((d) => d === 1e9)).toHaveLength(MAX_TOP_BEADS);
  });
});

describe("accumulate", () => {
  it("fractions build up into a whole bead", () => {
    let r = 0, beads = 0;
    for (let i = 0; i < 3; i++) { const a = accumulate(r, 0.47); beads += a.whole; r = a.remainder; }
    expect(beads).toBe(1);
    expect(r).toBeCloseTo(0.41, 10);
  });
  it("releases when float dust sits just under a whole, and never goes negative", () => {
    const a = accumulate(0.9999999999, 0);
    expect(a.whole).toBe(1);
    expect(a.remainder).toBe(0);
    expect(accumulate(0, 2.5)).toEqual({ whole: 2, remainder: 0.5 });
  });
});

describe("BeadRemainders", () => {
  it("keeps one running fraction per pipe", () => {
    const r = new BeadRemainders();
    expect(r.take("fee.a", 0.6)).toBe(0);
    expect(r.take("fee.b", 0.6)).toBe(0);
    expect(r.take("fee.a", 0.6)).toBe(1);
    expect(r.held("fee.a")).toBeCloseTo(0.2, 10);
    expect(r.held("fee.b")).toBeCloseTo(0.6, 10);
    expect(r.take("mint.header", 166.4)).toBe(166);
  });
  it("ignores a non-amount and forgets everything on clear", () => {
    const r = new BeadRemainders();
    expect(r.take("bus", NaN)).toBe(0);
    expect(r.take("bus", -3)).toBe(0);
    r.take("bus", 0.5);
    r.clear();
    expect(r.held("bus")).toBe(0);
  });
});

describe("BeadFlow", () => {
  it("one speed, one pitch on every pipe", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("bus", 2, 10);
    f.release("mint.header", 2, 20);
    f.step(1);
    const by = (p: string) => collect(f).filter((b) => b.pipe === p).sort((a, b) => b.t - a.t);
    const a = by("bus"), b = by("mint.header");
    expect(a[0].t * 10).toBeCloseTo(2, 10); // same distance travelled
    expect(b[0].t * 20).toBeCloseTo(2, 10);
    expect(a[0].t * 10 - a[1].t * 10).toBeCloseTo(0.5, 10); // one pitch apart
    expect(b[0].t * 20 - b[1].t * 20).toBeCloseTo(0.5, 10);
  });
  it("a train's head leads and followers stay behind the entry until their turn", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("bus", 3, 10);
    expect(f.live).toBe(3);
    expect(collect(f)).toHaveLength(1); // only the head has entered
    f.step(0.25);
    expect(collect(f)).toHaveLength(2);
  });
  it("a release behind a train still entering queues up behind it", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("bus", 2, 10);
    f.release("bus", 1, 10);
    f.step(0.5);
    const ts = collect(f).map((b) => b.t * 10).sort((a, b) => b - a);
    expect(ts[0] - ts[1]).toBeCloseTo(0.5, 10);
    expect(ts).toHaveLength(3); // the third has just entered, at t = 0
    expect(ts[2]).toBeCloseTo(0, 10);
  });
  it("t stays in [0, 1) and a bead frees its slot on arrival", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("bus", 1, 1);
    f.step(0.4);
    expect(collect(f)[0].t).toBeCloseTo(0.8, 10);
    f.step(0.2);
    expect(f.live).toBe(0);
    expect(collect(f)).toEqual([]);
  });
  it("a burst beyond the pool queues and drains in order, never dropping", () => {
    const f = new BeadFlow(8, 0.5, 2);
    f.release("bus", 850_000, 10);
    f.release("mint.header", 166, 10);
    expect(f.live + f.queued).toBe(13 + 13);
    expect(f.live).toBe(8);
    for (let i = 0; i < 200; i++) {
      f.step(0.05);
      expect(f.live).toBeLessThanOrEqual(8);
    }
    expect(f.live + f.queued).toBe(0);
  });
  it("queued beads take slots in release order", () => {
    const f = new BeadFlow(1, 0.5, 2);
    f.release("fee.a", 1, 1);
    f.release("fee.b", 1, 10);
    expect(f.live).toBe(1);
    expect(collect(f)[0].pipe).toBe("fee.a");
    f.step(0.5);
    expect(collect(f).map((b) => b.pipe)).toEqual(["fee.b"]);
  });
  it("a segment runs between its two parameters, forwards or backwards, and frees its slot", () => {
    const f = new BeadFlow(8, 0.5, 2);
    f.release("bus", 1, 10, 0.2, 0.6); // 4 world units forward
    f.release("bus", 1, 10, 0.9, 0.5); // 4 world units back
    f.step(0.5); // 1 unit
    const ts = collect(f).map((b) => b.t).sort((a, b) => a - b);
    expect(ts[0]).toBeCloseTo(0.3, 10);
    expect(ts[1]).toBeCloseTo(0.8, 10); // its own lane: no delay behind the first train
    f.step(2); // past both ends
    expect(f.live + f.queued).toBe(0);
  });
  it("pitch spacing holds on a segment, in world distance", () => {
    const f = new BeadFlow(8, 0.5, 2);
    f.release("bus", 3, 10, 0.8, 0.2);
    f.step(1);
    const ts = collect(f).map((b) => b.t).sort((a, b) => a - b); // running backwards: the head has the least t
    expect(ts).toHaveLength(3);
    expect((ts[1] - ts[0]) * 10).toBeCloseTo(0.5, 10);
    expect(ts[0]).toBeCloseTo(0.8 - 2 / 10, 10); // the head has gone two world units from 0.8 toward 0.2
  });
  it("trains on disjoint segments of one pipe enter together; on the same segment they queue a pitch apart", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("bus", 2, 10, 0.0, 0.3);
    f.release("bus", 2, 10, 0.6, 1.0); // another lane: no delay behind the first
    f.release("bus", 1, 10, 0.0, 0.3); // same lane as the first: behind its two beads
    expect(collect(f)).toHaveLength(2); // the two heads have entered
    f.step(0.25);
    expect(collect(f)).toHaveLength(4); // each lane's second bead, together
    f.step(0.25);
    const a = collect(f).filter((b) => b.t < 0.3).map((b) => b.t * 10).sort((x, y) => y - x);
    expect(a).toHaveLength(3);
    expect(a[0] - a[1]).toBeCloseTo(0.5, 10);
    expect(a[1] - a[2]).toBeCloseTo(0.5, 10);
  });
  it("a zero-length segment releases nothing", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("bus", 5, 10, 0.4, 0.4);
    expect(f.live + f.queued).toBe(0);
  });
  it("releases nothing for an amount below 1 or a non-positive path", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("bus", 0.9, 10);
    f.release("bus", 5, 0);
    f.release("bus", 5, -3);
    expect(f.live + f.queued).toBe(0);
  });
  it("step(0) changes nothing", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("bus", 2, 10);
    f.step(0.1);
    const before = JSON.stringify(collect(f));
    f.step(0);
    expect(JSON.stringify(collect(f))).toBe(before);
  });
  it("a very large dt cannot skip a bead past the end without freeing its slot", () => {
    const f = new BeadFlow(2, 0.5, 2);
    f.release("bus", 111, 10); // 3 beads, pool of 2
    f.step(1e6);
    expect(f.live).toBe(0);
    expect(f.queued).toBe(0);
    f.release("bus", 1, 10);
    expect(f.live).toBe(1); // the pool is whole again
  });
  it("clear drops every live and queued bead and resets pipe spacing", () => {
    const f = new BeadFlow(2, 0.5, 2);
    f.release("bus", 111, 10);
    expect(f.live + f.queued).toBe(3);
    f.clear();
    expect(f.live + f.queued).toBe(0);
    expect(collect(f)).toEqual([]);
    f.release("bus", 1, 10);
    expect(collect(f)).toHaveLength(1); // enters at once, not after the old train's spacing
  });
  it("step allocates nothing: buffers keep identity and the ring grows only in release", () => {
    const f = new BeadFlow(4, 0.5, 2);
    const p = f as unknown as Probe;
    const keys = ["active", "dist", "slotLen", "slotPipe", "free", "pPipe", "pEntry"];
    const before = keys.map((k) => p[k]);
    const ringLen = (p.pPipe as Int32Array).length;
    f.release("bus", 850_000, 10);
    expect((p.pPipe as Int32Array).length).toBeGreaterThanOrEqual(ringLen);
    const grown = (p.pPipe as Int32Array).length;
    const pipes = (p.pipeIds as string[]).length;
    for (let i = 0; i < 500; i++) { f.step(0.05); f.forEachLive(() => {}); }
    keys.slice(0, 5).forEach((k, i) => expect(p[k]).toBe(before[i]));
    expect((p.pPipe as Int32Array).length).toBe(grown);
    expect((p.pipeIds as string[]).length).toBe(pipes);
  });
  it("the ring grows in release when a burst exceeds it", () => {
    const f = new BeadFlow(2, 0.5, 2);
    f.release("bus", 8_888_888_888, 10); // 8 top + digits well past 16
    const total = f.live + f.queued;
    expect(total).toBe(trainOf(8_888_888_888).length);
    for (let i = 0; i < 2000; i++) f.step(0.1);
    expect(f.live + f.queued).toBe(0);
  });
});
