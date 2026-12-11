// THE SUPPLY PLANT'S EMPHASIS, RESOLVED (final review B3: moved out of `scene/views/SupplyView.ts`, which
// resolved it and drew it in one method). The subject — the hovered part, else the committed one — keeps its
// presence and takes the focus; the tanks and pipes it reaches light with it (`plantLayout.pipeLit`,
// `tankOfSubject`, `litTerminals`); everything else steps back by the focus row's `back`. Under a committed
// FILTER only the other fee lines step back, by the row's `dim` (`feeLineDimmed`). Boxing the Supply card
// with nothing committed (`allTanks`) lights every tank and steps every pipe and circle back.
//
// The view hands its drawn units in as plain records and this writes each one's TARGETS (`presenceT`,
// `focusT`, a pipe's `filterMul`, a piece's `lit` and `via`); the view eases toward them per frame
// (`easeUnit`) and writes its materials. Event-time: a change of subject, side, filter or shown set.
import { FOCUS_ROWS } from "./dimModel";
import {
  bracketOf, familyOf, feeLineDimmed, isBracketId, isHolderSide, litTerminals, nearPoint, pipeLit, tankOfSubject,
  type BracketId, type PartId, type PipeId, type PlantId, type PlantSide, type Vec3,
} from "./plantLayout";

/** One drawn unit the emphasis reaches — a tank, a bracket's pick slab, a pipe or a port: the subject it IS
 *  (a tank's id, a frame's bracket, a pipe's subject, the deck for a port), the bracket it stands in (itself
 *  for a frame), its eased presence (1 full, `back` stepped back) and focus (0..1, the boost's weight), and
 *  their targets. */
export interface PlantUnit {
  id: PlantId;
  bracket: BracketId;
  presence: number; presenceT: number;
  focus: number; focusT: number;
}
/** A pipe: the pipe it draws, whether it is a fee line, and what survives of it off the filter's line. */
export interface EmphasisPipe extends PlantUnit {
  pipe: PipeId;
  fee: boolean;
  filterMul: number;
}
/** A circle: Removed (`out`) or Issued. */
export interface EmphasisPort extends PlantUnit {
  out: boolean;
}
/** A PIECE OF PIPE LIT ON ITS OWN RULE: a header piece or stub with the tanks it `serves` (and, for a
 *  through sleeve, every tank the header serves beyond it, `litBy`), a fitting, a filler. `via` is the
 *  pipe whose look it wears while lit — its own (`of`), or the subject line that lights it through it. A
 *  TEE that serves no tank (`at`, its point) lights with its own pipe or with any lit piece whose `run`
 *  meets it (`meets`, found once), so a lit line has no dark joint (user, 2026-12-06: "t-junctions part of
 *  the highlighted pipes should highlight too"). */
export interface EmphasisPiece {
  of: PipeId;
  serves: readonly PlantId[];
  /** The fee lines whose beads ride it (a draw tube's): under a fee line it lights for these alone. */
  lines?: readonly PipeId[];
  litBy?: readonly PlantId[];
  at?: Vec3;
  run?: readonly Vec3[];
  meets?: EmphasisPiece[];
  lit: boolean;
  via?: PipeId;
}

export type EmphasisInput<T extends PlantUnit, P extends EmphasisPipe> = {
  /** The hovered part, else the committed one; null for none. */
  subject: PlantId | null;
  /** The side the subject was taken on (`PlantSide`); a deck side means something on the deck alone, a
   *  holder's side on any other subject. */
  side: PlantSide | null;
  /** The Supply card is boxed: with no subject, every tank lit and every pipe and circle stepped back. */
  allTanks: boolean;
  /** The share of the focus row's step back this ground takes (1 on dark, `PLANT_LOOK.backPaper` on paper). */
  backShare: number;
  /** The committed network's fee line (`feeLineOfNet`), null under All. */
  filterLine: PipeId | null;
  /** Does this tank stand on the stage? */
  standing: (tank: PartId) => boolean;
  tanks: readonly T[];
  tankBy: ReadonlyMap<PlantId, T>;
  frames: readonly PlantUnit[];
  pipes: readonly P[];
  /** Every pipe the beads ride by its id — a pipe ridden backwards (`PlantLayout.reverse`) under its own id
   *  too, as its tube's unit. */
  pipeBy: ReadonlyMap<PipeId, P>;
  ports: readonly EmphasisPort[];
  pieces: readonly EmphasisPiece[];
};

/** `pipeLit`'s `standing` that counts no tank: asks whether a pipe is lit as ITSELF. */
const NO_TANK = (): boolean => false;

/** RESOLVE EVERY UNIT'S EMPHASIS TARGET from the subject (the hover previews at full strength): a bracket
 *  subject lights its whole column; a part lights itself and its bracket's frame, and a container its
 *  group's staked tank with it. Writes the targets into the units; returns the tank the stage light is
 *  claimed for (the subject, when it is a tank) and the fee line that is the subject (Removed wears its
 *  colour), each null otherwise. */
export function plantEmphasis<T extends PlantUnit, P extends EmphasisPipe>(u: EmphasisInput<T, P>): { spot: T | null; feeSubject: P | null } {
  const s = u.subject;
  // A deck side means something on the deck alone, the staked half on any other subject.
  const side = s != null && u.side != null && isHolderSide(u.side) !== (s === "deck") ? u.side : null;
  // THE SUPPLY CARD'S EMPHASIS (user, 2026-12-07: "supply should (only) highlight all containers").
  const all = s == null && u.allTanks;
  // What survives of a unit that is not the subject's: the row's `back` is how far it steps back, a little
  // less on paper.
  const back = 1 - FOCUS_ROWS.supply.back * u.backShare;
  const sp = s == null ? undefined : u.pipeBy.get(s as PipeId);
  const feeSubject = sp != null && sp.fee ? sp : null;
  // A container is its liquid tank AND its stake: its group's staked tank is lit with it.
  for (const t of u.tanks) {
    const lit = all || s == null || tankOfSubject(t.id as PartId, s, side);
    t.presenceT = lit ? 1 : back;
    // Every tank of the subject is lifted: a group's tanks, a container's liquid tank and its stake.
    t.focusT = (all || s != null) && lit ? 1 : 0;
  }
  const sBracket = s == null ? null : isBracketId(s) ? s : bracketOf(s);
  for (const f of u.frames) {
    f.presenceT = s == null || f.bracket === sBracket ? 1 : back;
    f.focusT = s != null && f.id === s ? 1 : 0;
  }
  // A pipe is lit with the tanks it runs to (`pipeLit`): a container's or a group's own pipes stay with it
  // while every other pipe steps back.
  for (const p of u.pipes) {
    const lit = !all && pipeLit(p.pipe, s, u.standing, side);
    p.presenceT = lit ? 1 : back;
    p.focusT = s != null && lit ? 1 : 0;
  }
  // A subject lights the circles its lit pipes reach (`litTerminals`): Issued under a mint line or a holder
  // the mint pays, Removed under a fee line or a holder whose fees leave.
  const term = litTerminals(s, u.pipeBy.keys(), u.standing, side);
  for (const m of u.ports) {
    // A circle answers like a tank: lit with its bracket, or as the subject itself.
    const lit = !all && (s == null || (isBracketId(s) ? m.bracket === s : m.id === s));
    m.presenceT = lit ? 1 : back;
    m.focusT = s != null && m.id === s ? 1 : 0;
    // Under one side of the deck only that side's terminal stays lit.
    if (side != null && m.out !== (side === "out")) { m.presenceT = back; m.focusT = 0; }
    if (m.out ? term.out : term.in) { m.presenceT = 1; m.focusT = 1; }
  }
  // A piece of the staked row's header is lit with the tanks it serves, not with the whole drop. Lit through
  // its tanks rather than its own pipe, a piece wears the look of the subject's line when the subject is one
  // (a mint line lights the header it rides), else its own pipe's.
  const subjectPipe = s != null && u.pipeBy.has(s as PipeId) ? (s as PipeId) : null;
  for (const st of u.pieces) {
    if (st.at) continue;
    // With its pipe when the subject is that pipe or its group's own; else with its tanks.
    // A piece that names its lines (a draw tube) lights under a fee line only when it is one of them.
    const own = !all && (s == null || (st.lines != null && familyOf(s) === "fee" ? st.lines.includes(s as PipeId) : pipeLit(st.of, s, NO_TANK, side)));
    st.lit = own;
    for (const id of st.litBy ?? st.serves) if ((side == null || side === "staked") && tankOfSubject(id as PartId, s, side) && u.standing(id as PartId)) st.lit = true;
    st.via = own ? st.of : subjectPipe ?? st.of;
  }
  // A tee lights with its own pipe, else with a lit piece that runs through it.
  for (const st of u.pieces) {
    const at = st.at;
    if (!at) continue;
    st.meets ??= u.pieces.filter((o) => o.run != null && o.run.some((q) => nearPoint(q, at)));
    const own = !all && (s == null || pipeLit(st.of, s, u.standing, side));
    const through = own ? null : st.meets.find((o) => o.lit) ?? null;
    st.lit = own || through != null;
    st.via = through ? through.via : st.of;
  }
  const off = 1 - FOCUS_ROWS.supply.dim;
  for (const p of u.pipes) p.filterMul = feeLineDimmed(p.id, u.filterLine) ? off : 1;
  return { spot: s != null ? u.tankBy.get(s) ?? null : null, feeSubject };
}

/** Settled-enough for an eased emphasis value: below it the value snaps and the frame can skip. */
export const EASE_EPS = 0.002;

/** One eased step of `v` toward `t` at the rate `k`, snapping to `t` within `EASE_EPS` — every eased
 *  value the plant holds (a unit's presence and focus, a tube's ride, a valve's wake). */
export function easeToward(v: number, t: number, k: number): number {
  const n = v + (t - v) * k;
  return Math.abs(t - n) < EASE_EPS ? t : n;
}

/** One unit's eased step toward its targets at the shared rate `k` (`emphasisK`); true while it is still
 *  moving. Allocation-free (rule 5). */
export function easeUnit(u: PlantUnit, k: number): boolean {
  const moving = u.presence !== u.presenceT || u.focus !== u.focusT;
  if (u.presence !== u.presenceT) u.presence = easeToward(u.presence, u.presenceT, k);
  if (u.focus !== u.focusT) u.focus = easeToward(u.focus, u.focusT, k);
  return moving;
}
