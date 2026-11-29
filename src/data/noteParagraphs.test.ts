import { describe, it, expect } from "vitest";
import { noteParagraphs } from "@/src/data/noteParagraphs";

describe("noteParagraphs — a headline, then one paragraph per further sentence", () => {
  const note =
    "Over the last 24 hours the anchoring rhythm sped up slightly: 344 global snapshots per hour, up 3% on the usual. Fees fell to 19 $DAG per hour, down 19%. The longest gap ran about 1 minute; each global snapshot holds about 10 metagraph snapshots.";

  it("splits a note into its sentences, the first the headline", () => {
    expect(noteParagraphs(note)).toEqual([
      "Over the last 24 hours the anchoring rhythm sped up slightly: 344 global snapshots per hour, up 3% on the usual.",
      "Fees fell to 19 $DAG per hour, down 19%.",
      "The longest gap ran about 1 minute; each global snapshot holds about 10 metagraph snapshots.",
    ]);
  });

  it("keeps a one-sentence note whole", () => {
    expect(noteParagraphs("Over the last 7 days the DAG held 55 nodes.")).toEqual(["Over the last 7 days the DAG held 55 nodes."]);
  });

  it("never splits inside a decimal or a name with a dot", () => {
    expect(noteParagraphs("USDC.dag moved 1.5K $DAG over the last day. Fees held.")).toEqual(["USDC.dag moved 1.5K $DAG over the last day.", "Fees held."]);
  });

  it("reads a line break the model wrote as plain space between sentences", () => {
    expect(noteParagraphs("First finding here.\nSecond one follows.")).toEqual(["First finding here.", "Second one follows."]);
  });

  it("returns nothing for an empty note", () => {
    expect(noteParagraphs("   ")).toEqual([]);
  });
});
