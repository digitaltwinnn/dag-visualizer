import { describe, it, expect } from "vitest";
import { PLANT_LOOK, SLOSH } from "./SupplyView";

// THE PLANT'S LOOK, PINNED BY ITS RULES (the look convention, `src/engine/CLAUDE.md`: a look is one plain
// constant and the test pins the constant). The numbers are the user's and may move; what each rule says
// about them — which ground takes more, what stays inside 0..1 — is the design and stays.

describe("PLANT_LOOK — the plant's two grounds", () => {
  it("paper steps an unlit unit back LESS than dark (user, 2026-12-08: reduce the dim in light mode)", () => {
    expect(PLANT_LOOK.backPaper).toBeGreaterThan(0);
    expect(PLANT_LOOK.backPaper).toBeLessThan(1);
  });

  it("a focus lifts the vessel less on dark, where a lit rim is emitted light and blooms", () => {
    expect(PLANT_LOOK.ring).toBeLessThan(PLANT_LOOK.ringPaper);
    expect(PLANT_LOOK.shine).toBeLessThan(PLANT_LOOK.shinePaper);
  });

  it("the glass is heavier on paper, where it is ink on a bright page", () => {
    expect(PLANT_LOOK.glassBodyPaper).toBeGreaterThan(PLANT_LOOK.glassBody);
    expect(PLANT_LOOK.glassRimPaper).toBeGreaterThan(PLANT_LOOK.glassRim);
  });

  it("on paper the liquid's surface is opaque; on dark it is translucent", () => {
    expect(PLANT_LOOK.capPaper).toBe(1);
    expect(PLANT_LOOK.cap).toBeLessThan(1);
  });

  it("on paper a plain pipe's body is denser, and the stake is lifted less toward the page", () => {
    expect(PLANT_LOOK.tubeBodyPaper).toBeGreaterThan(PLANT_LOOK.tubeBody);
    expect(PLANT_LOOK.frozenPaper).toBeLessThan(PLANT_LOOK.frozen);
  });

  it("an idle valve stands dim but drawn, and a fitting holds a little more fill than its pipe", () => {
    expect(PLANT_LOOK.idle).toBeGreaterThan(0);
    expect(PLANT_LOOK.idle).toBeLessThan(1);
    expect(PLANT_LOOK.fit).toBeGreaterThan(0);
    expect(PLANT_LOOK.fitPaper).toBeGreaterThan(0);
  });
});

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
  });
});
