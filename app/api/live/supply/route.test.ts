import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheControl, cacheWindow } from "../windows";

// The route calls `connection()` to stay per-request and `after()` to let a slow holder pass land;
// a test calls both outside any request scope.
const pending: (() => unknown)[] = [];
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  connection: async () => {},
  after: (fn: () => unknown) => { pending.push(fn); },
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));

let GET: () => Promise<Response>;
const stocksAnswers: Record<string, unknown> = {
  "/dag/total-supply": { total: 395600000000000000 },
  "/dag/circulated-supply": { circulated: 292470000000000000 },
  "/delegated-stakes/rewards-info": { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 },
};
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";

/** The whole upstream: the stocks, DAGScan (one exchange wallet), the explorer and the stake reads. */
function upstream(over: { stocksDown?: boolean; dagscanDown?: boolean; balancesDown?: boolean; slowMs?: number } = {}) {
  return vi.fn(async (u: string) => {
    const url = new URL(u);
    if (over.slowMs && !stocksAnswers[url.pathname]) await new Promise((r) => setTimeout(r, over.slowMs));
    if (stocksAnswers[url.pathname]) {
      return over.stocksDown && url.pathname.includes("circulated") ? new Response("", { status: 503 }) : new Response(JSON.stringify(stocksAnswers[url.pathname]));
    }
    if (url.host === "api.dagscan.io") {
      if (over.dagscanDown) return new Response("", { status: 503 });
      const q = url.searchParams.get("q");
      return new Response(JSON.stringify(q === "exchange" ? { matchCount: 1, holders: [{ address: KUCOIN, label: "Kucoin Exchange", frozen: false }] } : { matchCount: 0, holders: [] }));
    }
    if (url.pathname.startsWith("/currency/")) return new Response("", { status: 404 });
    if (url.pathname.endsWith("/balance")) {
      if (over.balancesDown) return new Response("", { status: 503 });
      return new Response(JSON.stringify({ data: { balance: url.pathname.includes(KUCOIN) ? "50000000000000000" : 100000000000000 } }));
    }
    if (url.pathname.startsWith("/delegated-stakes/")) return new Response(JSON.stringify({ activeDelegatedStakes: [], pendingWithdrawals: [] }));
    return new Response("", { status: 404 });
  });
}

beforeEach(async () => {
  vi.resetModules(); // a fresh memo per test
  pending.length = 0;
  ({ GET } = await import("./route"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("/api/live/supply", () => {
  it("answers the stocks and the holder groups under the 60 s window's Cache-Control", async () => {
    vi.stubGlobal("fetch", upstream());
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(cacheControl(cacheWindow(60_000)));
    const body = await res.json();
    expect(body.stocks).toMatchObject({ ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9 });
    expect(body.memoAgeMs).toBe(0);
    expect(body.holders.labelsOk).toBe(true);
    expect(body.holders.liquid.exchanges).toBe(500e6);
    expect(body.holders.liquid.treasury).toBe(7e6); // the team list's seven treasury-tank wallets, 1M each
    const liquid = Object.values(body.holders.liquid as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(liquid).toBeCloseTo(2.9247e9, 0);
    expect(body.holders.locked).toEqual({ noKey: 1e6, frozen: 6e6 });
  });
  it("folds the labelled groups into Community when DAGScan is down, and says so", async () => {
    vi.stubGlobal("fetch", upstream({ dagscanDown: true }));
    const body = await (await GET()).json();
    expect(body.holders.labelsOk).toBe(false);
    expect(body.holders.liquid.exchanges).toBe(0);
    expect(body.holders.liquid.treasury).toBe(7e6);
  });
  it("serves the stocks with holders null when no wallet could be read", async () => {
    vi.stubGlobal("fetch", upstream({ balancesDown: true }));
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.stocks.ledger).toBe(4.04e9);
    expect(body.holders).toBeNull();
  });
  it("answers holders null only when no pass has ever landed here, and lets the slow pass land", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", upstream({ slowMs: 10_000 }));
    const res = GET();
    await vi.advanceTimersByTimeAsync(7000);
    const body = await (await res).json();
    expect(body.stocks.ledger).toBe(4.04e9);
    expect(body.holders).toBeNull();
    expect(pending.length).toBe(1); // the pass keeps running and lands after the answer
  });
  it("serves the last pass that landed, dated, while a new one runs late or after one fails — a level moves only when a reading lands", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const state: { slowMs?: number; balancesDown?: boolean } = {};
    vi.stubGlobal("fetch", upstream(state));
    const ask = async () => {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      return (await r).json();
    };
    const first = await ask();
    expect(first.holders.liquid.exchanges).toBe(500e6);
    const landedAt = first.holders.holdersAt as number;
    expect(landedAt).toBeGreaterThanOrEqual(1_000_000);

    await vi.advanceTimersByTimeAsync(60_000); // past both memos
    state.slowMs = 10_000; // the new pass outlasts the budget
    const late = await ask();
    expect(late.holders.liquid.exchanges).toBe(500e6); // the named tanks keep their read
    expect(late.holders.holdersAt).toBe(landedAt); // dated by it
    expect(late.holders.liquid.community).toBeCloseTo(first.holders.liquid.community, 0); // no restage: Community keeps its level

    // The late pass lands after its answer: the next answer stands on it (a newer reading).
    await vi.advanceTimersByTimeAsync(50_000);
    const after = await ask();
    expect(after.holders.holdersAt).toBeGreaterThan(landedAt);

    await vi.advanceTimersByTimeAsync(120_000); // past the late pass's memo
    state.slowMs = 0;
    state.balancesDown = true; // the new pass fails outright
    const failed = await ask();
    expect(failed.holders.liquid.exchanges).toBe(500e6);
    expect(failed.holders.holdersAt).toBe(after.holders.holdersAt);
  });
  it("answers a failed stocks read with a 503 and schedules no stake refresh", async () => {
    vi.stubGlobal("fetch", upstream({ stocksDown: true }));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(pending.length).toBe(1); // only the pass's own landing, scheduled before the stocks were read
  });
  it("never reads a wallet's stake in the request's path; it asks for a refresh after the answer", async () => {
    vi.useFakeTimers(); // the refresh's spacing never runs out here, so nothing leaves the test
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const res = GET();
    await vi.advanceTimersByTimeAsync(0);
    const body = await (await res).json();
    const stakeReads = () => f.mock.calls.map((c) => new URL(String(c[0])).pathname).filter((p) => /^\/delegated-stakes\/DAG/.test(p));
    expect(stakeReads()).toEqual([]);
    expect(body.holders.stakeAt).toBeNull(); // a cold book: no stake read yet
    expect(body.holders.staked.team).toBe(0);
    expect(body.holders.read.staked.team).toBe(0);
    for (const fn of pending) void fn();
    await vi.advanceTimersByTimeAsync(0);
    expect(stakeReads().length).toBe(1); // one wallet, then the gap
  });
  it("reads the stocks once per window however many tabs ask at once", async () => {
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const bodies = await Promise.all([GET(), GET(), GET()].map(async (r) => (await r).json()));
    for (const b of bodies) expect(b.stocks.ledger).toBe(4.04e9);
    for (const p of Object.keys(stocksAnswers)) expect(f.mock.calls.filter((c) => new URL(String(c[0])).pathname === p).length).toBe(1);
  });
  it("is a 503 with no-store when a stocks read fails", async () => {
    vi.stubGlobal("fetch", upstream({ stocksDown: true }));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
