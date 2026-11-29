import { describe, it, expect } from "vitest";
import { dayOf, monthOf, slotStartOf, slotEventId, visitorRecordJson, visitorDoc, dayValue, dayFigures, totalsOf, SLOT_MS, MONTH_CAP, DAY_KEY_TTL_S } from "./visitors";

describe("visitors", () => {
  it("pins the constants", () => {
    expect([SLOT_MS, MONTH_CAP, DAY_KEY_TTL_S]).toEqual([7_200_000, 450, 259_200]);
  });
  it("names the UTC day and month", () => {
    const t = Date.UTC(2026, 10, 29, 23, 59, 59);
    expect(dayOf(t)).toBe("2026-11-29");
    expect(monthOf(t)).toBe("2026-11");
  });
  it("floors to the two-hour slot", () => {
    expect(slotStartOf(Date.UTC(2026, 10, 29, 1, 59, 59, 999))).toBe("2026-11-29T00:00:00.000Z");
    expect(slotStartOf(Date.UTC(2026, 10, 29, 2))).toBe("2026-11-29T02:00:00.000Z");
  });
  it("derives a stable v5-shaped event id per slot", () => {
    const a = slotEventId("2026-11-29T02:00:00.000Z");
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(slotEventId("2026-11-29T02:00:00.000Z")).toBe(a);
    expect(slotEventId("2026-11-29T04:00:00.000Z")).not.toBe(a);
  });
  it("serialises the record in a fixed key order", () => {
    expect(visitorRecordJson({ viewsAllTime: 6, visitorDays: 5, views: 4, uniques: 3, through: "T", day: "D" })).toBe(
      '{"day":"D","through":"T","uniques":3,"views":4,"visitorDays":5,"viewsAllTime":6}',
    );
  });
  it("writes and sums day values", () => {
    expect(dayValue(3, 10)).toBe("3,10");
    expect(totalsOf({ "2026-11-28": "3,10", "2026-11-29": "2,4", bad: "x" })).toEqual({ visitorDays: 5, views: 14 });
    expect(totalsOf(null)).toEqual({ visitorDays: 0, views: 0 });
  });
  it("reads a day's visitor hash: uniques exact, each visitor's views capped", () => {
    expect(dayFigures({ a: "3", b: "250" }, 100)).toEqual({ uniques: 2, views: 103 });
    expect(dayFigures({ a: "100", b: "101" }, 100)).toEqual({ uniques: 2, views: 200 });
  });
  it("skips a value that is not a positive integer — it counts toward neither figure", () => {
    expect(dayFigures({ a: "2", x: "x", n: "-1", f: "1.5", z: "0", e: "", s: " 3" }, 100)).toEqual({ uniques: 1, views: 2 });
  });
  it("reads an absent hash as nothing", () => {
    expect(dayFigures(null, 100)).toEqual({ uniques: 0, views: 0 });
  });
  it("builds the DED document of a slot's record", () => {
    const r = { day: "2026-11-29", through: "2026-11-29T12:00:00.000Z", uniques: 3, views: 10, visitorDays: 5, viewsAllTime: 14 };
    const slot = "2026-11-29T10:00:00.000Z";
    expect(visitorDoc(r, slot)).toEqual({
      eventId: slotEventId(slot),
      documentId: "visitors:2026-11-29",
      content: visitorRecordJson(r),
      at: r.through,
      tags: { kind: "visitors", day: "2026-11-29", uniques: "3", views: "10" },
    });
  });
});
