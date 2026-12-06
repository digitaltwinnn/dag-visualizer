"use client";

import { useStore } from "@/src/store/store";
import { tankReadings } from "@/src/data/supplyStocks";
import { bracketOf, containerStakeOf, isBracketId, type PlantId } from "@/src/engine/domain/plantLayout";
import { plantName, plantSceneName } from "@/src/data/plantNames";
import { cn } from "@/lib/utils";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { useBreakpoint } from "@/components/useBreakpoint";
import { useSupplyStocks } from "@/components/useSupplyStocks";

// THE SUPPLY PLANT'S WORDS (2026-12-02): DOM over the canvas, so the type is the HUD's own and crisp
// at any distance. THE CALLOUT'S SPLIT: this owns the words; the Engine places each
// `[data-plant-anchor]` per frame (`PlantLabelSync`, from `SupplyView.labelAnchors`) and says when the
// layer shows (`data-on`, once the plant has arrived). A label the scene has no anchor for stays hidden.
//
// EACH FACT ONCE, IN A FIXED PLACE, AND THE REST ON HOVER (user, 2026-12-03: the labels "make it very
// busy and they often overlap"):
//  - a TANK states its AMOUNT alone, under the front edge of its shelf — the tank's level already
//    draws its share. A measured zero says nothing at rest (its tank stands empty); "reading…" and
//    "readings disagree" always show (rule 10);
//  - its ROW is named once, on the shelf ("Liquid" / "Staked");
//  - its COLUMN is named once, at the bracket's foot, with the bracket's share muted under the name;
//  - a name on a tank only where the foot does not say it: Team's three liquid tanks (said short,
//    `plantSceneName`) and Locked, which stands in no bracket;
//  - the deck carries NO name in the scene (user, 2026-12-04): its two terminals say Issued (by the
//    mint) and Removed (as fees), and one card and one explorer row, "Issued and removed", cover both;
//  - the HOVERED or COMMITTED tank (or every tank of a hovered or committed bracket) states the whole
//    line: name, amount and share ("Exchanges 690M · 17.1%").
// Amounts and shares are `tankReadings`', the reading the scene's levels are drawn from.
//
// THE PLANT'S CLOCKS (user, 2026-12-04: the flows are not continuous, so "show some sort of timer,
// countdown or similar to tell the viewer that something is going to happen"). Each where its event
// happens, each from a reading:
//  - INPUT: the EPOCH's number and a ring that closes as the epoch runs out — the mint is paid once
//    per epoch. The ring fills by the epoch's length measured from the window's own reads; while that
//    or the epoch's start is not measured the number stands with an empty ring;
//  - OUTPUT: how long ago the last fee was paid, counting up, with a dot that lights when one lands.
//    Fees have no schedule, so Output never counts down; no fee read yet is no line.
//    (A "Next unstake" line stood beside a staked tank until 2026-12-05 — user: unrelated to the mint
//    and the fees, and too rare to draw.)
//
// THE AMOUNTS LEFT THE SCENE AT REST (user, same day: "lots of texts hovering around … callouts …
// only show text for focused sections"): off a phone a tank's amount, share and name are the hover
// card's and the subject callout's (`plantFigure`, one home for both); the groups' and the shelves'
// names are SIGNS in the scene itself (`scene/objects/PlantSign.ts` — as DOM they read "too detached"),
// and the two clocks are signs there too (user, 2026-12-06). A phone has
// neither a hover card nor a callout panel, so there the list above stands as it was.
//
// EVERY TANK'S AMOUNT AND SHARE IS ITS PANEL IN THE SCENE (user, 2026-12-06: "a front panel to each
// place to show the amount + percentage in 3d scene? Phone and normal mode"; `makePanel`, hung from the
// pad's front edge), and so are "reading…" and "readings disagree"; off a phone nothing is left here.
// A PHONE'S TALL PLANT HANGS THEM TOO (user, 2026-12-06: "add the % cards on the phone as well instead
// of the css/html text next to it"), a size up with its rows further apart; beside each liquid tank and
// Locked stands only its NAME.
// Every tank `tankReadings` names: the whole plant once the holder groups are read, the three stock
// tanks while they are not; a tank it does not name is off the stage.

/** WHERE A LABEL HANGS OFF ITS ANCHOR. A PHONE STANDS THE PLANT TALL (`plantLayout.plantArrangement`),
 *  and there a tank's words stand BESIDE it, outside the headers: a liquid tank's to its left, a staked
 *  tank's and Locked's to its right — the name alone. */
const BESIDE_LEFT = "-translate-x-full -translate-y-1/2 text-right";
const BESIDE_RIGHT = "-translate-y-1/2 text-left";
const besideOf = (id: PlantId): string => (id.slice(0, 4) === "liq." ? BESIDE_LEFT : BESIDE_RIGHT);

export default function PlantLabels() {
  // Convention 7: the view this layer is FOR, read from the allow-list.
  const on = useStore((s) => VIEW_POLICIES[s.mode].show.supplyPlant);
  // The layer's feeds are held only while it shows: its body mounts with the view.
  return on ? <PlantLabelLayer /> : null;
}

function PlantLabelLayer() {
  const supply = useSupplyStocks("PlantLabels");
  // The subject the scene emphasises: the hover previews, else the committed part, else its bracket.
  const subject = useStore((s) => s.hoverPlant ?? s.plantPart ?? s.plantBracket);
  const holders = supply?.holders ?? null;
  // A PHONE HANGS NO TAGS AND HAS NO GROUP SIGNS, so there the tanks keep their words beside them.
  const phone = useBreakpoint() === "phone";
  const readings = tankReadings(supply?.stocks ?? null, holders);

  return (
    // A HUD layer over the canvas, under the rails (z-[4], the trend stack's). Each label is placed
    // by the Engine in page px (`fixed left-0 top-0` + its `translate3d`), so the layer itself only
    // carries the fade; it never takes the pointer.
    <div
      id="plant-labels"
      data-on="0"
      className="absolute inset-0 z-[4] pointer-events-none select-none opacity-0 data-[on=1]:opacity-100 transition-opacity duration-200 motion-reduce:transition-none"
    >
      {phone && [...readings.keys()].map((id) => {
        // The tall plant has no group signs: every liquid tank and Locked says its own name, the
        // committed one in full. A staked tank stands beside its liquid tank, whose label names the row.
        const detail = subject != null && (subject === id || (!isBracketId(id) && bracketOf(id) === subject) || containerStakeOf(subject) === id);
        const name = id.slice(0, 4) === "stk." ? null : detail ? plantName(id) : plantSceneName(id);
        // The NAME alone (user, 2026-12-06: "add the % cards on the phone as well instead of the
        // css/html text next to it (keep only the team, community etc label"): the share and the reading
        // state are the tank's plate in the scene. A staked tank's row is named by its liquid tank.
        if (!name) return null;
        return (
          <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
            <div className={cn(besideOf(id), "whitespace-nowrap leading-tight text-label text-muted-foreground")}>{name}</div>
          </div>
        );
      })}
    </div>
  );
}
