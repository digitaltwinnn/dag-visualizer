"use client";

import { useMemo } from "react";
import { useFeedRead } from "@/components/useFeedRead";
import { useSnapshotFeed } from "@/components/useSnapshotFeed";
import { foldWindow, settledWindow, type SupplyWindowTotals } from "@/src/data/supplyWindow";
import type { SnapshotExact } from "@/src/data/types";
import { POLL } from "@/src/engine/config";
import { useStore } from "@/src/store/store";

/** THE SUPPLY VIEW'S WINDOW, as a HUD surface reads it (2026-12-02): the buffered global ticks whose
 *  reads have SETTLED (`settledWindow`: none while the window fills, then all at once — user,
 *  2026-12-04), the exact reads, and `foldWindow` over the two. `arriving` is every buffered tick,
 *  for the records table, which lists each read as it lands. The deck card and the vitals band
 *  read it through here so their figures can never disagree. Holds the `global` and `exact` feeds in
 *  the caller's name while `on` (`components/feedReadBoundary.test.ts`). */
export function useSupplyWindow(who: string, on = true): {
  ticks: { ordinal: number; ts: number }[];
  arriving: { ordinal: number; ts: number }[];
  exact: Readonly<Record<number, SnapshotExact>>;
  w: SupplyWindowTotals;
} {
  useFeedRead(["global", "exact"], who, on);
  const { snaps } = useSnapshotFeed(POLL.maxSnapshots);
  const exact = useStore((s) => s.snapshotExact);
  const missed = useStore((s) => s.exactMiss);
  const arriving = useMemo(() => snaps.map((g) => ({ ordinal: g.ordinal, ts: Date.parse(g.timestamp) })), [snaps]);
  const ticks = useMemo(() => settledWindow(arriving, exact, missed), [arriving, exact, missed]);
  const w = useMemo(() => foldWindow(ticks, exact), [ticks, exact]);
  return { ticks, arriving, exact, w };
}
