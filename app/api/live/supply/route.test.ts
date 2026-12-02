import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheControl, cacheWindow } from "../windows";

// The route calls `connection()` to stay per-request; a test calls it outside any request scope.
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

let GET: () => Promise<Response>;
const answers: Record<string, unknown> = {
  "/dag/total-supply": { total: 395600000000000000 },
  "/dag/circulated-supply": { circulated: 292470000000000000 },
  "/delegated-stakes/rewards-info": { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 },
};

beforeEach(async () => {
  vi.resetModules(); // a fresh memo per test
  ({ GET } = await import("./route"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("/api/live/supply", () => {
  it("answers the stocks under the 60 s window's Cache-Control", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(answers[new URL(u).pathname]))));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(cacheControl(cacheWindow(60_000)));
    const body = await res.json();
    expect(body.stocks).toMatchObject({ ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9 });
    expect(body.memoAgeMs).toBe(0);
  });
  it("is a 503 with no-store when a read fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => (u.includes("circulated") ? new Response("", { status: 503 }) : new Response(JSON.stringify(answers[new URL(u).pathname])))));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
