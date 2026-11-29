import { describe, expect, it } from "vitest";
import { recordOfPairs } from "./store";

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
