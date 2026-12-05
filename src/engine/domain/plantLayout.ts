/**
 * The Supply view's plant, as pure layout: the tanks, the brackets that frame them, the pipes that
 * join them and the anchors a card or a bead reads. Three levels stacked straight up on one z: the
 * flow deck on top (Inflow left, Outflow right), the liquid tanks above, the staked tanks on the
 * floor directly beneath their bracket's liquid tank(s). Locked stands to the right of every bracket. Coordinates are plain tuples; the distances are tuned live.
 * Consumed by the scene adapter, the selection table, the bead system and the holder groups.
 */
import type { HolderGroup, LiquidTank, MintClass } from "@/src/data/supplyFacts";
import { UNLISTED_KEY } from "./ledgerBands";

export type Vec3 = readonly [number, number, number];

export type BracketId = "deck" | HolderGroup | "locked" | "bus";
export type PartId =
  | `liq.${LiquidTank}`
  | `stk.${LiquidTank}`
  | "manifold"
  | `drop.${MintClass}`
  | `fee.${string}`
  | `valve.${LiquidTank}`;
export type PlantId = BracketId | PartId;
/** The two shelves the tank rows stand on: named once each, so a tank's label need not say its row. */
export type ShelfId = "shelf.liquid" | "shelf.staked";
/** Everything that carries a label in the scene: the plant's subjects and the two shelves. */
/** The deck's two terminals: where $DAG enters the plant (the mint) and where it leaves (the fees). */
export type IoId = "io.in" | "io.out";
/** A terminal's PORT: a round glass port `r` in radius, facing the front, touching its pipe's end. */
export const IO_PORT = { r: 1.25 } as const;
export type Terminal = { id: IoId; at: Vec3 };
export type LabelId = PlantId | ShelfId | IoId;
export interface Shelf { id: ShelfId; min: Vec3; max: Vec3 }
/** How far a shelf runs past its outer tanks (x) and their depth (z), how far under a tank's base
 *  its top lies (the vessel's base stands on it) and how thick it is. */
/** How far a back wall stops short of its bracket's sides, so neighbouring walls never touch. */
export const WALL_GAP = 0.15;
export const SHELF = { padX: 1.1, padZ: 0.9, drop: 0.28, thick: 0.16 } as const;
export type PipeId =
  | "mint.header"
  | `drop.${MintClass}`
  | `fee.${string}`
  | "burn.header"
  | "bus"
  | `lock.${LiquidTank}`
  | `payout.${LiquidTank}`;

export type TankSlot = {
  id: PlantId;
  x: number; y: number; z: number; // the tank's base centre
  w: number; h: number; d: number;
  plane: "liquid" | "staked" | "locked";
};
export type BracketFrame = { id: BracketId; min: Vec3; max: Vec3; side?: "in" | "out" };
export type PlantLayout = {
  tanks: TankSlot[];
  brackets: BracketFrame[];
  pipes: Map<PipeId, Vec3[]>;
  anchors: Map<PlantId, Vec3>;
  /** THE STAKED ROW'S HEADER, in pieces that stand only while a tank they feed does (user, 2026-12-04:
   *  "hide the stub when its tank is hidden"): each stub down into one staked tank serves that tank, and
   *  each header segment serves every tank beyond it, away from the drop. A piece is drawn while any
   *  tank it `serves` is on the stage (`tankOnStage`). Drawn as part of `pipe`; no bead rides one. */
  stubs: { pipe: PipeId; serves: PlantId[]; run: Vec3[] }[];
  /** The Input and Output terminals' centres: one height, the mint header's and the fee lanes' middle. */
  terminals: Terminal[];
  /** Each plane's scale lines: the base (`y`) and height (`h`) of its tanks; where the lines stand
   *  between is the readings' (`scaleMarks`). */
  scaleLines: { plane: "liquid" | "staked"; y: number; h: number }[];
  /** The two shelves: one slab under the liquid row, one under the staked row, the same span (Team to
   *  Community), so they stack. Locked stands outside both, as it stands outside the brackets. */
  shelves: Shelf[];
  /** THE BACK WALLS (user, 2026-12-03, option C over uprights): one flat panel behind each holder
   *  bracket, at the shelves' back edge, from under the staked shelf to over the bracket's liquid
   *  tanks — what says the upper and lower tank of a column are one subject. `min`/`max` share one z. */
  walls: { id: HolderGroup; min: Vec3; max: Vec3 }[];
  /** Each liquid tank's short riser to the bus: from the tank's back face to the bus line. Static
   *  lines, no beads on them. */
  risers: Map<LiquidTank, Vec3[]>;
  /** Where each liquid tank's riser meets the bus, as a 0..1 parameter along the one `bus` pipe: a
   *  crossing's beads run between its two tanks' parameters. */
  busT: Map<LiquidTank, number>;
};

/** A tank's box: a ROUND vessel stands in it, so `w` and `d` are both its diameter (design round 1,
 *  user 2026-12-03). */
export const TANK_SIZE = { w: 3.5, h: 5, d: 3.5 } as const;
/** The thinnest level drawn, as a fraction of tank height. */
export const FILM_MIN = 0.01;
/** Height of the header just above the staked tanks, where the delegators' drop ends. */
export const STAKED_HEADER_Y = 5.45;

const GROUPS: readonly HolderGroup[] = ["team", "exchanges", "bridge", "community", "metagraphs"];
const TEAM_TANKS = ["treasury", "stardust", "foundation"] as const;
const MINT_CLASSES: readonly MintClass[] = ["protocol", "stardust", "validators", "delegators"];

// One z for every plane; the bus alone steps behind the liquid tanks. The 3-unit gap between a staked
// tank's top (5) and the liquid base (8) holds the valve and its readout.
const LIQ_Y = 8, STK_Y = 0, PLANT_Z = 0, DECK_Y = 16, LANE_Y = 14.8, BUS_Z = -2.2;
const DECK_Z = PLANT_Z;
/** COMMUNITY STANDS LEFT OF METAGRAPHS (user, 2026-12-04: "switch the containers of community and
 *  metagraph … and their pipes"): the Metagraphs tank, where every network's fee line starts, is the
 *  one next to Output, so the fee stack rises beside its terminal and only the transfers' line and
 *  the validators' drop reach Community. */
const COL_X: Record<HolderGroup, number> = { team: -19, exchanges: -7, bridge: 0, community: 7, metagraphs: 14 };
/** The rightmost holder column: where the shelves and the bus end. */
const RIGHT_X = COL_X.metagraphs;
const LIQ_X: Record<LiquidTank, number> = {
  treasury: -24, stardust: -19, foundation: -14,
  exchanges: -7, bridge: 0, community: 7, metagraphs: 14,
};
const LOCKED_X = 24;
const DROP_X: Record<MintClass, number> = { protocol: -24, stardust: -19, validators: -10, delegators: -3 };
const MINT_X0 = -24.5;
const BURN_X0 = 9, FLARE_X = 21.5;
/** The fee lines' lanes are STACKED OVER the burn header, one above the next (user, 2026-12-03: "don't
 *  put pipes behind each other but on top so that they can all be seen from our camera angle"): the
 *  first runs `FEE_DY_MIN` above the header and each next one `FEE_DY` higher, all in the header's own
 *  plane, after a lift of `FEE_LIFT` off its tank's top. `FEE_RISE` is how far either side of its
 *  tank's centre a line's riser may stand. */
/** How far off its centre a tank's top takes an inflow (left) or gives an outflow (right), × its width. */
const PORT_SIDE = 0.25;
const FEE_DY_MIN = 0.45, FEE_DY = 0.32, FEE_LIFT = 0.5, FEE_RISE = 1.2;
/** The output's collector: the fee lanes fan IN to one point this far before the Output terminal (as they fan
 *  OUT of their tank), starting `FEE_FAN` before it, and one short header carries the fees on. */
const BURN_NECK = 1.2, FEE_FAN = 2.6;
/** How far behind the plant's plane the staked row's header runs (clear of the valve runs). */
const STAKED_HEADER_DZ = -0.9;

export const PARTS_OF: Record<BracketId, readonly PartId[]> = {
  deck: [...MINT_CLASSES.map((c): PartId => `drop.${c}`), "manifold"],
  // EACH CONTAINER HAS ITS OWN STAKED TANK AND VALVE PAIR (user, 2026-12-04: "split it into three
  // staked tanks" — one shared Team tank lit Treasury with a stake that is Team Foundation's).
  team: [
    "liq.treasury", "liq.stardust", "liq.foundation",
    "stk.treasury", "stk.stardust", "stk.foundation",
    "valve.treasury", "valve.stardust", "valve.foundation",
  ],
  exchanges: ["liq.exchanges", "stk.exchanges", "valve.exchanges"],
  bridge: ["liq.bridge", "stk.bridge", "valve.bridge"],
  metagraphs: ["liq.metagraphs", "stk.metagraphs", "valve.metagraphs"],
  community: ["liq.community", "stk.community", "valve.community"],
  locked: [],
  bus: [],
};

/** The bracket ids, read off the bracket table itself so a new bracket joins by construction. */
const BRACKETS: ReadonlySet<string> = new Set(Object.keys(PARTS_OF));
/** Is this plant id a BRACKET (else a part)? Asked of the table, never of the id's spelling. */
export function isBracketId(id: PlantId): id is BracketId {
  return BRACKETS.has(id);
}

/** A listed network's COMMUNITY-ROUTED fee line: the same path from the Community tank's anchor, drawn
 *  only while the network's owner wallet is unread (its payer's balance is counted in Community). Its
 *  subject stays the network's own line. */
const COMMUNITY_SUFFIX = ".community";
export const communityLine = (line: `fee.${string}`): PipeId => `${line}${COMMUNITY_SUFFIX}`;
/** Is this pipe a fee line's Community variant? */
export const isCommunityLine = (pipe: PipeId): boolean => /^fee\..+\.community$/.test(pipe);

/** The unlisted networks' one fee line: every network outside the catalog burns on it, summed. */
export const UNLISTED_FEE_LINE = `fee.${UNLISTED_KEY}` as const;

/** A bracket's parts; the deck gains one fee line per listed network, then the unlisted networks'
 *  line, then the transfers' line. */
export function partsOf(bracket: BracketId, feeNets: readonly string[]): readonly PartId[] {
  if (bracket !== "deck") return PARTS_OF[bracket];
  return [...PARTS_OF.deck, ...feeNets.map((n): PartId => `fee.${n}`), UNLISTED_FEE_LINE, "fee.transfers"];
}

/** THE NETWORK A FEE LINE IS (convention 9: a fee line is a network, so it also pairs on the network
 *  channel): a listed network's id, the unlisted set's for the unlisted line, the DAG's for the
 *  transfers' line — the inverse of `feeLineOfNet`, so a hover runs both ways — and null for every
 *  other plant id. */
export function feeNetOf(id: PlantId): string | null {
  if (familyOf(id) !== "fee") return null;
  if (id === "fee.transfers") return "dag";
  return id.slice(id.indexOf(".") + 1);
}

/** THE SUBJECT A PIPE PICKS AND EMPHASISES AS: a drop or a fee line is its own part, a valve's two
 *  runs are its valve, the mint and burn headers are the deck, the bus is itself. */
export function pipeSubject(pipe: PipeId): PlantId {
  if (pipe === "mint.header" || pipe === "burn.header") return "deck";
  if (isCommunityLine(pipe)) return pipe.slice(0, -COMMUNITY_SUFFIX.length) as PlantId;
  const family = familyOf(pipe);
  if (family === "lock" || family === "payout") return `valve.${pipe.slice(pipe.indexOf(".") + 1) as LiquidTank}`;
  return pipe as PlantId;
}

/** THE FEE LINE A NETWORK BURNS ON — ONE RULE for the filter's lit line and a hovered network's
 *  preview: a listed network (in `feeNets`) its own line; the DAG the transfers' line (its transfer
 *  fees are the DAG's own burn); any other network the unlisted networks' line, which carries its
 *  fees; none for All or no network. A former id is resolved to its network by the caller's data
 *  layer before it reaches here (a filter is always a current id). */
export function feeLineOfNet(net: string | null, feeNets: readonly string[]): PipeId | null {
  if (net == null || net === "all") return null;
  if (net === "dag") return "fee.transfers";
  return feeNets.includes(net) ? `fee.${net}` : UNLISTED_FEE_LINE;
}

/** IS THIS PIPE DIMMED UNDER A FILTER'S LINE: only a fee line other than the filter's own steps back;
 *  with no filter line (All, no network) nothing does, and a tank, mint pipe, valve or the bus never does. */
export function feeLineDimmed(pipe: string, filterLine: PipeId | null): boolean {
  return filterLine != null && familyOf(pipe) === "fee" && pipe !== filterLine;
}

const TEAM_LIQ = new Set<string>(TEAM_TANKS);
/** The family of an id: the part before its first dot ("liq", "stk", "valve", "drop", "fee"). */
const familyOf = (id: string): string => id.split(".")[0];

export function bracketOf(id: PartId): BracketId {
  const family = familyOf(id);
  if (id === "manifold" || family === "drop" || family === "fee") return "deck";
  const name = id.slice(id.indexOf(".") + 1);
  // A container's liquid tank, its staked tank and its valve pair are all Team's.
  if (TEAM_LIQ.has(name)) return "team";
  return name as HolderGroup;
}

export function cardKindOf(id: PlantId): "vessel" | "flow" | "deck" {
  if (id === "deck") return "deck";
  const family = familyOf(id);
  if (id === "bus" || family === "drop" || family === "fee" || family === "valve") return "flow";
  return "vessel";
}

/** THE PART WHOSE CARD AN ID OPENS (user, 2026-12-04: a card for Input and output, a card for each
 *  group of holders, a card for each container, "combine/highlight both liquid + staked"). A CONTAINER
 *  is one of Team's three wallets' tanks (Treasury, Stardust Collective, Team Foundation): its card
 *  states its liquid balance and its stake together, and its own staked tank and valve pair open that
 *  same card. Every other group is ONE container, so its tanks and its valve open the group's own card. A mint drop,
 *  the validators' stop and a fee line stay parts of the deck. Null: the id's bracket is its card. */
export function cardPartOf(id: PlantId): PartId | null {
  if (isBracketId(id)) return null;
  const family = familyOf(id);
  if (family === "liq" || family === "stk" || family === "valve") {
    return bracketOf(id) === "team" ? `liq.${id.slice(id.indexOf(".") + 1) as LiquidTank}` : null;
  }
  return id;
}

/** THE SUBJECT AN ID COMMITS AND HOVERS AS (convention 9: a surface hovers what it would commit):
 *  its card's part, else its bracket. */
export function cardSubjectOf(id: PlantId): PlantId {
  return isBracketId(id) ? id : cardPartOf(id) ?? bracketOf(id);
}

/** A bracket's parts that have a card of their own, in the layout's order: Team's three containers,
 *  the deck's lines; none for a group that is one container, Locked or the bus. */
export function cardPartsOf(bracket: BracketId, feeNets: readonly string[]): readonly PartId[] {
  return partsOf(bracket, feeNets).filter((p) => cardPartOf(p) === p);
}

/** THE STAKED TANK A CONTAINER'S STAKE STANDS IN: its own, directly under its liquid tank, lit with
 *  the container. Null for every id that is not a container. */
export function containerStakeOf(id: PlantId): PlantId | null {
  if (isBracketId(id) || familyOf(id) !== "liq" || cardPartOf(id) == null) return null;
  return `stk.${id.slice(id.indexOf(".") + 1) as LiquidTank}`;
}

/** WHETHER A TANK STANDS ON THE STAGE, from its reading's share (`undefined`: it has no reading
 *  source; `null`: its reading has not landed). A tank with no source is off the stage; one still
 *  being read stands as its empty shell. A STAKED tank whose stake is a MEASURED ZERO is off the stage
 *  too (user, 2026-12-04: "if absolutely nothing is staked, should we show the container at the staked
 *  row?" — an empty glass under a lock and a payout valve says staking happens there). Its slot on the
 *  shelf stays, and it returns when a reading above zero lands. A liquid tank at zero keeps its plate. */
export function tankOnStage(id: PlantId, share: number | null | undefined): boolean {
  if (share === undefined) return false;
  return !(share === 0 && !isBracketId(id) && familyOf(id) === "stk");
}

/** THE STAKED TANK A VALVE SERVES: a valve pair's `stk.<tank>`, null for every other id. A valve
 *  pair is drawn only while its staked tank is on the stage (`tankOnStage`): with nothing staked
 *  there is no tank for it to lock into or pay out of. */
export function valveTankOf(id: PlantId): PlantId | null {
  if (familyOf(id) !== "valve") return null;
  return `stk.${id.slice(id.indexOf(".") + 1) as LiquidTank}`;
}

/** How full the LARGEST tank stands (user, 2026-12-03: "makes sense to have the biggest tank be 90%
 *  full, so that they don't all look almost empty"). */
export const FULL_AT = 0.9;
/** The most scale marks a tank carries. */
export const SCALE_MARKS_MAX = 9;

/** The share of the ledger supply a FULL tank would hold: the largest reading stands at `FULL_AT`,
 *  and every tank on both planes shares the one scale. 1 (a tank is the whole supply) while no
 *  reading is above zero. */
export function scaleTop(shares: Iterable<number | null | undefined>): number {
  let max = 0;
  for (const s of shares) if (s != null && s > max) max = s;
  return max > 0 ? max / FULL_AT : 1;
}

/** Share of the ledger supply as a fraction of tank height on a scale whose full tank holds `top`:
 *  0 for a plate, else at least the film. */
export function levelOf(share: number, top: number = 1): number {
  if (!(share > 0)) return 0;
  return Math.min(1, Math.max(FILM_MIN, share / top));
}

/** THE SCALE MARKS STATE AMOUNTS (user, 2026-12-05: "instead of % on the container scales use the
 *  actual values"): a full tank holds `top × ledger` $DAG, and a mark stands at each whole STEP of
 *  $DAG under that — the smallest round step (1, 2 or 5 times a power of ten: a 2.5 step would
 *  print 1.25B as "1.3B", a figure that is not the mark's) that fits at most `SCALE_MARKS_MAX`
 *  marks, so the figures read "200M", "400M", … "1.8B" exactly. `at` is the mark's
 *  fraction of tank height, `amount` its $DAG. No ledger reading, no marks: an amount is never
 *  drawn off a supply nobody read. A mark AT the top is not drawn. */
export function scaleMarks(top: number, ledger: number | null | undefined): { at: number; amount: number }[] {
  if (ledger == null || !(ledger > 0) || !(top > 0)) return [];
  const full = top * ledger;
  let step = 0;
  for (let p = Math.pow(10, Math.floor(Math.log10(full)) - 2); step === 0; p *= 10) {
    for (const m of [1, 2, 5]) {
      if (Math.ceil(full / (m * p) - 1e-9) - 1 <= SCALE_MARKS_MAX) { step = m * p; break; }
    }
  }
  const out: { at: number; amount: number }[] = [];
  for (let k = 1; k * step < full * (1 - 1e-9); k++) out.push({ at: (k * step) / full, amount: k * step });
  return out;
}

export function pipeLength(path: readonly Vec3[]): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  }
  return len;
}

export function layoutPlant(feeNets: readonly string[]): PlantLayout {
  const { w, h, d } = TANK_SIZE;
  const tanks: TankSlot[] = [];
  const anchors = new Map<PlantId, Vec3>();
  const pipes = new Map<PipeId, Vec3[]>();
  const top = (x: number, y: number, z: number): Vec3 => [x, y + h, z];

  for (const t of Object.keys(LIQ_X) as LiquidTank[]) {
    tanks.push({ id: `liq.${t}`, x: LIQ_X[t], y: LIQ_Y, z: PLANT_Z, w, h, d, plane: "liquid" });
    anchors.set(`liq.${t}`, top(LIQ_X[t], LIQ_Y, PLANT_Z));
  }
  // One staked tank directly under every liquid tank: Team's three containers each have their own.
  for (const t of Object.keys(LIQ_X) as LiquidTank[]) {
    tanks.push({ id: `stk.${t}`, x: LIQ_X[t], y: STK_Y, z: PLANT_Z, w, h, d, plane: "staked" });
    anchors.set(`stk.${t}`, top(LIQ_X[t], STK_Y, PLANT_Z));
  }
  tanks.push({ id: "locked", x: LOCKED_X, y: STK_Y, z: PLANT_Z, w, h, d, plane: "locked" });
  anchors.set("locked", top(LOCKED_X, STK_Y, PLANT_Z));

  // Brackets: each holder column spans both of its levels.
  const brackets: BracketFrame[] = [];
  for (const g of GROUPS) {
    const xs = g === "team" ? [LIQ_X.treasury, LIQ_X.foundation] : [COL_X[g], COL_X[g]];
    brackets.push({
      id: g,
      min: [xs[0] - w / 2 - 0.5, STK_Y - 0.5, PLANT_Z - d / 2 - 0.5],
      max: [xs[1] + w / 2 + 0.5, LIQ_Y + h + 0.5, PLANT_Z + d / 2 + 0.5],
    });
    anchors.set(g, [(xs[0] + xs[1]) / 2, STK_Y, PLANT_Z]);
  }
  // INPUT AND OUTPUT STAND ON ONE LINE (user, 2026-12-03): the fee lanes stack from `DECK_Y` up, the
  // Output terminal stands at the stack's MIDDLE so the lanes fan in to it level, pointing right, and
  // the mint header and its Input terminal run at that same height.
  const lanes = feeNets.length + 2;
  const ioY = DECK_Y + FEE_DY_MIN + (FEE_DY * (lanes - 1)) / 2;
  const terminals: Terminal[] = [
    { id: "io.in", at: [MINT_X0 - IO_PORT.r, ioY, DECK_Z] },
    { id: "io.out", at: [FLARE_X + IO_PORT.r, ioY, DECK_Z] },
  ];
  brackets.push({ id: "deck", side: "in", min: [MINT_X0 - IO_PORT.r * 2, ioY - 1, DECK_Z - 1.5], max: [LIQ_X.community - w * PORT_SIDE + 0.5, ioY + 1, DECK_Z + 1.5] });
  brackets.push({ id: "deck", side: "out", min: [BURN_X0 - 2, DECK_Y - 1, DECK_Z - 1.5], max: [FLARE_X + IO_PORT.r * 2, DECK_Y + FEE_DY_MIN + FEE_DY * lanes, DECK_Z + 1.5] });
  anchors.set("deck", [0, ioY, DECK_Z]);

  // The deck: inflow.
  const liqTop = (t: LiquidTank) => anchors.get(`liq.${t}`)!;
  // COMMUNITY'S IN AND OUT STAND APART (user, 2026-12-04: its output "should not start from same
  // place as input"): the validators' drop lands on the LEFT of the tank's top, its fee lines leave
  // from the RIGHT.
  const comTop = liqTop("community");
  const comIn: Vec3 = [comTop[0] - w * PORT_SIDE, comTop[1], comTop[2]], comOut: Vec3 = [comTop[0] + w * PORT_SIDE, comTop[1], comTop[2]];
  // THE HEADER RUNS RIGHT TO ITS LAST DROP, AND EVERY DROP GOES STRAIGHT DOWN (user, 2026-12-04: "why
  // does mint to validators not just go right and then down"): the validators' drop is the header's
  // end over Community (it branched off early and ran its own lane under the header until then).
  pipes.set("mint.header", [[MINT_X0, ioY, DECK_Z], [comIn[0], ioY, DECK_Z]]);
  pipes.set("drop.protocol", [[DROP_X.protocol, ioY, DECK_Z], [...liqTop("treasury")]]);
  pipes.set("drop.stardust", [[DROP_X.stardust, ioY, DECK_Z], [...liqTop("stardust")]]);
  pipes.set("drop.validators", [[comIn[0], ioY, DECK_Z], comIn]);
  // The delegators' drop runs down to the STAKED ROW'S HEADER: a pipe over the staked tanks with a
  // stub into each (user, 2026-12-03: the drop "goes down through the top layer into nowhere"). The
  // beads end where the drop meets the header — the reward is the staked tanks', and how it splits
  // between them is not read, so no bead picks a tank. The header runs just behind the plant's
  // plane, clear of the valve runs.
  const hz = DECK_Z + STAKED_HEADER_DZ;
  pipes.set("drop.delegators", [
    [DROP_X.delegators, ioY, DECK_Z], [DROP_X.delegators, STAKED_HEADER_Y, DECK_Z], [DROP_X.delegators, STAKED_HEADER_Y, hz],
  ]);
  const stubs: PlantLayout["stubs"] = [];
  const staked = (Object.keys(LIQ_X) as LiquidTank[]).sort((a, b) => LIQ_X[a] - LIQ_X[b]);
  for (const t of staked) stubs.push({ pipe: "drop.delegators", serves: [`stk.${t}`], run: [[LIQ_X[t], STAKED_HEADER_Y, hz], [LIQ_X[t], STK_Y + h, hz]] });
  // The header, cut at every stub and at the drop: a segment feeds the tanks at its far end and beyond.
  const cuts = [...new Set([...staked.map((t) => LIQ_X[t]), DROP_X.delegators])].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const x0 = cuts[i - 1], x1 = cuts[i];
    const left = x1 <= DROP_X.delegators;
    const serves = staked.filter((t) => (left ? LIQ_X[t] <= x0 : LIQ_X[t] >= x1)).map((t): PlantId => `stk.${t}`);
    stubs.push({ pipe: "drop.delegators", serves, run: [[x0, STAKED_HEADER_Y, hz], [x1, STAKED_HEADER_Y, hz]] });
  }
  anchors.set("manifold", [comIn[0], LANE_Y, DECK_Z]);
  for (const c of MINT_CLASSES) anchors.set(`drop.${c}`, pipes.get(`drop.${c}`)!.at(-1)!);

  // The deck: outflow. Each fee line starts on its tank's anchor and ends on the burn header. Every
  // line runs on its OWN lane, stacked over the header in the header's plane: a short slanted lift
  // off the tank top to its own riser, the riser, a run to the right, and a slant IN to the burn's
  // collector — the lanes converge on the Output terminal the way they fan out of their tank (user,
  // 2026-12-03). THE LANES NEST, so no line crosses another: a higher lane's riser stands further
  // LEFT than every lane under it, and every lane turns in at the same x. The transfers' line (paid by
  // the sender) rises from Community's right side — the tank LEFT of Metagraphs — so it takes the
  // HIGHEST lane and passes over every network's riser; the UNLISTED networks' line rises from the
  // Metagraphs tank with the listed ones (user, 2026-12-04: "place unlisted network fees onto the
  // metagraphs container" — they are metagraphs, whichever wallets are read), on the lowest lane.
  const low = ["transfers"];
  const fromMet = [UNLISTED_KEY, ...feeNets];
  const nets = [...fromMet, ...low];
  const met = anchors.get("liq.metagraphs")!, com = comOut;
  const neck: Vec3 = [FLARE_X - BURN_NECK, ioY, DECK_Z];
  const turnX = neck[0] - FEE_FAN;
  const n = fromMet.length;
  nets.forEach((net) => {
    const lowAt = low.indexOf(net);
    const rank = lowAt >= 0 ? n + lowAt : fromMet.indexOf(net);
    const y = DECK_Y + FEE_DY_MIN + FEE_DY * rank;
    const start = lowAt >= 0 ? com : met;
    // Risers: left to right is top to bottom.
    const k = n > 1 ? 1 - (2 * fromMet.indexOf(net)) / (n - 1) : 0;
    const dx = lowAt >= 0 ? FEE_RISE * 0.3 : FEE_RISE * k;
    const run = (from: Vec3): Vec3[] => [[...from], [from[0] + dx, from[1] + FEE_LIFT, DECK_Z], [from[0] + dx, y, DECK_Z], [turnX, y, DECK_Z], [...neck]];
    pipes.set(`fee.${net}`, run(start));
    anchors.set(`fee.${net}`, start);
    // The same lane and end, rising from Community: the line a payer-less network's beads ride.
    if (feeNets.includes(net)) pipes.set(communityLine(`fee.${net}`), run(com));
  });
  // The `burn.header` pipe is the collector's short neck into the Output terminal.
  pipes.set("burn.header", [[...neck], [FLARE_X, ioY, DECK_Z]]);

  // The bus runs along the liquid tanks' FLOOR, just behind them: a header at the base, off the
  // scale lines (it stood at half height until 2026-12-03, exactly on a scale line).
  const busY = LIQ_Y;
  pipes.set("bus", [[LIQ_X.treasury, busY, BUS_Z], [RIGHT_X, busY, BUS_Z]]);
  anchors.set("bus", [(LIQ_X.treasury + RIGHT_X) / 2, busY, BUS_Z]);
  const risers = new Map<LiquidTank, Vec3[]>();
  const busT = new Map<LiquidTank, number>();
  const busX0 = LIQ_X.treasury, busSpan = RIGHT_X - LIQ_X.treasury;
  for (const t of Object.keys(LIQ_X) as LiquidTank[]) {
    risers.set(t, [[LIQ_X[t], busY, PLANT_Z - d / 2], [LIQ_X[t], busY, BUS_Z]]);
    busT.set(t, (LIQ_X[t] - busX0) / busSpan);
  }

  // Valves: lock down, payout up, one pair per liquid tank, straight vertical runs down to the
  // staked tank under it.
  const valveY = (STK_Y + h + LIQ_Y) / 2;
  for (const g of Object.keys(LIQ_X) as LiquidTank[]) {
    const sx = LIQ_X[g];
    const down: Vec3[] = [[sx - 0.8, LIQ_Y, PLANT_Z], [sx - 0.8, STK_Y + h, PLANT_Z]];
    const up: Vec3[] = down.map(([x, y, z]): Vec3 => [x + 1.6, y, z]).reverse();
    pipes.set(`lock.${g}`, down);
    pipes.set(`payout.${g}`, up);
    anchors.set(`valve.${g}`, [sx, valveY, PLANT_Z]);
  }

  const shelf = (id: ShelfId, y: number): Shelf => ({
    id,
    min: [LIQ_X.treasury - w / 2 - SHELF.padX, y - SHELF.drop - SHELF.thick, PLANT_Z - d / 2 - SHELF.padZ],
    max: [RIGHT_X + w / 2 + SHELF.padX, y - SHELF.drop, PLANT_Z + d / 2 + SHELF.padZ],
  });
  const shelves = [shelf("shelf.liquid", LIQ_Y), shelf("shelf.staked", STK_Y)];
  const wallZ = shelves[1].min[2];
  const walls = GROUPS.map((g) => {
    const b = brackets.find((f) => f.id === g)!;
    return { id: g, min: [b.min[0] + WALL_GAP, shelves[1].min[1], wallZ] as Vec3, max: [b.max[0] - WALL_GAP, b.max[1], wallZ] as Vec3 };
  });
  return {
    tanks, brackets, pipes, stubs, terminals, anchors, risers, busT, walls,
    shelves,
    scaleLines: [
      { plane: "liquid", y: LIQ_Y, h },
      { plane: "staked", y: STK_Y, h },
    ],
  };
}
