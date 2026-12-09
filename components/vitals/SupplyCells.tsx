"use client";

// THE SUPPLY VIEW'S BAND (2026-12-02): SUPPLY, INFLATION, MINTED and FEES. Since 2026-12-07 every flow
// cell is THE LAST 30 DAYS, the Issued and removed card's own reading (`supplyMonth`; user: "Vitals's
// minted and fees also based on the 30 days (use the live figures only for live animations)") — the
// live window drives the scene's beads alone. Minted and Fees say "30 days" in their aside; Supply says
// no time (user, same day: "doesn't need the timestamp shown as its pretty stable and rounded anyways").
// Rule 10: until the reading lands the cells say "reading…", never a 0; fees over hours the store did
// not fully read are a floor, said in the aside.
//
// WHERE IT GOES (user, 2026-12-04, option A in the companion over a per-snapshot tick chart: the scene
// already shows WHEN): Minted is split by who receives it, in the deck's order; Fees by who pays —
// the busiest networks by ticker in their own hues, the rest as one row, then the transfers'
// (`feesByLine`, the fee lines' own split); Supply draws the ledger's cut into Liquid, Staked and
// Locked as the other bands' share cards do — the ring beside the figure, a row per part (user, 2026-12-05).
// Transfers' fee row stands only when the window holds one (user, same day). The per-hour rates are the Input and output card's alone.
// EVERY CELL'S ROWS RUN HIGH TO LOW (user, 2026-12-07: "Sort the explorer and vitals from high to low"):
// the mint's recipients, the fees' payers (the folded rest and the transfers placed by their own
// amounts) and the ledger's cut — `byCount`, stable, so a tie keeps the deck's order.

import { useMemo } from "react";
import { BandCard, Donut, MicroBars, foldOther } from "@/components/vitals/bandParts";
import { StackedLead } from "@/components/vitals/viewCells";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { METAGRAPHS } from "@/src/engine/config";
import { UNLISTED_FEE_LINE } from "@/src/engine/domain/plantLayout";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { DISAGREE_WORDS, lockedHoldings, sharePercent, stockPlanes } from "@/src/data/supplyStocks";
import type { MintClass } from "@/src/data/supplyFacts";
import { INFLATION_BASIS, inflationFigure } from "@/src/data/supplyWindow";
import { monthFeeLines, monthInflation, monthIssued, monthIssuedBy, monthRemoved } from "@/src/data/supplyMonth";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag } from "@/src/util/format";

/** WHERE THE MINT GOES, in the deck's own order left to right (user, 2026-12-04, option A: "where it
 *  goes" over "when it happens" — the scene already shows when). */
const MINT_ROWS: readonly { cls: MintClass; label: string }[] = [
  { cls: "protocol", label: "Treasury" },
  { cls: "stardust", label: "Stardust" },
  { cls: "validators", label: "Validators" },
  { cls: "delegators", label: "Delegators" },
];
/** The fee cell's rows: the busiest networks, the rest folded into one, then the transfers'. */
const FEE_NET_ROWS = 3;
/** The stock cut's three parts, in the plant's order top to bottom. */
const PLANES = [
  { key: "liquid", label: "Liquid" },
  { key: "staked", label: "Staked" },
  { key: "locked", label: "Locked" },
] as const;

const READING = "reading…";
/** High to low, stable: a tie keeps the order it came in. */
const byCount = <T extends { count: number }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => b.count - a.count);
const state = (text: string) => <span className="flex items-center self-stretch text-label text-muted-foreground">{text}</span>;

export default function SupplyCells({ accent }: { accent: string }) {
  const supply = useSupplyStocks("SupplyCells");
  const stocks = supply?.stocks ?? null;
  const month = supply?.month ?? null;
  const issued = month ? monthIssued(month, stocks?.ledger) : null;
  const removed = month ? monthRemoved(month) : null;
  const span = month && month.measured < month.hours ? `30 days, ${month.measured} of ${month.hours} hours read` : "30 days";
  const lines = useMemo(() => (month ? monthFeeLines(month, PLANT_FEE_NETS) : new Map<string, number>()), [month]);
  // WHO PAYS: the networks busiest first (the unlisted ones as one), folded past three, then the
  // transfers' fees when the window holds one (user, 2026-12-05: hidden at zero).
  const feeRows = useMemo(() => {
    // A band row is short: a network by its ticker, the unlisted ones as one word.
    const row = (line: `fee.${string}`, label: string, hue?: string) => ({ key: line as string, label, count: lines.get(line) ?? 0, hue });
    const nets = [...PLANT_FEE_NETS.map((n) => row(`fee.${n}`, METAGRAPHS.find((m) => m.id === n)?.ticker ?? n, identityHudCss(n))), row(UNLISTED_FEE_LINE, "Unlisted", "var(--muted-foreground)")]
      .filter((r) => r.count > 0)
      .sort((x, y) => y.count - x.count);
    const transfers = row("fee.transfers", "Transfers");
    return byCount(transfers.count > 0 ? [...foldOther(nets, FEE_NET_ROWS), transfers] : foldOther(nets, FEE_NET_ROWS));
  }, [lines]);
  const mintRows = useMemo(() => {
    if (issued == null) return null;
    const by = monthIssuedBy(issued);
    return byCount(MINT_ROWS.map((m) => ({ key: m.cls, label: m.label, count: by[m.cls] })));
  }, [issued]);
  const cut = stocks ? stockPlanes(stocks, lockedHoldings(supply?.holders?.locked)) : null;
  // Each part's share of the ledger supply, high to low — once the cut is whole: Locked is the locked
  // set's balances the holder pass reads, and until it has the cell says "reading…" (rule 10).
  // The locked set beyond the excess (`lockedOver`) is a disagreement: no cut, the cell says so.
  const planes = cut && cut.locked != null && cut.lockedOver == null ? { liquid: cut.liquid, staked: cut.staked, locked: cut.locked } : null;
  const planeRows = planes && stocks ? byCount(PLANES.map((p) => ({ key: p.key, label: p.label, count: planes[p.key] / stocks.ledger }))) : null;

  // THE NET INFLATION (user, 2026-12-07: "Instead of Fees divided by Mint vitals, show inflation also …
  // otherwise, just a large number"): the Issued and removed card's own figure, over the last 30 days
  // (`monthInflation` — the mint at the span's epoch pace less its fees, a year, over the ledger supply).
  // NO TRENDLINE: the store keeps past fees but no past supply and no mint per bucket, so a past point
  // would divide old fees by today's supply — an approximation, which the user ruled out.
  const inflation = useMemo(() => monthInflation(supply?.month, stocks?.ledger), [supply?.month, stocks?.ledger]);


  return (
    <>
      {/* Supply, then Inflation, then Minted and Fees (user, 2026-12-07). */}
      <BandCard
        label="Supply"
        lead={
          <span className="flex items-center gap-2 flex-none">
            {planeRows && <span className="contents min-[700px]:max-[1100px]:hidden"><Donut accent={accent} counts={Object.fromEntries(planeRows.map((r) => [r.key, r.count]))} /></span>}
            <StackedLead figure={stocks ? compactDag(stocks.ledger) : null} unit="$DAG" empty={!stocks} />
          </span>
        }
      >
        {/* The ledger cut once, as the other bands' share cards say it: the ring beside the figure,
            a row per part (user, 2026-12-05: "a bar/donut chart to save horizontal space"). */}
        {planeRows ? <MicroBars accent={accent} labelW={48} rows={planeRows} fmt={sharePercent} /> : state(cut?.lockedOver != null ? DISAGREE_WORDS : READING)}
      </BandCard>
      {/* The large figure (user, same day: "Inflation 'approx' remove that text") with "a year" BESIDE it
          (user, same day: "to avoid confusion", then "not under but next to it"); under it
          what it rests on (user, same day: "mention underneath based on 30 day issuance"), both lines
          centred as one block (user, same day: "add 'based on' to the same centered block"). */}
      <BandCard
        label="Inflation"
        lead={inflation != null ? <StackedLead
          hero
          centred
          figure={<span className="inline-flex items-baseline gap-1.5">{inflationFigure(inflation)}<span className="font-sans text-body font-normal text-muted-foreground">a year</span></span>}
          note={INFLATION_BASIS}
        /> : undefined}
      >
        {inflation == null ? state(READING) : undefined}
      </BandCard>
      <BandCard
        label="Minted"
        aside={issued != null ? "30 days" : undefined}
        lead={<StackedLead figure={issued != null ? compactDag(issued) : null} unit="$DAG" empty={issued == null} />}
      >
        {mintRows ? <MicroBars accent={accent} labelW={64} rows={mintRows} fmt={compactDag} /> : state(READING)}
      </BandCard>
      <BandCard
        label="Fees"
        aside={removed != null ? span : undefined}
        lead={<StackedLead figure={removed != null ? compactDag(removed) : null} unit="$DAG" empty={removed == null} />}
      >
        {removed != null ? <MicroBars accent={accent} labelW={64} rows={feeRows} fmt={compactDag} /> : state(READING)}
      </BandCard>
    </>
  );
}
