"use client";

import { cn } from "@/lib/utils";
import { useStore } from "@/src/store/store";
import { ledgerNetwork } from "@/src/engine/domain/tickNet";
import { UNLISTED_ID } from "@/src/data/unlisted";
import { metagraphById } from "@/src/data/network";
import { identityHudCss } from "@/src/palette/identity";
import { Resolving } from "@/components/state/StateAtoms";
import { useMinHold } from "@/components/useMinHold";
import { CONTENT_EASE } from "@/components/RollSwap";
import { CARD_TABLE, Lead, RecordLine, TableHead, TABLE_FIG, TABLE_ROW, UnitMarks, CUT_ROW, countable, figWidth, nameWidth } from "@/components/inspector/parts";
import { useFeedRead } from "@/components/useFeedRead";
import { plural } from "@/src/util/format";

// The anchored block on the snapshot card: a ranked breakdown of the metagraph snapshots this
// global tick anchored — the breakdown table's `name · count · squares` rows, sorted desc, ALL of
// them (no cap; facts), unlisted as a neutral row. Bars = share of the total, so length is
// comparable across the whole list. Source = the EXACT raw-L0 read only (no polled floor); while
// it loads we show the header + "reading…".
//
// THE ROWS ARE READINGS, NOT DISCLOSURES (user, 2026-10-03: "remove the breakdown for each
// metagraph row — it will show in the child metagraph card anyway"). Each row used to be an
// accordion opening a stat line (`N snapshots, P%, KB, DAG`) for that network in this tick: a
// second, smaller card inside the card, restating what the rung below it is for. The row says who
// anchored and how many; the network's own card, one step down the ladder, says the rest. The
// network the chamber is resolved against stays highlighted in place, in its hue.
/** THE BREAKDOWN TABLE'S ROWS (`visuals.html`, user 2026-10-02): name, one square per unit while the
 *  total is countable (a share bar above that), count — in the dossier's columns. Shared by the
 *  anchored breakdown and the Data blocks register's section of the Global snapshot card (its data
 *  updates by network — user, 2026-11-07: "work on the global snapshot body also"). `focusId` is the row the chamber resolves against: highlighted in place
 *  by a faint identity-hue wash, its name in the hue. Unlisted (no hue) wears the CORE tone. */
export function BreakdownRows({ rows, denom, focusId, head = { name: "Network", figure: "" }, format }: {
  rows: readonly { id: string; label: string; hue: string | null; n: number }[];
  denom: number;
  focusId: string | null;
  /** The card table's column row (option A, 2026-11-09) — a count by network unless said. */
  head?: { name: string; figure: string };
  /** An AMOUNT rather than a count (the Supply view's burn by network, 2026-12-02): each figure is
   *  printed through it and the mark is always the share bar — an amount has no units to square. */
  format?: (n: number) => string;
}) {
  const pct = (n: number) => (denom > 0 ? (n / denom) * 100 : 0);
  const units = !format && countable(denom);
  const fig = (n: number): string | number => (format ? format(n) : n);
  // No record, no table (user, 2026-11-29: "If no snapshots anchored, remove the table section
  // entirely") — the lead already says nothing anchored; one record is a fact line.
  if (rows.length === 0) return null;
  if (rows.length === 1) {
    const r = rows[0]!;
    return <RecordLine name={r.label} hue={r.hue ?? "var(--core)"} figure={fig(r.n)} tone={!r.hue ? "muted" : r.id === focusId ? "selected" : "plain"} />;
  }
  return (
    <div className={cn(CARD_TABLE, CONTENT_EASE)} style={{ ...figWidth(rows.map((r) => fig(r.n)), head.figure), ...nameWidth(rows.map((r) => r.label)) }}>
      <TableHead name={head.name} figure={head.figure} />
      {rows.map((r) => {
        const isSel = r.id === focusId;
        return (
          // The wash fills its band of the framed table (`CARD_TABLE`).
          <div
            key={r.id}
            className={cn(CUT_ROW, TABLE_ROW)}
            style={isSel ? ({ background: `color-mix(in oklch, ${r.hue ?? "var(--primary)"} 16%, transparent)` } as const) : undefined}
          >
            <span
              className={cn("min-w-0 truncate", !r.hue ? "italic text-muted-foreground" : isSel ? "font-semibold" : "text-foreground")}
              style={isSel && r.hue ? { color: r.hue } : undefined}
            >
              {r.label}
            </span>
            <UnitMarks count={r.n} color={r.hue ?? "var(--core)"} units={units} frac={pct(r.n) / 100} />
            <span className={cn(TABLE_FIG, "text-foreground")}>{fig(r.n)}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function AnchoredTags({
  ordinal,
  anchored,
}: {
  ordinal: number;
  anchored: number | null;
}) {
  useFeedRead(["exact"], "AnchoredTags");
  // The highlighted row is the network the chamber resolves against: the one picked INSIDE this
  // tick, else the filter (`ledgerNetwork`).
  const filter = useStore((s) => ledgerNetwork({ filter: s.filter, tickNet: s.tickNet, snapOrdinal: ordinal }));
  const exact = useStore((s) => s.snapshotExact[ordinal]);
  const cfg = metagraphById(filter);
  const focusId = cfg?.id ?? null;

  // Rule 10: an ABSENT count is not zero. `anchored` is null whenever the polled feed carries no
  // `metagraphSnapshotCount` for this tick, and the exact read may not have landed yet — so the
  // count is a HELD SLOT (stars, reserving its width so the sentence doesn't reflow when the
  // number lands) and states nothing at all once the read has provably failed. A bold
  // "0 snapshots anchored" sitting above a block that was still resolving was exactly the
  // fabricated number the rule exists to prevent.
  const total = anchored ?? exact?.anchored ?? null;
  const channels = exact?.channels ?? null;
  // A FAILED exact read (RawSnapshotBridge records it) is this block's give-up signal: the
  // twinkling stars promise a breakdown that is no longer coming, so they terminate on an honest
  // word. The header's total stays WHEN THE POLLED FEED CARRIES ONE — that is a different (and
  // still live) source. With no polled count either, the sentence has no subject and the failure
  // word stands alone; stars there would promise an arrival that already gave up.
  const missed = useStore((s) => s.exactMiss[ordinal] != null) && !exact;

  // Hold the ACQUIRING "resolving" row for one calm cycle even if the exact read lands sooner,
  // then fade it out (concern #8) — a fast resolve shouldn't blink the node-stars away. While
  // held (or genuinely pre-exact) we stay on the acquiring branch and suppress the "from M
  // metagraphs" count (it only reads once the breakdown is actually shown).
  const resolveHold = useMinHold(!exact && !missed);
  const acquiring = !exact || resolveHold.show;

  // Header (whenever a count exists or is coming): "N snapshots anchored from M metagraphs".
  const countLost = total == null && missed && !resolveHold.show;
  // THE LEAD SAYS IT ONCE (user, 2026-11-29): "N snapshots from M metagraphs" — the count and the
  // relation in one sentence; the section row that restated the count over the table is gone, and the
  // framed table (`CARD_TABLE`) is its own division.
  const header = countLost ? null : (
    <>
      <Lead>
        {total === 0
          ? "No metagraph anchored into this snapshot"
          : channels != null && !acquiring
            ? // HOW MANY, AND FROM HOW MANY (user, 2026-11-29: the section row above the table said the
              // count the lead now carries — "remove the row … mention not only the metagraphs but also
              // how many they anchored").
              total != null
              ? `Anchored ${total} ${plural(total, "snapshot")} from ${channels} ${plural(channels, "metagraph")}`
              : `Anchored by ${channels} ${plural(channels, "metagraph")}`
            : missed && !resolveHold.show
              ? // Two words (user, 2026-10-04: "why so much text, just say 'read failed'"); the
                // lead is the failure's one statement, so the line under the label is gone.
                "Read failed"
              : // THE READ IN FLIGHT IS THE LEAD'S OWN CUE (user, 2026-11-09: "the same treatment" as the
                // scene callout): the shared `Resolving` atom where the sentence will land — it was a
                // sentence here and a second stars-and-word row under the section label, two cues
                // for one read. It holds one calm cycle (`resolveHold`) and fades out, as the row did.
                <Resolving className={cn(resolveHold.fading && "animate-hold-fade-out motion-reduce:animate-none")} />}
      </Lead>
    </>
  );

  if (acquiring) {
    return (
      <div className="mt-1">
        {header}
      </div>
    );
  }

  // Rows from the exact per-metagraph breakdown: listed (named/hued, expandable) + one aggregate
  // unlisted row (neutral, not expandable).
  type Row = { id: string; label: string; hue: string | null; n: number };
  const listed: Row[] = [];
  for (const [addr, { count }] of Object.entries(exact.perMeta)) {
    const c = metagraphById(addr);
    if (c) listed.push({ id: addr, label: c.name || c.ticker, hue: identityHudCss(c.id), n: count });
  }
  listed.sort((a, b) => b.n - a.n);

  // The genuinely-unlisted metagraphs are in `perMeta` too (addresses not in config) — one neutral
  // row at the bottom. It is never the network selection, so it never gets the hue wash.
  const rows: Row[] = [...listed];
  if (exact.unlistedCount > 0) rows.push({ id: UNLISTED_ID, label: UNLISTED_ID, hue: null, n: exact.unlistedCount });

  return (
    <div className="mt-1">
      {header}
      {/* The list EASES IN on every reveal (the no-pop rule's arrival ease): following live,
          each tick swaps this block to "resolving" and back, and the rows popped with slightly
          different members every ~4s — the container mounts fresh at each acquiring→rows flip,
          so the mount entrance is exactly per-reveal. Bar widths carry no transition: the
          remount means there is never an old width to ease from. */}
      <BreakdownRows rows={rows} denom={total ?? exact.anchored} focusId={focusId} />
    </div>
  );
}
