import { describe, it, expect } from "vitest";
import { vvKey, monthKey, sentKey, DAYS_KEY, RECORDS_KEY } from "./keys";

describe("views keys", () => {
  it("pins the strings", () => {
    expect(vvKey("2026-11-29")).toBe("views:mainnet:vv:2026-11-29");
    expect(monthKey("2026-11")).toBe("views:mainnet:month:2026-11");
    expect(sentKey("2026-11-29T02:00:00.000Z")).toBe("views:mainnet:sent:2026-11-29T02:00:00.000Z");
    expect(DAYS_KEY).toBe("views:mainnet:days");
    expect(RECORDS_KEY).toBe("views:mainnet:records");
  });
});
