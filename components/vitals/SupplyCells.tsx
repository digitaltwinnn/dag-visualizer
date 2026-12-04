"use client";

// THE SUPPLY VIEW'S BAND (2026-12-02): MINTED, BURNED, FEES ÷ MINT and SUPPLY, the totalizer over the
// same live window the Input and output card reads (`useSupplyWindow`) and in the same words
// (`burnSharePercent`, `compactDag`). Every window cell's aside names the window's start once, in the
// reader's clock with its zone, so the band states one window. Rule 10: before the first exact read
// the window cells say "reading…" (never a 0) until the window's reads have settled, then state it
// whole (`settledWindow`); a read that failed is the note's to say; a share over no mint is no reading. The Supply cell is the stocks' own
// reading and is the one stock among the flows, dated by the ledger's own read (`ledgerAt`): the
// window's net beside it is COUNTED (minted − burned), never a difference of two stock readings.
//
// WHERE IT GOES (user, 2026-12-04, option A in the companion over a per-snapshot tick chart: the scene
// already shows WHEN): Minted is split by who receives it, in the deck's order; Fees by who pays —
// the busiest networks by ticker in their own hues, the rest as one row, then the transfers'
// (`feesByLine`, the fee lines' own split); Supply draws the ledger's cut into Liquid, Staked and
// Locked as one bar. The per-hour rates are the Input and output card's alone.

import { useMemo } from "react";
import { BandCard, MicroBars, RatioBar, foldOther } from "@/components/vitals/bandParts";
import { StackedLead } from "@/components/vitals/viewCells";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { METAGRAPHS } from "@/src/engine/config";
import { UNLISTED_FEE_LINE } from "@/src/engine/domain/plantLayout";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { feesByLine } from "@/src/data/supplyEvents";
import type { MintClass } from "@/src/data/supplyFacts";
import { sharePercent, stockPlanes } from "@/src/data/supplyStocks";
import { burnShare, burnSharePercent, burnedOf, windowNote } from "@/src/data/supplyWindow";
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
/** The stock cut's three parts, in the plant's order top to bottom, each in its tank's tone. */
const PLANES = [
  { key: "liquid", label: "Liquid", cls: "bg-primary" },
  { key: "staked", label: "Staked", cls: "bg-foreground/80" },
  { key: "locked", label: "Locked", cls: "bg-muted-foreground/60" },
] as const;

const READING = "reading…";
const state = (text: string) => <span className="flex items-center self-stretch text-label text-muted-foreground">{text}</span>;

export default function SupplyCells({ accent }: { accent: string }) {
  const { ticks, exact, w } = useSupplyWindow("SupplyCells");
  const stocks = useSupplyStocks("SupplyCells")?.stocks ?? null;

  const landed = w.read > 0 && w.since != null;
  const since = landed ? (() => { const { time, zone } = stampParts(w.since!); return `since ${time} ${zone}`; })() : undefined;
  const lines = useMemo(() => feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }), [ticks, exact]);
  // WHO PAYS: the networks busiest first (the unlisted ones as one), folded past three, then the
  // transfers' fees, which always stand.
  const feeRows = useMemo(() => {
    // A band row is short: a network by its ticker, the unlisted ones as one word.
    const row = (line: `fee.${string}`, label: string, hue?: string) => ({ key: line as string, label, count: lines.get(line) ?? 0, hue });
    const nets = [...PLANT_FEE_NETS.map((n) => row(`fee.${n}`, METAGRAPHS.find((m) => m.id === n)?.ticker ?? n, identityHudCss(n))), row(UNLISTED_FEE_LINE, "Unlisted", "var(--muted-foreground)")]
      .filter((r) => r.count > 0)
      .sort((x, y) => y.count - x.count);
    return [...foldOther(nets, FEE_NET_ROWS), row("fee.transfers", "Transfers")];
  }, [lines]);
  const mintRows = MINT_ROWS.map((m) => ({ key: m.cls, label: m.label, count: w.mintedByClass[m.cls] }));
  const planes = stocks ? stockPlanes(stocks) : null;

  const share = landed ? burnShare(w) : null;
  const sharePct = landed ? burnSharePercent(w) : null;

  // A read that failed: how many snapshots the figures are over, said beside the derived ones.
  const note = windowNote(w);
  // The Supply cell's figure is the LEDGER supply, read at most every 10 minutes (and held for longer
  // while L0's path is shut): its time is the ledger's own read, never the fresher flow pass's.
  const at = stocks ? stampParts(stocks.ledgerAt) : null;

  return (
    <>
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
      <BandCard
        label="Fees ÷ mint"
        lead={sharePct != null ? <StackedLead figure={sharePct} unit="of the mint" /> : undefined}
      >
        {sharePct != null ? <span className="flex flex-col justify-center gap-1 flex-1 min-w-0">
            <RatioBar share={share} accent={accent} markLabel="100% = break-even" />
            {note && <span className="text-label text-muted-foreground leading-none whitespace-nowrap">{note}</span>}
          </span> : state(landed ? "Nothing minted yet" : READING)}
      </BandCard>
      <BandCard
        label="Supply"
        aside={at ? `${at.time} ${at.zone}` : undefined}
        lead={<StackedLead figure={stocks ? compactDag(stocks.ledger) : null} unit="$DAG" empty={!stocks} />}
      >
        <span className="flex flex-col justify-center gap-1.5 flex-1 min-w-0">
          {planes && stocks && (
            <>
              {/* The ledger cut once: one bar, each part its share of the ledger supply. */}
              <span className="flex h-[5px] gap-px overflow-hidden rounded-full">
                {PLANES.map((p) => <span key={p.key} className={p.cls} style={{ width: `${(planes[p.key] / stocks.ledger) * 100}%` }} />)}
              </span>
              <span className="flex gap-3 text-label leading-none text-muted-foreground whitespace-nowrap">
                {PLANES.map((p) => (
                  <span key={p.key}>{p.label} <span className="font-mono tabular-nums text-foreground">{sharePercent(planes[p.key] / stocks.ledger)}</span></span>
                ))}
              </span>
            </>
          )}
          {landed ? (
            <span className="text-label leading-none text-muted-foreground whitespace-nowrap">
              minted − fees{" "}
              <span className="font-mono tabular-nums text-foreground">{w.net < 0 ? "−" : ""}{compactDag(Math.abs(w.net))} $DAG</span>
              {note && <span> ({note})</span>}
            </span>
          ) : (
            <span className="text-label leading-none text-muted-foreground">{READING}</span>
          )}
        </span>
      </BandCard>
    </>
  );
}
