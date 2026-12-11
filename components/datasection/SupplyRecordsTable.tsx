"use client";

import { Fragment, useMemo, useState } from "react";
import { useStore } from "@/src/store/store";
import { useBreakpoint } from "@/components/useBreakpoint";
import { useFeedRead } from "@/components/useFeedRead";
import { useNowTick } from "@/components/useNowTick";
import { useHoverRelease } from "@/components/useSubjectPairing";
import { useSnapshotFeed } from "@/components/useSnapshotFeed";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useUnstakes } from "@/components/useUnstakes";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import { networkMark } from "@/components/explorer/nodeRow";
import { GlobalGroupPlate } from "@/components/datasection/GroupToggle";
import { Empty } from "@/components/inspector/parts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { POLL } from "@/src/engine/config";
import { sentPlacement, tankPlacement } from "@/src/data/holderCards";
import { peerByAddress } from "@/src/data/manifoldRows";
import { plantName } from "@/src/data/plantNames";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { recordPartyLabel, supplyRecords, type PartyCtx, type RecordFromGroup, type RecordKind, type RecordToGroup, type SupplyRecord } from "@/src/data/supplyRecords";
import { compactDag, midHash } from "@/src/util/format";
import { relativeAge } from "@/src/util/relativeAge";

// THE SUPPLY VIEW'S RAW TABLE (2026-12-03, Task 20): the live window's supply RECORDS — one row per
// reward, fee payment, cross-bracket transfer and staking event (`src/data/supplyRecords.ts`, which
// owns the rule) — GROUPED BY GLOBAL SNAPSHOT, newest first, as `BlocksTable` groups its transfers:
// the shared plate FOLDS and unfolds, folded by default on a phone. THE SUPPLY LANE HAS NO SNAPSHOT
// CARD, so a global here is a group, not a subject: the plate (the non-subject shape of `GroupToggle`)
// commits nothing and carries no LIVE/PINNED mark; a selection written from here would be hidden state
// that `FollowController` re-points and the Snapshots view inherits.
// The window is 50 globals, rendered whole like the blocks' (no pager). Rows are records, not
// subjects: they commit nothing and hover nothing.
//
// THE KIND CARRIES THE DECK'S WORD where the record is one of its two flows (user, 2026-12-10: "add
// tag in the row about what type it shows; i.e. 'fees removed' and/or 'mint issued'"): a reward is
// $DAG ISSUED into the supply, a fee $DAG REMOVED from it — the Issued and Removed circles' own words,
// one tag per distinction. A transfer or a staking event moves $DAG and issues or removes none, so it
// carries no tag.
//
// Each address wears its NAME where one is known (the protocol's team wallet names, DAGScan's labels,
// "<Network> owner", a validator's alias) else its short address, with its holder group beside it as a
// small muted tag. "Mint" and "Burn" are the plain words for those ends. Honest states (rule 10): a
// global whose read has not landed lists ONE row saying "reading…", a failed read says so, a read with
// nothing to list says that, a withdrawal the queue does not name says "amount not known", and when
// the transfers cannot be classified the table says so once at its top instead of listing a guess.
//
// ON A PHONE the addresses stand down (head and cells share ONE class): kind, the groups the money
// ran between, and the amount stay.
const PHONE_HIDDEN = "max-[700px]:hidden";
const PHONE_ONLY = "hidden max-[700px]:block";
// KIND and AMOUNT take their content's width (`w-px` + nowrap, the table's own shrink-to-fit); FROM and
// TO share the rest and truncate inside it (`max-w-0`), so a long owner-wallet name never runs under
// the next column and never squeezes the parties to three letters (both seen 2026-12-10).
const COLUMNS: { label: string; right?: boolean; phone?: false; fit?: true }[] = [
  { label: "Kind", fit: true },
  { label: "From", phone: false },
  { label: "To", phone: false },
  { label: "Amount ($DAG)", right: true, fit: true },
];

const KIND_WORDS: Record<RecordKind, string> = {
  reward: "Reward",
  fee: "Fee",
  transfer: "Transfer",
  lock: "Lock",
  collateral: "Collateral",
  delegation: "Delegation",
  withdrawal: "Withdrawal",
  unlock: "Unlock",
  payout: "Unstake rewards",
};

/** The deck's word for a record that enters or leaves the supply; none for one that only moves it. */
const DECK_WORD: Partial<Record<RecordKind, string>> = { reward: "issued", fee: "removed" };

/** A group's words as a tag: a holder bracket by the plant's own name, plus the two staking ends. */
const groupWord = (g: Exclude<RecordFromGroup | RecordToGroup, "mint" | "burn" | null>): string =>
  g === "locked" ? "Locked" : g === "staked" ? "Staked" : plantName(g);

/** One end of a record: Mint and Burn as plain words; an address by its name (else short, mono) with
 *  its group tag; an end with no address by the record's note. */
function End({ address, group, label, phone }: { address: string | null; group: RecordFromGroup | RecordToGroup; label: string | null; phone: boolean }) {
  if (group === "mint") return <span className="text-foreground">Mint</span>;
  if (group === "burn") return <span className="text-foreground">Fees</span>;
  if (group === "staked" && !address) return <span className="text-foreground">Staked</span>;
  const tag = group ? <span className="ml-1.5 text-label text-muted-foreground">{groupWord(group)}</span> : null;
  if (address) {
    const named = label;
    return (
      // `max-w-full` + a shrinkable name: the name truncates inside its cell, and the tag never runs
      // into the next column (it overran "Fees" under a long owner-wallet name, 2026-12-10).
      <span className="inline-flex max-w-full min-w-0 items-baseline">
        <span className={cn("min-w-0 truncate", named ? "text-foreground" : "font-mono tabular-nums text-foreground-dim")}>{named ?? midHash(address, phone ? 9 : 14)}</span>
        {tag && <span className="flex-none">{tag}</span>}
      </span>
    );
  }
  return <Empty />;
}

/** The groups a row's money ran between, as the phone's one cell: "Team → Exchanges". */
const groupsLine = (r: SupplyRecord): string => {
  const w = (g: RecordFromGroup | RecordToGroup) => (g === "mint" ? "Mint" : g === "burn" ? "Fees" : g ? groupWord(g) : null);
  return [w(r.fromGroup), w(r.toGroup)].filter(Boolean).join(" → ");
};

export default function SupplyRecordsTable() {
  useFeedRead(["global", "exact"], "SupplyRecordsTable");
  const { arriving: ticks, exact } = useSupplyWindow("SupplyRecordsTable");
  const { snaps } = useSnapshotFeed(POLL.maxSnapshots);
  const supply = useSupplyStocks("SupplyRecordsTable");
  const queue = useUnstakes("SupplyRecordsTable");
  const { names, wallets } = useNodeNames();
  const miss = useStore((s) => s.exactMiss);
  const hoverSnapOrd = useStore((s) => s.hoverSnapOrd);
  const setHoverSnapOrdRaw = useStore((s) => s.setHoverSnapOrd);
  const now = useNowTick(1000);
  const phone = useBreakpoint() === "phone";

  const holders = supply?.holders ?? null;
  const placeOf = useMemo(() => (holders ? tankPlacement(holders) : null), [holders]);
  const labelOf = useMemo(() => (holders ? sentPlacement(holders, (id) => networkMark(id).label) : null), [holders]);
  const peers = useMemo(() => peerByAddress(wallets), [wallets]);
  const { records, unread } = useMemo(
    () => supplyRecords(ticks, exact, { feeNets: PLANT_FEE_NETS, metaWallets: holders?.metagraphs, placeOf, queue, netName: (id) => networkMark(id).label }),
    [ticks, exact, holders, placeOf, queue],
  );
  // A row's parties are named by `recordPartyLabel` (the kind decides the precedence). An alias is a
  // validator's (its wallet is derived from its peer id) or a node id's own.
  const party: PartyCtx = {
    metaWallets: holders?.metagraphs,
    netName: (id) => networkMark(id).label,
    alias: (address) => {
      const peer = peers.get(address);
      return (peer ? nodeName(names, { id: peer }) : null) ?? nodeName(names, { id: address });
    },
    label: (address) => labelOf?.(address)?.label ?? null,
  };

  const byOrdinal = useMemo(() => {
    const m = new Map<number, SupplyRecord[]>();
    for (const r of records) (m.get(r.ordinal) ?? m.set(r.ordinal, []).get(r.ordinal)!).push(r);
    return m;
  }, [records]);
  const globals = useMemo(() => new Map(snaps.map((g) => [g.ordinal, g])), [snaps]);
  const tsOf = useMemo(() => new Map(ticks.map((t) => [t.ordinal, t.ts])), [ticks]);
  const order = useMemo(() => [...new Set(ticks.map((t) => t.ordinal))].sort((a, b) => b - a), [ticks]);

  // Folded groups, as the log keeps them: open on the wider tiers, folded on the phone — except the
  // nothing here is committed.
  const [folded, setFolded] = useState<ReadonlySet<number>>(() => new Set());
  const isFolded = (ord: number) => folded.has(ord) !== phone;
  const toggleFold = (ord: number) =>
    setFolded((f) => {
      const n = new Set(f);
      if (n.has(ord)) n.delete(ord);
      else n.add(ord);
      return n;
    });
  // The plates hover their global (convention 9) and release it when the table closes under the pointer.
  const setHoverSnapOrd = useHoverRelease(hoverSnapOrd, order, setHoverSnapOrdRaw);

  if (!order.length) {
    return <p className="m-auto text-label text-muted-foreground uppercase tracking-caps">waiting for snapshots…</p>;
  }
  const transfersNote = holders == null ? "wallets not read yet" : placeOf == null ? "labels unavailable" : null;
  const unreadSet = new Set(unread);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden slim-scroll pr-2">
      {transfersNote && <p className="m-0 mb-2 text-label text-muted-foreground">Transfers are not listed: {transfersNote}</p>}
      <Table className="max-[700px]:block max-[700px]:[&_tbody]:block">
        <TableHeader className="sticky top-0 z-10 bg-[var(--panel-solid)] backdrop-blur-md max-[700px]:hidden">
          <TableRow className="border-border">
            {COLUMNS.map((c) => (
              <TableHead key={c.label} className={cn("text-label uppercase tracking-caps text-muted-foreground whitespace-nowrap", c.right && "text-right", c.fit && "w-px", c.phone === false && PHONE_HIDDEN)}>
                {c.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {order.map((ord) => {
            const g = globals.get(ord);
            const ts = g ? Date.parse(g.timestamp) : tsOf.get(ord);
            const rows = byOrdinal.get(ord) ?? [];
            const state = unreadSet.has(ord) ? (miss[ord] != null ? "read failed" : "reading…") : rows.length ? null : "no supply records";
            return (
              <Fragment key={ord}>
                <TableRow className="max-[700px]:block border-0 hover:bg-transparent">
                  <TableCell colSpan={COLUMNS.length} className="p-0 pt-2.5 max-[700px]:px-0 max-[700px]:block">
                    <GlobalGroupPlate
                      ordinal={ord}
                      age={ts != null ? relativeAge(now - ts) : null}
                      selected={false}
                      following={false}
                      open={!isFolded(ord)}
                      onToggle={() => toggleFold(ord)}
                      onHover={(h) => setHoverSnapOrd(h ? ord : null)}
                    />
                  </TableCell>
                </TableRow>
                {!isFolded(ord) &&
                  (state ? (
                    <TableRow className="text-body max-[700px]:block hover:bg-transparent">
                      <TableCell colSpan={COLUMNS.length} className="text-label text-muted-foreground">
                        {state}
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((r, i) => (
                      <TableRow key={i} className="text-body touch:h-11 hover:bg-transparent max-[700px]:grid max-[700px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[700px]:items-center max-[700px]:gap-x-2 max-[700px]:[&>td]:py-2">
                        <TableCell className="w-px whitespace-nowrap text-foreground-dim">
                          <span className="whitespace-nowrap">
                            {KIND_WORDS[r.kind]}
                            {DECK_WORD[r.kind] && <span className="ml-1.5 text-label text-muted-foreground">{DECK_WORD[r.kind]}</span>}
                          </span>
                          {r.note && <span className="block text-label text-muted-foreground">{r.note}</span>}
                        </TableCell>
                        <TableCell className={cn("min-w-0 max-w-0 overflow-hidden", PHONE_HIDDEN)}>
                          <End address={r.from} group={r.fromGroup} label={recordPartyLabel(r, "from", party)} phone={phone} />
                        </TableCell>
                        <TableCell className={cn("min-w-0 max-w-0 overflow-hidden", PHONE_HIDDEN)}>
                          <End address={r.to} group={r.toGroup} label={recordPartyLabel(r, "to", party)} phone={phone} />
                        </TableCell>
                        <TableCell className={cn("text-label text-muted-foreground min-w-0 truncate", PHONE_ONLY)}>{groupsLine(r)}</TableCell>
                        <TableCell className="w-px text-right tabular-nums whitespace-nowrap">
                          {r.amount != null ? compactDag(r.amount) : <span className="text-label text-muted-foreground">amount not known</span>}
                        </TableCell>
                      </TableRow>
                    ))
                  ))}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
