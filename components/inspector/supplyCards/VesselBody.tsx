"use client";

import type { ReactNode } from "react";
import { Empty, Fact, FactGroup } from "@/components/inspector/parts";
import { NodeStars } from "@/components/state/StateAtoms";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { LOCKED_ADDRESSES, STRANDED_STARDUST } from "@/src/data/supplyFacts";
import { HOLDER_TANKS, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import type { PlantId } from "@/src/engine/domain/plantLayout";
import { compactDag } from "@/src/util/format";

// THE VESSEL BODY (2026-12-02, the Supply view's cards): a holder bracket, a tank, Locked or the
// validators' manifold — what it holds. The balance and share come from `tankReadings`, the one
// reading the plant's level and label are drawn from, so the card and the scene can never disagree.
// Rule 10, in three states: a part with a reading source shows the stars until its reading lands; a
// part with NO source yet (the holder groups arrive with wallet balances) shows the dash, "not read
// yet" — never a 0; a measured zero is stated, "0 $DAG", a plate, not an omission.
// The manifold holds no balance of its own (the spec: "the manifold: none").

const NOT_READ = "Not read yet";
const SOURCED: ReadonlySet<PlantId> = new Set(HOLDER_TANKS);

// LOCKED'S TWO KINDS (the spec's words): the stranded Stardust address has no key behind it at all,
// the other six are wallets the protocol freezes. Their amounts arrive with the wallet balances.
const NO_KEY = LOCKED_ADDRESSES.filter((a) => a === STRANDED_STARDUST).length;
const FROZEN = LOCKED_ADDRESSES.length - NO_KEY;
const wallets = (n: number) => `${n} ${n === 1 ? "wallet" : "wallets"}`;

export default function VesselBody({ id }: { id: PlantId }) {
  const sourced = SOURCED.has(id);
  const supply = useSupplyStocks("Vessel card", sourced);
  if (id === "manifold") {
    return (
      <FactGroup>
        <Fact label="Active validators"><Empty why={NOT_READ} /></Fact>
      </FactGroup>
    );
  }
  const readings = sourced ? tankReadings(supply?.stocks ?? null, supply?.holders ?? null) : null;
  // A tank the readings do not name is off the stage: not read (yet), never a 0.
  const listed = readings?.has(id) ?? false;
  const r = readings?.get(id) ?? null;
  const reading = (say: (r: TankReading) => ReactNode): ReactNode => (!listed ? <Empty why={NOT_READ} /> : r ? say(r) : <NodeStars count={3} />);
  return (
    <>
      <FactGroup>
        <Fact label="Balance">{reading((x) => `${compactDag(x.amount)} $DAG`)}</Fact>
        <Fact label="Share of supply">{reading((x) => sharePercent(x.share))}</Fact>
      </FactGroup>
      {id === "locked" && (
        <>
          <FactGroup className="mt-2.5">
            <Fact label="No key exists">{wallets(NO_KEY)}</Fact>
            <Fact label="Frozen by the protocol">{wallets(FROZEN)}</Fact>
          </FactGroup>
          <p className="m-0 mt-2 text-body leading-snug text-foreground-dim">Only a protocol release could change either.</p>
        </>
      )}
    </>
  );
}
