"use client";

import type { ReactNode } from "react";
import { Empty, Fact, FactGroup } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { LabelTable, LabelsCredit, MetagraphTable, Note, WalletTable, figureWords, walletsWord } from "@/components/inspector/supplyCards/holderParts";
import { bracketHoldings, bracketTanks, bridgeRows, exchangeRows, metagraphRows, stakeFacts, tankWallets, unreadOf } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { LOCKED_ADDRESSES, STRANDED_STARDUST, type HolderGroup, type LiquidTank } from "@/src/data/supplyFacts";
import { bracketShare } from "@/src/data/supplyRows";
import { sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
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
//   · a team tank: its wallets by name; a staked tank: principal, accruing, unbonding;
//   · Locked: its two kinds, and why neither can move.
// The manifold holds no balance of its own (the spec: "the manifold: none").

const NOT_READ = "Not read yet";
const HOLDER_BRACKETS: ReadonlySet<string> = new Set<HolderGroup>(["team", "exchanges", "bridge", "metagraphs", "community"]);
/** A key-derived address: "DAG", a check digit and 36 characters of the key's hash (`address.scala`). */
const KEY_ADDRESS_LEN = 40;
const FROZEN = LOCKED_ADDRESSES.length - 1;
const stars = <NodeStars count={3} />;
const dag = (v: number) => `${compactDag(v)} $DAG`;

/** The tanks DAGScan's labels place: their cards credit DAGScan. */
const LABELLED: ReadonlySet<string> = new Set(["team", "exchanges", "bridge", "community", "liq.foundation", "liq.exchanges", "liq.bridge", "liq.community", "stk.team", "stk.exchanges", "stk.bridge"]);

export default function VesselBody({ id }: { id: PlantId }) {
  const supply = useSupplyStocks("Vessel card", id !== "manifold");
  if (id === "manifold") {
    return (
      <FactGroup>
        <Fact label="Active validators"><Empty why={NOT_READ} /></Fact>
      </FactGroup>
    );
  }
  const holders = supply?.holders ?? null;
  const readings = tankReadings(supply?.stocks ?? null, holders);
  const credit = holders?.labelsOk === true && LABELLED.has(id);
  const body = HOLDER_BRACKETS.has(id) ? (
    <BracketFacts group={id as HolderGroup} readings={readings} holders={holders} landed={supply != null} />
  ) : (
    <TankFacts id={id} readings={readings} holders={holders} landed={supply != null} />
  );
  return (
    <>
      {body}
      {credit && <LabelsCredit />}
    </>
  );
}

type Readings = ReturnType<typeof tankReadings>;

/** The count of wallets not read, when there are any. */
function NotRead({ n }: { n: number }) {
  return n > 0 ? <Fact label="Not read">{walletsWord(n)}</Fact> : null;
}

function BracketFacts({ group, readings, holders, landed }: { group: HolderGroup; readings: Readings; holders: HolderPartition | null; landed: boolean }) {
  const held = bracketHoldings(group, readings);
  const share = bracketShare(group, readings);
  // No tank of the bracket on the stage once a reading has landed: not read (or folded into
  // Community), never a 0.
  const listed = bracketTanks(group).some((t) => readings.has(t));
  const value = (say: () => ReactNode) => (!listed ? (landed ? <Empty why={NOT_READ} /> : stars) : held ? say() : stars);
  return (
    <>
      <FactGroup>
        <Fact label="Owns">{value(() => figureWords(held!.owns))}</Fact>
        <Fact label="Can spend">{value(() => figureWords(held!.canSpend))}</Fact>
        <Fact label="Share of supply">{value(() => (share != null ? sharePercent(share) : stars))}</Fact>
        {holders && <NotRead n={unreadOfGroup(holders, group)} />}
      </FactGroup>
      {holders && <GroupSection group={group} holders={holders} />}
    </>
  );
}

const unreadOfGroup = (h: HolderPartition, g: HolderGroup) => (g === "community" ? 0 : unreadOf(h, g));

/** A group's own section, on its bracket card and on its liquid tank's. */
function GroupSection({ group, holders }: { group: HolderGroup | LiquidTank; holders: HolderPartition }) {
  if (group === "exchanges" && holders.labelsOk) return <LabelTable rows={exchangeRows(holders)} label="By exchange" name="Exchange" />;
  if (group === "bridge" && holders.labelsOk) return <LabelTable rows={bridgeRows(holders)} label="Wallets" name="Wallet" />;
  if (group === "metagraphs") return <MetagraphTable rows={metagraphRows(holders)} />;
  if (group === "community") return <CommunitySection holders={holders} />;
  if (group === "team") {
    return (
      <Note>
        The old Stardust Collective address is not the team&apos;s: no key can sign for it, and its value was minted again to
        Stardust&apos;s new wallet. It stands in Locked.
      </Note>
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
        {holders.partial && holders.unread.wallets > 0 && <Fact label="Not read">{walletsWord(holders.unread.wallets)}</Fact>}
      </FactGroup>
      {!holders.labelsOk && <Note>DAGScan&apos;s labels could not be read, so the exchanges, the bridge and Team Foundation are counted here.</Note>}
      <WalletTable rows={ungrouped} label="Labelled, not grouped" />
    </>
  );
}

function TankFacts({ id, readings, holders, landed }: { id: PlantId; readings: Readings; holders: HolderPartition | null; landed: boolean }) {
  const listed = readings.has(id);
  const r = readings.get(id) ?? null;
  const reading = (say: (r: TankReading) => ReactNode): ReactNode => (!listed ? (landed ? <Empty why={NOT_READ} /> : stars) : r ? say(r) : stars);
  const floor = (x: TankReading) => (x.floor ? "at least " : "");
  const dot = id.indexOf(".");
  const family = dot > 0 ? id.slice(0, dot) : "";
  const name = id.slice(dot + 1);
  const plate = family === "stk" && r != null && r.amount === 0 && !r.floor;
  return (
    <>
      <FactGroup>
        <Fact label="Balance">{reading((x) => `${floor(x)}${dag(x.amount)}`)}</Fact>
        <Fact label="Share of supply">{reading((x) => sharePercent(x.share))}</Fact>
        {holders && listed && <NotRead n={unreadOf(holders, id)} />}
      </FactGroup>
      {holders && listed && family === "liq" && <LiquidSection tank={name as LiquidTank} holders={holders} />}
      {holders && listed && family === "stk" && <StakeSection group={name as HolderGroup} holders={holders} plate={plate} />}
      {id === "locked" && <LockedSection holders={holders} />}
    </>
  );
}

function LiquidSection({ tank, holders }: { tank: LiquidTank; holders: HolderPartition }) {
  if (tank === "treasury" || tank === "stardust" || tank === "foundation") return <WalletTable rows={tankWallets(holders, tank)} />;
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
        {unread > 0 && <Note>{walletsWord(unread)} not read yet, so their stake is counted here.</Note>}
      </>
    );
  }
  const s = stakeFacts(holders, group);
  // The stake is read hours apart from the balances beside it (cached 6 h, refreshed gently), so
  // the card says when; a stake not read yet says nothing more than its tank's "not read yet".
  const readAt = holders.stakeAt != null && s.read > 0 ? <Fact label="Stake read"><Stamp ms={holders.stakeAt} /></Fact> : null;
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
        <Fact label="Frozen by the protocol">
          <span className="whitespace-nowrap">{walletsWord(FROZEN)}, {holders ? amount(holders.locked.frozen) : stars}</span>
        </Fact>
      </FactGroup>
      <Note>The protocol states no reason.</Note>
      <Note>Only a protocol release could change either.</Note>
    </>
  );
}
