// The FOCUS/ZOOM LADDER as data (spec 2026-07-18) — the per-view subject-level contract the
// Engine's camera resolution walks and pickActions' deselect stepping derives from. One rung
// per committable level, finest→coarsest; the Engine calls the first ACTIVE rung's resolver
// and falls through on resolver failure (unlocatable node, topology not loaded). Resolvers
// are NAMED here but IMPLEMENTED as Engine methods — they carry real scene side effects
// (globe lean/spin, autoRotate) that don't belong in domain/. viewPolicy's sibling idiom.
import type { View3D } from "./viewTransition";
import type { BracketId, PartId } from "./plantLayout";

// `bracket` is the Supply view's plant (2026-12-02): one holder — a group, Locked, or one of Team's
// containers — or the deck. ONE rung (user, 2026-12-07: "holders (=each individual container, no
// 'team' grouping at all)"): a container is a holder of its own, never a part inside Team, and a
// mint or fee line is the deck's own, lit in the scene and read on the deck's card.
export type FocusLevel = "node" | "cohort" | "composition" | "country" | "network" | "bracket" | "all";

// The committed cohort (city × provider) selection — geo-only, country-scoped. Matches
// GeoExplore's cohort key fields; internal name stays `cohort`, user-facing copy says
// "provider" (spec Part 6 records the deliberate two-register naming).
export interface CohortSel { cc: string; city: string | null; isp: string | null }

// The committed COMPOSITION group — hyper-only, network-scoped: HyperExplore's middle browse
// level (Hybrid [L0][cL1][dL1] / Data / Consensus / …), the hyper twin of geo's provider cohort
// and ledger's floor (user, 2026-08-02: the only explorer level with no card of its own). Keyed
// by the group's `${label}|${codes.join("·")}` — the SAME key HyperExplore's grouping builds —
// so the card re-resolves live off `selNodes` instead of caching a count that could go stale.
export interface CompositionSel { netId: string; key: string }

// Plain selection snapshot the Engine builds from the store each resolve — keeps the table
// store-free (domain rule).
export interface SelectionSnapshot {
  inspectIsNode: boolean;
  cohort: CohortSel | null;
  composition: CompositionSel | null;
  country: string | null;
  filter: string; // "all" | "dag" | metagraph id
  // The Supply view's committed plant: a bracket, and the part inside it (null when none).
  plantBracket: BracketId | null;
  plantPart: PartId | null;
}

export type ResolverKey =
  | "geoNode" | "geoCohort" | "geoCountry" | "geoNetwork" | "geoOverview"
  | "hyperNode" | "hyperComposition" | "hyperNetwork" | "hyperOverview"
  | "ledgerNetwork" | "ledgerOverview"
  | "trendNetwork" | "trendOverview" | "supplyOverview" | "supplyHolder";

export interface Rung {
  level: FocusLevel;
  active(sel: SelectionSnapshot): boolean;
  resolver: ResolverKey;
}

// Finest→coarsest; the last rung is unconditional so the walk always resolves.
export const LADDERS: Record<View3D, Rung[]> = {
  geo: [
    { level: "node",    active: (s) => s.inspectIsNode,    resolver: "geoNode" },
    { level: "cohort",  active: (s) => s.cohort != null,   resolver: "geoCohort" },
    { level: "country", active: (s) => s.country != null,  resolver: "geoCountry" },
    { level: "network", active: (s) => s.filter !== "all", resolver: "geoNetwork" },
    { level: "all",     active: () => true,                resolver: "geoOverview" },
  ],
  // The composition rung sits between node and network: a group is always network-scoped (its
  // toggle commits the filter first), so it has no pose of its own — `hyperComposition` frames
  // the group's NETWORK, the containment its card describes. It stays a rung anyway so the
  // deselect stepping, the carry policy, and the rail's ladder lane all see it.
  hyper: [
    { level: "node",        active: (s) => s.inspectIsNode,     resolver: "hyperNode" },
    { level: "composition", active: (s) => s.composition != null, resolver: "hyperComposition" },
    { level: "network",     active: (s) => s.filter !== "all",  resolver: "hyperNetwork" },
    { level: "all",         active: () => true,                 resolver: "hyperOverview" },
  ],
  // The LAYER rung is RETIRED (user, 2026-08-06): the chamber's floors and node containers are
  // pure visual aid now — the ledger's committable subjects are the snapshots themselves (the
  // snapshot/metaSnap card slots, which are not rungs) plus the network. THE NODE RUNG IS RETIRED
  // TOO (user, 2026-11-08: "remove the node card entirely from the snapshots view"): a node is a
  // snapshot's signer here, read on the explorer and the card, never a committed subject — so a
  // node click in the chamber commits nothing (`clickActions`), the signer rows are readings, and a
  // carried node holds its selection for the views that have the rung.
  ledger: [
    { level: "network", active: (s) => s.filter !== "all", resolver: "ledgerNetwork" },
    { level: "all",     active: () => true,                resolver: "ledgerOverview" },
  ],
  // The trends ladder: the committed NETWORK is its one fine rung, over the resting stack. There is
  // no node rung — a node has no chart of its own — and no PLANE rung either: bringing a plane
  // forward is view-local emphasis (`trendFocus`), not a committed subject, so it has no ladder
  // level and no card. The camera answers it all the same, as `trendOverview`'s one state-keyed
  // lean, which `trendNetwork` inherits by delegating (camera principle 2).
  trend: [
    { level: "network", active: (s) => s.filter !== "all", resolver: "trendNetwork" },
    { level: "all",     active: () => true,                resolver: "trendOverview" },
  ],
  // The supply ladder: ONE plant rung over the resting plant (the holder, or the deck — a line held
  // under the deck lights in the scene and is read on the deck's card). THE CAMERA FOLLOWS THE RUNG
  // (user, 2026-12-07: "camera movement should follow the card rung. When we navigate holders, focus
  // the camera on the container"): a holder is framed on its own tanks (`supplyHolder`), and the deck,
  // a line or a holder with nothing on the stage (Locked) falls through to the plant's pose. NO NODE
  // RUNG (user, 2026-12-04: "Metagraph and node are not relevant in this view"): a carried node holds
  // its selection and is shown nowhere here, the Snapshots view's rule.
  supply: [
    { level: "bracket", active: (s) => s.plantBracket != null,  resolver: "supplyHolder" },
    { level: "all",     active: () => true,                     resolver: "supplyOverview" },
  ],
};

// Cross-view carry (spec Part 2): a rung that exists in only one view clears when leaving
// that view; universal subjects carry. The snapshot subject is NOT a rung — its pin/follow
// behaviour stays with FollowController + snapshotSelectActions.
export const LEVEL_CARRY: Record<Exclude<FocusLevel, "all">, "always" | "view-scoped"> = {
  node: "always",
  network: "always",
  cohort: "view-scoped",
  composition: "view-scoped",
  country: "view-scoped",
  // The plant exists in the Supply view alone; leaving clears it (the store's `setMode`).
  bracket: "view-scoped",
};

// The levels FINER than `level` in this view's ladder — the deselect-stepping data
// pickActions derives its drop-the-finer rules from (one list, two consumers).
export function finerLevels(view: View3D, level: FocusLevel): FocusLevel[] {
  const order = LADDERS[view].map((r) => r.level);
  const i = order.indexOf(level);
  return i < 0 ? [] : order.slice(0, i);
}

// Does this view's ladder have this rung at all? The allow-list read of "is this subject a thing
// here" — the ladder table already says which rungs a view carries, so a consumer asking (e.g. the
// Engine deriving a pick's composition group) reads THAT instead of naming the view.
/** The rung the camera LANDS on for `sel` — the finest active one, which is what a deselect
 *  returns to. The motion hint names it in the same words a select uses ("Framing X"; user,
 *  2026-09-26: "don't say 'stepping back', use the same language as when stepping in"). */
export function finestRung(view: View3D, sel: SelectionSnapshot): FocusLevel {
  return LADDERS[view].find((r) => r.active(sel))!.level;
}

export function hasLevel(view: View3D, level: FocusLevel): boolean {
  return LADDERS[view].some((r) => r.level === level);
}

/** Does the SCENE emphasise a committed node (the chip's boost and swell, the rest's dim-back, the
 *  borrowed group and signer glows yielding to it)? Only a view whose ladder has the NODE rung — the
 *  same allow-list the click table reads (user, 2026-11-10: a node carried into Snapshots is shown
 *  nowhere there, while its selection survives for the views that have the rung). A switch holds TWO
 *  views: `held`, whose layout the scene still draws until the transition boundary, and `entering`,
 *  whose ancestry re-commits at the click — so either one's rung keeps the node. Leaving Geography for
 *  Snapshots keeps it through the gather and drops it at the boundary, where every chip is gathered
 *  and the dim ramps sit at zero; returning restores it at the click, beside the country and provider
 *  it re-commits, so the provider's borrowed glow never flashes over the trays first. A flat
 *  destination enters nothing (`null`): the parked grids keep what the view that left them showed. */
export function sceneShowsNode(held: View3D | null, entering: View3D | null): boolean {
  return (held != null && hasLevel(held, "node")) || (entering != null && hasLevel(entering, "node"));
}
