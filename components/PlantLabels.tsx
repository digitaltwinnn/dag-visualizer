"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/src/store/store";
import { initNetwork } from "@/src/data/network";
import { READ_TANKS, tankReadings, type SupplyStocks, type TankReading } from "@/src/data/supplyStocks";
import type { BracketId, PlantId } from "@/src/engine/domain/plantLayout";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { compactDag } from "@/src/util/format";
import { useFeedRead } from "@/components/useFeedRead";

// THE SUPPLY PLANT'S WORDS (2026-12-02): each read tank's name and readout over its top, and each
// bracket's name at its foot. DOM over the canvas, so the type is the HUD's own and crisp at any
// distance. THE CALLOUT'S SPLIT: this owns the words; the Engine places each `[data-plant-anchor]`
// per frame (`PlantLabelSync`, from `SupplyView.labelAnchors`) and says when the layer shows
// (`data-on`, once the plant has arrived). A label the scene has no anchor for stays hidden.
//
// The readout is the tank's amount and its share of the ledger supply ("2.9B · 72.4%"), from the
// same reading the scene's level is drawn from (`tankReadings`); "reading…" before the first reading
// lands (rule 10, never a number), and "0" on a measured zero.
//
// Only the tanks with a reading source are labelled until the holder groups are read (Task 13).

/** What each labelled tank is called — the spec's words: named by what it is, never a code. */
const TANK_NAMES: Partial<Record<PlantId, string>> = {
  "liq.community": "Community",
  "stk.community": "Community staked",
  locked: "Locked",
};

/** The brackets' foot names, in plant order. The deck's two frames are one subject, one name. */
const BRACKET_NAMES: readonly (readonly [BracketId, string])[] = [
  ["deck", "Inflow and outflow"],
  ["team", "Team"],
  ["exchanges", "Exchanges"],
  ["bridge", "Bridge"],
  ["metagraphs", "Metagraphs"],
  ["community", "Community"],
];

function readout(r: TankReading | null | undefined): string {
  if (!r) return "reading…";
  if (r.amount === 0) return "0";
  return `${compactDag(r.amount)} · ${(r.share * 100).toFixed(1)}%`;
}

export default function PlantLabels() {
  // Convention 7: the view this layer is FOR, read from the allow-list.
  const on = useStore((s) => VIEW_POLICIES[s.mode].show.supplyPlant);
  useFeedRead(["api-supply"], "PlantLabels", on);
  const [stocks, setStocks] = useState<SupplyStocks | null>(null);
  useEffect(() => {
    if (!on) return;
    const net = initNetwork();
    if (!net) return;
    setStocks(net.supply());
    const onSupply = (s: SupplyStocks) => setStocks(s);
    net.on("supply", onSupply);
    return () => { net.off("supply", onSupply); };
  }, [on]);
  if (!on) return null;
  const readings = tankReadings(stocks);

  return (
    // A HUD layer over the canvas, under the rails (z-[4], the trend stack's). Each label is placed
    // by the Engine in page px (`fixed left-0 top-0` + its `translate3d`), so the layer itself only
    // carries the fade; it never takes the pointer.
    <div
      id="plant-labels"
      data-on="0"
      className="absolute inset-0 z-[4] pointer-events-none select-none opacity-0 data-[on=1]:opacity-100 transition-opacity duration-200 motion-reduce:transition-none"
    >
      {READ_TANKS.map((id) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          <div className="-translate-x-1/2 -translate-y-full pb-1.5 text-center whitespace-nowrap leading-tight">
            <div className="text-label text-muted-foreground">{TANK_NAMES[id]}</div>
            <div className="text-label text-foreground tabular-nums">{readout(readings.get(id))}</div>
          </div>
        </div>
      ))}
      {BRACKET_NAMES.map(([id, name]) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          <div className="-translate-x-1/2 pt-1.5 whitespace-nowrap text-label tracking-caps uppercase text-muted-foreground">
            {name}
          </div>
        </div>
      ))}
    </div>
  );
}
