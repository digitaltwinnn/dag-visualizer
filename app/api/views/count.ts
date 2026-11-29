// Counting one view: the visitor key and the single store write. The key is an HMAC of
// day|ip|user-agent under a server secret, so the ip never reaches the store and the key changes
// every UTC day (no cross-day tracking). Only the HyperLogLog registers of these keys are kept.
import { createHmac } from "node:crypto";
import { dayOf, DAY_KEY_TTL_S } from "./visitors";
import { pvKey, uvKey } from "./keys";
import type { ViewsStore } from "./store";

function ipOf(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || headers.get("x-real-ip")?.trim() || "unknown";
}

export function visitorKey(headers: Headers, day: string, secret: string): string {
  const ua = headers.get("user-agent") ?? "";
  return createHmac("sha256", secret).update(`${day}|${ipOf(headers)}|${ua}`).digest("hex");
}

export async function countView(store: ViewsStore, headers: Headers, nowMs: number, secret: string): Promise<void> {
  const day = dayOf(nowMs);
  await store.count(uvKey(day), pvKey(day), visitorKey(headers, day, secret), DAY_KEY_TTL_S);
}
