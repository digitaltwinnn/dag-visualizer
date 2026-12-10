// THE SUPPLY PLANT'S ENTRY, AS A CLOCK (final review B3: moved out of `scene/views/SupplyView.ts`, whose frame
// ran it inline). Four steps, one after the other (user, 2026-12-08: "load the view like others do", then
// "Drop the containers into the view, lay the pipes, fill the containers", then "Show the circles and text
// lines & legend as the last step"), on the plant's OWN clock from its layout landing (`begin`):
//
//   1. the VESSELS fall into place on the shared fall (`entryBeat.entryStep`), column after column, from
//      `VESSEL_LIFT` vessel heights above, while the camera flies — once the plant's CAST is known, at most
//      `CAST_WAIT_S` after the start;
//   2. the PIPES lay the moment the last vessel stands (while the camera is still landing), the Issued side
//      over `LAY_IN_S` then the Removed side over `LAY_OUT_S`, each circle arriving with its side (`PORT_IN_S`);
//   3. the CONTENTS grow up from the vessel's bottom, column after column, once the ISSUED side is laid and
//      the choreography has released the beat (`release`) — so the Removed side lays while the first
//      columns fill;
//   4. the LEGEND fades in over `LEGEND_S` as the LAST column's contents start, and the entry parks when
//      both stand.
//
// THE STEPS OVERLAP (user, 2026-12-10: the entry "is just too slow, can we combine few things or speed it
// up?" — measured 4.8 s from the layout landing to the park, with the pipes waiting on the camera, the
// fills on the whole lay and the legend on the last fill): each step starts as soon as the one before has
// shown what it is, not when it has finished — about 3.4 s now, the order unchanged.
//
// Reduced motion (`still`) takes the fades alone: nothing falls, the pipes stand laid, nothing grows. Pure
// state and arithmetic; the per-frame calls allocate nothing (rule 5) — a tank's step is written into the
// caller's struct.
import { ENTRY_FALL, entryStepInto, type EntryStep } from "./entryBeat";
import { LAY_TIP } from "./pipeLay";
import { smooth } from "./nodeLayout";

/** How far above its place a vessel starts its fall, in vessel heights. */
export const VESSEL_LIFT = 1.2;
/** ALL THE CONTAINERS FALL TOGETHER (user, 2026-12-08: "draw all containers, then input pipes, then output
 *  pipes, then fills" — Team Foundation's staked tank "enters later than the rest, another implementation
 *  issue"). Which staked tanks stand is a READING's to say (`tankOnStage`), so the vessels' fall waits for
 *  the plant's cast to be known, at most this long: past it the liquid shells fall alone and a staked tank a
 *  later reading brings falls in then. A re-entry knows its cast at once and never waits. */
export const CAST_WAIT_S = 4;
/** THE PIPES LAY IN TWO PHASES, EACH ON ITS OWN CLOCK (user, 2026-12-08: "can we draw the pipes first for
 *  issued, then for removed and they each their own timing?"): the Issued side over `LAY_IN_S`, then the
 *  Removed side over `LAY_OUT_S` (`pipeLay.layPhases`). */
export const LAY_IN_S = 0.7;
export const LAY_OUT_S = 0.5;
export const LAY_S = LAY_IN_S + LAY_OUT_S;
/** A CIRCLE ARRIVES WITH ITS PIPES (user, 2026-12-08: "when we draw the pipes on view enter, first draw the
 *  related circle as well (not both at last)"): Issued fades in over `PORT_IN_S` as the Issued side starts
 *  laying, Removed as the Removed side does. Their words stay the legend's. */
export const PORT_IN_S = 0.35;
/** THE LEGEND COMES LAST (user, 2026-12-08: "Show the circles and text lines & legend as the last step"):
 *  every sign and word, the measuring marks and their figures and the share tags fade in over this long
 *  (seconds), starting as the last column's contents begin to grow. */
export const LEGEND_S = 0.4;
/** The lay front's resting value: past every pipe, so all glass stands whole. */
export const LAID = 1e9;
/** The longest frame the clock takes (the scene's own `dt` clamp). */
const STEP_MAX = 0.05;

/** One tank's place in the entry this frame: whether its vessel is drawn yet (`stands`), its vessel's
 *  presence as it falls (`land`, 0..1, 1 at rest), how far above its place it stands (`lift`, in vessel
 *  heights), how far its contents have grown toward their level (`grow`, 0..1) and their presence
 *  (`entry`, 0..1). */
export type TankEntry = { stands: boolean; land: number; lift: number; grow: number; entry: number };
export const tankEntry = (): TankEntry => ({ stands: true, land: 1, lift: 0, grow: 1, entry: 1 });

/** The entry's per-tank steps, written per frame (`entryStepInto`, rule 5). */
const _fall: EntryStep = { p: 0, drop: 0, fade: 0 };
const _grow: EntryStep = { p: 0, drop: 0, fade: 0 };

export class PlantEntry {
  /** Whether an entry runs. */
  entering = false;
  /** Seconds the vessels have been falling (the cast wait excluded): when a tank the readings bring on the
   *  stage mid-entry starts its fall. */
  t = 0;
  /** Seconds since the entry began, the cast wait included. */
  private _age = 0;
  /** Seconds into the pipes' lay (-1 until the last vessel stands). */
  private _layT = -1;
  /** Seconds into the legend's fade (-1 until the last column's contents start). */
  private _legendT = -1;
  /** The contents' beat: seconds into it (Infinity at rest), held until released. */
  private _sec = Infinity;
  private _hold = false;
  /** When the last tank's vessel stands and its contents stand (the layout's; the fall takes the same
   *  length), and where the lay's Issued phase and the whole lay end on the front (`pipeLay.layPhases`). */
  private _end = 0;
  private _layIn = 0;
  private _layTotal = 0;

  /** A layout landed: its last tank's start plus a fall (`entryStarts`, `ENTRY_FALL`), and its lay. */
  setLayout(end: number, layIn: number, layTotal: number): void {
    this._end = end;
    this._layIn = layIn;
    this._layTotal = layTotal;
  }

  /** Arm the entry (the Engine's begin, `entryBeatBoundary.test.ts`). */
  begin(): void {
    this.entering = true;
    this.t = 0;
    this._age = 0;
    this._layT = -1;
    this._legendT = -1;
    this._sec = 0;
    this._hold = true;
  }

  /** The choreography settled (or there was none): the contents may grow once the pipes are laid. */
  release(): void {
    this._hold = false;
  }

  /** One frame of the clock (`dt` clamped to the scene's 0.05): the vessels fall once the cast is known (or
   *  `CAST_WAIT_S` has passed), all on one clock; the pipes lay once the last vessel stands; the contents
   *  grow once the Issued side is laid and the beat released; the legend fades in as the last column's
   *  contents start; the entry parks when the contents and the legend both stand. False when no entry runs. */
  step(dt: number, castKnown: boolean, still: boolean): boolean {
    if (!this.entering) return false;
    const step = Math.min(dt, STEP_MAX);
    this._age += step;
    if (castKnown || this.t > 0 || this._age >= CAST_WAIT_S) this.t += step;
    if (this._layT >= 0) this._layT += step;
    else if (this.t >= this._end) this._layT = 0;
    const issuedLaid = still || this._layT >= LAY_IN_S;
    if (this._sec !== Infinity) {
      if (!this._hold && issuedLaid) this._sec += step;
      // The last column's contents have started: the legend may come in over them.
      if (this._legendT < 0 && this._sec >= this._end - ENTRY_FALL) this._legendT = 0;
      if (this._sec >= this._end) this._sec = Infinity; // every tank stands full
    }
    if (this._legendT >= 0) this._legendT += step;
    if (this._sec === Infinity && this._legendT >= LEGEND_S) this.entering = false; // park — both stand
    return true;
  }

  /** The legend's share of the furniture's alpha: 0 through the entry until the last column's contents
   *  start, then eased in over `LEGEND_S`; 1 outside the entry. */
  legend(): number {
    return !this.entering ? 1 : this._legendT < 0 ? 0 : smooth(Math.min(1, this._legendT / LEGEND_S));
  }

  /** The pipes' lay front (`pipeLay`): before the step nothing stands (-1), then the front runs from every
   *  line's source to the longest ride's end — the Issued side first, then the Removed side, each eased over
   *  its own time — then rests past everything (`LAID`). Reduced motion lays them whole. */
  layFront(still: boolean): number {
    if (!this.entering || still) return LAID;
    if (this._layT < 0) return -1;
    if (this._layT >= LAY_S) return LAID;
    if (this._layT < LAY_IN_S) return smooth(this._layT / LAY_IN_S) * this._layIn;
    return this._layIn + smooth((this._layT - LAY_IN_S) / LAY_OUT_S) * (this._layTotal + LAY_TIP - this._layIn);
  }

  /** How far a circle has arrived (`PORT_IN_S`): 0 before its side's pipes start laying, 1 outside the entry
   *  and with motion reduced. */
  portIn(out: boolean, still: boolean): number {
    if (!this.entering || still) return 1;
    if (this._layT < 0) return 0;
    return smooth(Math.min(1, Math.max(0, (this._layT - (out ? LAY_IN_S : 0)) / PORT_IN_S)));
  }

  /** One tank's place in the entry, into `out`: its vessel's fall at `t` from its start (`entryStarts`) or
   *  from when it came on the stage (`onAt`), if later, then its contents' growth and presence on the beat.
   *  Reduced motion takes the presences alone: nothing falls or grows. */
  tank(start: number, onAt: number, still: boolean, out: TankEntry): TankEntry {
    const v = !this.entering || still ? null : entryStepInto(this.t, Math.max(start, onAt), _fall);
    out.land = v ? v.fade : 1;
    out.stands = !v || v.p > 0;
    out.lift = v ? v.drop * VESSEL_LIFT : 0;
    const st = this._sec === Infinity ? null : entryStepInto(this._sec, start, _grow);
    out.grow = st && !still ? 1 - (1 - st.p) * (1 - st.p) : 1;
    out.entry = st ? st.fade : 1;
    return out;
  }
}
