"use client";

import { useMemo } from "react";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { tankPlacement } from "@/src/data/holderCards";
import type { HolderPartition } from "@/src/data/holderGroups";
import { foldTransfers, type TransferWindow } from "@/src/data/supplyTransfers";

/** THE LIVE WINDOW'S TRANSFERS (2026-12-03): `foldTransfers` over the SAME ticks and exact reads as
 *  the deck card (`useSupplyWindow` is the one derivation of the window), placed by the holders
 *  reading the caller already holds. "labels" when DAGScan's labels are unavailable (not classifiable, `tankPlacement`). Null while the holders have not landed: with no partition every
 *  transfer would look like Community → Community, so nothing is said (rule 10). */
export function useSupplyTransfers(who: string, holders: HolderPartition | null): TransferWindow | "labels" | null {
  const { ticks, exact } = useSupplyWindow(who);
  const placeOf = useMemo(() => (holders ? tankPlacement(holders) : null), [holders]);
  const w = useMemo(() => (placeOf ? foldTransfers(ticks, exact, placeOf) : null), [ticks, exact, placeOf]);
  return holders && !holders.labelsOk ? "labels" : w;
}
