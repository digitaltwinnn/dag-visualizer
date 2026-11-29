// POST /api/views: counts a view (2026-11-29, `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`).
// The browser beacons `{ path, id }` (`components/viewBeacon.ts`, 100 a session); on PRODUCTION this
// answers 204 at once and, after the response, adds the visitor (an HMAC key, `count.ts`) to the
// day's HyperLogLog and bumps the day's view counter. The 2-hourly cron sends one record. Everywhere
// else it answers 204 and writes nothing. The HMAC secret is `CRON_SECRET`; without it nothing is counted.
import { after } from "next/server";
import { PAGE_VIEW_PATHS } from "@/components/views";
import { parsePageView } from "@/src/data/pageView";
import { viewsWritable } from "./ded";
import { countView } from "./count";
import { viewsStore } from "./store";

/** A beacon is ~70 bytes; anything past this is not one. */
const MAX_BODY = 1024;

const noContent = () => new Response(null, { status: 204 });
const bad = () => new Response(null, { status: 400 });

export async function POST(req: Request): Promise<Response> {
  if (!viewsWritable(process.env)) return noContent();
  const text = await req.text();
  if (text.length > MAX_BODY) return bad();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return bad();
  }
  if (!parsePageView(body, PAGE_VIEW_PATHS)) return bad();
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.warn("[views] CRON_SECRET missing, not counting");
    return noContent();
  }
  const headers = new Headers(req.headers);
  after(async () => {
    try {
      await countView(viewsStore(), headers, Date.now(), secret);
    } catch (e) {
      console.warn("[views] count failed:", e instanceof Error ? e.name : "error");
    }
  });
  return noContent();
}
