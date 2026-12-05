import type { BracketId } from "@/src/engine/domain/plantLayout";
import { compactDag } from "@/src/util/format";
import { bracketHoldings } from "./holderCards";
import type { HolderPartition } from "./holderGroups";
import { fact } from "./noteFacts";
import type { Fact, NoteLead } from "./noteTypes";
import { plantName } from "./plantNames";
import { sharePercent, stockPlanes, tankReadings, type SupplyStocks } from "./supplyStocks";
import { burnShare, burnSharePercent, burnedOf, foldWindow } from "./supplyWindow";
import type { SnapshotExact } from "./types";

// THE SUPPLY VIEW'S NOTE FACTS (2026-12-05) — what the Supply view's Gate AI note is shown: how much
// $DAG there is, how the ledger is cut, who holds it, and what the live window minted and took in
// fees. Its two sources are the view's own: the stocks and holder groups (`/api/live/supply`'s
// answer) and the newest global snapshots' exact reads (the Data blocks note's window,
// `app/api/notes/dataWindow.ts`), folded by the functions the band and the cards use (`foldWindow`,
// `tankReadings`, `bracketHoldings`), so the note states the figures the screen states, in the
// screen's own notation (`compactDag`, `sharePercent`, `burnSharePercent`).
//
// HONESTY (rule 10):
//   · no stocks reading, or no exact read landed: null — no note rather than half of one;
//   · a group whose share is a floor or a ceiling (a wallet or a stake not read) is NOT stated: the
//     note says only the shares that are whole readings; a group holding nothing is not listed;
//   · a window with a failed read states how many global snapshots were read, as the data note does,
//     and only then; its totals are over the reads that landed;
//   · the share of the mint paid in fees is stated only where something was minted;
//   · nothing earlier is held, so the note states readings, never a rise or a fall (`lead: now`).
//
// Pure: no store values, react or I/O (the colocated test is the specification — rule 4).

/** The holder groups a note may state, in the plant's order left to right. */
export const NOTE_GROUPS: readonly BracketId[] = ["team", "exchanges", "bridge", "community", "metagraphs"];
/** How many fee-paying networks the note is shown, busiest first. */
export const NOTE_FEE_NETS = 2;

const DATUM = 1e8;

export interface SupplyNoteInput {
  stocks: SupplyStocks | null;
  holders: HolderPartition | null;
  /** The window's ticks, any order: each one's exact read, or null where it did not land. */
  ticks: readonly { ordinal: number; exact: SnapshotExact | null }[];
  /** catalog id → display name. */
  names: Record<string, string>;
  /** The catalog id a fee payer's address belongs to, or null for an unlisted network's. */
  keyOf: (metaId: string) => string | null;
  /** The window's END: the newest global snapshot's time (epoch ms), or null when unknown. */
  endMs?: number | null;
}

/** A share of the supply as the screen writes it ("17.0%"), held to the gate as a share. */
const shareFact = (label: string, share: number, text = sharePercent(share)): Fact => ({ ...fact(label, share, "share"), text });
const dag = (label: string, amount: number): Fact => fact(label, amount, "amount", compactDag);

export function supplyNoteFacts(input: SupplyNoteInput): { facts: Fact[]; names: string[]; lead: NoteLead } | null {
  const { stocks } = input;
  if (!stocks || !(stocks.ledger > 0)) return null;
  const exact: Record<number, SnapshotExact> = {};
  for (const t of input.ticks) if (t.exact) exact[t.ordinal] = t.exact;
  const w = foldWindow(input.ticks.map((t) => ({ ordinal: t.ordinal, ts: 0 })), exact);
  if (!w.read) return null;

  const facts: Fact[] = [];
  if (input.endMs != null && Number.isFinite(input.endMs)) facts.push(fact("Window end, the newest global snapshot", input.endMs, "time"));
  if (!w.complete) {
    facts.push(fact("Global snapshots read", w.read, "count"));
    facts.push(fact("Global snapshots in the window", w.ticks, "count"));
  }
  // THE WINDOW: what was minted, what was paid in fees, and the fees against the mint.
  const fees = burnedOf(w);
  facts.push(dag("$DAG minted in the window", w.minted));
  facts.push(dag("$DAG paid in fees in the window", fees));
  const share = burnShare(w);
  const shareText = burnSharePercent(w);
  if (share != null && shareText != null) facts.push(shareFact("Fees as a share of the mint, in the window", share, shareText));
  // WHO PAID: the busiest listed networks' snapshot fees (an unlisted network has no name to state).
  const byNet = new Map<string, number>();
  for (const e of Object.values(exact)) {
    for (const [id, m] of Object.entries(e.perMeta ?? {})) {
      const key = input.keyOf(id);
      if (key != null && input.names[key] && m.fee > 0) byNet.set(key, (byNet.get(key) ?? 0) + m.fee / DATUM);
    }
  }
  const payers = [...byNet].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, NOTE_FEE_NETS);
  for (const [id, amount] of payers) facts.push(dag(`${input.names[id]} $DAG paid in fees in the window`, amount));

  // THE STOCK: the ledger supply and its cut.
  facts.push(dag("The supply, in $DAG", stocks.ledger));
  const planes = stockPlanes(stocks);
  facts.push(shareFact("Liquid share of the supply", planes.liquid / stocks.ledger));
  facts.push(shareFact("Staked share of the supply", planes.staked / stocks.ledger));
  facts.push(shareFact("Locked share of the supply", planes.locked / stocks.ledger));
  // WHO HOLDS IT: each group's whole share, liquid and staked together; a bounded one is left out.
  const groups: string[] = [];
  if (input.holders) {
    const readings = tankReadings(stocks, input.holders);
    for (const g of NOTE_GROUPS) {
      const h = bracketHoldings(g, readings);
      if (!h || h.owns.floor || h.owns.ceiling || !(h.share > 0)) continue; // an empty group is no news
      const name = plantName(g);
      groups.push(name);
      facts.push(shareFact(`${name} share of the supply`, h.share));
    }
  }
  return { facts, names: [...Object.values(input.names), ...groups], lead: { kind: "now" } };
}
