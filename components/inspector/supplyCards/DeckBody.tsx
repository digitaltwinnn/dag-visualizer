"use client";

import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { Empty, Fact, FactGroup, Lead } from "@/components/inspector/parts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CABINET_COUNT_TAB, CABINET_LIST, CABINET_TRIGGER, CARD_TAB_PANEL } from "@/components/cabinetTabs";
import CountTabLabel from "@/components/CountTabLabel";
import { NodeStars } from "@/components/state/StateAtoms";
import { cn } from "@/lib/utils";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantRowName } from "@/src/data/plantNames";
import { MINT_CLASSES, MINT_CLASS_NAME } from "@/src/data/supplyFacts";
import { monthEpochs, monthFeeLines, monthInflation, monthIssued, monthIssuedBy, monthRemoved, type MonthRead } from "@/src/data/supplyMonth";
import { inflationFigure, paceDays, secondsPerEpoch } from "@/src/data/supplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { tailOf, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag, dagAmount } from "@/src/util/format";

// THE ISSUED AND REMOVED CARD (2026-12-02; ONE card, user 2026-12-04; design 2B, user 2026-12-07; the
// LAST 30 DAYS, user, same day: "if we know exact across 30 days, use that instead of saying 'since…' x
// epochs. Skip the entire short-term numbers and present information based on the 30 measurement").
// Every figure is the route's 30-day reading (`src/data/supplyMonth.ts`): under the head (the net
// inflation, "Based on last 30-day issuance"), "Last 30 days" with its epochs as the chip, then THREE VALUE
// TABS, the cards' counted tabs (`CABINET_COUNT_TAB`) with the AMOUNT where a count would be: Issued (the
// epochs' mint by the protocol's split), Removed (the store's fees by network, the fee lines' own listed
// / unlisted split, and the transfers), Increase (issued less removed — the supply's increase, the word
// the inflation is about; "Net" until the user's 2026-12-10 "'Net' could be named 'Increase'?" — the
// comparison and the inflation). The live window's
// figures drive the scene's beads alone. No "Issued a year" row: the head states the inflation (user,
// 2026-12-07). No records door (user, 2026-12-07: "Remove 'snapshot record'
// from inflation card").
//
// Rule 10: until the reading and the ledger have landed the card is acquiring (the stars), never a 0;
// hours the store did not fully read make the fees a floor, said with the count read; a measured zero
// is stated.

/** A share of the supply to two significant figures, "0.18%" / "0.00029%": a 30-day issue and its fees
 *  are a small and a very small share, and a fixed digit count would state the fees as 0. */
function supplyShare(v: number): string {
  const p = v * 100;
  if (p === 0) return "0%";
  const digits = Math.max(0, 1 - Math.floor(Math.log10(Math.abs(p))));
  return `${p < 0 ? "−" : ""}${Math.abs(p).toFixed(digits).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}%`;
}

const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${compactDag(Math.abs(v))}`;

/** The fees by fee line, as the plant draws them: each listed fee network on its own line, the
 *  transfers on theirs (no unlisted line, user 2026-12-10). */
function feeRows(m: MonthRead) {
  const hueOf = (id: PipeId): string | null => (id === "fee.transfers" ? "var(--primary)" : identityHudCss(tailOf(id)));
  return [...monthFeeLines(m, PLANT_FEE_NETS)]
    .map(([id, n]) => ({ id, label: plantRowName(id as PlantId), hue: hueOf(id), n }))
    .sort((a, b) => b.n - a.n);
}

export default function DeckBody() {
  const supply = useSupplyStocks("Issued and removed card");
  const m = supply?.month ?? null;
  const ledger = supply?.stocks.ledger ?? null;
  const issued = m ? monthIssued(m, supply?.stocks) : null;
  if (!m || issued == null) {
    return (
      <FactGroup>
        <Fact label="Issued"><NodeStars count={3} /></Fact>
        <Fact label="Removed"><NodeStars count={3} /></Fact>
      </FactGroup>
    );
  }
  const epochs = monthEpochs(m);
  const removed = monthRemoved(m);
  const floor = m.measured < m.hours;
  const net = issued - removed;
  const by = monthIssuedBy(issued);
  const mintRows = MINT_CLASSES.map((c) => ({ id: c, label: MINT_CLASS_NAME[c], hue: "var(--primary)", n: by[c] })).sort((a, b) => b.n - a.n);
  const burnRows = feeRows(m);
  const spe = secondsPerEpoch(m);
  const inflation = monthInflation(m, ledger);
  const tabs = [
    { id: "issued", name: "Issued", figure: compactDag(issued) },
    { id: "removed", name: "Removed", figure: compactDag(removed) },
    { id: "net", name: "Increase", figure: signed(net) },
  ];
  return (
    <>
      <Lead aside={`${epochs.toLocaleString()} epochs`}>Last {paceDays(m)} days</Lead>
      <Tabs defaultValue="issued" className="gap-0">
        <TabsList variant="line" className={CABINET_LIST} aria-label="Issued, removed and the increase over the last 30 days, in $DAG">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className={cn(CABINET_TRIGGER, CABINET_COUNT_TAB)}>
              <CountTabLabel count={t.figure} name={t.name} />
            </TabsTrigger>
          ))}
        </TabsList>
        <div className={CARD_TAB_PANEL}>
          <TabsContent value="issued">
            <BreakdownRows rows={mintRows} denom={issued} focusId={null} head={{ name: "To", figure: "$DAG" }} format={compactDag} />
            <FactGroup className="mt-2">
              <Fact label="Epoch pace">{spe != null ? `${spe.toFixed(1)} seconds` : <Empty why="Not read yet" />}</Fact>
            </FactGroup>
          </TabsContent>
          <TabsContent value="removed">
            {burnRows.length > 0 ? (
              <BreakdownRows rows={burnRows} denom={removed} focusId={null} head={{ name: "From", figure: "$DAG" }} format={compactDag} />
            ) : (
              <p className="m-0 text-body text-muted-foreground">No fees paid</p>
            )}
            {floor && (
              <FactGroup className="mt-2">
                <Fact label="Hours read">{`${m.measured.toLocaleString()} of ${m.hours.toLocaleString()}, so at least ${dagAmount(removed)}`}</Fact>
              </FactGroup>
            )}
          </TabsContent>
          <TabsContent value="net">
            {/* ONE BASIS, THE SUPPLY'S (user, 2026-12-11: the tab was "a bit of a mix (M total, % and
                total %)" — an amount the tab's own figure already said, a share of what was issued, a
                yearly rate): what the 30 days issued, what the fees removed and what the supply grew, each
                a share of the ledger supply, then the year at this pace — the card's own inflation. */}
            {ledger != null && ledger > 0 ? (
              <>
                <FactGroup>
                  <Fact label="Issued">{`${supplyShare(issued / ledger)} of supply`}</Fact>
                  <Fact label="Removed by fees">{`${floor ? "at least " : ""}${supplyShare(removed / ledger)} of supply`}</Fact>
                  <Fact label="Supply grew">{`${floor ? "at most " : ""}${supplyShare(net / ledger)}`}</Fact>
                </FactGroup>
                <FactGroup className="mt-2 pt-2 border-t border-border">
                  <Fact label="At this pace, a year">{inflation != null ? inflationFigure(inflation) : <Empty why="Not read yet" />}</Fact>
                </FactGroup>
              </>
            ) : (
              <Empty why="Not read yet" />
            )}
          </TabsContent>
        </div>
      </Tabs>
    </>
  );
}
