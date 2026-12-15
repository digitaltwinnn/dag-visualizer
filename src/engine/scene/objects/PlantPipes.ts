// THE SUPPLY PLANT'S PIPEWORK — every pipe of the layout as GLASS TUBES, its corners ELBOW fittings and its
// splits TEES, the pieces a pipe is drawn in where the layout cuts it (the mint header, the fees' collector,
// the staked row's header and stubs), an invisible PICK PROXY along each run, and the rides its beads take.
// Built once per layout (event-time); what each unit looks like per frame is the view's (`SupplyView.update`),
// which reads `pipes` and `pieces` as emphasis units (`plantEmphasis.EmphasisPipe` / `EmphasisPiece`).
//
// THE PIPE IS A GLASS TUBE (user, 2026-12-03: the pipes were "tiny and simple lines", then "make them look
// like glass also, now they are fuzzy"): the vessels' own glass (`vesselGlass`) along each segment — a clear
// body that firms to a crisp edge where the wall turns away — wide enough that the beads run INSIDE it.
// EVERY CORNER WEARS AN ELBOW FITTING (user, 2026-12-06: "A, elbow fittings"; a swept tube's inner wall turned
// far tighter than its outer one, and side-by-side lanes' bends did not nest): the pipe is its straight runs,
// each stopped at a fitting, and a short sleeve round each corner (`elbowSplit`), the tees' own size, which
// the beads turn inside. A FITTING HOLDS A LITTLE MORE FILL than its pipe (user, 2026-12-07): it draws in its
// PIPE'S OWN glass, so it lights and fades with the line, and its fill is raised for its own draw alone
// (`fitFill`, `onBeforeRender` / `onAfterRender`).
//
// Every geometry it makes is its own and `clear` disposes it, with every material; a pick proxy shares the
// view's invisible pick material (`slabMat`), which the view disposes.
import * as THREE from "three";
import {
  rideHeader, ELBOW_REACH, FITTING_R, FUNNEL, INTAKE, PIPE_BEND, bracketOf, elbowSplit, feeNetOf, isBracketId, isCommunityLine, nearPoint, pipeSide, pipeSubject, roundPath, trimAtTees, valveTankOf,
  type PipeId, type PlantId, type PlantLayout, type PlantSide, type RideId, type Vec3,
} from "../../domain/plantLayout";
import { pointAt, polyline, reversed, type Polyline } from "../../domain/polyline";
import type { EmphasisPiece, EmphasisPipe } from "../../domain/plantEmphasis";
import type { PickDescriptor } from "@/src/data/types";
import { PLANT_LOOK } from "./plantLook";
import { vesselGlass, type GlassMaterial } from "./plantGlass";

/** A TEE FITTING: its sleeves' radius — EVERY fitting's, the elbows' too (one fitting size, user
 *  2026-12-06; 0.16 lets neighbouring fee risers clear an elbow) — how far the through sleeve reaches
 *  either side of the junction, and how far the branch sleeve reaches down the branch (world units);
 *  `wide`, the size-up for the tee on the phone's fitting-wide collector. */
export const TEE: Readonly<{ r: number; run: number; branch: number; wide: number }> = { r: FITTING_R, run: 0.42, branch: 0.5, wide: 1.35 };
/** A swept run's tube: a ring every `step` world units along it (fine enough to turn a bend
 *  smoothly), `max` rings at most. */
export const TUBE_SEG: Readonly<{ step: number; max: number }> = { step: 0.07, max: 700 };

/** A polyline as a curve, parametrised by length (`domain/polyline`): what `TubeGeometry` sweeps a pipe
 *  along. */
class PolyCurve extends THREE.Curve<THREE.Vector3> {
  private readonly line: Polyline;
  constructor(path: readonly Vec3[]) {
    super();
    this.line = polyline(path);
  }
  get total(): number {
    return this.line.len;
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 { // event-time
    pointAt(this.line, t, target);
    return target;
  }
}

/** One pipe: its line, its pick proxies, and the polyline the beads ride (precomputed at layout
 *  time, so a bead's place is arithmetic per frame). `id` is what it picks and emphasises as; `E` is what
 *  a bead entering it lights at the ride's end (the view's tank). */
export interface PlantPipe<E> extends EmphasisPipe {
  /** Its opacity this frame (the view's `update`): its glass's, and what a piece lit with it takes. */
  op: number;
  /** The pipe's BODY: its glass runs and fittings, swept along its path. */
  tubes: THREE.Mesh[];
  tubeMat: GlassMaterial;
  proxies: THREE.Mesh[];
  /** The polyline its beads ride (`domain/polyline`), and the tank a bead entering it lights at the
   *  ride's end (`rideEnd`, resolved once per layout), null for none. */
  path: Polyline;
  end: E | null;
  /** A valve pair's run (`lock.<group>` / `payout.<group>`): dim while idle, awake on a release. */
  valve: boolean;
  /** A valve's eased wake (0 idle … 1 full), its target, the seconds left of its last release's
   *  hold, and whether beads ride it this frame. */
  wake: number; wakeT: number; hold: number; live: boolean;
  /** ON PAPER A TUBE A BEAD RIDES LIGHTENS (user, 2026-12-11: "the beads are difficult to see because the
   *  tubes are dark; when a bead animates can we lighten the pipes a bit"): its eased weight (0 … 1),
   *  whether a bead is in it this frame, and the header its beads also run along (`rideHeader`), resolved
   *  once per layout. */
  ride: number; riding: boolean; through: PlantPipe<E> | null;
  /** The bead and line colour (event-time: a theme flip, the identity map). */
  hue: number;
  /** No network hue of its own: rests in the plant's neutral ink and turns to the accent as it is lit. */
  plain: boolean;
  /** Drawn and pickable: false for a fee line's Community variant while its network has a payer
   *  (and true only then), so the pipe set never changes with a reading. */
  on: boolean;
}

/** A piece of pipe lit on its own rule (`plantEmphasis.EmphasisPiece`: what it serves, what lights it, the
 *  look it wears), drawn as `tube` in its own glass; `always` stands whatever stands, else `stubStands`
 *  over `serves` / `unless` / `needs`. */
export interface PlantPiece<P> extends EmphasisPiece {
  tube: THREE.Mesh; mat: GlassMaterial; always?: boolean; proxy?: THREE.Mesh;
  /** `of`'s pipe (set once it is built) and `via`'s (resolved with the emphasis), so the frame looks
   *  neither up. */
  own?: P; viaPipe?: P;
  unless?: readonly PlantId[]; needs?: readonly PlantId[];
}

/** A ride a bead takes that is not a pipe's own path: a branch ride (the beads part at a tee) or a pipe
 *  ridden backwards (`PlantLayout.reverse`). `p` is the pipe whose tube it runs in. */
export interface PlantRide<E> {
  path: Polyline;
  end: E | null;
  p: PlantPipe<E>;
}

export class PlantPipes<E> {
  /** Every pipe, by its layout id too (a reversed ride maps to the tube it runs in). */
  readonly pipes: PlantPipe<E>[] = [];
  readonly pipeBy = new Map<PipeId, PlantPipe<E>>();
  /** The rides that are not a pipe's own path. */
  readonly rides = new Map<RideId, PlantRide<E>>();
  /** Each pipe's own path as a ride, built with it, so `rideOf` answers every ride without allocating. */
  private readonly _ownRide = new Map<PipeId, PlantRide<E>>();
  /** The pieces lit on their own rule: header pieces, tee sleeves, the staked row's stubs. */
  readonly pieces: PlantPiece<PlantPipe<E>>[] = [];
  /** What a fitting's glass holds over its pipe's body, on this ground (`PLANT_LOOK.fit` / `fitPaper`). */
  fitFill: number = PLANT_LOOK.fit;

  /** THE RIDE A BEAD ON `id` TAKES (per frame, allocation-free): a branch or reversed ride, else the
   *  pipe's own path — its polyline, the tank it enters and the pipe whose tube it runs in. Null for
   *  an id the plant does not hold. */
  rideOf(id: RideId): PlantRide<E> | null {
    return this.rides.get(id) ?? this._ownRide.get(id as PipeId) ?? null;
  }

  private _layout: PlantLayout | null = null;
  private _geo: THREE.BufferGeometry[] = [];

  constructor(
    private readonly _group: THREE.Group,
    private readonly _slabMat: THREE.Material,
    private readonly _keyDir: THREE.Vector3,
  ) {}

  /** Build every pipe of the layout into the plant's group (event-time). `endOf` names the tank a ride ends
   *  in, as drawn (the tanks are built first). */
  build(L: PlantLayout, endOf: (ride: RideId) => E | null): void {
    this._layout = L;
    for (const [id, path] of L.pipes) this._buildPipe(id, path, endOf);
    for (const p of this.pipes) { const h = rideHeader(p.pipe, L.beadPaths); p.through = h ? this.pipeBy.get(h) ?? null : null; }
  }

  /** Draw a pipe or take it off the stage (its tubes; its proxies leave the view's pick list with it).
   *  True when it changed. */
  setOn(p: PlantPipe<E>, on: boolean): boolean {
    if (on === p.on) return false;
    p.on = on;
    for (const t of p.tubes) t.visible = on;
    return true;
  }

  /** Tear the pipework down (a re-layout, and dispose): every mesh out of the group, every material and
   *  geometry of its own disposed. */
  clear(): void {
    for (const p of this.pipes) {
      p.tubeMat.dispose();
      for (const t of p.tubes) t.removeFromParent();
      for (const x of p.proxies) x.removeFromParent();
    }
    for (const st of this.pieces) { st.tube.removeFromParent(); st.proxy?.removeFromParent(); st.mat.dispose(); }
    for (const g of this._geo) g.dispose();
    this._geo = [];
    this.pipes.length = 0;
    this.pipeBy.clear();
    this.rides.clear();
    this._ownRide.clear();
    this.pieces.length = 0;
    this._layout = null;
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
    this._group.add(tube);
    return tube;
  }

  /** A run of pipe between fittings (event-time): a plain tube when it is straight, else a tube
   *  swept along it with its gentle corners rounded at the pipe's one bend. Flush at both ends. */
  private _run(run: readonly Vec3[], mat: THREE.Material): THREE.Mesh {
    if (run.length === 2) return this._tube(new THREE.Vector3(...run[0]), new THREE.Vector3(...run[1]), mat, PLANT_LOOK.tubeR, false, false); // event-time
    const curve = new PolyCurve(roundPath(run, PIPE_BEND)); // event-time
    const tg = new THREE.TubeGeometry(curve, Math.min(TUBE_SEG.max, Math.max(8, Math.ceil(curve.total / TUBE_SEG.step))), PLANT_LOOK.tubeR, 16, false); // event-time
    this._geo.push(tg);
    const tube = new THREE.Mesh(tg, mat); // event-time
    tube.renderOrder = 2;
    this._group.add(tube);
    return tube;
  }

  /** A FITTING'S EXTRA FILL (user, 2026-12-07): a tee or an elbow draws in its PIPE'S OWN glass, so it
   *  lights and fades with the line; its fill is raised for its own draw alone — set before, cleared
   *  after, the shared material re-uploaded each time (`uniformsNeedUpdate`). No allocation per frame. */
  private readonly _fillOn = (_r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material): void => {
    const g = m as GlassMaterial;
    if (!g.uniforms?.uFill) return;
    g.uniforms.uFill.value = this.fitFill;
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
    const eg = new THREE.TubeGeometry(new PolyCurve(roundPath(way, PIPE_BEND)), 16, TEE.r, 16, false); // event-time
    this._geo.push(eg);
    const elbow = new THREE.Mesh(eg, mat); // event-time
    elbow.renderOrder = 2;
    this._group.add(elbow);
    return this._fitting(elbow);
  }

  /** A straight piece of pipe, STOPPED AT EVERY FITTING it meets (`trimAtTees`): the glass is
   *  see-through, so a pipe inside a tee's sleeve showed through it. */
  private _pieceTube(run: readonly Vec3[], mat: THREE.Material, R: number = PLANT_LOOK.tubeR, capped = false, elbowed = false, funnelled = false): THREE.Mesh {
    const c = trimAtTees(run[0], run[1], this._layout?.tees ?? [], TEE.run, TEE.branch);
    const a = new THREE.Vector3(...c.a), b = new THREE.Vector3(...c.b); // event-time
    // A CAPPED piece ends AT its end, closed by a disc of the same glass, a child so it stands, fades
    // and lights with the tube; an end cut at a fitting stays open inside the sleeve. A FUNNELLED piece
    // (a staked stub) ends flush at its funnel's mouth: overrun, it stood a radius down inside the funnel
    // (user, 2026-12-11: "the bottom tube still goes a bit into the funnel").
    const tube = this._tube(a, b, mat, R, !capped && !c.cutA, !capped && !c.cutB && !funnelled);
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
    this._group.add(proxy);
    return proxy;
  }

  /** One pipe: its tube and, for a pipe that is a subject, a pick proxy along each segment. */
  private _buildPipe(pipe: PipeId, path: readonly Vec3[], endOf: (ride: RideId) => E | null): void {
    const id = pipeSubject(pipe);
    const firstStub = this.pieces.length;
    // The path its beads ride, bends rounded (`roundPath`): the drawn pipe's own, or the longer one
    // the layout names (`beadPaths` — a mint drop's from the Input, a fee line's into the Output).
    // Every pipe turns at the one bend (`PIPE_BEND`), tight enough to stay inside a fitting.
    const bend = PIPE_BEND;
    const ride = polyline(roundPath(this._layout?.beadPaths.get(pipe) ?? path, bend));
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
      // A WIDE piece is a fitting's width: the fee collector.
      const tube = this._pieceTube(c.run, cm, c.wide ? TEE.r : PLANT_LOOK.tubeR, c.capped, c.elbowed);
      // A pipe drawn in pieces picks by them (the collector is not on the pipe's own path).
      const proxy = this._proxy(c.run[0], c.run[c.run.length - 1], id, id === "deck" ? pipeSide(pipe) ?? undefined : undefined) ?? undefined;
      this.pieces.push({ serves: c.serves, tube, mat: cm, of: pipe, lit: true, always: true, proxy, run: c.run });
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
      // A tee on a fitting-wide pipe (the phone's fee collector) stands a size up (`TEE.wide`), or its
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
        const meet = (this._layout?.stubs ?? []).filter((st) => st.pipe === pipe && st.run.some((q) => nearPoint(q, f.at)));
        const beyond = [...new Set(meet.flatMap((st) => st.serves))].filter((id) => id !== own);
        // The through sleeve is part of the LINE: it lights with its own tank and with every tank
        // the header serves beyond it (`litBy`), in its own glass, so a lit header has no dark joint;
        // the branch sleeve lights with its own tank alone.
        const tm = vesselGlass(this._keyDir);
        through.material = tm;
        this.pieces.push({ serves: f.serves, needs: beyond, litBy: [...f.serves, ...beyond], tube: through, mat: tm, of: pipe, lit: true }, { serves: f.serves, needs: beyond, tube: branch, mat: fm, of: pipe, lit: true });
        // THE LINE'S LAST TANK TAKES A BEND, NOT A TEE (user, 2026-12-06: "community stake mint does
        // not need a t junction"): while no tank beyond this one stands, nothing runs on, so the
        // fitting is replaced by a plain rounded turn of the pipe into its tank.
        {
          const em = vesselGlass(this._keyDir);
          const elbow = this._elbow([
            [f.at[0] - f.run[0] * TEE.run, f.at[1] - f.run[1] * TEE.run, f.at[2] - f.run[2] * TEE.run], f.at,
            [f.at[0] + f.branch[0] * TEE.branch, f.at[1] + f.branch[1] * TEE.branch, f.at[2] + f.branch[2] * TEE.branch],
          ], em);
          elbow.visible = false;
          this.pieces.push({ serves: f.serves, unless: beyond, tube: elbow, mat: em, of: pipe, lit: true });
        }
        if (beyond.length) {
          const gm = vesselGlass(this._keyDir);
          const fill = this._tube(at.clone().addScaledVector(run, -TEE.run), at.clone().addScaledVector(run, TEE.run), gm, PLANT_LOOK.tubeR, false, false); // event-time
          fill.visible = false;
          this.pieces.push({ serves: beyond, unless: f.serves, tube: fill, mat: gm, of: pipe, lit: true });
        }
      }
      else {
        // Its own glass, so it can light with a line it is not the pipe of (`PlantPiece.meets`).
        for (const sleeve of [through, branch]) {
          const om = vesselGlass(this._keyDir);
          sleeve.material = om;
          this.pieces.push({ serves: [], tube: sleeve, mat: om, of: pipe, lit: true, always: true, at: f.at });
        }
      }
    }
    // The staked row's header and stubs, in the pipe's own material, that no bead rides: each piece
    // stands only while a tank it serves does.
    for (const st of this._layout?.stubs ?? []) {
      if (st.pipe !== pipe) continue;
      const sm = vesselGlass(this._keyDir);
      const end = st.run[st.run.length - 1];
      const funnelled = (this._layout?.funnels ?? []).some((f) => f.pipe === pipe && nearPoint(f.at, end));
      const tube = this._pieceTube(st.run, sm, PLANT_LOOK.tubeR, false, false, funnelled);
      tube.visible = false;
      // The whole line picks as its pipe (user, 2026-12-06: the mint-to-staking line "has no hover
      // effect" along the staked row's header): a piece's proxy is in the pick list while it stands.
      const proxy = this._proxy(st.run[0], st.run[1], id) ?? undefined;
      this.pieces.push({ serves: st.serves, tube, mat: sm, of: pipe, lit: true, proxy, run: st.run });
    }
    // THE COLLAR (`INTAKE`): a fee line's open end inside its tank, a short thicker section of its own
    // tube, in the pipe's glass with a fitting's fill, so it lights, fades and toggles with the line.
    for (const f of this._layout?.intakes ?? []) {
      if (f.pipe !== pipe || path.length < 2) continue;
      const a = new THREE.Vector3(...f.at), dir = new THREE.Vector3(...path[1]).sub(a).normalize(); // event-time
      tubes.push(this._fitting(this._tube(a, a.clone().addScaledVector(dir, INTAKE.len), tubeMat, INTAKE.r, false, false))); // event-time
    }
    // THE FUNNELS (`FUNNEL`): where this pipe pours into a tank from above, an open cone standing over the
    // tank's mouth, hung from the line's end, its neck `up` clear over the rim and a fitting wide, in its own plain glass (no fitting's
    // extra fill: it is quiet), standing and lighting with the tank it serves like a stub.
    for (const f of this._layout?.funnels ?? []) {
      if (f.pipe !== pipe) continue;
      const fg = new THREE.CylinderGeometry(FUNNEL.r, FITTING_R, FUNNEL.h, 24, 1, true); // event-time
      this._geo.push(fg);
      // A pipe's glass (it lays with its line), but an OPEN cone: both its walls drawn, so no doubled
      // alpha standing in for a far wall (`ONE_WALL` is a closed tube's).
      const fm = vesselGlass(this._keyDir);
      delete fm.defines.ONE_WALL;
      fm.side = THREE.DoubleSide;
      const cone = new THREE.Mesh(fg, fm); // event-time
      // Hung from the line's end (its mouth), its neck `up` clear over the rim.
      cone.position.set(f.at[0], f.at[1] - FUNNEL.h / 2, f.at[2]);
      cone.renderOrder = 2;
      cone.visible = false;
      this._group.add(cone);
      // It picks as its line, like every piece of it (user, 2026-12-06: "the whole line picks as its pipe").
      const proxy = this._proxy(f.at, [f.at[0], f.at[1] - FUNNEL.h, f.at[2]], id) ?? undefined;
      this.pieces.push({ serves: f.serves, tube: cone, mat: fm, of: pipe, lit: true, proxy });
    }
    const bracket = isBracketId(id) ? id : bracketOf(id);
    const unit: PlantPipe<E> = {
      id, bracket, pipe, op: 0, tubes, tubeMat, proxies, path: ride, end: endOf(pipe),
      fee: feeNetOf(id) != null, filterMul: 1, hue: 0, plain: true, on: !isCommunityLine(pipe),
      valve: valveTankOf(id) != null, wake: 0, wakeT: 0, hold: 0, live: false, ride: 0, riding: false, through: null,
      presence: 1, presenceT: 1, focus: 0, focusT: 0,
    };
    for (const t of tubes) t.visible = unit.on;
    this.pipes.push(unit);
    this.pipeBy.set(pipe, unit);
    this._ownRide.set(pipe, { path: unit.path, end: unit.end, p: unit });
    for (let i = firstStub; i < this.pieces.length; i++) this.pieces[i].own = unit;
    // A pipe ridden BACKWARDS along this tube (`PlantLayout.reverse`, an unstake up the staking
    // pipe): the same polyline reversed, this pipe's own unit, so the tube wakes and lights as one.
    for (const [rev, of] of this._layout?.reverse ?? []) {
      if (of !== pipe) continue;
      this.rides.set(rev, { path: reversed(ride), end: endOf(rev), p: unit });
      this.pipeBy.set(rev, unit);
    }
    // Its branch rides (a pipe whose beads part at a tee): the same rounding, one polyline per tank.
    for (const br of this._layout?.branches.get(pipe) ?? []) {
      this.rides.set(br.ride, { path: polyline(roundPath(br.path, PIPE_BEND)), end: endOf(br.ride), p: unit });
    }
  }
}
