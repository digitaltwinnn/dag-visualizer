// THE SUPPLY VIEW'S PLANT — the tanks, the bracket footprints and the scale lines (2026-12-02; the
// vessels' look is design round 1's, 2026-12-03). The design is the spec's "The plant" and "Encodings"
// (docs/superpowers/specs/2026-12-01-supply-view-design.md); every position and size is
// `domain/plantLayout.ts`'s, so this module draws a layout and decides none of it.
//
// EVERY TANK IS THE SAME SIZE AND THE LEVEL IS ITS SHARE of the ledger supply, one scale on both
// planes — a full tank is the WHOLE supply (user, 2026-12-08), so the level is the share itself,
// and a measuring mark on each vessel's glass at each round step of $DAG, its amount beside it (`scaleMarks`). `levelOf`: a share under
// the film's minimum is drawn at the film, and the readout states the real figure.
//
// GLASS AND LIQUID (design round 1, user 2026-12-03: "glass and liquid", then option C, then the round
// vessel). Every tank is ONE round glass vessel on a base with a rim band (`vesselGlass`: a clear body
// that firms toward the sides seen at an angle, so the vessel reads without an outline). What it holds
// says the KIND: LIQUID is the accent, translucent, under a paler surface disc; STAKED is the same
// $DAG FROZEN — the accent lifted toward the pale end of the ground, denser, no lid; its UNBONDING
// band, at the top of the block, is halfway back to liquid (it is thawing); Locked is the staked
// tank's frozen block with a padlock printed on its glass (user, 2026-12-06: "Locked as a tank like
// staked"; its closed lid is gone). A bracket draws nothing of its own: its column, the two shelves and its name at the foot
// say it.
//
// PLAIN LIGHT, FROZEN MATERIAL (round 1's lighting; user 2026-12-03: "simple lights and it's the
// material (not all, just the staked ones) that should look frozen"). The plant's rig row is neutral.
// Every vessel's GLASS takes one GLINT down its near wall from the rig's key direction (the one
// vector, handed in by reference) and its contents are glossy, mirroring the studio env the chips use.
// Only the STAKED CONTENTS are frozen — a near-white block; the glass is the same clear glass on
// every vessel (frost on the wall was built and removed the same day: it read as dirt). The block
// sits under a clear coat and wears a RIND, the glass's Fresnel skin, that whitens its edges on dark
// and deepens them on paper. The base and rim band are lit metal. The STAGE LIGHT is claimed for the
// subject TANK (hovered, else committed): a pool on one vessel.
//
// ⚠️ A TANK WITH NO READING SOURCE IS NOT ON THE STAGE. With the holder groups read every tank has
// one; without them (their reads failed wholesale) only three do — Community (all of circulated
// supply), Community staked (the whole staked plane) and Locked — and with DAGScan's labels
// unavailable the label-borne tanks (Exchanges, Bridge, Team Foundation) fold into Community and
// leave the stage. `setLevels` is the one door: a tank absent from its map is hidden,
// unpickable and unlabelled; a tank present with `null` stands EMPTY, its shell only, while its
// reading is acquired (rule 10: never a number it does not have). A tank whose reading is a measured
// ZERO is a PLATE: its film drawn muted, so it never looks like a tank not yet read — except a STAKED
// tank, which at a measured zero LEAVES THE STAGE with its valve pair (`plantLayout.tankOnStage`, user
// 2026-12-04): nothing is staked there, so there is no tank to lock into. Its slot stays. A level
// moves only when a reading lands — it is set, never eased toward a value nobody measured; a plate
// becomes a tank when its next reading is above zero.
//
// The brackets and the scale lines are drawn for every column from the start: they are the plant's
// frame, and they say where the groups will stand.
//
// EMPHASIS rides the dim vocabulary (`FOCUS_ROWS.supply`): the subject — the hovered part, else the
// committed one — keeps its presence and takes the `boost`; its bracket frame stays lit as its
// ancestor; everything else steps back by `back`. Eased at the one shared rate (`emphasisK`).
//
// THE PIPES AND THE BEADS (Task 10). Every pipe of the layout is one plain line in the structure ink —
// a fee line in its network's identity hue (the hues are plain data from the Engine,
// `setSceneColors`) — with an invisible, thicker PICK PROXY along each segment (a hairline is a poor
// ray target; the bracket slabs' device): a mint drop or a fee line picks as its part, the mint and
// burn headers as the deck, a valve's run as its valve. The mint PUMP (a box at the
// header's start) and the FLARE (a cone at the burn header's end) are stand-ins, both picking the deck.
// The BEADS are one `BeadFlow` (the accounting, `domain/beads.ts`) drawn by one `BeadPool`; `release`
// takes a global's events (`src/data/supplyEvents.ts`) and releases ONE bead per event on its pipe
// (a bead is an event, never an amount; the amounts are the cards'). Under a committed FILTER that network's fee line and its
// beads keep full strength and every other fee line steps back by the row's `dim`; the mint is
// unaffected (its pipes are no network's).
//
// THE STAKING VALVES (Task 18). A lock runs FROST beads down its bracket's `lock.<tank>` valve, a
// snapshot's unlock, and the rewards it pays an unstaking wallet, each run one up `payout.<tank>` (the
// snapshot's own records, `supplyEvents.stakingEvents`). Every valve line stands DIM (`PLANT_LOOK.idle`) while idle and wakes to
// full strength while beads ride it or within `PLANT_LOOK.wakeS` of a release, eased in `update`. A
// DELEGATION moves no $DAG: its event pulses its bracket's staked tank OUTLINE for `pulseS`; a
// WITHDRAWAL pulses the tank's UNBONDING COMPARTMENT — the thin band at the top of a staked tank's fill
// whose height is the group's unbonding share of that tank (`setUnbonding`, from the holders reading
// and DAGScan's queue; not drawn while that reading is absent or zero, so with the queue unread
// Community's has none — NO SIGNAL), or the outline when no compartment stands. The pulses are one
// bounded timer per group in typed arrays. A level never moves on an event: a lock wakes its valve,
// and the tank's level moves when the next holders reading lands (rule 10). Reduced motion: the Engine
// releases nothing, so nothing wakes or pulses.
//
// ⚠️ IT NEVER WRITES ITS ROOT'S `visible` (rule 6): the Engine owns it, from
// `viewPolicy.show.supplyPlant`. A tank's own group, a fill or a pick slab is this module's to show
// or hide.

import * as THREE from "three";
import { FOCUS_ROWS, emphasisK } from "../../domain/dimModel";
import { STAGE_LIGHTS } from "../../domain/stageLight";
import { BeadFlow, feePace, ridePace } from "../../domain/beads";
import { ENTRY_FALL, entryStep } from "../../domain/entryBeat";
import { layAt, laySegments, segmentsNear } from "../../domain/pipeLay";
import { smooth } from "../../domain/nodeLayout";
import { FLIGHT_DUR } from "../../domain/cameraRig";
import {
  FILM_MIN, FITTING_R, ELBOW_REACH, IO_PORT, isHolderSide, rideEnd, elbowSplit, entryStarts, containerStakeOf, SCALE_MARKS_MAX, UNLISTED_FEE_LINE, bracketOf, feeLineDimmed, feeLineOfNet, feeNetOf, isBracketId, isCommunityLine, isPlantSubject, layoutPlant, levelOf, pipeLength, pipeLit, pipeSide, litTerminals, TANK_BASE, pipeSubject, pipeTanks, tankOfSubject, roundPath, trimAtTees, PIPE_BEND, scaleMarks, tankOnStage, valveTankOf,
  type BracketFrame, type BracketId, type PlantSide, type LabelId, type PartId, type PipeId, type PlantArrangement, type PlantId, type PlantLayout, type RideId, type TankSlot, type Vec3,
} from "../../domain/plantLayout";
import { isLightGround, structureInk, type SceneColors } from "../../sceneColors";
import type { PickDescriptor } from "@/src/data/types";
import type { LiquidTank } from "@/src/data/supplyFacts";
import type { SupplyEvent } from "@/src/data/supplyEvents";
import { BEAD_LOOK, BeadPool } from "../objects/BeadPool";
import { FadeSet } from "../objects/FadeSet";
import { joinBloom } from "../SceneContext";
import { disposeSign, makeLiveSign, makeLock, makePanel, makeSign, setPanelText, setSignText, retintSign, wordInk } from "../objects/PlantSign";
import { panelWords, type TankReading } from "@/src/data/supplyStocks";
import { plantSceneName } from "@/src/data/plantNames";
import { compactNumber } from "@/src/util/format";
import { epochProgress, type EpochClock } from "@/src/data/supplyStaking";
import { ageWords } from "@/src/util/relativeAge";
import type { StageLight } from "../objects/StageLight";
import type { SceneView } from "./SceneView";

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
  pipe: number; tubeLit: number; tubeBody: number; tubeRim: number; tubeBodyPaper: number; tubeRimPaper: number; tubeR: number; machine: number; pick: number; idle: number;
  unbonding: number; wakeS: number; pulseS: number; pulse: number;
  ring: number; shine: number; ringPaper: number; shinePaper: number; arrive: number;
  inkTint: number; inkTintPaper: number; pipeTint: number;
}> = {
  glassBody: 0.01, glassRim: 0.18, glassBodyPaper: 0.03, glassRimPaper: 0.5, glassPow: 3,
  glint: 0.6, glintPaper: 0.8, gloss: 260,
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
  // `pipe` a pipe line's opacity, `machine` the pump's and the flare's, `pick` the pick proxy's
  // thickness around a pipe (world units).
  // `fit` / `fitPaper` what a FITTING's glass body (a tee's sleeves, an elbow) holds over its pipe's
  // (user, 2026-12-07: "give the connecting elements subtle bit of extra fill"), so a joint reads as
  // a part of the line, not more of the same tube.
  fit: 0.07, fitPaper: 0.07,
  pipe: 0.8, tubeLit: 0.3, tubeBody: 0.05, tubeRim: 0.75, tubeBodyPaper: 0.62, tubeRimPaper: 0.95, tubeR: 0.13, machine: 0.16, pick: 0.45,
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
  pipeTint: 0.5,
};

/** THE VESSEL'S GLASS: a flat body plus a Fresnel term, so a round wall firms toward the sides the eye
 *  sees at a grazing angle and the vessel reads as glass with no outline — and a GLINT, one Blinn
 *  highlight from the rig's key direction (`uKey`, world space, the rig's own vector by reference), so
 *  every vessel carries the same streak down the same flank. Otherwise unlit on purpose: glass that
 *  took the rig's diffuse would turn the empty vessels into lit columns. `uOp` is the tank's presence.
 *  The contents' RIND is the same material with no glint of its own strength (`uSpec` 0 is allowed). */
type GlassMaterial = THREE.ShaderMaterial & { uniforms: {
  uColor: { value: THREE.Color }; uHi: { value: THREE.Color }; uKey: { value: THREE.Vector3 };
  uOp: { value: number }; uBody: { value: number }; uFill: { value: number }; uRim: { value: number }; uPow: { value: number }; uSpec: { value: number }; uGloss: { value: number };
  uSlosh: { value: THREE.Vector2 };
  uLay: { value: number };
} };
/** The lay front's resting value: past every pipe, so all glass stands whole. */
const LAID = 1e9;
/** The lay's tip: how long the glowing stretch behind the front is (world units), and how strongly it
 *  glows; and how near the nearest ride another must pass to count as running through a point (the
 *  rides are unrounded polylines; a pipe's corner is rounded at `PIPE_BEND`). */
const LAY_TIP = 0.9;
const LAY_TIP_GLOW = 0.6;
const LAY_TOL = 0.12;
/** THE ENTRY'S THREE STEPS (user, 2026-12-08: "Drop the containers into the view, lay the pipes, fill
 *  the containers" — the pipes had laid while the camera was still flying in). On the plant's own clock
 *  from its layout landing (`beginEntry`): the VESSELS fall into place on the shared fall
 *  (`entryBeat.entryStep`), column after column, from `VESSEL_LIFT` vessel heights above, while the
 *  camera flies; the PIPES lay over `LAY_S` once the camera has landed (`FLIGHT_DUR`) and the last vessel
 *  stands; the CONTENTS grow once the pipes are laid and the choreography has released the beat. */
const VESSEL_LIFT = 1.2;
/** ALL THE CONTAINERS FALL TOGETHER (user, 2026-12-08: "draw all containers, then input pipes, then
 *  output pipes, then fills" — Team Foundation's staked tank "enters later than the rest, another
 *  implementation issue"). Which staked tanks stand is a READING's to say (`tankOnStage`), so the vessels'
 *  fall waits for the plant's cast to be known (`setLevels`' `castKnown`), at most this long: past it
 *  the liquid shells fall alone and a staked tank a later reading brings falls in then. A re-entry knows
 *  its cast at once and never waits. */
const CAST_WAIT_S = 4;
/** THE PIPES LAY IN TWO PHASES, EACH ON ITS OWN CLOCK (user, 2026-12-08: "can we draw the pipes first for
 *  issued, then for removed and they each their own timing?"): the Issued side — the mint header, its
 *  drops, the delegators' line and the staking pipes — over `LAY_IN_S`, then the Removed side — every
 *  fee line, the collector and the neck — over `LAY_OUT_S`. */
const LAY_IN_S = 1.1;
const LAY_OUT_S = 0.8;
const LAY_S = LAY_IN_S + LAY_OUT_S;
/** A CIRCLE ARRIVES WITH ITS PIPES (user, 2026-12-08: "when we draw the pipes on view enter, first draw
 *  the related circle as well (not both at last)"): Issued fades in over `PORT_IN_S` as the Issued side
 *  starts laying, Removed as the Removed side does. Their words stay the legend's. */
const PORT_IN_S = 0.35;
/** THE LEGEND COMES LAST (user, 2026-12-08: "Show the circles and text lines & legend as the last
 *  step"): Issued and Removed, every sign and word, the measuring marks and their figures and
 *  the share tags fade in over this long (seconds) once the contents stand. */
const LEGEND_S = 0.5;
function vesselGlass(keyDir: THREE.Vector3): GlassMaterial {
  return new THREE.ShaderMaterial({ // event-time
    uniforms: {
      uColor: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uKey: { value: keyDir }, // event-time
      uOp: { value: 1 }, uBody: { value: 0 }, uFill: { value: 0 }, uRim: { value: 0 }, uPow: { value: PLANT_LOOK.glassPow }, uSpec: { value: 0 }, uGloss: { value: PLANT_LOOK.gloss },
      uSlosh: { value: new THREE.Vector2() }, // event-time
      // The pipes' lay front (`pipeLay`): a pipe's glass shares the plant's one uniform and is drawn up
      // to it along the flow (`aLay`, baked per vertex); every other glass stands whole.
      uLay: { value: LAID },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vN; varying vec3 vW; varying float vLay;
      uniform vec2 uSlosh;
      attribute float aLay;
      void main() { vLay = aLay; vec3 p = position; p.y *= 1.0 + dot(uSlosh, p.xz); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform vec3 uColor; uniform vec3 uHi; uniform vec3 uKey;
      uniform float uOp; uniform float uBody; uniform float uFill; uniform float uRim; uniform float uPow; uniform float uSpec; uniform float uGloss;
      uniform float uLay;
      varying vec3 vN; varying vec3 vW; varying float vLay;
      void main() {
        if (vLay > uLay) discard;
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
        float front = dot(N, V) < 0.0 ? 0.0 : 1.0; // the glint lies on the near wall only
        if (front < 0.5) N = -N;
        float a = uBody + uFill + uRim * pow(1.0 - dot(N, V), uPow);
        // A tube's highlight is a STREAK: the half vector is read across the vessel's axis only, so the
        // key's height slides the glint along the wall and never takes it off it.
        vec3 H = normalize(uKey) + V;
        float s = front * uSpec * pow(max(dot(N, normalize(vec3(H.x, 0.0, H.z))), 0.0), uGloss);
        vec3 col = mix(uColor, uHi, s / (a + s + 1e-4));
        // The lay's TIP: the last stretch behind a moving front glows, so the pipe reads as growing.
        float tip = (1.0 - smoothstep(0.0, ${LAY_TIP.toFixed(2)}, uLay - vLay)) * ${LAY_TIP_GLOW.toFixed(2)};
        col = mix(col, uHi, tip);
        float al = a + s + tip;
        gl_FragColor = vec4(col, min(1.0, al) * uOp);
      }`,
  }) as GlassMaterial;
}
/** THE SLOSH (user, 2026-12-03: "build the slosh"). A liquid tank's surface is a plane that TIPS:
 *  `tilt` is its slope along world x and z, a damped spring kicked by the camera's turn — an orbit
 *  pushes the liquid along the camera's right, a pitch along its forward — which swings and settles
 *  back LEVEL, so the level at rest is the measured one (rule 10: the surface's mean height never
 *  moves, only its slope). The frozen stake does not slosh. `omega` rad/s, `damp` the damping ratio,
 *  `kick` slope-speed per radian of camera turn, `max` the steepest slope; each tank's frequency is
 *  spread a little so the row does not swing as one. Still under reduced motion. */
export const SLOSH: Readonly<{ omega: number; damp: number; kick: number; max: number; spread: number }> = { omega: 6.5, damp: 0.11, kick: 2.6, max: 0.3, spread: 0.12 };
/** Injects the slosh into a stock material's vertex stage: the unit-high contents' top tips, the
 *  bottom stays on the base. `u` is the tank's shared uniform (slope ÷ the contents' height). */
function sloshes(mat: THREE.Material, u: { value: THREE.Vector2 }): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSlosh = u;
    sh.vertexShader = "uniform vec2 uSlosh;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed.y *= 1.0 + dot(uSlosh, transformed.xz);");
  };
}
/** Where the stage light stands over its tank: above, and toward the resting camera's side. */
const SPOT_NORMAL = new THREE.Vector3(0.2, 0.82, 0.54).normalize();
const _spotPos = new THREE.Vector3();
/** A round part's segments: enough that the rim is a circle at the resting pose. */
const ROUND_SEG = 64;


/** The staked tanks (one under each liquid tank) in the order the per-tank timers index them. */
const STAKE_GROUPS: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "exchanges", "bridge", "metagraphs", "community"];
/** A plant id's staked-tank index (`stk.treasury`, `valve.treasury`, `lock.treasury` → 0), -1 for none. */
const groupIndex = (id: string): number => STAKE_GROUPS.indexOf(id.slice(id.indexOf(".") + 1) as LiquidTank);

/** Settled-enough for an eased emphasis value: below it the value snaps and `update` can skip. */
const EASE_EPS = 0.002;
/** The signs: the plane's height (the capitals stand about half of it), how far a group's name hangs
 *  under the staked shelf, how far a shelf's name stands off its right end, and their strength. */
const SIGN: Readonly<{ h: number; op: number }> = { h: 1.5, op: 0.9 };
/** The widest reading of the words the camera fits (`fitBox`, `holderBox`), world units: half a clock's
 *  line ("epoch 2,988,112", centred over its circle), and on a
 *  phone a holder's name beside its liquid tank (measured: "Community" ends ~4.7 left of the base). */
const FIT_WORDS: Readonly<{ clockHalf: number; nameTall: number }> = { clockHalf: 3.2, nameTall: 5 };
/** The pick slab under a bracket: how thick it stands off the frame's floor (world units). */
const SLAB_H = 0.25;

/** One drawn unit the emphasis reaches: a tank or a bracket frame. */
interface Unit {
  /** The subject it IS (a tank's id, a frame's bracket). */
  id: PlantId;
  /** The bracket it stands in — itself for a frame and for Locked. */
  bracket: BracketId;
  /** Eased presence (1 = full, `back` = stepped back) and focus (0..1, the boost's weight). */
  presence: number; presenceT: number;
  focus: number; focusT: number;
}

interface Tank extends Unit {
  slot: TankSlot;
  group: THREE.Group;
  shell: THREE.Mesh;
  shellMat: GlassMaterial;
  /** The surface disc on the contents, and the base and rim band. */
  capMat: THREE.MeshBasicMaterial;
  trimMat: THREE.MeshStandardMaterial;
  /** The contents' Fresnel skin (a child of the fill, so the level places it). */
  rindMat: GlassMaterial;
  /** The slosh's uniform (shared by the fill, its surface and its rind), null on a frozen tank; the
   *  surface's slope and its speed along x and z; this tank's own frequency. */
  slosh: { value: THREE.Vector2 } | null;
  tx: number; tz: number; vx: number; vz: number; omega: number;
  edgeMat: THREE.LineBasicMaterial;
  fill: THREE.Mesh;
  fillMat: THREE.MeshStandardMaterial;
  frosted: boolean;
  shown: boolean;
  /** A measured zero: the fill stands at the film, muted by `PLANT_LOOK.plate`. */
  plate: boolean;
  /** A staked tank's holder-group index (the pulse timers'), -1 for every other tank. */
  gi: number;
  /** A staked tank's unbonding compartment (null on every other tank), and its share of the fill. */
  unb: THREE.Mesh | null;
  unbMat: THREE.MeshStandardMaterial | null;
  unbFrac: number;
  /** Seconds left of an entering bead's light (`rideEnd`), counted down from `PORT.flashS`. */
  arrive: number;
  /** THE ENTRY: this tank's start into each step (seconds, `entryStarts`), its vessel's presence as it
   *  falls into place (0..1, 1 at rest), how far its contents have grown up from the vessel's bottom
   *  toward their level (0..1, 1 at rest) and their presence (0..1). */
  entryStart: number; land: number; grow: number; entry: number;
  /** Seconds into the entry when this tank came on the stage (0 when it stood from the start): a tank a
   *  reading puts on the stage mid-entry falls in from then. */
  onAt: number;
}

interface Frame extends Unit {
  slab: THREE.Mesh;
}

/** `pipeLit`'s `standing` that counts no tank: asks whether a pipe is lit as ITSELF. */
const NO_TANK = (): boolean => false;
/** The pick list while the plant is still arriving: empty, and never written. */
const NO_PICKS: THREE.Object3D[] = [];

/** One pipe: its line, its pick proxies, and the polyline the beads ride (precomputed at layout
 *  time, so a bead's place is arithmetic per frame). `id` is what it picks and emphasises as. */
interface Pipe extends Unit {
  pipe: PipeId;
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  /** The pipe's BODY: a glass tube along each segment with a ball at each bend; the line is its axis. */
  tubes: THREE.Mesh[];
  tubeMat: GlassMaterial;
  proxies: THREE.Mesh[];
  /** Flat xyz of the polyline's points, and the cumulative length at each point. */
  pts: Float32Array;
  cum: Float32Array;
  len: number;
  /** A fee line (the transfers' and the unlisted networks' too): dims off the filter's line. */
  fee: boolean;
  /** Off-filter multiplier (1, or the row's surviving `1 − dim`). */
  filterMul: number;
  /** A valve pair's run (`lock.<group>` / `payout.<group>`): dim while idle, awake on a release. */
  valve: boolean;
  /** A valve's eased wake (0 idle … 1 full), its target, the seconds left of its last release's
   *  hold, and whether beads ride it this frame. */
  wake: number; wakeT: number; hold: number; live: boolean;
  /** The bead and line colour (event-time: a theme flip, the identity map). */
  hue: number;
  /** No network hue of its own: rests in the plant's neutral ink and turns to the accent as it is lit. */
  plain: boolean;
  /** Drawn and pickable: false for a fee line's Community variant while its network has a payer
   *  (and true only then), so the pipe set never changes with a reading. */
  on: boolean;
}

/** An Input or Output terminal's port, picking the deck: its glass disc (`mesh`), the dim rim and
 *  hub (`rimMat`) and the lit rim over it (`arc`) — Input's the epoch's fill, Output's a fee's flash. */
interface Machine extends Unit {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  rimMat: THREE.MeshBasicMaterial;
  arc: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
  /** Mint's alone: the face's filled sector and the bright head at the fill's leading edge. */
  pie: THREE.Mesh | null;
  pieMat: THREE.MeshBasicMaterial | null;
  head: THREE.Mesh | null;
  out: boolean;
}
/** THE PORTS' LOOK: the rim's width `t` (world), its segments, the dim rim's opacity `track`, the lit
 *  rim's `arc`, the hub's radius, how long a fee's light holds before it cuts out (`flashS`; a tank's entering-bead light fades over the same), and the names'
 *  sign height and its gap over the port. */
// THE EPOCH'S FILL READS (user, 2026-12-06: "the filling of the mint circle based on epoch is hard
// to see, needs a bit more design / contrast"): Mint's lit rim is wider than the track it runs over
// (`arcT`), the face fills behind it as a sector (`pie`), and a bright head (`headR`)
// marks where the epoch stands now, the one part that glows; the track steps back (`track`) so the two read apart.
// Fees answers the same way (user, same day: "same outer ring width and color … good contrast like
// you fixed for the mint"): a landing fee lights the same wide rim whole in its network's colour,
// over the same faint face.
/** A piece of pipe lit on its own rule: a header piece or stub with the tanks it serves, a fitting, a
 *  filler. `via` is the pipe whose look it wears while lit — its own, or the subject line that lights
 *  it through it. A TEE that serves no tank (`at`, its point) lights with its own pipe or with any lit
 *  piece whose run meets it (`meets`, found once), so a lit line has no dark joint (user, 2026-12-06:
 *  "t-junctions part of the highlighted pipes should highlight too"). */
type Stub = {
  serves: readonly PlantId[]; tube: THREE.Mesh; mat: GlassMaterial; of: PipeId; lit: boolean; via?: PipeId; always?: boolean; proxy?: THREE.Mesh;
  unless?: readonly PlantId[]; litBy?: readonly PlantId[]; needs?: readonly PlantId[]; run?: readonly Vec3[]; at?: Vec3; meets?: Stub[];
};

const PORT: Readonly<{ t: number; arcT: number; seg: number; track: number; arc: number; pie: number; headR: number; hub: number; flashS: number; arriveT: number; signH: number; signGap: number; clockH: number; clockHTall: number; clockOver: number }> =
  { t: 0.2, arcT: 0.34, seg: 64, track: 0.18, arc: 1, pie: 0.14, headR: 0.2, hub: 0.24, flashS: 1.4, arriveT: 0.97, clockH: 1.6, clockHTall: 2.1, clockOver: 0.35, signH: 2.1, signGap: -0.35 };

/** A measuring mark: the half-angle of its arc across the vessel's front (rad), and its segments. */
const MARK_ARC = 0.275;
const MARK_SEG = 12;
/** A MARK'S FIGURE (user, 2026-12-04: "put percentage on the container itself for the scale items";
 *  2026-12-05: "instead of % on the container scales use the actual values"): the $DAG the mark
 *  stands for ("400M"), written ON the glass just right of its arc — a patch of the vessel's own
 *  curved surface, like the mark (user, 2026-12-05: "smaller and in the scene on the curved surface").
 *  `h` its patch's height (world; twice as long along the surface), `gap` its distance from the arc's
 *  end, `seg` the patch's segments around the curve, `op` its opacity. Written in the FOREGROUND ink,
 *  semibold, at full opacity (user, 2026-12-07: "too light to read well, make it more visible /
 *  darker" — it stood in the muted ink at 0.85). */
const MARK_TEXT: Readonly<{ h: number; gap: number; seg: number; op: number }> = { h: 0.4, gap: 0.05, seg: 10, op: 1 };

/** A TEE FITTING: its sleeves' radius — EVERY fitting's, the elbows' too (one fitting size, user
 *  2026-12-06; 0.16 lets neighbouring fee risers clear an elbow) — how far the through sleeve reaches
 *  either side of the junction, and how far the branch sleeve reaches down the branch (world units);
 *  `wide`, the size-up for a tee on the fitting-wide manifold. */
const TEE: Readonly<{ r: number; run: number; branch: number; wide: number }> = { r: FITTING_R, run: 0.42, branch: 0.5, wide: 1.35 };
/** A swept run's tube: a ring every `step` world units along it (fine enough to turn a bend
 *  smoothly), `max` rings at most. */
const TUBE_SEG: Readonly<{ step: number; max: number }> = { step: 0.07, max: 700 };

/** A polyline as a curve, parametrised by length: what `TubeGeometry` sweeps a pipe along. */
class PolyCurve extends THREE.Curve<THREE.Vector3> {
  readonly total: number;
  private readonly cum: number[] = [0];
  constructor(private readonly pts: readonly THREE.Vector3[]) {
    super();
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.total = this.cum[this.cum.length - 1];
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 { // event-time
    const d = Math.min(1, Math.max(0, t)) * this.total;
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    const seg = this.cum[i] - this.cum[i - 1];
    return target.copy(this.pts[i - 1]).lerp(this.pts[i], seg > 0 ? (d - this.cum[i - 1]) / seg : 0);
  }
}

export class SupplyView implements SceneView {
  /** The view root. ⚠️ Its `visible` is the ENGINE's (rule 6) — never written here. */
  readonly group: THREE.Group;

  private readonly _fades = new FadeSet();
  private _colors: SceneColors;
  private _layout: PlantLayout | null = null;
  private _tanks: Tank[] = [];
  /** Each tank by its id, for the bead that enters it. */
  private readonly _tankBy = new Map<PlantId, Tank>();
  /** The staked row's header pieces and stubs, each with the staked tanks it serves. */
  /** Does this tank stand on the stage (shown)? The pipes' lit rule asks it. A stable closure. */
  private _standing = (id: PartId): boolean => this._tanks.some((t) => t.id === id && t.shown);
  private _stubs: Stub[] = [];
  private _frames: Frame[] = [];
  /** The scale lines: their materials ride the FadeSet, built once per layout. */
  private _scale: THREE.Line[] = [];
  /** Each tank's measuring marks (a fixed pool, placed by `_placeScale`) with its base and height, in
   *  the tank's own frame. */
  private _scaleRows: { y: number; h: number; lines: THREE.Line[] }[] = [];
  /** The ledger supply in $DAG the marks' amounts are taken of; null while it is not read. */
  private _ledger: number | null = null;
  /** The marks' figures as last drawn, so a reading that moves nothing redraws nothing. */
  private _markWords = "";
  private readonly _scaleCanvases: HTMLCanvasElement[] = [];
  private readonly _scaleMat: THREE.LineBasicMaterial;
  private readonly _scaleTextMats: THREE.MeshBasicMaterial[] = [];
  /** Geometry every tank shares (one size, `TANK_SIZE`), built per layout. */
  private _geo: THREE.BufferGeometry[] = [];
  /** The invisible material the pick slabs carry (a raycast ignores `visible`, the slab is never drawn). */
  private readonly _slabMat = new THREE.MeshBasicMaterial();
  /** What a raycast may hit: the shown tanks' shells and every bracket's slab. Mutated in place. */
  private readonly _pickables: THREE.Object3D[] = [];
  private _anchors: ReadonlyMap<LabelId, Vec3> = new Map();
  /** The signs: each holder group's name under its column, each shelf's at its right end. */
  private _signs: THREE.Mesh[] = [];
  /** Each tank's panel (`makePanel`), shown while its tank stands; its words from `setReadings`. */
  private _panels = new Map<PlantId, THREE.Mesh>();
  /** Each staked tank's lock (`PlantLayout.locks`), shown with its tank. */
  private _locks = new Map<PlantId, THREE.Mesh>();
  private _readings: ReadonlyMap<PlantId, TankReading | null> = new Map();
  /** The last levels handed in, re-applied after a re-layout. */
  private _levels: ReadonlyMap<PlantId, number | null> = new Map();
  private _subject: PlantId | null = null;
  private _pipes: Pipe[] = [];
  private readonly _pipeBy = new Map<PipeId, Pipe>();
  /** The branch rides of a pipe whose beads part at a tee (`layout.branches`): each one's polyline,
   *  the tank it ends in and the pipe it belongs to (its colour and emphasis). */
  private readonly _rides = new Map<RideId, { pts: Float32Array; cum: Float32Array; len: number; to: PartId; p: Pipe }>();
  private _machines: Machine[] = [];
  /** The identity scene map (network → hue), handed in by the Engine. */
  private _sceneMap: Readonly<Record<string, number>> = {};
  /** The fee line the network in view keeps lit (null under All). */
  private _filterLine: PipeId | null = null;
  /** The listed networks the layout drew a fee line for. */
  private _feeNets: readonly string[] = [];
  /** The networks whose payer wallet is unread: their line is the Community variant. */
  private _payerless: ReadonlySet<string> = new Set();
  // The beads: the simulation and its drawing.
  private readonly _flow = new BeadFlow(BEAD_LOOK.capacity, BEAD_LOOK.pitch, BEAD_LOOK.speed);
  private readonly _beads: BeadPool;
  /** The beads' two per-frame lookups, bound once (rule 5). */
  private readonly _beadPath: (pipe: RideId, t: number, out: THREE.Vector3) => void;
  private readonly _beadTint: (pipe: RideId, out: THREE.Color, trail: THREE.Color) => number;
  private readonly _beadLen: (pipe: RideId) => number;
  /** Per holder group: seconds left of a delegation's pulse on the staked tank's outline, and of a
   *  withdrawal's on its unbonding compartment. Bounded, allocated once (rule 5). */
  private readonly _tankPulse = new Float32Array(STAKE_GROUPS.length);
  private readonly _unbPulse = new Float32Array(STAKE_GROUPS.length);
  /** The last unbonding shares handed in, re-applied after a re-layout. */
  private _unbonding: ReadonlyMap<PlantId, number | null> = new Map();
  /** The per-frame live-bead walk's callback, bound once (rule 5): marks the valves beads ride. */
  private readonly _markLive: (slot: number, pipe: RideId, t: number) => void;
  /** The app's one stage light (claimed for the subject tank), the rig's key direction (the glass's
   *  glint reads it by reference) and the shared studio env the contents mirror. */
  private readonly _spot: StageLight;
  private readonly _keyDir: THREE.Vector3;
  private readonly _env: THREE.Texture;
  /** The camera the slosh reads (its turn between frames), its last bearing and pitch, and whether
   *  motion is reduced. */
  private readonly _camera: THREE.Camera;
  private _camAz = NaN;
  private _camEl = 0;
  private _still = false;
  private _clock: EpochClock | null = null;
  private _feeFlash = 0;
  /** THE CLOCKS, signs in the scene: the epoch's number at Mint, and at Fees how long ago a fee last
   *  ARRIVED. THE FEES CLOCK RESETS WHEN A FEE'S BEAD ENTERS THE PORT (user, 2026-12-06: "should go to
   *  0", chosen over the fee's on-chain age, which is ~15 s older because a fee is replayed once its
   *  snapshot is read): until a bead has arrived it states the last fee's paid time (`setFeeAt`; unread,
   *  no words — rule 10), from the first arrival on, the arrivals alone (`_feeArrived`), so a read
   *  landing ahead of its bead never moves the words. `_ageS` is the whole seconds the sign states. */
  private _epochSign: THREE.Mesh | null = null;
  private _ageSign: THREE.Mesh | null = null;
  private _feeAt: number | null = null;
  private _feeArrived = false;
  private _ageS = -1;
  /** The colour of the fee whose light the Fees port is showing: the network of the last bead that
   *  reached it (its fee line's hue), the structure ink when no bead ran (reduced motion). */
  private readonly _flashCol = new THREE.Color();
  /** The fee line that is the subject (hovered or committed), whose colour the Removed circle wears
   *  as a landing bead's (user, 2026-12-08: "When we hover a fee pipe, also color the removed circle
   *  the same way (like when a bead enters it)"); null otherwise. `_lineCol` is its colour, per frame. */
  private _feeSubject: Pipe | null = null;
  private readonly _lineCol = new THREE.Color();
  /** The plant's neutral ink, the accent it turns to under focus, and the pale end of the ground
   *  (event-time, `_restyle`; read per frame). */
  private readonly _inkC = new THREE.Color();
  private readonly _pipeInkC = new THREE.Color();
  /** What a lit plain pipe turns to: the accent on dark, the page's cyan on paper (where the plain
   *  pipe already stands in it). */
  private readonly _pipeLitC = new THREE.Color();
  private readonly _accentC = new THREE.Color();
  private readonly _paleC = new THREE.Color();
  /** The words' ink, the locks' at rest (event-time, `_restyle`). */
  private readonly _wordC = new THREE.Color();
  private _arcSegs = -1;
  /** The tank the stage light is claimed for: the subject, when it is a shown tank. */
  private _spotTank: Tank | null = null;
  /** The emphasis or the alpha changed since the last material write. */
  private _dirty = true;
  private _alphaSeen = -1;
  /** The mint lines' bead pace, a multiple of the plant's (`ridePace`; a layout's). */
  private _mintPace = 1;
  /** The pipes' alpha: the furniture's build (`setViewAlpha`). */
  private _pipeA = 1;
  /** The pipes' lay front, one uniform every pipe's glass shares (`update`, the entry's second step),
   *  and where it ends. */
  private readonly _layU = { value: LAID };
  private _layTotal = 0;
  /** Where the Issued side's phase ends on the lay front (its longest ride and the tip). */
  private _layIn = 0;
  /** The entry (`beginEntry`): whether one runs; seconds since it began (the camera flies on this, and
   *  the vessels fall on it); seconds into the pipes' lay (-1 until the camera has landed and the last
   *  vessel stands); seconds into the legend's fade (-1 until the contents stand, `LEGEND_S`). */
  private _entering = false;
  private _entryT = 0;
  /** Seconds since the entry began, the cast wait included (the camera's flight runs on it). */
  private _entryAge = 0;
  /** Whether the levels in hand come from a reading — the plant's cast is known (`CAST_WAIT_S`). */
  private _castKnown = false;
  private _layT = -1;
  private _legendT = -1;
  /** The transition's furniture alpha (`setViewAlpha`): the vessels and the pipes build on it; the
   *  legend (`_fades`) on it × its own step. */
  private _furnA = 1;
  /** The contents' beat: seconds into it (Infinity at rest), held until released, and when its last
   *  tank's contents stand (the layout's; the vessels' fall takes the same length). */
  private _entrySec = Infinity;
  private _entryHold = false;
  private _entryEnd = 0;

  constructor(scene: THREE.Scene, colors: SceneColors, spot: StageLight, keyDir: THREE.Vector3, env: THREE.Texture, camera: THREE.Camera) {
    this._camera = camera;
    this._colors = colors;
    this._spot = spot;
    this._keyDir = keyDir;
    this._env = env;
    this.group = new THREE.Group();
    scene.add(this.group);
    this._scaleMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
    this._fades.register(this._scaleMat, PLANT_LOOK.scale);
    // The marks' figures: mark i reads the same amount on every tank (one scale), so one texture per
    // mark serves them all; `_placeScale` writes the words when a reading lands.
    for (let i = 0; i < SCALE_MARKS_MAX; i++) {
      const c = document.createElement("canvas"); // event-time
      c.width = 128; c.height = 64;
      this._scaleCanvases.push(c);
      const map = new THREE.CanvasTexture(c); // event-time
      map.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }); // event-time
      this._fades.register(m, MARK_TEXT.op);
      this._scaleTextMats.push(m);
    }
    this._beads = new BeadPool(this.group, BEAD_LOOK.capacity);
    this._beads.setColors(colors);
    this._beadPath = (pipe, t, out) => {
      const p = this._rides.get(pipe) ?? this._pipeBy.get(pipe as PipeId);
      if (!p) { out.set(0, 0, 0); return; }
      const d = Math.min(1, Math.max(0, t)) * p.len;
      const cum = p.cum, pts = p.pts;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const seg = cum[i] - cum[i - 1];
      const f = seg > 0 ? (d - cum[i - 1]) / seg : 0;
      const a = (i - 1) * 3, b = i * 3;
      out.set(pts[a] + (pts[b] - pts[a]) * f, pts[a + 1] + (pts[b + 1] - pts[a + 1]) * f, pts[a + 2] + (pts[b + 2] - pts[a + 2]) * f);
    };
    this._beadLen = (pipe) => (this._rides.get(pipe) ?? this._pipeBy.get(pipe as PipeId))?.len ?? 0;
    this._beadTint = (pipe, out, trail) => {
      const p = this._rides.get(pipe)?.p ?? this._pipeBy.get(pipe as PipeId);
      // THE BEAD IS THE ACCENT ITSELF on both grounds (user, 2026-12-08: "The colored beads in light
      // mode don't look good, need to be vibrant"): on paper the structure ink is the muted teal the
      // furniture wears, so a bead there takes the vivid accent, as a lit paper pipe does.
      if (!p) { out.setHex(this._colors.core); trail.copy(out); return 1; }
      // The trail wears the pipe's own colour: a fee line's network, the bead's accent elsewhere.
      if (p.plain) trail.setHex(this._colors.core); else trail.setHex(p.hue);
      // EVERY BEAD IS $DAG, SO EVERY BEAD IS ONE COLOUR (user, 2026-12-06): a fee line's network is
      // its pipe's colour and the Fees port's light, not the bead's.
      out.setHex(this._colors.core);
      return Math.min(1, p.presence * p.filterMul + FOCUS_ROWS.supply.boost * p.focus);
    };
    this._markLive = (_slot, pipe, t) => {
      const p = this._pipeBy.get(pipe as PipeId);
      if (p && p.valve) p.live = true;
      // A FEE REACHING THE PORT LIGHTS IT IN ITS NETWORK'S COLOUR (user, 2026-12-06): the bead is
      // $DAG, one colour everywhere; whose fee it is is the pipe's colour and then the port's.
      if (t >= PORT.arriveT) {
        const q = this._rides.get(pipe)?.p ?? p;
        if (q && q.fee) { this._feeFlash = PORT.flashS; this._flashCol.setHex(q.hue); this._feeArrives(); }
        // A bead entering a tank lights it, and the light fades as the Fees port's does.
        const end = rideEnd(pipe);
        const tank = end != null ? this._tankBy.get(end) : undefined;
        if (tank) tank.arrive = PORT.flashS;
      }
    };
    this.setLayout([]);
  }

  /** Build the plant from the layout (event-time: construction, a change of the fee networks). */
  setLayout(feeNets: readonly string[], arrangement: PlantArrangement = "wide"): void {
    this._clear();
    this._feeNets = feeNets;
    const L = layoutPlant(feeNets, arrangement);
    this._layout = L;
    this._span = [Math.min(...L.tanks.map((t) => t.y)), Math.max(...L.tanks.map((t) => t.y + t.h))];

    // The one vessel's geometry: a round wall standing on its base (the layout's y is the base
    // centre; `w` is the diameter), its two rim circles as hairlines, the contents a unit-high
    // cylinder scaled to the level with a surface disc at its top, a base, a rim band.
    const { w, h } = L.tanks[0];
    const r = w / 2, ri = r * PLANT_LOOK.inset;
    const shellGeo = new THREE.CylinderGeometry(r, r, h, ROUND_SEG, 1, true).translate(0, h / 2, 0); // event-time
    const edgeGeo = new THREE.EdgesGeometry(shellGeo, 30); // event-time
    const fillGeo = new THREE.CylinderGeometry(ri, ri, 1, ROUND_SEG).translate(0, 0.5, 0); // event-time
    const rindGeo = new THREE.CylinderGeometry(ri * 1.004, ri * 1.004, 1, ROUND_SEG, 1, true).translate(0, 0.5, 0); // event-time
    const capGeo = new THREE.CircleGeometry(ri, ROUND_SEG).rotateX(-Math.PI / 2).translate(0, 1, 0); // event-time
    const baseGeo = new THREE.CylinderGeometry(r * TANK_BASE.over, r * TANK_BASE.over, TANK_BASE.h, ROUND_SEG).translate(0, -TANK_BASE.h / 2, 0); // event-time
    const bandGeo = new THREE.CylinderGeometry(r * TANK_BASE.band, r * TANK_BASE.band, 0.16, ROUND_SEG, 1, true).translate(0, h - 0.08, 0); // event-time
    this._geo.push(shellGeo, edgeGeo, fillGeo, rindGeo, capGeo, baseGeo, bandGeo);

    const starts = entryStarts(L.tanks, arrangement);
    this._entryEnd = Math.max(0, ...starts.values()) + ENTRY_FALL;
    for (const slot of L.tanks) {
      // Staked and Locked hold frozen $DAG; only the staked tanks have an unbonding compartment.
      const frosted = slot.plane !== "liquid";
      const g = new THREE.Group(); // event-time
      g.position.set(slot.x, slot.y, slot.z);
      g.visible = false;
      const shellMat = vesselGlass(this._keyDir);
      const shell = new THREE.Mesh(shellGeo, shellMat); // event-time
      shell.renderOrder = 2;
      shell.userData.pick = { kind: "plant", id: slot.id, ...(slot.plane === "staked" ? { side: "staked" as const } : {}) } satisfies PickDescriptor;
      const edgeMat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }); // event-time
      const edges = new THREE.LineSegments(edgeGeo, edgeMat); // event-time
      edges.renderOrder = 3;
      const fillMat = new THREE.MeshPhysicalMaterial({ // event-time
        transparent: true, depthWrite: false, metalness: 0, envMap: this._env,
        roughness: frosted ? PLANT_LOOK.roughFrozen : PLANT_LOOK.rough, clearcoat: frosted ? PLANT_LOOK.coat : 0, clearcoatRoughness: 0.12,
      });
      const fill = new THREE.Mesh(fillGeo, fillMat); // event-time
      fill.renderOrder = 1;
      fill.visible = false;
      // The surface rides the contents (a child of the unit fill, so the level's scale places it).
      const capMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); // event-time
      const cap = new THREE.Mesh(capGeo, capMat); // event-time
      cap.renderOrder = 2;
      const rindMat = vesselGlass(this._keyDir);
      const rind = new THREE.Mesh(rindGeo, rindMat); // event-time
      rind.renderOrder = 2;
      fill.add(cap, rind);
      const slosh = frosted ? null : rindMat.uniforms.uSlosh;
      if (slosh) { sloshes(fillMat, slosh); sloshes(capMat, slosh); }
      const trimMat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, envMap: this._env, metalness: PLANT_LOOK.metal, roughness: PLANT_LOOK.trimRough }); // event-time
      const base = new THREE.Mesh(baseGeo, trimMat), band = new THREE.Mesh(bandGeo, trimMat); // event-time
      base.renderOrder = 3;
      band.renderOrder = 3;
      g.add(fill, shell, edges, base, band);
      let unb: THREE.Mesh | null = null, unbMat: THREE.MeshStandardMaterial | null = null;
      if (slot.plane === "staked") {
        unbMat = new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, metalness: 0, envMap: this._env, roughness: PLANT_LOOK.rough, clearcoat: PLANT_LOOK.coat * 0.5, clearcoatRoughness: 0.12 }); // event-time
        unb = new THREE.Mesh(fillGeo, unbMat); // event-time
        unb.renderOrder = 1;
        unb.visible = false;
        g.add(unb);
      }
      this.group.add(g);
      const bracket = isBracketId(slot.id) ? slot.id : bracketOf(slot.id);
      this._tanks.push({
        id: slot.id, bracket, slot, group: g, shell, shellMat, edgeMat, fill, fillMat, capMat, trimMat, rindMat, frosted, shown: false, plate: false,
        gi: slot.plane === "staked" ? groupIndex(slot.id) : -1, unb, unbMat, unbFrac: 0,
        slosh, tx: 0, tz: 0, vx: 0, vz: 0, omega: SLOSH.omega * (1 + SLOSH.spread * Math.sin(this._tanks.length * 2.4)),
        presence: 1, presenceT: 1, focus: 0, focusT: 0, arrive: 0,
        entryStart: starts.get(slot.id) ?? 0, land: 1, grow: 1, entry: 1, onAt: 0,
      });
      this._tankBy.set(slot.id, this._tanks[this._tanks.length - 1]);
    }

    // NOTHING STANDS UNDER THE TANKS (user, 2026-12-07: the pads, the uprights and the panes between
    // them "look distracting at times"): the columns, the signs and the staking pipe say the groups.
    // THE SIGNS (user, 2026-12-04): each group's name stands under its staked tags, centred
    // on its tanks, and each row's name stands just past its last base — text in the scene, not over it.
    // Locked is named like the groups (user, 2026-12-05). Furniture: never picked, never emphasised.
    for (const sg of L.signs) this._signs.push(makeSign(this._colors, plantSceneName(sg.name), sg.at[0], sg.at[1], sg.at[2], SIGN.h, sg.align));
    // EACH STAKED TANK'S LOCK stands beside it (`PlantLayout.locks`; user, 2026-12-08: no "Liquid" /
    // "Staked" words, and the lock "large and next to the container"), shown with its tank.
    for (const [id, at] of L.locks) {
      const lock = makeLock(this._colors, at[0], at[1], at[2], L.lockSize);
      lock.visible = false;
      this._locks.set(id, lock);
      this._signs.push(lock);
    }
    // EACH TANK'S PANEL hangs from its pad's front edge (`PlantLayout.tags`): its share.
    for (const t of L.tanks) {
      const at = L.tags.get(t.id);
      if (!at) continue;
      const panel = makePanel(this._colors, at[0], at[1], at[2] + 0.02, t.w * L.tagW, L.tagH, L.tagType);
      panel.visible = false;
      this._panels.set(t.id, panel);
      this._signs.push(panel);
    }
    this._writePanels();
    for (const sg of this._signs) this.group.add(sg);
    for (const f of L.brackets) this._frames.push(this._buildFrame(f));
    for (const [id, path] of L.pipes) this._buildPipe(id, path);
    // One bead speed for this plant, set so the LONGEST fee ride takes `FEE_TRIP_S` (`feePace`): the
    // tall plant's fee lines run far longer than the wide one's, so one fixed speed crawled on a phone.
    let longestFee = 0;
    // A payer-less network's Community variant is drawn only while its owner wallet is unread, so it
    // does not set the pace.
    for (const [id, unit] of this._pipeBy) if (unit.fee && !isCommunityLine(id)) longestFee = Math.max(longestFee, unit.len);
    const pace = feePace(longestFee, BEAD_LOOK);
    this._flow.setPace(pace.pitch, pace.speed);
    // THE MINT'S RIDES TAKE THE SAME TRIP (`ridePace`): every mint line, and the delegators' rides on
    // along the staked row, at the one multiple that runs the longest of them in `FEE_TRIP_S`.
    let longestMint = 0;
    for (const [id, unit] of this._pipeBy) if (pipeSide(id) === "in" && id !== "mint.header") longestMint = Math.max(longestMint, unit.len);
    for (const [, r] of this._rides) if (pipeSide(r.p.pipe) === "in") longestMint = Math.max(longestMint, r.len);
    this._mintPace = ridePace(longestMint, pace.speed);
    this._buildMachines(L);

    // The MEASURING MARKS: one per round step of $DAG (`scaleMarks`), drawn ON each vessel's glass as a short
    // arc across its front (user, 2026-12-03: the lines behind the planes distracted; "subtle
    // measurement lines on the glass containers itself make more sense"). A fixed pool per tank (at
    // most `SCALE_MARKS_MAX`), placed when a reading lands (`_placeScale`): a full tank is the whole supply.
    this._scaleRows = [];
    const arc: number[] = [];
    for (let k = 0; k <= MARK_SEG; k++) {
      const a = -MARK_ARC + (2 * MARK_ARC * k) / MARK_SEG;
      arc.push(r * 1.003 * Math.sin(a), 0, r * 1.003 * Math.cos(a));
    }
    const markGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(arc, 3)); // event-time
    // The figure's patch: a strip of the same cylinder, from the arc's end round to the right.
    const rr = r * 1.004, a0 = MARK_ARC + MARK_TEXT.gap / r, span = (MARK_TEXT.h * 2) / r;
    const tp: number[] = [], tuv: number[] = [], ti: number[] = [];
    for (let k = 0; k <= MARK_TEXT.seg; k++) {
      const u = k / MARK_TEXT.seg, a = a0 + span * u;
      tp.push(rr * Math.sin(a), -MARK_TEXT.h / 2, rr * Math.cos(a), rr * Math.sin(a), MARK_TEXT.h / 2, rr * Math.cos(a));
      tuv.push(u, 0, u, 1);
      if (k < MARK_TEXT.seg) ti.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
    }
    const textGeo = new THREE.BufferGeometry() // event-time
      .setAttribute("position", new THREE.Float32BufferAttribute(tp, 3))
      .setAttribute("uv", new THREE.Float32BufferAttribute(tuv, 2));
    textGeo.setIndex(ti);
    this._geo.push(markGeo, textGeo);
    for (const t of this._tanks) {
      const lines: THREE.Line[] = [];
      for (let i = 0; i < SCALE_MARKS_MAX; i++) {
        const line = new THREE.Line(markGeo, this._scaleMat); // event-time
        line.renderOrder = 3;
        const text = new THREE.Mesh(textGeo, this._scaleTextMats[i]); // event-time
        text.renderOrder = 3;
        line.add(text);
        lines.push(line);
        this._scale.push(line);
        t.group.add(line);
      }
      this._scaleRows.push({ y: 0, h: t.slot.h, lines });
    }

    this._applyRouting();
    this._restyle();
    this._bakeLay(L);
    this.setLevels(this._levels);
    this.setUnbonding(this._unbonding);
    this._applySubject();
  }

  /** A bracket: an invisible slab on its floor that picks it. It draws NOTHING (user, 2026-12-03: the
   *  footprints went once the shelves stood) — its name at the foot and its column say it. */
  private _buildFrame(f: BracketFrame): Frame {
    const sx = f.max[0] - f.min[0], sz = f.max[2] - f.min[2];
    const cx = (f.min[0] + f.max[0]) / 2, cz = (f.min[2] + f.max[2]) / 2;
    const slabGeo = new THREE.BoxGeometry(sx, SLAB_H, sz); // event-time
    this._geo.push(slabGeo);
    const slab = new THREE.Mesh(slabGeo, this._slabMat); // event-time
    slab.position.set(cx, f.min[1] + SLAB_H / 2, cz);
    slab.visible = false;
    slab.userData.pick = { kind: "plant", id: f.id, side: f.side } satisfies PickDescriptor;
    this.group.add(slab);
    // Team's slab picks nothing (`isPlantSubject`: Team is no holder, its containers are).
    if (isPlantSubject(f.id)) this._pickables.push(slab);
    return { id: f.id, bracket: f.id, slab, presence: 1, presenceT: 1, focus: 0, focusT: 0 };
  }

  /** One glass tube from `a` to `b`, overrunning each end by its radius unless that end is FLUSH
   *  (`overA` / `overB` false: it meets a fitting's end) (event-time). */
  private _tube(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, R: number = PLANT_LOOK.tubeR, overA = true, overB = true): THREE.Mesh {
    const oa = overA ? R : 0, ob = overB ? R : 0;
    const tg = new THREE.CylinderGeometry(R, R, a.distanceTo(b) + oa + ob, 16, 1, true); // event-time
    this._geo.push(tg);
    const tube = new THREE.Mesh(tg, mat); // event-time
    const dir = b.clone().sub(a).normalize(); // event-time
    tube.position.copy(a).add(b).multiplyScalar(0.5).addScaledVector(dir, (ob - oa) / 2);
    tube.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); // event-time
    tube.renderOrder = 2;
    this.group.add(tube);
    return tube;
  }

  /** A run of pipe between fittings (event-time): a plain tube when it is straight, else a tube
   *  swept along it with its gentle corners rounded at the pipe's one bend. Flush at both ends. */
  private _run(run: readonly Vec3[], mat: THREE.Material): THREE.Mesh {
    if (run.length === 2) return this._tube(new THREE.Vector3(...run[0]), new THREE.Vector3(...run[1]), mat, PLANT_LOOK.tubeR, false, false); // event-time
    const pts = roundPath(run, PIPE_BEND).map((q) => new THREE.Vector3(q[0], q[1], q[2])); // event-time
    const curve = new PolyCurve(pts); // event-time
    const tg = new THREE.TubeGeometry(curve, Math.min(TUBE_SEG.max, Math.max(8, Math.ceil(curve.total / TUBE_SEG.step))), PLANT_LOOK.tubeR, 16, false); // event-time
    this._geo.push(tg);
    const tube = new THREE.Mesh(tg, mat); // event-time
    tube.renderOrder = 2;
    this.group.add(tube);
    return tube;
  }

  /** What a fitting's glass holds over its pipe's body, on this ground (`PLANT_LOOK.fit`). */
  private _fitFill: number = PLANT_LOOK.fit;
  /** A FITTING'S EXTRA FILL (user, 2026-12-07): a tee or an elbow draws in its PIPE'S OWN glass, so it
   *  lights and fades with the line; its fill is raised for its own draw alone — set before, cleared
   *  after, the shared material re-uploaded each time (`uniformsNeedUpdate`). No allocation per frame. */
  private readonly _fillOn = (_r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material): void => {
    const g = m as GlassMaterial;
    if (!g.uniforms?.uFill) return;
    g.uniforms.uFill.value = this._fitFill;
    g.uniformsNeedUpdate = true;
  };
  private readonly _fillOff = (_r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material): void => {
    const g = m as GlassMaterial;
    if (!g.uniforms?.uFill) return;
    g.uniforms.uFill.value = 0;
    g.uniformsNeedUpdate = true;
  };
  /** Marks a mesh a FITTING: it draws with the fitting's extra fill (event-time). */
  private _fitting<M extends THREE.Mesh>(mesh: M): M {
    mesh.onBeforeRender = this._fillOn;
    mesh.onAfterRender = this._fillOff;
    return mesh;
  }

  /** An ELBOW FITTING round one corner (event-time): a sleeve the tees' size swept from `a` round the
   *  corner to `b`, turning at the pipe's one bend (`PIPE_BEND`), where the beads turn. */
  private _elbow(way: readonly Vec3[], mat: THREE.Material): THREE.Mesh {
    const pts = roundPath(way, PIPE_BEND).map((q) => new THREE.Vector3(q[0], q[1], q[2])); // event-time
    const eg = new THREE.TubeGeometry(new PolyCurve(pts), 16, TEE.r, 16, false); // event-time
    this._geo.push(eg);
    const elbow = new THREE.Mesh(eg, mat); // event-time
    elbow.renderOrder = 2;
    this.group.add(elbow);
    return this._fitting(elbow);
  }

  /** A straight piece of pipe, STOPPED AT EVERY FITTING it meets (`trimAtTees`): the glass is
   *  see-through, so a pipe inside a tee's sleeve showed through it. */
  private _pieceTube(run: readonly Vec3[], mat: THREE.Material, R: number = PLANT_LOOK.tubeR, capped = false, elbowed = false): THREE.Mesh {
    const c = trimAtTees(run[0], run[1], this._layout?.tees ?? [], TEE.run, TEE.branch);
    const a = new THREE.Vector3(...c.a), b = new THREE.Vector3(...c.b); // event-time
    // A CAPPED piece ends AT its end, closed by a disc of the same glass, a child so it stands, fades
    // and lights with the tube; an end cut at a fitting stays open inside the sleeve.
    const tube = this._tube(a, b, mat, R, !capped && !c.cutA, !capped && !c.cutB);
    if (capped) {
      const len = a.distanceTo(b);
      // An ELBOWED first end meets an elbow fitting (the wide collector's start): open there.
      for (const [cut, sign] of [[c.cutA || elbowed, -1], [c.cutB, 1]] as const) {
        if (cut) continue;
        const cg = new THREE.CircleGeometry(R, 16); // event-time
        this._geo.push(cg);
        const cap = new THREE.Mesh(cg, mat); // event-time
        // The tube's local axis is +y; the disc faces out along it.
        cap.position.set(0, (sign * len) / 2, 0);
        cap.rotation.x = -sign * Math.PI / 2;
        cap.renderOrder = 2;
        tube.add(cap);
      }
    }
    return tube;
  }

  /** One pipe: its tube and, for a pipe that is a subject, a pick proxy along each segment. */
  private _buildPipe(pipe: PipeId, path: readonly Vec3[]): void {
    const id = pipeSubject(pipe);
    // The path its beads ride, bends rounded (`roundPath`): the drawn pipe's own, or the longer one
    // the layout names (`beadPaths` — a mint drop's from the Input, a fee line's into the Output).
    // Every pipe turns at the one bend (`PIPE_BEND`), tight enough to stay inside a fitting.
    const bend = PIPE_BEND;
    const ride = roundPath(this._layout?.beadPaths.get(pipe) ?? path, bend);
    const flat: number[] = [];
    for (const p of ride) flat.push(p[0], p[1], p[2]);
    const cum = new Float32Array(ride.length); // event-time
    for (let i = 1; i < ride.length; i++) cum[i] = cum[i - 1] + Math.hypot(ride[i][0] - ride[i - 1][0], ride[i][1] - ride[i - 1][1], ride[i][2] - ride[i - 1][2]);
    const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(flat, 3)); // event-time
    this._geo.push(geo);
    // The axis line is never drawn (the tube is the pipe); it carries the pipe's colour material.
    const mat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false }); // event-time
    const line = new THREE.Line(geo, mat); // event-time
    line.visible = false;
    line.renderOrder = 3;
    this.group.add(line);
    // THE PIPE IS A GLASS TUBE (user, 2026-12-03: the pipes were "tiny and simple lines", then "make
    // them look like glass also, now they are fuzzy"): the vessels' own glass along each segment — a
    // clear body that firms to a crisp edge where the wall turns away — wide enough that the beads
    // run INSIDE it. EVERY CORNER WEARS AN ELBOW FITTING (user, 2026-12-06: "A, elbow fittings"; a
    // swept tube's inner wall turned far tighter than its outer one, and side-by-side lanes' bends did
    // not nest): the pipe is its straight runs, each stopped at a fitting, and a short sleeve round
    // each corner (`elbowSplit`), the tees' own size, which the beads turn inside.
    const tubeMat = vesselGlass(this._keyDir);
    // The drawn tube stops at a fitting's end where the pipe starts or ends on one (`trimAtTees`).
    const cutPath = path.map((p): Vec3 => p);
    if (cutPath.length >= 2) {
      const all = this._layout?.tees ?? [], n = cutPath.length;
      cutPath[0] = trimAtTees(cutPath[0], cutPath[1], all, TEE.run, TEE.branch).a;
      cutPath[n - 1] = trimAtTees(cutPath[n - 2], cutPath[n - 1], all, TEE.run, TEE.branch).b;
    }
    // A pipe the layout cuts into PIECES (the mint header) is drawn as those, each in its own glass
    // and lit with the tanks it serves; its own runs are not drawn.
    const cut = (this._layout?.pieces ?? []).filter((c) => c.pipe === pipe);
    const tubes: THREE.Mesh[] = [];
    if (cut.length === 0) {
      const split = elbowSplit(cutPath, ELBOW_REACH);
      for (const r of split.runs) tubes.push(this._run(r, tubeMat));
      for (const e of split.elbows) tubes.push(this._elbow([e.a, e.at, e.b], tubeMat));
    }
    for (const c of cut) {
      const cm = vesselGlass(this._keyDir);
      // A WIDE piece is a fitting's width: the fees' manifold.
      const tube = this._pieceTube(c.run, cm, c.wide ? TEE.r : PLANT_LOOK.tubeR, c.capped, c.elbowed);
      // A pipe drawn in pieces picks by them (the manifold is not on the pipe's own path).
      const proxy = this._proxy(c.run[0], c.run[c.run.length - 1], id, id === "deck" ? pipeSide(pipe) ?? undefined : undefined) ?? undefined;
      this._stubs.push({ serves: c.serves, tube, mat: cm, of: pipe, lit: true, always: true, proxy, run: c.run });
    }
    const proxies: THREE.Mesh[] = [];
    // A header carries its deck side, a valve pipe its own (`valve`: the run and its two tanks).
    const pickSide: PlantSide | undefined = id === "deck" ? pipeSide(pipe) ?? undefined : valveTankOf(id) != null ? "valve" : undefined;
    for (let i = 1; i < path.length && cut.length === 0; i++) {
      const proxy = this._proxy(path[i - 1], path[i], id, pickSide);
      if (proxy) proxies.push(proxy);
    }
    // THE TEES: where this pipe splits off or into another, a fitting — a sleeve round the through
    // pipe and a shorter one round the branch, in the pipe's own glass, a little wider than the tube.
    for (const f of this._layout?.tees ?? []) {
      if (f.pipe !== pipe) continue;
      const at = new THREE.Vector3(...f.at), run = new THREE.Vector3(...f.run), br = new THREE.Vector3(...f.branch); // event-time
      // A piece that serves named tanks wears its own copy of the glass, so it lights with THEM.
      const fm = f.serves ? vesselGlass(this._keyDir) : tubeMat;
      // The sleeves end flush where the pipes stop, and the branch sleeve starts on the through
      // sleeve's wall, so no glass stands inside other glass.
      // A tee on a fitting-wide pipe (the fees' manifold) stands a size up (`TEE.wide`), or its
      // through sleeve would be the pipe itself and the T would not read as a part (user, 2026-12-06:
      // "use an actual t-junction for the outgoing line to fees circle").
      const tr = f.wide ? TEE.r * TEE.wide : TEE.r;
      const through = this._fitting(this._tube(at.clone().addScaledVector(run, -TEE.run), at.clone().addScaledVector(run, TEE.run), fm, tr, false, false)); // event-time
      const branch = this._fitting(this._tube(at.clone().addScaledVector(br, tr), at.clone().addScaledVector(br, TEE.branch), fm, tr, false, false)); // event-time
      if (f.serves) {
        through.visible = branch.visible = false;
        // THE HEADER IS ONE PIPE WHERE A TANK IS OFF THE STAGE (user, 2026-12-06: "the bottom
        // horizontal pipe is not one pipe but has missing sections"): the header's pieces stop at
        // this fitting's ends, so while its tank does not stand — no fitting — a plain length of pipe
        // fills its place, standing with the header pieces that meet here.
        const own = f.serves[0];
        const meet = (this._layout?.stubs ?? []).filter((st) => st.pipe === pipe && st.run.some((q) => Math.hypot(q[0] - f.at[0], q[1] - f.at[1], q[2] - f.at[2]) < 1e-6));
        const beyond = [...new Set(meet.flatMap((st) => st.serves))].filter((id) => id !== own);
        // The through sleeve is part of the LINE: it lights with its own tank and with every tank
        // the header serves beyond it (`litBy`), in its own glass, so a lit header has no dark joint;
        // the branch sleeve lights with its own tank alone.
        const tm = vesselGlass(this._keyDir);
        through.material = tm;
        this._stubs.push({ serves: f.serves, needs: beyond, litBy: [...f.serves, ...beyond], tube: through, mat: tm, of: pipe, lit: true }, { serves: f.serves, needs: beyond, tube: branch, mat: fm, of: pipe, lit: true });
        // THE LINE'S LAST TANK TAKES A BEND, NOT A TEE (user, 2026-12-06: "community stake mint does
        // not need a t junction"): while no tank beyond this one stands, nothing runs on, so the
        // fitting is replaced by a plain rounded turn of the pipe into its tank.
        {
          const em = vesselGlass(this._keyDir);
          const way = roundPath([
            [f.at[0] - f.run[0] * TEE.run, f.at[1] - f.run[1] * TEE.run, f.at[2] - f.run[2] * TEE.run], f.at,
            [f.at[0] + f.branch[0] * TEE.branch, f.at[1] + f.branch[1] * TEE.branch, f.at[2] + f.branch[2] * TEE.branch],
          ], PIPE_BEND).map((q) => new THREE.Vector3(q[0], q[1], q[2])); // event-time
          const eg = new THREE.TubeGeometry(new PolyCurve(way), 16, TEE.r, 16, false); // event-time
          this._geo.push(eg);
          const elbow = this._fitting(new THREE.Mesh(eg, em)); // event-time
          elbow.renderOrder = 2;
          elbow.visible = false;
          this.group.add(elbow);
          this._stubs.push({ serves: f.serves, unless: beyond, tube: elbow, mat: em, of: pipe, lit: true });
        }
        if (beyond.length) {
          const gm = vesselGlass(this._keyDir);
          const fill = this._tube(at.clone().addScaledVector(run, -TEE.run), at.clone().addScaledVector(run, TEE.run), gm, PLANT_LOOK.tubeR, false, false); // event-time
          fill.visible = false;
          this._stubs.push({ serves: beyond, unless: f.serves, tube: fill, mat: gm, of: pipe, lit: true });
        }
      }
      else {
        // Its own glass, so it can light with a line it is not the pipe of (`Stub.meets`).
        for (const sleeve of [through, branch]) {
          const om = vesselGlass(this._keyDir);
          sleeve.material = om;
          this._stubs.push({ serves: [], tube: sleeve, mat: om, of: pipe, lit: true, always: true, at: f.at });
        }
      }
    }
    // The staked row's header and stubs, in the pipe's own material, that no bead rides: each piece
    // stands only while a tank it serves does.
    for (const st of this._layout?.stubs ?? []) {
      if (st.pipe !== pipe) continue;
      const sm = vesselGlass(this._keyDir);
      const tube = this._pieceTube(st.run, sm);
      tube.visible = false;
      // The whole line picks as its pipe (user, 2026-12-06: the mint-to-staking line "has no hover
      // effect" along the staked row's header): a piece's proxy is in the pick list while it stands.
      const proxy = this._proxy(st.run[0], st.run[1], id) ?? undefined;
      this._stubs.push({ serves: st.serves, tube, mat: sm, of: pipe, lit: true, proxy, run: st.run });
    }
    const bracket = isBracketId(id) ? id : bracketOf(id);
    const unit: Pipe = {
      id, bracket, pipe, line, mat, tubes, tubeMat, proxies, pts: new Float32Array(flat), cum, len: pipeLength(ride), // event-time
      fee: feeNetOf(id) != null, filterMul: 1, hue: 0, plain: true, on: !isCommunityLine(pipe),
      valve: valveTankOf(id) != null, wake: 0, wakeT: 0, hold: 0, live: false,
      presence: 1, presenceT: 1, focus: 0, focusT: 0,
    };
    for (const t of tubes) t.visible = unit.on;
    this._pipes.push(unit);
    this._pipeBy.set(pipe, unit);
    // A pipe ridden BACKWARDS along this tube (`PlantLayout.reverse`, an unstake up the staking
    // pipe): the same polyline reversed, this pipe's own unit, so the tube wakes and lights as one.
    for (const [rev, of] of this._layout?.reverse ?? []) {
      if (of !== pipe) continue;
      const n = ride.length, pts = new Float32Array(n * 3), wc = new Float32Array(n); // event-time
      for (let i = 0; i < n; i++) {
        pts.set(ride[n - 1 - i], i * 3);
        wc[i] = cum[n - 1] - cum[n - 1 - i];
      }
      this._rides.set(rev, { pts, cum: wc, len: unit.len, to: (pipeTanks(rev)[0] ?? "manifold") as PartId, p: unit });
      this._pipeBy.set(rev, unit);
    }
    // Its branch rides (a pipe whose beads part at a tee): the same rounding, one polyline per tank.
    for (const br of this._layout?.branches.get(pipe) ?? []) {
      const way = roundPath(br.path, PIPE_BEND);
      const pts = new Float32Array(way.length * 3), wc = new Float32Array(way.length); // event-time
      way.forEach((q, i) => {
        pts.set(q, i * 3);
        if (i) wc[i] = wc[i - 1] + Math.hypot(q[0] - way[i - 1][0], q[1] - way[i - 1][1], q[2] - way[i - 1][2]);
      });
      this._rides.set(br.ride, { pts, cum: wc, len: pipeLength(way), to: br.to, p: unit });
    }
  }

  /** WHICH OF EACH FEE LINE'S TWO PATHS A NETWORK USES (event-time: the wallets reading changed): a
   *  network named here rises from Community (its owner wallet is unread), every other listed one from
   *  the Metagraphs tank. Only the drawn path changes, never the pipe set. */
  setPayerless(nets: readonly string[]): void {
    this._payerless = new Set(nets);
    this._applyRouting();
  }

  private _applyRouting(): void {
    let changed = false;
    for (const p of this._pipes) {
      const net = feeNetOf(p.id);
      if (net == null || !this._feeNets.includes(net) || p.id === UNLISTED_FEE_LINE) continue;
      const community = isCommunityLine(p.pipe);
      const on = community === this._payerless.has(net);
      if (on !== p.on) { p.on = on; for (const t of p.tubes) t.visible = on; changed = true; }
    }
    if (!changed) return;
    this._syncPickables();
    this._dirty = true;
  }

  /** A pick proxy along one straight run of a pipe (event-time): an invisible box a little wider than
   *  the tube, picking as `id`. Null for a run of no length. */
  private _proxy(from: Vec3, to: Vec3, id: PlantId, side?: PlantSide): THREE.Mesh | null {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to); // event-time
    const seg = a.distanceTo(b);
    if (!(seg > 0)) return null;
    const k = PLANT_LOOK.pick;
    const pg = new THREE.BoxGeometry(seg + k, k, k); // event-time
    this._geo.push(pg);
    const proxy = new THREE.Mesh(pg, this._slabMat); // event-time
    proxy.position.copy(a).add(b).multiplyScalar(0.5);
    proxy.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize()); // event-time
    proxy.visible = false;
    proxy.userData.pick = { kind: "plant", id, ...(side ? { side } : {}) } satisfies PickDescriptor;
    this.group.add(proxy);
    return proxy;
  }

  /** The pick list: the shown tanks, the brackets' floors, the drawn pipes' proxies and standing
   *  pieces', the machines. */
  private _syncPickables(): void {
    this._pickables.length = 0;
    for (const t of this._tanks) if (t.shown) this._pickables.push(t.shell);
    for (const f of this._frames) if (isPlantSubject(f.id)) this._pickables.push(f.slab);
    for (const p of this._pipes) if (p.on) for (const x of p.proxies) this._pickables.push(x);
    for (const st of this._stubs) if (st.proxy && st.tube.visible) this._pickables.push(st.proxy);
    for (const m of this._machines) this._pickables.push(m.mesh);
  }

  /** THE INPUT AND OUTPUT TERMINALS ARE GLASS PORTS (user, 2026-12-04, option B: the words on the
   *  pointed plates were "hard to read" and the two ends "need attention"). A round port at each end
   *  of the deck, facing the front, touching its pipe: a film of glass, a dim rim and a hub. INPUT's
   *  rim FILLS clockwise from the top as the epoch runs out (`setEpochClock`; the mint is paid once an
   *  epoch) and stands empty unmeasured; OUTPUT's rim LIGHTS when a fee lands and fades (`feeLanded`;
   *  fees have no schedule). The names are signs over the ports. Both pick the deck. The protocol has
   *  no burn operation, so nothing here is a flame. */
  private _buildMachines(L: PlantLayout): void {
    const r = IO_PORT.r;
    const disc = new THREE.CircleGeometry(r, PORT.seg), hub = new THREE.CircleGeometry(PORT.hub, 24); // event-time
    const ring = new THREE.RingGeometry(r - PORT.t, r, PORT.seg, 1); // event-time
    // The lit rim is the same width on both ports (Fees lights it whole when a fee lands); Mint's
    // copy draws only the epoch's fill, with the face's sector inside it and the head at its edge.
    const wideRing = new THREE.RingGeometry(r - PORT.arcT, r + 0.03, PORT.seg, 1); // event-time
    const fillRing = wideRing.clone(); // event-time
    const sector = new THREE.CircleGeometry(r - PORT.arcT, PORT.seg); // event-time
    const headGeo = new THREE.CircleGeometry(PORT.headR, 20); // event-time
    fillRing.setDrawRange(0, 0);
    sector.setDrawRange(0, 0);
    this._geo.push(disc, hub, ring, wideRing, fillRing, sector, headGeo);
    for (const t of L.terminals) {
      const out = t.id === "io.out";
      const basic = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); // event-time
      const mat = basic(), rimMat = basic(), arcMat = basic();
      const mesh = new THREE.Mesh(disc, mat); // event-time
      mesh.position.set(t.at[0], t.at[1], t.at[2]);
      mesh.renderOrder = 3;
      mesh.userData.pick = { kind: "plant", id: "deck", side: out ? "out" : "in" } satisfies PickDescriptor;
      const track = new THREE.Mesh(ring, rimMat), dot = new THREE.Mesh(hub, rimMat); // event-time
      // The lit rim has its own geometry (its draw range is the epoch's fill), turned to start at
      // the top and run clockwise.
      const arc = new THREE.Mesh(out ? wideRing : fillRing, arcMat); // event-time
      arc.rotation.set(0, Math.PI, Math.PI / 2);
      track.renderOrder = dot.renderOrder = 4;
      arc.renderOrder = 5;
      mesh.add(track, dot, arc);
      let pie: THREE.Mesh | null = null, pieMat: THREE.MeshBasicMaterial | null = null, head: THREE.Mesh | null = null;
      if (!out) {
        pieMat = basic();
        pie = new THREE.Mesh(sector, pieMat); // event-time
        pie.rotation.copy(arc.rotation);
        pie.renderOrder = 4;
        head = new THREE.Mesh(headGeo, arcMat); // event-time
        head.position.z = 0.01;
        head.renderOrder = 6;
        head.visible = false;
        arc.add(head);
        mesh.add(pie);
        joinBloom(head);
      }
      this.group.add(mesh);
      this._machines.push({ id: "deck", bracket: "deck", mesh, mat, rimMat, arc, arcMat, pie, pieMat, head, out, presence: 1, presenceT: 1, focus: 0, focusT: 0 });
      // What the deck SHOWS is $DAG entering and leaving the supply; the mint and the fees are what move it
      // (user, 2026-12-06, option A: "Issued" / "Removed"; the mechanism's words left the scene later that day).
      // Centred over its circle (user, 2026-12-06: "should be centered above the circle").
      const nameY = t.at[1] + r + PORT.signGap + PORT.signH / 2;
      const sign = makeSign(this._colors, out ? "Removed" : "Issued", t.at[0], nameY, t.at[2], PORT.signH, "center");
      this._signs.push(sign);
      this.group.add(sign);
      // Its clock, where the layout stands its label.
      const at = L.labels.get(t.id);
      if (at) {
        // The clock alone ("epoch N", "N seconds ago"): the mechanism's words ("by the mint" / "as
        // fees") left the scene (user, 2026-12-06: "we'll mention those details elsewhere"). OVER its
        // name, centred, on both plants: nothing but the name stands above a circle. On a phone at the
        // name's own size (`clockHTall`; user, 2026-12-08: "The 'epoch' and 'seconds ago' text is very
        // small on phone" — beside the circle it had no room to grow, Issued's ran to the screen's edge).
        const ch = L.arrangement === "tall" ? PORT.clockHTall : PORT.clockH;
        // A sign's letters stand about half its plane, so a quarter of each height is half a line.
        const y = nameY + PORT.signH / 4 + PORT.clockOver + ch / 4;
        const live = makeLiveSign(this._colors, t.at[0], y, at[2], ch, "center");
        this._signs.push(live);
        this.group.add(live);
        if (out) this._ageSign = live; else this._epochSign = live;
      }
    }
    this._ageS = -1;
    this._writeEpoch();
    this._arcSegs = -1;
  }

  /** The epoch's clock (event-time: a read landed): when the epoch on screen began and how long an
   *  epoch runs; unmeasured, the ring stands empty (rule 10, `epochProgress`). */
  setEpochClock(clock: EpochClock | null): void {
    this._clock = clock;
    this._writeEpoch();
  }

  private _writeEpoch(): void {
    if (this._epochSign) setSignText(this._epochSign, this._clock ? `epoch ${this._clock.epoch.toLocaleString("en-US")}` : "");
  }

  /** When the last fee was paid (event-time: a read landed); null while none is read. Stands only
   *  until a fee has arrived at the port. */
  setFeeAt(at: number | null): void {
    if (this._feeArrived) return;
    this._feeAt = at;
    this._ageS = -1;
  }

  /** A fee landed (event-time, reduced motion: no bead runs): Output's rim lights and fades. */
  feeLanded(): void {
    this._feeFlash = PORT.flashS;
    this._flashCol.copy(this._accentC);
    this._feeArrives();
  }

  /** A fee reached the port: the Fees clock starts again from now. */
  private _feeArrives(): void {
    this._feeArrived = true;
    this._feeAt = Date.now();
    this._ageS = -1;
  }

  /** A global's events (event-time: an exact read arrived for a global newer than the view's entry).
   *  ONE BEAD PER EVENT: a bead says something moved on this pipe, every bead the same; the amount is
   *  the cards' (user, 2026-12-03). An event of no amount releases none; a pipe the layout does not
   *  hold carries nothing. */
  release(events: readonly SupplyEvent[]): void {
    // NOTHING IS RELEASED WHILE THE PLANT ARRIVES. Its beads are drawn at nothing through the entry, yet
    // they would still run and ARRIVE: a fee's would restart Removed's clock and light its circle, a
    // drop's light a vessel, for an arrival nobody saw. The events are not lost: the cards and the
    // vitals count them, and Removed's clock keeps the last fee's paid time from the read (`setFeeAt`)
    // until a bead the reader sees arrives.
    if (this._entering) return;
    for (const e of events) {
      const p = this._pipeBy.get(e.pipe);
      // A pipe that is not drawn (a valve whose staked tank is off the stage) carries nothing.
      if (!p || !p.on) continue;
      // A staking event: a delegation pulses its staked tank's outline (nothing moves, so no beads
      // and no valve wakes — the pulse is its acknowledgement); a withdrawal pulses the tank's
      // unbonding compartment (a move inside the tank, no pipe). Locks, collateral, unlocks and payouts run
      // beads below and wake their valve.
      if (e.kind === "delegation" || e.kind === "withdrawal") {
        const gi = groupIndex(e.pipe);
        if (gi >= 0) (e.kind === "delegation" ? this._tankPulse : this._unbPulse)[gi] = PLANT_LOOK.pulseS;
        this._dirty = true;
        continue;
      }
      if (p.valve) p.hold = PLANT_LOOK.wakeS;
      // The headers run no bead of their own: a mint drop's bead and a fee line's ride through them
      // (`beadPaths`), so the element that leaves the Input is the one that turns down into its tank.
      if (e.pipe === "mint.header" || e.pipe === "burn.header") continue;
      if (!(e.amount > 0)) continue;
      // WHERE THE TUBE BECOMES TWO THE BEAD PARTS (user, 2026-12-05): one bead per standing tank's
      // ride, released together, so they travel as one until the tee where their ways part. A pipe
      // with no standing branch runs its own path.
      let parted = false;
      // A mint line's beads ride at the mint's pace (`ridePace`), every other at the plant's.
      const k = pipeSide(e.pipe) === "in" ? this._mintPace : 1;
      for (const br of this._layout?.branches.get(e.pipe) ?? []) {
        const r = this._rides.get(br.ride);
        if (!r || !this._standing(br.to)) continue;
        this._flow.release(br.ride, 1, r.len, 0, 1, k);
        parted = true;
      }
      if (!parted) this._flow.release(e.pipe, 1, p.len, 0, 1, k);
    }
  }

  /** Drop every bead (the view was left, or motion is reduced). */
  clearBeads(): void {
    this._flow.clear();
    this._tankPulse.fill(0);
    this._unbPulse.fill(0);
    for (const p of this._pipes) { p.hold = 0; p.live = false; p.wakeT = 0; }
    for (const t of this._tanks) t.arrive = 0;
    this._feeArrived = false;
    this._dirty = true;
  }

  /** The tanks' readings as shares of the ledger supply (event-time: a reading landed). A tank
   *  absent from the map is not on the stage; `null` is a tank whose reading has not landed — its
   *  shell stands empty. */
  setLevels(shares: ReadonlyMap<PlantId, number | null>, ledger: number | null = this._ledger, castKnown = this._castKnown): void {
    this._levels = shares;
    this._castKnown = castKnown;
    this._ledger = ledger;
    // One scale for every tank: a full tank is the whole supply. The marks move only here, when the
    // ledger reading lands.
    this._placeScale();
    let changed = false;
    for (const t of this._tanks) {
      const share = shares.get(t.id);
      const shown = tankOnStage(t.id, share);
      if (shown !== t.shown) {
        t.shown = shown;
        t.group.visible = shown;
        // A tank a reading puts on the stage mid-entry falls in from now.
        if (shown && this._entering) t.onAt = this._entryT;
        if (this._entering) this._entryStep(t);
        changed = true;
      }
      const panel = this._panels.get(t.id);
      if (panel) panel.visible = shown;
      const lock = this._locks.get(t.id);
      if (lock) lock.visible = shown;
      // Three states: no reading (null) is the empty shell; a measured zero is a PLATE, the film
      // drawn muted; anything else is its level.
      const plate = shown && share === 0;
      if (plate !== t.plate) { t.plate = plate; this._dirty = true; }
      const level = this._levelOf(t);
      t.fill.visible = shown && level > 0;
      this._placeFill(t, level);
    }
    // The staked row's header and stubs reach only the tanks that stand.
    for (const st of this._stubs) {
      if (st.always) continue;
      let on = false;
      for (const id of st.serves) if (tankOnStage(id, shares.get(id))) { on = true; break; }
      // A filler stands only while the fitting it replaces does not.
      if (on && st.unless) for (const id of st.unless) if (tankOnStage(id, shares.get(id))) { on = false; break; }
      // A fitting stands only while the line runs on past it to a tank that stands.
      if (on && st.needs) { on = false; for (const id of st.needs) if (tankOnStage(id, shares.get(id))) { on = true; break; } }
      if (on !== st.tube.visible) { st.tube.visible = on; changed = true; }
    }
    // A valve pair is drawn only while its staked tank stands.
    for (const p of this._pipes) {
      const tank = p.valve ? valveTankOf(p.id) : null;
      if (tank == null) continue;
      const on = tankOnStage(tank, shares.get(tank));
      if (on !== p.on) { p.on = on; for (const t of p.tubes) t.visible = on; changed = true; }
    }
    // THE SHOWN SET MOVED, SO THE EMPHASIS IS RESOLVED AGAIN: what is lit under the subject asks which
    // tanks stand (`pipeLit`'s `standing`, the stubs' tanks, `litTerminals`), so a reading that brings a
    // staked tank on or off the stage under a hovered or committed holder re-lights its pipes, stubs and
    // circles now, not at the next change of subject. It also marks the materials dirty: a tank newly
    // shown has never had them written.
    if (changed) this._applySubject();
    if (!changed && this._anchors.size) return;
    // The shown set moved: the pick list and the label anchors follow it.
    this._syncPickables();
    this._anchors = this._labelAnchors();
  }

  /** EACH TANK'S READING for its panel (event-time: a supply reading landed) — `tankReadings`, the one
   *  source the levels are drawn from too. */
  setReadings(readings: ReadonlyMap<PlantId, TankReading | null>): void {
    this._readings = readings;
    this._writePanels();
  }

  private _writePanels(): void {
    for (const [id, panel] of this._panels) {
      const w = panelWords(this._readings.get(id));
      // The share alone: the scale marks already state the amount.
      setPanelText(panel, w.share, w.amount);
    }
  }

  /** EACH STAKED TANK'S UNBONDING, as its share of the tank's fill (event-time: a holders reading or
   *  the unbonding queue landed). A tank absent, null or at 0 draws no compartment (NO SIGNAL while
   *  the queue is unread — never a guessed band). */
  setUnbonding(fracs: ReadonlyMap<PlantId, number | null>): void {
    this._unbonding = fracs;
    for (const t of this._tanks) {
      if (!t.unb) continue;
      const f = fracs.get(t.id);
      const frac = f != null && f > 0 ? Math.min(1, f) : 0;
      if (frac !== t.unbFrac) { t.unbFrac = frac; this._dirty = true; }
      this._placeFill(t, this._levelOf(t));
    }
  }

  /** A tank's drawn level from the last readings (a fraction of its height): none unread, the film for
   *  a plate, else its share (`levelOf`). The one expression `setLevels` and `setUnbonding` read. */
  private _levelOf(t: Tank): number {
    const share = this._levels.get(t.id);
    return share == null ? 0 : t.plate ? FILM_MIN : levelOf(share);
  }

  /** The scale marks at each round step of $DAG on the current scale, their figures written when
   *  they change (event-time); the pool's rest hidden, and all of it while the ledger is not read. */
  private _placeScale(): void {
    const marks = scaleMarks(this._ledger);
    for (const row of this._scaleRows) {
      row.lines.forEach((line, i) => {
        line.visible = i < marks.length;
        if (i < marks.length) line.position.y = row.y + marks[i]!.at * row.h;
      });
    }
    const words = marks.map((m) => compactNumber(m.amount));
    const key = words.join("|");
    if (key === this._markWords) return;
    this._markWords = key;
    words.forEach((w, i) => {
      const c = this._scaleCanvases[i]!;
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      g.font = "600 40px system-ui, -apple-system, sans-serif";
      g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = "#fff";
      g.fillText(w, 0, 34);
      this._scaleTextMats[i]!.map!.needsUpdate = true;
    });
    this._dirty = true;
  }

  /** A tank's fill at `level` (a fraction of its height): a staked tank's unbonding share stands as a
   *  separate band at the fill's top, the rest of the fill below it, so the two sum to the level. */
  private _placeFill(t: Tank, level: number): void {
    const h = Math.max(level * t.grow, 1e-4) * t.slot.h;
    const band = t.unb && t.shown && level > 0 && !t.plate ? t.unbFrac * h : 0;
    t.fill.scale.y = Math.max(h - band, 1e-4);
    if (!t.unb) return;
    t.unb.visible = band > 0;
    t.unb.scale.y = Math.max(band, 1e-4);
    t.unb.position.y = h - band;
  }

  /** THE BOX THE CAMERA FITS (`cameraRig.plantFit`; layout data, rule 6): the tanks on their bases,
   *  the two circles with their names and clocks over them, the group signs under the tanks and the
   *  rows' names past the last base. A sign's words are narrower than its plane, so the clocks and
   *  the row names reach their widest readings (`FIT_WORDS`), not their canvases. Null before a layout. */
  fitBox(): { min: Vec3; max: Vec3 } | null {
    const L = this._layout;
    if (!L || L.tanks.length === 0) return null;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const take = (x: number, y: number, z: number) => {
      min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
      max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
    };
    for (const t of L.tanks) {
      const rb = (t.w / 2) * TANK_BASE.over;
      take(t.x - rb, t.y - TANK_BASE.h, t.z - rb);
      take(t.x + rb, t.y + t.h, t.z + rb);
    }
    const r = IO_PORT.r;
    for (const t of L.terminals) {
      const nameY = t.at[1] + r + PORT.signGap + PORT.signH / 2;
      const top = nameY + PORT.signH / 4 + PORT.clockOver + (L.arrangement === "tall" ? PORT.clockHTall : PORT.clockH) / 2;
      const half = Math.max(r, FIT_WORDS.clockHalf);
      take(t.at[0] - half, t.at[1] - r, t.at[2]);
      take(t.at[0] + half, top, t.at[2]);
    }
    for (const sg of L.signs) take(sg.at[0], sg.at[1] - SIGN.h / 4, sg.at[2]);
    return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
  }

  /** THE BOX THE CAMERA FITS FOR A HOLDER (user, 2026-12-07: "when we navigate holders, focus the camera
   *  on the container"; layout data, rule 6): ACROSS, the holder's standing tanks — a container's liquid
   *  tank and its stake, a group's, the tanks its emphasis lights (`tankOfSubject`); UP, both rows' whole
   *  height, every standing tank's, so every holder is framed at one zoom (a holder with no stake is not
   *  brought closer) and stepping holder to holder slides along the plant. On a phone's TALL plant a
   *  holder is one ROW: UP its own tanks' height down to its hanging tag, ACROSS its name, its liquid
   *  tank and the staked column (whether a stake stands), so every row is framed at one zoom. Null for a holder with
   *  nothing on the stage (Locked), or before a layout. */
  holderBox(holder: PlantId): { min: Vec3; max: Vec3 } | null {
    if (!this._layout) return null;
    const tall = this._layout.arrangement === "tall";
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let n = 0;
    for (const t of this._tanks) {
      if (!t.shown) continue;
      const s = t.slot, rb = (s.w / 2) * TANK_BASE.over;
      const own = tankOfSubject(t.id as PartId, holder);
      if (!tall || own) {
        const tag = tall ? this._layout.tags.get(t.id) : undefined;
        min[1] = Math.min(min[1], s.y - TANK_BASE.h, tag ? tag[1] - this._layout.tagH : Infinity);
        max[1] = Math.max(max[1], s.y + s.h);
      }
      if (!own) continue;
      // The phone's names stand beside the liquid tank, to its left: the frame keeps them.
      min[0] = Math.min(min[0], s.x - rb - (tall && s.plane === "liquid" ? FIT_WORDS.nameTall : 0)); min[2] = Math.min(min[2], s.z - rb);
      max[0] = Math.max(max[0], s.x + rb); max[2] = Math.max(max[2], s.z + rb);
      n++;
    }
    // On a phone every row is framed at one zoom: across, the staked column too, whether its tank stands.
    if (tall && n > 0) for (const t of this._tanks) max[0] = Math.max(max[0], t.slot.x + (t.slot.w / 2) * TANK_BASE.over);
    return n > 0 ? { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] } : null;
  }

  /** The plant's own height, floor to the tallest tank's top (layout data): what a vertical pan of
   *  the camera stays inside. */
  heightSpan(): readonly [number, number] {
    return this._span;
  }
  private _span: [number, number] = [0, 0];
  /** Which side of the deck the subject was taken on (`DeckSide`); null: the whole deck. */
  private _side: PlantSide | null = null;
  /** THE SUPPLY CARD'S EMPHASIS (user, 2026-12-07: "supply should (only) highlight all containers"):
   *  with no subject, every tank lit and every pipe and circle stepped back. */
  private _allTanks = false;

  /** Where each label stands: a shown tank's readout over its top, a bracket's name at its foot
   *  (front edge, floor). The deck's two frames are one subject with one name, centred between
   *  them. A fresh map only when the shown set changes — the projector compares by reference. */
  labelAnchors(): ReadonlyMap<LabelId, Vec3> {
    return this._anchors;
  }

  private _labelAnchors(): Map<LabelId, Vec3> {
    const out = new Map<LabelId, Vec3>();
    const L = this._layout;
    if (!L) return out;
    // Where a label stands is the layout's (`PlantLayout.labels`): a shown tank's, and the terminals'.
    for (const t of this._tanks) if (t.shown) {
      const at = L.labels.get(t.id);
      if (at) out.set(t.id, at);
    }
    for (const t of L.terminals) {
      const at = L.labels.get(t.id);
      if (at) out.set(t.id, at);
    }
    return out;
  }

  /** WHERE THE SUBJECT CALLOUT POINTS for a plant subject, in world space (layout data, rule 6): a
   *  tank's top, a group's liquid tanks' tops at their middle, the deck between its terminals. False
   *  when the subject has nothing on the stage — the label then stays down. */
  calloutAnchor(id: PlantId, v: THREE.Vector3): boolean {
    const L = this._layout;
    if (!L) return false;
    // Locked is a bracket with no tank in the scene: it finds none and the label stays down.
    // A HOLDER'S LEG MEETS ITS TANK'S RIM AT THE SIDE (user, 2026-12-08: "the callout for holders should
    // connect the line to the side of the top of container, too much going on already at the center" —
    // the pipes enter there): the right edge of the top rim, the side the label stands on.
    if (isBracketId(id) && id !== "deck") {
      let found = false;
      for (const t of this._tanks) {
        if (!t.shown || t.bracket !== id || t.id.slice(0, 4) !== "liq.") continue;
        if (found && t.slot.x <= v.x) continue; // the group's rightmost liquid tank
        found = this._rimSide(t, v) || found;
      }
      if (!found) return false;
    } else if (id === "deck") {
      // ISSUED AND REMOVED STANDS ON ISSUED (user, 2026-12-07: "check all callouts positions"): the top
      // of the Issued circle, at the plant's left, where the panel has room on its right. The deck's own
      // anchor, the middle of the line, put it over the right rail.
      const io = L.terminals.find((t) => t.id === "io.in");
      if (!io) return false;
      v.set(io.at[0], io.at[1] + IO_PORT.r, io.at[2]);
    } else {
      const t = this._tankBy.get(id);
      if (!t?.shown || !this._rimSide(t, v)) return false;
    }
    this.group.localToWorld(v); // event-time read of the plant's own placement. render-state OK
    return true;
  }

  /** The right edge of a tank's top rim, plant-local, into `v` (layout data); false with no anchor. */
  private _rimSide(t: Tank, v: THREE.Vector3): boolean {
    const a = this._layout?.anchors.get(t.id);
    if (!a) return false;
    v.set(a[0] + t.slot.w / 2, a[1], a[2]);
    return true;
  }

  /** THE CALLOUT'S EXTRA LEGS (the multi-leader, `CalloutSync._syncCalloutMulti`), world points into
   *  `out`, their count: Issued and removed reaches Removed too (its label stands on Issued — user,
   *  2026-12-08: "draw the line to both issued & removed circle"), and a holder that holds staked $DAG
   *  reaches its staked tank too (same day: "holders with both liquid and staked $DAG should be drawn to
   *  both containers") — a group's standing staked tanks, a Team container's own. None for the rest. */
  calloutLegs(id: PlantId, out: readonly THREE.Vector3[]): number {
    const L = this._layout;
    if (!L) return 0;
    let n = 0;
    if (id === "deck") {
      const io = L.terminals.find((t) => t.id === "io.out");
      if (io && n < out.length) out[n++]!.set(io.at[0], io.at[1] + IO_PORT.r, io.at[2]);
    } else {
      const stake = isBracketId(id) ? null : containerStakeOf(id);
      for (const t of this._tanks) {
        if (n >= out.length) break;
        if (!t.shown || t.slot.plane !== "staked") continue;
        if (stake != null ? t.id !== stake : !isBracketId(id) || t.bracket !== id) continue;
        if (this._rimSide(t, out[n]!)) n++;
      }
    }
    for (let i = 0; i < n; i++) this.group.localToWorld(out[i]!); // event-time read of the plant's own placement. render-state OK
    return n;
  }

  /** What the pointer may land on: the shown tanks and the brackets' floors. A stable array.
   *  NOTHING WHILE THE PLANT ARRIVES: through its own entry the vessels are still falling, the pipes
   *  unlaid and the legend down, so a proxy or a shell would answer for a part not yet drawn. Under
   *  reduced motion everything stands from the start (nothing falls, the pipes stand laid), so it picks. */
  pickables(): THREE.Object3D[] {
    return this._entering && !this._still ? NO_PICKS : this._pickables;
  }

  /** The committed part (else bracket), the hovered one, and the network in view (the filter, or
   *  null/"all" for every network). Event-time. A network's own part of the plant is its fee line:
   *  under a filter it keeps full strength and the other fee lines step back. */
  setEmphasis(sel: PlantId | null, hover: PlantId | null, filterNet: string | null, side: PlantSide | null = null, allTanks = false): void {
    const subject = hover ?? sel;
    const line = feeLineOfNet(filterNet, this._feeNets);
    if (subject === this._subject && line === this._filterLine && side === this._side && allTanks === this._allTanks) return;
    this._allTanks = allTanks;
    this._subject = subject;
    this._side = side;
    this._filterLine = line;
    this._applySubject();
  }

  /** Resolve each unit's emphasis target from the subject (the hover previews at full strength):
   *  a bracket subject lights its whole column; a part lights itself and its bracket's frame, and a
   *  container its group's staked tank with it. */
  private _applySubject(): void {
    // A deck side means something on the deck alone, the staked half on any other subject.
    const s = this._subject, side = s != null && this._side != null && isHolderSide(this._side) !== (s === "deck") ? this._side : null;
    // What survives of a unit that is not the subject's: the row's `back` is how far it steps back, a
    // little less on paper (`PLANT_LOOK.backPaper`).
    const back = 1 - FOCUS_ROWS.supply.back * (isLightGround(this._colors) ? PLANT_LOOK.backPaper : 1);
    const sBracket = s == null ? null : isBracketId(s) ? s : bracketOf(s);
    const sp = s == null ? undefined : this._pipeBy.get(s as PipeId);
    this._feeSubject = sp != null && sp.fee ? sp : null;
    if (s == null && this._allTanks) {
      for (const t of this._tanks) { t.presenceT = 1; t.focusT = 1; }
      for (const f of this._frames) { f.presenceT = 1; f.focusT = 0; }
      for (const p of this._pipes) { p.presenceT = back; p.focusT = 0; }
      for (const m of this._machines) { m.presenceT = back; m.focusT = 0; }
      for (const st of this._stubs) { st.lit = false; st.via = st.of; }
      this._spotTank = null;
      const off = 1 - FOCUS_ROWS.supply.dim;
      for (const p of this._pipes) p.filterMul = feeLineDimmed(p.id, this._filterLine) ? off : 1;
      this._dirty = true;
      return;
    }
    // A container is its liquid tank AND its stake: its group's staked tank is lit with it.
    for (const t of this._tanks) {
      const lit = s == null || tankOfSubject(t.id as PartId, s, side);
      t.presenceT = lit ? 1 : back;
      // Every tank of the subject is lifted: a group's tanks, a container's liquid tank and its stake.
      t.focusT = s != null && lit ? 1 : 0;
    }
    for (const f of this._frames) {
      f.presenceT = s == null || f.bracket === sBracket ? 1 : back;
      f.focusT = s != null && f.id === s ? 1 : 0;
    }
    // The machines answer like a tank: lit with their bracket, or as the subject itself.
    const aim = (u: Unit) => {
      const lit = s == null || (isBracketId(s) ? u.bracket === s : u.id === s);
      u.presenceT = lit ? 1 : back;
      u.focusT = s != null && u.id === s ? 1 : 0;
    };
    // A pipe is lit with the tanks it runs to (`pipeLit`): a container's or a group's own pipes stay
    // with it while every other pipe steps back.
    for (const p of this._pipes) {
      const lit = pipeLit(p.pipe, s, this._standing, side);
      p.presenceT = lit ? 1 : back;
      p.focusT = s != null && lit ? 1 : 0;
    }
    // A subject lights the circles its lit pipes reach (`litTerminals`): Issued under a mint line or a
    // holder the mint pays, Removed under a fee line or a holder whose fees leave.
    const term = litTerminals(s, this._pipeBy.keys(), this._standing, side);
    for (const m of this._machines) {
      aim(m);
      // Under one side of the deck only that side's terminal stays lit.
      if (side != null && m.out !== (side === "out")) { m.presenceT = back; m.focusT = 0; }
      if (m.out ? term.out : term.in) { m.presenceT = 1; m.focusT = 1; }
    }
    // A piece of the staked row's header is lit with the tanks it serves, not with the whole drop.
    // Lit through its tanks rather than its own pipe, a piece wears the look of the subject's line when
    // the subject is one (a mint line lights the header it rides), else its own pipe's.
    const subjectPipe = s != null && this._pipeBy.has(s as PipeId) ? (s as PipeId) : null;
    for (const st of this._stubs) {
      if (st.at) continue;
      // With its pipe when the subject is that pipe or its group's own; else with its tanks.
      const own = s == null || pipeLit(st.of, s, NO_TANK, side);
      st.lit = own;
      for (const id of st.litBy ?? st.serves) if ((side == null || side === "staked") && tankOfSubject(id as PartId, s, side) && this._standing(id as PartId)) st.lit = true;
      st.via = own ? st.of : subjectPipe ?? st.of;
    }
    // A tee lights with its own pipe, else with a lit piece that runs through it.
    for (const st of this._stubs) {
      if (!st.at) continue;
      st.meets ??= this._stubs.filter((o) => o.run != null && o.run.some((q) => Math.hypot(q[0] - st.at![0], q[1] - st.at![1], q[2] - st.at![2]) < 1e-6));
      const own = s == null || pipeLit(st.of, s, this._standing, side);
      const through = own ? null : st.meets.find((o) => o.lit) ?? null;
      st.lit = own || through != null;
      st.via = through ? through.via : st.of;
    }
    this._spotTank = (s != null && this._tanks.find((t) => t.id === s)) || null;
    const off = 1 - FOCUS_ROWS.supply.dim;
    for (const p of this._pipes) p.filterMul = feeLineDimmed(p.id, this._filterLine) ? off : 1;
    this._dirty = true;
  }

  /** THE PIPES' LAY, baked (event-time: a layout). Every pipe's glass — its runs, elbows, tees, header
   *  pieces and caps: the vessel glass standing straight in the plant's group, not in a tank's — shares
   *  the one lay uniform and carries, per vertex, how far along the flow that point is (`pipeLay.layAt`
   *  over every ride the beads take and every pipe's own path), so the front reveals each pipe from its
   *  source. */
  private _bakeLay(L: PlantLayout): void {
    // Two phases (`LAY_IN_S`, `LAY_OUT_S`): the Removed side's rides start on the front past the Issued
    // side's end and its tip, so the front lays them second.
    const inRides: Vec3[][] = [], outRides: Vec3[][] = [];
    for (const [id, path] of L.pipes) (pipeSide(id) === "out" ? outRides : inRides).push([...(L.beadPaths.get(id) ?? path)]);
    for (const [, bs] of L.branches) for (const b of bs) inRides.push([...b.path]);
    const first = laySegments(inRides);
    this._layIn = first.total + LAY_TIP;
    const second = laySegments(outRides, this._layIn);
    this._layTotal = Math.max(second.total, this._layIn);
    const segs = new Float64Array(first.segs.length + second.segs.length); // event-time
    segs.set(first.segs);
    segs.set(second.segs, first.segs.length);
    const tanks = new Set<THREE.Object3D>(this._tanks.map((t) => t.group));
    const box = new THREE.Box3(), m = new THREE.Matrix4(), v = new THREE.Vector3(); // event-time
    const bake = (mesh: THREE.Mesh, toGroup: THREE.Matrix4) => {
      const mat = mesh.material as GlassMaterial;
      if (!mat.uniforms?.uLay) return;
      mat.uniforms.uLay = this._layU;
      const pos = mesh.geometry.getAttribute("position");
      box.setFromBufferAttribute(pos as THREE.BufferAttribute).applyMatrix4(toGroup);
      const near = segmentsNear(segs, [box.min.x, box.min.y, box.min.z], [box.max.x, box.max.y, box.max.z], 0.6);
      const lay = new Float32Array(pos.count); // event-time
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(toGroup);
        lay[i] = layAt(near, v.x, v.y, v.z, LAY_TOL);
      }
      mesh.geometry.setAttribute("aLay", new THREE.BufferAttribute(lay, 1)); // event-time
    };
    for (const child of this.group.children) {
      if (tanks.has(child) || !(child instanceof THREE.Mesh)) continue;
      child.updateMatrix();
      bake(child, child.matrix);
      for (const cap of child.children) {
        if (!(cap instanceof THREE.Mesh)) continue;
        cap.updateMatrix();
        bake(cap, m.multiplyMatrices(child.matrix, cap.matrix));
      }
    }
  }

  /** The furniture's build (`a`: the vessels and the pipes' presence, and under the legend's own step
   *  the signs, marks and circles). */
  setViewAlpha(a: number): void {
    this._furnA = a;
    this._applyLegend();
    if (a !== this._alphaSeen) { this._alphaSeen = a; this._pipeA = a; this._dirty = true; }
  }

  /** THE PLANT'S WORDS' PRESENCE, 0..1 — the legend's alpha, which every word the scene draws fades on.
   *  The DOM words over the canvas (`components/PlantLabels.tsx`) read it too, so a name never stands
   *  before the scene's own words: they are one legend, one step of the entry (user, 2026-12-08: the
   *  Community label "is drawn before anything else … its just another label"). */
  wordsAlpha(): number {
    return this._fades.alpha;
  }

  /** The legend's alpha: the furniture's, held at 0 through the entry until the contents stand, then
   *  eased in over `LEGEND_S`. */
  private _applyLegend(): void {
    const k = !this._entering ? 1 : this._legendT < 0 ? 0 : smooth(Math.min(1, this._legendT / LEGEND_S));
    const la = this._furnA * k;
    if (la !== this._fades.alpha) { this._fades.apply(la); this._dirty = true; }
  }

  /** THE ENTRY and its SUBJECT-ARRIVAL BEAT (the Engine's begin/release contract,
   *  `entryBeatBoundary.test.ts`), armed as the view's layout lands, in four steps (`VESSEL_LIFT`,
   *  `LEGEND_S`): the vessels fall into place, the pipes lay, then — once the pipes are laid and the
   *  choreography has released the beat — the contents GROW UP FROM THE VESSEL'S BOTTOM to their level
   *  on the shared beat (`entryBeat.entryStep`, eased out), column after column (`entryStarts`), and last
   *  the legend fades in. Then the beads flow. The level they grow to is the measured one, and every later reading lands whole
   *  (rule 10). */
  beginEntry(): void {
    this._entering = true;
    this._entryT = 0;
    this._entryAge = 0;
    this._layT = -1;
    this._legendT = -1;
    this._entrySec = 0;
    this._entryHold = true;
    this._layU.value = this._layFront();
    this._applyLegend();
    for (const t of this._tanks) { t.onAt = 0; this._entryStep(t); }
    this._dirty = true;
  }

  /** The choreography settled (or there was none) — the contents may grow once the pipes are laid. */
  releaseEntry(): void {
    this._entryHold = false;
  }

  /** The pipes' lay front at `_layT` (`pipeLay`): before the step nothing stands, then the front runs from
   *  every line's source to the longest ride's end, then rests past everything. Reduced motion lays them
   *  whole (the furniture's fade brings them). */
  /** How far a circle has arrived (`PORT_IN_S`): 0 before its side's pipes start laying, 1 outside the
   *  entry and with motion reduced. */
  private _portIn(out: boolean): number {
    if (!this._entering || this._still) return 1;
    if (this._layT < 0) return 0;
    return smooth(Math.min(1, Math.max(0, (this._layT - (out ? LAY_IN_S : 0)) / PORT_IN_S)));
  }

  private _layFront(): number {
    if (!this._entering || this._still) return LAID;
    if (this._layT < 0) return -1;
    if (this._layT >= LAY_S) return LAID;
    // The Issued side first, then the Removed side, each eased over its own time.
    if (this._layT < LAY_IN_S) return smooth(this._layT / LAY_IN_S) * this._layIn;
    return this._layIn + smooth((this._layT - LAY_IN_S) / LAY_OUT_S) * (this._layTotal + LAY_TIP - this._layIn);
  }

  /** One tank's place in the entry: its vessel's fall at `_entryT` (from when it came on the stage, if
   *  later), then how far its contents have grown and their presence at `_entrySec`. Reduced motion
   *  takes the presences alone: nothing falls or grows. */
  private _entryStep(t: Tank): void {
    const v = !this._entering || this._still ? null : entryStep(this._entryT, Math.max(t.entryStart, t.onAt));
    t.land = v ? v.fade : 1;
    t.group.visible = t.shown && (!v || v.p > 0);
    const y = t.slot.y + (v ? v.drop * t.slot.h * VESSEL_LIFT : 0);
    if (t.group.position.y !== y) t.group.position.y = y;
    const parked = this._entrySec === Infinity;
    const st = parked ? null : entryStep(this._entrySec, t.entryStart);
    const grow = st && !this._still ? 1 - (1 - st.p) * (1 - st.p) : 1;
    t.entry = st ? st.fade : 1;
    if (grow !== t.grow) { t.grow = grow; this._placeFill(t, this._levelOf(t)); }
  }

  /** Per frame while the plant is on screen: ease the emphasis and write the materials. Returns
   *  before writing anything while the alpha and every unit hold still. Allocation-free (rule 5). */
  update(dt: number): void {
    const k = emphasisK(dt);
    // The stage light: claimed every frame the subject is a tank (not claiming IS off), at the
    // tank's own eased focus, so the pool arrives with the boost.
    const lit = this._spotTank;
    if (lit && lit.shown) this._spot.claim("supply", _spotPos.set(lit.slot.x, lit.slot.y + lit.slot.h * 0.5, lit.slot.z), SPOT_NORMAL, STAGE_LIGHTS.supply.height, lit.focus);
    let moving = false;
    for (const t of this._tanks) moving = this._ease(t, k) || moving;
    for (const f of this._frames) moving = this._ease(f, k) || moving;
    for (const p of this._pipes) moving = this._ease(p, k) || moving;
    for (const m of this._machines) moving = this._ease(m, k) || moving;
    // The entry (see beginEntry): the vessels fall, the pipes lay, and the contents' beat runs once
    // the pipes are laid and the choreography has released it.
    if (this._entering) {
      const step = Math.min(dt, 0.05);
      this._entryAge += step;
      // The vessels fall once the cast is known (or `CAST_WAIT_S` has passed), all of them on one clock;
      // the pipes lay once the last vessel stands and the camera has landed; the contents grow once
      // they are laid and released; then the legend fades in.
      if (this._castKnown || this._entryT > 0 || this._entryAge >= CAST_WAIT_S) this._entryT += step;
      if (this._layT >= 0) this._layT += step;
      else if (this._entryT >= this._entryEnd && this._entryAge >= FLIGHT_DUR) this._layT = 0;
      const laid = this._still || this._layT >= LAY_S;
      if (this._entrySec !== Infinity) {
        if (!this._entryHold && laid) this._entrySec += step;
        if (this._entrySec >= this._entryEnd) { this._entrySec = Infinity; this._legendT = 0; } // every tank stands full
      } else if ((this._legendT += step) >= LEGEND_S) this._entering = false; // park — the legend stands
      this._applyLegend();
      this._layU.value = this._layFront();
      for (const t of this._tanks) this._entryStep(t);
      moving = true;
    }
    // The beads move every frame they exist; an empty flow writes an empty pool once and rests.
    this._flow.step(dt);
    // The valves: awake while beads ride them or within `wakeS` of a release, eased like emphasis.
    for (const p of this._pipes) if (p.valve) p.live = false;
    this._flow.forEachLive(this._markLive);
    for (const p of this._pipes) {
      if (!p.valve) continue;
      if (p.hold > 0) p.hold = Math.max(0, p.hold - dt);
      p.wakeT = p.live || p.hold > 0 ? 1 : 0;
      if (p.wake !== p.wakeT) {
        p.wake += (p.wakeT - p.wake) * k;
        if (Math.abs(p.wakeT - p.wake) < EASE_EPS) p.wake = p.wakeT;
        moving = true;
      }
    }
    // The pulses: bounded timers, run down; a running one rewrites the materials.
    for (let i = 0; i < STAKE_GROUPS.length; i++) {
      if (this._tankPulse[i] > 0) { this._tankPulse[i] = Math.max(0, this._tankPulse[i] - dt); moving = true; }
      if (this._unbPulse[i] > 0) { this._unbPulse[i] = Math.max(0, this._unbPulse[i] - dt); moving = true; }
    }
    // The ports: Input's rim draws the epoch's fill (a draw range, no material write), Output's a
    // fee's fading light.
    const span = this._clock ? epochProgress(this._clock, Date.now()) ?? 0 : 0;
    const segs = Math.round(span * PORT.seg);
    if (segs !== this._arcSegs) {
      this._arcSegs = segs;
      // The head stands at the fill's leading edge, mid-rim, in the arc's own (turned) frame.
      const ang = (segs / PORT.seg) * Math.PI * 2, hr = IO_PORT.r - PORT.arcT / 2 + 0.015;
      for (const m of this._machines) {
        if (m.out) continue;
        m.arc.geometry.setDrawRange(0, segs * 6);
        m.pie?.geometry.setDrawRange(0, segs * 3);
        if (m.head) { m.head.visible = segs > 0; m.head.position.set(hr * Math.cos(ang), hr * Math.sin(ang), 0.01); }
      }
    }
    if (this._feeFlash > 0) { this._feeFlash = Math.max(0, this._feeFlash - dt); moving = true; }
    for (const t of this._tanks) if (t.arrive > 0) { t.arrive = Math.max(0, t.arrive - dt); moving = true; }
    // The fee's age counts up in whole seconds; its words are redrawn only when the second changes.
    if (this._ageSign) {
      const s = this._feeAt == null ? -2 : Math.max(0, Math.floor((Date.now() - this._feeAt) / 1000));
      if (s !== this._ageS) {
        this._ageS = s;
        setSignText(this._ageSign, s < 0 ? "" : `${s === 0 ? "0 seconds" : ageWords(s * 1000)} ago`);
      }
    }
    // The beads ride the pipes' alpha, and wait out the entry.
    this._beads.write(this._flow, this._beadPath, this._beadTint, this._beadLen, this._entering ? 0 : this._pipeA);
    this._slosh(dt);
    if (!moving && !this._dirty) return;
    this._dirty = false;
    const a = this._furnA, la = this._fades.alpha, pa = this._pipeA;
    for (const sg of this._signs) (sg.material as THREE.MeshBasicMaterial).opacity = SIGN.op * la;
    // A STAKED TANK'S LOCK ANSWERS ITS TANK (user, 2026-12-08: "dim/highlight the lock icon as well"):
    // it steps back with the vessel's presence and turns from the words' ink to the accent with its
    // eased focus, the vessel's own two channels — so a lit holder's lock lights with it.
    for (const [id, lock] of this._locks) {
      const t = this._tankBy.get(id);
      if (!t) continue;
      const m = lock.material as THREE.MeshBasicMaterial;
      m.opacity = SIGN.op * la * t.entry * Math.min(1, t.presence + t.focus);
      m.color.copy(this._wordC).lerp(this._accentC, Math.min(1, t.focus));
    }
    // A tank's panel states its contents' share, so it never stands before them.
    for (const [id, panel] of this._panels) (panel.material as THREE.MeshBasicMaterial).opacity = SIGN.op * la * (this._tankBy.get(id)?.entry ?? 1);
    // THE FEES PORT POPS, IT DOES NOT FADE (user, 2026-12-06: "drop the fade to make it more pop"):
    // full colour for `PORT.flashS`, then straight back to rest.
    const flash = this._feeFlash > 0 ? 1 : 0;
    const boost = FOCUS_ROWS.supply.boost;
    const pulseS = PLANT_LOOK.pulseS, pulseK = PLANT_LOOK.pulse;
    const body = isLightGround(this._colors) ? PLANT_LOOK.paperFill : 1;
    const capOp = isLightGround(this._colors) ? PLANT_LOOK.capPaper : PLANT_LOOK.cap;
    const rimBase = isLightGround(this._colors) ? PLANT_LOOK.glassRimPaper : PLANT_LOOK.glassRim;
    const ringK = isLightGround(this._colors) ? PLANT_LOOK.ringPaper : PLANT_LOOK.ring;
    const shineK = isLightGround(this._colors) ? PLANT_LOOK.shinePaper : PLANT_LOOK.shine;
    for (const t of this._tanks) {
      if (!t.shown) continue;
      const p = t.presence * a * t.land;
      // The vessel takes the focus; its contents keep their resting light (`ring`, `shine`).
      const lift = t.presence;
      // An entering bead's light: the vessel's rim, outline and glass, never its contents.
      const arrive = PLANT_LOOK.arrive * (t.arrive / PORT.flashS) * t.presence;
      const ring = t.presence + ringK * t.focus + arrive;
      // The vessel turns from the plant's ink to the accent as it takes the focus or a bead.
      const hot = Math.min(1, t.focus + arrive / PLANT_LOOK.arrive);
      t.shellMat.uniforms.uColor.value.copy(this._inkC).lerp(this._accentC, hot);
      t.edgeMat.color.copy(this._inkC).lerp(this._accentC, hot);
      t.trimMat.color.copy(this._inkC).lerp(this._accentC, hot).lerp(this._paleC, 0.45);
      t.shellMat.uniforms.uOp.value = p;
      t.shellMat.uniforms.uRim.value = rimBase * (1 + shineK * t.focus + arrive);
      t.trimMat.opacity = Math.min(1, PLANT_LOOK.trim * ring) * a * t.land;
      // A delegation pulses the outline; a withdrawal with no compartment standing pulses it too.
      const unbPulse = t.gi >= 0 ? this._unbPulse[t.gi] / pulseS : 0;
      const edgePulse = t.gi >= 0 ? Math.max(this._tankPulse[t.gi] / pulseS, t.unb?.visible ? 0 : unbPulse) : 0;
      t.edgeMat.opacity = Math.min(1, PLANT_LOOK.edge * ring * (1 + pulseK * edgePulse)) * a * t.land;
      // The contents arrive on the beat (`entry`), inside a vessel that has landed.
      const pc = t.presence * a * t.entry;
      if (t.unbMat) {
        t.unbMat.opacity = Math.min(1, PLANT_LOOK.unbonding * body * pc * (1 + pulseK * unbPulse));
        t.unbMat.emissiveIntensity = PLANT_LOOK.emissive * lift * (1 + pulseK * unbPulse);
      }
      const plate = t.plate ? PLANT_LOOK.plate : 1;
      t.fillMat.opacity = Math.min(1, (t.frosted ? PLANT_LOOK.frost : PLANT_LOOK.fill) * body) * pc * plate;
      t.capMat.opacity = capOp * pc * plate;
      t.rindMat.uniforms.uOp.value = pc * plate;
      t.fillMat.emissiveIntensity = PLANT_LOOK.emissive * lift * plate;
    }
    const idle = PLANT_LOOK.idle;
    const tubeBody = isLightGround(this._colors) ? PLANT_LOOK.tubeBodyPaper : PLANT_LOOK.tubeBody;
    const tubeLit = PLANT_LOOK.tubeLit;
    for (const p of this._pipes) {
      // A valve run is awake while beads ride it, and while it is the subject's (its focus).
      p.mat.opacity = Math.min(1, PLANT_LOOK.pipe * (p.presence * p.filterMul + boost * p.focus)) * pa * (p.valve ? idle + (1 - idle) * Math.max(p.wake, p.focus) : 1);
      p.tubeMat.uniforms.uOp.value = p.mat.opacity;
      // The highlight: a lit pipe's glass fills with its colour — a plain pipe's turning to the accent.
      const lit = p.focus;
      p.tubeMat.uniforms.uBody.value = tubeBody + tubeLit * lit;
      if (p.plain) {
        p.tubeMat.uniforms.uColor.value.copy(this._pipeInkC).lerp(this._pipeLitC, Math.min(1, lit));
        p.mat.color.copy(p.tubeMat.uniforms.uColor.value);
      }
    }
    // A header piece follows its pipe while it is lit with the subject, else it stands back.
    const stepBack = 1 - FOCUS_ROWS.supply.back;
    for (const st of this._stubs) {
      const p = this._pipeBy.get(st.lit ? st.via ?? st.of : st.of);
      if (!p) continue;
      st.mat.uniforms.uOp.value = st.lit ? p.mat.opacity : PLANT_LOOK.pipe * stepBack * pa;
      st.mat.uniforms.uColor.value.copy(st.lit ? p.tubeMat.uniforms.uColor.value : this._pipeBy.get(st.of)!.tubeMat.uniforms.uColor.value);
      st.mat.uniforms.uBody.value = st.lit ? p.tubeMat.uniforms.uBody.value : tubeBody;
    }
    // A fee line as the subject lights the Removed circle in its own colour, a landing bead's look
    // eased in with the circle's focus; a bead landing meanwhile still shows its own fee's colour.
    const fs = this._feeSubject;
    if (fs) { if (fs.plain) this._lineCol.copy(this._accentC); else this._lineCol.setHex(fs.hue); }
    for (const m of this._machines) {
      const lift = m.presence + boost * m.focus;
      const line = m.out && fs && !flash ? Math.min(1, m.focus) : 0;
      const glow = m.out ? Math.max(flash, line) : 0;
      // Each circle arrives with its own side's pipes (`_portIn`), on the furniture's alpha.
      const ca = a * this._portIn(m.out);
      m.mat.opacity = Math.min(1, PLANT_LOOK.machine * lift + PORT.pie * glow * m.presence) * ca;
      m.rimMat.opacity = Math.min(1, PORT.track * lift) * ca;
      m.arcMat.opacity = PORT.arc * m.presence * ca * (m.out ? glow : 1);
      if (m.pieMat) m.pieMat.opacity = PORT.pie * m.presence * ca;
      // The circle rests in the plant's ink and turns to the accent with the deck's focus.
      m.mat.color.copy(this._inkC).lerp(this._accentC, Math.min(1, m.focus));
      m.rimMat.color.copy(m.mat.color);
      // The Fees port wears the arriving fee's colour while its light fades: the rim whole, the
      // face blended back to the structure ink.
      if (m.out) {
        const col = flash ? this._flashCol : this._lineCol;
        m.arcMat.color.copy(col);
        m.mat.color.lerp(col, glow);
      }
    }
  }

  /** Reduced motion: the liquid stands level. */
  setStill(still: boolean): void {
    this._still = still;
  }

  /** The slosh's frame (see `SLOSH`): read the camera's turn, kick every liquid surface, step its
   *  spring and write its slope. Allocation-free (rule 5). */
  private _slosh(dt: number): void {
    const e = this._camera.matrixWorld.elements;
    // The camera looks down its −Z: the bearing and pitch of that axis, and its right (column 0).
    const az = Math.atan2(e[8], e[10]), el = Math.asin(Math.max(-1, Math.min(1, e[9])));
    let dAz = 0, dEl = 0;
    if (!Number.isNaN(this._camAz) && !this._still) {
      dAz = az - this._camAz;
      if (dAz > Math.PI) dAz -= 2 * Math.PI; else if (dAz < -Math.PI) dAz += 2 * Math.PI;
      dEl = el - this._camEl;
    }
    this._camAz = az;
    this._camEl = el;
    const rl = Math.hypot(e[0], e[2]) || 1, rx = e[0] / rl, rz = e[2] / rl;
    // A turn pushes the liquid along the camera's right; a pitch along its horizontal forward.
    const kx = SLOSH.kick * (dAz * rx + dEl * rz), kz = SLOSH.kick * (dAz * rz - dEl * rx);
    const step = Math.min(dt, 0.05), zeta = SLOSH.damp, max = SLOSH.max;
    for (const t of this._tanks) {
      const u = t.slosh;
      if (!u) continue;
      if (this._still) { t.tx = t.tz = t.vx = t.vz = 0; u.value.set(0, 0); continue; }
      const w = t.omega;
      t.vx += kx + (-w * w * t.tx - 2 * zeta * w * t.vx) * step;
      t.vz += kz + (-w * w * t.tz - 2 * zeta * w * t.vz) * step;
      t.tx += t.vx * step;
      t.tz += t.vz * step;
      if (Math.abs(t.tx) < 1e-4 && Math.abs(t.tz) < 1e-4 && Math.abs(t.vx) < 1e-3 && Math.abs(t.vz) < 1e-3) { t.tx = t.tz = t.vx = t.vz = 0; u.value.set(0, 0); continue; }
      // The slope the vessel can hold: under `max`, and never through the base or the rim.
      const S = t.fill.scale.y, r = t.slot.w / 2;
      const cap = Math.min(max, (0.9 * S) / r, (0.9 * Math.max(t.slot.h - S, 0)) / r);
      const m = Math.hypot(t.tx, t.tz), k = m > cap && m > 0 ? cap / m : 1;
      u.value.set((t.tx * k) / S, (t.tz * k) / S);
    }
  }

  /** One unit's eased step toward its targets; true while it is still moving. */
  private _ease(u: Unit, k: number): boolean {
    let moving = false;
    if (u.presence !== u.presenceT) {
      u.presence += (u.presenceT - u.presence) * k;
      if (Math.abs(u.presenceT - u.presence) < EASE_EPS) u.presence = u.presenceT;
      moving = true;
    }
    if (u.focus !== u.focusT) {
      u.focus += (u.focusT - u.focus) * k;
      if (Math.abs(u.focusT - u.focus) < EASE_EPS) u.focus = u.focusT;
      moving = true;
    }
    return moving;
  }

  /** The theme flip. */
  setColors(c: SceneColors): void {
    this._fitFill = isLightGround(c) ? PLANT_LOOK.fitPaper : PLANT_LOOK.fit;
    this._colors = c;
    this._beads.setColors(c);
    this._restyle();
    this._applySubject(); // the step back is the ground's (`backPaper`)
  }

  /** The identity scene map (network → hue): a fee line and its beads wear their network's hue.
   *  Event-time: construction, a new metagraph set, a theme flip. */
  setSceneColors(map: Readonly<Record<string, number>>): void {
    this._sceneMap = map;
    this._restyle();
  }

  /** Every material's colour for the ground it is on (event-time: construction, a theme flip, a
   *  re-layout). Lines and glass are the structure ink (what hyper's hoops are made of); the contents
   *  are the accent — liquid as it is, the stake frozen toward the pale end of the ground (white on
   *  dark, the page on paper), its unbonding band part-way back. */
  private _restyle(): void {
    for (const sg of this._signs) retintSign(sg, this._colors);
    const light = isLightGround(this._colors);
    this._accentC.setHex(structureInk(this._colors));
    this._wordC.setHex(wordInk(this._colors));
    this._inkC.setHex(this._colors.muted).lerp(this._accentC, light ? PLANT_LOOK.inkTintPaper : PLANT_LOOK.inkTint);
    const ink = this._inkC.getHex();
    if (light) this._pipeInkC.setHex(this._colors.core);
    else this._pipeInkC.setHex(this._colors.muted).lerp(this._accentC, PLANT_LOOK.pipeTint);
    if (light) this._pipeLitC.setHex(this._colors.core); else this._pipeLitC.copy(this._accentC);
    const pale = _pale.setHex(light ? this._colors.bg : this._colors.fg);
    this._paleC.copy(pale);
    // On dark the contents keep only `diffuse` of the lit colour (the rig would wash the level to
    // white); on paper they are ink and keep it all.
    const lit = light ? 1 : PLANT_LOOK.diffuse;
    this._scaleMat.color.setHex(ink);
    for (const m of this._scaleTextMats) m.color.setHex(this._colors.fg);
    for (const t of this._tanks) {
      // The glass is the structure ink; its glint is the pale end of either ground, so on paper it
      // shows only over what the vessel holds.
      t.shellMat.uniforms.uColor.value.setHex(ink);
      t.shellMat.uniforms.uHi.value.copy(pale);
      t.shellMat.uniforms.uSpec.value = light ? PLANT_LOOK.glintPaper : PLANT_LOOK.glint;
      // The rind: white edges on dark, deeper accent edges on paper (thick ice is bluer at its rim).
      t.rindMat.uniforms.uColor.value.setHex(light ? this._colors.core : this._colors.fg);
      if (light) t.rindMat.uniforms.uColor.value.lerp(pale, 0.6);
      t.rindMat.uniforms.uHi.value.copy(pale);
      t.rindMat.uniforms.uRim.value = t.frosted ? PLANT_LOOK.rindFrozen : 0;
      t.rindMat.uniforms.uPow.value = PLANT_LOOK.rindPow;
      t.rindMat.uniforms.uSpec.value = (light ? PLANT_LOOK.glintPaper : PLANT_LOOK.glint) * (t.frosted ? 1 : 0.5);
      const envInt = light ? PLANT_LOOK.envPaper : PLANT_LOOK.env;
      t.fillMat.envMapIntensity = envInt;
      t.trimMat.envMapIntensity = envInt;
      if (t.unbMat) t.unbMat.envMapIntensity = envInt;
      t.shellMat.uniforms.uBody.value = light ? PLANT_LOOK.glassBodyPaper : PLANT_LOOK.glassBody;
      t.shellMat.uniforms.uRim.value = light ? PLANT_LOOK.glassRimPaper : PLANT_LOOK.glassRim;
      t.edgeMat.color.setHex(ink);
      t.trimMat.color.setHex(ink).lerp(pale, 0.45);
      const tone = _tone.setHex(this._colors.core);
      if (t.frosted) tone.lerp(pale, light ? PLANT_LOOK.frozenPaper : PLANT_LOOK.frozen);
      t.fillMat.emissive.copy(tone);
      t.fillMat.color.copy(tone).multiplyScalar(lit);
      t.capMat.color.copy(tone).lerp(pale, t.frosted || !light ? PLANT_LOOK.capLift : PLANT_LOOK.capLiftPaper);
      if (t.unbMat) {
        tone.lerp(_ground.setHex(this._colors.core), PLANT_LOOK.thaw);
        t.unbMat.emissive.copy(tone);
        t.unbMat.color.copy(tone).multiplyScalar(lit);
      }
    }
    // The pipes: structural ink, and a fee line in its network's hue. EVERY OTHER PIPE IS ONE COLOUR
    // (user, 2026-12-05: the staking pipes "the same color as the rest" — they wore a paler frost).
    for (const p of this._pipes) {
      // The transfers' line is the DAG's, in the structural colour (the spec's: transfer fees join the
      // header in the structural colour).
      const net = p.pipe === "fee.transfers" ? null : feeNetOf(p.id);
      const hue = net != null ? this._sceneMap[net] : undefined;
      p.plain = hue == null;
      p.hue = hue ?? this._pipeInkC.getHex();
      p.mat.color.setHex(p.hue);
      p.tubeMat.uniforms.uColor.value.setHex(p.hue);
      p.tubeMat.uniforms.uBody.value = light ? PLANT_LOOK.tubeBodyPaper : PLANT_LOOK.tubeBody;
      p.tubeMat.uniforms.uRim.value = light ? PLANT_LOOK.tubeRimPaper : PLANT_LOOK.tubeRim;
    }
    for (const st of this._stubs) {
      const p = this._pipeBy.get(st.of);
      if (!p) continue;
      st.mat.uniforms.uColor.value.setHex(p.hue);
      st.mat.uniforms.uRim.value = light ? PLANT_LOOK.tubeRimPaper : PLANT_LOOK.tubeRim;
    }
    this._dirty = true;
    // Issued's epoch fill is a live instrument and keeps the accent; Removed's rim is the fee's colour.
    for (const m of this._machines) { m.mat.color.setHex(ink); m.rimMat.color.setHex(ink); m.arcMat.color.copy(this._accentC); m.pieMat?.color.copy(this._accentC); }
    this._dirty = true;
  }

  /** Tear the plant down to an empty root (a re-layout, and dispose). */
  private _clear(): void {
    for (const t of this._tanks) {
      t.shellMat.dispose(); t.edgeMat.dispose(); t.fillMat.dispose(); t.capMat.dispose(); t.trimMat.dispose(); t.rindMat.dispose(); t.unbMat?.dispose();
      t.group.removeFromParent();
    }
    for (const f of this._frames) {
      f.slab.removeFromParent();
    }
    for (const l of this._scale) l.removeFromParent();
    for (const sg of this._signs) disposeSign(sg);
    this._signs = [];
    this._panels.clear();
    this._locks.clear();
    this._epochSign = this._ageSign = null;
    for (const p of this._pipes) {
      p.mat.dispose();
      p.tubeMat.dispose();
      for (const t of p.tubes) t.removeFromParent();
      p.line.removeFromParent();
      for (const x of p.proxies) x.removeFromParent();
    }
    for (const m of this._machines) { m.mat.dispose(); m.rimMat.dispose(); m.arcMat.dispose(); m.pieMat?.dispose(); m.mesh.removeFromParent(); }
    for (const g of this._geo) g.dispose();
    // A re-layout's pipes are new: beads on the old ones are dropped with them.
    this._flow.clear();
    this._pipes = [];
    this._pipeBy.clear();
    this._rides.clear();
    this._machines = [];
    this._tanks = [];
    this._tankBy.clear();
    for (const st of this._stubs) { st.tube.removeFromParent(); st.proxy?.removeFromParent(); st.mat.dispose(); }
    this._stubs = [];
    this._frames = [];
    this._scale = [];
    this._scaleRows = [];
    this._geo = [];
    this._pickables.length = 0;
    this._anchors = new Map();
  }

  dispose(): void {
    this._clear();
    this._beads.dispose();
    this._scaleMat.dispose();
    for (const m of this._scaleTextMats) { m.map?.dispose(); m.dispose(); }
    this._slabMat.dispose();
    this.group.removeFromParent();
  }
}

const _pale = new THREE.Color();
const _ground = new THREE.Color();
const _tone = new THREE.Color();

