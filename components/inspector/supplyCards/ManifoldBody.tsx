"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CARD_TABLE, CUT_ROW, Empty, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth } from "@/components/inspector/parts";
import { Note } from "@/components/inspector/supplyCards/holderParts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { manifoldReading } from "@/src/data/manifoldRows";
import { windowNote } from "@/src/data/supplyWindow";
import { compactDag, midHash } from "@/src/util/format";

// THE VALIDATORS MANIFOLD'S CARD (2026-12-03, Supply Task 19). It holds no level (the spec: "the
// manifold: none"), so it states what passed through it over the live window, the validators the
// newest epoch paid, the protocol's commission rule, and the window's recipients largest first.
// Rule 10: nothing read is the stars; a total over reads that did not all land is a floor ("at least").
// ⚠️ The delegated-staking registry (`/node-params`) names no reward address, so a recipient cannot be
// matched to a node and its row is a plain address row — never a guessed node, and not a commit.

const PAGE = 10;
const dag = (v: number) => `${compactDag(v)} $DAG`;
const stars = <NodeStars count={3} />;

export default function ManifoldBody() {
  const { ticks, exact, w } = useSupplyWindow("Vessel card");
  const m = useMemo(() => manifoldReading(ticks, exact), [ticks, exact]);
  const [shown, setShown] = useState(PAGE);
  const landed = w.read > 0 && w.since != null;
  const floor = !w.complete || !m.complete;
  const note = windowNote(w);
  const rows = m.rows.slice(0, shown);
  return (
    <>
      <FactGroup>
        {landed && <Fact label="Since"><Stamp ms={w.since!} /></Fact>}
        <Fact label="Passed through">{landed ? `${floor ? "at least " : ""}${dag(w.mintedByClass.validators)}` : stars}</Fact>
        <Fact label="Active validators">
          {m.active != null ? `${m.active.toLocaleString()} in the last epoch` : landed ? <Empty why="No epoch's mint is in the window yet" /> : stars}
        </Fact>
        <Fact label="Commission">10% of delegators&apos; rewards, paid to each validator&apos;s operator</Fact>
      </FactGroup>
      {note && <Note>{note}</Note>}
      {m.rows.length > 0 && (
        <>
          <SectionLabel label="Validators" unit={m.complete ? undefined : "at least"} className="mt-3" />
          <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...figWidth(rows.map((r) => compactDag(r.amount)), "$DAG"), ["--cut-name" as string]: "10em" }}>
            <TableHead name="Address" mark="" figure="$DAG" />
            {rows.map((r) => (
              <div key={r.address} className={cn(CUT_ROW, TABLE_ROW)}>
                <span className="min-w-0 truncate font-mono text-foreground-dim">{midHash(r.address, 14)}</span>
                <span />
                <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{compactDag(r.amount)}</span>
              </div>
            ))}
          </div>
          {m.rows.length > shown && (
            <Button type="button" variant="link" size="xs" className="inline-block h-auto mt-1.5 mb-0 p-0 text-label font-semibold" onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </Button>
          )}
        </>
      )}
    </>
  );
}
