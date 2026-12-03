import type { NodeRow, SnapshotExact } from "@/src/data/types";

// THE VALIDATORS MANIFOLD'S READING (2026-12-03, Supply Task 19): who the live window's mint paid as a
// validator, from the exact reads' `mint.validatorRewards` (an address and the $DAG it was paid). Pure.
// A recipient is matched to a node by the wallet address DERIVED from the node's peer id
// (`nodeAddress.ts`, computed on the server and carried by `/api/node-names`); one that matches no
// registered node stays a plain address row, and nothing here guesses.
// A read that carries a mint but no `validatorRewards` (cached before v15) leaves the totals a floor
// (`complete` false) and never adds a recipient that was not listed.

export type ManifoldRow = { address: string; amount: number };

export type ManifoldReading = {
  /** Each distinct recipient and what it earned over the window's reads, largest first (ties by address). */
  rows: ManifoldRow[];
  /** Distinct recipients in the window's newest TimeTrigger read ("the last epoch"); null with none read. */
  active: number | null;
  /** The ordinal that read is. */
  activeOrdinal: number | null;
  /** Every mint read in the window listed its recipients. */
  complete: boolean;
};

export function manifoldReading(
  ticks: readonly { ordinal: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
): ManifoldReading {
  const seen = new Set<number>();
  const totals = new Map<string, number>();
  let complete = true;
  let newest: number | null = null;
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const mint = exact[t.ordinal]?.mint;
    if (!mint) continue;
    if (!mint.validatorRewards) {
      complete = false;
      continue;
    }
    for (const r of mint.validatorRewards) totals.set(r.address, (totals.get(r.address) ?? 0) + r.amount);
    if (newest == null || t.ordinal > newest) newest = t.ordinal;
  }
  const rows = [...totals].map(([address, amount]) => ({ address, amount }));
  rows.sort((a, b) => b.amount - a.amount || (a.address < b.address ? -1 : 1));
  const last = newest != null ? exact[newest]!.mint!.validatorRewards! : null;
  return { rows, active: last ? new Set(last.map((r) => r.address)).size : null, activeOrdinal: newest, complete };
}

/** What one address earned over the window (null when no listed read paid it: not the same as 0 earned). */
export function earnedBy(reading: Pick<ManifoldReading, "rows">, address: string): number | null {
  return reading.rows.find((r) => r.address === address)?.amount ?? null;
}

/** Reward address → the registered peer id whose derived wallet it is. */
export function peerByAddress(wallets: Readonly<Record<string, string>>): Map<string, string> {
  return new Map(Object.entries(wallets).map(([peer, address]) => [address, peer]));
}

/** The app's node row for a registry peer id, matched across every layer id the machine carries;
 *  null when the app's list holds none (the row is then not a commit). */
export function nodeRowOfPeer(nodes: readonly NodeRow[], peerId: string): NodeRow | null {
  return nodes.find((r) => r.id === peerId || r.ids?.includes(peerId)) ?? null;
}
