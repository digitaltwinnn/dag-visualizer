import { NextResponse } from "next/server";
import { getJson } from "../../../live/upstream";
import { isCursorShape, isTeamAddress, readSent } from "../../sent";

// A team wallet's sent transfers, one page at a time (`?next=<cursor>` from the previous answer).
// Not an open proxy: an address that is not a team wallet is a 404 and reads nothing upstream but
// DAGScan's cached labels (`../../sent.ts`). Block explorer only — never L0's rate-limited paths.
export const runtime = "nodejs";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request, ctx: { params: Promise<{ address: string }> }) {
  const { address } = await ctx.params;
  const next = new URL(req.url).searchParams.get("next");
  if (!(await isTeamAddress(address, getJson))) return NextResponse.json({ error: "unknown wallet" }, { status: 404 });
  if (next != null && !isCursorShape(next)) return NextResponse.json({ error: "bad cursor" }, { status: 400, headers: NO_STORE });
  try {
    const page = await readSent(address, next, getJson);
    return NextResponse.json(page, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (e) {
    console.error("supply/sent: read failed", e);
    return NextResponse.json({ error: "transfers unavailable" }, { status: 502, headers: NO_STORE });
  }
}
