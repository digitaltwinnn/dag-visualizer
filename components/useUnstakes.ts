"use client";

import { useEffect, useState } from "react";
import { initNetwork } from "@/src/data/network";
import type { Unbonding } from "@/src/data/unbonding";
import { useFeedRead } from "@/components/useFeedRead";

/** THE UNBONDING QUEUE, as a HUD surface reads it (2026-12-03, the Supply view's staking cards):
 *  DAGScan's pending withdrawals from the network singleton, then each one the `unstakes` event
 *  brings. Holds `api-unstakes` in the caller's name while `on` (`components/feedReadBoundary.test.ts`).
 *  Null before a read lands, and while off: the card then says "Queue not read" (NO SIGNAL). */
export function useUnstakes(who: string, on = true): Unbonding[] | null {
  useFeedRead(["api-unstakes"], who, on);
  const [queue, setQueue] = useState<Unbonding[] | null>(null);
  useEffect(() => {
    if (!on) return;
    const net = initNetwork();
    if (!net) return;
    setQueue(net.unstakes());
    const onQueue = (q: Unbonding[]) => setQueue(q);
    net.on("unstakes", onQueue);
    return () => {
      net.off("unstakes", onQueue);
    };
  }, [on]);
  return on ? queue : null;
}
