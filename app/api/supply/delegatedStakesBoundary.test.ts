import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// L0'S `/delegated-stakes/*` HAS ONE GATEWAY, AND ONE CALLER (2026-12-03, the signerMatchBoundary idiom;
// the caller 2026-12-08). The L0 load balancer's CDN rate-limits that path, the limit is unknown, and it
// blocked this app twice (2026-12-02 and 2026-12-03), taking the Supply view down with it. The budget —
// one `rewards-info` and 2 stake requests per 10-minute cron run, one breaker that shuts the whole path
// for an hour on any 403 or 429 — holds only if every request on the path goes through
// `app/api/supply/delegatedStakes.ts`, AND only the sampler asks it: a second module building such a
// URL, or a serving route calling the gateway, would be a per-poll read the budget never sees, and it
// looks like any ordinary fetch, which is why this is a test and not a comment.
//
// Scope: every non-test `.ts`/`.tsx`/`.js`/`.mjs` under `app/`, `src/`, `components/`, `lib/` and
// `scripts/`, comments stripped (headers there explain the path by name).
// 1. The token is `delegated-stakes` WITHOUT its slashes, so a URL built from pieces is caught too; it
//    never collides with the camelCase `delegatedStakes*` identifiers. It may appear in the gateway's
//    code and nowhere else. No exemptions.
// 2. A VALUE import of the gateway module (anything but `import type`) is made by the sampler alone:
//    `stakeSample.ts` (the run) and the cron route that drives it. A type-only import is free — a shape
//    is not a request. Read on the raw source, an `import` at a line's start (a commented-out one never
//    is); the comment stripper above would eat code after a `/*` inside a header's path name.
const ROOTS = ["app", "src", "components", "lib", "scripts"];
const HOME = "app/api/supply/delegatedStakes.ts";
const CALLERS = ["app/api/supply/stakeSample.ts", "app/api/supply/stakes/sample/route.ts"];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : walk(p);
    return /\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.(ts|tsx|js|mjs)$/.test(name) ? [p] : [];
  });

const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const posix = (p: string) => p.replace(/\\/g, "/");

describe("the delegated-stakes path has one gateway", () => {
  it("names `delegated-stakes` in exactly one non-test module's code: the gateway", () => {
    const homes = ROOTS.flatMap(walk).map(posix).filter((f) => stripComments(readFileSync(f, "utf8")).includes("delegated-stakes"));
    expect(
      homes,
      `every request on L0's rate-limited /delegated-stakes/* goes through ${HOME} (its breaker and its pacing)`,
    ).toEqual([HOME]);
  });
  it("is imported for its values by the sampler alone", () => {
    const importsGateway = /^import\s+(?!type\b)[^;]*?from\s+["'][^"']*\/delegatedStakes["']/m;
    const callers = ROOTS.flatMap(walk).map(posix).filter((f) => f !== HOME && importsGateway.test(readFileSync(f, "utf8")));
    expect(
      callers.sort(),
      "only the 10-minute sampler asks L0's /delegated-stakes/* (a serving route reads the stored readings)",
    ).toEqual([...CALLERS].sort());
  });
});
