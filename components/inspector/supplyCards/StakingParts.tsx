"use client";

import { Fact, FactGroup } from "@/components/inspector/parts";
import { NoSignalDot } from "@/components/state/StateAtoms";
import { useUnstakes } from "@/components/useUnstakes";
import { communityStake } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { dagAmount } from "@/src/util/format";

// COMMUNITY'S STAKE ON ITS HOLDERS CARD (2026-12-03; the live window's staking lines left the card,
// user 2026-12-07: "Remove 'live window' and related staking activity; keep the unstake queue"; its
// next payouts the same day: "Remove the 'next to unstake' section entirely (users can go to dagscan.io
// which provides much better insights, my focus is on 3d viz)"; and the queue's own section — its sum
// ruled off, its withdrawal count — folded into the STANDARD staked section on 2026-12-10, user: "use
// the standard we agreed on": Principal, Accruing, Unstaking, the queue being the Unstaking line).
// DAGScan's unbonding queue is `useUnstakes`. Community's share of the queue is not stated ("always
// 100%, perhaps useful as a test but not to show the user"). THE QUEUE IS COMMUNITY'S OWN (2026-12-09): only the entries whose source the partition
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

/** COMMUNITY'S STAKED SECTION — the standard's lines (user, 2026-12-10: the card "has extra 'unstake
 *  queue' section for 'staked'; use the standard we agreed on (when stake is not 0 see 'team
 *  foundation')"), from `holderCards.communityStake`: "Principal and accruing" as ONE exact line (the
 *  delegated total counts both and nothing reads them apart — its header says why), Unstaking
 *  Community's own queue — NO SIGNAL while the queue is not read. Nothing until the tank has a figure;
 *  a tank at zero is the one line "Nothing staked". */
export function CommunityStakeSection({ holders, delegated, staked }: { holders: HolderPartition; delegated: number; staked: number | null }) {
  const queue = useUnstakes("Vessel card");
  if (staked == null) return null;
  if (staked <= 0) return <p className="text-body text-muted-foreground">Nothing staked</p>;
  const s = communityStake(holders, delegated, queue);
  return (
    <FactGroup>
      <Fact label="Principal and accruing">{dagAmount(s.active)}</Fact>
      <Fact label="Unstaking">{s.unstaking == null ? NO_QUEUE : dagAmount(s.unstaking)}</Fact>
    </FactGroup>
  );
}
