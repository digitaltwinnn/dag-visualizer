// Shared formatting helpers — one source of truth so the panels can't drift apart
// (these used to be copy-pasted, with subtly different `hex` implementations).

const DATUM_PER_DAG = 1e8; // 1 DAG = 1e8 datum (the on-chain fee unit)

const toDag = (datum: number) => datum / DATUM_PER_DAG;
export const fmtDag = (datum: number) => toDag(datum).toFixed(4);


/** A count's NOUN, singular at exactly one: "1 snapshot", "2 snapshots", "0 snapshots". The word
 *  only — each caller formats its own number. `many` for a plural that is not the noun plus "s". */
export const plural = (n: number, one: string, many = `${one}s`): string => (n === 1 ? one : many);

// Data size in KB → readable string (KB up to ~1 MB, then MB). One decimal under 10 KB so a
// small tick doesn't collapse to "0 KB".
export const fmtKB = (kb: number) =>
  kb >= 1024
    ? `${(kb / 1024).toFixed(1)} MB`
    : kb >= 10
      ? `${Math.round(kb).toLocaleString()} KB`
      : `${kb.toFixed(1)} KB`;

/** A share of a size, with the unit said once: "56 of 65 KB". The two halves keep their own
 *  units where they differ ("900 KB of 1.2 MB") — dropping one there would compare a number
 *  against a different unit. */
export const fmtShareKB = (partKB: number, totalKB: number): string => {
  const part = fmtKB(partKB);
  const total = fmtKB(totalKB);
  const unit = total.slice(total.lastIndexOf(" "));
  return part.endsWith(unit) ? `${part.slice(0, -unit.length)} of ${total}` : `${part} of ${total}`;
};

// Byte count → readable string, staying in BYTES under 1 KB. An application state that serializes
// to 14 bytes is a real state, and `fmtKB` would render it "0.0 KB" — a zero the card would then be
// asserting about live data (rule 10). Above 1 KB it is the same scale everything else uses.
export const fmtBytes = (bytes: number) => (bytes < 1024 ? `${bytes.toLocaleString()} B` : fmtKB(bytes / 1024));

// Two-letter country code → the compact uppercase CODE mark the HUD shows where a country row
// needs a leading glyph (`··` when the code is absent or malformed, so the column keeps its
// width). This used to emit a flag EMOJI (a regional-indicator pair) and was replaced
// 2026-08-01 (user: "country icons don't render in Edge, only the code text shows"): Windows
// ships no flag-emoji font at all, so every browser there falls back to the bare letters or
// tofu — and emoji ignore CSS `color` anyway, so a flag could never inherit the muted tone or
// the accent like every other interface glyph (CLAUDE.md's one-icon-system rule). The code is
// real data, monochrome, and renders identically everywhere. Where the country NAME already
// sits next to it (card titles, table cells) the mark was simply dropped as redundant.
export const ccMark = (cc?: string | null) => (!cc || cc.length !== 2 ? "··" : cc.toUpperCase());

// Mid-ellipsis hash display (user, 2026-08-14 — the raw pane's long hashes "attached to the
// label" read better than the cards' short form): head and tail both survive at a character
// budget, because the head is what a reader recognizes and the tail is what they compare.
// The budget is per surface — the raw pane fits 46, a rail card ~27.
export function midHash(v: string, max = 46): string {
  if (v.length <= max) return v;
  const tail = Math.floor((max - 1) * 0.4);
  return `${v.slice(0, max - 1 - tail)}…${v.slice(-tail)}`;
}

/** THE ONE SHORT FORM OF A BLOCK HASH (D5 carry, D6 2026-11-07): the Block card's head, the explorer
 *  and RAW rows and the block callout name a block alike — the card's measured ten characters, which
 *  fit beside its height chip and live control at 1600 (twelve ran under the chip). Its foot keeps the
 *  long `midHash` forms, where a hash is looked up rather than recognised. */
export const BLOCK_HASH_GLYPHS = 10;
export const shortBlockHash = (hash: string): string => midHash(hash, BLOCK_HASH_GLYPHS);

// A COUNT AT MAGNITUDE SCALE → "~27.9M" (user, 2026-09-02: "1–25 of 27,851,696" and "1 /
// 1,114,068" on one pager row — "can we use a more readable format?"). Best practice splits the
// row's numbers by what they are: the visible row range and the CURRENT page stay exact (one
// names what is on screen, the other is an address you type back), while a chain-scale TOTAL is
// a magnitude — the chain grows every few seconds, so its "exact" length is stale the moment it
// renders, and eight digits of it are noise a reader has to count. Compact only from 10,000 up:
// below that the locale string is perfectly readable, and the windowed counts ("347 in window")
// keep their exactness, which is real. The tilde marks the rounding honestly (rule 10).
export const fmtCount = (n: number): string =>
  n < 10_000
    ? n.toLocaleString()
    : `~${new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;

/** A MAGNITUDE, SHORTENED (user, 2026-10-07: History's "43.517 or 26.961 … like 43.5k"). Under a
 *  thousand the number stands (rounded); above it K / M / B, with one decimal below 100 of the unit
 *  and none above ("43.5K", "435K", "4.7M"). The suffix is fixed — the browser's own compact form
 *  leaves German thousands unabbreviated — while the decimal mark is the reader's. A value that
 *  rounds up to the next unit takes it ("1M", never "1000K"). */
export function compactNumber(n: number): string {
  const units: [number, string][] = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  const abs = Math.abs(n);
  const i = units.findIndex(([size]) => abs >= size);
  if (i < 0) return Math.round(n).toLocaleString();
  const [size, suffix] = units[i]!;
  const v = n / size;
  const digits = Math.abs(v) < 99.95 ? 1 : 0;
  const rounded = Number(v.toFixed(digits));
  // Rounding can reach the next unit (999,960 → 1000K): say it in that unit instead.
  if (Math.abs(rounded) >= 1000 && i > 0) {
    const [up, upSuffix] = units[i - 1]!;
    return `${Number((n / up).toFixed(1)).toLocaleString(undefined, { maximumFractionDigits: 1 })}${upSuffix}`;
  }
  return `${rounded.toLocaleString(undefined, { maximumFractionDigits: digits })}${suffix}`;
}

/** A DAG AMOUNT, SHORTENED (user, 2026-10-07: "fees: instead of 0.0480 we could say 0.05"). Two
 *  decimals at most from a hundredth up, whole numbers from 10, magnitudes from a thousand — and a
 *  fee under a hundredth keeps ONE significant digit, or 0.003 would print "0.00" and read as free. */
export function compactDag(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1000) return compactNumber(v);
  if (abs >= 10) return Math.round(v).toLocaleString();
  // Rounded with an epsilon nudge: 0.145 is stored as 0.14499999…, and a half must round up.
  if (abs >= 0.01 || v === 0) return (Math.round((v + Math.sign(v) * Number.EPSILON) * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  return v.toLocaleString(undefined, { maximumSignificantDigits: 1 });
}

/** AN AMOUNT OF THE TOKEN AS A CARD STATES IT: `compactDag` and the unit, "4.3K $DAG" (review A-H2,
 *  2026-12-08 — six cards each kept their own copy). */
export const dagAmount = (v: number): string => `${compactDag(v)} $DAG`;

/** A FRACTION AS A PERCENTAGE (review A-H2, 2026-12-08: the same share read "43.4%", "43%" and "43.40%"
 *  on three cards) — the one percent formatter. ONE decimal by default, so a share of the supply reads
 *  the same everywhere ("43.4%"); `digits` sets another precision where a figure says why, and `trim`
 *  drops trailing zeros ("2%", "2.5%", never "2.0%"). `fineBelow` is the fee discount's rule: one decimal
 *  under that share, none at or above it, trailing zeros trimmed ("7.5%", "5%", "20%"). The decimal mark is
 *  fixed, as `toFixed` writes it. */
export function percentWords(v: number, opts: { digits?: number; trim?: boolean; fineBelow?: number } = {}): string {
  const fine = opts.fineBelow;
  const digits = fine != null ? (v < fine ? 1 : 0) : (opts.digits ?? 1);
  let s = (v * 100).toFixed(digits);
  if ((opts.trim || fine != null) && digits > 0) s = s.replace(/\.?0+$/, "");
  return `${s}%`;
}

/** `compactDag` for a value in DATUMS, the chain's unit (`fmtDag`'s short sibling). */
export const fmtDagShort = (datum: number) => compactDag(toDag(datum));
