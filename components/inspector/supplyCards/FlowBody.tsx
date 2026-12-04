"use client";

import { useMemo } from "react";
import { Empty, Fact, FactGroup, FOOT_HASH, FootRow } from "@/components/inspector/parts";
import { networkMark } from "@/components/explorer/nodeRow";
import { BusCrossings } from "@/components/inspector/supplyCards/TransferParts";
import { ValveStaking } from "@/components/inspector/supplyCards/StakingParts";
import { LABEL_CREDITED } from "@/components/inspector/supplyCards/holderParts";
import { useSupplyTransfers } from "@/components/useSupplyTransfers";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import type { HolderPartition } from "@/src/data/holderGroups";
import { feesByLine } from "@/src/data/supplyEvents";
import { windowAmount, windowNote } from "@/src/data/supplyWindow";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import Stamp from "@/components/Stamp";
import { NodeStars } from "@/components/state/StateAtoms";
import { feePayerFacts } from "@/src/data/holderCards";
import { flowEnds, plantName } from "@/src/data/plantNames";
import type { HolderGroup, MintClass } from "@/src/data/supplyFacts";
import { UNLISTED_FEE_LINE, feeNetOf, type PipeId, type PlantId } from "@/src/engine/domain/plantLayout";
import { compactDag, midHash } from "@/src/util/format";

// THE FLOW BODY (2026-12-02, the Supply view's cards): a mint drop, a fee line, a valve pair (whose body
// is its group's staking over the live window, `StakingParts`) or the transfer bus (whose body is the
// window's crossings, `TransferParts`) — where it runs, from → to, read off the layout (`flowEnds`, the plant's one home for
// its words; a valve pair states both directions). A fee line states what it burned and a drop what
// it minted over the live window, from the same reads the Inflow and outflow card folds (the one
// window hook): "at least" while the window is incomplete, the stars before any read, a measured
// zero as "Nothing … since <time>" (rule 10).
//
// A FEE LINE ALSO NAMES ITS PAYER (the protocol charges a snapshot's fee to the network's OWNER
// wallet; its STAKING wallet's balance sets the discount — `src/data/supplyEvents.ts`). A network whose
// owner wallet is not read is counted in Community, and says so. The transfers' line is paid by each
// transfer's sender; the unlisted networks' by each network's own owner wallet, which is not read.

const FEE_RATE = "0.001 $DAG per KB before the staking discount";
const percent = (v: number) => `${(v * 100).toLocaleString(undefined, { maximumFractionDigits: v < 0.1 ? 1 : 0 })}%`;

/** The transfer bus: the window's crossings, largest first (the "from → to" is each row's own). */
function BusBody({ holders }: { holders: HolderPartition | null }) {
  const w = useSupplyTransfers("Flow card", holders);
  return <BusCrossings w={w} />;
}

/** A valve pair: between its group's liquid and staked tanks, both ways, then its window. */
function ValveBody({ group, holders }: { group: HolderGroup; holders: HolderPartition | null }) {
  const name = plantName(group);
  const labels = holders?.labelsOk === true && LABEL_CREDITED.has(`valve.${group}`);
  return (
    <>
      <FactGroup>
        <Fact label="Between">{`${name} ↔ ${name} staked`}</Fact>
      </FactGroup>
      <ValveStaking group={group} holders={holders} labels={labels} />
    </>
  );
}

/** A drop's or a fee line's amount over the window; `Fees` for a fee line, `Minted` for a drop. */
function WindowAmountFact({ id }: { id: PlantId }) {
  const { ticks, exact, w } = useSupplyWindow("Flow card");
  const lines = useMemo(() => feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }), [ticks, exact]);
  const drop = id.slice(0, 5) === "drop.";
  const amount = drop ? w.mintedByClass[id.slice(5) as MintClass] : (lines.get(id as PipeId) ?? 0);
  const label = drop ? "Minted" : "Fees";
  const a = windowAmount(amount, w);
  if (a.state === "absent") return <Fact label={label}><NodeStars count={3} /></Fact>;
  if (a.state === "zero") return <Fact label={label}>{drop ? "Nothing minted" : "No fees"} since <Stamp ms={a.since} /></Fact>;
  const note = windowNote(w);
  return (
    <>
      <Fact label={label}>{`${compactDag(a.amount)} $DAG`}</Fact>
      {note && <Fact label="Read">{note}</Fact>}
    </>
  );
}

export default function FlowBody({ id }: { id: PlantId }) {
  const net = feeNetOf(id);
  const listed = net != null && net !== "dag" && id !== UNLISTED_FEE_LINE;
  const valve = id.slice(0, 6) === "valve." ? (id.slice(6) as HolderGroup) : null;
  const supply = useSupplyStocks("Flow card", listed || id === "bus" || valve != null);
  const facts = listed && supply?.holders ? feePayerFacts(supply.holders, net) : null;
  const community = listed && facts?.owner == null;
  const name = listed ? networkMark(net).label : null;
  if (id === "bus") return <BusBody holders={supply?.holders ?? null} />;
  if (valve) return <ValveBody group={valve} holders={supply?.holders ?? null} />;
  return (
    <FactGroup>
      {flowEnds(id, { community }).map((e) => (
        <Fact key={e.label} label={e.label}>{`${e.from} → ${e.to}`}</Fact>
      ))}
      {id === "fee.transfers" && <Fact label="Paid by">The sender of each transfer</Fact>}
      {id === UNLISTED_FEE_LINE && <Fact label="Paid by">Each network&apos;s own owner wallet, not read</Fact>}
      {listed && (
        <>
          <Fact label="Paid by">
            {supply?.holders == null ? <Empty why="Wallets not read yet" /> : facts?.owner ? `${name}'s owner wallet` : "Owner wallet not read, counted in Community"}
          </Fact>
          {facts?.owner && <FootRow label="Owner" value={midHash(facts.owner, FOOT_HASH)} copy={facts.owner} copyName={`${name} owner wallet`} />}
          <Fact label="Fee">{FEE_RATE}</Fact>
          {facts?.staking && (
            <Fact label="Staking discount">
              {facts.staking.discount == null
                ? <Empty why="Staking wallet not read" />
                : `${percent(facts.staking.discount)} off, staking wallet holds ${compactDag(facts.staking.balance ?? 0)} $DAG`}
            </Fact>
          )}
        </>
      )}
      {(id === "fee.transfers" || id === UNLISTED_FEE_LINE) && <Fact label="Fee">{FEE_RATE}</Fact>}
      <WindowAmountFact id={id} />
    </FactGroup>
  );
}
