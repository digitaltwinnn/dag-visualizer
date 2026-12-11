"use client";

import type { Unbonding } from "@/src/data/unbonding";
import type { NetworkData } from "@/src/data/api";
import { useFeedRead } from "@/components/useFeedRead";
import { useNetworkValue } from "@/components/useNetworkValue";

const read = (net: NetworkData) => net.unstakes();

/** THE UNBONDING QUEUE, as a HUD surface reads it (2026-12-03, the Supply view's staking cards):
 *  DAGScan's pending withdrawals from the network singleton, then each one the `unstakes` event
 *  brings. Holds `api-unstakes` in the caller's name while `on` (`components/feedReadBoundary.test.ts`).
 *  Null before a read lands, and while off: the card then says "Queue not read" (NO SIGNAL). */
export function useUnstakes(who: string, on = true): Unbonding[] | null {
  useFeedRead(["api-unstakes"], who, on);
  return useNetworkValue("unstakes", read, on);
}
