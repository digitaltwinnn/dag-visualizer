"use client";

import { useMemo } from "react";
import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { CARD_TABLE, CUT_ROW, Empty, Fact, FactGroup, Lead, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth } from "@/components/inspector/parts";
import RecordsDoor from "@/components/inspector/RecordsDoor";
import Stamp from "@/components/Stamp";
import { NodeStars } from "@/components/state/StateAtoms";
import { useFeedRead } from "@/components/useFeedRead";
import { useSnapshotFeed } from "@/components/useSnapshotFeed";
import { cn } from "@/lib/utils";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantRowName } from "@/src/data/plantNames";
import { feesByLine } from "@/src/data/supplyEvents";
import { MINT_RATE, MINT_SPLIT, type MintClass } from "@/src/data/supplyFacts";
import { burnSharePercent, burnedOf, foldWindow, ratePerHour } from "@/src/data/supplyWindow";
import { POLL } from "@/src/engine/config";
import { UNLISTED_FEE_LINE, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { identityHudCss } from "@/src/palette/identity";
import { useStore } from "@/src/store/store";
import { compactDag } from "@/src/util/format";
import { stampParts } from "@/src/util/localTime";

// THE DECK BODY (2026-12-02, the Supply view's cards): the Inflow and outflow card — the mint and the
// burn side by side, over the same live window and in the same unit, $DAG. Every figure is
// `supplyWindow.foldWindow` over the buffered globals and their exact reads (the plant releases its
// beads from the same reads), and the burn's by-network split is `supplyEvents.feesByLine`, the same
// listed / unlisted split the fee lines carry.
//
// Rule 10, in three states: before any read has landed the card is acquiring (the stars), never a 0;
// while some of the window's reads have not landed every total is a FLOOR and says "at least" — a
// fact in its own figure, a table once on its section label — and the card states how many it read; a measured zero is stated. The comparison (net, and the burn as a
// share of the mint) is over the reads that landed; a share over no mint is no reading. The window's
// start is named once, at the top, in the reader's clock with its zone (the date rule).

const CLASSES: readonly { cls: MintClass; to: string }[] = [
  { cls: "protocol", to: "Treasury" },
  { cls: "stardust", to: "Stardust Collective" },
  { cls: "validators", to: "Validators" },
  { cls: "delegators", to: "Delegators" },
];
const sharePct = (f: number): string => `${Number((f * 100).toFixed(1))}%`;
const dag = (v: number): string => `${compactDag(v)} $DAG`;

export default function DeckBody({ id: _id }: { id: PlantId }) {
  useFeedRead(["global", "exact"], "Inflow and outflow card");
  const { snaps } = useSnapshotFeed(POLL.maxSnapshots);
  const exact = useStore((s) => s.snapshotExact);
  const ticks = useMemo(() => snaps.map((g) => ({ ordinal: g.ordinal, ts: Date.parse(g.timestamp) })), [snaps]);
  const w = useMemo(() => foldWindow(ticks, exact), [ticks, exact]);
  const lines = useMemo(() => feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }), [ticks, exact]);

  if (w.read === 0 || w.since == null) {
    return (
      <FactGroup>
        <Fact label="Minted"><NodeStars count={3} /></Fact>
        <Fact label="Burned"><NodeStars count={3} /></Fact>
      </FactGroup>
    );
  }

  const floor = !w.complete;
  const total = (v: number) => `${floor ? "at least " : ""}${dag(v)}`;
  const rates = ratePerHour(ticks, exact);
  const rate = (v: number | undefined) => (v != null ? `${floor ? "at least " : ""}${compactDag(v)} $DAG per hour` : <Empty why="One read, no span yet" />);
  const burned = burnedOf(w);
  const share = burnSharePercent(w);
  const { time, zone } = stampParts(w.since);
  // The door hands the log the span the card names: from the oldest LANDED read to the newest tick.
  const spanTo = Math.max(...ticks.map((t) => t.ts));

  // THE TABLES' FIGURES ARE BARE AMOUNTS, the unit in the column head. While reads are missing every
  // one is a floor, said ONCE per table on its section label ("at least"), the same device on both:
  // "at least 399" in every row does not fit a rail-width card beside the share column.
  const splitFigs = CLASSES.map((c) => compactDag(w.mintedByClass[c.cls]));
  const lineRow = (line: PipeId, hue: string | null) => ({ id: line, label: plantRowName(line as PlantId), hue, n: lines.get(line) ?? 0 });
  const burnRows = [
    ...PLANT_FEE_NETS.map((n) => lineRow(`fee.${n}`, identityHudCss(n))).sort((a, b) => b.n - a.n),
    lineRow(UNLISTED_FEE_LINE, null),
    lineRow("fee.transfers", "var(--primary)"),
  ].filter((r) => r.n > 0);
  const floorUnit = floor ? "at least" : undefined;

  return (
    <>
      <Lead>
        Since <Stamp ms={w.since} />
      </Lead>

      <SectionLabel label="In" />
      <FactGroup className="mt-1.5">
        <Fact label="Minted">{total(w.minted)}</Fact>
        <Fact label="Rate">{rate(rates?.minted)}</Fact>
        <Fact label="Rule">{`${MINT_RATE * 100}% a year of supply`}</Fact>
      </FactGroup>
      {/* The destinations' names are whole ("Stardust Collective"): the name column is set past the
          breakdown's default; the rule's share sits in the mark column, and the figure column fits its
          head as well as its figures (`figWidth`'s head). */}
      <SectionLabel label="Split" unit={floorUnit} className="mt-3" />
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

      <SectionLabel label="Out" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Burned">{total(burned)}</Fact>
        <Fact label="Rate">{rate(rates?.burned)}</Fact>
      </FactGroup>
      {burnRows.length > 0 && (
        <>
          <SectionLabel label="By network" unit={floorUnit} className="mt-3" />
          <div className="mt-1.5">
            <BreakdownRows rows={burnRows} denom={burned} focusId={null} head={{ name: "Network", figure: "$DAG" }} format={compactDag} />
          </div>
        </>
      )}

      <SectionLabel label="The comparison" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Minted − burned">{dag(w.net)}</Fact>
        <Fact label="Burned ÷ minted">{share ?? <Empty why="Nothing minted in the window yet" />}</Fact>
        {floor && <Fact label="Read">{`${w.read} of ${w.ticks} snapshots`}</Fact>}
      </FactGroup>

      <RecordsDoor subject={null} span={{ fromMs: w.since, toMs: spanTo, label: `since ${time} ${zone}` }} />
    </>
  );
}
