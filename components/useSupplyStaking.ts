"use client";

import { useMemo } from "react";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useUnstakes } from "@/components/useUnstakes";
import { windowEpochs, type WindowEpochs } from "@/src/data/supplyStaking";
import type { Unbonding } from "@/src/data/unbonding";

/** THE UNSTAKE QUEUE AND ITS CLOCK (2026-12-03; the window's staking lines left the Holders card,
 *  2026-12-07): DAGScan's unbonding queue, and the live window's epochs (`windowEpochs` over the SAME
 *  ticks and exact reads as every Supply card, `useSupplyWindow`) — the epoch now and its measured
 *  length, which time the queue's next payouts. */
export function useSupplyStaking(who: string): { epochs: WindowEpochs; queue: Unbonding[] | null } {
  const { ticks, exact } = useSupplyWindow(who);
  const queue = useUnstakes(who);
  const epochs = useMemo(() => windowEpochs(ticks, exact), [ticks, exact]);
  return { epochs, queue };
}
