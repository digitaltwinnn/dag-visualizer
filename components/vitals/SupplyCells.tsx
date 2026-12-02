"use client";

// THE SUPPLY VIEW'S BAND (2026-12-02): MINTED, BURNED, FEES ÷ MINT and SUPPLY, the totalizer over the
// same live window the Inflow and outflow card reads (`useSupplyWindow`) and in the same words
// (`burnSharePercent`, `compactDag`). Every window cell's aside names the window's start once, in the
// reader's clock with its zone, so the band states one window. Rule 10: before the first exact read
// the window cells say "reading…" (never a 0); while some reads have not landed a total is a floor
// and says "at least"; a share over no mint is no reading. The Supply cell is the stocks' own
// reading and is the one stock among the flows: the window's net beside it is COUNTED (minted −
// burned), never a difference of two stock readings.

import { BandCard, RatioBar } from "@/components/vitals/bandParts";
import { StackedLead } from "@/components/vitals/viewCells";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { burnShare, burnSharePercent, burnedOf, ratePerHour } from "@/src/data/supplyWindow";
import { compactDag } from "@/src/util/format";
import { stampParts } from "@/src/util/localTime";

const READING = "reading…";

export default function SupplyCells({ accent }: { accent: string }) {
  const { ticks, exact, w } = useSupplyWindow("SupplyCells");
  const stocks = useSupplyStocks("SupplyCells");
  const state = (text: string) => <span className="flex items-center self-stretch text-label text-muted-foreground">{text}</span>;

  const landed = w.read > 0 && w.since != null;
  const floor = landed && !w.complete ? "at least" : undefined;
  const since = landed ? (() => { const { time, zone } = stampParts(w.since!); return `since ${time} ${zone}`; })() : undefined;
  const rates = landed ? ratePerHour(ticks, exact) : null;
  const rate = (v: number | undefined) => (v != null ? `${floor ? "at least " : ""}${compactDag(v)} $DAG per hour` : state("One read, no span yet"));

  const share = landed ? burnShare(w) : null;
  const sharePct = landed ? burnSharePercent(w) : null;

  const at = stocks ? stampParts(stocks.at) : null;

  return (
    <>
      <BandCard
        label="Minted"
        aside={since}
        lead={<StackedLead figure={compactDag(w.minted)} prefix={floor} unit="$DAG" empty={!landed} />}
      >
        {landed ? <span className="text-label text-muted-foreground whitespace-nowrap">{rate(rates?.minted)}</span> : state(READING)}
      </BandCard>
      <BandCard
        label="Burned"
        aside={since}
        lead={<StackedLead figure={compactDag(burnedOf(w))} prefix={floor} unit="$DAG" empty={!landed} />}
      >
        {landed ? <span className="text-label text-muted-foreground whitespace-nowrap">{rate(rates?.burned)}</span> : state(READING)}
      </BandCard>
      <BandCard
        label="Fees ÷ mint"
        lead={sharePct != null ? <StackedLead figure={sharePct} prefix={floor} unit="of the mint" /> : undefined}
      >
        {sharePct != null ? <RatioBar share={share} accent={accent} markLabel="100% = break-even" /> : state(landed ? "Nothing minted yet" : READING)}
      </BandCard>
      <BandCard
        label="Supply"
        aside={at ? `${at.time} ${at.zone}` : undefined}
        lead={<StackedLead figure={stocks ? compactDag(stocks.ledger) : null} unit="$DAG" empty={!stocks} />}
      >
        {landed ? (
          <span className="text-label text-muted-foreground">
            minted − burned {since}:{" "}
            <span className="font-mono tabular-nums text-foreground">{floor ? "at least " : ""}{w.net < 0 ? "−" : ""}{compactDag(Math.abs(w.net))} $DAG</span>
          </span>
        ) : (
          state(READING)
        )}
      </BandCard>
    </>
  );
}
