import { describe, expect, it } from "vitest";
import { SPENDING_DAYS, SPENDING_MS, classifySent, mergeSent, spendingBy, spendingOf, type SentRaw, type SentRow } from "./teamSpending";

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 2);
const row = (daysAgo: number, amount: number, toGroup: SentRow["toGroup"], insideTeam = false): SentRow => ({
  at: NOW - daysAgo * DAY, amount, to: "DAGx", toGroup, toLabel: null, insideTeam,
});
const SINCE = NOW - 30 * DAY;
const ROWS: SentRow[] = [
  row(2, 700_000, "exchanges"),
  row(5, 500_000, "exchanges"),
  row(9, 400_000, "community"),
  row(12, 3_000_000, "team", true), // inside the team: never spending
  row(40, 9_000_000, "metagraphs"), // older than the window: not counted, and proof the pages reached back
];

describe("spendingBy", () => {
  it("sums what left the team by destination group, inside-team transfers excluded", () => {
    const s = spendingBy(ROWS, SINCE, false);
    expect(s.byGroup.exchanges).toBe(1_200_000);
    expect(s.byGroup.community).toBe(400_000);
    expect(s.byGroup.team).toBeUndefined();
    expect(s.byGroup.metagraphs).toBeUndefined();
    expect(s.total).toBe(1_600_000);
  });
  it("is a floor until a page reached back past the window", () => {
    expect(spendingBy(ROWS.slice(0, 4), SINCE, false).complete).toBe(false);
    expect(spendingBy(ROWS, SINCE, false).complete).toBe(true);
  });
  it("is complete when the list ended, even with nothing in it", () => {
    expect(spendingBy(ROWS.slice(0, 4), SINCE, true).complete).toBe(true);
    expect(spendingBy([], SINCE, true)).toEqual({ total: 0, byGroup: {}, complete: true });
    expect(spendingBy([], SINCE, false).complete).toBe(false);
  });
  it("counts an unplaced destination as Community's", () => {
    expect(spendingBy([row(1, 5, null)], SINCE, true).byGroup.community).toBe(5);
  });
});

describe("spendingOf", () => {
  it("adds wallets, and is complete only when every wallet's list is", () => {
    const a = { rows: ROWS, exhausted: false };
    const b = { rows: ROWS.slice(0, 1), exhausted: false };
    const both = spendingOf([a, b], SINCE);
    expect(both.total).toBe(1_600_000 + 700_000);
    expect(both.byGroup.exchanges).toBe(1_200_000 + 700_000);
    expect(both.complete).toBe(false);
    expect(spendingOf([a, { ...b, exhausted: true }], SINCE).complete).toBe(true);
    expect(spendingOf([], SINCE)).toEqual({ total: 0, byGroup: {}, complete: true });
  });
});

describe("classifySent", () => {
  const RAW: SentRaw[] = [
    { hash: "h1", at: 1, amount: 10, to: "DAGkucoin" },
    { hash: "h2", at: 2, amount: 20, to: "DAGteam" },
    { hash: "h3", at: 3, amount: 30, to: "DAGnobody" },
  ];
  const place = (a: string) => (a === "DAGkucoin" ? { group: "exchanges" as const, label: "Kucoin Exchange" } : a === "DAGteam" ? { group: "team" as const, label: "Protocol wallet" } : null);
  it("places each destination, marks the team's own, and folds the unknown into Community", () => {
    expect(classifySent(RAW, place)).toEqual([
      { hash: "h1", at: 1, amount: 10, to: "DAGkucoin", toGroup: "exchanges", toLabel: "Kucoin Exchange", insideTeam: false },
      { hash: "h2", at: 2, amount: 20, to: "DAGteam", toGroup: "team", toLabel: "Protocol wallet", insideTeam: true },
      { hash: "h3", at: 3, amount: 30, to: "DAGnobody", toGroup: "community", toLabel: null, insideTeam: false },
    ]);
  });
});

describe("the window", () => {
  it("counts a hash once when two pages hold the same transfer", () => {
    const hashed = { ...ROWS[0]!, hash: "h1" };
    const dup = { rows: [hashed, hashed], exhausted: true };
    const once = spendingOf([{ rows: [hashed], exhausted: true }], SINCE);
    expect(spendingOf([dup], SINCE)).toEqual(once);
    expect(spendingOf([{ rows: [hashed], exhausted: true }, { rows: [hashed], exhausted: true }], SINCE).total).toBe(once.total);
    // A row with no hash is kept: two of them are two transfers.
    expect(spendingOf([{ rows: [ROWS[0]!, ROWS[0]!], exhausted: true }], SINCE).total).toBe(2 * ROWS[0]!.amount);
  });
  it("is 30 days", () => { expect(SPENDING_MS).toBe(SPENDING_DAYS * DAY); expect(SPENDING_DAYS).toBe(30); });
});

describe("mergeSent", () => {
  const r = (at: number) => ({ at });
  it("is every row, newest first, once every wallet's list has ended", () => {
    const m = mergeSent([{ rows: [r(5), r(2)], exhausted: true }, { rows: [r(4)], exhausted: true }]);
    expect(m.rows.map((x) => x.at)).toEqual([5, 4, 2]);
    expect(m).toMatchObject({ behind: [], complete: true });
  });
  it("stops at the horizon: a wallet read further back never shows rows beside a hole", () => {
    // A reached back to 2; B (more to read) only to 6. Between 6 and 2, B may hold rows not read.
    const m = mergeSent([{ rows: [r(9), r(2)], exhausted: false }, { rows: [r(8), r(6)], exhausted: false }]);
    expect(m.rows.map((x) => x.at)).toEqual([9, 8, 6]);
    expect(m.behind).toEqual([1]);
    expect(m.complete).toBe(false);
  });
  it("lists a hash once, and keeps rows that have none", () => {
    const h = (at: number, hash?: string) => ({ at, hash });
    const m = mergeSent([{ rows: [h(5, "x"), h(4)], exhausted: true }, { rows: [h(5, "x"), h(4)], exhausted: true }]);
    expect(m.rows).toEqual([h(5, "x"), h(4), h(4)]);
  });
  it("names every wallet tied at the horizon, and holds everything back for a wallet not asked yet", () => {
    expect(mergeSent([{ rows: [r(7)], exhausted: false }, { rows: [r(7)], exhausted: false }]).behind).toEqual([0, 1]);
    const m = mergeSent([{ rows: [r(7)], exhausted: true }, { rows: [], exhausted: false }]);
    expect(m.rows).toEqual([]);
    expect(m.behind).toEqual([1]);
  });
});
