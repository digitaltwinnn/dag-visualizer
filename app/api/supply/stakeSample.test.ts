import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeStore } from "../trends/fakeStore";
import { stakeLedgerKeyOf, stakeLockKeyOf, stakeWalletsKeyOf } from "../trends/keys";
import { PathRefused, STAKE_GAP_MS, type StakeAmounts } from "./delegatedStakes";
import { LEDGER_GAP_MS, STAKE_LOCK_TTL_S, dueWallets, readLedger, runStakeSample } from "./stakeSample";
import { BREAKER_MS, storedLedger, storedStakes } from "./stakeStore";

const KEY = stakeWalletsKeyOf();
const LEDGER_KEY = stakeLedgerKeyOf();
const PART = { ledger: 4.04e9, delegated: 1e9, excess: 0.084e9 };
const [A, B, C, D] = ["DAGa", "DAGb", "DAGc", "DAGd"];
const amounts = (n: number): StakeAmounts => ({ staked: n, accrued: 1, unbonding: 2 });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** A run over a fake store at a movable clock; `read` answers per address, `ledger` the ledger read. */
function rig(read: (a: string) => Promise<StakeAmounts>, t0 = 1_000_000, ledger: () => Promise<typeof PART> = async () => PART) {
  const store = fakeStore();
  const clock = { t: t0 };
  const slept: number[] = [];
  const asked: string[] = [];
  const run = (wanted: readonly string[], complete = true) => runStakeSample({
    wanted, complete, store,
    readLedger: () => { asked.push("ledger"); return ledger(); },
    read: (a) => { asked.push(a); return read(a); },
    now: () => clock.t,
    sleep: async (ms) => { slept.push(ms); clock.t += ms; },
  });
  const stored = async () => storedStakes(await store.hgetall(KEY));
  const ledgerStored = async () => storedLedger(await store.hgetall(LEDGER_KEY));
  /** The wallets asked, without the ledger reads. */
  const wallets = () => asked.filter((a) => a !== "ledger");
  return { store, clock, slept, asked, wallets, run, stored, ledgerStored };
}

describe("dueWallets — the wallets asked longest ago", () => {
  it("takes a never-asked wallet first, in the queue's order, then the oldest", () => {
    expect(dueWallets([A, B, C, D], new Map())).toEqual([A, B]);
    expect(dueWallets([A, B, C, D], new Map([[A, 5], [B, 5]]))).toEqual([C, D]);
    expect(dueWallets([A, B, C, D], new Map([[A, 9], [B, 3], [C, 7], [D, 4]]))).toEqual([B, D]);
    expect(dueWallets([A, A, B], new Map(), 5)).toEqual([A, B]); // each wallet once
  });

  it("gives one slot to a wallet that was asked and has no reading, and only one", () => {
    const tried = new Map([[A, 9], [B, 8], [C, 3], [D, 4]]);
    expect(dueWallets([A, B, C, D], tried, 2, (a) => a === A || a === B)).toEqual([B, C]);
    // A never-asked wallet with no reading is not a retry: it is simply next in the queue.
    expect(dueWallets([A, B, C, D], new Map([[A, 9]]), 2, (a) => a !== A)).toEqual([B, C]);
  });
});

describe("runStakeSample — one run at a time", () => {
  it("claims the run first, on its own key with a short expiry, and releases it after", async () => {
    const r = rig(async () => amounts(1));
    const claims: [string, number][] = [];
    const acquire = r.store.acquireLock.bind(r.store);
    r.store.acquireLock = async (k, ttl) => { claims.push([k, ttl]); return acquire(k, ttl); };
    expect(await r.run([A])).toMatchObject({ state: "ran" });
    expect(claims).toEqual([[stakeLockKeyOf(), STAKE_LOCK_TTL_S]]);
    expect(STAKE_LOCK_TTL_S).toBeGreaterThan(60); // above the cron route's maxDuration
    expect(r.store.locked).toBe(false);
  });
  it("a run that cannot claim answers busy, reads nothing and writes nothing", async () => {
    const r = rig(async () => amounts(1));
    r.store.locked = true; // another run holds the claim
    expect(await r.run([A, B])).toEqual({ state: "busy" });
    expect(r.asked).toEqual([]);
    expect(r.store.asked).toEqual([]);
    expect(r.store.applies).toEqual([]);
    expect(r.store.locked).toBe(true); // never released by the run that did not take it
  });
  it("releases the claim when the run throws", async () => {
    const r = rig(async () => amounts(1));
    r.store.applyWrites = async () => { throw new Error("store down"); };
    await expect(r.run([A])).rejects.toThrow("store down");
    expect(r.store.locked).toBe(false);
  });
});

describe("runStakeSample — 2 wallets a run, stored", () => {
  it("reads two wallets a second apart and writes them in one transaction, each with its turn", async () => {
    const r = rig(async (a) => amounts(a === A ? 16 : 0));
    expect(await r.run([A, B, C])).toEqual({ state: "ran", ledger: "read", read: 2, failed: 0, refused: false, wanted: 3, cycle: false });
    expect(r.asked).toEqual(["ledger", A, B]); // the ledger first
    expect(r.slept).toEqual([STAKE_GAP_MS]);
    expect(r.store.applies.length).toBe(1);
    const s = await r.stored();
    expect(s.readings.get(A)).toEqual({ staked: 16, accrued: 1, unbonding: 2, at: 1_000_000 });
    expect(s.readings.get(B)).toEqual({ staked: 0, accrued: 1, unbonding: 2, at: 1_000_000 + STAKE_GAP_MS });
    expect([...s.tried.keys()]).toEqual([A, B]);
    expect(s.cycleAt).toBeNull();
  });
  it("goes round: the next run takes the wallets not yet asked, and the cycle closes once all were", async () => {
    const r = rig(async () => amounts(1));
    await r.run([A, B, C]);
    r.clock.t += 600_000;
    const second = await r.run([A, B, C]);
    expect(r.wallets()).toEqual([A, B, C, A]);
    expect(second).toMatchObject({ cycle: true });
    expect((await r.stored()).cycleAt).toBe(r.clock.t);
    const closed = (await r.stored()).cycleAt;
    r.clock.t += 600_000;
    await r.run([A, B, C]);
    expect((await r.stored()).cycleAt).toBe(closed); // written once
  });
  it("a short wanted list (the labels unread) never closes the first cycle", async () => {
    const r = rig(async () => amounts(1));
    expect(await r.run([A], false)).toMatchObject({ cycle: false });
    expect((await r.stored()).cycleAt).toBeNull();
  });
  it("a failed read keeps the wallet's last reading and still takes its turn", async () => {
    let fail = false;
    const r = rig(async () => { if (fail) throw new Error("500 x"); return amounts(7); });
    await r.run([A]);
    fail = true;
    r.clock.t += 600_000;
    expect(await r.run([A, B])).toMatchObject({ read: 0, failed: 2, refused: false });
    const s = await r.stored();
    expect(s.readings.get(A)).toMatchObject({ staked: 7, at: 1_000_000 });
    expect(s.readings.has(B)).toBe(false); // unread, never a zero
    expect(s.tried.get(A)).toBeGreaterThan(1_000_000);
    expect(s.tried.has(B)).toBe(true);
  });
  it("a refusal ends the run, is stored, and holds every run for the breaker's hour", async () => {
    let refuse = true;
    const r = rig(async () => { if (refuse) throw new PathRefused("403 x"); return amounts(1); });
    expect(await r.run([A, B])).toMatchObject({ read: 0, refused: true });
    expect(r.wallets()).toEqual([A]); // the first refusal ends it
    const s = await r.stored();
    expect(s.refusedAt).toBe(1_000_000);
    expect(s.tried.size).toBe(0); // a refusal is not the wallet's answer: it keeps its turn
    refuse = false;
    r.clock.t += BREAKER_MS - 1;
    expect(await r.run([A, B])).toEqual({ state: "held", until: 1_000_000 + BREAKER_MS });
    expect(r.wallets()).toEqual([A]);
    r.clock.t += 1;
    expect(await r.run([A, B])).toMatchObject({ state: "ran", read: 2 });
  });
});

describe("runStakeSample — the ledger reading, one a run", () => {
  it("stores the reading with when it landed, and reads one each 10-minute run but never twice inside the gap", async () => {
    const r = rig(async () => amounts(1));
    await r.run([A]);
    expect(await r.ledgerStored()).toEqual({ reading: { ...PART, at: 1_000_000 }, triedAt: 1_000_000, refusedAt: null });
    r.clock.t += LEDGER_GAP_MS - 1; // a re-run or a manual hit
    expect(await r.run([A])).toMatchObject({ ledger: "recent" });
    r.clock.t += 10 * 60_000;
    expect(await r.run([A])).toMatchObject({ ledger: "read" });
    expect(r.asked.filter((a) => a === "ledger").length).toBe(2);
    expect((await r.ledgerStored()).reading?.at).toBe(r.clock.t);
  });
  it("a failed read keeps the last reading and still takes its turn; the wallets are read", async () => {
    let fail = false;
    const r = rig(async () => amounts(1), 1_000_000, async () => { if (fail) throw new Error("500 x"); return PART; });
    await r.run([A]);
    fail = true;
    r.clock.t += 10 * 60_000;
    expect(await r.run([A, B])).toMatchObject({ ledger: "failed", read: 2 });
    expect(await r.ledgerStored()).toEqual({ reading: { ...PART, at: 1_000_000 }, triedAt: r.clock.t - STAKE_GAP_MS, refusedAt: null });
  });
  it("a refusal of the ledger read is stored on its key, ends the run before any wallet, and holds every run for the breaker's hour", async () => {
    const r = rig(async () => amounts(1), 1_000_000, async () => { throw new PathRefused("403 x"); });
    expect(await r.run([A, B])).toMatchObject({ ledger: "refused", read: 0, refused: true });
    expect(r.asked).toEqual(["ledger"]);
    expect(await r.ledgerStored()).toEqual({ reading: null, triedAt: null, refusedAt: 1_000_000 });
    r.clock.t += BREAKER_MS - 1;
    expect(await r.run([A, B])).toEqual({ state: "held", until: 1_000_000 + BREAKER_MS });
    expect(r.asked).toEqual(["ledger"]);
  });
  it("a refusal a wallet's read drew holds the ledger read too", async () => {
    const r = rig(async () => { throw new PathRefused("429 x"); });
    await r.run([A]);
    r.clock.t += 10 * 60_000;
    expect(await r.run([A])).toEqual({ state: "held", until: 1_000_000 + BREAKER_MS });
    expect(r.asked).toEqual(["ledger", A]);
  });
});

describe("readLedger — the total first, then rewards-info, paired", () => {
  it("reads /dag/total-supply on the open path before asking the gateway, and pairs the excess with it", async () => {
    const order: string[] = [];
    const getJson = async (u: string) => { order.push(new URL(u).pathname); return { ordinal: 7_533_000, total: 395600000000000000 }; };
    const gate = { ledger: async () => { order.push("rewards-info"); return { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 }; } };
    expect(await readLedger(getJson, gate, "https://l0.test")).toEqual({ ledger: 4.04e9, delegated: 1e9, excess: expect.closeTo(0.084e9, 0), ordinal: 7_533_000 });
    expect(order).toEqual(["/dag/total-supply", "rewards-info"]);
    // A total answered without its ordinal is still a reading, dated by time alone.
    expect(await readLedger(async () => ({ total: 395600000000000000 }), gate, "https://l0.test")).toEqual({ ledger: 4.04e9, delegated: 1e9, excess: expect.closeTo(0.084e9, 0) });
    // A total that does not land spends no rewards-info.
    order.length = 0;
    await expect(readLedger(async () => { throw new Error("503 x"); }, gate, "https://l0.test")).rejects.toThrow("503");
    expect(order).toEqual([]);
  });
});
