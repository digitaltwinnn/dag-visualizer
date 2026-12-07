// THE SUPPLY PLANT'S WORDS (2026-12-02) — one home for what every bracket and part is called, and for
// where each flow runs from and to. The scene's labels, the rail's cards and pagers and the hover card
// all read these, so a part is never named two ways. Named by what it is (the spec's vocabulary),
// never an id or an instrument code. Pure: the catalog is static data.
import { METAGRAPHS } from "@/src/engine/config";
import type { HolderGroup } from "@/src/data/supplyFacts";
import { UNLISTED_FEE_LINE, isBracketId, type PlantId } from "@/src/engine/domain/plantLayout";

const GROUP_NAMES: Readonly<Record<HolderGroup, string>> = {
  team: "Team",
  exchanges: "Exchanges",
  metagraphs: "Metagraphs",
  community: "Community",
};

/** Every id whose name is fixed — the brackets and the static parts. The families (`stk.`, `valve.`,
 *  `fee.`) are worded below from their group or network. */
const NAMES: Readonly<Record<string, string>> = {
  // What the deck shows, not what moves it (user, 2026-12-06, option A): $DAG issued into and removed
  // from the supply; the mint and the fees are the mechanisms, named on the lines and the clocks.
  deck: "Issued and removed",
  ...GROUP_NAMES,
  locked: "Locked",
  "liq.treasury": "Treasury",
  "liq.stardust": "Stardust Collective",
  "liq.foundation": "Team Foundation",
  "liq.exchanges": "Exchanges",
  "liq.bridge": "Bridge",
  "liq.metagraphs": "Metagraphs",
  "liq.community": "Community",
  manifold: "Validators",
  "drop.protocol": "Mint to Treasury",
  "drop.stardust": "Mint to Stardust",
  "drop.validators": "Mint to validators",
  "drop.delegators": "Mint to delegators",
  "fee.transfers": "Transfer fees",
  [UNLISTED_FEE_LINE]: "Unlisted networks' fees",
};

/** A network's name from the catalog, else what it is called on the wire (an unlisted address). */
const catalogName = (netId: string): string => METAGRAPHS.find((m) => m.id === netId)?.name ?? netId;

/** The family of a part id — the part before its first dot ("stk", "valve", "fee"), "" for none. */
const familyOf = (id: string): string => (id.includes(".") ? id.slice(0, id.indexOf(".")) : "");

/** Whose a staked tank or a valve pair is: its liquid tank's name ("Treasury", "Exchanges"). */
const groupOf = (id: string): string => NAMES[`liq.${id.slice(id.indexOf(".") + 1)}`] ?? id;

/** What the plant calls this bracket or part. A fee line is its network's ("Dor fees"), named by
 *  `netName` (the catalog's by default). */
export function plantName(id: PlantId, netName: (netId: string) => string = catalogName): string {
  const fixed = NAMES[id];
  if (fixed) return fixed;
  const family = familyOf(id);
  if (family === "stk") return `${groupOf(id)} staked`;
  if (family === "valve") return `${groupOf(id)} staking`;
  if (family === "fee") return `${netName(id.slice(4))} fees`;
  return id;
}

/** WHAT KIND OF THING A SUBJECT IS, in a reader's words — its card's eyebrow (user, 2026-12-04: "use
 *  external words", for the plant's own "Bracket" and "Part"). A holder group is "Holders", and so is a
 *  container (user, 2026-12-07: "no 'team' grouping at all" — it wore "Team" until then); a mint line and the
 *  validators belong to the Mint, a fee line to the Fees (user, 2026-12-05: "Mint and Fees", for
 *  "Input" and "Output"); the deck is "Inflation" (user, 2026-12-07: its title is the net rate), the
 *  transfers a flow. */
export function plantKind(id: PlantId): string {
  if (id === "deck") return "Inflation";
  if (id === "locked") return "Protocol";
  if (isBracketId(id)) return "Holders";
  const family = familyOf(id);
  if (family === "liq") return "Holders";
  if (family === "stk") return "Staked";
  if (family === "valve") return "Staking";
  if (family === "fee") return "Fees";
  return "Mint";
}

/** One run of a flow: its label on the card and its two ends. */
export type FlowEnd = { label: string; from: string; to: string };

/** Where each mint drop lands (the layout's drop pipes end on these). */
const DROP_TO: Readonly<Record<string, string>> = {
  "drop.protocol": NAMES["liq.treasury"]!,
  "drop.stardust": NAMES["liq.stardust"]!,
  "drop.validators": NAMES.manifold!,
  "drop.delegators": "Staked tanks",
};

/** A FLOW's from → to, read off the layout's own pipes: a mint drop runs from the mint to the tank it
 *  lands in, a fee line rises from its tank to the burn (a network's from Metagraphs, the transfers'
 *  from Community), a valve pair locks down into its group's staked tank and pays out back up, and
 *  the bus runs between holder brackets. Vessels and the deck run nowhere: none. */
export function flowEnds(id: PlantId, opts: { community?: boolean } = {}): FlowEnd[] {
  const drop = DROP_TO[id];
  if (drop) return [{ label: "Flow", from: "Mint", to: drop }];
  // The transfers' line rises from Community (paid by the sender); the unlisted networks' from
  // Metagraphs, with the listed ones.
  if (id === UNLISTED_FEE_LINE) return [{ label: "Flow", from: NAMES["liq.metagraphs"]!, to: "Fees" }];
  if (id === "fee.transfers") return [{ label: "Flow", from: NAMES["liq.community"]!, to: "Fees" }];
  const family = familyOf(id);
  // A listed network's line rises from Metagraphs, or from Community while its owner wallet is unread.
  if (family === "fee") return [{ label: "Flow", from: NAMES[opts.community ? "liq.community" : "liq.metagraphs"]!, to: "Fees" }];
  if (family === "valve") {
    const g = groupOf(id);
    return [
      { label: "Lock", from: g, to: `${g} staked` },
      { label: "Unstake", from: `${g} staked`, to: g },
    ];
  }
  return [];
}

/** A PART'S NAME ON THE SCENE AND IN THE EXPLORER, said short: "Stardust Collective" and "Team
 *  Foundation" are "Stardust" and "Foundation" there (user, 2026-12-03; Team's columns are named by
 *  their containers since 2026-12-07, the phone's words). The cards keep `plantName`'s full words. */
const SCENE_NAMES: Readonly<Record<string, string>> = {
  "liq.stardust": "Stardust",
  "liq.foundation": "Foundation",
};
export function plantSceneName(id: PlantId): string {
  return SCENE_NAMES[id] ?? plantName(id);
}

/** A FEE LINE AS A ROW of the deck card's burn table: the network it is, said short — a listed
 *  network's name, "Unlisted networks", "Transfers". Every other id is its `plantName`. */
const ROW_NAMES: Readonly<Record<string, string>> = {
  [UNLISTED_FEE_LINE]: "Unlisted networks",
  "fee.transfers": "Transfers",
};
export function plantRowName(id: PlantId, netName: (netId: string) => string = catalogName): string {
  const fixed = ROW_NAMES[id];
  if (fixed) return fixed;
  if (familyOf(id) === "fee") return netName(id.slice(4));
  return plantName(id, netName);
}
