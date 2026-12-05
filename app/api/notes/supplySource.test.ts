import { afterEach, describe, expect, it, vi } from "vitest";
import { METAGRAPHS } from "@/src/engine/config";
import type { SnapshotExact } from "@/src/data/types";
import { isBriefingNote, KIND_TIMING, timingOf } from "./keys";
import { parseNoteParams } from "./params";
import { PROMPTS, SUPPLY_WHOLE, spanWords } from "./prompts";
import { factsFor, noteSupported, readSupply, selfOrigin, type NoteReads } from "./sources";
import { warmCandidates } from "./warm";

// THE SUPPLY VIEW'S NOTE, end to end on the server (2026-12-05): one subject (`all`), the live
// window's clock, the stocks read from this deployment's own supply route and never from L0.

const NOW = Date.UTC(2026, 11, 5, 10, 0);
const NET = METAGRAPHS[0]!;
const STOCKS = { ledger: 4_000, delegated: 900, locked: 80, ledgerAt: 1, total: 3_920, circulated: 2_900, at: 2 };
const exact = { ordinal: 9, totalFee: 2e8, perMeta: { [NET.id]: { fee: 2e8 } }, blocks: [], mint: { byClass: { protocol: 300, stardust: 250, validators: 135, delegators: 315 } } } as unknown as SnapshotExact;
const reads = (over: Partial<NoteReads> = {}): NoteReads => ({
  span: async () => { throw new Error("not read"); },
  geoDays: async () => { throw new Error("not read"); },
  chainReads: async () => ({}),
  dataWindow: async () => ({ ticks: [{ ordinal: 9, rows: [] }], exact: { 9: exact }, fromMs: NOW - 25 * 60_000, toMs: NOW }),
  supply: async () => ({ stocks: STOCKS, holders: null }),
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("the Supply note's source", () => {
  it("is one note: `all` over the live window, no network's and no other span", () => {
    expect(noteSupported("supply", "all", "hours")).toBe(true);
    expect(noteSupported("supply", NET.id, "hours")).toBe(false);
    expect(noteSupported("supply", "all", "day")).toBe(false);
    expect(parseNoteParams(new URLSearchParams({ view: "supply", subject: "dag" }), NOW)).toEqual({ view: "supply", subject: "all", span: "hours" });
  });
  it("is warmed hourly beside the chamber's notes, and is no tour stop", () => {
    expect(timingOf("supply", "hours", "all")).toBe(KIND_TIMING.supply);
    expect(KIND_TIMING.supply).toEqual(KIND_TIMING.data);
    expect(isBriefingNote("supply", "all", "hours")).toBe(false);
    expect(warmCandidates(["all", NET.id], []).filter((c) => c.view === "supply")).toEqual([{ view: "supply", subject: "all", span: "hours" }]);
  });
  it("builds its facts from the window's exact reads and the supply reading, spanning the window", async () => {
    const out = (await factsFor("supply", "all", "hours", NOW, reads()))!;
    const said = out.facts.map((f) => `${f.label}: ${f.text}`);
    expect(said).toEqual(expect.arrayContaining([
      "Window end, the newest global snapshot: 10:00 UTC",
      "$DAG minted in the window: 1K",
      "$DAG paid in fees in the window: 2",
      `${NET.name} $DAG paid in fees in the window: 2`,
      "The supply, in $DAG: 4K",
      "Liquid share of the supply: 72.5%",
      "Span length: 25 minutes",
    ]));
    expect(out.label).toBe(SUPPLY_WHOLE);
    expect(out.subjectName).toBeUndefined();
    expect(spanWords("supply", "hours", out.spanFrom, out.spanTo)).toBe("the last 25 minutes");
  });
  it("writes no note without a supply reading, a window read or either reader", async () => {
    expect(await factsFor("supply", "all", "hours", NOW, reads({ supply: async () => null }))).toBeNull();
    expect(await factsFor("supply", "all", "hours", NOW, reads({ dataWindow: async () => ({ ticks: [], fromMs: null, toMs: null }) }))).toBeNull();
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
  it("reads the stocks and the holders off the route's answer, and a bad answer is no reading", async () => {
    const answer = (body: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));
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
