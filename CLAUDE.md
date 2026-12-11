# CLAUDE.md

Guidance for working in this repo. See `README.md` for the human-facing overview.

**How to use this file.** It carries what the code and tests can't: design intent, invariants nothing
executes, environment traps, and a map of where things live. **Where a rule is enforced by a test,
this file names the test and the intent — read the test for the details.** The test carries the exact
scope and every exemption, and it can't drift from the code; a summary here can. When the two
disagree, the test wins.

Present tense only. Git carries the history; `.superpowers/sdd/progress.md` carries the work ledger.

## What this is

An interactive 3D visualizer of the Constellation Network ($DAG). Next.js (App Router) + React +
TypeScript + Zustand for the page and panels, driving a **vanilla Three.js engine** (not
react-three-fiber) on one persistent canvas. The active view is `mode` in the store — and the five
3D views are also real URLs (`/hypergraph` / `/geography` / `/snapshots` / `/trends` / `/supply`, plus `/blocks`,
the Snapshots view's second register): `components/views.ts` is the one view-vocabulary home (the
views, and `BLOCKS_PAGE` with `pathFor`/`registerForPath` for the register) and
`components/RouteSync.tsx` the URL↔mode bridge (shallow pushState, so a switch never reboots the
engine; analytics see per-view routes).

Five views drive the 3D scene:

- **Hypergraph** (`hyper`) — abstract architecture: a glowing Global L0 core, the DAG's own validator
  shells around it, and the real metagraphs as orbiting hubs with their own L0 / cL1 / dL1 shells.
  **One unified node model** — the DAG is itself a metagraph-shaped core, not a separate L0/L1 pair.
- **Node geography** (`geo`) — a globe with every node at its real geolocation, travelling-packet
  arcs (each tracing its hop), the country→nodes explorer, and a STAND of three base rings under
  the globe reading the located fleet by country › provider › network (the explorer's own ladder;
  `src/engine/scene/CLAUDE.md` has the design). Density reads from the honeycomb stacks
  themselves; there is no heatmap layer.
- **Snapshots** (`ledger`) — a 3D anchoring chamber: one global-ledger floor below, one narrow plane
  per metagraph above it. The gap between planes is the point — metagraphs are unrelated and only
  come together on the global plane. **It reads three REGISTERS** (`store.ledgerRegister`; the switch
  on the scene says **Metagraph snapshots | Transaction blocks | Data blocks** — the VIEW stays
  "Snapshots"; `docs/superpowers/specs/2026-11-05-block-dag-view-design.md`): **Metagraph snapshots**
  is the chamber as described; **Transaction blocks** (`/blocks`, 2026-11-06) the same chamber read as
  the block DAG inside the snapshots — the trail is the global snapshots that hold a block, the DAG's
  blocks stand above the floor as a layered DAG drawing, token blocks on their metagraph snapshot's
  tile; **Data blocks** (`/data-blocks`, D6 2026-11-07 — user: "Threeway.") the Metagraph snapshots
  chamber as it stands, same source, plus a mark on each tile whose exact read says it carried data
  blocks, a column with one box per data block (a cL1 block holds transactions, a dL1 block data
  updates — the protocol's own split). The view OPENS on Data blocks (`viewPolicy.DEFAULT_REGISTER`, user 2026-11-23); `/snapshots` still
  names Metagraph snapshots, and the tour's Snapshots stop names it too (its line is that note's).
  **Who submits a data block** (2026-11-27): on Data blocks a DED block's box splits into bands by its
  ORGANISATIONS (named — four bands when four fit, else three plus Other, `dataMark.dataBoxBands`); a Dor
  block's box stays one plain box, its DEVICES counted on the Data block card, never named or banded;
  `src/data/submitters.ts` is the one table (`submitters.test.ts`), the palette of the seven busiest
  organisations of all time colours them (`submitterPalette`, the sixth publish channel).
  A register is a setting of a view, never a Mode
  (`viewPolicy.registers` lists them; the view switch holds no sixth button), its pages live in ONE map
  (`components/views.ts`' `REGISTER_PAGES`, pinned by `views.test.ts`), the chamber dispatches on ONE
  keyed map (`LedgerView`'s `REGISTER_CARGO`), and `switchLedgerRegister`
  (`src/store/applyClickActions.ts`) is its one door. The area files carry it: the chamber in
  `src/engine/scene/CLAUDE.md`, the block window in `src/data/CLAUDE.md`, the routes in
  `app/api/CLAUDE.md`, the HUD in `components/CLAUDE.md`, the selection in `src/engine/domain/CLAUDE.md`.
- **Supply** (`supply`, `/supply`; `docs/superpowers/specs/2026-12-01-supply-view-design.md`) — how much
  $DAG there is and where it sits: a PLANT of three stacked levels — the FLOW DECK on top (the INPUT terminal and the mint header with its drops, the fee lines rising into ONE level collector that runs into the OUTPUT terminal (`plantLayout.feeCollector`; on a phone the plant stands TALL, one row per holder — `layoutPlant`'s two arrangements, `src/engine/scene/CLAUDE.md`); **no transfer bus** — user, 2026-12-05: "focus on the mint / fees, it logical that it can move between groups no need to show it" — **no "burn" and no flame**: the protocol has no burn operation, a fee is debited and credited to no one, so user-facing copy says "Fees"; `burn` survives in identifiers only. On screen the two terminals are **"Issued" and "Removed"**, what the deck shows — $DAG entering and leaving the supply — each with its one-line clock, and their card **"Issued and removed"** (user, 2026-12-06, over 2026-12-05's "Mint" / "Fees"; the mechanism's words left the scene the same day — "we'll mention those details elsewhere" — and the mint's lines and the fee lines keep them in the cards); "Input"/"Output" and "Mint"/"Fees" survive in identifiers and in these notes' older passages), the
  LIQUID level under it, the STAKED level under that, each liquid tank directly above its own staked tank (Team's three containers in the flow each have one — user, 2026-12-04; Exchanges and the Bridge have NONE, they will not stake — user, 2026-12-11, `supplyFacts.STAKING_TANKS`; a staked tank at a measured zero is not drawn), with
  a lock and a payout valve between each pair. Four holder BRACKETS stand across it — Team / Exchanges /
  Metagraphs / Community (**the Bridge is Team's fourth container** in the cards — user, 2026-12-05: "The bridge is also owned by the team"; its wallets are DAGScan's "Bridge" labels — but in the scene it stands OUTSIDE the flow, "not an active tokenomics participant", user 2026-12-11: no mint share, no fee, no staked tank, its tank the top of the stack at Exchanges' column, `plantLayout.STACK` / `inStack`) — and Locked (the protocol's own locked set) outside them, **one pipe-less tank stacked under Exchanges, a holder like any other** (user, 2026-12-11: "Add locked container again, on the right next to exchanges (no pipes)", then "hover card, and also holders card, treat it again like any other container", then, of four design options, "issues -> removed is a ecosystem so that gets the frame. Exchanges & locked stacked (no frame, they are also unrelated)" — so ONE DOTTED FRAME stands round the flow, Issued to Removed with the tanks it reaches, and the three tanks no pipe reaches — the Bridge's, Exchanges', Locked — stand outside it in one column inside its height, `plantFit.flowFrameBox` — it had left the scene on 2026-12-06, "it looks disconnected and off in the scene as a container", and from 2026-12-07 to 12-11 was the vitals' alone; now its tank hovers and commits, it has an explorer row and the Holders card, `plantLayout.isPlantSubject`). **Every tank
  is the same size; its LEVEL is its share of the ledger supply, a full tank the whole supply (user,
  2026-12-08: "scale to the whole supply"), and its readout is the amount**, so a small holder is a thin film that states its real
  figure. **A bead is one EVENT, never an amount** (user, 2026-12-03:
  sized by power of ten "people will not realise it is a logarithmic type of scale and expect honest
  information"): every bead the same, one speed and one pitch on every pipe, so the scene shows the
  FLOW — which lines are busy, how often — and the amounts are the cards' and the readouts'. The pipes are glass TUBES the beads run inside.
  THREE CARDS (user, 2026-12-07, over 2026-12-04's): the **Supply** card (titled by the ledger supply, "4.0 Billion $DAG"; **"Staked" keeps its name** — user, 2026-12-10, after the 2026-12-09 data check found Staked to be the delegated principal (87.65%), the accrued unpaid rewards (10.26%), the unbonding queue (1.79%) and the plain token locks (0.30%) — and states NO rewards share: a "Rewards in Staked" fact was added and removed the same day, user: "not relevant for supply card"), **Issued and removed** (THE LAST 30 DAYS, exact — user, 2026-12-07: "if we know exact across 30 days, use that instead of saying 'since…' x epochs. Skip the entire short-term numbers": the epochs the span held and the mint they issued by the protocol's rule — compounded from the epoch the ledger reading stands at, `SupplyStocks.ledgerEpoch` (user, 2026-12-10) — split by its shares, the fees by network from History's own store, the net — `src/data/supplyMonth.ts`, read by `/api/live/supply`'s `month`; its eyebrow "Inflation", its title the NET INFLATION, "2.2% a year" (no "Approx." — user, 2026-12-07), "Based on last 30-day issuance" under it — the mint a year at the span's MEASURED epoch pace (the 2% rule assumes 65 seconds an epoch; measured ~60, so ~2.16% issued — user, 2026-12-07: "so its more than 2% inflation?" → "yes"; `supplyWindow.mintRate`) less the span's fees a year (`supplyMonth.monthInflation`), as a share of the supply, to one decimal and none when it is 0 (user, 2026-12-07: "2% minus the fees distributed", "say 'approx'", "go to 1 digit"; `supplyWindow.netInflation`)) and ONE **Holders** card for whichever holder is chosen — a group or one of Team's containers (Treasury, Stardust Collective, Team Foundation, Bridge), each its own: **no Team grouping at all** ("holders (=each individual container, no 'team' grouping at all)"; `plantLayout.holderOf`, `isPlantSubject` — Team's id commits nothing and its slab picks nothing). A container states its liquid balance and its stake together, both tanks lit (`plantLayout.cardPartOf`: every other tank or valve opens its group's card). A mint or fee line opens Issued and removed and is read there, lit in the scene; there is no line or part card. Issued and removed ALWAYS STANDS in its own slot, a rung above the holders (lane `supply → deck → bracket`), and the explorer lists HOLDERS ONLY, SORTED HIGH TO LOW like the vitals band's rows (user, 2026-12-07) — the groups and Locked, Team spelled as its four containers (`supplyRows.supplyHolderRows`, a container's row its liquid and its stake); Input and output, its lines and the transfers are never a row. Under a committed holder it opens WHAT IT IS MADE OF (2026-12-10, `supplyRows.insideRows`: the Holders card's own tables as reading rows that commit nothing). The lane holds **no Metagraph and no Node card**. On screen a bracket is never called one: a card's eyebrow says what kind of thing it is (`plantNames.plantKind`). Data:
  the stocks and holder groups from `/api/live/supply` (L0 stock reads, DAGScan's labels, the block
  explorer's balances), the window's mint, fees, transfers and staking events from the global snapshots'
  exact reads (`/api/snapshot`), the unbonding queue from `/api/supply/unstakes`. The view's own areas: the plant in
  `src/engine/scene/CLAUDE.md`, its selection in `src/engine/domain/CLAUDE.md`, its lane and cards in
  `components/CLAUDE.md`, its reads in `src/data/CLAUDE.md` and `app/api/CLAUDE.md`. **Its Gate AI note** (2026-12-05) is ONE note for the whole plant, whatever the filter
  (`viewPolicy.noteScope: "whole"`): the last 30 days' issue, fees and net inflation (the Issued and removed
  card's figures, since 2026-12-08), then the supply's cut and its largest holders as the explorer lists
  them (`src/data/noteFactsSupply.ts`), leading the lane like every noted view's. **Not built yet**:
  the team trace (the plan's Phase 4, an experiment). Its Briefing stop stands since 2026-12-10, straight after
  Snapshots (the mint and the fees land in the global snapshots). The design
  rounds (materials, lighting, the phone's tall plant, the entry, emphasis) ran live with the user through
  2026-12-08; `src/engine/scene/CLAUDE.md`'s "Supply — the plant" records each ruling.
- **History** (`trend`) — the measured past: one CHART PLANE per network, receding into depth over a
  ground that draws each plane's footprint, with a shared time cursor marking one instant on every
  plane at once. The planes are DOM, not WebGL — `TrendChart`, the app's one chart —
  and the bottom band is a scrubbable timeline rather than vitals cells.
  The **Data submitters** card always stands in History, under the Range (2026-11-27): who sent the
  span's data blocks on the network the deck stands on — DED's organisations broken down over time,
  Dor's devices counted (an estimate, "about N"), every network that names its submitters listed under
  All, and a sentence for one that names none — read from the `sub:` key family (`/api/submitters`, its
  own 1h/1d tiers outside `t:`; `src/data/CLAUDE.md`, "Who submits the data"), measured only inside
  the sampler's span.

**The Briefing** (2026-10-31, `domain/briefing.ts`, `components/Briefing.tsx`,
`docs/superpowers/specs/2026-10-31-briefing-design.md`): `/` opens on Geography and plays every 3D
view once — five stops, one per view, in the order where · when · how much · who · how it changed (Geography,
Snapshots in its Metagraph snapshots register, Supply, Hypergraph, History — `BRIEFING_STOPS`; a register inside a view is not a stop) —
one AI line per stop, on a cleared stage; a drag orbits the scene and holds the stop, and
only Skip or Escape ends the tour. Only on `/`, once per browser session. `store.briefing` is the one channel: `useBootStage` stands the HUD
down on it, `RouteSync` holds the URL so a stop is never a page view, and the Engine reads it for the
tour's pace and a phone's lift.

The placeholder is ONE consolidated `soon` Mode, at `/soon` (2026-09-04; the old `status`/`transactions`/
`staking` modes said the same nothing three times): the canvas fades out and `Blueprint.tsx` draws a
wireframe GALLERY of the coming features, with no numbers, so it never reads as live data. The
doc page (/about) is an overlay over the same bare stage, not a Mode.

**The five 3D views are complementary projections of the same network: hyper = who/what, geo =
where, ledger = when, trend = how it changed, supply = how much.** The ledger's Blocks register is the same WHEN one
level down — the blocks a snapshot accepts — not a sixth projection. Structure belongs to hyper. Activity belongs to the
time pair, split by TENSE: the ledger is the live instrument — this tick, this anchoring, right now —
and History is the measured record of the same quantities — one bucket per day, hour or five
minutes, back to where the store's samples start. A rate you watch arrive is the ledger's; the
same rate plotted against last month is History's.

Interface glyphs are one system — `lucide-react`, monochrome via `currentColor` so accent and
identity tinting inherit. **Never emoji**: they ignore CSS `color`. The view→icon map is
`components/icons.tsx`. Text/SVG on purpose: the identity dots, the ECG mark, the Tooltip's `‹›`.

## The rules

Twelve invariants. Six are executable — `npm test` fails when they break.

### Enforced — the test IS the specification

| # | Rule, in one line | The test that defines it |
|---|---|---|
| 1 | **Engine layering.** `domain/` = pure logic, `scene/` = Three adapters, the **engine layer** = the only store bridge (a named allow-list, not one file). | `src/engine/layerBoundaries.test.ts` |
| 2 | **One selection write path.** Every interactive surface expresses intent through the decision table and applies it through the one executor — `setTrendFocus` included, although a plane focus is view-local emphasis: it is a committed subject with a consequence beyond its own channel. | `components/selectionBoundary.test.ts` |
| 3 | **One colour source.** CSS tokens are canonical; no raw hex in `scene/` or `components/` outside the allowlist. | `src/engine/noHardcodedColors.test.ts` |
| 4 | **Pure-module export coverage.** Every value export of a `domain/` or `src/data/` module is referenced by its sibling test. | `src/engine/domainExportCoverage.test.ts`, `src/data/dataExportCoverage.test.ts` |
| 5 | **Zero-allocation render loop.** No `new THREE.*`/`.clone()` in per-frame bodies unless marked `event-time`. | `src/engine/noFrameAllocations.test.ts` |
| 6 | **Scene-view contract.** Bespoke views implement `SceneView`; scene modules never compare `Mode` strings; framing math reads layout data, not rendered transforms; views never write their root `visible`. | `src/engine/scene/views/sceneView.test.ts`, `src/engine/sceneViewContract.test.ts` |

⚠️ Rule 4 reaches TWO directories and is not the same rule in both. `domain/` is pure by
construction — rule 1 denies it react, the store and the addons — so its coverage needs no
exemptions. `src/data/` holds the live singleton and the geo cache alongside the row builders, so
`dataExportCoverage.test.ts` carries an explicit exemption list plus guards that keep it from
growing: a mechanical purity classifier was tried and rejected (its regex matched the words
"window" and "fetch" inside this repo's own comments), and the header records why. `src/data/testkit/` is
TEST-ONLY helpers shared by sibling tests (never imported by app code) and sits outside the scan,
which reads `src/data/*.ts` only.

Nineteen narrower boundary tests work the same way: `app/api/supply/delegatedStakesBoundary.test.ts` (every request on L0's rate-limited `/delegated-stakes/*` goes through its one gateway, `delegatedStakes.ts`, which holds the path's budget and breaker, and no module but the sampler and its cron route reaches the gateway through value imports, followed transitively — `app/api/CLAUDE.md`), `components/cardHoverBoundary.test.ts` (every rail subject card pairs on its own subject's hover channel, never a parent's — convention 9), `components/feedReadBoundary.test.ts` (every HUD read of a feed's data holds that feed, so the pulse strip's "in use here" is measured, not declared — `src/data/feedUse.ts`), `components/unlistedBoundary.test.ts` (the `"unlisted"`
id literal has exactly two homes), `components/railLadderBoundary.test.ts` (every committable focus
rung maps to a hinted rail card slot), `components/railTierBoundary.test.ts` (`data-focus` has two
homes and the slab's geometry — the pager included — keys on `data-tier`),
`components/cssTrapBoundary.test.ts` (CSS traps 3 and 6 — a `bg-[var()]` never points at a gradient
token, and every custom `text-*`/`tracking-*`/`rounded-*` token is registered with twMerge),
`components/publishChannelBoundary.test.ts` (the six React→Engine publish channels are one-way and
single-publisher: `focusRung` is a fresh object bridged by reference, the `sceneCover*` family
is reported by `RailDock` and sided by its owner — a tablet side sheet's MEASURED width by the two
rails, a phone dock's bottom HEIGHT from its own target-height state by all three docks, `boxedCard` is Inspector's alone, and
`trendIds` — the History stack's busiest-first roster, derived from fetched data that lives only in
React's cache — is `TrendStack`'s alone and is never read back by a component, `briefing`, the tour's stop, is
`Briefing`'s alone, and `submitterPalette` — the organisation palette the chamber's bands colour from,
fetched in React's cache — is `SubmitterPaletteBridge`'s alone and read only by the Engine),
`components/trendStackBoundary.test.ts` (the DOM chart planes' split with their projector: the two
markers, the anchor's 0-size shape, no blur or shadow anywhere on a plane, the memoised plot and the
plot box its cursor overlay is calculated against),
`components/rawSurfaceBoundary.test.ts` (what RAW does is a policy row — a view's own records, or
History's stored buckets — and the toggle only raises the layer),
`components/trendRailBoundary.test.ts` (History's three "one home" rules: one plane-focus builder,
one records door, one roster pass),
`components/calloutBoundary.test.ts` (`#callout` has two homes, both consult `boxedCard`, both
decline on a phone through one `breakpointOf`, and `SCENE_GLASS` is the one scene-anchored label
container), `components/breakpointArmBoundary.test.ts` (CSS trap 8 — a tier boundary names the same
number on both arms), `src/data/signerMatchBoundary.test.ts` (a peer-id prefix comparison lives only
in `src/data/network.ts`), `src/engine/scene/rowBoundary.test.ts` (a scene module that places a
ledger row consults the trail's boundaries), `src/engine/entryBeatBoundary.test.ts` (every 3D view's
entry owner still defines the arrival beat's begin/release pair — the wiring was silently lost once),
`components/tooltipBoundary.test.ts` (no hover-only text: no `title=`
on any HUD element — the UI explains itself on its surface, or not at all),
`src/engine/tunePanelBoundary.test.ts` (the `?tune` panel is one sealed corner: only its three files
import the tune contract or tweakpane, so a look stays a plain constant and its knob lives in
`devTune.ts`'s manifest alone) and
`components/touchTierBoundary.test.ts` (the touch tier has ONE query — a coarse pointer on the
phone or tablet tier — named once by the stylesheet's `touch:` variant and once by `useTouch`, and
no utility rides Tailwind's pointer-only variant: a touch laptop's desktop rail is a mouse layout).
`ls **/*Boundary.test.ts` is the live count: twenty files, of which
`components/selectionBoundary.test.ts` is rule 2's and the other nineteen are these.

Each of these files opens with a header comment giving the rationale, the scope and every exemption
with its reason. **That header is the rule's authoritative statement** — read it rather than inferring
scope from the table.

### Conventions nothing executes

7. **Per-view behaviour is an allow-list.** `domain/viewPolicy.ts` has one row per `Mode`; a new view
   is inert until its row opts in. Gate on the view a behaviour is FOR — not `mode === "x"` guards,
   not deny-lists (a deny-list grows a line per view).
8. **One home per concern.** Camera → `domain/cameraRig.ts`, focus ladder → `domain/focusLadder.ts`,
   click semantics → `domain/pickActions.ts`, the unlisted network → `src/data/unlisted.ts`, the stage
   light → `scene/objects/StageLight.ts`. Don't grow a second copy in the Engine or a component.
9. **The scene↔HUD hover pairing is sacrosanct.** The shared store channels (`hoverFilter`,
   `hoverNodeId`, `hoverSnapOrd`, `hoverMetaSnap`, `hoverBlock`, `hoverDataBlock`, `hoverSubmitter`, `hoverPlant`, `hoverCountry`, `hoverCohort`, `hoverNoteDay`),
   `.subject-paired`
   and the marker classes survive every refactor. Hovers preview, never commit. **A surface hovers the
   subject it would COMMIT** — `hoverSnapOrd` is a global tick, `hoverMetaSnap` one metagraph
   snapshot (keyed by `metaSnapHoverKey(metaId, ordinal)`), so the anchor-log row, the explorer's leaf
   row and the scene's tile all ride `hoverMetaSnap`: a row is a snapshot, not its tick, and the tick
   channel would light every band of the anchoring global. A data block rides `hoverDataBlock`
   (2026-11-09), lighting its snapshot's data mark, never the tile; every subject card's channel is
   pinned by `components/cardHoverBoundary.test.ts`.
10. **Honesty over decoration.** Every visual quantity comes from live data; absent data is an
    instrument state (NO SIGNAL / acquiring / standby), never a fabricated number; floors are labelled
    floors. Don't "fix" an honest gap.
11. **Design tokens first.** The HUD type scale and structural tokens over arbitrary values. New
    `text-*`/`rounded-*`/`tracking-*` token utilities must be registered in `lib/utils.ts` — see CSS
    trap 6, which is a silent failure.
12. **The observation ladder: live scene → measured history → individual records** (user,
    2026-09-09). Three depths, one subject: the 3D scene is the LIVE instrument, the measured
    history is rung 2, and the raw layer is the RECORD-level microscope.
    **Rung 2 is the History view** at `/trends` — one chart plane per network receding in depth,
    read at a shared instant. It had a second register, a long DOCUMENT behind RAW, until
    2026-10-07 (user: "not really raw, and mostly replaced by the scene"): **RAW is the records in
    every view.** History's records are the STORED BUCKETS of the measured history
    (`viewPolicy.rawSurface: "buckets"`, `components/datasection/TrendBucketsSurface.tsx`, user
    2026-10-08: "just show upstash records") for the span on screen and the committed scope (the
    plane brought forward, else the filter) — stored fields only, never the fold's derived totals;
    the Range and Moment cards' "Snapshot records" is the DOOR onto the anchor log
    (`components/trendDoors.ts`) — the snapshots behind the measurement. Charts are
    2D — the planes host `TrendChart` in DOM, so the type is crisp and the reading is flat-on, and
    depth carries the ROSTER rather than pretending to be data.
    Each step down is one deliberate gesture that CARRIES ITS CONTEXT (a chart range or the window
    hands its network and dates to the anchor log's search — one home, `components/trendDoors.ts`).
    Every new surface must name its rung and its bridges rather than invent a fourth depth. The two lower RUNGS complement each other on purpose: the measured
    history grows coarser with distance (tier retention) exactly where the raw layer's chain paging
    stays exact to genesis.

## Run & test

Next.js 16 (Turbopack for both `dev` and `build`), Node ≥20.9. Three.js from npm, no CDN deps. `gsap`
drives the scene↔raw-layer depth transition only — 3D animation is hand-rolled in the engine, HUD
micro-animation is CSS.

```bash
npm install
npm run dev        # http://localhost:3000, also serves the Next.js MCP at /_next/mcp
npm run typecheck  # tsc over the app AND scripts/ (tsconfig.json excludes scripts/; the dev server tolerates type errors)
npm test           # vitest
```

**Dev-server discipline: run ONE, shared** — Next 16 enforces it with a lockfile. Prefer the harness
background-run facility over `nohup`/`setsid` so the process stays tracked, and kill by PID
(`pkill -f "next dev"` exits 144 in this sandbox). Turbopack HMR picks up edits; restart only for
config changes or stale state. **Any edit to a LONG-LIVED SINGLETON needs a full page reload**, not
HMR — not just geometry built in constructors. A swapped module leaves the running instance on its
OLD methods, so you verify the previous build believing it's the new one. Reload after every such
edit.

⚠️ That is the engine and every `scene/` class — and it is also **`NetworkData` (`src/data/api.ts`)**,
which is the same shape: one instance, created once, holding the buffers. Cost real time twice on
2026-09-01, the second time as a user-reported "bug": a new `Activity` field was added in
`_metaActivity`, and the running singleton kept returning objects WITHOUT it, so a card that should
have read `idle` was repainted with the old value on every poll. The symptom is the tell — a
surface that renders correctly ONCE and is then "overwritten" on the next tick is a stale instance
serving a fresh render, not a state bug. Reload before you debug it.

⚠️ **Turbopack's persistent cache can serve a STALE `globals.css` compile, and it survives a plain
restart** — the chunk keeps one filename, so an old body ships under the same URL (found 2026-08-13:
the phone flight-dim rules were in the source for a day while the served chunk predated them, and
the "bug" was chased in the state machine first). When a rule is missing from the browser's CSSOM,
don't debug the cascade: kill the server, `rm -rf .next/dev`, restart. **A `:root` token edit is the
common case** (2026-09-26, twice in one session: the `--wash-*` family, then `--sel-*`): the JSX
hot-reloads and the token keeps its old value, so a measurement that reads the old colour is the
cache, not the CSS. Restart before doubting the edit. **The dev canary says so out loud**
(2026-10-04): `postcss/cssStamp.mjs` stamps the compiled sheet with its source's hash and
`DevCssCanary` compares it with `/api/dev/css-stamp` (the file on disk) — a `[CSS canary]` console
error is this trap, nothing else.

`next build` and `next dev` don't conflict (dev outputs to `.next/dev`), so the production check can
run alongside the dev server. Do it at phase boundaries: the build should be clean;
`/api/metagraphs` is `ƒ` (Dynamic — it calls `connection()`) and must answer with
`Cache-Control: public, s-maxage=300` so the CDN still caches it per URL.

### Verifying changes

There is no visual test suite — verify visual changes against the running app, in this order:

1. **The Next.js MCP** (`mcp__next-devtools__*`). Run `get_errors` first on any "is something broken"
   question: config, build and source-mapped runtime errors beat grepping console output.
2. **The chrome-devtools MCP.** A real browser, so it reaches interactive states directly (navigate,
   click, hover, wait, snapshot) and WebGL renders fine. It also reads compiled CSS via CSSOM, which
   is how specificity questions get settled for real instead of by reasoning.
3. **The Vercel MCP** once changes ship — the local Next.js MCP only sees the dev server.

Last-resort fallback, strictly worse (no clicks, no CDP): one-shot headless Chrome. WebGL needs the
SwiftShader flags or it fails with "Error creating WebGL context":

```bash
google-chrome-stable --headless=new --no-sandbox \
  --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader \
  --window-size=1400,900 --hide-scrollbars \
  --virtual-time-budget=12000 --screenshot=/tmp/shot.png \
  "http://localhost:3000"
```

Gotchas worth knowing before you burn time on them:

- **Two dev handles on `window`** (2026-10-24, dev builds only): `__dagStore` is the Zustand store
  (`getState()`, every setter — the fastest way to put the app in a state from a headless probe)
  and `__dagEngine` the running Engine (`globe`, `ctx.camera`, `transition`, `picking.pickablesFor()`).
  A probe that drives the store this way reproduces what a click does only when it calls the same
  setters the executor would; to test a real gesture, dispatch real pointer events.

- **The five 3D views ARE URL deep links** (2026-09-04): `/hypergraph`, `/geography`, `/snapshots`,
  `/trends`, `/supply` boot straight into their view, and `/blocks` into the Snapshots view's Blocks register (`components/RouteSync.tsx` seeds the store from the pathname), so a
  one-shot screenshot of a view needs no store edit. In-app switches publish those paths by shallow
  pushState — never a navigation, the engine must survive. The placeholder is a URL too since
  2026-10-03 (`/soon` — a real static route, kept out of the sitemap and the footer's view links
  and marked noindex), so the old seed-the-store trick is no longer needed for any view.
- **`--virtual-time-budget` runs very few frames**, so a fresh boot gets caught mid-intro. Use
  **`?slowmo=N`** (a dev flag like `?stats`, clamped to `[0.1, 20]`, values <1 speeding things UP) to
  inspect mid-flight states.
- ⚠️ **Every scene clock is FRAME-driven off a `dt` clamped to 0.05s, so a slow renderer stretches it
  in WALL-CLOCK time** — and the HUD, being React, does not ride that clock. Below 20 FPS the clamp
  bites and the ~3.3s view choreography takes `3.3 / 0.05 / fps` seconds: at SwiftShader's 2–6 FPS,
  13–40s. So a headless screenshot taken 15s after a view switch catches the transition still
  running, and the panels beside it are already populated — **a bare ledger floor next to an explorer
  full of measured ticks is the renderer, not the feed** (chased as a data bug for most of a session,
  2026-08-19; `?slowmo=0.25` ran the same entry out in a quarter the time, which is what settled it).
  Wait ~30s after a headless view switch, or drive it with `?slowmo`. The clamp itself is right — it
  is the standard guard against a post-stall jump — and at real frame rates it never engages.
- Benign console noise: `mojo ... rejected`, `PHONE_REGISTRATION_ERROR`, `BackForwardCache`.

## Architecture

A thin React/Next shell around an imperative Three engine, joined by a Zustand store. **Two data
lanes:** high-frequency visuals subscribe straight to `NetworkData` events with no React render; only
panel-facing state lives in the store.

The layering rule and its exact import boundaries are `src/engine/layerBoundaries.test.ts`. In brief:
**`domain/` is pure logic and data** — may import THREE's math classes, `config` and data types; not
`scene/`, addons, react, or store values. **`scene/` holds the Three adapters** — they own their
meshes and scratch objects, read domain and write GPU, and never touch the store or react.
**The ENGINE LAYER is the only layer that touches the store** — `src/engine/*.ts`, and only the
files named in `layerBoundaries.test.ts`'s `STORE_BRIDGE`. It is a LAYER, not a file (user,
2026-09-15: "the rule should not force things to be in one file, the rule is a concept/principal
and code refactoring should be able to be done within those bounds"). Worded as `Engine.ts` it
made a 2000-line module the price of the invariant; what actually matters is that the scene is
driven by plain data and one layer answers to the store. Splitting that layer is ordinary work —
silently growing a SECOND bridge is not, which is why the allow-list is explicit and why a stale
entry fails too. `import type` is free everywhere: the `Mode` string-union is a shape, not a
channel.

Two disciplines the tests only partly backstop: **every instanced slot is written or zero-scaled every
frame**, so a stale slot from a previous view can never linger; and **simulations emit through a ring
buffer that the owning adapter drains**, so a sim never reaches across views to mutate another's
nodes.

### One view is made of DOM, and the split is the same one

**History's chart planes are real DOM over the canvas, not WebGL** (2026-09-18). A chart is text, axis
labels, a tooltip and a hairline; drawn into a texture it is either blurry or a re-raster every frame,
and it would be a second chart implementation. In DOM it is `TrendChart`, crisp at any scale, with
its tooltips and its accessible names for free.

The split of labour is the subject callout's, exactly: **pure pose math in `domain/trendStack.ts`**
(slots, stagger, the focus re-deal, paging — arithmetic over plain objects), **the projection in the engine
layer** (`src/engine/TrendStackSync.ts`, `CalloutSync`'s sibling: a narrow state struct in, one
`matrix3d` per frame onto each `[data-plane]` anchor, zero allocation, and an idle skip that returns
before any DOM write when the camera, the canvas box and the requested poses are all unchanged), and
**the planes themselves in React** (`components/TrendStack.tsx`, which owns everything inside a plane
plus its opacity, paint order and interactivity). `scene/` never sees React; the projector takes a
plain slice from the Engine rather than reading the store, so no second store bridge appears. Position
therefore never triggers a render, and a render never fights the engine for the `transform`.

⚠️ **The hard limit is compositing: a DOM layer sits WHOLLY in front of the canvas**, whatever the
depth buffer says. Nothing WebGL can occlude a plane or pass between two of them. The planes are
OPAQUE CARDS (user, 2026-09-19), so the view's one WebGL object — `scene/views/TrendsView.ts`'s
ground — is only ever seen beside and below the deck, never through it; depth is carried by
occlusion, the stagger and scale, never by opacity. Any new 3D mark in this view has to answer the
same compositing question.

The shared node population is not placed here at all: `viewPolicy.fleet` reads `parked`, so the fleet
gathers to the staging grids and fades on the doc overlay's own clock (`fleetFaded`/`fleetHolder` in
`domain/viewTransition.ts`) rather than being given poses a stack of charts has no honest place for.

### Where things live

| Path | Responsibility |
|---|---|
| `app/` | Next App Router. `globals.css` is **the one stylesheet**; `[view]/` serves the five routed 3D views (`/trends` is the History VIEW; its RAW is the stored buckets); `/about` is the **DOC OVERLAY** (2026-09-04) — it renders AppShell with a scrollable document layer over the live scene (`components/DocLayer.tsx`; content in `components/docs/`, opened/closed by store `docPage` with no engine reboot; /about still server-renders its prose for crawlers and carries the **experimental disclosure** that used to be an always-on banner, retired 2026-08-09: a permanent banner over a live instrument reads as an alarm). The footer's About entry toggles the overlay. (The `/design` styleguide was deleted on 2026-10-07 — user: users don't need it; the tokens live in `globals.css` and the components are their own reference.) `--warn-soft` is /about's amber (shared with the raw layer's JSON booleans and the pulse strip's STALE dot). `api/*` are the server-side data routes. |
| `components/` | React panels, each reading/writing the store. `SceneCanvas` mounts the engine (dynamic-imported so Three never enters the server bundle). `components/explorer/` is the ONE explorer card (2026-09-26): every view's tool card is a description handed to `Explorer.tsx`, never a layout of its own — the design and its deviations are in `docs/superpowers/design/2026-09-26-explorer-card/`. |
| `components/ui/` | The adopted shadcn/Radix primitives. |
| `src/store/store.ts` | The Zustand store — mode, filter, selection, hover channels, `section`, phone UI state. |
| `src/data/` | The live network data layer (`api.ts`'s typed `NetworkData` singleton, `network.ts`'s accessors), the pure row builders, the display vocabularies. No simulation. |
| `src/engine/Engine.ts` | The imperative engine and the store bridge's main file: render loop, morph, camera, focus resolution, command bridge. |
| `src/engine/Picking.ts` | Engine-layer, beside `CalloutSync`: the raycast, the hover channels and the click's decision table, behind the Engine's own gates (2026-10-24). |
| `src/engine/PlantLabelSync.ts` | Engine-layer, the same mechanism's third instance: projects the Supply plant's tank and bracket anchors (`SupplyView.labelAnchors`) through the camera and writes one `translate3d` onto each `[data-plant-anchor]` per frame, with an idle skip (`components/PlantLabels.tsx` owns the words inside). |
| `src/engine/TrendStackSync.ts` | Engine-layer, alongside `CalloutSync`: projects History's plane poses through the camera and writes each `[data-plane]`'s `matrix3d` per frame (above). |
| `src/engine/config.ts` | **Pure static data only** — endpoints, the `COLORS` mirror, the `METAGRAPHS` catalog, poll tuning. No math, no derived tables, no UI copy. |
| `src/engine/domain/` | Pure logic + data (below). |
| `src/engine/scene/` | The Three adapters — `SceneContext`, `Globe`, `objects/*`, `views/*`. |
| `src/util/` | Shared formatters (`format.ts`) and the date rule's one home (`localTime.ts`: day-only labels are UTC days, clock times are local with a zone tag; `components/Stamp.tsx` renders it). |
| `src/palette/` | The deterministic identity-hue generator. |
| `lib/` | `utils.ts` (`cn()`), `mgVars.tsx` (**intentionally not yet mounted app-wide — don't delete as dead code**). |

### The domain modules

New behaviour lands in `src/engine/domain/`, each module with a colocated test that is its real
specification. Most are named for exactly what they own; these are the ones worth knowing about before
you start:

- **`viewPolicy.ts`** — the per-`Mode` allow-list behind convention 7: canvas, morph target, sim gates,
  shown geometry, pick sources, DoF eligibility, camera floors, which views publish `selNodes`, whether
  the fleet is placed or parked, what the bottom band holds, which surface RAW shows, whether the
  camera idle-orbits, and whether the explorer follows the open card down or rests on the view's
  axis (`explorerDepth`).
- **`focusLadder.ts`** — the focus/zoom ladder as data: one rung table per 3D view plus the cross-view
  carry policy. `finerLevels()` is the single source `pickActions` derives deselect stepping from.
- **`pickActions.ts`** — the click/select decision table (see *Selection semantics*).
- **`dimModel.ts`** — filter/hover/country dim and emissive resolution, called directly by the scene.
- **`ledgerBands.ts`** — the byte bar's spec as pure data, **with the honesty rules encoded here rather
  than in the adapter**.
- **`countryShape.ts`** — the country drill's shape math over the topology.
- **`trendStack.ts`** — History's whole spatial grammar as pure data: the staggered slots, the focus
  RE-DEAL (the focused plane takes first place and the planes ahead of it slide back one slot — user,
  2026-09-19), the paging clamp, and `focusDepth()`, which is the only number the camera's
  lean takes from the stack.

### The render loop

Five named phases in a fixed order: inputs → camera → motion → derived frames → scene writes. **The
contract is that nothing may mutate a pose after the phase that derives from it.** New per-frame work
goes in the phase whose inputs it needs, never earlier.

### Two lighting systems: the RIG blends, the STAGE LIGHT claims

**The rig is the scene's own key/fill/rim** (`domain/sceneRig.ts` + `scene/objects/SceneRig.ts`) —
an ambient plus three DIRECTIONALS, per-view rows blended by the same presences the stage light's
claims are scaled by. Directional is the design, not a detail: a point light inside the field lights
every node from a different direction, so the population never resolves into one lit scene and every
sphere reads as a flat disc. The fill is directional for the same reason — ambient lifts every face
equally, which is the flatness the rig exists to undo. **Aimed from the CAMERA** (the studio
convention: the rig follows the actor), so orbiting can never swing the lit side out of view;
elevation follows the camera's PITCH as a delta from the view's resting pitch
(`domain/cameraRig.restPitch`) — byte-identical at the resting poses the rows were tuned on, and a
dive or vertical orbit carries the whole rig, the geo sun included (was world-absolute, which died
at any pose off the resting pitch — user, 2026-08-30). **A light is a TEMPERATURE, not a palette hue** — rows carry a −1…+1
axis resolved by `tempTint`, which is why lighting owns no colour literal and no allowlist entry.
`RIG_PAPER` takes every channel down on the light ground (ambient hardest, key least): a ~0.95-L page
is its own bounce card, so on paper the rig narrows to FORM and presence keeps riding the ink system.
⚠️ When every view's weight is ~0 the blend HOLDS the last frame — normalising a zero would black the
scene out at the gather boundary.

**The geo row's key IS the globe's SUN** — one vector, two consumers (`GeoViewHost.sunUniform`), so a
chip's lit side and the surface's day side can never disagree. Camera-relative by construction, which
is deliberate: the globe spins to face a selection, and a geographically-honest sun that left the
viewed hemisphere dark would be the wrong kind of honest. Both grounds shade through one expression
with opposite numbers, because they are opposite substances — dark is emitted light (the day side
glows more), paper is ink (a lit face carries LESS of it) — and the channel follows the substance:
dark shades colour, paper shades presence.

**The chips mirror a stock studio environment** (2026-08-30): `SceneContext.nodeEnv` bakes three's
own `RoomEnvironment` once (PMREM, sigma 0.35 — the lamps SMEARED so no grazing view can spike the
bloom; found live as a vertical bloom gradient on the parked grids and a bottom-front flash),
`envMapRotation` aims the lit ceiling at the resting ~40° camera, and `NodeFabric.ENV_INT` states
the per-ground intensities. Per-view gain rides `viewPolicy.chipEnv` — the ledger runs HALF: its
coplanar trays mirror the env in unison and wash at full sheen, but zero went bland and cut the
chips' selective-bloom feed (both user-corrected the same day). Flipped at the transition BOUNDARY
for 3D↔3D (the setSimFlags rule — parked chips are in plain view), at switch time only on the
flat park path. The spheres skip the env — hyper's orb look is fresnel-carried.

### The stage light claims, it is never switched off

There is ONE `THREE.SpotLight` for the whole app (`scene/objects/StageLight.ts`). The Engine sets its
per-view presence each frame *before* the view updates; a view that wants it calls `claim(view,
subject, …)` and the strongest claim wins; `update(dt)` stages from `STAGE_LIGHTS[claimed]`, eases,
then **releases the claim**. So **not claiming IS off** — there is no `spotOff` to forget, which is the
bug class the previous per-view-light + registry arrangement kept guarding against. A view's presence
is already applied centrally, so a claim must not multiply by its own fade again.

`StagedView` (`domain/stageLight.ts`) is the type that says which views stage a light — the three
STRUCTURAL 3D views and the Supply plant stage one (the plant for its subject tank, on its own cold rig row), and History
stages none: its only WebGL object is a hairline ground drawn with an unlit material, and the planes a
lamp would want to reach are DOM. The ledger's claim is **paper-only** (its dark chamber stays lit by its own glass and emissive
snapshots, and emphasis there is the four colour dim tiers — on paper those need the lobe's help, see
the lamp rule below). Claiming
for an unstaged view is a compile error, not a silent no-op.

**The claim follows the LADDER, and there is ONE claim per view.** Hyper's subject is the staged
NODE, else its hub, else the DAG core — the same coarse→fine order every other emphasis follows; the
node branch is an *else-of*, not a second claimer, because a node select commits its network too and
two claims would decide the light by call order instead of by the ladder. The subject is the HOVERED
node when there is one, else the committed one (hover previews at emphasis strength, like the dim and
the glow) — deliberately NOT the callout's rule, which mirrors the box and so only moves on a commit.
The anchor is layout data: `Globe`'s one `_hyperAnchorOf`, shared with the callout. Hyper stages three
subjects at three scales from one row, so a node carries its own `heightNode`/`angleNode` — the finer
the subject, the lower and tighter its stage.

⚠️ **A LAMP IS NOT THE SAME INSTRUMENT ON BOTH GROUNDS.** On dark a claim's wash lands on
an emissive node against a black ground; paper is a bright field that competes with it (see `src/theme/CLAUDE.md`),
so the identical claim reads as nothing there —
and pushed far enough it desaturates the ink toward white, which is the ink lane failing rather than
emphasis working. Rows state `intensityPaper` between those two measured ends, and the test pins the
DIRECTION (a paper level is always higher), never the numbers. The ledger is exempt by construction:
its claim is paper-only, so its one `intensity` already is its paper number.

### Three camera principles

1. **Framing math consumes layout data** — records, anchors, orbit slots — never rendered transforms.
   `getWorldPosition`/`getMatrixAt` in an Engine framing path needs a justified `render-state OK`
   marker (rule 6 enforces this).
2. **View emphasis moves the structure, not the camera.** Shared, lockstep and policy-driven beats
   composed camera cleverness; camera poses stay dumb. The Snapshots chamber has ONE pose at every
   rung (`FOCI.ledger`, a subtle angle; a commit tilt became that pose, user 2026-11-01). Where a view
   *does* answer a commit with the camera, it gets **ONE pose with ONE state-keyed variation**.
   **History is that instance**:
   `trendFocusPush` slides `FOCI.trend` a little way down its own view axis while a focus has re-dealt
   the stack (`trendStack.focusDepth()`, layout data — never a projected plane), and back out when the focus
   clears, so every rung of `LADDERS.trend` inherits it by delegating to the resting pose. It is a
   push, not an orbit: the planes host real text and present flat-on, so a lean that turned the
   camera would skew the charts it exists to emphasise. A focus the visible window no longer holds
   (paged away, re-ranked out) answers 0: the lean releases rather than standing over a stack that
   did not move. The stack has ONE layout — a flat "Align to front" column was built and removed
   (user, 2026-09-19). Three bespoke ledger framings (a lane nudge, a node
   framing, a per-lane fly) were built and **retired** because each added a pose the user had to learn;
   don't grow a fourth. **Hyper's per-node framing went the same way** (2026-08-13): a node there is one
   bead on a shell, and diving to it lost the hub and shells that say what it belongs to, so the rung
   delegates to its network's framing — *"it should behave the same as when (only) a metagraph filter
   is selected"*. **A rung without a pose of its own inherits its parent's**, it does not invent one.
3. **Every commit is acknowledged, and a same-pose commit takes the NUDGE.** Principle 2 leaves rungs
   whose destination is the pose the camera already holds, and a dead 1.4s no-op reads as a broken
   click. `isSamePose`/`nudgeMix` (`domain/cameraRig.ts`) answer with a 0.55s push toward the pose's own
   target and back out, contributing exactly 0 at `t=1` so the tween still lands on the committed pose.
   It does **not** raise `cameraFlying` — that flag marks a flight in which the scene can be seen changing,
   and here it isn't. A node commit is answered in **every** 3D view, gated on the canvas allow-list (convention 7),
   never a list of modes. **Where the STRUCTURE turns to the subject, the camera holds** (user,
   2026-10-25: "rotation is enough") — a resolver passing `structureMoves` (geo's spin to a network,
   a cohort, a node) gets no nudge on a same pose; the turn is the acknowledgement, and the HUD dim
   rides the held window.

⚠️ **The three global camera levers share one exemption, and one of them RAMPS** (user, 2026-08-13;
the third lever 2026-09-02). `dollyBack`, `railsLean` and `aspectFit` (the portrait fit — √ of the
width deficit on narrow aspects, identity at desktop; a resize crossing a 4% aspect gate re-resolves
the pose) all scale `(pos − target)` about the target, so a pose whose target is a composed look-at
rather than the subject — `nodeFraming`, `cohortFraming` — is exempt from ALL THREE; the exemption
belongs to the POSE, and `_tweenTo`'s one `dolly` flag gates every lever. And the
rails-hidden lean fades out as the pose closes in on its subject: hiding the rails frees **horizontal**
width while the FOV is **vertical**, so the radial dolly buys width by spending vertical fit — free at
a resting pose, whose subject runs wide, and a crop at a deep rung, whose subject (a co-located stack,
a hub's shells) is height-bound. `restOrbit(view)` reads the resting orbit out of `FOCI`, so re-tuning
a resting pose re-tunes the ramp with it, and `RAILS_HIDDEN_DOLLY` stays the one lever — it is what
"full lean" means, not a second knob.

**In Geography a drag orbits the SUBJECT** (2026-10-19; `domain/subjectOrbit.ts`,
`viewPolicy.dragOrbitsSubject`, the geo section of `src/engine/scene/CLAUDE.md`): the view's poses
look at a composed sky point rather than at the subject, so the stock orbit swung the node out of
the frame. The camera pair turns rigidly about the committed node, cohort or country's own anchor,
else the globe centre, and the subject keeps its place in the frame. The other 3D views keep the
stock orbit: their poses look AT the subject (a hub, the chamber), so orbiting is already about it.

⚠️ **Three's raycaster ignores `object.visible`.** Hiding a group does not stop it being picked — it
has to be left out of `pickSources`.

**Double-tap zooms, on TOUCH only** (`domain/tapZoom.ts`, 2026-08-13). Not a three.js feature —
OrbitControls' touch map is one finger rotate, two dolly/pan, with no constant for a tap pair — so the
recognizer is hand-rolled in the Engine over `pointerup`. Three decisions carry it: the step is a
**dolly toward the current `controls.target`, never a re-aim onto the tap point** (a map zooms at the
finger because you navigate a plane; here the pose system owns where the camera looks); a second
pointer down invalidates the pair *and* a running step, because a pinch dollies the same axis; and the
pair's **second click is eaten**, or it would toggle off the hub / country / tile the first tap just
committed. A pair landing mid-flight retargets the tween's destination rather than fighting it — and
not through `_tweenTo`, which would compose `dollyBack` and `railsLean` in a second time.

## Deploying (Vercel)

Target host is Vercel; any Node host works. The trends backend needs `CRON_SECRET` and the Upstash
Redis tokens as env vars; the AI notes add `GATE_API_KEY` (the Constellation Gate, free model) and
optionally `GATE_MODEL`; the visitor counts (`/api/views` counts, `/api/views/send` signs one Digital Evidence record every
2 hours) add `DED_API_KEY`, `DED_ORG_ID`, `DED_TENANT_ID` and `DED_SIGNING_KEY`, Production scope only so a
preview never writes — the rest of the app needs none.

Enabled now, on the **Pro plan** (upgraded 2026-09-06 for the trends cron): a clean `next build` with
the route caching above; **security headers** in `next.config.mjs` (a moderate CSP — inline
script/style for the Next runtime, `img https:` for logos, `connect https:` since the Constellation
host set is open, plus telemetry; dev adds `unsafe-eval`/`ws:`/`http:`), added for reputation-scanner
posture after a scanner NRD-isolated the fresh domain; Speed Insights + Analytics in the layout, both
no-op off Vercel; and five Vercel Crons (`vercel.json`): a 15-minute one hitting `/api/trends/sample`,
which merge-writes into Upstash Redis (the Vercel-native marketplace integration) holding the trends
timeseries, and a quarter-hourly one (`7,22,37,52 * * * *`) hitting `/api/notes/warm`, which rewrites the AI notes
that are due, under the same `CRON_SECRET`; a third (`3,18,33,48 * * * *`) samples the data
submitters, a fourth (`0 */2 * * *`) hitting `/api/views/send` signs the visitor record, and a fifth
(every 10 minutes) hitting `/api/supply/stakes/sample` stores the ledger reading and the holder wallets' stake — see
`app/api/CLAUDE.md`.

⚠️ **Crons fire on the PRODUCTION deployment only — a PR preview is not production.** The preview
deploys the trends routes against the SAME Upstash store (the marketplace env vars span all three
scopes), so its History view shows real history — and that token CAN write, so two rules keep a
preview out of the store. `CRON_SECRET` is deliberately absent from the Preview scope and the trends
sampler FAILS CLOSED without it; don't "fix" a preview's 401 by adding the secret there. And **AI
notes are written by production only** (`notesWritable()`, `app/api/notes/store.ts`, failing closed —
locally only `next dev` with `NOTES_STORE=memory` writes, into memory): a preview
serves the notes already cached and answers a miss with no card, so its visitors never write notes
from unmerged code, spend the model's quota or count into production's note stats. Deploys and downtime self-heal:
the cursor lives in Redis, and the next production run catches up to 30K records per chain (~a day
of the busiest chain) with no hole; beyond that the gap is accepted and
`scripts/rebuild-trends.ts fill --from=<day> --to=<day> --recompute` repairs the affected days.

⚠️ **The store is shared by every deployment, so a change to WHAT IS STORED ships reader first**
(learned 2026-10-08). A backfill run from a branch wrote new fields the deployed code then
misread (its derivation subtracted them), and production's History was wrong until the branch
shipped. Order: deploy the code that READS the new fields (and tolerates their absence), then run
the backfill; or keep the new fields invisible to the deployed reader. For the same reason every
key keeps its fixed `mainnet` segment (`t:mainnet:…`, `geo:mainnet:…`, `stake:mainnet:…`,
`ai:mainnet:…`, `sub:mainnet:…`, `views:mainnet:…`): it is one constant, `STORE_NS` in `app/api/trends/keys.ts`, and the
four families' `keys.test.ts` files pin the strings — a changed segment orphans years of history.

⚠️ Web Vitals do NOT capture the WebGL frame rate — use the engine's stats.js for that (dev-only, or in
prod via `?stats`, so it never shows for real users).

⚠️ **The Supply view's stocks depend on a RATE-LIMITED upstream path** (2026-12-03). The ledger figure
comes from L0's `/delegated-stakes/rewards-info`, and the L0 load balancer's CDN blocks that whole path
for a source that asks too often — twice so far (2026-12-02, 2026-12-03), at a limit nobody knows;
don't probe it. So every request on it goes through ONE gateway (`app/api/supply/delegatedStakes.ts`)
and is made by ONE sampler alone (both held by `delegatedStakesBoundary.test.ts`): the cron
`/api/supply/stakes/sample`, every 10 minutes, reads the ledger figure (`rewards-info`, beside that
moment's total) and 2 wallets' stake, and stores them in Upstash (`stake:mainnet:ledger`,
`stake:mainnet:wallets`); `/api/live/supply` serves them from there, so no visitor's request, preview or
dev server asks anything on the path (the ledger read moved to the cron 2026-12-08 — user decision; with
nothing stored yet the route answers 503, so a fresh store shows no Supply levels until the sampler's
first run). A 403 or 429 shuts the path for an hour, and the refusal is stored and holds every later
run; a ledger reading more than a day old (`LEDGER_MAX_AGE_MS`: the sampler stopped) is treated as none;
the view stays up on its last complete reading (held in memory), dated, a 503 only for an instance
that never had one. The trends stake sampler (`app/api/trends/stake.ts`, called hourly from
`/api/trends/sample`) reads the delegated-stake REGISTRY, `/node-params`, a different path — as does
`/api/node-names` — and never touches `/delegated-stakes/*`. `app/api/CLAUDE.md` has the detail.

**The social card is a STATIC frame of the intro** (`app/opengraph-image.png` + `.alt.txt`, user
2026-11-03): the Geography stop at 1200×630, globe turned to the US with Europe on the rim. It
replaced a generated card (`opengraph-image.tsx`) whose Satori fallback font drew the title thin and
the spacing uneven. Re-capture it from the running tour (hold a stop with a press on the canvas)
rather than hand-making one; X caches a link's card, so a new image reaches new posts only.

**Pro is active but its other levers are still unused** — Skew Protection (the app is a long-lived
open tab and a deploy can break chunk loading in open tabs), a cron pre-warm for `/api/metagraphs`,
WAF/rate-limiting on `/api/*`, and a licensed geo provider all remain future upgrades, not things the
plan bump was for. KV is no longer not-applicable: Upstash Redis holds the trends timeseries (above).
Still not applicable: Image Optimization (no `<img>`), Postgres/Blob (nothing else persists), Edge
Config (no other secrets need it).

## Where the rest of this lives

The detail below moved out of this file on 2026-08-31 so a session pays for it only when it is
working in that area. Each is a `CLAUDE.md` in the directory it describes — **read the one for the
area you are touching before you change anything there**; they carry the same authority as this
file, and the rules above govern them.

| Area | File | Covers |
|---|---|---|
| React HUD | `components/CLAUDE.md` | the four-zone shell, the slab/card grammar, Instrument-Glass, CSS traps, the subject callout |
| Three adapters | `src/engine/scene/CLAUDE.md` | nodes/layers/the filter, the whole Snapshots chamber, and History's ground |
| Pure logic | `src/engine/domain/CLAUDE.md` | the 3D↔3D transition, selection semantics |
| Engine | `src/engine/CLAUDE.md` | the look rows, emphasis knobs and the empty `?tune` panel framework |
| Data layer | `src/data/CLAUDE.md` | the snapshot stream, anchoring & fees, the tick lifecycle, the measured-history path the History view reads |
| Networks | `src/net/CLAUDE.md` | a metagraph's address lineage and its retirement |
| Theme | `src/theme/CLAUDE.md` | light/dark and the ground questions it forces |
| Server routes | `app/api/CLAUDE.md` | every `/api/*` route and its caching |

⚠️ If a rule here and a rule there disagree, the area file is the more specific and wins for that
area — but a rule in **The rules** above is global and never overridden locally.

## Dev workflow

- **Feature work runs on the superpowers plugin flow**: brainstorm → written plan → subagent-driven
  implementation with per-task review gates, then a final whole-branch review before merging.
- **Design work runs component-by-component against the LIVE app** — brainstorm on the real rendered
  component in the running app, agree the outcome, implement immediately. **No separate spec or plan documents for design sessions**;
  they drift out of sync. Light per-change gates (`tsc` + `vitest` + a targeted visual check) and one
  full verification pass at the end (prod build with dev stopped, a screenshot suite, reduced-motion,
  tablet and phone re-verifies).
- **The work ledger is `.superpowers/sdd/progress.md`** — append per-task status, decisions and
  adjudications there as work lands, so any session can resume with context. Durable decisions
  graduate into THIS file.
- **New behaviour lands in `domain/` with a colocated test.** That's rule 4, and it's also the
  mechanism by which this file stays short: a rule with a test needs one line here, not a section.
- **Preserve the three.js↔UI interaction coupling in every refactor** — it's a standing review lens.
- **Commit trailer**: end commit messages with `Co-Authored-By: Claude <noreply@anthropic.com>` — no
  model name, so the line can't go stale (PR bodies: `🤖 Generated with
  [Claude Code](https://claude.com/claude-code)`).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
