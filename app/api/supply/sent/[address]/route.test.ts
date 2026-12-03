import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));

import { LOCKED_ADDRESSES, TEAM_WALLETS } from "@/src/data/supplyFacts";
import { GET } from "./route";

const PROTOCOL = TEAM_WALLETS[0]!.address;
const FOUNDATION = "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U";
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";
const RANDOM = "DAG6wVXHhnfXjKUJQZRY6bEF3M1FTpFxPWv86axT";
const tx = (hash: string, amount: number, timestamp: string, destination = KUCOIN) => ({ hash, ordinal: 1, amount, source: PROTOCOL, destination, fee: 0, timestamp });

/** The whole upstream: DAGScan's labels (a Foundation wallet and an exchange one) and the explorer. */
function upstream(over: { sentStatus?: number; labelsDown?: boolean; sent?: unknown } = {}) {
  return vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.host === "api.dagscan.io") {
      if (over.labelsDown) return new Response("", { status: 503 });
      const q = url.searchParams.get("q");
      const holders = q === "team foundation" ? [{ address: FOUNDATION, label: "Team Foundation", frozen: false }]
        : q === "exchange" ? [{ address: KUCOIN, label: "Kucoin Exchange", frozen: false }] : [];
      return new Response(JSON.stringify({ matchCount: holders.length, holders }));
    }
    if (url.pathname.endsWith("/transactions/sent")) {
      if (over.sentStatus) return new Response("", { status: over.sentStatus });
      return new Response(JSON.stringify(over.sent ?? { data: [tx("h1", 85000000000000, "2026-10-07T19:46:10.466Z")], meta: { next: "abc_-" } }));
    }
    return new Response("", { status: 404 });
  });
}
const get = (address: string, qs = "") => GET(new Request(`http://x/api/supply/sent/${address}${qs}`), { params: Promise.resolve({ address }) });

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("/api/supply/sent/[address]", () => {
  it("serves a protocol team wallet's page in $DAG and ms, cached 60 s, with the cursor", async () => {
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const res = await get(PROTOCOL);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, s-maxage=60");
    expect(await res.json()).toEqual({ rows: [{ hash: "h1", at: Date.parse("2026-10-07T19:46:10.466Z"), amount: 850_000, to: KUCOIN }], next: "abc_-" });
    expect(f.mock.calls.map((c) => c[0])).toEqual([`https://be-mainnet.constellationnetwork.io/addresses/${PROTOCOL}/transactions/sent?limit=50`]);
  });
  it("passes the cursor through, and answers null when there is no older page", async () => {
    const f = upstream({ sent: { data: [] } });
    vi.stubGlobal("fetch", f);
    const res = await get(PROTOCOL, "?next=abc_-");
    expect(await res.json()).toEqual({ rows: [], next: null });
    expect(String(f.mock.calls[0]![0])).toBe(`https://be-mainnet.constellationnetwork.io/addresses/${PROTOCOL}/transactions/sent?limit=50&next=abc_-`);
  });
  it("serves a Team Foundation wallet, as DAGScan's labels place it", async () => {
    vi.stubGlobal("fetch", upstream());
    expect((await get(FOUNDATION)).status).toBe(200);
  });
  it("is not an open proxy: a random address, an exchange wallet and a locked one are 404 and read no transfers", async () => {
    const f = upstream();
    vi.stubGlobal("fetch", f);
    for (const a of [RANDOM, KUCOIN, LOCKED_ADDRESSES[1]!, "../etc/passwd", "DAG"]) expect((await get(a)).status).toBe(404);
    expect(f.mock.calls.some((c) => String(c[0]).includes("/transactions/sent"))).toBe(false);
  });
  it("serves only the protocol's list when the labels are unavailable", async () => {
    vi.stubGlobal("fetch", upstream({ labelsDown: true }));
    expect((await get(FOUNDATION)).status).toBe(404);
    expect((await get(PROTOCOL)).status).toBe(200);
  });
  it("is a 502 with no-store when the explorer fails or answers nonsense", async () => {
    vi.stubGlobal("fetch", upstream({ sentStatus: 503 }));
    const down = await get(PROTOCOL);
    expect(down.status).toBe(502);
    expect(down.headers.get("Cache-Control")).toBe("no-store");
    vi.stubGlobal("fetch", upstream({ sent: { data: [{ hash: "h", amount: "x", destination: KUCOIN, timestamp: "?" }] } }));
    expect((await get(PROTOCOL)).status).toBe(502);
  });
  it("refuses a malformed cursor", async () => {
    vi.stubGlobal("fetch", upstream());
    expect((await get(PROTOCOL, "?next=a%20b%26c")).status).toBe(400);
    // The address is checked first: a malformed cursor on a non-team address is a 404.
    expect((await get(RANDOM, "?next=a%20b%26c")).status).toBe(404);
  });
});
