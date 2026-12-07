"use client";

import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { Empty, Fact, FactGroup, Lead } from "@/components/inspector/parts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CABINET_COUNT_TAB, CABINET_LIST, CABINET_TRIGGER, CARD_TAB_PANEL } from "@/components/cabinetTabs";
import CountTabLabel from "@/components/CountTabLabel";
import RecordsDoor from "@/components/inspector/RecordsDoor";
import { NodeStars } from "@/components/state/StateAtoms";
import { cn } from "@/lib/utils";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantRowName } from "@/src/data/plantNames";
import type { MintClass } from "@/src/data/supplyFacts";
import { monthEpochs, monthInflation, monthIssued, monthIssuedBy, monthRemoved, type MonthRead } from "@/src/data/supplyMonth";
import { inflationPercent, mintRate, paceDays, secondsPerEpoch } from "@/src/data/supplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNLISTED_FEE_LINE, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag } from "@/src/util/format";

// THE ISSUED AND REMOVED CARD (2026-12-02; ONE card, user 2026-12-04; design 2B, user 2026-12-07; the
// LAST 30 DAYS, user, same day: "if we know exact across 30 days, use that instead of saying 'since…' x
// epochs. Skip the entire short-term numbers and present information based on the 30 measurement").
// Every figure is the route's 30-day reading (`src/data/supplyMonth.ts`): under the head (the net
// inflation, "Based on 30-day issuance"), "Last 30 days" with its epochs as the chip, then THREE VALUE
// TABS, the cards' counted tabs (`CABINET_COUNT_TAB`) with the AMOUNT where a count would be: Issued (the
// epochs' mint by the protocol's split), Removed (the store's fees by network, the fee lines' own listed
// / unlisted split, and the transfers), Net (the comparison and the inflation). The live window's
// figures stay the scene's and the vitals' Minted and Fees.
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
const dag = (v: number): string => `${compactDag(v)} $DAG`;
const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${compactDag(Math.abs(v))}`;
const pct = (v: number): string => `${(v * 100).toFixed(2)}%`;

/** The fees by fee line, as the plant draws them: each listed fee network on its own line, every other
 *  chain on the unlisted one, the transfers on theirs. */
function feeRows(m: MonthRead) {
  const listed = new Set<string>(PLANT_FEE_NETS);
  let unlisted = m.fees.unlisted;
  const rows: { id: PipeId; label: string; hue: string | null; n: number }[] = [];
  for (const [net, v] of Object.entries(m.fees.byNet)) {
    if (listed.has(net)) rows.push({ id: `fee.${net}`, label: plantRowName(`fee.${net}` as PlantId), hue: identityHudCss(net), n: v });
    else unlisted += v;
  }
  rows.sort((a, b) => b.n - a.n);
  rows.push({ id: UNLISTED_FEE_LINE, label: plantRowName(UNLISTED_FEE_LINE as PlantId), hue: null, n: unlisted });
  rows.push({ id: "fee.transfers", label: plantRowName("fee.transfers" as PlantId), hue: "var(--primary)", n: m.fees.transfers });
  return rows.filter((r) => r.n > 0);
}

export default function DeckBody() {
  const supply = useSupplyStocks("Issued and removed card");
  const m = supply?.month ?? null;
  const ledger = supply?.stocks.ledger ?? null;
  const issued = m ? monthIssued(m, ledger) : null;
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
  const yearly = mintRate(spe);
  const inflation = monthInflation(m, ledger);
  const tabs = [
    { id: "issued", name: "Issued", figure: compactDag(issued) },
    { id: "removed", name: "Removed", figure: compactDag(removed) },
    { id: "net", name: "Net", figure: signed(net) },
  ];
  return (
    <>
      <Lead aside={`${epochs.toLocaleString()} epochs`}>Last {paceDays(m)} days</Lead>
      <Tabs defaultValue="issued" className="gap-0">
        <TabsList variant="line" className={CABINET_LIST} aria-label="Issued, removed and the net over the last 30 days, in $DAG">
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
              <Fact label="Issued a year">{yearly != null ? `${pct(yearly)} of the supply` : <Empty why="Not read yet" />}</Fact>
            </FactGroup>
          </TabsContent>
          <TabsContent value="removed">
            {burnRows.length > 0 ? (
              <BreakdownRows rows={burnRows} denom={removed} focusId={null} head={{ name: "Network", figure: "$DAG" }} format={compactDag} />
            ) : (
              <p className="m-0 text-body text-muted-foreground">No fees paid</p>
            )}
            {floor && (
              <FactGroup className="mt-2">
                <Fact label="Hours read">{`${m.measured.toLocaleString()} of ${m.hours.toLocaleString()}, so at least ${dag(removed)}`}</Fact>
              </FactGroup>
            )}
          </TabsContent>
          <TabsContent value="net">
            <FactGroup>
              <Fact label="Issued − removed">{dag(net)}</Fact>
              <Fact label="Removed ÷ issued">{issued > 0 ? pct(removed / issued) : <Empty why="Nothing issued" />}</Fact>
              <Fact label="Inflation">{inflation != null ? inflationPercent(inflation) : <Empty why="Not read yet" />}</Fact>
            </FactGroup>
          </TabsContent>
        </div>
      </Tabs>
      <RecordsDoor subject={null} span={{ fromMs: m.from.ts, toMs: m.to.ts, label: "last 30 days" }} />
    </>
  );
}
