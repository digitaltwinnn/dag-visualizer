"use client";

import { noteSegments, takeSegments } from "@/src/data/noteNames";
import { dropMarks, markNote, takeMarks } from "@/src/data/noteMarks";
import type { NoteNamed } from "@/src/data/noteTypes";
import { identityHudCss } from "@/src/palette/identity";

/** How much of its own colour a name keeps on dark, the rest being the text's. Full colour read loud
 *  in a sentence there (user, 2026-11-01), and mixing toward the ink RAISES the contrast (worst hue 7.3
 *  to 9.2). In oklab, never oklch: a polar mix rotates the hue toward the ink's.
 *  PAPER KEEPS THE FULL COLOUR (user, same day: "in light looks even softer than before"). There the
 *  text is near-black and the mix greys a name out, so a name reads less like a name, not quieter. */
const NAME_TINT = 75;

/** A NOTE'S WORDS, with each network it names in that network's colour (`noteNames.ts`), set
 *  on the note's own lightness step (`--ident-note-l`), so every hue holds on paper. Colour only, same weight: a name is not a link
 *  here, the note's rows are where a subject is clicked. `upto` is how far a note has written itself in. */
export default function NoteText({ text, upto, from, marks }: {
  text: string;
  upto?: number;
  /** With `marks`: render only the text after this many characters (the untyped rest). */
  from?: number;
  /** THE NOTE'S SHAPE (`noteMarks.ts`, the AI card's, user 2026-11-29): the figures, the subjects the
   *  writer stored and a measured change in full ink, the figures and change bold. Absent: names alone. */
  marks?: { subjects: readonly NoteNamed[] };
}) {
  if (marks) {
    const all = markNote(text, marks.subjects);
    const shown = from != null ? dropMarks(all, from) : upto == null ? all : takeMarks(all, upto);
    return shown.map((m, i) => {
      if (m.kind === "net") return <Name key={i} id={m.id!} text={m.text} />;
      if (m.kind === "figure" || m.kind === "change") return <span key={i} className="font-semibold text-foreground tabular-nums">{m.text}</span>;
      if (m.kind === "subject") return <span key={i} className="font-medium text-foreground">{m.text}</span>;
      return m.text;
    });
  }
  const all = noteSegments(text);
  return (upto == null ? all : takeSegments(all, upto)).map((s, i) => (s.id ? <Name key={i} id={s.id} text={s.text} /> : s.text));
}

function Name({ id, text }: { id: string; text: string }) {
  const ink = identityHudCss(id);
  return (
    <span className="[--ident-l:var(--ident-note-l)]" style={{ color: `light-dark(${ink}, color-mix(in oklab, ${ink} ${NAME_TINT}%, var(--foreground)))` }}>
      {text}
    </span>
  );
}
