import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

import { GET } from "./route";

const row = (delegator: string, n: number) => ({ nodeId: "n", nodeName: "x", delegator, amount: 5271.7, accruedRewards: 253.98853106, acceptedOrdinal: 7457170 + n, releaseEpoch: 2983716 + n });

function upstream(pages: { total: number; rows: unknown[] }[] | "down") {
  let i = 0;
  return vi.fn(async (_u: string, _init?: RequestInit) => (pages === "down" ? new Response("", { status: 503 }) : new Response(JSON.stringify(pages[Math.min(i++, pages.length - 1)]))));
}

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("/api/supply/unstakes", () => {
  it("maps DAGScan's queue to { queue }, cached 300 s, with no identifying headers", async () => {
    const f = upstream([{ total: 1, rows: [row("DAGa", 0)] }]);
    vi.stubGlobal("fetch", f);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=300");
    expect(await res.json()).toEqual({ queue: [{ source: "DAGa", principal: 5271.7, rewards: 253.98853106, endEpoch: 2983716, acceptedOrdinal: 7457170 }] });
    expect(String(f.mock.calls[0]![0])).toBe("https://api.dagscan.io/unstakes?limit=100");
    expect(f.mock.calls[0]![1]?.headers).toBeUndefined();
  });
  it("pages by offset until the total", async () => {
    const f = upstream([{ total: 2, rows: [row("DAGa", 0)] }, { total: 2, rows: [row("DAGb", 1)] }]);
    vi.stubGlobal("fetch", f);
    const body = await (await GET()).json();
    expect(body.queue.map((u: { source: string }) => u.source)).toEqual(["DAGa", "DAGb"]);
    expect(String(f.mock.calls[1]![0])).toContain("offset=1");
  });
  it("is a 502 no-store when the upstream fails, a row is malformed or the walk falls short", async () => {
    for (const p of ["down", [{ total: 1, rows: [{ delegator: "x" }] }], [{ total: 3, rows: [row("DAGa", 0)] }, { total: 3, rows: [] }]] as const) {
      vi.stubGlobal("fetch", upstream(p as never));
      const res = await GET();
      expect(res.status).toBe(502);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});
