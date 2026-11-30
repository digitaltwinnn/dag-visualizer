import type { BlockRead } from "@/src/engine/domain/blockBraid";
import { movedChainOf } from "@/src/data/blockStats";
import { compactDag } from "@/src/util/format";

// WHAT A BLOCK ROW LEADS WITH in the Blocks register — the `ledgerMeasure.ts` pattern for the
// block level: amount moved or fee paid (a Height measure went on 2026-11-30 — user: "remove height
// from explorer in snapshot view"; a block's height is its card's chip). Each is a stored fact about the block, read off
// its `BlockRead`; the value and the text share one source so a bar is never drawn from a number
// the row does not state (rule 10). A SETTING, not a selection — like `ledgerMeasure`, it writes
// its store setter directly (`selectionBoundary.test.ts`'s scope note).

export type BlockMeasure = "amount" | "fee";

export const BLOCK_MEASURE_ORDER: readonly BlockMeasure[] = ["amount", "fee"];

export const BLOCK_MEASURE_LABELS: Readonly<Record<BlockMeasure, string>> = {
  amount: "Amount",
  fee: "Fees",
};

/** ONE UNIT PER LIST (user, 2026-11-10: block amounts under All). A block's amount and its fee are in
 *  its CHAIN's unit — DAG for the DAG's own blocks, the token for a metagraph's — so a list that bars
 *  them on one scale under one heading must hold ONE chain's: the window's own network
 *  (`blockStats.movedChainOf`, the band's MOVED rule) — the DAG's under All and under the DAG filter,
 *  the token's under its filter (whose window holds its blocks alone). Both measures are unit-bound. */

/** Does block `blockChain` state a measure in a list over the window read for `windowChain` (null:
 *  every network)? A token block under All states no amount and no fee there — it is not the DAG's. */
export function blockMeasureCounts(blockChain: string, windowChain: string | null): boolean {
  return blockChain === movedChainOf(windowChain);
}

/** The measure tile's UNIT SYMBOL (the explorer's tile grammar): "$DAG" under All and the DAG filter —
 *  under All the list counts the DAG's own blocks alone, and the token rows' empty figures say the rest
 *  (user, 2026-11-30: "why say $DAG only? Just $DAG"; it said "DAG only" from 2026-11-10) — the chain's
 *  ticker under a metagraph's filter. The same for both measures. */
export function blockMeasureUnit(windowChain: string | null, ticker: (id: string) => string): string {
  return windowChain == null || windowChain === "dag" ? "$DAG" : ticker(windowChain);
}

/** THE TILES' ROW PLAN (`tileRows.planFor`): the two measures on one half-width row — three in a row
 *  cut "Amount" to "A…" beside its unit (2026-11-10). */
export const BLOCK_MEASURE_ROWS: readonly number[] = [2];

/** The level's measure tiles, in order, each with its unit for this window. */
export function blockMeasureOptions(windowChain: string | null, ticker: (id: string) => string): { id: BlockMeasure; label: string; unit: string }[] {
  return BLOCK_MEASURE_ORDER.map((id) => ({ id, label: BLOCK_MEASURE_LABELS[id], unit: blockMeasureUnit(windowChain, ticker) }));
}

export function blockMeasureValue(m: BlockMeasure, b: BlockRead): number | null {
  switch (m) {
    case "amount":
      return b.amount;
    case "fee":
      return b.fee;
  }
}

export function blockMeasureText(m: BlockMeasure, b: BlockRead): string {
  switch (m) {
    case "amount":
      return compactDag(b.amount);
    case "fee":
      return compactDag(b.fee);
  }
}
