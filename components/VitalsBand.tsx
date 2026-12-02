"use client";

// THE VITALS BAND — the bottom instrument lane (2026-08-30, replacing the bar's vitals region;
// docs/superpowers/plans/2026-08-30-vitals-bottom-band.md). One slim full-width row of read-only
// info cards, per 3D view: hyper leads with a composition DONUT (the four counts are shares of
// one fleet — the one honest home for a donut), geo with its footprint numbers plus a
// nodes-by-country micro-bar row, and the ledger with its two rate cards (number + sparkline)
// beside the declicked tick bar-chart that used to be the LiveStrip.
//
// READ-ONLY BY CONSTRUCTION: the band writes no store state and takes no pointer events at all
// (`pointer-events-none` on the root — the user's rule: "no clicking etc required on any
// visualization here at the bottom"). Every route the old strip's clicks served survives
// elsewhere: the explorer rows and the global card's pager commit ticks.
//
// Colour follows rule 3: micro-charts in structural cyan; the identity hue appears only under a
// committed filter, exactly the strip's old rule — resolved once per band (useVitalsScope) and
// handed to every chart as its `accent` prop. Identity is never colour-alone: every donut
// segment is named by its legend row, every country bar by its code, every rate by its eyebrow
// (dataviz discipline).

// ⚠️ THIS FILE IS THE SHELL NOW (2026-09-15). It decides WHICH view's cells are showing, carries
// the band and the sheet body, and owns `useVitalsScope` — the one place the accent is resolved and
// handed down. The cells themselves live in ./vitals/viewCells and the plate + micro-instruments
// in ./vitals/bandParts; between them the file had grown past 1400 lines holding three unrelated
// jobs. Splitting it changed no behaviour: the three cell sets were already separate components.

import { useStore, type Mode } from "@/src/store/store";
import { VIEW_POLICIES, registerOf } from "@/src/engine/domain/viewPolicy";
import type { LedgerRegister } from "@/src/store/mode";
import RollSwap from "@/components/RollSwap";
import { filterAccent } from "@/src/data/network";
import { NoSignalDot } from "@/components/state/StateAtoms";
import { useSceneYield } from "@/components/RailShade";
import { cn } from "@/lib/utils";
import { HyperCells, GeoCells, LedgerCells, BlocksCells, DataCells } from "@/components/vitals/viewCells";
import SupplyCells from "@/components/vitals/SupplyCells";
import TrendTimeline from "@/components/TrendTimeline";
import { QualifierChip } from "@/components/inspector/parts";
import { spanPhrase } from "@/src/data/trendWindow";
import { NO_SIGNAL_COPY, useNoSignal } from "@/components/useNoSignal";

function useVitalsScope() {
  const mode = useStore((s) => s.mode);
  const live = useStore((s) => s.live);
  const filter = useStore((s) => s.filter);
  const accent = (filter !== "all" ? filterAccent(filter) : null) ?? "var(--primary)";
  return { mode, live, filter, accent };
}

/** The one view→cells dispatch — a cell added or gated here reaches desktop and phone in the
 *  same edit, which is the whole point of extracting it.
 *
 *  ⚠️ IT ALSO DISPATCHES THE BAND'S CONTENT (2026-09-18). The band is ONE mounted surface with a
 *  fixed height and one set of edges, and `viewPolicy.bandContent` says what it HOLDS — vitals
 *  cells in the structural views, the shared TIMELINE in the History view. A policy row rather
 *  than a `mode === "trend"` here, per convention 7: the question is "what is this view's bottom
 *  lane for", and a view that never answers it would inherit "vitals" by silence. It belongs in
 *  this dispatch for the same reason the cells do — both presentations render it, so the band and
 *  the phone sheet can never hold different things. */
function ViewCells({ cells, accent, filter, paused = false }: { cells: CellsKey; accent: string; filter: string; paused?: boolean }) {
  if (cells === "ledger:blocks") return <BlocksCells accent={accent} />;
  if (cells === "ledger:data") return <DataCells accent={accent} filter={filter} />;
  const mode = cells;
  if (VIEW_POLICIES[mode].bandContent === "timeline") return <TrendTimeline />;
  return (
    <>
      {mode === "hyper" && <HyperCells accent={accent} />}
      {mode === "geo" && <GeoCells accent={accent} />}
      {mode === "ledger" && <LedgerCells accent={accent} filter={filter} paused={paused} />}
      {mode === "supply" && <SupplyCells accent={accent} />}
    </>
  );
}

/** What the band's cells are swapped on: the view, and in the Snapshots view its REGISTER — the
 *  Transaction blocks and Data blocks registers say different things in the same lane, so the swap
 *  rolls on it too. The Metagraph snapshots register IS the view's own cells. */
type CellsKey = Mode | "ledger:blocks" | "ledger:data";
const REGISTER_CELLS: Readonly<Record<LedgerRegister, CellsKey | null>> = { snapshots: null, blocks: "ledger:blocks", data: "ledger:data" };
function useCellsKey(mode: Mode): CellsKey {
  const register = registerOf(mode, useStore((s) => s.ledgerRegister));
  return REGISTER_CELLS[register] ?? mode;
}

// ⚠️ THE BAND CARRIES NO LINK TO THE HISTORY VIEW (user, 2026-09-19: "remove the 'history' pill
// from the bottom section, we have topbar navigation now"). A small tab used to ride the band's
// top edge — first as the route to the standalone trends page (2026-09-08), then to the History
// view. Once that view took its place in the command bar's view switch the tab was a second door
// to a room the bar already opens, at every width. The plate is read-only again with no
// exceptions in the structural views; the timeline (`bandContent === "timeline"`) is the band's
// one interactive tenant.

/** The band. Mounted by BottomStream (per viewPolicy.vitalsLane + scene pose + rails visible);
 *  this component reads the mode only to pick which view's cells to lay out. */
export default function VitalsBand({ hidden = false }: { hidden?: boolean }) {
  const { mode, live, filter, accent } = useVitalsScope();
  // The band does NOT inset by the tablet sheets any more (user, 2026-09-04 — "the bottom bar
  // should behave the same as the top bar; the collapsible card panels go over the bar instead
  // of pushing it smaller"). The 2026-09-04 tablet pass had it reflowing by the sheets' measured
  // sceneCover; reversed the same day: the sheets OVERLAY both bars now, and a partially covered
  // read-only card is the same accepted cost the command bar already pays. `sceneCover` itself
  // stays published — the callout's placement still reads it.
  // The band steps back with the rails while the user's hand is on the camera (user, 2026-08-30)
  // — the same one read the RailShade dims on, at the recipe's own tempos (away 0.3s, the return
  // faster: it answers a gesture already finished).
  const yielding = useSceneYield();
  const cells = useCellsKey(mode);
  // A register's cells state their own reach ("last hour", "last 11 min"), not the band's 24 hours.
  const bandWindow = bandWindowOf(mode, cells);
  const dead = useNoSignal() && VIEW_POLICIES[mode].bandContent === "vitals";
  // THE BAND NEVER PAINTS UNDER AN OPEN SHEET (user, 2026-09-04 — "sometimes I see flickering
  // when the explore and bottom bar overlap"). The overlay decision above stands: the sheets
  // cover the band. But the sheet's glass is translucent, so a band that kept PAINTING under
  // it bled through — a steady shimmer as its numbers tick beneath the frost, and a full
  // double-exposure whenever the yield dim drops the sheet to 0.4 (screenshot-caught: the
  // band's METAGRAPHS rows interleaved with the explore card's). The paint is clipped by the
  // sheets' own published covers instead — the same `sceneCover` channel the callout reads —
  // with the --bar-margin arithmetic left to CSS max(), and the clip rides the band's own
  // 300ms edge transition so it tracks the sheet's slide. Desktop and phone publish 0 cover,
  // so the inset collapses to identity there.
  const coverL = useStore((s) => s.sceneCoverL);
  const coverR = useStore((s) => s.sceneCoverR);
  return (
      <section
      id="vitalsband"
      aria-label="View vitals"
      style={{
        ["--cover-l" as string]: `${coverL}px`,
        ["--cover-r" as string]: `${coverR}px`,
      }}
      // The SCENE toggle's exit (2026-09-13): the band leaves through the BOTTOM edge it lives
      // against, the way each rail leaves through its own — see the `.band-shade` recipe. It
      // stays MOUNTED while hidden (BottomStream's two gates), because a component that
      // unmounts has no exit to animate.
      data-hidden={hidden ? "" : undefined}
      className={cn(
        "band-shade",
        // pointer-events-none: the band is a read-only instrument — orbit drags pass through it.
        // --bar-margin, THE COMMAND BAR'S OWN INSET (globals.css), so the two bars bracket the
        // scene as a matched pair. At desktop it resolves to --rail-margin, which keeps the band's
        // edges aligned with the rail cards and off the RailThread rulers living in that gutter
        // (user, 2026-08-30: the band "sits on top of the rail of the side panels"); on TABLET the
        // rails are edge tabs, so there is nothing to align with and the lane takes the wider inset
        // instead (user, 2026-09-01).
        // A FIXED HEIGHT, not content height (--vitals-h; see its token note). `items-stretch`
        // below then makes every card in every view exactly this tall, so switching views moves
        // nothing at this edge. The PHONE strip does not take it — that presentation is a scrolling
        // row inside the command bar, sized by its own rules.
        // FLUSH onto the footer strip (user, 2026-09-04 — "the space between the two is just
        // noise"): the band's bottom edge sits directly on the footer's top edge, so the two
        // read as one instrument in two rows — the lit plate above, the flat veil underline
        // below, distinguished by the transparency difference the two glass tokens already
        // carry. The old +4px air gap is gone.
        "fixed z-10 inset-x-[var(--bar-margin)] bottom-[var(--footer-h,0px)] h-[var(--vitals-h)] pointer-events-none",
        // ⚠️ THE PLATE IS THE LANE'S, NOT EACH CARD'S (user, 2026-09-01: the band "feels ununiform
        // between screens because the amount of screen space they claim depends on the number of
        // vitals and the size"). Measured at 1600px: hyper and geo hold 1096px of a 1548px lane
        // while the ledger holds 1482, so switching views moved the band's own left edge 193px —
        // the CONTENTS varied, which is honest, but so did the instrument containing them, which
        // is not. One plate makes the lane constant by construction: only the divisions inside it
        // move, and the leftover reads as quiet plate rather than as a row that failed to fill.
        //
        // It is the COMMAND BAR's plate, deliberately — same `--topbar-glass`, same `--bar-margin`,
        // same radius — so the two bars now bracket the scene as an actual matched pair rather than
        // as a bar and a scattering of chips (user, 2026-09-01: "the bottom bar should be the same
        // exactly as the top bar").
        "rounded-lg border border-border/60 [background:var(--topbar-glass)] backdrop-blur-sm [box-shadow:var(--band-ambient)]",
        // The TOP inset is NEGATIVE so a tenant may stand something just ABOVE the plate — the
        // History timeline's Time range group (user, 2026-09-26: "above the bottom section, not on
        // top of it"; inside the band 2026-09-29; above again 2026-10-03). The clip exists for the
        // SIDE covers and never needed the top edge. With no sheet over a side it lets 24px through
        // there too, for the band's upward shadow (`--band-ambient`) to fade out rather than stop.
        "[clip-path:inset(-48px_max(-24px,calc(var(--cover-r)-var(--bar-margin)))_0_max(-24px,calc(var(--cover-l)-var(--bar-margin))))]",
        // ⚠️ The cell-targeting rules (card flattening, section dividers) moved ONTO the
        // RollSwap wrapper below (2026-09-04, the no-pop swap): they are `[&>*]` selectors, and
        // the wrapper between this section and the cells would otherwise be their new subject.
        // Their rationale lives at the wrapper. Layout stays here; the wrapper centres WITHIN it.
        "flex items-stretch px-1.5 py-1",
        // ⚠️ ONE transition statement, as an arbitrary PROPERTY. Utility pairs here silently
        // eat each other: twMerge groups every `transition-*` class, so the old
        // `transition-[left,right]` line was DROPPED by the later `transition-opacity` (found
        // 2026-09-04 while wiring the clip — computed transition-property read "opacity"
        // alone), and the comma'd arbitrary-value form is the DocLayer trap that never
        // compiles. The shorthand carries each property's own tempo: the yield dim's 180ms
        // return, and 300ms for the edges + clip so they track the sheet's slide; the
        // yielding arm's duration-300 overrides all of them to the away tempo while the hand
        // is on the camera. motion-reduce carries `!` — a variant loses to an equal-weight
        // single class on stylesheet order alone (CSS trap 4).
        "[transition:opacity_180ms_ease-out,transform_300ms_ease,left_300ms_ease-out,right_300ms_ease-out,clip-path_300ms_ease-out]",
        "motion-reduce:!transition-none",
        // ONE PLATE ON EVERY VIEW (2026-10-24, user: the History band "has a different color design
        // as the other vitals section and the semi-transparency looks a bit off"). From 2026-09-29
        // the band wore an accent hairline and a faint accent lift while it held the TIMELINE —
        // "controls take the accent". The timeline's own track, cursor and brushed span already say
        // it is a control; the frame said it a second time, in a tint the other three bands never
        // wear, and the lift over the glass read as a different translucency. The policy row still
        // decides what the band HOLDS; it no longer decides what the plate looks like.
        yielding && "opacity-40 duration-300",
        !live && "saturate-[.45]",
      )}
    >
      {/* A NETWORK THAT HAS NEVER ANSWERED gets ONE statement, not a row of cells (test pass,
          2026-10-03, on TestNet during its outage): the cells printed "0 located", "Hybrid 0",
          "L0 0" — counts of nothing, set like readings (rule 10). A later drop is different and
          unchanged: those numbers were real, so they stay, desaturated, beside the dot. The
          History band is exempt — its tenant is a control with honesty states of its own. */}
      {dead ? (
        <span className="flex-1 flex items-center justify-center gap-2.5 text-body text-muted-foreground">
          <NoSignalDot />
          {NO_SIGNAL_COPY}
        </span>
      ) : (
        <>
      {!live && <span className="self-center flex flex-none px-1"><NoSignalDot /></span>}
      {/* THE BAND'S WINDOW, ONCE (`viewPolicy.bandWindow`, user 2026-10-03): above the plate's right
          corner, where History's range pills stand — the band's time scope has one place in
          every view. The cards below no longer repeat it (`viewCells`: a card states a span
          only when its own differs). The section is `fixed`, so it is this chip's containing
          block; the bar's own glass under it, since it floats over the scene.
          ⚠️ The glass is EXACTLY the chip's box (`flex`, the chip's own `rounded-xs`) — as an inline
          span its line box stood 5px taller than the chip with a rounder corner, and that sliver of
          glass read as a stray line on the chip (user, 2026-10-04). */}
      {bandWindow && (
        <span className="absolute bottom-full right-0 mb-2 flex rounded-xs [background:var(--topbar-glass)] backdrop-blur-sm">
          <QualifierChip>{spanPhrase(bandWindow, null)}</QualifierChip>
        </span>
      )}
      {/* The no-pop swap (RollSwap): the PLATE persists, the cells roll — and the wrapper takes
          over the row's cell-targeting rules (flatten, dividers, stretch), which is why the
          section above no longer carries them: an element between a `[&>*]` and its subjects
          silently retargets it at the wrapper. */}
      <RollSwap
        swapKey={cells}
        render={(c) => <ViewCells cells={c} accent={accent} filter={filter} paused={hidden} />}
        className={cn(
          "flex-1 min-w-0 flex items-stretch justify-center gap-0",
          "[&>*]:rounded-none [&>*]:border-0 [&>*]:backdrop-blur-none [&>*]:[background:none]",
          "[&>*+*]:border-l [&>*+*]:border-border/60 [&>*+*]:rounded-none",
        )}
      />
        </>
      )}
      {/* NO filter-scope hairline (user, 2026-08-30 — removed): unlike the old bar cluster's
          bare numbers, the band's own charts already wear the identity accent under a filter,
          so the scope is stated by the vitals themselves. */}
    </section>
  );
}

/** The PHONE home of the vitals (user, 2026-09-03 — the dock's third section): the SAME cards,
 *  stacked full-width in the Vitals sheet. This replaces the filter strip's second row
 *  (2026-08-30's option 1), which rode the top bar's grow-downward slot and so appeared under
 *  WHICHEVER strip opened — including the pulse strip, where a row of view vitals had nothing to
 *  do with what was asked for ("it feels confusing as it's not related to the actual dropdown").
 *  The dock parallels the desktop band: vitals live on the bottom edge on every tier. Vertical
 *  because the sheet has height to spend and a stacked read beats a sideways thumb-scroll; the
 *  band's equal horizontal share is overridden — in a column every card takes the sheet's full
 *  width, which is what `[&>*]:flex-none [&>*]:basis-auto` on the wrapper below says. */
/** The band's shared window chip, or null where the cells state their own reach — ONE rule for the
 *  desktop band and the phone sheet (review, 2026-11-09: the sheet excluded Transaction blocks only,
 *  so Data blocks' minute-span cells sat under "last 24 hours"). */
function bandWindowOf(mode: Mode, cells: CellsKey) {
  return cells === "ledger:blocks" || cells === "ledger:data" ? null : VIEW_POLICIES[mode].bandWindow;
}

export function VitalsSheetBody() {
  const { mode, live, filter, accent } = useVitalsScope();
  const cells = useCellsKey(mode);
  const sheetWindow = bandWindowOf(mode, cells);
  const dead = useNoSignal() && VIEW_POLICIES[mode].bandContent === "vitals";
  // The band's own rule (see the desktop section): never-answered → one statement, no cells.
  if (dead) {
    return (
      <p className="m-0 flex items-center gap-2.5 py-2 text-body text-muted-foreground">
        <NoSignalDot />
        {NO_SIGNAL_COPY}
      </p>
    );
  }
  return (
    <div
      className={cn(
        "flex flex-col items-stretch min-w-0",
        // The bar tracks fill the column's middle — see MicroBars' `--bar-track-max` note.
        "[--bar-track-max:none]",
        !live && "saturate-[.45]",
      )}
    >
      {!live && <span className="self-center flex flex-none mb-2"><NoSignalDot /></span>}
      {/* The band's shared window, once, at the sheet's top right — the desktop chip's phone home. */}
      {sheetWindow && (
        <span className="self-end flex-none mb-2"><QualifierChip>{spanPhrase(sheetWindow, null)}</QualifierChip></span>
      )}
      {/* The no-pop swap — the cell-targeting `[&>*]` rules ride the wrapper for the same
          retargeting reason the band's do (see the desktop section above). */}
      <RollSwap
        swapKey={cells}
        render={(c) => <ViewCells cells={c} accent={accent} filter={filter} />}
        className={cn(
          "flex flex-col items-stretch gap-2 min-w-0",
          "[&>*]:w-full [&>*]:max-w-none [&>*]:flex-none [&>*]:basis-auto",
        )}
      />
    </div>
  );
}

