// POST /api/views: counts a view (2026-11-29, `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`).
// The browser beacons `{ path, id }` (`components/viewBeacon.ts`, 100 a session); on PRODUCTION this
// answers 204 at once and, after the response, bumps the visitor's view count in the day's hash (an
// HMAC key of day|ip, `count.ts`). The 2-hourly cron reads the hash and sends one record. Everywhere
// else it answers 204 and writes nothing. The HMAC secret is `CRON_SECRET`; without it nothing is counted.
//
// SAME-ORIGIN BEACONS ONLY: a beacon whose `Origin` is absent or not one of the app's own origins is
// answered 204 and counted nowhere. `sendBeacon` always sends `Origin` on a POST, so an absent one is
// not a browser's beacon. ⚠️ This only raises the bar for drive-by scripts: anything outside a
// browser (curl) can forge `Origin`. The other limits are the per-visitor key (one ip is one visitor
// a day) and the cron's cap (one visitor adds at most SESSION_CAP views a day), but a botnet with many
// ips can still inflate both figures; only a stronger witness of a real visit could stop that.
import { after } from "next/server";
import { PAGE_VIEW_PATHS } from "@/components/views";
import { parsePageView } from "@/src/data/pageView";
import { SITE_ORIGIN } from "@/src/data/site";
import { viewsWritable } from "./ded";
import { countView } from "./count";
import { viewsStore } from "./store";

/** A beacon is ~70 bytes; anything past this is not one. */
const MAX_BODY = 1024;

const noContent = () => new Response(null, { status: 204 });
const bad = () => new Response(null, { status: 400 });

/** The beacon came from a page of this app: its `Origin` is https:// plus the host it was sent to
 *  (`x-forwarded-host`'s first entry, else `host`) or the canonical `SITE_ORIGIN`. */
function sameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (!origin) return false;
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host")?.trim();
  return origin === SITE_ORIGIN || (!!host && origin === `https://${host}`);
}

export async function POST(req: Request): Promise<Response> {
  if (!viewsWritable(process.env)) return noContent();
  if (!sameOrigin(req.headers)) return noContent();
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
