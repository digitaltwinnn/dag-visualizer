import { describe, expect, it } from "vitest";
import { BeadFlow, FEE_TRIP_S, feePace, ridePace } from "./beads";

type Probe = { [k: string]: unknown };
const collect = (f: BeadFlow) => {
  const out: { slot: number; pipe: string; t: number }[] = [];
  f.forEachLive((slot, pipe, t) => out.push({ slot, pipe, t }));
  return out;
};

describe("BeadFlow", () => {
  it("one speed, one pitch on every pipe", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("lock.foundation", 2, 10);
    f.release("mint.header", 2, 20);
    f.step(1);
    const by = (p: string) => collect(f).filter((b) => b.pipe === p).sort((a, b) => b.t - a.t);
    const a = by("lock.foundation"), b = by("mint.header");
    expect(a[0].t * 10).toBeCloseTo(2, 10); // same distance travelled
    expect(b[0].t * 20).toBeCloseTo(2, 10);
    expect(a[0].t * 10 - a[1].t * 10).toBeCloseTo(0.5, 10); // one pitch apart
    expect(b[0].t * 20 - b[1].t * 20).toBeCloseTo(0.5, 10);
  });
  it("a train's head leads and followers stay behind the entry until their turn", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("lock.foundation", 3, 10);
    expect(f.live).toBe(3);
    expect(collect(f)).toHaveLength(1); // only the head has entered
    f.step(0.25);
    expect(collect(f)).toHaveLength(2);
  });
  it("a release behind a train still entering queues up behind it", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("lock.foundation", 2, 10);
    f.release("lock.foundation", 1, 10);
    f.step(0.5);
    const ts = collect(f).map((b) => b.t * 10).sort((a, b) => b - a);
    expect(ts[0] - ts[1]).toBeCloseTo(0.5, 10);
    expect(ts).toHaveLength(3); // the third has just entered, at t = 0
    expect(ts[2]).toBeCloseTo(0, 10);
  });
  it("t stays in [0, 1) and a bead frees its slot on arrival", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("lock.foundation", 1, 1);
    f.step(0.4);
    expect(collect(f)[0].t).toBeCloseTo(0.8, 10);
    f.step(0.2);
    expect(f.live).toBe(0);
    expect(collect(f)).toEqual([]);
  });
  it("a burst beyond the pool queues and drains in order, never dropping", () => {
    const f = new BeadFlow(8, 0.5, 2);
    f.release("lock.foundation", 13, 10);
    f.release("mint.header", 13, 10);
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
    f.release("lock.foundation", 1, 10, 0.2, 0.6); // 4 world units forward
    f.release("lock.foundation", 1, 10, 0.9, 0.5); // 4 world units back
    f.step(0.5); // 1 unit
    const ts = collect(f).map((b) => b.t).sort((a, b) => a - b);
    expect(ts[0]).toBeCloseTo(0.3, 10);
    expect(ts[1]).toBeCloseTo(0.8, 10); // its own lane: no delay behind the first train
    f.step(2); // past both ends
    expect(f.live + f.queued).toBe(0);
  });
  it("pitch spacing holds on a segment, in world distance", () => {
    const f = new BeadFlow(8, 0.5, 2);
    f.release("lock.foundation", 3, 10, 0.8, 0.2);
    f.step(1);
    const ts = collect(f).map((b) => b.t).sort((a, b) => a - b); // running backwards: the head has the least t
    expect(ts).toHaveLength(3);
    expect((ts[1] - ts[0]) * 10).toBeCloseTo(0.5, 10);
    expect(ts[0]).toBeCloseTo(0.8 - 2 / 10, 10); // the head has gone two world units from 0.8 toward 0.2
  });
  it("trains on disjoint segments of one pipe enter together; on the same segment they queue a pitch apart", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("lock.foundation", 2, 10, 0.0, 0.3);
    f.release("lock.foundation", 2, 10, 0.6, 1.0); // another lane: no delay behind the first
    f.release("lock.foundation", 1, 10, 0.0, 0.3); // same lane as the first: behind its two beads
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
    f.release("lock.foundation", 5, 10, 0.4, 0.4);
    expect(f.live + f.queued).toBe(0);
  });
  it("releases nothing for a count below 1, a non-number or a non-positive path", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("lock.foundation", 0.9, 10);
    f.release("lock.foundation", Number.NaN, 10);
    f.release("lock.foundation", 5, 0);
    f.release("lock.foundation", 5, -3);
    expect(f.live + f.queued).toBe(0);
  });
  it("step(0) changes nothing", () => {
    const f = new BeadFlow(4, 0.5, 2);
    f.release("lock.foundation", 2, 10);
    f.step(0.1);
    const before = JSON.stringify(collect(f));
    f.step(0);
    expect(JSON.stringify(collect(f))).toBe(before);
  });
  it("a very large dt cannot skip a bead past the end without freeing its slot", () => {
    const f = new BeadFlow(2, 0.5, 2);
    f.release("lock.foundation", 111, 10); // 3 beads, pool of 2
    f.step(1e6);
    expect(f.live).toBe(0);
    expect(f.queued).toBe(0);
    f.release("lock.foundation", 1, 10);
    expect(f.live).toBe(1); // the pool is whole again
  });
  it("clear drops every live and queued bead and resets pipe spacing", () => {
    const f = new BeadFlow(2, 0.5, 2);
    f.release("lock.foundation", 3, 10);
    expect(f.live + f.queued).toBe(3);
    f.clear();
    expect(f.live + f.queued).toBe(0);
    expect(collect(f)).toEqual([]);
    f.release("lock.foundation", 1, 10);
    expect(collect(f)).toHaveLength(1); // enters at once, not after the old train's spacing
  });
  it("step allocates nothing: buffers keep identity and the ring grows only in release", () => {
    const f = new BeadFlow(4, 0.5, 2);
    const p = f as unknown as Probe;
    const keys = ["active", "dist", "slotLen", "slotPipe", "free", "pPipe", "pEntry"];
    const before = keys.map((k) => p[k]);
    const ringLen = (p.pPipe as Int32Array).length;
    f.release("lock.foundation", 13, 10);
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
    f.release("lock.foundation", 80, 10); // well past the ring's 16
    const total = f.live + f.queued;
    expect(total).toBe(80);
    for (let i = 0; i < 2000; i++) f.step(0.1);
    expect(f.live + f.queued).toBe(0);
  });
});

describe("the fee trip", () => {
  it("runs the longest fee line in FEE_TRIP_S, the gap between beads unchanged", () => {
    expect(FEE_TRIP_S).toBe(3);
    const p = feePace(24, { pitch: 0.7, speed: 8 });
    expect(p.speed).toBeCloseTo(8, 10);
    expect(p.pitch / p.speed).toBeCloseTo(0.7 / 8, 10);
    const long = feePace(48, { pitch: 0.7, speed: 8 });
    expect(long.speed).toBeCloseTo(16, 10);
    expect(long.pitch).toBeCloseTo(1.4, 10);
  });
  it("keeps the base pace with no fee line", () => {
    expect(feePace(0, { pitch: 0.7, speed: 8 })).toEqual({ pitch: 0.7, speed: 8 });
  });
  it("re-paces a flow in flight", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("lock.foundation", 1, 10);
    f.step(1);
    f.setPace(1, 4);
    f.step(1);
    expect(collect(f)[0].t * 10).toBeCloseTo(6, 10);
  });
});

describe("the mint's trip", () => {
  it("a family's longest ride takes FEE_TRIP_S at its multiple of the plant's pace", () => {
    const plant = feePace(15, { pitch: 0.7, speed: 8 }).speed; // 5 units/s
    const k = ridePace(60, plant);
    expect(k).toBeCloseTo(4, 10);
    expect(60 / (plant * k)).toBeCloseTo(FEE_TRIP_S, 10);
    expect(ridePace(0, plant)).toBe(1);
    expect(ridePace(60, 0)).toBe(1);
  });
  it("a ride released at a pace runs that many times faster, its lane's gap in time unchanged", () => {
    const f = new BeadFlow(16, 0.5, 2);
    f.release("drop.protocol", 2, 40, 0, 1, 3); // 6 units/s, entries 0.25 s apart
    f.step(1);
    const ts = collect(f).map((b) => b.t * 40).sort((a, b) => b - a);
    expect(ts[0]).toBeCloseTo(6, 10);
    expect(ts[1]).toBeCloseTo(4.5, 10);
  });
});
