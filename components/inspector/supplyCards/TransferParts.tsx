"use client";

import { Empty, Fact, FactGroup, SectionLabel } from "@/components/inspector/parts";
import { Note } from "@/components/inspector/supplyCards/holderParts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { plantName } from "@/src/data/plantNames";
import type { HolderGroup, LiquidTank } from "@/src/data/supplyFacts";
import { bracketFlow, flowTotal, type TransferWindow } from "@/src/data/supplyTransfers";
import { windowNote } from "@/src/data/supplyWindow";
import { compactDag } from "@/src/util/format";

// THE TRANSFER PARTS (2026-12-03): what the live window moved, as the Vessel and bus cards say it.
// One window (`useSupplyTransfers`), one placement (`holderCards.tankPlacement`). Rule 10: no holders
// reading (null window) is "wallets not read yet"; no landed read is the stars; a sum over reads that
// did not all land is a floor ("at least") with "N of M snapshots read"; a window with no transfers
// says so, with its start.

const dag = (v: number, floor: boolean) => `${floor ? "at least " : ""}${compactDag(v)} $DAG`;
const groupWord = (g: HolderGroup) => plantName(g);
/** Counterpart rows, largest first. */
const rowsOf = (side: Partial<Record<HolderGroup, number>>) =>
  (Object.entries(side) as [HolderGroup, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

/** A tank's or bracket's in and out over the live window, by counterpart bracket. `within` is the
 *  bracket's own "moved within" (a bracket card only). */
const UNAVAILABLE = <span className="text-muted-foreground">Labels unavailable</span>;

export function TransferWindowSection({ w, tanks, within }: { w: TransferWindow | "labels" | null; tanks: readonly LiquidTank[]; within?: HolderGroup }) {
  if (w === "labels") return <FactGroup className="mt-2.5"><Fact label="Over the live window">{UNAVAILABLE}</Fact></FactGroup>;
  if (w == null) return <FactGroup className="mt-2.5"><Fact label="Over the live window"><Empty why="Wallets not read yet" /></Fact></FactGroup>;
  if (w.read === 0 || w.since == null) return <FactGroup className="mt-2.5"><Fact label="Over the live window"><NodeStars count={3} /></Fact></FactGroup>;
  const floor = !w.complete;
  const f = bracketFlow(w, tanks);
  const inRows = rowsOf(f.in), outRows = rowsOf(f.out);
  const moved = within ? w.within[within] ?? 0 : 0;
  const note = windowNote(w);
  return (
    <>
      <SectionLabel label="Over the live window" className="mt-3" />
      {inRows.length === 0 && outRows.length === 0 && moved === 0 ? (
        <Note>No transfers in or out since <Stamp ms={w.since} /></Note>
      ) : (
        <FactGroup className="mt-1.5">
          <Fact label="Since"><Stamp ms={w.since} /></Fact>
          {inRows.length > 0 && <Fact label="In">{dag(flowTotal(f.in), floor)}</Fact>}
          {inRows.map(([g, v]) => <Fact key={`in-${g}`} label={`from ${groupWord(g)}`}>{dag(v, floor)}</Fact>)}
          {outRows.length > 0 && <Fact label="Out">{dag(flowTotal(f.out), floor)}</Fact>}
          {outRows.map(([g, v]) => <Fact key={`out-${g}`} label={`to ${groupWord(g)}`}>{dag(v, floor)}</Fact>)}
          {moved > 0 && within && <Fact label={`Moved within ${groupWord(within)}`}>{dag(moved, floor)}</Fact>}
        </FactGroup>
      )}
      {note && <Note>{note}</Note>}
    </>
  );
}

/** The bus card's body: the window's crossings between brackets, largest first, and what went into Locked. */
export function BusCrossings({ w }: { w: TransferWindow | "labels" | null }) {
  if (w === "labels") return <FactGroup><Fact label="Crossings">{UNAVAILABLE}</Fact></FactGroup>;
  if (w == null) return <FactGroup><Fact label="Crossings"><Empty why="Wallets not read yet" /></Fact></FactGroup>;
  if (w.read === 0 || w.since == null) return <FactGroup><Fact label="Crossings"><NodeStars count={3} /></Fact></FactGroup>;
  const floor = !w.complete;
  const note = windowNote(w);
  return (
    <>
      {w.crossings.length === 0 ? (
        <Note>No transfers between brackets since <Stamp ms={w.since} /></Note>
      ) : (
        <>
          <SectionLabel label="Since" total={<Stamp ms={w.since} />} className="mt-3" />
          <FactGroup className="mt-1.5">
            {w.crossings.map((c) => (
              <Fact key={`${c.from}>${c.to}`} label={`${plantName(`liq.${c.from}`)} → ${plantName(`liq.${c.to}`)}`}>
                {dag(c.amount, floor)}
                {c.count > 1 && <span className="text-muted-foreground">{`, ${c.count.toLocaleString()} transfers`}</span>}
              </Fact>
            ))}
          </FactGroup>
        </>
      )}
      {w.toLocked > 0 && (
        <FactGroup className="mt-2.5">
          <Fact label="Into Locked">{dag(w.toLocked, floor)}</Fact>
        </FactGroup>
      )}
      {note && <Note>{note}</Note>}
    </>
  );
}

/** Locked's own line: what the window sent into it (a locked wallet can receive, never send). Omitted
 *  at 0, and while the window cannot be said. */
export function LockedReceived({ w }: { w: TransferWindow | "labels" | null }) {
  if (w === "labels") return <FactGroup className="mt-2.5"><Fact label="Received over the live window">{UNAVAILABLE}</Fact></FactGroup>;
  if (w == null || w.read === 0 || w.toLocked <= 0) return null;
  return (
    <FactGroup className="mt-2.5">
      <Fact label="Received over the live window">{dag(w.toLocked, !w.complete)}</Fact>
    </FactGroup>
  );
}
