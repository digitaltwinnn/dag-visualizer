import { describe, expect, it, vi } from "vitest";
import { generateKeyPair, type FingerprintSubmission, type FingerprintSubmissionResult } from "@constellation-network/digital-evidence-sdk";
import { fakeViewsStore } from "./fakeViewsStore";
import { DAYS_KEY, monthKey, RECORDS_KEY, sentKey, vvKey } from "./keys";
import { MONTH_KEY_TTL_S, runSend, SENT_KEY_TTL_S } from "./send";
import { DAY_KEY_TTL_S, slotEventId } from "./visitors";
import { SESSION_CAP } from "@/src/data/pageView";

const ENV = {
  DED_API_KEY: "k",
  DED_ORG_ID: "e9d5ffbf-c6f3-44cc-a58f-599baa4765ad",
  DED_TENANT_ID: "0c1d2e3f-4a5b-4c6d-8e7f-8091a2b3c4d5",
  DED_SIGNING_KEY: generateKeyPair().privateKey, // a throwaway key — never the real one
};
const NOW = Date.UTC(2026, 10, 29, 10, 5);
const SLOT = "2026-11-29T10:00:00.000Z";
const noSleep = vi.fn(async () => {});

const okSubmit = () =>
  vi.fn(async (_s: FingerprintSubmission[]): Promise<FingerprintSubmissionResult[]> => [{ eventId: "", hash: "h1", accepted: true, errors: [] }]);

async function visit(store: ReturnType<typeof fakeViewsStore>, day: string, field: string) {
  await store.countVisitor(vvKey(day), field, DAY_KEY_TTL_S);
}

/** Today: 2 visitors, 3 views; the hash already holds the 28th at 4 visitors / 9 views. */
async function seeded() {
  const store = fakeViewsStore();
  await visit(store, "2026-11-29", "a");
  await visit(store, "2026-11-29", "a");
  await visit(store, "2026-11-29", "b");
  await store.hset(DAYS_KEY, { "2026-11-28": "4,9" });
  return store;
}

describe("runSend", () => {
  it("folds the day and sends ONE record for the slot", async () => {
    const store = await seeded();
    const submit = okSubmit();
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    expect(r.state).toBe("sent");
    expect(submit).toHaveBeenCalledTimes(1);
    if (r.state !== "sent") throw new Error("not sent");
    expect(r.slot).toBe(SLOT);
    expect(r.record).toEqual({ day: "2026-11-29", through: new Date(NOW).toISOString(), uniques: 2, views: 3, visitorDays: 6, viewsAllTime: 12 });
    expect(r.line).toBe(`accepted ${slotEventId(SLOT)} h1`);
    expect(submit.mock.calls[0]![0][0]!.attestation.content.eventId).toBe(slotEventId(SLOT));
    expect(store.data.get(DAYS_KEY)).toEqual({ "2026-11-28": "4,9", "2026-11-29": "2,3" });
    const log = store.data.get(RECORDS_KEY) as string[];
    expect(log).toHaveLength(1);
    expect(JSON.parse(log[0]!)).toEqual({ ...r.record, slot: SLOT, hash: "h1" });
  });

  it("an rpush failure after acceptance still answers sent and warns the accepted line, never the message", async () => {
    const store = await seeded();
    vi.spyOn(store, "rpush").mockRejectedValue(new Error("down token=abc"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit: okSubmit(), sleep: noSleep });
    expect(r.state).toBe("sent");
    const said = warn.mock.calls.flat().join(" ");
    expect(said).toContain(`accepted ${slotEventId(SLOT)} h1`);
    expect(said).toContain("Error");
    expect(said).not.toContain("token=abc");
    warn.mockRestore();
  });

  it("claims the slot for 7 days and counts the month for 40", async () => {
    const store = await seeded();
    const claim = vi.spyOn(store, "claim");
    const incr = vi.spyOn(store, "incr");
    await runSend({ store, env: ENV, nowMs: NOW, submit: okSubmit(), sleep: noSleep });
    expect(SENT_KEY_TTL_S).toBe(604_800);
    expect(MONTH_KEY_TTL_S).toBe(3_456_000);
    expect(claim).toHaveBeenCalledWith(sentKey(SLOT), SENT_KEY_TTL_S);
    expect(incr).toHaveBeenCalledWith(monthKey("2026-11"), MONTH_KEY_TTL_S);
    expect(store.data.get(monthKey("2026-11"))).toBe(1);
  });

  it("strips a retry's attempt suffix from the stored hash", async () => {
    const store = await seeded();
    let n = 0;
    const submit = vi.fn(async (): Promise<FingerprintSubmissionResult[]> => {
      if (n++ === 0) throw new Error("network");
      return [{ eventId: "", hash: "h2", accepted: true, errors: [] }];
    });
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    expect(r.state).toBe("sent");
    if (r.state === "sent") expect(r.line).toBe(`accepted ${slotEventId(SLOT)} h2 (attempt 2)`);
    expect(JSON.parse((store.data.get(RECORDS_KEY) as string[])[0]!).hash).toBe("h2");
  });

  it("still sends with no visitors — zero is measured", async () => {
    const store = fakeViewsStore();
    const submit = okSubmit();
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    expect(r.state).toBe("sent");
    expect(submit).toHaveBeenCalledTimes(1);
    if (r.state === "sent") expect(r.record).toMatchObject({ uniques: 0, views: 0, visitorDays: 0, viewsAllTime: 0 });
    expect(store.data.has(DAYS_KEY)).toBe(false);
  });

  it("answers duplicate on a second run in the same slot, submitting once in all", async () => {
    const store = await seeded();
    const submit = okSubmit();
    await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    const r = await runSend({ store, env: ENV, nowMs: NOW + 60_000, submit, sleep: noSleep });
    expect(r).toEqual({ state: "duplicate", slot: SLOT });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(store.data.get(RECORDS_KEY)).toHaveLength(1);
  });

  it("unconfigured: folds the days, claims nothing, sends nothing", async () => {
    const store = await seeded();
    const submit = okSubmit();
    const r = await runSend({ store, env: { ...ENV, DED_SIGNING_KEY: "" }, nowMs: NOW, submit, sleep: noSleep });
    expect(r).toEqual({ state: "unconfigured", missing: ["DED_SIGNING_KEY"] });
    expect(submit).not.toHaveBeenCalled();
    expect(store.data.has(sentKey(SLOT))).toBe(false);
    expect(store.data.has(monthKey("2026-11"))).toBe(false);
    expect((store.data.get(DAYS_KEY) as Record<string, string>)["2026-11-29"]).toBe("2,3");
  });

  it("capped: refuses past the month's ceiling", async () => {
    const store = await seeded();
    store.data.set(monthKey("2026-11"), 450);
    const submit = okSubmit();
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    expect(r).toEqual({ state: "capped", month: "2026-11", sent: 451 });
    expect(submit).not.toHaveBeenCalled();
    expect(store.data.has(RECORDS_KEY)).toBe(false);
  });

  it("at midnight folds yesterday's FINAL figures before sending today's record", async () => {
    const store = fakeViewsStore();
    await visit(store, "2026-11-29", "a"); // earlier on the 29th
    await store.hset(DAYS_KEY, { "2026-11-29": "1,1" }); // the 22:00 run's fold
    await visit(store, "2026-11-29", "b"); // 23:30, after that fold
    await visit(store, "2026-11-29", "b");
    const submit = okSubmit();
    const at = Date.UTC(2026, 10, 30, 0, 0, 30);
    const r = await runSend({ store, env: ENV, nowMs: at, submit, sleep: noSleep });
    expect((store.data.get(DAYS_KEY) as Record<string, string>)["2026-11-29"]).toBe("2,3");
    expect(r.state).toBe("sent");
    if (r.state === "sent") {
      expect(r.slot).toBe("2026-11-30T00:00:00.000Z");
      expect(r.record).toMatchObject({ day: "2026-11-30", uniques: 0, views: 0, visitorDays: 2, viewsAllTime: 3 });
    }
  });

  it("caps one visitor at SESSION_CAP views a day, however many beacons it sent", async () => {
    const store = fakeViewsStore();
    for (let i = 0; i < SESSION_CAP + 50; i++) await visit(store, "2026-11-29", "0123456789abcdef");
    await visit(store, "2026-11-29", "fedcba9876543210");
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit: okSubmit(), sleep: noSleep });
    expect((store.data.get(DAYS_KEY) as Record<string, string>)["2026-11-29"]).toBe(`2,${SESSION_CAP + 1}`);
    if (r.state === "sent") expect(r.record).toMatchObject({ uniques: 2, views: SESSION_CAP + 1 });
    else throw new Error(r.state);
  });

  it("rejected: nothing appended", async () => {
    const store = await seeded();
    const submit = vi.fn(async (): Promise<FingerprintSubmissionResult[]> => [{ eventId: "", hash: "", accepted: false, errors: ["dup"] }]);
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    expect(r.state).toBe("rejected");
    if (r.state === "rejected") expect(r.line).toBe(`rejected ${slotEventId(SLOT)}: dup`);
    expect(store.data.has(RECORDS_KEY)).toBe(false);
    expect(store.data.get(monthKey("2026-11"))).toBe(1); // the attempt is ledgered
  });

  it("failed: nothing appended", async () => {
    const store = await seeded();
    const submit = vi.fn(async (): Promise<FingerprintSubmissionResult[]> => { throw new Error("down"); });
    const r = await runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep });
    expect(r.state).toBe("failed");
    expect(store.data.has(RECORDS_KEY)).toBe(false);
  });

  it("a store error during the fold propagates", async () => {
    const store = await seeded();
    vi.spyOn(store, "hgetall").mockRejectedValueOnce(new TypeError("upstash down"));
    const submit = okSubmit();
    await expect(runSend({ store, env: ENV, nowMs: NOW, submit, sleep: noSleep })).rejects.toThrow(TypeError);
    expect(submit).not.toHaveBeenCalled();
  });
});
