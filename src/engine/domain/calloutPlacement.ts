// Where the subject callout's panel stands relative to its anchor, and whether it may stand at
// all. Pure scalars — no DOM, no store, no THREE.
//
// The callout has two owners (`components/SceneCallout.tsx` renders + owns content,
// `CalloutSync` writes the per-frame transform and the flip/drop attributes), and the
// standoff numbers below used to live in BOTH of them: the component as `OFF_X`/`OFF_Y`, the
// Engine as the two reach thresholds derived from them, with a comment asking the next reader to
// "change all four together". They are one concern, so they get one home — and the stylesheet reads
// them too: SceneCallout writes the standoff and both factors onto each callout as CSS variables
// (`--co-off-x/y`, `--co-hang-k`, `--co-name-gap`), so `app/globals.css` states no copy of them.
//
// ⚠️ THE FREE BAND IS NOT THE VIEWPORT. Below 1100px the rails become sheets that OVERLAY the
// canvas rather than sitting beside it (see `RailDock`), and the canvas stays viewport-sized
// underneath them — so a placement measured against the viewport can put the panel under an open
// sheet. It did: at 900px with both sheets open, a geo node callout rendered as a ~25px fragment
// of itself in the strip between them, while the Details sheet behind it showed the whole node
// card anyway. The caller passes the band the sheets leave, and everything here measures that.

/** Panel standoff from the anchor: up and to the right. The leader spans exactly this diagonal.
 *  100/140 from 2026-08-18 (the card sat on its subject at 62/92 — SceneCallout's note), 84/118 from
 *  2026-10-25 (user: "make the hairline from the callout a bit shorter, it's too long"), 56/78 from
 *  2026-12-07 (user: "make the callouts shorter in most cases" — a third shorter, so the panel fits
 *  beside a subject framed in the rail gap): the same 1.4 slope throughout. */
export const CALLOUT_OFF_X = 56;
export const CALLOUT_OFF_Y = 78;
/** Where the leader INK actually ends, inset from the panel corner — the point the multi-leader
 *  legs must fan from so leader and legs meet exactly. Shared by SceneCallout's primary leader
 *  (y2) and CalloutSync's multi-leader (the fan corner); it was retuned once already (8 → 2) with
 *  the two literals held in sync only by memory (review, 2026-08-31). */
export const CALLOUT_LEG_INSET = 2;

/** THE PANEL'S ONE SIZE (user, 2026-11-09: "callout still re-size when data changes, for example
 *  also when a size tag is added to the bottom part. As a general rule, give callouts a fixed width
 *  and height to avoid the resize"). Every desktop callout is this box, whatever it names and however
 *  its readings change — measured that day, they ran 226–310px wide and 86px tall with a lead line;
 *  a longer line truncates rather than widening the box. The phone label is the same box since it
 *  carries its lead again (user, 2026-11-09). The stylesheet reads both through SceneCallout's
 *  variables. */
// (320 for an hour the same day, for the global's "N metagraphs anchored M snapshots" beside a size
// chip; the chip left that line instead — user: "can we make it shorter", option 1.)
export const CALLOUT_W = 288;
export const CALLOUT_H = 86;

/**
 * The panel's full reach from the anchor on each axis — the standoff plus the panel's one size, so
 * they move with either and never on their own.
 */
export const CALLOUT_REACH_X = CALLOUT_OFF_X + CALLOUT_W;
export const CALLOUT_REACH_Y = CALLOUT_OFF_Y + CALLOUT_H;

/** HOW FAR A FRAMED SUBJECT STANDS LEFT OF THE GAP'S MIDDLE SO ITS CALLOUT FITS ON ITS RIGHT (the
 *  Supply plant's holder framing, user 2026-12-07: "check all callouts positions" — centred in a
 *  ~530px gap, the panel fitted on neither side and ran under a rail). `gapW` is the free width
 *  between the rails (px); the answer is the shift (px, ≥ 0) that leaves the panel's whole reach and
 *  `CALLOUT_ROOM_PAD` between the anchor and the right rail, never more than a third of the gap. */
export const CALLOUT_ROOM_PAD = 16;
export function calloutRoomShift(gapW: number): number {
  return Math.max(0, Math.min(gapW / 3, CALLOUT_REACH_X + CALLOUT_ROOM_PAD - gapW / 2));
}

export type CalloutPlacement = {
  /** False when the callout must not render at all — the band can't hold it honestly. */
  show: boolean;
  /** Panel goes up-LEFT instead of up-right. */
  flip: boolean;
  /** Panel drops BELOW the anchor instead of above it. */
  drop: boolean;
};

const HIDDEN: CalloutPlacement = { show: false, flip: false, drop: false };

/**
 * Resolve where the panel stands for an anchor projected to `(x, y)` in viewport px.
 *
 * `bandL`/`bandR` are the free canvas band — the viewport edges on desktop, pulled in by whatever
 * an open sheet covers below 1100px. `top` is where the free band begins: the canvas's own top
 * edge, or the command bar's bottom where the canvas runs behind it.
 *
 * The rules, in the order they matter:
 *
 * 1. **An anchor outside the band gets nothing.** It is under a sheet, so the subject it points
 *    at can't be seen and the leader would run beneath the panel that covers it.
 * 2. **A panel that fits on neither side gets nothing.** This is the phone rule's reasoning
 *    (user, 2026-08-16 — "a callout that cannot say WHERE is not a smaller callout, it is a wrong
 *    one") reaching the width the sheets create, rather than only the width the device does.
 *    Nothing is lost that isn't already on screen: on tablet the sheet doing the covering is the
 *    Details sheet, which carries the box itself.
 * 3. **Otherwise flip toward the side that fits.** This sharpens the previous "flip only toward
 *    the roomier side" heuristic into the test it was a proxy for, and is a no-op wherever that
 *    rule was already right: `!fitR` is exactly its near-the-right-edge clause, and among the
 *    placements that survive rule 2, failing right implies fitting left.
 */
export function calloutPlacement(
  x: number,
  y: number,
  bandL: number,
  bandR: number,
  top: number,
  opts: {
    /** The panel's MEASURED reach (standoff + its real width) where the caller has one; the
     *  widest-panel constant otherwise. */
    reachX?: number;
    /** THE DESKTOP RAILS' BAND IS SOFT (2026-10-18). Below 1100px the band is what the SHEETS leave,
     *  and a panel that fits on neither side is hidden (rule 2) because the covering sheet carries
     *  the box itself. On desktop the band is pulled in by the two rail COLUMNS, and a subject
     *  framed at the centre of a 1400px viewport sits ~340px from each — under the widest reach on
     *  both sides, where hiding the label would answer the ordinary case with nothing. So the
     *  caller says the band may be overrun: the panel then takes the roomier side and may run a
     *  little way under a rail, which is the lesser wrong. */
    overrun?: boolean;
  } = {},
): CalloutPlacement {
  if (!(bandR > bandL)) return HIDDEN; // no band at all (both sheets meeting, or worse)
  if (x < bandL || x > bandR) return HIDDEN;

  const reach = opts.reachX ?? CALLOUT_REACH_X;
  const fitR = x + reach <= bandR;
  const fitL = x - reach >= bandL;
  if (!fitR && !fitL) {
    if (!opts.overrun) return HIDDEN;
    return { show: true, flip: x - bandL > bandR - x, drop: y < top + CALLOUT_REACH_Y };
  }

  // The vertical band is unaffected by the sheets — they are full-height, so they take width and
  // never height. Near the top the panel drops below the anchor instead.
  return { show: true, flip: !fitR, drop: y < top + CALLOUT_REACH_Y };
}

// ---- the crowning label --------------------------------------------------------------------
//
// ISSUED AND REMOVED STANDS CENTRED OVER ITS LINE, A LEG TO EACH CIRCLE (user, 2026-12-10: "inflation
// callout, why not in the middle of the issued and removed circles?", then on the mid-line anchor with
// the corner standoff: "line attached to both circles (is wrong now) and the callout card centered
// between them (also wrong now)"). The subject is a PAIR of circles joined by a line, and a panel
// standing up-right of one point reads as that point's. So the panel crowns the pair: centred on the
// line's middle, `CALLOUT_OFF_Y` above it, no leader and no ring at the anchor, and the two legs of the
// multi-leader fan from the panel's bottom centre to the circles. Where the crown has no room — the
// band narrower than the panel, the line too near the top — the label stands as every callout does.

/**
 * May a label crown an anchor at `(x, y)`: the panel centred over it, standing `CALLOUT_OFF_Y` up?
 * `top` is where the free band begins. False sends the caller to `calloutPlacement`.
 */
export function calloutCrowns(x: number, y: number, bandL: number, bandR: number, top: number): boolean {
  if (!(bandR > bandL) || x < bandL || x > bandR) return false;
  return x - CALLOUT_W / 2 >= bandL && x + CALLOUT_W / 2 <= bandR && y - CALLOUT_REACH_Y >= top;
}

// ---- the hanging label ---------------------------------------------------------------------
//
// Snapshots stands TWO callouts (2026-10-03): the metagraph snapshot's on its tile and the global
// snapshot's on its bar. The second one stood up-right like every callout, which from the floor
// is the middle of the chamber — its panel covered the ribbons and the other networks' lanes,
// the part of the scene the label is about. It HANGS instead (user: "ok A, but make the angle of
// the lines the same"): below-left of its anchor, into the empty strip between the floor and the
// bottom band, so the pair reads the way the chamber is built — the snapshot above, the global
// snapshot it fell into below.
//
// ⚠️ THE SAME DIAGONAL, MIRRORED THROUGH THE ANCHOR. Down-left is the up-right standoff turned
// half a circle, so the two leaders are parallel; only the LENGTH differs, by one factor on both
// axes, because the strip under the floor is short. Scaling one axis alone would change the angle.

/** The hanging standoff, as a share of the standing one (the stylesheet reads it as `--co-hang-k`). */
export const CALLOUT_HANG_K = 0.55;
/** The hanging label's panel — the one size (`CALLOUT_H`). The air under it is the caller's
 *  (`bottom` already stops short of the band). */
const HANG_PANEL_H = CALLOUT_H;
/** The hanging panel's full reach from its anchor: leftward and downward. */
export const CALLOUT_HANG_REACH_X = Math.round(CALLOUT_OFF_X * CALLOUT_HANG_K) + (CALLOUT_REACH_X - CALLOUT_OFF_X);
export const CALLOUT_HANG_REACH_Y = Math.round(CALLOUT_OFF_Y * CALLOUT_HANG_K) + HANG_PANEL_H;

/**
 * May a label hang below-left of an anchor at `(x, y)`? `bottom` is where the free canvas ends —
 * the bottom band's top edge, or the viewport's where there is no band. False sends the caller
 * back to `calloutPlacement`, which stands the label where it always stood: a window too short
 * for the strip gets the old label, never a clipped new one.
 */
export function calloutHangs(x: number, y: number, bandL: number, bandR: number, bottom: number): boolean {
  if (!(bandR > bandL) || x < bandL || x > bandR) return false;
  return x - CALLOUT_HANG_REACH_X >= bandL && y + CALLOUT_HANG_REACH_Y <= bottom;
}

// ---- the phone label ------------------------------------------------------------------------
//
// ON A PHONE THE LABEL IS THE SUBJECT'S NAME BESIDE ITS RING (user, 2026-11-29, design 4 of
// `phone-callout`: "the callouts on phone take space on the scene and do they really add a lot of
// value?"). A panel over the scene repeated the open card's head word for word and covered the land
// round the subject; the name alone, set where a map sets a place name, says which thing the card is
// about and covers a word, not a block. No panel, no leader: the ring is the point and the name sits
// to its right, or to its left where the right has no room. (2026-10-04 to 2026-11-29 a panel stood
// in the free strip above or below the subject on a vertical leader.)

/** The gap from the ring's centre to the name's near edge (read as `--co-name-gap`). */
export const CALLOUT_NAME_GAP = 10;
const PHONE_AIR = 8;

/**
 * Whether the phone's name label shows for an anchor at `(x, y)`, and on which side: shown while the
 * anchor is inside the band and between the bar (`top`) and the dock or open sheet (`bottom`); `flip`
 * puts the name on the ring's left when the right cannot hold `nameW` with `PHONE_AIR` to spare and
 * the left has more room; `room` is the width it may take there, so a name too long for either side
 * truncates on the roomier one.
 */
export function calloutPhoneName(
  x: number,
  y: number,
  bandL: number,
  bandR: number,
  top: number,
  bottom: number,
  nameW: number,
): { show: boolean; flip: boolean; room: number } {
  if (!(bandR > bandL) || x < bandL || x > bandR || y < top || y > bottom) return { show: false, flip: false, room: 0 };
  const right = bandR - PHONE_AIR - (x + CALLOUT_NAME_GAP);
  const left = x - CALLOUT_NAME_GAP - (bandL + PHONE_AIR);
  const flip = right < nameW && left > right;
  // The width the name may take on its side: a longer one truncates there (`--co-name-max`).
  return { show: true, flip, room: Math.max(0, flip ? left : right) };
}
