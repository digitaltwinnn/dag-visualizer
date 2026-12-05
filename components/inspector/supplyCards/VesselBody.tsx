"use client";

import type { ReactNode } from "react";
import { Empty, Fact, FactGroup, SectionLabel } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { LockedReceived, TransferWindowSection } from "@/components/inspector/supplyCards/TransferParts";
import ManifoldBody from "@/components/inspector/supplyCards/ManifoldBody";
import { StakedTankStaking } from "@/components/inspector/supplyCards/StakingParts";
import { useSupplyTransfers } from "@/components/useSupplyTransfers";
import { MintShare, TeamSentList, TeamSpending } from "@/components/inspector/supplyCards/TeamSent";
import { LABEL_CREDITED, LabelTable, LabelsCredit, MetagraphTable, Note, WalletTable, figureWords, walletsWord } from "@/components/inspector/supplyCards/holderParts";
import { bracketHoldings, bracketTanks, groupStakeAt, groupStaked, exchangeRows, metagraphRows, stakeFacts, tankStakeFacts, tankWallets, unreadOf, unreadWords, type Holdings, type Unread } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { LOCKED_ADDRESSES, STRANDED_STARDUST, type HolderGroup, type LiquidTank } from "@/src/data/supplyFacts";
import { boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import { containerStakeOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { compactDag, midHash } from "@/src/util/format";

// THE VESSEL BODY (2026-12-02, the Supply view's cards): a holder bracket, a tank, Locked or the
// validators' manifold — what it holds. Every amount and share comes from `tankReadings`, the one
// reading the plant's levels, labels and explorer rows are drawn from, and every breakdown from the
// one partition (`src/data/holderCards.ts`), so the card and the scene can never disagree. It states
// only what was read. Rule 10, in four states: a reading not landed is the stars; a tank the readings
// do not name (no source, or folded into Community while DAGScan's labels are unavailable) is the
// dash, "not read yet" — never a 0; a sum over wallets some of which were not read is a floor, "at
// least", with the count not read beside it; a measured zero is stated — a staked plate says "None
// staked" and how many wallets were read for it.
// THREE CARDS (user, 2026-12-04: "a card for each group of holders", "then for each container … combine
// … both liquid + staked"):
//   · a holder group: Owns, Can spend (its liquid tanks), Staked (its staked tank), Share of supply;
//     its own section — Exchanges per exchange, Bridge by label, Metagraphs per network, Community's
//     remainder sentence, its labelled-not-grouped wallets and any disagreement; then its STAKE —
//     principal, accruing, unbonding (a measured zero says "None staked"), the live window's staking
//     (`StakingParts`) and, on Community, the unbonding queue, credited "Queue: DAGScan";
//   · a container (Treasury, Stardust Collective, Team Foundation, Bridge): Owns, Liquid, Staked — its own
//     wallets' stake (`tankStakeFacts`) — and Share of supply, then its wallets by name and what it sent;
//   · Locked: its two kinds, and why neither can move.
// The manifold holds no balance of its own (the spec: "the manifold: none"): `ManifoldBody` states what passed through it.

const NOT_READ = "Not read yet";
const HOLDER_BRACKETS: ReadonlySet<string> = new Set<HolderGroup>(["team", "exchanges", "metagraphs", "community"]);
/** A key-derived address: "DAG", a check digit and 36 characters of the key's hash (`address.scala`). */
const KEY_ADDRESS_LEN = 40;
const FROZEN = LOCKED_ADDRESSES.length - 1;
const stars = <NodeStars count={3} />;
const dag = (v: number) => `${compactDag(v)} $DAG`;

/** The parts that rest on DAGScan's labels alone: with the labels unavailable they are off the stage,
 *  and their cards say why. */
const LABEL_BORNE: ReadonlySet<string> = new Set(["exchanges", "liq.foundation", "liq.exchanges", "liq.bridge", "stk.exchanges", "stk.bridge", "stk.foundation"]);
/** A wallet pass older than the stocks by more than this is dated on the card. */
const HOLDERS_STALE_MS = 90_000;


export default function VesselBody({ id }: { id: PlantId }) {
  const supply = useSupplyStocks("Vessel card", id !== "manifold");
  if (id === "manifold") return <ManifoldBody />;
  const holders = supply?.holders ?? null;
  const readings = tankReadings(supply?.stocks ?? null, holders);
  const credit = holders?.labelsOk === true && LABEL_CREDITED.has(id);
  // Why a part with no reading has none, once the stocks have landed: not read yet, or — for a part
  // that rests on DAGScan's labels — the labels could not be read.
  const absent: ReactNode = supply == null
    ? stars
    : holders && !holders.labelsOk && LABEL_BORNE.has(id)
      ? <span className="text-muted-foreground">Labels unavailable</span>
      : <Empty why={NOT_READ} />;
  // The live window's in and out: a holder bracket's (its tanks, with its "moved within") and a
  // liquid tank's. Staked tanks and Locked move nothing on the bus.
  const bracket = HOLDER_BRACKETS.has(id) ? (id as HolderGroup) : null;
  const busTanks: readonly LiquidTank[] | null = bracket
    ? bracketTanks(bracket).filter((t) => t.slice(0, 4) === "liq.").map((t) => t.slice(4) as LiquidTank)
    : id.slice(0, 4) === "liq." ? [id.slice(4) as LiquidTank] : null;
  const body = HOLDER_BRACKETS.has(id) ? (
    <BracketFacts group={id as HolderGroup} readings={readings} holders={holders} absent={absent} />
  ) : (
    <TankFacts id={id} readings={readings} holders={holders} absent={absent} />
  );
  // The wallets' balances can be older than the stocks beside them (a pass kept while a new one
  // runs, or after one failed): the card says when they were read.
  const walletsAt = holders?.holdersAt ?? null;
  // A group's card ends on its staked tank's staking; a container's stake is in its own facts.
  const stake = bracket ? stakedOf(bracket, readings) : null;
  // A container: its own tank's window, said only when it holds something while nothing is staked.
  const ownStake = containerStakeOf(id);
  const ownRead = ownStake ? readings.get(ownStake) : undefined;
  const own = ownStake ? { tank: id.slice(4) as LiquidTank, plate: ownRead != null && ownRead.amount === 0 && !ownRead.floor } : null;
  const dated = walletsAt != null && supply != null && supply.stocks.at - walletsAt > HOLDERS_STALE_MS;
  return (
    <>
      {body}
      {busTanks && <Transfers holders={holders} tanks={busTanks} within={bracket ?? undefined} />}
      {/* A group's stake: what stands in its staked tank, then (below) the window's staking. */}
      {bracket && holders && stake && (
        <>
          <SectionLabel label="Staked" className="mt-3" />
          <StakeSection group={bracket} holders={holders} plate={stake.plate} />
        </>
      )}
      {id === "locked" && <LockedTransfers holders={holders} />}
      {dated && (
        <FactGroup className="mt-2.5">
          <Fact label="Wallets read"><Stamp ms={walletsAt} /></Fact>
        </FactGroup>
      )}
      {/* The group's staking section ends the card and carries its credits (queue and labels). */}
      {stake ? (
        <StakedTankStaking group={stake.group} holders={holders} plate={stake.plate} labels={credit} />
      ) : own ? (
        /* A container's card states its OWN wallets' staking over the window, never its group's. */
        <StakedTankStaking group="team" tank={own.tank} holders={holders} plate={own.plate} labels={credit} />
      ) : credit && <LabelsCredit />}
    </>
  );
}

/** The live window's transfers for one card (the hook holds the global and exact feeds in the card's name). */
function Transfers({ holders, tanks, within }: { holders: HolderPartition | null; tanks: readonly LiquidTank[]; within?: HolderGroup }) {
  const w = useSupplyTransfers("Vessel card", holders);
  return <TransferWindowSection w={w} tanks={tanks} within={within} />;
}

function LockedTransfers({ holders }: { holders: HolderPartition | null }) {
  const w = useSupplyTransfers("Vessel card", holders);
  return <LockedReceived w={w} />;
}

type Readings = ReturnType<typeof tankReadings>;

/** A staked tank on the stage: its group, and whether it is a "none staked" PLATE (a measured zero —
 *  Community staked is a remainder, never a plate). Null for every other part. */
function stakedOf(group: HolderGroup, readings: Readings): { group: HolderGroup; plate: boolean } | null {
  const r = groupStaked(group, readings);
  if (r === undefined) return null;
  return { group, plate: group !== "community" && r != null && r.amount === 0 && !r.floor };
}

/** What was not read, in its own nouns, when anything was. */
function NotRead({ u }: { u: Unread }) {
  const words = unreadWords(u);
  return words ? <Fact label="Not read">{words}</Fact> : null;
}

function BracketFacts({ group, readings, holders, absent }: { group: HolderGroup; readings: Readings; holders: HolderPartition | null; absent: ReactNode }) {
  // Can spend is the liquid tanks alone; a staked tank not read leaves Owns and the share a floor
  // of what was read (`bracketHoldings`). Only a bracket whose liquid tank is unread has no figures.
  const held = bracketHoldings(group, readings);
  const listed = bracketTanks(group).some((t) => readings.has(t));
  const value = (say: (h: Holdings) => ReactNode) => (!listed ? absent : held ? say(held) : stars);
  // The group's staked tank, the reading the scene's lower tank is drawn from.
  const sr = groupStaked(group, readings);
  const staked: ReactNode = sr === undefined ? absent : !sr ? stars : sr.disagree ? "readings disagree" : boundWords(sr, dag(sr.amount));
  return (
    <>
      <FactGroup>
        <Fact label="Owns">{value((h) => figureWords(h.owns))}</Fact>
        <Fact label="Can spend">{value((h) => figureWords(h.canSpend))}</Fact>
        <Fact label="Staked">{staked}</Fact>
        <Fact label="Share of supply">{value((h) => boundWords(h.owns, sharePercent(h.share)))}</Fact>
        {holders && group !== "community" && <NotRead u={unreadOf(holders, group)} />}
      </FactGroup>
      {holders && <GroupSection group={group} holders={holders} />}
    </>
  );
}

/** A group's own section. */
function GroupSection({ group, holders }: { group: HolderGroup; holders: HolderPartition }) {
  if (group === "exchanges" && holders.labelsOk) return <LabelTable rows={exchangeRows(holders)} label="By exchange" name="Exchange" />;
  if (group === "metagraphs") return <MetagraphTable rows={metagraphRows(holders)} />;
  if (group === "community") return <CommunitySection holders={holders} />;
  if (group === "team") {
    return (
      <>
        <TeamSpending holders={holders} />
        <Note>
          The old Stardust Collective address is not the team&apos;s: no key can sign for it, and its value was minted again to
          Stardust&apos;s new wallet. It stands in Locked.
        </Note>
      </>
    );
  }
  return null;
}

function CommunitySection({ holders }: { holders: HolderPartition }) {
  const bal = new Map(holders.wallets.map((w) => [w.address, w.liquid]));
  const ungrouped = holders.ungrouped.map((u) => ({ address: u.address, name: u.label, balance: bal.get(u.address) ?? null }));
  return (
    <>
      <Note>Circulating supply minus every named wallet.</Note>
      <FactGroup className="mt-2">
        {!holders.labelsOk && <Fact label="Labels">unavailable</Fact>}
        {holders.mismatch != null && <Fact label="Readings disagree by">{dag(holders.mismatch)}</Fact>}
        <NotRead u={{ wallets: holders.unread.wallets, networks: holders.unreadNets.length }} />
      </FactGroup>
      {!holders.labelsOk && <Note>DAGScan&apos;s labels could not be read, so the exchanges, the bridge and Team Foundation are counted here.</Note>}
      <WalletTable rows={ungrouped} label="Labelled, not grouped" />
    </>
  );
}

function TankFacts({ id, readings, holders, absent }: { id: PlantId; readings: Readings; holders: HolderPartition | null; absent: ReactNode }) {
  const listed = readings.has(id);
  const r = readings.get(id) ?? null;
  const reading = (say: (r: TankReading) => ReactNode): ReactNode => (!listed ? absent : r ? say(r) : stars);
  if (id === "locked") {
    return (
      <>
        <FactGroup>
          <Fact label="Balance">{reading((x) => (x.disagree ? "readings disagree" : boundWords(x, dag(x.amount))))}</Fact>
          <Fact label="Share of supply">{reading((x) => (x.disagree ? <Empty why="The readings disagree" /> : boundWords(x, sharePercent(x.share))))}</Fact>
        </FactGroup>
        <LockedSection holders={holders} />
      </>
    );
  }
  // A CONTAINER: its liquid tank and its own wallets' stake, stated together.
  const tank = id.slice(id.indexOf(".") + 1) as LiquidTank;
  const s = holders && listed && containerStakeOf(id) ? tankStakeFacts(holders, tank) : null;
  const stake = s ? s.principal + s.accruing + s.unbonding : null;
  // A stake some of whose wallets were not read is a floor; none read is no reading.
  const stakeRead = s != null && s.read > 0;
  const at = s != null && s.unread > 0 ? "at least " : "";
  const stakedWords: ReactNode = !listed ? absent : !s ? stars : stakeRead ? `${at}${dag(stake!)}` : <Empty why={NOT_READ} />;
  // What it owns, and its share of the supply on the liquid reading's own scale.
  const owns = (x: TankReading): ReactNode => {
    if (x.disagree) return "readings disagree";
    if (!s) return stars;
    const floor = x.floor || !stakeRead || s.unread > 0;
    return boundWords({ ...x, ...(floor ? { floor: true as const } : {}) }, dag(x.amount + (stakeRead ? stake! : 0)));
  };
  const share = (x: TankReading): ReactNode => {
    if (x.disagree) return <Empty why="The readings disagree" />;
    const supply = x.share > 0 ? x.amount / x.share : null;
    const total = x.share + (supply && stakeRead ? stake! / supply : 0);
    const floor = x.floor || (s != null && (!stakeRead || s.unread > 0));
    return boundWords({ ...x, ...(floor ? { floor: true as const } : {}) }, sharePercent(total));
  };
  return (
    <>
      <FactGroup>
        <Fact label="Owns">{reading(owns)}</Fact>
        <Fact label="Liquid">{reading((x) => (x.disagree ? "readings disagree" : boundWords(x, dag(x.amount))))}</Fact>
        <Fact label="Staked">{stakedWords}</Fact>
        <Fact label="Share of supply">{reading(share)}</Fact>
        {holders && listed && <NotRead u={unreadOf(holders, id)} />}
      </FactGroup>
      {holders && listed && <LiquidSection tank={tank} holders={holders} />}
      {s && stakeRead && stake! > 0 && (
        <>
          <SectionLabel label="Staked" className="mt-3" />
          <FactGroup className="mt-1.5">
            <Fact label="Principal">{`${at}${dag(s.principal)}`}</Fact>
            <Fact label="Accruing">{`${at}${dag(s.accruing)}`}</Fact>
            <Fact label="Unstaking">{`${at}${dag(s.unbonding)}`}</Fact>
          </FactGroup>
        </>
      )}
    </>
  );
}

function LiquidSection({ tank, holders }: { tank: LiquidTank; holders: HolderPartition }) {
  // The Bridge is Team's container: its wallets by DAGScan's label, no mint share and no sent list.
  if (tank === "bridge") return <WalletTable rows={tankWallets(holders, tank)} />;
  if (tank !== "treasury" && tank !== "stardust" && tank !== "foundation") return null;
  return (
    <>
      <MintShare tank={tank} />
      <WalletTable rows={tankWallets(holders, tank)} />
      <TeamSentList tank={tank} holders={holders} />
    </>
  );
}

function StakeSection({ group, holders, plate }: { group: HolderGroup; holders: HolderPartition; plate: boolean }) {
  if (group === "community") {
    // A named wallet whose stake is not read yet is counted here until it is (a cold stake cache).
    const u = holders.unread.staked;
    const unread = u.treasury + u.stardust + u.foundation + u.exchanges + u.bridge + u.metagraphs;
    return (
      <>
        <Note>The staked plane minus every named group&apos;s stake.</Note>
        {holders.stakedMismatch != null && (
          <FactGroup className="mt-2">
            <Fact label="Readings disagree by">{dag(holders.stakedMismatch)}</Fact>
          </FactGroup>
        )}
        {unread > 0 && <Note>{walletsWord(unread)} not read yet, so their stake is counted here.</Note>}
      </>
    );
  }
  const s = stakeFacts(holders, group);
  // The stake is read hours apart from the balances beside it (cached 24 h, refreshed gently), so
  // the card says when; a stake not read yet says nothing more than its tank's "not read yet".
  const at0 = groupStakeAt(holders, group);
  const readAt = at0 != null && s.read > 0 ? <Fact label="Stake read"><Stamp ms={at0} /></Fact> : null;
  if (plate) {
    return (
      <FactGroup className="mt-1.5">
        <Fact label="None staked">0 $DAG</Fact>
        <Fact label="Wallets read">{s.read.toLocaleString()}</Fact>
        {readAt}
      </FactGroup>
    );
  }
  if (s.read === 0) return null;
  const at = s.unread > 0 ? "at least " : "";
  return (
    <FactGroup className="mt-1.5">
      <Fact label="Principal">{`${at}${dag(s.principal)}`}</Fact>
      <Fact label="Accruing">{`${at}${dag(s.accruing)}`}</Fact>
      <Fact label="Unstaking">{`${at}${dag(s.unbonding)}`}</Fact>
      {readAt}
    </FactGroup>
  );
}

// LOCKED'S TWO KINDS (the spec's words): the stranded Stardust address has no key behind it at all,
// the other six are wallets the protocol freezes. An amount not read is the dash (rule 10).
function LockedSection({ holders }: { holders: HolderPartition | null }) {
  const amount = (v: number | null | undefined) => (v == null ? <Empty why={NOT_READ} /> : dag(v));
  return (
    <>
      <FactGroup className="mt-2.5">
        <Fact label="No key exists">
          <span className="whitespace-nowrap">{walletsWord(1)}, {holders ? amount(holders.locked.noKey) : stars}</span>
        </Fact>
      </FactGroup>
      <Note>
        A key-derived address is {KEY_ADDRESS_LEN} characters; this one ({midHash(STRANDED_STARDUST, 21)}) is {STRANDED_STARDUST.length}, so no
        signature can ever come from it. Its value was minted again to the new Stardust wallet.
      </Note>
      <FactGroup className="mt-2.5">
        <Fact label="Frozen">
          <span className="whitespace-nowrap">{walletsWord(FROZEN)}, {holders ? amount(holders.locked.frozen) : stars}</span>
        </Fact>
      </FactGroup>
      <Note>Frozen by the protocol, which states no reason.</Note>
      <Note>Only a protocol release could change either.</Note>
    </>
  );
}
