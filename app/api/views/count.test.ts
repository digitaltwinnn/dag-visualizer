import { describe, expect, it } from "vitest";
import { countView, visitorKey } from "./count";
import { fakeViewsStore } from "./fakeViewsStore";
import { pvKey, uvKey } from "./keys";

const h = (o: Record<string, string>) => new Headers(o);
const S = "secret";

describe("visitorKey", () => {
  const base = h({ "x-forwarded-for": "1.1.1.1", "user-agent": "ua" });
  it("is stable per ip, ua and day", () => {
    expect(visitorKey(base, "2026-11-29", S)).toBe(visitorKey(base, "2026-11-29", S));
    expect(visitorKey(base, "2026-11-30", S)).not.toBe(visitorKey(base, "2026-11-29", S));
    expect(visitorKey(h({ "x-forwarded-for": "3.3.3.3", "user-agent": "ua" }), "2026-11-29", S)).not.toBe(visitorKey(base, "2026-11-29", S));
  });
  it("never contains the ip", () => {
    expect(visitorKey(base, "2026-11-29", S)).not.toContain("1.1.1.1");
  });
  it("uses the first x-forwarded-for entry", () => {
    expect(visitorKey(h({ "x-forwarded-for": "1.1.1.1, 2.2.2.2", "user-agent": "ua" }), "d", S)).toBe(visitorKey(base, "d", S));
  });
  it("keys a request with no ip and no user-agent as ip unknown, ua empty", () => {
    expect(visitorKey(h({}), "d", S)).toBe(visitorKey(h({ "x-real-ip": "unknown" }), "d", S));
    expect(visitorKey(h({}), "d", S)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("countView", () => {
  it("counts uniques and views", async () => {
    const store = fakeViewsStore();
    const now = Date.UTC(2026, 10, 29, 10);
    await countView(store, base(), now, S);
    await countView(store, base(), now, S);
    await countView(store, h({ "x-forwarded-for": "9.9.9.9" }), now, S);
    expect(await store.pfcount(uvKey("2026-11-29"))).toBe(2);
    expect(await store.getCount(pvKey("2026-11-29"))).toBe(3);
  });
});
function base() { return h({ "x-forwarded-for": "1.1.1.1", "user-agent": "ua" }); }
