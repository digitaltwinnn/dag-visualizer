import { describe, it, expect } from "vitest";
import { PLANT_LOOK, plantGround, type PlantGround } from "./plantLook";

// THE PLANT'S LOOK, PINNED BY ITS RULES (the look convention, `src/engine/CLAUDE.md`: a look is one plain
// constant and the test pins the constant). The numbers are the user's and may move; what each rule says
// about them — which ground takes more, what stays inside 0..1 — is the design and stays. The slosh's own
// look (`SLOSH`) lives with its step in `domain/plantSlosh.ts`, and is pinned there.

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

  it("on paper a tube a bead rides lightens, never to nothing", () => {
    expect(PLANT_LOOK.rideLightPaper).toBeGreaterThan(0);
    expect(PLANT_LOOK.rideLightPaper).toBeLessThan(1);
  });

  it("an idle valve stands dim but drawn, and a fitting holds a little more fill than its pipe", () => {
    expect(PLANT_LOOK.idle).toBeGreaterThan(0);
    expect(PLANT_LOOK.idle).toBeLessThan(1);
    expect(PLANT_LOOK.fit).toBeGreaterThan(0);
    expect(PLANT_LOOK.fitPaper).toBeGreaterThan(0);
  });
});

describe("plantGround — the look on one ground", () => {
  const row = (light: boolean) => plantGround(light, {} as PlantGround);
  it("reads the dark numbers on dark and their paper twins on paper", () => {
    const L = PLANT_LOOK;
    expect(row(false)).toMatchObject({ glassRim: L.glassRim, tubeBody: L.tubeBody, cap: L.cap, frozen: L.frozen, fit: L.fit });
    expect(row(true)).toMatchObject({ glassRim: L.glassRimPaper, tubeBody: L.tubeBodyPaper, cap: L.capPaper, frozen: L.frozenPaper, fit: L.fitPaper });
  });
  it("keeps dark's identities: full contents, the whole step back, no ridden tube paling", () => {
    expect(row(false)).toMatchObject({ body: 1, back: 1, rideLight: 0 });
    expect(row(true)).toMatchObject({ body: PLANT_LOOK.paperFill, back: PLANT_LOOK.backPaper, rideLight: PLANT_LOOK.rideLightPaper });
  });
  it("resolves every field on both grounds", () => {
    for (const light of [false, true]) for (const v of Object.values(row(light))) expect(Number.isFinite(v)).toBe(true);
    expect(Object.keys(row(false)).sort()).toEqual(Object.keys(row(true)).sort());
  });
});
