"use client";

import type { ReactNode } from "react";
import { Empty, Fact, FactGroup, Foot, FootRow, SectionLabel } from "@/components/inspector/parts";
import { DagscanLink, Note } from "@/components/inspector/supplyCards/holderParts";
import { NoSignalDot, NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import { useSupplyStaking } from "@/components/useSupplyStaking";
import { unbondingByGroup, type UnbondingFigure } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import type { HolderGroup, LiquidTank } from "@/src/data/supplyFacts";
import { boundWords } from "@/src/data/supplyStocks";
import { etaWords, nextPayouts, stakingIdle, usesQueue, type GroupStaking, type StakingWindow } from "@/src/data/supplyStaking";
import { windowNote } from "@/src/data/supplyWindow";
import { unbondingTotals, type Unbonding } from "@/src/data/unbonding";
import { compactDag, midHash } from "@/src/util/format";

// THE STAKING PARTS (2026-12-03, Task 18): what the live window's staking events say, as the staked
// tank's, the "none staked" plate's and the valve pair's cards state it — one window
// (`useSupplyStaking`, over `useSupplyWindow`), one placement (`holderCards.tankPlacement`). Rule 10:
// no holders reading is "wallets not read yet", DAGScan's labels unavailable is "Labels unavailable",
// no landed read is the stars; an incomplete window carries the window note. Every line is the
// snapshots' own record, an unlock and an unstake's rewards included (`supplyStaking.ts`); only a
// withdrawal's amount is the queue's. A line at zero is omitted; all zero is one sentence with the
// window's start.
//
// THE CREDITS RIDE THE SECTION, so a card cannot state a DAGScan-derived figure without them: "Queue:
// DAGScan" wherever a figure came from the unbonding queue (a withdrawal's amount, the queue
// section — `usesQueue`), "Labels: DAGScan" where the card's group rests on DAGScan's labels (the
// caller's `labels`, from `holderParts.LABEL_CREDITED`). One foot, last in the card.

/** The by-validator list's length before "and N more". */
const TOP_VALIDATORS = 5;
/** The next payouts the queue section lists. */
const NEXT_PAYOUTS = 3;

const dag = (v: number) => `${compactDag(v)} $DAG`;
/** A count as a staking line states it ("3 locks"). */
const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** One staking line: its count and its amount. */
const line = (n: number, one: string, many: string, amount: number) => `${count(n, one, many)}, ${dag(amount)}`;
const UNAVAILABLE = <span className="text-muted-foreground">Labels unavailable</span>;
const NO_QUEUE = (
  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
    <NoSignalDot />
    Queue not read
  </span>
);

/** "3 started: 12.4K $DAG, 1 amount not known" — the queue's amounts where it names the withdrawal. */
function withdrawalWords(g: GroupStaking["withdrawals"]): string {
  const head = count(g.count, "started", "started");
  if (g.unknown === g.count) return `${head}, amount not known`;
  const unknown = g.unknown > 0 ? `, ${g.unknown.toLocaleString()} amount not known` : "";
  return `${head}: ${dag(g.amount)}${unknown}`;
}

/** One group's window lines, each omitted at zero. */
function StakingLines({ g }: { g: GroupStaking }) {
  const names = useNodeNames().names;
  const nodes = g.delegations.byNode;
  const more = nodes.length - TOP_VALIDATORS;
  return (
    <FactGroup className="mt-1.5">
      {g.locks.count > 0 && <Fact label="Locked">{line(g.locks.count, "lock", "locks", g.locks.amount)}</Fact>}
      {g.collateral.count > 0 && <Fact label="Collateral locked">{line(g.collateral.count, "lock", "locks", g.collateral.amount)}</Fact>}
      {g.collateralWithdrawals > 0 && <Fact label="Collateral withdrawn">{`${g.collateralWithdrawals.toLocaleString()} ${g.collateralWithdrawals === 1 ? "withdrawal" : "withdrawals"}`}</Fact>}
      {g.delegations.count > 0 && <Fact label="Delegated">{line(g.delegations.count, "delegation", "delegations", g.delegations.amount)}</Fact>}
      {nodes.slice(0, TOP_VALIDATORS).map((n) => (
        <Fact key={n.node} label={<span className="pl-3">{nodeName(names, { id: n.node }) ?? <span className="font-mono">{midHash(n.node, 14)}</span>}</span>}>
          {dag(n.amount)}
        </Fact>
      ))}
      {more > 0 && <Fact label={<span className="pl-3">{`and ${more.toLocaleString()} more`}</span>}>{" "}</Fact>}
      {g.withdrawals.count > 0 && <Fact label="Withdrawals">{withdrawalWords(g.withdrawals)}</Fact>}
      {g.unlocks.count > 0 && <Fact label="Unlocked">{line(g.unlocks.count, "unlock", "unlocks", g.unlocks.amount)}</Fact>}
      {g.rewardsPaid.count > 0 && <Fact label="Unstake rewards paid">{line(g.rewardsPaid.count, "payment", "payments", g.rewardsPaid.amount)}</Fact>}
    </FactGroup>
  );
}

/** The DAGScan credits a staking section carries, in one foot. */
function StakingCredits({ queue, labels }: { queue: boolean; labels: boolean }) {
  if (!queue && !labels) return null;
  return (
    <Foot>
      {queue && <FootRow label="Queue" value={<DagscanLink />} mono={false} />}
      {labels && <FootRow label="Labels" value={<DagscanLink />} mono={false} />}
    </Foot>
  );
}

/** THE WINDOW'S STAKING FOR ONE GROUP, under a heading, then `after` (the queue section) and the credit
 *  foot. `idle` is the sentence for an all-zero window ("No staking activity since", "Idle since");
 *  `tank` reads one container's own lines in place of its group's;
 *  `quiet` leaves the window unsaid unless it holds something (the plate's card keeps its own words);
 *  `queueShown` says `after` states the queue's figures; `labels` that the group rests on DAGScan's labels. */
export function StakingWindowSection({
  w, group, tank, idle = "No staking activity since", quiet = false, after, queueShown = false, labels = false,
}: {
  w: StakingWindow | "labels" | null; group: HolderGroup; tank?: LiquidTank; idle?: string; quiet?: boolean;
  after?: ReactNode; queueShown?: boolean; labels?: boolean;
}) {
  const label = "Staking over the live window";
  let body: ReactNode = null;
  let fromQueue = queueShown;
  if (w === "labels") body = quiet ? null : <FactGroup className="mt-2.5"><Fact label={label}>{UNAVAILABLE}</Fact></FactGroup>;
  else if (w == null) body = quiet ? null : <FactGroup className="mt-2.5"><Fact label={label}><Empty why="Wallets not read yet" /></Fact></FactGroup>;
  else if (w.read === 0 || w.since == null) body = quiet ? null : <FactGroup className="mt-2.5"><Fact label={label}><NodeStars count={3} /></Fact></FactGroup>;
  else {
    const g = tank ? w.byTank[tank] : w.byGroup[group];
    const still = stakingIdle(g);
    fromQueue ||= usesQueue(g);
    const note = windowNote(w);
    if (!(still && quiet)) {
      body = (
        <>
          <SectionLabel label={label} className="mt-3" />
          {still ? (
            <Note>{idle} <Stamp ms={w.since} /></Note>
          ) : (
            <StakingLines g={g} />
          )}
          {note && <Note>{note}</Note>}
        </>
      );
    }
  }
  return (
    <>
      {body}
      {after}
      <StakingCredits queue={fromQueue} labels={labels} />
    </>
  );
}

/** Community's own unbonding (`holderCards.unbondingByGroup`): "at most" while named wallets' stake is
 *  unread (their entries are still in it), "readings disagree" when the named groups exceed the queue. */
function communityUnbonding(f: UnbondingFigure): ReactNode {
  if (f.disagree) return <span className="text-muted-foreground">readings disagree</span>;
  if (f.amount == null) return null;
  return boundWords(f, `${compactDag(f.amount)} $DAG`);
}

/** THE UNBONDING QUEUE (Community staked): how many wait, their principal and rewards, Community's share
 *  of it, and the next payouts — timed by the epoch's length the window's own reads measure, else "at
 *  epoch N". */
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
  const mine = community ? communityUnbonding(community) : null;
  return (
    <>
      <SectionLabel label="Unstake queue" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Withdrawals">{t.count.toLocaleString()}</Fact>
        <Fact label="Principal">{dag(t.principal)}</Fact>
        <Fact label="Rewards">{dag(t.rewards)}</Fact>
        {mine != null && <Fact label="Community's">{mine}</Fact>}
      </FactGroup>
      {next.length > 0 && (
        <>
          <SectionLabel label="Next to unstake" className="mt-3" />
          <FactGroup className="mt-1.5">
            {next.map((p, i) => (
              <Fact key={`${p.endEpoch}-${i}`} label={p.inMs != null ? etaWords(p.inMs) : `at epoch ${p.endEpoch.toLocaleString()}`}>{dag(p.amount)}</Fact>
            ))}
          </FactGroup>
        </>
      )}
    </>
  );
}

/** A staked tank's or a plate's staking section: the window's lines and, on Community staked, the
 *  unbonding queue, then the credits. The hook holds the global, exact and unbonding-queue feeds in
 *  the card's name. */
export function StakedTankStaking({ group, tank, holders, plate, labels }: { group: HolderGroup; tank?: LiquidTank; holders: HolderPartition | null; plate: boolean; labels: boolean }) {
  const { w, epochs, queue } = useSupplyStaking("Vessel card", holders);
  const community = group === "community";
  const queueSection = community ? (
    <UnbondingQueue queue={queue} epochNow={epochs.now} secondsPerEpoch={epochs.secondsPerEpoch} community={holders ? unbondingByGroup(holders, queue).community : null} />
  ) : undefined;
  return <StakingWindowSection w={w} group={group} tank={tank} quiet={plate} after={queueSection} queueShown={community && queue != null} labels={labels} />;
}
