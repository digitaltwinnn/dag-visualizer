import { describe, expect, it } from "vitest";
import { CAST_WAIT_S, LAID, LAY_IN_S, LAY_OUT_S, LAY_S, LEGEND_S, PORT_IN_S, PlantEntry, VESSEL_LIFT, tankEntry } from "./plantEntry";
import { ENTRY_FALL } from "./entryBeat";
import { LAY_TIP } from "./pipeLay";

const DT = 0.01;
/** An entry over a layout whose last tank starts at 0.5 (so its vessels and contents stand at 0.5 + a fall). */
function armed(): PlantEntry {
  const e = new PlantEntry();
  e.setLayout(0.5 + ENTRY_FALL, 10, 25);
  e.begin();
  return e;
}
/** Run the clock until `until` answers true, at most `max` seconds; the seconds it took. */
function runUntil(e: PlantEntry, until: () => boolean, opts: { cast?: boolean; still?: boolean; max?: number } = {}): number {
  let s = 0;
  while (!until() && s < (opts.max ?? 30)) { e.step(DT, opts.cast ?? true, opts.still ?? false); s += DT; }
  return s;
}

describe("PlantEntry — the four steps, in order", () => {
  it("nothing runs until it is armed; armed, it starts with nothing laid and no legend", () => {
    const e = new PlantEntry();
    expect(e.step(DT, true, false)).toBe(false);
    expect([e.legend(), e.layFront(false), e.portIn(false, false)]).toEqual([1, LAID, 1]);
    e.setLayout(1, 10, 25);
    e.begin();
    expect(e.entering).toBe(true);
    expect([e.legend(), e.layFront(false), e.portIn(false, false), e.portIn(true, false)]).toEqual([0, -1, 0, 0]);
  });
  it("1. the vessels wait for the cast, at most CAST_WAIT_S, then fall from VESSEL_LIFT above", () => {
    const e = armed(), out = tankEntry();
    e.tank(0, 0, false, out);
    expect(out.lift).toBeCloseTo(VESSEL_LIFT);
    for (let s = 0; s < CAST_WAIT_S - 0.1; s += DT) e.step(DT, false, false);
    expect(e.t).toBe(0);
    runUntil(e, () => e.t > 0, { cast: false });
    expect(e.t).toBeGreaterThan(0);
    // With the cast known it falls at once.
    const k = armed();
    k.step(DT, true, false);
    expect(k.t).toBeCloseTo(DT);
    runUntil(k, () => k.t > ENTRY_FALL + 0.01);
    expect(k.tank(0, 0, false, out)).toMatchObject({ stands: true, land: 1, lift: 0 });
  });
  it("a tank a reading brings on mid-entry falls from then", () => {
    const e = armed(), out = tankEntry();
    runUntil(e, () => e.t > 0.3);
    e.tank(0, e.t, false, out);
    expect(out.lift).toBeCloseTo(VESSEL_LIFT);
  });
  it("2. the pipes lay the moment the last vessel stands — Issued, then Removed", () => {
    const e = armed();
    const startedAt = runUntil(e, () => e.layFront(false) >= 0);
    expect(startedAt).toBeCloseTo(0.5 + ENTRY_FALL, 1);
    expect(e.portIn(false, false)).toBe(0);
    runUntil(e, () => e.layFront(false) >= 10 - 1e-9);
    // Issued's side has laid; Issued's circle stands, Removed's is arriving now.
    expect(e.portIn(false, false)).toBe(1);
    expect(e.portIn(true, false)).toBeLessThan(1);
    runUntil(e, () => e.portIn(true, false) === 1, { max: PORT_IN_S + 0.05 });
    expect(e.portIn(true, false)).toBe(1);
    // The Removed side runs on to the end and past its tip, then rests laid.
    let last = 0;
    runUntil(e, () => { const f = e.layFront(false); const done = f === LAID; if (!done) last = f; return done; });
    expect(last).toBeLessThanOrEqual(25 + LAY_TIP);
    expect(last).toBeGreaterThan(24);
  });
  it("the two phases take their own times", () => {
    const e = armed();
    runUntil(e, () => e.layFront(false) >= 0);
    const tIn = runUntil(e, () => e.layFront(false) >= 10 - 1e-9);
    const tOut = runUntil(e, () => e.layFront(false) === LAID);
    expect(tIn).toBeCloseTo(LAY_IN_S, 1);
    expect(tOut).toBeCloseTo(LAY_OUT_S, 1);
    expect(LAY_S).toBe(LAY_IN_S + LAY_OUT_S);
  });
  it("3. the contents wait for the Issued side AND the release, then grow while the Removed side lays", () => {
    const e = armed(), out = tankEntry();
    runUntil(e, () => e.layFront(false) === LAID);
    runUntil(e, () => false, { max: 1 });
    expect(e.tank(0, 0, false, out).grow).toBe(0);
    expect(out.entry).toBe(0);
    e.release();
    runUntil(e, () => e.tank(0, 0, false, out).grow > 0.5);
    expect(out.entry).toBeGreaterThan(0);
    expect(e.legend()).toBe(0);
    // Released from the start: the first column grows as soon as Issued's side is laid, Removed's still laying.
    const r = armed();
    r.release();
    runUntil(r, () => r.tank(0, 0, false, out).grow > 0);
    expect(r.layFront(false)).toBeGreaterThanOrEqual(10 - 1e-9);
    expect(r.layFront(false)).not.toBe(LAID);
  });
  it("4. the legend fades in as the last column's contents start, over LEGEND_S, and the entry parks once both stand", () => {
    const e = armed(), out = tankEntry();
    e.release();
    runUntil(e, () => e.legend() > 0);
    // The first column stands full; the last (starting at 0.5) has just begun.
    expect(e.tank(0, 0, false, out)).toMatchObject({ grow: 1, entry: 1 });
    expect(e.tank(0.5, 0, false, out).grow).toBeLessThan(0.2);
    const t = runUntil(e, () => !e.entering);
    expect(t).toBeCloseTo(Math.max(LEGEND_S, ENTRY_FALL), 1);
    expect(e.tank(0.5, 0, false, out)).toMatchObject({ grow: 1, entry: 1 });
    expect([e.legend(), e.layFront(false)]).toEqual([1, LAID]);
  });
  it("the whole entry, released from the start, is the vessels + the Issued lay + the fills (was ~4.75 s)", () => {
    const e = armed();
    e.release();
    const t = runUntil(e, () => !e.entering);
    const end = 0.5 + ENTRY_FALL;
    expect(t).toBeCloseTo(end + LAY_IN_S + end, 1);
  });
});

describe("PlantEntry — reduced motion takes the fades alone", () => {
  it("nothing falls, the pipes stand laid, the circles stand, nothing grows", () => {
    const e = armed(), out = tankEntry();
    expect(e.tank(0, 0, true, out)).toMatchObject({ stands: true, land: 1, lift: 0 });
    expect([e.layFront(true), e.portIn(false, true), e.portIn(true, true)]).toEqual([LAID, 1, 1]);
    // The contents still wait for the release, and come in on their presence alone.
    runUntil(e, () => false, { still: true, max: 3 });
    expect(e.tank(0, 0, true, out).grow).toBe(1);
    e.release();
    runUntil(e, () => !e.entering, { still: true });
    expect(e.entering).toBe(false);
  });
});
