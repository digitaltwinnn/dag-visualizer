import type { TrendBand, TrendLine } from "@/components/docs/TrendChart";
import type { SubmittersWindow } from "@/app/api/submitters/assemble";
import { SUBMITTERS, submitterLabel, type SubmitterKind } from "@/src/data/submitters";
import { cardNetwork } from "@/src/engine/domain/trendStack";
import { submitterHudCss } from "@/src/palette/submitterHue";

// THE DATA SUBMITTERS CARD'S PURE HALF (History, 2026-11-27): which card the slot draws for the
// network the deck stands on, the span it asks the read route for, and the chart it draws — the
// range's total batches with the organisations as bands that partition it (ruling R4). The pane
// (`TrendSubmittersPane.tsx`) renders these and nothing else decides them.

/** What the card is about: every network that names its submitters, one network's organisations or
 *  devices, or a network whose data names no one we can read. */
export type SubmittersCardState =
  | { mode: "all" }
  | { mode: "none"; net: string }
  | { mode: "organisations" | "devices"; net: string };

/** The card for `scope` (null = no single network). `carriesData` says whether a network names its
 *  submitters (the network has a `SUBMITTERS` row) — one that does but sent nothing in the range
 *  still draws its chart, at 0; one that does not reads `noSubmitterLine` and is never fetched for. */
export function submittersCardState(scope: string | null, carriesData: (id: string) => boolean): SubmittersCardState {
  if (scope == null) return { mode: "all" };
  if (!carriesData(scope)) return { mode: "none", net: scope };
  return { mode: SUBMITTERS[scope]?.kind === "device" ? "devices" : "organisations", net: scope };
}

/** THE SENTENCE FOR A NETWORK WITH NO `SUBMITTERS` ROW (ruling R21): true by construction — its
 *  data names no submitter this app reads — never a claim about what the chain carried in the range,
 *  which nothing here measures (rule 10). */
export function noSubmitterLine(network: string): string {
  return `${network}'s data names no submitter this app reads, so there is no one to show`;
}

/** A COUNT OF SUBMITTERS AS THE CARDS SAY IT: "5 organisations", "about 1,438 devices". An
 *  `estimate` (Dor's HyperLogLog counts, R19 — `SubmittersWindow.estimate`) says "about", so an
 *  estimate is never shown as exact (rule 10); one block's own ids are exact and pass false. */
export function countWords(n: number, kind: SubmitterKind, estimate: boolean): string {
  const noun = kind === "organisation" ? (n === 1 ? "organisation" : "organisations") : n === 1 ? "device" : "devices";
  return `${estimate ? "about " : ""}${n.toLocaleString()} ${noun}`;
}

/** THE NETWORK THE DECK STANDS ON (`trendStack.cardNetwork`, the rule the Range card's lead reads),
 *  with All and the DAG's own plane — the hypergraph, every network at once — as no single one. */
export function submittersScope(filter: string, focus: string | null, front: string | null): string | null {
  const net = cardNetwork(filter, focus, front);
  return net === "all" || net === "dag" ? null : net;
}

const H = 3_600_000;
/** The span on screen as the read route is asked it, both ends moved UP to whole hours (the store's
 *  finest tier): a trailing window ends at the clock, and an unsnapped end would be a new URL — a new
 *  fetch — on every render. Moving both ends the same way keeps the length, so the 30-day window
 *  stays inside the route's hourly tier (snapped outward it read daily); the hour holding the clock
 *  is in the range — the bucket still being written, which the route answers null — and the
 *  window's partial first hour is not. */
export function querySpan(span: { fromMs: number; toMs: number }): { fromMs: number; toMs: number } {
  return { fromMs: Math.ceil(span.fromMs / H) * H, toMs: Math.ceil(span.toMs / H) * H };
}

/** How many organisations take a band of their own; the rest are one "Other" band. */
export const BAND_MAX = 5;

export interface ShareRow {
  key: string;
  label: string;
  hue: string;
  updates: number;
  /** Of the range's batches credited to an organisation, 0..1. */
  share: number;
}

/** THE ORGANISATIONS' CHART (ruling R4). The first line is each bucket's total batches (Σ every
 *  organisation), null where the bucket is unmeasured; the bands PARTITION it, which is what
 *  `TrendChart`'s `stack` requires: the top `BAND_MAX` palette members by the range's totals, each in
 *  its own hue, and every other organisation summed into one "Other (n)" band in the neutral. The
 *  share rows are the same partition over the whole range, so the table and the legend agree. */
export function organisationChart(w: SubmittersWindow, totalHue: string): { lines: TrendLine[]; stack: TrendBand[]; shares: ShareRow[] } {
  const measured = (i: number) => w.distinct[i] != null;
  const pointsOf = new Map(w.series.map((s) => [s.id, s.points]));
  const sum = (ids: readonly string[]) =>
    w.buckets.map((_, i) => (measured(i) ? ids.reduce((n, id) => n + (pointsOf.get(id)?.[i] ?? 0), 0) : null));
  const all = w.series.map((s) => s.id);
  const total = sum(all);
  const inPalette = new Set(w.palette);
  const named = w.totals.filter((t) => inPalette.has(t.id)).slice(0, BAND_MAX);
  const namedIds = new Set(named.map((t) => t.id));
  const others = w.totals.filter((t) => !namedIds.has(t.id));
  const grand = w.totals.reduce((n, t) => n + t.updates, 0);

  const stack: TrendBand[] = named.map((t) => ({
    key: t.id,
    label: submitterLabel(t.id, w.names),
    hue: submitterHudCss(t.id, w.palette),
    points: w.buckets.map((_, i) => (measured(i) ? (pointsOf.get(t.id)?.[i] ?? 0) : null)),
  }));
  const shares: ShareRow[] = named.map((t, k) => ({ key: t.id, label: stack[k]!.label, hue: stack[k]!.hue!, updates: t.updates, share: grand > 0 ? t.updates / grand : 0 }));
  // ONE "OTHER" IS NAMED (user, 2026-11-29, option 2 of `submitters-card`): folding a single
  // organisation into "Other (1)" hides a name the band has room for.
  if (others.length === 1) {
    const t = others[0]!;
    const band = { key: t.id, label: submitterLabel(t.id, w.names), hue: submitterHudCss(t.id, w.palette), points: w.buckets.map((_, i) => (measured(i) ? (pointsOf.get(t.id)?.[i] ?? 0) : null)) };
    stack.push(band);
    shares.push({ key: t.id, label: band.label, hue: band.hue, updates: t.updates, share: grand > 0 ? t.updates / grand : 0 });
  } else if (others.length) {
    const label = `Other (${others.length})`;
    const hue = "var(--muted-foreground)";
    stack.push({ key: "other", label, hue, points: sum(others.map((t) => t.id)) });
    const updates = others.reduce((n, t) => n + t.updates, 0);
    shares.push({ key: "other", label, hue, updates, share: grand > 0 ? updates / grand : 0 });
  }
  return { lines: [{ label: "Batches", points: total, hue: totalHue }], stack, shares };
}

/** A COUNT OVER THE SPAN, SAID AS WHAT IT IS (user, 2026-11-29: the line under the chart, "not
 *  measured before …", went — "it does not matter for what it shows"). The chart draws an unmeasured
 *  stretch as empty; the count over a span not wholly measured is a floor, and says so in its own
 *  figure as the Metagraph card's does (`countLead`, R23): "at least 5 organisations", "about 57
 *  devices or more". */
export function spanCount(w: SubmittersWindow, n: number, kind: SubmitterKind): string {
  const lead = countLead(w, w.estimate);
  return `${lead.before}${countWords(n, kind, false)}${lead.after}`;
}

/** Does the span hold any measured bucket? None (the 1h pill's bucket still being written, a range
 *  wholly outside the sampler's span) is the plot's own "not measured yet" (rule 10). */
export function anyMeasured(w: SubmittersWindow): boolean {
  return w.measured != null && w.distinct.some((v) => v != null);
}

/** THE WORDS BEFORE A 24-HOUR COUNT (ruling R23, rule 10): a count over the last 24 hours counts only
 *  the hours measured, so when some are not — the newest hour before the run passes it, the first day
 *  after deploy, a hole — it is a floor and says so in the figure, "at least 6" (user, 2026-11-29: the
 *  line under the count was an implementation detail). An estimate reads "about", and an estimate
 *  that is a floor "about N or more". No floor word when
 *  every hour is measured, nor when none is (that state already reads as not measured). An hour is
 *  measured exactly where the window's `distinct` holds a value: the read side sets it from its one
 *  rule (`assemble.bucketMeasured` — inside the span, in no hole). */
export function countLead(w: Pick<SubmittersWindow, "distinct">, estimate: boolean): { before: string; after: string } {
  const n = w.distinct.length;
  const k = w.distinct.filter((v) => v != null).length;
  const floor = k > 0 && k < n;
  // AN ESTIMATE THAT IS ALSO A FLOOR is "about N or more" (user, 2026-11-29: "at least about 3,069"
  // read as two hedges stacked); each alone keeps its one word.
  if (floor && estimate) return { before: "about ", after: " or more" };
  return { before: floor ? "at least " : estimate ? "about " : "", after: "" };
}

/** THE CHART FITTED TO WHAT IS MEASURED (user, 2026-11-29, option 2 of `submitters-card`: a 30-day
 *  axis over two measured days drew a sliver at its right edge). The window cut to the buckets from
 *  its first measured one to its last, every per-bucket array cut alike; `from` is the first kept
 *  bucket when the span reached before it (the card says "Measured since" that day), else null. A
 *  window with nothing measured is returned whole (the plot's own "not measured yet"). */
export function measuredCrop(w: SubmittersWindow): { window: SubmittersWindow; from: number | null } {
  const first = w.distinct.findIndex((v) => v != null);
  if (first < 0) return { window: w, from: null };
  let last = w.distinct.length - 1;
  while (last > first && w.distinct[last] == null) last--;
  if (first === 0 && last === w.distinct.length - 1) return { window: w, from: null };
  const cut = <T,>(xs: readonly T[]) => xs.slice(first, last + 1);
  return {
    window: { ...w, buckets: cut(w.buckets), distinct: cut(w.distinct), series: w.series.map((x) => ({ ...x, points: cut(x.points) })) },
    from: first > 0 ? w.buckets[first]! : null,
  };
}

/** The span's batches: its organisations' sums (`totals`). Devices carry no sum: null. */
export function spanTotal(w: SubmittersWindow): number | null {
  return w.kind === "organisation" ? w.totals.reduce((n, t) => n + t.updates, 0) : null;
}

/** The busiest bucket's submitters (Dor's devices in its busiest hour or day), null with none measured. */
export function peakDistinct(w: SubmittersWindow): number | null {
  let best: number | null = null;
  for (const v of w.distinct) if (v != null && (best == null || v > best)) best = v;
  return best;
}
