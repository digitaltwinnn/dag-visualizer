import { afterEach, describe, expect, it, vi } from "vitest";

// No real client, ever: `@upstash/redis` is replaced by a recorder of the calls a MULTI receives.
const calls: unknown[][] = [];
vi.mock("@upstash/redis", () => ({
  Redis: class {
    multi() {
      const tx = {
        hincrby: (...a: unknown[]) => { calls.push(["hincrby", ...a]); return tx; },
        expire: (...a: unknown[]) => { calls.push(["expire", ...a]); return tx; },
        exec: async () => { calls.push(["exec"]); return []; },
      };
      return tx;
    }
  },
}));

import { recordOfPairs, viewsStore } from "./store";

afterEach(() => { calls.length = 0; vi.unstubAllEnvs(); });

describe("recordOfPairs", () => {
  it("turns a flat field/value reply into a record", () => {
    expect(recordOfPairs(["2026-11-28", "3,5", "2026-11-29", "1,2"])).toEqual({ "2026-11-28": "3,5", "2026-11-29": "1,2" });
  });
  it("answers null for an empty or absent reply", () => {
    expect(recordOfPairs([])).toBeNull();
    expect(recordOfPairs(null)).toBeNull();
  });
  it("tolerates an already-object reply", () => {
    expect(recordOfPairs({ a: "1,2" })).toEqual({ a: "1,2" });
    expect(recordOfPairs({})).toBeNull();
  });
});

describe("countVisitor", () => {
  it("is ONE MULTI: HINCRBY the visitor's field by 1, then EXPIRE the day's hash", async () => {
    vi.stubEnv("UPSTASH_KV_REST_API_URL", "https://fake.invalid");
    vi.stubEnv("UPSTASH_KV_REST_API_TOKEN", "fake");
    await viewsStore().countVisitor("views:mainnet:vv:2026-11-29", "0123456789abcdef", 259_200);
    expect(calls).toEqual([
      ["hincrby", "views:mainnet:vv:2026-11-29", "0123456789abcdef", 1],
      ["expire", "views:mainnet:vv:2026-11-29", 259_200],
      ["exec"],
    ]);
  });
});
