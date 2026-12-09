"use client";

import { Fact, FactGroup, SectionLabel } from "@/components/inspector/parts";
import { NoSignalDot } from "@/components/state/StateAtoms";
import { useUnstakes } from "@/components/useUnstakes";
import { cn } from "@/lib/utils";
import { queueOfGroup, type HolderPartition } from "@/src/data/holderGroups";
import { unbondingTotals, type Unbonding } from "@/src/data/unbonding";
import { dagAmount } from "@/src/util/format";

// THE UNSTAKE QUEUE ON COMMUNITY'S HOLDERS CARD (2026-12-03; the live window's staking lines left the
// card, user 2026-12-07: "Remove 'live window' and related staking activity; keep the unstake queue";
// then its next payouts, same day: "Remove the 'next to unstake' section entirely (users can go to
// dagscan.io which provides much better insights, my focus is on 3d viz)"). DAGScan's unbonding queue
// (`useUnstakes`) written as a SUM (user, same day: the rows "all look the same"; "don't repeat the same
// visual … as for addresses") — Principal plus Issued rewards ("to keep the naming consistent, we're
// showing issued on the scene"), ruled off, the total under them — then how many withdrawals wait.
// Community's share of the queue is not stated ("always 100%, perhaps useful as a test but not to show
// the user"). THE QUEUE IS COMMUNITY'S OWN (2026-12-09): only the entries whose source the partition
// places in Community (`holderGroups.queueOfGroup`) — a named or locked wallet's withdrawal is not
// Community's; a named holder's own unbonding is its card's "Unstaking", from its wallets' stake reads.
// With DAGScan's labels down (`labelsOk` false) the partition folds the exchanges', the bridge's and Team
// Foundation's wallets into Community, and so does this queue — their withdrawals are then Community's,
// as their balances are; the card's own "Labels: unavailable" fact (`VesselBody`'s `CommunityFacts`, above
// this section) states that fold once for the whole card (review, 2026-12-09). The scene's unbonding band
// on Community's staked tank reads the same sum (`holderCards.unbondingByGroup`).
// Rule 10: a queue not read is NO SIGNAL, never an empty sum; before the holder pass lands the queue
// cannot be placed, and says "reading…". The card names DAGScan once, at its foot (`SourceCredit`).

const NO_QUEUE = (
  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
    <NoSignalDot />
    Queue not read
  </span>
);

/** One line of the queue's sum: an operator in the gutter, the part, its amount. */
function SumLine({ op, label, amount, total }: { op?: string; label: string; amount: number; total?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-2 text-body tabular-nums", total && "mt-1 border-t border-border pt-1")}>
      <span aria-hidden className="w-2.5 flex-none font-mono text-muted-foreground">{op}</span>
      <span className={cn("min-w-0 flex-1 truncate", total ? "text-foreground" : "text-muted-foreground")}>{label}</span>
      <span className={cn("flex-none font-mono", total ? "font-semibold text-foreground" : "text-foreground")}>{dagAmount(amount)}</span>
    </div>
  );
}

/** THE UNBONDING QUEUE: its principal and issued rewards summed, and how many withdrawals wait.
 *  `placing`: the queue was read but its sources cannot be placed yet (no holder pass). */
export function UnbondingQueue({ queue, placing = false }: { queue: readonly Unbonding[] | null; placing?: boolean }) {
  if (queue == null || placing) {
    return (
      <>
        <SectionLabel label="Unstake queue" className="mt-3" />
        <FactGroup className="mt-1.5">
          <Fact label="Withdrawals">{queue == null ? NO_QUEUE : <span className="text-muted-foreground">reading…</span>}</Fact>
        </FactGroup>
      </>
    );
  }
  const t = unbondingTotals(queue);
  return (
    <>
      <SectionLabel label="Unstake queue" className="mt-3" />
      <div className="mt-1.5">
        <SumLine label="Principal" amount={t.principal} />
        <SumLine op="+" label="Issued rewards" amount={t.rewards} />
        <SumLine op="=" label="Waiting to unstake" amount={t.principal + t.rewards} total />
      </div>
      <FactGroup className="mt-2.5">
        <Fact label="Withdrawals">{t.count.toLocaleString()}</Fact>
      </FactGroup>
    </>
  );
}

/** Community's unstake queue, read in the card's name: the entries whose source is Community's. */
export function CommunityUnstakes({ holders }: { holders: HolderPartition | null }) {
  const queue = useUnstakes("Vessel card");
  return <UnbondingQueue queue={queue && holders ? queueOfGroup(holders, queue, "community") : queue} placing={queue != null && holders == null} />;
}
