"use client";

import { useMemo } from "react";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useUnstakes } from "@/components/useUnstakes";
import { tankPlacement } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import type { LiquidTank } from "@/src/data/supplyFacts";
import { epochClock, nextPayouts } from "@/src/data/supplyStaking";
import { ageWords } from "@/src/util/relativeAge";

/** The unbonding queue's next withdrawal to complete, and the tank its wallet's stake stands in. */
export type NextUnstake = { tank: LiquidTank; inMs: number | null; endEpoch: number };

/** THE NEXT UNSTAKE (2026-12-04): the queue's soonest pending withdrawal, timed on the epoch clock the
 *  window's own reads measure (`inMs` null while the epoch's length is not measured), placed by the
 *  holders reading the caller holds — Community's when the wallet is not a named one or the labels are
 *  unavailable. Null with no queue reading, an empty queue or no holders. Holds the `global`, `exact`
 *  and `api-unstakes` feeds in the caller's name while `on`. */
export function useNextUnstake(who: string, on: boolean, holders: HolderPartition | null): NextUnstake | null {
  const { ticks, exact } = useSupplyWindow(who, on);
  const queue = useUnstakes(who, on);
  return useMemo(() => {
    if (!queue || !holders) return null;
    const clock = epochClock(ticks, exact);
    const next = nextPayouts(queue, clock?.epoch ?? null, clock?.secondsPerEpoch ?? null, 1)[0];
    if (!next) return null;
    return { tank: tankPlacement(holders)?.(next.source)?.tank ?? "community", inMs: next.inMs, endEpoch: next.endEpoch };
  }, [queue, holders, ticks, exact]);
}

/** "in about 9 hours", or "at epoch N" while the epoch's length is not measured. */
export const nextUnstakeWords = (n: NextUnstake): string =>
  n.inMs != null ? `in about ${ageWords(n.inMs)}` : `at epoch ${n.endEpoch.toLocaleString()}`;
