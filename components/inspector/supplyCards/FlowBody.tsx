"use client";

import { Empty, Fact, FactGroup } from "@/components/inspector/parts";
import { flowEnds } from "@/src/data/plantNames";
import type { PlantId } from "@/src/engine/domain/plantLayout";

// THE FLOW BODY (2026-12-02, the Supply view's cards): a mint drop, a fee line, a valve pair or the
// transfer bus — where it runs, from → to, read off the layout (`flowEnds`, the plant's one home for
// its words; a valve pair states both directions). Its amount over the live window has no reading
// source yet (the beads and the window's reads land later), so it is the dash — never a 0 (rule 10).

export default function FlowBody({ id }: { id: PlantId }) {
  return (
    <FactGroup>
      {flowEnds(id).map((e) => (
        <Fact key={e.label} label={e.label}>{`${e.from} → ${e.to}`}</Fact>
      ))}
      <Fact label="Amount"><Empty why="Not read yet" /></Fact>
    </FactGroup>
  );
}
