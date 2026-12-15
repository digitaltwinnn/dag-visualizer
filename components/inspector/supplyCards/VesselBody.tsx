"use client";

import type { ReactNode } from "react";
import { Empty, Fact, FactGroup, Foot, SectionLabel } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { CommunityStakeSection } from "@/components/inspector/supplyCards/StakingParts";
import { BridgeSources } from "@/components/inspector/supplyCards/BridgeSources";
import { HolderSourceFact, LabelTable, SplitBar, MetagraphTable, WalletTable, figureWords } from "@/components/inspector/supplyCards/holderParts";
import { bracketHoldings, bracketTanks, groupStaked, exchangeRows, holderSources, lockedWallets, metagraphRows, mintShareOf, stakeFacts, tankStakeFacts, tankWallets, unreadOf, unreadWords, type StakeFacts, type Unread } from "@/src/data/holderCards";
import { communityAddresses, type HolderPartition } from "@/src/data/holderGroups";
import type { HolderGroup, LiquidTank } from "@/src/data/supplyFacts";
import { DISAGREE_WORDS, boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import { tailOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { plural, dagAmount, percentWords } from "@/src/util/format";

// THE HOLDERS CARD'S BODY (2026-12-02; design 3A, user 2026-12-07, in the brainstorming companion — "clean
// information, no large texts, and nice visual … consistency with other view cards and re-use"). One
// body for any holder the plant commits: a group (Exchanges, Metagraphs, Community), one of Team's
// containers (Treasury, Stardust Collective, Team Foundation, Bridge) or Locked (a holder again since
// 2026-12-11, user: "treat it again like any other container"). What it OWNS is the head's chip
// (`HolderAmount`, beside the title — user, 2026-12-07: "next to the title mention the amount"). Then:
//   · its SHARE of the supply, and the holding cut into Liquid and Staked as ONE SPLIT BAR with its
//     legend — the plant's two levels, read as one row, the same for every holder;
//   · STACKED, NO TABS (user, 2026-12-07: Transfers "remove the tab"; the list and the staking "are
//     unrelated to be both tabs next to each other"): the holder's OWN LIST under its own heading
//     as its LIQUID level, headed by the amount (Exchanges by exchange, Metagraphs by network, a
//     container's wallets; Community lists none — "ignore the lattice treasury" — and counts its ADDRESSES in
//     the table's place: DAGScan's holder count less every address a group or Locked holds,
//     `communityAddresses`), then STAKED, headed by
//     the amount staked — its standing stake and, on Community, the unbonding queue; the two headings are
//     the split bar's words (user, 2026-12-10). STAKED STANDS ON EVERY CARD (user, 2026-12-11: "Always show
//     staked section in the holders card, just use the 0 option"): a holder with no staked tank — Exchanges,
//     Locked — states its wallets' measured stake, or a zero, as "Nothing staked";
//   · its SOURCE as the last fact, on every card (`HolderSourceFact`, user 2026-12-11: the foot's DAGScan
//     credit was "tiny" and on some cards only): what placed its wallets, right-aligned.
// Every amount comes from `tankReadings`, the one reading the plant's levels, labels and explorer rows
// are drawn from, and every breakdown from the one partition (`src/data/holderCards.ts`), so the card
// and the scene can never disagree. Rule 10, in four states: a reading not landed is the stars; a tank
// the readings do not name is the dash, "not read yet" — never a 0; a sum over wallets some of which
// were not read is a floor, said in its words, with the count not read in "Not read"; a measured zero
// is stated. The prose that explained the remainders left the card (the copy belongs to /about).

const NOT_READ = "Not read yet";
const HOLDER_GROUPS: ReadonlySet<string> = new Set<HolderGroup>(["exchanges", "metagraphs", "community"]);
const stars = <NodeStars count={3} />;

/** The parts that rest on DAGScan's labels alone: with the labels unavailable they are off the stage,
 *  and their cards say why. */
const LABEL_BORNE: ReadonlySet<string> = new Set(["exchanges", "liq.foundation", "liq.exchanges", "liq.bridge", "stk.foundation"]);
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
    // A group with NO staked tank (Exchanges — user, 2026-12-11: "they will not stake") still has a
    // Staked side, ALWAYS (user, 2026-12-11: "Always show staked section in the holders card, just use
    // the 0 option"): its wallets' measured stake, stated as a container's is — the plant draws no tank
    // for it, the figure stands here.
    staked: sr === undefined && group !== "team" ? walletStakeSide(holders && listed ? stakeFacts(holders, group) : null, listed, absent) : {
      amount: sr && !sr.disagree ? sr.amount : null,
      words: sr === undefined ? null : !sr ? stars : sr.disagree ? DISAGREE_WORDS : boundWords(sr, dagAmount(sr.amount)),
    },
    unread: !holders ? null : group === "community" ? { wallets: holders.unread.wallets, networks: holders.unreadNets.length } : unreadOf(holders, group),
  };
}

/** The STAKED side read off a holder's OWN WALLETS (a container's, or a group's with no staked tank):
 *  null facts are the stars (not landed), no wallet read is "Not read yet", else the sum — "at least"
 *  when some wallets were not read (a floor, rule 10). */
function walletStakeSide(s: StakeFacts | null, listed: boolean, absent: ReactNode): Side {
  const stakeRead = s != null && s.read > 0;
  const stake = s ? s.principal + s.accruing + s.unbonding : null;
  const at = s != null && s.unread > 0 ? "at least " : "";
  return { amount: stakeRead ? stake : null, words: !listed ? absent : !s ? stars : stakeRead ? `${at}${dagAmount(stake!)}` : <Empty why={NOT_READ} /> };
}

/** A container's holding: its liquid tank and its own wallets' stake, stated together. */
function containerHolding(id: PlantId, readings: Readings, holders: HolderPartition | null, absent: ReactNode): Holding {
  const listed = readings.has(id);
  const r = readings.get(id) ?? null;
  const reading = (say: (r: TankReading) => ReactNode): ReactNode => (!listed ? absent : r ? say(r) : stars);
  const tank = tailOf(id) as LiquidTank;
  const s = holders && listed ? tankStakeFacts(holders, tank) : null;
  const stake = s ? s.principal + s.accruing + s.unbonding : null;
  // A stake some of whose wallets were not read is a floor; none read is no reading.
  const stakeRead = s != null && s.read > 0;
  const owns = (x: TankReading): ReactNode => {
    if (x.disagree) return DISAGREE_WORDS;
    if (!s) return stars;
    const floor = x.floor || !stakeRead || s.unread > 0;
    return boundWords({ ...x, ...(floor ? { floor: true as const } : {}) }, dagAmount(x.amount + (stakeRead ? stake! : 0)));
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
    liquid: { amount: r && !r.disagree ? r.amount : null, words: reading((x) => (x.disagree ? DISAGREE_WORDS : boundWords(x, dagAmount(x.amount)))) },
    staked: walletStakeSide(s, listed, absent),
    unread: holders && listed ? unreadOf(holders, id) : null,
  };
}

/** LOCKED'S holding: one tank, the locked set's own balances, none of it spendable (the protocol refuses
 *  every transaction from its addresses, a delegation included) — so the split bar is one LOCKED part
 *  and a Staked side stated at ZERO (user, 2026-12-11: "Always show staked section in the holders card,
 *  just use the 0 option"): the protocol's rule, not a wallet read — no locked wallet's stake is read. */
function lockedHolding(readings: Readings, holders: HolderPartition | null, absent: ReactNode): Holding {
  const listed = readings.has("locked");
  const r = readings.get("locked") ?? null;
  const reading = (say: (r: TankReading) => ReactNode): ReactNode => (!listed ? absent : r ? say(r) : stars);
  return {
    owns: reading((x) => (x.disagree ? DISAGREE_WORDS : boundWords(x, dagAmount(x.amount)))),
    share: reading((x) => (x.disagree ? <Empty why="The readings disagree" /> : boundWords(x, sharePercent(x.share)))),
    liquid: { amount: r && !r.disagree ? r.amount : null, words: reading((x) => (x.disagree ? DISAGREE_WORDS : boundWords(x, dagAmount(x.amount)))) },
    staked: { amount: 0, words: !listed ? absent : dagAmount(0) },
    unread: holders && listed ? unreadOf(holders, "locked") : null,
  };
}

function holdingOf(id: PlantId, readings: Readings, holders: HolderPartition | null, absent: ReactNode): Holding {
  if (id === "locked") return lockedHolding(readings, holders, absent);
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

/** The share of the supply, then the split bar and its legend (Liquid, Staked); a side not read draws no
 *  segment. THE SAME FOR EVERY HOLDER (user, 2026-12-10: "share of supply should be re-used, same for all
 *  holders card"): no holder adds a fact here — Community's addresses stand in its Liquid section. */
function HoldingTop({ h, first = "Liquid", liquidStated }: { h: Holding; first?: string; liquidStated: boolean }) {
  const words = unreadWordsOf(h.unread);
  return (
    <>
      <FactGroup>
        <Fact label="Share of supply">{h.share}</Fact>
      </FactGroup>
      <SplitBar
        parts={[
          // An amount the card heads a section with is not said again here; a side not read keeps its words.
          { label: first, amount: h.liquid.amount, words: h.liquid.words, stated: liquidStated && h.liquid.amount != null },
          ...(h.staked.words != null ? [{ label: "Staked", amount: h.staked.amount ?? 0, words: h.staked.words, stated: h.staked.amount != null }] : []),
        ]}
      />
      {words && (
        <FactGroup className="mt-1.5">
          <Fact label="Not read">{words}</Fact>
        </FactGroup>
      )}
    </>
  );
}
const unreadWordsOf = (u: Unread | null) => (u ? unreadWords(u) : null);

/** Community's LIQUID section: its addresses are too many for a table, so in the table's place one line
 *  counts them (user, 2026-12-10: "show the addresses count if the individual addresses are too much to
 *  show in table"; `communityAddresses` — DAGScan's holder count less every address a group or Locked
 *  holds), then the notes its remainder needs — labels unavailable, readings that disagree. */
function CommunityLiquid({ holders, total }: { holders: HolderPartition; total: ReactNode }) {
  const a = communityAddresses(holders);
  const notes = !holders.labelsOk || holders.mismatch != null;
  return (
    <>
      <SectionLabel label="Liquid" total={total} className="mt-3" />
      <p className="mt-1.5 text-body text-muted-foreground">{a ? `Held by ${a.atMost ? "at most " : ""}${a.count.toLocaleString()} addresses` : <Empty why={NOT_READ} />}</p>
      {notes && (
        <FactGroup className="mt-1.5">
          {!holders.labelsOk && <Fact label="Labels">unavailable</Fact>}
          {holders.mismatch != null && <Fact label="Readings disagree by">{dagAmount(holders.mismatch)}</Fact>}
        </FactGroup>
      )}
    </>
  );
}

export default function VesselBody({ id }: { id: PlantId }) {
  const supply = useSupplyStocks("Vessel card");
  const holders = supply?.holders ?? null;
  const readings = tankReadings(supply?.stocks ?? null, holders);
  const sources = holderSources(id, holders?.labelsOk === true);
  const absent = absentWords(id, supply);
  const h = holdingOf(id, readings, holders, absent);
  // LOCKED is one tank with no stake (its addresses can neither spend nor stake): its split bar is the
  // one "Locked" part, its list the locked set's wallets, and its Staked section a stated zero.
  const locked = id === "locked";
  const group = HOLDER_GROUPS.has(id) ? (id as HolderGroup) : null;
  const tank = group || locked ? null : (tailOf(id) as LiquidTank);
  const listed = locked ? readings.has(id) : group ? bracketTanks(group).some((t) => readings.has(t)) : readings.has(id);

  // THE HOLDER'S OWN LIST, under its own heading.
  const own = ownTable(group, tank, holders, listed, h.liquid.amount != null ? dagAmount(h.liquid.amount) : undefined, locked);
  // STAKING, ON EVERY CARD (user, 2026-12-11: "Always show staked section in the holders card, just use
  // the 0 option"): a group's wallets' stake (Exchanges', with no staked tank, included), a container's
  // own wallets' stake, Locked's stated zero.
  const stake = !holders || locked || group === "community" ? null : group ? stakeFacts(holders, group) : tankStakeFacts(holders, tank!);

  const walletsAt = holders?.holdersAt ?? null;
  const dated = walletsAt != null && supply != null && supply.stocks.at - walletsAt > HOLDERS_STALE_MS;
  return (
    <>
      {/* THE SHARE LEADS, THE MINT IS THE FIRST SECTION (user, 2026-12-11, over the separators: the share
          bar floated between Receives and Liquid with no heading — it is the card's lead, the summary of
          the Liquid and Staked sections below; 2026-12-10: "Move 'receives x % of each mint' as the 1st
          section. If it does not receive a mint, mention that instead"): what this holder is paid of each
          mint, or that it is paid nothing — `holderCards.mintShareOf`. */}
      <HoldingTop h={h} first={locked ? "Locked" : "Liquid"} liquidStated={own != null} />
      <MintReceipt holder={locked ? "locked" : group ?? tank!} />
      {/* STACKED, NO TABS (user, 2026-12-07, over the counted tabs: Transfers "remove the tab", and the
          list and the staking "are unrelated to be both tabs next to each other"): the holder's own list
          under its own heading, then its staking. */}
      {own}
      {/* Community's staked tank is a remainder: under the STAKED heading (headed by its amount like every
          holder's — user, 2026-12-10, over 2026-12-07's "no empty Staking heading", when it carried no
          figure) the standard's three lines as remainders of exact totals (`CommunityStakeSection`, user
          2026-12-10: "use the standard we agreed on"), then what qualifies the remainder. */}
      {group === "community" && (
        <>
          <SectionLabel label="Staked" total={h.staked.amount != null ? dagAmount(h.staked.amount) : undefined} className="mt-4" />
          <div className="mt-1.5">
            {holders && supply && <CommunityStakeSection holders={holders} delegated={supply.stocks.delegated} staked={h.staked.amount} />}
          </div>
          {holders && <div className="mt-2.5"><CommunityStakeFacts holders={holders} /></div>}
        </>
      )}
      {group !== "community" && (
        <>
          <SectionLabel label="Staked" total={h.staked.amount != null ? dagAmount(h.staked.amount) : undefined} className="mt-4" />
          <div className="mt-1.5">{locked ? NOTHING_STAKED : stake && <StakeSection s={stake} />}</div>
        </>
      )}
      {/* THE REFERENCES ARE THE FOOT (user, 2026-12-11: "Source" read as a Staked row): below one
          hairline, as every card's reference values. */}
      {(dated || sources.length > 0) && (
        <Foot>
          {dated && <Fact label="Wallets read"><Stamp ms={walletsAt} /></Fact>}
          <HolderSourceFact sources={sources} />
        </Foot>
      )}
    </>
  );
}

/** The holder's LIQUID level, headed by its amount like the Staked section under it (user, 2026-12-10:
 *  "'wallets' and 'staking' is inconsistent; all is related to wallets, and it's liquid vs staking" — the
 *  two sections are the split bar's two words), listing what makes it up: Exchanges by exchange, Metagraphs
 *  by network, a container's wallets ("at least" when a balance was not read). Null where it holds none. */
function ownTable(
  group: HolderGroup | null, tank: LiquidTank | null, holders: HolderPartition | null, listed: boolean, total: ReactNode, locked = false,
): ReactNode {
  if (!holders || !listed) return null;
  // Locked's wallets, under the split bar's own word (the stranded Stardust address named, the frozen
  // six by DAGScan's label where it has one).
  if (locked) {
    const rows = lockedWallets(holders);
    return rows.length ? <WalletTable rows={rows} label="Locked" total={total} /> : null;
  }
  if (group === "exchanges") {
    if (!holders.labelsOk) return null;
    const rows = exchangeRows(holders);
    return rows.length ? <LabelTable rows={rows} total={total} name="Exchange" /> : null;
  }
  if (group === "metagraphs") {
    const rows = metagraphRows(holders);
    return rows.length ? <MetagraphTable rows={rows} total={total} /> : null;
  }
  // Community lists no wallets (user, 2026-12-07: "ignore the lattice treasury … Instead, can we show
  // the number of addresses perhaps?"): its addresses are counted in the table's place (`CommunityLiquid`).
  if (group === "community") return <CommunityLiquid holders={holders} total={total} />;
  if (!tank) return null;
  const rows = tankWallets(holders, tank);
  if (!rows.length) return null;
  return (
    <>
      <WalletTable rows={rows} total={total} />
      {tank === "bridge" && <BridgeSources />}
    </>
  );
}

/** What a holder receives of each mint, first on its card: its share as the protocol splits it, or none.
 *  A share paid to two classes is a BREAKDOWN, in the card's own section shape (user, 2026-12-11: "add a
 *  separator between receives and as validators / delegators and present those as a breakdown of the
 *  total; its unclear they are related"): the heading states the whole share over its hairline, the
 *  classes stand under it as the Liquid and Staked sections' parts do — each stated (user, 2026-12-10:
 *  "show how much % for each type"). */
function MintReceipt({ holder }: { holder: HolderGroup | LiquidTank | "locked" }) {
  const m = mintShareOf(holder);
  const whole = m ? `${percentWords(m.share, { digits: 0 })} of each mint` : "No share of the mint";
  if (!m?.parts.length) {
    return (
      <FactGroup className="mt-3">
        <Fact label="Receives">{whole}</Fact>
      </FactGroup>
    );
  }
  return (
    <div className="mt-4">
      <SectionLabel label="Receives" total={whole} />
      <FactGroup className="mt-1.5">
        {m.parts.map((p) => <Fact key={p.as} label={p.as.charAt(0).toUpperCase() + p.as.slice(1)}>{percentWords(p.share, { trim: true })}</Fact>)}
      </FactGroup>
    </div>
  );
}

/** Community's staked tank is a remainder with no stake facts of its own: only what qualifies it — the
 *  readings' disagreement, and the named wallets whose stake was not read and so is counted here. */
function CommunityStakeFacts({ holders }: { holders: HolderPartition }) {
  const u = holders.unread.staked;
  const unread = u.treasury + u.stardust + u.foundation + u.exchanges + u.bridge + u.metagraphs;
  if (holders.stakedMismatch == null && unread === 0) return null;
  return (
    <FactGroup>
      {holders.stakedMismatch != null && <Fact label="Readings disagree by">{dagAmount(holders.stakedMismatch)}</Fact>}
      {unread > 0 && <Fact label="Stake not read">{`${unread.toLocaleString()} ${plural(unread, "wallet")}, counted here`}</Fact>}
    </FactGroup>
  );
}

/** THE STAKING SECTION — one component for a group's staked tank and a container's own wallets' stake
 *  (user, 2026-12-10: "Standard component for the staking section, if 0 just show a simple text, if not 0
 *  show the principal/accruing/unstaking section but without the 'stake read'"): nothing until a wallet's
 *  stake was read; a measured zero is one line (a zero with wallets unread is a floor, not stated — rule
 *  10); else Principal, Accruing and Unstaking, "at least" when some wallets were not read. No read time
 *  and no wallet count: the stake's age is the sampler's concern, and the figures are the section. */
const NOTHING_STAKED = <p className="text-body text-muted-foreground">Nothing staked</p>;
function StakeSection({ s }: { s: StakeFacts }) {
  if (s.read === 0) return null;
  if (s.principal + s.accruing + s.unbonding <= 0) return s.unread > 0 ? null : NOTHING_STAKED;
  const at = s.unread > 0 ? "at least " : "";
  return (
    <FactGroup>
      <Fact label="Principal">{`${at}${dagAmount(s.principal)}`}</Fact>
      <Fact label="Accruing">{`${at}${dagAmount(s.accruing)}`}</Fact>
      <Fact label="Unstaking">{`${at}${dagAmount(s.unbonding)}`}</Fact>
    </FactGroup>
  );
}
