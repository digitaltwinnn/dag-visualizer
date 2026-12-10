"use client";

import { cn } from "@/lib/utils";
import CardHead, { RailPane } from "@/components/CardHead";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { KIND_MARK_CLASS, SUPPLY_ICON } from "@/components/icons";
import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { Fact, FactGroup } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { DISAGREE_WORDS, lockedHoldings, rewardsWords, stockPlanes, supplyTitle } from "@/src/data/supplyStocks";
import { compactDag } from "@/src/util/format";

// THE SUPPLY CARD (2026-12-02): the Supply view's own top card, the plant read whole — a slot with no
// rung that always stands in the view's lane. The head wears the AI card's grammar, not a subject
// card's: the eyebrow "Supply" in the eyebrows' own cyan, and the TITLE IS THE FIGURE — "4.3 Billion
// $DAG", the ledger supply (user, 2026-12-07: "make it cyan (like all other eyebrows) and for title say
// 4.x Billion $DAG"; `supplyStocks.supplyTitle`), "Ledger supply" until the first reading lands (never "Supply" under "Supply"); the view's
// gauge as its mark. The body is what is TRUE today, from the latest stock reading (design 1A, user
// 2026-12-07: "clean information, no large texts … consistency with other view cards and re-use"):
//   · the split by stock — Liquid, Staked, Locked — as the card table every breakdown uses
//     (`BreakdownRows`): a share bar of the ledger and the amount (`stockPlanes`, the plant's own cut —
//     Locked is the locked set's balances the holder pass reads, so the cut stands once that pass has);
//   · under it, THE REWARDS INSIDE STAKED (user, 2026-12-10: "State the rewards share on the card, keep
//     the name"): Staked holds every delegator's accrued, unpaid reward beside the principal — a tenth
//     of it — so one fact states their amount and their share of Staked, from DAGScan's staking reading
//     (`supplyStocks.rewardsWords`, `SupplyReading.staking`); the stars until it lands.
// No read time (user, 2026-12-07: "remove the 'read' dates at the bottom of the card") — the supply
// is stable and rounded, as on the vital.
// The mint rule is the Issued and removed card's.
// Before the first reading lands every figure is the stars (rule 10, never a number). The net over
// the live window is the Input and output card's, reached by the rail's step, not named here.

export default function SupplyPane({ collapsed, onToggle }: { collapsed?: boolean; onToggle?: () => void }) {
  const supply = useSupplyStocks("Supply card");
  const stocks = supply?.stocks ?? null;
  const pulseKey = useEdgePulse("supply");
  // A ledger that reads nothing has no share to take: unread, as before the first reading.
  const read = stocks && stocks.ledger > 0 ? stocks : null;
  const planes = read ? stockPlanes(read, lockedHoldings(supply?.holders?.locked)) : null;
  // The cut stands whole or not at all: without the locked set's balances Locked is not read and
  // Staked only a floor (rule 10), so every figure stays the stars until the holder pass lands. The
  // locked set's balances beyond the excess (`lockedOver`) are a disagreement: no cut is drawn — its
  // three parts would overrun the ledger — and Staked and Locked say so in the one wording.
  const disagree = planes?.lockedOver != null;
  const rewards = supply?.staking ? rewardsWords(supply.staking) : null;
  const rows = planes && planes.locked != null && !disagree
    ? [
        { id: "liquid", label: "Liquid", hue: "var(--primary)", n: planes.liquid },
        { id: "staked", label: "Staked", hue: "var(--primary)", n: planes.staked },
        { id: "locked", label: "Locked", hue: "var(--primary)", n: planes.locked },
      ]
    : null;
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
          {rows && read ? (
            <>
              <BreakdownRows rows={rows} denom={read.ledger} focusId={null} head={{ name: "Stock", figure: "$DAG" }} format={compactDag} />
              <FactGroup className="mt-1.5">
                <Fact label="Rewards in Staked">{rewards ? <>{rewards.amount}<span className="text-muted-foreground">, {rewards.share}</span></> : stars}</Fact>
              </FactGroup>
            </>
          ) : (
            <FactGroup>
              <Fact label="Liquid">{disagree && planes ? compactDag(planes.liquid) : stars}</Fact>
              <Fact label="Staked">{disagree ? DISAGREE_WORDS : stars}</Fact>
              <Fact label="Locked">{disagree ? DISAGREE_WORDS : stars}</Fact>
            </FactGroup>
          )}
        </div>
      )}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}
