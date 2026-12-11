import type { BlockRead } from "@/src/engine/domain/blockBraid";
import { LOCKED_ADDRESSES, type HolderGroup, type LiquidTank } from "@/src/data/supplyFacts";

// THE TRANSFERS' ACCOUNTING (2026-12-03; the transfer BUS it fed left the plant on 2026-12-05 — the
// classification now feeds the RAW records and the cards): every $DAG transfer in a global snapshot,
// classified by its sender's and receiver's holder group. Pure; amounts in $DAG (a block transfer's amount already is).
//  - Different groups: a CROSSING between the two TANKS — counted, drawn nowhere.
//  - The same group (Treasury → Stardust is the team's own): draws nothing, counts as MOVED WITHIN that
//    group — "one within a bracket moves no bracket's total".
//  - A receiver in the locked set belongs to no group: counted in `toLocked`, never a crossing. A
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
