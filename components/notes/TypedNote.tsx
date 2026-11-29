"use client";

import { Fragment, useEffect, useLayoutEffect, useState } from "react";
import { TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { noteParagraphs } from "@/src/data/noteParagraphs";
import { paragraphMark, type ParagraphMark } from "@/src/data/noteMarks";
import type { NoteNamed } from "@/src/data/noteTypes";
import { identityHudCss } from "@/src/palette/identity";
import { COUNTRY_ICON, PROVIDER_ICON } from "@/components/icons";
import NoteText from "./NoteText";
import { typedLength } from "./typedNote";

/** A NOTE, WRITTEN IN (`typedNote.ts`), one component for the AI card and the cards' notes. Only a note
 *  the reader watched arrive is typed (`waited`): one already held appears at once, as does any
 *  note under reduced motion. While it types, the unwritten rest stands invisibly in the same run,
 *  so the card takes its final height once and never grows per letter; a screen reader gets the
 *  whole text at once. Model text renders as React text only, like every note surface. */
/** Notes already written in: folding a card and opening it again shows the note, it does not retype it. */
const TYPED = new Set<string>();

export default function TypedNote({ text, waited, always, slow, paragraphs, shape, className }: {
  text: string;
  waited?: boolean;
  /** Types whatever came before: the Briefing's words are a performance, not a note arriving, and
   *  each stop remounts this, which the card's once-only memory would read as already written. */
  always?: boolean;
  /** Stretches the typing clock (`typeDuration`); the Briefing's words type slower than a note. */
  slow?: number;
  /** A HEADLINE, THEN PARAGRAPHS (`noteParagraphs`, user 2026-11-29): the first sentence in the
   *  wrapper's ink, each further one its own paragraph a step dimmer. The AI card's; the Briefing's
   *  caption is one line and stays one paragraph. */
  paragraphs?: boolean;
  /** THE NOTE'S SHAPE (user, 2026-11-29, options 2 + 3 of `gate-note-shape`): with `paragraphs`, the
   *  figures, subjects and change stand out of the words (`NoteText marks`) and each paragraph wears
   *  a mark in a narrow gutter for what it is about (`paragraphMark`) — the headline the view's own
   *  icon, a change its direction, else the country, provider or network it names. */
  shape?: { subjects: readonly NoteNamed[]; lead: LucideIcon };
  className?: string;
}) {
  const [shown, setShown] = useState<number | null>(null);
  // Before paint, so the finished text never flashes ahead of the first letter.
  useLayoutEffect(() => {
    const type = (always || (waited && !TYPED.has(text))) && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    TYPED.add(text);
    setShown(type ? 0 : null);
    // A note is typed when it arrives, not when `waited` next changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const typing = shown != null;
  useEffect(() => {
    if (!typing) return;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const n = typedLength(now - start, text.length, slow);
      if (n >= text.length) return setShown(null);
      setShown(n);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [typing, text, slow]);
  if (paragraphs) {
    const parts = noteParagraphs(text);
    // The typing clock counts the note's characters; each paragraph takes its share in order.
    let before = 0;
    return (
      <div className={className}>
        {parts.map((part, i) => {
          const upto = shown == null ? null : Math.max(0, Math.min(part.length, shown - before));
          before += part.length + 1;
          const marks = shape ? { subjects: shape.subjects } : undefined;
          const words = (
            <p className={cn("m-0", i > 0 && "text-foreground-dim", !shape && i > 0 && "mt-2")}>
              {upto == null ? (
                <NoteText text={part} marks={marks} />
              ) : (
                <>
                  {/* The rest stands invisibly IN ITS FINAL WEIGHTS (review): a plain tail beside bold
                      typed figures re-wrapped the line each time a figure arrived. */}
                  <span aria-hidden><NoteText text={part} upto={upto} marks={marks} /><span className="invisible">{marks ? <NoteText text={part} from={upto} marks={marks} /> : part.slice(upto)}</span></span>
                  <span className="sr-only">{part}</span>
                </>
              )}
            </p>
          );
          if (!shape) return <Fragment key={i}>{words}</Fragment>;
          return (
            <div key={i} className={cn("grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2", i > 0 && "mt-2")}>
              <ParagraphGlyph mark={paragraphMark(part, i, shape.subjects)} lead={shape.lead} />
              {words}
            </div>
          );
        })}
      </div>
    );
  }
  if (shown == null) return <p className={className}><NoteText text={text} /></p>;
  return (
    <p className={className}>
      {/* The rest stands invisible in the same run, so what is written never moves: a centred line
          does not re-centre on each letter, and every line wraps where it will end up. */}
      <span aria-hidden><NoteText text={text} upto={shown} /><span className="invisible">{text.slice(shown)}</span></span>
      <span className="sr-only">{text}</span>
    </p>
  );
}

/** A paragraph's mark, centred on its first line, IN THE ACCENT (user, 2026-11-29: "make the icons
 *  cyan, unless colour coded by the network") — every mark but a network's, which wears its identity
 *  dot. A change's direction is the arrow's shape; a plain paragraph a small dot. */
function ParagraphGlyph({ mark, lead: Lead }: { mark: ParagraphMark; lead: LucideIcon }) {
  const box = "flex h-[1lh] items-center justify-center";
  const icon = "size-3.5 flex-none";
  switch (mark.kind) {
    case "lead":
      return <span className={box} aria-hidden><Lead className={cn(icon, "text-primary")} /></span>;
    case "rise":
      return <span className={box} aria-hidden><TrendingUp className={cn(icon, "text-primary")} /></span>;
    case "fall":
      return <span className={box} aria-hidden><TrendingDown className={cn(icon, "text-primary")} /></span>;
    case "country":
      return <span className={box} aria-hidden><COUNTRY_ICON className={cn(icon, "text-primary")} /></span>;
    case "provider":
      return <span className={box} aria-hidden><PROVIDER_ICON className={cn(icon, "text-primary")} /></span>;
    case "net":
      return <span className={box} aria-hidden><span className="size-2 rounded-full" style={{ background: identityHudCss(mark.id) }} /></span>;
    default:
      return <span className={box} aria-hidden><span className="size-1 rounded-full bg-primary" /></span>;
  }
}
