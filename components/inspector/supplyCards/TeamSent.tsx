"use client";

import { useEffect, useMemo, useState } from "react";
import { CARD_TABLE, CUT_ROW, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth, nameWidth } from "@/components/inspector/parts";
import { networkMark } from "@/components/explorer/nodeRow";
import { Note } from "@/components/inspector/supplyCards/holderParts";
import { NodeStars } from "@/components/state/StateAtoms";
import { Button } from "@/components/ui/button";
import useTeamSent from "@/components/useTeamSent";
import { cn } from "@/lib/utils";
import { sentPlacement, tankWallets } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { MINT_SPLIT, type TeamTank } from "@/src/data/supplyFacts";
import { classifySent, mergeSent, type SentRow } from "@/src/data/teamSpending";
import { compactDag, midHash } from "@/src/util/format";
import { bucketStamp } from "@/src/util/localTime";

// THE TEAM'S SENT TRANSFERS ON THE TEAM CARDS (2026-12-02, the spec's "Is spending" and "A team
// tank"): record-level reads from the block explorer (`/api/supply/sent/[address]`, `useTeamSent`),
// read only while the card is open, classified here by the partition the page already holds.
//   · TeamSentList — a team tank card: that tank's wallets' transfers, newest first, ten at a time.
// Rule 10: a wallet that could not be read is said so, never a shorter list. Words: "to <label>", never "sold".

const DAY_MS = 86_400_000;
const PAGE = 10;
const stars = <NodeStars count={3} />;
const FAILED = "Couldn't read the transfers";

const addressesOf = (h: HolderPartition, tanks: readonly TeamTank[]): string[] => tanks.flatMap((t) => tankWallets(h, t).map((w) => w.address));
const placement = (h: HolderPartition) => sentPlacement(h, (id) => networkMark(id).label);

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

/** A team tank's sent transfers: its wallets' rows merged newest first (never with a hole between
 *  wallets paged to different depths, `mergeSent`), ten at a time. */
export function TeamSentList({ tank, holders }: { tank: TeamTank; holders: HolderPartition }) {
  const addresses = useMemo(() => addressesOf(holders, [tank]), [holders, tank]);
  const { wallets, loadMore } = useTeamSent(addresses, "Team sent");
  const place = useMemo(() => placement(holders), [holders]);
  const [shown, setShown] = useState(PAGE);
  const slots = addresses.map((a) => wallets[a]);
  const started = addresses.length > 0 && slots.every((s) => s && (s.pages > 0 || s.failed));
  const failed = slots.some((s) => s?.failed);
  const merged = useMemo(
    () => mergeSent(slots.map((s) => ({ rows: s?.rows ?? [], exhausted: s?.exhausted ?? false }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `wallets` is the slots' one source
    [wallets, addresses],
  );
  const rows = useMemo(() => classifySent(merged.rows, place), [merged.rows, place]);
  const busy = slots.some((s) => s?.loading);
  // Asked for more than the merged list holds: page the wallets that bound it, until it fills.
  useEffect(() => {
    if (!started || failed || busy || merged.complete || merged.rows.length >= shown) return;
    for (const i of merged.behind) loadMore(addresses[i]!);
  }, [started, failed, busy, merged, shown, addresses, loadMore]);

  if (!addresses.length) return null;
  const more = rows.length > shown || !merged.complete;
  return (
    <>
      <SectionLabel label="Sent" className="mt-3" />
      {failed && !rows.length ? (
        <Note>{FAILED}</Note>
      ) : !started ? (
        <div className="mt-1.5">{stars}</div>
      ) : !rows.length && merged.complete ? (
        <Note>No transfers sent</Note>
      ) : (
        <>
          <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(rows.slice(0, shown).map((r) => compactDag(r.amount)), "$DAG"), ...nameWidth(["Oct 28, 2026"]) }}>
            <TableHead name="Date" mark="To" figure="$DAG" />
            {rows.slice(0, shown).map((r) => <SentLine key={r.hash ?? `${r.at}${r.to}`} row={r} />)}
          </div>
          {failed && <Note>{FAILED}</Note>}
          {more && (
            <Button type="button" variant="link" size="xs" className="inline-block h-auto mt-1.5 mb-0 p-0 text-label font-semibold" disabled={busy} onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </Button>
          )}
        </>
      )}
    </>
  );
}

function SentLine({ row }: { row: SentRow }) {
  return (
    <div className={cn(CUT_ROW, TABLE_ROW)}>
      <span className="min-w-0 truncate text-foreground-dim">{bucketStamp(row.at, DAY_MS, { year: true })}</span>
      <span className="min-w-0 text-right">
        <span className={cn("block truncate text-foreground", row.toLabel == null && "font-mono text-foreground-dim")}>{row.toLabel ?? midHash(row.to, 10)}</span>
        {row.insideTeam && <span className="block text-muted-foreground [font-size:calc(var(--text-label)*0.86)]">within the team</span>}
      </span>
      <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{compactDag(row.amount)}</span>
    </div>
  );
}
