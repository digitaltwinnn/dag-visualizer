"use client";

import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { CARD_TABLE, CUT_ROW, Empty, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth, nameWidth, shareWords } from "@/components/inspector/parts";
import { networkMark } from "@/components/explorer/nodeRow";
import { cn } from "@/lib/utils";
import type { Figure, HolderSource, LabelRow, MetagraphRow, WalletRow } from "@/src/data/holderCards";
import { BRIDGE_CHAINS, DAGSCAN_SITE, TESSELLATION_SOURCE } from "@/src/engine/config";
import { compactDag, midHash, dagAmount } from "@/src/util/format";

// THE HOLDER CARDS' PARTS (2026-12-02): the tables and the credit the Vessel card's holder sections
// share — a tank's wallets, a labelled breakdown, the Metagraphs card's networks. Every row is one the
// partition read; a balance not read is the dash and makes its table a floor, said once on the
// section label ("at least"), the deck card's device. Addresses are the card tables' short mono token
// (`midHash`, the Block card's transfers'), not copyable in a row, as there.

/** An amount as a card states it: "at least" when some of what it sums was not read, "at most" for a
 *  remainder that still holds named wallets not read. */
export const figureWords = (f: Figure): string => `${f.floor ? "at least " : f.ceiling ? "at most " : ""}${dagAmount(f.amount)}`;
const rowAddr = (a: string) => midHash(a, 10);
const fig = (v: number | null) => (v == null ? "···" : compactDag(v));

/** A tank's wallets: name, address, balance. */
export function WalletTable({ rows, label = "Liquid", total, bare = false }: { rows: readonly WalletRow[]; label?: string; total?: ReactNode; /** In a tab that names it: no section label (a balance not read is its row's dash). */ bare?: boolean }) {
  if (!rows.length) return null;
  const floor = rows.some((r) => r.balance == null);
  return (
    <>
      {!bare && <SectionLabel label={label} total={total} unit={floor ? "at least" : undefined} className="mt-3" />}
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
export function LabelTable({ rows, label = "Liquid", total, name, bare = false }: { rows: readonly LabelRow[]; label?: string; total?: ReactNode; name: string; bare?: boolean }) {
  if (!rows.length) return null;
  const floor = rows.some((r) => r.unread > 0);
  return (
    <>
      {!bare && <SectionLabel label={label} total={total} unit={floor ? "at least" : undefined} className="mt-3" />}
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
 *  its ROLE in that network's snapshot record — "Owner", or "Staking" with the fee discount its balance
 *  sets — so the rows add up to the tank. THE RECORD'S OWN WORD (user, 2026-12-11, on "pays its fees":
 *  "the metagraph address can be different from the paying address, also NDT … has no nodes and no
 *  snapshots so it is not 'paying its fees' because it does not have to"): the protocol debits a
 *  snapshot's fee from the owner address, but a network that seals no snapshot pays nothing, so the row
 *  names the role and claims no payment. */
export function MetagraphTable({ rows, total, bare = false }: { rows: readonly MetagraphRow[]; total?: ReactNode; bare?: boolean }) {
  if (!rows.length) return null;
  const role = (r: MetagraphRow): string => {
    const words: string[] = [];
    if (r.roles.includes("owner")) words.push("Owner");
    if (r.roles.includes("staking")) words.push(r.discount == null ? "Staking" : `Staking, ${offWords(r.discount)}`);
    return words.join("; ");
  };
  const floor = rows.some((r) => r.balance == null);
  return (
    <>
      {!bare && <SectionLabel label="Liquid" total={total} unit={floor ? "at least" : undefined} className="mt-3" />}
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

/** A Source's words: the protocol's own source and DAGScan as links, in the link language; the
 *  metagraphs' snapshot records as plain words (they are read off the block explorer's API). */
function SourceWords({ source }: { source: HolderSource }) {
  if (source === "dagscan") return <DagscanLink />;
  if (source === "records") return <span>Snapshot records</span>;
  return (
    <a href={TESSELLATION_SOURCE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline focus-visible:underline">
      Tessellation
      <ExternalLink aria-hidden className="size-3" />
    </a>
  );
}

/** THE HOLDER'S SOURCE, A FACT ROW ON EVERY HOLDERS CARD (user, 2026-12-11: the foot's credit "looks tiny
 *  and should also be in every holders card content, the site should be right aligned"): what placed its
 *  wallets (`holderCards.holderSources`), each on its own line, right-aligned like every fact's value.
 *  Nothing when no source applies. */
export function HolderSourceFact({ sources }: { sources: readonly HolderSource[] }) {
  if (!sources.length) return null;
  return (
    <Fact label="Source">
      <span className="inline-flex flex-col items-end gap-0.5">
        {sources.map((s) => <SourceWords key={s} source={s} />)}
      </span>
    </Fact>
  );
}

/** ONE SPLIT BAR with its legend: two parts of one whole, the first in the accent, the second dim — a
 *  holding's Liquid and Staked. The bar is drawn only for two
 *  or more parts, every one read, over a whole above zero; the legend states what is read — its words, or
 *  its label alone where the card states the amount under its own heading (`stated`; user, 2026-12-11, of
 *  the review's "the Holders card states 1.8B liquid and 997M staked twice"). */
export function SplitBar({ parts }: { parts: readonly { label: string; amount: number | null; words: ReactNode; stated?: boolean }[] }) {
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
              {p.label}{!p.stated && <> <span className="font-semibold text-foreground">{p.words}</span></>}
            </span>
          ),
        )}
      </div>
    </>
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
