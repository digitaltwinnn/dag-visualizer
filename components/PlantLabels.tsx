"use client";

import { useMemo } from "react";
import { useStore } from "@/src/store/store";
import { boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import { bracketOf, containerStakeOf, isBracketId, type IoId, type PlantId } from "@/src/engine/domain/plantLayout";
import { plantName, plantSceneName } from "@/src/data/plantNames";
import { cn } from "@/lib/utils";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { compactDag } from "@/src/util/format";
import { useBreakpoint } from "@/components/useBreakpoint";
import { useNowTick } from "@/components/useNowTick";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { epochClock } from "@/src/data/supplyStaking";
import { lastFeeAt } from "@/src/data/supplyWindow";
import { ageWords } from "@/src/util/relativeAge";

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
//  - the deck carries NO name in the scene (user, 2026-12-04): its two terminals say Input (Mint) and
//    Output (Fees), and one card and one explorer row, "Input and output", cover both;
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
// and this layer keeps Locked's name, the two terminals and the clocks. A phone has
// neither a hover card nor a callout panel, so there the list above stands as it was.
//
// Every tank `tankReadings` names is labelled: the whole plant once the holder groups are read,
// the three stock tanks while they are not; a tank it does not name is off the stage.

/** A tank's line at rest: its amount; nothing for a measured zero; the instrument states always. */
function amountOf(r: TankReading | null | undefined): string | null {
  if (!r) return "reading…";
  if (r.disagree) return "readings disagree";
  if (r.amount === 0) return null;
  return boundWords(r, compactDag(r.amount));
}

/** The whole line, for the hovered or committed tank: amount and share of the ledger supply. */
function readout(r: TankReading | null | undefined): string {
  if (!r) return "reading…";
  if (r.disagree) return "readings disagree";
  if (r.amount === 0) return boundWords(r, "0");
  return `${boundWords(r, compactDag(r.amount))} · ${sharePercent(r.share)}`;
}

/** WHERE A LABEL HANGS OFF ITS ANCHOR. The wide plant's stands under its pad's front edge, centred.
 *  A PHONE STANDS THE PLANT TALL (`plantLayout.plantArrangement`), and there a tank's words stand
 *  BESIDE it, outside the headers: a liquid tank's to its left, a staked tank's and Locked's to its
 *  right, the name over the amount. */
const UNDER = "-translate-x-1/2 pt-1 text-center";
const BESIDE_LEFT = "-translate-x-full -translate-y-1/2 text-right";
const BESIDE_RIGHT = "-translate-y-1/2 text-left";
const besideOf = (id: PlantId): string => (id.slice(0, 4) === "liq." ? BESIDE_LEFT : BESIDE_RIGHT);

/** The valves a next-unstake line can stand at: one fixed label per tank, so the layer's label count
 *  never changes with the queue (the Engine re-resolves the labels on a count change alone). */

/** The deck's two terminals: where $DAG enters the plant and where it leaves. The mint is the only
 *  way in; fees are the only way out — debited from the payer and credited to no one. Their names are
 *  signs in the scene, "Mint" and "Fees" (user, 2026-12-05: "shouldn't we just say Mint and Fees?" —
 *  they stood as "Input" and "Output" with those two words under them). */
const TERMINALS: readonly IoId[] = ["io.in", "io.out"];

/** How long ago the last fee was paid, under Fees: counts up (the port's rim lights when one lands). */
function FeeAge({ at }: { at: number }) {
  const now = useNowTick(1000);
  return <div className="tabular-nums text-foreground">{`last ${ageWords(Math.max(1000, now - at))} ago`}</div>;
}

export default function PlantLabels() {
  // Convention 7: the view this layer is FOR, read from the allow-list.
  const on = useStore((s) => VIEW_POLICIES[s.mode].show.supplyPlant);
  // The layer's feeds are held only while it shows: its body mounts with the view.
  return on ? <PlantLabelLayer /> : null;
}

function PlantLabelLayer() {
  const supply = useSupplyStocks("PlantLabels");
  const { ticks, exact } = useSupplyWindow("PlantLabels");
  // The subject the scene emphasises: the hover previews, else the committed part, else its bracket.
  const subject = useStore((s) => s.hoverPlant ?? s.plantPart ?? s.plantBracket);
  const clock = useMemo(() => epochClock(ticks, exact), [ticks, exact]);
  const feeAt = useMemo(() => lastFeeAt(ticks, exact), [ticks, exact]);
  const holders = supply?.holders ?? null;
  // A PHONE HAS NO HOVER CARD AND NO CALLOUT PANEL, so there the tanks keep their amounts and names.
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
      {[...readings].map(([id, r]) => {
        // Off a phone a tank states only what the hover card and the callout cannot: that its reading
        // is still coming or that its readings disagree. Locked's name is a sign in the scene, like the
        // groups'. Its amount, share and name are the hover card's and the callout's.
        let detail = false, line: string | null, name: string | null;
        if (phone) {
          // A container is its liquid tank and its stake: its own staked tank states its line with it.
          detail = subject != null && (subject === id || (!isBracketId(id) && bracketOf(id) === subject) || containerStakeOf(subject) === id);
          line = detail ? readout(r) : amountOf(r);
          // The tall plant has no group signs: every liquid tank and Locked says its own name.
          // A staked tank stands beside its liquid tank, whose label names the row: it never repeats it.
          name = id.slice(0, 4) === "stk." ? null : detail ? plantName(id) : plantSceneName(id);
        } else {
          line = !r ? "reading…" : r.disagree ? "readings disagree" : null;
          name = null;
        }
        return (
          <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
            {/* Under the shelf's front edge, one line: the name (where it has one) then the amount. */}
            <div className={cn(phone ? besideOf(id) : UNDER, "whitespace-nowrap leading-tight text-label", detail && "relative z-[1] rounded-sm bg-background/80 px-1")}>
              {name && <span className={cn("text-muted-foreground", phone && "block")}>{name} </span>}
              {line && <span className="text-foreground tabular-nums">{line}</span>}
            </div>
          </div>
        );
      })}
      {TERMINALS.map((id) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          {/* Under the port: its clock (the name is a sign in the scene). */}
          <div className={cn(phone ? (id === "io.in" ? BESIDE_LEFT : BESIDE_RIGHT) : "-translate-x-1/2 pt-1.5 text-center", "whitespace-nowrap leading-tight text-label")}>
            {id === "io.in" && clock && <div className="tabular-nums text-foreground">{`Epoch ${clock.epoch.toLocaleString()}`}</div>}
            {id === "io.out" && feeAt != null && <FeeAge at={feeAt} />}
          </div>
        </div>
      ))}
    </div>
  );
}
