import { sentences } from "@/src/data/noteHonesty";

// A NOTE IS A HEADLINE, THEN PARAGRAPHS (user, 2026-11-29, design option 2 of `three-questions`: "the
// GateAI notes look great, but … its just a wall of text in the card"). A note is at most three
// sentences, each one finding, and the prompt opens it on the range and the main finding; so the
// layout needs no help from the model: the first sentence is the headline, every further sentence a
// paragraph of its own. Layout only — the words are the model's own, split where the gate splits
// them, and every stored note takes the shape at once (no rewrite, no `NOTES_VERSION` bump).

/** The note's paragraphs: its first sentence (the headline), then one per further sentence. */
export function noteParagraphs(text: string): string[] {
  return sentences(text.replace(/\s+/g, " "));
}
