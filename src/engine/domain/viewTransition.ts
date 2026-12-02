// The ONE view-transition state machine (spec: docs/superpowers/specs/
// 2026-07-17-view-transitions-design.md). Every 3D-view switch runs the staged choreography:
//   OUT  (t: 0→DUR_OUT)  — the from-view's furniture fades out while nodes fly, staggered,
//                          to the gathering grids (gatherWeight 0→1).
//   BOUNDARY (one frame)  — tick() returns true exactly once; the Engine applies the
//                          destination layout (morph snap, ledger placement, spin) while the
//                          nodes are fully gathered and both furnitures are dark.
//   IN   (t: 0→DUR_IN)   — the to-view's furniture builds while nodes fly, staggered, to
//                          their destination poses (gatherWeight 1→0); the camera flies.
// Pure and allocation-free; the scene calls gatherWeight per node per frame.
import { smooth, smoothest } from "./nodeLayout";

export type View3D = "hyper" | "geo" | "ledger" | "trend" | "supply";

// The one narrowing predicate for "is this Mode one of the 3D views" — the flat placeholder
// views have no choreography, no ladder and no scene. Lives here, next to the type it narrows to,
// because Engine and the domain both ask.
export const is3D = (m: string): m is View3D =>
  m === "hyper" || m === "geo" || m === "ledger" || m === "trend" || m === "supply";

// Live-reviewed at 4x/20x/40x-stretched slow motion (Task 8, chrome-devtools MCP screenshots)
// across all six 3D transition directions: the per-network squares read as tidy distinct
// blocks (DAG's clearly biggest), the stagger reads as an assembling wave rather than a swarm,
// and nothing overlaps the furniture mid-flight.
export const DUR_OUT = 0.9; //         teardown + gather, incl. the stagger spread
// The IN phase DECOUPLES its two ramps (user, 2026-07-17): the furniture builds fast
// (FURN_IN — the room is fully lit early) while the node placement takes its time
// (DUR_IN, 3× the original 1.0s — nodes keep arriving into the already-drawn view).
// Total switch ≈ DUR_OUT + DUR_IN ≈ 3.3s (3.9 until 2026-10-19); the wait reads as staging, not loading,
// because the destination view is complete long before the last node lands.
export const DUR_IN = 2.4; //          node placement (phase length), incl. the stagger spread — 3.0 until 2026-10-19 (user: "speed up the view entering animation a little bit")
export const FURN_IN = 1.0; //         the to-view's furniture build, inside the IN phase
// THE DOC OVERLAY'S ROLL (2026-09-04): one clock for the document's text rolling in/out
// (DocLayer) AND the parked fleet's stage fade (NodeFabric.tickFleetFade), so the two read as
// one moment of the same transition. Paired with the CSS side as --tempo-nav (globals.css).
export const DOC_ROLL = 0.55;
export const STAGGER_SPREAD = 0.25; // window over which node flights START (rank-ordered)

// A node's flight lasts the phase minus the spread, so the LAST starter still lands in-phase.
const FLIGHT_OUT = DUR_OUT - STAGGER_SPREAD;
const FLIGHT_IN = DUR_IN - STAGGER_SPREAD;

// THE PARKED FLEET (2026-09-18). A view whose policy row reads `fleet: "parked"` is made of
// something other than nodes — the History view is DOM chart planes — so it has nowhere honest to
// put the shared population and the fleet leaves on the DOC_ROLL clock instead of being placed.
// The choreography itself is unchanged: the gather still runs, the boundary still applies the
// destination layout and flies the camera, the furniture still builds. Only the fleet's OPACITY
// answers the row.
//
// This is the ONE place the two requests for that fade compose, and the reason it is a function
// rather than two Engine conditionals: the doc overlay's bare stage and a parked view ask for the
// same thing, and either stomping the other is a stranded fleet (About opened over History and
// closed again used to hand the fleet back in a view that has no poses for it).
//
// `leaving` is the view being left WHILE IT STILL OWNS the gathered fleet (the switch moment), and
// null once the boundary has handed the fleet to the destination. That one distinction carries both
// directions: entering a parked view fades from the click, so the DOC_ROLL fade completes inside
// the shorter OUT phase and the group hides over nothing; LEAVING one holds the fade until the
// boundary, where the fleet is revealed AT THE GRIDS for the entry flight instead of popping back
// in at the stale poses it was hidden at.
export type FleetPlacement = "placed" | "parked";
export function fleetFaded(
  leaving: FleetPlacement | null,
  entering: FleetPlacement,
  docFaded: boolean,
): boolean {
  return docFaded || entering === "parked" || leaving === "parked";
}

// …and WHO still holds it, read off the machine's phase right after a switch. The hold above is
// released at the boundary, so a switch that reaches NO boundary has to release it itself, exactly
// as its boundary would have — otherwise the hold is permanent. One such path exists and it is not
// theoretical: a reverse-to-origin retarget (start's `to === this.from` branch) flips straight from
// OUT to IN with no boundary tick, so Hypergraph → History → Hypergraph mid-gather left the fleet
// invisible in the view it returned to until some later switch healed it. `place()`'s "immediate"
// answer lands in the same phase and resolves the same way (there the Engine's own boundary call
// already agreed).
//
// "staged" deliberately KEEPS the hold: a flat/"soon" view fires no boundary by design, and the
// fleet stays parked at the grids exactly as the view it left it there asked.
export function fleetHolder(
  phaseAfterSwitch: ViewTransition["phase"],
  leaving: FleetPlacement,
): FleetPlacement | null {
  return phaseAfterSwitch === "in" ? null : leaving;
}

export class ViewTransition {
  // "staged" = parked at the gathering grids with NO destination (a "soon"/placeholder view
  // is active): step 1 ran, step 2 waits for the next 3D view (user, 2026-07-17). The grids
  // are the universal parked state, so every navigation reads as the same choreography.
  phase: "idle" | "out" | "in" | "staged" = "idle";
  from: View3D | null = null;
  to: View3D | null = null; // while idle: the SETTLED view; null while staging/staged
  private t = 0;

  // Adopt `view` as the settled state with no animation (boot, or a non-3D interlude).
  settle(view: View3D): void {
    this.phase = "idle";
    this.from = null;
    this.to = view;
    this.t = 0;
  }

  // Park at the grids instantly, no animation — booting straight into a "soon" view (the
  // nodes were never seen, so the first 3D view entered later runs step 2 from the grids).
  stageInstant(): void {
    this.phase = "staged";
    this.from = null;
    this.to = null;
    this.t = 0;
  }

  // Step 1 only: gather out of `from` toward the grids with NO destination (entering a
  // "soon" view). From IN, re-gathers with weight continuity like any retarget.
  stage(from: View3D): void {
    if (this.phase === "staged") return;
    if (this.phase === "out") {
      this.to = null; // keep gathering; just drop the destination
      return;
    }
    if (this.phase === "in") {
      this.from = this.to;
      this.to = null;
      this.t = (1 - this.t / FLIGHT_IN) * FLIGHT_OUT; // base-weight continuity
      this.phase = "out";
      return;
    }
    this.from = from;
    this.to = null;
    this.phase = "out";
    this.t = 0;
  }

  // Step 2 from the parked state (leaving a "soon" view for a 3D one). Returns how the
  // caller must apply the destination layout: "immediate" (nodes are parked and no boundary
  // will fire — apply now, it's invisible) or "atBoundary" (still gathering; the normal
  // boundary fires when the OUT completes).
  place(to: View3D): "immediate" | "atBoundary" {
    if (this.phase === "out") {
      this.to = to; // still flying to the grids — adopt the destination, boundary as usual
      return "atBoundary";
    }
    // parked (staged): begin the IN dissolve right away
    this.from = null;
    this.to = to;
    this.phase = "in";
    this.t = 0;
    return "immediate";
  }

  active(): boolean {
    return this.phase !== "idle";
  }

  // While the OUT phase runs, the camera HOLDS STILL through the teardown (spec A#6): HUD
  // commits (filter picker, strip bars) may change state, but their camera reframe is
  // suppressed — the boundary re-derives the pose from the committed state anyway, so
  // nothing is lost. IN-phase flights are live (the transition's own camera flight runs).
  holdCamera(): boolean {
    return this.phase === "out";
  }

  /** How SETTLED the destination view's NODES are, 0..1 — the disperse ramp of the IN phase
   *  (furnitureAlpha is the furniture's own faster build; this tracks the subjects). For
   *  presentation that belongs to the nodes rather than the furniture — the geo density light
   *  pools breathe in as the stacks land (user, 2026-08-16) — 1 when idle (data rebuilds
   *  outside transitions are unaffected), 0 while the view is still being gathered toward. */
  settleAlpha(view: View3D): number {
    if (this.phase === "idle") return 1;
    if (this.phase === "staged") return 0;
    if (this.phase === "out") return view === this.from ? 1 : 0;
    // phase === "in": nodes disperse toward `to` across the whole IN window.
    if (view !== this.to) return 0;
    return Math.min(1, Math.max(0, this.t / DUR_IN));
  }

  // Begin or RETARGET a transition (spec: no teleports — weights stay continuous).
  start(from: View3D, to: View3D): void {
    if (this.phase === "idle") {
      this.from = from;
      this.to = to;
      this.phase = "out";
      this.t = 0;
      return;
    }
    if (this.phase === "out") {
      if (to === this.from) {
        // Flipped back to the origin mid-gather → reverse into IN, seeding t so the
        // UN-staggered base weight is continuous (per-node stagger reorders slightly).
        this.to = this.from;
        this.from = from;
        // Continuity inverts against FLIGHT_* — the gatherWeight denominators — NOT the raw DUR_* phase lengths; inverting against DUR_* breaks the no-teleport contract (the retarget tests below prove it).
        this.t = (1 - this.t / FLIGHT_OUT) * FLIGHT_IN;
        this.phase = "in";
      } else {
        this.to = to; // gather continues; only the destination changes
      }
      return;
    }
    // phase === "in": nodes are dispersing toward this.to — gather them again toward `to`.
    if (to === this.to) return; // already heading there
    this.from = this.to;
    this.to = to;
    // Continuity inverts against FLIGHT_* — the gatherWeight denominators — NOT the raw DUR_* phase lengths; inverting against DUR_* breaks the no-teleport contract (the retarget tests below prove it).
    this.t = (1 - this.t / FLIGHT_IN) * FLIGHT_OUT; // base-weight continuity (see test)
    this.phase = "out";
  }

  // Advance the clock. Returns TRUE exactly once — on the frame the OUT phase completes
  // (the boundary): the caller applies the destination layout then.
  tick(dt: number): boolean {
    if (this.phase === "idle" || this.phase === "staged") return false;
    this.t += dt;
    if (this.phase === "out" && this.t >= DUR_OUT) {
      if (this.to === null) {
        // Stage-bound gather (a "soon" view): park at the grids — NO boundary (there is no
        // destination layout to apply until place() names one).
        this.stageInstant();
        return false;
      }
      this.t -= DUR_OUT;
      this.phase = "in";
      return true;
    }
    if (this.phase === "in" && this.t >= DUR_IN) {
      this.settle(this.to!);
    }
    return false;
  }

  // This frame's gather weight for the node ranked `rank` of `count` in its staging grid
  // (row-major within its network square): 0 = at its view pose, 1 = at its grid slot.
  gatherWeight(rank: number, count: number): number {
    if (this.phase === "idle") return 0;
    if (this.phase === "staged") return 1; // parked at the grids
    const delay = (rank / Math.max(1, count - 1)) * STAGGER_SPREAD;
    // `smoothest` (septic), not `smooth` or `smoother`: a pronounced glide — slow launch, fast
    // cruise for the big distance, slow landing (user). The cruise was raised one order on
    // 2026-09-13 ("speed up the mid-section … between the holding position and their final
    // destination"): the stretch between the staging grid and the view pose is mostly empty, so
    // the middle is where the time was being spent for nothing. The FLIGHT's duration is
    // unchanged — only the distribution inside it — so nothing downstream retimes. Same
    // 0.5-symmetry, so retarget continuity holds.
    if (this.phase === "out") {
      return smoothest(Math.min(1, Math.max(0, (this.t - delay) / FLIGHT_OUT)));
    }
    return 1 - smoothest(Math.min(1, Math.max(0, (this.t - delay) / FLIGHT_IN)));
  }

  // Furniture multiplier for `view` this frame. At most one view is ever lit (spec:
  // furniture never overlaps the flight); idle lights only the settled view. The IN branch
  // runs on FURN_IN, not the phase length — the room finishes building while the nodes are
  // still placing (the decoupled ramps, see the constants note).
  furnitureAlpha(view: View3D): number {
    if (this.phase === "idle") return view === this.to ? 1 : 0;
    if (this.phase === "staged") return 0; // every furniture dark behind the hidden canvas
    if (this.phase === "out") return view === this.from ? 1 - smooth(Math.min(1, this.t / DUR_OUT)) : 0;
    return view === this.to ? smooth(Math.min(1, this.t / FURN_IN)) : 0;
  }
}
