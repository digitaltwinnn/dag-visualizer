// Beads: the Supply view's bead simulation, pure (rule 1: no THREE, scene, store or react).
//
// A BEAD IS ONE EVENT, NOT AN AMOUNT (user, 2026-12-03: sizing beads by power of ten "overcomplicates
// it … people will not realise it is a logarithmic type of scale and expect honest information").
// A bead says that something moved on this pipe, now; every bead is the same, and how much moved is a
// number on the cards and the tanks' readouts. So the scene shows the FLOW — which lines are busy,
// how often, in which direction — and claims no size it cannot draw to scale.
//
// `BeadFlow` is a fixed-pool simulation. Every bead is accounted for from `release` on:
//  - LIVE = holds a pool slot (bounded by `capacity`), including a bead still "behind the entry"
//    (its distance is negative); `forEachLive` reports only beads that have entered (t >= 0).
//  - QUEUED = waiting for a slot in a FIFO ring, in release order. A bead is never dropped.
//  - Each bead is stamped with its pipe-entry TIME at release: a pipe admits one bead per
//    pitch / speed, so beads released together (and a later release behind them) enter `pitch`
//    world units apart. A queued bead takes its slot with the distance it would have travelled by now.
// Allocation happens in `release` (event time) only: the pipe table and the pending ring grow
// there. `step` and `forEachLive` allocate nothing.

import type { RideId } from "./plantLayout";

export class BeadFlow {
  private readonly capacity: number;
  private pitch: number;
  private speed: number;
  private now = 0;

  // Pool, one entry per slot.
  private readonly active: Uint8Array;
  private readonly slotPipe: Int32Array;
  private readonly dist: Float64Array;
  private readonly slotLen: Float64Array;
  private readonly slotT0: Float64Array; // where on the pipe the bead starts (0..1)
  private readonly slotDt: Float64Array; // signed span to its end (t1 - t0): a segment may run backwards
  private readonly slotK: Float64Array; // the ride's pace as a multiple of the plant's (`release`'s `pace`)
  private readonly free: Int32Array; // stack of free slot indices
  private freeCount: number;
  private liveCount = 0;

  // Pending ring; grows only inside `release`.
  private pPipe: Int32Array;
  private pEntry: Float64Array;
  private pLen: Float64Array;
  private pT0: Float64Array;
  private pDt: Float64Array;
  private pK: Float64Array;
  private pHead = 0;
  private pCount = 0;

  // Pipe table; grows only inside `release`.
  private readonly pipeIndex = new Map<RideId, number>();
  private readonly pipeIds: RideId[] = [];
  /** Earliest entry time of the next bead, per LANE: a pipe and the segment a train runs on. Trains
   *  space only against trains on the same lane; whole-pipe callers share one lane per pipe. */
  private readonly laneIndex = new Map<string, number>();
  private readonly laneNext: number[] = [];

  constructor(capacity: number, pitch: number, speed: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.pitch = pitch;
    this.speed = speed;
    const n = this.capacity;
    this.active = new Uint8Array(n);
    this.slotPipe = new Int32Array(n);
    this.dist = new Float64Array(n);
    this.slotLen = new Float64Array(n);
    this.slotT0 = new Float64Array(n);
    this.slotDt = new Float64Array(n);
    this.slotK = new Float64Array(n);
    this.free = new Int32Array(n);
    for (let i = 0; i < n; i++) this.free[i] = n - 1 - i;
    this.freeCount = n;
    const q = Math.max(16, n);
    this.pPipe = new Int32Array(q);
    this.pEntry = new Float64Array(q);
    this.pLen = new Float64Array(q);
    this.pT0 = new Float64Array(q);
    this.pDt = new Float64Array(q);
    this.pK = new Float64Array(q);
  }

  get live(): number {
    return this.liveCount;
  }
  get queued(): number {
    return this.pCount;
  }

  /** Release `count` beads on a pipe (one per event; a fraction or a non-number releases none). Event time: may grow the pipe table and the ring. A train
   *  may run on a SEGMENT of the pipe, from `t0` to `t1` (each 0..1, `t1 < t0` runs it backwards):
   *  `pathLength` is the whole pipe's, and the beads travel only the segment's share of it. `pace` is
   *  the ride's speed as a multiple of the flow's (`ridePace`); the time between two beads on a lane is
   *  the flow's whatever the pace, so a train reads the same however fast it rides. */
  release(pipe: RideId, count: number, pathLength: number, t0 = 0, t1 = 1, pace = 1): void {
    if (!(pathLength > 0)) return;
    const travel = pathLength * Math.abs(t1 - t0);
    if (!(travel > 0)) return;
    const n = Number.isFinite(count) ? Math.floor(count) : 0;
    if (n < 1) return;
    let pi = this.pipeIndex.get(pipe);
    if (pi === undefined) {
      pi = this.pipeIds.length;
      this.pipeIndex.set(pipe, pi); // event-time: a pipe's first bead grows the table
      this.pipeIds.push(pipe); // event-time
    }
    const laneKey = `${pi}|${t0}|${t1}`; // event-time
    let lane = this.laneIndex.get(laneKey);
    if (lane === undefined) {
      lane = this.laneNext.length;
      this.laneIndex.set(laneKey, lane); // event-time: a lane's first train grows the table
      this.laneNext.push(0); // event-time
    }
    const gap = this.pitch / this.speed;
    this.growPending(this.pCount + n);
    for (let i = 0; i < n; i++) {
      const entry = Math.max(this.now, this.laneNext[lane]);
      this.laneNext[lane] = entry + gap;
      const at = (this.pHead + this.pCount) % this.pPipe.length;
      this.pPipe[at] = pi;
      this.pEntry[at] = entry;
      this.pLen[at] = travel;
      this.pT0[at] = t0;
      this.pDt[at] = t1 - t0;
      this.pK[at] = pace > 0 ? pace : 1;
      this.pCount++;
    }
    this.fill();
  }

  /** Re-pace the flow (event time — a layout change): every bead, in flight or waiting, rides at the new
   *  speed, and a pipe admits the next bead one new pitch behind the last. */
  setPace(pitch: number, speed: number): void {
    this.pitch = pitch;
    this.speed = speed;
  }

  /** Advance the clock; free beads that reached the end; hand freed slots to the queue. */
  step(dt: number): void {
    if (!(dt > 0)) return;
    this.now += dt;
    const adv = this.speed * dt;
    for (let s = 0; s < this.capacity; s++) {
      if (this.active[s] === 0) continue;
      const d = this.dist[s] + adv * this.slotK[s];
      if (d >= this.slotLen[s]) this.freeSlot(s);
      else this.dist[s] = d;
    }
    this.fill();
  }

  forEachLive(fn: (slot: number, pipe: RideId, t: number) => void): void {
    for (let s = 0; s < this.capacity; s++) {
      if (this.active[s] === 0 || this.dist[s] < 0) continue;
      fn(s, this.pipeIds[this.slotPipe[s]], this.slotT0[s] + this.slotDt[s] * (this.dist[s] / this.slotLen[s]));
    }
  }

  /** Drop every live and queued bead (the view was left). */
  clear(): void {
    for (let s = 0; s < this.capacity; s++) if (this.active[s] !== 0) this.freeSlot(s);
    this.pHead = 0;
    this.pCount = 0;
    for (let i = 0; i < this.laneNext.length; i++) this.laneNext[i] = 0;
  }

  private freeSlot(s: number): void {
    this.active[s] = 0;
    this.free[this.freeCount++] = s;
    this.liveCount--;
  }

  /** Move queued beads into free slots, in release order. A bead a long step has already carried
   *  past its end never takes a slot. */
  private fill(): void {
    while (this.pCount > 0) {
      const h = this.pHead;
      const d = (this.now - this.pEntry[h]) * this.speed * this.pK[h];
      if (d >= this.pLen[h]) {
        this.popPending();
        continue;
      }
      if (this.freeCount === 0) return;
      const s = this.free[--this.freeCount];
      this.active[s] = 1;
      this.slotPipe[s] = this.pPipe[h];
      this.dist[s] = d;
      this.slotLen[s] = this.pLen[h];
      this.slotT0[s] = this.pT0[h];
      this.slotDt[s] = this.pDt[h];
      this.slotK[s] = this.pK[h];
      this.liveCount++;
      this.popPending();
    }
  }

  private popPending(): void {
    this.pHead = (this.pHead + 1) % this.pPipe.length;
    this.pCount--;
  }

  private growPending(need: number): void {
    const cap = this.pPipe.length;
    if (need <= cap) return;
    let next = cap;
    while (next < need) next *= 2;
    const nPipe = new Int32Array(next); // event-time: the ring grows inside `release` only
    const nEntry = new Float64Array(next); // event-time
    const nLen = new Float64Array(next); // event-time
    const nT0 = new Float64Array(next); // event-time
    const nDt = new Float64Array(next); // event-time
    const nK = new Float64Array(next); // event-time
    for (let i = 0; i < this.pCount; i++) {
      const at = (this.pHead + i) % cap;
      nPipe[i] = this.pPipe[at];
      nEntry[i] = this.pEntry[at];
      nLen[i] = this.pLen[at];
      nT0[i] = this.pT0[at];
      nDt[i] = this.pDt[at];
      nK[i] = this.pK[at];
    }
    this.pPipe = nPipe;
    this.pEntry = nEntry;
    this.pLen = nLen;
    this.pT0 = nT0;
    this.pDt = nDt;
    this.pK = nK;
    this.pHead = 0;
  }
}

/** THE FEE TRIP (user, 2026-12-07: the fee beads "take a long time to enter on phone while on normal
 *  they are a bit too quick, because the tubes are placed differently" → "Yes, 3sec"): a bead takes
 *  `FEE_TRIP_S` seconds over the LONGEST fee line of the plant on screen; the wide plant and the tall
 *  one each get their own. The mint's lines ride at their own multiple of it (`ridePace`). */
export const FEE_TRIP_S = 3;

/** The plant's pace: the speed that runs its longest fee ride in `FEE_TRIP_S`, and the pitch that keeps
 *  the time between two beads what `pitch / speed` gives at the base pace — so a train reads the same
 *  however fast it rides. A plant with no fee line keeps the base pace. */
export function feePace(longestFee: number, base: { pitch: number; speed: number }): { pitch: number; speed: number } {
  if (!(longestFee > 0)) return { pitch: base.pitch, speed: base.speed };
  const speed = longestFee / FEE_TRIP_S;
  return { speed, pitch: (base.pitch / base.speed) * speed };
}

/** THE MINT'S TRIP (user, 2026-12-08: "On normal mode, the issued bead animations is much slower than
 *  the fee output. On phone its fine"): the wide plant's mint rides (Issued along the header and down a
 *  drop, the delegators' rides on along the staked row) run up to ~59 units against its fee lines' ~15,
 *  so at the fee pace an Issued bead took up to 11 seconds; the tall plant's two families are nearly one
 *  length, which is why the phone read right. So each FAMILY of lines takes `FEE_TRIP_S` over its own
 *  longest ride: the multiple of the plant's pace (the fees') a family's rides run at. Every ride of a
 *  family keeps one speed, so the delegators' beads released together still part together at each tee.
 *  1 with no ride of the family, or no fee pace to compare with. */
export function ridePace(longestRide: number, plantSpeed: number): number {
  if (!(longestRide > 0) || !(plantSpeed > 0)) return 1;
  return longestRide / FEE_TRIP_S / plantSpeed;
}
