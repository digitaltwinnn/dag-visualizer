// THE SUPPLY PLANT'S WORDS (2026-12-02) — one home for what every bracket and part is called. The
// scene's labels, the rail's cards and pagers and the hover card
// all read these, so a part is never named two ways. Named by what it is (the spec's vocabulary),
// never an id or an instrument code. Pure: the catalog is static data.
import { METAGRAPHS } from "@/src/engine/config";
import type { HolderGroup } from "@/src/data/supplyFacts";
import { familyOf, isBracketId, tailOf, type PlantId } from "@/src/engine/domain/plantLayout";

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
  "drop.protocol": "Mint to Treasury",
  "drop.stardust": "Mint to Stardust",
  "drop.validators": "Mint to validators",
  "drop.delegators": "Mint to delegators",
  "fee.transfers": "Transfer fees",
};

/** A network's name from the catalog, else what it is called on the wire (an unlisted address). */
const catalogName = (netId: string): string => METAGRAPHS.find((m) => m.id === netId)?.name ?? netId;

/** Whose a staked tank or a valve pair is: its liquid tank's name ("Treasury", "Exchanges"). */
const groupOf = (id: string): string => NAMES[`liq.${tailOf(id)}`] ?? id;

/** What the plant calls this bracket or part. A fee line is its network's ("Dor fees"), named by
 *  `netName` (the catalog's by default). */
export function plantName(id: PlantId, netName: (netId: string) => string = catalogName): string {
  const fixed = NAMES[id];
  if (fixed) return fixed;
  const family = familyOf(id);
  if (family === "stk") return `${groupOf(id)} staked`;
  if (family === "valve") return `${groupOf(id)} staking`;
  if (family === "fee") return `${netName(tailOf(id))} fees`;
  return id;
}

/** WHAT KIND OF THING A SUBJECT IS, in a reader's words — its card's eyebrow (user, 2026-12-04: "use
 *  external words", for the plant's own "Bracket" and "Part"). A holder group is "Holders", and so is a
 *  container (user, 2026-12-07: "no 'team' grouping at all" — it wore "Team" until then); a mint line belongs
 *  to the Mint, a fee line to the Fees (user, 2026-12-05: "Mint and Fees", for
 *  "Input" and "Output"); the deck is "Inflation" (user, 2026-12-07: its title is the net rate), the
 *  transfers a flow. */
export function plantKind(id: PlantId): string {
  if (id === "deck") return "Inflation";
  if (isBracketId(id)) return "Holders";
  const family = familyOf(id);
  if (family === "liq") return "Holders";
  if (family === "stk") return "Staked";
  if (family === "valve") return "Staking";
  if (family === "fee") return "Fees";
  return "Mint";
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
 *  network's name, "Transfers". Every other id is its `plantName`. */
const ROW_NAMES: Readonly<Record<string, string>> = {
  "fee.transfers": "Transfers",
};
export function plantRowName(id: PlantId, netName: (netId: string) => string = catalogName): string {
  const fixed = ROW_NAMES[id];
  if (fixed) return fixed;
  if (familyOf(id) === "fee") return netName(tailOf(id));
  return plantName(id, netName);
}
