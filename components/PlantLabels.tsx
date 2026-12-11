"use client";

import { useStore } from "@/src/store/store";
import { HOLDER_TANKS } from "@/src/data/supplyStocks";
import { familyOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { plantSceneName } from "@/src/data/plantNames";
import { cn } from "@/lib/utils";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { useBreakpoint } from "@/components/useBreakpoint";

// THE SUPPLY PLANT'S WORDS (2026-12-02): DOM over the canvas, so the type is the HUD's own and crisp
// at any distance. THE CALLOUT'S SPLIT: this owns the words; the Engine places each
// `[data-plant-anchor]` per frame (`PlantLabelSync`, from `SupplyView.labelAnchors`) and sets the
// layer's opacity (below). A label the scene has no anchor for stays hidden.
//
// WHAT IS LEFT HERE (the rest left the DOM for the scene, 2026-12-04 → 12-06: the amounts and shares
// are the tanks' plates, the groups' names and the two clocks are scene signs, the figures off a
// phone are the hover card's and the callout's): A PHONE'S TANK NAMES. The tall plant has no group
// signs, so each liquid tank says its name beside it ("Treasury", "Community" …).
//
// A NAME IS THE TANK'S, NEVER THE EMPHASIS'S (user, 2026-12-08: "some labels change when we highlight,
// Stardust becomes Stardust Collective"). Every word the scene draws is `plantSceneName(id)` and reads
// no hover or selection, so a highlight lights a tank and never rewrites it; the full names
// (`plantName`) are the cards', the hover card's and the callout's, which name a SUBJECT.
//
// ONE ROSTER, AND THE SCENE DECIDES (user, 2026-12-08: the Community label "is drawn before anything
// else … its just another label; this points to bad code"). The names are FURNITURE, like the vessels
// they stand beside: the layer renders one per liquid tank of the plant's roster (`HOLDER_TANKS`),
// never from a reading — it rendered from `tankReadings`' keys, which before the holders are read hold
// Community alone — and a name stands only where the scene gives it an anchor (a tank on the stage).
// And they are the LEGEND'S WORDS: the Engine fades the layer on `SupplyView.wordsAlpha`, the alpha every
// word in the scene fades on, so a name arrives in the entry's last step with them.

/** WHERE A LABEL HANGS OFF ITS ANCHOR. A PHONE STANDS THE PLANT TALL (`plantLayout.plantArrangement`),
 *  and there a tank's words stand BESIDE it, outside the headers: a liquid tank's and Locked's to its
 *  left (the liquid column), a staked tank's to its right — the name alone. */
const BESIDE_LEFT = "-translate-x-full -translate-y-1/2 text-right";
const BESIDE_RIGHT = "-translate-y-1/2 text-left";
const besideOf = (id: PlantId): string => (familyOf(id) === "stk" ? BESIDE_RIGHT : BESIDE_LEFT);

export default function PlantLabels() {
  // Convention 7: the view this layer is FOR, read from the allow-list.
  const on = useStore((s) => VIEW_POLICIES[s.mode].show.supplyPlant);
  // The layer's feeds are held only while it shows: its body mounts with the view.
  return on ? <PlantLabelLayer /> : null;
}

/** The tanks that carry a name on the tall plant: every liquid tank of the roster, and Locked (in the
 *  liquid column, 2026-12-11). */
const NAMED_TANKS: readonly PlantId[] = HOLDER_TANKS.filter((id) => familyOf(id) === "liq" || id === "locked");

function PlantLabelLayer() {
  // A PHONE HAS NO GROUP SIGNS, so there the tanks keep their names beside them.
  const phone = useBreakpoint() === "phone";

  return (
    // A HUD layer over the canvas, under the rails (z-[4], the trend stack's). Each label is placed
    // by the Engine in page px (`fixed left-0 top-0` + its `translate3d`), and the layer's opacity is
    // the Engine's too (the legend's, above); it never takes the pointer.
    <div
      id="plant-labels"
      data-on="0"
      className="absolute inset-0 z-[4] pointer-events-none select-none opacity-0"
    >
      {phone && NAMED_TANKS.map((id) => {
        // The NAME alone (user, 2026-12-06: "keep only the team, community etc label"): the share and
        // the reading state are the tank's plate in the scene, its staked tank beside it on its row.
        const name = plantSceneName(id);
        return (
          <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
            <div className={cn(besideOf(id), "whitespace-nowrap leading-tight text-label text-muted-foreground")}>{name}</div>
          </div>
        );
      })}
    </div>
  );
}
