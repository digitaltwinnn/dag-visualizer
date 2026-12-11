// THE SUPPLY PLANT'S LOOK: one plain constant (the look convention of `src/engine/CLAUDE.md`), read by every
// adapter that draws the plant — `views/SupplyView.ts` and the plant's objects here. Pinned by
// `plantLook.test.ts`.

/** THE PLANT'S LOOK — every level a material starts from, before the view alpha and the emphasis.
 *  Opacities unless named otherwise. `glassBody`/`glassRim`/`glassPow` are the vessel's glass (its
 *  flat body, how far it firms at a grazing angle, and how late — the `Paper` pair is the light
 *  ground's, heavier, because there the glass is ink on a bright page and on dark it is added light); `fill`/`frost` its contents (liquid,
 *  and the denser frozen stake), `paperFill` the gain both take on the light ground (there the liquid
 *  is ink and needs the body), `diffuse` how much of the lit colour the contents keep on dark (the
 *  rest is `emissive`, their own glow, so the level reads the same under any rig), `cap` the surface
 *  disc, `backPaper` the share of the focus row's step back a unit takes on the light ground (user,
 *  2026-12-08: "reduce the fade/dim effect a bit in light mode" — there the dimmed glass and pipes went
 *  nearly to the page), `capLift` how far the disc is lifted toward the pale end, `frozen` how far the stake is (`frozenPaper` on the light ground, where the rind darkens its edges instead of whitening them) and
 *  `thaw` how far its unbonding band comes back toward liquid, `trim` the base and the rim band,
 *  `edge` the rim hairlines, `scale` the
 *  scale marks (one per round step of $DAG), and `inset` how much of the vessel's radius the contents fill. `plate` is the gain a MEASURED ZERO's film takes
 *  on its fill: a plate is drawn, at the film's thickness and muted, so it never reads as the empty
 *  shell of a tank still being read (rule 10).
 *  THE FROZEN STAKE: `glint`/`gloss` the strength and tightness
 *  of the highlight the rig's key lays down each vessel; `rindFrozen`/`rindPow` the Fresnel
 *  skin on the frozen block; `rough`/`roughFrozen` the contents' roughness, `coat` the
 *  stake's clear coat, `env`/`envPaper` how much of the studio env the contents and metal mirror;
 *  `metal`/`trimRough` the base and band. */
export const PLANT_LOOK: Readonly<{
  glassBody: number; glassRim: number; glassBodyPaper: number; glassRimPaper: number; glassPow: number;
  glint: number; glintPaper: number; gloss: number;
  rindFrozen: number; rindPow: number;
  rough: number; roughFrozen: number; coat: number; env: number; envPaper: number; metal: number; trimRough: number;
  fill: number; frost: number; paperFill: number; diffuse: number; emissive: number;
  backPaper: number; cap: number; capPaper: number; capLift: number; capLiftPaper: number; frozen: number; frozenPaper: number; thaw: number; trim: number;
  edge: number; scale: number; inset: number; plate: number;
  fit: number; fitPaper: number;
  pipe: number; tubeLit: number; tubeBody: number; tubeRim: number; tubeBodyPaper: number; tubeRimPaper: number; rideLightPaper: number; tubeR: number; machine: number; pick: number; idle: number;
  unbonding: number; wakeS: number; pulseS: number; pulse: number;
  ring: number; shine: number; ringPaper: number; shinePaper: number; arrive: number;
  inkTint: number; inkTintPaper: number; pipeTint: number;
}> = {
  glassBody: 0.01, glassRim: 0.18, glassBodyPaper: 0.03, glassRimPaper: 0.5, glassPow: 3,
  // The glint on dark halved (user, 2026-12-11, of the review's "the glint reads as a white rod down every
  // vessel, the brightest thing in an empty tank"): 0.6 to 0.3. Paper's is a pale stroke on a pale page.
  glint: 0.3, glintPaper: 0.8, gloss: 260,
  rindFrozen: 0.75, rindPow: 3,
  rough: 0.16, roughFrozen: 0.38, coat: 1, env: 0.2, envPaper: 0.15, metal: 0.4, trimRough: 0.65,
  fill: 0.6, frost: 0.8, paperFill: 1.6, diffuse: 0.3, emissive: 0.5,
  // ON PAPER THE SURFACE IS SOLID (user, 2026-12-08: "the liquid in the tanks should be more solid in
  // light mode, in the almost empty tanks i see too much of the dark bottom", and "why is the metagraph
  // fill so shiny on top while others are not?"): a translucent disc let the base show through a thin
  // film and the fill's glossy top mirror the studio env white at some angles. Opaque, it is the one
  // face the liquid shows from above, at every level and angle alike.
  // Its colour stays the accent's: lifted toward the paper's pale end it went grey (`capLiftPaper`).
  backPaper: 0.75, cap: 0.55, capPaper: 1, capLift: 0.3, capLiftPaper: 0.08, frozen: 0.8, frozenPaper: 0.3, thaw: 0.5, trim: 0.3,
  edge: 0.3, scale: 0.35, inset: 0.93, plate: 0.35,
  // THE FOCUS LIGHTS THE VESSEL, NEVER ITS CONTENTS (user, 2026-12-06: "instead of highlighting the
  // contents of the container (gets too bright) highlight the container instead (outer rims etc)"):
  // `ring` what the rim hairlines, the base and the rim band gain at full focus (× their own level),
  // `shine` what the glass's grazing rim gains. The contents keep their resting glow. Dark takes less
  // than paper (user, 2026-12-07: "In dark mode, the highlight is a little bit too bright"): a lit rim
  // is emitted light there and blooms, while on paper the same lift is ink competing with the page.
  ring: 1.5, shine: 1, ringPaper: 2.2, shinePaper: 1.4,
  // `arrive` what a bead ENTERING a tank lends its rim, outline and grazing glass at its start (user,
  // 2026-12-06: "When a bead enters the container highlight/flash the container (same principle as
  // when it hits the fees circle)"), fading over `PORT.flashS` like the Fees port's light.
  arrive: 2.2,
  // `tubeLit` what a lit pipe's glass BODY gains at full focus (the tube fills with its colour: its
  // opacity is already near 1 at rest, so opacity alone cannot highlight it),
  // `pipe` a pipe's opacity, `machine` a port's glass face, `pick` the pick proxy's
  // thickness around a pipe (world units).
  // `fit` / `fitPaper` what a FITTING's glass body (a tee's sleeves, an elbow) holds over its pipe's
  // (user, 2026-12-07: "give the connecting elements subtle bit of extra fill"), so a joint reads as
  // a part of the line, not more of the same tube.
  fit: 0.07, fitPaper: 0.07,
  pipe: 0.8, tubeLit: 0.3, tubeBody: 0.05, tubeRim: 0.75, tubeBodyPaper: 0.48, tubeRimPaper: 0.78, rideLightPaper: 0.45, tubeR: 0.13, machine: 0.16, pick: 0.45,
  // `idle` the gain an idle valve pair's lines take (no beads on it, no release for `wakeS` seconds).
  idle: 0.6,
  // `unbonding` the unbonding compartment's opacity (over the frost tone), `wakeS` how long a valve
  // stays awake after a release, `pulseS` how long a delegation's or a withdrawal's pulse lasts, and
  // `pulse` how far it lifts the outline or the compartment at its start.
  unbonding: 0.7, wakeS: 2, pulseS: 1.2, pulse: 1.4,
  // THE ACCENT IS THE $DAG'S, THE PLANT IS NEUTRAL (user, 2026-12-07: "there is a lot of cyan in the
  // view; what could we do to make it look a bit less monotone?"). The glass, the bases and rims, the
  // idle pipes, the measuring marks and the two circles stand in the muted ink taken `inkTint` of the
  // way toward the structure ink; the liquid, the beads, Issued's epoch fill and whatever is focused
  // (a hovered or committed tank's vessel, a lit pipe) keep the accent.
  inkTint: 0.22, inkTintPaper: 0.35,
  // The plain pipes keep more of the accent than the vessels (user, same day: "bit more cyan back on
  // the pipes"): `pipeTint` of the way from the muted ink to the structure ink. One colour for every
  // plain pipe: an Issued-side accent over neutral fee pipes was tried and undone (user, 2026-12-08: "it
  // does not add much value"). ON PAPER THE PIPES ARE THE ACCENT ITSELF (user, 2026-12-08: "in light mode,
  // the pipes are too dark green/gray; should be more vivid cyan"): the page's cyan (`SceneColors.core`)
  // at rest and lit, the body doing the emphasis; a mix with the muted ink read as grey-green there.
  // Its body is PALE: `tubeBodyPaper` / `tubeRimPaper` were 0.62 / 0.95 until the user asked for the
  // pipes "more lighter still" (2026-12-10: 0.4 / 0.7), then "slightly increase pipes again" (same day:
  // 0.48 / 0.78) — the same cyan, less of it, a bead still deeper than its pipe.
  pipeTint: 0.5,
  // `rideLightPaper`: ON PAPER A TUBE A BEAD RIDES GIVES UP this share of its body and rim (user,
  // 2026-12-11: "On light mode, the beads are difficult to see because the tubes are dark; can when a bead
  // animates can we lighten the pipes a bit and make the beads vibrant color?"), eased in and out with the
  // emphasis rate, so the bead, solid in the scene's own colour, runs through pale glass. The header its bead
  // runs along lightens with it (`plantLayout.rideHeader`). Dark keeps its tubes: there a bead is light.
};

/** THE LOOK ON ONE GROUND: every number of `PLANT_LOOK` that has a paper twin, resolved for the ground in
 *  hand — the dark number, or its `…Paper` twin. The view resolves it once per theme flip
 *  (`SupplyView._restyle`, event-time) into the one row it keeps, so no frame asks which ground it is on.
 *  `body` is the contents' gain (`paperFill` on paper), `back` the share of the focus row's step back
 *  (`backPaper` on paper), `rideLight` what a ridden tube gives up (none on dark). */
export interface PlantGround {
  glassBody: number; glassRim: number; glint: number; env: number;
  body: number; cap: number; capLift: number; frozen: number;
  ring: number; shine: number; back: number; inkTint: number;
  fit: number; tubeBody: number; tubeRim: number; rideLight: number;
}

/** Resolve `PLANT_LOOK` for the ground into `out` (reused: rule 5's habit, though this runs at event time). */
export function plantGround(light: boolean, out: PlantGround): PlantGround {
  const L = PLANT_LOOK;
  out.glassBody = light ? L.glassBodyPaper : L.glassBody;
  out.glassRim = light ? L.glassRimPaper : L.glassRim;
  out.glint = light ? L.glintPaper : L.glint;
  out.env = light ? L.envPaper : L.env;
  out.body = light ? L.paperFill : 1;
  out.cap = light ? L.capPaper : L.cap;
  out.capLift = light ? L.capLiftPaper : L.capLift;
  out.frozen = light ? L.frozenPaper : L.frozen;
  out.ring = light ? L.ringPaper : L.ring;
  out.shine = light ? L.shinePaper : L.shine;
  out.back = light ? L.backPaper : 1;
  out.inkTint = light ? L.inkTintPaper : L.inkTint;
  out.fit = light ? L.fitPaper : L.fit;
  out.tubeBody = light ? L.tubeBodyPaper : L.tubeBody;
  out.tubeRim = light ? L.tubeRimPaper : L.tubeRim;
  out.rideLight = light ? L.rideLightPaper : 0;
  return out;
}
