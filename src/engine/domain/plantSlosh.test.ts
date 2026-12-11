import { describe, expect, it } from "vitest";
import { SLOSH, sloshCam, sloshKick, sloshOmega, sloshStep, type SloshSpring } from "./plantSlosh";
import * as THREE from "three";

/** A camera's world matrix looking at the origin from bearing `az` and height. */
function camAt(az: number, y = 4): number[] {
  const c = new THREE.PerspectiveCamera();
  c.position.set(10 * Math.sin(az), y, 10 * Math.cos(az));
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  return c.matrixWorld.elements.slice();
}
const spring = (): SloshSpring => ({ tx: 0, tz: 0, vx: 0, vz: 0, omega: SLOSH.omega });

describe("SLOSH — the liquid's tip settles back level", () => {
  it("is an underdamped spring: it swings, then settles (rule 10: the level at rest is the measured one)", () => {
    expect(SLOSH.omega).toBeGreaterThan(0);
    expect(SLOSH.damp).toBeGreaterThan(0);
    expect(SLOSH.damp).toBeLessThan(1);
  });
  it("is kicked by the camera's turn, held under a modest slope, and each tank's frequency spread a little", () => {
    expect(SLOSH.kick).toBeGreaterThan(0);
    expect(SLOSH.max).toBeGreaterThan(0);
    expect(SLOSH.max).toBeLessThan(1);
    expect(SLOSH.spread).toBeGreaterThanOrEqual(0);
    expect(SLOSH.spread).toBeLessThan(0.5);
    const ws = [0, 1, 2, 3, 4].map(sloshOmega);
    expect(new Set(ws).size).toBe(5);
    for (const w of ws) expect(Math.abs(w / SLOSH.omega - 1)).toBeLessThanOrEqual(SLOSH.spread);
  });
});

describe("sloshKick — the camera's turn", () => {
  it("the first frame and a still camera kick nothing; an orbit kicks", () => {
    const cam = sloshCam(), k = { x: 1, z: 1 };
    sloshKick(camAt(0), cam, false, k);
    expect(Math.hypot(k.x, k.z)).toBe(0);
    sloshKick(camAt(0), cam, false, k);
    expect(Math.hypot(k.x, k.z)).toBeCloseTo(0);
    sloshKick(camAt(0.2), cam, false, k);
    expect(Math.hypot(k.x, k.z)).toBeGreaterThan(0.1);
  });
  it("reduced motion kicks nothing, and still follows the camera", () => {
    const cam = sloshCam(), k = { x: 0, z: 0 };
    sloshKick(camAt(0), cam, true, k);
    sloshKick(camAt(0.5), cam, true, k);
    expect(Math.hypot(k.x, k.z)).toBe(0);
    expect(cam.az).toBeCloseTo(Math.atan2(camAt(0.5)[8], camAt(0.5)[10]));
  });
  it("a turn across the bearing's wrap is the short way round", () => {
    const cam = sloshCam(), k = { x: 0, z: 0 };
    sloshKick(camAt(Math.PI - 0.05), cam, false, k);
    sloshKick(camAt(-Math.PI + 0.05), cam, false, k);
    expect(Math.hypot(k.x, k.z)).toBeLessThan(SLOSH.kick * 0.2);
  });
});

describe("sloshStep — the spring", () => {
  it("a kick swings the surface, held inside the vessel, and it settles back level at exactly 0", () => {
    const s = spring(), out = { x: 0, y: 0 };
    sloshStep(s, { x: 1, z: 0 }, 0.016, 2, 1.75, 5, false, out);
    let peak = 0, sign = Math.sign(s.tx), flips = 0;
    for (let i = 0; i < 2000; i++) {
      sloshStep(s, { x: 0, z: 0 }, 0.016, 2, 1.75, 5, false, out);
      peak = Math.max(peak, Math.abs(out.x * 2));
      if (Math.sign(s.tx) !== 0 && Math.sign(s.tx) !== sign) { flips++; sign = Math.sign(s.tx); }
    }
    expect(flips).toBeGreaterThan(1); // it swings
    expect(peak).toBeLessThanOrEqual(SLOSH.max + 1e-9);
    expect([s.tx, s.tz, s.vx, s.vz, out.x, out.y]).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("a nearly empty or nearly full vessel holds a shallower slope", () => {
    const low = spring(), out = { x: 0, y: 0 };
    low.tx = 1;
    sloshStep(low, { x: 0, z: 0 }, 0.016, 0.1, 1.75, 5, false, out);
    expect(Math.abs(out.x * 0.1)).toBeLessThanOrEqual((0.9 * 0.1) / 1.75 + 1e-9);
    const high = spring();
    high.tx = 1;
    sloshStep(high, { x: 0, z: 0 }, 0.016, 4.9, 1.75, 5, false, out);
    expect(Math.abs(out.x * 4.9)).toBeLessThanOrEqual((0.9 * 0.1) / 1.75 + 1e-9);
  });
  it("reduced motion stands it level at once", () => {
    const s = { ...spring(), tx: 0.2, vz: 1 }, out = { x: 1, y: 1 };
    sloshStep(s, { x: 1, z: 1 }, 0.016, 2, 1.75, 5, true, out);
    expect([s.tx, s.tz, s.vx, s.vz, out.x, out.y]).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
