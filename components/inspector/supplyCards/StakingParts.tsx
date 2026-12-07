"use client";

import { CARD_TABLE, CUT_ROW, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_HEAD, TABLE_ROW, figWidth, nameWidth } from "@/components/inspector/parts";
import { NoSignalDot } from "@/components/state/StateAtoms";
import { useSupplyStaking } from "@/components/useSupplyStaking";
import { cn } from "@/lib/utils";
import { etaWords, nextPayouts, type ComingPayout } from "@/src/data/supplyStaking";
import { unbondingTotals, type Unbonding } from "@/src/data/unbonding";
import { compactDag, midHash } from "@/src/util/format";

// THE UNSTAKE QUEUE ON COMMUNITY'S HOLDERS CARD (2026-12-03; the live window's staking lines left the
// card, user 2026-12-07: "Remove 'live window' and related staking activity; keep the unstake queue &
// next to unstake"). DAGScan's unbonding queue (`useSupplyStaking`): how many wait, their principal and
// rewards, then the next payouts as a card table — when, whose, how much
// (user, same day: the "≈ in 32 h" rows "look very ugly", "design the row"). Rule 10: a queue not
// read is NO SIGNAL, never an empty list. The card names DAGScan once, at its foot (`SourceCredit`).
// The queue's parts read as ONE whole (user, same day: "principal, rewards and communities rows all
// look the same; cant you show the relation between the rows better?"; then "don't repeat the same
// visual … as for addresses, try something else"): the queue is written as a SUM — Principal plus
// Rewards, ruled off, the total under them. Community's share of the queue is not stated (user, same day: it is "always
// 100%, perhaps useful as a test but not to show the user" — the named groups' wallets do not unstake).

/** The next payouts the queue section lists. */
const NEXT_PAYOUTS = 3;

const dag = (v: number) => `${compactDag(v)} $DAG`;
const NO_QUEUE = (
  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
    <NoSignalDot />
    Queue not read
  </span>
);

/** When a payout releases: "32 hours" (under the head "In"; "In about" made the column wider than
 *  its rows, user 2026-12-07: "too wide for the contents") while the epoch's length is
 *  measured, else its epoch. */
const whenOf = (p: ComingPayout): string => (p.inMs != null ? etaWords(p.inMs) : `at epoch ${p.endEpoch.toLocaleString()}`);

/** The table head's type (`TABLE_HEAD`'s own size, set on the words rather than the grid). */
const HEAD_TYPE = "[font-size:calc(var(--text-label)*0.86)]";

/** The next payouts as the cards' table: when (the estimate in words), the wallet, the amount. */
function NextPayouts({ next }: { next: readonly ComingPayout[] }) {
  const whens = next.map(whenOf);
  return (
    <>
      <SectionLabel label="Next to unstake" className="mt-3" />
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(next.map((p) => compactDag(p.amount)), "$DAG"), ...nameWidth(whens) }}>
        {/* The wallet column reads LEFT, beside the time it pays out at — right-aligned it left a gap the
            width of the card between the two (user, 2026-12-07: the column "too wide for the contents"). */}
        {/* The grid keeps the rows' type size, so its `ch`-sized columns match theirs; only the words shrink. */}
        <div aria-hidden className={cn(CUT_ROW, TABLE_HEAD)} style={{ fontSize: "inherit" }}>
          <span className={cn(HEAD_TYPE, "min-w-0 truncate")}>In</span>
          <span className={cn(HEAD_TYPE, "min-w-0 truncate")}>Wallet</span>
          <span className={cn(HEAD_TYPE, "justify-self-end whitespace-nowrap text-right")}>$DAG</span>
        </div>
        {next.map((p, i) => (
          <div key={`${p.source}-${p.endEpoch}-${i}`} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{whens[i]}</span>
            <span className="min-w-0 truncate font-mono text-foreground-dim">{midHash(p.source, 8)}</span>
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
      <SumLine op="+" label="Issued rewards" amount={rewards} />
      <SumLine op="=" label="Waiting to unstake" amount={principal + rewards} total />
    </div>
  );
}

/** THE UNBONDING QUEUE: how many wait, their principal and rewards, and the
 *  next payouts — timed by the epoch's measured length, else "at epoch N". */
export function UnbondingQueue({ queue, epochNow, secondsPerEpoch }: {
  queue: readonly Unbonding[] | null; epochNow: number | null; secondsPerEpoch: number | null;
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
  return (
    <>
      <SectionLabel label="Unstake queue" className="mt-3" />
      <QueueSum principal={t.principal} rewards={t.rewards} />
      <FactGroup className="mt-2.5">
        <Fact label="Withdrawals">{t.count.toLocaleString()}</Fact>
      </FactGroup>
      {next.length > 0 && <NextPayouts next={next} />}
    </>
  );
}

/** Community's unstake queue, read in the card's name (the unbonding queue and the epochs that time it). */
export function CommunityUnstakes() {
  const { epochs, queue } = useSupplyStaking("Vessel card");
  return (
    <UnbondingQueue
      queue={queue}
      epochNow={epochs.now}
      secondsPerEpoch={epochs.secondsPerEpoch}
    />
  );
}
