"use client";

import { useMemo } from "react";
import { useFeedRead } from "@/components/useFeedRead";
import { useSnapshotFeed } from "@/components/useSnapshotFeed";
import { PLANT_FEE_NETS } from "@/src/data/ladderLevels";
import { feesByLine } from "@/src/data/supplyEvents";
import { epochSpan, foldSpan, foldWindow, settledWindow, spanRates, type SupplyWindowTotals } from "@/src/data/supplyWindow";
import type { SnapshotExact } from "@/src/data/types";
import { POLL } from "@/src/engine/config";
import type { PipeId } from "@/src/engine/domain/plantLayout";
import { useStore } from "@/src/store/store";

/** THE SUPPLY VIEW'S WINDOW, as a HUD surface reads it (2026-12-02): the buffered global ticks whose
 *  reads have SETTLED (`settledWindow`: none while the window fills, then all at once — user,
 *  2026-12-04), CUT TO WHOLE EPOCHS (`epochSpan`, user 2026-12-07: the mint lands once an epoch and the
 *  fees in nearly every global, so the two are compared over the same whole epochs), the exact reads,
 *  and the span's totals and rates. `ticks` are the span's own globals; `arriving` is every buffered
 *  tick, for the records table, which lists each read as it lands; `feeLines` the span's fees by fee
 *  line (`feesByLine`, the plant's split). Every Supply surface reads it through here so their figures
 *  and their "since" can never disagree. Until two mints have landed there is no
 *  whole epoch: `ticks` is empty and `w` reads nothing (the surfaces say "reading"). Holds the `global`
 *  and `exact` feeds in the caller's name while `on` (`components/feedReadBoundary.test.ts`). */
const NO_LINES: ReadonlyMap<PipeId, number> = new Map();

export function useSupplyWindow(who: string, on = true): {
  ticks: { ordinal: number; ts: number }[];
  arriving: { ordinal: number; ts: number }[];
  exact: Readonly<Record<number, SnapshotExact>>;
  w: SupplyWindowTotals;
  /** The span's whole epochs, null before the second mint. */
  epochs: number | null;
  /** Minted and burned per hour over the span, null before it stands. */
  rates: { minted: number; burned: number } | null;
  /** The span's fees by fee line, in $DAG; a line that paid nothing is absent. */
  feeLines: ReadonlyMap<PipeId, number>;
} {
  useFeedRead(["global", "exact"], who, on);
  const { snaps } = useSnapshotFeed(POLL.maxSnapshots);
  const exact = useStore((s) => s.snapshotExact);
  const missed = useStore((s) => s.exactMiss);
  const arriving = useMemo(() => snaps.map((g) => ({ ordinal: g.ordinal, ts: Date.parse(g.timestamp) })), [snaps]);
  const settled = useMemo(() => settledWindow(arriving, exact, missed), [arriving, exact, missed]);
  return useMemo(() => {
    const span = epochSpan(settled, exact);
    if (!span) return { ticks: [], arriving, exact, w: foldWindow([], exact), epochs: null, rates: null, feeLines: NO_LINES };
    const w = foldSpan(span, exact);
    const feeLines = feesByLine(span.ticks, exact, { feeNets: PLANT_FEE_NETS });
    return { ticks: span.ticks, arriving, exact, w, epochs: span.epochs, rates: spanRates(span, w), feeLines };
  }, [settled, exact, arriving]);
}
