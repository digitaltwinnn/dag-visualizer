import { NextResponse, connection } from "next/server";
import { readStocks } from "../../supply/stocks";
import { getJson, memo } from "../upstream";
import { cacheControl, cacheWindow } from "../windows";

// The supply stocks (total, circulated, ledger, delegated), read from the global L0, memoised and
// edge-cached for the client's 60 s poll. Any one failed read is a 503, never cached.
export const runtime = "nodejs";
export const maxDuration = 30;

const WINDOW = cacheWindow(60_000);

export async function GET() {
  // Per request, never prerendered: the CDN caches the answer by its own Cache-Control.
  await connection();
  try {
    const { value, ageMs } = await memo(`supply`, WINDOW.memoMs, () => readStocks(getJson));
    return NextResponse.json({ stocks: value, memoAgeMs: ageMs }, { headers: { "Cache-Control": cacheControl(WINDOW) } });
  } catch (e) {
    console.error("live/supply: read failed", e);
    return NextResponse.json({ error: "live feed unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
