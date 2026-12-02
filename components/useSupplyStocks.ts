"use client";

import { useEffect, useState } from "react";
import { initNetwork } from "@/src/data/network";
import type { SupplyStocks } from "@/src/data/supplyStocks";
import { useFeedRead } from "@/components/useFeedRead";

/** THE SUPPLY VIEW'S STOCKS, as a HUD surface reads them (2026-12-02): the network singleton's latest
 *  reading, then each one the `supply` event brings. The read holds the `api-supply` feed in its
 *  caller's name while `on` (`components/feedReadBoundary.test.ts`), so the pulse strip says who
 *  reads it. Null before the first reading lands, and while off. */
export function useSupplyStocks(who: string, on = true): SupplyStocks | null {
  useFeedRead(["api-supply"], who, on);
  const [stocks, setStocks] = useState<SupplyStocks | null>(null);
  useEffect(() => {
    if (!on) return;
    const net = initNetwork();
    if (!net) return;
    setStocks(net.supply());
    const onSupply = (s: SupplyStocks) => setStocks(s);
    net.on("supply", onSupply);
    return () => {
      net.off("supply", onSupply);
    };
  }, [on]);
  return on ? stocks : null;
}
