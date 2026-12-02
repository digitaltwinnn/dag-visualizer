import { describe, expect, it } from "vitest";
import { MAX_AUTO_PAGES, emptyWallet, landed, sentUrl, wantsAutoPage } from "./useTeamSent";

const DAY = 86_400_000, SINCE = Date.UTC(2026, 10, 1);
const page = (days: number, next: string | null) => ({ rows: [{ hash: "h", at: SINCE + days * DAY, amount: 1, to: "DAGx" }], next });

describe("useTeamSent's walk", () => {
  it("asks for the first page, then older ones while the rows are still inside the window", () => {
    let s = emptyWallet();
    expect(wantsAutoPage(s, SINCE)).toBe(true);
    s = landed(s, page(10, "c1"));
    expect(wantsAutoPage(s, SINCE)).toBe(true);
    s = landed(s, page(-1, "c2")); // the oldest row passed the window
    expect(wantsAutoPage(s, SINCE)).toBe(false);
  });
  it("stops at the end of the list, at a failure, while a page is in flight and at the cap", () => {
    expect(wantsAutoPage(landed(emptyWallet(), page(10, null)), SINCE)).toBe(false);
    expect(landed(emptyWallet(), page(10, null)).exhausted).toBe(true);
    expect(wantsAutoPage({ ...emptyWallet(), failed: true }, SINCE)).toBe(false);
    expect(wantsAutoPage({ ...emptyWallet(), loading: true }, SINCE)).toBe(false);
    let s = emptyWallet();
    for (let i = 0; i < MAX_AUTO_PAGES; i++) s = landed(s, page(10, `c${i}`));
    expect(s.pages).toBe(MAX_AUTO_PAGES);
    expect(wantsAutoPage(s, SINCE)).toBe(false);
  });
  it("appends rows in order and keeps the cursor of the page to read next", () => {
    const s = landed(landed(emptyWallet(), page(10, "c1")), page(5, "c2"));
    expect(s.rows.map((r) => r.at)).toEqual([SINCE + 10 * DAY, SINCE + 5 * DAY]);
    expect(s.next).toBe("c2");
  });
  it("names the route and carries a cursor, encoded", () => {
    expect(sentUrl("DAGabc", null)).toBe("/api/supply/sent/DAGabc");
    expect(sentUrl("DAGabc", "a_-=")).toBe("/api/supply/sent/DAGabc?next=a_-%3D");
  });
});
