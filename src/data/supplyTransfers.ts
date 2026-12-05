import type { BlockRead } from "@/src/engine/domain/blockBraid";
import { LOCKED_ADDRESSES, type HolderGroup, type LiquidTank } from "@/src/data/supplyFacts";
import type { SnapshotExact } from "@/src/data/types";

// THE TRANSFER BUS'S ACCOUNTING (2026-12-03): every $DAG transfer in a global snapshot, classified by
// its sender's and receiver's holder group. Pure; amounts in $DAG (a block transfer's amount already is).
//  - Different groups: a CROSSING between the two TANKS — it runs as beads on the bus.
//  - The same group (Treasury → Stardust is the team's own): draws nothing, counts as MOVED WITHIN that
//    group — "one within a bracket moves no bracket's total".
//  - A receiver in the locked set belongs to no group: counted in `toLocked`, never on the bus. A
//    locked SENDER cannot happen (the protocol rejects it) and is ignored.
//  - An address the placement does not know is an unnamed wallet: Community. A zero amount is nothing.
// Without a placement (the holders reading has not landed) nothing here can be said: callers pass none
// and show no figures, never a Community guess.

export type Place = { group: HolderGroup; tank: LiquidTank };
export type PlaceOf = (address: string) => Place | null;
export type Crossing = { from: LiquidTank; to: LiquidTank; amount: number };
export type Classified = {
  crossings: Crossing[];
  within: Partial<Record<HolderGroup, number>>;
  toLocked: { from: LiquidTank; amount: number }[];
};

const LOCKED: ReadonlySet<string> = new Set(LOCKED_ADDRESSES);
const COMMUNITY: Place = { group: "community", tank: "community" };
const TEAM_TANKS: ReadonlySet<LiquidTank> = new Set<LiquidTank>(["treasury", "stardust", "foundation", "bridge"]);

/** The bracket a liquid tank belongs to. */
export const groupOfTank = (t: LiquidTank): HolderGroup => (TEAM_TANKS.has(t) ? "team" : (t as HolderGroup));

type Counted = Crossing & { count: number };
type Detailed = { crossings: Counted[]; within: Partial<Record<HolderGroup, number>>; toLocked: Map<LiquidTank, number> };

function classify(blocks: readonly Pick<BlockRead, "transfers">[], placeOf: PlaceOf): Detailed {
  const merged = new Map<string, Counted>();
  const within: Partial<Record<HolderGroup, number>> = {};
  const toLocked = new Map<LiquidTank, number>();
  for (const b of blocks) {
    for (const t of b.transfers ?? []) {
      if (!(t.amount > 0) || !Number.isFinite(t.amount) || LOCKED.has(t.from)) continue;
      const from = placeOf(t.from) ?? COMMUNITY;
      if (LOCKED.has(t.to)) {
        toLocked.set(from.tank, (toLocked.get(from.tank) ?? 0) + t.amount);
        continue;
      }
      const to = placeOf(t.to) ?? COMMUNITY;
      if (from.group === to.group) {
        within[from.group] = (within[from.group] ?? 0) + t.amount;
        continue;
      }
      const key = `${from.tank}>${to.tank}`;
      const c = merged.get(key);
      if (c) { c.amount += t.amount; c.count++; }
      else merged.set(key, { from: from.tank, to: to.tank, amount: t.amount, count: 1 });
    }
  }
  return { crossings: [...merged.values()], within, toLocked };
}

/** One batch of blocks, classified. Crossings between the same two tanks are merged (summed). */
export function classifyTransfers(blocks: readonly Pick<BlockRead, "transfers">[], placeOf: PlaceOf): Classified {
  const d = classify(blocks, placeOf);
  return {
    crossings: d.crossings.map(({ from, to, amount }) => ({ from, to, amount })),
    within: d.within,
    toLocked: [...d.toLocked].map(([from, amount]) => ({ from, amount })),
  };
}

export type TankFlow = { in: Partial<Record<HolderGroup, number>>; out: Partial<Record<HolderGroup, number>> };
export type WindowCrossing = Crossing & { count: number };
export type TransferWindow = {
  /** Per liquid tank: what came in and went out, by the counterpart's BRACKET. */
  byTank: Map<LiquidTank, TankFlow>;
  within: Partial<Record<HolderGroup, number>>;
  /** The window's merged crossings, largest first. */
  crossings: WindowCrossing[];
  toLocked: number;
  /** The oldest landed read's time, null before any. */
  since: number | null;
  ticks: number;
  read: number;
  /** Every tick's read landed (a sum over fewer is a floor). */
  complete: boolean;
};

/** THE LIVE WINDOW'S TRANSFERS: `classifyTransfers` over each landed read, a tick counted once. */
export function foldTransfers(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
  placeOf: PlaceOf,
): TransferWindow {
  const seen = new Set<number>();
  const byTank = new Map<LiquidTank, TankFlow>();
  const flow = (t: LiquidTank): TankFlow => {
    let f = byTank.get(t);
    if (!f) byTank.set(t, (f = { in: {}, out: {} }));
    return f;
  };
  const within: Partial<Record<HolderGroup, number>> = {};
  const merged = new Map<string, WindowCrossing>();
  let toLocked = 0;
  let since: number | null = null;
  let read = 0;
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const e = exact[t.ordinal];
    if (!e) continue;
    read++;
    if (since == null || t.ts < since) since = t.ts;
    const d = classify(e.blocks ?? [], placeOf);
    for (const [g, v] of Object.entries(d.within) as [HolderGroup, number][]) within[g] = (within[g] ?? 0) + v;
    for (const v of d.toLocked.values()) toLocked += v;
    for (const c of d.crossings) {
      const key = `${c.from}>${c.to}`;
      const m = merged.get(key);
      if (m) { m.amount += c.amount; m.count += c.count; }
      else merged.set(key, { ...c });
      const out = flow(c.from).out, inn = flow(c.to).in;
      const gTo = groupOfTank(c.to), gFrom = groupOfTank(c.from);
      out[gTo] = (out[gTo] ?? 0) + c.amount;
      inn[gFrom] = (inn[gFrom] ?? 0) + c.amount;
    }
  }
  return {
    byTank,
    within,
    crossings: [...merged.values()].sort((a, b) => b.amount - a.amount),
    toLocked,
    since,
    ticks: seen.size,
    read,
    complete: seen.size > 0 && read === seen.size,
  };
}

/** A bracket's in and out: the sum over its tanks. A crossing never runs between two tanks of one
 *  bracket (that is "moved within"), so nothing is counted twice. */
export function bracketFlow(w: TransferWindow, tanks: readonly LiquidTank[]): TankFlow {
  const out: TankFlow = { in: {}, out: {} };
  for (const t of tanks) {
    const f = w.byTank.get(t);
    if (!f) continue;
    for (const side of ["in", "out"] as const) {
      for (const [g, v] of Object.entries(f[side]) as [HolderGroup, number][]) out[side][g] = (out[side][g] ?? 0) + v;
    }
  }
  return out;
}

/** The sum of a side's counterpart amounts. */
export const flowTotal = (side: Partial<Record<HolderGroup, number>>): number => Object.values(side).reduce((a, b) => a + b, 0);
