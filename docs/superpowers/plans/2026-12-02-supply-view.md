# The Supply View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fifth 3D view, **Supply** (`/supply`), that draws $DAG as a plant of tanks and pipes: the mint flowing in, the burn flowing out as counted beads on equal pipes, and the ledger supply partitioned once into liquid, staked and locked tanks per holder group (Team, Exchanges, Bridge, Community), live.

**Architecture:** A new `Mode` (`supply`) joins `View3D` and opts in through its own `viewPolicy` row (convention 7). The plant is pure layout data (`domain/plantLayout.ts`), drawn by one scene adapter (`scene/views/SupplyView.ts`). Its text (readouts, share bars) is DOM, projected by an engine-layer sync, the way `TrendStackSync` places History's planes. The stocks come from a new shared live route. The flows come from the exact read of each global, extended to decode rewards, staking and fee payers. Bead trains are a pure accounting module plus one instanced pool. Selection is a new pair of store fields (`plantBracket`, `plantPart`) written only through the decision table and the one executor.

**Tech Stack:** Next.js 16 App Router (server routes, `connection()`, `unstable_cache`), React + Zustand, vanilla Three.js (`InstancedMesh`, plain materials in Phase 1), vitest, Upstash Redis (Phase 4, the trace, only).

**Spec:** `docs/superpowers/specs/2026-12-01-supply-view-design.md`

## Global Constraints

- **Rule 1** (`src/engine/layerBoundaries.test.ts`):
  - `domain/` is pure.
  - `scene/` never touches the store or react.
  - Only `Engine.ts` and `Picking.ts` (`STORE_BRIDGE`) read the store.
  - New engine-layer syncs take a plain slice from the Engine.
- **Rule 2** (`components/selectionBoundary.test.ts`): plant selection is written only through `pickActions` + `applyClickActions`. Add `Plant` to that test's setter regex.
- **Rule 3**: no raw hex in `scene/` or `components/`. Plant colours come from CSS tokens through `sceneColors`, and a fee line takes its network's identity hue.
- **Rule 4**: every value export of a new `domain/` or `src/data/` module is referenced by its sibling test.
- **Rule 5**: beads are ONE `InstancedMesh` with a fixed pool. Every slot is written or zero-scaled every frame. Allocation happens only at event time, marked `event-time`.
- **Rule 6**:
  - `SupplyView` implements `SceneView`, and its name is added to `scene/views/sceneView.test.ts`'s list.
  - No `Mode` string compares under `scene/`.
  - `SupplyView` never writes `group.visible`; the Engine does, from `show.supplyPlant`.
- **Rule 10**:
  - An absent reading is NO SIGNAL / "reading…", never a number.
  - A total over reads that did not all land is a floor ("at least").
  - A measured zero is a plate, not an omission.
  - A level moves only when a reading lands.
- **Convention 7**: gate on `viewPolicy` fields (`show.supplyPlant`, `pickSources: "supply"`, `metagraphCard: "feeLine"`, `exactWindow`), never on `mode === "supply"` outside the existing per-mode dispatch chains. Those chains are `ExploreRail`, `VitalsBand`'s `ViewCells` and `RecordsSurface`, each of which gains one arm.
- **Convention 9**:
  - The new channel `hoverPlant` previews and never commits.
  - A fee line also pairs on `hoverFilter`.
  - A card's hover is pinned in `components/cardHoverBoundary.test.ts`.
- **Words (the spec's vocabulary):**
  - Supply, mint, burn, Inflow and outflow, Team, Exchanges, Bridge, Metagraphs, Community.
  - "locked by the protocol", never "burned" or "lost".
  - Locked's two kinds: "no key exists" / "frozen by the protocol".
  - Amounts say "$DAG"; bare "DAG" names the network.
  - "nodes", never "machines".
  - "reached KuCoin within 2 hops", never "sold".
  - An ordinal is bare. No emoji. No `title=` on HUD elements.
- **Credits**: every DAGScan-derived group or queue shows "Labels: DAGScan" (or "Queue: DAGScan") on its card.
- **Fetches**: own-server fetches go through `netUrl()` (`src/net/netUrlBoundary.test.ts`). A HUD read of a feed holds it through `useFeedRead` (`components/feedReadBoundary.test.ts`).
- **Server routes**:
  - Static GETs call `await connection()`, never `force-dynamic`.
  - Live routes use `memo` + `cacheControl(cacheWindow(…))` from `app/api/live/`.
  - Crons fail closed without `CRON_SECRET`.
- **Commits**: one per task, after its tests pass. Trailer: `Co-Authored-By: Claude <noreply@anthropic.com>`.
- **Verification**:
  - Run `npx vitest run <file>` per step and `npm test && npm run typecheck` before each commit.
  - A task that changes the scene or the HUD ends with a look at `http://localhost:3000/supply` (ONE shared dev server; reload after editing a singleton).
- **Spec constants, verbatim:**
  - Mint 2% a year of current supply.
  - `EPOCHS_PER_YEAR = 485_502`.
  - Split: protocol 0.30, Stardust 0.25, validators 0.135 (0.10 + 0.035 commission), delegators 0.315.
  - Protocol wallet `DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX`.
  - Stardust primary `DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh`.
  - Stranded address `DAGSTARDUSTCOLLECTIVEHZOIPHXZUBFGNXWJETZVSPAPAHMLXS`, 43,430,294.88.

## Review Focus

These are the inputs most likely to bite a reader that no feature test would otherwise reach, most likely first. Each has its test added to the task named.

1. **One stock endpoint fails while the others answer** (e.g. `rewards-info` 503, `circulated-supply` OK). The planes must never be computed from readings of different fetches. The route holds the last complete reading with its age, or answers 503, and the plant says NO SIGNAL. Pinned in Task 3 (`readStocks` all-or-nothing).
2. **Readings that disagree because they were taken moments apart**: the labelled balances sum to more than circulated supply, so Community's remainder would be negative. No level is drawn below zero. The partition flags `mismatch`, and Community's card says the readings disagree by N. Pinned in Task 13 (`partitionHolders` mismatch case).
3. **The live window holds globals whose exact read failed or has not landed, or the view is left and re-entered mid-read.** The totals count each ordinal once, start at the oldest LANDED read, and say "at least" while any is missing. Pinned in Task 8 (`foldWindow` idempotence and floor cases).
4. **Two sources name the same wallet**: the protocol's own team list and DAGScan both name the protocol and Stardust wallets ("Treasury", "Stardust Collective"), or a locked-set wallet carries a DAGScan label. It is counted once, in the order locked set, the protocol's team list, a metagraph's own wallets, then DAGScan's label, and a locked-set wallet is in no group. Pinned in Task 13 (`groupOf` precedence).
5. **A burst bigger than the bead pool** (an 850K transfer next to a mint train and a withdrawal payout). Trains queue rather than drop, the totals stay exact, and the queue drains in release order. Pinned in Task 9 (`BeadFlow` saturation case).

---

## File Structure

**Phase 1, new:**

| Path | Responsibility |
|---|---|
| `src/data/supplyFacts.ts` | The protocol's constants: mint rate, epochs, split, the team wallet table, the locked set, the stranded address. |
| `src/data/supplyStocks.ts` | `SupplyStocks` type; `stockPlanes()`: ledger → liquid / staked / locked. |
| `src/data/holderGroups.ts` | Label → group table, `groupOf`, `partitionHolders` (counted-once invariants). |
| `src/data/supplyWindow.ts` | `foldWindow`: the live window's minted / burned / net from exact reads. |
| `src/data/supplyEvents.ts` | One exact read → the pipe events it releases (mint drops, fee lines, bus crossings, valves). |
| `src/engine/domain/plantLayout.ts` | Part / bracket / pipe ids, positions, tank level from share, plates, scale lines, anchors. |
| `src/engine/domain/beads.ts` | Denominations, `trainOf`, fraction accumulation, `BeadFlow` (the fixed-pool sim). |
| `src/engine/scene/views/SupplyView.ts` | The plant's meshes, bracket frames, the bead pool; `SceneView`. |
| `src/engine/scene/objects/BeadPool.ts` | The instanced bead mesh writing `BeadFlow`'s state. |
| `src/engine/PlantLabelSync.ts` | Projects `[data-plant-anchor]` DOM labels per frame (TrendStackSync's sibling). |
| `components/PlantLabels.tsx` | The readouts and bracket share bars as DOM. |
| `components/SupplyExplore.tsx` | The explorer description (brackets → parts). |
| `components/inspector/SupplyPane.tsx` | The Supply card. |
| `components/inspector/PlantPartPane.tsx` | The bracket and part slots; renders a Vessel or Flow body by kind. |
| `components/inspector/supplyCards/*.tsx` | The bodies: `VesselBody`, `FlowBody`, `DeckBody` (Inflow and outflow), `TeamSent`. |
| `components/vitals/SupplyCells.tsx` | The four band cells. |
| `components/datasection/SupplyRecordsTable.tsx` | RAW: one row per reward, fee, crossing, staking event. |
| `app/api/live/supply/route.ts` | Stocks + holder balances + group stake, memoised and edge-cached. |
| `app/api/supply/stocks.ts`, `labels.ts`, `wallets.ts` | The route's server reads (L0 stocks, DAGScan labels, block-explorer balances, L0 stake info). |
| `app/api/supply/sent/[address]/route.ts` | Team wallets' sent transfers, paged; team addresses only. |
| `app/api/supply/unstakes/route.ts` | DAGScan's unbonding queue. |
| `app/api/snapshot/decodeRewards.ts`, `decodeStaking.ts` | Exact-read decoders for the mint and the staking flows. |

**Phase 1, modified:**
- The registration files listed in Task 1.
- `src/store/store.ts`, `src/store/applyClickActions.ts`.
- `src/engine/domain/pickActions.ts`, `focusLadder.ts`.
- `src/engine/Engine.ts`, `src/engine/Picking.ts`.
- `components/railCards.ts`, `railSiblings.ts`, `Inspector.tsx`, `ExploreRail.tsx`, `VitalsBand.tsx`.
- `components/datasection/RecordsSurface.tsx`, `components/RawSnapshotBridge.tsx`.
- `src/data/api.ts` (FEEDS), `src/data/types.ts` (`SnapshotExact`, `PickDescriptor`), `src/data/hoverSubject.ts`.
- `app/api/snapshot/cachedExact.ts`.

**Phase 4 (the trace), new:**
- `app/api/supply/trace/keys.ts`, `trace.ts`, `runTrace.ts`, `route.ts`, `sample/route.ts`.
- `src/data/traceAttribution.ts`.
- `components/inspector/supplyCards/WhereItWent.tsx`.

---

# Phase 1 — the basics

Order, per the spec: the plant with stocks and the mint / burn comparison first (Tasks 1–12), then the holder groups (Tasks 13–16), then staking (Tasks 17–18), then the remaining card, RAW and filter work (Tasks 19–21). Each task leaves a working app.

### Task 1: The view exists, routes, and is inert

**Files:**
- Modify:
  - `src/store/mode.ts:5` (`Mode`)
  - `src/engine/domain/viewTransition.ts:13,18` (`View3D`, `is3D`)
  - `components/views.ts:30` (`VIEWS`)
  - `components/icons.tsx:57` (`VIEW_ICONS`)
  - `components/aboutCopy.ts:304` (`ABOUT`)
  - `components/docs/AboutDoc.tsx:47` (`VIEW_QUESTION`)
  - `src/engine/domain/viewPolicy.ts` (interface + `VIEW_POLICIES`)
  - `src/engine/domain/focusLadder.ts` (`ResolverKey`, `LADDERS`)
  - `src/engine/domain/cameraRig.ts` (`FOCI`, `REST_POSE`)
  - `src/engine/domain/sceneRig.ts:57`
  - `src/engine/devTune.ts:58`
  - `src/engine/Engine.ts:1885` (`_resolvers`)
- Test:
  - `components/views.test.ts:66`
  - `src/engine/domain/viewPolicy.test.ts:7-8`
  - `components/railCards.test.ts` (mode lists at :41,44,528)
  - `src/engine/domain/viewSwipe.test.ts:16`

**Interfaces:**
- Produces:
  - `Mode` includes `"supply"`; `View3D` includes `"supply"`; `is3D("supply") === true`.
  - New `ViewPolicy` fields: `show.supplyPlant: boolean`; `exactWindow: boolean` (true where the view reads the whole live window's exact reads on arrival — `supply` only for now).
  - `pickSources` union gains `"supply"`; `metagraphCard` union gains `"feeLine"`.
  - `ResolverKey` gains `"supplyOverview"`; `FOCI.supply: CameraFraming`.

- [ ] **Step 1: Write the failing tests**

```ts
// components/views.test.ts — extend the PAGE_VIEW_PATHS expectation
expect(PAGE_VIEW_PATHS).toEqual(["/", "/geography", "/hypergraph", "/snapshots", "/trends", "/supply", "/blocks", "/data-blocks", "/about", "/soon"]);
// ("/supply" sits right after "/trends", since VIEWS lists supply after trend; every other entry keeps its place)
it("routes /supply to the supply mode", () => {
  expect(modeForPath("/supply")).toBe("supply");
  expect(pathFor("supply", "snapshots")).toBe("/supply");
});

// src/engine/domain/viewPolicy.test.ts
it("the supply row parks the fleet, draws the plant, picks the plant", () => {
  const p = VIEW_POLICIES.supply;
  expect(p.canvas).toBe(true);
  expect(p.fleet).toBe("parked");
  expect(p.show.supplyPlant).toBe(true);
  expect(p.pickSources).toEqual(["supply"]);
  expect(p.rawSurface).toBe("records");
  expect(p.bandContent).toBe("vitals");
  expect(p.aiNotes).toBe(false);        // the note is Phase 2 (spec, Cards)
  expect(p.metagraphCard).toBe("feeLine");
  expect(p.exactWindow).toBe(true);
});
it("no other view draws the plant or reads the exact window", () => {
  for (const m of MODES.filter((m) => m !== "supply")) {
    expect(VIEW_POLICIES[m].show.supplyPlant).toBe(false);
    expect(VIEW_POLICIES[m].exactWindow).toBe(false);
  }
});
```

Add `"supply"` to the test-local mode lists `MODES`/`CANVAS_MODES` (`viewPolicy.test.ts:7-8`), `viewSwipe.test.ts:16` and `railCards.test.ts`'s 3D-mode lists (it gets the tool card and no details cards yet).

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run components/views.test.ts src/engine/domain/viewPolicy.test.ts`
Expected: FAIL (no `supply` row / path).

- [ ] **Step 3: Register the mode**

1. **The view entry.** `VIEWS` gets `{ id: "supply", name: "Supply", slug: "supply", desc: "How much $DAG there is, what the mint adds and the burn removes, and who holds it." }`, after `trend` and before `soon`.
2. **Icon.** `VIEW_ICONS.supply = Gauge` (lucide). This is the spec's default and is final in Phase 2.
3. **About copy.** Write `ABOUT.supply` and `VIEW_QUESTION.supply` in /about's human voice. `VIEW_QUESTION.supply`: "How much $DAG is there, and is usage eating into inflation?"
4. **The policy row.** `VIEW_POLICIES.supply` copies the `trend` row, then changes these fields:
   - `show: { …all false, supplyPlant: true }`
   - `pickSources: ["supply"]`
   - `rotate: true`
   - `metagraphCard: "feeLine"`
   - `bandContent: "vitals"`, `bandWindow: null`
   - `callout: false`
   - `rawSurface: "records"`
   - `aiNotes: false`, `noteScope: "network"`
   - `chartStack: false`, `entryPlane: null`
   - `exactWindow: true`

   Every other row gets `supplyPlant: false` and `exactWindow: false`.
5. **Ladder and camera.**
   - `LADDERS.supply = [{ level: "all", active: () => true, resolver: "supplyOverview" }]`. Task 5 adds the finer rungs.
   - `FOCI.supply = { pos: (0, 16, 48), target: (0, 3, 0) }`. Phase 2 tunes it.
   - `REST_POSE.supply = "supply"`.
6. **Rig rows.**
   - `SCENE_RIG.supply` = the ledger's row verbatim (History's precedent). The stage light and the rig's own row are Phase 2.
   - `devTune` gets `perView.supply = []`.
7. **Engine resolver.** `Engine._resolvers.supplyOverview` = `cam.focus("supply")` with the same-pose nudge, as `trendOverview` does without the lean.

- [ ] **Step 4: Fix every remaining compile error**

Run: `npm run typecheck`
Expected: PASS.

Every `Record<Mode|View3D,…>` the map lists must compile. `noteSubject.ts:90` is safe because `aiNotes` is false.

- [ ] **Step 5: Run the tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Live check**

Open `/supply`. Expect:
- The fleet parks.
- An empty stage with the band empty.
- The view switch shows "Supply".
- The footer links it.
- The URL survives a switch to Geography and back (no engine reboot).

- [ ] **Step 7: Commit** — `feat(supply): the Supply view exists and routes, inert`

### Task 2: The protocol's constants

**Files:**
- Create: `src/data/supplyFacts.ts`
- Test: `src/data/supplyFacts.test.ts`

**Interfaces:**
- Produces:
  - `MINT_RATE = 0.02`, `EPOCHS_PER_YEAR = 485_502`
  - `MintClass = "protocol" | "stardust" | "validators" | "delegators"`
  - `HolderGroup = "team" | "exchanges" | "bridge" | "metagraphs" | "community"`
  - `LiquidTank = "treasury" | "stardust" | "foundation" | "exchanges" | "bridge" | "metagraphs" | "community"`
  - These three unions are the supply vocabulary's one home; `domain/` imports them as types (rule 1 allows data types).
  - `MINT_SPLIT: Readonly<Record<MintClass, number>>` = `{ protocol: 0.30, stardust: 0.25, validators: 0.135, delegators: 0.315 }`
  - `TeamTank = "treasury" | "stardust" | "foundation"`
  - `TEAM_WALLETS: readonly { address: string; tank: TeamTank; name: string }[]`
  - `LOCKED_ADDRESSES: readonly string[]` (7)
  - `STRANDED_STARDUST`
  - `mintPerEpoch(ledgerSupply: number): number`

- [ ] **Step 1: Write the failing test**

```ts
it("the split sums to the whole mint", () => {
  expect(Object.values(MINT_SPLIT).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
});
it("mints ≈166 $DAG per epoch at 4.04B", () => {
  expect(mintPerEpoch(4.04e9)).toBeCloseTo(0.02 * 4.04e9 / 485_502, 6);
  expect(Math.round(mintPerEpoch(4.04e9))).toBe(166);
});
it("names the protocol and Stardust wallets the mint pays", () => {
  expect(TEAM_WALLETS.find((w) => w.address === "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX")?.tank).toBe("treasury");
  expect(TEAM_WALLETS.find((w) => w.address === "DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh")?.tank).toBe("stardust");
});
it("every team address is key-derived (40 chars) and unique", () => {
  for (const w of TEAM_WALLETS) expect(w.address).toMatch(/^DAG[0-9][1-9A-HJ-NP-Za-km-z]{36}$/);
  expect(new Set(TEAM_WALLETS.map((w) => w.address)).size).toBe(TEAM_WALLETS.length);
});
it("the locked set is seven, holds the stranded address, and shares no wallet with the team", () => {
  expect(LOCKED_ADDRESSES).toHaveLength(7);
  expect(LOCKED_ADDRESSES).toContain(STRANDED_STARDUST);
  expect(STRANDED_STARDUST).toHaveLength(51);
  for (const w of TEAM_WALLETS) expect(LOCKED_ADDRESSES).not.toContain(w.address);
});
```

- [ ] **Step 2: Run, expect FAIL** — `npx vitest run src/data/supplyFacts.test.ts`

- [ ] **Step 3: Implement**

Copy the full addresses from Tessellation v3.6.2:
- `MainnetRewardsConfig.scala`:
  - Three treasury wallets: `DAG86Joz…`, `DAG3tC21…`, `DAG1nw5W…`.
  - Stardust: `DAG8vD8B…` and `DAG8VT7b…`.
  - Four reward pools: soft-node, data, IntegrationNet, testnet.
- `application.conf` `addresses.locked`: the seven.

**My call:** the reward pools are `tank: "treasury"`. They are protocol-named team wallets, empty today, and the Treasury card names them.

Team Foundation is NOT in this table; it is a DAGScan label (Task 13). Each export gets a one-line comment with its source file.

- [ ] **Step 4: Run, expect PASS**; `npm test` (rule 4 coverage).
- [ ] **Step 5: Commit** — `feat(supply): the protocol's supply constants`

### Task 3: The stocks route and the live feed

**Files:**
- Create:
  - `src/data/supplyStocks.ts` + test
  - `app/api/supply/stocks.ts` + test
  - `app/api/live/supply/route.ts` + test
- Modify:
  - `src/data/api.ts` (`FEEDS` gains `"api-supply"`; `NetworkData` gains `supplyStocks` + a gated poll)
  - `components/feedReadBoundary.test.ts` (`TOKENS` gains the supply token)

**Interfaces:**
- Produces:
  - `type SupplyStocks = { ledger: number; total: number; circulated: number; delegated: number; at: number }` (all in $DAG; `ledger` = `totalDagAmount`, `delegated` = `totalDelegatedAmount`).
  - `stockPlanes(s: SupplyStocks): { liquid: number; staked: number; locked: number }`.
  - `readStocks(getJson): Promise<SupplyStocks>`, which throws unless all three reads land.
  - Route `GET /api/live/supply` → `{ stocks: SupplyStocks, memoAgeMs }`. Task 13 adds `holders`.
  - `NetworkData.supply(): SupplyStocks | null`, with event `"supply"`.
  - FeedId `"api-supply"` (`everyMs: 60_000`). It polls only while `feedInUse("api-supply")`, the `RawSnapshotBridge` gating precedent.

- [ ] **Step 1: Write the failing tests**

```ts
// supplyStocks.test.ts
const S = { ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9, at: 0 };
it("partitions the ledger once", () => {
  const p = stockPlanes(S);
  expect(p.liquid).toBe(2.9247e9);
  expect(p.locked).toBeCloseTo(0.084e9, 0);
  expect(p.liquid + p.staked + p.locked).toBeCloseTo(S.ledger, 0);
});
it("never returns a negative plane", () => {
  const p = stockPlanes({ ...S, circulated: 3.99e9 });       // readings taken apart
  expect(p.staked).toBeGreaterThanOrEqual(0);
});

// stocks.test.ts (Review Focus 1)
it("throws when any of the three reads fails — never a mixed reading", async () => {
  const getJson = vi.fn()
    .mockResolvedValueOnce({ total: 395600000000000000 })
    .mockResolvedValueOnce({ total: 292470000000000000 })
    .mockRejectedValueOnce(new Error("503"));
  await expect(readStocks(getJson)).rejects.toThrow();
});
it("converts datum to $DAG", async () => { /* 1e8 datum = 1 $DAG for each field */ });
```

The route test: a 503 with `no-store` when `readStocks` throws, and `Cache-Control` = `cacheControl(cacheWindow(60_000))` on success.

- [ ] **Step 2: Run, expect FAIL.**

- [ ] **Step 3: Implement**

1. **`readStocks`.** It reads `HOSTS.l0` `/dag/total-supply`, `/dag/circulated-supply` and `/delegated-stakes/rewards-info` (`totalDagAmount`, `totalDelegatedAmount`) in parallel. Confirm each response's field names against the live endpoint first, record them in the module header, and convert datum to $DAG at `1e8`.
2. **`stockPlanes`.** When the readings disagree, the staked plane clamps at 0 and the `ledger − total` difference stays locked.
3. **The route.** `/api/live/supply` follows `app/api/live/route.ts` exactly: `connection()`, `memo`, `memoAgeMs`, 503 on failure.
4. **The client.** The `NetworkData` poll is started and stopped by `onFeedUse("api-supply")` and reports via `reportPoll`.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(supply): live stocks route and the api-supply feed`

### Task 4: The plant layout

**Files:**
- Create: `src/engine/domain/plantLayout.ts` + test

**Interfaces:**
- Consumes: `import type { HolderGroup, LiquidTank, MintClass } from "@/src/data/supplyFacts"`.
- Produces:
  - `BracketId = "deck" | HolderGroup | "locked" | "bus"`.
  - `PartId`:
    - `` `liq.${LiquidTank}` ``
    - `` `stk.${HolderGroup}` ``
    - `"manifold"`
    - `` `drop.${MintClass}` ``
    - `` `fee.${string}` `` (a network id or `"transfers"`)
    - `` `valve.${HolderGroup}` ``
  - `PlantId = BracketId | PartId`.
  - `bracketOf(id: PartId): BracketId`
  - `cardKindOf(id: PlantId): "vessel" | "flow" | "deck"`
  - `PARTS_OF: Record<BracketId, readonly PartId[]>`. Fee lines are added per network by `partsOf(bracket, feeNets)`.
  - `TANK_SIZE: { w; h; d }`
  - `FILM_MIN = 0.01` (fraction of tank height)
  - `STAKED_HEADER_Y` (the height of the header along the staked plane's back edge, where the delegators' drop ends)
  - `levelOf(share: number): number` returns a fraction in [FILM_MIN, 1], or 0 for a plate.
  - `layoutPlant(feeNets: readonly string[]): PlantLayout`
  - `type PlantLayout = { tanks: TankSlot[]; brackets: BracketFrame[]; pipes: Map<PipeId, Vector3Tuple[]>; anchors: Map<PlantId, Vector3Tuple>; scaleLines: { plane: "liquid" | "staked"; y25: number; y50: number }[] }`
  - `PipeId`:
    - `"mint.header"`
    - `` `drop.${MintClass}` ``
    - `` `fee.${string}` ``
    - `"burn.header"`
    - `"bus"`
    - `` `lock.${HolderGroup}` ``
    - `` `payout.${HolderGroup}` ``
  - All coordinates are plain tuples (no `THREE` objects in the table).

- [ ] **Step 1: Write the failing test**

```ts
it("every tank is the one size", () => {
  const L = layoutPlant(["dor", "ded"]);
  for (const t of L.tanks) expect([t.w, t.h, t.d]).toEqual([TANK_SIZE.w, TANK_SIZE.h, TANK_SIZE.d]);
});
it("the level is share of the ledger supply on one scale, thin shares drawn at the film", () => {
  expect(levelOf(0.44)).toBeCloseTo(0.44);
  expect(levelOf(0.008)).toBe(FILM_MIN);       // below the film → the film
  expect(levelOf(0)).toBe(0);                   // a plate
});
it("three levels: deck above liquid above staked; staked in front", () => {
  const L = layoutPlant([]);
  const y = (id: PlantId) => L.anchors.get(id)![1], z = (id: PlantId) => L.anchors.get(id)![2];
  expect(y("deck")).toBeGreaterThan(y("liq.community"));
  expect(y("liq.community")).toBeGreaterThan(y("stk.community"));
  expect(z("stk.community")).toBeGreaterThan(z("liq.community"));
});
it("each holder bracket spans its liquid tank(s) and its staked tank; Locked is in none", () => {
  expect(PARTS_OF.team).toEqual(expect.arrayContaining(["liq.treasury", "liq.stardust", "liq.foundation", "stk.team", "valve.team"]));
  expect(PARTS_OF.metagraphs).toEqual(expect.arrayContaining(["liq.metagraphs", "stk.metagraphs", "valve.metagraphs"]));
  for (const b of ["deck", "team", "exchanges", "bridge", "metagraphs", "community"] as const) expect(PARTS_OF[b]).not.toContain("locked");
  expect(PARTS_OF.locked).toEqual([]);
  expect(PARTS_OF.bus).toEqual([]);
});
it("every metagraph's fee line rises from the Metagraphs tank", () => {
  const L = layoutPlant(["dor", "ded"]);
  for (const net of ["dor", "ded"]) expect(L.pipes.get(`fee.${net}`)![0]).toEqual(L.anchors.get("liq.metagraphs"));
});
it("the deck is one subject: the mint's drops, the manifold and the fee lines are its parts", () => {
  expect(partsOf("deck", ["dor"])).toEqual(expect.arrayContaining(["drop.protocol", "drop.delegators", "manifold", "fee.dor", "fee.transfers"]));
  expect(cardKindOf("deck")).toBe("deck");
  expect(cardKindOf("fee.dor")).toBe("flow");
  expect(cardKindOf("stk.team")).toBe("vessel");
});
it("the delegators' drop ends on the staked plane's back edge, not in a tank", () => {
  const end = layoutPlant([]).pipes.get("drop.delegators")!.at(-1)!;
  expect(end[1]).toBeCloseTo(STAKED_HEADER_Y);
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

The geometry follows the spec's diagram:
- **Columns**, left to right: Team (three liquid tanks), Exchanges, Bridge, Metagraphs, Community.
- **Locked** to the right, outside every frame.
- **The deck** spans the top: Inflow frame left, Outflow frame right, the flare at its right end.
- **Pipes** are polylines between anchors.

Phase 2 tunes the distances; Phase 1 only needs them readable.

- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(supply): the plant's pure layout`

### Task 5: Selection — the decision table, the store and the ladder

**Files:**
- Modify:
  - `src/data/types.ts:328` (`PickDescriptor` gains `{ kind: "plant"; id: PlantId }`)
  - `src/store/store.ts`:
    - fields `plantBracket: BracketId | null`, `plantPart: PartId | null`, `hoverPlant: PlantId | null` and their setters
    - `SelSlot` gains `"bracket" | "part"`
    - `setMode` clears both when leaving the view
  - `src/engine/domain/pickActions.ts`:
    - `ClickAction` gains `{ kind: "plant"; bracket: BracketId | null; part: PartId | null }`
    - new `plantSelectActions`
    - `clickActions` branch for `pick.kind === "plant"`
  - `src/store/applyClickActions.ts` (a `plant` case in the executor and in `motionCauseOf`)
  - `src/engine/domain/focusLadder.ts`:
    - `FocusLevel` gains `"bracket" | "part"`
    - `SelectionSnapshot` gains `plantBracket`, `plantPart`
    - `LADDERS.supply` gets its full rung table
  - `src/data/hoverSubject.ts` (kind `plant`)
  - `components/selectionBoundary.test.ts` (regex gains `Plant`)
  - `components/railCards.ts`, so every new rung has its slot in the same commit (`railLadderBoundary.test.ts`); the cards stand as ghosts until Task 7 gives them bodies:
    - `RailCardKind` gains `"supply" | "bracket" | "part"`
    - `LADDER_SLOT` gains `bracket: "bracket"`, `part: "part"`
    - `DISPLAY_LANE.supply = ["supply", "bracket", "part", "node"]`
    - `LANE_REST.supply = "supply"`
    - the three cards' presence and ghost hints in `detailsCards`
- Test:
  - `pickActions.test.ts`, `applyClickActions.test.ts`, `focusLadder.test.ts`
  - `hoverSubject.test.ts`, `store` tests
  - `railCards.test.ts`: `expect(ladderSlotIds("supply")).toEqual(["supply", "bracket", "part", "node"])` and `expect(LANE_REST.supply).toBe("supply")`
  - `railLadderBoundary.test.ts` (unchanged; it must pass)

**Interfaces:**
- Produces:
  - `plantSelectActions(id: PlantId, current: { bracket: BracketId | null; part: PartId | null }): ClickAction[]`
  - `LADDERS.supply` (all four rungs resolve to `"supplyOverview"`, the spec's one pose):
    1. `node` (`inspectIsNode`)
    2. `part` (`plantPart != null`)
    3. `bracket` (`plantBracket != null`)
    4. `all`

- [ ] **Step 1: Write the failing tests**

```ts
// pickActions.test.ts
const none = { bracket: null, part: null };
it("a part commits itself and its bracket", () => {
  expect(plantSelectActions("liq.treasury", none)).toEqual([{ kind: "plant", bracket: "team", part: "liq.treasury" }]);
});
it("re-clicking the committed part steps back to its bracket", () => {
  expect(plantSelectActions("liq.treasury", { bracket: "team", part: "liq.treasury" }))
    .toEqual([{ kind: "plant", bracket: "team", part: null }]);
});
it("a bracket commits alone; re-clicking it releases", () => {
  expect(plantSelectActions("exchanges", none)).toEqual([{ kind: "plant", bracket: "exchanges", part: null }]);
  expect(plantSelectActions("exchanges", { bracket: "exchanges", part: null })).toEqual([{ kind: "plant", bracket: null, part: null }]);
});
it("Locked and the bus are bracket-rung subjects with no parts", () => {
  expect(plantSelectActions("locked", none)).toEqual([{ kind: "plant", bracket: "locked", part: null }]);
});
it("a fee line never writes the filter", () => {
  const a = clickActions({ mode: "supply", pick: { kind: "plant", id: "fee.dor" }, countryCc: null, compositionSel: null, current: CURRENT });
  expect(a.some((x) => x.kind === "filter")).toBe(false);
});
// focusLadder.test.ts
it("supply's ladder runs node → part → bracket → all, one pose", () => {
  expect(LADDERS.supply.map((r) => r.level)).toEqual(["node", "part", "bracket", "all"]);
  expect(new Set(LADDERS.supply.map((r) => r.resolver))).toEqual(new Set(["supplyOverview"]));
});
// applyClickActions.test.ts
it("a plant action writes both fields and bumps the part slot", () => { /* state after apply */ });
// store: leaving supply clears plantBracket/plantPart/hoverPlant
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

The `plant` executor case writes both fields and bumps `selStack` for `"part"`, else for `"bracket"`. `motionCauseOf` maps a plant commit to a select cause naming the part. Picking (`Picking.ts`) is wired in Task 6, when there is a mesh to pick.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck` (`railLadderBoundary.test.ts` included).
- [ ] **Step 5: Commit** — `feat(supply): plant selection through the decision table`

### Task 6: SupplyView — the plant on the stage, levels from the stocks

**Files:**
- Create:
  - `src/engine/scene/views/SupplyView.ts`
  - `src/engine/PlantLabelSync.ts` + test
  - `components/PlantLabels.tsx`
- Modify:
  - `src/engine/Engine.ts`:
    - construct the view
    - `setViewAlpha(this.transition.furnitureAlpha("supply"))`
    - root visible from `show.supplyPlant` (the trend ground's pattern at :2578)
    - colour consumer
    - dispose
    - per frame: `setLevels` when the stocks change (event time) and the label sync
  - `src/engine/Picking.ts` (`PickHost.supply`, `pickSources` branch `"supply"`, hover → `setHoverPlant`)
  - `src/engine/scene/views/sceneView.test.ts` (add `"SupplyView.ts"`)
  - The component tree beside `TrendStack`, mounting `PlantLabels`

**Interfaces:**
- Consumes: `layoutPlant`, `levelOf`, `stockPlanes`, `PlantId`.
- Produces:
  - `SupplyView`:
    - `constructor(scene: THREE.Scene, colors: SceneColors)`
    - `readonly group`
    - `setViewAlpha(a)`
    - `setLayout(feeNets: readonly string[])` (event time)
    - `setLevels(shares: ReadonlyMap<PlantId, number | null>)` (`null` = no reading → the tank shows its empty "acquiring" state)
    - `setEmphasis(sel: PlantId | null, hover: PlantId | null, filterNet: string | null)`
    - `update(dt)`
    - `pickables(): THREE.Object3D[]` (each with `userData.pick = { kind: "plant", id }`)
    - `setColors(c)`
    - `dispose()`
  - `PlantLabelSync.write(camera, canvasRect, anchors: ReadonlyMap<PlantId, Vector3Tuple>, els: ReadonlyMap<PlantId, HTMLElement>)`: one `translate3d` per label; returns early with no DOM write when the camera, the rect and the anchors are unchanged.
  - `PlantLabels` renders one `[data-plant-anchor=<id>]` per tank: the readout `"32.7M · 0.8%"` with the share at one decimal and `formatCompact` for the amount; `"0"` on a plate.

- [ ] **Step 1: Write the failing tests**
  - `PlantLabelSync.test.ts`: an unchanged camera/rect/anchors frame writes nothing (spy on `style.transform`); a moved camera writes each label once.
  - `sceneView.test.ts` gains `"SupplyView.ts"` (fails until the file exists).

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

1. **Plain materials:**
   - tanks are `MeshStandardMaterial` shells;
   - the fill is a box scaled by `levelOf(share)`;
   - staked tanks get a frosted (lower-opacity) variant;
   - Locked has a closed lid;
   - brackets are `LineSegments` boxes, with the foot name as DOM in `PlantLabels`.
2. **Scale lines.** The 25% and 50% lines are two `LineSegments` per plane.
3. **Phase 1 levels.** With no holder groups yet, the liquid plane is ONE tank (`liq.community` holding all of circulated supply), the staked plane is one (`stk.community`), and Locked is one. Task 13 splits them.
4. **Emphasis.** It dims non-selected parts through the existing dim tiers (`dimModel`), never a new colour.
5. **Picking.** Hover goes to `hoverPlant` through Picking (convention 9).

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check**

On `/supply`, expect:
- Three levels.
- Brackets framed.
- Community ≈ 72% (all liquid), Community staked ≈ 25%, Locked ≈ 2%, each with its readout.
- A click on a tank commits it: the store shows `plantPart`.
- Hover lights it.
- No `[CSS canary]` error.

- [ ] **Step 6: Commit** — `feat(supply): the plant stands, levels from the live stocks`

### Task 7: The rail — Supply card, bracket and part slots

**Files:**
- Modify:
  - `components/railSiblings.ts`:
    - `CHILD_OF.supply`: `supply → bracket` (first bracket), `bracket → part` (first part)
    - `SiblingState` gains the plant fields
  - `src/data/ladderLevels.ts` (the supply levels: brackets in plant order `deck, team, exchanges, bridge, metagraphs, community, locked, bus`; parts in `partsOf` order)
  - `components/Inspector.tsx` (`detailPane.supply`, `.bracket`, `.part`; `GHOST_EYEBROW`)
- Create:
  - `components/inspector/SupplyPane.tsx`
  - `components/inspector/PlantPartPane.tsx`
  - `components/inspector/supplyCards/VesselBody.tsx`, `FlowBody.tsx`, `DeckBody.tsx`
- Test:
  - `railCards.test.ts`, `railLadderBoundary.test.ts`
  - `railSiblings.test.ts` (one-list block)
  - `components/cardHoverBoundary.test.ts`

**Interfaces:**
- Consumes: `plantSelectActions`, `cardKindOf`, `PARTS_OF`.
- Produces: `PlantPartPane({ slot: "bracket" | "part" })` reads the committed id and renders `DeckBody`, `VesselBody` or `FlowBody` by `cardKindOf`. Each body takes `{ id: PlantId }`.

- [ ] **Step 1: Write the failing tests**

```ts
// railCards.test.ts (the lane itself landed in Task 5)
it("the bracket ghost names its route", () => { /* hint === "Click a bracket in the plant" — gesture only, no "to inspect it" */ });
// railSiblings.test.ts one-list block covers CHILD_OF.supply
// cardHoverBoundary.test.ts: the bracket and part cards pair on hoverPlant
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

What each card shows in Phase 1:
- **Supply card:**
  - The latest stock reading with its age (`<Stamp>`).
  - The split by stock: liquid / staked / locked, each with amount and share.
  - "2%/yr of supply since 2026-10-16".
  - Its net line reads "on the Inflow and outflow card".
- **Vessel body:** balance and share.
- **Deck body:** a "reading…" placeholder until Task 10.
- **Locked's Vessel body** states the two kinds verbatim from the spec:
  - "No key exists: 1 wallet, 43.4M…"
  - "Frozen by the protocol: 6 wallets…"
  - "Only a protocol release could change either."

  The 43.4M and the six-wallet total are read from the balances in Task 13. Until then Locked states the measured total only.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check**

Expect:
- The Supply card is the box at rest.
- A tank click opens the part card, with the bracket entry folded above it.
- The ‹ › pager steps siblings.
- The next ghost commits the first child.

- [ ] **Step 6: Commit** — `feat(supply): Supply, bracket and part cards`

### Task 8: The exact read decodes the mint; the window's totals

**Files:**
- Create:
  - `app/api/snapshot/decodeRewards.ts` + test
  - `src/data/supplyWindow.ts` + test
  - `app/api/snapshot/fixtures/timetrigger-global.json`: one live TimeTrigger global, trimmed to `rewards`, `delegateRewards` and one block
- Modify:
  - `app/api/snapshot/cachedExact.ts` (spread `decodeRewards(v)`; key `"snapshot-exact-v12"` → `"snapshot-exact-v13"`; the stale "rewards always empty" comment goes)
  - `app/api/snapshot/exactRow.test.ts:53` (`v13`)
  - `src/data/types.ts` (`SnapshotExact.mint?: MintRead`)
  - `components/RawSnapshotBridge.tsx` (when `VIEW_POLICIES[mode].exactWindow`, read every buffered global's exact read on arrival, the `dataStats.unreadOrdinals` precedent, and each new global after)

**Interfaces:**
- Produces:
  - `type MintRead = { byClass: Record<MintClass, number>; recipients: number; delegators: number }`, where `delegators` is the `delegateRewards` sum (one sum, spec) and `recipients` is the count of reward transactions to validator wallets.
  - `decodeRewards(value: unknown): { mint?: MintRead }`. It is absent when the snapshot carries no rewards (not a TimeTrigger).
  - `type SupplyWindowTotals = { since: number | null; ticks: number; read: number; minted: number; mintedByClass: Record<MintClass, number>; burned: { snapshots: number; transfers: number }; net: number; complete: boolean }`.
  - `foldWindow(ticks: readonly { ordinal: number; ts: number }[], exact: Readonly<Record<number, SnapshotExact>>): SupplyWindowTotals`. Burned snapshot fees are `exact.totalFee`; transfer fees are `Σ blocks[].fee`.

- [ ] **Step 1: Record the fixture**

Fetch the newest global from `HOSTS.l0` until one carries non-empty `rewards`. Save the trimmed JSON. Note in the decoder header the shape of `delegateRewards` as found.

- [ ] **Step 2: Write the failing tests**

```ts
// decodeRewards.test.ts
it("classes the fixture's rewards by destination", () => {
  const { mint } = decodeRewards(FIXTURE);
  const total = Object.values(mint!.byClass).reduce((a, b) => a + b, 0);
  expect(mint!.byClass.protocol / (total + mint!.delegators)).toBeCloseTo(0.30, 2);
  expect(mint!.byClass.stardust / (total + mint!.delegators)).toBeCloseTo(0.25, 2);
});
it("a snapshot with no rewards has no mint", () => { expect(decodeRewards({ rewards: [] }).mint).toBeUndefined(); });

// supplyWindow.test.ts (Review Focus 3)
it("counts each ordinal once, however often it is folded", () => {
  const t = foldWindow(TICKS, EXACT);
  expect(foldWindow([...TICKS, ...TICKS], EXACT)).toEqual(t);
});
it("starts at the oldest LANDED read and is a floor while any is missing", () => {
  const t = foldWindow(TICKS, omit(EXACT, TICKS[0].ordinal));
  expect(t.since).toBe(TICKS[1].ts);
  expect(t.complete).toBe(false);
});
it("net is minted − burned, counted", () => {
  const t = foldWindow(TICKS, EXACT);
  expect(t.net).toBeCloseTo(t.minted - t.burned.snapshots - t.burned.transfers, 8);
});
it("an empty window has no start", () => { expect(foldWindow([], {}).since).toBeNull(); });
```

- [ ] **Step 3: Run, expect FAIL.**
- [ ] **Step 4: Implement**

The classes:
- **protocol** = `DAG86Joz…`.
- **stardust** = `DAG8vD8B…`.
- **validators** = every other reward recipient. Commission and the 10% both go to node wallets; the spec draws them as one 13.5% drop.
- **delegators** = the `delegateRewards` sum.

Address constants come from `supplyFacts`.

- [ ] **Step 5: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 6: Commit** — `feat(supply): exact read v13 decodes the mint; the window's totals`

### Task 9: Beads — denominations, accumulation, the pool sim

**Files:**
- Create: `src/engine/domain/beads.ts` + test

**Interfaces:**
- Produces:
  - `DENOMS: readonly number[]` = 10^0 … 10^9.
  - `trainOf(amount: number): number[]`: the denominations of its digits, largest first, whole $DAG only.
  - `accumulate(remainder: number, amount: number): { whole: number; remainder: number }`.
  - `class BeadFlow`:
    - `constructor(capacity: number, pitch: number, speed: number)`
    - `release(pipe: PipeId, amount: number, pathLength: number)`
    - `step(dt: number)`
    - `forEachLive(fn: (slot: number, pipe: PipeId, t: number, denom: number) => void)`
    - `get queued(): number`
    - `get live(): number`

- [ ] **Step 1: Write the failing test**

```ts
it("releases an amount as its digits", () => {
  expect(trainOf(166)).toEqual([100, 10, 10, 10, 10, 10, 10, 1, 1, 1, 1, 1, 1]);
  expect(trainOf(850_000)).toEqual([...Array(8).fill(100_000), ...Array(5).fill(10_000)]);
});
it("fractions build up into a whole bead", () => {
  let r = 0, beads = 0;
  for (let i = 0; i < 3; i++) { const a = accumulate(r, 0.47); beads += a.whole; r = a.remainder; }
  expect(beads).toBe(1);
  expect(r).toBeCloseTo(0.41, 10);
});
it("one speed, one pitch on every pipe", () => { /* two pipes' first beads advance equally per step */ });
it("a burst beyond the pool queues and drains in order, never dropping (Review Focus 5)", () => {
  const f = new BeadFlow(8, 0.5, 2);
  f.release("bus", 850_000, 10); f.release("mint.header", 166, 10);
  expect(f.live + f.queued).toBe(13 + 13);
  for (let i = 0; i < 200; i++) f.step(0.05);
  expect(f.live + f.queued).toBe(0);
});
it("step allocates nothing", () => { /* no growth in an internal array after warm-up — spy on push */ });
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

`BeadFlow` keeps fixed typed arrays of size `capacity` and a ring queue sized at construction for pending beads. A full ring queue grows only in `release` (event time). Phase 2 tunes the pitch and speed.

- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(supply): bead denominations and the pool sim`

### Task 10: Mint and burn run as beads; the Inflow and outflow card

**Files:**
- Create:
  - `src/engine/scene/objects/BeadPool.ts`
  - `src/data/supplyEvents.ts` + test
  - `components/inspector/supplyCards/DeckBody.tsx` (fill)
- Modify:
  - `SupplyView.ts` (owns a `BeadFlow` + `BeadPool`; `release(events)`; `update(dt)` steps and writes)
  - `Engine.ts`: on each NEW exact read whose ordinal is newer than the view entry, while in a view with `show.supplyPlant`, call `supplyView.release(supplyEvents(exact, ctx))`. Reads already present on entry only feed the totals.
  - `src/engine/noFrameAllocations.test.ts` (it scans the new files and must pass)

**Interfaces:**
- Produces:
  - `type SupplyEvent = { pipe: PipeId; amount: number; part: PartId }`.
  - `supplyEvents(exact: SnapshotExact, ctx: { feeNets: readonly string[]; groupOf?: (addr: string) => HolderGroup }): SupplyEvent[]`. Task 16 adds the bus and Task 18 the valves; until then they are absent.
  - `BeadPool`:
    - `constructor(parent: THREE.Group, capacity: number)`
    - `write(flow: BeadFlow, path: (pipe: PipeId, t: number, out: THREE.Vector3) => void, alpha: number)`: every slot is written or zero-scaled.
    - `setColors(c)`
    - `dispose()`
  - The mesh is NOT pickable, so no open bounds are needed (state this in a header comment).

- [ ] **Step 1: Write the failing test**

```ts
it("a TimeTrigger global releases the four drops by class", () => {
  const ev = supplyEvents(EXACT_WITH_MINT, { feeNets: ["dor"] });
  expect(ev.filter((e) => e.pipe.startsWith("drop.")).map((e) => e.pipe).sort())
    .toEqual(["drop.delegators", "drop.protocol", "drop.stardust", "drop.validators"]);
});
it("each metagraph's fee runs on its own line; transfer fees on fee.transfers", () => { /* perMeta.dor.fee → fee.dor */ });
it("a network with no fee line (unlisted) joins fee.unlisted", () => { /* stated on the card */ });
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

The bead colours:
- structural on the mint pipes;
- the identity hue on each fee line;
- frost on `drop.delegators` (CSS tokens through `sceneColors`).

The `DeckBody` (spec, "Inflow and outflow card"):
- **In:** minted and its rate, the 2%/yr rule, and the split table 30 / 25 / 13.5 / 31.5 with each drop a row.
- **Out:** burned and its rate, plus the by-network breakdown reusing `AnchoredTags.BreakdownRows`.
- **The comparison:** "minted − burned since 14:02" and burn as a share of the mint.
- A `Snapshot records` door, the shared `RecordsDoor`, onto the Snapshots view.
- Every figure reads `foldWindow` and says "at least" when `!complete`.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check**

Within a minute of entering, a 100-bead train leaves the pump. Fee lines drip 1-beads in their hues. The card's figures match `foldWindow` in the console.

- [ ] **Step 6: Commit** — `feat(supply): mint and burn as beads; the Inflow and outflow card`

### Task 11: The vitals band

**Files:**
- Create: `components/vitals/SupplyCells.tsx`
- Modify: `components/VitalsBand.tsx` (`ViewCells` arm for `supply`)
- Test: `src/data/supplyWindow.test.ts` gains `burnShare`

**Interfaces:**
- Produces: `burnShare(t: SupplyWindowTotals): number | null` = burned ÷ minted, null when minted is 0.
- Four cells:
  1. **Minted** — "since 14:02".
  2. **Burned** — "since 14:02".
  3. **Fees ÷ mint** — a ratio bar with a break-even mark at 100%.
  4. **Supply** — the latest stock reading plus "minted − burned since 14:02".

- [ ] **Step 1: Write the failing test**

```ts
it("burn share is burned over minted, and null before any mint", () => {
  expect(burnShare({ ...T, minted: 1000, burned: { snapshots: 1.5, transfers: 0.5 } })).toBeCloseTo(0.002);
  expect(burnShare({ ...T, minted: 0 })).toBeNull();
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

The cells use `BandCard`. The ratio bar is a new small primitive in `bandParts.tsx` (one home).

The cells hold `["exact", "api-supply"]` through `useFeedRead`. Before the first read they say "reading…"; while incomplete, "at least".

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check** — the band, and the phone strip row (one `ViewCells` dispatch).
- [ ] **Step 6: Commit** — `feat(supply): totalizer cells in the vitals band`

### Task 12: The explorer

**Files:**
- Create: `components/SupplyExplore.tsx`
- Modify: `components/ExploreRail.tsx:84-88` (the arm)
- Test: the `railSiblings.test.ts` one-list block (the explorer reads the same `ladderLevels`)

**Interfaces:**
- Consumes: `ladderLevels` supply levels, `plantSelectActions`, `hoverPlant`.
- Produces: the `Explorer` with `id="supplyexplore"` and `title="Supply"`, with two levels:
  - **Brackets.** Each row's figure is its share of supply as a bar on one 0–100% scale (the spec's foot bars).
  - **Parts of the open bracket** (`parent: "bracket"`), each row's figure its share.
- Each row commits through `applyClickActions(plantSelectActions(id, current))` and pairs on `hoverPlant`. Fee-line rows also pair on `hoverFilter`.
- The foot is `LiveFoot`.

- [ ] **Step 1: Write the failing test** — a rows-match-the-list case: the explorer's bracket keys equal `ladderLevels`' supply bracket list.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check** — row hover lights the tank; a row click opens its card; the tank click highlights its row.
- [ ] **Step 6: Commit** — `feat(supply): the explorer`

### Task 13: Holder groups — labels, balances, stake, counted once

**Files:**
- Create:
  - `src/data/holderGroups.ts` + test
  - `app/api/supply/labels.ts` + test
  - `app/api/supply/wallets.ts` + test
- Modify:
  - `app/api/live/supply/route.ts` (adds `holders`)
  - `src/data/api.ts` (`supply()` returns `{ stocks, holders }`)
  - `SupplyView` (the full tank set)
  - `plantLayout` (the plates)
  - `PlantLabels`
  - `VesselBody`

**Interfaces:**
- Produces:
  - `LABEL_GROUPS: readonly { match: RegExp; group: "exchanges" | "bridge" | "foundation" }[]` (the spec's "one table with a test"). The exact DAGScan label strings are found by querying `api.dagscan.io` `?q=` and recorded in the table.
  - `type MetagraphWallet = { netId: string; role: "owner" | "staking"; address: string }`.
  - `groupOf(address: string, label: string | null, metaWallets: ReadonlyMap<string, MetagraphWallet>): { group: HolderGroup; tank: LiquidTank } | null`. Precedence (the spec's "one wallet, one group"):
    - locked set → `null`;
    - `TEAM_WALLETS` → team;
    - a metagraph's owner or staking wallet → metagraphs;
    - else its one DAGScan label through the table (exchange, bridge, or "Team Foundation" → team / foundation). DAGScan gives an address one label; if the label read ever returns two for one address, `readLabels` keeps the first and logs it;
    - an unknown label → community, listed on its card.
  - `type WalletReading = { address: string; label: string | null; meta: MetagraphWallet | null; liquid: number; staked: number; accrued: number; unbonding: number }`.
  - `type HolderPartition = { liquid: Record<LiquidTank, number>; staked: Record<HolderGroup, number>; locked: { noKey: number; frozen: number }; labelsOk: boolean; mismatch: number | null; wallets: WalletReading[] }`.
  - `partitionHolders(stocks: SupplyStocks, wallets: readonly WalletReading[], labelsOk: boolean): HolderPartition`.
  - `readLabels(getJson): Promise<{ address: string; label: string }[]>`: DAGScan, `unstable_cache` a day, frozen wallets excluded.
  - `readMetagraphWallets(netIds, getJson): Promise<MetagraphWallet[]>` (in `wallets.ts`): each listed network's owner and staking address from its newest snapshot record on the block explorer, the read `useChainSpan` makes for the Metagraph card's owner row; `unstable_cache` a day. A network whose record publishes neither contributes nothing.
  - `readWallets(addrs, getJson): Promise<WalletReading[]>`:
    - be `/addresses/{a}/balance` per wallet;
    - L0 `/delegated-stakes/{a}/info` per team, exchange, bridge and metagraph wallet (≈45 each);
    - the locked set's balances are read too, for Locked's two kinds.

- [ ] **Step 1: Write the failing tests**

```ts
// holderGroups.test.ts — the spec's invariants
it("sum of the liquid tanks is circulated supply (Community is the remainder)", () => {
  const p = partitionHolders(STOCKS, WALLETS, true);
  expect(Object.values(p.liquid).reduce((a, b) => a + b, 0)).toBeCloseTo(STOCKS.circulated, 0);
});
it("sum of the staked tanks is the staked plane (Community staked is the remainder)", () => {
  const p = partitionHolders(STOCKS, WALLETS, true);
  expect(Object.values(p.staked).reduce((a, b) => a + b, 0)).toBeCloseTo(stockPlanes(STOCKS).staked, 0);
});
it("no locked-set wallet is in a group; the stranded address is noKey", () => {
  expect(groupOf(STRANDED_STARDUST, "Stardust Collective")).toBeNull();
  expect(partitionHolders(STOCKS, WALLETS, true).locked.noKey).toBeCloseTo(43_430_294.88, 2);
});
it("a wallet both sources name counts once, as the protocol's list says (Review Focus 4)", () => {
  expect(groupOf("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", "Treasury")).toEqual({ group: "team", tank: "treasury" });
  expect(groupOf("DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh", "Stardust Collective")).toEqual({ group: "team", tank: "stardust" });
});
it("a metagraph's owner and staking wallets are the Metagraphs tank, first-party", () => {
  expect(groupOf(DOR_OWNER, null, META)).toEqual({ group: "metagraphs", tank: "metagraphs" });
  expect(partitionHolders(STOCKS, WALLETS, false).liquid.metagraphs).toBeGreaterThan(0);   // stands when labels fail
});
it("an unknown label falls to Community", () => { expect(groupOf(ADDR, "Some Project")?.group).toBe("community"); });
it("when labels fail, exchanges and bridge fold into Community; team still stands", () => {
  const p = partitionHolders(STOCKS, WALLETS, false);
  expect(p.liquid.exchanges).toBe(0); expect(p.liquid.bridge).toBe(0);
  expect(p.liquid.treasury).toBeGreaterThan(0);
});
it("readings that disagree never draw a negative Community; the mismatch is stated (Review Focus 2)", () => {
  const p = partitionHolders({ ...STOCKS, circulated: 1e6 }, WALLETS, true);
  expect(p.liquid.community).toBe(0);
  expect(p.mismatch).toBeGreaterThan(0);
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

1. **Plates.** The plant draws Exchanges staked, Bridge staked and Metagraphs staked as "none staked" plates when their reading is 0. A plate's level is 0, its readout "0", and its valves dim. A plate becomes a tank once its reading is above zero.
2. **Holder bracket cards** (`VesselBody`) state:
   - owns / can spend / share, against Community's;
   - Exchanges: per exchange;
   - Bridge: cold and hot;
   - Metagraphs: per network, its owner wallet's balance ("pays its fees") and its staking wallet's balance with the discount it earns (`1 ÷ (1 + balance × 2e-7)`, the spec's fee rule);
   - Community: "circulated supply minus every labelled wallet", its "labelled, not grouped" list, and the mismatch when present;
   - "Labels: DAGScan" on every group card;
   - "labels unavailable" when `!labelsOk`.
3. **Locked's card** now states:
   - noKey 43.4M with the 51-character reason;
   - frozen ≈ 40.6M across 6 wallets, "no reason stated";
   - "a release that removed an address from the list would free it".

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check**

Expect:
- Seven liquid tanks, five staked positions (Exchanges and Bridge as plates, Metagraphs a plate unless something is staked), and Locked.
- Community ≈ 44%, Exchanges ≈ 17%, Bridge ≈ 11%, Team a film.
- Each readout right.
- Kill the DAGScan read (temporarily point it at a bad host) and see the fold plus "labels unavailable".

- [ ] **Step 6: Commit** — `feat(supply): holder groups, counted once`

### Task 14: Team spending — sent transfers on the team cards

**Files:**
- Create:
  - `app/api/supply/sent/[address]/route.ts` + test
  - `components/inspector/supplyCards/TeamSent.tsx`
  - `src/data/teamSpending.ts` + test

**Interfaces:**
- Produces:
  - Route `GET /api/supply/sent/[address]?next=<cursor>`. It proxies be `/addresses/{a}/transactions/sent` and answers 404 for any address not in `TEAM_WALLETS` or the Team Foundation label set, so it is not an open proxy. `s-maxage=60`.
  - `type SentRow = { at: number; amount: number; to: string; toGroup: HolderGroup | null; toLabel: string | null; insideTeam: boolean }`.
  - `spendingBy(rows: readonly SentRow[], sinceMs: number): { total: number; byGroup: Partial<Record<HolderGroup, number>>; complete: boolean }`. It excludes transfers inside the team; `complete` is false until a page older than `sinceMs` was read.

- [ ] **Step 1: Write the failing test**

```ts
it("is-spending sums transfers leaving the team, by destination group", () => {
  const s = spendingBy(ROWS, NOW - 30 * DAY);
  expect(s.byGroup.exchanges).toBe(1_200_000);
  expect(s.byGroup.team).toBeUndefined();
});
it("is a floor until the pages reach 30 days back", () => { expect(spendingBy(RECENT_ONLY, NOW - 30 * DAY).complete).toBe(false); });
```

Route test: a non-team address → 404.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

The TEAM bracket card gets three lines: Can spend / Owns / Is spending. "Is spending" is "to exchanges 1.2M, to community 0.4M" over the last 30 days. Each team tank card lists its sent transfers (date, amount, destination with label, inside-team mark), paged, and states its mint share (Treasury 30%, Stardust 25%).

The read starts when the card opens. Its hook lives inside the card component, the `useSubmitters` precedent.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Live check** — Treasury shows the 850K of 2026-10-07; Stardust the 100K of 2026-10-13.
- [ ] **Step 6: Commit** — `feat(supply): team spending on the team cards`

### Task 15: Fee lines rise from the Metagraphs tank

**Files:**
- Modify:
  - `src/data/supplyEvents.ts` (`fee.*` events carry the payer)
  - `plantLayout` (the Community fallback riser)
  - `FlowBody`
- Test: `src/data/supplyEvents.test.ts`

**Interfaces:**
- Consumes: `MetagraphWallet` and the holders' `metaWallets` from Task 13.
- Produces: `SupplyEvent` gains `fromGroup?: HolderGroup` and `payer?: string`. A `fee.<net>` event has `fromGroup: "metagraphs"` and `payer` = that network's owner address. With no owner wallet known for the network (an unlisted network, or records that publish none) it has `fromGroup: "community"` and no `payer`. A `fee.transfers` event's `fromGroup` is the sender's group.

- [ ] **Step 1: Confirm the payer against the protocol**

In Tessellation v3.6.2, confirm that a metagraph snapshot's fee is debited from the network's OWNER address (and that the staking address only sets the discount). Record the file and function in `supplyEvents.ts`'s header. If the code debits a different address, use that one, say so in the header, and tell the user before committing.

- [ ] **Step 2: Write the failing tests**

```ts
it("a listed network's fee rises from the Metagraphs tank, paid by its owner wallet", () => {
  const ev = supplyEvents(EXACT, CTX).find((e) => e.pipe === "fee.dor")!;
  expect(ev.fromGroup).toBe("metagraphs"); expect(ev.payer).toBe(DOR_OWNER);
});
it("a network with no owner wallet read rises from Community and names no payer", () => {
  const ev = supplyEvents(EXACT_UNLISTED, CTX).find((e) => e.pipe === "fee.unlisted")!;
  expect(ev.fromGroup).toBe("community"); expect(ev.payer).toBeUndefined();
});
```

- [ ] **Step 3: Run, expect FAIL.** Then implement.

The fee line's Flow card says "paid by DOR's owner wallet" with the address (`midHash`, copyable), the fee per KB and the staking discount. The fallback says "owner wallet not read, counted in Community".

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(supply): fee lines rise from the Metagraphs tank`

### Task 16: The transfer bus

**Files:**
- Modify: `src/data/supplyEvents.ts` (bus events), `plantLayout` (`bus` path and risers per tank), `VesselBody` (in / out by counterpart bracket; "moved within")
- Create: `src/data/supplyTransfers.ts` + test

**Interfaces:**
- Produces:
  - `classifyTransfers(blocks: readonly BlockRead[], groupOf: (a: string) => { group: HolderGroup; tank: LiquidTank } | null): { crossings: { from: LiquidTank; to: LiquidTank; amount: number }[]; within: Partial<Record<HolderGroup, number>> }`.
  - An address in no group is Community; a locked-set address cannot send.

- [ ] **Step 1: Write the failing test**

```ts
it("a transfer within one bracket draws no beads and counts as moved within", () => {
  const r = classifyTransfers([BLOCK(TREASURY_A, STARDUST, 500)], groupOf);
  expect(r.crossings).toEqual([]); expect(r.within.team).toBe(500);
});
it("team → exchange is a crossing", () => {
  expect(classifyTransfers([BLOCK(TREASURY_A, KUCOIN_1, 850_000)], groupOf).crossings)
    .toEqual([{ from: "treasury", to: "exchanges", amount: 850_000 }]);
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

Bus beads are neutral. A tank's card shows in / out over the live window by counterpart bracket, plus "moved within". The bus is a bracket-rung subject whose card lists the window's crossings.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(supply): the transfer bus`

### Task 17: The exact read decodes staking; the unbonding queue

**Files:**
- Create:
  - `app/api/snapshot/decodeStaking.ts` + test
  - `app/api/supply/unstakes/route.ts` + test
  - `src/data/unbonding.ts` + test
- Modify:
  - `cachedExact.ts` (spread `decodeStaking`, bump the exact-read version)
  - `src/data/types.ts` (`SnapshotExact.staking?: StakingRead`)
  - `src/data/api.ts` (`FEEDS["api-unstakes"]`, `everyMs: 300_000`, gated on `feedInUse`)

**Interfaces:**
- Produces:
  - `type StakingRead = { locks: { source: string; amount: number }[]; delegations: { source: string; node: string; amount: number }[]; withdrawals: { source: string; stakeRef: string; amount: number | null; rewards: number | null }[]; collateral: { locks: { source: string; amount: number }[]; withdrawals: { source: string; ref: string; amount: number | null }[] } }`.
    - It reads `tokenLockBlocks`, `activeDelegatedStakes`, `delegatedStakesWithdrawals`, `activeNodeCollaterals` and `nodeCollateralWithdrawals`.
    - A withdrawal's amount comes from L0 `/delegated-stakes/{source}/info` `pendingWithdrawals`, matched by `stakeRef` and cached by `unstable_cache(["stake-withdrawal-v1", stakeRef])`.
    - It is `null` when the info no longer lists it, and the card states "amount not known".
  - `type Unbonding = { source: string; principal: number; rewards: number; endEpoch: number }`.
  - `/api/supply/unstakes` → `{ queue: Unbonding[] }` from DAGScan `/unstakes`, `s-maxage=300`.
  - `payoutsBetween(queue: readonly Unbonding[], fromEpoch: number, toEpoch: number): Unbonding[]` returns the payouts whose end epoch falls in (from, to].

- [ ] **Step 1: Record a fixture**

Find a recent global carrying at least one token lock and one withdrawal. The DAGScan transaction pages name recent ones; fetch their globals. Trim the fixture.

- [ ] **Step 2: Write the failing tests**

```ts
it("decodes a token lock's source and amount", () => { expect(decodeStaking(FIX).staking!.locks[0]).toEqual({ source: "DAG…", amount: 5000 }); });
it("a withdrawal carries no amount in the snapshot; the lookup supplies it or leaves null", async () => { /* lookup mock → amount; missing → null */ });
it("a payout is detected once, when its end epoch passes", () => {
  expect(payoutsBetween(Q, 100, 110).map((u) => u.endEpoch)).toEqual([105, 110]);
  expect(payoutsBetween(Q, 110, 120).map((u) => u.endEpoch)).not.toContain(110);
});
```

- [ ] **Step 3: Run, expect FAIL.** Then implement.
- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(supply): exact read decodes staking; the unbonding queue`

### Task 18: The staking valves

**Files:**
- Modify:
  - `src/data/supplyEvents.ts` (lock, withdrawal and payout events per group)
  - `plantLayout` (`lock.*` / `payout.*` pipes; the unbonding compartment inside each staked tank)
  - `SupplyView`:
    - the delegation flash on the principal line
    - a valve dims while idle
    - a plate wakes into a tank once its reading is above zero
  - `VesselBody` / `FlowBody` (the staked-tank and valve facts)
  - The Engine (feeds payouts from `payoutsBetween` across each new global's epoch)

**Interfaces:**
- Produces:
  - `SupplyEvent` gains `kind?: "lock" | "delegation" | "withdrawal" | "payout" | "collateral"`.
  - A lock releases on `lock.<group>`, where group = `groupOf(source)`.
  - A payout releases principal + rewards on `payout.<group>`.
  - A delegation releases no beads; it carries `node` for the flash and the card.

- [ ] **Step 1: Write the failing tests**

```ts
it("a team wallet's lock runs down the team's lock valve", () => {
  expect(supplyEvents(EXACT_LOCK_FOUNDATION, CTX)).toContainEqual(expect.objectContaining({ pipe: "lock.team", kind: "lock", amount: 5000 }));
});
it("a delegation moves no $DAG", () => { expect(supplyEvents(EXACT_DELEGATION, CTX).filter((e) => e.kind === "delegation").every((e) => e.amount === 0)).toBe(true); });
it("a payout with no queue reading releases nothing (NO SIGNAL)", () => { /* unbonding null → no payout events */ });
```

- [ ] **Step 2: Run, expect FAIL.** Then implement.

Staked tank card:
- delegated principal vs accruing;
- the unbonding queue: count, amount, next payouts;
- the window's locks, delegations and withdrawals;
- "Queue: DAGScan".

A plate states its zero and "N wallets read". When the queue read fails, the unbonding compartment and the payout valve say NO SIGNAL and the others keep running.

- [ ] **Step 3: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 4: Live check** — a lock in the window runs its valve; Team staked shows Foundation's 16.0M + 2.87M.
- [ ] **Step 5: Commit** — `feat(supply): staking valves`

### Task 19: The manifold, the node and Metagraph card extensions

**Files:**
- Modify:
  - `VesselBody` (manifold: active facilitators, commission, what passed through)
  - `components/inspector/cards.tsx`:
    - the node card gains "Delegated stake" from `/node-params` and "Earned in this window" from the window's reward recipients;
    - the Metagraph card gains "Staking address" and its balance, at the reserved comment
  - `components/railCards.ts` (`metagraphCardNetwork` resolves `"feeLine"`: the committed `fee.<net>` part's network, else the filter)
- Test: `railCards.test.ts` (`metagraphCard: "feeLine"`)

**Interfaces:**
- Produces: the manifold's facilitator rows commit a node through the existing `nodeSelectActions` (the ladder's `node` rung), filling the `node` slot.

- [ ] **Step 1: Write the failing test** — "under supply with `fee.dor` committed and filter All, the Metagraph card stands on dor, and the filter stays All".
- [ ] **Step 2: Run, expect FAIL.** Then implement.
- [ ] **Step 3: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 4: Commit** — `feat(supply): manifold, node and Metagraph card facts`

### Task 20: RAW — the window's supply records

**Files:**
- Create: `components/datasection/SupplyRecordsTable.tsx`, `src/data/supplyRecords.ts` + test
- Modify: `components/datasection/RecordsSurface.tsx` (the `supply` arm)

**Interfaces:**
- Produces:
  - `type SupplyRecord = { ordinal: number; kind: "reward" | "fee" | "crossing" | "lock" | "delegation" | "withdrawal" | "payout"; from: string | null; to: string | null; fromGroup: string | null; toGroup: string | null; amount: number | null }`.
  - `supplyRecords(ticks, exact, groupOf): SupplyRecord[]`.
- The table groups rows by global with `GlobalGroupPlate`; each address shows its group label. The phone keeps kind, amount and the group.

- [ ] **Step 1: Write the failing test** — one row per reward, fee, crossing and staking event of a fixture global; a within-bracket transfer is not a row (it is not a crossing).
- [ ] **Step 2: Run, expect FAIL.** Then implement.
- [ ] **Step 3: Run, expect PASS**; `npm test && npm run typecheck` (`rawSurfaceBoundary.test.ts` must pass).
- [ ] **Step 4: Commit** — `feat(supply): RAW lists the window's supply records`

### Task 21: The filter, the docs, and the Phase 1 gate

**Files:**
- Modify:
  - `SupplyView.setEmphasis` (a committed filter highlights its fee line and dims the other fee lines; stocks unchanged)
  - `CLAUDE.md`: "four 3D views" → five, with the Supply view's paragraph; "The four 3D views are complementary projections" gains "supply = how much"
  - The area files:
    - `src/engine/scene/CLAUDE.md` (the plant, beads)
    - `components/CLAUDE.md` (cards, readouts as DOM)
    - `src/data/CLAUDE.md` (supply window, holder groups, the exact read v13+)
    - `app/api/CLAUDE.md` (the new routes and their caching)
  - `.superpowers/sdd/progress.md` (the ledger)

- [ ] **Step 1: Filter emphasis**

Under a DOR filter, only `fee.dor` stays lit and the tanks are unchanged. The check is visual. A dim-tier unit, if one is added, goes in `dimModel.test.ts`.

- [ ] **Step 2: Docs** — present tense, a line per rule, test names where a rule is pinned.

- [ ] **Step 3: The gate**
  1. Run `npm test && npm run typecheck`. Expected: all pass.
  2. Run `next build` beside the dev server. Expected: clean, with `/api/live/supply` marked `ƒ`.
  3. Do a live look on dark and light grounds:
     - `/supply` cold load;
     - a switch in and out from every view;
     - the whole lane clicked through;
     - RAW;
     - the filter;
     - the band.
  4. Record each check's result in `progress.md`.

- [ ] **Step 4: Commit** — `docs(supply): Phase 1 docs; the basics stand`

---

# Phase 2 — design rounds, live

These are not tasks in the TDD sense. Per the repo's design workflow, each round is brainstormed on the running component, agreed with the user, then implemented immediately, with no spec document per round.

Each round's gate:
- `npm run typecheck && npm test`;
- a targeted visual check on both grounds;
- a `progress.md` entry with the user's ruling;
- a commit.

Options are shown in the visual companion, never as variant switches in the app.

The expected rounds, in the order the spec lists them (the list is not fixed):

1. **The plant's look and materials**, both grounds. This round joins `supply` to `StagedView` with a `STAGE_LIGHTS.supply` row (`intensityPaper` higher than `intensity`, per the lamp rule). It replaces `SCENE_RIG.supply`'s copied row with its own and feeds the rig and stage light a supply presence: `SceneRig.update` and `StageLight.setPresence` take a presence per view instead of three positional arguments (one change, both callers).
2. Vessel shape and the scale lines; where the bracket share bars stand in 3D (the one scale is fixed).
3. Bead size, speed and pitch; the denomination legend.
4. The flare; the parts' labels (plain names, no instrument codes — user, 2026-12-02).
5. Camera framing (one pose; any per-part framing held to "one pose with one state-keyed variation").
6. Card layouts: Supply, Inflow and outflow, Vessel, Flow, the team cards.
7. The vitals cells' design.
8. **The Gate AI note** — a real code task when its turn comes, specified here because it touches the store:
   - `NoteView` gains `"supply"`;
   - `PROMPTS.supply`, `VIEW_SOURCES.supply` (facts from `foldWindow` and `partitionHolders`, spelled-out units, "$DAG");
   - `app/api/notes/params.ts` `VIEWS`, `briefingNote.ts` `PLAIN`;
   - `viewPolicy.supply.aiNotes = true`;
   - `DISPLAY_LANE.supply` leads with `"notes"`;
   - the `NOTES_VERSION` bump.

   Production writes the notes, as for every view.
9. Phone and tablet layout.
10. Reduced motion: the beads hold still and the counters stay live.

# Phase 3 — the finishing pass

### Task 22: Full verification and whole-branch review

- [ ] **Step 1: Production build**

Stop the dev server, then run `next build`. Expected: clean; `/supply` is static; the supply routes are `ƒ`.

- [ ] **Step 2: Screenshot suite**

Capture `/supply` on dark and light, at desktop 1600×950, tablet 1024×1366 and phone 390×844, with `?slowmo` as needed (SwiftShader frame-rate trap).

- [ ] **Step 3: Reduced-motion pass**

Expected: no bead moves, the counters update, and the levels change on readings.

- [ ] **Step 4: Tablet and phone re-verification**

Check the sheets, the docks, the switch face and RAW grouping.

- [ ] **Step 5: Whole-branch review**

Use superpowers:requesting-code-review over `master..feat/supply-view`. Fix what it confirms, then record it in `progress.md`.

- [ ] **Step 6: Commit and hand over** — the PR is the user's to open and merge.

---

# Phase 4 — the team trace (a bonus, last)

Last, after the finishing pass (user, 2026-12-02: "basically a bonus to see if we can actually trace it consistently and correctly but might get complicated if amounts are split and obfuscated"). It is an experiment with its own review: if the attribution cannot be made consistent on real wallets, it stops at a written finding and nothing ships. Reader first (spec; root CLAUDE.md "a change to WHAT IS STORED ships reader first"). Task 23 ships and deploys the reader before Task 24 writes.

### Task 23: The trace family's keys and its reader

**Files:**
- Create:
  - `app/api/supply/trace/keys.ts` + `keys.test.ts`
  - `app/api/supply/trace/route.ts` + test
  - `components/inspector/supplyCards/WhereItWent.tsx`
- Modify: `SupplyView` (a dashed "traced" pipe TEAM → Exchanges / Bridge, with its amount over the span)

**Interfaces:**
- Produces:
  - `traceKeyOf(wallet: string): string` = `` `trace:${STORE_NS}:wallet:${wallet}` ``.
  - `TRACE_META_KEY` = `` `trace:${STORE_NS}:meta` `` (`{ lastRun, reachesBack }`).
  - `type TracePath = { from: string; hops: { address: string; firstAt: number; lastAt: number }[]; reached: { group: "exchanges" | "bridge"; label: string }; amount: number; firstAt: number; lastAt: number }`.
  - Route `GET /api/supply/trace` → `{ paths: TracePath[]; lastRun: number | null; reachesBack: number | null }` (read-only token, `s-maxage=600`).

- [ ] **Step 1: Write the failing tests**
  - `keys.test.ts` pins `trace:mainnet:wallet:DAG86Joz…` and `trace:mainnet:meta` (the `STORE_NS` rule).
  - The route test: an empty store → `{ paths: [], lastRun: null }`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**

The cards (TEAM, team tanks) get a "Where it went" section:
- path rows like "Treasury → 1 wallet → KuCoin: 146.5M, 2024–2025", with each hop's address and span;
- the words "reached KuCoin within 2 hops";
- "trace reaches back to …, last ran …";
- "not traced yet" when `lastRun` is null.

Nothing traced changes a tank.

- [ ] **Step 4: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 5: Commit** — `feat(supply): the trace family's reader`
- [ ] **Step 6: Deploy gate**

Stop here until the user merges or deploys the reader to production. Record it in `progress.md`.

### Task 24: The trace job

**Files:**
- Create:
  - `src/data/traceAttribution.ts` + test
  - `app/api/supply/trace/runTrace.ts` + test (with `app/api/trends/fakeStore.ts`)
  - `app/api/supply/trace/sample/route.ts` + test
- Modify: `vercel.json` (cron `"/api/supply/trace/sample"`, `"41 */6 * * *"`; my call: every 6 hours, off every other cron's minutes)

**Interfaces:**
- Produces:
  - `attribute(received: { amount: number; teamShare: number }[], sent: number): number`. The haircut: an intermediary passes on the team's share of what it received, never more.
  - `isPassThrough(inAt: number, outs: { at: number; amount: number }[], received: number): boolean`. Most of it was sent on within `PASS_WINDOW_MS = 7 days`.
  - `runTrace({ store, sent: (addr, cursor) => Promise<page>, labels, now, budget })` walks up to `MAX_HOPS = 3` from each team wallet. It stops at a labelled wallet or below `FLOOR = 100_000` $DAG, keeps a cursor per wallet, and writes paths plus meta in one transaction per wallet.
  - `BUDGET = 400` block-explorer reads per run.

- [ ] **Step 1: Write the failing tests**

```ts
it("credits the team only in proportion (the haircut)", () => {
  expect(attribute([{ amount: 300, teamShare: 1 }, { amount: 700, teamShare: 0 }], 500)).toBeCloseTo(150);
});
it("never attributes more than the team sent in", () => { expect(attribute([{ amount: 100, teamShare: 1 }], 1000)).toBe(100); });
it("stops at three hops and at a label", async () => { /* fake explorer: chain of 5 → paths end at hop 3; a KuCoin hop ends there */ });
it("resumes from its cursor", async () => { /* second run reads only newer pages */ });
// sample/route.test.ts
it("fails closed without CRON_SECRET, even for 'Bearer undefined'", async () => { /* 401 */ });
```

- [ ] **Step 2: Run, expect FAIL.** Then implement.
- [ ] **Step 3: Run, expect PASS**; `npm test && npm run typecheck`.
- [ ] **Step 4: Commit** — `feat(supply): the team trace job (cron, fails closed)`
- [ ] **Step 5: Its own review**

Run superpowers:requesting-code-review over the trace commits. Check the attribution by hand on the spec's two-hop example (≈300M treasury DAG via one wallet to KuCoin; 125M + 30M via two wallets to Gate). Record in `progress.md` whether the paths reproduce.

- [ ] **Step 6: Production**

After the merge, confirm the first cron run in the Vercel logs, then check the cards on production.

---
