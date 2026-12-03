// Beads: the Supply view's bead accounting, pure (rule 1: no THREE, scene, store or react).
//
// A bead is a real amount in decimal DENOMINATIONS (1, 10 ... 10^9 $DAG), one size per power of ten,
// so one speed and one pitch on every pipe stay comparable. An amount is released as its digits
// (`trainOf`); sub-$DAG amounts build up in a remainder (`accumulate`) and drip a bead per whole.
//
// `BeadFlow` is a fixed-pool simulation. Every bead is accounted for from `release` on:
//  - LIVE = holds a pool slot (bounded by `capacity`), including a bead still "behind the entry"
//    (its distance is negative); `forEachLive` reports only beads that have entered (t >= 0).
//  - QUEUED = waiting for a slot in a FIFO ring, in release order. A bead is never dropped.
//  - Each bead is stamped with its pipe-entry TIME at release: a pipe admits one bead per
//    pitch / speed, so a train (and a later release behind it) enters `pitch` world units apart.
//    A queued bead takes its slot with the distance it would have travelled by now.
// Allocation happens in `release` (event time) only: the pipe table and the pending ring grow
// there. `step` and `forEachLive` allocate nothing.

import type { PipeId } from "./plantLayout";

export const DENOMS: readonly number[] = [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9];

const TOP = DENOMS[DENOMS.length - 1];
/** The most top-denomination beads one train carries (10^12 $DAG, far past the whole supply): an
 *  absurd amount from a bad read must not loop unbounded. The excess is not drawn. */
export const MAX_TOP_BEADS = 1000;

/** The denominations of an amount's digits, largest first, whole $DAG only. Above the top
 *  denomination the excess is carried as repeated top beads, at most `MAX_TOP_BEADS` of them. */
export function trainOf(amount: number): number[] {
  if (!Number.isFinite(amount) || amount < 1) return [];
  let rest = Math.floor(amount);
  const out: number[] = [];
  const tops = Math.floor(rest / TOP);
  for (let i = 0; i < Math.min(tops, MAX_TOP_BEADS); i++) out.push(TOP);
  rest -= tops * TOP;
  for (let p = DENOMS.length - 2; p >= 0; p--) {
    const n = Math.floor(rest / DENOMS[p]);
    for (let i = 0; i < n; i++) out.push(DENOMS[p]);
    rest -= n * DENOMS[p];
  }
  return out;
}

/** Fold an amount into a running remainder: how many whole $DAG are ready, and what is left. */
export function accumulate(remainder: number, amount: number): { whole: number; remainder: number } {
  const total = remainder + amount;
  const whole = Math.max(0, Math.floor(total + 1e-9));
  return { whole, remainder: Math.max(0, total - whole) };
}

/** EACH PIPE'S RUNNING REMAINDER (`accumulate`, one per key — a pipe, or for the bus a tank pair): a line whose events are under one
 *  $DAG keeps its fraction and releases a bead each time a whole has built up. Event time only: the
 *  map grows when a pipe first carries an amount. `clear` forgets every fraction (the view was left). */
export class BeadRemainders {
  private readonly byPipe = new Map<string, number>();

  /** Fold `amount` into `pipe`'s remainder; the whole $DAG now ready to release. */
  take(pipe: string, amount: number): number {
    const a = accumulate(this.byPipe.get(pipe) ?? 0, Number.isFinite(amount) ? Math.max(0, amount) : 0);
    this.byPipe.set(pipe, a.remainder);
    return a.whole;
  }

  /** The fraction a pipe is holding (0 for a pipe that has carried nothing). */
  held(pipe: string): number {
    return this.byPipe.get(pipe) ?? 0;
  }

  clear(): void {
    this.byPipe.clear();
  }
}

export class BeadFlow {
  private readonly capacity: number;
  private readonly pitch: number;
  private readonly speed: number;
  private now = 0;

  // Pool, one entry per slot.
  private readonly active: Uint8Array;
  private readonly slotPipe: Int32Array;
  private readonly dist: Float64Array;
  private readonly slotLen: Float64Array;
  private readonly slotDenom: Float64Array;
  private readonly slotT0: Float64Array; // where on the pipe the bead starts (0..1)
  private readonly slotDt: Float64Array; // signed span to its end (t1 - t0): a segment may run backwards
  private readonly free: Int32Array; // stack of free slot indices
  private freeCount: number;
  private liveCount = 0;

  // Pending ring; grows only inside `release`.
  private pPipe: Int32Array;
  private pEntry: Float64Array;
  private pLen: Float64Array;
  private pDenom: Float64Array;
  private pT0: Float64Array;
  private pDt: Float64Array;
  private pHead = 0;
  private pCount = 0;

  // Pipe table; grows only inside `release`.
  private readonly pipeIndex = new Map<PipeId, number>();
  private readonly pipeIds: PipeId[] = [];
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
    this.slotDenom = new Float64Array(n);
    this.slotT0 = new Float64Array(n);
    this.slotDt = new Float64Array(n);
    this.free = new Int32Array(n);
    for (let i = 0; i < n; i++) this.free[i] = n - 1 - i;
    this.freeCount = n;
    const q = Math.max(16, n);
    this.pPipe = new Int32Array(q);
    this.pEntry = new Float64Array(q);
    this.pLen = new Float64Array(q);
    this.pDenom = new Float64Array(q);
    this.pT0 = new Float64Array(q);
    this.pDt = new Float64Array(q);
  }

  get live(): number {
    return this.liveCount;
  }
  get queued(): number {
    return this.pCount;
  }

  /** Release an amount's train on a pipe. Event time: may grow the pipe table and the ring. A train
   *  may run on a SEGMENT of the pipe, from `t0` to `t1` (each 0..1, `t1 < t0` runs it backwards):
   *  `pathLength` is the whole pipe's, and the beads travel only the segment's share of it. */
  release(pipe: PipeId, amount: number, pathLength: number, t0 = 0, t1 = 1): void {
    if (!(pathLength > 0)) return;
    const travel = pathLength * Math.abs(t1 - t0);
    if (!(travel > 0)) return;
    const train = trainOf(amount); // event-time: the train's digits
    if (train.length === 0) return;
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
    this.growPending(this.pCount + train.length);
    for (const denom of train) {
      const entry = Math.max(this.now, this.laneNext[lane]);
      this.laneNext[lane] = entry + gap;
      const at = (this.pHead + this.pCount) % this.pPipe.length;
      this.pPipe[at] = pi;
      this.pEntry[at] = entry;
      this.pLen[at] = travel;
      this.pT0[at] = t0;
      this.pDt[at] = t1 - t0;
      this.pDenom[at] = denom;
      this.pCount++;
    }
    this.fill();
  }

  /** Advance the clock; free beads that reached the end; hand freed slots to the queue. */
  step(dt: number): void {
    if (!(dt > 0)) return;
    this.now += dt;
    const adv = this.speed * dt;
    for (let s = 0; s < this.capacity; s++) {
      if (this.active[s] === 0) continue;
      const d = this.dist[s] + adv;
      if (d >= this.slotLen[s]) this.freeSlot(s);
      else this.dist[s] = d;
    }
    this.fill();
  }

  forEachLive(fn: (slot: number, pipe: PipeId, t: number, denom: number) => void): void {
    for (let s = 0; s < this.capacity; s++) {
      if (this.active[s] === 0 || this.dist[s] < 0) continue;
      fn(s, this.pipeIds[this.slotPipe[s]], this.slotT0[s] + this.slotDt[s] * (this.dist[s] / this.slotLen[s]), this.slotDenom[s]);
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
      const d = (this.now - this.pEntry[h]) * this.speed;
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
      this.slotDenom[s] = this.pDenom[h];
      this.slotT0[s] = this.pT0[h];
      this.slotDt[s] = this.pDt[h];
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
    const nDenom = new Float64Array(next); // event-time
    const nT0 = new Float64Array(next); // event-time
    const nDt = new Float64Array(next); // event-time
    for (let i = 0; i < this.pCount; i++) {
      const at = (this.pHead + i) % cap;
      nPipe[i] = this.pPipe[at];
      nEntry[i] = this.pEntry[at];
      nLen[i] = this.pLen[at];
      nDenom[i] = this.pDenom[at];
      nT0[i] = this.pT0[at];
      nDt[i] = this.pDt[at];
    }
    this.pPipe = nPipe;
    this.pEntry = nEntry;
    this.pLen = nLen;
    this.pDenom = nDenom;
    this.pT0 = nT0;
    this.pDt = nDt;
    this.pHead = 0;
  }
}
