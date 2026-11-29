import { noteSegments } from "@/src/data/noteNames";
import type { NoteNamed } from "@/src/data/noteTypes";

// THE SHAPE OF A NOTE'S WORDS (user, 2026-11-29: "the gate AI card paragraphs look better but I still
// feel something is missing", then options 2 and 3 of `gate-note-shape` combined): the figures, the
// subjects and the measured change stand out of the sentence, and each paragraph is marked by what
// it is about. The model's words are never changed: code finds these AFTER the note is written, as
// it finds the network names (`noteNames.ts`), and every segment is the note's own characters, so
// the segments always join back to the text. Pure.

export type NoteMarkKind = "net" | "subject" | "figure" | "change";

export interface NoteMark {
  text: string;
  kind: NoteMarkKind | null;
  /** A network's catalog id (`net`). */
  id?: string;
  /** A change's direction (`change`). */
  dir?: "rise" | "fall";
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const RISE = /^(?:rose|grew|climbed|increased|up|gained)$/i;
/** A MEASURED CHANGE: a verb of direction with its figure ("fell 12%", "up 85%", "rose 3x"). The
 *  verb alone ("held steady", "fell back") is no measure, so it stays plain. */
const CHANGE = String.raw`\b(?:rose|fell|grew|climbed|dropped|increased|decreased|declined|slipped|gained|lost|up|down)\s+(?:by\s+)?\d[\d,.]*\s?(?:%|x\b|times\b)`;
const MONTH = String.raw`(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?`;
/** A FIGURE: a number with its own unit sign ("43%", "7,553", "2.4K", "13x"). Not a clock time
 *  ("17:52"), not a digit inside a word ("cL1"), not the span's own number ("the last 7 days" — the chip
 *  already states the span), and no part of a date (review): a day after a month name ("May 20"), a
 *  year ("2025"), a hyphenated date ("2025-05-20"). */
const FIGURE = String.raw`(?<![\p{L}\p{N}.:,\-])(?<!\b(?:last|past)\s)(?<!\b${MONTH}\s)(?!(?:19|20)\d\d(?![\d,]))\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s?%|x\b|[KMB]\b)?(?![\p{L}\p{N}:\-])`;

function subjectRe(subjects: readonly NoteNamed[]): string | null {
  const names = [...new Set(subjects.map((s) => s.name).filter((n) => n.trim()))].sort((a, b) => b.length - a.length).map(escaped);
  return names.length ? String.raw`(?<![\p{L}\p{N}])(?:${names.join("|")})(?![\p{L}\p{N}])` : null;
}

/** The note's words, marked. Networks first (their own matcher), then, in the words around them,
 *  the subjects the writer stored, a measured change, and every other figure. */
export function markNote(text: string, subjects: readonly NoteNamed[] = []): NoteMark[] {
  const subj = subjectRe(subjects);
  const exact = new Set(subjects.map((x) => x.name));
  const re = new RegExp([subj && `(?<subject>${subj})`, `(?<change>${CHANGE})`, `(?<figure>${FIGURE})`].filter(Boolean).join("|"), "giu");
  const out: NoteMark[] = [];
  for (const seg of noteSegments(text)) {
    if (seg.id) {
      out.push({ text: seg.text, kind: "net", id: seg.id });
      continue;
    }
    let at = 0;
    for (const m of seg.text.matchAll(re)) {
      if (m.index > at) out.push({ text: seg.text.slice(at, m.index), kind: null });
      const g = m.groups!;
      // A subject in the case the writer stored it, never another (review: the pattern runs
      // case-insensitive for the change verbs, and "hetzner" is no provider's name).
      if (g.subject && exact.has(m[0])) out.push({ text: m[0], kind: "subject" });
      else if (g.subject) out.push({ text: m[0], kind: null });
      else if (g.change) out.push({ text: m[0], kind: "change", dir: RISE.test(m[0].split(/\s/)[0]!) ? "rise" : "fall" });
      else out.push({ text: m[0], kind: "figure" });
      at = m.index + m[0].length;
    }
    if (at < seg.text.length) out.push({ text: seg.text.slice(at), kind: null });
  }
  return out;
}

/** WHAT A PARAGRAPH IS ABOUT, for its mark in the gutter: the note's first sentence is its headline
 *  (the view's own mark); a paragraph stating a measured change is that change's direction; else the
 *  first subject it names — a country, a provider, a network — and else nothing in particular. */
export type ParagraphMark = { kind: "lead" } | { kind: "rise" } | { kind: "fall" } | { kind: "country" } | { kind: "provider" } | { kind: "net"; id: string } | { kind: "plain" };

export function paragraphMark(text: string, index: number, subjects: readonly NoteNamed[] = []): ParagraphMark {
  if (index === 0) return { kind: "lead" };
  const marks = markNote(text, subjects);
  const change = marks.find((m) => m.kind === "change");
  if (change) return { kind: change.dir! };
  for (const m of marks) {
    if (m.kind === "subject") return { kind: subjects.find((s) => s.name === m.text)?.kind ?? "country" };
    if (m.kind === "net") return { kind: "net", id: m.id! };
  }
  return { kind: "plain" };
}

/** The first `n` characters of the marks, for a note writing itself in. */
export function takeMarks(marks: readonly NoteMark[], n: number): NoteMark[] {
  const out: NoteMark[] = [];
  let left = n;
  for (const m of marks) {
    if (left <= 0) break;
    out.push(m.text.length <= left ? m : { ...m, text: m.text.slice(0, left) });
    left -= m.text.length;
  }
  return out;
}

/** The marks after the first `n` characters — the untyped rest of a note writing itself in, which
 *  stands invisibly in the same weights as the final text so no line re-wraps as it types (review). */
export function dropMarks(marks: readonly NoteMark[], n: number): NoteMark[] {
  const out: NoteMark[] = [];
  let skip = n;
  for (const m of marks) {
    if (skip >= m.text.length) { skip -= m.text.length; continue; }
    out.push(skip > 0 ? { ...m, text: m.text.slice(skip) } : m);
    skip = 0;
  }
  return out;
}
