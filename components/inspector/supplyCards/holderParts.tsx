"use client";

import type { ReactNode } from "react";
import { CARD_TABLE, CUT_ROW, Empty, Foot, FootRow, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth, shareWords } from "@/components/inspector/parts";
import { networkMark } from "@/components/explorer/nodeRow";
import { cn } from "@/lib/utils";
import type { Figure, LabelRow, MetagraphRow, WalletRow } from "@/src/data/holderCards";
import { compactDag, midHash } from "@/src/util/format";

// THE HOLDER CARDS' PARTS (2026-12-02): the tables and the credit the Vessel card's holder sections
// share — a tank's wallets, a labelled breakdown, the Metagraphs card's networks. Every row is one the
// partition read; a balance not read is the dash and makes its table a floor, said once on the
// section label ("at least"), the deck card's device. Addresses are the card tables' short mono token
// (`midHash`, the Block card's transfers'), not copyable in a row, as there.

const dag = (v: number) => `${compactDag(v)} $DAG`;
/** An amount as a card states it: "at least" when some of what it sums was not read. */
export const figureWords = (f: Figure): string => `${f.floor ? "at least " : ""}${dag(f.amount)}`;
const rowAddr = (a: string) => midHash(a, 10);
const fig = (v: number | null) => (v == null ? "···" : compactDag(v));

/** "N wallet(s)". */
export const walletsWord = (n: number) => `${n.toLocaleString()} ${n === 1 ? "wallet" : "wallets"}`;

/** A tank's wallets: name, address, balance. */
export function WalletTable({ rows, label = "Wallets" }: { rows: readonly WalletRow[]; label?: string }) {
  if (!rows.length) return null;
  const floor = rows.some((r) => r.balance == null);
  return (
    <>
      <SectionLabel label={label} unit={floor ? "at least" : undefined} className="mt-3" />
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(rows.map((r) => fig(r.balance)), "$DAG"), ["--cut-name" as string]: "10em" }}>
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
export function LabelTable({ rows, label, name }: { rows: readonly LabelRow[]; label: string; name: string }) {
  if (!rows.length) return null;
  const floor = rows.some((r) => r.unread > 0);
  return (
    <>
      <SectionLabel label={label} unit={floor ? "at least" : undefined} className="mt-3" />
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(rows.map((r) => compactDag(r.balance)), "$DAG"), ["--cut-name" as string]: "10em" }}>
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

/** The Metagraphs card's networks: each network's owner wallet ("pays its fees") and staking wallet
 *  (with the discount its balance earns), one row per wallet. */
export function MetagraphTable({ rows }: { rows: readonly MetagraphRow[] }) {
  if (!rows.length) return null;
  const lines: { key: string; net: string; role: ReactNode; balance: number | null }[] = [];
  for (const r of rows) {
    if (r.owner) lines.push({ key: `${r.netId}:o`, net: r.netId, role: "pays its fees", balance: r.owner.balance });
    if (r.staking) {
      const d = r.staking.discount;
      lines.push({ key: `${r.netId}:s`, net: r.netId, role: d == null ? "staking" : `staking, ${offWords(d)}`, balance: r.staking.balance });
    }
  }
  const floor = lines.some((l) => l.balance == null);
  return (
    <>
      <SectionLabel label="By network" unit={floor ? "at least" : undefined} className="mt-3" />
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(lines.map((l) => fig(l.balance)), "$DAG"), ["--cut-name" as string]: "9em" }}>
        <TableHead name="Network" mark="Wallet" figure="$DAG" />
        {lines.map((l) => (
          <div key={l.key} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="min-w-0 truncate text-foreground">{networkMark(l.net).label}</span>
            <span className="min-w-0 truncate text-foreground-dim">{l.role}</span>
            <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{l.balance == null ? <Empty why="Not read" /> : compactDag(l.balance)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** The credit every DAGScan-derived group card carries (the spec's "Labels: DAGScan"). */
export function LabelsCredit() {
  return (
    <Foot>
      <FootRow label="Labels" value="DAGScan" mono={false} />
    </Foot>
  );
}

/** One plain sentence under a card's facts. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="m-0 mt-2 text-body leading-snug text-foreground-dim">{children}</p>;
}
