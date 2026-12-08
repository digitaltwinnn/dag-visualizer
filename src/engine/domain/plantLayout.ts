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

export type BracketId = "deck" | HolderGroup | "locked";
export type PartId =
  | `liq.${LiquidTank}`
  | `stk.${LiquidTank}`
  | "manifold"
  | `drop.${MintClass}`
  | `fee.${string}`
  | `valve.${LiquidTank}`;
export type PlantId = BracketId | PartId;
/** The deck's two terminals: where $DAG enters the plant (the mint) and where it leaves (the fees). */
export type IoId = "io.in" | "io.out";
/** A terminal's PORT: a round glass port `r` in radius, facing the front, touching its pipe's end. */
export const IO_PORT = { r: 1.25 } as const;
export type Terminal = { id: IoId; at: Vec3 };
/** Everything that carries a label in the scene: the plant's subjects and the two terminals. */
export type LabelId = PlantId | IoId;
/** A VESSEL'S BASE: the disc it stands on, `h` deep under the tank's base line and `over` × the
 *  vessel's radius wide. NOTHING STANDS UNDER IT (user, 2026-12-07: "Do we really need the plates and
 *  backwall? It looks distracting at times" — the pads, the uprights and the panes between them went):
 *  the columns' spacing and the group signs say the groups, the staking pipe and the shared highlight
 *  join a column's two tanks, and the tags and signs hang from the bases. */
export const TANK_BASE = { h: 0.28, over: 1.1, band: 1.03 } as const;
/** What a bead rides: a pipe, or one branch of a pipe whose beads part at a tee (`PlantLayout.branches`). */
export type RideId = PipeId | `${PipeId}>${PartId}`;
export type PipeId =
  | "mint.header"
  | `drop.${MintClass}`
  | `fee.${string}`
  | "burn.header"
  | `lock.${LiquidTank}`
  | `payout.${LiquidTank}`;

export type TankSlot = {
  id: PlantId;
  x: number; y: number; z: number; // the tank's base centre
  w: number; h: number; d: number;
  plane: "liquid" | "staked";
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
  /** THE PATH A PIPE'S BEADS RIDE, where it is longer than the pipe drawn (user, 2026-12-05: "the
   *  mint element does not traverse these corners"): a mint drop's bead leaves the Input terminal,
   *  runs the header and turns down its own drop; a fee line's bead runs its lane and on through the
   *  neck into the Output terminal. A pipe absent here rides its own path. */
  beadPaths: Map<PipeId, Vec3[]>;
  /** WHERE ONE TUBE BECOMES TWO, THE BEAD PARTS TOO (user, 2026-12-05: "the bead should go in two
   *  directions when the tube goes from 1 to 2"): a pipe whose run ends on a header that feeds several
   *  tanks names one ride per tank — the pipe's own bead path, on along the header and down that
   *  tank's stub. Beads released together on every standing tank's ride travel as one until the tee
   *  where their ways part. Today: the delegators' drop, one ride per staked tank. */
  branches: Map<PipeId, { ride: RideId; to: PartId; path: Vec3[] }[]>;
  /** WHERE A PIPE SPLITS IT WEARS A TEE (user, 2026-12-05: "when tube splits, shouldn't you use a
   *  t-junction instead?"): a branch off a pipe that carries on is a fitting, a bend is for a pipe
   *  that turns. `at` the junction, `run` the through pipe's direction, `branch` the direction the
   *  branch leaves in (unit vectors); drawn as part of `pipe`, and only while a tank it `serves`
   *  stands when it names any. */
  /** `wide`: a tee on a fitting-wide pipe (the fees' manifold), drawn a size up so it reads as a part. */
  tees: { pipe: PipeId; at: Vec3; run: Vec3; branch: Vec3; serves?: PlantId[]; wide?: boolean }[];
  /** A pipe DRAWN IN PIECES instead of one tube, each piece lit with the tanks it `serves` (user,
   *  2026-12-05: under Treasury "the top tube extends too long"): the mint header, cut at every drop —
   *  a piece carries the mint of every drop beyond it, so under a container the header is lit from
   *  Input to that container's drop and no further. The pieces always stand. */
  /** `wide`: a fitting's width (the fees' manifold); `capped`: its far end (one not on a fitting) is
   *  closed; `elbowed`: its first end meets an elbow fitting, so it stays open there, capped or not. */
  pieces: { pipe: PipeId; serves: PlantId[]; run: Vec3[]; wide?: boolean; capped?: boolean; elbowed?: boolean }[];
  /** The Issued and Removed terminals' centres: one height, each over its pipe. */
  terminals: Terminal[];
  /** Each plane's scale lines: the base (`y`) and height (`h`) of its tanks; where the lines stand
   *  between is the readings' (`scaleMarks`). */
  scaleLines: { plane: "liquid" | "staked"; y: number; h: number }[];
  /** A PIPE RIDDEN BACKWARDS ALONG ANOTHER'S TUBE (user, 2026-12-06: "Instead of the in/out pipes for
   *  staking, use one pipe (it can just flow in two directions if needed)"): a container's lock and
   *  its unstake share ONE tube between its liquid and its staked tank — `lock.<tank>` is the pipe
   *  drawn, liquid to staked, and `payout.<tank>` is named here: its bead rides that tube the other
   *  way. A pipe named here is not in `pipes`. */
  reverse: Map<PipeId, PipeId>;
  /** Which arrangement this is (`PlantArrangement`). */
  arrangement: PlantArrangement;
  /** THE SIGNS' PLACES: a group's or a Team container's name, where the arrangement stands it. The
   *  view draws the text; it never works a place out for itself. No row or column is NAMED "Liquid" /
   *  "Staked" (user, 2026-12-08, on the phone, then "same for normal mode?"): the liquid reads as liquid
   *  and every staked tank's tag wears the lock. */
  signs: { name: HolderGroup | PartId; at: Vec3; align: "center" }[];
  /** WHERE EACH TANK'S AND TERMINAL'S LABEL STANDS (the DOM words, `PlantLabels`): under the base's
   *  front edge in the wide plant, beside the tank in the tall one. */
  labels: Map<LabelId, Vec3>;
  /** WHERE EACH TANK'S PANEL HANGS: the top centre of its tag under the base's front edge (`TAG`), and
   *  how tall the tags are in this arrangement (`tagH`). */
  tags: Map<PlantId, Vec3>;
  /** WHERE EACH STAKED TANK'S LOCK STANDS (its centre) and how big it is (`LOCK_MARK`). */
  locks: Map<PlantId, Vec3>;
  lockSize: number;
  /** The tags' height in this arrangement, their width as a multiple of the tank's, and their figures'
   *  size as a multiple of the wide plant's. */
  tagH: number;
  tagW: number;
  tagType: number;
};

/** THE PLANT HAS TWO ARRANGEMENTS OF ONE PLANT (user, 2026-12-05: "a more vertical option, would look
 *  better on phone" — "can you re-use a lot of code so that only the positions essentially are
 *  separated"): `wide` is the three stacked levels, `tall` one ROW per container — its liquid tank on
 *  the left, its staked tank beside it — for a phone's portrait screen. Same ids, same pipes, same
 *  rules; only the places and the pipes' routes differ, and both are this module's. */
export type PlantArrangement = "wide" | "tall";
/** The arrangement a screen tier takes: the tall plant on a phone, the wide one everywhere else. */
export const plantArrangement = (tier: "phone" | "tablet" | "desktop"): PlantArrangement => (tier === "phone" ? "tall" : "wide");
/** How far under the lowest tag a foot sign's middle stands. */
export const SIGN_PLACE = { drop: 1.0 } as const;
/** EACH TANK'S PANEL (user, 2026-12-06: "add a front panel to each place to show the amount +
 *  percentage in 3d scene? Phone and normal mode" — on the base's front): a tag hanging from the
 *  front edge of the tank's base, `h` tall (world), as wide as the tank. The foot signs stand under it.
 *  ONE LINE, THE SHARE (same day: "make the font a bit smaller and don't show size because its on the
 *  container measurement already"), so the tag is one line tall. ON A PHONE TOO (same day: "add the %
 *  cards on the phone as well instead of the css/html text next to it"): there its figures stand
 *  `typeTall` × larger (at the tall plant's scale a 1.0 tag's stood ~6px) on a tag `hTall` tall, hung
 *  `gapTall` under the base — the phone's camera is level, so on a row above it the far edge of the
 *  tank's base shows below its front edge, and a tag hung flush took it across its figures. In the wide
 *  plant it hangs `gap` under the base (user, 2026-12-08: "the plates with % should keep a little
 *  distance from the line"). On a phone `wTall` × the tank's width (2026-12-08: the share's figures
 *  were squeezed to fit the tank's width). */
export const TAG = { h: 1.0, gap: 0.18, hTall: 1.2, typeTall: 1.5, gapTall: 0.8, wTall: 1.45 } as const;
/** The front of a tank's base: where its tag hangs and its label stands. */
const baseFront = (t: TankSlot): Vec3 => [t.x, t.y - TANK_BASE.h, t.z + (t.w / 2) * TANK_BASE.over];
/** The top centre of a tank's tag: under its base's front edge. */
const tagAt = baseFront;
/** THE STAKED TANKS' LOCK (user, 2026-12-08: the lock on the tag was "too small, should be much more
 *  clear (perhaps even large and next to the container instead of in small text section?)", then "a bit
 *  larger and placed more to the top of the container"): lucide's lock, `size` world units square,
 *  standing `gap` right of the staked tank's rim band, its top `top` under the rim, in the tank's front
 *  plane. Up there the room is the bands' (the bases stand wider, `TANK_BASE.over`), so in the wide
 *  plant it fits the gap to Team's next column even where that column stakes too; on a phone (`sizeTall`, `gapTall`) between the tank and the first fee riser (`TALL.rise0`). */
export const LOCK_MARK = { size: 1.15, gap: 0.12, sizeTall: 1.5, gapTall: 0.15, top: 0.2 } as const;
const lockAt = (t: TankSlot, size: number, gap: number): Vec3 =>
  [t.x + (t.w / 2) * TANK_BASE.band + gap + size / 2, t.y + t.h - LOCK_MARK.top - size / 2, t.z + (t.w / 2) * TANK_BASE.over];
const locksOf = (tanks: readonly TankSlot[], size: number, gap: number): Map<PlantId, Vec3> =>
  new Map(tanks.filter((t) => t.plane === "staked").map((t): [PlantId, Vec3] => [t.id, lockAt(t, size, gap)]));

/** A tank's box: a ROUND vessel stands in it, so `w` and `d` are both its diameter (design round 1,
 *  user 2026-12-03). */
export const TANK_SIZE = { w: 3.5, h: 5, d: 3.5 } as const;
/** The thinnest level drawn, as a fraction of tank height. */
export const FILM_MIN = 0.01;
/** Height of the header just above the staked tanks, where the delegators' drop ends. It and the
 *  staked row came down 0.6 together (user, 2026-12-08: "the plates with % should stay clear of the
 *  horizontal stake pipe, its sits too close currently" — the liquid tags hang over it). */
export const STAKED_HEADER_Y = 4.85;

const GROUPS: readonly HolderGroup[] = ["team", "exchanges", "community", "metagraphs"];
/** How far left of its column's middle a wide column's one staking pipe stands: centred (user,
 *  2026-12-06: "center the in/out staking pipes"). */
const VALVE_DX = 0;
/** WHERE A PIPE MEETS A TANK'S FACE, as a fraction across it (user, 2026-12-08: "a consistent rule
 *  where to place if middle section is taken, e.g. at 20% and 80%"): at its MIDDLE, and where the
 *  middle is taken, at `low` or `high`. On the phone a face is a tank's side and the fractions are of
 *  its height (the staking pipe on the middle, a staked stub high, Community's fee lines low, a mint
 *  drop — alone on its side — on the middle); in the wide plant the staked stub enters the top `low`
 *  across, left of the staking pipe on the middle. */
export const SIDE_PORT = { low: 0.2, mid: 0.5, high: 0.8 } as const;
/** How far left of its column's middle the staked row's stub enters a wide staked tank's top (user,
 *  2026-12-08: "move the entry point a bit to the left so that it does not overlap with the pipe
 *  connecting to its liquid container" — the staking pipe stands on the middle, `VALVE_DX`): `SIDE_PORT`'s
 *  `low` across the top. Inside the rim at the header's depth (`STAKED_HEADER_DZ`). */
export const STAKED_STUB_DX = (SIDE_PORT.mid - SIDE_PORT.low) * TANK_SIZE.w;
const TEAM_TANKS = ["treasury", "stardust", "foundation", "bridge"] as const;
const MINT_CLASSES: readonly MintClass[] = ["protocol", "stardust", "validators", "delegators"];

// THE WIDE PLANT STANDS 1.5 RIGHT OF THE AXIS (2026-12-06): Mint moved left of Team's pads, and the
// frontal pose keeps x = 0, so every x below carries the shift that centres the whole between the rails.
// One z for every plane. THE PLANT DRAWS NO TRANSFERS BETWEEN GROUPS (user, 2026-12-05: "remove the
// transfer bus, focus on the mint / fees, it logical that it can move between groups no need to show
// it"); a group's card still states them. The 4-unit gap between a staked tank's top (4) and the
// liquid base (8) holds the valve and the delegators' header, which stands clear of the staked tanks
// under it (user, 2026-12-07: "it sits way to close" — the staked row came down one unit), and both
// came down 0.6 more so the liquid row's tags stand clear of that header (2026-12-08).
const LIQ_Y = 8, STK_Y = -1.6, PLANT_Z = 0, DECK_Y = 16, LANE_Y = 14.8;
const DECK_Z = PLANT_Z;
/** THE COLUMNS' ORDER: Team (Treasury, Stardust, Team Foundation, Bridge), Community, Metagraphs —
 *  then, past Output, Exchanges. THE BRIDGE IS TEAM'S FOURTH CONTAINER (user, 2026-12-05: "The bridge
 *  is also owned by the team? I think we should add it to the right on their shelf" — "yes moveit"):
 *  it stands at the right end of Team's pads, under the mint header with no drop of its own. The
 *  passage below on Exchanges and Bridge past Output describes the plant before that, for Exchanges.
 *  COMMUNITY STANDS LEFT OF METAGRAPHS (user, 2026-12-04): the Metagraphs tank, where every network's
 *  fee line starts, is the one next to Output, so the fee stack rises beside its terminal and only the
 *  transfers' line and the validators' drop reach Community. THE HOLDERS THE MINT PAYS STAND NEXT TO
 *  INPUT (user, 2026-12-05: "Bridge & exchange don't get mints"), so the mint header ends over
 *  Community. EXCHANGES AND BRIDGE STAND PAST OUTPUT, BESIDE LOCKED (same day: should they "sit
 *  somewhere else, so it does not visually imply that its affected by either mints or fees"): the deck
 *  — Input, the mint header, the fee lanes, Output — spans only the holders the mint pays or whose
 *  fees leave, and the two groups that take no mint and pay no network fee stand right of the Output
 *  terminal with no pipe over them. They keep columns of their own (they hold liquid $DAG and may stake). */
/** THE WIDE PLANT STANDS ON ITS AXIS (user, 2026-12-06, Locked out of the scene: Locked stood at the
 *  right end, and without it the plant leaned left, Issued's clock under the explorer). Every x below
 *  is read off these tables, so one shift moves the whole plant; the camera keeps looking at x = 0. */
const WIDE_SHIFT = 4.2;
const shifted = <K extends string>(xs: Record<K, number>): Record<K, number> =>
  Object.fromEntries(Object.entries<number>(xs).map(([k, v]) => [k, v + WIDE_SHIFT])) as Record<K, number>;
const COL_X: Record<HolderGroup, number> = shifted({ team: -15, community: -0.5, metagraphs: 6.5, exchanges: 15.5 });
const LIQ_X: Record<LiquidTank, number> = shifted({
  treasury: -22.5, stardust: -17.5, foundation: -12.5, bridge: -7.5,
  community: -0.5, metagraphs: 6.5, exchanges: 15.5,
});
// THE STAKING PIPE GOES DOWN FIRST (user, 2026-12-05: "move the mint a bit to the left, so that the
// pipes for staking can go down first and stay under the 2nd shelf"): Mint stands left of Team's pads
// and the delegators' drop is the header's FIRST, straight down outside the pads to the staked row's
// header, which then runs right under the liquid pads to every staked tank. It no longer comes down
// between Team and Community through the liquid row.
const DROP_X: Record<MintClass, number> = shifted({ protocol: -22.5, stardust: -17.5, validators: -0.5, delegators: -26.1 });
/** ON THE PHONE THE PIPES LEAVE THE CIRCLES DOWNWARD (user, 2026-12-07: "if the pipes move down from
 *  the circles we'll win some space and have less angled pipes"): Removed stands over the fees'
 *  COLLECTOR (`feeCollector`), whose tee points up into its bottom, `NECK_UP` under it.
 *  THE WIDE PLANT FLOWS ACROSS (user, same day: "I still prefer the horizontal issued -> removed flow
 *  where the pipes exit/enter horizontally on the normal mode (phone is fine vertically)"): ONE LINE,
 *  `COLLECT_UP` over `DECK_Y` (3.2, user: "the fee pipes are quite short so animation is also short") —
 *  the mint header leaves Issued's side along it, and the level collector the fee risers run straight
 *  up into carries on along it into Removed's side (`feeCollectorAcross`). */
const COLLECT_UP = 3.2, NECK_UP = 1.0;
/** The fee lines' risers stand `FEE_DY` apart, closer only where that many will not fit inside
 *  `FEE_RISE` either side of their tank's centre (user, 2026-12-06: at 0.22 apart neighbouring
 *  risers' glass overlapped); the tall plant's lanes stack `FEE_DY` apart about their row's middle. */
/** How far off its centre a tank's top takes an inflow (left) or gives an outflow (right), × its width. */
const PORT_SIDE = 0.25;
const FEE_DY = 0.32, FEE_RISE = 1.6;
/** A payer-less network's port on Community: how far right of the out port their middle stands, and
 *  how far either side of it they spread — inside the tank's top, and every riser clear of the elbow
 *  the transfers' riser turns into the collector through (`ELBOW_REACH` and a tube's width). */
const FEE_COM_OFF = 0.6, FEE_COM_SPREAD = 0.14;

/** EVERY FITTING'S RADIUS (world units): a tee's and an elbow's sleeve, and the fees' manifold. */
export const FITTING_R = 0.16;
/** How far short of the manifold's axis a fee lane stops: inside its wall, so the lane meets it whole. */
const MANIFOLD_IN = 0.1;
/** The manifold's least reach either side of its tee, so the tee's through sleeve always has collector
 *  to stand on above and below it. */
const MANIFOLD_HALF = 0.55;

/** THE FEES' COLLECTOR (user, 2026-12-06: "each to 1 tube at 90° to gather all then t-junction to the
 *  fees circle"; 2026-12-07: "make the collector horizontal with the t-junction pointing the 1 end
 *  upwards" — "in any view that can remove the last bend in the pipes"): ONE level collector, a
 *  fitting wide, at `y`; every fee line's riser runs STRAIGHT UP into its underside at the riser's own
 *  x (`xs`), so a line has no bend at its end; and ONE tee at `x`, its branch UP to Removed's bottom
 *  at `top`. Closed at both ends (user, 2026-12-06: "top and bottom closed, and use an actual
 *  t-junction"): two capped pieces meeting at the tee, and the neck, all lit with both payers' tanks.
 *  `lane(lx)` is where a riser at `lx` stops (inside the collector's wall), `tail(lx)` the rest of its
 *  bead's way: along the collector to the tee and up the neck. No riser may stand at the tee's x. */
function feeCollector(xs: readonly number[], x: number, y: number, top: number, z: number) {
  const lo = Math.min(...xs, x - MANIFOLD_HALF) - FITTING_R, hi = Math.max(...xs, x + MANIFOLD_HALF) + FITTING_R;
  const serves: PlantId[] = ["liq.community", "liq.metagraphs"];
  const pieces: PlantLayout["pieces"] = [
    { pipe: "burn.header", serves, run: [[lo, y, z], [x, y, z]], wide: true, capped: true },
    { pipe: "burn.header", serves, run: [[x, y, z], [hi, y, z]], wide: true, capped: true },
    { pipe: "burn.header", serves, run: [[x, y, z], [x, top, z]] },
  ];
  const tee: PlantLayout["tees"][number] = { pipe: "burn.header", at: [x, y, z], run: [1, 0, 0], branch: [0, 1, 0], wide: true };
  const lane = (lx: number): Vec3 => [lx, y - MANIFOLD_IN, z];
  const tail = (lx: number): Vec3[] => [[lx, y, z], [x, y, z], [x, top, z]];
  return { pieces, tee, lane, tail, neck: [[x, y, z], [x, top, z]] as Vec3[] };
}
/** THE WIDE PLANT'S COLLECTOR RUNS ON INTO REMOVED (user, 2026-12-07: "the horizontal issued -> removed
 *  flow where the pipes exit/enter horizontally"): the same level collector, a fitting wide at `y`, the
 *  fee risers running straight up into its underside at their own x (`xs`), carrying on right into
 *  Removed's side at `out` — no tee and no neck, the collector IS the way in. Its LEFTMOST riser (the
 *  transfers') does not butt into a capped end: it TURNS into the collector through an elbow (user,
 *  same day: "transfer fees needs a curved element to meet the horizontal fee collector"), so the
 *  collector starts where that elbow ends (`ELBOW_REACH` along) and is open there (`elbowed`).
 *  `first(lx)` is that riser's drawn end (its corner and the elbow's leg), `lane` / `tail` as
 *  `feeCollector`'s. */
function feeCollectorAcross(xs: readonly number[], y: number, out: number, z: number) {
  const lo = Math.min(...xs);
  const serves: PlantId[] = ["liq.community", "liq.metagraphs"];
  const run: Vec3[] = [[lo + ELBOW_REACH, y, z], [out, y, z]];
  const pieces: PlantLayout["pieces"] = [{ pipe: "burn.header", serves, run, wide: true, capped: true, elbowed: true }];
  const lane = (lx: number): Vec3 => [lx, y - MANIFOLD_IN, z];
  const first = (lx: number): Vec3[] => [[lx, y, z], [lx + ELBOW_REACH, y, z]];
  const tail = (lx: number): Vec3[] => [[lx, y, z], [out, y, z]];
  return { pieces, lane, first, lo, tail, neck: [[lo, y, z], [out, y, z]] as Vec3[] };
}
/** How far right of the collector's last riser Removed's side stands (world units). */
const ACROSS_OUT = 1.6;
/** How far left of the delegators' drop Issued's side stands: the header's first run before its first tee. */
const ACROSS_IN = 1.0;
/** The least clear width either side of the collector's tee before a riser may stand (world units):
 *  the tee's through sleeve and a tube's radius, with air. */
const TEE_CLEAR = 0.75;
/** How far behind the plant's plane the staked row's header runs (clear of the valve runs). */
const STAKED_HEADER_DZ = -0.9;

export const PARTS_OF: Record<BracketId, readonly PartId[]> = {
  deck: [...MINT_CLASSES.map((c): PartId => `drop.${c}`), "manifold"],
  // EACH CONTAINER HAS ITS OWN STAKED TANK AND VALVE PAIR (user, 2026-12-04: "split it into three
  // staked tanks" — one shared Team tank lit Treasury with a stake that is Team Foundation's).
  team: [
    "liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge",
    "stk.treasury", "stk.stardust", "stk.foundation", "stk.bridge",
    "valve.treasury", "valve.stardust", "valve.foundation", "valve.bridge",
  ],
  exchanges: ["liq.exchanges", "stk.exchanges", "valve.exchanges"],
  metagraphs: ["liq.metagraphs", "stk.metagraphs", "valve.metagraphs"],
  community: ["liq.community", "stk.community", "valve.community"],
  locked: [],
};

/** The bracket ids, read off the bracket table itself so a new bracket joins by construction. */
const BRACKETS: ReadonlySet<string> = new Set(Object.keys(PARTS_OF));
/** Is this plant id a BRACKET (else a part)? Asked of the table, never of the id's spelling. */
export function isBracketId(id: PlantId): id is BracketId {
  return BRACKETS.has(id);
}

/** IS THIS ID A SUBJECT OF ITS OWN — one a click commits, a hover previews and a card holds? Every id
 *  but Team's bracket: TEAM IS NO HOLDER (user, 2026-12-07: "holders (=each individual container, no
 *  'team' grouping at all)") — its four containers are, each its own. The scene leaves Team's slab
 *  out of the pick list and the table answers its id with nothing. NOR IS LOCKED (user, 2026-12-07:
 *  "No holder card for protocol (nothing to show on screen). Vitals is enough"): the protocol's locked
 *  set stands nowhere in the scene, so it has no row, no card and no commit — the vitals' Supply cell
 *  states it. */
export const isPlantSubject = (id: PlantId): boolean => id !== "team" && id !== "locked";

/** THE HOLDER THE RAIL'S HOLDERS CARD STANDS ON, read off the committed pair: a container (Team's part)
 *  else a group — never Locked or the deck, whose card is its own slot and whose lines are read there. */
export function holderOf(bracket: BracketId | null, part: PartId | null): PlantId | null {
  if (bracket == null || bracket === "deck") return null;
  return part ?? (isPlantSubject(bracket) ? bracket : null);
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
 *  runs are its valve, the mint and burn headers are the deck. */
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
 *  with no filter line (All, no network) nothing does, and a tank, mint pipe or valve never does. */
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
  if (family === "drop" || family === "fee" || family === "valve") return "flow";
  return "vessel";
}

/** THE PART WHOSE CARD AN ID OPENS (user, 2026-12-04: a card for Input and output, a card for each
 *  group of holders, a card for each container, "combine/highlight both liquid + staked"). A CONTAINER
 *  is one of Team's four containers (Treasury, Stardust Collective, Team Foundation, Bridge): its card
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

/** A bracket's parts that have a card of their own, in the layout's order: Team's four containers,
 *  the deck's lines; none for a group that is one container, or Locked. */
export function cardPartsOf(bracket: BracketId, feeNets: readonly string[]): readonly PartId[] {
  return partsOf(bracket, feeNets).filter((p) => cardPartOf(p) === p);
}

/** THE STAKED TANK A CONTAINER'S STAKE STANDS IN: its own, directly under its liquid tank, lit with
 *  the container. Null for every id that is not a container. */
export function containerStakeOf(id: PlantId): PlantId | null {
  if (isBracketId(id) || familyOf(id) !== "liq" || cardPartOf(id) == null) return null;
  return `stk.${id.slice(id.indexOf(".") + 1) as LiquidTank}`;
}

/** THE TANKS A PIPE STARTS OR ENDS ON — what makes it one of a container's pipes (user, 2026-12-05:
 *  "when we hover a container, highlight it and also its pipes while dimming the others"). A mint drop
 *  its recipient's liquid tank, the delegators' drop every staked tank (it lands on their header); a
 *  fee line the tank its payer is counted in (Metagraphs; Community for the transfers' line and a
 *  payer-less network's variant); a valve run its liquid and its staked tank; the mint header every
 *  tank a drop reaches, the fees' neck both payers' tanks. */
export function pipeTanks(pipe: PipeId): readonly PartId[] {
  if (pipe === "mint.header") return MINT_CLASSES.flatMap((c) => pipeTanks(`drop.${c}`));
  if (pipe === "burn.header") return ["liq.community", "liq.metagraphs"];
  const family = familyOf(pipe), name = pipe.slice(pipe.indexOf(".") + 1);
  if (family === "lock" || family === "payout") return [`liq.${name as LiquidTank}`, `stk.${name as LiquidTank}`];
  if (family === "fee") return [pipe === "fee.transfers" || isCommunityLine(pipe) ? "liq.community" : "liq.metagraphs"];
  if (pipe === "drop.protocol") return ["liq.treasury"];
  if (pipe === "drop.stardust") return ["liq.stardust"];
  if (pipe === "drop.validators") return ["liq.community"];
  return (Object.keys(LIQ_X) as LiquidTank[]).map((t): PartId => `stk.${t}`);
}

/** THE TANK A BEAD'S RIDE ENDS IN, which lights as the bead enters it (user, 2026-12-06: "When a bead
 *  enters the container highlight/flash the container (same principle as when it hits the fees
 *  circle)"): a mint drop its recipient's liquid tank, a delegators' ride its staked tank, a stake its
 *  staked tank, an unstake its liquid tank. Null for a ride that ends in no tank — a fee line (it ends
 *  at Fees), a header, the delegators' drop itself (its beads ride on to the staked tanks). */
export function rideEnd(ride: RideId): PartId | null {
  const at = ride.indexOf(">");
  if (at >= 0) return ride.slice(at + 1) as PartId;
  const family = familyOf(ride), name = ride.slice(ride.indexOf(".") + 1) as LiquidTank;
  if (family === "lock") return `stk.${name}`;
  if (family === "payout") return `liq.${name}`;
  if (family === "drop" && ride !== "drop.delegators") return pipeTanks(ride as PipeId)[0] ?? null;
  return null;
}

/** THE DECK HAS TWO SIDES, AND EACH LIGHTS ALONE (user, 2026-12-05: "when hover/select mint, only
 *  highlight those pipes/containers, likewise for fees section tubes"). The deck stays ONE subject
 *  with one card; the side says which terminal the hover or the commit was taken on — `in` the Mint,
 *  `out` the Fees — and none means the whole deck (a card's hover, a row). */
export type DeckSide = "in" | "out";
/** A HOLDER'S STAKED HALF LIGHTS ALONE TOO (user, 2026-12-06: "community staked pipes should only
 *  highlight the mint line and the in/out to the liquid container"): a hover or commit taken on a
 *  staked tank or on its valve pipe carries `staked`, and the subject (its group, or its Team
 *  container) then lights only its staked tank, the delegators' line into it and the pipe between it
 *  and its liquid tank — not the group's fee lines, its other mint drop or its liquid tank. */
/** A STAKING PIPE LIGHTS ALONE WITH ITS TWO TANKS (user, 2026-12-06: "The staking tubes between liquid
 *  and staking container should only highlight that tube and the containers"): a hover or commit taken
 *  on a valve run carries `valve`, and the subject then lights that run, its liquid tank and its staked
 *  tank — not the delegators' line or the group's other pipes. */
export type PlantSide = DeckSide | "staked" | "valve";
/** A side taken on a holder's tank or pipe (`staked`, `valve`), as against one of the deck's two. */
export const isHolderSide = (side: PlantSide | null | undefined): boolean => side === "staked" || side === "valve";
const isStaked = (tank: PartId): boolean => familyOf(tank) === "stk";
/** The side a pipe belongs to: the mint header and its drops `in`, the fee lines and their collector
 *  `out`; null for a valve run. */
export function pipeSide(pipe: PipeId): DeckSide | null {
  if (pipe === "mint.header") return "in";
  if (pipe === "burn.header") return "out";
  const family = familyOf(pipe);
  return family === "drop" ? "in" : family === "fee" ? "out" : null;
}
/** THE CIRCLES A SUBJECT REACHES (user, 2026-12-07, of a line: "light the terminal too"; 2026-12-08:
 *  "When you highlight the pipe and container, also highlight the circle(s) it connects to"): a side's
 *  terminal is lit when the subject lights any of that side's pipes (`pipeLit`) — Issued under a mint
 *  line or a holder the mint pays, Removed under a fee line or a holder whose fees leave, both under
 *  Community. The deck answers none: its own side rule decides its circles. */
export function litTerminals(subject: PlantId | null, pipes: Iterable<PipeId>, standing: (tank: PartId) => boolean = () => true, side: PlantSide | null = null): { in: boolean; out: boolean } {
  const out = { in: false, out: false };
  if (subject == null || subject === "deck") return out;
  for (const pipe of pipes) {
    const at = pipeSide(pipe);
    if (at != null && !out[at] && pipeLit(pipe, subject, standing, side)) out[at] = true;
  }
  return out;
}
/** The tanks a side reaches: every tank the mint pays into, or the tanks the fees are paid from. */
export const sideTanks = (side: DeckSide): readonly PartId[] => pipeTanks(side === "in" ? "mint.header" : "burn.header");

/** IS THIS TANK ONE OF THE SUBJECT'S: every tank of a group, a container's liquid tank and its stake,
 *  a tank that is the subject itself. Never with no subject or under a deck line. */
export function tankOfSubject(tank: PartId, subject: PlantId | null, side: PlantSide | null = null): boolean {
  if (subject == null) return false;
  // A staking pipe: the subject's own tanks, liquid and staked.
  if (side === "valve") return tankOfSubject(tank, subject);
  // A MINT LINE lights the tanks it pays into (user, 2026-12-06: the mint-to-staking line "has no
  // hover effect"): a drop's recipient, the delegators' line every staked tank.
  if (familyOf(subject) === "drop") return pipeTanks(subject as PipeId).includes(tank);
  // A FEE LINE lights the tank it leaves (user, 2026-12-06: "hover a pipe from metagraph to fees
  // should also highlight the container").
  if (familyOf(subject) === "fee") return pipeTanks(subject as PipeId).includes(tank);
  // The staked half: the subject's staked tank(s) and nothing else.
  if (side === "staked") return isStaked(tank) && tankOfSubject(tank, subject);
  // One side of the deck lights the tanks that side reaches.
  if (subject === "deck" && side != null) return sideTanks(side).includes(tank);
  if (isBracketId(subject)) return bracketOf(tank) === subject;
  return tank === subject || tank === containerStakeOf(subject);
}

/** IS THIS PIPE LIT UNDER A SUBJECT (hovered, else committed): every pipe with none; a pipe that is
 *  the subject (a deck line) or of the subject group's own (a valve run, the deck's lines); and a pipe
 *  on one of the subject's tanks (`tankOfSubject`) that STANDS — `standing` says which do (a staked
 *  tank at a measured zero is off the stage, so the delegators' drop is not that group's pipe). */
export function pipeLit(pipe: PipeId, subject: PlantId | null, standing: (tank: PartId) => boolean = () => true, side: PlantSide | null = null): boolean {
  if (subject == null) return true;
  // A staking pipe: the subject's staking runs alone.
  if (side === "valve") return (familyOf(pipe) === "lock" || familyOf(pipe) === "payout") && pipeTanks(pipe).some((t) => tankOfSubject(t, subject) && standing(t));
  // A mint line: itself (the mint header lights by its pieces, with the line's tanks — the view).
  if (familyOf(subject) === "drop") return pipe === subject;
  // A fee line: its own runs and the fees' header it runs on into Removed (the manifold, its tee and
  // the neck), never the other fee lines that share its tank.
  if (familyOf(subject) === "fee") return pipeSubject(pipe) === subject || pipe === "burn.header";
  // The staked half: the pipes that run to the subject's standing staked tank — the delegators' line
  // and the pipe to its liquid tank. The mint header is lit by its pieces (the view), not whole.
  if (side === "staked") return pipe !== "mint.header" && pipeTanks(pipe).some((t) => tankOfSubject(t, subject, side) && standing(t));
  // One side of the deck: that side's pipes and no others.
  if (subject === "deck" && side != null) return pipeSide(pipe) === side;
  const own = pipeSubject(pipe);
  if (own === subject) return true;
  if (isBracketId(subject) && !isBracketId(own) && familyOf(own) !== "valve" && bracketOf(own) === subject) return true;
  return pipeTanks(pipe).some((t) => tankOfSubject(t, subject) && standing(t));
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

/** The most scale marks a tank carries. */
export const SCALE_MARKS_MAX = 9;
/** How close under the top (a fraction of tank height) a mark may stand: nearer, it would crowd the
 *  rim's band, so it is not drawn. */
export const SCALE_MARK_TOP = 0.04;

/** Share of the ledger supply as a fraction of tank height. A FULL TANK IS THE WHOLE SUPPLY (user,
 *  2026-12-08: "scale to the whole supply", over 2026-12-03's largest-tank-90%-full scale, which drew
 *  Community's 43% as a full tank beside its own "43.4%" tag): the level is the share itself, on both
 *  planes. 0 for a plate, else at least the film. */
export function levelOf(share: number): number {
  if (!(share > 0)) return 0;
  return Math.min(1, Math.max(FILM_MIN, share));
}

/** THE MEASURING MARKS (user, 2026-12-05: "instead of % on the container scales use the
 *  actual values"): a full tank holds the whole `ledger` in $DAG, and a mark stands at each whole STEP
 *  of $DAG under that — the smallest round step (1, 2 or 5 times a power of ten: a 2.5 step would
 *  print 1.25B as "1.3B", a figure that is not the mark's) that fits at most `SCALE_MARKS_MAX`
 *  marks, so the figures read "500M", "1B", … "3.5B" exactly. `at` is the mark's fraction of tank
 *  height, `amount` its $DAG. No ledger reading, no marks: an amount is never drawn off a supply
 *  nobody read. A mark within `SCALE_MARK_TOP` of the top is not drawn. */
export function scaleMarks(ledger: number | null | undefined): { at: number; amount: number }[] {
  if (ledger == null || !(ledger > 0)) return [];
  const full = ledger;
  let step = 0;
  for (let p = Math.pow(10, Math.floor(Math.log10(full)) - 2); step === 0; p *= 10) {
    for (const m of [1, 2, 5]) {
      if (Math.ceil(full / (m * p) - 1e-9) - 1 <= SCALE_MARKS_MAX) { step = m * p; break; }
    }
  }
  const out: { at: number; amount: number }[] = [];
  for (let k = 1; k * step < full * (1 - SCALE_MARK_TOP); k++) out.push({ at: (k * step) / full, amount: k * step });
  return out;
}

/** How far before and after a corner a pipe leaves the straight to round it (world units). ONE BEND
 *  FOR EVERY PIPE (user, 2026-12-06: "make the pipe curve a bit more angular for the fee pipes; also
 *  keep it consistent across the scene"), and every corner wears an ELBOW FITTING (`elbowSplit`, same
 *  day: "A, elbow fittings"), so the bend is the elbow's own — tight, inside its sleeve, where a
 *  bead turns. */
export const PIPE_BEND = 0.2;

/** The least turn (degrees) that takes an elbow fitting; a gentler one stays a bend of the pipe
 *  (user, 2026-12-06: "only use it for 90° angles, for less curving it is fine"). */
export const ELBOW_TURN = 80;
/** How far an elbow fitting's sleeve reaches along each leg from its corner (world units). */
export const ELBOW_REACH = 0.3;

/** A PIPE'S RIGHT-ANGLE CORNERS WEAR ELBOW FITTINGS (user, 2026-12-06: a tube's inner wall turned much
 *  tighter than its outer one, and side-by-side fee lanes' bends did not nest — "A, elbow fittings";
 *  then "only use it for 90° angles"): the path split into RUNS, each stopped short of a corner that
 *  turns by `ELBOW_TURN` or more, and one ELBOW per such corner — a short sleeve from `a` round `at` to
 *  `b`, reaching `reach` along each leg (no more than half of either leg, so two corners never share
 *  one — but the path's LAST leg has no corner after it, so it may be all elbow: the transfers' riser
 *  ends in the elbow that turns it into the fees' collector). A run keeps every gentler corner, which the drawing rounds. Sharp L-shaped lanes nest at an
 *  even spacing all the way round, which rounded ones cannot. */
export function elbowSplit(path: readonly Vec3[], reach: number): { runs: Vec3[][]; elbows: { a: Vec3; at: Vec3; b: Vec3 }[] } {
  const dist = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const along = (from: Vec3, to: Vec3, d: number): Vec3 => {
    const l = dist(from, to);
    return l > 0 ? [from[0] + ((to[0] - from[0]) * d) / l, from[1] + ((to[1] - from[1]) * d) / l, from[2] + ((to[2] - from[2]) * d) / l] : [...from];
  };
  // The corners: interior points where the direction turns by more than a degree.
  const pts: Vec3[] = [];
  for (const p of path) if (!pts.length || dist(pts[pts.length - 1], p) > 1e-9) pts.push([p[0], p[1], p[2]]);
  const corner: boolean[] = pts.map((c, i) => {
    if (i === 0 || i === pts.length - 1) return false;
    const a = pts[i - 1], b = pts[i + 1], la = dist(a, c), lb = dist(c, b);
    const dot = ((c[0] - a[0]) * (b[0] - c[0]) + (c[1] - a[1]) * (b[1] - c[1]) + (c[2] - a[2]) * (b[2] - c[2])) / (la * lb);
    return dot < Math.cos((ELBOW_TURN * Math.PI) / 180);
  });
  const runs: Vec3[][] = [];
  const elbows: { a: Vec3; at: Vec3; b: Vec3 }[] = [];
  if (pts.length < 2) return { runs, elbows };
  const close = (run: Vec3[]) => { if (run.length >= 2 && dist(run[0], run[run.length - 1]) > 1e-9) runs.push(run); };
  let run: Vec3[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const c = pts[i];
    if (!corner[i]) { run.push(c); continue; }
    const out = dist(c, pts[i + 1]);
    const e = Math.min(reach, dist(pts[i - 1], c) / 2, i + 1 === pts.length - 1 ? out : out / 2);
    const a = along(c, pts[i - 1], e), b = along(c, pts[i + 1], e);
    if (dist(run[run.length - 1], a) > 1e-9) run.push(a);
    close(run);
    elbows.push({ a, at: c, b });
    run = [b];
  }
  close(run);
  return { runs, elbows };
}

/** A PIPE'S BENDS ARE ROUNDED (user, 2026-12-05: the corners "look like two straight lines attached
 *  to each other instead of one line"): every interior corner of `path` is replaced by a curve that
 *  leaves the incoming run `bend` before the corner and joins the outgoing run `bend` after it (never
 *  more than half of either run), sampled in `segs` steps — one polyline the tube is drawn along and
 *  the beads ride, so a bead turns the corner with the pipe. A straight-through point is kept as is. */
export function roundPath(path: readonly Vec3[], bend: number = PIPE_BEND, segs = 8): Vec3[] {
  if (path.length < 3 || !(bend > 0)) return path.map((p): Vec3 => [p[0], p[1], p[2]]);
  const out: Vec3[] = [[...path[0]]];
  const dist = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], c = path[i], b = path[i + 1];
    const la = dist(a, c), lb = dist(c, b);
    const d = Math.min(bend, la / 2, lb / 2);
    const u: Vec3 = la > 0 ? [(c[0] - a[0]) / la, (c[1] - a[1]) / la, (c[2] - a[2]) / la] : [0, 0, 0];
    const v: Vec3 = lb > 0 ? [(b[0] - c[0]) / lb, (b[1] - c[1]) / lb, (b[2] - c[2]) / lb] : [0, 0, 0];
    const straight = u[0] * v[0] + u[1] * v[1] + u[2] * v[2] > 1 - 1e-9;
    if (!(d > 0) || straight) { out.push([...c]); continue; }
    const p0: Vec3 = [c[0] - u[0] * d, c[1] - u[1] * d, c[2] - u[2] * d];
    const p1: Vec3 = [c[0] + v[0] * d, c[1] + v[1] * d, c[2] + v[2] * d];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, w0 = (1 - t) * (1 - t), w1 = 2 * (1 - t) * t, w2 = t * t;
      out.push([w0 * p0[0] + w1 * c[0] + w2 * p1[0], w0 * p0[1] + w1 * c[1] + w2 * p1[1], w0 * p0[2] + w1 * c[2] + w2 * p1[2]]);
    }
  }
  out.push([...path[path.length - 1]]);
  return out;
}

/** A PIPE STOPS AT A FITTING'S END AND STARTS AGAIN PAST IT (user, 2026-12-06: the tees "look messy
 *  because the semi-transparency show the pipes within; stop / start the pipes at the end of each
 *  junction so pipe & junction don't overlap"). The straight piece `a`→`b`, shortened wherever an end
 *  stands ON a tee's junction: by `run` when the piece lies along the tee's through direction, by
 *  `branch` when it leaves along the tee's branch — never by more than half the piece. `cutA` /
 *  `cutB` say which ends were cut (a cut end meets the sleeve flush). A bead rides the full path. */
export function trimAtTees(
  a: Vec3, b: Vec3, tees: readonly { at: Vec3; run: Vec3; branch: Vec3 }[], run: number, branch: number,
): { a: Vec3; b: Vec3; cutA: boolean; cutB: boolean } {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (!(len > 0)) return { a, b, cutA: false, cutB: false };
  const d: Vec3 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len];
  // How far the end at `p` is cut, `s` the sign that points from that end into the piece.
  const cutAt = (p: Vec3, s: number): number => {
    for (const t of tees) {
      if (Math.hypot(p[0] - t.at[0], p[1] - t.at[1], p[2] - t.at[2]) > 1e-6) continue;
      const along = s * (d[0] * t.run[0] + d[1] * t.run[1] + d[2] * t.run[2]);
      if (Math.abs(along) > 0.99) return Math.min(run, len / 2);
      if (s * (d[0] * t.branch[0] + d[1] * t.branch[1] + d[2] * t.branch[2]) > 0.99) return Math.min(branch, len / 2);
    }
    return 0;
  };
  const ca = cutAt(a, 1), cb = cutAt(b, -1);
  return {
    a: ca > 0 ? [a[0] + d[0] * ca, a[1] + d[1] * ca, a[2] + d[2] * ca] : a,
    b: cb > 0 ? [b[0] - d[0] * cb, b[1] - d[1] * cb, b[2] - d[2] * cb] : b,
    cutA: ca > 0, cutB: cb > 0,
  };
}

export function pipeLength(path: readonly Vec3[]): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  }
  return len;
}

export function layoutPlant(feeNets: readonly string[], arrangement: PlantArrangement = "wide"): PlantLayout {
  return arrangement === "tall" ? layoutTall(feeNets) : layoutWide(feeNets);
}

function layoutWide(feeNets: readonly string[]): PlantLayout {
  const { w, h, d } = TANK_SIZE;
  const tanks: TankSlot[] = [];
  const anchors = new Map<PlantId, Vec3>();
  const pipes = new Map<PipeId, Vec3[]>();
  const top = (x: number, y: number, z: number): Vec3 => [x, y + h, z];

  for (const t of Object.keys(LIQ_X) as LiquidTank[]) {
    tanks.push({ id: `liq.${t}`, x: LIQ_X[t], y: LIQ_Y, z: PLANT_Z, w, h, d, plane: "liquid" });
    anchors.set(`liq.${t}`, top(LIQ_X[t], LIQ_Y, PLANT_Z));
  }
  // One staked tank directly under every liquid tank: Team's four containers each have their own.
  for (const t of Object.keys(LIQ_X) as LiquidTank[]) {
    tanks.push({ id: `stk.${t}`, x: LIQ_X[t], y: STK_Y, z: PLANT_Z, w, h, d, plane: "staked" });
    anchors.set(`stk.${t}`, top(LIQ_X[t], STK_Y, PLANT_Z));
  }
  // LOCKED IS NOT IN THE SCENE (user, 2026-12-06, option C: "leave the scene, its still shows in the
  // supply vitals"): the protocol's frozen addresses take no mint, pay no fee and send nothing, so a
  // tank on a shelf read as a disconnected holder. It stays a bracket — an explorer row and a card.

  // Brackets: each holder column spans both of its levels.
  const brackets: BracketFrame[] = [];
  for (const g of GROUPS) {
    const xs = g === "team" ? [LIQ_X.treasury, LIQ_X.bridge] : [COL_X[g], COL_X[g]];
    brackets.push({
      id: g,
      min: [xs[0] - w / 2 - 0.5, STK_Y - 0.5, PLANT_Z - d / 2 - 0.5],
      max: [xs[1] + w / 2 + 0.5, LIQ_Y + h + 0.5, PLANT_Z + d / 2 + 0.5],
    });
    anchors.set(g, [(xs[0] + xs[1]) / 2, STK_Y, PLANT_Z]);
  }
  // ISSUED AND REMOVED STAND ON ONE LINE, AND THE FLOW RUNS ACROSS (user, 2026-12-07: "I still prefer
  // the horizontal issued -> removed flow where the pipes exit/enter horizontally"): the mint header and
  // the fees' collector run on one line `COLLECT_UP` over `DECK_Y`; the header leaves Issued's right
  // side and the collector enters Removed's left side, each port touching its pipe's end.
  const ioY = DECK_Y + COLLECT_UP;
  const portY = ioY;
  const xIn = DROP_X.delegators - ACROSS_IN;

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
  // A DROP LEAVES THE HEADER THROUGH A TEE, AND THE LAST ONE ROUND A BEND (2026-12-05): where the
  // header carries on past a drop the junction is a fitting (`tees`); the validators' drop is the
  // header's own end, so its pipe starts on the header a lead before its turn and curves down, and
  // the header stops where that bend begins.
  const lead = 2 * PIPE_BEND;
  const beadPaths = new Map<PipeId, Vec3[]>();
  const tees: PlantLayout["tees"] = [];
  // The header leaves Issued's side; every drop but the last leaves it through a tee.
  const drop = (c: MintClass, x: number, ...down: Vec3[]) => {
    const last = x >= comIn[0];
    pipes.set(`drop.${c}`, last ? [[x - lead, ioY, DECK_Z], [x, ioY, DECK_Z], ...down] : [[x, ioY, DECK_Z], ...down]);
    beadPaths.set(`drop.${c}`, [[xIn, ioY, DECK_Z], [x, ioY, DECK_Z], ...down]);
    if (!last) tees.push({ pipe: `drop.${c}`, at: [x, ioY, DECK_Z], run: [1, 0, 0], branch: [0, -1, 0] });
  };
  pipes.set("mint.header", [[xIn, ioY, DECK_Z], [comIn[0] - lead, ioY, DECK_Z]]);
  drop("protocol", DROP_X.protocol, [...liqTop("treasury")]);
  drop("stardust", DROP_X.stardust, [...liqTop("stardust")]);
  drop("validators", comIn[0], comIn);
  // The delegators' drop runs down to the STAKED ROW'S HEADER: a pipe over the staked tanks with a
  // stub into each (user, 2026-12-03: the drop "goes down through the top layer into nowhere"). The
  // reward is the staked tanks', so its bead parts at the header and one runs into every staked tank
  // that stands (`branches`; a bead is an event, and how the amount splits is the cards'). The header
  // runs just behind the plant's plane, clear of the valve runs.
  const hz = DECK_Z + STAKED_HEADER_DZ;
  drop("delegators", DROP_X.delegators, [DROP_X.delegators, STAKED_HEADER_Y, DECK_Z], [DROP_X.delegators, STAKED_HEADER_Y, hz]);
  const stubs: PlantLayout["stubs"] = [];
  const staked = (Object.keys(LIQ_X) as LiquidTank[]).sort((a, b) => LIQ_X[a] - LIQ_X[b]);
  // Each stub stands left of its column's middle, clear of the staking pipe (`STAKED_STUB_DX`).
  const stubX = (t: LiquidTank) => LIQ_X[t] - STAKED_STUB_DX;
  // A delegators' bead parts where the tube does: one ride per staked tank, the drop's own path and
  // on along the header into that tank.
  const branches: PlantLayout["branches"] = new Map();
  branches.set("drop.delegators", staked.map((t) => ({
    ride: `drop.delegators>stk.${t}` as RideId, to: `stk.${t}` as PartId,
    path: [...beadPaths.get("drop.delegators")!, [stubX(t), STAKED_HEADER_Y, hz], [stubX(t), STK_Y + h, hz]] as Vec3[],
  })));
  for (const t of staked) {
    stubs.push({ pipe: "drop.delegators", serves: [`stk.${t}`], run: [[stubX(t), STAKED_HEADER_Y, hz], [stubX(t), STK_Y + h, hz]] });
    tees.push({ pipe: "drop.delegators", at: [stubX(t), STAKED_HEADER_Y, hz], run: [1, 0, 0], branch: [0, -1, 0], serves: [`stk.${t}`] });
  }
  // The drop meets the staked row's header in a tee too.
  tees.push({ pipe: "drop.delegators", at: [DROP_X.delegators, STAKED_HEADER_Y, hz], run: [1, 0, 0], branch: [0, 0, Math.sign(DECK_Z - hz) || 1] });
  // The header, cut at every stub and at the drop: a segment feeds the tanks at its far end and beyond.
  const cuts = [...new Set([...staked.map(stubX), DROP_X.delegators])].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const x0 = cuts[i - 1], x1 = cuts[i];
    const left = x1 <= DROP_X.delegators;
    const serves = staked.filter((t) => (left ? stubX(t) <= x0 : stubX(t) >= x1)).map((t): PlantId => `stk.${t}`);
    stubs.push({ pipe: "drop.delegators", serves, run: [[x0, STAKED_HEADER_Y, hz], [x1, STAKED_HEADER_Y, hz]] });
  }
  // The mint header in pieces, cut at every drop that leaves it: a piece serves the tanks of every
  // drop at its far end and beyond (the validators' drop is the header's own end).
  const pieces: PlantLayout["pieces"] = [];
  const headEnd = comIn[0] - lead;
  const dropAt: [number, MintClass][] = [[DROP_X.delegators, "delegators"], [DROP_X.protocol, "protocol"], [DROP_X.stardust, "stardust"], [headEnd, "validators"]];
  dropAt.sort((a, b) => a[0] - b[0]);
  let from = xIn;
  for (const [x] of dropAt) {
    const serves = [...new Set(dropAt.filter(([dx]) => dx >= x).flatMap(([, c]) => pipeTanks(`drop.${c}`)))];
    pieces.push({ pipe: "mint.header", serves, run: [[from, ioY, DECK_Z], [x, ioY, DECK_Z]] });
    from = x;
  }
  anchors.set("manifold", [comIn[0], LANE_Y, DECK_Z]);
  for (const c of MINT_CLASSES) anchors.set(`drop.${c}`, pipes.get(`drop.${c}`)!.at(-1)!);

  // The deck: outflow. EVERY LINE LEAVES ITS TANK FROM ITS OWN PORT (user, 2026-12-05: "the fee
  // pipes be separate from the tank, and only converge into the output/fees") and RISES STRAIGHT into
  // the collector over the two tanks (`feeCollector`, 2026-12-07) — no lane, no bend. The networks'
  // lines rise from the Metagraphs tank, the unlisted networks' with them (user, 2026-12-04: "place
  // unlisted network fees onto the metagraphs container"); the transfers' line from Community's out
  // port, a payer-less network's variant right of it. Removed stands over the collector's tee, in the
  // gap between Community's risers and Metagraphs'.
  const fromMet = [UNLISTED_KEY, ...feeNets];
  const met = anchors.get("liq.metagraphs")!, com = comOut;
  const n = fromMet.length;
  const pitch = n > 1 ? Math.min(FEE_DY, (2 * FEE_RISE) / (n - 1)) : 0;
  const metPort = (net: string): Vec3 => [met[0] + pitch * ((n - 1) / 2 - fromMet.indexOf(net)), met[1], met[2]];
  // Community's ports stand on its out side: the transfers' on the out port itself, a payer-less
  // network's right of it in Metagraphs' own order.
  const comPort = (net: string): Vec3 => {
    if (net === "transfers") return [...com];
    const k = n > 1 ? 1 - (2 * fromMet.indexOf(net)) / (n - 1) : 0;
    return [com[0] + FEE_COM_OFF + FEE_COM_SPREAD * k, com[1], com[2]];
  };
  const comXs = ["transfers", ...feeNets].map((net) => comPort(net)[0]), metXs = fromMet.map((net) => metPort(net)[0]);
  const xOut = Math.max(...metXs) + ACROSS_OUT;
  const mf = feeCollectorAcross([...comXs, ...metXs], ioY, xOut, DECK_Z);
  pieces.push(...mf.pieces);
  const line = (id: PipeId, from: Vec3) => {
    pipes.set(id, [[...from], ...(from[0] === mf.lo ? mf.first(from[0]) : [mf.lane(from[0])])]);
    beadPaths.set(id, [[...from], ...mf.tail(from[0])]);
  };
  for (const net of fromMet) {
    line(`fee.${net}`, metPort(net));
    anchors.set(`fee.${net}`, metPort(net));
    // The same collector, rising from Community: the line a payer-less network's beads ride.
    if (feeNets.includes(net)) line(communityLine(`fee.${net}`), comPort(net));
  }
  line("fee.transfers", comPort("transfers"));
  anchors.set("fee.transfers", comPort("transfers"));
  // The `burn.header` pipe is the collector, on into Removed (its piece).
  pipes.set("burn.header", mf.neck);
  const terminals: Terminal[] = [
    { id: "io.in", at: [xIn - IO_PORT.r, portY, DECK_Z] },
    { id: "io.out", at: [xOut + IO_PORT.r, portY, DECK_Z] },
  ];
  brackets.push({ id: "deck", side: "in", min: [xIn - IO_PORT.r * 2 - 0.5, DECK_Y - 1, DECK_Z - 1.5], max: [LIQ_X.community - w * PORT_SIDE + 0.5, portY + IO_PORT.r, DECK_Z + 1.5] });
  brackets.push({ id: "deck", side: "out", min: [LIQ_X.community, LIQ_Y + h, DECK_Z - 1.5], max: [xOut + IO_PORT.r * 2 + 0.5, portY + IO_PORT.r, DECK_Z + 1.5] });
  anchors.set("deck", [(xIn + xOut) / 2, ioY, DECK_Z]);

  // Valves: lock down, payout up, one pair per liquid tank, straight vertical runs down to the
  // staked tank under it.
  const valveY = (STK_Y + h + LIQ_Y) / 2;
  const reverse: PlantLayout["reverse"] = new Map();
  for (const g of Object.keys(LIQ_X) as LiquidTank[]) {
    const sx = LIQ_X[g];
    // ONE tube, straight down the column's middle; an unstake rides it back up (`reverse`).
    pipes.set(`lock.${g}`, [[sx - VALVE_DX, LIQ_Y, PLANT_Z], [sx - VALVE_DX, STK_Y + h, PLANT_Z]]);
    reverse.set(`payout.${g}`, `lock.${g}`);
    anchors.set(`valve.${g}`, [sx, valveY, PLANT_Z]);
  }

  // The signs: each column's name under its staked tags, on its tanks. The rows carry no word: the
  // staked tags wear the lock (user, 2026-12-08).
  // Team's columns are its CONTAINERS, each named (user, 2026-12-07: "it says 'team'; mention the
  // separate container names (like on phone)"); every other group is one column under its own name.
  // Nothing is drawn under the tanks (`TANK_BASE`).
  const rb = (w / 2) * TANK_BASE.over, front = PLANT_Z + rb;
  const signs: PlantLayout["signs"] = [];
  const signY = STK_Y - TANK_BASE.h - TAG.gap - TAG.h - SIGN_PLACE.drop;
  for (const g of GROUPS) {
    const cols = cardPartsOf(g, feeNets);
    if (cols.length) for (const c of cols) signs.push({ name: c, at: [LIQ_X[c.slice(4) as LiquidTank], signY, front], align: "center" });
    else signs.push({ name: g, at: [LIQ_X[g as LiquidTank], signY, front], align: "center" });
  }
  // A tank's label hangs under the FRONT EDGE of its base (user, 2026-12-03); a terminal's clock under its port.
  const labels: PlantLayout["labels"] = new Map();
  for (const t of tanks) labels.set(t.id, baseFront(t));
  for (const t of terminals) labels.set(t.id, [t.at[0], t.at[1] - IO_PORT.r, t.at[2]]);
  return {
    arrangement: "wide", signs, labels, reverse, tags: new Map(tanks.map((t): [PlantId, Vec3] => { const at = tagAt(t); return [t.id, [at[0], at[1] - TAG.gap, at[2]]]; })), tagH: TAG.h, tagW: 1, tagType: 1,
    locks: locksOf(tanks, LOCK_MARK.size, LOCK_MARK.gap), lockSize: LOCK_MARK.size,
    tanks, brackets, pipes, beadPaths, branches, tees, stubs, pieces, terminals, anchors,
    scaleLines: [
      { plane: "liquid", y: LIQ_Y, h },
      { plane: "staked", y: STK_Y, h },
    ],
  };
}

/** THE TALL PLANT'S MEASURES. `S` how far each column stands off the columns' middle, itself `off` right of the plant's axis, `pitch` one row to the
 *  next, `gap` the extra between two groups (1.2: the phone's level camera looks down on the low rows, so a tank's back rim rises into the plate over it), `stub` the length of EVERY level branch from a mainline into a tank's wall — a mint drop off the header outside the liquid column, a stub off the delegators' channel into a staked tank — one length on both sides (user, 2026-12-07: "the length of the vertical pipe section from its mainline should be the same for the liquid and staking containers"), `rise0`/`riseDX` how far outside the staked tanks the first fee riser stands and the risers' pitch. A pipe
 *  meets a tank's SIDE here, and the heights are `SIDE_PORT`'s: a mint drop enters on the middle, a staked stub high, the staking
 *  pipe runs on the middle, and Community's fee lines leave LOW on its right side — the highest (the
 *  transfers') at `SIDE_PORT.low`, the payer-less networks' `feeStep` apart under it, closer where that
 *  many would reach under `feeFloor` (user, 2026-12-08: the transfers' line overlapped "the 'community
 *  staking' pipe that already sits at the center", then "a bit more to the bottom") — and come down the
 *  channel `feeX0` off the tank and `feeDX` apart. */
const TALL = {
  S: 4.4, off: 0.1, pitch: 7.8, gap: 1.2, stub: 1.15,
  feeFloor: 0.3, feeStep: 0.2, feeX0: 0.4, feeDX: 0.22, riseDX: 0.4, rise0: 2.4,
  portUp: 1.7, label: 0.5,
} as const;
/** The rows, top to bottom; Locked stands under them in the staked column. */
const TALL_ROWS: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "bridge", "community", "metagraphs", "exchanges"];

/** THE TALL ARRANGEMENT (user, 2026-12-05, option B): one row per container, its liquid tank left and
 *  its staked tank right, joined by its two valve runs. MINT stands top left and FEES top right, on one
 *  line. The mint header runs DOWN outside the liquid column and each drop turns in to its tank's
 *  side; the delegators' drop leaves the terminal sideways and runs down the channel, just left of the
 *  staked column, with a stub into each staked tank. "metagraph are not staking so you can use a
 *  straight horizontal line": every network's fee line leaves the Metagraphs tank's side and runs
 *  straight across its row, through the staked place Metagraphs never fill, to one collector that
 *  rises outside the staked column to Fees. Community's lines (the transfers', a payer-less
 *  network's) leave low on its side and come down the channel onto their own lane. */
function layoutTall(feeNets: readonly string[]): PlantLayout {
  const { w, h, d } = TANK_SIZE, r = IO_PORT.r, Z = PLANT_Z;
  // The columns stand `off` right of the middle: the liquid tanks' names are the long ones, on the left.
  const CL = TALL.off - TALL.S, CR = TALL.off + TALL.S, xl = CL - w / 2, xr = CL + w / 2, sl = CR - w / 2, sr = CR + w / 2;
  const Lx = xl - TALL.stub;
  // THE FEE LINES RISE APART AND MEET ONLY AT THE COLLECTOR (user, 2026-12-06: "converge the
  // metagraph fee pipes just before they enter the fee circle"; 2026-12-07: "Removed can also start
  // from a vertical pipe instead of horizontal on phone"): one riser per lane outside the staked
  // column, straight up into the level collector over the top row (`feeCollector`), whose tee points
  // up into Removed. The tee stands as the wide plant's does (user, 2026-12-07: "do it like you do it
  // for normal mode"), BETWEEN Community's riser (the transfers', the last lane) and Metagraphs', with
  // `TEE_CLEAR` either side; the networks' risers keep one pitch, so the bundle has no gap inside it.
  const lanes = feeNets.length + 2, com = lanes - 1;
  const riseX = (rank: number) => sr + TALL.rise0 + TALL.riseDX * (lanes - 1 - rank) + (rank < com ? 2 * TEE_CLEAR - TALL.riseDX : 0);
  const riseMax = riseX(0);
  const Rx = (riseX(com) + riseX(com - 1)) / 2;
  const all = Object.keys(LIQ_X) as LiquidTank[];
  // Row bases, from the floor up: the lowest row stands on it, then a pitch per row, and a gap more
  // where the group changes. (Locked stood under them until 2026-12-06; it left the scene.)
  const base = {} as Record<LiquidTank, number>;
  let y = 0, below: BracketId | null = null;
  for (const t of [...TALL_ROWS].reverse()) {
    const g = bracketOf(`liq.${t}`);
    if (below != null) y += TALL.pitch + (g !== below ? TALL.gap : 0);
    base[t] = y;
    below = g;
  }
  const tanks: TankSlot[] = [];
  const anchors = new Map<PlantId, Vec3>();
  const pipes = new Map<PipeId, Vec3[]>();
  for (const t of all) {
    tanks.push({ id: `liq.${t}`, x: CL, y: base[t], z: Z, w, h, d, plane: "liquid" });
    anchors.set(`liq.${t}`, [CL, base[t] + h, Z]);
  }
  for (const t of all) {
    tanks.push({ id: `stk.${t}`, x: CR, y: base[t], z: Z, w, h, d, plane: "staked" });
    anchors.set(`stk.${t}`, [CR, base[t] + h, Z]);
  }

  // A group's frame spans its rows; Metagraphs' stops at its liquid tank, where the fee lines start.
  const brackets: BracketFrame[] = [];
  for (const g of GROUPS) {
    const rows = TALL_ROWS.filter((t) => bracketOf(`liq.${t}`) === g);
    const lo = base[rows[rows.length - 1]], hi = base[rows[0]] + h;
    brackets.push({ id: g, min: [xl - 0.5, lo - 0.5, Z - d / 2 - 0.5], max: [(g === "metagraphs" ? xr : sr) + 0.5, hi + 0.5, Z + d / 2 + 0.5] });
    anchors.set(g, [TALL.off, lo, Z]);
  }

  // MINT: top left, over the liquid column's header.
  const topY = base.treasury + h;
  const portY = topY + TALL.portUp;
  const inY = (t: LiquidTank) => base[t] + h * SIDE_PORT.mid;
  const lead = 2 * PIPE_BEND;
  const beadPaths = new Map<PipeId, Vec3[]>();
  const tees: PlantLayout["tees"] = [];
  const headTop: Vec3 = [Lx, portY - r, Z];
  const drops: [MintClass, LiquidTank][] = [["protocol", "treasury"], ["stardust", "stardust"], ["validators", "community"]];
  drops.forEach(([c, t], i) => {
    const yIn = inY(t), last = i === drops.length - 1;
    const into: Vec3 = [xl, yIn, Z];
    pipes.set(`drop.${c}`, last ? [[Lx, yIn + lead, Z], [Lx, yIn, Z], into] : [[Lx, yIn, Z], into]);
    beadPaths.set(`drop.${c}`, [headTop, [Lx, yIn, Z], into]);
    if (!last) tees.push({ pipe: `drop.${c}`, at: [Lx, yIn, Z], run: [0, -1, 0], branch: [1, 0, 0] });
  });
  const headEnd = inY("community") + lead;
  pipes.set("mint.header", [headTop, [Lx, headEnd, Z]]);
  const pieces: PlantLayout["pieces"] = [];
  let from = headTop[1];
  drops.forEach(([, t], i) => {
    const to = i === drops.length - 1 ? headEnd : inY(t);
    const serves = [...new Set(drops.slice(i).flatMap(([c]) => pipeTanks(`drop.${c}`)))];
    pieces.push({ pipe: "mint.header", serves, run: [[Lx, from, Z], [Lx, to, Z]] });
    from = to;
  });
  // The delegators' drop: out of the terminal's side, over the liquid column, and down the channel
  // just left of the staked column, BEHIND the plant's plane (clear of the valve runs it passes), with
  // a stub into each staked tank's side. Cut at every stub; a bead parts there, one into each staked
  // tank that stands. The right-hand side is the fees' (below).
  const stubY = (t: LiquidTank) => base[t] + h * SIDE_PORT.high;
  const stubEnd = CR - Math.sqrt((w / 2) ** 2 - STAKED_HEADER_DZ ** 2); // the round wall, at the header's depth
  // Measured to the tank's SIDE as seen (`sl`), as a mint drop is to the liquid tank's: the stub runs
  // on behind it into the round wall, but what reads is the length from the channel to the tank.
  const hx = sl - TALL.stub, hz = Z + STAKED_HEADER_DZ;
  const delegators: Vec3[] = [[Lx + r, portY, Z], [hx, portY, Z], [hx, portY, hz], [hx, stubY(TALL_ROWS[0]), hz]];
  pipes.set("drop.delegators", delegators);
  const stubs: PlantLayout["stubs"] = [];
  const branches: PlantLayout["branches"] = new Map();
  branches.set("drop.delegators", TALL_ROWS.map((t, i) => ({
    ride: `drop.delegators>stk.${t}` as RideId, to: `stk.${t}` as PartId,
    path: [...delegators, ...(i > 0 ? [[hx, stubY(t), hz] as Vec3] : []), [stubEnd, stubY(t), hz]] as Vec3[],
  })));
  TALL_ROWS.forEach((t, i) => {
    stubs.push({ pipe: "drop.delegators", serves: [`stk.${t}`], run: [[hx, stubY(t), hz], [stubEnd, stubY(t), hz]] });
    tees.push({ pipe: "drop.delegators", at: [hx, stubY(t), hz], run: [0, -1, 0], branch: [1, 0, 0], serves: [`stk.${t}`] });
    if (i > 0) stubs.push({ pipe: "drop.delegators", serves: TALL_ROWS.slice(i).map((x): PlantId => `stk.${x}`), run: [[hx, stubY(TALL_ROWS[i - 1]), hz], [hx, stubY(t), hz]] });
  });
  anchors.set("manifold", [xl, inY("community"), Z]);
  for (const c of MINT_CLASSES) anchors.set(`drop.${c}`, pipes.get(`drop.${c}`)!.at(-1)!);

  // FEES: top right, level with Mint. The lanes stack about the Metagraphs row's middle; each
  // network's runs straight from the Metagraphs tank's side across the row — Metagraphs do not stake,
  // so their staked place is the lines' (user, 2026-12-05: "don't reserve room for future unexpected
  // scenario") — then up its own riser outside the staked column and level into the fan before the
  // port. Nested so none crosses another: the lowest lane runs furthest right, rises furthest out and
  // turns in lowest.
  const fromMet = [UNLISTED_KEY, ...feeNets];
  const n = fromMet.length;
  const feeY = base.metagraphs + h / 2;
  const laneY = (rank: number) => feeY + FEE_DY * (rank - (lanes - 1) / 2);
  // Community's lines nest: the one that comes down furthest right leaves highest and takes the
  // highest lane, so none of them crosses another. The transfers' line is the outermost.
  const downX = (i: number) => xr + TALL.feeX0 + TALL.feeDX * i;
  // The risers run straight up into the collector (`feeCollector`), `NECK_UP` under Removed.
  const mf = feeCollector(Array.from({ length: lanes }, (_, k) => riseX(k)), Rx, portY - r - NECK_UP, portY - r, Z);
  pieces.push(...mf.pieces);
  tees.push(mf.tee);
  // `ride`: the bead's way, on along the collector and up the neck; else the drawn pipe, to the collector.
  const up = (rank: number, ride = false): Vec3[] => [[riseX(rank), laneY(rank), Z], ...(ride ? mf.tail(riseX(rank)) : [mf.lane(riseX(rank))])];
  const comStep = Math.min(TALL.feeStep, (h * SIDE_PORT.low - TALL.feeFloor) / Math.max(1, n - 1));
  const fromCom = (i: number, rank: number, ride = false): Vec3[] => {
    const py = base.community + h * SIDE_PORT.low - comStep * (n - 1 - i);
    return [[xr, py, Z], [downX(i), py, Z], [downX(i), laneY(rank), Z], ...up(rank, ride)];
  };
  fromMet.forEach((net, rank) => {
    const start: Vec3 = [xr, laneY(rank), Z];
    pipes.set(`fee.${net}`, [start, ...up(rank)]);
    beadPaths.set(`fee.${net}`, [start, ...up(rank, true)]);
    anchors.set(`fee.${net}`, start);
    if (feeNets.includes(net)) {
      pipes.set(communityLine(`fee.${net}`), fromCom(rank - 1, rank));
      beadPaths.set(communityLine(`fee.${net}`), fromCom(rank - 1, rank, true));
    }
  });
  const transfers = fromCom(n - 1, n);
  pipes.set("fee.transfers", transfers);
  beadPaths.set("fee.transfers", fromCom(n - 1, n, true));
  anchors.set("fee.transfers", transfers[0]);
  pipes.set("burn.header", mf.neck);
  const terminals: Terminal[] = [{ id: "io.in", at: [Lx, portY, Z] }, { id: "io.out", at: [Rx, portY, Z] }];
  brackets.push({ id: "deck", side: "in", min: [Lx - r, inY("community") - 0.5, Z - 1.5], max: [xl - 0.6, portY + r, Z + 1.5] });
  brackets.push({ id: "deck", side: "out", min: [xr + 0.6, base.metagraphs, Z - 1.5], max: [riseMax + 0.5, portY + r, Z + 1.5] });
  anchors.set("deck", [TALL.off, portY, Z]);

  // Valves: ONE level tube from the liquid tank's side to the staked tank's; an unstake rides it back.
  const reverse: PlantLayout["reverse"] = new Map();
  for (const t of all) {
    const ly = base[t] + h * SIDE_PORT.mid;
    pipes.set(`lock.${t}`, [[xr, ly, Z], [sl, ly, Z]]);
    reverse.set(`payout.${t}`, `lock.${t}`);
    anchors.set(`valve.${t}`, [TALL.off, ly, Z]);
  }

  // NO COLUMN HEADS (user, 2026-12-08: "can you place the liquid/staked text elsewhere so we can zoom in
  // the starting position a bit more? The staked icon is very small" → the lock on the staked tags):
  // the columns' words and their rules went, and the circles came down onto the tanks (`portUp`). A
  // tank's words stand beside it, outside the headers.
  const signs: PlantLayout["signs"] = [];
  const labels: PlantLayout["labels"] = new Map();
  for (const t of tanks) labels.set(t.id, [t.plane === "liquid" ? Lx - TALL.label : riseMax + TALL.label, t.y + h / 2, Z]);
  labels.set("io.in", [Lx - r - TALL.label, portY, Z]);
  // Removed's clock stands BESIDE it on the right, as Issued's does on the left: its pipe comes in
  // from below now (2026-12-07), so nothing may stand under it.
  labels.set("io.out", [Rx + r + TALL.label, portY, Z]);
  return {
    // Every tank's tag, its figures a size up and hung clear of the base (`TAG`'s tall values); the rows
    // stand far enough apart for it (`TALL.pitch`). Beside the tank only its name stands (`PlantLabels`).
    arrangement: "tall", signs, labels, reverse, tagH: TAG.hTall, tagW: TAG.wTall, tagType: TAG.typeTall,
    locks: locksOf(tanks, LOCK_MARK.sizeTall, LOCK_MARK.gapTall), lockSize: LOCK_MARK.sizeTall,
    tags: new Map(tanks.map((t): [PlantId, Vec3] => { const at = tagAt(t); return [t.id, [at[0], at[1] - TAG.gapTall, at[2]]]; })),
    tanks, brackets, pipes, beadPaths, branches, tees, stubs, pieces, terminals, anchors,
    scaleLines: [
      { plane: "liquid", y: base.treasury, h },
      { plane: "staked", y: base.treasury, h },
    ],
  };
}

/** THE PLANT'S ARRIVAL ORDER (user, 2026-12-08: "load the view like others do, same re-usable
 *  pattern"): the subject-arrival beat drops each tank's contents into its vessel on the shared fall
 *  (`entryBeat.entryStep`), one COLUMN after another along the plant's long axis — left to right in the
 *  wide plant (the way the $DAG flows, Issued to Removed), top to bottom in the tall one — the staked
 *  tank first and its liquid tank `PLANT_ENTRY_STAG / 2` after it, so each column fills bottom up. */
export const PLANT_ENTRY_STAG = 0.09;

/** Each tank's start into the beat, seconds (event-time: a layout). */
export function entryStarts(tanks: readonly TankSlot[], arrangement: PlantArrangement): Map<PlantId, number> {
  const along = (t: TankSlot) => Math.round((arrangement === "wide" ? t.x : -t.y) * 100) / 100;
  const cols = [...new Set(tanks.map(along))].sort((a, b) => a - b);
  const out = new Map<PlantId, number>();
  for (const t of tanks) out.set(t.id, cols.indexOf(along(t)) * PLANT_ENTRY_STAG + (t.plane === "liquid" ? PLANT_ENTRY_STAG / 2 : 0));
  return out;
}
