import type { MintClass } from "@/src/data/supplyFacts";
import type { SnapshotExact } from "@/src/data/types";

// THE SUPPLY VIEW'S WINDOW TOTALS: minted, burned and net over the live window's exact reads. Pure.
// All amounts are $DAG. A snapshot's own fee (`totalFee`) is datum on the wire; a block's `fee` is
// already $DAG. A total over reads that did not all land is a floor (`complete` says which).

const DATUM = 1e8;

export type SupplyWindowTotals = {
  since: number | null;
  ticks: number;
  read: number;
  minted: number;
  mintedByClass: Record<MintClass, number>;
  burned: { snapshots: number; transfers: number };
  net: number;
  complete: boolean;
};

/** Everything burned: snapshot fees plus transfer fees. */
export const burnedOf = (t: Pick<SupplyWindowTotals, "burned">): number => t.burned.snapshots + t.burned.transfers;

export function foldWindow(
  ticks: readonly { ordinal: number; ts: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): SupplyWindowTotals {
  const seen = new Set<number>();
  const mintedByClass: Record<MintClass, number> = { protocol: 0, stardust: 0, validators: 0, delegators: 0 };
  const burned = { snapshots: 0, transfers: 0 };
  let since: number | null = null;
  let read = 0;
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const e = exact[t.ordinal];
    if (!e) continue;
    read++;
    if (since == null || t.ts < since) since = t.ts;
    burned.snapshots += e.totalFee / DATUM;
    for (const b of e.blocks ?? []) burned.transfers += b.fee;
    if (e.mint) for (const c of Object.keys(mintedByClass) as MintClass[]) mintedByClass[c] += e.mint.byClass[c];
  }
  const minted = mintedByClass.protocol + mintedByClass.stardust + mintedByClass.validators + mintedByClass.delegators;
  return {
    since,
    ticks: seen.size,
    read,
    minted,
    mintedByClass,
    burned,
    net: minted - burned.snapshots - burned.transfers,
    complete: seen.size > 0 && read === seen.size,
  };
}

/** THE BURN AS A SHARE OF THE MINT ("fees ÷ mint"), in words with two significant digits so a small
 *  share is never "0%" ("0.18%", "12%"). Null when nothing was minted: a ratio over no mint is no
 *  reading, never "0%" or "∞" (rule 10). A burn of exactly 0 against a mint is a measured "0%". */
export function burnSharePercent(t: Pick<SupplyWindowTotals, "minted" | "burned">): string | null {
  if (!(t.minted > 0)) return null;
  const pct = (burnedOf(t) / t.minted) * 100;
  if (pct === 0) return "0%";
  return `${Number(pct.toPrecision(2)).toLocaleString("en-US", { maximumSignificantDigits: 2 })}%`;
}
