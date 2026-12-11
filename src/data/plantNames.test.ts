import { describe, expect, it } from "vitest";
import { plantKind, plantName, plantRowName, plantSceneName } from "./plantNames";
import { PARTS_OF, type BracketId, type PartId } from "@/src/engine/domain/plantLayout";
import { METAGRAPHS } from "@/src/engine/config";

const BRACKETS = Object.keys(PARTS_OF) as BracketId[];
const STATIC_PARTS = Object.values(PARTS_OF).flat() as PartId[];

describe("plantName — the plant's one home for its words", () => {
  it("names every bracket and every static part, never by its id", () => {
    for (const id of [...BRACKETS, ...STATIC_PARTS]) {
      const name = plantName(id);
      expect(name, id).not.toBe(id);
      expect(name.length, id).toBeGreaterThan(0);
    }
  });
  it("uses the spec's words", () => {
    expect(plantName("deck")).toBe("Issued and removed");
    expect(plantName("locked")).toBe("Locked");
    expect(plantName("liq.treasury")).toBe("Treasury");
    expect(plantName("liq.stardust")).toBe("Stardust Collective");
    expect(plantName("liq.foundation")).toBe("Team Foundation");
    expect(plantName("liq.community")).toBe("Community");
    expect(plantName("stk.foundation")).toBe("Team Foundation staked");
    expect(plantName("stk.community")).toBe("Community staked");
    expect(plantName("valve.metagraphs")).toBe("Metagraphs staking");
    expect(plantName("drop.protocol")).toBe("Mint to Treasury");
    expect(plantName("drop.stardust")).toBe("Mint to Stardust");
    expect(plantName("drop.validators")).toBe("Mint to validators");
    expect(plantName("drop.delegators")).toBe("Mint to delegators");
  });
  it("names a fee line by its network, the catalog's name by default", () => {
    expect(plantName("fee.transfers")).toBe("Transfer fees");
    expect(plantName("fee.x", (n) => (n === "x" ? "Dor" : n))).toBe("Dor fees");
    const m = METAGRAPHS[0]!;
    expect(plantName(`fee.${m.id}`)).toBe(`${m.name} fees`);
    // A network the catalog does not hold is still a fee line, named by what it is called.
    expect(plantName("fee.DAGnotlisted")).toBe("DAGnotlisted fees");
  });
});

describe("plantSceneName — a part's short name on the scene", () => {
  it("shortens Team's tanks, whose column already says Team, and keeps every other name", () => {
    expect(plantSceneName("liq.treasury")).toBe("Treasury");
    expect(plantSceneName("liq.stardust")).toBe("Stardust");
    expect(plantSceneName("liq.foundation")).toBe("Foundation");
    expect(plantSceneName("locked")).toBe(plantName("locked"));
    expect(plantSceneName("deck")).toBe(plantName("deck"));
  });
  it("says what kind of thing a subject is in a reader's words, never Bracket or Part", () => {
    expect(plantKind("team")).toBe("Holders");
    expect(plantKind("deck")).toBe("Inflation");
    // A container is a holder of its own, never Team's (2026-12-07).
    expect(plantKind("liq.treasury")).toBe("Holders");
    expect(plantKind("stk.community")).toBe("Staked");
    expect(plantKind("valve.treasury")).toBe("Staking");
    expect(plantKind("drop.protocol")).toBe("Mint");
    expect(plantKind("fee.dor")).toBe("Fees");
  });
});

describe("plantRowName — a fee line as a burn-table row", () => {
  it("names the network short: listed by its name, the transfers by their own word", () => {
    expect(plantRowName(`fee.${METAGRAPHS[0]!.id}`)).toBe(METAGRAPHS[0]!.name);
    expect(plantRowName("fee.transfers")).toBe("Transfers");
    expect(plantRowName("liq.treasury")).toBe(plantName("liq.treasury"));
  });
});
