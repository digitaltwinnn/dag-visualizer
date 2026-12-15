// Pure camera-framing math shared by the Engine's focus/tween logic (Engine.ts's
// FOCI / _focusFilter / _focusGeo / _updateTween). Extracted verbatim (with source line
// references) as the domain layer for Task 15 — the numbers/behaviour are unchanged.
// Every framing function writes into a caller-provided, pre-allocated `out` struct so the
// Engine's per-focus calls (mousemove-adjacent, filter/country changes) allocate nothing.

import * as THREE from "three";
import type { View3D } from "./viewTransition";

export interface CameraFraming {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

// Camera presets (ported from ui.js FOCI; Engine.ts:46-56 verbatim).
//
// `satisfies` rather than a `Record<string, …>` annotation, so the KEYS survive into the type: a
// bare `string` index makes `focus("overvieww")` a silent undefined at runtime instead of the
// compile error it should be, and it is what let REST_POSE claim to be checked while checking
// nothing.
export const FOCI = {
  // Pulled back (60 → 68, user): every view's START pose gets the same zoom-out the globe
  // needs — the whole scene rests inside the rail-free centre of the frame. Shared by the
  // hyper resting pose, the ledger overview and the placeholder idle.
  // Pulled back 68 → 76 with META_ORBIT 25 → 29 (user, 2026-07-17) so the widened hub ring
  // still fits the frame with no selection.
  overview: { pos: new THREE.Vector3(0, 21, 80), target: new THREE.Vector3(0, 2, 0) },
  // The whole DAG core: pulled back enough to frame the outer cL1 (purple) shell (radius 14).
  dag: { pos: new THREE.Vector3(0, 9, 38), target: new THREE.Vector3(0, 1, 0) },
  // Geo targets the globe CENTRE — the downward-tilt composition comes from camera HEIGHT
  // only. An off-centre target made every manual orbit wobble (the globe centre swept a small
  // screen-space circle around the pivot, user bug). The drill/node framings still compose
  // their targets off-centre on purpose (a grab-to-re-centre ease was tried and reverted —
  // user preferred the composed pivots left alone).
  // Pulled back (36 → 41.5, user): the whole globe must rest inside the VISIBLE centre of
  // the frame — the rails carve the sides and the LiveStrip the bottom, so the fit is set by
  // the bottom-strip vertical band, not the raw FOV.
  // Pulled back again (41.5 → 44.8, user 2026-08-09: "the globe view at rest needs to zoom out a
  // little"): pos is scaled AROUND the target (×1.08), so the composition — the downward tilt and
  // the globe's screen-centre — is preserved exactly and only the fit changes.
  // The rest pose looks at the GLOBE + ITS BASE RINGS as one body (2026-10-23, user: "move the
  // whole scene or objects a bit up so not only the globe but the globe + bottom circle are well
  // positioned in the view center"): the target sits below the globe's centre and the orbit is
  // 5.5% longer so the taller body keeps headroom under the bar; the pitch is the old one (the
  // pos − target delta is (0, 13.5, 44.8) scaled about the target).
  geo: { pos: new THREE.Vector3(0, 11, 47.3), target: new THREE.Vector3(0, -3.2, 0) },
  // THE NETWORK RUNG HAS NO POSE OF ITS OWN (user, 2026-10-25: "it makes little sense to have two
  // different angles, pick the most logical/common angle to a globe. The globe rotation effect is
  // sufficient to communicate a change, maybe add a subtle zoom in/out effect"). A `geoNetwork`
  // entry stood here from the first ladder until that day — a dive, then a wide low pose, then a
  // short step in — and each cut was a second angle on the same globe. The rung inherits the REST
  // pose (principle 2: a rung without a pose of its own inherits its parent's), the globe spins to
  // the network's densest cluster, axis upright, and the camera HOLDS — the spin is the
  // acknowledgement (principle 3's structural exception, `tweenTo`'s `structureMoves`: a same-pose
  // nudge on top of the spin was "no need … rotation is enough", user, same day), with the HUD
  // dim riding the held window.
  // THE SNAPSHOTS POSE, THE VIEW'S ONLY ONE (user, 2026-11-01: "starting pos / all pos the same and
  // when a metagraph is selected, subtle angle"). It was frontal, with a commit tilt orbiting a
  // little into three-quarter while a metagraph stood; that tilt IS this pose now, so entering,
  // `all` and a commit all stand at one subtle angle and a commit moves nothing it must then undo.
  // An orbit about the field's own centre keeps every lane in frame and frames none better than
  // another: about 13° toward +X, a little more look-down so the two storeys separate, and the
  // radius pays for the yawed field's wider diagonal. Aimed between the floors.
  // Raised in FRAME (user, 2026-08-09 — "the scene elements sit too close to the bottom of the
  // viewport", then "lower it a little bit, in HUD mode it's too high now"): pos.y and target.y
  // were lowered by the SAME 4.5, which translates the frustum down without touching the view
  // direction, so the chamber centres in the band between the topbar and the LiveStrip. Both global levers survive it: dollyBack and railsLean scale
  // (pos − target) around the target, so a pure translation of the pair is invariant under them.
  ledger: { pos: new THREE.Vector3(13.08, 5.27, 55.87), target: new THREE.Vector3(0, -7, 0) },
  // The trends RESTING pose: frontal, looking down the stack's −Z depth axis so every plane
  // presents flat-on and depth reads as scale and fade rather than perspective skew. Elevated
  // only enough to separate the planes' bottom edges.
  // ⚠️ THE LOW AIM IS THE FRAMING, and it is a pure TRANSLATION — pos and target drop by the same
  // 3.5, so the forward axis, the distance and the pitch are all untouched and the pose stays
  // frontal (measured 2026-09-18 against the staggered stack). It exists because the stack
  // staggers UPWARD: the block's centre of area sits above the plane it is measured from, so
  // aiming at `PLANE_Y` itself parked the whole thing low in the free canvas.
  // ⚠️ THE TARGET IS THE FRONT CARD'S DEPTH, z = 0 (user, 2026-09-26: "the front card should
  // always be the focus and the background cards are just filling, so should never become
  // larger"). It sat at z = −18, the middle of a deck that runs z = 0 … −36 — and an orbit about
  // the MIDDLE of a stack of billboards swings the camera toward the rear cards and away from
  // the front one: measured, a 220×160px drag took the front card from 522px to 396px and the
  // rearmost from 299px to 485px. The cards carry no perspective of their own (the projector
  // writes a translate and a uniform scale), so nothing about their shape said "behind" — the
  // rear card simply became the biggest thing on screen. Pivoting on the subject holds the front
  // card's size and place under any drag, and every other card can only ever be smaller and
  // behind it. The target moved ALONG THE RESTING RAY (t = 54/72 of the way from pos to the old
  // target lands z = 0 at y = −0.5), so the forward axis, the pitch and the framing are
  // byte-identical at rest; only the pivot changed. The free ORBIT was then switched off for this
  // view altogether (`viewPolicy.rotate`, same day), so what the pivot serves now is the ZOOM: a
  // wheel or a pinch dollies toward the target, and the target is the card being read.
  trend: { pos: new THREE.Vector3(0, 2.5, 54), target: new THREE.Vector3(0, -0.5, 0) },
  // The supply plant's resting AXIS: its heading, LEVEL (2026-12-07, `plantFit`: the camera looks
  // level and a lens shift frames the plant, so its verticals stay vertical). Its DISTANCE, height and
  // target are the fit's (the plant's box spans its share of the gap between the rails at every
  // width; the height is `PLANT_RISE`); this pose itself is flown only before a layout exists. Level,
  // its rest pitch is 0, so the light rig keys off the camera as it was tuned (`restPitch`).
  supply: { pos: new THREE.Vector3(0, 21.1, 52.5), target: new THREE.Vector3(0, 21.1, 0) },
  // The same view's ONE state-keyed variation (camera principle 2): the TALL plant a phone stands
  // (`plantLayout.plantArrangement`), seen nearly flat-on so its rows keep one scale top to bottom.
  // LEVEL (user, 2026-12-06: "are the vertical lines 100% vertical?"): any pitch makes the plant's
  // verticals lean toward a vanishing point at the screen's edges, so the phone looks straight on.
  // At the middle of the plant's height (`plantFit.plantFitBox`: −4.1–54.9 since the stack became ONE row
  // under the flow's, its names under its tags, 2026-12-11 late; −0.3–72.1 while it was three rows, scaled
  // from that pose by the height, its offset under the middle kept; 0–55.4 from 2026-12-06 to then) and
  // back far enough that Issued and Removed with their one-line clocks stand under the top bar and
  // Locked's tag above the dock (measured at 430×900: the bar ends at 76px, the dock takes 60).
  // ~7% closer than the plant's height alone asks, since the column heads left (2026-12-08: "so we can
  // zoom in the starting position a bit more").
  supplyTall: { pos: new THREE.Vector3(0, 24.9, 34.2), target: new THREE.Vector3(0, 24.9, 0) },
} satisfies Record<string, CameraFraming>;
/** A pose that exists. Every caller of `focus()` names one of these, checked. */
export type FocusName = keyof typeof FOCI;

// ---- the ONE global zoom lever ------------------------------------------------------------
// Dolly every preset/framing back by CAM_ZOOM (the position pushed out from its target) — one
// lever so all views sit a touch wider without re-tuning each pose (user). The Engine applies
// it through dollyBack() in its camera tween; `nodeFraming` is the one deliberate EXEMPTION:
// its look-at is a composed point far up the globe's face (not the subject), so dollying
// along that axis drags the camera away from the node instead of widening the shot — its
// numbers are ABSOLUTE. Any new pose with a composed (non-subject) target must decide this
// explicitly.
//
// ⚠️ THE EXEMPTION IS THE POSE'S, NOT THIS LEVER'S — `railsLean` INHERITS IT (2026-08-13). Both
// levers scale (pos − target) about the target, so the argument above is about the AXIS and applies
// to either of them verbatim: on a composed look-at there is no honest radial to move along. The
// rails lean was added later and composed centrally, so it never inherited the exemption and leaned
// geo's node pose 14% down an axis aimed 15 units up the globe's face — the node ended up 3.3×
// closer and half out of frame in scene mode, which is what the user reported as "it zooms in too
// much". One flag now gates both (`_tweenTo`'s `dolly`), because there is one reason.
export const CAM_ZOOM = 1.15;
export function dollyBack(pos: THREE.Vector3, target: THREE.Vector3, outPos: THREE.Vector3): void {
  outPos.subVectors(pos, target).multiplyScalar(CAM_ZOOM).add(target);
}

// The rails-hidden LEAN (2026-08-08, reworked after review): hiding the card rails hands the
// scene the whole frame, and the camera leans IN by this radial factor toward the pose's own
// target. It is a property of POSE RESOLUTION, not a one-shot delta — the Engine composes it
// into EVERY tween destination while the rails are hidden (`_tweenTo`), so focus flights,
// transition landings and the toggle itself all agree, and showing the rails simply re-resolves
// the canonical pose (no inverse math, no desync when a reframe happened in between — the
// original from-the-live-pose delta drifted across holdCamera, flat views and clamps).
// Safe to call with `outPos === pos` (subVectors reads before it writes).
//
// ⚠️ THE LEAN IS A RESTING-POSE TRADE, SO IT FADES OUT AS THE POSE CLOSES IN (user, 2026-08-13 —
// "looks great in unfiltered mode in scene starting position, but when filtered at the lowest level
// … it zooms in too much; probably the zoom effect should be reduced depending on how close they
// sit to the actual subject compared to scene starting position"). The physical argument is the
// whole rule: what hiding the rails frees is HORIZONTAL width (at 1600px the band goes 908px →
// 1600px, +76%), but the camera's FOV is VERTICAL, so a radial dolly buys the horizontal gain by
// spending vertical fit. At the resting pose the subject is width-bound — the globe, the hub ring,
// the lane field all run wide — so the trade is free. At a deep rung the subject is HEIGHT-bound: a
// co-located stack grows upward off its surface point, a hub's shells fill the frame vertically. So
// the same 14% crops exactly where there is nothing left to crop. `railsLean` ramps the factor with
// the pose's own orbit distance against its view's resting one: full lean at rest, none at the
// subject. It is the one lever, not a second knob — RAILS_HIDDEN_DOLLY is still what "full" means.
export const RAILS_HIDDEN_DOLLY = 0.86;
// The resting pose each view's lean is measured against — the user's "scene starting position".
// Read out of FOCI rather than restated, so re-tuning a resting pose re-tunes the ramp with it.
const REST_POSE: Record<View3D, FocusName> = { hyper: "overview", geo: "geo", ledger: "ledger", trend: "trend", supply: "supply" };
export function restOrbit(view: View3D): number {
  const f = FOCI[REST_POSE[view]];
  return f.pos.distanceTo(f.target);
}
/** The resting pose's PITCH — how far above its target the camera sits at rest, in radians.
 *  The scene rig measures the live camera's pitch against this so the lamps can follow pitch as
 *  a DELTA (SceneRig): at the resting pose the delta is zero and the shipped look is untouched;
 *  a dive to a node or a free vertical orbit carries the rig with the view instead of leaving
 *  the lit side behind (user, 2026-08-30 — "a lot of the lighting effects get lost"). Read out
 *  of FOCI like restOrbit, so re-tuning a resting pose re-tunes the reference with it. */
export function restPitch(view: View3D): number {
  const f = FOCI[REST_POSE[view]];
  const dy = f.pos.y - f.target.y;
  const dx = f.pos.x - f.target.x, dz = f.pos.z - f.target.z;
  return Math.atan2(dy, Math.hypot(dx, dz));
}
/** Lean `pos` toward `target`, at full strength only while the pose orbits as wide as its view's
 *  resting one. `restDist <= 0` means "no resting pose to measure against" (a flat view, which has
 *  no canvas anyway) and takes the full lean, exactly as the un-ramped lever did. */
export function railsLean(pos: THREE.Vector3, target: THREE.Vector3, restDist: number, outPos: THREE.Vector3): void {
  const k = restDist > 0 ? THREE.MathUtils.clamp(pos.distanceTo(target) / restDist, 0, 1) : 1;
  outPos.subVectors(pos, target).multiplyScalar(1 - (1 - RAILS_HIDDEN_DOLLY) * k).add(target);
}

// ---- the PORTRAIT fit (2026-09-02) ----------------------------------------------------------
// The third global lever, same species as the two above: scale (pos − target) about the target.
// Every FOCI pose and framing was tuned at desktop aspect (the design sessions measured at
// 1600×950), and the camera's FOV is VERTICAL — so a portrait phone keeps the tuned pose's full
// height and loses width linearly with aspect. Measured at 390×844: the ledger chamber ran off
// BOTH side edges while ~37% of the viewport height sat empty above and below it; hyper the same
// shape. The fit dollies the pose OUT until the width comes back, spending the height portrait
// has to spare.
//
// ⚠️ PARTIAL COMPENSATION, BY SQUARE ROOT, ON PURPOSE. Full width-compensation is
// restAspect/aspect ≈ 3.6× at phone aspect — but poses don't USE the full desktop width (the
// subject sits inside the rail-free centre band), so restoring all of it would shrink the scene
// to a third of its height for margin it never had. `√ratio` (≈1.9× at 390×844, ≈1.4× at tablet
// portrait) splits the deficit between the two axes: the subject gives up some height to buy
// back most of its width. Verified live at 390×844 across all three 3D views.
//
// Clamped to ≥ 1 — the lever only ever WIDENS. A wide viewport (ratio < 1) already fits the
// tuned height exactly, and dollying IN would crop it. So on desktop this is the identity, by
// construction rather than by gate.
//
// It rides `tweenTo`'s one `dolly` flag like both siblings: same scaling form, same reasoning —
// on a composed look-at (nodeFraming, cohortFraming) there is no honest radial to move along.
// The aspect is a PARAMETER (the caller reads it off the live camera): this module stays pure,
// and the lever re-resolves with whatever aspect the next pose application sees. A device
// ROTATION alone does not re-frame — resize only writes the projection — and that is accepted:
// the next commit, view switch or rails toggle re-resolves, and holding the old framing for a
// beat beats re-tweening the camera under a gesture the user didn't make.
export const REST_ASPECT = 1600 / 950;
export function aspectFit(pos: THREE.Vector3, target: THREE.Vector3, aspect: number, outPos: THREE.Vector3): void {
  const k = Math.sqrt(Math.max(1, REST_ASPECT / Math.max(0.1, aspect)));
  outPos.subVectors(pos, target).multiplyScalar(k).add(target);
}

// ---- the geo NODE pose ----------------------------------------------------------------------
// The lean raise Globe.focusNode applies when aiming a node to the front: with the UNCAPPED
// lean, every node arrives at the SAME residual elevation (latitude-independent — a tilt cap
// made Helsinki read flatter than Nuremberg, user), which is what lets nodeFraming be ONE
// fixed pose. The two are a CONTRACT: change NODE_RAISE and the framing numbers below must be
// re-solved together.
export const NODE_RAISE = 0.42;
// The node pose (iterated live with the user): node ≈ (0, 6.9, 15.5) after the raise; the
// camera sits slightly above the equator plane ~4.5 units out, and the axis aims above the
// node so its GROUND position rides below the frame's centre and the tall co-located stacks
// grow up from it. ABSOLUTE — deliberately not dollied (see CAM_ZOOM above).
// AIMED 1.7 LOWER on 2026-09-28 (target y 19.5 → 17.8; user: "those elements sit a bit too low in
// the view, the camera needs re-orienting a bit"): the ground line rode the lower third with the
// stacks' mass under the centre and a band of empty sky above them; aiming lower lifts the whole
// field ~80px on the desktop frame so the stacks straddle the centre. The cohort pose moves the
// same amount, being one rung wider on the same contract.
export function nodeFraming(out: CameraFraming): void {
  out.pos.set(0, 4.6, 19.2);
  out.target.set(0, 17.8, 2);
}

// ---- the geo COHORT/provider pose ----------------------------------------------------------
// One rung wider than the node pose (spec Part 4): frames the whole honeycomb stack field of
// a committed city×provider cohort. Rides the SAME Globe lean contract as nodeFraming
// (focusCohort aims the cohort centroid with the NODE_RAISE lift), so like nodeFraming it is
// ABSOLUTE / CAM_ZOOM-dolly-EXEMPT (composed far-up look-at — see the CAM_ZOOM note).
// Seed values tuned live against Falkenstein·Hetzner (the tallest stack field).
export function cohortFraming(out: CameraFraming): void {
  out.pos.set(0, 5.4, 23.5);
  out.target.set(0, 17.1, 2);
}

// ---- the hyper NODE pose: RETIRED (2026-08-13) ------------------------------------------------
// `hyperNodeFraming` flew to a node's own shell point, pulled back along its outward radial. It is
// gone and hyper's node rung delegates to its NETWORK's framing, the way the composition rung
// already did (user, 2026-08-13 — "when a node is selected and i navigate to hyper view, it does
// not correctly focus on the metagraph. It should behave the same as when (only) a metagraph filter
// is selected"). The view's subject is the STRUCTURE: a node there is one bead on a shell, and
// diving onto it loses the shells, the hub and the orbit that say what the bead is part of — the
// same reason the ledger's node rung resolves to the chamber pose. Arriving from geo with a node
// selected made it plainest, since the walk starts at the finest rung: the carried node framed
// itself and the metagraph the user had committed never appeared.
//
// It also carried a mid-transition trap worth remembering if a per-node pose is ever tried again:
// the framing has to read the node's LAYOUT position, never its rendered instance matrix, because
// mid-flight the instance sits in the staging grid (`Globe.hyperWorldPos`, retired with it).
// The nudge below is what answers the click now.

// ---- camera CLOSENESS -----------------------------------------------------------------------
// 0 at/beyond the overview altitude band, 1 at country/node range. The geo surface shaders
// consume it (GeoView's shared closeUniform): the coastal walls tighten to a crisp rim and
// the far-side see-through damps out as the camera closes in.
export const CLOSE_FAR_ALT = 30;
export const CLOSE_NEAR_ALT = 23;
export function closeness(altitude: number): number {
  return THREE.MathUtils.clamp((CLOSE_FAR_ALT - altitude) / (CLOSE_FAR_ALT - CLOSE_NEAR_ALT), 0, 1);
}

// Scratch — module-scope, reused across every framing call (never per-call allocation).
const _out = new THREE.Vector3();
const _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// Hypergraph metagraph-hub framing (Engine.ts:699-707 `_focusFilter` verbatim): camera pulled
// back along the hub's outward radial, offset sideways and lifted, looking at the hub itself.
// `hubLocalPos` is read-only (never mutated); the result is written into `out.pos`/`out.target`.
//
// ⚠️ ONE CLOSENESS NUMBER OVER A FIXED DIRECTION (user, 2026-10-03: "when a metagraph is selected,
// zoom in a bit more"). The offset's DIRECTION — out, a half-step to the side, a lift — is the
// composition, tuned once; `HUB_CLOSE` scales its length alone, so "closer" can never also turn
// the view. 1 was the pose until then (14.5 units out); 0.85 stood the camera 12.3 out, where the
// committed hub and its shells fill the gap between the rails instead of floating in it; 0.75
// (user, 2026-10-04: "make the hyper background a bit more fuzzy, but keep the selected metagraph
// clear; perhaps a bit more zoom can help") stands it 10.9 out — closer, the subject owns more of
// the depth of field's sharp zone and the rest of the hypergraph falls further behind it.
export const HUB_CLOSE = 0.75;
export function hubFraming(hubLocalPos: THREE.Vector3, out: CameraFraming): void {
  _out.copy(hubLocalPos).normalize();
  _side.crossVectors(_up, _out).normalize();
  out.pos
    .copy(hubLocalPos)
    .addScaledVector(_out, 12 * HUB_CLOSE)
    .addScaledVector(_side, -6 * HUB_CLOSE)
    .addScaledVector(_up, 5.5 * HUB_CLOSE);
  out.target.copy(hubLocalPos);
}

// FALLBACK country framing (concentration-based) — used ONLY while the countries topology
// hasn't loaded / a cc it doesn't cover; the real drill pose is countryShape.countryFraming
// (shape-driven, constant-angle). R is the selection's concentration (|mean of node dirs|,
// 0..1): near-co-located selections zoom in subtly. Kept as the honest degraded mode.
export function geoFraming(R: number, out: CameraFraming): void {
  const t = THREE.MathUtils.smoothstep(R, 0.7, 1.0);
  out.pos.set(0, 1.5, THREE.MathUtils.lerp(29, 25, t));
  out.target.set(0, THREE.MathUtils.lerp(10.5, 11.5, t), 2.5);
}

// ---- the Snapshots view's ONE pose, and its ONE commit-time variation -----------------------
// ⚠️ The Snapshots view has exactly ONE camera POSE — `FOCI.ledger`, which every rung on its ladder
// resolves to (the Engine's `ledgerNetwork` delegates to `ledgerOverview`). FIVE framings
// have been tried in this view and all five are RETIRED, which is why the fact is recorded here
// rather than left to be inferred from an empty file:
//
//   · `ledgerLaneNudge` (2026-08-08 → 2026-08-09) TRANSLATED laterally toward the committed lane.
//     The field is FIXED and symmetric, so any lateral move pushes its far end out of frame.
//   · `ledgerNodeFraming` (2026-07-17 → 2026-08-09) zoomed to a chip in its tray. The trays are
//     visual aid — machines filling the chamber; the snapshots are the subjects.
//   · `ledgerFloorFraming` / `ledgerRailFraming` (→ 2026-08-11) predated the two-storey redesign:
//     neither floors nor rails have been focus rungs since, so nothing called them. They outlived
//     their callers by a release because rule 4 keeps a domain export alive as long as its sibling
//     test names it — a green test is not a consumer, so check callers before trusting coverage.
//
// **Don't grow a sixth.** Emphasis in this view is COLOUR — the four dim tiers in
// `scene/objects/dimTiers.ts` carry every commit — plus the one ORBIT below.

// Engine.ts:784 `_updateTween`'s inline ease, lifted verbatim.
export function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

// ---- the COMMIT NUDGE -------------------------------------------------------------------------
// EVERY commit animates the camera, and where the ladder resolves to the pose already held, the
// animation is a NUDGE (user, 2026-08-13 — "we always animate the position but a 'nudge' is allowed
// which means the new pos will be same as old pos"). A finer rung that shares its parent's framing
// used to answer a click with no motion at all, which reads as a dropped input rather than as "you
// are already looking at it" — and there are now several: every ledger rung delegates to the one
// chamber pose, and hyper's node and composition rungs delegate to their network's.
//
// The nudge is a PULSE, not a flight, and the difference is the whole point: it pushes a little way
// toward the pose's own target and eases back to exactly where it started, so the framing the user
// committed is never disturbed. Two consequences the Engine relies on — it runs on its own short
// clock (the smallest member of the navigation clock family), and it must NOT raise `cameraFlying`:
// that dim exists so the scene under the phone's cards can be seen changing, and here nothing does.
/** A pose flight's length (seconds): every committed move and a view switch's camera, flown from the
 *  transition's boundary. The Supply plant lays its pipes once it has landed (`SupplyView`). */
export const FLIGHT_DUR = 1.4;
export const NUDGE_DUR = 0.55; //  seconds
// ⚠️ THE NUDGE ONLY HAS TO BE NOTICED, NOT FELT (user, 2026-08-13 — "make the camera nudge much more
// subtle when pos does not have to change but the selected subject has"). It shipped at 0.04, a 4%
// push toward the subject, which at hyper's orbit distance is a visible lurch: big enough to read as
// the camera moving somewhere and then changing its mind, which is the opposite of the reassurance
// it exists to give. What answers the click is that SOMETHING moved — the eye catches a sub-percent
// shift on a still frame — so the amplitude is set at the low end of visible, and the 0.55s clock
// does the rest of the work.
export const NUDGE_AMP = 0.018; //  peak push, as a fraction of the way toward the pose's target (0.012 until user 2026-11-01: "a little bit bigger")
// Two poses are "the same" within this fraction of the ORBIT DISTANCE — relative, because the views
// sit an order of magnitude apart in scale, and because a move too small to see is one the nudge
// should replace rather than one the epsilon merely forgives.
export const NUDGE_SAME = 0.004;

/** Is the destination the pose the camera already holds — so this commit gets a nudge, not a flight? */
export function isSamePose(
  fromPos: THREE.Vector3,
  fromTgt: THREE.Vector3,
  toPos: THREE.Vector3,
  toTgt: THREE.Vector3,
): boolean {
  const eps = NUDGE_SAME * Math.max(fromPos.distanceTo(fromTgt), 1);
  return fromPos.distanceTo(toPos) <= eps && fromTgt.distanceTo(toTgt) <= eps;
}

/** The nudge's shape: how far toward the target the camera sits at time `t` (0..1), as a fraction.
 *  Zero at BOTH ends with zero slope there, peaking at NUDGE_AMP halfway — so it composes onto a
 *  resting pose without a start or a landing of its own, and t=1 restores that pose exactly. */
export function nudgeMix(t: number): number {
  const s = Math.sin(Math.PI * THREE.MathUtils.clamp(t, 0, 1));
  return NUDGE_AMP * s * s;
}

// ---- THE FLIGHT PATH -------------------------------------------------------------------------
// (user, 2026-09-29: a geo country click "has a sharp curve", and provider → country "first goes
// in the opposite direction before zooming out … just move the camera where it needs to go".)
// The tween used to lerp the camera POSITION and the TARGET as two straight lines. Between an
// overview and a close pose that end-loads the turn — the aim swings by |Δtarget| / distance, and
// the distance collapses in the last third — and between two close poses with different targets
// it can bring the camera in and back out within one flight. So a flight moves the ORBIT:
//   • the DIRECTION (target → camera) slerps, so the view turns at an even rate;
//   • the DISTANCE is geometric, r0^(1−e)·r1^e — monotone, so a flight zooms ONE way, and even
//     to the eye, which reads zoom as a ratio;
//   • the TARGET is paced by the distance, s = (r − r0)/(r1 − r0): its screen speed goes as
//     Δtarget / r, so it travels while the camera is far out and settles as the camera closes in
//     (zooming in), or waits for the camera to back out before it moves (zooming out) — the pan
//     reads even rather than sweeping the ground past a camera already close to it.
// At e = 0 and e = 1 it is exactly the two poses, so the nudge still composes on top unchanged.
// Zero allocation: module scratch only, written into the caller's out-vectors.
const _d0 = new THREE.Vector3();
const _d1 = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
/** Below this relative gap two distances count as equal, and the target falls back to an even pace. */
const ORBIT_SAME_R = 1e-6;

export function orbitLerp(
  fromPos: THREE.Vector3,
  fromTgt: THREE.Vector3,
  toPos: THREE.Vector3,
  toTgt: THREE.Vector3,
  e: number,
  outPos: THREE.Vector3,
  outTgt: THREE.Vector3,
): void {
  _d0.subVectors(fromPos, fromTgt);
  _d1.subVectors(toPos, toTgt);
  const r0 = _d0.length();
  const r1 = _d1.length();
  // A degenerate orbit (camera on its target) has no direction to slerp — the straight line is
  // the only honest path.
  if (r0 < 1e-9 || r1 < 1e-9) {
    outTgt.lerpVectors(fromTgt, toTgt, e);
    outPos.lerpVectors(fromPos, toPos, e);
    return;
  }
  const r = Math.pow(r0, 1 - e) * Math.pow(r1, e);
  const s = Math.abs(r1 - r0) > ORBIT_SAME_R * Math.max(r0, r1) ? (r - r0) / (r1 - r0) : e;
  outTgt.lerpVectors(fromTgt, toTgt, s);
  _d0.divideScalar(r0);
  _d1.divideScalar(r1);
  const angle = _d0.angleTo(_d1);
  _axis.crossVectors(_d0, _d1);
  if (_axis.lengthSq() < 1e-12) {
    // Parallel: nothing to turn. Opposite: any axis perpendicular to the direction is a shortest
    // turn — prefer world-up's, so a half-turn swings over the side rather than through the pole.
    if (angle > 1e-6) {
      _axis.crossVectors(_d0, _up);
      if (_axis.lengthSq() < 1e-12) _axis.set(1, 0, 0).cross(_d0);
    }
  }
  if (angle > 1e-9 && _axis.lengthSq() >= 1e-12) {
    _q.setFromAxisAngle(_axis.normalize(), angle * e);
    _d0.applyQuaternion(_q);
  }
  outPos.copy(_d0).multiplyScalar(r).add(outTgt);
}

/**
 * THE HONEST DESTINATION (user, 2026-09-29: provider → country "first goes in the opposite
 * direction"). The frame loop clamps the camera AFTER the tween writes it — OrbitControls holds
 * the camera→target distance inside [min, max] on `update()`, then the Engine holds geo's
 * altitude from the origin (`viewPolicy.minCamAlt`). A pose past those floors therefore never
 * lands: the flight dives toward it until a clamp catches the camera mid-flight and pushes it
 * back out (measured on Germany's country pose: distance walled at 12 halfway through, altitude
 * 24.1 → 24.6 → 24.4 → 27.9). Resolving the destination through the SAME clamps in the SAME
 * order first means the flight ends where the camera is held anyway — the settled pose is
 * byte-identical to before, only the path changes. In place on `pos`.
 */
export function clampPose(
  pos: THREE.Vector3,
  tgt: THREE.Vector3,
  minDist: number,
  maxDist: number,
  minAlt: number | null,
): THREE.Vector3 {
  _d0.subVectors(pos, tgt);
  const r = _d0.length();
  if (r > 1e-9 && (r < minDist || r > maxDist)) {
    _d0.setLength(THREE.MathUtils.clamp(r, minDist, maxDist));
    pos.copy(tgt).add(_d0);
  }
  if (minAlt != null && pos.lengthSq() < minAlt * minAlt) pos.setLength(minAlt);
  return pos;
}

// ---- the History view's FOCUS LEAN ----------------------------------------------------------
// The trends view owns ONE pose, `FOCI.trend`, with ONE state-keyed variation — this — which is
// because camera principle 2 says view emphasis moves the STRUCTURE, and a second pose is a second thing the
// reader has to learn. The structure already answers a plane click (`domain/trendStack.stackPoses`
// RE-DEALS the deck: the focused plane takes first place and the planes ahead of it slide back);
// this is the camera's share of that one gesture — it leans IN while a focus stands and back out
// when it clears, keyed on the STATE, so every rung of `LADDERS.trend` inherits it by delegating to
// the resting pose.
//
// ⚠️ THE GEOMETRY IS LAYOUT DATA, NEVER A RENDERED TRANSFORM (rule 6). `depth` is the stack's
// own `FOCUS_LEAN`, through `domain/trendStack.focusDepth(ids, focus, scroll)`, which the Engine
// reads from the published roster, the committed focus and the paging scroll — never
// off a projected plane or a scene matrix. It is a PARAMETER for the same reason `aspectFit` takes
// the aspect: the stack's spatial grammar lives in its own module, the camera's lean lives here,
// and neither imports the other. Zero depth contributes exactly nothing, so the unfocused pose is
// `FOCI.trend` untouched — and that is the answer in THREE cases, not one: no focus, a focus on a
// network the roster does not carry, and a focus the visible window no longer holds (paged,
// re-ranked or re-filtered away — nothing is re-dealt there).
//
// ⚠️ AND IT IS A PUSH ALONG THE VIEW AXIS, not an orbit. The whole proposition of this view is that
// the planes present FLAT-ON — they host real text, and the projector writes a translate and a
// uniform scale with no rotation term precisely so that text stays crisp. A lean that changed the
// forward direction would skew the charts it exists to emphasise. So the target is untouched and
// the position slides straight down the axis toward it, which also leaves the pose composable with
// all three global levers (they scale (pos − target) about the target).
//
// The camera closes by a QUARTER of `FOCUS_LEAN` — about 2% apparent growth. The RE-DEAL carries
// the emphasis (the focused card takes first place); the lean is the commit's acknowledgement, the
// one thing that still answers a click on the card that is ALREADY in front. It was a full
// `FOCUS_LEAN` while the planes were small — once the front plane was sized to fill the free canvas (user, 2026-09-19:
// "larger"), a full push drove the focused plane ~50px under each rail. Emphasis has to fit the
// room the rails leave it.
export const TREND_FOCUS_PUSH = 0.25;

/** Place the History camera `distance` back from its target along the pose's own axis — the
 *  WIDTH FIT (2026-09-26). `distance` is `trendStack.fitDistance()`, the one number at which the
 *  front card spans its share of the free band; the axis is `FOCI.trend`'s, so the pitch and the
 *  aim are untouched and only how far back the camera stands is decided here. Composed BEFORE
 *  `trendFocusPush` and flown with `dolly: false`: the three global levers all scale (pos − target)
 *  about the target, which is exactly what this already decided, so they are exempt for this pose
 *  — not because its target is a composed look-at (the nodeFraming exemption) but because its
 *  subject has a pixel width and the fit is exact where the √ aspect law is a compromise.
 *  Safe with `outPos === pos`. */
export function trendFit(pos: THREE.Vector3, target: THREE.Vector3, distance: number, outPos: THREE.Vector3): void {
  _out.subVectors(pos, target); // the backward axis, read BEFORE outPos is written (in-place safe)
  const d = _out.length();
  if (d > 1e-6) outPos.copy(target).addScaledVector(_out, distance / d);
  else outPos.copy(pos);
}
// ---- the PLANT'S FIT (2026-12-07) ---------------------------------------------------------
// The Supply plant's resting pose is History's species: ONE number decides how far back the camera
// stands, and it is the one at which the subject fills its share of the free band (user, 2026-12-07:
// "fit the plant" — tuned at 1700px, the plant ran under the explorer at 1268). The subject is a 3D
// box, not a card, so the distance is SOLVED: the box's eight corners are projected through the
// pose's lens, and the camera stands where the box spans `PLANT_FIT` of the band, horizontally (the
// gap between the rails, `gatherLayout.railGapPx`) and vertically (the band between the top bar and
// the vitals band).
// THE CAMERA RESTS LEVEL AND THE FRAME SHIFTS (user, same day: "check all tubes and lines … ensure they
// are perfectly horizontal or vertical"): the plant's pipes are exact, but a camera pitched down leans
// every vertical toward a vanishing point under the plant, the further from the middle the more. So
// the camera keeps the view from above (`PLANT_RISE`, its height over the plant per unit of distance)
// and `FOCI.supply`'s heading, but looks LEVEL, and the plant is brought to the band's middle by a vertical
// LENS SHIFT (the architect's shift lens) — the returned px, which the Engine applies as a view
// offset (`viewPolicy.levelLens`). Verticals stay vertical and horizontals across the view
// horizontal, at every width.
// Flown with `dolly: false`, like History's fit: the three global levers scale (pos − target) about
// the target, which is what this decides — and the rails-hidden lean is here as the band's width.
// ⚠️ LAYOUT DATA (rule 6): the box is the layout's (`SupplyView.fitBox`), never a rendered transform.
export const PLANT_FIT = 0.94;
/** A HOLDER'S SHARE OF THE BAND (user, 2026-12-07: "when we navigate holders, focus the camera on the
 *  container"): the same fit over the holder's column, both rows high (`SupplyView.holderBox`), short of
 *  the band so the columns either side stay in the frame and say where in the plant it stands (0.7 until
 *  2026-12-08 — user: "zoom out a bit, its too close now"). */
export const HOLDER_FIT = 0.52;
/** THE PHONE'S HOLDER FRAMING (user, 2026-12-08: "On phone mode, the camera does not zoom on the
 *  container when a holder is selected"): the tall plant's level camera, on `FOCI.supplyTall`'s heading
 *  with no rise, fitted to the holder's ROW — its liquid and staked tanks side by side — at this share
 *  of the band. A portrait screen binds on width, and the names stand beside the tanks, so the row
 *  takes most of it. */
export const HOLDER_FIT_TALL = 0.7;
/** HOW HIGH OVER THE PLANT'S MIDDLE THE CAMERA STANDS, per unit of its distance: the view from above
 *  the tuned pose had (~15°, user 2026-12-07: "I don't like the lower angle" of ~8°), kept by a level
 *  camera and a lens shift. */
export const PLANT_RISE = 14.1 / 52.5;
/** Stand the camera LEVEL on `pos`→`target`'s heading, `rise` (`PLANT_RISE` by default; the phone's
 *  level plant takes 0) over the box's middle per unit of distance, facing the box's middle (x; the target's z), at the distance where the box spans
 *  `fit` (`PLANT_FIT` by default) of the band (`bandW` × `bandH` px, the canvas `viewH` px tall, the lens `fovDeg`
 *  vertical). Writes `outPos` and `outTarget` (level with the camera) and returns the LENS SHIFT, in
 *  px down, that centres the box vertically. */
export function plantFit(
  pos: THREE.Vector3, target: THREE.Vector3, box: { min: readonly number[]; max: readonly number[] },
  fovDeg: number, bandW: number, bandH: number, viewH: number, outPos: THREE.Vector3, outTarget: THREE.Vector3,
  fit: number = PLANT_FIT, rise: number = PLANT_RISE,
): number {
  const hx = pos.x - target.x, hz = pos.z - target.z, hd = Math.hypot(hx, hz);
  if (!(hd > 1e-6)) { outPos.copy(pos); outTarget.copy(target); return 0; }
  const bx = hx / hd, bz = hz / hd; // the horizontal backward axis; right = (bz, 0, −bx), up = +y
  const tx = (box.min[0] + box.max[0]) / 2, ty = (box.min[1] + box.max[1]) / 2, tz = target.z;
  const s = Math.max(1, viewH) / (2 * Math.tan((fovDeg * Math.PI) / 360));
  const spanW = fit * Math.max(1, bandW), spanH = fit * Math.max(1, bandH);
  // The box's projected extent from a camera `d` back: [minX, maxX, minY, maxY] px, null if behind.
  const ext = (d: number): [number, number, number, number] | null => {
    const cx = tx + bx * d, cy = ty + rise * d, cz = tz + bz * d;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const vx = (i & 1 ? box.max[0] : box.min[0]) - cx, vy = (i & 2 ? box.max[1] : box.min[1]) - cy, vz = (i & 4 ? box.max[2] : box.min[2]) - cz;
      const z = -(vx * bx + vz * bz); // depth along the forward axis
      if (z <= 0.1) return null;
      const px = ((vx * bz - vz * bx) / z) * s, py = (vy / z) * s;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return [x0, x1, y0, y1];
  };
  const fits = (d: number): boolean => {
    const e = ext(d);
    return e != null && e[1] - e[0] <= spanW && e[3] - e[2] <= spanH;
  };
  let lo = 1, hi = 4096;
  if (fits(lo)) hi = lo;
  else for (let k = 0; k < 48 && hi - lo > 1e-3; k++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
  const e = ext(hi)!;
  const cy = ty + rise * hi;
  outTarget.set(tx, cy, tz);
  outPos.set(tx + bx * hi, cy, tz + bz * hi);
  return -(e[2] + e[3]) / 2;
}
/** Lean the settled trends pose in toward a focused plane. `depth` is `trendStack.focusDepth()`;
 *  0 means no focus and writes `pos` through unchanged. Safe with `outPos === pos`. */
export function trendFocusPush(pos: THREE.Vector3, target: THREE.Vector3, depth: number, outPos: THREE.Vector3): void {
  _out.subVectors(target, pos); // the forward axis, read BEFORE outPos is written (in-place safe)
  const d = _out.length();
  const push = depth * TREND_FOCUS_PUSH;
  outPos.copy(pos);
  if (d > 1e-6 && push !== 0) outPos.addScaledVector(_out, push / d);
}

/** HOW FAR A FINGER'S VERTICAL TRAVEL SLIDES THE CAMERA (`viewPolicy.pitchLocked`, a touch drag): the
 *  world height `dyPx` of screen covers at the look-at's distance — so the scene follows the finger
 *  one to one — as a rise of the camera and its target together: a finger moving DOWN brings the
 *  scene down, so the camera rises. The target's height `y` never leaves [`lo`, `hi`] (the subject's
 *  own span, layout data), so the scene cannot be pushed off the screen. */
export function panRise(dyPx: number, dist: number, fovDeg: number, viewH: number, y: number, lo: number, hi: number): number {
  if (!(viewH > 0)) return 0;
  const rise = (dyPx * 2 * dist * Math.tan((fovDeg * Math.PI) / 360)) / viewH;
  return Math.min(hi, Math.max(lo, y + rise)) - y;
}
