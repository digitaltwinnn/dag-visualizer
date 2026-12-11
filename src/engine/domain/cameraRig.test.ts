import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { FOCUS_LEAN } from "./trendStack";
import { FOCI, hubFraming, HUB_CLOSE, geoFraming, REST_ASPECT, aspectFit, easeInOutQuad, CAM_ZOOM, dollyBack, RAILS_HIDDEN_DOLLY, railsLean, restOrbit, restPitch, nodeFraming, cohortFraming, isSamePose, nudgeMix, NUDGE_AMP, NUDGE_DUR, NUDGE_SAME, FLIGHT_DUR, closeness, CLOSE_FAR_ALT, CLOSE_NEAR_ALT, NODE_RAISE, orbitLerp, clampPose, trendFocusPush, TREND_FOCUS_PUSH, trendFit, panRise, plantFit, PLANT_FIT, PLANT_RISE, HOLDER_FIT, HOLDER_FIT_TALL } from "./cameraRig";

// NO Snapshots framing is pinned here, because the view HAS none: it owns one pose, `FOCI.ledger`,
// and every rung stands on it (the commit tilt became that pose, user 2026-11-01). Five framings
// were tried and all five are retired; the ⚠️ note in cameraRig.ts is the record of why, and the
// reason this comment exists is so a future test doesn't re-pin numbers for a sixth.

// THE COMPOSITION IS PINNED, NOT THE COORDINATES (review, 2026-10-24): a pose is retuned on screen
// and the number is the user's; what this file guards is what each pose IS — frontal, which way it
// looks, how it ranks against its neighbours on the zoom ladder.
describe("FOCI", () => {
  const pitchDeg = (p: { pos: THREE.Vector3; target: THREE.Vector3 }) => {
    const d = p.pos.clone().sub(p.target);
    return (Math.asin(d.y / d.length()) * 180) / Math.PI;
  };
  const dist = (p: { pos: THREE.Vector3; target: THREE.Vector3 }) => p.pos.distanceTo(p.target);

  it("every resting pose but the chamber's is FRONTAL (no sideways offset), and each looks at the structure's axis", () => {
    for (const [name, p] of Object.entries(FOCI)) {
      if (name !== "ledger") expect(p.pos.x, `${name} pos.x`).toBe(0);
      expect(p.target.x, `${name} target.x`).toBe(0);
      expect(p.target.z, `${name} target.z`).toBe(0);
    }
  });

  it("the Snapshots pose stays low and looks between the floors", () => {
    expect(pitchDeg(FOCI.ledger)).toBeGreaterThan(0);
    expect(pitchDeg(FOCI.ledger)).toBeLessThan(15);
    expect(FOCI.ledger.target.y).toBeLessThan(0);
  });

  it("the Hypergraph's overview stands farther out than its DAG pose, both looking down on the ring", () => {
    expect(dist(FOCI.overview)).toBeGreaterThan(dist(FOCI.dag));
    expect(pitchDeg(FOCI.overview)).toBeGreaterThan(10);
    expect(pitchDeg(FOCI.dag)).toBeGreaterThan(10);
  });

  it("the Geography rest looks at the globe + its base rings as one body (a target under the centre), low on the equator", () => {
    expect(FOCI.geo.target.y).toBeLessThan(0);
    expect(pitchDeg(FOCI.geo)).toBeGreaterThan(10);
    expect(pitchDeg(FOCI.geo)).toBeLessThan(25);
  });

  it("the Geography network rung has NO pose of its own (user, 2026-10-25: one angle on the globe; the spin alone says \"this network\") — the country framing is the first step in from rest", () => {
    expect("geoNetwork" in FOCI).toBe(false);
    const country = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    geoFraming(1, country);
    expect(dist(country)).toBeLessThan(dist(FOCI.geo));
  });
});

describe("hubFraming", () => {
  // Hand-computed from the exact Engine.ts:699-707 formula for a hub at local (36, 4, 0):
  //   out = hub.normalize() = (0.99388373467…, 0.11043152607…, 0)
  //   side = normalize(cross((0,1,0), out)) = (0, 0, -1)
  //   camPos = hub + (out*12 + side*-6 + (0,1,0)*5.5) × HUB_CLOSE (0.75)
  //          = (44.94495361206257, 9.11888373467362, 4.5)
  //   target = hub
  it("matches the hand-computed framing for hub local (36, 4, 0)", () => {
    const hub = new THREE.Vector3(36, 4, 0);
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    hubFraming(hub, out);
    expect(out.pos.x).toBeCloseTo(44.94495361206257, 10);
    expect(out.pos.y).toBeCloseTo(9.11888373467362, 10);
    expect(out.pos.z).toBeCloseTo(4.5, 10);
    expect(out.target.x).toBeCloseTo(36, 10);
    expect(out.target.y).toBeCloseTo(4, 10);
    expect(out.target.z).toBeCloseTo(0, 10);
  });

  it("HUB_CLOSE scales the offset's LENGTH and never its direction", () => {
    const hub = new THREE.Vector3(36, 4, 0);
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    hubFraming(hub, out);
    const off = out.pos.clone().sub(hub);
    // The tuned composition at closeness 1: 12 out along the hub's radial, 6 to the side, 5.5 up.
    const radial = hub.clone().normalize();
    const full = radial.clone().multiplyScalar(12).add(new THREE.Vector3(0, 5.5, 6));
    expect(off.length()).toBeCloseTo(full.length() * HUB_CLOSE, 9);
    expect(off.clone().normalize().dot(full.clone().normalize())).toBeCloseTo(1, 12);
    expect(HUB_CLOSE).toBeLessThan(1); // closer than the first pose
    expect(HUB_CLOSE).toBeGreaterThan(0.6); // …and still outside the hub's own shells
  });

  it("does not mutate the caller's hubLocalPos", () => {
    const hub = new THREE.Vector3(36, 4, 0);
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    hubFraming(hub, out);
    expect(hub).toEqual(new THREE.Vector3(36, 4, 0));
  });

  it("writes into the SAME out.pos/out.target instances (no new Vector3 allocated)", () => {
    const hub = new THREE.Vector3(10, 0, 0);
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    const posRef = out.pos;
    const targetRef = out.target;
    hubFraming(hub, out);
    expect(out.pos).toBe(posRef);
    expect(out.target).toBe(targetRef);
  });
});


describe("geoFraming", () => {
  // The node-zoom TILT held farther out (user: the old framing read too top-down) —
  // t = smoothstep(R, 0.7, 1.0); only the dolly + target height vary with concentration.
  it("at R=0.7 (t=0, wide end) matches pos (0,1.5,29) / target (0,10.5,2.5)", () => {
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    geoFraming(0.7, out);
    expect(out.pos.x).toBeCloseTo(0, 10);
    expect(out.pos.y).toBeCloseTo(1.5, 10);
    expect(out.pos.z).toBeCloseTo(29, 10);
    expect(out.target.x).toBeCloseTo(0, 10);
    expect(out.target.y).toBeCloseTo(10.5, 10);
    expect(out.target.z).toBeCloseTo(2.5, 10);
  });

  it("at R=1 (t=1, near end) dollies in and lifts the target", () => {
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    geoFraming(1, out);
    expect(out.pos.z).toBeCloseTo(25, 10);
    expect(out.target.y).toBeCloseTo(11.5, 10);
  });

  it("writes into the SAME out.pos/out.target instances (no new Vector3 allocated)", () => {
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    const posRef = out.pos;
    const targetRef = out.target;
    geoFraming(0.8, out);
    expect(out.pos).toBe(posRef);
    expect(out.target).toBe(targetRef);
  });

  it("clamps below the wide end (R<0.7 behaves like R=0.7)", () => {
    const a = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    const b = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    geoFraming(0.2, a);
    geoFraming(0.7, b);
    expect(a.pos).toEqual(b.pos);
    expect(a.target).toEqual(b.target);
  });
});

describe("easeInOutQuad", () => {
  // Engine.ts:784 — `t < 0.5 ? 2*t*t : 1 - (-2*t+2)^2/2`
  it("is 0 at t=0", () => {
    expect(easeInOutQuad(0)).toBe(0);
  });
  it("is 1 at t=1", () => {
    expect(easeInOutQuad(1)).toBe(1);
  });
  it("is 0.5 at t=0.5 (the ease's symmetric midpoint)", () => {
    expect(easeInOutQuad(0.5)).toBeCloseTo(0.5, 10);
  });
  it("matches the inline formula at t=0.25 (accelerating half)", () => {
    const t = 0.25;
    expect(easeInOutQuad(t)).toBeCloseTo(2 * t * t, 12);
  });
  it("matches the inline formula at t=0.75 (decelerating half)", () => {
    const t = 0.75;
    expect(easeInOutQuad(t)).toBeCloseTo(1 - Math.pow(-2 * t + 2, 2) / 2, 12);
  });
});

describe("dollyBack (the one global zoom lever)", () => {
  it("pushes the position out from its target by CAM_ZOOM, leaving the target fixed", () => {
    const pos = new THREE.Vector3(0, 0, 10);
    const target = new THREE.Vector3(0, 0, 2);
    const out = new THREE.Vector3();
    dollyBack(pos, target, out);
    expect(out.z).toBeCloseTo(2 + (10 - 2) * CAM_ZOOM, 9);
    // inputs untouched (the Engine hands it preset vectors)
    expect(pos.z).toBe(10);
    expect(target.z).toBe(2);
  });
});

describe("railsLean (the rails-hidden camera lean, 2026-08-08; ramped 2026-08-13)", () => {
  it("leans IN toward the pose's target by RAILS_HIDDEN_DOLLY at the resting orbit, target fixed", () => {
    const pos = new THREE.Vector3(0, 0, 12);
    const target = new THREE.Vector3(0, 0, 2);
    const out = new THREE.Vector3();
    railsLean(pos, target, 10, out); // orbit === restDist → k = 1, the full lean
    expect(out.z).toBeCloseTo(2 + 10 * RAILS_HIDDEN_DOLLY, 9);
    expect(pos.z).toBe(12); // inputs untouched
    expect(target.z).toBe(2);
  });
  it("RAMPS OUT as the pose closes in on its subject (user, 2026-08-13)", () => {
    // Half the resting orbit takes half the lean; a pose sitting ON its subject takes none.
    const pos = new THREE.Vector3(0, 0, 12);
    const target = new THREE.Vector3(0, 0, 2);
    const out = new THREE.Vector3();
    railsLean(pos, target, 20, out); // k = 0.5
    expect(out.z).toBeCloseTo(2 + 10 * (1 - (1 - RAILS_HIDDEN_DOLLY) * 0.5), 9);
    railsLean(pos, target, 1e9, out); // k → 0
    expect(out.z).toBeCloseTo(12, 6);
  });
  it("clamps at full lean — a pose ORBITING WIDER than rest never over-leans", () => {
    // A pose orbiting wider than its view's rest would put k above 1 without the clamp.
    const pos = new THREE.Vector3(0, 0, 12);
    const target = new THREE.Vector3(0, 0, 2);
    const wide = new THREE.Vector3();
    const at = new THREE.Vector3();
    railsLean(pos, target, 5, wide);
    railsLean(pos, target, 10, at);
    expect(wide.distanceTo(at)).toBeLessThan(1e-12);
  });
  it("takes the FULL lean when there is no resting pose to measure against (restDist <= 0)", () => {
    const pos = new THREE.Vector3(0, 0, 12);
    const target = new THREE.Vector3(0, 0, 2);
    const out = new THREE.Vector3();
    railsLean(pos, target, 0, out);
    expect(out.z).toBeCloseTo(2 + 10 * RAILS_HIDDEN_DOLLY, 9);
  });
  it("is safe to compose IN PLACE (outPos === pos — the Engine leans tween destinations)", () => {
    const pos = new THREE.Vector3(3, 4, 12);
    const target = new THREE.Vector3(1, 0, 2);
    const expected = new THREE.Vector3();
    railsLean(pos, target, 14, expected);
    railsLean(pos, target, 14, pos); // in place
    expect(pos.distanceTo(expected)).toBeLessThan(1e-12);
  });
});


describe("aspectFit (the portrait fit, 2026-09-02)", () => {
  it("is the IDENTITY at rest aspect and wider — the lever only ever widens", () => {
    const pos = new THREE.Vector3(0, 0, 12);
    const target = new THREE.Vector3(0, 0, 2);
    const out = new THREE.Vector3();
    aspectFit(pos, target, REST_ASPECT, out);
    expect(out.z).toBeCloseTo(12, 9);
    aspectFit(pos, target, 2.4, out); // ultrawide: never dollies IN (would crop the tuned height)
    expect(out.z).toBeCloseTo(12, 9);
    expect(pos.z).toBe(12); // inputs untouched
    expect(target.z).toBe(2);
  });
  it("dollies OUT by the square root of the width deficit on a portrait aspect", () => {
    // Partial compensation is the design: full restAspect/aspect would restore margin the
    // desktop pose never used — see the lever's own note.
    const pos = new THREE.Vector3(0, 0, 12);
    const target = new THREE.Vector3(0, 0, 2);
    const out = new THREE.Vector3();
    const aspect = 390 / 844;
    aspectFit(pos, target, aspect, out);
    expect(out.z).toBeCloseTo(2 + 10 * Math.sqrt(REST_ASPECT / aspect), 9);
  });
  it("scales about the TARGET, and is outPos===pos safe like its two sibling levers", () => {
    const pos = new THREE.Vector3(3, 4, 12);
    const target = new THREE.Vector3(3, 4, 2);
    aspectFit(pos, target, 0.5, pos); // in place
    const k = Math.sqrt(REST_ASPECT / 0.5);
    expect(pos.x).toBeCloseTo(3, 9); // radial through the target: x/y offsets stay zero
    expect(pos.y).toBeCloseTo(4, 9);
    expect(pos.z).toBeCloseTo(2 + 10 * k, 9);
  });
});

describe("restOrbit (what the lean's ramp measures against)", () => {
  it("reads each 3D view's resting orbit distance out of FOCI, so re-tuning a pose re-tunes the ramp", () => {
    for (const [view, key] of [["hyper", "overview"], ["geo", "geo"], ["ledger", "ledger"]] as const) {
      const f = FOCI[key];
      expect(restOrbit(view)).toBeCloseTo(f.pos.distanceTo(f.target), 9);
      expect(restOrbit(view)).toBeGreaterThan(0);
    }
  });
});

describe("restPitch (what the rig's pitch-follow measures against)", () => {
  it("reads each 3D view's resting pitch out of FOCI — above the target, below the zenith", () => {
    for (const [view, key] of [["hyper", "overview"], ["geo", "geo"], ["ledger", "ledger"]] as const) {
      const f = FOCI[key];
      const dy = f.pos.y - f.target.y;
      const expected = Math.atan2(dy, Math.hypot(f.pos.x - f.target.x, f.pos.z - f.target.z));
      expect(restPitch(view)).toBeCloseTo(expected, 9);
      // every resting pose looks DOWN at its subject from above, and none from straight overhead —
      // the delta-follow assumes a finite reference on both sides
      expect(restPitch(view)).toBeGreaterThan(0);
      expect(restPitch(view)).toBeLessThan(Math.PI / 2);
    }
  });
});

describe("nodeFraming (the geo node pose — ABSOLUTE, dolly-exempt)", () => {
  it("is the one live-tuned pose: camera above the equator plane, axis aimed above the node", () => {
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    nodeFraming(out);
    expect(out.pos).toEqual(new THREE.Vector3(0, 4.6, 19.2));
    expect(out.target).toEqual(new THREE.Vector3(0, 17.8, 2));
  });
});

describe("cohortFraming (the geo COHORT/provider pose)", () => {
  it("sits BETWEEN the country band and the node pose (the ladder's zoom order)", () => {
    const out = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
    cohortFraming(out);
    const cohortDist = out.pos.length();
    nodeFraming(out);
    const nodeDist = out.pos.length();
    // Wider than the node pose, tighter than the rest orbit (the country framing floor is
    // countryShape's R-based math — assert against the node pose + the rest pose instead).
    expect(cohortDist).toBeGreaterThan(nodeDist);
    expect(cohortDist).toBeLessThan(FOCI.geo.pos.distanceTo(FOCI.geo.target));
  });
});

describe("NODE_RAISE (the Globe.focusNode lean-raise contract paired with nodeFraming)", () => {
  it("is a fraction in (0,1) — a partial, uncapped lean raise, not a full flip", () => {
    expect(NODE_RAISE).toBeGreaterThan(0);
    expect(NODE_RAISE).toBeLessThan(1);
  });
  it("is the exact documented value the nodeFraming pose above is solved against", () => {
    expect(NODE_RAISE).toBeCloseTo(0.42, 10);
  });
});

// The COMMIT NUDGE (user, 2026-08-13): every commit animates, and a rung that resolves to the pose
// already held answers with a pulse that lands back on it. Two properties carry the whole design —
// the nudge must never change where the camera ends up, and "the same pose" must scale with the
// view, since hyper's hub framing sits ~16 units out and the ledger's chamber pose ~55.
describe("isSamePose (does this commit get a nudge instead of a flight?)", () => {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const pos = v(0, 5, 20);
  const tgt = v(0, 0, 0);

  it("is true for an identical destination — the delegating rung's case", () => {
    expect(isSamePose(pos, tgt, pos.clone(), tgt.clone())).toBe(true);
  });
  it("is true for a move too small to see, so a sub-pixel drift nudges rather than crawls", () => {
    const dist = pos.distanceTo(tgt);
    expect(isSamePose(pos, tgt, pos.clone().addScalar(NUDGE_SAME * dist * 0.4), tgt)).toBe(true);
  });
  it("is false for a real reframe — a network flight is never swallowed by the epsilon", () => {
    expect(isSamePose(pos, tgt, v(12, 9, 14), tgt)).toBe(false);
  });
  it("is false when only the TARGET moves: a pan is a reframe even from the same point", () => {
    expect(isSamePose(pos, tgt, pos.clone(), v(0, 8, 0))).toBe(false);
  });
  it("scales with the orbit distance — the same absolute delta reads as a move up close", () => {
    const d = 0.06; // ~0.4% of a 16-unit orbit, ~0.1% of a 55-unit one
    expect(isSamePose(v(0, 0, 55), tgt, v(0, 0, 55 + d), tgt)).toBe(true);
    expect(isSamePose(v(0, 0, 8), tgt, v(0, 0, 8 + d), tgt)).toBe(false);
  });
  it("keeps a floor under the epsilon so a degenerate pos===target pose can't divide by nothing", () => {
    expect(isSamePose(tgt, tgt, tgt.clone(), tgt.clone())).toBe(true);
  });
});

describe("nudgeMix (the pulse's shape)", () => {
  it("starts and ENDS at exactly zero — the pose the user committed is restored, not approached", () => {
    expect(nudgeMix(0)).toBe(0);
    expect(nudgeMix(1)).toBeCloseTo(0, 12);
  });
  it("peaks at NUDGE_AMP halfway through", () => {
    expect(nudgeMix(0.5)).toBeCloseTo(NUDGE_AMP, 12);
  });
  // The user set this ceiling directly (2026-08-13, "much more subtle"): at 0.04 the push read as
  // the camera setting off somewhere and turning back. The nudge only has to be NOTICED.
  it("is a barely-visible push, not a move the eye can follow", () => {
    expect(NUDGE_AMP).toBeGreaterThan(0);
    expect(NUDGE_AMP).toBeLessThan(0.02);
  });
  it("eases out of both ends (zero slope), so it composes onto a resting pose without a kick", () => {
    expect(nudgeMix(0.02)).toBeLessThan(nudgeMix(0.5) * 0.02); // far below the linear ramp
    expect(nudgeMix(0.98)).toBeLessThan(nudgeMix(0.5) * 0.02);
  });
  it("clamps outside 0..1 rather than swinging negative (the camera never pulls back)", () => {
    expect(nudgeMix(1.4)).toBeCloseTo(0, 12);
    expect(nudgeMix(-0.3)).toBe(0);
  });
  it("runs on its own short clock, quicker than the 1.4s commit flight it replaces", () => {
    expect(NUDGE_DUR).toBeGreaterThan(0.2);
    expect(NUDGE_DUR).toBeLessThan(FLIGHT_DUR);
  });
});

describe("closeness (camera altitude → surface-sharpening factor)", () => {
  it("is 0 at/beyond the far band, 1 at/inside the near band, linear between", () => {
    expect(closeness(CLOSE_FAR_ALT)).toBe(0);
    expect(closeness(CLOSE_FAR_ALT + 10)).toBe(0);
    expect(closeness(CLOSE_NEAR_ALT)).toBe(1);
    expect(closeness(CLOSE_NEAR_ALT - 5)).toBe(1);
    expect(closeness((CLOSE_FAR_ALT + CLOSE_NEAR_ALT) / 2)).toBeCloseTo(0.5, 9);
  });
});

describe("FOCI.ledger, the chamber's one pose (user, 2026-11-01)", () => {
  const offset = () => FOCI.ledger.pos.clone().sub(FOCI.ledger.target);

  it("stands at a subtle angle: swung toward +X and raised, so the two storeys separate", () => {
    const yaw = Math.atan2(offset().x, offset().z);
    expect(yaw).toBeGreaterThan(0);
    expect(yaw).toBeLessThan(Math.PI / 6); // the flat edge labels must stay legible
  });

  it("is the pose of every rung: the view keeps no second pose for a commit", () => {
    const engine = readFileSync("src/engine/Engine.ts", "utf8");
    expect(engine).toMatch(/ledgerOverview: \(\) => \{\s*(\/\/[^\n]*\n\s*)*this\.cam\.focus\("ledger"\);\s*return true;\s*\}/);
    expect(engine).toMatch(/ledgerNetwork: \(\) => this\._resolvers\.ledgerOverview\(\)/);
  });
});

describe("trendFocusPush (the History view's ONE state-keyed variation, 2026-09-18)", () => {
  // The trends view owns ONE pose, `FOCI.trend`, exactly as the Snapshots chamber owns one. This
  // is its one variation: the settled pose leans IN toward the front of the stack while a
  // plane is focused, and back out when the focus clears. Not a pose per plane: `stackPoses` RE-DEALS
  // whichever plane is focused into first place, so there is one destination to frame.
  const pos = () => FOCI.trend.pos.clone();
  const tgt = () => FOCI.trend.target.clone();
  // The lean depth `domain/trendStack` states for a focus — LAYOUT DATA, handed in by the Engine as
  // `focusDepth(ids, focus, scroll)`. The function takes it as a PARAMETER, like `aspectFit` takes the
  // aspect: the geometry belongs to the stack module, the lean belongs here, and neither imports
  // the other. Read from the real constant so re-tuning the lean re-tunes this test with it.
  const LEAN = FOCUS_LEAN;

  it("contributes NOTHING when no plane is focused (depth 0 — the resting pose, exactly)", () => {
    const out = new THREE.Vector3();
    trendFocusPush(pos(), tgt(), 0, out);
    expect(out.equals(FOCI.trend.pos)).toBe(true);
  });

  it("closes in on the stack — the focused pose orbits nearer than the resting one", () => {
    const out = new THREE.Vector3();
    trendFocusPush(pos(), tgt(), LEAN, out);
    expect(out.distanceTo(FOCI.trend.target)).toBeLessThan(FOCI.trend.pos.distanceTo(FOCI.trend.target));
  });

  it("stays FRONTAL — the push is along the view axis, so the direction is untouched", () => {
    // The whole point of this view's resting pose is that every plane presents flat-on. A lean that
    // changed the forward axis would skew the charts' own text, which is the one thing DOM planes
    // cannot afford.
    const out = new THREE.Vector3();
    trendFocusPush(pos(), tgt(), LEAN, out);
    const before = new THREE.Vector3().subVectors(FOCI.trend.target, FOCI.trend.pos).normalize();
    const after = new THREE.Vector3().subVectors(FOCI.trend.target, out).normalize();
    expect(after.dot(before)).toBeCloseTo(1, 9);
  });

  it("travels exactly the stack's own lean depth, scaled by the one named factor", () => {
    // Geometry from LAYOUT DATA (rule 6): the depth is the stack module's number, never one this
    // module keeps a copy of, so the lean re-tunes with the stack it answers.
    const out = new THREE.Vector3();
    trendFocusPush(pos(), tgt(), LEAN, out);
    expect(out.distanceTo(FOCI.trend.pos)).toBeCloseTo(LEAN * TREND_FOCUS_PUSH, 9);
  });

  it("stays MODEST — a lean, not a dive into the chart", () => {
    const orbit = FOCI.trend.pos.distanceTo(FOCI.trend.target);
    expect(LEAN * TREND_FOCUS_PUSH).toBeGreaterThan(0);
    expect(LEAN * TREND_FOCUS_PUSH).toBeLessThan(orbit * 0.25);
  });

  it("is safe to compose IN PLACE (outPos === pos — the Engine leans a preset)", () => {
    const expected = new THREE.Vector3();
    trendFocusPush(pos(), tgt(), LEAN, expected);
    const p = pos();
    trendFocusPush(p, tgt(), LEAN, p);
    expect(p.x).toBeCloseTo(expected.x, 9);
    expect(p.y).toBeCloseTo(expected.y, 9);
    expect(p.z).toBeCloseTo(expected.z, 9);
  });
});

describe("FOCI.trend pivots on the FRONT card (user, 2026-09-26)", () => {
  // The controls' target is what the ZOOM dollies toward (the orbit is off in this view —
  // `viewPolicy.rotate`). With the target mid-stack a dolly closed on the gap between the cards;
  // at the front slot's depth it closes on the card being read.
  it("targets z = 0, the front slot's depth", () => {
    expect(FOCI.trend.target.z).toBe(0);
  });

  it("kept the resting ray — the old mid-stack target lies on the same line, so the framing is unchanged", () => {
    // The target moved along the ray, never off it: the old target (0, −1.5, −18) still lies on
    // the line from pos through the new target.
    const dir = new THREE.Vector3().subVectors(FOCI.trend.target, FOCI.trend.pos).normalize();
    const old = new THREE.Vector3(0, -1.5, -18);
    const toOld = new THREE.Vector3().subVectors(old, FOCI.trend.pos).normalize();
    expect(dir.distanceTo(toOld)).toBeLessThan(1e-9);
  });

});

describe("trendFit — the History pose's ONE lever (2026-09-26)", () => {
  const pos = () => FOCI.trend.pos.clone();
  const tgt = () => FOCI.trend.target.clone();

  it("stands the camera exactly `distance` from the target", () => {
    const out = new THREE.Vector3();
    trendFit(pos(), tgt(), 40, out);
    expect(out.distanceTo(FOCI.trend.target)).toBeCloseTo(40, 9);
  });

  it("keeps the pose's own axis — the aim and the pitch are untouched, only the distance", () => {
    const out = new THREE.Vector3();
    trendFit(pos(), tgt(), 80, out);
    const before = new THREE.Vector3().subVectors(FOCI.trend.pos, FOCI.trend.target).normalize();
    const after = new THREE.Vector3().subVectors(out, FOCI.trend.target).normalize();
    expect(before.distanceTo(after)).toBeLessThan(1e-9);
  });

  it("is safe to compose IN PLACE and composes with the focus push after it", () => {
    const expected = new THREE.Vector3();
    trendFit(pos(), tgt(), 60, expected);
    const p = pos();
    trendFit(p, tgt(), 60, p);
    expect(p.distanceTo(expected)).toBeLessThan(1e-9);
    const pushed = new THREE.Vector3();
    trendFocusPush(p, tgt(), FOCUS_LEAN, pushed);
    expect(pushed.distanceTo(FOCI.trend.target)).toBeCloseTo(60 - FOCUS_LEAN * TREND_FOCUS_PUSH, 9);
  });
});

// THE FLIGHT PATH (user, 2026-09-29: a country click "has a sharp curve", and provider → country
// "first goes in the opposite direction before zooming out"). Both came from lerping the camera
// POSITION and the TARGET as two straight lines: the view axis swung mostly at the end of the
// flight, and the distance could fall and rise within one move. `orbitLerp` flies the ORBIT
// instead — direction slerped, distance geometric, the target paced by the distance.
describe("orbitLerp — the camera flies its orbit, never two straight lines", () => {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // An overview → country-shaped flight: far and centred, to close and off to one side.
  const fromPos = V(0, 16, 52), fromTgt = V(0, 0, 0);
  const toPos = V(0, 8.5, 19.1), toTgt = V(0, 8.6, 14.6);
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  const at = (e: number, a = fromPos, b = fromTgt, c = toPos, d = toTgt) => {
    orbitLerp(a, b, c, d, e, pos, tgt);
    return { pos: pos.clone(), tgt: tgt.clone(), r: pos.distanceTo(tgt), dir: pos.clone().sub(tgt).normalize() };
  };

  it("lands exactly on both endpoints", () => {
    const a = at(0), b = at(1);
    expect(a.pos.distanceTo(fromPos)).toBeLessThan(1e-9);
    expect(a.tgt.distanceTo(fromTgt)).toBeLessThan(1e-9);
    expect(b.pos.distanceTo(toPos)).toBeLessThan(1e-9);
    expect(b.tgt.distanceTo(toTgt)).toBeLessThan(1e-9);
  });

  it("moves the distance ONE way only, geometric — never in then out", () => {
    const r0 = fromPos.distanceTo(fromTgt), r1 = toPos.distanceTo(toTgt);
    let prev = r0;
    for (let i = 1; i <= 40; i++) {
      const { r } = at(i / 40);
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
    expect(at(0.5).r).toBeCloseTo(Math.sqrt(r0 * r1), 9);
    // …and the same holds zooming OUT (the provider → country step back).
    let prevOut = r1;
    for (let i = 1; i <= 40; i++) {
      const { r } = at(i / 40, toPos, toTgt, fromPos, fromTgt);
      expect(r).toBeGreaterThanOrEqual(prevOut - 1e-9);
      prevOut = r;
    }
  });

  it("swings the view direction at an even rate, not end-loaded", () => {
    const u0 = at(0).dir, u1 = at(1).dir;
    const total = u0.angleTo(u1);
    for (const e of [0.25, 0.5, 0.75]) expect(u0.angleTo(at(e).dir)).toBeCloseTo(total * e, 6);
  });

  it("paces the target by the distance: it travels while the camera is far, so the pan is even on screen", () => {
    const r0 = fromPos.distanceTo(fromTgt), r1 = toPos.distanceTo(toTgt);
    const span = fromTgt.distanceTo(toTgt);
    for (const e of [0.2, 0.5, 0.8]) {
      const s = at(e).tgt.distanceTo(fromTgt) / span;
      expect(s).toBeCloseTo((at(e).r - r0) / (r1 - r0), 9);
    }
  });

  it("holds a same-distance flight to an even pace, and a same pose still", () => {
    const b = V(10, 0, 0), bt = V(10, 0, -fromPos.distanceTo(fromTgt));
    const mid = at(0.5, fromPos, fromTgt, b, bt);
    expect(mid.tgt.distanceTo(fromTgt.clone().lerp(bt, 0.5))).toBeLessThan(1e-9);
    const still = at(0.37, fromPos, fromTgt, fromPos, fromTgt);
    expect(still.pos.distanceTo(fromPos)).toBeLessThan(1e-9);
    expect(still.tgt.distanceTo(fromTgt)).toBeLessThan(1e-9);
  });

  it("survives a half-turn (opposite directions) without NaN, keeping the distance", () => {
    const m = at(0.5, V(0, 0, 10), V(0, 0, 0), V(0, 0, -10), V(0, 0, 0));
    expect(Number.isFinite(m.pos.x + m.pos.y + m.pos.z)).toBe(true);
    expect(m.r).toBeCloseTo(10, 9);
  });
});

// THE HONEST DESTINATION (user, 2026-09-29: provider → country "first goes in the opposite
// direction"). Measured live on Germany: the country pose asked for a camera→target distance under
// the controls' floor (12), so the flight dived until OrbitControls caught it at 12 mid-flight and
// geo's altitude clamp pushed it back out — altitude 24.1 → 24.6 → 24.4 → 27.9, a hard stop and a
// reversal. `clampPose` resolves a destination through the SAME clamps, in the SAME order, the
// frame loop applies after it, so the flight lands exactly where the camera will be held.
describe("clampPose — a flight's destination passes the clamps the frame loop would apply", () => {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  it("raises a too-close pose to the distance floor along its own view axis", () => {
    const tgt = V(0, 8.6, 14.6);
    const pos = V(0, 8.5, 19.1); // ~4.5 from the target
    const dir = pos.clone().sub(tgt).normalize();
    clampPose(pos, tgt, 12, Infinity, null);
    expect(pos.distanceTo(tgt)).toBeCloseTo(12, 9);
    expect(pos.clone().sub(tgt).normalize().distanceTo(dir)).toBeLessThan(1e-9);
  });

  it("then applies the altitude floor from the origin, as the Engine does after the controls", () => {
    const tgt = V(0, 0, 16);
    const pos = V(0, 0, 17); // inside both floors
    clampPose(pos, tgt, 12, Infinity, 18);
    // distance first: (0,0,28), already above 18 — the altitude clamp leaves it
    expect(pos.z).toBeCloseTo(28, 9);
    const low = V(0, 0, 10), lowTgt = V(0, 0, 0); // 10 from target, 10 from origin
    clampPose(low, lowTgt, 12, Infinity, 18);
    expect(low.length()).toBeCloseTo(18, 9);
  });

  it("caps the far side at the distance ceiling, and leaves a legal pose untouched", () => {
    const far = V(0, 0, 500), tgt = V(0, 0, 0);
    clampPose(far, tgt, 12, 200, null);
    expect(far.z).toBeCloseTo(200, 9);
    const ok = V(3, 20, 40), okTgt = V(0, 0, 0);
    const before = ok.clone();
    clampPose(ok, okTgt, 12, 200, 18);
    expect(ok.distanceTo(before)).toBe(0);
  });
});

describe("panRise", () => {
  it("the scene follows the finger one to one at the look-at's distance: down brings it down, so the camera rises", () => {
    // fov 90 at distance 10: the screen's height covers 20 world units.
    expect(panRise(100, 10, 90, 1000, 5, -100, 100)).toBeCloseTo(2, 9);
    expect(panRise(-100, 10, 90, 1000, 5, -100, 100)).toBeCloseTo(-2, 9);
  });
  it("the target never leaves the subject's span, and a zero-height view moves nothing", () => {
    expect(panRise(1000, 10, 90, 1000, 5, 0, 8)).toBeCloseTo(3, 9);
    expect(panRise(-1000, 10, 90, 1000, 5, 0, 8)).toBeCloseTo(-5, 9);
    expect(panRise(100, 10, 90, 0, 5, 0, 8)).toBe(0);
  });
});

describe("plantFit — the Supply plant's resting distance, fitted to the rail gap, LEVEL with a lens shift (2026-12-07)", () => {
  const f = FOCI.supply;
  const box = { min: [-24, -3, -2], max: [20, 24, 2] };
  const fov = 45, viewH = 800;
  // Where the box's corners land, in px from the framing centre, for a level camera shifted `shift` px down.
  const reach = (pos: THREE.Vector3, tgt: THREE.Vector3, shift: number) => {
    const cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 5000);
    cam.position.copy(pos); cam.lookAt(tgt); cam.updateMatrixWorld();
    const s = viewH / (2 * Math.tan((fov * Math.PI) / 360));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3(i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]).applyMatrix4(cam.matrixWorldInverse);
      const px = (v.x / -v.z) * s, py = (v.y / -v.z) * s + shift;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  it("the resting pose is LEVEL, so the light rig keys off it as tuned", () => {
    expect(f.pos.y).toBe(f.target.y);
    expect(restPitch("supply")).toBe(0);
  });
  it("stands the camera level, PLANT_RISE over the box's middle, facing its middle, where the box just fills PLANT_FIT of the band", () => {
    const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
    const shift = plantFit(f.pos, f.target, box, fov, 600, 700, viewH, pos, tgt);
    expect(tgt.x).toBeCloseTo((box.min[0] + box.max[0]) / 2); expect(tgt.z).toBe(f.target.z);
    expect(pos.y).toBe(tgt.y); // level: every vertical stays vertical
    expect(pos.x).toBeCloseTo(tgt.x); // frontal
    const d = pos.z - tgt.z;
    expect(pos.y - (box.min[1] + box.max[1]) / 2).toBeCloseTo(PLANT_RISE * d, 9);
    // The camera stands over the plant, so the lens shifts the frame down onto it, and the shift
    // centres the box vertically; one axis touches its share of the band, neither runs past it.
    expect(shift).toBeGreaterThan(0);
    const r = reach(pos, tgt, shift);
    expect(r.cy).toBeCloseTo(0, 6);
    expect(r.cx).toBeCloseTo(0, 6);
    expect(r.w).toBeLessThanOrEqual(PLANT_FIT * 600 + 0.01);
    expect(r.h).toBeLessThanOrEqual(PLANT_FIT * 700 + 0.01);
    expect(Math.max(r.w / (PLANT_FIT * 600), r.h / (PLANT_FIT * 700))).toBeCloseTo(1, 2);
  });
  it("a narrower gap stands the camera further back; a wider one brings it in", () => {
    const at = (bandW: number) => { const pos = new THREE.Vector3(), tgt = new THREE.Vector3(); plantFit(f.pos, f.target, box, fov, bandW, 700, viewH, pos, tgt); return pos.distanceTo(tgt); };
    expect(at(500)).toBeGreaterThan(at(700));
    expect(at(700)).toBeGreaterThan(at(1400));
  });
  it("a HOLDER is fitted at HOLDER_FIT, short of the plant's share, so its neighbours stay in the frame (2026-12-07)", () => {
    expect(HOLDER_FIT).toBeLessThan(PLANT_FIT);
    const tank = { min: [-6, -1, -2], max: [-2, 13, 2] };
    const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
    plantFit(f.pos, f.target, tank, fov, 600, 700, viewH, pos, tgt, HOLDER_FIT);
    expect(tgt.x).toBeCloseTo(-4); // aimed at the holder, on the plant's own heading
    expect(pos.y).toBe(tgt.y);
    const full = new THREE.Vector3(), ft = new THREE.Vector3();
    plantFit(f.pos, f.target, tank, fov, 600, 700, viewH, full, ft);
    expect(pos.distanceTo(tgt)).toBeGreaterThan(full.distanceTo(ft));
  });
  it("the phone frames a holder's ROW level: no rise, on the tall pose's heading, at HOLDER_FIT_TALL (2026-12-08)", () => {
    const t = FOCI.supplyTall;
    const row = { min: [-4, 30, -2], max: [4, 36, 2] };
    const pos = new THREE.Vector3(), tgt = new THREE.Vector3();
    const shift = plantFit(t.pos, t.target, row, fov, 390, 600, 844, pos, tgt, HOLDER_FIT_TALL, 0);
    expect(tgt.toArray()).toEqual([0, 33, t.target.z]);
    expect(pos.x).toBe(0);
    expect(pos.y).toBe(33);
    expect(Math.abs(shift)).toBeLessThan(1);
    // Closer than the tall plant's whole-plant pose: the commit zooms in.
    expect(pos.distanceTo(tgt)).toBeLessThan(t.pos.distanceTo(t.target));
  });
  it("is safe in place (outPos === pos)", () => {
    const pos = f.pos.clone(), tgt = f.target.clone();
    plantFit(pos, tgt, box, fov, 600, 700, viewH, pos, tgt);
    expect(Number.isFinite(pos.length())).toBe(true);
    expect(pos.y).toBe(tgt.y);
  });
});
