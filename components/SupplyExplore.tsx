"use client";

import { useMemo } from "react";

import Explorer, { type ExplorerLevelSpec, type ExplorerRowSpec } from "@/components/explorer/Explorer";
import LiveFoot from "@/components/explorer/LiveFoot";
import { networkMark } from "@/components/explorer/nodeRow";
import { bothPairings, subjectPairing } from "@/components/useSubjectPairing";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantName, plantRowName } from "@/src/data/plantNames";
import { feesByLine } from "@/src/data/supplyEvents";
import { supplyBracketRows, supplyFlowRows, supplyPartRows, type PlantRow } from "@/src/data/supplyRows";
import { sharePercent, tankReadings } from "@/src/data/supplyStocks";
import { plantClearActions, plantSelectActions } from "@/src/engine/domain/pickActions";
import { feeNetOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { applyClickActions } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";
import { compactDag } from "@/src/util/format";

// THE SUPPLY VIEW'S EXPLORER — a DESCRIPTION for the one `Explorer` component (read
// `components/explorer/Explorer.tsx`). Two levels, the plant's own ladder: the BRACKETS, and under an
// opened bracket its PARTS. On screen a bracket is never called one (user, 2026-12-04: "use external
// words"): the card is "Breakdown". Membership and order are `ladderLevels`' (the same lists the rail's ghost
// and pager step, via `src/data/supplyRows.ts`); this file only dresses a row. The open level is READ
// FROM THE STORE (`plantBracket` / `plantPart`), so a click on a tank, a row here and a card all land
// the same level, and every commit goes through the table and the one executor (rule 2).
//
// A row states a share of the LEDGER supply only where a tank is read for it (rule 10): a subject with
// no reading shows no figure and no bar, never 0. THE INPUT'S AND THE OUTPUT'S ROWS state an AMOUNT
// instead (user, 2026-12-04): what each mint drop and each fee line carried over the live window, the
// bar its share of that side's total (`supplyFlowRows`), under a "$DAG" heading; nothing until the
// window's reads have settled. Hover is rule 9: a row previews on `hoverPlant` for
// its own id, and a fee line — which IS a network — also on `hoverFilter`; none of it commits.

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
  const hoverFilter = useStore((s) => s.hoverFilter);
  const setHoverFilter = useStore((s) => s.setHoverFilter);

  const readings = useMemo(() => tankReadings(supply?.stocks ?? null, supply?.holders ?? null), [supply]);
  const current = { bracket: plantBracket, part: plantPart };
  const { ticks, exact, w } = useSupplyWindow("Supply explorer");
  const flowWindow = useMemo(
    () => (w.read === 0 || w.since == null ? null : { mintedByClass: w.mintedByClass, feesByLine: feesByLine(ticks, exact, { feeNets: PLANT_FEE_NETS }) }),
    [ticks, exact, w],
  );

  const dress = (r: PlantRow, rung: "bracket" | "part", on: boolean): ExplorerRowSpec => {
    const net = feeNetOf(r.id);
    // The transfers' line is the DAG's but drawn structural, so it pairs in the structural accent
    // (the part card's own rule, `PlantPartPane`).
    const hue = net && net !== "dag" ? networkMark(net).hue : UNOWNED_HUE;
    const plantPair = subjectPairing<PlantId>(hoverPlant, r.id, setHoverPlant, hue);
    return {
      key: r.id,
      // Under the Output a fee line is its network alone ("Dor Technologies"): the level says fees.
      name: rung === "part" && net ? plantRowName(r.id) : plantName(r.id),
      hue,
      // No share, no figure and no bar: an absent reading is not a 0.
      // A floor or a ceiling says so in the row's TAG ("at least", "at most"), as the plant does in
      // words: the figure stays bare and short ("17.0%"), so it never truncates at the rail's width.
      ...(r.share != null ? { share: r.share, figure: r.amount != null ? compactDag(r.amount) : sharePercent(r.share), tag: r.floor ? "at least" : r.ceiling ? "at most" : undefined } : {}),
      on,
      rung,
      onClick: () => applyClickActions(plantSelectActions(r.id, current)),
      pair: net ? bothPairings(plantPair, subjectPairing<string>(hoverFilter, net, setHoverFilter, hue)) : plantPair,
    };
  };

  const bracketRows = supplyBracketRows(readings);

  const levels: ExplorerLevelSpec[] = [
    {
      key: "brackets",
      parent: "supply",
      crumb: { label: "Breakdown" },
      // One measure, so no control: the heading names the unit and the figures are bare.
      measure: { label: "Share" },
      hasFigure: true,
      figureW: FIGURE_W,
      nameW: NAME_W,
      pager: <LiveFoot />,
      rows: bracketRows.map((r) => dress(r, "bracket", plantBracket === r.id)),
    },
  ];

  if (plantBracket) {
    const flow = plantBracket === "input" || plantBracket === "output";
    const parts = flow ? supplyFlowRows(plantBracket, PLANT_FEE_NETS, flowWindow) : supplyPartRows(plantBracket, PLANT_FEE_NETS, readings);
    if (parts.length > 0) {
      levels.push({
        key: "parts",
        parent: "bracket",
        crumb: { label: plantName(plantBracket), onRelease: () => applyClickActions(plantClearActions("part", current)) },
        measure: { label: flow ? "$DAG" : "Share" },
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
      onLeave={() => {
        setHoverPlant(null);
        setHoverFilter(null);
      }}
    />
  );
}
