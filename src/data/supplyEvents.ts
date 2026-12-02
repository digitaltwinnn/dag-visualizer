import type { MintClass } from "@/src/data/supplyFacts";
import { UNLISTED_FEE_LINE, type PartId, type PipeId } from "@/src/engine/domain/plantLayout";
import type { SnapshotExact } from "@/src/data/types";
import { metagraphById } from "@/src/data/network";

// THE SUPPLY VIEW'S EVENTS (2026-12-02): what one global snapshot's exact read releases on the plant's
// pipes, in $DAG. Pure. The beads are the spec's "direct comparison" — one unit on every pipe — so an
// event is an AMOUNT on a PIPE, never floored here: a fraction is the caller's to accumulate per pipe
// (`domain/beads.BeadRemainders`), so a quiet line still drips a bead each time a whole has built up.
//
// One global's events, in the plant's own order:
//  - a mint epoch (a TimeTrigger global, `exact.mint`): its TOTAL on the mint header — the whole
//    train leaves the pump — and each class's share on its drop, so each drop carries its part;
//  - each LISTED network's snapshot fees on its own fee line (`fee.<id>`), every network outside the
//    catalog summed on the unlisted networks' line (its card says so);
//  - the DAG's transfer fees (Σ blocks' fees) on the transfers' line;
//  - the global's whole burn on the burn header, the train the flare receives.
// A zero amount is no event. Units: a snapshot fee (`perMeta[…].fee`, `totalFee`) is DATUM on the
// wire (`app/api/snapshot/cachedExact.ts` sums the rows' datum fees into both); a block's `fee` and
// the mint's `byClass` are already $DAG.

const DATUM = 1e8;
/** The mint's classes in the deck's order: Treasury, Stardust, validators, delegators. */
const MINT_CLASSES: readonly MintClass[] = ["protocol", "stardust", "validators", "delegators"];

export type SupplyEvent = { pipe: PipeId; amount: number; part: PartId | "deck" };
export type SupplyEventCtx = { feeNets: readonly string[] };

export function supplyEvents(exact: SnapshotExact, ctx: SupplyEventCtx): SupplyEvent[] {
  const out: SupplyEvent[] = [];
  const push = (pipe: PipeId, amount: number, part: PartId | "deck") => {
    if (Number.isFinite(amount) && amount > 0) out.push({ pipe, amount, part });
  };
  if (exact.mint) {
    const by = exact.mint.byClass;
    push("mint.header", MINT_CLASSES.reduce((sum, c) => sum + (by[c] ?? 0), 0), "deck");
    for (const c of MINT_CLASSES) push(`drop.${c}`, by[c] ?? 0, `drop.${c}`);
  }
  const fees = snapshotFees(exact, ctx.feeNets);
  for (const net of ctx.feeNets) push(`fee.${net}`, fees.listed.get(net) ?? 0, `fee.${net}`);
  push(UNLISTED_FEE_LINE, fees.unlisted, UNLISTED_FEE_LINE);
  const transfers = transferFees(exact);
  push("fee.transfers", transfers, "fee.transfers");
  push("burn.header", exact.totalFee / DATUM + transfers, "deck");
  return out;
}

/** THE WINDOW'S BURN BY FEE LINE, for the Inflow and outflow card: each line's $DAG over the window's
 *  landed reads, the same split `supplyEvents` releases (one home for listed vs unlisted). A tick is
 *  counted once. Lines that burned nothing are absent. */
export function feesByLine(
  ticks: readonly { ordinal: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
  ctx: SupplyEventCtx,
): Map<PipeId, number> {
  const out = new Map<PipeId, number>();
  const add = (pipe: PipeId, amount: number) => {
    if (amount > 0) out.set(pipe, (out.get(pipe) ?? 0) + amount);
  };
  const seen = new Set<number>();
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const e = exact[t.ordinal];
    if (!e) continue;
    const fees = snapshotFees(e, ctx.feeNets);
    for (const [net, v] of fees.listed) add(`fee.${net}`, v);
    add(UNLISTED_FEE_LINE, fees.unlisted);
    add("fee.transfers", transferFees(e));
  }
  return out;
}

/** One global's snapshot fees in $DAG: per listed network, and the rest summed as unlisted. A
 *  network's FORMER address is that network (`metagraphById` resolves a retired chain to its catalog
 *  row, as `ledgerStory.storyCount` counts it), so a retired chain's fees burn on its own line. */
function snapshotFees(e: SnapshotExact, feeNets: readonly string[]): { listed: Map<string, number>; unlisted: number } {
  const listedIds = new Set(feeNets);
  const listed = new Map<string, number>();
  let unlisted = 0;
  for (const [id, m] of Object.entries(e.perMeta ?? {})) {
    const fee = m.fee / DATUM;
    const net = listedIds.has(id) ? id : metagraphById(id)?.id;
    if (net != null && listedIds.has(net)) listed.set(net, (listed.get(net) ?? 0) + fee);
    else unlisted += fee;
  }
  return { listed, unlisted };
}

/** The DAG's transfer fees a global accepted, in $DAG (a block's fee is already $DAG). */
function transferFees(e: SnapshotExact): number {
  let sum = 0;
  for (const b of e.blocks ?? []) sum += b.fee;
  return sum;
}
