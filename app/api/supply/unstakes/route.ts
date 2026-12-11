import { NextResponse, connection } from "next/server";
import { getJson, memo } from "../../live/upstream";
import { readUnbonding } from "../unstakes";

// The unbonding queue (every pending delegated-stake withdrawal and its release epoch) from
// DAGScan, mapped to `{ queue: Unbonding[] }`. A third-party read, so no identifying headers
// (`getJson` sends none) and a five-minute edge window; a failed read is a 502 no-store, which the
// client reads as NO SIGNAL for the payout valve (`app/api/supply/unstakes.ts`). Each instance holds
// its walk under a memo (four minutes, a failure 30 s), so concurrent misses share one walk, and the
// walk itself is time-bounded inside `maxDuration` (`UNSTAKES_BUDGET_MS`).
export const runtime = "nodejs";
export const maxDuration = 30;

const QUEUE_MS = { ok: 240_000, fail: 30_000 };

export async function GET() {
  await connection();
  try {
    const { value: queue } = await memo("supply-unstakes", QUEUE_MS, () => readUnbonding(getJson));
    return NextResponse.json({ queue }, { headers: { "Cache-Control": "public, s-maxage=300" } });
  } catch (e) {
    console.error("supply/unstakes: read failed", e);
    return NextResponse.json({ error: "unbonding queue unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
