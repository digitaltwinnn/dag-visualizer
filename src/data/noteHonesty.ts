import type { Fact } from "@/src/data/noteTypes";

// THE HONESTY GATE FOR AI NOTES — one home. A free language model writes two or three sentences
// about measured data; rule 10 says every visual quantity comes from live data, and a sentence is
// a visual quantity. So the gate is MECHANICAL: every number the note states must be backed by a
// `Fact` the model was shown, within the precision it was written to ("12.2K" is 12,200 ± 50,
// "12,159" is ± 0.5), and a rejected note is never shown — the generator asks again or gives up.
//
// Pure: no store, react or I/O (the colocated test is the specification — rule 4).
//
// WHAT IT CHECKS, in the order the code does it:
//   · numeric tokens (12,159 · 12.2K · 1.5M · 37% · 2.5x / 2.5 times · 22 hours / 22h / 3 days / 45s)
//     and number words (one … twenty, "a dozen") against the facts' values;
//   · A PAST VALUE STANDS BESIDE ITS OWN CURRENT FIGURE (R60, R63). A number backed ONLY by a
//     pair's `from` end (`Fact.pair`: no other fact holds it at its written precision) is the
//     earlier side of a change, and its NEIGHBOUR must be that pair's `to` end: the first number
//     after it that is no other past value and no size or span (a duration, `%` or `x`, unless it
//     is one itself), else ANY such number before it (R65). "fell from 173 over 30 days to just
//     86", "86, down from 173" and "86 nodes in 12 countries, down from 173" pass; "from 173 a month ago to 9" fails ("173 is a past value;
//     the figure beside it, 9, is not its current figure 86"), and so does a current figure dealt
//     to the wrong change in a sentence listing several. No sentence form is parsed. A bare
//     number joined by to / and / or / a dash to a number with a duration, `%` or K / M / B unit
//     takes that unit ("from 20 to 45 seconds", "38 to 36%", "41.2 to 49.5K");
//   · a plain number that is a citable ratio fact's own text, exactly ("a ratio of 0.98");
//   · ratio words (doubled, tripled, quadrupled, halved, twice — "more than" tightens) against the
//     ratio facts. A sentence that NAMES a network is held to that network's own ratio fact:
//     "BioFi more than doubled" is false while "USDC.dag more than doubled" is true;
//   · ordinal rank words (second … tenth) against the rank facts;
//   · the house vocabulary (no machine / tick / L1 snapshot / feeless / decentrali- / fleet) and the dash
//     rule (no em dash, no spaced en dash or hyphen);
//   · the sentence count.
//
// WHAT IT STRIPS FIRST: the currency unit after a number ("1.2K DAG"), so it is never read as the
// DAG network; then, so they are never read as numbers: the names it is handed (they carry dots
// and digits), the layer tokens (L0, L1, cL1, dL1, L0s), and any date phrase a `date` fact holds
// ("Oct 19", "October 19, 2026", "19 Oct", "2026-10-19"), and the clock time a `time` fact holds
// ("14:05 UTC", "14:05", "2:05 PM UTC" — the same minute, in UTC). A date or time NO fact holds is
// left in, and its digits then have to back themselves as numbers — which they cannot.
//
// DIRECTION: a sentence with a falling verb (fell, dropped, down, slowed ...) reads a `%` against a
// ratio as (1-r)*100 only; a rising verb (rose, grew, up, climbed ...) as (r-1)*100 or r*100; with
// neither, or both, all three stay allowed. A sentence that names networks cites only
// their ratio facts; one that names none cites the subject's own (`subject`, R39), or, for the
// whole network, only ratio facts whose label names no network. Names match as whole tokens.
//
// KNOWN LIMITS, stated rather than hidden: direction is read from the sentence's verbs, not from
// which number the verb governs, and a duration is matched only against `duration`
// facts, so a count of days has to arrive as seconds. A pair's figures are bound to EACH OTHER,
// not to the words around them: the subject the sentence names ("Finland fell from 66 to 33" on
// Germany's pair), the verb's direction ("rose from 66 to 33") and the order of the ends ("rose
// from 86 to 173": 173's neighbour is 86) are not checked. A sentence of two CURRENT figures
// ("from 38% to 11%") has no past value to hold, and a past value that coincides with some other
// current fact is read as current. The BACKWARD scan is weaker than the forward one (R65): a past
// value with nothing current after it is satisfied by its current figure anywhere before it, so a
// figure standing between the two may read as the one that changed ("the fleet has 86 nodes and
// Germany 33, down from 173" passes on the fleet's pair), and a current figure two pairs share
// satisfies either ("Germany has 19 nodes, the US 33, down from 66" with both at 33). Adjacency
// still costs some honest forms a retry: ends coordinated ("from 67 and 58 to 33 and 27").
//
// WHO MOVED (`actors`, 2026-11-27): inside one network's note, the names of who did the moving —
// Digital Evidence's organisations. A `%` or `x` from a share or a change fact labelled with an actor
// stands only in a sentence naming that actor ("Gate AI's batches rose 100%" on Open Poker's change
// fails), and a sentence naming an actor cites only that actor's shares and changes, so a sentence
// that also states the network's own change beside it is asked again. Plain COUNTS are not scoped:
// "Gate AI sent 96 a day" on Open Poker's 96 passes, the gate's standing limit for counts. With no
// actors (every other note) nothing here applies.

export type NoteCheck = { ok: true } | { ok: false; reasons: string[] };

const MONTHS = [
  ["jan", "january"], ["feb", "february"], ["mar", "march"], ["apr", "april"], ["may", "may"],
  ["jun", "june"], ["jul", "july"], ["aug", "august"], ["sep", "september"], ["oct", "october"],
  ["nov", "november"], ["dec", "december"],
] as const;

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, "a dozen": 12,
};
// Word boundaries both sides, so "none", "someone", "often" and "tone" produce no token.
const NUMBER_WORD_RE = new RegExp(`\\b(?:${Object.keys(NUMBER_WORDS).join("|")})\\b`, "gi");

const LAYER_RE = /\b[cd]?L[01]s?\b/g;
// `\b` at the START only: "ticks" and "machines" are the words banned, "sticky" is not "tick".
const BANNED_RE = /\bmachine|\btick|\bL1 snapshot|\bfeeless|\bdecentrali|\bfleet|\blocated nodes|\b(?:grew|gained|lost|rose|fell|dropped|shrank)(?: the)? most\b|\b(?:is|are) shown\b|\bsignificant/gi;
// QUANTITY WORDS THE GATE CANNOT CHECK fail closed: with no token produced, nothing would be
// compared and "Thirty networks" or "BioFi grew threefold" would pass unread. The ratio words it
// DOES check (doubled, tripled, quadrupled, halved, twice) are exempted by `unverifiable`.
const UNVERIFIABLE_RE =
  /\b(?:thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|billions?|dozens|half|halves|quarters?)\b|\b\w+fold\b|\b(?:doubl|tripl|quadrupl|halv)\w*|(?<!\ba )\bdozen\b/gi;
const CHECKED_RATIO_WORDS = new Set(["doubled", "tripled", "quadrupled", "halved"]);
function unverifiable(s: string): string[] {
  return [...s.matchAll(UNVERIFIABLE_RE)].map((m) => m[0]).filter((w) => !CHECKED_RATIO_WORDS.has(w.toLowerCase()));
}
const DASH_RE = /—|\s[–-]\s/;
const DASH_CLAUSE_RE = /\s*—\s*|\s+[–-]\s+/g;

/** The house words a sentence may not use (machine, tick, L1 snapshot, feeless, decentrali-, fleet —
 *  the whole network is "the network", user 2026-10-29 — and located nodes, just nodes), as
 *  written. The gate fails on any; text written by people and shown to the model beside the facts
 *  (a network's catalog blurb) is cleaned with the same list, so the model is not handed a word
 *  the gate would then reject. */
export function bannedWords(s: string): string[] {
  return [...s.matchAll(BANNED_RE)].map((m) => m[0]);
}

/** A dash used as punctuation (an em dash, or a spaced en dash or hyphen) turned into the comma
 *  the house voice uses instead; a joining hyphen is left alone. */
export function undash(s: string): string {
  return s.replace(DASH_CLAUSE_RE, ", ");
}

// A numeric token: digits with thousands commas and decimals, then an optional unit. A single
// letter unit must stand alone (22h, 12.2K, 45s) so "3rd" or "2nd" stay plain numbers.
const TOKEN_RE =
  /(?<![\w.])(\d+(?:,\d{3})*(?:\.\d+)?)(?:(%|×|(?:x|[hdms]|[kb])(?![a-z]))|\s*percent\b|\s+(times|hours?|hrs?|days?|minutes?|mins?|seconds?|secs?)\b)?/gi;

type Cls = "plain" | "pct" | "x" | "dur";
/** A written number: its text, class, value and half-unit tolerance, what its unit multiplies by
 *  (`scale`: seconds for a duration, a magnitude for K / M / B, else 1), and where it sits. */
interface Tok { raw: string; cls: Cls; value: number; tol: number; scale: number; at: number; end: number }

const UNIT_SECONDS: Record<string, number> = { h: 3600, d: 86400, m: 60, s: 1 };
const MAGNITUDE: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, b: 1e9, B: 1e9 };

function tokens(s: string): Tok[] {
  const out: Tok[] = [];
  for (const m of s.matchAll(TOKEN_RE)) {
    const written = m[1].replace(/,/g, "");
    const n = parseFloat(written);
    const dot = written.indexOf(".");
    const half = 0.5 * Math.pow(10, -(dot < 0 ? 0 : written.length - dot - 1));
    const unit = m[2] ?? m[3] ?? (/percent/i.test(m[0]) ? "%" : "");
    const raw = m[0].trim();
    const pos = { at: m.index, end: m.index + m[0].length };
    if (unit === "%" || /^percent$/i.test(unit)) out.push({ raw, cls: "pct", value: n, tol: half, scale: 1, ...pos });
    else if (unit === "×" || /^(x|times)$/i.test(unit)) out.push({ raw, cls: "x", value: n, tol: half, scale: 1, ...pos });
    else if (MAGNITUDE[unit]) out.push({ raw, cls: "plain", value: n * MAGNITUDE[unit], tol: half * MAGNITUDE[unit], scale: MAGNITUDE[unit], ...pos });
    else if (unit) {
      const secs = UNIT_SECONDS[unit.toLowerCase().charAt(0)];
      out.push({ raw, cls: "dur", value: n * secs, tol: half * secs, scale: secs, ...pos });
    } else out.push({ raw, cls: "plain", value: n, tol: half, scale: 1, ...pos });
  }
  return out;
}

/** Which way a sentence says a quantity moved, so a `%` is read in that direction only. */
type Dir = "rise" | "fall" | "none";
const FALL_RE = /\b(fell|fall|falls|dropped|drop|declined|decline|decreased|decrease|down|lower|slowed|shrank)\b/i;
const RISE_RE = /\b(rose|rise|rises|grew|grow|increased|increase|up|higher|climbed)\b/i;
function direction(s: string): Dir {
  const fall = FALL_RE.test(s), rise = RISE_RE.test(s);
  return fall && !rise ? "fall" : rise && !fall ? "rise" : "none";
}

/** The values a fact can honestly back for each way of writing a number. `ratios` is the set of
 *  ratio facts THIS sentence may cite (see `checkNote`), not every ratio fact there is. */
function candidates(f: Fact, cls: Cls, ratios: readonly Fact[], dir: Dir): number[] {
  const isRatio = f.kind === "ratio" && ratios.includes(f);
  switch (cls) {
    case "plain": return f.kind === "count" || f.kind === "amount" ? [f.value] : [];
    case "pct":
      // A change fact backs its percentage only beside a verb going its way (or none at all).
      if (f.kind === "share") return (f.move === "up" && dir === "fall") || (f.move === "down" && dir === "rise") ? [] : [f.value * 100];
      if (!isRatio) return [];
      return dir === "fall" ? [(1 - f.value) * 100]
        : dir === "rise" ? [(f.value - 1) * 100, f.value * 100]
        : [(f.value - 1) * 100, (1 - f.value) * 100, f.value * 100];
    // A MULTIPLE CHANGE FACT ("13x", `changeMultiple`) is a change, read like a share: never scoped
    // by the names (its label carries the current figure's, which may name none or "$DAG"), and
    // only beside a verb going its way.
    case "x":
      if (f.move) return (f.move === "up" && dir === "fall") || (f.move === "down" && dir === "rise") ? [] : [f.value];
      return isRatio ? [f.value] : [];
    case "dur": return f.kind === "duration" ? [f.value] : [];
  }
}

/** Does the written number `t` say the value `v`, at the precision it was written to? A WRITTEN
 *  ZERO says "none", which only a measured zero backs: its half-unit tolerance would otherwise let
 *  0 pass against a quiet network's 0.03 a day. */
function near(t: Tok, v: number): boolean {
  const zero = t.cls === "plain" && t.value === 0;
  return zero ? v === 0 : Math.abs(v - t.value) <= t.tol + 1e-9 * Math.max(1, Math.abs(v));
}

/** A move verb directly on a bare decimal ("rose 14.03"): a ratio can be quoted, never moved by. */
const MOVED_BY_RE = /\b(rose|fell|grew|climbed|dropped|increased|decreased|declined|slipped)\s+(\d+\.\d+)(?![\d%x]|\s*times)/gi;

function backed(t: Tok, facts: readonly Fact[], ratios: readonly Fact[], dir: Dir): boolean {
  // A RATIO QUOTED AS WRITTEN ("a ratio of 0.98"): a plain number backs itself only when it IS the
  // text of a ratio fact this sentence may cite, character for character (R33).
  if (t.cls === "plain" && ratios.some((f) => f.text === t.raw)) return true;
  return facts.some((f) => says(t, f, ratios, dir));
}

// A PAST VALUE STANDS BESIDE ITS OWN CURRENT FIGURE (R60, R63). A number the facts back ONLY as a
// pair's `from` end (no fact other than a `from` end holds it at its written precision) is the
// earlier side of a change. Its NEIGHBOUR must be that pair's `to` end: the first number after it
// that is neither another past value nor a size or span (a duration, a `%`, an `x`, unless the
// past value is one itself), else, when none follows, ANY such number before it (R65: "86 nodes
// in 12 countries, down from 173"; "to 33 and 27, from 67 and 58"). No sentence form is parsed: "fell from 173 over 30 days to just 86"
// passes and "from 173 a month ago to 9" fails on 9, whatever words sit between. Co-occurrence
// alone (R60) let any current figure in the sentence satisfy any past value, so a sentence
// listing several changes could deal the current figures to the wrong ones (re-review N1).

/** Does the written number `t` say what fact `f` holds (the one-fact rule's comparison)? */
function says(t: Tok, f: Fact, ratios: readonly Fact[], dir: Dir): boolean {
  return candidates(f, t.cls, ratios, dir).some((v) => near(t, v));
}

const TO_NEXT_RE = /^\s*(?:\p{L}+\s+){0,3}to\s+\d/iu;

/** Why the past value `toks[i]` fails, or null when its neighbour is its pair's current figure.
 *  `past[k]` says whether `toks[k]` is itself a past value. */
function pastReason(i: number, s: string, toks: readonly Tok[], past: readonly boolean[], facts: readonly Fact[], ratios: readonly Fact[], dir: Dir): string {
  const t = toks[i]!;
  const nows = facts
    .filter((f) => f.pair?.end === "from" && says(t, f, ratios, dir))
    .map((f) => facts.find((g) => g.pair?.key === f.pair!.key && g.pair.end === "to"));
  const now = nows.find((g) => g);
  if (!now) return `${t.raw} is a past value with no current figure`;
  // A size or a span is no end: "down 50%" or "over 30 days" between the two is skipped.
  const qualifies = (u: Tok, k: number) => k !== i && !past[k] && (u.cls === t.cls || u.cls === "plain");
  const isNow = (u: Tok) => nows.some((g) => g && says(u, g, ratios, dir));
  // WRITTEN CURRENT FIGURE FIRST ("averaged 7,478, up from 4,021, and nodes fell from 163 to 87"): the
  // figure just before it is its own, and no "to" hands it another. What follows is another clause.
  const before = toks.slice(0, i).findLastIndex((u, k) => qualifies(u, k));
  if (before >= 0 && isNow(toks[before]!) && !TO_NEXT_RE.test(s.slice(t.end))) return "";
  const after = toks.findIndex((u, k) => k > i && qualifies(u, k));
  // Nothing current follows: its current figure may stand ANYWHERE before it (R65), and the reason
  // names the nearest figure there.
  const ends = after >= 0 ? [after] : toks.map((_, k) => i - 1 - k).filter((k) => k >= 0 && qualifies(toks[k]!, k));
  if (!ends.length) return `${t.raw} is a past value; its current figure ${now.text} is not in the sentence`;
  return ends.some((k) => isNow(toks[k]!)) ? "" : `${t.raw} is a past value; the figure beside it, ${toks[ends[0]!]!.raw}, is not its current figure ${now.text}`;
}

// A SHARED UNIT. "from 20 to 45 seconds", "38 to 36%" and "41.2 to 49.5K" write the unit once: a
// bare number joined by to / and / or / a dash to a number with a duration, `%` or K / M / B unit
// takes that unit (N2: the magnitude too).
const JOIN_RE = /^\s*(?:to|and|or|–|-)\s*$/i;
const UNIT_GIVER = (u: Tok) => u.cls === "dur" || u.cls === "pct" || (u.cls === "plain" && u.scale !== 1);
function sharedUnits(s: string, toks: readonly Tok[]): Tok[] {
  return toks.map((t, i) => {
    const u = toks[i + 1];
    if (!u || t.cls !== "plain" || !/^[\d,.]+$/.test(t.raw) || !UNIT_GIVER(u)) return t;
    if (!JOIN_RE.test(s.slice(t.end, u.at))) return t;
    return { ...t, cls: u.cls, value: t.value * u.scale, tol: t.tol * u.scale, scale: u.scale };
  });
}

// RATIO WORDS. `ok` is the bare word's floor; `more` is "more than <word>", which must clear the
// word's own mark rather than sit at its floor.
const RATIO_WORDS: Record<string, { ok: (r: number) => boolean; more: (r: number) => boolean }> = {
  doubled: { ok: (r) => r >= 1.95, more: (r) => r > 2 },
  tripled: { ok: (r) => r >= 2.95, more: (r) => r > 3 },
  quadrupled: { ok: (r) => r >= 3.95, more: (r) => r > 4 },
  halved: { ok: (r) => r > 0 && r <= 0.55, more: (r) => r > 0 && r < 0.5 },
  twice: { ok: (r) => r >= 1.9 && r <= 2.1, more: (r) => r > 2 },
};
const RATIO_WORD_RE = /\b(more than )?(doubled|tripled|quadrupled|halved|twice)\b/gi;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One regex for every name, longest first so "Hetzner Online GmbH" wins over "Hetzner". Lookarounds
 *  instead of `\b`, because a name may start or end on a non-word character. A name is a whole
 *  TOKEN: a dot joins words the way a letter does ("dag" is not named inside "USDC.dag"), and a
 *  name never matches inside a longer word ("Niger" is not "Nigeria"). */
function nameRe(names: readonly string[]): RegExp | null {
  const live = names.filter((n) => n.trim()).sort((a, b) => b.length - a.length).map(escape);
  return live.length ? new RegExp(`(?<![\\w.])(?:${live.join("|")})(?![\\w]|\\.\\w)`, "gi") : null;
}

/** Does `text` name `name`, as a whole token (case-insensitive)? The one test for both a sentence
 *  naming a network and a fact's label carrying it. */
function hasName(text: string, name: string): boolean {
  const re = name.trim() ? nameRe([name]) : null;
  return re ? new RegExp(re.source, "i").test(text) : false;
}

// THE CURRENCY. "1.2K DAG per day" prices an amount: DAG after a number is the UNIT, not the
// network, so it is dropped (the number stays) before any name is read. Left in, it named the DAG
// core, and a sentence about the hypergraph's own fees could cite no ratio of its own.
const DAG_UNIT_RE = /(\d(?:[\d,.]*\d)?(?:\s*[kKMB](?![a-z]))?)\s*\$?DAG\b/g;

// ORDINAL RANK WORDS ("the third biggest network") are numbers too: each must match a rank fact
// (a count whose label says "rank") or a fact whose label carries the same word ("(second biggest
// country)"). "first" is not read: it is the notable-day sense ("its first snapshot") far more than
// a rank, and rank one is written "biggest". A time unit ("1 second", "per second") and the
// indefinite "a second" (another) are not ranks.
const ORDINALS: Record<string, number> = {
  second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
};
const ORDINAL_RE = new RegExp(`(?<!\\d\\s*|\\bper\\s+)\\b(${Object.keys(ORDINALS).join("|")})\\b`, "gi");
const A_SECOND_RE = /\ba\s+$/i;
function rankBacked(word: string, facts: readonly Fact[]): boolean {
  const n = ORDINALS[word.toLowerCase()];
  return facts.some((f) => (f.kind === "count" && /\brank\b/i.test(f.label) && f.value === n) || hasName(f.label, word));
}

function datePhrases(facts: readonly Fact[]): RegExp[] {
  const out: RegExp[] = [];
  for (const f of facts) {
    if (f.kind === "time") {
      // A clock time is UTC (`fact`'s "time"): its 24-hour form, the hour with or without a leading
      // zero, or the 12-hour form in the fact's OWN half of the day (a 14:05 fact backs "2:05 PM",
      // never "2:05 AM"; a 00:30 fact "12:30 AM", never "PM" — review M1), each with an optional
      // "UTC" after it. The 24-hour form takes no meridiem after it, or "12:30" and "9:00" would back
      // either half. No seconds: the fact states its minute ("14:05 UTC"), so a ":ss" after it is a
      // figure no fact holds, and the lookahead leaves it to be checked as numbers.
      const d = new Date(f.value);
      const h = d.getUTCHours();
      const mm = String(d.getUTCMinutes()).padStart(2, "0");
      const h12 = h % 12 === 0 ? 12 : h % 12;
      const half = h < 12 ? "a" : "p";
      const utc = "(?:\\s*UTC)?";
      out.push(
        new RegExp(`(?<![\\d:])0?${h}:${mm}${utc}(?![\\d:]|\\s*[ap]\\.?m\\b)`, "gi"),
        new RegExp(`(?<![\\d:])${h12}:${mm}\\s*${half}\\.?m\\.?${utc}(?!\\w)`, "gi"),
      );
      continue;
    }
    if (f.kind !== "date") continue;
    const d = new Date(f.value);
    const [short, long] = MONTHS[d.getUTCMonth()];
    const mon = short === "sep" ? "(?:sept?|september)" : `(?:${short}|${long})`;
    const day = String(d.getUTCDate());
    const year = `(?:,?\\s+${d.getUTCFullYear()})?`;
    const ord = "(?:st|nd|rd|th)?";
    const iso = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
    out.push(
      new RegExp(`\\b${mon}\\.?\\s+${day}${ord}(?!\\d)${year}`, "gi"),
      new RegExp(`(?<![\\d,.])${day}${ord}\\s+${mon}\\b${year}`, "gi"),
      new RegExp(iso, "g"),
    );
  }
  return out;
}

/** Sentences, split on `.`/`!`/`?` before whitespace or the end — except a dot inside a name. The
 *  one splitter: the gate counts a note's sentences with it, and the AI card lays a note out by it
 *  (`noteParagraphs`), so the two never disagree about what a sentence is. */
export function sentences(text: string, nameRegex: RegExp | null = null): string[] {
  const spans: [number, number][] = [];
  if (nameRegex) for (const m of text.matchAll(nameRegex)) spans.push([m.index, m.index + m[0].length]);
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(/[.!?]+(?=\s|$)/g)) {
    if (spans.some(([a, b]) => m.index >= a && m.index < b)) continue;
    out.push(text.slice(from, m.index + m[0].length));
    from = m.index + m[0].length;
  }
  out.push(text.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

export interface CheckOptions {
  /** At most this many sentences (default 3). */
  maxSentences?: number;
  /** At least this many words: a note's floor, unset for a caption, which is a short clause. */
  minWords?: number;
  /** The SUBJECT's display name when it is one network or one country (R39): a sentence naming
   *  no one ("Its snapshots rose by 37%") speaks of the subject, so it cites the ratio facts whose
   *  label carries this name. Absent for the whole network (`all` / `dag`), whose own ratios are
   *  the unattributed ones. */
  subject?: string;
  /** ACTORS (2026-11-27): names, inside a network's note, of who did something — Digital Evidence's
   *  organisations. A `%` or `x` from a share or a change fact whose label names an actor is backed
   *  only in a sentence naming that actor, and a sentence naming an actor backs its `%` and `x` only
   *  by facts labelled with it. Absent or empty, nothing changes. */
  actors?: readonly string[];
}

export function checkNote(
  written: string,
  facts: readonly Fact[],
  names: readonly string[],
  opts?: CheckOptions,
): NoteCheck {
  const reasons: string[] = [];
  const maxSentences = opts?.maxSentences ?? 3;
  const subject = opts?.subject?.trim() ? opts.subject : null;
  const text = written.replace(DAG_UNIT_RE, "$1");
  const nameRegex = nameRe(names);
  const stripNames = (s: string) => (nameRegex ? s.replace(nameRegex, " ") : s);
  const dates = datePhrases(facts);

  if (!text.trim()) return { ok: false, reasons: ["the note is empty"] };

  if (opts?.minWords && text.trim().split(/\s+/).length < opts.minWords) reasons.push("a fragment, not a sentence");

  const bare = stripNames(text);
  for (const w of bannedWords(bare)) reasons.push(`banned word "${w}"`);
  for (const w of unverifiable(bare)) reasons.push(`unverifiable quantity word: ${w}`);
  if (DASH_RE.test(bare)) reasons.push("contains a dash used as punctuation");

  const parts = sentences(text, nameRegex);
  if (parts.length > maxSentences) reasons.push(`${parts.length} sentences, at most ${maxSentences}`);

  const ratios = facts.filter((f) => f.kind === "ratio");
  const actors = opts?.actors?.filter((a) => a.trim()) ?? [];
  for (const sentence of parts) {
    // Names first: the ratio words below are held to the networks the sentence names.
    const named = names.filter((n) => hasName(sentence, n));
    // WHO MOVED (`actors`): a share or a change is one actor's, and only a sentence naming it may cite it.
    const actorsNamed = actors.filter((a) => hasName(sentence, a));
    const factsHere = actors.length
      ? facts.filter((f) => {
          if (f.kind !== "share" && !f.move) return true;
          const of = actors.filter((a) => hasName(f.label, a));
          return actorsNamed.length ? of.some((a) => actorsNamed.includes(a)) : of.length === 0;
        })
      : facts;
    let s = stripNames(sentence).replace(LAYER_RE, " ");
    for (const re of dates) s = s.replace(re, " ");

    // ONE RULE for `%`, `x` and ratio words: a sentence that names networks may cite only the ratio
    // facts whose label names one of them; a sentence that names none speaks of the SUBJECT (R39):
    // a network's or a country's own ratios carry its name, the whole network's are the ones whose
    // label names no one. Never a ratio of a network the sentence does not mean.
    const labelHas = (f: Fact, ns: readonly string[]) => ns.some((n) => hasName(f.label, n));
    const own = named.length ? ratios.filter((f) => labelHas(f, named))
      : subject ? ratios.filter((f) => labelHas(f, [subject]))
      : ratios.filter((f) => !labelHas(f, names));
    const dir = direction(s);
    // THE ACTOR RULE, NAMED IN THE RETRY (final review, 2026-11-27): a figure this sentence may not
    // cite only because it belongs to another actor (an organisation's share or change, or the
    // network's own beside an organisation) is told where it goes, so the second answer can move it
    // rather than drop it. Null when no actor's fact backs it either.
    const actorReason = (t: Tok): string | null => {
      if (!actors.length) return null;
      const f = facts.find((g) => !factsHere.includes(g) && (g.kind === "share" || g.move) && says(t, g, ratios, dir));
      if (!f) return null;
      const word = f.move ? "change" : "share";
      const of = actors.find((a) => hasName(f.label, a));
      return of
        ? `"${t.raw}" is ${of}'s ${word}: say it in a sentence about ${of} alone`
        : `"${t.raw}" is the network's own ${word}: say it in a sentence of its own, never beside an organisation`;
    };

    const digits = s.replace(NUMBER_WORD_RE, (w) => ` ${NUMBER_WORDS[w.toLowerCase()]} `);
    const toks = sharedUnits(digits, tokens(digits));
    // Every number to a CURRENT fact (any fact but a pair's `from` end); one that only a `from` end
    // backs is a past value, and its neighbour must be its pair's `to` end (R60, R63).
    const current = factsHere.filter((f) => f.pair?.end !== "from");
    const isCurrent = toks.map((t) => backed(t, current, own, dir));
    const isPast = toks.map((t, k) => !isCurrent[k] && factsHere.some((f) => f.pair?.end === "from" && says(t, f, own, dir)));
    toks.forEach((t, k) => {
      if (isCurrent[k]) return;
      if (!isPast[k]) return void reasons.push(actorReason(t) ?? `"${t.raw}" is not backed by any measured fact`);
      const why = pastReason(k, digits, toks, isPast, factsHere, own, dir);
      if (why) reasons.push(why);
    });
    for (const m of s.matchAll(MOVED_BY_RE)) {
      if (ratios.some((f) => f.text === m[2])) reasons.push(`"${m[0]}" writes a ratio as how far a figure moved: give the figures instead`);
    }
    for (const m of digits.matchAll(ORDINAL_RE)) {
      if (m[1]!.toLowerCase() === "second" && A_SECOND_RE.test(digits.slice(0, m.index))) continue;
      if (!rankBacked(m[1]!, facts)) reasons.push(`"${m[1]}" is not backed by a rank fact`);
    }

    for (const m of s.matchAll(RATIO_WORD_RE)) {
      const rule = RATIO_WORDS[m[2].toLowerCase()];
      if (!own.some((f) => (m[1] ? rule.more(f.value) : rule.ok(f.value))))
        reasons.push(`"${m[0]}" is not backed by a ratio fact${named.length ? ` for ${named.join(", ")}` : ""}`);
    }
  }
  return reasons.length ? { ok: false, reasons } : { ok: true };
}
