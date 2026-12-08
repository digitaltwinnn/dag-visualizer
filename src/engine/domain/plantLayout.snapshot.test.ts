import { describe, expect, it } from "vitest";
import { layoutPlant, type PlantArrangement } from "./plantLayout";

/** THE WHOLE LAYOUT, PINNED (final review B2): every field of `layoutPlant`'s output for both
 *  arrangements, numbers and Map order included, with no networks, a couple and a dozen. A refactor of
 *  the layout's scaffolding must leave this snapshot untouched — the geometry is a stack of dated user
 *  rulings, and a moved pipe is a regression even when every rule test still holds. A DELIBERATE
 *  geometry change updates it (`vitest -u`) in the same commit, and the diff is the change's record. */
const NETS: Record<string, readonly string[]> = {
  none: [],
  two: ["dor", "ded"],
  twelve: ["dor", "ded", "pacaswap", "elpaca", "stargazer", "pubg", "swapr", "lattice", "kaio", "sunlit", "dtm", "nebula"],
};

describe("plantLayout: the whole layout, pinned", () => {
  for (const arrangement of ["wide", "tall"] as PlantArrangement[]) {
    for (const [name, nets] of Object.entries(NETS)) {
      it(`${arrangement}, ${name} networks`, () => {
        expect(layoutPlant(nets, arrangement)).toMatchSnapshot();
      });
    }
  }
});
