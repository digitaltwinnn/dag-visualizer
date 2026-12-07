"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CABINET_COUNT_TAB, CABINET_LIST, CABINET_TRIGGER, CARD_TAB_PANEL } from "@/components/cabinetTabs";
import CountTabLabel from "@/components/CountTabLabel";
import { Empty, Fact, FactGroup } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { TransferWindowSection } from "@/components/inspector/supplyCards/TransferParts";
import ManifoldBody from "@/components/inspector/supplyCards/ManifoldBody";
import { StakedTankStaking } from "@/components/inspector/supplyCards/StakingParts";
import { useSupplyTransfers } from "@/components/useSupplyTransfers";
import { MintShare, TeamSentList } from "@/components/inspector/supplyCards/TeamSent";
import { LABEL_CREDITED, LabelTable, LabelsCredit, MetagraphTable, WalletTable, figureWords } from "@/components/inspector/supplyCards/holderParts";
import { bracketHoldings, bracketTanks, groupStakeAt, groupStaked, exchangeRows, metagraphRows, stakeFacts, tankStakeFacts, tankWallets, unreadOf, unreadWords, type Unread } from "@/src/data/holderCards";
import { communityAddresses, type HolderPartition } from "@/src/data/holderGroups";
import type { HolderGroup, LiquidTank } from "@/src/data/supplyFacts";
import { bracketFlow, flowTotal } from "@/src/data/supplyTransfers";
import { boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import { containerStakeOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { compactDag } from "@/src/util/format";

// THE HOLDERS CARD'S BODY (2026-12-02; design 3A, user 2026-12-07, in the brainstorming companion — "clean
// information, no large texts, and nice visual … consistency with other view cards and re-use"). One
// body for any holder the plant commits: a group (Exchanges, Metagraphs, Community) or one of Team's
// containers (Treasury, Stardust Collective, Team Foundation, Bridge). What it OWNS is the head's chip
// (`HolderAmount`, beside the title — user, 2026-12-07: "next to the title mention the amount"). Then:
//   · its SHARE of the supply, and the holding cut into Liquid and Staked as ONE SPLIT BAR with its legend — the plant's
//     two levels, read as one row;
//   · THREE VALUE TABS, the cards' counted tabs (`CABINET_COUNT_TAB`, the Issued and removed card's
//     species): the holder's OWN TABLE (Exchanges by exchange, Metagraphs by network, a container's
//     wallets, Community's labelled-not-grouped wallets), headed by its row count; TRANSFERS over the
//     live window, headed by the net flow; STAKING, headed by the amount staked — its standing stake,
//     the window's staking events and, on Community, the unbonding queue. A tab with nothing to hold
//     is left out;
//   · the DAGScan credit in the foot — and on Community, whose ADDRESSES stand under its share (DAGScan's
//     holder count less every address a group or Locked holds, `communityAddresses`; it lists no
//     wallets — user, 2026-12-07: "ignore the lattice treasury"), the count's credit too.
// Every amount comes from `tankReadings`, the one reading the plant's levels, labels and explorer rows
// are drawn from, and every breakdown from the one partition (`src/data/holderCards.ts`), so the card
// and the scene can never disagree. Rule 10, in four states: a reading not landed is the stars; a tank
// the readings do not name is the dash, "not read yet" — never a 0; a sum over wallets some of which
// were not read is a floor, said in its words, with the count not read in "Not read"; a measured zero
// is stated. The prose that explained the remainders left the card (the copy belongs to /about).
// The manifold holds no balance of its own (`ManifoldBody` states what passed through it).

const NOT_READ = "Not read yet";
const HOLDER_GROUPS: ReadonlySet<string> = new Set<HolderGroup>(["exchanges", "metagraphs", "community"]);
const stars = <NodeStars count={3} />;
const dag = (v: number) => `${compactDag(v)} $DAG`;
const signed = (v: number): string => `${v > 0 ? "+" : v < 0 ? "−" : ""}${compactDag(Math.abs(v))}`;

/** The parts that rest on DAGScan's labels alone: with the labels unavailable they are off the stage,
 *  and their cards say why. */
const LABEL_BORNE: ReadonlySet<string> = new Set(["exchanges", "liq.foundation", "liq.exchanges", "liq.bridge", "stk.exchanges", "stk.bridge", "stk.foundation"]);
/** A wallet pass older than the stocks by more than this is dated on the card. */
const HOLDERS_STALE_MS = 90_000;

type Readings = ReturnType<typeof tankReadings>;
/** One side of the split: its amount for the bar (null: not drawn) and its words. */
type Side = { amount: number | null; words: ReactNode };
type Holding = { owns: ReactNode; liquid: Side; staked: Side; share: ReactNode; unread: Unread | null };

/** A group's holding: its liquid tanks (Can spend), its staked tank, and Owns and the share over both. */
function groupHolding(group: HolderGroup, readings: Readings, holders: HolderPartition | null, absent: ReactNode): Holding {
  const held = bracketHoldings(group, readings);
  const listed = bracketTanks(group).some((t) => readings.has(t));
  const value = (say: (h: NonNullable<typeof held>) => ReactNode) => (!listed ? absent : held ? say(held) : stars);
  const sr = groupStaked(group, readings);
  return {
    owns: value((h) => figureWords(h.owns)),
    share: value((h) => boundWords(h.owns, sharePercent(h.share))),
    liquid: { amount: held && listed ? held.canSpend.amount : null, words: value((h) => figureWords(h.canSpend)) },
    staked: {
      amount: sr && !sr.disagree ? sr.amount : null,
      words: sr === undefined ? null : !sr ? stars : sr.disagree ? "readings disagree" : boundWords(sr, dag(sr.amount)),
    },
    unread: !holders ? null : group === "community" ? { wallets: holders.unread.wallets, networks: holders.unreadNets.length } : unreadOf(holders, group),
  };
}

/** A container's holding: its liquid tank and its own wallets' stake, stated together. */
function containerHolding(id: PlantId, readings: Readings, holders: HolderPartition | null, absent: ReactNode): Holding {
  const listed = readings.has(id);
  const r = readings.get(id) ?? null;
  const reading = (say: (r: TankReading) => ReactNode): ReactNode => (!listed ? absent : r ? say(r) : stars);
  const tank = id.slice(id.indexOf(".") + 1) as LiquidTank;
  const s = holders && listed && containerStakeOf(id) ? tankStakeFacts(holders, tank) : null;
  const stake = s ? s.principal + s.accruing + s.unbonding : null;
  // A stake some of whose wallets were not read is a floor; none read is no reading.
  const stakeRead = s != null && s.read > 0;
  const at = s != null && s.unread > 0 ? "at least " : "";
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
  return {
    owns: reading(owns),
    share: reading(share),
    liquid: { amount: r && !r.disagree ? r.amount : null, words: reading((x) => (x.disagree ? "readings disagree" : boundWords(x, dag(x.amount)))) },
    // A container with no stake source (the Bridge) has no Staked side at all.
    staked: containerStakeOf(id)
      ? { amount: stakeRead ? stake : null, words: !listed ? absent : !s ? stars : stakeRead ? `${at}${dag(stake!)}` : <Empty why={NOT_READ} /> }
      : { amount: null, words: null },
    unread: holders && listed ? unreadOf(holders, id) : null,
  };
}

function holdingOf(id: PlantId, readings: Readings, holders: HolderPartition | null, absent: ReactNode): Holding {
  return HOLDER_GROUPS.has(id) ? groupHolding(id as HolderGroup, readings, holders, absent) : containerHolding(id, readings, holders, absent);
}

/** Why a part with no reading has none, once the stocks have landed: not read yet, or — for a part that
 *  rests on DAGScan's labels — the labels could not be read. */
function absentWords(id: PlantId, supply: ReturnType<typeof useSupplyStocks>): ReactNode {
  const holders = supply?.holders ?? null;
  return supply == null
    ? stars
    : holders && !holders.labelsOk && LABEL_BORNE.has(id)
      ? <span className="text-muted-foreground">Labels unavailable</span>
      : <Empty why={NOT_READ} />;
}

/** WHAT THE HOLDER OWNS, as the Holders card's head chip — the same reading the body's share rests on. */
export function HolderAmount({ id }: { id: PlantId }) {
  const supply = useSupplyStocks("Holders card");
  const readings = tankReadings(supply?.stocks ?? null, supply?.holders ?? null);
  return <>{holdingOf(id, readings, supply?.holders ?? null, absentWords(id, supply)).owns}</>;
}

/** The share of the supply, then the split bar and its legend (Liquid, Staked); a side not read draws no segment. */
function HoldingTop({ h, facts }: { h: Holding; facts?: ReactNode }) {
  const liquid = h.liquid.amount ?? 0, staked = h.staked.amount ?? 0;
  const bar = h.liquid.amount != null && h.staked.words != null && liquid + staked > 0;
  const words = unreadWordsOf(h.unread);
  return (
    <>
      <FactGroup>
        <Fact label="Share of supply">{h.share}</Fact>
        {facts}
      </FactGroup>
      {bar && (
        <div aria-hidden className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {liquid > 0 && <span className="h-full rounded-full bg-[var(--primary)]" style={{ flex: liquid }} />}
          {staked > 0 && <span className="h-full rounded-full bg-foreground-dim" style={{ flex: staked }} />}
        </div>
      )}
      <div className={cn("flex flex-wrap items-baseline justify-between gap-x-3 text-body", bar ? "mt-1" : "mt-0.5")}>
        <span className="inline-flex items-baseline gap-1.5 text-muted-foreground">
          <span aria-hidden className="inline-block size-1.5 flex-none self-center rounded-full bg-[var(--primary)]" />
          Liquid <span className="font-semibold text-foreground">{h.liquid.words}</span>
        </span>
        {h.staked.words != null && (
          <span className="inline-flex items-baseline gap-1.5 text-muted-foreground">
            <span aria-hidden className="inline-block size-1.5 flex-none self-center rounded-full bg-foreground-dim" />
            Staked <span className="font-semibold text-foreground">{h.staked.words}</span>
          </span>
        )}
      </div>
      {words && (
        <FactGroup className="mt-1.5">
          <Fact label="Not read">{words}</Fact>
        </FactGroup>
      )}
    </>
  );
}
const unreadWordsOf = (u: Unread | null) => (u ? unreadWords(u) : null);

/** Community's own facts under its share: how many addresses hold its $DAG (`communityAddresses`,
 *  DAGScan's holder count less every address a group or Locked holds), and the notes its remainder
 *  needs — labels unavailable, readings that disagree. */
function CommunityFacts({ holders }: { holders: HolderPartition | null }) {
  if (!holders) return <Fact label="Addresses">{stars}</Fact>;
  const a = communityAddresses(holders);
  return (
    <>
      <Fact label="Addresses">{a ? `${a.atMost ? "at most " : ""}${a.count.toLocaleString()}` : <Empty why={NOT_READ} />}</Fact>
      {!holders.labelsOk && <Fact label="Labels">unavailable</Fact>}
      {holders.mismatch != null && <Fact label="Readings disagree by">{dag(holders.mismatch)}</Fact>}
    </>
  );
}

/** A staked tank on the stage: whether it is a "none staked" PLATE (a measured zero — Community staked
 *  is a remainder, never a plate). Undefined where the group has no staked tank. */
function plateOf(group: HolderGroup, readings: Readings): boolean | undefined {
  const r = groupStaked(group, readings);
  if (r === undefined) return undefined;
  return group !== "community" && r != null && r.amount === 0 && !r.floor;
}

export default function VesselBody({ id }: { id: PlantId }) {
  const supply = useSupplyStocks("Vessel card", id !== "manifold");
  const holders = supply?.holders ?? null;
  const transfers = useSupplyTransfers("Vessel card", holders);
  if (id === "manifold") return <ManifoldBody />;
  const readings = tankReadings(supply?.stocks ?? null, holders);
  const credit = holders?.labelsOk === true && LABEL_CREDITED.has(id);
  const absent = absentWords(id, supply);
  const h = holdingOf(id, readings, holders, absent);
  const group = HOLDER_GROUPS.has(id) ? (id as HolderGroup) : null;
  const tank = group ? null : (id.slice(id.indexOf(".") + 1) as LiquidTank);
  const listed = group ? bracketTanks(group).some((t) => readings.has(t)) : readings.has(id);

  // THE HOLDER'S OWN TABLE: its rows and the tab's name.
  const own = ownTable(group, tank, holders, listed);
  // TRANSFERS over the live window: its liquid tanks' in and out; the head figure is the net.
  const busTanks: readonly LiquidTank[] = group
    ? bracketTanks(group).filter((t) => t.slice(0, 4) === "liq.").map((t) => t.slice(4) as LiquidTank)
    : [tank!];
  const flow = transfers && transfers !== "labels" && transfers.read > 0 && transfers.since != null ? bracketFlow(transfers, busTanks) : null;
  const net = flow ? flowTotal(flow.in) - flowTotal(flow.out) : null;
  const team = tank === "treasury" || tank === "stardust" || tank === "foundation";
  // STAKING: a group's staked tank, or a container's own wallets' stake.
  const plate = group ? plateOf(group, readings) : undefined;
  const ownStake = tank ? containerStakeOf(id) : null;
  const ownRead = ownStake ? readings.get(ownStake) : undefined;
  const staking = group ? plate !== undefined : ownStake != null;
  const tabs = [
    own && { id: "own", name: own.name, figure: own.count as number | string | null },
    { id: "transfers", name: "Transfers", figure: net != null ? signed(net) : null },
    staking && { id: "staking", name: "Staking", figure: h.staked.amount != null ? compactDag(h.staked.amount) : null },
  ].filter((t): t is { id: string; name: string; figure: number | string | null } => !!t);

  const walletsAt = holders?.holdersAt ?? null;
  const dated = walletsAt != null && supply != null && supply.stocks.at - walletsAt > HOLDERS_STALE_MS;
  return (
    <>
      <HoldingTop h={h} facts={group === "community" ? <CommunityFacts holders={holders} /> : undefined} />
      {/* Keyed on the first tab too: a table that lands after the first render opens on it. */}
      <Tabs key={`${id}:${tabs[0]!.id}`} defaultValue={tabs[0]!.id} className="mt-3 gap-0">
        <TabsList variant="line" className={CABINET_LIST} aria-label="This holder's wallets, transfers and staking">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className={cn(CABINET_TRIGGER, CABINET_COUNT_TAB)}>
              <CountTabLabel count={t.figure} name={t.name} />
            </TabsTrigger>
          ))}
        </TabsList>
        <div className={CARD_TAB_PANEL}>
          {own && <TabsContent value="own">{own.body}</TabsContent>}
          <TabsContent value="transfers">
            <TransferWindowSection w={transfers} tanks={busTanks} within={group ?? undefined} bare />
            {team && holders && <TeamSentList tank={tank as "treasury" | "stardust" | "foundation"} holders={holders} />}
          </TabsContent>
          {staking && (
            <TabsContent value="staking">
              {group && holders && <GroupStake group={group} holders={holders} plate={plate === true} />}
              {tank && ownStake && <ContainerStake tank={tank} holders={holders} />}
              {group ? (
                <StakedTankStaking group={group} holders={holders} plate={plate === true} labels={false} />
              ) : (
                <StakedTankStaking group="team" tank={tank!} holders={holders} plate={ownRead != null && ownRead.amount === 0 && !ownRead.floor} labels={false} />
              )}
            </TabsContent>
          )}
        </div>
      </Tabs>
      {dated && (
        <FactGroup className="mt-2.5">
          <Fact label="Wallets read"><Stamp ms={walletsAt} /></Fact>
        </FactGroup>
      )}
      {credit && <LabelsCredit addresses={group === "community"} />}
    </>
  );
}

/** The holder's own table, as a tab: its name, its row count and its body. Null where it holds none. */
function ownTable(
  group: HolderGroup | null, tank: LiquidTank | null, holders: HolderPartition | null, listed: boolean,
): { name: string; count: number; body: ReactNode } | null {
  if (!holders || !listed) return null;
  if (group === "exchanges") {
    if (!holders.labelsOk) return null;
    const rows = exchangeRows(holders);
    return rows.length ? { name: "Exchanges", count: rows.length, body: <LabelTable rows={rows} label="By exchange" name="Exchange" bare /> } : null;
  }
  if (group === "metagraphs") {
    const rows = metagraphRows(holders);
    return rows.length ? { name: "Networks", count: rows.length, body: <MetagraphTable rows={rows} bare /> } : null;
  }
  // Community lists no wallets (user, 2026-12-07: "ignore the lattice treasury … Instead, can we show
  // the number of addresses perhaps?"): its addresses are counted at the top (`CommunityFacts`).
  if (group === "community") return null;
  if (!tank) return null;
  const rows = tankWallets(holders, tank);
  if (!rows.length) return null;
  const mint = tank === "treasury" || tank === "stardust" ? <MintShare tank={tank} /> : null;
  return {
    name: "Wallets",
    count: rows.length,
    body: (
      <>
        <WalletTable rows={rows} bare />
        {mint}
      </>
    ),
  };
}

/** A group's standing stake: principal, accruing and unstaking (Community's is a remainder, said by its
 *  figure alone), or the measured zero. */
function GroupStake({ group, holders, plate }: { group: HolderGroup; holders: HolderPartition; plate: boolean }) {
  if (group === "community") {
    const u = holders.unread.staked;
    const unread = u.treasury + u.stardust + u.foundation + u.exchanges + u.bridge + u.metagraphs;
    if (holders.stakedMismatch == null && unread === 0) return null;
    return (
      <FactGroup>
        {holders.stakedMismatch != null && <Fact label="Readings disagree by">{dag(holders.stakedMismatch)}</Fact>}
        {unread > 0 && <Fact label="Stake not read">{`${unread.toLocaleString()} ${unread === 1 ? "wallet" : "wallets"}, counted here`}</Fact>}
      </FactGroup>
    );
  }
  const s = stakeFacts(holders, group);
  // The stake is read hours apart from the balances beside it (cached 24 h), so the card says when.
  const at0 = groupStakeAt(holders, group);
  const readAt = at0 != null && s.read > 0 ? <Fact label="Stake read"><Stamp ms={at0} /></Fact> : null;
  if (plate) {
    return (
      <FactGroup>
        <Fact label="None staked">0 $DAG</Fact>
        <Fact label="Wallets read">{s.read.toLocaleString()}</Fact>
        {readAt}
      </FactGroup>
    );
  }
  if (s.read === 0) return null;
  const at = s.unread > 0 ? "at least " : "";
  return (
    <FactGroup>
      <Fact label="Principal">{`${at}${dag(s.principal)}`}</Fact>
      <Fact label="Accruing">{`${at}${dag(s.accruing)}`}</Fact>
      <Fact label="Unstaking">{`${at}${dag(s.unbonding)}`}</Fact>
      {readAt}
    </FactGroup>
  );
}

/** A container's own wallets' standing stake. */
function ContainerStake({ tank, holders }: { tank: LiquidTank; holders: HolderPartition | null }) {
  if (!holders) return null;
  const s = tankStakeFacts(holders, tank);
  const stake = s.principal + s.accruing + s.unbonding;
  if (s.read === 0) return null;
  // A measured zero is stated, with the wallets read for it (rule 10) — a floor of zero is not.
  if (stake <= 0) {
    return s.unread > 0 ? null : (
      <FactGroup>
        <Fact label="None staked">0 $DAG</Fact>
        <Fact label="Wallets read">{s.read.toLocaleString()}</Fact>
      </FactGroup>
    );
  }
  const at = s.unread > 0 ? "at least " : "";
  return (
    <FactGroup>
      <Fact label="Principal">{`${at}${dag(s.principal)}`}</Fact>
      <Fact label="Accruing">{`${at}${dag(s.accruing)}`}</Fact>
      <Fact label="Unstaking">{`${at}${dag(s.unbonding)}`}</Fact>
    </FactGroup>
  );
}
