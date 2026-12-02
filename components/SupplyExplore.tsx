"use client";

import { useMemo } from "react";

import Explorer, { type ExplorerLevelSpec, type ExplorerRowSpec } from "@/components/explorer/Explorer";
import LiveFoot from "@/components/explorer/LiveFoot";
import { networkMark } from "@/components/explorer/nodeRow";
import { bothPairings, subjectPairing } from "@/components/useSubjectPairing";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantName } from "@/src/data/plantNames";
import { supplyBracketRows, supplyPartRows, type PlantRow } from "@/src/data/supplyRows";
import { boundWords, sharePercent, tankReadings } from "@/src/data/supplyStocks";
import { plantClearActions, plantSelectActions } from "@/src/engine/domain/pickActions";
import { feeNetOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { applyClickActions } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";

// THE SUPPLY VIEW'S EXPLORER — a DESCRIPTION for the one `Explorer` component (read
// `components/explorer/Explorer.tsx`). Two levels, the plant's own ladder: the BRACKETS, and under an
// opened bracket its PARTS. Membership and order are `ladderLevels`' (the same lists the rail's ghost
// and pager step, via `src/data/supplyRows.ts`); this file only dresses a row. The open level is READ
// FROM THE STORE (`plantBracket` / `plantPart`), so a click on a tank, a row here and a card all land
// the same level, and every commit goes through the table and the one executor (rule 2).
//
// A row states a share of the LEDGER supply only where a tank is read for it (rule 10): a subject with
// no reading shows no figure and no bar, never 0. Hover is rule 9: a row previews on `hoverPlant` for
// its own id, and a fee line — which IS a network — also on `hoverFilter`; none of it commits.

export default function SupplyExplore() {
  const supply = useSupplyStocks("SupplyExplore");
  const plantBracket = useStore((s) => s.plantBracket);
  const plantPart = useStore((s) => s.plantPart);
  const hoverPlant = useStore((s) => s.hoverPlant);
  const setHoverPlant = useStore((s) => s.setHoverPlant);
  const hoverFilter = useStore((s) => s.hoverFilter);
  const setHoverFilter = useStore((s) => s.setHoverFilter);

  const readings = useMemo(() => tankReadings(supply?.stocks ?? null, supply?.holders ?? null), [supply]);
  const current = { bracket: plantBracket, part: plantPart };

  const dress = (r: PlantRow, rung: "bracket" | "part", on: boolean): ExplorerRowSpec => {
    const net = feeNetOf(r.id);
    // The transfers' line is the DAG's but drawn structural, so it pairs in the structural accent
    // (the part card's own rule, `PlantPartPane`).
    const hue = net && net !== "dag" ? networkMark(net).hue : UNOWNED_HUE;
    const plantPair = subjectPairing<PlantId>(hoverPlant, r.id, setHoverPlant, hue);
    return {
      key: r.id,
      name: plantName(r.id),
      hue,
      // No share, no figure and no bar: an absent reading is not a 0.
      // A floor or a ceiling says so in its figure ("at least 1.7%", "at most 43.3%"), as the plant does.
      ...(r.share != null ? { share: r.share, figure: boundWords(r, sharePercent(r.share)) } : {}),
      on,
      rung,
      onClick: () => applyClickActions(plantSelectActions(r.id, current)),
      pair: net ? bothPairings(plantPair, subjectPairing<string>(hoverFilter, net, setHoverFilter, hue)) : plantPair,
    };
  };

  // The figure column fits a bound's words when a row carries one ("at most 43.3%"), else the bare share.
  const figW = (rows: readonly PlantRow[]) => (rows.some((r) => r.share != null && (r.floor || r.ceiling)) ? 96 : 48);
  const bracketRows = supplyBracketRows(readings);

  const levels: ExplorerLevelSpec[] = [
    {
      key: "brackets",
      parent: "supply",
      crumb: { label: "Brackets" },
      // One measure, so no control: the heading names the unit and the figures are bare.
      measure: { label: "Share of supply" },
      hasFigure: true,
      figureW: figW(bracketRows),
      pager: <LiveFoot />,
      rows: bracketRows.map((r) => dress(r, "bracket", plantBracket === r.id)),
    },
  ];

  if (plantBracket) {
    const parts = supplyPartRows(plantBracket, PLANT_FEE_NETS, readings);
    if (parts.length > 0) {
      levels.push({
        key: "parts",
        parent: "bracket",
        crumb: { label: plantName(plantBracket), onRelease: () => applyClickActions(plantClearActions("part", current)) },
        measure: { label: "Share of supply" },
        hasFigure: true,
        figureW: figW(parts),
        pager: <LiveFoot />,
        rows: parts.map((r) => dress(r, "part", plantPart === r.id)),
      });
    }
  }

  return (
    <Explorer
      id="supplyexplore"
      title="Brackets"
      hint={null}
      placeholder="Select a bracket to view its parts."
      levels={levels}
      onLeave={() => {
        setHoverPlant(null);
        setHoverFilter(null);
      }}
    />
  );
}
