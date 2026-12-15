# The Bridge's sources — design

Date: 2026-12-15. Status: approved 2026-12-15.

## Intent

The Supply view's Holders card, with the Bridge chosen, states how much native $DAG the bridge holds
(455.6M at the study's date). A reader's next questions are **is that backed** and **whose $DAG is it**:
did the team seed it, did users bridge it, or is it someone else? The section answers both, with
figures a reader can check, and says plainly what could not be traced. It must be clear to any user
and strictly factual: every figure comes from an exact on-chain read, and the one figure that rests
on an attribution rule says so.

## Goals, non-goals, anti-goals

- **Goal:** two short sections on the Bridge's Holders card — *Backing* and *Where it came from* —
  readable by someone who has never heard of a relay wallet or a pro-rata trace.
- **Goal:** every number reproducible by a script in the repo from public, immutable on-chain
  history, at a fixed instant.
- **Goal:** the card agrees with its own view — "Team" means what the Supply view calls Team.
- **Non-goal:** a live trace. The figures are a dated study, not a reading that moves with the scene.
- **Non-goal:** naming who the cross-chain traders are. Their wallets are unlabelled; the card says
  so.
- **Anti-goal:** any figure that reads as more certain than it is. "Not traced" is a row, never
  folded away; the possible motive of the traders is stated as possible and unverified.
- **Anti-goal:** a second chart species. The section uses the card's existing grammar
  (`SectionLabel`, `SplitBar`, `CARD_TABLE`, `FactGroup`, `Note`).

## The card section (agreed in the visual companion, layout B)

Placed on the Bridge's Holders card after its wallet table (`VesselBody`, the `tank === "bridge"`
branch), replacing the "Chains" fact (`BridgeChains`): the Backing legend names the chains, so the
fact would repeat it.

**BACKING**
- Facts: **Held here** 455.6M · **Issued on other chains** 452.7M.
- A `SplitBar` of the issued amount by chain, with its legend: **Ink** 367.8M, **Base** 76.4M,
  **Ethereum** 8.5M.
- Fact: **Held beyond issued** 2.9M.

**WHERE IT CAME FROM** — 455.6M
- A `SplitBar` over the five rows, then the table:

| Source | Share |
|---|---|
| Cross-chain traders | 61% |
| Regular holders | 28% |
| Team | 6% |
| One-time mint | 4% |
| Not traced | 1% |

- Note: "Cross-chain traders move $DAG back and forth between exchanges and the bridge, hundreds of
  times. This may be arbitrage or market making; who they are is not known." Then: "Traced up to 5
  transfers back and shared pro rata, so the shares are approximate."
- Fact: **Traced** Dec 14, 2026 (a UTC day).

The rows sort by size with **Not traced always last** (it is the remainder, not a source).

**Rounding (user, 2026-12-15: "can we round the figures (not to give a false sense of detail)? They are
approximations so the figures should also show that accordingly").** The sources are shown as
WHOLE-PERCENT SHARES of the total (largest remainder, so they add to 100; a real amount that rounds to
none reads "<1%"), never as amounts. The reason is measured: the five rows rest on an attribution rule,
and the second rule (first in, first out, below) moves rows by up to 3.5M — so a figure to 0.1M claimed
detail no rule supports, while whole percentages come out the SAME under both rules (61 / 28 / 6 / 4 /
1). The section's total (455.6M) and the Backing figures are exact readings at the study's instant and
keep the card's amount form. The amounts below stay in this document and in the baked file.

Both sections are ONE dated study, read at one instant: the bridge's balances at global snapshot
7572678 (2026-12-14 17:08:41.580 UTC) and the three EVM chains at the block nearest that second. The
card's live Liquid figure above it moves with the hot wallet (460.4M on 2026-12-15); the study's date
is what tells the reader the section is a snapshot in time.

## What each row is

"The bridge" here is four wallets: DAGScan's three Bridge labels (cold DAG471pak…, hot DAG7R9cH…,
old hot DAG3pBTP…) and DAG4Ad2A…, unlabelled, which worked as a bridge hot wallet from 2025-04-01 to
2025-10-29 (1,629 user deposits, mostly 100K pieces; 20.07M swept to the cold wallet; 10 $DAG left).
It stays in the study only; the app's Bridge keeps reading DAGScan's labels.

The trace starts from every wallet's NET with the bridge (all it deposited less all it received back)
and walks each net deposit back through the depositor's own funders, up to 5 transfers back, until it
reaches a source it can name. Every wallet's history is read up to the study instant and no further.

- **Cross-chain traders** (276.3M): 22 unlabelled wallets, with their own exchange deposit addresses,
  whose $DAG comes mostly from exchanges (Gate, KuCoin, MEXC; PacaSwap counts as a venue), which
  send through the bridge repeatedly AND take at least 10% of it back (the two-way rule). Five of
  them hold 241M of the row, each with hundreds of transfers each way (DAG16dGe: 1,780 in, 525 out).
  Their net with the bridge directly is 275,467,783.79; the rest reaches them within 5 hops.
- **Regular holders** (128.5M): the user side, merged from five parts (not on the card): bought on
  exchanges 123.0M, held since the 2022 genesis 25.2M, swapped on PacaSwap 19.9M, received outside
  transfers 7.2M (validator rewards, stake withdrawals and other non-transfer credits), and **−46.8M**
  bridged back and still held (wrapped $DAG returned to native and sitting in the user's wallet,
  which nets against what that user put in).
- **Team** (28.0M): the Supply view's own Team — every address in `supplyFacts.TEAM_WALLETS`
  (Treasury, the reward pools, Stardust) and the wallets DAGScan labels Team Foundation (23.4M;
  the Treasury put 2.2M in directly), plus the reward pools' payout wallets that `holderGroups`
  puts in the Treasury container, Data Pool and Softnode Reward Distribution (4.7M). Lattice
  Treasury is Community in the view, so it is not Team here.
- **One-time mint** (17.7M): the protocol's configured one-time rewards (`decodeRewards.ONE_TIME_REWARDS`):
  12,190,277.81 paid straight to the cold wallet at epoch 2518521 (global 5330032, 2025-11-08), plus
  the share of what two other recipients of that epoch's one-time rewards passed on to bridge
  depositors.
- **Not traced** (5.1M): beyond the 5th hop 2.9M, histories over 30,000 transfers that could not be
  read whole 1.4M, paths below 1,000 $DAG 0.9M, and −0.1M with no counterparty outside the bridge.

**The baked figures (2026-12-15, `scripts/bake-bridge-sources.ts` at global 7572678).** Cross-chain
traders 276,270,830.11, Regular holders 128,541,836.70, Team 28,014,035.85, One-time mint
17,706,573.35, Not traced 5,091,194.86; held 455,624,461.86 (the balance identity passed); Ink
367,825,770.07, Base 76,374,807.64, Ethereum 8,535,573.99. Against the analysis (the figures above) the
traders are 14,108 $DAG lower: the bake reads every candidate exchange deposit address a trader pays
into (49 found; the analysis had read 15 of them and skipped 50 unread candidates). Run with the
analysis's own trader list, the bake's trace reproduces the analysis's five figures to the cent, so the
port is faithful and the difference is the classification's completeness alone. Three histories read
fresh matched the cache row for row.

**Backing:** issued = each chain's total supply, less the bridge Safe's balance (0x38Ec515F…, the
same Safe on every chain: tokens in flight) and the reserve wallet
0xb700B2E7dEe61549e66851F862F313E94f4C5fde (the same address on all three; unissued: 3.70B on
Ethereum, 23.2M on Ink, 3.5M on Base). Held beyond issued is the native balance less the issued total.
Tokens: Ink 0x1467d31ab00F986d0e0e764365d999972289CD03, Base
0xEcFf4D80f54CF55c626E52F304a8891645961e72, Ethereum 0x2E3CFE45E3EE7C017277f22e35d2f29edC99d570
("Wrapped DAG", WDAG).

## How the figures were verified (2026-12-15)

- **The trace starts from the exact balance.** The four wallets' transfers give 443,434,193.06 net +
  12,190,277.81 one-time reward − 9.01 fees = 455,624,461.86; the explorer's balance of those wallets
  at global 7572678 is 455,624,461.86. The categories sum to 455,624,470.87 — the 9.01 $DAG of fees
  the trace does not subtract.
- **The one-time reward is the protocol's own.** 1,219,027,780,692,726 datum in
  `ONE_TIME_REWARDS` is exactly 12,190,277.81.
- **The traders' direct figure** recomputes independently to 275,467,783.79; none of the 22
  histories is cut off. Six small members made only a handful of bridge transfers (they fit the rule
  on their wider history) and net −0.56M together.
- **Ethereum is this bridge** (user, 2026-12-15: Ethereum goes back into `config.BRIDGE_CHAINS`,
  over the 2026-12-07 "Drop eth", which rested on the docs calling its wDAG a community bridge's). The same Safe pays out WDAG on Ethereum as on Ink, with the same
  0.5% fee: on 2026-12-13 DAG16dGe deposited 43,437.72828 native $DAG into the hot wallet at
  12:14:49 UTC, and the Safe paid 43,220.5396386 WDAG to the user and 217.1886414 as the fee —
  43,437.72828 exactly. Without Ethereum the backing does not reconcile (held beyond issued would be
  11.4M).
- **The backing** re-read on 2026-12-15: the gap between native held and wrapped issued is
  2,835,200.89 now, the same to the $DAG as the first read on 2026-12-14. At the study's exact second
  a 53K transfer was mid-way on Base, so the study's instant reads 2.9M; at rest it is 2.8M. Either is
  exact for its instant. Ethereum's WDAG made no transfer between 2026-12-13 and the study instant.
- **Corrections made in this check:**
  1. The two other one-time reward wallets were treated as pure mint. One of them (DAG6bg5…) had
     also received 5,000,000 $DAG by transfer before its reward, so 22.2M overstated the row; they
     are now traced like every other wallet (17.7M).
  2. "Team" was the trace's own label list; it is now the Supply view's definition, which adds the
     IntegrationNet and Testnet pools (their rewards were counted as "received outside transfers")
     and drops Lattice Treasury: Team 21.0M → 28.0M.
  3. Funders' histories were read whole, including transfers after the study instant; they are now
     cut at it, so a rerun returns the same figures (it moved nothing at 0.1M precision).

## The second check, from other angles (2026-12-15)

Each figure re-derived by a different method, and where possible from a different source:

- **Native held, a second indexer:** DAGScan's balances for the cold and hot wallets are
  445,188,746.45 and 15,226,871.19, the block explorer's to the cent. (DAGScan's public API cannot
  list one wallet's transfers, so the transfer-level check stays the balance identity above: the
  explorer's balance endpoint and the sum of its transfer list agree to the cent.)
- **Wrapped issued, by holders instead of supply:** every holder Blockscout lists, each balance
  read on-chain in one block. Ink: the holders sum to exactly 401,000,000.00 and users hold
  372,816,966.86 by both methods (6 holders' indexed balances lagged the chain by 4,810.20 in all).
  Ethereum: the listed holders miss 3,552.17 of small balances, so the supply method is the complete
  one (8,535,573.99). Base: Blockscout and the public Base nodes refused this check on the day; Base
  stands on the supply method alone.
- **Is the wrapped $DAG really in users' hands?** Ink's largest holder (0x7DAFbA1d…, 260M of the
  372.8M) received all of it from 0xcf9bdfb3…, which is fed by wallets that receive the Safe's
  payouts (0x60cbca83…: 99,500 at a time from the Safe, a 100K bridge transfer less the 0.5% fee)
  — user payouts consolidated, not a bridge-held reserve. It fits the Cross-chain traders row from
  the EVM side (about 260M in one consolidation wallet against 276.3M native); not stated on the
  card, since it is a fit, not a proof.
- **Sources, a second attribution rule:** the trace re-run first-in-first-out and per path (each
  wallet spends its oldest $DAG first — its genesis balance, then each incoming transfer in time
  order, a reward at the moment it landed — and each hop follows the exact payments the next wallet
  received; `relay/bin/trace_fifo.py`). Same total, same row order, no row moving more than 3.5M:

  | Row | Pro rata (card) | First-in-first-out |
  |---|---|---|
  | Cross-chain traders | 276.3M | 279.8M |
  | Regular holders | 128.5M | 126.3M |
  | Team | 28.0M | 27.9M |
  | One-time mint | 17.7M | 18.3M |
  | Not traced | 5.1M | 3.4M |

## The attribution rule, stated

Money is fungible, so where a wallet's outgoing $DAG "came from" is a convention, and the card names
it ("shared pro rata"). The trace's convention for every wallet: what it sent is credited to the
transfers it received, in proportion; only what it sent BEYOND everything it received is credited to
what no transfer explains (its 2022 genesis balance first, then "received outside transfers" — for
the reward wallets, the reward). One rule for every wallet, so no row gets a rule of its own. Under a
time-ordered rule the One-time mint row would be about 20.8M (DAG6bg5's later payments came from a
pool that was 85% reward); the design uses the uniform rule.

## Approaches considered (how the figures reach the app)

1. **A baked, dated study file** (chosen, my call): `scripts/bake-bridge-sources.ts` runs the trace
   and the backing read for a given instant (a global ordinal; the EVM blocks found by timestamp), by
   hand, and writes `data/bridge-sources.json`: the five rows, the backing figures, the instant, the
   ordinal and block numbers, the Regular-holders, Team and Not-traced parts, and the DAGScan labels
   it read (labels change; the file keeps the ones the figures stand on). The card imports it. Same
   shape as the repo's other baked build artifacts (`data/brand-hues.json`); no new runtime upstream.
   Its acceptance test: run at global 7572678, it reproduces this document's figures (the reference
   is the analysis run of 2026-12-15, `trace.py` v5).
2. **A cron that re-traces** — rejected: a 5-hop trace reads ~1.9M transfer rows over ~2,600 wallets,
   minutes of explorer load, far past a function's 300 s, for figures that change slowly.
3. **Live backing beside a baked trace** — deferred: it adds three EVM RPC upstreams to the app and
   would pair a live backing with a dated source table. Possible later as its own change.

## Constraints

- Rule 10 (honesty): absent data is never a number; the study is dated; Not traced is shown.
- No hover-only text (`tooltipBoundary.test.ts`); the note is on the card's surface.
- "$DAG" for amounts; user-facing copy says "nodes", never "machines".
- Rule 4: a new pure module under `src/data/` (if the row building lives there) is referenced by its
  sibling test.
- Team's definition is imported from `supplyFacts` / `holderGroups`, never copied into the bake.
- The bake script never touches L0's rate-limited `/delegated-stakes/*` path; Ethereum history reads
  need an archive node (eth.drpc.org answered; publicnode refused).
- Re-baking is the only way to update the figures; nobody hand-edits the JSON.

## Left to the builder

- Porting the trace (scratchpad Python, `relay/bin/trace.py` and `classify.py`, v5) to the TypeScript
  bake script, its caching of transfer pages, and its resumability.
- Where the row-building logic lives (`src/data/` with a test, or inline in the card part).
- The exact `SplitBar` colours within the existing tokens.
