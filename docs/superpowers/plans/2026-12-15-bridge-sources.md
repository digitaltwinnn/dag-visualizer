# The Bridge's sources — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the Bridge's Holders card gains two sections, *Backing* and *Where it came from*, read from a
dated study file that a hand-run bake script produces from public on-chain history.

**Architecture:** a pure trace module (`scripts/lib/bridgeTrace.ts`: the relay classifier and the 5-hop
pro-rata trace, ported from the analysis's `classify.py` / `trace.py` v5) driven by an I/O script
(`scripts/bake-bridge-sources.ts`: the explorer, DAGScan and EVM reads, an on-disk cache, the balance
identity check) that writes `data/bridge-sources.json`. A pure row builder (`src/data/bridgeSources.ts`)
turns the file into the card's rows; a card part (`BridgeSources`) draws them with the card's existing
grammar.

**Tech Stack:** TypeScript, `tsx` for the script, vitest, React (the card), JSON-RPC over `fetch` for
the EVM reads (no new dependency).

**Spec:** `docs/superpowers/specs/2026-12-15-bridge-sources-design.md`

## Global Constraints

- **Rounding (user, 2026-12-15: "round the figures … they are approximations"):** the five source
  rows are shown as WHOLE-PERCENT SHARES of their sum (largest-remainder, so they add to 100), never as
  amounts; a row that rounds to 0 reads "<1%". Both attribution rules give the same whole percentages
  (61 / 28 / 6 / 4 / 1). The section's total (the bridge's balance) and the Backing figures are exact
  readings and keep `compactDag`'s form ("455.6M").
- The note states the approximation: "Traced up to 5 transfers back and shared pro rata, so the shares
  are approximate."
- Rows sort by size; **Not traced is always last**.
- Team's definition comes from `supplyFacts.TEAM_WALLETS` and `holderGroups.LABEL_GROUPS`, exchanges
  from `LABEL_GROUPS` too; the one-time reward wallets from `decodeRewards.ONE_TIME_REWARDS`; the token
  addresses from `config.BRIDGE_CHAINS`. Nothing copied into the bake.
- The bake never touches L0's `/delegated-stakes/*`. It reads the block explorer, DAGScan's labels
  (`app/api/supply/labels.fetchLabels`) and three EVM RPCs.
- All or nothing: a read that still fails after retries throws, nothing is written.
- No hover-only text; "$DAG" for amounts; a day-only date is a UTC day (`bucketStamp`).
- Commit per task, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A history over 30,000 transfers** — read newest-first and cut at the cap; the trace books its
   unexplained share as "history too long", never as genesis or rewards. (Task 1 test.)
2. **A wallet with a net WITHDRAWAL** (got more back from the bridge than it put in) — traced FORWARD
   to where it sent it, a share it still holds is "bridged back and still held", negative. (Task 1 test.)
3. **A self-transfer or a bridge-internal transfer** — internal↔internal rows are not flows; a row the
   explorer lists in two internal wallets' histories counts once (dedupe by hash). (Task 1 test.)
4. **A study whose card row is ≤ 0** — the bake refuses to write it (a negative share has no honest bar);
   the card can assume positive rows. (Task 2 check, Task 3 test on the share arithmetic.)
5. **Rounded shares that do not add to 100** (three rows at x.5) — largest remainder fixes it. (Task 3 test.)

---

### Task 1: The pure trace

**Files:**
- Create: `scripts/lib/bridgeTrace.ts`, `scripts/lib/bridgeTrace.test.ts`
- Modify: `vitest.config.ts` (include `scripts/**/*.test.ts`)

**Interfaces — Produces:**
- `type Transfer = { hash?: string; source: string; destination: string; amount: number /* datum */; fee: number /* datum */; timestamp: string }`
- `type History = { rows: Transfer[]; capped: boolean }`
- `type TraceIO = { history(a: string): Promise<History>; genesis(a: string): Promise<number /* $DAG */> }`
- `type TraceSetup = { bridge: readonly string[]; cut: string; labels: ReadonlyMap<string, string>; spends: readonly Transfer[]; maxHops: number; prune: number /* $DAG */ }`
- `classifyTraders(setup, io): Promise<{ relays: string[]; owners: Record<string, string> }>` — classify.py's relay rule (≥ 60% of non-bridge funding from exchanges or PacaSwap, ≥ 2 exchanges, ≥ 100 rows, in ≈ out within 5%), their deposit addresses (≥ 90% of outflow to exchanges, in ≈ out within 2%; relays iterated in sorted order, first owner wins), then the two-way rule (≥ 10% of the deposits taken back).
- `traceSources(setup, traders, io): Promise<TraceResult>` with `TraceResult = { buckets: Record<Bucket, number /* $DAG */>; netIdentity: { net: number; mint: number; fees: number } }` and `Bucket` the trace's categories: `traders | exchanges | team | teamPayouts | mint | pacaswap | genesis | outside | stillHeld | beyondHops | tooLong | pruned | noCounterparty`.
- `cardRows(buckets): { sources: Sources; parts: Parts }` — the five card rows and their parts (spec, "What each row is").

- [ ] **Step 1: Write the failing tests** — a synthetic five-wallet world, in-memory `io`:
  - `classifyTraders`: a wallet with 120 rows, funded 90% by two exchanges, in ≈ out, taking 20% back → a relay; the same wallet taking 5% back → not one; its exchange-deposit address is its owner.
  - `traceSources`: a depositor funded 60/40 by an exchange and a Team wallet → `exchanges` 0.6·v, `team` 0.4·v; a depositor whose outflow exceeds inflow with a genesis balance → split genesis first, then `outside`; a one-time reward wallet's untransferred share → `mint`; a capped history's untransferred share → `tooLong`; a net withdrawer who holds what it got → `stillHeld` negative; a path below `prune` → `pruned`; a chain longer than `maxHops` → `beyondHops`; a row listed in two bridge wallets counts once.
  - the buckets sum to the bridge's net + the direct mint.
- [ ] **Step 2:** `npx vitest run scripts/lib/bridgeTrace.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** — a faithful port of `trace.py` v5 / `classify.py` (scratchpad `relay/bin/`): every history joined with PacaSwap's spends (fee 0) and filtered `timestamp <= cut` (string compare, the explorer's ISO form); the genesis read only where the untransferred share × v ≥ prune; frontier hop by hop with `abs(v) >= prune`. `io.history` is called for the whole hop with `Promise.all`; the caller limits concurrency.
- [ ] **Step 4:** the tests pass; `npm run typecheck` clean.
- [ ] **Step 5: Commit** `feat(supply): the bridge trace, ported from the analysis`.

### Task 2: The bake script and the baked study

**Files:**
- Create: `scripts/bake-bridge-sources.ts`, `data/bridge-sources.json`
- Modify: `.gitignore` (`.bridge-sources/`), `app/api/CLAUDE.md` (the `data/` paragraph)

**Interfaces — Consumes:** Task 1. **Produces:** `data/bridge-sources.json`:
```
{ "study": { "ordinal", "at", "hops", "prune", "cap" },
  "held": number, "chains": [{ "name", "block", "issued" }],
  "sources": { "traders", "regular", "team", "mint", "untraced" },
  "parts": { "regular": {...}, "team": {...}, "untraced": {...} },
  "traders": { "wallets", "depositAddresses" }, "labels": { address: label } }
```

- [ ] **Step 1: Implement** `npx tsx scripts/bake-bridge-sources.ts [--ordinal=N] [--cache=DIR]`:
  the instant from `/global-snapshots/{n}` (default latest); the four bridge wallets (DAGScan's three
  Bridge labels + `DAG4Ad2A…`); histories via `/addresses/{a}/transactions?limit=3000`, the bridge's
  whole, everyone else's to 30,000 rows; PacaSwap's `/spend-transactions`; genesis via
  `/addresses/{a}/balance?ordinal=1`; all cached in `--cache` (default `.bridge-sources/<ordinal>/`,
  the analysis's file layout: `tx_<a>.json`, `gen_<a>.json`, `spend/all.json`, `labels.json`), six
  in flight, `retrying` from `scriptKit`. Held = the four balances at the ordinal; the identity
  `held = net + mint − fees` must hold to 0.01 $DAG or it throws. Each chain: the last block at or
  before the instant (binary search on `eth_getBlockByNumber`), issued = `totalSupply − balanceOf(Safe)
  − balanceOf(reserve)` at that block, in the token's `decimals`. RPCs: Ink `rpc-gel.inkonchain.com`,
  Base `mainnet.base.org`, Ethereum `eth.drpc.org` (archive; 429s ride the retry). Refuses to write when
  a card row is ≤ 0.
- [ ] **Step 2: Acceptance run** on the analysis's own reads: `--ordinal=7572678
  --cache=<scratchpad>/relay/data`. Expected (spec): traders 276,284,938.08, regular 128,528,516.69,
  team 28,014,035.85, mint 17,706,573.35, untraced 5,090,406.90 (each to within 1 $DAG); held
  455,624,461.86; Ink 367,825,770.07, Base 76,374,807.64, Ethereum 8,535,573.99.
- [ ] **Step 3: Fetch check** — for three wallets, a fresh fetch (no cache) filtered at the instant
  equals the cached rows.
- [ ] **Step 4:** typecheck clean. **Commit** `feat(supply): bake the bridge's sources at global 7572678`.

### Task 3: The card's rows

**Files:** Create `src/data/bridgeSources.ts`, `src/data/bridgeSources.test.ts`

**Interfaces — Produces:**
- `type BridgeStudy` (the JSON's type) and `BRIDGE_STUDY: BridgeStudy` (the imported file).
- `wholeShares(amounts: readonly number[]): number[]` — largest remainder, summing to 100.
- `sourceRows(s: BridgeStudy): { key: SourceKey; label: string; percent: number }[]` — labels
  "Cross-chain traders", "Regular holders", "Team", "One-time mint", "Not traced"; by size, `untraced` last.
- `backing(s: BridgeStudy): { held: number; issued: number; beyond: number; chains: { name: string; issued: number }[] }` — chains largest first.
- `shareWords(p: number, amount: number): string` — "61%", "<1%".

- [ ] **Step 1: Failing tests:** `wholeShares([1,1,1])` → `[34,33,33]`; the baked study's rows read
  Cross-chain traders 61, Regular holders 28, Team 6, One-time mint 4, Not traced 1; Not traced last even
  when larger than another row; `backing` gives issued 452.7M, beyond 2.9M, chains Ink, Base, Ethereum;
  `shareWords(0, 5)` → "<1%".
- [ ] **Step 2:** fail. **Step 3:** implement. **Step 4:** pass, plus `dataExportCoverage`.
- [ ] **Step 5: Commit** `feat(supply): the bridge study's rows, as whole-percent shares`.

### Task 4: The card section

**Files:**
- Create: `components/inspector/supplyCards/BridgeSources.tsx`
- Modify: `components/inspector/supplyCards/holderParts.tsx` (`SplitBar` takes `tones`; `BridgeChains` deleted), `VesselBody.tsx` (renders `BridgeSources` in its place), `components/CLAUDE.md` (the Chains fact → the two sections), the spec (rounding)

- [ ] **Step 1: Implement** per the spec's layout B, with the Global Constraints' rounding:
  BACKING — Held here, Issued on other chains, the chains' `SplitBar` (accent at 100 / 40 / 16%),
  Held beyond issued; WHERE IT CAME FROM, total = held — a bar (accent 100 / 62 / 40 / 26%, Not traced
  `bg-foreground-dim`), a `CARD_TABLE` of Source · Share with each row's dot, the note (two sentences:
  the traders, then the approximation), the Traced fact (`bucketStamp(at, DAY, { year: true })`).
- [ ] **Step 2:** typecheck, the inspector and boundary tests (`npx vitest run components src`).
- [ ] **Step 3: Live check** on `/supply` with the Bridge chosen, dark and light, desktop and phone width.
- [ ] **Step 4: Commit** `feat(supply): the Bridge card states its backing and where its $DAG came from`.
