import { describe, expect, it } from "vitest";
import { countView, visitorKey } from "./count";
import { fakeViewsStore } from "./fakeViewsStore";
import { vvKey } from "./keys";
import { DAY_KEY_TTL_S } from "./visitors";

const h = (o: Record<string, string>) => new Headers(o);
const S = "secret";

describe("visitorKey", () => {
  const base = h({ "x-forwarded-for": "1.1.1.1", "user-agent": "ua" });
  it("is stable per ip and day", () => {
    expect(visitorKey(base, "2026-11-29", S)).toBe(visitorKey(base, "2026-11-29", S));
    expect(visitorKey(base, "2026-11-30", S)).not.toBe(visitorKey(base, "2026-11-29", S));
    expect(visitorKey(h({ "x-forwarded-for": "3.3.3.3", "user-agent": "ua" }), "2026-11-29", S)).not.toBe(visitorKey(base, "2026-11-29", S));
  });
  it("keys on the ip alone — a rotated user-agent is the same visitor", () => {
    expect(visitorKey(h({ "x-forwarded-for": "1.1.1.1", "user-agent": "other" }), "d", S)).toBe(visitorKey(base, "d", S));
    expect(visitorKey(h({ "x-forwarded-for": "1.1.1.1" }), "d", S)).toBe(visitorKey(base, "d", S));
  });
  it("never contains the ip", () => {
    expect(visitorKey(base, "2026-11-29", S)).not.toContain("1.1.1.1");
  });
  it("uses the first x-forwarded-for entry, else x-real-ip", () => {
    expect(visitorKey(h({ "x-forwarded-for": "1.1.1.1, 2.2.2.2", "user-agent": "ua" }), "d", S)).toBe(visitorKey(base, "d", S));
    expect(visitorKey(h({ "x-real-ip": "1.1.1.1" }), "d", S)).toBe(visitorKey(base, "d", S));
  });
  it("keys a request with no ip as ip unknown", () => {
    expect(visitorKey(h({}), "d", S)).toBe(visitorKey(h({ "x-real-ip": "unknown" }), "d", S));
    expect(visitorKey(h({}), "d", S)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("countView", () => {
  it("counts each visitor's views under the first 16 hex characters of its key", async () => {
    const store = fakeViewsStore();
    const now = Date.UTC(2026, 10, 29, 10);
    await countView(store, base(), now, S);
    await countView(store, base(), now, S);
    await countView(store, h({ "x-forwarded-for": "9.9.9.9" }), now, S);
    const a = visitorKey(base(), "2026-11-29", S).slice(0, 16);
    const b = visitorKey(h({ "x-forwarded-for": "9.9.9.9" }), "2026-11-29", S).slice(0, 16);
    expect(await store.hgetall(vvKey("2026-11-29"))).toEqual({ [a]: "2", [b]: "1" });
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });
  it("writes the day's hash with the 3-day TTL", async () => {
    const store = fakeViewsStore();
    let seen: unknown[] = [];
    store.countVisitor = async (...a: unknown[]) => { seen = a; };
    await countView(store, base(), Date.UTC(2026, 10, 29, 10), S);
    expect(seen[0]).toBe(vvKey("2026-11-29"));
    expect(seen[2]).toBe(DAY_KEY_TTL_S);
  });
});
function base() { return h({ "x-forwarded-for": "1.1.1.1", "user-agent": "ua" }); }
