"use client";

// THE SUPPLY VIEW'S BAND (2026-12-02): MINTED, FEES, INFLATION (over FEES ÷ MINT, 2026-12-07) and SUPPLY, the totalizer over the
// same live window the Input and output card reads (`useSupplyWindow`) and in the same words
// (`burnSharePercent`, `compactDag`). Every window cell's aside names the window's start once, in the
// reader's clock with its zone, so the band states one window. Rule 10: before the first exact read
// the window cells say "reading…" (never a 0) until the window's reads have settled, then state it
// whole (`settledWindow`); a read that failed is the note's to say; a share over no mint is no reading. The Supply cell is the stocks' own
// reading and is the one stock among the flows, dated by the ledger's own read (`ledgerAt`): the
// window's net is the Input and output card's (it left the band with the donut, 2026-12-05).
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
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { METAGRAPHS } from "@/src/engine/config";
import { UNLISTED_FEE_LINE } from "@/src/engine/domain/plantLayout";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { feesByLine } from "@/src/data/supplyEvents";
import { sharePercent, stockPlanes } from "@/src/data/supplyStocks";
import type { MintClass } from "@/src/data/supplyFacts";
import { INFLATION_BASIS, burnedOf, inflationFigure, netInflation, secondsPerEpoch, windowNote } from "@/src/data/supplyWindow";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag } from "@/src/util/format";
import { stampParts } from "@/src/util/localTime";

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
  const { ticks, exact, w, rates } = useSupplyWindow("SupplyCells");
  const supply = useSupplyStocks("SupplyCells");
  const stocks = supply?.stocks ?? null;
  const spe = secondsPerEpoch(supply?.pace);

  const landed = w.read > 0 && w.since != null;
  const since = landed ? (() => { const { time, zone } = stampParts(w.since!); return `since ${time} ${zone}`; })() : undefined;
  const lines = useMemo(() => feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }), [ticks, exact]);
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
  const mintRows = byCount(MINT_ROWS.map((m) => ({ key: m.cls, label: m.label, count: w.mintedByClass[m.cls] })));
  const planes = stocks ? stockPlanes(stocks) : null;
  // Each part's share of the ledger supply, high to low.
  const planeRows = planes && stocks ? byCount(PLANES.map((p) => ({ key: p.key, label: p.label, count: planes[p.key] / stocks.ledger }))) : null;

  // THE NET INFLATION (user, 2026-12-07: "Instead of Fees divided by Mint vitals, show inflation also …
  // otherwise, just a large number"): the Issued and removed card's own figure (`netInflation` — the mint
  // at the measured 30-day epoch pace less the window's measured fee rate a year, over the ledger
  // supply), as a large number.
  // NO TRENDLINE: the store keeps past fees but no past supply and no mint per bucket, so a past point
  // would divide old fees by today's supply — an approximation, which the user ruled out.
  const inflation = useMemo(() => netInflation(rates?.burned, stocks?.ledger, spe), [rates?.burned, stocks?.ledger, spe]);

  // A read that failed: how many snapshots the figures are over, said beside the derived ones.
  const note = windowNote(w);
  // The Supply cell's figure is the LEDGER supply, read at most every 10 minutes (and held for longer
  // while L0's path is shut): its time is the ledger's own read, never the fresher flow pass's.
  const at = stocks ? stampParts(stocks.ledgerAt) : null;

  return (
    <>
      {/* Supply, then Inflation, then Minted and Fees (user, 2026-12-07). */}
      <BandCard
        label="Supply"
        aside={at ? `${at.time} ${at.zone}` : undefined}
        lead={
          <span className="flex items-center gap-2 flex-none">
            {planeRows && <span className="contents min-[700px]:max-[1100px]:hidden"><Donut accent={accent} counts={Object.fromEntries(planeRows.map((r) => [r.key, r.count]))} /></span>}
            <StackedLead figure={stocks ? compactDag(stocks.ledger) : null} unit="$DAG" empty={!stocks} />
          </span>
        }
      >
        {/* The ledger cut once, as the other bands' share cards say it: the ring beside the figure,
            a row per part (user, 2026-12-05: "a bar/donut chart to save horizontal space"). */}
        {planeRows ? <MicroBars accent={accent} labelW={48} rows={planeRows} fmt={sharePercent} /> : state(READING)}
      </BandCard>
      {/* Just "Approx." over the large figure (user, same day: "less text, just a 'Approx' with a large
          2%"); under it what it rests on (user, same day: "mention underneath based on 30 day issuance"), or
          the window's note when a read failed, as a derived figure must. */}
      <BandCard
        label="Inflation"
        lead={inflation != null ? <StackedLead hero prefix="Approx." figure={inflationFigure(inflation)} note={note ?? INFLATION_BASIS} /> : undefined}
      >
        {inflation == null ? state(READING) : undefined}
      </BandCard>
      <BandCard
        label="Minted"
        aside={since}
        lead={<StackedLead figure={compactDag(w.minted)} unit="$DAG" empty={!landed} />}
      >
        {landed ? <MicroBars accent={accent} labelW={64} rows={mintRows} fmt={compactDag} /> : state(READING)}
      </BandCard>
      <BandCard
        label="Fees"
        aside={since}
        lead={<StackedLead figure={compactDag(burnedOf(w))} unit="$DAG" empty={!landed} />}
      >
        {landed ? <MicroBars accent={accent} labelW={64} rows={feeRows} fmt={compactDag} /> : state(READING)}
      </BandCard>
    </>
  );
}
