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
// The data cache: the persisted stocks reading is kept across a module reset (a cold instance of the
// same deployment); every other cached read runs through.
const dataCache = vi.hoisted(() => new Map<string, unknown>());
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => {
    if (!keys[0]!.startsWith("supply-stocks-last")) return fn;
    return async () => {
      const k = keys.join("|");
      if (dataCache.has(k)) return dataCache.get(k);
      const v = await fn();
      dataCache.set(k, v);
      return v;
    };
  },
}));

// The stored stake set (`supply/stakeSample.ts`), as HGETALL would hand it back; null is no hash, a
// throw the store down.
const stakeHash = vi.hoisted(() => ({ value: null as Record<string, unknown> | null, down: false, reads: 0 }));
vi.mock("../../trends/store", () => ({
  readStore: () => ({
    hgetall: async () => {
      stakeHash.reads++;
      if (stakeHash.down) throw new Error("store down");
      return stakeHash.value;
    },
  }),
}));

let GET: () => Promise<Response>;
const stocksAnswers: Record<string, unknown> = {
  "/dag/total-supply": { total: 395600000000000000 },
  "/dag/circulated-supply": { circulated: 292470000000000000 },
  "/delegated-stakes/rewards-info": { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 },
};
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";

/** The whole upstream: the stocks, DAGScan (one exchange wallet), the explorer and the stake reads. */
type Over = { stocksDown?: boolean; ledgerStatus?: number; total?: number; dagscanDown?: boolean; balancesDown?: boolean; slowMs?: number };
function upstream(over: Over = {}) {
  return vi.fn(async (u: string) => {
    const url = new URL(u);
    if (over.slowMs && !stocksAnswers[url.pathname]) await new Promise((r) => setTimeout(r, over.slowMs));
    if (stocksAnswers[url.pathname]) {
      if (over.ledgerStatus && url.pathname.includes("rewards-info")) return new Response("Request blocked", { status: over.ledgerStatus });
      if (over.total != null && url.pathname.includes("total-supply")) return new Response(JSON.stringify({ total: over.total }));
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
  dataCache.clear();
  Object.assign(stakeHash, { value: null, down: false, reads: 0 });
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
    expect(body.stocks).toMatchObject({ ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9, locked: expect.closeTo(0.084e9, 0) });
    expect(Math.abs(body.stocks.ledgerAt - body.stocks.at)).toBeLessThan(1000); // read in one pass
    expect(body.limits).toEqual({ ledgerAt: body.stocks.ledgerAt, stakeAt: null, breakerOpenUntil: null });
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
  it("serves the epoch pace beside the stocks, and none before a read has landed", async () => {
    const base = upstream();
    const snap = (ordinal: number, epochProgress: number, timestamp: string) => new Response(JSON.stringify({ data: { ordinal, epochProgress, timestamp } }));
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const path = new URL(u).pathname;
      if (path === "/global-snapshots/latest") return snap(7_510_288, 1_083_000, "2026-12-07T19:00:00Z");
      if (path === "/global-snapshots/7260288") return snap(7_260_288, 1_041_333, "2026-11-07T19:00:00Z");
      return base(u);
    }));
    const body = await (await GET()).json();
    expect(body.pace).toEqual({
      from: { ordinal: 7_260_288, epoch: 1_041_333, ts: Date.parse("2026-11-07T19:00:00Z") },
      to: { ordinal: 7_510_288, epoch: 1_083_000, ts: Date.parse("2026-12-07T19:00:00Z") },
    });
    vi.resetModules();
    ({ GET } = await import("./route"));
    vi.stubGlobal("fetch", upstream());
    expect((await (await GET()).json()).pace).toBeNull();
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
  it("answers a failed stocks read with a 503", async () => {
    vi.stubGlobal("fetch", upstream({ stocksDown: true }));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(pending.length).toBe(1); // only the pass's own landing, scheduled before the stocks were read
  });
  it("never asks L0 for a wallet's stake: the partition takes it from the stored set, once that set has been round", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000_000);
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const ask = async () => {
      const res = GET();
      await vi.advanceTimersByTimeAsync(0);
      return (await res).json();
    };
    const stakeReads = () => f.mock.calls.map((c) => new URL(String(c[0])).pathname).filter((p) => /^\/delegated-stakes\/DAG/.test(p));
    // The first cycle still running: a partial set is never summed.
    stakeHash.value = { [KUCOIN]: { staked: 100, accrued: 5, unbonding: 1, at: 4_000_000 } };
    const cold = await ask();
    expect(cold.holders.stakeAt).toBeNull();
    expect(cold.holders.read.staked.exchanges).toBe(0);
    // Round: the stored reading is the tank's, dated by its own read.
    stakeHash.value = { ...stakeHash.value, _cycle: 4_500_000 };
    await vi.advanceTimersByTimeAsync(61_000); // past the memo's window
    const round = await ask();
    expect(round.holders.staked.exchanges).toBe(106);
    expect(round.holders.read.staked.exchanges).toBe(1);
    expect(round.limits.stakeAt).toBe(round.holders.stakeAt);
    expect(round.holders.stakeAtOf.exchanges).toBe(4_000_000);
    // The store down: the last set this instance read stands.
    stakeHash.down = true;
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await ask()).holders.staked.exchanges).toBe(106);
    for (const fn of pending.splice(0)) void fn();
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(stakeReads()).toEqual([]);
  });
  it("a refusal the sampler stored shuts this instance's ledger read too", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000_000);
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const ask = async () => {
      const res = GET();
      await vi.advanceTimersByTimeAsync(0);
      return (await res).json();
    };
    const ledgerReads = () => f.mock.calls.filter((c) => String(c[0]).includes("rewards-info")).length;
    await ask();
    expect(ledgerReads()).toBe(1);
    stakeHash.value = { _refused: 5_000_000 + 11 * 60_000 };
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    const body = await ask();
    expect(ledgerReads()).toBe(1); // due, and not asked
    expect(body.limits.breakerOpenUntil).toBe(5_000_000 + 11 * 60_000 + 60 * 60_000);
  });
  it("answers 200 with the HELD reading and its times when a later pass cannot complete", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const state: Over = {};
    vi.stubGlobal("fetch", upstream(state));
    const ask = async () => {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      return r;
    };
    const first = await (await ask()).json();
    await vi.advanceTimersByTimeAsync(11 * 60_000); // the ledger is due again
    state.ledgerStatus = 403;
    state.stocksDown = true; // and the open path fails too: the pass cannot complete
    const res = await ask();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.stocks).toEqual(first.stocks); // the last complete reading, its own times
    expect(body.stocks.at).toBe(first.stocks.at);
    expect(body.memoAgeMs).toBeGreaterThanOrEqual(11 * 60_000); // never presented as fresh
    expect(body.limits.ledgerAt).toBe(first.stocks.ledgerAt);
    expect(body.limits.breakerOpenUntil).toBeGreaterThan(Date.now());
  });
  it("a failed ledger read beside a good flow pass: the fresh total and circulated, the held ledger dated by its own read", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const state: Over = {};
    vi.stubGlobal("fetch", upstream(state));
    const ask = async () => {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      return (await r).json();
    };
    const first = await ask();
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    state.ledgerStatus = 500;
    state.total = 395700000000000000; // the mint moved the total
    const body = await ask();
    expect(body.stocks.at).toBeGreaterThan(first.stocks.at);
    expect(body.stocks.total).toBeCloseTo(3.957e9, 0);
    expect(body.stocks.ledgerAt).toBe(first.stocks.ledgerAt);
    expect(body.stocks.locked).toBe(first.stocks.locked); // held from the ledger's pass, never ledger − the new total
  });
  it("asks rewards-info at most once in 10 minutes however many polls come", async () => {
    vi.useFakeTimers();
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const ledgerReads = () => f.mock.calls.filter((c) => String(c[0]).includes("rewards-info")).length;
    for (let i = 0; i < 9; i++) {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      expect((await r).status).toBe(200);
      await vi.advanceTimersByTimeAsync(53_000); // a poll a minute, past every memo
    }
    expect(ledgerReads()).toBe(1);
    expect(f.mock.calls.filter((c) => String(c[0]).includes("total-supply")).length).toBe(9); // the open path keeps the window
    await vi.advanceTimersByTimeAsync(60_000);
    await GET();
    expect(ledgerReads()).toBe(2);
  });
  it("a 403 on the path opens the breaker: no request on it for 60 minutes, the view stays up", async () => {
    vi.useFakeTimers();
    const state: Over = {};
    const f = upstream(state);
    vi.stubGlobal("fetch", f);
    const ask = async () => {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      return r;
    };
    await ask();
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    state.ledgerStatus = 403;
    await ask(); // the ledger read is refused: the breaker opens
    const onPath = () => f.mock.calls.filter((c) => String(c[0]).includes("/delegated-stakes/")).length;
    const before = onPath();
    for (let i = 0; i < 50; i++) {
      await vi.advanceTimersByTimeAsync(60_000);
      for (const fn of pending.splice(0)) void fn();
      const res = await ask();
      expect(res.status).toBe(200);
      expect((await res.json()).limits.breakerOpenUntil).not.toBeNull();
    }
    expect(onPath()).toBe(before);
  });
  it("a cold start within 10 minutes of a persisted ledger read asks NO rewards-info, however many requests arrive at once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const f = upstream();
    vi.stubGlobal("fetch", f);
    const first = GET();
    await vi.advanceTimersByTimeAsync(7000);
    const warm = await (await first).json();
    const ledgerReads = () => f.mock.calls.filter((c) => String(c[0]).includes("rewards-info")).length;
    expect(ledgerReads()).toBe(1);
    // A cold instance (a restart, a new function instance): fresh modules, the same data cache.
    vi.resetModules();
    ({ GET } = await import("./route"));
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const both = Promise.all([GET(), GET()]);
    await vi.advanceTimersByTimeAsync(7000);
    const answers = await Promise.all((await both).map((r) => r.json()));
    expect(ledgerReads()).toBe(1); // the recalled ledger reading holds the read back
    for (const a of answers) {
      expect(a.stocks.ledgerAt).toBe(warm.stocks.ledgerAt);
      expect(a.stocks.at).toBeGreaterThan(warm.stocks.at); // the open path was read afresh
    }
  });
  it("a cold start serves the persisted reading while the ledger's path refuses", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const state: Over = {};
    vi.stubGlobal("fetch", upstream(state));
    const first = GET();
    await vi.advanceTimersByTimeAsync(7000);
    const warm = await (await first).json();
    vi.resetModules();
    ({ GET } = await import("./route"));
    await vi.advanceTimersByTimeAsync(40 * 60_000);
    state.ledgerStatus = 403;
    const res = GET();
    await vi.advanceTimersByTimeAsync(7000);
    const answer = await res;
    expect(answer.status).toBe(200);
    const body = await answer.json();
    expect(body.stocks.ledgerAt).toBe(warm.stocks.ledgerAt);
    expect(body.limits.breakerOpenUntil).not.toBeNull();
  });
  it("is a 503 only when this instance has never held a complete reading", async () => {
    vi.stubGlobal("fetch", upstream({ ledgerStatus: 403 }));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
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
