"use client";

import { useEffect, useState } from "react";
import { initNetwork } from "@/src/data/network";
import type { NetworkData, NetworkEvents } from "@/src/data/api";

/** ONE NETWORK VALUE as a HUD surface reads it: the singleton's latest (`get`), then each one the
 *  `event` brings, while `on`. Null before the first lands, and while off. It holds no feed: its
 *  callers do (`useSupplyStocks`, `useUnstakes` — `components/feedReadBoundary.test.ts` asks the
 *  file that names the read to hold it), so `get` is passed in and this file names no read. */
export function useNetworkValue<K extends keyof NetworkEvents>(
  event: K,
  get: (net: NetworkData) => NetworkEvents[K] | null,
  on: boolean,
): NetworkEvents[K] | null {
  const [value, setValue] = useState<NetworkEvents[K] | null>(null);
  useEffect(() => {
    if (!on) return;
    const net = initNetwork();
    if (!net) return;
    setValue(get(net));
    const onValue = (v: NetworkEvents[K]) => setValue(v);
    net.on(event, onValue);
    return () => {
      net.off(event, onValue);
    };
    // `get` is a fixed read per caller (a module-level function), so the effect keys on the event alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, on]);
  return on ? value : null;
}
