// THE BRIDGE CARD'S STUDY (2026-12-15; `docs/superpowers/specs/2026-12-15-bridge-sources-design.md`): its
// BACKING and WHERE ITS $DAG CAME FROM, read from the dated file `scripts/bake-bridge-sources.ts` writes.
// Pure: the card's rows, nothing fetched.
//
// ROUNDING (user, 2026-12-15: "round the figures (not to give a false sense of detail)? They are
// approximations"). The five sources rest on an attribution rule (shared pro rata), and a second rule
// (first in, first out) moves rows by up to 3.5M — so a source is stated as a WHOLE-PERCENT SHARE, which
// both rules give alike (61 / 28 / 6 / 4 / 1), never as an amount. The Backing figures and the total are
// exact readings at the study's instant and keep the card's amount form.
import STUDY from "@/data/bridge-sources.json";

export type SourceKey = "traders" | "regular" | "team" | "mint" | "untraced";
export type BridgeStudy = {
  study: { ordinal: number; at: string; hops: number; prune: number; cap: number };
  held: number;
  chains: { name: string; block: number; issued: number }[];
  sources: Record<SourceKey, number>;
};

export const BRIDGE_STUDY: BridgeStudy = STUDY;

const LABELS: Record<SourceKey, string> = {
  traders: "Cross-chain traders",
  regular: "Regular holders",
  team: "Team",
  mint: "One-time mint",
  untraced: "Not traced",
};

/** Whole percentages of `amounts` that add to 100: each floored, the points left given to the largest
 *  remainders (ties to the earlier row). */
export function wholeShares(amounts: readonly number[]): number[] {
  const total = amounts.reduce((t, v) => t + v, 0);
  if (!(total > 0)) return amounts.map(() => 0);
  const exact = amounts.map((v) => (v / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((t, v) => t + v, 0);
  const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    out[i]! += 1;
  }
  return out;
}

/** The five rows, largest first and Not traced last (it is the remainder, not a source), each with its
 *  whole-percent share and its amount (for the bar only). */
export function sourceRows(s: BridgeStudy): { key: SourceKey; label: string; amount: number; percent: number }[] {
  const keys: SourceKey[] = (Object.keys(LABELS) as SourceKey[]).filter((k) => k !== "untraced").sort((a, b) => s.sources[b] - s.sources[a]);
  keys.push("untraced");
  const pct = wholeShares(keys.map((k) => s.sources[k]));
  return keys.map((key, i) => ({ key, label: LABELS[key], amount: s.sources[key], percent: pct[i]! }));
}

/** A share's words: "61%", or "<1%" for a real amount that rounds to none. */
export const sourceShareWords = (percent: number, amount: number): string => (percent === 0 && amount > 0 ? "<1%" : `${percent}%`);

/** The backing: native $DAG held, wrapped $DAG issued (each chain, largest first), and the difference. */
export function backing(s: BridgeStudy): { held: number; issued: number; beyond: number; chains: { name: string; issued: number }[] } {
  const chains = s.chains.map((c) => ({ name: c.name, issued: c.issued })).sort((a, b) => b.issued - a.issued);
  const issued = chains.reduce((t, c) => t + c.issued, 0);
  return { held: s.held, issued, beyond: s.held - issued, chains };
}
