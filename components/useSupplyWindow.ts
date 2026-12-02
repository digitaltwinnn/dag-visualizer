"use client";

import { useMemo } from "react";
import { useFeedRead } from "@/components/useFeedRead";
import { useSnapshotFeed } from "@/components/useSnapshotFeed";
import { foldWindow, type SupplyWindowTotals } from "@/src/data/supplyWindow";
import type { SnapshotExact } from "@/src/data/types";
import { POLL } from "@/src/engine/config";
import { useStore } from "@/src/store/store";

/** THE SUPPLY VIEW'S WINDOW, as a HUD surface reads it (2026-12-02): the buffered global ticks, the
 *  exact reads that have landed, and `foldWindow` over the two. The deck card and the vitals band
 *  read it through here so their figures can never disagree. Holds the `global` and `exact` feeds in
 *  the caller's name (`components/feedReadBoundary.test.ts`). */
export function useSupplyWindow(who: string): {
  ticks: { ordinal: number; ts: number }[];
  exact: Readonly<Record<number, SnapshotExact>>;
  w: SupplyWindowTotals;
} {
  useFeedRead(["global", "exact"], who);
  const { snaps } = useSnapshotFeed(POLL.maxSnapshots);
  const exact = useStore((s) => s.snapshotExact);
  const ticks = useMemo(() => snaps.map((g) => ({ ordinal: g.ordinal, ts: Date.parse(g.timestamp) })), [snaps]);
  const w = useMemo(() => foldWindow(ticks, exact), [ticks, exact]);
  return { ticks, exact, w };
}
