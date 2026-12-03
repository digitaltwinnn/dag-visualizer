"use client";

import { Empty, Fact, FactGroup, Foot, FootRow, SectionLabel } from "@/components/inspector/parts";
import { Note } from "@/components/inspector/supplyCards/holderParts";
import { NoSignalDot, NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import { useSupplyStaking } from "@/components/useSupplyStaking";
import type { HolderPartition } from "@/src/data/holderGroups";
import type { HolderGroup } from "@/src/data/supplyFacts";
import { etaWords, nextPayouts, stakingIdle, type GroupStaking, type StakingWindow } from "@/src/data/supplyStaking";
import { windowNote } from "@/src/data/supplyWindow";
import { unbondingTotals, type Unbonding } from "@/src/data/unbonding";
import { compactDag, midHash } from "@/src/util/format";

// THE STAKING PARTS (2026-12-03, Task 18): what the live window's staking events say, as the staked
// tank's, the "none staked" plate's and the valve pair's cards state it — one window
// (`useSupplyStaking`, over `useSupplyWindow`), one placement (`holderCards.tankPlacement`). Rule 10:
// no holders reading is "wallets not read yet", DAGScan's labels unavailable is "Labels unavailable",
// no landed read is the stars; a sum over reads that did not all land is a floor ("at least") with the
// window note; a payout figure is always a floor (the queue lists pending withdrawals only,
// `supplyStaking.ts`), and with the queue unread the payouts say "Queue not read" (NO SIGNAL) while
// every other line keeps running. A line at zero is omitted; all zero is one sentence with the
// window's start.

/** The by-validator list's length before "and N more". */
const TOP_VALIDATORS = 5;
/** The next payouts the queue section lists. */
const NEXT_PAYOUTS = 3;

const dag = (v: number, floor: boolean) => `${floor ? "at least " : ""}${compactDag(v)} $DAG`;
const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const UNAVAILABLE = <span className="text-muted-foreground">Labels unavailable</span>;
const NO_QUEUE = (
  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
    <NoSignalDot />
    Queue not read
  </span>
);

/** "3 started: 12.4K $DAG, 1 amount not known" — the queue's amounts where it names the withdrawal. */
function withdrawalWords(g: GroupStaking["withdrawals"], floor: boolean): string {
  const head = `${g.count.toLocaleString()} started`;
  if (g.unknown === g.count) return `${head}, amount not known`;
  const unknown = g.unknown > 0 ? `, ${g.unknown.toLocaleString()} amount not known` : "";
  return `${head}: ${dag(g.amount, floor)}${unknown}`;
}

/** One group's window lines, each omitted at zero; null when every line is zero. */
function StakingLines({ g, floor, queueRead }: { g: GroupStaking; floor: boolean; queueRead: boolean }) {
  const names = useNodeNames().names;
  const nodes = g.delegations.byNode;
  const more = nodes.length - TOP_VALIDATORS;
  return (
    <FactGroup className="mt-1.5">
      {g.locks.count > 0 && <Fact label="Locked">{`${count(g.locks.count, "lock", "locks")}, ${dag(g.locks.amount, floor)}`}</Fact>}
      {g.collateral.count > 0 && <Fact label="Collateral locked">{`${count(g.collateral.count, "lock", "locks")}, ${dag(g.collateral.amount, floor)}`}</Fact>}
      {g.delegations.count > 0 && <Fact label="Delegated">{`${count(g.delegations.count, "delegation", "delegations")}, ${dag(g.delegations.amount, floor)}`}</Fact>}
      {nodes.slice(0, TOP_VALIDATORS).map((n) => (
        <Fact key={n.node} label={<span className="pl-3">{nodeName(names, { id: n.node }) ?? <span className="font-mono">{midHash(n.node, 14)}</span>}</span>}>
          {dag(n.amount, floor)}
        </Fact>
      ))}
      {more > 0 && <Fact label={<span className="pl-3">{`and ${more.toLocaleString()} more`}</span>}>{" "}</Fact>}
      {g.withdrawals.count > 0 && <Fact label="Withdrawals">{withdrawalWords(g.withdrawals, floor)}</Fact>}
      {g.payouts && g.payouts.count > 0 && <Fact label="Paid out">{`${g.payouts.count.toLocaleString()}, ${dag(g.payouts.amount, true)}`}</Fact>}
      {!queueRead && <Fact label="Paid out">{NO_QUEUE}</Fact>}
    </FactGroup>
  );
}

/** THE WINDOW'S STAKING FOR ONE GROUP, under a heading. `idle` is the sentence for an all-zero window
 *  ("No staking activity since", "Idle since"); `quiet` leaves an all-zero window unsaid (the plate's
 *  card keeps its own words then). */
export function StakingWindowSection({
  w, group, queueRead, idle = "No staking activity since", quiet = false,
}: {
  w: StakingWindow | "labels" | null; group: HolderGroup; queueRead: boolean; idle?: string; quiet?: boolean;
}) {
  const label = "Over the live window";
  if (w === "labels") return quiet ? null : <FactGroup className="mt-2.5"><Fact label={label}>{UNAVAILABLE}</Fact></FactGroup>;
  if (w == null) return quiet ? null : <FactGroup className="mt-2.5"><Fact label={label}><Empty why="Wallets not read yet" /></Fact></FactGroup>;
  if (w.read === 0 || w.since == null) return quiet ? null : <FactGroup className="mt-2.5"><Fact label={label}><NodeStars count={3} /></Fact></FactGroup>;
  const g = w.byGroup[group];
  const still = stakingIdle(g);
  if (still && quiet) return null;
  const note = windowNote(w);
  return (
    <>
      <SectionLabel label={label} className="mt-3" />
      {still ? (
        <>
          <Note>{idle} <Stamp ms={w.since} /></Note>
          {!queueRead && <FactGroup className="mt-1.5"><Fact label="Paid out">{NO_QUEUE}</Fact></FactGroup>}
        </>
      ) : (
        <StakingLines g={g} floor={!w.complete} queueRead={queueRead} />
      )}
      {note && <Note>{note}</Note>}
    </>
  );
}

/** THE UNBONDING QUEUE (Community staked): how many wait, their principal and rewards, and the next
 *  payouts — timed by the epoch's length the window's own reads measure, else by their end epoch. */
export function UnbondingQueue({ queue, epochNow, secondsPerEpoch }: { queue: readonly Unbonding[] | null; epochNow: number | null; secondsPerEpoch: number | null }) {
  if (queue == null) {
    return (
      <>
        <SectionLabel label="Unbonding queue" className="mt-3" />
        <FactGroup className="mt-1.5"><Fact label="Withdrawals">{NO_QUEUE}</Fact></FactGroup>
      </>
    );
  }
  const t = unbondingTotals(queue);
  const next = nextPayouts(queue, epochNow, secondsPerEpoch, NEXT_PAYOUTS);
  return (
    <>
      <SectionLabel label="Unbonding queue" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Withdrawals">{t.count.toLocaleString()}</Fact>
        <Fact label="Principal">{dag(t.principal, false)}</Fact>
        <Fact label="Rewards">{dag(t.rewards, false)}</Fact>
      </FactGroup>
      {next.length > 0 && (
        <>
          <SectionLabel label="Next payouts" className="mt-3" />
          <FactGroup className="mt-1.5">
            {next.map((p, i) => (
              <Fact key={`${p.endEpoch}-${i}`} label={p.inMs != null ? etaWords(p.inMs) : `epoch ${p.endEpoch.toLocaleString()}`}>{dag(p.amount, false)}</Fact>
            ))}
          </FactGroup>
        </>
      )}
    </>
  );
}

/** The credit the queue's card carries (the spec's "Queue: DAGScan"). */
export function QueueCredit() {
  return (
    <Foot>
      <FootRow label="Queue" value="DAGScan" mono={false} />
    </Foot>
  );
}

/** A staked tank's or a plate's staking section: the window's lines and, on Community staked, the
 *  unbonding queue. The hook holds the global, exact and unbonding-queue feeds in the card's name. */
export function StakedTankStaking({ group, holders, plate }: { group: HolderGroup; holders: HolderPartition | null; plate: boolean }) {
  const { w, epochs, queue } = useSupplyStaking("Vessel card", holders);
  return (
    <>
      <StakingWindowSection w={w} group={group} queueRead={queue != null} quiet={plate} />
      {group === "community" && <UnbondingQueue queue={queue} epochNow={epochs.now} secondsPerEpoch={epochs.secondsPerEpoch} />}
    </>
  );
}

/** A valve pair's staking: the same window lines for its group, "Idle since" when all zero. */
export function ValveStaking({ group, holders }: { group: HolderGroup; holders: HolderPartition | null }) {
  const { w, queue } = useSupplyStaking("Flow card", holders);
  return <StakingWindowSection w={w} group={group} queueRead={queue != null} idle="Idle since" />;
}
