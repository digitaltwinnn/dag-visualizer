"use client";

import type { SupplyReading } from "@/src/data/holderGroups";
import type { NetworkData } from "@/src/data/api";
import { useFeedRead } from "@/components/useFeedRead";
import { useNetworkValue } from "@/components/useNetworkValue";

const read = (net: NetworkData) => net.supply();

/** THE SUPPLY VIEW'S STOCKS AND HOLDER GROUPS, as a HUD surface reads them (2026-12-02): the network
 *  singleton's latest reading, then each one the `supply` event brings. The read holds the `api-supply` feed in its
 *  caller's name while `on` (`components/feedReadBoundary.test.ts`), so the pulse strip says who
 *  reads it. Null before the first reading lands, and while off. */
export function useSupplyStocks(who: string, on = true): SupplyReading | null {
  useFeedRead(["api-supply"], who, on);
  return useNetworkValue("supply", read, on);
}
