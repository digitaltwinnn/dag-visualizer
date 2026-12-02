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
import { metagraphById } from "@/src/data/network";
import { feesByLine } from "@/src/data/supplyEvents";
import { MINT_RATE, MINT_SPLIT, type MintClass } from "@/src/data/supplyFacts";
import { burnSharePercent, burnedOf, foldWindow } from "@/src/data/supplyWindow";
import { POLL } from "@/src/engine/config";
import { UNLISTED_FEE_LINE, type PlantId } from "@/src/engine/domain/plantLayout";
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
// while some of the window's reads have not landed every total is a FLOOR and says "at least", and
// the card states how many it read; a measured zero is stated. The comparison (net, and the burn as a
// share of the mint) is over the reads that landed; a share over no mint is no reading. The window's
// start is named once, at the top, in the reader's clock with its zone (the date rule).

const HOUR_MS = 3_600_000;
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

  // The window's reach: from its oldest landed read to its newest, for the rates; the door hands the
  // whole buffered span to the anchor log.
  let newest = w.since;
  for (const t of ticks) if (exact[t.ordinal] && t.ts > newest) newest = t.ts;
  const hours = (newest - w.since) / HOUR_MS;
  const floor = !w.complete;
  const total = (v: number) => `${floor ? "at least " : ""}${dag(v)}`;
  const rate = (v: number) => (hours > 0 ? `${floor ? "at least " : ""}${compactDag(v / hours)} $DAG per hour` : <Empty why="One read, no span yet" />);
  const burned = burnedOf(w);
  const share = burnSharePercent(w);
  const { time, zone } = stampParts(w.since);
  const spanFrom = Math.min(...ticks.map((t) => t.ts));
  const spanTo = Math.max(...ticks.map((t) => t.ts));

  // The split's figures: each class's amount, a floor while reads are missing, the unit in the head.
  const splitFigs = CLASSES.map((c) => `${floor ? "at least " : ""}${compactDag(w.mintedByClass[c.cls])}`);
  const burnRows = [
    ...PLANT_FEE_NETS.filter((n) => (lines.get(`fee.${n}`) ?? 0) > 0)
      .map((n) => ({ id: n, label: metagraphById(n)?.name ?? n, hue: identityHudCss(n), n: lines.get(`fee.${n}`)! }))
      .sort((a, b) => b.n - a.n),
    ...((lines.get(UNLISTED_FEE_LINE) ?? 0) > 0 ? [{ id: UNLISTED_FEE_LINE, label: "Unlisted networks", hue: null, n: lines.get(UNLISTED_FEE_LINE)! }] : []),
    ...((lines.get("fee.transfers") ?? 0) > 0 ? [{ id: "fee.transfers", label: "Transfers", hue: "var(--primary)", n: lines.get("fee.transfers")! }] : []),
  ];

  return (
    <>
      <Lead>
        Since <Stamp ms={w.since} />
      </Lead>

      <SectionLabel label="In" />
      <FactGroup className="mt-1.5">
        <Fact label="Minted">{total(w.minted)}</Fact>
        <Fact label="Rate">{rate(w.minted)}</Fact>
        <Fact label="Rule">{`${MINT_RATE * 100}% a year of supply`}</Fact>
      </FactGroup>
      {/* The destinations' names are whole ("Stardust Collective"): the name column is set past the
          breakdown's default, the rule's share sits in the mark column. */}
      <div className={cn(CARD_TABLE, "mt-2")} style={{ ...figWidth(splitFigs), ["--cut-name" as string]: "11em" }}>
        <TableHead name="Destination" mark="Rule" figure="$DAG" />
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
        <Fact label="Rate">{rate(burned)}</Fact>
      </FactGroup>
      {burnRows.length > 0 && (
        <div className="mt-2">
          <BreakdownRows rows={burnRows} denom={burned} focusId={null} head={{ name: "Network", figure: "$DAG" }} format={compactDag} />
        </div>
      )}

      <SectionLabel label="The comparison" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Minted − burned">{dag(w.net)}</Fact>
        <Fact label="Burned ÷ minted">{share ?? <Empty why="Nothing minted in the window yet" />}</Fact>
        {floor && <Fact label="Read">{`${w.read} of ${w.ticks} snapshots`}</Fact>}
      </FactGroup>

      <RecordsDoor subject={null} span={{ fromMs: spanFrom, toMs: spanTo, label: `since ${time} ${zone}` }} />
    </>
  );
}
