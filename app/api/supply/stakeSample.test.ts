import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeStore } from "../trends/fakeStore";
import { stakeWalletsKeyOf } from "../trends/keys";
import { BREAKER_MS, PathRefused, STAKE_GAP_MS, type StakeAmounts } from "./delegatedStakes";
import { dueWallets, runStakeSample, servedStakes, storedStakes } from "./stakeSample";

const KEY = stakeWalletsKeyOf();
const [A, B, C, D] = ["DAGa", "DAGb", "DAGc", "DAGd"];
const amounts = (n: number): StakeAmounts => ({ staked: n, accrued: 1, unbonding: 2 });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** A run over a fake store at a movable clock; `read` answers per address. */
function rig(read: (a: string) => Promise<StakeAmounts>, t0 = 1_000_000) {
  const store = fakeStore();
  const clock = { t: t0 };
  const slept: number[] = [];
  const asked: string[] = [];
  const run = (wanted: readonly string[], complete = true) => runStakeSample({
    wanted, complete, store,
    read: (a) => { asked.push(a); return read(a); },
    now: () => clock.t,
    sleep: async (ms) => { slept.push(ms); clock.t += ms; },
  });
  const stored = async () => storedStakes(await store.hgetall(KEY));
  return { store, clock, slept, asked, run, stored };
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

describe("runStakeSample — 2 wallets a run, stored", () => {
  it("reads two wallets a second apart and writes them in one transaction, each with its turn", async () => {
    const r = rig(async (a) => amounts(a === A ? 16 : 0));
    expect(await r.run([A, B, C])).toEqual({ state: "ran", read: 2, failed: 0, refused: false, wanted: 3, cycle: false });
    expect(r.asked).toEqual([A, B]);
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
    expect(r.asked).toEqual([A, B, C, A]);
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
    expect(r.asked).toEqual([A]); // the first refusal ends it
    const s = await r.stored();
    expect(s.refusedAt).toBe(1_000_000);
    expect(s.tried.size).toBe(0); // a refusal is not the wallet's answer: it keeps its turn
    refuse = false;
    r.clock.t += BREAKER_MS - 1;
    expect(await r.run([A, B])).toEqual({ state: "held", until: 1_000_000 + BREAKER_MS });
    expect(r.asked).toEqual([A]);
    r.clock.t += 1;
    expect(await r.run([A, B])).toMatchObject({ state: "ran", read: 2 });
  });
});

describe("the stored set, read back", () => {
  it("reads a reading in either form the client hands back, and drops what is not one", () => {
    const s = storedStakes({
      [A]: { staked: 1, accrued: 2, unbonding: 3, at: 4 },
      [B]: JSON.stringify({ staked: 5, accrued: 0, unbonding: 0, at: 6 }),
      [C]: { staked: "x", at: 1 },
      "tried.DAGa": 4, "tried.DAGc": "9", _cycle: 10, _refused: 11,
    });
    expect([...s.readings]).toEqual([[A, { staked: 1, accrued: 2, unbonding: 3, at: 4 }], [B, { staked: 5, accrued: 0, unbonding: 0, at: 6 }]]);
    expect([...s.tried]).toEqual([[A, 4], [C, 9]]);
    expect(s).toMatchObject({ cycleAt: 10, refusedAt: 11 });
    expect(storedStakes(null)).toMatchObject({ cycleAt: null, refusedAt: null });
  });
  it("serves no stake until the set has been round, then each wallet's reading", () => {
    const reading = { staked: 1, accrued: 2, unbonding: 3, at: 4 };
    expect(servedStakes(storedStakes({ [A]: reading })).get(A)).toBeNull();
    const round = servedStakes(storedStakes({ [A]: reading, _cycle: 9 }));
    expect(round.get(A)).toEqual(reading);
    expect(round.get(B)).toBeNull(); // no reading: that wallet is unread, never a zero
  });
});
