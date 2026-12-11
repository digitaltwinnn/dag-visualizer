/**
 * The Supply view's plant, as pure layout: the tanks, the brackets that frame them, the pipes that
 * join them and the anchors a card or a bead reads. Two arrangements of one plant (`PlantArrangement`):
 * the WIDE plant is three levels stacked straight up on one z — the flow deck on top (Issued left,
 * Removed right), the liquid tanks under it, each staked tank directly beneath its liquid tank (the
 * tanks that stake, `STAKING_TANKS`: Exchanges and the Bridge have none); the TALL plant (a phone) is
 * one row per container. The tanks no pipe reaches — the Bridge, Exchanges, Locked (`STACK`) — stand
 * outside the flow (wide: one column right of the flow's frame, stacked; tall: one row side by side under the flow's). Each arrangement is a `Placement` (`placeWide`, `placeTall`) — where things stand and the routes that are its own — and ONE
 * assembler (`assemblePlant`) builds the layout from either. Coordinates are plain tuples; the
 * distances are tuned live.
 * Consumed by the scene adapter, the selection table, the bead system and the holder groups.
 */
import { MINT_CLASSES, STAKING_TANKS, TEAM_TANKS, type HolderGroup, type LiquidTank, type MintClass, type StakingTank } from "@/src/data/supplyFacts";

export type Vec3 = readonly [number, number, number];

export type BracketId = "deck" | HolderGroup | "locked";
export type PartId =
  | `liq.${LiquidTank}`
  | `stk.${StakingTank}`
  | `drop.${MintClass}`
  | `fee.${string}`
  | `valve.${StakingTank}`;
export type PlantId = BracketId | PartId;
/** The deck's two terminals: where $DAG enters the plant (the mint) and where it leaves (the fees). */
export type IoId = "io.in" | "io.out";
/** A terminal's PORT: a round glass port `r` in radius, facing the front, touching its pipe's end. */
export const IO_PORT = { r: 1.25 } as const;
export type Terminal = { id: IoId; at: Vec3 };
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
  | `lock.${StakingTank}`
  | `payout.${StakingTank}`;

export type TankSlot = {
  id: PlantId;
  x: number; y: number; z: number; // the tank's base centre
  w: number; h: number; d: number;
  /** `locked`: the protocol's locked set — one tank, frozen like a stake, no pipe, no valve. */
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
   *  stands when it names any. `wide`: a tee on a fitting-wide pipe (the phone's fee collector), drawn a size
   *  up so it reads as a part. */
  tees: { pipe: PipeId; at: Vec3; run: Vec3; branch: Vec3; serves?: PlantId[]; wide?: boolean }[];
  /** A pipe DRAWN IN PIECES instead of one tube, each piece lit with the tanks it `serves` (user,
   *  2026-12-05: under Treasury "the top tube extends too long"): the mint header, cut at every drop —
   *  a piece carries the mint of every drop beyond it, so under a container the header is lit from
   *  Input to that container's drop and no further. The pieces always stand. `wide`: a fitting's width
   *  (the fees' collector); `capped`: its far end (one not on a fitting) is closed; `elbowed`: its first
   *  end meets an elbow fitting, so it stays open there, capped or not. `flush`: both ends stop AT their
   *  points (a run between two elbows); `bend`: the run is an elbow's way, `[a, corner, b]`, drawn as an
   *  elbow fitting. `lines`: the fee lines whose beads ride it — under a fee line it lights only for
   *  those (a draw tube carries its own tank's lines, not every line the collector does). */
  pieces: { pipe: PipeId; serves: PlantId[]; run: Vec3[]; wide?: boolean; capped?: boolean; elbowed?: boolean; flush?: boolean; bend?: boolean; lines?: PipeId[] }[];
  /** The Issued and Removed terminals' centres: one height, each over its pipe. */
  terminals: Terminal[];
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
  signs: PlantSign[];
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

/** ONE SIGN: whose name it is (`plantSceneName` draws it), where it stands, and the edge its words are set
 *  against — centred under a column's tags, or, on a phone, against `at` on its right, beside the tank. */
export type PlantSign = { name: HolderGroup | PartId | "locked"; at: Vec3; align: "center" | "right"; bare?: SignBare };
/** WHERE A WIDE COLUMN'S SIGN STANDS WHILE ITS STAKED TANK IS OFF THE STAGE (user, 2026-12-11: Treasury's
 *  and Stardust's names stood under the empty staked row, far from their tanks): `tank`, the column's
 *  staked tank (`tankOnStage` says whether it stands), and `at`, the place right under the staked row's
 *  header, the nearest to its liquid tag the line leaves room for. The view moves the sign when the shown
 *  set changes; the camera's fit and the frame keep `at`, the lower place, so neither moves with it. */
export type SignBare = { tank: PlantId; at: Vec3 };
/** The tank a sign names: a container's own id, Locked, or a group's liquid tank. */
export const signTank = (name: PlantSign["name"]): PlantId =>
  ((GROUPS as readonly string[]).includes(name) ? `liq.${name}` : name) as PlantId;

/** THE PLANT HAS TWO ARRANGEMENTS OF ONE PLANT (user, 2026-12-05: "a more vertical option, would look
 *  better on phone" — "can you re-use a lot of code so that only the positions essentially are
 *  separated"): `wide` is the three stacked levels, `tall` one ROW per container — its liquid tank on
 *  the left, its staked tank beside it — for a phone's portrait screen. Same ids, same pipes, same
 *  rules; only the places and the pipes' routes differ (`Placement`), and both are this module's. */
export type PlantArrangement = "wide" | "tall";
/** The arrangement a screen tier takes: the tall plant on a phone, the wide one everywhere else. */
export const plantArrangement = (tier: "phone" | "tablet" | "desktop"): PlantArrangement => (tier === "phone" ? "tall" : "wide");
/** How far under the lowest tag a column's sign stands (its middle), and how far under the staked row's
 *  header a column's sign stands (its middle) while its staked tank is off the stage (`SignBare`). */
export const SIGN_PLACE = { drop: 1.0, bare: 0.5 } as const;
/** EACH TANK'S PANEL (user, 2026-12-06: "add a front panel to each place to show the amount +
 *  percentage in 3d scene? Phone and normal mode" — on the base's front): a tag hanging from the
 *  front edge of the tank's base, `h` tall (world), as wide as the tank. The column signs stand under it.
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
/** The front of a tank's base: where its tag hangs (`TAG`'s gap under it) and, in the wide plant, its
 *  label stands. */
const baseFront = (t: TankSlot): Vec3 => [t.x, t.y - TANK_BASE.h, t.z + (t.w / 2) * TANK_BASE.over];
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
/** WHERE A PIPE MEETS A TANK'S FACE, as a fraction across it (user, 2026-12-08: "a consistent rule
 *  where to place if middle section is taken, e.g. at 20% and 80%"): at its MIDDLE, and where the
 *  middle is taken, at `low` or `high`. On the phone a face is a tank's side and the fractions are of
 *  its height (the staking pipe on the middle, a staked stub high, Community's fee lines low, a mint
 *  drop — alone on its side — on the middle); in the wide plant the staked stub enters the top `low`
 *  across, left of the staking pipe on the middle. */
export const SIDE_PORT = { low: 0.2, mid: 0.5, high: 0.8 } as const;
/** How far left of its column's middle the staked row's stub enters a wide staked tank's top (user,
 *  2026-12-08: "move the entry point a bit to the left so that it does not overlap with the pipe
 *  connecting to its liquid container" — the staking pipe stands on the column's middle): `SIDE_PORT`'s
 *  `low` across the top. Inside the rim at the header's depth (`STAKED_HEADER_DZ`). */
export const STAKED_STUB_DX = (SIDE_PORT.mid - SIDE_PORT.low) * TANK_SIZE.w;

// One z for every plane. THE PLANT DRAWS NO TRANSFERS BETWEEN GROUPS (user, 2026-12-05: "remove the
// transfer bus, focus on the mint / fees, it logical that it can move between groups no need to show
// it"); a group's card still states them. The 4-unit gap between a staked tank's top (4) and the
// liquid base (8) holds the valve and the delegators' header, which stands clear of the staked tanks
// under it (user, 2026-12-07: "it sits way to close" — the staked row came down one unit), and both
// came down 0.6 more so the liquid row's tags stand clear of that header (2026-12-08).
const LIQ_Y = 8, STK_Y = -1.6, PLANT_Z = 0, DECK_Y = 16;
const DECK_Z = PLANT_Z;
/** THE COLUMNS' ORDER: Team (Treasury, Stardust, Team Foundation), Community, Metagraphs — then, past
 *  Removed, the STACK. THE BRIDGE IS TEAM'S FOURTH CONTAINER (user, 2026-12-05: "The bridge is also owned
 *  by the team? I think we should add it to the right on their shelf" — "yes moveit"), and it stood at the
 *  right end of Team's columns, under the mint header with no drop of its own, until 2026-12-11 (user:
 *  "move 'bridge' to the right as well (not an active tokenomics participant), on top of exchanges"): it
 *  takes no mint, pays no fee and stakes nothing, so it is Team's in every card and row and stands
 *  OUTSIDE THE FLOW in the scene, the stack's top tank.
 *  COMMUNITY STANDS LEFT OF METAGRAPHS (user, 2026-12-04): the Metagraphs tank, where every network's
 *  fee line starts, is the one next to Removed, so the fee stack rises beside its terminal and only the
 *  transfers' line and the validators' drop reach Community. THE HOLDERS THE MINT PAYS STAND NEXT TO
 *  ISSUED (user, 2026-12-05: "Bridge & exchange don't get mints"), so the mint header ends over
 *  Community. EXCHANGES STANDS PAST REMOVED (same day: it should "sit somewhere else, so it does not
 *  visually imply that its affected by either mints or fees"): the deck — Issued, the mint header, the
 *  fee lanes, Removed — spans only the holders the mint pays or whose fees leave, and Exchanges, which
 *  takes no mint and pays no network fee, stands right of Removed with no pipe over it, in the STACK with
 *  the Bridge over it and Locked under it (2026-12-11; none of the three stakes, `STAKING_TANKS`). */
/** THE WIDE PLANT STANDS ON ITS AXIS (user, 2026-12-06): the frontal pose keeps x = 0, so every x below
 *  is read off these tables and one shift centres the whole plant between the rails. */
const WIDE_SHIFT = 4.2;
const shifted = <K extends string>(xs: Record<K, number>): Record<K, number> =>
  Object.fromEntries(Object.entries<number>(xs).map(([k, v]) => [k, v + WIDE_SHIFT])) as Record<K, number>;
const COL_X: Record<HolderGroup, number> = shifted({ team: -15, community: -0.5, metagraphs: 6.5, exchanges: 19.4 });
// Exchanges stands well past the flow's frame (`plantFit.FLOW_FRAME`), which ends past Removed's words:
// at 15.5 the frame's edge met its tank, at 16.6 its slab still touched the line on screen (user,
// 2026-12-11: "Move exchanges & locked to the right (it touches the line)"), and at 18 again once the
// clocks grew a size and the frame with them (user, the same evening: "right containers are touching the
// dotted square again") — so 19.4: the clock's growth (`plantFit.FIT_WORDS.clockHalf`) added back, and a
// clear gap past the slab's near corner, which perspective carries toward the line.
const LIQ_X: Record<LiquidTank, number> = shifted({
  treasury: -22.5, stardust: -17.5, foundation: -12.5,
  community: -0.5, metagraphs: 6.5, exchanges: 19.4, bridge: 19.4,
});
/** THE STACK — THE TANKS NO PIPE REACHES, ONE COLUMN RIGHT OF THE FLOW'S FRAME, top to bottom (user,
 *  2026-12-11, design option B reversed: "Exchanges & locked stacked (no frame, they are also unrelated)"
 *  — Locked had stood one column right of Exchanges, on the liquid row, that morning; then "move 'bridge'
 *  to the right as well (not an active tokenomics participant), on top of exchanges? The height of the 3
 *  stacked containers should be within the height of the square dotted box"): the Bridge on top,
 *  Exchanges, Locked in the STAKED ROW'S place, at the plant's own row pitch (`LIQ_Y − STK_Y`), so the
 *  Bridge's rim stands under the frame's top edge (measured: rim 22.6, the frame's inner top 22.8) and
 *  the plant spends no second column on holders outside the flow. None of them has a staked tank
 *  (`STAKING_TANKS`; user, the same evening: "there is no staked tank required (they will not stake, like
 *  locked also won't stake)" — a displaced one with a dogleg pipe stood for an hour), so nothing of
 *  their own competes for the places. Every staked tank stands under its liquid tank. */
export const STACK = ["bridge", "exchanges", "locked"] as const;
export type StackTank = (typeof STACK)[number];
/** Is this plant id, or a part, one of the stack's — a tank no pipe reaches, outside the flow? */
export function inStack(id: PlantId | PartId): boolean {
  if (id === "locked" || id === "exchanges") return true;
  if (isBracketId(id)) return false;
  return bracketOf(id) === "exchanges" || tailOf(id) === "bridge";
}
const stackY = (row: StackTank): number => STK_Y + (STACK.length - 1 - STACK.indexOf(row)) * (LIQ_Y - STK_Y);
// THE STAKING PIPE GOES DOWN FIRST (user, 2026-12-05: "move the mint a bit to the left, so that the
// pipes for staking can go down first and stay under the 2nd shelf"): Issued stands left of Team's
// columns and the delegators' drop is the header's FIRST, straight down outside the columns to the
// staked row's header, which then runs right under the liquid tanks to every staked tank.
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
/** How far off its centre a tank's top takes an inflow (left) or gives an outflow (right), × its width. */
const PORT_SIDE = 0.25;
/** The fee lines' risers stand `FEE_DY` apart, closer only where that many will not fit between their
 *  draw tube and their tank's far edge, and never closer than `FEE_MIN` (user, 2026-12-06: at 0.22
 *  apart neighbouring risers' glass overlapped); the tall plant's lanes stack `FEE_DY` apart about
 *  their row's middle. */
const FEE_DY = 0.32, FEE_MIN = 0.29;
/** Community's transfers riser: how far right of the tank's centre it stands on the draw tube's run. */
const COM_RISER = 0.35;
/** A payer-less network's port on Community: how far right of the transfers' riser their middle
 *  stands, and how far either side of it they spread — on the draw tube's run, every riser clear of the
 *  elbow the transfers' riser turns into the collector through (`ELBOW_REACH` and a tube's width) and
 *  of the elbow the draw tube turns along the run through. */
const FEE_COM_OFF = 0.54, FEE_COM_SPREAD = 0.09;
/** THE DRAW TUBES (user, 2026-12-11: "should the ends of the tube that mints show different than the
 *  start of those that remove?" → "yes, build the draw tubes"): a mint line ENDS at its tank's rim — it
 *  pours in — and a fee line STARTS at the tank's bottom — it draws out. Each outlet tank (Metagraphs,
 *  Community) holds ONE draw tube from just above its floor (`foot`) straight up beside its right wall,
 *  `dx` right of its centre in the plant's plane — clear of the scale marks and their figures on the
 *  front, which reach ~1.2 right (on the back wall, perspective pulled the tube onto them). Over the rim
 *  it turns through an elbow into a level RUN `over` above the rim, which runs left over the tank and
 *  carries the risers (Metagraphs': every network's, the run a fitting wide; Community's: the transfers'
 *  line, the run its own pipe). `clear`: the first riser past the elbow's leg. */
export const DRAW = { dx: 1.5, foot: 0.3, over: 0.5, clear: 0.15 } as const;

/** EVERY FITTING'S RADIUS (world units): a tee's and an elbow's sleeve, and the fee collector's. */
export const FITTING_R = 0.16;
/** How far short of the collector's axis a fee lane stops: inside its wall, so the lane meets it whole. */
const COLLECTOR_IN = 0.1;
/** The phone's collector's least reach either side of its tee, so the tee's through sleeve always has collector
 *  to stand on above and below it. */
const COLLECTOR_HALF = 0.55;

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
  const lo = Math.min(...xs, x - COLLECTOR_HALF) - FITTING_R, hi = Math.max(...xs, x + COLLECTOR_HALF) + FITTING_R;
  const serves: PlantId[] = ["liq.community", "liq.metagraphs"];
  const pieces: PlantLayout["pieces"] = [
    { pipe: "burn.header", serves, run: [[lo, y, z], [x, y, z]], wide: true, capped: true },
    { pipe: "burn.header", serves, run: [[x, y, z], [hi, y, z]], wide: true, capped: true },
    { pipe: "burn.header", serves, run: [[x, y, z], [x, top, z]] },
  ];
  const tee: PlantLayout["tees"][number] = { pipe: "burn.header", at: [x, y, z], run: [1, 0, 0], branch: [0, 1, 0], wide: true };
  const lane = (lx: number): Vec3 => [lx, y - COLLECTOR_IN, z];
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
  const lane = (lx: number): Vec3 => [lx, y - COLLECTOR_IN, z];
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
  deck: MINT_CLASSES.map((c): PartId => `drop.${c}`),
  // EACH CONTAINER HAS ITS OWN STAKED TANK AND VALVE PAIR (user, 2026-12-04: "split it into three
  // staked tanks" — one shared Team tank lit Treasury with a stake that is Team Foundation's).
  // The Bridge is Team's, and holds liquid $DAG alone: no staked tank, no valve (`STAKING_TANKS`).
  team: [
    "liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge",
    "stk.treasury", "stk.stardust", "stk.foundation",
    "valve.treasury", "valve.stardust", "valve.foundation",
  ],
  // Exchanges holds liquid $DAG alone: no staked tank, no valve (`STAKING_TANKS`).
  exchanges: ["liq.exchanges"],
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
 *  out of the pick list and the table answers its id with nothing. LOCKED IS A HOLDER LIKE ANY OTHER
 *  (user, 2026-12-11: "hover card, and also holders card, treat it again like any other container" —
 *  from 2026-12-07 to then it was the vitals' alone, "No holder card for protocol"): its one tank picks,
 *  hovers and commits as a group's does, and its card is the Holders card. */
export const isPlantSubject = (id: PlantId): boolean => id !== "team";

/** THE HOLDER THE RAIL'S HOLDERS CARD STANDS ON, read off the committed pair: a container (Team's part)
 *  else a group or Locked — never the deck, whose card is its own slot and whose lines are read there. */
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

/** A bracket's parts; the deck gains one fee line per listed network, then the transfers' line.
 *  NO UNLISTED LINE (user, 2026-12-10: "Remove unlisted network fees from the fee pipes, its not
 *  active (only for views that have history its relevant, same reason we don't show it in geo or
 *  hyper)"): the unlisted chains are History's subject; the plant draws the live networks' lines. */
export function partsOf(bracket: BracketId, feeNets: readonly string[]): readonly PartId[] {
  if (bracket !== "deck") return PARTS_OF[bracket];
  return [...PARTS_OF.deck, ...feeNets.map((n): PartId => `fee.${n}`), "fee.transfers"];
}

/** THE NETWORK A FEE LINE IS (convention 9: a fee line is a network, so it also pairs on the network
 *  channel): a listed network's id, the DAG's for the transfers' line — the inverse of `feeLineOfNet`,
 *  so a hover runs both ways — and null for every other plant id. */
export function feeNetOf(id: PlantId): string | null {
  if (familyOf(id) !== "fee") return null;
  if (id === "fee.transfers") return "dag";
  return tailOf(id);
}

/** THE SUBJECT A PIPE PICKS AND EMPHASISES AS: a drop or a fee line is its own part, a valve's two
 *  runs are its valve, the mint and burn headers are the deck. */
export function pipeSubject(pipe: PipeId): PlantId {
  if (pipe === "mint.header" || pipe === "burn.header") return "deck";
  if (isCommunityLine(pipe)) return pipe.slice(0, -COMMUNITY_SUFFIX.length) as PlantId;
  const family = familyOf(pipe);
  if (family === "lock" || family === "payout") return `valve.${tailOf(pipe) as StakingTank}`;
  return pipe as PlantId;
}

/** THE FEE LINE A NETWORK BURNS ON — ONE RULE for the filter's lit line and a hovered network's
 *  preview: a listed network (in `feeNets`) its own line; the DAG the transfers' line (its transfer
 *  fees are the DAG's own burn); none for All, no network, or a network with no line (an unlisted
 *  chain: the plant lays none, so its filter lights nothing and dims nothing). A former id is resolved
 *  to its network by the caller's data layer before it reaches here (a filter is always a current id). */
export function feeLineOfNet(net: string | null, feeNets: readonly string[]): PipeId | null {
  if (net == null || net === "all") return null;
  if (net === "dag") return "fee.transfers";
  return feeNets.includes(net) ? `fee.${net}` : null;
}

/** IS THIS PIPE DIMMED UNDER A FILTER'S LINE: only a fee line other than the filter's own steps back;
 *  with no filter line (All, no network) nothing does, and a tank, mint pipe or valve never does. */
export function feeLineDimmed(pipe: string, filterLine: PipeId | null): boolean {
  return filterLine != null && familyOf(pipe) === "fee" && pipe !== filterLine;
}

const TEAM_LIQ = new Set<string>(TEAM_TANKS);
/** THE ID GRAMMAR: a plant id, a pipe or a ride is `family.tail` (`liq.treasury`, `fee.ded`,
 *  `drop.protocol`, `payout.bridge`). Its FAMILY is the part before the first dot ("liq", "stk",
 *  "valve", "drop", "fee", "lock", "payout"), "" for an id with none (a bracket). */
export function familyOf(id: string): string {
  const dot = id.indexOf(".");
  return dot < 0 ? "" : id.slice(0, dot);
}
/** Its TAIL: the part after the first dot (a tank, a mint class, a network), the id itself with none. */
export function tailOf(id: string): string {
  return id.slice(id.indexOf(".") + 1);
}

export function bracketOf(id: PartId): BracketId {
  const family = familyOf(id);
  if (family === "drop" || family === "fee") return "deck";
  const name = tailOf(id);
  // A container's liquid tank, its staked tank and its valve pair are all Team's.
  if (TEAM_LIQ.has(name)) return "team";
  return name as HolderGroup;
}

/** WHAT A TANK STANDS ON: the plant's tanks stand on a round DISH; a tank NO PIPE REACHES stands on a
 *  flat SLAB — Exchanges' (user, 2026-12-10: "exchanges are different (not linked to issues / removed);
 *  can we make this visually more distinct?" → "go for a flat slab base") and Locked's (2026-12-11, back
 *  in the scene with no pipe). Neither is reached by the deck — no drop lands on them, no fee leaves
 *  them (the note above `COL_X`) — so their vessels are of another kind at a glance, the glass and the
 *  level rule the same. */
export function tankBase(id: PlantId): "dish" | "slab" {
  // The stack's TANKS stand on a slab (the Bridge's, Exchanges', Locked — a holder that IS its tank); the
  // Exchanges bracket is in the stack too but is no tank, so it answers the dish like every other non-tank.
  return id === "locked" || (inStack(id) && !isBracketId(id)) ? "slab" : "dish";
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
 *  same card. Every other group is ONE container, so its tanks and its valve open the group's own card. A mint drop
 *  and a fee line stay parts of the deck. Null: the id's bracket is its card. */
export function cardPartOf(id: PlantId): PartId | null {
  if (isBracketId(id)) return null;
  const family = familyOf(id);
  if (family === "liq" || family === "stk" || family === "valve") {
    return bracketOf(id) === "team" ? `liq.${tailOf(id) as LiquidTank}` : null;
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
  const t = tailOf(id) as LiquidTank;
  return (STAKING_TANKS as readonly LiquidTank[]).includes(t) ? `stk.${t as StakingTank}` : null;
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
  const family = familyOf(pipe), name = tailOf(pipe);
  if (family === "lock" || family === "payout") return [`liq.${name as StakingTank}`, `stk.${name as StakingTank}`];
  if (family === "fee") return [pipe === "fee.transfers" || isCommunityLine(pipe) ? "liq.community" : "liq.metagraphs"];
  if (pipe === "drop.protocol") return ["liq.treasury"];
  if (pipe === "drop.stardust") return ["liq.stardust"];
  if (pipe === "drop.validators") return ["liq.community"];
  return STAKING_TANKS.map((t): PartId => `stk.${t}`);
}

/** THE TANK A BEAD'S RIDE ENDS IN, which lights as the bead enters it (user, 2026-12-06: "When a bead
 *  enters the container highlight/flash the container (same principle as when it hits the fees
 *  circle)"): a mint drop its recipient's liquid tank, a delegators' ride its staked tank, a stake its
 *  staked tank, an unstake its liquid tank. Null for a ride that ends in no tank — a fee line (it ends
 *  at Fees), a header, the delegators' drop itself (its beads ride on to the staked tanks). */
export function rideEnd(ride: RideId): PartId | null {
  const at = ride.indexOf(">");
  if (at >= 0) return ride.slice(at + 1) as PartId;
  const family = familyOf(ride), name = tailOf(ride) as StakingTank;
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
/** THE HEADER A BEAD ON THIS PIPE ALSO RUNS IN: a mint drop's bead leaves Issued along the mint header, a
 *  fee line's runs the collector into Removed, so a bead lightens both tubes on paper
 *  (`PLANT_LOOK.rideLightPaper`). Only where the layout's bead path for the pipe says so (`beadPaths`): on
 *  the tall plant the delegators' drop leaves Issued on its own, never along the header (review,
 *  2026-12-11). Null for a valve run, a header itself and a pipe whose beads ride it alone. */
export function rideHeader(pipe: PipeId, beadPaths: ReadonlyMap<PipeId, unknown>): PipeId | null {
  if (pipe === "mint.header" || pipe === "burn.header" || !beadPaths.has(pipe)) return null;
  const side = pipeSide(pipe);
  return side === "in" ? "mint.header" : side === "out" ? "burn.header" : null;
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
  // A fee line: its own runs and the fees' header it runs on into Removed (the collector, and on the
  // phone its tee and neck), never the other fee lines that share its tank.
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

/** WHETHER A PIECE OF PIPE STANDS — a header piece, a stub, a tee's sleeve, a filler, a last bend — from
 *  which tanks stand (`stands`, `tankOnStage` over the readings): a piece stands while a tank it `serves`
 *  does (user, 2026-12-04: "hide the stub when its tank is hidden"); a FILLER (`unless`) only while the
 *  fitting it replaces does not, so the header stays one pipe where a tank is off the stage; a FITTING
 *  (`needs`) only while the line runs on past it to a tank that stands, else the line's last tank takes a
 *  bend. */
export function stubStands(piece: { serves: readonly PlantId[]; unless?: readonly PlantId[]; needs?: readonly PlantId[] }, stands: (id: PlantId) => boolean): boolean {
  let on = false;
  for (const id of piece.serves) if (stands(id)) { on = true; break; }
  // A filler stands only while the fitting it replaces does not.
  if (on && piece.unless) for (const id of piece.unless) if (stands(id)) { on = false; break; }
  // A fitting stands only while the line runs on past it to a tank that stands.
  if (on && piece.needs) { on = false; for (const id of piece.needs) if (stands(id)) { on = true; break; } }
  return on;
}

/** THE STAKED TANK A VALVE SERVES: a valve pair's `stk.<tank>`, null for every other id. A valve
 *  pair is drawn only while its staked tank is on the stage (`tankOnStage`): with nothing staked
 *  there is no tank for it to lock into or pay out of. */
export function valveTankOf(id: PlantId): PlantId | null {
  if (familyOf(id) !== "valve") return null;
  return `stk.${tailOf(id) as StakingTank}`;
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

/** WHERE TWO RUNS MEET: two points within a millionth of a world unit are one place (a tee's centre
 *  and a pipe's end, a piece's run and a tee, each computed its own way). The one tolerance the plant
 *  matches points with; `samePoint` below is the exact twin for points built alike. */
export function nearPoint(a: Vec3, b: Vec3): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;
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
      if (!nearPoint(p, t.at)) continue;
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

export function layoutPlant(feeNets: readonly string[], arrangement: PlantArrangement = "wide"): PlantLayout {
  return assemblePlant(feeNets, arrangement === "tall" ? placeTall(feeNets) : placeWide(feeNets));
}

/** A mint drop off the header: where it leaves it (`at`), the rest of its way down to its tank
 *  (`down`), and whether it is the header's own END (2026-12-05: where the header carries on past a
 *  drop the junction is a tee; its last drop is the header turning, so that pipe starts on the header
 *  a lead before its turn and curves down, and the header stops where that bend begins). */
type MintDrop = { c: MintClass; at: Vec3; down: Vec3[]; end?: boolean };

/** THE DELEGATORS' CHANNEL ALONG THE STAKED ROW (user, 2026-12-03: the drop "goes down through the top
 *  layer into nowhere"): a pipe past every staked tank with a stub into each, in `rows` order away from
 *  where the drop meets it (`start`). A stub leaves the channel at `junction(t)` (a tee: the channel's
 *  `run`, the stub's `branch`) and ends in the tank at `end(t)`. `meet`: the drop meets the channel in a
 *  tee of its own, its branch this way (none where the channel is the drop's own pipe carrying on).
 *  `stubsFirst`: the stubs are listed before the channel's pieces, else row by row — the order the scene
 *  builds their tubes in, kept as each arrangement has it. */
type StakedChannel = {
  rows: readonly StakingTank[];
  start: Vec3;
  junction: (t: StakingTank) => Vec3;
  end: (t: StakingTank) => Vec3;
  run: Vec3;
  branch: Vec3;
  meet?: Vec3;
  stubsFirst: boolean;
};

/** WHERE ONE ARRANGEMENT STANDS THE PLANT (user, 2026-12-05: "re-use a lot of code so that only the
 *  positions essentially are separated"): every place and route `assemblePlant` needs, and the parts
 *  that are genuinely an arrangement's own — the wide plant's collector running on into Removed against
 *  the tall plant's with its tee and neck, Community's fee routes, the phone's channel down the staked
 *  column. The assembler is the one copy of how a placement becomes the layout. */
type Placement = {
  arrangement: PlantArrangement;
  /** A tank's base centre: every tank stands on the plant's one z. */
  tank: (t: LiquidTank, plane: "liquid" | "staked") => { x: number; y: number };
  /** LOCKED'S base centre, on the plant's one z: stacked under Exchanges' liquid tank (wide), the last
   *  row (tall) — user, 2026-12-11. */
  locked: { x: number; y: number };
  /** A group's frame round its tanks, and its anchor. */
  /** A group's anchor (on every arrangement), and its pick frame — null for a group with no tank to
   *  frame in this arrangement (its tanks pick). */
  group: (g: HolderGroup) => { at: Vec3; frame: { min: Vec3; max: Vec3 } | null };
  /** THE MINT HEADER, from Issued (`from`) along `run`, its drops leaving it along `branch`, in the
   *  order they are drawn. `headerFirst`: the header is listed before its drops (the scene builds the
   *  pipes in this order). `own`: the delegators' drop, where it is a pipe of its own rather than one of
   *  the header's drops. */
  mint: { from: Vec3; run: Vec3; branch: Vec3; drops: MintDrop[]; headerFirst: boolean; own?: Vec3[] };
  channel: StakedChannel;
  /** THE FEES: a network's line (the transfers' is `"transfers"`), from the Metagraphs tank or, via
   *  Community, from Community's side — the drawn pipe, and the way its bead rides on into Removed; the
   *  collector's pieces, its tee where it has one, and `neck`, the `burn.header` pipe. */
  fees: {
    line: (net: string, viaCommunity: boolean) => { pipe: Vec3[]; ride: Vec3[]; at?: Vec3 };
    pieces: PlantLayout["pieces"];
    tee?: PlantLayout["tees"][number];
    neck: Vec3[];
  };
  terminals: { in: Vec3; out: Vec3 };
  /** The deck's two frames and its anchor. */
  deck: { in: { min: Vec3; max: Vec3 }; out: { min: Vec3; max: Vec3 }; at: Vec3 };
  /** A container's staking pipe (liquid to staked) and its valve anchor. */
  valve: (t: StakingTank) => { run: Vec3[]; at: Vec3 };
  signs: PlantLayout["signs"];
  /** The tags' size, their figures' (`TAG`), and how far under the base's front edge they hang. */
  tag: { h: number; w: number; type: number; gap: number };
  lock: { size: number; gap: number };
};

/** A point `by` back along `run` from `p`. */
const back = (p: Vec3, run: Vec3, by: number): Vec3 => [p[0] - run[0] * by, p[1] - run[1] * by, p[2] - run[2] * by];
/** The SAME point, exactly: two places the layout built from the same arithmetic (a ride's end and a
 *  junction). Where a point is MET by a fitting or a piece computed another way, ask `nearPoint`. */
const samePoint = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** THE ONE ASSEMBLER: the plant's tanks, frames, pipes, rides, fittings, pieces, tags, locks and labels,
 *  from where an arrangement stands them. */
function assemblePlant(feeNets: readonly string[], P: Placement): PlantLayout {
  const { w, h, d } = TANK_SIZE;
  const all = Object.keys(LIQ_X) as LiquidTank[];
  const tanks: TankSlot[] = [];
  const anchors = new Map<PlantId, Vec3>();
  const pipes = new Map<PipeId, Vec3[]>();
  const beadPaths = new Map<PipeId, Vec3[]>();
  const tees: PlantLayout["tees"] = [];
  const pieces: PlantLayout["pieces"] = [];
  const stubs: PlantLayout["stubs"] = [];

  // Every liquid tank, then one staked tank for each tank that stakes (`STAKING_TANKS`: Team's three
  // containers in the flow each have their own; the Bridge and Exchanges none).
  for (const t of all) {
    const { x, y } = P.tank(t, "liquid");
    tanks.push({ id: `liq.${t}`, x, y, z: PLANT_Z, w, h, d, plane: "liquid" });
    anchors.set(`liq.${t}`, [x, y + h, PLANT_Z]);
  }
  for (const t of STAKING_TANKS) {
    const { x, y } = P.tank(t, "staked");
    tanks.push({ id: `stk.${t}`, x, y, z: PLANT_Z, w, h, d, plane: "staked" });
    anchors.set(`stk.${t}`, [x, y + h, PLANT_Z]);
  }
  // LOCKED IS ONE TANK NO PIPE REACHES (user, 2026-12-11: "Add locked container again, on the right next
  // to exchanges (no pipes)" — it left the scene on 2026-12-06, when as a tank on a shelf it read as a
  // disconnected holder; stacked under Exchanges the same evening, the stack's bottom): the protocol's locked set
  // takes no mint, pays no fee and sends nothing, so it stands outside the flow with no pipe, no valve
  // and no staked tank, frozen like a stake (it cannot move) and on a slab like Exchanges' (`tankBase`:
  // no pipe reaches either; neither stakes). A holder like any other
  // (user, same day: "treat it again like any other container"): its tank picks, hovers and commits
  // (`isPlantSubject`), its card the Holders card, its row the explorer's.
  tanks.push({ id: "locked", x: P.locked.x, y: P.locked.y, z: PLANT_Z, w, h, d, plane: "locked" });
  anchors.set("locked", [P.locked.x, P.locked.y + h, PLANT_Z]);
  const brackets: BracketFrame[] = [];
  for (const g of GROUPS) {
    const { at, frame } = P.group(g);
    if (frame) brackets.push({ id: g, min: frame.min, max: frame.max });
    anchors.set(g, at);
  }

  // THE MINT: the header, its drops (a tee where the header carries on past one), and the header DRAWN
  // IN PIECES (user, 2026-12-05: under Treasury "the top tube extends too long"), cut at every drop: a
  // piece serves the tanks of every drop at its far end and beyond.
  const { mint } = P;
  const headEnd = back(mint.drops.find((q) => q.end)!.at, mint.run, 2 * PIPE_BEND);
  const header: Vec3[] = [mint.from, headEnd];
  if (mint.headerFirst) pipes.set("mint.header", header);
  for (const q of mint.drops) {
    pipes.set(`drop.${q.c}`, q.end ? [headEnd, q.at, ...q.down] : [q.at, ...q.down]);
    beadPaths.set(`drop.${q.c}`, [mint.from, q.at, ...q.down]);
    if (!q.end) tees.push({ pipe: `drop.${q.c}`, at: q.at, run: mint.run, branch: mint.branch });
  }
  if (!mint.headerFirst) pipes.set("mint.header", header);
  if (mint.own) pipes.set("drop.delegators", mint.own);
  const along = (p: Vec3) => (p[0] - mint.from[0]) * mint.run[0] + (p[1] - mint.from[1]) * mint.run[1] + (p[2] - mint.from[2]) * mint.run[2];
  const cuts = mint.drops.map((q) => ({ c: q.c, at: q.end ? headEnd : q.at })).sort((a, b) => along(a.at) - along(b.at));
  let from = mint.from;
  cuts.forEach(({ at }, i) => {
    const serves = [...new Set(cuts.slice(i).flatMap(({ c }) => pipeTanks(`drop.${c}`)))];
    pieces.push({ pipe: "mint.header", serves, run: [from, at] });
    from = at;
  });
  for (const c of MINT_CLASSES) anchors.set(`drop.${c}`, pipes.get(`drop.${c}`)!.at(-1)!);

  // THE DELEGATORS' CHANNEL. The reward is the staked tanks', so a bead PARTS where the tube does (user,
  // 2026-12-05): one ride per staked tank, the drop's own way and on along the channel into that tank
  // (`branches`; a bead is an event, and how the amount splits is the cards'). A piece of the channel
  // serves every tank at its far end and beyond, a stub its own tank.
  const ch = P.channel;
  const ride = beadPaths.get("drop.delegators") ?? pipes.get("drop.delegators")!;
  const branches: PlantLayout["branches"] = new Map();
  branches.set("drop.delegators", ch.rows.map((t) => ({
    ride: `drop.delegators>stk.${t}` as RideId, to: `stk.${t}` as PartId,
    path: [...ride, ...(samePoint(ride.at(-1)!, ch.junction(t)) ? [] : [ch.junction(t)]), ch.end(t)],
  })));
  const segment = (i: number) => {
    const a = i === 0 ? ch.start : ch.junction(ch.rows[i - 1]), b = ch.junction(ch.rows[i]);
    if (!samePoint(a, b)) stubs.push({ pipe: "drop.delegators", serves: ch.rows.slice(i).map((x): PlantId => `stk.${x}`), run: [a, b] });
  };
  ch.rows.forEach((t, i) => {
    stubs.push({ pipe: "drop.delegators", serves: [`stk.${t}`], run: [ch.junction(t), ch.end(t)] });
    tees.push({ pipe: "drop.delegators", at: ch.junction(t), run: ch.run, branch: ch.branch, serves: [`stk.${t}`] });
    if (!ch.stubsFirst) segment(i);
  });
  if (ch.meet) tees.push({ pipe: "drop.delegators", at: ch.start, run: ch.run, branch: ch.meet });
  if (ch.stubsFirst) ch.rows.forEach((_, i) => segment(i));

  // THE FEES. EVERY LINE LEAVES ITS TANK FROM ITS OWN PORT (user, 2026-12-05: "the fee pipes be separate
  // from the tank, and only converge into the output/fees"): the networks' lines, the unlisted networks'
  // with them (user, 2026-12-04: "place unlisted network fees onto the metagraphs container"), from the
  // Metagraphs tank; a listed network's Community variant beside it; the transfers' line from Community.
  const { fees } = P;
  pieces.push(...fees.pieces);
  if (fees.tee) tees.push(fees.tee);
  const line = (id: PipeId, l: { pipe: Vec3[]; ride: Vec3[] }) => {
    pipes.set(id, l.pipe);
    beadPaths.set(id, l.ride);
  };
  for (const net of feeNets) {
    const own = fees.line(net, false);
    line(`fee.${net}`, own);
    anchors.set(`fee.${net}`, own.at ?? own.pipe[0]);
    line(communityLine(`fee.${net}`), fees.line(net, true));
  }
  const transfers = fees.line("transfers", true);
  line("fee.transfers", transfers);
  anchors.set("fee.transfers", transfers.at ?? transfers.pipe[0]);
  pipes.set("burn.header", fees.neck);

  const terminals: Terminal[] = [{ id: "io.in", at: P.terminals.in }, { id: "io.out", at: P.terminals.out }];
  brackets.push({ id: "deck", side: "in", ...P.deck.in }, { id: "deck", side: "out", ...P.deck.out });
  anchors.set("deck", P.deck.at);

  // ONE STAKING PIPE PER CONTAINER (user, 2026-12-06: "use one pipe (it can just flow in two directions
  // if needed)"): an unstake rides it back (`reverse`).
  const reverse: PlantLayout["reverse"] = new Map();
  for (const t of STAKING_TANKS) {
    const v = P.valve(t);
    pipes.set(`lock.${t}`, v.run);
    reverse.set(`payout.${t}`, `lock.${t}`);
    anchors.set(`valve.${t}`, v.at);
  }

  const { tag, lock } = P;
  return {
    arrangement: P.arrangement, signs: P.signs, reverse,
    tags: new Map(tanks.map((t): [PlantId, Vec3] => { const at = baseFront(t); return [t.id, [at[0], at[1] - tag.gap, at[2]]]; })),
    tagH: tag.h, tagW: tag.w, tagType: tag.type,
    locks: locksOf(tanks, lock.size, lock.gap), lockSize: lock.size,
    tanks, brackets, pipes, beadPaths, branches, tees, stubs, pieces, terminals, anchors,
  };
}

/** A WIDE TANK'S DRAW TUBE (`DRAW`), the tank's centre at `cx` on the liquid row: `way`, its bead's way
 *  from the tube's foot straight up beside the tank's right wall and out over the rim to the run (`x`,
 *  `y`: where the tube meets the run); `pieces(lo, lines)`, the same way drawn as the collector's pieces
 *  — the tube, its elbow, and the run a fitting wide on left to `lo`, capped there — lit with the
 *  Metagraphs tank and the fee `lines` that ride it. */
function drawTube(cx: number) {
  const x = cx + DRAW.dx, y = LIQ_Y + TANK_SIZE.h + DRAW.over, e = ELBOW_REACH, Z = PLANT_Z;
  const way: Vec3[] = [[x, LIQ_Y + DRAW.foot, Z], [x, y, Z]];
  const pieces = (lo: number, lines: PipeId[]): PlantLayout["pieces"] => {
    const serves: PlantId[] = ["liq.metagraphs"];
    return [
      { pipe: "burn.header", serves, lines, run: [way[0], [x, y - e, Z]], flush: true },
      { pipe: "burn.header", serves, lines, run: [[x, y - e, Z], [x, y, Z], [x - e, y, Z]], bend: true },
      { pipe: "burn.header", serves, lines, run: [[x - e, y, Z], [lo, y, Z]], wide: true, capped: true, elbowed: true },
    ];
  };
  return { x, y, way, pieces };
}

/** THE WIDE ARRANGEMENT: three levels stacked straight up on one z — the flow deck on top, the liquid
 *  tanks under it, each staked tank directly beneath its liquid tank. */
function placeWide(feeNets: readonly string[]): Placement {
  const { w, h, d } = TANK_SIZE, r = IO_PORT.r;
  const liqTop = (t: LiquidTank): Vec3 => [LIQ_X[t], LIQ_Y + h, PLANT_Z];
  // ISSUED AND REMOVED STAND ON ONE LINE, AND THE FLOW RUNS ACROSS (user, 2026-12-07: "I still prefer
  // the horizontal issued -> removed flow where the pipes exit/enter horizontally"): the mint header and
  // the fees' collector run on one line `COLLECT_UP` over `DECK_Y`; the header leaves Issued's right
  // side and the collector enters Removed's left side, each port touching its pipe's end.
  const ioY = DECK_Y + COLLECT_UP;
  const xIn = DROP_X.delegators - ACROSS_IN;
  const onHeader = (x: number): Vec3 => [x, ioY, DECK_Z];
  // COMMUNITY'S IN AND OUT STAND APART (user, 2026-12-04: its output "should not start from same
  // place as input"): the validators' drop lands on the LEFT of the tank's top, its fee lines leave
  // by its draw tube on the RIGHT.
  const comTop = liqTop("community");
  const comIn: Vec3 = [comTop[0] - w * PORT_SIDE, comTop[1], comTop[2]];
  // The delegators' channel is the STAKED ROW'S HEADER, just behind the plant's plane (clear of the
  // valve runs), meeting the drop at its left end: the staking pipe goes down first (2026-12-05).
  const dx = DROP_X.delegators, hz = DECK_Z + STAKED_HEADER_DZ;
  // Each stub stands left of its column's middle, clear of the staking pipe (`STAKED_STUB_DX`).
  const stubX = (t: StakingTank) => LIQ_X[t] - STAKED_STUB_DX;

  // The deck's outflow. Every line is DRAWN from its tank's bottom (`DRAW`, 2026-12-11) and RISES
  // STRAIGHT into the collector (`feeCollectorAcross`, 2026-12-07): the networks' from the Metagraphs
  // tank's run, the transfers' from Community's, a payer-less network's variant right of it on that run.
  const fromMet = feeNets;
  const met = liqTop("metagraphs"), metDraw = drawTube(LIQ_X.metagraphs), comDraw = drawTube(LIQ_X.community);
  const n = fromMet.length;
  // The networks' risers stand on the Metagraphs run, the first `DRAW.clear` past the draw tube's elbow
  // and each next one left of it, as far as the tank's left edge allows (never closer than `FEE_MIN`).
  const metFirst = metDraw.x - ELBOW_REACH - DRAW.clear;
  const pitch = n > 1 ? Math.max(FEE_MIN, Math.min(FEE_DY, (metFirst - (met[0] - w / 2)) / (n - 1))) : 0;
  const metPort = (net: string): Vec3 => [metFirst - pitch * fromMet.indexOf(net), metDraw.y, PLANT_Z];
  // Community's ports stand on its run: the transfers' at `COM_RISER`, a payer-less network's right of
  // it in Metagraphs' own order.
  const comX = LIQ_X.community + COM_RISER;
  const comPort = (net: string): Vec3 => {
    if (net === "transfers") return [comX, comDraw.y, PLANT_Z];
    const k = n > 1 ? 1 - (2 * fromMet.indexOf(net)) / (n - 1) : 0;
    return [comX + FEE_COM_OFF + FEE_COM_SPREAD * k, comDraw.y, PLANT_Z];
  };
  const comXs = ["transfers", ...feeNets].map((net) => comPort(net)[0]), metXs = fromMet.map((net) => metPort(net)[0]);
  // With no fee network at all (a test's plant; the app always lays the catalog's) the collector
  // starts over the Metagraphs tank, so the deck's out box stays finite.
  const xOut = Math.max(met[0], ...metXs) + ACROSS_OUT;
  const mf = feeCollectorAcross([...comXs, ...metXs], ioY, xOut, DECK_Z);

  // The signs: each column's name under its staked tags, on its tanks. Team's columns are its
  // CONTAINERS, each named (user, 2026-12-07: "mention the separate container names (like on phone)");
  // every other group is one column under its own name. The rows carry no word: the staked tags wear
  // the lock (user, 2026-12-08).
  const front = PLANT_Z + (w / 2) * TANK_BASE.over;
  const signY = STK_Y - TANK_BASE.h - TAG.gap - TAG.h - SIGN_PLACE.drop;
  const signs: PlantLayout["signs"] = [];
  // A STACKED TANK'S SIGN STANDS UNDER ITS OWN TAG, between it and the tank below (the Bridge's over
  // Exchanges, Exchanges' over Locked, Locked's at the signs' row): under the staked row it would name
  // Locked's tank.
  const stackSignY = (row: StackTank) => signY + (stackY(row) - STK_Y);
  // A column whose staked tank is off the stage takes its sign up under the staked row's header.
  const bareOf = (t: LiquidTank): SignBare | undefined =>
    (STAKING_TANKS as readonly LiquidTank[]).includes(t) ? { tank: `stk.${t as StakingTank}`, at: [LIQ_X[t], STAKED_HEADER_Y - SIGN_PLACE.bare, front] } : undefined;
  for (const g of GROUPS) {
    const cols = cardPartsOf(g, feeNets);
    if (cols.length) for (const c of cols) {
      const t = tailOf(c) as LiquidTank;
      signs.push(t === "bridge" ? { name: c, at: [LIQ_X[t], stackSignY("bridge"), front], align: "center" } : { name: c, at: [LIQ_X[t], signY, front], align: "center", bare: bareOf(t) });
    }
    else if (g === "exchanges") signs.push({ name: g, at: [LIQ_X.exchanges, stackSignY("exchanges"), front], align: "center" });
    else signs.push({ name: g, at: [LIQ_X[g as LiquidTank], signY, front], align: "center", bare: bareOf(g as LiquidTank) });
  }
  signs.push({ name: "locked", at: [LIQ_X.exchanges, stackSignY("locked"), front], align: "center" });

  return {
    arrangement: "wide",
    // The Bridge stands at the stack's top (`stackY`), over Exchanges; every other liquid tank on its row.
    tank: (t, plane) => ({ x: LIQ_X[t], y: t === "bridge" ? stackY("bridge") : plane === "liquid" ? LIQ_Y : STK_Y }),
    // Locked: the staked row's place under Exchanges (the stack).
    locked: { x: LIQ_X.exchanges, y: stackY("locked") },
    // Each holder column's frame spans both of its levels — Exchanges' its liquid level alone: it has no
    // staked tank, and Locked stands in that place (a slab under Locked's base would pick Exchanges).
    // Team's frame spans its three columns in the flow; the Bridge stands in the stack (its own tank picks).
    group: (g) => {
      const xs = g === "team" ? [LIQ_X.treasury, LIQ_X.foundation] : [COL_X[g], COL_X[g]];
      const floor = g === "exchanges" ? LIQ_Y : STK_Y;
      return {
        at: [(xs[0] + xs[1]) / 2, floor, PLANT_Z],
        frame: {
          min: [xs[0] - w / 2 - 0.5, floor - 0.5, PLANT_Z - d / 2 - 0.5],
          max: [xs[1] + w / 2 + 0.5, LIQ_Y + h + 0.5, PLANT_Z + d / 2 + 0.5],
        },
      };
    },
    // THE HEADER RUNS RIGHT TO ITS LAST DROP, AND EVERY DROP GOES STRAIGHT DOWN (user, 2026-12-04: "why
    // does mint to validators not just go right and then down"): the validators' drop is the header's
    // end over Community; the delegators' drop is its first, down to the staked row's header.
    mint: {
      from: onHeader(xIn), run: [1, 0, 0], branch: [0, -1, 0], headerFirst: true,
      drops: [
        { c: "protocol", at: onHeader(DROP_X.protocol), down: [liqTop("treasury")] },
        { c: "stardust", at: onHeader(DROP_X.stardust), down: [liqTop("stardust")] },
        { c: "validators", at: onHeader(comIn[0]), down: [comIn], end: true },
        { c: "delegators", at: onHeader(dx), down: [[dx, STAKED_HEADER_Y, DECK_Z], [dx, STAKED_HEADER_Y, hz]] },
      ],
    },
    channel: {
      rows: [...STAKING_TANKS].sort((a, b) => LIQ_X[a] - LIQ_X[b]),
      start: [dx, STAKED_HEADER_Y, hz],
      junction: (t) => [stubX(t), STAKED_HEADER_Y, hz],
      end: (t) => [stubX(t), STK_Y + h, hz],
      run: [1, 0, 0], branch: [0, -1, 0], meet: [0, 0, Math.sign(DECK_Z - hz) || 1], stubsFirst: true,
    },
    fees: {
      // A bead rides up its tank's draw tube, along the run to its riser and up it into the collector.
      // The transfers' line DRAWS its own way — its draw tube and run are its pipe; every other line's
      // pipe is its riser, standing on the run (the Metagraphs run is pieces, below; a payer-less
      // variant's riser stands on the transfers' run).
      line: (net, viaCommunity) => {
        const from = viaCommunity ? comPort(net) : metPort(net);
        const draw = viaCommunity ? comDraw.way : metDraw.way;
        const riser: Vec3[] = from[0] === mf.lo ? mf.first(from[0]) : [mf.lane(from[0])];
        return {
          pipe: net === "transfers" ? [...draw, [...from], ...riser] : [[...from], ...riser],
          ride: [...draw, [...from], ...mf.tail(from[0])],
          at: from,
        };
      },
      // The `burn.header` pipe is the collector, on into Removed (its piece), and the Metagraphs tank's
      // draw tube and run, which every network's line rides.
      pieces: [...mf.pieces, ...(n > 0 ? metDraw.pieces(Math.min(...metXs) - FITTING_R, fromMet.map((net): PipeId => `fee.${net}`)) : [])],
      neck: mf.neck,
    },
    terminals: { in: [xIn - r, ioY, DECK_Z], out: [xOut + r, ioY, DECK_Z] },
    deck: {
      in: { min: [xIn - r * 2 - 0.5, DECK_Y - 1, DECK_Z - 1.5], max: [LIQ_X.community - w * PORT_SIDE + 0.5, ioY + r, DECK_Z + 1.5] },
      out: { min: [LIQ_X.community, LIQ_Y + h, DECK_Z - 1.5], max: [xOut + r * 2 + 0.5, ioY + r, DECK_Z + 1.5] },
      at: [(xIn + xOut) / 2, ioY, DECK_Z],
    },
    // ONE tube, straight down the column's middle (user, 2026-12-06: "center the in/out staking pipes").
    valve: (t) => ({ run: [[LIQ_X[t], LIQ_Y, PLANT_Z], [LIQ_X[t], STK_Y + h, PLANT_Z]], at: [LIQ_X[t], (STK_Y + h + LIQ_Y) / 2, PLANT_Z] }),
    signs,
    tag: { h: TAG.h, w: 1, type: 1, gap: TAG.gap },
    lock: { size: LOCK_MARK.size, gap: LOCK_MARK.gap },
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
  portUp: 1.7, label: 0.5, stackDX: 6, drop: 1.25, stackGap: 2,
} as const;
/** The flow's rows, top to bottom. THE STACK IS ONE ROW UNDER THEM (user, 2026-12-11: "On phone, put the
 *  bridge, exchange and locked containers next to eachother"): the Bridge, Exchanges and Locked side by
 *  side on the floor, `stackDX` apart about the columns' middle, each named under its tag. */
const TALL_ROWS: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "community", "metagraphs"];
const stackX = (t: StackTank): number => TALL.off + (STACK.indexOf(t) - 1) * TALL.stackDX;
/** A liquid tank's sign, the wide plant's name for it: a Team container by its own id, every other tank by
 *  its group's. */
const signName = (t: LiquidTank): PlantSign["name"] => {
  const g = bracketOf(`liq.${t}`);
  return g === "team" ? `liq.${t}` : (g as HolderGroup);
};

/** THE TALL ARRANGEMENT (user, 2026-12-05, option B): one row per container, its liquid tank left and
 *  its staked tank right, joined by its staking pipe. Issued stands top left and Removed top right, on
 *  one line. The mint header runs DOWN outside the liquid column and each drop turns in to its tank's
 *  side; the delegators' drop leaves the terminal sideways and runs down the channel, just left of the
 *  staked column, with a stub into each staked tank. "metagraph are not staking so you can use a
 *  straight horizontal line": every network's fee line leaves the Metagraphs tank's side and runs
 *  straight across its row, through the staked place Metagraphs never fill, to one collector that
 *  rises outside the staked column to Removed. Community's lines (the transfers', a payer-less
 *  network's) leave low on its side and come down the channel onto their own lane. */
function placeTall(feeNets: readonly string[]): Placement {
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
  const front = Z + (w / 2) * TANK_BASE.over;
  const lanes = feeNets.length + 1, com = lanes - 1;
  const riseX = (rank: number) => sr + TALL.rise0 + TALL.riseDX * (lanes - 1 - rank) + (rank < com ? 2 * TEE_CLEAR - TALL.riseDX : 0);
  const riseMax = riseX(0);
  const Rx = (riseX(com) + riseX(com - 1)) / 2;
  // Row bases, from the floor up: the stack's row stands on it, then the flow's rows a pitch apart, a
  // gap more where the group changes, and `stackGap` over the stack, so the flow's frame clears its rims.
  const base = {} as Record<LiquidTank | "locked", number>;
  for (const t of STACK) base[t] = 0;
  let y = 0, below: BracketId | null = null;
  for (const t of [...TALL_ROWS].reverse()) {
    const g: BracketId = bracketOf(`liq.${t}`);
    y += TALL.pitch + (below == null ? TALL.stackGap : g !== below ? TALL.gap : 0);
    base[t] = y;
    below = g;
  }

  // Issued: top left, over the liquid column's header.
  const portY = base.treasury + h + TALL.portUp;
  const inY = (t: LiquidTank) => base[t] + h * SIDE_PORT.mid;
  const drop = (c: MintClass, t: LiquidTank, end?: true): MintDrop =>
    ({ c, at: [Lx, inY(t), Z], down: [[xl, inY(t), Z]], ...(end ? { end } : {}) });
  // The delegators' drop: out of the terminal's side, over the liquid column, and down the channel
  // just left of the staked column, BEHIND the plant's plane (clear of the valve runs it passes), with
  // a stub into each staked tank's side. The right-hand side is the fees' (below).
  const stubY = (t: LiquidTank) => base[t] + h * SIDE_PORT.high;
  const stubEnd = CR - Math.sqrt((w / 2) ** 2 - STAKED_HEADER_DZ ** 2); // the round wall, at the header's depth
  // Measured to the tank's SIDE as seen (`sl`), as a mint drop is to the liquid tank's: the stub runs
  // on behind it into the round wall, but what reads is the length from the channel to the tank.
  const hx = sl - TALL.stub, hz = Z + STAKED_HEADER_DZ;

  // Removed: top right, level with Issued. The lanes stack about the Metagraphs row's middle; each
  // network's runs straight from the Metagraphs tank's side across the row — Metagraphs do not stake,
  // so their staked place is the lines' (user, 2026-12-05: "don't reserve room for future unexpected
  // scenario") — then up its own riser outside the staked column into the collector. Nested so none
  // crosses another.
  const fromMet = feeNets;
  // Community's ports: each network's variant, and the transfers' (the last and lowest).
  const n = fromMet.length + 1;
  const feeY = base.metagraphs + h / 2;
  // An odd stack steps up half a lane, so no lane runs along the Metagraphs valve's own line (the row's
  // middle, `SIDE_PORT.mid`): a lane there would take the valve's lay (`pipeLay.layAt`) and grow in the
  // Issued phase. The catalog's 11 networks and the transfers make an even stack, which straddles it.
  const laneY = (rank: number) => feeY + FEE_DY * (rank - (lanes - 1) / 2 + (lanes % 2) / 2);
  // Community's lines nest: the one that comes down furthest right leaves highest and takes the
  // highest lane, so none of them crosses another. The transfers' line is the outermost.
  const downX = (i: number) => xr + TALL.feeX0 + TALL.feeDX * i;
  // The risers run straight up into the collector (`feeCollector`), `NECK_UP` under Removed.
  const mf = feeCollector(Array.from({ length: lanes }, (_, k) => riseX(k)), Rx, portY - r - NECK_UP, portY - r, Z);
  // `ride`: the bead's way, on along the collector and up the neck; else the drawn pipe, to the collector.
  const up = (rank: number, ride = false): Vec3[] => [[riseX(rank), laneY(rank), Z], ...(ride ? mf.tail(riseX(rank)) : [mf.lane(riseX(rank))])];
  const comStep = Math.min(TALL.feeStep, (h * SIDE_PORT.low - TALL.feeFloor) / Math.max(1, n - 1));
  const fromCom = (i: number, rank: number, ride = false): Vec3[] => {
    const py = base.community + h * SIDE_PORT.low - comStep * (n - 1 - i);
    return [[xr, py, Z], [downX(i), py, Z], [downX(i), laneY(rank), Z], ...up(rank, ride)];
  };

  return {
    arrangement: "tall",
    tank: (t, plane) => ({ x: inStack(`liq.${t}`) ? stackX(t as StackTank) : plane === "liquid" ? CL : CR, y: base[t] }),
    locked: { x: stackX("locked"), y: base.locked },
    // A group's frame spans its rows; Metagraphs' stops at its liquid tank, where the fee lines start.
    // Team's spans its three rows in the flow; the Bridge stands in the stack's row (its own tank picks).
    group: (g) => {
      const rows = TALL_ROWS.filter((t) => bracketOf(`liq.${t}`) === g);
      // A group with no row in the flow (Exchanges) has nothing to frame: its anchor is its tank's base
      // and it gets no bracket — the tank picks (review 2026-12-11: an empty filter made a NaN box).
      if (rows.length === 0) return { at: [stackX(g as StackTank), base[g as StackTank], Z], frame: null };
      const lo = base[rows[rows.length - 1]], at: Vec3 = [TALL.off, lo, Z];
      const hi = base[rows[0]] + h;
      return { at, frame: { min: [xl - 0.5, lo - 0.5, Z - d / 2 - 0.5], max: [(g === "metagraphs" ? xr : sr) + 0.5, hi + 0.5, Z + d / 2 + 0.5] } };
    },
    mint: {
      from: [Lx, portY - r, Z], run: [0, -1, 0], branch: [1, 0, 0], headerFirst: false,
      drops: [drop("protocol", "treasury"), drop("stardust", "stardust"), drop("validators", "community", true)],
      own: [[Lx + r, portY, Z], [hx, portY, Z], [hx, portY, hz], [hx, stubY(TALL_ROWS[0]), hz]],
    },
    // The channel is the delegators' drop carrying on down: it meets the first stub on its own way.
    channel: {
      rows: TALL_ROWS.filter((t): t is StakingTank => (STAKING_TANKS as readonly LiquidTank[]).includes(t)),
      start: [hx, stubY(TALL_ROWS[0]), hz],
      junction: (t) => [hx, stubY(t), hz],
      end: (t) => [stubEnd, stubY(t), hz],
      run: [0, -1, 0], branch: [1, 0, 0], stubsFirst: false,
    },
    fees: {
      line: (net, viaCommunity) => {
        if (net === "transfers") return { pipe: fromCom(n - 1, com), ride: fromCom(n - 1, com, true) };
        const rank = fromMet.indexOf(net);
        if (viaCommunity) return { pipe: fromCom(rank, rank), ride: fromCom(rank, rank, true) };
        const start: Vec3 = [xr, laneY(rank), Z];
        return { pipe: [start, ...up(rank)], ride: [start, ...up(rank, true)] };
      },
      pieces: mf.pieces, tee: mf.tee, neck: mf.neck,
    },
    terminals: { in: [Lx, portY, Z], out: [Rx, portY, Z] },
    deck: {
      in: { min: [Lx - r, inY("community") - 0.5, Z - 1.5], max: [xl - 0.6, portY + r, Z + 1.5] },
      out: { min: [xr + 0.6, base.metagraphs, Z - 1.5], max: [riseMax + 0.5, portY + r, Z + 1.5] },
      at: [TALL.off, portY, Z],
    },
    // ONE level tube from the liquid tank's side to the staked tank's.
    valve: (t) => {
      const ly = base[t] + h * SIDE_PORT.mid;
      return { run: [[xr, ly, Z], [sl, ly, Z]], at: [TALL.off, ly, Z] };
    },
    // NO COLUMN HEADS (user, 2026-12-08: "can you place the liquid/staked text elsewhere so we can zoom
    // in the starting position a bit more? The staked icon is very small" → the lock on the staked
    // tags): the circles came down onto the tanks (`portUp`). THE NAMES ARE IN THE SCENE (user,
    // 2026-12-11: "Put the container labels in the 3d scene"; DOM over the canvas until then): a flow
    // row's name beside its liquid tank, set against `TALL.label` left of the mint's drops, a stack
    // tank's centred under its tag — the wide plant's place for it.
    signs: [
      ...TALL_ROWS.map((t): PlantSign => ({ name: signName(t), at: [Lx - TALL.label, base[t] + h / 2, front], align: "right" })),
      ...STACK.map((t): PlantSign => ({
        name: t === "locked" ? "locked" : signName(t), align: "center",
        at: [stackX(t), base[t] - TANK_BASE.h - TAG.gapTall - TAG.hTall - TALL.drop, front],
      })),
    ],
    // Every tank's tag, its figures a size up and hung clear of the base (`TAG`'s tall values); the rows
    // stand far enough apart for it (`TALL.pitch`). Beside the tank only its name stands.
    tag: { h: TAG.hTall, w: TAG.wTall, type: TAG.typeTall, gap: TAG.gapTall },
    lock: { size: LOCK_MARK.sizeTall, gap: LOCK_MARK.gapTall },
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
