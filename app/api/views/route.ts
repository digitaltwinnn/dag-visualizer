// POST /api/views — one Digital Evidence record per view opened (2026-11-28,
// `docs/superpowers/specs/2026-11-28-ded-page-views-design.md`). The browser beacons `{ path, id }`
// (`components/viewBeacon.ts`, 100 a session); on PRODUCTION this answers 204 at once and submits the
// record after the response (`ded.ts`); everywhere else it answers 204 and writes nothing.
import { after } from "next/server";
import { PAGE_VIEW_PATHS } from "@/components/views";
import { parsePageView, recordOf } from "@/src/data/pageView";
import { dedConfig, submitView, viewsWritable } from "./ded";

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
  const view = parsePageView(body, PAGE_VIEW_PATHS);
  if (!view) return bad();
  const conf = dedConfig(process.env);
  if (!conf.ok) {
    console.warn("[views] DED not configured, missing:", conf.missing.join(", "));
    return noContent();
  }
  const record = recordOf(view, Date.now());
  after(async () => {
    console.log("[views]", await submitView(record, conf.cfg));
  });
  return noContent();
}
