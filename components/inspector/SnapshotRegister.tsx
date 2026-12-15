"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { useStore } from "@/src/store/store";
import { ledgerNetwork } from "@/src/engine/domain/tickNet";
import { carriesData } from "@/src/engine/domain/dataMark";
import { metagraphById } from "@/src/data/network";
import { dataUpdatesOf } from "@/src/data/ledgerMeasure";
import { blockReadOf } from "@/src/data/blockReads";
import { getBlockWindow, onBlockWindow } from "@/src/data/pastWindow";
import { anchoredBlocks } from "@/src/data/blockWindow";
import { UNLISTED_ID } from "@/src/data/unlisted";
import { identityHudCss } from "@/src/palette/identity";
import { plural, shortBlockHash } from "@/src/util/format";
import { blockMeasureText } from "@/src/data/blockMeasure";
import { useFeedRead } from "@/components/useFeedRead";
import { tickerOf } from "@/components/explorer/nodeRow";
import { IDENT_INK } from "@/components/identInk";
import { BreakdownRows } from "@/components/inspector/AnchoredTags";
import { CARD_TABLE, CUT_ROW, Lead, TABLE_FIG, TABLE_ROW, TableHead, figWidth } from "@/components/inspector/parts";
import { Resolving } from "@/components/state/StateAtoms";
import { CONTENT_EASE } from "@/components/RollSwap";

// THE GLOBAL SNAPSHOT CARD'S REGISTER SECTION (user, 2026-11-07: "work on the global snapshot body
// also", then the design round's picks — data 1, transaction 1). The card's body speaks the
// register's subject, as its scene label does:
//  · Transaction blocks — THE BLOCKS THEMSELVES, one row each (the explorer's block row: the chain's
//    ticker in its hue, the short hash, how much it moved — a dash until its read lands), newest
//    first. THE ROWS ARE READINGS, NOT DOORS (user, 2026-11-07: "blocks is designed as a clickable /
//    colored row while in the other variations it's not" — the anchored breakdown's 2026-10-03 rule:
//    the row says what was accepted, the Block card one rung down says the rest); the committed
//    block is highlighted in place in its chain's hue, as the resolved network is in the breakdown.
//  · Data blocks — the DATA UPDATES by network, the breakdown table's rows (one square per update
//    while countable); the data-block count is a fact of the whole tick and lives in the lead
//    ("Carried 10 data blocks with 23 updates"). A network that carried none is left out (the
//    register's rule).
// The anchored breakdown (`AnchoredTags`) is the Metagraph snapshots register's. Honesty (rule 10): a
// tick the window does not hold, or whose exact read has not landed, says so in the lead and lists
// nothing.

type BlockTick = NonNullable<ReturnType<NonNullable<ReturnType<typeof getBlockWindow>>["blockTick"]>>;

/** The tick's blocks, the DAG's first, then each chain's newest snapshot first. */
function tickBlockRows(t: BlockTick | null, ordinal: number): { chain: string; hash: string; ordinal: number }[] {
  const rows: { chain: string; hash: string; ordinal: number }[] = [];
  for (const hash of t?.blocks ?? []) rows.push({ chain: "dag", hash, ordinal });
  for (const [chain, snaps] of Object.entries(t?.metaSnaps ?? {})) {
    for (const r of [...snaps].sort((a, b) => b.ordinal - a.ordinal)) for (const hash of r.blocks ?? []) rows.push({ chain, hash, ordinal: r.ordinal });
  }
  return rows;
}

/** How many blocks the tick accepted, for its tab: from the snapshot itself (`anchoredBlocks`). */
export function useTickBlockCount(ordinal: number, globalBlocks: readonly string[] | undefined): number | null {
  const rows = useStore((s) => s.snapshotExact[ordinal]?.rows);
  const c = anchoredBlocks(globalBlocks, rows);
  return c ? c.dag + c.token : null;
}

/** How many data blocks the tick carried, for its tab: null until its exact read lands. */
export function dataBlocksIn(rows: readonly { dataBlocks?: number; dataTxCount?: number }[] | undefined): number | null {
  if (!rows) return null;
  let n = 0;
  for (const r of rows) if (carriesData(r)) n += r.dataBlocks!;
  return n;
}

const counted = (n: number, noun: string) => `${n.toLocaleString()} ${plural(n, noun)}`;

/** WHERE THE BLOCKS CAME FROM (user, 2026-11-29: "mention also from how many metagraph snapshots, like
 *  the Snapshots tab does"): the DAG's own blocks ride the global snapshot directly, a token chain's
 *  arrive inside its metagraph snapshots, so the sentence counts those snapshots. */
function acceptedLead(c: { dag: number; token: number; snaps: number }): string {
  if (c.token === 0) return `Accepted ${counted(c.dag, "block")} from the DAG`;
  if (c.dag === 0) return `Accepted ${counted(c.token, "block")} from ${counted(c.snaps, "metagraph snapshot")}`;
  return `Accepted ${counted(c.dag + c.token, "block")}: ${c.dag.toLocaleString()} from the DAG, ${c.token.toLocaleString()} from ${counted(c.snaps, "metagraph snapshot")}`;
}

/** Transaction blocks: the tick's blocks, one reading per row. */
export function BlocksAnchored({ ordinal, globalBlocks }: { ordinal: number; globalBlocks: readonly string[] | undefined }) {
  useFeedRead(["api-blocks"], "BlocksAnchored");
  useFeedRead(["exact"], "BlocksAnchored");
  const w = useSyncExternalStore(onBlockWindow, getBlockWindow, () => null);
  const reads = useStore((s) => s.blockReads);
  const block = useStore((s) => s.block);
  const exactRows = useStore((s) => s.snapshotExact[ordinal]?.rows);
  // THE COUNT IS THE SNAPSHOT'S (`anchoredBlocks`); the rows are the window's reads of those blocks,
  // listed only when the window holds them all (under a network's filter it holds that network's alone).
  const counts = anchoredBlocks(globalBlocks, exactRows);
  const known = counts ? counts.dag + counts.token : null;
  const t = w?.blockTick(ordinal) ?? null;
  const held = tickBlockRows(t, ordinal);
  const rows = known != null && held.length === known ? held : [];
  const total = rows.length;
  const figures = rows.map((b) => {
    const read = blockReadOf(reads, b);
    return read ? blockMeasureText("amount", read) : "—";
  });
  return (
    <div className="mt-1">
      <Lead>{counts == null ? "Blocks not read for this snapshot" : known === 0 ? "No block in this snapshot" : acceptedLead(counts)}</Lead>
      {total > 0 && (
        <>

          <div className={cn(CARD_TABLE, CONTENT_EASE)} style={figWidth(figures)}>
            {/* RECORDS (option A, 2026-11-09): a block per row, its fields in columns. */}
            <TableHead name="Chain" figure="Moved" />
            {rows.map((b, i) => {
              const hue = identityHudCss(b.chain);
              const on = !!block && block.chain === b.chain && block.hash === b.hash;
              return (
                // The breakdown row's wash (`BreakdownRows`), for the committed block: its whole band.
                <div
                  key={`${b.chain}:${b.hash}`}
                  className={cn(CUT_ROW, TABLE_ROW)}
                  style={on ? ({ background: `color-mix(in oklch, ${hue} 16%, transparent)` } as const) : undefined}
                >
                  <span className={cn("min-w-0 truncate", IDENT_INK, on ? "font-semibold" : "text-foreground")} style={on ? { color: hue } : undefined}>{tickerOf(b.chain)}</span>
                  <span className="min-w-0 truncate font-mono tabular-nums text-right text-foreground">{shortBlockHash(b.hash)}</span>
                  <span className={cn(TABLE_FIG, figures[i] === "—" ? "text-muted-foreground" : "text-foreground")}>{figures[i]}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** Data blocks: the tick's data updates by network; its data blocks in the lead. */
export function DataAnchored({ ordinal }: { ordinal: number }) {
  useFeedRead(["exact"], "DataAnchored");
  const exact = useStore((s) => s.snapshotExact[ordinal]);
  const missed = useStore((s) => s.exactMiss[ordinal] != null);
  const focus = useStore((s) => ledgerNetwork({ filter: s.filter, tickNet: s.tickNet, snapOrdinal: ordinal }));
  const by = new Map<string, number>();
  let blocks = 0;
  let carrying = 0; // the metagraph snapshots that carried them, as the Snapshots tab says its metagraphs
  for (const r of exact?.rows ?? []) {
    if (!carriesData(r)) continue;
    blocks += r.dataBlocks!;
    carrying += 1;
    const key = metagraphById(r.metaId)?.id ?? UNLISTED_ID;
    by.set(key, (by.get(key) ?? 0) + (r.dataTxCount ?? 0));
  }
  // The tick's updates as the register measures them (`dataUpdatesOf`: unknown, never 0, where a
  // carrying row could not be decoded).
  const updates = exact ? dataUpdatesOf(exact.rows.filter(carriesData)) : undefined;
  const rows = [...by.entries()]
    .map(([id, n]) => {
      const c = id === UNLISTED_ID ? null : metagraphById(id);
      return c ? { id: c.id, label: c.name || c.ticker, hue: identityHudCss(c.id), n } : { id, label: UNLISTED_ID, hue: null, n };
    })
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  const lead = !exact
    ? missed ? "Read failed" : <Resolving /> // the read in flight: the shared atom, not a sentence (2026-11-09)
    : blocks === 0
      ? "No data block in this snapshot"
      : `Carried ${counted(blocks, "data block")}${updates != null ? ` with ${counted(updates, "update")}` : ""} from ${counted(carrying, "metagraph snapshot")}`;
  return (
    <div className="mt-1">
      <Lead>{lead}</Lead>
      {updates != null && updates > 0 && (
        <>
          <BreakdownRows rows={rows} denom={updates} focusId={metagraphById(focus)?.id ?? null} />
        </>
      )}
    </div>
  );
}
