import type { PlantId } from "@/src/engine/domain/plantLayout";
import { compactDag } from "@/src/util/format";
import type { HolderPartition } from "./holderGroups";
import { PLANT_FEE_NETS } from "./ladderLevels";
import { fact } from "./noteFacts";
import type { Fact, NoteLead } from "./noteTypes";
import { plantName } from "./plantNames";
import { MINT_CLASSES, type MintClass } from "./supplyFacts";
import { monthFeeLines, monthInflation, monthIssued, monthIssuedBy, monthRemoved, type MonthRead } from "./supplyMonth";
import { supplyHolderRows } from "./supplyRows";
import { lockedHoldings, sharePercent, stockPlanes, tankReadings, type SupplyStocks } from "./supplyStocks";
import { inflationFigure } from "./supplyWindow";

// THE SUPPLY VIEW'S NOTE FACTS (2026-12-05; on the LAST 30 DAYS since 2026-12-08 — user decision: the
// note states the 30-day figures the Issued and removed card and the vitals state, and names holders the
// way the explorer does) — what the Supply view's Gate AI note is shown: what the last 30 days issued
// and removed, the net inflation they make, how much $DAG there is, how the ledger is cut and who holds
// it. Its one source is the view's own `/api/live/supply` answer (the stocks, the holder groups and the
// 30-day reading), folded by the functions the card, the band and the explorer use (`supplyMonth`'s,
// `tankReadings`, `supplyHolderRows`), so the note states the figures the screen states, in the screen's
// own notation (`compactDag`, `sharePercent`, `inflationFigure`).
//
// HONESTY (rule 10):
//   · no stocks reading, no 30-day reading or no ledger to issue against: null — no note rather than
//     half of one;
//   · fees over hours the store did not fully read are a floor: their labels say ", at least" and the
//     note is shown how many hours were read, and only then (the card's "Hours read");
//   · a holder whose share is a floor or a ceiling (a wallet or a stake not read) is NOT stated: the
//     note says only the shares that are whole readings; a holder with nothing is not listed. Holders
//     are the explorer's rows — Team's containers each its own, no Team grouping (user, 2026-12-07);
//   · nothing earlier is held, so the note states readings, never a rise or a fall (`lead: now`).
//
// Pure: no store values, react or I/O (the colocated test is the specification — rule 4).

/** Who each class of the mint goes to, in the card's words (its Issued tab's "To" column). */
export const MINT_TO: Readonly<Record<MintClass, string>> = {
  protocol: "the Treasury",
  stardust: "Stardust",
  validators: "validators",
  delegators: "delegators",
};

export interface SupplyNoteInput {
  stocks: SupplyStocks | null;
  holders: HolderPartition | null;
  /** The last 30 days (`/api/live/supply`'s `month`), or null when none has landed. */
  month: MonthRead | null;
  /** catalog id → display name. */
  names: Record<string, string>;
}

/** A share as the screen writes it ("17.0%"), held to the gate as a share. */
const shareFact = (label: string, share: number, text = sharePercent(share)): Fact => ({ ...fact(label, share, "share"), text });
const dag = (label: string, amount: number): Fact => fact(label, amount, "amount", compactDag);

export function supplyNoteFacts(input: SupplyNoteInput): { facts: Fact[]; names: string[]; lead: NoteLead } | null {
  const { stocks, month: m } = input;
  if (!stocks || !(stocks.ledger > 0) || !m) return null;
  const issued = monthIssued(m, stocks);
  if (issued == null) return null;
  const netName = (id: string) => input.names[id] ?? id;

  const facts: Fact[] = [];
  // THE LAST 30 DAYS: issued and its split, removed by fee line, the net inflation.
  // Fees over hours not all read are a floor, and their labels say so.
  const floor = m.measured < m.hours;
  const atLeast = floor ? ", at least" : "";
  if (floor) {
    facts.push(fact("Hours whose fees were read", m.measured, "count"));
    facts.push(fact("Hours in the span", m.hours, "count"));
  }
  facts.push(dag("$DAG issued in the last 30 days", issued));
  const by = monthIssuedBy(issued);
  for (const c of MINT_CLASSES) facts.push(dag(`$DAG issued to ${MINT_TO[c]} in the last 30 days`, by[c]));
  facts.push(dag(`$DAG removed in fees in the last 30 days${atLeast}`, monthRemoved(m)));
  const lines = [...monthFeeLines(m, PLANT_FEE_NETS)].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [id, amount] of lines) facts.push(dag(`${plantName(id as PlantId, netName)} in the last 30 days, in $DAG${atLeast}`, amount));
  const inflation = monthInflation(m, stocks.ledger);
  if (inflation != null) facts.push(shareFact("Net inflation a year, from the last 30 days", inflation, inflationFigure(inflation)));

  // THE STOCK: the ledger supply and its cut.
  facts.push(dag("The supply, in $DAG", stocks.ledger));
  // The cut is stated whole or not at all: Locked is the locked set's balances the holder pass read.
  const planes = stockPlanes(stocks, lockedHoldings(input.holders?.locked));
  if (planes.locked != null) {
    facts.push(shareFact("Liquid share of the supply", planes.liquid / stocks.ledger));
    facts.push(shareFact("Staked share of the supply", planes.staked / stocks.ledger));
    facts.push(shareFact("Locked share of the supply", planes.locked / stocks.ledger));
  }

  // WHO HOLDS IT: the explorer's rows, high to low, each liquid and staked together; a bounded one is left out.
  const holders: string[] = [];
  if (input.holders) {
    for (const row of supplyHolderRows(PLANT_FEE_NETS, tankReadings(stocks, input.holders))) {
      if (row.share == null || row.floor || row.ceiling || !(row.share > 0)) continue; // an empty holder is no news
      if (row.id === "locked") continue; // a holder's row since 2026-12-11, but the cut above already states it once
      const name = plantName(row.id, netName);
      holders.push(name);
      facts.push(shareFact(`${name} share of the supply`, row.share));
    }
  }
  return { facts, names: [...Object.values(input.names), ...holders], lead: { kind: "now" } };
}
