import { describe, expect, it } from "vitest";
import type { NoteResponse } from "@/src/data/noteTypes";
import { BRIEFING_STOPS, LINE_MAX } from "@/src/engine/domain/briefing";
import { briefingReq, briefingWords, openingOf } from "./briefingNote";

const ok = (text: string, line?: string): NoteResponse => ({ state: "ok", text, writtenAt: 1, spanFrom: 0, spanTo: 1, days: [], ...(line ? { line } : {}) });

describe("the note a stop reads", () => {
  it("is the same note a visitor with no filter gets", () => {
    expect(briefingReq({ mode: "geo" })).toEqual({ view: "geo", subject: "all", span: null });
    expect(briefingReq({ mode: "ledger", register: "snapshots" })).toEqual({ view: "ledger", subject: "all", span: null });
    expect(briefingReq({ mode: "supply" })).toEqual({ view: "supply", subject: "all", span: null });
    expect(briefingReq({ mode: "hyper" })).toEqual({ view: "hyper", subject: "all", span: null });
    expect(briefingReq({ mode: "trend" })).toEqual({ view: "trend", subject: "dag", span: "30d" });
    // A stop that names the blocks register would read the block DAG's own note (no stop does now).
    expect(briefingReq({ mode: "ledger", register: "blocks" })).toEqual({ view: "blocks", subject: "all", span: null });
    expect(briefingReq({ mode: "ledger", register: "snapshots" })).toEqual({ view: "ledger", subject: "all", span: null });
  });

  it("exists for every stop, one note each", () => {
    for (const stop of BRIEFING_STOPS) expect(briefingReq(stop).view).toBe(stop.register === "blocks" ? "blocks" : stop.mode);
    expect(new Set(BRIEFING_STOPS.map((s) => briefingReq(s).view)).size).toBe(BRIEFING_STOPS.length);
  });

  it("a stop with no note to show says a plain sentence, the block DAG's too", () => {
    expect(briefingWords("blocks", null)).toEqual({ text: expect.any(String), ai: false });
    expect(briefingWords("blocks", null).text).not.toMatch(/\d/);
  });
});

describe("the words at a stop", () => {
  it("are the model's line when it wrote one", () => {
    expect(briefingWords("geo", ok("A long note. With more.", "A line."))).toEqual({ text: "A line.", ai: true });
  });

  it("fall back to the note's opening", () => {
    expect(briefingWords("geo", ok("A long note. With more."))).toEqual({ text: "A long note. With more.", ai: true });
  });

  it("keep the AI's mark when the note's opening has to be cut", () => {
    const w = briefingWords("hyper", ok(`${"And this sentence goes on at length ".repeat(6)}until it ends.`));
    expect(w.ai).toBe(true);
    expect(w.text.endsWith("…")).toBe(true);
  });

  it("are plain, without the AI's mark, when there is no note", () => {
    for (const res of [null, { state: "pending" }, { state: "none" }, { state: "unavailable" }] as NoteResponse[]) {
      const w = briefingWords("hyper", res);
      expect(w.ai).toBe(false);
      expect(w.text).not.toMatch(/\d/);
    }
  });
});

describe("a note's opening", () => {
  const short = "Located nodes fell 9% from 91 to 83.";

  it("does not stop inside a figure", () => {
    expect(openingOf("Each snapshot held 5.8 anchors. More.")).toBe("Each snapshot held 5.8 anchors. More.");
  });

  it("takes a note of one sentence whole", () => {
    expect(openingOf("No full stop here")).toBe("No full stop here");
  });

  it("takes the second sentence when both fit the caption", () => {
    expect(openingOf(`${short} United States dropped 9% from 34 to 31. Finland held.`)).toBe(`${short} United States dropped 9% from 34 to 31. Finland held.`);
  });

  it("stops before a sentence that would overrun it", () => {
    const long = `${"And this sentence goes on at length ".repeat(5)}until it ends.`;
    expect(openingOf(`${short} ${long}`)).toBe(short);
  });

  it("cuts a first sentence that overruns the caption, at a word, with an ellipsis", () => {
    const cut = openingOf(`${"And this sentence goes on at length ".repeat(6)}until it ends.`);
    expect(cut.length).toBeLessThanOrEqual(LINE_MAX);
    expect(cut).toMatch(/^And this sentence .*\b(And|this|sentence|goes|on|at|length)…$/);
  });

  it("leaves no comma before the ellipsis", () => {
    const cut = openingOf(`${"Twelve networks, ".repeat(10)}and more.`);
    expect(cut).toMatch(/networks…$/);
  });

  it("never cuts inside a figure", () => {
    const cut = openingOf(`${"a".repeat(120)} anchored 12,345.678 more snapshots in total.`);
    expect(cut).not.toMatch(/12,3|12,345\.\d?…/);
  });
});
