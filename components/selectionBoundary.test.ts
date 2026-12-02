import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// SELECTION-WRITE BOUNDARY (user, 2026-07-11 — set ahead of future rail cards): components
// must not write the SELECTION channels directly. Selection intent flows through the tested
// decision table (src/engine/domain/pickActions — builders per interaction) and the ONE
// executor (src/store/applyClickActions), so every card/row/bar added later inherits the
// same semantics and every new behaviour lands as a tested table entry.
//
// The rule is WRITE-based, not card-based — it maps onto the card categories by itself:
//   - EXPLORER cards (left rail: GeoExplore, LedgerPanel) + the strip/picker/scene are the
//     interactive category — they SELECT, so they run the table;
//   - FACTS cards (right rail) are read-only — the rule costs them nothing; their one
//     interaction (the "Clear selection" ×) is still a selection write and goes through the
//     executor like everything else.
//
// In scope: the selection setters (setFilter / setCountry / setInspect / setSnap / setLayer /
// setFollowing / setCohort / setTrendFocus / setRailNet / setBlock / setLedgerRegister / setPlant). NOT in scope: the hover channels (subjectPairing's
// lane), view/mode navigation, phone-UI chrome, and data-bridge setters — those are not
// selections.
//
// ⚠️ `setTrendFocus` is in scope although a trend focus is view-LOCAL emphasis rather than a
// selection rung (2026-09-18). What puts it here is the rule's own shape: it is a committed
// SUBJECT written by a click on an interactive surface — the History stack's header strips — and
// it carries a consequence beyond its own channel (an off-window plane pages into view first).
// That consequence belongs in the executor, where every caller inherits it, which is exactly what
// this boundary exists to guarantee. `trendPlaneActions` is the table entry;
// `setTrendScroll` and `setTrendMetric` stay OUT — they are how the reader wants the stack drawn,
// not what it is about.
//
// ⚠️ `setLedgerRegister` is IN (2026-11-05), although the register is a setting of the Snapshots
// view, for the same reason `setTrendFocus` is: switching it RELEASES what the register it leaves
// drew and the other cannot (the block, or the metagraph snapshot — `registerSwitchActions`), and
// that release goes through the executor. `switchLedgerRegister` (src/store/applyClickActions.ts)
// is the one door; the raw setter is a plain field write that releases nothing, so a surface that
// called it would strand a committed subject the scene can no longer draw. Its only writers are the
// store's own definition, that door, and tests — the second case below holds the rest of src/ to it.
//
// Cheap grep over real source (the house pattern — see engine/layerBoundaries.test.ts and
// engine/noHardcodedColors.test.ts).

const COMPONENTS = join(import.meta.dirname, ".");

// The one legitimate direct writer: the follow SYSTEM (auto-follow is programmatic behaviour,
// not a user pick). Anything else that needs an exemption should instead get a table entry.
const ALLOW = new Set(["FollowController.tsx"]);

const SELECTION_SETTERS = /\bset(Filter|Country|Inspect|Snap|Layer|Following|Cohort|TrendFocus|RailNet|Block|LedgerRegister|Plant)\b/;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

describe("selection-write boundary (components → pickActions table → applyClickActions)", () => {
  it("no component writes a selection setter directly", () => {
    const bad: string[] = [];
    for (const file of sourceFiles(COMPONENTS)) {
      const name = file.slice(COMPONENTS.length + 1);
      if (ALLOW.has(name)) continue;
      const src = readFileSync(file, "utf8");
      for (const [i, line] of src.split("\n").entries()) {
        if (SELECTION_SETTERS.test(line)) bad.push(`${name}:${i + 1}  ${line.trim()}`);
      }
    }
    expect(bad, "selection writes must go through applyClickActions — add a pickActions builder instead").toEqual([]);
  });

  it("outside components/, the raw register setter is written only by the store and the one switch door", () => {
    const SRC = join(import.meta.dirname, "..", "src");
    const DOORS = new Set(["store/store.ts", "store/applyClickActions.ts"]);
    const bad: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const name = file.slice(SRC.length + 1).replace(/\\/g, "/");
      if (DOORS.has(name) || /\.test\.tsx?$/.test(name)) continue;
      const src = readFileSync(file, "utf8");
      for (const [i, line] of src.split("\n").entries()) {
        if (/\bsetLedgerRegister\b/.test(line)) bad.push(`src/${name}:${i + 1}  ${line.trim()}`);
      }
    }
    expect(bad, "switch the register through switchLedgerRegister (src/store/applyClickActions.ts), which releases what the other register cannot draw").toEqual([]);
    for (const door of DOORS) expect(existsSync(join(SRC, door)), `${door} vanished — drop it from DOORS`).toBe(true);
  });

  it("the allowlist only names files that still exist (no stale exemptions)", () => {
    for (const name of ALLOW) {
      expect(existsSync(join(COMPONENTS, name)), `${name} vanished — drop it from ALLOW`).toBe(true);
    }
  });

  it("the channel state panel reads the store and never writes a selection", () => {
    const src = readFileSync("components/datasection/ChannelStatePanel.tsx", "utf8");
    expect(src).not.toMatch(/set(Inspect|Snap|MetaSnap|Layer|Filter|Country|Cohort|Composition)\(/);
  });
});
