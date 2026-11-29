import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// THE FACTS RAIL'S TWO MARKERS, made executable (2026-08-09 — the unlistedBoundary idiom).
// The slab and the thread read DIFFERENT things and the difference is the design:
//
//   · `data-tier` (`ghost` | `entry` | `box`) is the SLAB's one discriminator — members, seams,
//     squared interior corners, the box's raise/lift. It says what a rung IS.
//   · `data-focus` marks the FINEST COMMITTED rung, and is the THREAD's read alone (dot halo).
//
// They are not interchangeable: single-open lets the box be ANY committed rung, so the focus rung
// is regularly an entry mid-pile. Keying geometry on `[data-focus]` was a real bug the user
// reported as "a gap at the bottom to the node card" — both joints around a manually-expanded
// coarser rung matched no member arm and fell back to the plain gap. The same mistake would shut
// the pager out of the two SNAPSHOT slots, which ride the lane with no focus rung at all.
//
// So `data-focus` gets exactly two homes, and anything GEOMETRIC keys on the tier:
//
//   · components/Inspector.tsx  — the WRITE (one wrapper div carries both markers)
//   · components/RailThread.tsx — the READ (dot state)
//
// Comments may name it; CODE may not carry the literal elsewhere. globals.css is swept too: its
// live selectors must key on `data-tier`, the marker whose value the render itself derives.
const ROOTS = ["components", "src", "app"];
const FOCUS_HOMES = new Set(["components/Inspector.tsx", "components/RailThread.tsx"]);

const walk = (dir: string, exts: RegExp): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : walk(p, exts);
    return exts.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });

const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const posix = (p: string) => p.replace(/\\/g, "/");

describe("rail tier boundary — data-focus has two homes, geometry keys on data-tier", () => {
  it("the data-focus marker is written and read in exactly those two files", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of walk(root, /\.(ts|tsx)$/)) {
        if (FOCUS_HOMES.has(posix(file))) continue;
        if (stripComments(readFileSync(file, "utf8")).includes("data-focus")) offenders.push(posix(file));
      }
    }
    expect(
      offenders,
      `read \`data-tier\` for presentation, or the store's focus level for state: ${offenders.join(", ")}`
    ).toEqual([]);

    // Both homes still carry it — a test that only forbids would pass once the marker vanished.
    const write = readFileSync("components/Inspector.tsx", "utf8");
    const read = readFileSync("components/RailThread.tsx", "utf8");
    expect(stripComments(write)).toMatch(/data-focus=/);
    expect(stripComments(read)).toMatch(/data-focus/);
  });

  it("no CSS rule keys off data-focus — the slab's discriminator is data-tier", () => {
    const css = readFileSync("app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css, "the slab keys on data-tier; a [data-focus] selector re-opens the mid-pile-box bug").not.toMatch(
      /\[data-focus/
    );
    expect(css).toMatch(/\[data-tier/);
  });
});

// The pager's gate is the BOX TIER and nothing else. An absolutely-positioned `‹ n / N ›` plank
// over a ~28px collapsed entry is a defect, and single-open already makes the box unique — so the
// gate is the same `boxed` the tier marker is derived from, never the focus rung.
describe("rail pager boundary — the plank rides the boxed tier", () => {
  const inspector = stripComments(readFileSync("components/Inspector.tsx", "utf8"));

  it("RailPager is rendered from one place only", () => {
    const users = ROOTS.flatMap((root) => walk(root, /\.(ts|tsx)$/))
      .map(posix)
      .filter((f) => f !== "components/RailPager.tsx")
      .filter((f) => stripComments(readFileSync(f, "utf8")).includes("RailPager"));
    expect(users, "the sibling pager belongs to the ladder lane's one render").toEqual(["components/Inspector.tsx"]);
  });

  it("its gate and the tier marker are the same condition", () => {
    // `const boxed = ...` feeds BOTH the `data-tier` value and the pager's `active`, so a card can
    // never be a `box` to the CSS and un-pagered to the pager (or the reverse). Every rung renders
    // THROUGH the pager since 2026-10-25 (one element shape on both tiers — the dossier avatar
    // flashed its fallback on every entry→box swap while only the box was wrapped), so the gate
    // is the `active` prop, not a conditional wrap.
    const gate = inspector.match(/^.*<RailPager.*$/m)?.[0];
    expect(gate, "RailPager is no longer rendered in Inspector.tsx").toBeTruthy();
    expect(gate!, "gate the pager on `boxed` — the tier's own condition").toMatch(/active=\{boxed\}/);
    expect(gate!, "the pager wraps EVERY rung; a conditional wrap remounts the card on a tier change").not.toMatch(/\?\s*<RailPager/);
    expect(gate!, "the pager must NOT key on the focus rung: single-open lets the box be any rung").not.toMatch(
      /focus/i
    );
    expect(inspector, "`tier` must derive from the same `boxed`").toMatch(/const tier\s*=[^;]*\bboxed\b/);
  });
});

// ⚠️ THE RUNG'S ARRIVAL IS OWNED BY ONE ANIMATOR (user, 2026-09-13: "don't make it a timing fix
// but do it structurally"). A rung that CHANGES TIER is a new occupant of that slot, so it must
// fade in — and on the very animation that resizes the slot, never on a second clock beside it.
//
// The first cut did it in CSS: `tierSettleIn`/`tierSettleOut` started at opacity 0 and restarted
// because React swapped `.rail-entry` for `.ig-panel`. It looked identical and was wrong twice —
// the trigger was an ACCIDENT of reconciliation (reuse the element and the arrival silently stops
// happening; recreate one for any other reason and it fires when nothing changed), and the fade
// merely READ the same `--tempo-roll` as the height, so the two agreed by convention and could
// drift the moment either was retuned.
//
// So the rule this pins: the tier travels to HeightEase as `settleKey` (the stated fact), and the
// tier keyframes own no opacity (the CSS may settle the plate's border and radius — decoration
// with no timing contract — and nothing else).
describe("rail tier boundary — the arrival is HeightEase's, not the stylesheet's", () => {
  it("hands the tier to HeightEase as settleKey", () => {
    const src = readFileSync("components/Inspector.tsx", "utf8");
    expect(src).toMatch(/<HeightEase[^>]*settleKey=\{tier\}/);
  });

  it("leaves no opacity in the tier keyframes", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const frames = [...css.matchAll(/@keyframes\s+(tierSettle\w*)\s*\{([\s\S]*?)\n\}/g)];
    expect(frames.length).toBeGreaterThan(0);
    for (const [, name, body] of frames) {
      expect(`${name}: ${body}`).not.toMatch(/opacity/);
    }
  });
});

// THE PANE IS ONE ELEMENT ON BOTH TIERS (2026-10-25): RailPane applies the Card primitive's
// baseline class to its own <aside> instead of rendering the box through <Card asChild>, so an
// entry→box swap no longer remounts the card (the dossier avatar flashed its fallback). The
// baseline string lives in two files by necessity; this keeps them one.
describe("RailPane's Card baseline mirrors components/ui/card.tsx", () => {
  it("CARD_BASE is the primitive's base class, verbatim", () => {
    const head = readFileSync(join(__dirname, "CardHead.tsx"), "utf8");
    const card = readFileSync(join(__dirname, "ui/card.tsx"), "utf8");
    const base = head.match(/const CARD_BASE = "([^"]+)"/)?.[1];
    expect(base, "CardHead lost CARD_BASE").toBeTruthy();
    expect(card.includes(`"${base}",`), "ui/card.tsx's base class no longer matches RailPane's CARD_BASE").toBe(true);
    expect(/^\s*<Card asChild/m.test(head), "RailPane must not render through <Card asChild> — the tiers would be two element types again").toBe(false);
  });
});

// THE PILL YIELDS IN THE FOLD (user, 2026-10-30, design option D of four in the brainstorming
// companion): a folded entry is slot + name, nothing else — the eyebrow and the full title share
// the row, and the qualifier chip (a kind, a country code, a bucket, a span) is read on the open
// box. One marker on the chip primitive, one rule in the entry's aside cluster; a CONTROL in the
// aside (the tick's live / pinned button) is not a pill and stays, since the fold is where it is
// pressed.
describe("the folded entry drops its qualifier pill (design D, 2026-10-30)", () => {
  it("QualifierChip is marked data-pill and the entry's aside hides it", () => {
    const parts = readFileSync("components/inspector/parts.tsx", "utf8");
    const chip = parts.slice(parts.indexOf("export function QualifierChip("));
    expect(chip.slice(0, 600)).toMatch(/data-pill=""/);
    // …and every other pill a head's aside can hold: the node's status, a group's layer chips and
    // the metagraph snapshot's live or pinned state (user, 2026-10-31: the first cut only caught
    // the qualifier chip, so "ready" and "L0 cL1" stayed on folded entries).
    for (const fn of ["function StatusPill(", "export function RoleChips("]) {
      expect(parts.slice(parts.indexOf(fn)).slice(0, 700), fn).toMatch(/data-pill=""/);
    }
    // (Since 2026-11-19 the aside is conditional — none while the view is paused — so the pill is
    // matched as the aside's span wherever the condition puts it.)
    // (Since 2026-11-29 the age chip — a QualifierChip — rides beside it in one wrapper.)
    expect(readFileSync("components/inspector/MetaSnapPane.tsx", "utf8")).toMatch(/aside=\{\s*<span[^>]*>\s*\{rel && <QualifierChip>[\s\S]{0,120}?\(\s*<span\s+data-pill=""/);
    const head = readFileSync("components/CardHead.tsx", "utf8");
    expect(head).toMatch(/entryMode && cn\("\[&_\[data-yields\]\]:hidden \[&_\[data-pill\]\]:hidden", ENTRY_LINE\)/);
  });
});

// A CARD WITH NO EYEBROW STILL HAS A HEAD (user, 2026-10-31: "when we click the collapsed AI card it
// disappears/appears briefly"). HeightEase finds the head by `[data-eyebrow]` and fades only what
// follows it; the AI card alone has no eyebrow, so it fell back to fading the whole card, title
// included, from 0 on every expand. The title carries the marker when no eyebrow does.
describe("every card head carries the marker the arrival fade reads", () => {
  it("the title stands in for a missing eyebrow", () => {
    const head = readFileSync("components/CardHead.tsx", "utf8");
    expect(head).toMatch(/<h3 data-eyebrow=\{eyebrow \? undefined : ""\}/);
  });
});
