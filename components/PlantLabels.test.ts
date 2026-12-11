import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A SCENE WORD NAMES ITS TANK, NEVER THE EMPHASIS (user, 2026-12-08: "some labels change when we
// highlight, Stardust becomes Stardust Collective -> structural fix"). The phone's tank names are
// furniture: one name per tank (`plantSceneName`), read from nothing a hover or a selection writes.
// The full names (`plantName`) are the cards', the hover card's and the callout's.
const src = readFileSync(join(__dirname, "PlantLabels.tsx"), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

describe("PlantLabels", () => {
  it("names each tank by its scene name alone", () => {
    expect(src).toMatch(/plantSceneName\(/);
    expect(src).not.toMatch(/\bplantName\(/);
  });
  it("reads no hover or selection channel", () => {
    for (const ch of ["hoverPlant", "plantPart", "plantBracket", "plantSide", "hoverPlantSide", "boxedCard"]) expect(src, ch).not.toContain(ch);
  });
});
