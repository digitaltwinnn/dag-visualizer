"use client";

import { useStore } from "@/src/store/store";
import { boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import { bracketShare } from "@/src/data/supplyRows";
import { bracketOf, isBracketId, type BracketId, type PlantId, type ShelfId } from "@/src/engine/domain/plantLayout";
import { plantName } from "@/src/data/plantNames";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { compactDag } from "@/src/util/format";
import { useSupplyStocks } from "@/components/useSupplyStocks";

// THE SUPPLY PLANT'S WORDS (2026-12-02): each read tank's name and readout over its top, and each
// bracket's name at its foot. DOM over the canvas, so the type is the HUD's own and crisp at any
// distance. THE CALLOUT'S SPLIT: this owns the words; the Engine places each `[data-plant-anchor]`
// per frame (`PlantLabelSync`, from `SupplyView.labelAnchors`) and says when the layer shows
// (`data-on`, once the plant has arrived). A label the scene has no anchor for stays hidden.
//
// The readout is the tank's amount and its share of the ledger supply ("2.9B · 72.4%"), from the
// same reading the scene's level is drawn from (`tankReadings`); "reading…" before the first reading
// lands (rule 10, never a number), "at least" on a sum some of whose wallets were not read, "at most"
// on a remainder that still holds named wallets not read, "readings disagree" on a remainder the
// readings drove below zero, and "0" on a measured zero. THE ROW IS SAID ONCE, ON ITS SHELF (user,
// 2026-12-03): each row of tanks stands on a shelf named at its front edge, so a STAKED tank's label
// is its readout alone — its column says whose it is, its shelf that it is staked. A bracket's foot states its share beside its name ("TEAM
// 1.7%"), the sum of its tanks' with its bound (`bracketShare`, the explorer's own).
//
// Every tank `tankReadings` names is labelled: the whole plant once the holder groups are read,
// the three stock tanks while they are not; a tank it does not name is off the stage.

/** The brackets that carry a foot name, in plant order (their words are `plantName`'s, the one home
 *  the cards read too). The deck's two frames are one subject, one name. */
const NAMED_BRACKETS: readonly BracketId[] = ["deck", "team", "exchanges", "bridge", "metagraphs", "community"];

function readout(r: TankReading | null | undefined): string {
  if (!r) return "reading…";
  if (r.disagree) return "readings disagree";
  if (r.amount === 0) return boundWords(r, "0");
  return `${boundWords(r, compactDag(r.amount))} · ${sharePercent(r.share)}`;
}

/** WHETHER A TANK'S LABEL CARRIES A NAME. Its column is named once, at the bracket's foot, and its row
 *  once, on the shelf — so a tank that is its bracket's only one on its row states its numbers alone
 *  (user, 2026-12-03). A name stays where it says something the foot does not: Team's three liquid
 *  tanks, and Locked, which stands in no bracket. */
const isNamed = (id: PlantId): boolean =>
  isBracketId(id) || (id.slice(0, 4) !== "stk." && plantName(id) !== plantName(bracketOf(id)));

/** The shelves' names, the Supply card's own words for the two stocks. */
const SHELVES: readonly { id: ShelfId; name: string }[] = [
  { id: "shelf.liquid", name: "Liquid" },
  { id: "shelf.staked", name: "Staked" },
];

export default function PlantLabels() {
  // Convention 7: the view this layer is FOR, read from the allow-list.
  const on = useStore((s) => VIEW_POLICIES[s.mode].show.supplyPlant);
  const supply = useSupplyStocks("PlantLabels", on);
  if (!on) return null;
  const readings = tankReadings(supply?.stocks ?? null, supply?.holders ?? null);

  return (
    // A HUD layer over the canvas, under the rails (z-[4], the trend stack's). Each label is placed
    // by the Engine in page px (`fixed left-0 top-0` + its `translate3d`), so the layer itself only
    // carries the fade; it never takes the pointer.
    <div
      id="plant-labels"
      data-on="0"
      className="absolute inset-0 z-[4] pointer-events-none select-none opacity-0 data-[on=1]:opacity-100 transition-opacity duration-200 motion-reduce:transition-none"
    >
      {[...readings].map(([id, r]) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          <div className="-translate-x-1/2 -translate-y-full pb-1.5 text-center whitespace-nowrap leading-tight">
            {isNamed(id) && <div className="text-label text-muted-foreground">{plantName(id)}</div>}
            <div className="text-label text-foreground tabular-nums">{readout(r)}</div>
          </div>
        </div>
      ))}
      {SHELVES.map(({ id, name }) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          {/* Just past the shelf's right end, level with its front edge. */}
          <div className="-translate-y-1/2 pl-2 whitespace-nowrap text-label tracking-caps uppercase text-muted-foreground">{name}</div>
        </div>
      ))}
      {NAMED_BRACKETS.map((id) => {
        const share = id === "deck" ? null : bracketShare(id, readings);
        return (
          <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
            {/* The share stands UNDER the name, centred: side by side the two ran into the next foot's name. */}
            <div className="-translate-x-1/2 pt-1.5 text-center whitespace-nowrap leading-tight">
              <div className="text-label tracking-caps uppercase text-muted-foreground">{plantName(id)}</div>
              {share != null && <div className="text-label tabular-nums text-foreground">{boundWords(share, sharePercent(share.share))}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
