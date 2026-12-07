"use client";

import { useMemo } from "react";
import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { CARD_TABLE, CUT_ROW, Empty, Fact, FactGroup, Lead, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth } from "@/components/inspector/parts";
import RecordsDoor from "@/components/inspector/RecordsDoor";
import Stamp from "@/components/Stamp";
import { NodeStars } from "@/components/state/StateAtoms";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { cn } from "@/lib/utils";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantRowName } from "@/src/data/plantNames";
import { feesByLine } from "@/src/data/supplyEvents";
import { MINT_RATE, MINT_SPLIT, type MintClass } from "@/src/data/supplyFacts";
import { burnSharePercent, burnedOf, inflationPercent, netInflation, windowNote } from "@/src/data/supplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNLISTED_FEE_LINE, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { identityHudCss } from "@/src/palette/identity";
import { compactDag } from "@/src/util/format";
import { stampParts } from "@/src/util/localTime";

// THE INPUT AND OUTPUT CARD (2026-12-02; ONE card, user 2026-12-04: "One card for input + output"),
// in two sections named as the scene's terminals name them: the mint under Input, the fees under
// Output, over the same live window and in the same unit, $DAG. Every figure is
// `supplyWindow.foldWindow` over the buffered globals and their exact reads (the plant releases its
// beads from the same reads), and the fees' by-network split is `supplyEvents.feesByLine`, the same
// listed / unlisted split the fee lines carry.
//
// Rule 10: until the window's reads have settled the card is acquiring (the stars), never a 0 and
// never a floor, then it states the window whole (`settledWindow`; user, 2026-12-04); where a read
// failed the card says how many it read; a measured zero is stated. The comparison (net, and the fees as a
// share of the mint) closes the card, over the reads that landed; a share over no mint is no reading. The window's
// start is named once, at the top, in the reader's clock with its zone (the date rule).

const CLASSES: readonly { cls: MintClass; to: string }[] = [
  { cls: "protocol", to: "Treasury" },
  { cls: "stardust", to: "Stardust Collective" },
  { cls: "validators", to: "Validators" },
  { cls: "delegators", to: "Delegators" },
];
const sharePct = (f: number): string => `${Number((f * 100).toFixed(1))}%`;
const dag = (v: number): string => `${compactDag(v)} $DAG`;
const stars = <NodeStars count={3} />;
const rate = (v: number | undefined) => (v != null ? `${compactDag(v)} $DAG per hour` : <Empty why="One read, no span yet" />);

type Win = ReturnType<typeof useSupplyWindow>;
/** The window's start, once, at the card's top, with the WHOLE EPOCHS it holds as the chip (the span
 *  the mint and the fees are both measured over, `epochSpan`); and the door onto the same span's records. */
const Since = ({ ms, epochs }: { ms: number; epochs: number | null }) => (
  <Lead aside={epochs != null ? `${epochs} ${epochs === 1 ? "epoch" : "epochs"}` : undefined}>
    Since <Stamp ms={ms} />
  </Lead>
);
function Door({ win, since }: { win: Win; since: number }) {
  const { time, zone } = stampParts(since);
  // The door hands the log the span the card names: from the oldest LANDED read to the newest tick.
  const spanTo = Math.max(...win.ticks.map((t) => t.ts));
  return <RecordsDoor subject={null} span={{ fromMs: since, toMs: spanTo, label: `since ${time} ${zone}` }} />;
}

export default function DeckBody() {
  const win = useSupplyWindow("Input and output card");
  const ledger = useSupplyStocks("Input and output card")?.stocks.ledger;
  const { ticks, exact, w, rates, epochs } = win;
  const lines = useMemo(() => feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }), [ticks, exact]);
  if (w.read === 0 || w.since == null) {
    return (
      <FactGroup>
        <Fact label="Minted">{stars}</Fact>
        <Fact label="Fees">{stars}</Fact>
      </FactGroup>
    );
  }
  const inflation = netInflation(rates?.burned, ledger);
  // THE TABLE'S FIGURES ARE BARE AMOUNTS, the unit in the column head.
  const splitFigs = CLASSES.map((c) => compactDag(w.mintedByClass[c.cls]));
  const burned = burnedOf(w);
  const share = burnSharePercent(w);
  const lineRow = (line: PipeId, hue: string | null) => ({ id: line, label: plantRowName(line as PlantId), hue, n: lines.get(line) ?? 0 });
  const burnRows = [
    ...PLANT_FEE_NETS.map((n) => lineRow(`fee.${n}`, identityHudCss(n))).sort((a, b) => b.n - a.n),
    lineRow(UNLISTED_FEE_LINE, null),
    lineRow("fee.transfers", "var(--primary)"),
  ].filter((r) => r.n > 0);
  const note = windowNote(w);
  return (
    <>
      <Since ms={w.since} epochs={epochs} />
      {note && (
        <FactGroup className="mt-1.5">
          <Fact label="Read">{note}</Fact>
        </FactGroup>
      )}
      <SectionLabel label="Mint" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Minted">{dag(w.minted)}</Fact>
        <Fact label="Rate">{rate(rates?.minted)}</Fact>
        <Fact label="Rule">{`${MINT_RATE * 100}% a year of supply`}</Fact>
      </FactGroup>
      {/* The destinations' names are whole ("Stardust Collective"): the name column is set past the
          breakdown's default; the rule's share sits in the mark column, and the figure column fits its
          head as well as its figures (`figWidth`'s head). */}
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(splitFigs, "$DAG"), ["--cut-name" as string]: "11em" }}>
        <TableHead name="Destination" mark="Share" figure="$DAG" />
        {CLASSES.map((c, i) => (
          <div key={c.cls} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{c.to}</span>
            <span className="text-right tabular-nums text-muted-foreground">{sharePct(MINT_SPLIT[c.cls])}</span>
            <span className={cn(TABLE_FIG, "text-foreground whitespace-nowrap")}>{splitFigs[i]}</span>
          </div>
        ))}
      </div>
      <SectionLabel label="Fees" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Paid">{dag(burned)}</Fact>
        <Fact label="Rate">{rate(rates?.burned)}</Fact>
      </FactGroup>
      {/* Why fees leave the supply at all, once: the protocol has no burn operation and no burn wallet
          (Tessellation's source, `src/data/CLAUDE.md`). */}
      <p className="mt-1.5 text-label text-muted-foreground">A fee is deducted from the payer and credited to no one, so it leaves the supply.</p>
      {burnRows.length > 0 && (
        <div className="mt-1.5">
          <BreakdownRows rows={burnRows} denom={burned} focusId={null} head={{ name: "Network", figure: "$DAG" }} format={compactDag} />
        </div>
      )}
      <SectionLabel label="Mint against fees" className="mt-3" />
      <FactGroup className="mt-1.5">
        {/* The card's title, said in full once (user, 2026-12-07: "2% minus the fees distributed"). */}
        <Fact label="Inflation">
          {inflation != null ? `${inflationPercent(inflation)}: the ${MINT_RATE * 100}% mint, less the fees at this rate` : <Empty why="Fee rate or supply not read yet" />}
        </Fact>
        <Fact label="Minted − fees">{dag(w.net)}</Fact>
        <Fact label="Fees ÷ minted">{share ?? <Empty why="Nothing minted in the window yet" />}</Fact>
      </FactGroup>
      <Door win={win} since={w.since} />
    </>
  );
}
