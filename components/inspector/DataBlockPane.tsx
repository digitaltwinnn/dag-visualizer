"use client";

import type { CSSProperties } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import CardHead, { RailPane } from "@/components/CardHead";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { KIND_MARK_CLASS, REGISTER_ICONS } from "@/components/icons";
import { CARD_TABLE, CUT_ROW, Door, Fact, FactGroup, Foot, FOOT_HASH, FootRow, IdentityDot, LayerWho, Lead, QualifierChip, TABLE_FIG, TABLE_ROW, TableHead, UnitMarks, countable, figWidth, nameWidth } from "@/components/inspector/parts";
import { tickerOf } from "@/components/explorer/nodeRow";
import { openSnapshotRecord } from "@/components/trendDoors";
import { useFeedRead } from "@/components/useFeedRead";
import { subjectPairing, useHoverRelease } from "@/components/useSubjectPairing";
import useSubmitters from "@/components/useSubmitters";
import { dataBlockHoverKey } from "@/src/data/types";
import { SIGNER_GROUPS, metagraphById } from "@/src/data/network";
import { fmtKB, midHash, shortBlockHash } from "@/src/util/format";
import { identityHudCss } from "@/src/palette/identity";
import { submitterHudCss } from "@/src/palette/submitterHue";
import { DED_ID, SUBMITTERS, submitterLabel } from "@/src/data/submitters";
import { useStore } from "@/src/store/store";

// THE DATA BLOCK CARD (the Data blocks register, 2026-11-07 — user: "a data block is just like a tx
// block"; design round pick D2, "the batch"): one data block of a metagraph snapshot, named by its
// place in that snapshot ("3 of 10"), its UPDATES BY KIND as the body (`payloadKinds`' mechanical
// names — a wrapper name, or "records" for a flat record), its dL1 signers and its size as facts, a
// door to the snapshot's RAW record, and a foot with the snapshot's ordinal and the DIGEST the server
// takes over the block's bytes — never called a hash: the chain publishes none for a data block.
// Everything is the exact row's (`ChannelSnapRow.dataBlockRows`), so the card never reads deep.
// Its live follow is the register's (`follow.ts`'s `followNewestData` seats the newest data-carrying
// snapshot, and the scene callout says "live" for it); the card itself carries no state mark — the
// Global snapshot card above it holds the LIVE / PINNED control.
//
// WHO SUBMITTED IT (2026-11-27, the data-submitters feature): a Digital Evidence block's updates BY
// ORGANISATION as a second table under the kinds — the organisation's dot in its palette hue (the
// busiest seven carry one, every other the muted ink), its name or "Org <first 8>", its batches —
// each row previewing its organisation on `hoverSubmitter`, which lights its bands in the chamber's
// columns (a preview, never a commit). A Dor block states only how many devices checked in: devices
// are counted, never named or broken down. An unread block names no submitter (the row has none).

const DATA_ICON = REGISTER_ICONS.data;
const NO_IDS: readonly string[] = [];

export default function DataBlockPane({ onClose, collapsed, onToggle }: { onClose: () => void; collapsed?: boolean; onToggle?: () => void }) {
  useFeedRead(["exact"], "DataBlockPane");
  const sel = useStore((s) => s.dataBlock);
  const exact = useStore((s) => (s.dataBlock ? s.snapshotExact[s.dataBlock.snap.globalOrdinal] : undefined));
  // The read's give-up signal (rule 10, review 2026-11-09): a failed read ends on an honest word,
  // never a "reading" that waits forever — the snapshot cards' own `exactMiss` rule.
  const missed = useStore((s) => (s.dataBlock ? s.exactMiss[s.dataBlock.snap.globalOrdinal] != null : false));
  const hoverDataBlock = useStore((s) => s.hoverDataBlock);
  const setHoverDataBlock = useStore((s) => s.setHoverDataBlock);
  const pulseKey = useEdgePulse(sel ? `${sel.snap.metaId}:${sel.snap.ordinal}:${sel.index}` : null);
  const kind = sel && Object.hasOwn(SUBMITTERS, sel.snap.metaId) ? SUBMITTERS[sel.snap.metaId].kind : null;
  // The names and the palette are the read route's (the last 24 hours' answer is the one the chamber's
  // bridge reads too, so card and bands agree); asked only for an organisation network — DED's alone.
  const { data: who } = useSubmitters(kind === "organisation" ? { net: DED_ID, window: "24h" } : null, "DataBlockPane");
  const hoverSubmitter = useStore((s) => s.hoverSubmitter);
  const subs = useStore((s) => {
    if (!s.dataBlock) return null;
    const r = s.snapshotExact[s.dataBlock.snap.globalOrdinal]?.rows.find((x) => x.metaId === s.dataBlock!.snap.metaId && x.ordinal === s.dataBlock!.snap.ordinal);
    return r?.dataBlockRows?.[s.dataBlock.index]?.submitters ?? null;
  });
  const orgIds = kind === "organisation" && subs ? subs.map((x) => x.id) : NO_IDS;
  const setHoverSubmitter = useHoverRelease(hoverSubmitter, orgIds, useStore((s) => s.setHoverSubmitter));
  if (!sel) return null;

  const { snap, index } = sel;
  const hue = identityHudCss(snap.metaId);
  const unit = metagraphById(snap.metaId)?.ticker ?? tickerOf(snap.metaId);
  // THE CARD HOVERS ITS OWN SUBJECT (user, 2026-11-09: "hover on 'data block' card but metagraph
  // snapshot gets the hover; fix structurally"): the data block's channel, which lights the data
  // mark on its snapshot's tile — the snapshot's own tile and card answer `hoverMetaSnap` alone.
  // `components/cardHoverBoundary.test.ts` holds every subject card to its own channel.
  const pair = subjectPairing<string>(hoverDataBlock, dataBlockHoverKey(snap.metaId, snap.ordinal, index), setHoverDataBlock, hue);
  // An organisation row (or the one record's line) pairs on the organisation it names — ONE call site.
  const orgPair = (id: string, orgHue: string) => subjectPairing<string>(hoverSubmitter, id, setHoverSubmitter, orgHue);
  const row = exact?.rows.find((r) => r.metaId === snap.metaId && r.ordinal === snap.ordinal) ?? null;
  const rows = row?.dataBlockRows ?? [];
  const b = rows[index] ?? null;

  return (
    <RailPane
      entry={collapsed}
      className={pair.className}
      style={pair.style}
      onMouseEnter={pair.onMouseEnter}
      onMouseMove={pair.onMouseMove}
      onMouseLeave={pair.onMouseLeave}
      onFocus={pair.onFocus}
      onBlur={pair.onBlur}
    >
      <CardHead
        eyebrow="Data block"
        title={
          <span className="inline-flex items-center gap-2 min-w-0 max-w-full">
            <DATA_ICON aria-hidden className={KIND_MARK_CLASS} style={{ color: hue } as CSSProperties} />
            {/* ITS ID, as every snapshot and block card heads with its own (user, 2026-11-09: "says '1 of
                1', unlike a metagraph snapshot or global snapshot that says the id; use id"): the
                digest over its bytes, short — the chain publishes no hash for a data block, so the
                foot names it a digest. Its place in the snapshot is the pager's. Before the row
                lands, the place stands in. */}
            <span className="truncate font-mono tabular-nums">{b ? shortBlockHash(b.digest) : `${index + 1}`}</span>
          </span>
        }
        aside={b && !b.unread ? <QualifierChip className="tabular-nums">{b.updates.toLocaleString()} {b.updates === 1 ? "update" : "updates"}</QualifierChip> : undefined}
        titleKey={`${snap.metaId}:${snap.ordinal}:${index}`}
        onClose={onClose}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && (
        <div>
          <Lead>
            {b?.unread
              ? // UNREAD, NEVER 0 (rule 10; the data review's M3): the decoder could not read this block,
                // so its updates, kinds and signers are unknown — said once, with no count.
                "The decoder could not read this block's updates"
              : b
              ? `Carried ${b.updates.toLocaleString()} ${b.updates === 1 ? "update" : "updates"} for ${unit}, signed by ${b.signers.toLocaleString()} ${b.signers === 1 ? "validator" : "validators"}`
              : exact
                ? "This snapshot's read names no such block"
                : missed
                  ? "Read failed"
                  : "Reading the snapshot that carried it"}
          </Lead>
          {b && !b.unread && b.kinds.length > 0 && (
            <div className="mt-2 mb-2">
              {/* COUNTS BY KIND (option A, 2026-11-09): the card table, each kind's share marked in the
                  network's hue — squares while countable, a bar beyond. NO LABEL ROW ABOVE IT (user,
                  2026-11-29, the Block card's "Transfers" first: "the table below shows it already"):
                  the column row names it; one kind is a fact row, its count the lead's. */}
              {b.kinds.length === 1 ? (
                <FactGroup>
                  <Fact label="Update kind">{b.kinds[0]!.kind}</Fact>
                </FactGroup>
              ) : (
                <div className={CARD_TABLE} style={{ ...figWidth(b.kinds.map((k) => k.count.toLocaleString())), ...nameWidth(b.kinds.map((k) => k.kind)) }}>
                  <TableHead name="Update kind" figure="Updates" />
                  {b.kinds.map((k) => (
                    <div key={k.kind} className={cn(CUT_ROW, TABLE_ROW)}>
                      <span className="min-w-0 truncate text-foreground">{k.kind}</span>
                      <UnitMarks count={k.count} color={hue} units={countable(b.updates)} frac={k.count / Math.max(1, b.updates)} />
                      <span className={cn(TABLE_FIG, "text-foreground")}>{k.count.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {b && !b.unread && kind === "organisation" && b.submitters && b.submitters.length > 0 && (
            <div className="mt-2 mb-2">
              {/* BY ORGANISATION: the card table, a count by category like the kinds above — each
                  organisation's share of the batches it can be credited with (an update naming no
                  organisation is not counted), marked in its own hue. */}
              {/* No label row above it either: the column row says "Organisation"; one is a fact row. */}
              {b.submitters.length === 1 ? (
                (() => {
                  // One organisation: the fact row, still paired with its bands in the scene.
                  const x = b.submitters[0]!;
                  const orgHue = submitterHudCss(x.id, who?.palette ?? NO_IDS);
                  const pair = orgPair(x.id, orgHue);
                  return (
                    <div className={cn("rounded-sm", pair.className)} style={pair.style} onMouseEnter={pair.onMouseEnter} onMouseMove={pair.onMouseMove} onMouseLeave={pair.onMouseLeave}>
                      <FactGroup>
                        <Fact label="Organisation">
                          <span className="inline-flex items-center gap-1.5">
                            <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full flex-none" style={{ background: orgHue }} />
                            {submitterLabel(x.id, who?.names ?? {})}
                          </span>
                        </Fact>
                      </FactGroup>
                    </div>
                  );
                })()
              ) : (
              <div className={CARD_TABLE} style={{ ...figWidth(b.submitters.map((x) => x.updates.toLocaleString())), ...nameWidth(b.submitters.map((x) => submitterLabel(x.id, who?.names ?? {})), 1.5) }}>
                <TableHead name="Organisation" figure="Updates" />
                {(() => {
                  const palette = who?.palette ?? NO_IDS;
                  const names = who?.names ?? {};
                  const total = Math.max(1, b.submitters.reduce((n, x) => n + x.updates, 0));
                  return b.submitters.map((x) => {
                    const orgHue = submitterHudCss(x.id, palette);
                    const pair = orgPair(x.id, orgHue);
                    return (
                      <div
                        key={x.id}
                        className={cn(CUT_ROW, TABLE_ROW, pair.className)}
                        style={pair.style}
                        onMouseEnter={pair.onMouseEnter}
                        onMouseMove={pair.onMouseMove}
                        onMouseLeave={pair.onMouseLeave}
                      >
                        <span className="min-w-0 inline-flex items-center gap-1.5">
                          <IdentityDot hue={orgHue} className="w-1.5 h-1.5" />
                          <span className="min-w-0 truncate text-foreground">{submitterLabel(x.id, names)}</span>
                        </span>
                        <UnitMarks count={x.updates} color={orgHue} units={countable(total)} frac={x.updates / total} />
                        <span className={cn(TABLE_FIG, "text-foreground")}>{x.updates.toLocaleString()}</span>
                      </div>
                    );
                  });
                })()}
              </div>
              )}
            </div>
          )}
          {b && (
            <FactGroup>
              {!b.unread && kind === "device" && b.submitters && (
                <Fact label="Checked in by">
                  {b.submitters.length.toLocaleString()} {b.submitters.length === 1 ? "device" : "devices"}
                </Fact>
              )}
              {!b.unread && (
                <Fact label="Signed by">
                  <span className="inline-flex items-center gap-1">{b.signers.toLocaleString()} <LayerWho who={SIGNER_GROUPS.dataBlocks.who} /></span>
                </Fact>
              )}
              <Fact label="Size">{fmtKB(b.bytes / 1024)}</Fact>
            </FactGroup>
          )}
          <div className="mt-2.5">
            <Door onClick={() => openSnapshotRecord(snap.metaId, snap.ordinal, snap.ts)} glyph={<ArrowUpRight className="size-3.5" />} flushFoot>
              Block records
            </Door>
          </div>
          <Foot>
            <FootRow label="Snapshot" value={snap.ordinal.toLocaleString()} />
            {b && <FootRow label="Digest" value={midHash(b.digest, FOOT_HASH)} copy={b.digest} copyName="digest" />}
          </Foot>
        </div>
      )}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}
