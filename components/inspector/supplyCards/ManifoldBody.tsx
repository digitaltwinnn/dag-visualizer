"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CARD_TABLE, CUT_ROW, Empty, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, figWidth } from "@/components/inspector/parts";
import { Note } from "@/components/inspector/supplyCards/holderParts";
import { NodeStars } from "@/components/state/StateAtoms";
import Stamp from "@/components/Stamp";
import { useFeedRead } from "@/components/useFeedRead";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { manifoldReading, nodeRowOfPeer, peerByAddress } from "@/src/data/manifoldRows";
import { nodeName, useNodeNames } from "@/components/useNodeNames";
import { subjectPairing } from "@/components/useSubjectPairing";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";
import { nodeSelectActions } from "@/src/engine/domain/pickActions";
import { applyClickActions } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";
import { windowNote } from "@/src/data/supplyWindow";
import { compactDag, midHash } from "@/src/util/format";

// THE VALIDATORS MANIFOLD'S CARD (2026-12-03, Supply Task 19). It holds no level (the spec: "the
// manifold: none"), so it states what passed through it over the live window, the validators the
// newest epoch paid, the protocol's commission rule, and the window's recipients largest first.
// Rule 10: nothing read is the stars; a total over reads that did not all land is a floor ("at least").
// A recipient is matched to its node by the wallet address derived from the node's peer id
// (`src/data/nodeAddress.ts`, carried by `/api/node-names`): its row wears the node's alias, and it
// commits the node (rule 2, `nodeSelectActions`) only when the app's node list holds it. Any other
// recipient is a plain address row — never a guessed node.

const PAGE = 10;
const dag = (v: number) => `${compactDag(v)} $DAG`;
const stars = <NodeStars count={3} />;

export default function ManifoldBody() {
  // The node list the rows commit from (`allNodes`) is the clusters and geo reads' product.
  useFeedRead(["clusters", "api-geo"], "Vessel card");
  const { ticks, exact, w } = useSupplyWindow("Vessel card");
  const m = useMemo(() => manifoldReading(ticks, exact), [ticks, exact]);
  const [shown, setShown] = useState(PAGE);
  const { names, wallets } = useNodeNames();
  const peers = useMemo(() => peerByAddress(wallets), [wallets]);
  const allNodes = useStore((s) => s.allNodes);
  const inspect = useStore((s) => s.inspect);
  const filter = useStore((s) => s.filter);
  const hoverNodeId = useStore((s) => s.hoverNodeId);
  const setHoverNodeId = useStore((s) => s.setHoverNodeId);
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
            <TableHead name="Validator" mark="" figure="$DAG" />
            {rows.map((r) => {
              const peer = peers.get(r.address) ?? null;
              const node = peer ? nodeRowOfPeer(allNodes, peer) : null;
              const alias = peer ? nodeName(names, { id: peer }) : null;
              const selected = node != null && inspect != null && "node" in inspect && hoverKeyOf(inspect) === hoverKeyOf(node.pick);
              // Hover pairs with the node only for a row that can commit one (convention 9).
              const pair = node ? subjectPairing(hoverNodeId, hoverKeyOf(node.pick), setHoverNodeId, UNOWNED_HUE) : null;
              const cells = (
                <>
                  <span className={cn("min-w-0 truncate", alias ? "text-foreground" : "font-mono text-foreground-dim")}>{alias ?? midHash(r.address, 14)}</span>
                  <span />
                  <span className={cn(TABLE_FIG, "whitespace-nowrap text-foreground")}>{compactDag(r.amount)}</span>
                </>
              );
              return node && pair ? (
                <button
                  key={r.address}
                  type="button"
                  aria-pressed={selected}
                  className={cn(CUT_ROW, TABLE_ROW, "cursor-pointer text-left", selected && "bg-[var(--sel-bg)]", pair.className)}
                  style={pair.style}
                  onClick={() => applyClickActions(nodeSelectActions(node.pick, { mode: "supply", currentFilter: filter, deselect: selected }))}
                  onMouseEnter={pair.onMouseEnter}
                  onMouseMove={pair.onMouseMove}
                  onMouseLeave={pair.onMouseLeave}
                  onFocus={pair.onFocus}
                  onBlur={pair.onBlur}
                >
                  {cells}
                </button>
              ) : (
                <div key={r.address} className={cn(CUT_ROW, TABLE_ROW)}>{cells}</div>
              );
            })}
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
