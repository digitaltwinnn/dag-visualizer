"use client";

import type { ReactNode } from "react";
import { CARD_TABLE, CUT_ROW, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth, nameWidth } from "@/components/inspector/parts";
import { NoSignalDot } from "@/components/state/StateAtoms";
import { useSupplyStaking } from "@/components/useSupplyStaking";
import { cn } from "@/lib/utils";
import { unbondingByGroup, type UnbondingFigure } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { boundWords } from "@/src/data/supplyStocks";
import { etaWords, nextPayouts, type ComingPayout } from "@/src/data/supplyStaking";
import { unbondingTotals, type Unbonding } from "@/src/data/unbonding";
import { compactDag, midHash } from "@/src/util/format";

// THE UNSTAKE QUEUE ON COMMUNITY'S HOLDERS CARD (2026-12-03; the live window's staking lines left the
// card, user 2026-12-07: "Remove 'live window' and related staking activity; keep the unstake queue &
// next to unstake"). DAGScan's unbonding queue (`useSupplyStaking`): how many wait, their principal and
// rewards, Community's share of it, then the next payouts as a card table — when, whose, how much
// (user, same day: the "≈ in 32 h" rows "look very ugly", "design the row"). Rule 10: a queue not
// read is NO SIGNAL, never an empty list. The card names DAGScan once, at its foot (`SourceCredit`).
// The queue's parts read as ONE whole (user, same day: "principal, rewards and communities rows all
// look the same; cant you show the relation between the rows better?"; then "don't repeat the same
// visual … as for addresses, try something else"): the queue is written as a SUM — Principal plus
// Rewards, ruled off, the total under them — and Community's line is its share of that total.

/** The next payouts the queue section lists. */
const NEXT_PAYOUTS = 3;

const dag = (v: number) => `${compactDag(v)} $DAG`;
const NO_QUEUE = (
  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
    <NoSignalDot />
    Queue not read
  </span>
);

/** Community's share of the queue (`holderCards.unbondingByGroup`) — the head states the whole, so its
 *  part is said as a share of it: "at most" while named wallets' stake is unread (their entries are
 *  still in it), "readings disagree" when the named groups exceed the queue. */
function communityShare(f: UnbondingFigure, whole: number): ReactNode {
  if (f.disagree) return <span className="text-muted-foreground">readings disagree</span>;
  if (f.amount == null || whole <= 0) return null;
  return boundWords(f, shareWords(f.amount / whole));
}

/** A share of the queue in whole percent, "under 1%" below it. */
const shareWords = (f: number): string => (f > 0 && f < 0.005 ? "under 1%" : `${Math.round(f * 100)}%`);

/** When a payout releases: "32 hours" (under the head "In about") while the epoch's length is
 *  measured, else its epoch. */
const whenOf = (p: ComingPayout): string => (p.inMs != null ? etaWords(p.inMs) : `at epoch ${p.endEpoch.toLocaleString()}`);

/** The next payouts as the cards' table: when (the estimate in words), the wallet, the amount. */
function NextPayouts({ next }: { next: readonly ComingPayout[] }) {
  const whens = next.map(whenOf);
  return (
    <>
      <SectionLabel label="Next to unstake" className="mt-3" />
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(next.map((p) => compactDag(p.amount)), "$DAG"), ...nameWidth([...whens, "In about"], 2) }}>
        <TableHead name="In about" mark="Wallet" figure="$DAG" />
        {next.map((p, i) => (
          <div key={`${p.source}-${p.endEpoch}-${i}`} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{whens[i]}</span>
            <span className="min-w-0 truncate text-right font-mono text-foreground-dim">{midHash(p.source, 8)}</span>
            <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{compactDag(p.amount)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** One line of the queue's sum: an operator in the gutter, the part, its amount. */
function SumLine({ op, label, amount, total }: { op?: string; label: string; amount: number; total?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-2 text-body tabular-nums", total && "mt-1 border-t border-border pt-1")}>
      <span aria-hidden className="w-2.5 flex-none font-mono text-muted-foreground">{op}</span>
      <span className={cn("min-w-0 flex-1 truncate", total ? "text-foreground" : "text-muted-foreground")}>{label}</span>
      <span className={cn("flex-none font-mono", total ? "font-semibold text-foreground" : "text-foreground")}>{dag(amount)}</span>
    </div>
  );
}

/** THE QUEUE AS A SUM (user, 2026-12-07: the rows "all look the same", and the split bar the holding
 *  already draws was not to be repeated): Principal plus Rewards, ruled off, the queue's total under
 *  them — how the two parts make the whole, written the way a sum is. */
function QueueSum({ principal, rewards }: { principal: number; rewards: number }) {
  return (
    <div className="mt-1.5">
      <SumLine label="Principal" amount={principal} />
      <SumLine op="+" label="Rewards" amount={rewards} />
      <SumLine op="=" label="Waiting to unstake" amount={principal + rewards} total />
    </div>
  );
}

/** THE UNBONDING QUEUE: how many wait, their principal and rewards, Community's share of it, and the
 *  next payouts — timed by the epoch's measured length, else "at epoch N". */
export function UnbondingQueue({ queue, epochNow, secondsPerEpoch, community }: {
  queue: readonly Unbonding[] | null; epochNow: number | null; secondsPerEpoch: number | null; community: UnbondingFigure | null;
}) {
  if (queue == null) {
    return (
      <>
        <SectionLabel label="Unstake queue" className="mt-3" />
        <FactGroup className="mt-1.5"><Fact label="Withdrawals">{NO_QUEUE}</Fact></FactGroup>
      </>
    );
  }
  const t = unbondingTotals(queue);
  const next = nextPayouts(queue, epochNow, secondsPerEpoch, NEXT_PAYOUTS);
  const whole = t.principal + t.rewards;
  const mine = community ? communityShare(community, whole) : null;
  return (
    <>
      <SectionLabel label="Unstake queue" className="mt-3" />
      <QueueSum principal={t.principal} rewards={t.rewards} />
      <FactGroup className="mt-2.5">
        <Fact label="Withdrawals">{t.count.toLocaleString()}</Fact>
        {mine != null && <Fact label="Community's share">{mine}</Fact>}
      </FactGroup>
      {next.length > 0 && <NextPayouts next={next} />}
    </>
  );
}

/** Community's unstake queue, read in the card's name (the unbonding queue and the epochs that time it). */
export function CommunityUnstakes({ holders }: { holders: HolderPartition | null }) {
  const { epochs, queue } = useSupplyStaking("Vessel card");
  return (
    <UnbondingQueue
      queue={queue}
      epochNow={epochs.now}
      secondsPerEpoch={epochs.secondsPerEpoch}
      community={holders ? unbondingByGroup(holders, queue).community : null}
    />
  );
}
