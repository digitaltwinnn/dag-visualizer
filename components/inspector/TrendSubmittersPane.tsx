"use client";

import { useMemo } from "react";
import { SUBMITTERS_ICON } from "@/components/icons";
import CardHead, { RailPane } from "@/components/CardHead";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import TrendChart from "@/components/docs/TrendChart";
import { CARD_TABLE, Lead, SubmitterTable } from "@/components/inspector/parts";
import { anyMeasured, countLead, measuredCrop, noSubmitterLine, peakDistinct, spanCount, spanTotal, organisationChart, querySpan, submittersCardState, submittersScope } from "@/components/inspector/trendSubmitters";
import Sparkline from "@/components/Sparkline";
import { bucketStamp } from "@/src/util/localTime";
import { SELECTED_ROW, selectionHue } from "@/components/selection";
import useSubmitters from "@/components/useSubmitters";
import { subjectPairing, useHoverRelease } from "@/components/useSubjectPairing";
import useTrendsSlice from "@/components/useTrendsSlice";
import { cn } from "@/lib/utils";
import { SUBMITTERS } from "@/src/data/submitters";
import { windowSpan } from "@/src/data/trendWindow";
import { displayNetwork } from "@/src/data/unlisted";
import { trendPlaneActions } from "@/src/engine/domain/pickActions";
import { applyClickActions } from "@/src/store/applyClickActions";
import { useStore } from "@/src/store/store";
import type { SubmittersWindow } from "@/app/api/submitters/assemble";

// THE DATA SUBMITTERS CARD (History, 2026-11-27) — who sent a network's data blocks over the span on
// screen: Digital Evidence's ORGANISATIONS (named, broken down) or Dor's DEVICES (counted, never named
// or broken down). It reads the RANGE card's span — the brushed range, else the window pill's — and
// the network the deck stands on (`cardNetwork`, the one rule the Range card's lead reads), so it sits
// under the Range in the lane: a reading of the same span, not a subject of its own.
//
// A CARD SLOT, NOT A LADDER RUNG (the Range's and the Moment's precedent): no camera pose, no ×, and
// it always stands in History. Which body it draws is pure (`trendSubmitters.ts`): under All, one row
// per network that names its submitters, each row bringing that network's plane forward through the
// one executor (rule 2, the Moment card's rows' own builder); a network with no submitters table says
// so in one sentence (`noSubmitterLine`, R21) and is never fetched for; DED draws the range's total batches with its
// organisations as bands (ruling R4), Dor its devices per bucket.
//
// ⚠️ RULE 10: a bucket outside the sampler's measured span is null (the route's own rule), so a range
// reaching before measuring began draws a gap and says "Not measured before <date>" under it.

const WHO = "Data submitters card";
/** A network's block under All: the table row's padding, no band (the blocks are divided). */
const BLOCK_ROW = "px-2.5 py-2";
const DAY_MS = 86_400_000;
const NETS = Object.keys(SUBMITTERS);
const carriesData = (id: string) => Object.hasOwn(SUBMITTERS, id);
/** WHEN MEASURING BEGAN, as precisely as it began (review): the day alone when it began at a UTC day's
 *  start, else the bucket's own stamp (an hour), so "since Nov 28" never claims a day measured whole. */
const sinceStamp = (ms: number, stepMs: number) => bucketStamp(ms, ms % DAY_MS === 0 ? DAY_MS : stepMs);
/** The unit word the chart's head carries, at the window's own tier. */
const perStep = (stepMs: number) => (stepMs >= DAY_MS ? " per day" : " per hour");

export default function TrendSubmittersPane({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const range = useStore((s) => s.trendRange);
  const filter = useStore((s) => s.filter);
  const focus = useStore((s) => s.trendFocus);
  const front = useStore((s) => s.trendFront);
  const windowId = useStore((s) => s.trendWindow);

  // THE SPAN ON SCREEN — the Range card's: the brushed range, else the pill's trailing span, else
  // (the All window has no fixed span) the measured axis, from the same slice the Range card reads.
  const trailing = windowSpan(windowId, range, Date.now());
  const slice = useTrendsSlice(trailing ? null : windowId, null, WHO);
  const axis = slice.buckets;
  const span = trailing ?? (axis.length ? { fromMs: axis[0]!, toMs: axis[axis.length - 1]! + slice.stepMs } : null);
  const q = span ? querySpan(span) : null;
  const spanKey = range ? `${range.fromMs}-${range.toMs}` : `window:${windowId}`;
  const pulseKey = useEdgePulse(spanKey);

  const state = submittersCardState(submittersScope(filter, focus, front), carriesData);
  const net = state.mode === "all" ? null : state.net;
  const shown = displayNetwork(net);
  const fetched = state.mode === "organisations" || state.mode === "devices";
  const { data, error } = useSubmitters(fetched && q ? { net: state.net, ...q } : null, WHO);

  return (
    <RailPane entry={collapsed}>
      <CardHead
        eyebrow="Data submitters"
        title={
          <span className="inline-flex items-center gap-2 min-w-0 max-w-full">
            <SUBMITTERS_ICON aria-hidden className="size-4 flex-none" style={{ color: shown?.hue ?? "var(--primary)" }} />
            {/* "Who sent data" (option 2 of `submitters-card`, user 2026-11-29): the network is the
                Metagraph card's and the deck's; this card says what it answers. */}
            <span className="truncate">Who sent data</span>
          </span>
        }
        titleKey={`${net ?? "all"}|${spanKey}`}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && (
        <div>
          {state.mode === "all" && <NetworkRows q={q} filter={filter} />}
          {state.mode === "none" && <Lead>{noSubmitterLine(shown?.name ?? state.net)}</Lead>}
          {fetched && <WindowBody org={state.mode === "organisations"} data={data} error={error} hue={shown?.hue ?? "var(--primary)"} />}
        </div>
      )}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

/** THE ANSWER FIRST (option 2 of `submitters-card`, user 2026-11-29): two figures, then the chart
 *  fitted to the buckets actually measured (`measuredCrop` — a 30-day axis over two measured days drew a
 *  sliver), "Measured since" its first day where the span reached before it, then every organisation. */
function WindowBody({ org, data, error, hue }: { org: boolean; data: SubmittersWindow | null; error: boolean; hue: string }) {
  const crop = useMemo(() => (data ? measuredCrop(data) : null), [data]);
  const w = crop?.window ?? null;
  const chart = useMemo(() => (w && w.kind === "organisation" ? organisationChart(w, hue) : null), [w, hue]);
  // Dor's counts are HyperLogLog estimates (R19): the line and its figure say "about".
  const deviceLines = useMemo(() => (w && w.kind === "device" ? [{ label: "Devices (about)", points: w.distinct, hue }] : null), [w, hue]);
  const note = data ? (anyMeasured(data) ? undefined : "not measured yet") : error ? "read failed" : "acquiring…";
  const step = data ? (data.stepMs >= DAY_MS ? "day" : "hour") : "hour";
  const peak = data ? peakDistinct(data) : null;
  const total = data ? spanTotal(data) : null;
  return (
    <>
      {data && data.rangeDistinct != null && (
        <FigureTiles
          tiles={
            org
              ? [
                  { figure: total != null ? total.toLocaleString() : "—", word: "batches" },
                  // "6 of 6": the organisations SEEN bound it, so no floor word (an unmeasured hour's
                  // organisations would not be among those seen either).
                  { figure: data.rangeDistinct.toLocaleString(), of: data.seenTotal.toLocaleString(), word: "organisations active" },
                ]
              : [
                  // A partly measured span is a floor, said in the figure (`countLead`, R23): "about N or more".
                  { figure: `${countLead(data, true).before}${data.rangeDistinct.toLocaleString()}${countLead(data, true).after}`, word: "devices checked in" },
                  { figure: peak != null ? `about ${peak.toLocaleString()}` : "—", word: `in the busiest ${step}` },
                ]
          }
        />
      )}
      <TrendChart
        name={org ? "Batches" : "Devices (about)"}
        unit={data ? perStep(data.stepMs) : undefined}
        // The figures above are the card's reading; the chart is the picture, named and nothing more.
        nameOnly
        lines={chart?.lines ?? deviceLines ?? []}
        stack={chart?.stack}
        // The table below is the bands' key (each row its band's hue and name).
        legend={false}
        buckets={w?.buckets ?? []}
        stepMs={data?.stepMs}
        note={note}
        syncId="trend-submitters"
        touchBrush={false}
        lineWidth={1.25}
        plotHeight={96}
        className="mt-2"
      />
      {data && crop?.from != null && <p className="m-0 mt-1 text-label text-muted-foreground">Measured since {sinceStamp(crop.from, data.stepMs)}</p>}
      {data && chart && chart.shares.length > 0 && (
        <div className="mt-2 mb-2">
          {/* EACH ORGANISATION'S BATCHES OVER THE RANGE — the chart's own partition, so a row is a
              band; the same table as the Metagraph card's (`SubmitterTable`), counts not shares. */}
          <SubmitterTable rows={chart.shares} figure="Batches" />
        </div>
      )}
      {/* Devices are counted, never named (R19): no table, and the card says so once. */}
      {data && !org && anyMeasured(data) && <p className="m-0 mt-2 text-label text-muted-foreground">Devices are counted, never named.</p>}
    </>
  );
}

/** Two figures side by side, each over its word — the card's answer before its chart. */
function FigureTiles({ tiles }: { tiles: { figure: string; of?: string; word: string }[] }) {
  return (
    <div className="mt-1 grid grid-cols-2 rounded-md border border-border">
      {tiles.map((t, i) => (
        <div key={t.word} className={cn("min-w-0 px-2.5 py-1.5", i > 0 && "border-l border-border")}>
          <div className="truncate text-title font-semibold tabular-nums text-foreground">
            {t.figure}
            {t.of && <span className="text-body font-normal text-muted-foreground"> of {t.of}</span>}
          </div>
          <div className="truncate text-label text-muted-foreground">{t.word}</div>
        </div>
      ))}
    </div>
  );
}

/** UNDER ALL, A BLOCK PER NETWORK (option All A of `submitters-option2`, user 2026-11-29): the
 *  networks cannot be summed — Digital Evidence counts batches, Dor check-ins — so each that names its
 *  submitters states its own: its headline count, its total in its own unit, a thin line over the
 *  measured buckets. A block brings that network's plane forward (the Moment card's rows' builder,
 *  through the one executor); under a filter the stack holds one plane, so the blocks are plain. */
function NetworkRows({ q, filter }: { q: { fromMs: number; toMs: number } | null; filter: string }) {
  const focus = useStore((s) => s.trendFocus);
  const hoverFilter = useStore((s) => s.hoverFilter);
  const setHover = useHoverRelease(hoverFilter, NETS, useStore((s) => s.setHoverFilter));
  return (
    <>
      {/* Divided, not banded (user, 2026-11-29: "banded does not look nice … because it has charts"):
          a block holds a chart, and a band behind every other chart reads as a fill of its own. */}
      <div className={cn(CARD_TABLE, "mt-1 divide-y divide-border")}>
        {NETS.map((id) => (
          <NetworkRow key={id} id={id} q={q} on={focus === id} interactive={filter === "all"} pair={subjectPairing(hoverFilter, id, setHover, displayNetwork(id)?.hue ?? "var(--primary)")} />
        ))}
      </div>
      <MeasuredSince q={q} />
    </>
  );
}

/** "Measured since <day>", once under the blocks: the earliest day any listed network's span starts
 *  measured, when the span reached before it (the same reads the blocks make — `useSubmitters` shares
 *  them). */
function MeasuredSince({ q }: { q: { fromMs: number; toMs: number } | null }) {
  const reads = NETS.map((id) => useSubmitters(q ? { net: id, ...q } : null, WHO).data); // eslint-disable-line react-hooks/rules-of-hooks -- NETS is a module constant
  const froms = reads.flatMap((d) => {
    const from = d ? measuredCrop(d).from : null;
    return from != null ? [{ from, step: d!.stepMs }] : [];
  });
  if (!froms.length) return null;
  const first = froms.reduce((a, b) => (b.from < a.from ? b : a));
  return <p className="m-0 mt-1 text-label text-muted-foreground">Measured since {sinceStamp(first.from, first.step)}</p>;
}

function NetworkRow({ id, q, on, interactive, pair }: { id: string; q: { fromMs: number; toMs: number } | null; on: boolean; interactive: boolean; pair: ReturnType<typeof subjectPairing> }) {
  const { data, error } = useSubmitters(q ? { net: id, ...q } : null, WHO);
  const net = displayNetwork(id);
  const hue = net?.hue ?? "var(--primary)";
  const crop = useMemo(() => (data ? measuredCrop(data) : null), [data]);
  const line = useMemo(() => {
    const w = crop?.window;
    if (!w || !anyMeasured(w)) return null;
    return w.kind === "organisation" ? organisationChart(w, hue).lines[0]!.points : w.distinct;
  }, [crop, hue]);
  const count = data?.rangeDistinct;
  const figure =
    count != null
      ? spanCount(data!, count, SUBMITTERS[id]!.kind)
      : data
        ? "not measured"
        : error
          ? "read failed"
          : "…";
  // Its total in its own unit: an organisation network's batches; Dor's busiest bucket (devices carry no sum).
  const total = data ? spanTotal(data) : null;
  const peak = data && total == null ? peakDistinct(data) : null;
  const unitLine = total != null ? `${total.toLocaleString()} batches` : peak != null ? `about ${peak.toLocaleString()} at peak` : null;
  // The name with its total in its own unit beside it, then the count on its own line: name and count
  // side by side truncated both ("Digital Evi…"). "Measured since" is said once, under the list.
  const body = (
    <span className="flex flex-col w-full">
      <span className="flex items-baseline justify-between gap-2 w-full">
        <span className="min-w-0 inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block w-1.5 h-1.5 rounded-full flex-none" style={{ background: hue }} />
          <span className="min-w-0 truncate font-semibold text-foreground">{net?.name ?? id}</span>
        </span>
        {count != null && unitLine && <span className="flex-none text-label text-muted-foreground tabular-nums">{unitLine}</span>}
      </span>
      <span className={cn("truncate tabular-nums", count != null ? "text-foreground" : "text-muted-foreground")}>{figure}</span>
      {line && (
        <span className="mt-1 block h-8 w-full">
          <Sparkline data={line} color={hue} stretch height={32} />
        </span>
      )}
    </span>
  );
  if (!interactive) return <div className={BLOCK_ROW}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={on}
      // The plane focus through the ONE executor (rule 2) — the Moment card's rows' own builder.
      onClick={() => applyClickActions(trendPlaneActions(id, useStore.getState().trendFocus))}
      className={cn(
        "nb-row block w-full cursor-pointer text-left bg-transparent border-x-0 border-t-0",
        BLOCK_ROW,
        "hover:bg-wash-hover focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--primary)] focus-visible:outline-offset-[-2px]",
        on && SELECTED_ROW,
        pair.paired && pair.className,
      )}
      style={{ ...(on ? selectionHue(hue) : undefined), ...pair.style }}
      onMouseEnter={pair.onMouseEnter}
      onMouseMove={pair.onMouseMove}
      onMouseLeave={pair.onMouseLeave}
      onFocus={pair.onFocus}
      onBlur={pair.onBlur}
    >
      {body}
    </button>
  );
}
