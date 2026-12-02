"use client";

import { Empty, Fact, FactGroup } from "@/components/inspector/parts";
import type { PlantId } from "@/src/engine/domain/plantLayout";

// THE DECK BODY (2026-12-02, the Supply view's cards): the Inflow and outflow card — the mint and the
// burn side by side over the live window. Neither has a reading source yet, so both are the dash,
// "not read yet", never a 0 (rule 10); the readings, the split and the comparison land with the
// window's mint and burn reads.

export default function DeckBody({ id: _id }: { id: PlantId }) {
  return (
    <FactGroup>
      <Fact label="Minted"><Empty why="Not read yet" /></Fact>
      <Fact label="Burned"><Empty why="Not read yet" /></Fact>
    </FactGroup>
  );
}
