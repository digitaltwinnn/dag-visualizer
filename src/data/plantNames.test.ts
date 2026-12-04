import { describe, expect, it } from "vitest";
import { flowEnds, plantKind, plantName, plantRowName, plantSceneName } from "./plantNames";
import { PARTS_OF, cardKindOf, type BracketId, type PartId } from "@/src/engine/domain/plantLayout";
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
    expect(plantName("deck")).toBe("Input and output");
    expect(plantName("bus")).toBe("Transfers between groups");
    expect(plantName("locked")).toBe("Locked");
    expect(plantName("liq.treasury")).toBe("Treasury");
    expect(plantName("liq.stardust")).toBe("Stardust Collective");
    expect(plantName("liq.foundation")).toBe("Team Foundation");
    expect(plantName("liq.community")).toBe("Community");
    expect(plantName("stk.foundation")).toBe("Team Foundation staked");
    expect(plantName("stk.community")).toBe("Community staked");
    expect(plantName("valve.exchanges")).toBe("Exchanges staking");
    expect(plantName("manifold")).toBe("Validators");
    expect(plantName("drop.protocol")).toBe("Mint to Treasury");
    expect(plantName("drop.stardust")).toBe("Mint to Stardust");
    expect(plantName("drop.validators")).toBe("Mint to validators");
    expect(plantName("drop.delegators")).toBe("Mint to delegators");
  });
  it("names a fee line by its network, the catalog's name by default", () => {
    expect(plantName("fee.transfers")).toBe("Transfer fees");
    expect(plantName("fee.unlisted")).toBe("Unlisted networks' fees");
    expect(plantName("fee.x", (n) => (n === "x" ? "Dor" : n))).toBe("Dor fees");
    const m = METAGRAPHS[0]!;
    expect(plantName(`fee.${m.id}`)).toBe(`${m.name} fees`);
    // A network the catalog does not hold is still a fee line, named by what it is called.
    expect(plantName("fee.DAGnotlisted")).toBe("DAGnotlisted fees");
  });
});

describe("flowEnds — a fee line's source follows its payer", () => {
  it("a listed network's line is Metagraphs → Burn, or Community → Burn while its owner wallet is unread", () => {
    expect(flowEnds("fee.dor")).toEqual([{ label: "Flow", from: "Metagraphs", to: "Output" }]);
    expect(flowEnds("fee.dor", { community: true })).toEqual([{ label: "Flow", from: "Community", to: "Output" }]);
  });
});

describe("flowEnds — a flow's from → to, read off the layout", () => {
  it("every flow part states where it runs from and to; vessels and the deck state none", () => {
    for (const id of [...BRACKETS, ...STATIC_PARTS, "fee.transfers", `fee.${METAGRAPHS[0]!.id}`] as const) {
      const ends = flowEnds(id);
      if (cardKindOf(id) === "flow") expect(ends.length, id).toBeGreaterThan(0);
      else expect(ends, id).toEqual([]);
    }
  });
  it("a drop runs from the mint to the tank it lands in", () => {
    expect(flowEnds("drop.protocol")).toEqual([{ label: "Flow", from: "Mint", to: "Treasury" }]);
    expect(flowEnds("drop.stardust")).toEqual([{ label: "Flow", from: "Mint", to: "Stardust Collective" }]);
    expect(flowEnds("drop.validators")).toEqual([{ label: "Flow", from: "Mint", to: "Validators" }]);
    expect(flowEnds("drop.delegators")).toEqual([{ label: "Flow", from: "Mint", to: "Staked tanks" }]);
  });
  it("a fee line rises from its tank to the burn: a network's from Metagraphs, the transfers' from Community", () => {
    expect(flowEnds(`fee.${METAGRAPHS[0]!.id}`)).toEqual([{ label: "Flow", from: "Metagraphs", to: "Output" }]);
    expect(flowEnds("fee.transfers")).toEqual([{ label: "Flow", from: "Community", to: "Output" }]);
    expect(flowEnds("fee.unlisted")).toEqual([{ label: "Flow", from: "Metagraphs", to: "Output" }]);
  });
  it("a valve pair locks down into the staked tank and pays out back up", () => {
    expect(flowEnds("valve.foundation")).toEqual([
      { label: "Lock", from: "Team Foundation", to: "Team Foundation staked" },
      { label: "Unstake", from: "Team Foundation staked", to: "Team Foundation" },
    ]);
  });
  it("the bus runs between holder brackets", () => {
    expect(flowEnds("bus")).toEqual([{ label: "Flow", from: "A holder group", to: "Another holder group" }]);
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
    expect(plantKind("locked")).toBe("Protocol");
    for (const id of ["deck", "bus"] as const) expect(plantKind(id)).toBe("Flow");
    // A container wears its group's name.
    expect(plantKind("liq.treasury")).toBe("Team");
    expect(plantKind("stk.community")).toBe("Staked");
    expect(plantKind("valve.treasury")).toBe("Staking");
    expect(plantKind("drop.protocol")).toBe("Input");
    expect(plantKind("manifold")).toBe("Input");
    expect(plantKind("fee.dor")).toBe("Output");
  });
});

describe("plantRowName — a fee line as a burn-table row", () => {
  it("names the network short: listed by its name, the unlisted set and the transfers by their own word", () => {
    expect(plantRowName(`fee.${METAGRAPHS[0]!.id}`)).toBe(METAGRAPHS[0]!.name);
    expect(plantRowName("fee.unlisted")).toBe("Unlisted networks");
    expect(plantRowName("fee.transfers")).toBe("Transfers");
    expect(plantRowName("liq.treasury")).toBe(plantName("liq.treasury"));
  });
});
