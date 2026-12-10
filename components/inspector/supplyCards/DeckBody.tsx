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
import type { MintClass } from "@/src/data/supplyFacts";
import { monthEpochs, monthFeeLines, monthInflation, monthIssued, monthIssuedBy, monthRemoved, type MonthRead } from "@/src/data/supplyMonth";
import { inflationPercent, paceDays, secondsPerEpoch } from "@/src/data/supplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNLISTED_FEE_LINE, tailOf, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag, dagAmount, percentWords } from "@/src/util/format";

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

const CLASSES: readonly { cls: MintClass; to: string }[] = [
  { cls: "protocol", to: "Treasury" },
  { cls: "stardust", to: "Stardust" },
  { cls: "validators", to: "Validators" },
  { cls: "delegators", to: "Delegators" },
];
const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${compactDag(Math.abs(v))}`;

/** The fees by fee line, as the plant draws them: each listed fee network on its own line, every other
 *  chain on the unlisted one, the transfers on theirs. */
function feeRows(m: MonthRead) {
  const hueOf = (id: PipeId): string | null =>
    id === UNLISTED_FEE_LINE ? null : id === "fee.transfers" ? "var(--primary)" : identityHudCss(tailOf(id));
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
  const mintRows = CLASSES.map((c) => ({ id: c.cls, label: c.to, hue: "var(--primary)", n: by[c.cls] })).sort((a, b) => b.n - a.n);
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
            <FactGroup>
              {/* Words, not arithmetic (user, 2026-12-10: "Find better labels for the arithmetic text" —
                  was "Issued − removed", "Removed ÷ issued"): what the 30 days added to the supply, and
                  what the fees took back as a share of what was issued. */}
              <Fact label="Added to supply">{dagAmount(net)}</Fact>
              <Fact label="Removed by fees">{issued > 0 ? `${percentWords(removed / issued, { digits: 2 })} of issued` : <Empty why="Nothing issued" />}</Fact>
              <Fact label="Inflation">{inflation != null ? inflationPercent(inflation) : <Empty why="Not read yet" />}</Fact>
            </FactGroup>
          </TabsContent>
        </div>
      </Tabs>
    </>
  );
}
