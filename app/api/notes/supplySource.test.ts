import { afterEach, describe, expect, it, vi } from "vitest";
import { METAGRAPHS } from "@/src/engine/config";
import type { MonthRead } from "@/src/data/supplyMonth";
import { isBriefingNote, KIND_TIMING, timingOf } from "./keys";
import { parseNoteParams } from "./params";
import { PROMPTS, SUPPLY_WHOLE, spanWords } from "./prompts";
import { factsFor, noteSupported, readSupply, selfOrigin, type NoteReads } from "./sources";
import { warmCandidates } from "./warm";

// THE SUPPLY VIEW'S NOTE, end to end on the server (2026-12-05; the last 30 days since 2026-12-08): one
// subject (`all`), the stocks, holders and 30 days read from this deployment's own supply route and
// never from an upstream.

const NOW = Date.UTC(2026, 11, 5, 10, 0);
const NET = METAGRAPHS[0]!;
const STOCKS = { ledger: 4_000, delegated: 900, excess: 80, ledgerAt: 1, total: 3_920, circulated: 2_900, at: 2 };
const H = 3_600_000;
// The 720 hours ending at 09:00 UTC: `to` is the last global before that edge.
const END = NOW - H;
const MONTH: MonthRead = {
  from: { ordinal: 7_260_000, epoch: 2_945_000, ts: END - 720 * H - 4_000 },
  to: { ordinal: 7_510_000, epoch: 2_988_200, ts: END - 4_000 },
  tipEpoch: 2_988_260,
  hours: 720,
  measured: 720,
  measuredFees: 2,
  fees: { byNet: { [NET.id]: 2 }, unlisted: 0, transfers: 0 },
};
const reads = (over: Partial<NoteReads> = {}): NoteReads => ({
  span: async () => { throw new Error("not read"); },
  geoDays: async () => { throw new Error("not read"); },
  chainReads: async () => ({}),
  supply: async () => ({ stocks: STOCKS, holders: null, month: MONTH }),
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("the Supply note's source", () => {
  it("is one note: `all`, no network's and no other span", () => {
    expect(noteSupported("supply", "all", "hours")).toBe(true);
    expect(noteSupported("supply", NET.id, "hours")).toBe(false);
    expect(noteSupported("supply", "all", "day")).toBe(false);
    expect(parseNoteParams(new URLSearchParams({ view: "supply", subject: "dag" }), NOW)).toEqual({ view: "supply", subject: "all", span: "hours" });
  });
  it("is warmed hourly beside the chamber's notes, and carries the tour's line (its stop since 2026-12-10)", () => {
    expect(timingOf("supply", "hours", "all")).toBe(KIND_TIMING.supply);
    expect(KIND_TIMING.supply).toEqual(KIND_TIMING.data);
    expect(isBriefingNote("supply", "all", "hours")).toBe(true);
    expect(warmCandidates(["all", NET.id], []).filter((c) => c.view === "supply")).toEqual([{ view: "supply", subject: "all", span: "hours" }]);
  });
  it("builds its facts from the supply route's last 30 days and stocks, spanning the 30 days' hour edges", async () => {
    let windowRead = false;
    const out = (await factsFor("supply", "all", "hours", NOW, reads({ dataWindow: async () => { windowRead = true; throw new Error("not read"); } })))!;
    const said = out.facts.map((f) => `${f.label}: ${f.text}`);
    expect(said).toEqual(expect.arrayContaining([
      "$DAG issued in the last 30 days: 7.11",
      "$DAG removed in fees in the last 30 days: 2",
      `${NET.name} fees in the last 30 days, in $DAG: 2`,
      "The supply, in $DAG: 4K",
      "Span length: 30 days",
    ]));
    // No holder pass, no locked set read: the cut is not stated (Locked is the locked set's balances).
    expect(said.some((l) => l.startsWith("Liquid share"))).toBe(false);
    expect(out.spanTo).toBe(END);
    expect(out.spanFrom).toBe(END - 720 * H);
    expect(out.label).toBe(SUPPLY_WHOLE);
    expect(out.subjectName).toBeUndefined();
    expect(spanWords("supply", "hours", out.spanFrom, out.spanTo)).toBe("the last 30 days");
    // The live window is the Data blocks note's, never this one's.
    expect(windowRead).toBe(false);
  });
  it("writes no note without a supply reading, its 30 days or the reader", async () => {
    expect(await factsFor("supply", "all", "hours", NOW, reads({ supply: async () => null }))).toBeNull();
    expect(await factsFor("supply", "all", "hours", NOW, reads({ supply: async () => ({ stocks: STOCKS, holders: null }) }))).toBeNull();
    expect(await factsFor("supply", "all", "hours", NOW, reads({ supply: undefined }))).toBeNull();
  });
  it("asks for fees, never a burn", () => {
    expect(PROMPTS.supply.system(SUPPLY_WHOLE)).toContain("Subject: the $DAG supply.");
    expect(PROMPTS.supply.question).toMatch(/never write burn or burned/);
  });
});

describe("readSupply — this deployment's own supply route, never L0", () => {
  it("asks the site's origin in production and the local port otherwise", () => {
    expect(selfOrigin({ VERCEL_ENV: "production" })).toBe("https://dagvisualizer.io");
    expect(selfOrigin({})).toBe("http://localhost:3000");
    expect(selfOrigin({ VERCEL_ENV: "preview", PORT: "3100" })).toBe("http://localhost:3100");
  });
  it("reads the stocks, the holders and the 30 days off the route's answer, and a bad answer is no reading", async () => {
    const answer = (body: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));
    answer({ stocks: STOCKS, holders: null, month: MONTH });
    expect(await readSupply("http://x")).toEqual({ stocks: STOCKS, holders: null, month: MONTH });
    // A malformed or absent month is none: the reading stands, and the note is not written.
    answer({ stocks: STOCKS, holders: null, month: { ...MONTH, hours: "720" } });
    expect(await readSupply("http://x")).toEqual({ stocks: STOCKS, holders: null });
    answer({ stocks: STOCKS, holders: null });
    expect(await readSupply("http://x")).toEqual({ stocks: STOCKS, holders: null });
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("http://x/api/live/supply");
    answer({ stocks: { ledger: "4" } });
    expect(await readSupply("http://x")).toBeNull();
    answer({ stocks: STOCKS }, false);
    expect(await readSupply("http://x")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await readSupply("http://x")).toBeNull();
  });
});
