"use client";

import { useMemo } from "react";

import Explorer, { type ExplorerLevelSpec, type ExplorerRowSpec } from "@/components/explorer/Explorer";
import LiveFoot from "@/components/explorer/LiveFoot";
import { subjectPairing } from "@/components/useSubjectPairing";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";
import { PLANT_BRACKETS, PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantName } from "@/src/data/plantNames";
import { SUPPLY_MEASURE_OPTIONS, type SupplyMeasure } from "@/src/data/supplyMeasure";
import { supplyBracketRows, supplyPartRows, type PlantRow } from "@/src/data/supplyRows";
import { compactDag } from "@/src/util/format";
import { sharePercent, tankReadings } from "@/src/data/supplyStocks";
import { plantClearActions, plantSelectActions } from "@/src/engine/domain/pickActions";
import type { PlantId } from "@/src/engine/domain/plantLayout";
import { applyClickActions } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";

// THE SUPPLY VIEW'S EXPLORER — a DESCRIPTION for the one `Explorer` component (read
// `components/explorer/Explorer.tsx`). HOLDERS ONLY (user, 2026-12-04: "Input and output should not be
// in the subject of the explorer, focus on the holders only"): the first level lists each group of
// holders and Locked; under Team, its three containers. A group that is one container opens no second
// level. Input and output, its lines and the transfers are the scene's and the rail's, never a row.
// Membership and order are `ladderLevels`' (the same lists the rail's ghost and pager step, via
// `src/data/supplyRows.ts`); this file only dresses a row. The open level is READ FROM THE STORE
// (`plantBracket` / `plantPart`), so a click on a tank, a row here and a card all land the same level,
// and every commit goes through the table and the one executor (rule 2).
//
// A row states a share of the LEDGER supply only where a tank is read for it (rule 10): a subject with
// no reading shows no figure and no bar, never 0. Hover is rule 9: a row previews on `hoverPlant` for
// its own id; none of it commits.

/** The figure column: a bare share ("43.3%") — a bound's word rides the row's tag. */
const FIGURE_W = 48;
/** The name column: the plant's names run long ("Transfers between groups", "Metagraphs staking"
 *  beside "Metagraphs staked"), and two rows that truncate to the same letters read as one. */
const NAME_W = 156;

export default function SupplyExplore() {
  const supply = useSupplyStocks("SupplyExplore");
  const plantBracket = useStore((s) => s.plantBracket);
  const plantPart = useStore((s) => s.plantPart);
  const hoverPlant = useStore((s) => s.hoverPlant);
  const setHoverPlant = useStore((s) => s.setHoverPlant);

  const supplyMeasure = useStore((s) => s.supplyMeasure);
  const setSupplyMeasure = useStore((s) => s.setSupplyMeasure);
  // A reading's share is its amount over the ledger supply, so the amount is the share times it.
  const ledger = supply?.stocks.ledger ?? null;
  const measure = { options: SUPPLY_MEASURE_OPTIONS, value: supplyMeasure, onPick: (id: string) => setSupplyMeasure(id as SupplyMeasure) };
  const readings = useMemo(() => tankReadings(supply?.stocks ?? null, supply?.holders ?? null), [supply]);
  const current = { bracket: plantBracket, part: plantPart };
  const dress = (r: PlantRow, rung: "bracket" | "part", on: boolean): ExplorerRowSpec => {
    const hue = UNOWNED_HUE;
    const plantPair = subjectPairing<PlantId>(hoverPlant, r.id, setHoverPlant, hue);
    return {
      key: r.id,
      name: plantName(r.id),
      hue,
      // No share, no figure and no bar: an absent reading is not a 0.
      // A floor or a ceiling says so in the row's TAG ("at least", "at most"), as the plant does in
      // words: the figure stays bare and short ("17.0%"), so it never truncates at the rail's width.
      ...(r.share != null ? { share: r.share, figure: supplyMeasure === "dag" && ledger ? compactDag(r.share * ledger) : sharePercent(r.share), tag: r.floor ? "at least" : r.ceiling ? "at most" : undefined } : {}),
      on,
      rung,
      onClick: () => applyClickActions(plantSelectActions(r.id, current)),
      pair: plantPair,
    };
  };

  const bracketRows = supplyBracketRows(readings);

  const levels: ExplorerLevelSpec[] = [
    {
      key: "brackets",
      parent: "supply",
      crumb: { label: "Breakdown" },
      // The heading's control: the share of the supply, or the same holding in $DAG (user, 2026-12-05).
      measure,
      hasFigure: true,
      figureW: FIGURE_W,
      nameW: NAME_W,
      pager: <LiveFoot />,
      rows: bracketRows.map((r) => dress(r, "bracket", plantBracket === r.id)),
    },
  ];

  // Only a holder opens a level: the deck's and the bus's subjects are not the explorer's.
  if (plantBracket && PLANT_BRACKETS.includes(plantBracket)) {
    const parts = supplyPartRows(plantBracket, PLANT_FEE_NETS, readings);
    if (parts.length > 0) {
      levels.push({
        key: "parts",
        parent: "bracket",
        crumb: { label: plantName(plantBracket), onRelease: () => applyClickActions(plantClearActions("part", current)) },
        measure,
        hasFigure: true,
        figureW: FIGURE_W,
        nameW: NAME_W,
        pager: <LiveFoot />,
        rows: parts.map((r) => dress(r, "part", plantPart === r.id)),
      });
    }
  }

  return (
    <Explorer
      id="supplyexplore"
      title="Breakdown"
      hint={null}
      placeholder="Select a row to view what is inside."
      levels={levels}
      onLeave={() => setHoverPlant(null)}
    />
  );
}
