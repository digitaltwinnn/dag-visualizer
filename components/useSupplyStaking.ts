"use client";

import { useMemo } from "react";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useUnstakes } from "@/components/useUnstakes";
import { tankPlacement } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { foldStaking, windowEpochs, type StakingWindow, type WindowEpochs } from "@/src/data/supplyStaking";
import type { Unbonding } from "@/src/data/unbonding";

/** THE LIVE WINDOW'S STAKING (2026-12-03, Task 18): `foldStaking` over the SAME ticks and exact reads
 *  as every Supply card (`useSupplyWindow`, the one derivation of the window), placed by the holders
 *  reading the caller holds, with the unbonding queue for the withdrawals' amounts and the payouts.
 *  The window is "labels" when DAGScan's labels are unavailable and null before the holders land
 *  (the transfers' two states, `useSupplyTransfers`); the window's epochs need no placement. */
export function useSupplyStaking(who: string, holders: HolderPartition | null): {
  w: StakingWindow | "labels" | null;
  epochs: WindowEpochs;
  queue: Unbonding[] | null;
} {
  const { ticks, exact } = useSupplyWindow(who);
  const queue = useUnstakes(who);
  const placeOf = useMemo(() => (holders ? tankPlacement(holders) : null), [holders]);
  const w = useMemo(() => (placeOf ? foldStaking(ticks, exact, placeOf, queue) : null), [ticks, exact, placeOf, queue]);
  const epochs = useMemo(() => windowEpochs(ticks, exact), [ticks, exact]);
  return { w: holders && !holders.labelsOk ? "labels" : w, epochs, queue };
}
