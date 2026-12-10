"use client";

import { useMemo } from "react";

import Explorer, { type ExplorerLevelSpec, type ExplorerRowSpec } from "@/components/explorer/Explorer";
import LiveFoot from "@/components/explorer/LiveFoot";
import { subjectPairing } from "@/components/useSubjectPairing";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { plantSceneName } from "@/src/data/plantNames";
import { SUPPLY_MEASURE_OPTIONS, type SupplyMeasure } from "@/src/data/supplyMeasure";
import { insideRows, supplyHolderRows, type InsideRow, type PlantRow } from "@/src/data/supplyRows";
import { compactDag, midHash } from "@/src/util/format";
import { networkMark } from "@/components/explorer/nodeRow";
import { sharePercent, tankReadings } from "@/src/data/supplyStocks";
import { plantClearActions, plantSelectActions } from "@/src/engine/domain/pickActions";
import { holderOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { applyClickActions } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";

// THE SUPPLY VIEW'S EXPLORER — a DESCRIPTION for the one `Explorer` component (read
// `components/explorer/Explorer.tsx`). HOLDERS ONLY (user, 2026-12-04: "Input and output should not be
// in the subject of the explorer, focus on the holders only"): the holders, each group of holders and
// Locked, sorted high to low (user, 2026-12-07; `supplyRows.supplyHolderRows`), with Team SPELLED AS ITS FOUR CONTAINERS (user, 2026-12-07: "do the same for the explorer" —
// the plant names Treasury, Stardust, Foundation and Bridge, never "Team"), each container's row its
// liquid and its stake together. A container row commits the container, as a click on its tank does,
// and opens the one Holders card. Input and output, its lines and the transfers are the scene's and the rail's, never a row.
// Membership and order are `ladderLevels`' (the same lists the rail's ghost and pager step, via
// `src/data/supplyRows.ts`); this file only dresses a row. The open level is READ FROM THE STORE
// (`plantBracket` / `plantPart`), so a click on a tank, a row here and a card all land the same level,
// and every commit goes through the table and the one executor (rule 2).
//
// THE SECOND LEVEL IS WHAT IS INSIDE THE COMMITTED HOLDER (user, 2026-12-10: "do the explorer row
// change" — the path plate had promised "what is inside" with no level to open): the rows the Holders
// card tables (`supplyRows.insideRows` — a container's wallets, Exchanges by exchange, Metagraphs by
// wallet, Community's Liquid and Staked), largest first, in the root's measure. They are READING ROWS:
// the ladder has no rung under a holder, so they commit nothing, pair with nothing and page nothing —
// the Snapshots explorer's network-row precedent. The crumbs release the holder through the table.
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
  const holder = holderOf(plantBracket, plantPart);
  const release = () => applyClickActions(plantClearActions());
  const inside = useMemo(() => (holder ? insideRows(holder, supply?.holders ?? null, readings, (id) => networkMark(id).label) : null), [holder, supply, readings]);
  // The level's busiest row sets the bars; a row not read has none.
  const insideMax = inside?.reduce((m, r) => Math.max(m, r.amount ?? 0), 0) ?? 0;
  const dressInside = (r: InsideRow): ExplorerRowSpec => ({
    key: r.key,
    name: r.mono ? midHash(r.name, 12) : r.name,
    nameMono: r.mono,
    hue: UNOWNED_HUE,
    // Not read: no figure and no bar (rule 10); a floor says so in the tag, beside the row's own qualifier.
    ...(r.amount != null
      ? { share: insideMax > 0 ? r.amount / insideMax : 0, figure: supplyMeasure === "dag" || !ledger ? compactDag(r.amount) : sharePercent(r.amount / ledger) }
      : {}),
    tag: [r.tag, r.amount == null ? "not read" : r.floor ? "at least" : null].filter(Boolean).join(" · ") || undefined,
  });
  const dress = (r: PlantRow): ExplorerRowSpec => {
    // Every row is a holder, on the one Holders card (a container is a holder of its own, 2026-12-07).
    const rung = "bracket";
    const on = holder === r.id;
    const hue = UNOWNED_HUE;
    const plantPair = subjectPairing<PlantId>(hoverPlant, r.id, setHoverPlant, hue);
    return {
      key: r.id,
      name: plantSceneName(r.id),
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

  const levels: ExplorerLevelSpec[] = [
    {
      key: "holders",
      parent: "supply",
      crumb: { label: "Breakdown", onRelease: release },
      // The heading's control: the share of the supply, or the same holding in $DAG (user, 2026-12-05).
      measure,
      hasFigure: true,
      figureW: FIGURE_W,
      nameW: NAME_W,
      pager: <LiveFoot />,
      rows: supplyHolderRows(PLANT_FEE_NETS, readings).map(dress),
    },
  ];
  if (holder) {
    levels.push({
      key: "inside",
      parent: "bracket",
      crumb: { label: plantSceneName(holder), onRelease: release },
      meaning: "What this holder is made of",
      measure,
      hasFigure: true,
      figureW: FIGURE_W,
      nameW: NAME_W,
      pager: <LiveFoot />,
      // No wallet is known until the holder pass lands; a known set with nothing in it says so.
      empty: inside == null ? "Wallets not read yet." : "Nothing to list here.",
      rows: (inside ?? []).map(dressInside),
    });
  }

  return (
    <Explorer
      id="supplyexplore"
      title="Breakdown"
      hint={null}
      placeholder="Select a holder to see what it is made of."
      levels={levels}
      onLeave={() => setHoverPlant(null)}
    />
  );
}
