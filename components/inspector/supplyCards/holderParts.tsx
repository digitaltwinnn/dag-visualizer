"use client";

import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { CARD_TABLE, CUT_ROW, Empty, Fact, FactGroup, Foot, FootRow, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth, nameWidth, shareWords } from "@/components/inspector/parts";
import { networkMark } from "@/components/explorer/nodeRow";
import { cn } from "@/lib/utils";
import type { Figure, LabelRow, MetagraphRow, WalletRow } from "@/src/data/holderCards";
import { MINT_SPLIT, type TeamTank } from "@/src/data/supplyFacts";
import { BRIDGE_CHAINS, DAGSCAN_SITE } from "@/src/engine/config";
import { compactDag, midHash } from "@/src/util/format";

// THE HOLDER CARDS' PARTS (2026-12-02): the tables and the credit the Vessel card's holder sections
// share — a tank's wallets, a labelled breakdown, the Metagraphs card's networks. Every row is one the
// partition read; a balance not read is the dash and makes its table a floor, said once on the
// section label ("at least"), the deck card's device. Addresses are the card tables' short mono token
// (`midHash`, the Block card's transfers'), not copyable in a row, as there.

const dag = (v: number) => `${compactDag(v)} $DAG`;
/** An amount as a card states it: "at least" when some of what it sums was not read, "at most" for a
 *  remainder that still holds named wallets not read. */
export const figureWords = (f: Figure): string => `${f.floor ? "at least " : f.ceiling ? "at most " : ""}${dag(f.amount)}`;
const rowAddr = (a: string) => midHash(a, 10);
const fig = (v: number | null) => (v == null ? "···" : compactDag(v));

/** "N wallet(s)". */
export const walletsWord = (n: number) => `${n.toLocaleString()} ${n === 1 ? "wallet" : "wallets"}`;

/** A tank's wallets: name, address, balance. */
export function WalletTable({ rows, label = "Wallets", bare = false }: { rows: readonly WalletRow[]; label?: string; /** In a tab that names it: no section label (a balance not read is its row's dash). */ bare?: boolean }) {
  if (!rows.length) return null;
  const floor = rows.some((r) => r.balance == null);
  return (
    <>
      {!bare && <SectionLabel label={label} unit={floor ? "at least" : undefined} className="mt-3" />}
      <div className={cn(CARD_TABLE, !bare && "mt-1.5")} style={{ ...figWidth(rows.map((r) => fig(r.balance)), "$DAG"), ["--cut-name" as string]: "10em" }}>
        <TableHead name="Name" mark="Address" figure="$DAG" />
        {rows.map((r) => (
          <div key={r.address} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{r.name ?? <Empty why="No name" />}</span>
            <span className="min-w-0 truncate font-mono text-foreground-dim">{rowAddr(r.address)}</span>
            <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{r.balance == null ? <Empty why="Not read" /> : compactDag(r.balance)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** A labelled breakdown — per exchange, or the bridge's wallets by label: name, wallets, balance. */
export function LabelTable({ rows, label, name, bare = false }: { rows: readonly LabelRow[]; label: string; name: string; bare?: boolean }) {
  if (!rows.length) return null;
  const floor = rows.some((r) => r.unread > 0);
  return (
    <>
      {!bare && <SectionLabel label={label} unit={floor ? "at least" : undefined} className="mt-3" />}
      <div className={cn(CARD_TABLE, !bare && "mt-1.5")} style={{ ...figWidth(rows.map((r) => compactDag(r.balance)), "$DAG"), ["--cut-name" as string]: "10em" }}>
        <TableHead name={name} mark="Wallets" figure="$DAG" />
        {rows.map((r) => (
          <div key={r.name} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{r.name}</span>
            <span className="min-w-0 text-right tabular-nums text-foreground-dim">{r.wallets.toLocaleString()}</span>
            <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{compactDag(r.balance)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** The staking wallet's fee discount, as a share off the fee ("50% off"). */
const offWords = (d: number) => `${shareWords(d, 1) ?? "0%"} off`;

/** The Metagraphs card's wallets: each wallet the Metagraphs tank sums, once, with its network and
 *  what it does there — the owner "pays its fees", the staking wallet earns the discount its balance
 *  sets — so the rows add up to the tank. */
export function MetagraphTable({ rows, bare = false }: { rows: readonly MetagraphRow[]; bare?: boolean }) {
  if (!rows.length) return null;
  const role = (r: MetagraphRow): string => {
    const words: string[] = [];
    if (r.roles.includes("owner")) words.push("pays its fees");
    if (r.roles.includes("staking")) words.push(r.discount == null ? "staking" : `staking, ${offWords(r.discount)}`);
    return words.join("; ");
  };
  const floor = rows.some((r) => r.balance == null);
  return (
    <>
      {!bare && <SectionLabel label="By network" unit={floor ? "at least" : undefined} className="mt-3" />}
      <div className={cn(CARD_TABLE, !bare && "mt-1.5")} style={{ ...figWidth(rows.map((r) => fig(r.balance)), "$DAG"), ...nameWidth([...rows.map((r) => networkMark(r.netId).label), "Network__"]) }}>
        <TableHead name="Network" mark="Wallet" figure="$DAG" />
        {rows.map((r) => (
          <div key={r.address} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{networkMark(r.netId).label}</span>
            {/* The role wraps, never truncates: "staking, under 1% off" is the fact the row is for. */}
            <span className="min-w-0 text-foreground-dim">{role(r)}</span>
            <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{r.balance == null ? <Empty why="Not read" /> : compactDag(r.balance)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** The parts whose group rests on DAGScan's labels: their cards credit DAGScan. A staking valve pair is
 *  its group's as its staked tank is (the valve's figures are placed by the same labels). */
export const LABEL_CREDITED: ReadonlySet<string> = new Set([
  "team", "exchanges", "community",
  "liq.foundation", "liq.exchanges", "liq.bridge", "liq.community",
  "stk.foundation", "stk.exchanges", "stk.bridge", "stk.community",
  "valve.foundation", "valve.exchanges", "valve.bridge", "valve.community",
]);

/** DAGScan's site as a link, written as its website (user, 2026-12-07: "provide a link to dagscan instead
 *  of plain text" → "mention the link as a website, not just its name"): the domain, as the dossier's
 *  Site row writes one, in the link language — the accent and the ExternalLink glyph. */
export function DagscanLink() {
  return (
    <a
      href={DAGSCAN_SITE}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline focus-visible:underline"
    >
      {DAGSCAN_SITE.replace(/^https?:\/\//, "")}
      <ExternalLink aria-hidden className="size-3" />
    </a>
  );
}

/** DAGScan's credit, ONCE at the foot of a holder card that rests on it — its labels, Community's
 *  address count, the unbonding queue (user, 2026-12-07: "don't show in tabs and just once at the
 *  bottom of the card"). */
export function SourceCredit() {
  return (
    <Foot>
      <FootRow label="Source" value={<DagscanLink />} mono={false} />
    </Foot>
  );
}

/** ONE SPLIT BAR with its legend: two parts of one whole, the first in the accent, the second dim — a
 *  holding's Liquid and Staked. The bar is drawn only for two
 *  or more parts, every one read, over a whole above zero; the legend always states what is read. */
export function SplitBar({ parts }: { parts: readonly { label: string; amount: number | null; words: ReactNode }[] }) {
  const tone = (i: number) => (i === 0 ? "bg-[var(--primary)]" : "bg-foreground-dim");
  const total = parts.reduce((t, p) => t + (p.amount ?? 0), 0);
  const bar = parts.length > 1 && parts.every((p) => p.amount != null) && total > 0;
  return (
    <>
      {bar && (
        <div aria-hidden className="mt-1 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {parts.map((p, i) => (p.amount! > 0 ? <span key={p.label} className={cn("h-full rounded-full", tone(i))} style={{ flex: p.amount! }} /> : null))}
        </div>
      )}
      <div className={cn("flex flex-wrap items-baseline justify-between gap-x-3 text-body", bar ? "mt-1" : "mt-0.5")}>
        {parts.map((p, i) =>
          p.words == null ? null : (
            <span key={p.label} className="inline-flex items-baseline gap-1.5 text-muted-foreground">
              <span aria-hidden className={cn("inline-block size-1.5 flex-none self-center rounded-full", tone(i))} />
              {p.label} <span className="font-semibold text-foreground">{p.words}</span>
            </span>
          ),
        )}
      </div>
    </>
  );
}

/** A team tank's mint share, as the protocol states it. */
export function MintShare({ tank }: { tank: TeamTank }) {
  const share = tank === "treasury" ? MINT_SPLIT.protocol : tank === "stardust" ? MINT_SPLIT.stardust : null;
  if (share == null) return null;
  return (
    <FactGroup className="mt-2.5">
      <Fact label="Receives">{`${Math.round(share * 100)}% of each mint`}</Fact>
    </FactGroup>
  );
}

/** The chains the Bridge carries $DAG to (user, 2026-12-07: "mention which bridges it actually offers"
 *  → "Add the chains line"), as Constellation's bridge docs list them (`config.BRIDGE_CHAINS`). */
export function BridgeChains() {
  return (
    <FactGroup className="mt-2.5">
      <Fact label="Chains">{BRIDGE_CHAINS.map((c) => c.name).join(", ")}</Fact>
    </FactGroup>
  );
}

/** One plain sentence under a card's facts. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="m-0 mt-2 text-body leading-snug text-foreground-dim">{children}</p>;
}
