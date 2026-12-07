"use client";

import { useMemo } from "react";
import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { Empty, Fact, FactGroup, Lead } from "@/components/inspector/parts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CABINET_COUNT_TAB, CABINET_LIST, CABINET_TRIGGER, CARD_TAB_PANEL } from "@/components/cabinetTabs";
import CountTabLabel from "@/components/CountTabLabel";
import RecordsDoor from "@/components/inspector/RecordsDoor";
import Stamp from "@/components/Stamp";
import { NodeStars } from "@/components/state/StateAtoms";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { cn } from "@/lib/utils";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantRowName } from "@/src/data/plantNames";
import { feesByLine } from "@/src/data/supplyEvents";
import type { MintClass } from "@/src/data/supplyFacts";
import { burnSharePercent, burnedOf, inflationPercent, mintRate, netInflation, paceDays, secondsPerEpoch, windowNote } from "@/src/data/supplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNLISTED_FEE_LINE, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag } from "@/src/util/format";
import { stampParts } from "@/src/util/localTime";

// THE ISSUED AND REMOVED CARD (2026-12-02; ONE card, user 2026-12-04; design 2B, user 2026-12-07: "since
// x PM should be in the section below, not the 2% a year text … dont count the events, [put] the value
// in the tab header … combine the tab and section above at once"). Under the head (the net inflation),
// the span it is measured over — "Since <time>" with its whole epochs as the chip (`epochSpan`) — then
// THREE VALUE TABS, the cards' counted tabs (`CABINET_COUNT_TAB`) with the AMOUNT where a count would
// be: Issued (the mint by destination), Removed (the fees by network), Net (the comparison). Each panel
// is the shared breakdown table (`BreakdownRows`) and its rate. Every figure is the window's whole-epoch
// span (`useSupplyWindow`), the plant's beads come from the same reads, and the fees' by-network split
// is `supplyEvents.feesByLine`, the fee lines' own listed / unlisted split.
//
// Rule 10: until the span stands (two mints read) the card is acquiring (the stars), never a 0 and
// never a floor; where a read failed the card says how many it read; a measured zero is stated. A share
// over no mint is no reading. The span's start is named once, in the reader's clock with its zone.

const CLASSES: readonly { cls: MintClass; to: string }[] = [
  { cls: "protocol", to: "Treasury" },
  { cls: "stardust", to: "Stardust" },
  { cls: "validators", to: "Validators" },
  { cls: "delegators", to: "Delegators" },
];
const dag = (v: number): string => `${compactDag(v)} $DAG`;
const stars = <NodeStars count={3} />;
const rate = (v: number | undefined) => (v != null ? `${compactDag(v)} $DAG per hour` : <Empty why="One read, no span yet" />);
const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${compactDag(Math.abs(v))}`;

type Win = ReturnType<typeof useSupplyWindow>;
/** The door onto the span's records: from its opening to its newest global. */
function Door({ win, since }: { win: Win; since: number }) {
  const { time, zone } = stampParts(since);
  const spanTo = Math.max(...win.ticks.map((t) => t.ts));
  return <RecordsDoor subject={null} span={{ fromMs: since, toMs: spanTo, label: `since ${time} ${zone}` }} />;
}

export default function DeckBody() {
  const win = useSupplyWindow("Issued and removed card");
  const supply = useSupplyStocks("Issued and removed card");
  const ledger = supply?.stocks.ledger;
  const pace = supply?.pace;
  const spe = secondsPerEpoch(pace);
  const mintYear = mintRate(spe);
  const { ticks, exact, w, rates, epochs } = win;
  const lines = useMemo(() => feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }), [ticks, exact]);
  if (w.read === 0 || w.since == null) {
    return (
      <FactGroup>
        <Fact label="Issued">{stars}</Fact>
        <Fact label="Removed">{stars}</Fact>
      </FactGroup>
    );
  }
  const inflation = netInflation(rates?.burned, ledger, spe);
  const burned = burnedOf(w);
  const share = burnSharePercent(w);
  const mintRows = CLASSES.map((c) => ({ id: c.cls, label: c.to, hue: "var(--primary)", n: w.mintedByClass[c.cls] })).sort((a, b) => b.n - a.n);
  const lineRow = (line: PipeId, hue: string | null) => ({ id: line, label: plantRowName(line as PlantId), hue, n: lines.get(line) ?? 0 });
  const burnRows = [
    ...PLANT_FEE_NETS.map((n) => lineRow(`fee.${n}`, identityHudCss(n))).sort((a, b) => b.n - a.n),
    lineRow(UNLISTED_FEE_LINE, null),
    lineRow("fee.transfers", "var(--primary)"),
  ].filter((r) => r.n > 0);
  const note = windowNote(w);
  const tabs = [
    { id: "issued", name: "Issued", figure: compactDag(w.minted) },
    { id: "removed", name: "Removed", figure: compactDag(burned) },
    { id: "net", name: "Net", figure: signed(w.net) },
  ];
  return (
    <>
      <Lead aside={epochs != null ? `${epochs} ${epochs === 1 ? "epoch" : "epochs"}` : undefined}>
        Since <Stamp ms={w.since} />
      </Lead>
      {note && (
        <FactGroup className="mb-2">
          <Fact label="Read">{note}</Fact>
        </FactGroup>
      )}
      <Tabs defaultValue="issued" className="gap-0">
        <TabsList variant="line" className={CABINET_LIST} aria-label="Issued, removed and the net, in $DAG">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className={cn(CABINET_TRIGGER, CABINET_COUNT_TAB)}>
              <CountTabLabel count={t.figure} name={t.name} />
            </TabsTrigger>
          ))}
        </TabsList>
        <div className={CARD_TAB_PANEL}>
          <TabsContent value="issued">
            <BreakdownRows rows={mintRows} denom={w.minted} focusId={null} head={{ name: "To", figure: "$DAG" }} format={compactDag} />
            <FactGroup className="mt-2">
              <Fact label="Rate">{rate(rates?.minted)}</Fact>
            </FactGroup>
          </TabsContent>
          <TabsContent value="removed">
            {burnRows.length > 0 ? (
              <BreakdownRows rows={burnRows} denom={burned} focusId={null} head={{ name: "Network", figure: "$DAG" }} format={compactDag} />
            ) : (
              <p className="m-0 text-body text-muted-foreground">No fees paid</p>
            )}
            <FactGroup className="mt-2">
              <Fact label="Rate">{rate(rates?.burned)}</Fact>
            </FactGroup>
          </TabsContent>
          <TabsContent value="net">
            <FactGroup>
              <Fact label="Issued − removed">{dag(w.net)}</Fact>
              <Fact label="Removed ÷ issued">{share ?? <Empty why="Nothing issued yet" />}</Fact>
              {/* The card's title, worked once (user, 2026-12-07: "2% minus the fees distributed", then "so
                  its more than 2% inflation?" → "yes"): the mint a year at the network's MEASURED epoch
                  pace, then the title, less the fees at the window's rate. */}
              <Fact label="Epoch pace">
                {pace && spe != null ? `${spe.toFixed(1)} seconds, last ${paceDays(pace)} days` : <Empty why="Not read yet" />}
              </Fact>
              <Fact label="Issued a year">{mintYear != null ? `${(mintYear * 100).toFixed(2)}% of the supply` : <Empty why="Not read yet" />}</Fact>
              <Fact label="Inflation">{inflation != null ? inflationPercent(inflation) : <Empty why="Not read yet" />}</Fact>
            </FactGroup>
          </TabsContent>
        </div>
      </Tabs>
      <Door win={win} since={w.since} />
    </>
  );
}
