"use client";

import { cn } from "@/lib/utils";
import CardHead, { RailPane } from "@/components/CardHead";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { KIND_MARK_CLASS, SUPPLY_ICON } from "@/components/icons";
import { CARD_TABLE, CUT_ROW, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { MINT_RATE, MINT_SINCE } from "@/src/data/supplyFacts";
import { sharePercent, stockPlanes, supplyTitle } from "@/src/data/supplyStocks";
import { compactDag } from "@/src/util/format";

// THE SUPPLY CARD (2026-12-02): the Supply view's own top card, the plant read whole — a slot with no
// rung that always stands in the view's lane. The head wears the AI card's grammar, not a subject
// card's: the eyebrow "Supply" in the eyebrows' own cyan, and the TITLE IS THE FIGURE — "4.3 Billion
// $DAG", the ledger supply (user, 2026-12-07: "make it cyan (like all other eyebrows) and for title say
// 4.x Billion $DAG"; `supplyStocks.supplyTitle`), "Ledger supply" until the first reading lands (never "Supply" under "Supply"); the view's
// gauge as its mark. The body is what is TRUE today, from the latest stock reading:
//   · the ledger supply as the section's total, then the split by stock — Liquid, Staked, Locked —
//     each with its share of the ledger and its amount (`stockPlanes`, the plant's own cut);
//   · when it was read (`Stamp`) — and, when the ledger figure was read more than two minutes apart
//     from the rest (it is asked at most every 10 minutes, `app/api/supply/delegatedStakes.ts`), when
//     that was too, so a held figure never reads as this minute's;
//   · the mint rule.
// Before the first reading lands every figure is the stars (rule 10, never a number). The net over
// the live window is the Input and output card's, reached by the rail's step, not named here.

const MINT_RULE = `${MINT_RATE * 100}% a year of supply, since ${MINT_SINCE}`;
/** Past this apart, the ledger figure's own read time is stated beside the stocks'. */
const APART_MS = 2 * 60_000;

export default function SupplyPane({ collapsed, onToggle }: { collapsed?: boolean; onToggle?: () => void }) {
  const stocks = useSupplyStocks("Supply card")?.stocks ?? null;
  const pulseKey = useEdgePulse("supply");
  // A ledger that reads nothing has no share to take: unread, as before the first reading.
  const read = stocks && stocks.ledger > 0 ? stocks : null;
  const planes = read ? stockPlanes(read) : null;
  const rows: { name: string; amount: number | null }[] = [
    { name: "Liquid", amount: planes?.liquid ?? null },
    { name: "Staked", amount: planes?.staked ?? null },
    { name: "Locked", amount: planes?.locked ?? null },
  ];
  const stars = <NodeStars count={3} />;
  return (
    <RailPane entry={collapsed}>
      <CardHead
        eyebrow="Supply"
        title={
          <span className="inline-flex min-w-0 items-center gap-2">
            <SUPPLY_ICON aria-hidden className={cn(KIND_MARK_CLASS, "text-[var(--primary)]")} />
            <span className="truncate">{read ? supplyTitle(read.ledger) : "Ledger supply"}</span>
          </span>
        }
        titleKey="supply"
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && (
        <div>
          <SectionLabel label="Ledger supply" total={read ? compactDag(read.ledger) : stars} unit={read ? "$DAG" : undefined} className="mb-0.5" />
          <div className={CARD_TABLE} style={figWidth(rows.map((r) => (r.amount != null ? compactDag(r.amount) : "···")), "$DAG")}>
            <TableHead name="Stock" mark="Share" figure="$DAG" />
            {rows.map((r) => (
              <div key={r.name} className={cn(CUT_ROW, TABLE_ROW)}>
                <span className="min-w-0 truncate text-foreground">{r.name}</span>
                <span className="min-w-0 text-right tabular-nums text-foreground-dim">{read && r.amount != null ? sharePercent(r.amount / read.ledger) : null}</span>
                <span className={cn(TABLE_FIG, "text-foreground")}>{r.amount != null ? compactDag(r.amount) : stars}</span>
              </div>
            ))}
          </div>
          <FactGroup className="mt-2.5">
            <Fact label="Read">{read ? <Stamp ms={read.at} seconds /> : stars}</Fact>
            {read && Math.abs(read.at - read.ledgerAt) > APART_MS && (
              <Fact label="Ledger read"><Stamp ms={read.ledgerAt} seconds /></Fact>
            )}
            <Fact label="Mint rule">{MINT_RULE}</Fact>
          </FactGroup>
        </div>
      )}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}
