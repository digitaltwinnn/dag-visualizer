// Counting one view: the visitor key and the single store write. The key is an HMAC of day|ip under
// a server secret, so the ip never reaches the store and the key changes every UTC day (no cross-day
// tracking). The user-agent is NOT in it: a script rotates its user-agent for free, and keying on it
// let one machine count as many visitors. Visitors behind one shared address (a NAT) count as one —
// an undercount, never an inflation, which is the direction chosen (2026-11-29). The store keeps
// only the first 16 hex characters of the key, as a field of the day's hash, with its view count.
import { createHmac } from "node:crypto";
import { dayOf, DAY_KEY_TTL_S } from "./visitors";
import { vvKey } from "./keys";
import type { ViewsStore } from "./store";

/** The hash field: this many leading hex characters of the visitor key. */
const FIELD_LEN = 16;

function ipOf(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || headers.get("x-real-ip")?.trim() || "unknown";
}

export function visitorKey(headers: Headers, day: string, secret: string): string {
  return createHmac("sha256", secret).update(`${day}|${ipOf(headers)}`).digest("hex");
}

export async function countView(store: ViewsStore, headers: Headers, nowMs: number, secret: string): Promise<void> {
  const day = dayOf(nowMs);
  await store.countVisitor(vvKey(day), visitorKey(headers, day, secret).slice(0, FIELD_LEN), DAY_KEY_TTL_S);
}
