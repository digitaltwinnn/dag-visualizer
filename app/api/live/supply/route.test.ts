import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheControl, cacheWindow } from "../windows";
import { LEDGER_MAX_AGE_MS } from "../../supply/stakeStore";

// The route calls `connection()` to stay per-request and `after()` to let a slow holder pass land;
// a test calls both outside any request scope.
const pending: (() => unknown)[] = [];
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  connection: async () => {},
  after: (fn: () => unknown) => { pending.push(fn); },
}));
// The data cache runs every cached read through (the labels, the metagraph records).
vi.mock("next/cache", () => ({ unstable_cache: (fn: () => Promise<unknown>) => fn }));

// The stored readings (`supply/stakeSample.ts` writes them, `supply/stakeStore.ts` parses them), as HGETALL would hand them back, by key: the wallets'
// stake set and the ledger reading. null is no hash, a throw the store down.
const stakeHash = vi.hoisted(() => ({ value: null as Record<string, unknown> | null, down: false, reads: 0 }));
const ledgerHash = vi.hoisted(() => ({ value: null as Record<string, unknown> | null, down: false }));
vi.mock("../../trends/store", () => ({
  readStore: () => ({
    hgetall: async (key: string) => {
      if (key.endsWith(":ledger")) {
        if (ledgerHash.down) throw new Error("store down");
        return ledgerHash.value;
      }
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
};
/** The ledger reading the sampler stored: read a minute before the test's clock starts. */
const LEDGER = { ledger: 4.04e9, delegated: 1.0e9, excess: 0.084e9, at: 900_000, ordinal: 7_533_000 };
/** The epoch the block explorer gives that global (`ledgerEpochOf`). */
const LEDGER_EPOCH = 2_990_100;
const KUCOIN = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";

/** The whole upstream: the stocks, DAGScan (one exchange wallet), the explorer and the stake reads. */
type Over = { stocksDown?: boolean; total?: number; dagscanDown?: boolean; balancesDown?: boolean; slowMs?: number; stakingBad?: boolean; epochDown?: boolean };
/** DAGScan's staking reading (`supply/staking.ts`): the rewards inside Staked. */
const STAKING = { asOfOrdinal: 7533388, totalLocked: 915716093.33, accruedRewards: 106806350.66, capturedAt: "2026-12-10T08:00:46.757Z" };
function upstream(over: Over = {}) {
  return vi.fn(async (u: string) => {
    const url = new URL(u);
    if (over.slowMs && !stocksAnswers[url.pathname]) await new Promise((r) => setTimeout(r, over.slowMs));
    if (stocksAnswers[url.pathname]) {
      if (over.total != null && url.pathname.includes("total-supply")) return new Response(JSON.stringify({ total: over.total }));
      return over.stocksDown && url.pathname.includes("circulated") ? new Response("", { status: 503 }) : new Response(JSON.stringify(stocksAnswers[url.pathname]));
    }
    if (url.host === "api.dagscan.io") {
      if (over.dagscanDown) return new Response("", { status: 503 });
      if (url.pathname === "/stats/staking") return new Response(JSON.stringify(over.stakingBad ? { asOfOrdinal: 1 } : STAKING));
      const q = url.searchParams.get("q");
      return new Response(JSON.stringify(q === "exchange" ? { matchCount: 1, holders: [{ address: KUCOIN, label: "Kucoin Exchange", frozen: false }] } : { matchCount: 0, holders: [] }));
    }
    if (url.pathname.startsWith("/currency/")) return new Response("", { status: 404 });
    if (url.pathname === `/global-snapshots/${LEDGER.ordinal}`) {
      if (over.epochDown) return new Response("", { status: 404 });
      return new Response(JSON.stringify({ data: { ordinal: LEDGER.ordinal, epochProgress: LEDGER_EPOCH, timestamp: "2026-12-10T08:00:00Z" } }));
    }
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
  // The stored ledger reading is dated 900_000: the clock stands a little after it (a test that fakes
  // every timer sets its own time), inside the route's age limit.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1_000_000);
  Object.assign(stakeHash, { value: null, down: false, reads: 0 });
  Object.assign(ledgerHash, { value: { reading: JSON.stringify(LEDGER), tried: LEDGER.at }, down: false });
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
    expect(body.stocks).toMatchObject({ ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9, excess: 0.084e9, ledgerAt: LEDGER.at, ledgerEpoch: LEDGER_EPOCH }); // the stored ledger part, as it stands, at the epoch the explorer gives its ordinal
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
  it("serves no 30-day reading before one has landed here (the reading itself is month.test.ts')", async () => {
    vi.stubGlobal("fetch", upstream());
    const body = await (await GET()).json();
    expect(body.stocks.ledger).toBe(4.04e9);
    expect(body.month).toBeNull();
  });
  it("carries DAGScan's staking reading — the rewards inside Staked — and holds the last one through a bad read", async () => {
    vi.stubGlobal("fetch", upstream());
    let body = await (await GET()).json();
    expect(body.staking).toEqual({ accrued: 106806350.66, locked: 915716093.33, asOfOrdinal: 7533388, at: Date.parse(STAKING.capturedAt) });
    vi.setSystemTime(1_000_000 + 400_000); // past the staking memo
    vi.stubGlobal("fetch", upstream({ stakingBad: true }));
    body = await (await GET()).json();
    expect(body.staking.accrued).toBe(106806350.66);
  });
  it("carries no ledgerEpoch while the explorer has not indexed the reading's global, and reads it once it has", async () => {
    vi.stubGlobal("fetch", upstream({ epochDown: true }));
    let body = await (await GET()).json();
    expect(body.stocks.ledger).toBe(4.04e9);
    expect(body.stocks.ledgerEpoch).toBeUndefined();
    vi.setSystemTime(1_000_000 + 61_000); // past the failure hold and the stocks memo
    vi.stubGlobal("fetch", upstream());
    body = await (await GET()).json();
    expect(body.stocks.ledgerEpoch).toBe(LEDGER_EPOCH);
  });
  it("answers staking null when DAGScan has never answered here", async () => {
    vi.stubGlobal("fetch", upstream({ dagscanDown: true }));
    const body = await (await GET()).json();
    expect(body.stocks.ledger).toBe(4.04e9);
    expect(body.staking).toBeNull();
  });
  it("answers holders null only when no pass has ever landed here, and lets the slow pass land", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    vi.stubGlobal("fetch", upstream({ slowMs: 10_000 }));
    const res = GET();
    await vi.advanceTimersByTimeAsync(7000);
    const body = await (await res).json();
    expect(body.stocks.ledger).toBe(4.04e9);
    expect(body.holders).toBeNull();
    expect(pending.length).toBe(4); // the pass, the 30-day read, the staking read and the epoch read keep running and land after the answer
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
    expect(pending.length).toBe(4); // only the pass's, the 30-day read's, the staking read's and the epoch read's landings, scheduled before the stocks were read
  });
  it("takes each wallet's stake from the stored set, once that set has been round", async () => {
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
  it("states a refusal the sampler stored on either key as the path's condition", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(5_000_000);
    vi.stubGlobal("fetch", upstream());
    const ask = async () => {
      const res = GET();
      await vi.advanceTimersByTimeAsync(0);
      return (await res).json();
    };
    expect((await ask()).limits.breakerOpenUntil).toBeNull();
    stakeHash.value = { _refused: 5_000_000 + 11 * 60_000 };
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await ask()).limits.breakerOpenUntil).toBe(5_000_000 + 11 * 60_000 + 60 * 60_000);
    ledgerHash.value = { ...ledgerHash.value, _refused: 5_000_000 + 20 * 60_000 };
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await ask()).limits.breakerOpenUntil).toBe(5_000_000 + 20 * 60_000 + 60 * 60_000);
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
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    state.stocksDown = true; // the pass cannot complete
    const res = await ask();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.stocks).toEqual(first.stocks); // the last complete reading, its own times
    expect(body.memoAgeMs).toBeGreaterThanOrEqual(11 * 60_000); // never presented as fresh
    expect(body.limits.ledgerAt).toBe(first.stocks.ledgerAt);
  });
  it("a store that fails or lost its reading: the fresh total and circulated, the last ledger reading read here, dated by its own read", async () => {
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
    await vi.advanceTimersByTimeAsync(61_000);
    ledgerHash.down = true;
    state.total = 395700000000000000; // the mint moved the total
    const body = await ask();
    expect(body.stocks.at).toBeGreaterThan(first.stocks.at);
    expect(body.stocks.total).toBeCloseTo(3.957e9, 0);
    expect(body.stocks.ledgerAt).toBe(LEDGER.at);
    expect(body.stocks.excess).toBe(LEDGER.excess); // the sampler's, never ledger − the new total
    await vi.advanceTimersByTimeAsync(61_000);
    ledgerHash.down = false;
    ledgerHash.value = null; // a hash gone
    expect((await ask()).stocks.ledgerAt).toBe(LEDGER.at);
  });
  it("takes a newer stored ledger reading as soon as the memo's window has passed", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    vi.stubGlobal("fetch", upstream());
    const ask = async () => {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      return (await r).json();
    };
    await ask();
    const next = { ...LEDGER, ledger: 4.05e9, at: 1_500_000 };
    ledgerHash.value = { reading: next };
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await ask()).stocks).toMatchObject({ ledger: 4.05e9, ledgerAt: 1_500_000 });
  });
  it("never asks anything on L0's /delegated-stakes/*, however many polls come", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const f = upstream();
    vi.stubGlobal("fetch", f);
    for (let i = 0; i < 12; i++) {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      expect((await r).status).toBe(200);
      for (const fn of pending.splice(0)) void fn();
      await vi.advanceTimersByTimeAsync(53_000); // a poll a minute, past every memo
    }
    expect(f.mock.calls.filter((c) => String(c[0]).includes("/delegated-stakes/")).length).toBe(0);
    expect(f.mock.calls.filter((c) => String(c[0]).includes("total-supply")).length).toBe(12); // the open path keeps the window
  });
  it("treats a ledger reading past its age limit as none — stored or held, the empty store's 503", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    vi.stubGlobal("fetch", upstream());
    const ask = async () => {
      const r = GET();
      await vi.advanceTimersByTimeAsync(7000);
      return r;
    };
    expect((await ask()).status).toBe(200);
    // The sampler stops: the stored reading stays dated 900_000 and is past the limit a day later.
    await vi.advanceTimersByTimeAsync(LEDGER_MAX_AGE_MS);
    const stale = await ask();
    expect(stale.status).toBe(503);
    expect(stale.headers.get("Cache-Control")).toBe("no-store");
    // The log names the aged reading, not an empty store (chased as one, 2026-12-10).
    const logged = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toMatch(/stored ledger reading is 24 h old \(past a day\), treated as none/);
    expect(logged).not.toMatch(/stored yet/);
    // A fresh reading lands: served at once.
    ledgerHash.value = { reading: { ...LEDGER, at: Date.now() } };
    await vi.advanceTimersByTimeAsync(61_000);
    const back = await ask();
    expect(back.status).toBe(200);
    expect((await back.json()).stocks.ledgerAt).toBeGreaterThan(LEDGER.at);
  });
  it("is a 503 only when this instance has never held a complete reading — with no ledger reading stored, none can complete", async () => {
    vi.stubGlobal("fetch", upstream());
    ledgerHash.value = null;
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
