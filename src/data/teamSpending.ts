// WHAT LEFT THE TEAM (2026-12-02, the Supply view's team cards): the team wallets' SENT transfers
// from the block explorer (`/api/supply/sent/[address]`), classified by where they went and summed
// over the last 30 days. Pure: plain rows in, plain figures out; the reads are `components/useTeamSent.ts`.
//
// Rule 10: the explorer pages newest first, so a sum is only the whole 30 days once a page reached
// back past the window (or the wallet's list ran out). Until then it is a FLOOR (`complete: false`,
// the card says "at least"). A destination the partition does not know is Community's, a transfer to
// another team wallet stays inside the team and is never "spending".
import type { HolderGroup } from "./supplyFacts";

/** The window "Is spending" reads. */
export const SPENDING_DAYS = 30;
export const SPENDING_MS = SPENDING_DAYS * 86_400_000;

/** One sent transfer as the route answers it: `at` in ms epoch, `amount` in $DAG. */
export type SentRaw = { hash: string; at: number; amount: number; to: string };

/** A sent transfer with its destination placed. */
export type SentRow = {
  hash?: string;
  at: number;
  amount: number;
  to: string;
  toGroup: HolderGroup | null;
  toLabel: string | null;
  insideTeam: boolean;
};

/** Where an address sits, as the partition knows it: its group and its name (null: no name). */
export type Placement = { group: HolderGroup; label: string | null } | null;

/** The route's rows with each destination placed; an address nobody places is Community's, unnamed. */
export function classifySent(rows: readonly SentRaw[], placeOf: (address: string) => Placement): SentRow[] {
  return rows.map((r) => {
    const p = placeOf(r.to);
    const toGroup: HolderGroup = p?.group ?? "community";
    return { hash: r.hash, at: r.at, amount: r.amount, to: r.to, toGroup, toLabel: p?.label ?? null, insideTeam: toGroup === "team" };
  });
}

export type Spending = { total: number; byGroup: Partial<Record<HolderGroup, number>>; complete: boolean };

/** What one list of sent rows (newest first) sent OUTSIDE the team since `sinceMs`, by destination
 *  group. `exhausted`: the explorer has no older page. `complete` is true only when the rows reach
 *  back past `sinceMs` or the list ended — otherwise the sums are a floor. */
export function spendingBy(rows: readonly SentRow[], sinceMs: number, exhausted: boolean): Spending {
  const byGroup: Partial<Record<HolderGroup, number>> = {};
  let total = 0, passed = false;
  for (const r of rows) {
    if (r.at < sinceMs) { passed = true; continue; }
    if (r.insideTeam) continue;
    const g = r.toGroup ?? "community";
    byGroup[g] = (byGroup[g] ?? 0) + r.amount;
    total += r.amount;
  }
  return { total, byGroup, complete: exhausted || passed };
}

/** The rows whose hash is not in `seen` yet (added as they pass); a row without a hash is kept. */
function dedupe<T extends { hash?: string }>(rows: readonly T[], seen: Set<string>): T[] {
  return rows.filter((r) => {
    if (r.hash == null) return true;
    if (seen.has(r.hash)) return false;
    seen.add(r.hash);
    return true;
  });
}

/** Several wallets' spending in one: the sums add, and the whole is complete only when EVERY wallet's
 *  list is (one wallet not yet read back far enough leaves the total a floor). */
export function spendingOf(wallets: readonly { rows: readonly SentRow[]; exhausted: boolean }[], sinceMs: number): Spending {
  const out: Spending = { total: 0, byGroup: {}, complete: true };
  // A transfer is counted once however many pages (or wallets' lists) hold it: rows are de-duplicated
  // by hash, so "never double counted" does not lean on the upstream cursor being exclusive.
  const seen = new Set<string>();
  for (const w of wallets) {
    const s = spendingBy(dedupe(w.rows, seen), sinceMs, w.exhausted);
    out.total += s.total;
    out.complete &&= s.complete;
    for (const [g, v] of Object.entries(s.byGroup) as [HolderGroup, number][]) out.byGroup[g] = (out.byGroup[g] ?? 0) + v;
  }
  return out;
}

/** Several wallets' sent rows as ONE list, newest first, that never has a hole: wallets are paged
 *  independently, so a wallet read further back than another would show its older rows between
 *  nothing. The list stops at the HORIZON — the newest `at` any wallet still holding older pages has
 *  read back to — and says which wallets bound it (`behind`: their indices, the ones to page next).
 *  A wallet not asked yet (no rows, not exhausted) bounds it at the very top. */
export function mergeSent<T extends { at: number; hash?: string }>(wallets: readonly { rows: readonly T[]; exhausted: boolean }[]): { rows: T[]; behind: number[]; complete: boolean } {
  let horizon = -Infinity;
  const behind: number[] = [];
  wallets.forEach((w, i) => {
    if (w.exhausted) return;
    const oldest = w.rows.length ? w.rows[w.rows.length - 1]!.at : Infinity;
    if (oldest > horizon) { horizon = oldest; behind.length = 0; }
    if (oldest === horizon) behind.push(i);
  });
  const seen = new Set<string>();
  const rows = dedupe(wallets.flatMap((w) => w.rows.filter((r) => r.at >= horizon)), seen).sort((a, b) => b.at - a.at);
  return { rows, behind, complete: behind.length === 0 };
}
