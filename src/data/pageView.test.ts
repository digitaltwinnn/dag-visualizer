import { describe, expect, it } from "vitest";
import { nextCount, parsePageView, SESSION_CAP } from "./pageView";

const PATHS = ["/", "/geography"];
const ID = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";

describe("parsePageView", () => {
  it("accepts a listed path and a v4 uuid", () => {
    expect(parsePageView({ path: "/geography", id: ID }, PATHS)).toEqual({ path: "/geography", id: ID });
  });
  it.each([
    [{ path: "/geography/", id: ID }],
    [{ path: "/geography?x=1", id: ID }],
    [{ path: "/nope", id: ID }],
    [{ path: "/", id: "not-a-uuid" }],
    [{ path: "/", id: "3f1c2a8e-5b7d-1c9e-8a1f-2b3c4d5e6f70" }], // a v1 uuid, not v4
    [{ path: "/" }],
    [null],
    ["/"],
    [[]],
  ])("rejects %j", (b) => {
    expect(parsePageView(b, PATHS)).toBeNull();
  });
  it("keeps only the path and the id — nothing else the body carries", () => {
    expect(parsePageView({ path: "/", id: ID, ip: "1.2.3.4" }, PATHS)).toEqual({ path: "/", id: ID });
  });
});

describe("nextCount — the session cap", () => {
  it("counts up to the cap and then stops", () => {
    expect(nextCount(null)).toBe(1);
    expect(nextCount("41")).toBe(42);
    expect(nextCount(String(SESSION_CAP - 1))).toBe(SESSION_CAP);
    expect(nextCount(String(SESSION_CAP))).toBeNull();
    expect(SESSION_CAP).toBe(100);
  });
  it("starts over on a value it cannot read", () => {
    expect(nextCount("garbage")).toBe(1);
  });
});
