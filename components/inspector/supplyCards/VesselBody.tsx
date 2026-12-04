"use client";

import type { ReactNode } from "react";
import { Empty, Fact, FactGroup } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { LockedReceived, TransferWindowSection } from "@/components/inspector/supplyCards/TransferParts";
import ManifoldBody from "@/components/inspector/supplyCards/ManifoldBody";
import { StakedTankStaking } from "@/components/inspector/supplyCards/StakingParts";
import { useSupplyTransfers } from "@/components/useSupplyTransfers";
import { MintShare, TeamSentList, TeamSpending } from "@/components/inspector/supplyCards/TeamSent";
import { LABEL_CREDITED, LabelTable, LabelsCredit, MetagraphTable, Note, WalletTable, figureWords, walletsWord } from "@/components/inspector/supplyCards/holderParts";
import { bracketHoldings, bracketTanks, bridgeRows, exchangeRows, metagraphRows, stakeFacts, tankWallets, unreadOf, unreadWords, type Holdings, type Unread } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { LOCKED_ADDRESSES, STRANDED_STARDUST, type HolderGroup, type LiquidTank } from "@/src/data/supplyFacts";
import { bracketShare } from "@/src/data/supplyRows";
import { boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import type { PlantId } from "@/src/engine/domain/plantLayout";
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
//   · a holder bracket: Owns (its tanks on both planes), Can spend (its liquid tanks), Share of supply,
//     then its own section — Exchanges per exchange, Bridge by label, Metagraphs per network,
//     Community's remainder sentence, its labelled-not-grouped wallets and any disagreement;
//   · a team tank: its wallets by name; a staked tank: principal, accruing, unbonding, then the live
//     window's staking (`StakingParts`) — a plate adds those lines only when they are not all zero —
//     and on Community staked the unbonding queue, credited "Queue: DAGScan";
//   · Locked: its two kinds, and why neither can move.
// The manifold holds no balance of its own (the spec: "the manifold: none"): `ManifoldBody` states what passed through it.

const NOT_READ = "Not read yet";
const HOLDER_BRACKETS: ReadonlySet<string> = new Set<HolderGroup>(["team", "exchanges", "bridge", "metagraphs", "community"]);
/** A key-derived address: "DAG", a check digit and 36 characters of the key's hash (`address.scala`). */
const KEY_ADDRESS_LEN = 40;
const FROZEN = LOCKED_ADDRESSES.length - 1;
const stars = <NodeStars count={3} />;
const dag = (v: number) => `${compactDag(v)} $DAG`;

/** The parts that rest on DAGScan's labels alone: with the labels unavailable they are off the stage,
 *  and their cards say why. */
const LABEL_BORNE: ReadonlySet<string> = new Set(["exchanges", "bridge", "liq.foundation", "liq.exchanges", "liq.bridge", "stk.exchanges", "stk.bridge"]);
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
  const stake = stakedOf(id, readings);
  const dated = walletsAt != null && supply != null && supply.stocks.at - walletsAt > HOLDERS_STALE_MS;
  return (
    <>
      {body}
      {busTanks && <Transfers holders={holders} tanks={busTanks} within={bracket ?? undefined} />}
      {id === "locked" && <LockedTransfers holders={holders} />}
      {dated && (
        <FactGroup className="mt-2.5">
          <Fact label="Wallets read"><Stamp ms={walletsAt} /></Fact>
        </FactGroup>
      )}
      {/* A staked tank's staking section ends the card and carries its credits (queue and labels). */}
      {stake ? <StakedTankStaking group={stake.group} holders={holders} plate={stake.plate} labels={credit} /> : credit && <LabelsCredit />}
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
function stakedOf(id: PlantId, readings: Readings): { group: HolderGroup; plate: boolean } | null {
  if (id.slice(0, 4) !== "stk." || !readings.has(id)) return null;
  const group = id.slice(4) as HolderGroup;
  const r = readings.get(id) ?? null;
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
  const community = group === "community" ? null : bracketShare("community", readings);
  return (
    <>
      <FactGroup>
        <Fact label="Owns">{value((h) => figureWords(h.owns))}</Fact>
        <Fact label="Can spend">{value((h) => figureWords(h.canSpend))}</Fact>
        <Fact label="Share of supply">{value((h) => boundWords(h.owns, sharePercent(h.share)))}</Fact>
        {/* Against Community's (the spec's "its share of supply, against Community's"). */}
        {group !== "community" && <Fact label="Community">{community ? boundWords(community, sharePercent(community.share)) : listed ? stars : absent}</Fact>}
        {holders && group !== "community" && <NotRead u={unreadOf(holders, group)} />}
      </FactGroup>
      {holders && <GroupSection group={group} holders={holders} />}
    </>
  );
}

/** A group's own section, on its bracket card and on its liquid tank's. */
function GroupSection({ group, holders }: { group: HolderGroup | LiquidTank; holders: HolderPartition }) {
  if (group === "exchanges" && holders.labelsOk) return <LabelTable rows={exchangeRows(holders)} label="By exchange" name="Exchange" />;
  if (group === "bridge" && holders.labelsOk) return <LabelTable rows={bridgeRows(holders)} label="Wallets" name="Wallet" />;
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
  const dot = id.indexOf(".");
  const family = dot > 0 ? id.slice(0, dot) : "";
  const name = id.slice(dot + 1);
  const plate = stakedOf(id, readings)?.plate ?? false;
  return (
    <>
      <FactGroup>
        <Fact label="Balance">{reading((x) => (x.disagree ? "readings disagree" : boundWords(x, dag(x.amount))))}</Fact>
        <Fact label="Share of supply">{reading((x) => (x.disagree ? <Empty why="The readings disagree" /> : boundWords(x, sharePercent(x.share))))}</Fact>
        {holders && listed && <NotRead u={unreadOf(holders, id)} />}
      </FactGroup>
      {holders && listed && family === "liq" && <LiquidSection tank={name as LiquidTank} holders={holders} />}
      {holders && listed && family === "stk" && <StakeSection group={name as HolderGroup} holders={holders} plate={plate} />}
      {id === "locked" && <LockedSection holders={holders} />}
    </>
  );
}

function LiquidSection({ tank, holders }: { tank: LiquidTank; holders: HolderPartition }) {
  if (tank === "treasury" || tank === "stardust" || tank === "foundation") {
    return (
      <>
        <MintShare tank={tank} />
        <WalletTable rows={tankWallets(holders, tank)} />
        <TeamSentList tank={tank} holders={holders} />
      </>
    );
  }
  return <GroupSection group={tank} holders={holders} />;
}

function StakeSection({ group, holders, plate }: { group: HolderGroup; holders: HolderPartition; plate: boolean }) {
  if (group === "community") {
    // A named wallet whose stake is not read yet is counted here until it is (a cold stake cache).
    const u = holders.unread.staked;
    const unread = u.team + u.exchanges + u.bridge + u.metagraphs;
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
  const at0 = holders.stakeAtOf[group];
  const readAt = at0 != null && s.read > 0 ? <Fact label="Stake read"><Stamp ms={at0} /></Fact> : null;
  if (plate) {
    return (
      <FactGroup className="mt-2.5">
        <Fact label="None staked">0 $DAG</Fact>
        <Fact label="Wallets read">{s.read.toLocaleString()}</Fact>
        {readAt}
      </FactGroup>
    );
  }
  if (s.read === 0) return null;
  const at = s.unread > 0 ? "at least " : "";
  return (
    <FactGroup className="mt-2.5">
      <Fact label="Principal">{`${at}${dag(s.principal)}`}</Fact>
      <Fact label="Accruing">{`${at}${dag(s.accruing)}`}</Fact>
      <Fact label="Unbonding">{`${at}${dag(s.unbonding)}`}</Fact>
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
