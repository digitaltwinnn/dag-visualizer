// A SUBJECT CARD HOVERS ITS OWN SUBJECT (user, 2026-11-09: "Right card rung, hover on 'data block'
// card but metagraph snapshot gets the hover; fix structurally"). Convention 9 says a surface hovers
// the subject it would COMMIT. The Data block card broke it quietly: with no channel of its own it
// paired on its snapshot's (`hoverMetaSnap`), so hovering the data block lit the snapshot's tile and
// card. It has its own channel now (`hoverDataBlock`), and this file keeps every rail card on its own.
//
// Scope: each subject card's file, and the hover channels its `subjectPairing` calls may name. A
// file with several cards (Inspector's snapshot, node, country and group cards) lists each card's
// channel. Two cards of different subjects may never pair on one channel, and every
// `components/inspector/*Pane.tsx` that pairs must be listed here, so a new card joins the table.
// The Data block card lists two channels: the card pairs on its data block, and its organisation
// rows (2026-11-27) on `hoverSubmitter` — each row is an organisation, the subject it previews.
// The Supply view's bracket and part cards (2026-12-02) are ONE pane, `PlantPartPane.tsx`, that pairs
// on `hoverPlant` for the id of ITS OWN slot (the committed bracket, or the committed part) — the
// plant's one channel, which the scene's tanks, frames and pipes ride; the Supply card pairs nothing
// (the plant whole is no hover subject). A FEE LINE is a network (convention 9, Task 10), so the same
// pane ALSO pairs a fee line's card on `hoverFilter` for that network — the one channel two cards
// share by design, because the Metagraph card and a fee line's card ARE the same subject, a network.
// Exempt, with its reason: `TrendInstantPane.tsx` pairs the network ROWS inside the Moment card on
// `hoverFilter` (each row is a network, the subject it commits); the card itself pairs nothing. The
// Data submitters card's network rows under All (`TrendSubmittersPane.tsx`, 2026-11-27) are the same
// rows with the same commit, so the same exemption.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Each subject card's file → the hover channels its pairings may name (one per card it holds). */
const CARD_CHANNELS: Record<string, readonly string[]> = {
  "components/Inspector.tsx": ["hoverSnapOrd", "hoverNodeId", "hoverCountry", "hoverGroup"],
  "components/ContextCard.tsx": ["hoverFilter"],
  "components/inspector/MetaSnapPane.tsx": ["hoverMetaSnap"],
  "components/inspector/BlockPane.tsx": ["hoverBlock"],
  "components/inspector/DataBlockPane.tsx": ["hoverDataBlock", "hoverSubmitter"],
  "components/inspector/PlantPartPane.tsx": ["hoverPlant", "hoverFilter"],
};
/** Panes whose pairings are rows inside the card, not the card (see the header). */
const ROW_PAIRING = new Set(["components/inspector/TrendInstantPane.tsx", "components/inspector/TrendSubmittersPane.tsx"]);

/** The first argument of every `subjectPairing(` call in a source. */
function pairedChannels(src: string): string[] {
  return [...src.matchAll(/subjectPairing(?:<[^>]*>)?\(\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]!);
}

describe("a subject card hovers its own subject", () => {
  it("every card pairs only on its own subject's channel", () => {
    const offenders: string[] = [];
    for (const [file, allowed] of Object.entries(CARD_CHANNELS)) {
      for (const ch of pairedChannels(readFileSync(file, "utf8"))) {
        if (!allowed.includes(ch)) offenders.push(`${file} pairs on ${ch}`);
      }
    }
    expect(offenders).toEqual([]);
  });
  it("the Data block card pairs on the data block's channel, never its snapshot's; its rows on their organisation's", () => {
    const channels = pairedChannels(readFileSync("components/inspector/DataBlockPane.tsx", "utf8"));
    expect(channels).toEqual(["hoverDataBlock", "hoverSubmitter"]);
  });
  it("the bracket and part cards pair on hoverPlant, each for its own slot's committed id; a fee line also on its network", () => {
    const src = readFileSync("components/inspector/PlantPartPane.tsx", "utf8");
    expect(pairedChannels(src)).toEqual(["hoverPlant", "hoverFilter"]);
    // The network pairing is the fee line's alone: keyed on `feeNetOf(id)`, and only when it names one.
    expect(src).toMatch(/const net = feeNetOf\(id\)/);
    expect(src).toMatch(/subjectPairing<string>\(hoverFilter, net,/);
    // The one pairing keys on the slot's own subject: the bracket card on the bracket, the part card on the part.
    expect(src).toMatch(/const held = useStore\(\(s\) => \(slot === "bracket" \? s\.plantBracket : s\.plantPart\)\)/);
    // …and the Input and output card, in its own slot, on the deck.
    expect(src).toMatch(/const id: PlantId \| null = slot === "deck" \? "deck" : held/);
    expect(src).toMatch(/subjectPairing<PlantId>\(hoverPlant, id,/);
    expect(pairedChannels(readFileSync("components/inspector/SupplyPane.tsx", "utf8"))).toEqual([]);
  });
  it("no two cards of different subjects share a channel", () => {
    const owner = new Map<string, string>();
    const clashes: string[] = [];
    for (const [file, channels] of Object.entries(CARD_CHANNELS)) {
      for (const ch of channels) {
        // A fee line's card and the Metagraph card are one subject, a network (see the header).
        if (ch === "hoverFilter" && file === "components/inspector/PlantPartPane.tsx") continue;
        const prev = owner.get(ch);
        if (prev && prev !== file) clashes.push(`${ch}: ${prev} and ${file}`);
        owner.set(ch, file);
      }
    }
    expect(clashes).toEqual([]);
  });
  it("every inspector pane that pairs is in the table", () => {
    const dir = "components/inspector";
    const missing = readdirSync(dir)
      .filter((n) => n.endsWith("Pane.tsx"))
      .map((n) => join(dir, n))
      .filter((f) => !ROW_PAIRING.has(f) && !(f in CARD_CHANNELS) && pairedChannels(readFileSync(f, "utf8")).length > 0);
    expect(missing).toEqual([]);
  });
});
