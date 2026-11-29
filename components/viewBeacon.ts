// ONE BEACON PER VIEW OPENED (2026-11-28, `docs/superpowers/specs/2026-11-28-ded-page-views-design.md`).
// `RouteSync` calls it on the first load, on every view it publishes and on every back/forward
// step; `/api/views` counts each (unique visitors and views per UTC day, production only; nothing
// elsewhere) and the `/api/views/send` cron sends one record every 2 hours. At most `SESSION_CAP` views a browser session, counted in sessionStorage — and when
// storage or the beacon is unavailable it sends NOTHING rather than sending uncapped.
import { nextCount } from "@/src/data/pageView";

const COUNT_KEY = "ded-views";

export function sendPageView(path: string): void {
  try {
    const count = nextCount(sessionStorage.getItem(COUNT_KEY));
    if (count === null) return;
    sessionStorage.setItem(COUNT_KEY, String(count));
    const body = JSON.stringify({ path, id: crypto.randomUUID() });
    navigator.sendBeacon("/api/views", new Blob([body], { type: "application/json" }));
  } catch {
    /* storage or beacon unavailable: send nothing */
  }
}
