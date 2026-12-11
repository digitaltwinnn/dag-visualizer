/**
 * THE CARDS FIRM UP AS THE CAMERA CLOSES IN (user, 2026-12-11: "Should we decrease the transparency
 * when we zoom? … it's very likely the scene starts overlapping in many views" — "of the cards", then
 * "yes, zoom-based"). At a view's resting pose its subject sits in the gap between the rails, and the
 * card glass is tuned for that: the scene glows through at the edges. Closer in — a wheel or pinch
 * zoom, a deeper rung's pose — the subject spreads under the cards and busy detail runs behind text.
 * So the glass answers HOW FAR INSIDE the resting distance the camera is: 0 at rest and beyond, 1 at
 * `GLASS_FIRM.full` of it, eased between. The resting distance is the one the view's rest pose was
 * last flown at (the Engine records it), so every lever that composes into that flight — the dolly,
 * the rails lean, the portrait fit, the Supply plant's fit — moves the reference with it.
 *
 * Pure; the Engine writes the number to the page as `--glass-near`, the stylesheet mixes it into
 * `.ig-panel`'s alphas.
 */

/** Where the ramp runs, as fractions of the resting distance: nothing until the camera is `start`
 *  of the way in (a nudge or a small drift never moves the glass), full at `full`. */
export const GLASS_FIRM: Readonly<{ start: number; full: number }> = { start: 0.95, full: 0.6 };

/** 0 (resting glass) … 1 (firm glass) for a camera `dist` from its target against the view's
 *  resting distance. A missing or degenerate reference answers 0: no claim without a measure. */
export function glassFirm(dist: number, restDist: number): number {
  if (!(restDist > 0) || !Number.isFinite(dist)) return 0;
  const k = dist / restDist;
  const { start, full } = GLASS_FIRM;
  const t = Math.min(1, Math.max(0, (start - k) / (start - full)));
  return t * t * (3 - 2 * t);
}
