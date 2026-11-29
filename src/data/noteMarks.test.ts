import { describe, expect, it } from "vitest";
import { dropMarks, markNote, paragraphMark, takeMarks } from "@/src/data/noteMarks";
import type { NoteNamed } from "@/src/data/noteTypes";

const SUBJECTS: NoteNamed[] = [
  { name: "United States", kind: "country" },
  { name: "Germany", kind: "country" },
  { name: "Hetzner Online", kind: "provider" },
];
const shape = (text: string, s = SUBJECTS) => markNote(text, s).filter((m) => m.kind).map((m) => `${m.kind}:${m.text}${m.dir ? `:${m.dir}` : ""}`);

describe("markNote — the figures, subjects and change stand out; the words are the note's own", () => {
  it("joins back to the text, whatever it marks", () => {
    const text = "The United States holds the largest country share at 43%, and Hetzner Online the largest provider share at 59%.";
    expect(markNote(text, SUBJECTS).map((m) => m.text).join("")).toBe(text);
  });
  it("marks the subjects the writer stored, and every figure with its unit sign", () => {
    expect(shape("The United States holds the largest country share at 43%, and Hetzner Online the largest provider share at 59%.")).toEqual([
      "subject:United States", "figure:43%", "subject:Hetzner Online", "figure:59%",
    ]);
    expect(shape("The network's nodes sit in 5 countries across 10 hosting providers.")).toEqual(["figure:5", "figure:10"]);
    expect(shape("averaged 7,553 per day, 2.4K at peak, 13x the week before")).toEqual(["figure:7,553", "figure:2.4K", "figure:13x"]);
  });
  it("a measured change is one mark with its direction; the verb alone is not", () => {
    expect(shape("Germany fell 12% to 23 nodes over the last 7 days.")).toEqual(["subject:Germany", "change:fell 12%:fall", "figure:23"]);
    expect(shape("averaged 7,553 per day, up 85% on the 30 days before")).toEqual(["figure:7,553", "change:up 85%:rise", "figure:30"]);
    expect(shape("Fees held steady and then fell back.")).toEqual([]);
  });
  it("leaves the span's own number, clock times and digits inside words alone", () => {
    expect(shape("over the last 7 days")).toEqual([]);
    expect(shape("Over the last 8 minutes to 17:52 UTC, the cL1 blocks")).toEqual([]);
  });
  it("leaves dates alone and matches a subject only in its stored case (review)", () => {
    expect(shape("since May 20, 2025 and on 2025-05-20 there were 12 nodes")).toEqual(["figure:12"]);
    expect(shape("germany fell 12%")).toEqual(["change:fell 12%:fall"]);
  });
  it("network names keep their own mark (noteNames), never a subject's", () => {
    expect(shape("Dor Technologies carried 215 data blocks.", [])).toEqual(["net:Dor Technologies", "figure:215"]);
  });
  it("a note written before subjects were stored still marks figures", () => {
    expect(shape("Germany fell 12% to 23 nodes.", [])).toEqual(["change:fell 12%:fall", "figure:23"]);
  });
});

describe("paragraphMark — each paragraph marked by what it is about", () => {
  it("the first sentence is the headline", () => {
    expect(paragraphMark("Germany fell 12%.", 0, SUBJECTS)).toEqual({ kind: "lead" });
  });
  it("a measured change wins, by its direction", () => {
    expect(paragraphMark("Germany fell 12% to 23 nodes.", 2, SUBJECTS)).toEqual({ kind: "fall" });
    expect(paragraphMark("Fees averaged 9, up 85% on the week before.", 1)).toEqual({ kind: "rise" });
  });
  it("else the first subject it names: a country, a provider, a network", () => {
    expect(paragraphMark("The United States holds 43%.", 1, SUBJECTS)).toEqual({ kind: "country" });
    expect(paragraphMark("Hetzner Online hosts 59%.", 1, SUBJECTS)).toEqual({ kind: "provider" });
    expect(paragraphMark("DED carried 120 data blocks.", 1)).toMatchObject({ kind: "net" });
    expect(paragraphMark("Nothing else moved.", 1)).toEqual({ kind: "plain" });
  });
});

describe("takeMarks — a note writing itself in", () => {
  it("cuts the marks at n characters, a mark mid-word keeping its kind", () => {
    const m = takeMarks(markNote("Germany fell 12%.", SUBJECTS), 10);
    expect(m.map((x) => x.text).join("")).toBe("Germany fe");
    expect(m.at(-1)!.kind).toBe("change");
  });
});

describe("dropMarks — the untyped rest, in its final weights", () => {
  it("is what takeMarks leaves, a mark cut mid-word keeping its kind", () => {
    const all = markNote("Germany fell 12% to 23.", SUBJECTS);
    const head = takeMarks(all, 10), tail = dropMarks(all, 10);
    expect(head.map((m) => m.text).join("") + tail.map((m) => m.text).join("")).toBe("Germany fell 12% to 23.");
    expect(tail[0]).toMatchObject({ text: "ll 12%", kind: "change" });
  });
});
