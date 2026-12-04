"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/src/store/store";
import { boundWords, sharePercent, tankReadings, type TankReading } from "@/src/data/supplyStocks";
import { bracketShare } from "@/src/data/supplyRows";
import { bracketOf, containerStakeOf, isBracketId, type BracketId, type IoId, type PlantId, type ShelfId } from "@/src/engine/domain/plantLayout";
import { plantName, plantSceneName } from "@/src/data/plantNames";
import { cn } from "@/lib/utils";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { compactDag } from "@/src/util/format";
import { useNowTick } from "@/components/useNowTick";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useUnstakes } from "@/components/useUnstakes";
import { tankPlacement } from "@/src/data/holderCards";
import type { LiquidTank } from "@/src/data/supplyFacts";
import { epochClock, epochProgress, nextPayouts, type EpochClock } from "@/src/data/supplyStaking";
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
// countdown or similar to tell the viewer that something is going to happen"). Three, each where its
// event happens, each from a reading:
//  - INPUT: the EPOCH's number and a ring that closes as the epoch runs out — the mint is paid once
//    per epoch. The ring fills by the epoch's length measured from the window's own reads; while that
//    or the epoch's start is not measured the number stands with an empty ring;
//  - OUTPUT: how long ago the last fee was paid, counting up, with a dot that lights when one lands.
//    Fees have no schedule, so Output never counts down; no fee read yet is no line;
//  - A PAYOUT VALVE: "Next unstake in about 5 hours" (the withdrawal's wait ends and the stake is liquid again; nobody is paid — user, 2026-12-04: "they already own it"; `payout` survives in identifiers only), at the valve of the tank the queue's next
//    withdrawal pays into, on the same epoch clock ("at epoch N" while its length is not measured).
//
// Every tank `tankReadings` names is labelled: the whole plant once the holder groups are read,
// the three stock tanks while they are not; a tank it does not name is off the stage.

/** The brackets that carry a foot name, in plant order (their words are `plantName`'s, the one home
 *  the cards read too). The deck is not among them: its terminals name it. */
const NAMED_BRACKETS: readonly BracketId[] = ["team", "exchanges", "bridge", "metagraphs", "community"];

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

/** WHETHER A TANK'S LABEL CARRIES A NAME AT REST. Its column is named once, at the bracket's foot, and
 *  its row once, on the shelf. A name stays where it says something the foot does not: Team's three
 *  liquid tanks, and Locked, which stands in no bracket. */
const isNamed = (id: PlantId): boolean =>
  isBracketId(id) || (id.slice(0, 4) !== "stk." && plantName(id) !== plantName(bracketOf(id)));

/** The shelves' names, the Supply card's own words for the two stocks. */
const SHELVES: readonly { id: ShelfId; name: string }[] = [
  { id: "shelf.liquid", name: "Liquid" },
  { id: "shelf.staked", name: "Staked" },
];

/** The deck's two terminals: where $DAG enters the plant and where it leaves. The mint is the only
 *  input; fees are the only output — debited from the payer and credited to no one. */
const TERMINALS: readonly { id: IoId; name: string; what: string }[] = [
  { id: "io.in", name: "Input", what: "Mint" },
  { id: "io.out", name: "Output", what: "Fees" },
];

/** The valves a next-payout line can stand at: one fixed label per tank, so the layer's label count
 *  never changes with the queue (the Engine re-resolves the labels on a count change alone). */
const VALVES: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "exchanges", "bridge", "metagraphs", "community"];

/** The epoch and its ring, beside Input. The ring remounts with the epoch, so a new one starts empty
 *  and never sweeps back. */
function EpochRing({ clock }: { clock: EpochClock }) {
  const now = useNowTick(1000);
  const f = epochProgress(clock, now);
  const R = 5.5, C = 2 * Math.PI * R;
  return (
    <div className="absolute left-full top-1/2 ml-2 flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap text-label normal-case tracking-normal">
      <svg viewBox="0 0 16 16" className="size-4 -rotate-90 text-primary" aria-hidden>
        <circle cx="8" cy="8" r={R} fill="none" stroke="currentColor" strokeWidth="2" className="opacity-20" />
        {f != null && (
          <circle
            key={clock.epoch} cx="8" cy="8" r={R} fill="none" stroke="currentColor" strokeWidth="2"
            strokeDasharray={C} strokeDashoffset={C * (1 - f)}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
          />
        )}
      </svg>
      <span className="text-muted-foreground">Epoch</span>
      <span className="tabular-nums text-foreground">{clock.epoch.toLocaleString()}</span>
    </div>
  );
}

/** How long ago the last fee was paid, under Output: counts up, and its dot lights when a fee lands. */
function FeeAge({ at }: { at: number }) {
  const now = useNowTick(1000);
  const [lit, setLit] = useState(false);
  const seen = useRef(at);
  useEffect(() => {
    if (seen.current === at) return;
    seen.current = at;
    setLit(true);
    const id = setTimeout(() => setLit(false), 1200);
    return () => clearTimeout(id);
  }, [at]);
  return (
    <div className="flex items-center justify-center gap-1.5 text-label text-muted-foreground">
      <span className={cn("size-1.5 rounded-full bg-primary transition-opacity duration-500 motion-reduce:transition-none", lit ? "opacity-100" : "opacity-30")} />
      <span className="tabular-nums">{`last ${ageWords(Math.max(1000, now - at))} ago`}</span>
    </div>
  );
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
  const queue = useUnstakes("PlantLabels");
  // The subject the scene emphasises: the hover previews, else the committed part, else its bracket.
  const subject = useStore((s) => s.hoverPlant ?? s.plantPart ?? s.plantBracket);
  const clock = useMemo(() => epochClock(ticks, exact), [ticks, exact]);
  const feeAt = useMemo(() => lastFeeAt(ticks, exact), [ticks, exact]);
  const holders = supply?.holders ?? null;
  // The queue's next withdrawal to pay out, and the tank its wallet's stake stands in.
  const payout = useMemo(() => {
    const next = queue ? nextPayouts(queue, clock?.epoch ?? null, clock?.secondsPerEpoch ?? null, 1)[0] : undefined;
    if (!next || !holders) return null;
    // With the labels unavailable nothing is placed (the named tanks are off the stage): Community's.
    return { ...next, tank: tankPlacement(holders)?.(next.source)?.tank ?? ("community" as LiquidTank) };
  }, [queue, clock, holders]);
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
        // A container is its liquid tank and its stake: its own staked tank states its line with it.
        const detail = subject != null && (subject === id || (!isBracketId(id) && bracketOf(id) === subject) || containerStakeOf(subject) === id);
        const line = detail ? readout(r) : amountOf(r);
        const name = detail ? plantName(id) : isNamed(id) ? plantSceneName(id) : null;
        return (
          <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
            {/* Under the shelf's front edge, one line: the name (where it has one) then the amount. */}
            <div className={cn("-translate-x-1/2 pt-1 text-center whitespace-nowrap leading-tight text-label", detail && "relative z-[1] rounded-sm bg-background/80 px-1")}>
              {name && <span className="text-muted-foreground">{name} </span>}
              {line && <span className="text-foreground tabular-nums">{line}</span>}
            </div>
          </div>
        );
      })}
      {TERMINALS.map(({ id, name, what }) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          {/* On the plate: what the terminal is, and under it what flows through. */}
          <div className="-translate-x-1/2 -translate-y-1/2 text-center whitespace-nowrap leading-tight">
            <div className="relative text-label tracking-caps uppercase text-foreground">
              {name}
              {id === "io.in" && clock && <EpochRing clock={clock} />}
            </div>
            <div className="text-label text-muted-foreground">{what}</div>
            {id === "io.out" && feeAt != null && <FeeAge at={feeAt} />}
          </div>
        </div>
      ))}
      {VALVES.map((t) => (
        <div key={t} data-plant-anchor={`valve.${t}`} className="fixed left-0 top-0 invisible">
          {/* Right of the staked tank's top, where the payout run leaves it: the queue's next payout. */}
          {payout?.tank === t && (
            <div className="pl-7 pt-1 whitespace-nowrap leading-tight text-label">
              <div className="text-muted-foreground">Next unstake</div>
              <div className="tabular-nums text-foreground">
                {payout.inMs != null ? `in about ${ageWords(payout.inMs)}` : `at epoch ${payout.endEpoch.toLocaleString()}`}
              </div>
            </div>
          )}
        </div>
      ))}
      {SHELVES.map(({ id, name }) => (
        <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
          {/* Just past the shelf's right end, level with its front edge. */}
          <div className="-translate-y-1/2 pl-2 whitespace-nowrap text-label tracking-caps uppercase text-muted-foreground">{name}</div>
        </div>
      ))}
      {NAMED_BRACKETS.map((id) => {
        const share = bracketShare(id, readings);
        return (
          <div key={id} data-plant-anchor={id} className="fixed left-0 top-0 invisible">
            {/* Under its staked row's amounts, the share muted under the name. */}
            <div className="-translate-x-1/2 pt-7 text-center whitespace-nowrap leading-tight">
              <div className="text-label tracking-caps uppercase text-muted-foreground">{plantName(id)}</div>
              {share != null && <div className="text-label tabular-nums text-muted-foreground">{boundWords(share, sharePercent(share.share))}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
