# The Supply view — a fifth 3D view of $DAG's stock and flows

Date: 2026-12-01. Status: design agreed in brainstorming, awaiting approval.

## Why

Constellation moved to a dynamic supply ("Metanomics v2", mainnet since about 2026-10-16, Tessellation
v3.6.0+). The question the user wants answered on sight: **is usage eating into inflation?** How much
DAG there is, what flows in (the mint), what flows out (fees), and what is held out of
circulation (staked, locked). Secondary: where the new DAG goes.

The four 3D views are projections of one network — who/what, where, when, how it changed. This is
the fifth: **how much**. Its subject is the DAG itself, not snapshots; snapshots only carry the
events.

## What the protocol does (the facts the view stands on)

Verified against Tessellation v3.6.2 (the version mainnet runs) and live endpoints on 2026-12-01.
The docs site is out of date on most of this; the code wins.

- **Mint.** Fixed 2% a year of the *current* supply (compounding), paid once per reward epoch on
  TimeTrigger global snapshots only (about one in six). Per epoch:
  `0.02 × ledgerSupply / 485,502` ≈ 166 DAG at today's ~4.04B supply; epochs run about every 60 s,
  so ≈ 230K DAG a day. Price has no effect (the oracle is off on mainnet). Not demand-driven.
- **Split of each mint.** 30% protocol wallet `DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX`; 25% Stardust
  `DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh` (treasury 10% + AI inference 15%); 10% validators, split
  equally among the snapshot's facilitators (~35); 35% delegators gross, of which a fixed 10%
  commission goes to each validator's operator pro-rata (net 31.5% delegators, 3.5% commission).
- **Where it lands.** Protocol, Stardust, validator and commission shares arrive as `rewards[]`
  RewardTransactions (into liquid balances). The delegators' share does **not** become liquid: it
  accrues inside their stake (`delegateRewards` in the incremental snapshot) and is only paid out
  when a withdrawal settles.
- **Fees (the output; "burn" in identifiers only).** The protocol has no burn operation and no burn
  wallet (read from Tessellation v3.6.2, 2026-12-03): a fee is debited and credited to no address, and
  total supply is a sum over balances, so a fee lowers it. User-facing copy says "Fees" and "Output",
  never "burn" (user, 2026-12-03). Metagraph snapshot fees and DAG transfer fees are debited from the payer and credited to
  no one. Snapshot fee = 0.001 DAG/KB ÷ (1 + staking-address balance × 2e-7 per DAG), so staking
  discounts fees and they never reach zero. Measured from our own store: ≈ 300–480 DAG a day of
  snapshot fees in Oct–Nov 2026 (one spike of 1,191), transfer fees ≈ 0.1–10 a day. **Fees cancel
  ≈ 0.15–0.2% of the mint.**
- **Locks (supply-neutral).** Delegated stake ≈ 1.00B (token locks; min 5,000 DAG; unbonding
  27,914 epochs ≈ 19–21 days). Seven "locked" wallets ≈ 84M, excluded from `/dag/total-supply`.
- **How staking moves DAG** (v3.6.2 schema, `delegatedStake.scala`, `tokenLock.scala`). The DAG
  leaves a wallet at the **token lock** (`tokenLockBlocks`, carries `source` and `amount`). A
  **delegation** (`activeDelegatedStakes`, `UpdateDelegatedStake.Create`: source, node, amount,
  `tokenLockRef`) assigns that lock to a validator; no DAG moves. A **withdrawal**
  (`delegatedStakesWithdrawals`, `Withdraw`: source and `stakeRef` only) **carries no amount**: the
  amount and the accrued rewards come from L0 `/delegated-stakes/{address}/info` (its
  `pendingWithdrawals`, with `withdrawalEndEpoch`). The **payout** happens with no event of its own,
  when the epoch passes `withdrawalEndEpoch`: the principal and its rewards become liquid. Node
  collateral (`activeNodeCollaterals` / `nodeCollateralWithdrawals`) works the same way. Pending
  withdrawals on 2026-12-01: 102, 24.8M principal + 2.8M rewards (DAGScan's queue, below).
- **Who holds the liquid DAG.** Constellation's own explorer (dagexplorer.io) labels no wallets. The
  community explorer **DAGScan** (Nebula Tech Venture) does, through a public API
  (`api.dagscan.io`, CORS open, `?q=` searches labels). On 2026-12-01: **exchanges** 10 wallets,
  688M (17% of supply; KuCoin ×6, Gate, MEXC, BitForex, CoinEx, Uphold); **bridge** cold 421.6M + hot
  11.9M (DAG backing wrapped DAG on Base / Ethereum / INK); **Treasury** ×2, 32.7M (one is the
  protocol wallet `DAG86Joz…`); **Team Foundation** 27.9M (9.0M liquid, the rest staked); **Stardust
  Collective** ×2, 9.5M liquid (`DAG8vD8B…` is the mint's Stardust wallet), plus a frozen
  `DAGSTARDUSTCOLLECTIVE…` 43.4M; Lattice Treasury 1.4M. Cross-check: DAGScan's liquid balances minus
  its frozen wallets = 2,924.7M, matching `/dag/circulated-supply`.
- **Team spending is readable per wallet.** The block explorer (`be-mainnet`) serves
  `/addresses/{a}/balance` and `/addresses/{a}/transactions/sent` (paged, any age). Recent examples:
  the protocol wallet sent 850K DAG on 2026-10-07; Stardust sent 100K on 2026-10-13.
- **The protocol names the team's wallets itself** (`MainnetRewardsConfig.scala`): the protocol
  wallet `DAG86Joz…`, two more treasury wallets `DAG3tC21…` and `DAG1nw5W…` (each minted a one-time
  150M at epoch 1,928,500), Stardust's new primary `DAG8vD8B…` and secondary `DAG8VT7b…`, and four
  reward pools (soft-node, data, IntegrationNet, testnet), all empty today. Only **Team Foundation**
  (`DAG1ZieM…`: 9.0M liquid, 16.0M staked, 2.87M accrued) is known from DAGScan's label alone.
- **The "frozen" Stardust wallet is stranded, not staked.** `DAGSTARDUSTCOLLECTIVEHZOIPHXZUBFGNXWJETZVSPAPAHMLXS`
  is a vanity address that no key can sign for (it contains O and I, which base58 lacks). It collected
  Stardust's rewards until epoch 1,352,274. The protocol then minted its whole balance (43,430,294.88)
  again to the new Stardust wallet as a one-time reward, and listed the old address in
  `addresses.locked` (`application.conf`, the locked list of seven). The 43.4M stays in the ledger
  (and in the mint's base) and outside total supply, and it is owned by no one.
- **Team DAG can be followed through intermediaries** (a two-hop trace on 2026-12-01). About 300M of
  treasury DAG went to one unlabelled wallet that has only ever sent to KuCoin (394M since 2023).
  125M + 30M went to another, which passed 127M to a wallet that has only ever sent to Gate (367M
  since 2022). Intermediaries also receive from others, so what reaches an exchange is
  attributable to the team only in proportion. What the chain shows is that DAG reached an exchange,
  never why (a sale, market making, OTC).
  Node registration needs a 1M DAG *liquid balance* (since ~2026-11-14) — a balance check, not a
  lock; consensus join checks 250K, also not a lock. Metagraph node collateral is operator-set
  (default 0).
- **Stocks, live.** L0 `/dag/total-supply` 3.95B (excludes the locked wallets);
  `/dag/circulated-supply` 2.92B (liquid balances); `/delegated-stakes/rewards-info` →
  `totalDagAmount` 4.04B (the supply the mint is computed on) and `totalDelegatedAmount` 1.00B.
  All current-only: no endpoint serves a past reading.

Scale problem every encoding must face: burn per day : mint per day : supply ≈ **1 : 500 : 9,000,000**.

## Goals

1. A new 3D view, **Supply**, that shows the DAG as a plant of tanks and pipes, live.
2. Inflow and outflow compared **directly and honestly** without asking the reader to read a log
   scale.
3. Stocks (liquid, staked, locked) visible as proportions of one whole.
4. Where each new DAG goes, and who pays for usage (fees per metagraph).
5. **Who holds the liquid DAG, and what the team spends** (user, 2026-12-01: "how much the team can
   spend (and is spending) versus regular wallets", and the wallets explorers tag as exchanges):
   separate tanks per holder group, every DAG still counted once.
6. The app's grammar throughout: cards per subject, explorer, vitals, RAW, Gate AI note, hover
   pairing, the one selection path, light and dark grounds, phone and tablet.
7. Room for a full design and polish pass after the basics stand.

## Non-goals

- **History metrics and the sampler** — later, separate work (the user's call: History is an
  existing view, it is more data in a standard chart). The live view reads current endpoints only.
- Metagraphs' own tokens. DAG only.
- Exchange flows over days or months (DAGScan serves 90 days, `/stats/exchange-flows`) and team
  spending as a series — History's later work, like the mint and burn series. The live view shows
  the live window's transfers, and the team cards list the team's own sent transfers as records.
- Labelling wallets ourselves. The groups are DAGScan's labels, credited where they show.
- Price, market cap, any USD figure.
- A Briefing stop for this view (the tour stays four stops for now).
- Prediction or projection ("supply in 2030") — measured readings only.

## Anti-goals (a failure even if it works)

- **Implying a supply-and-demand feedback that does not exist.** The mint is a fixed rule; only the
  burn responds to usage. Nothing may suggest the pump speeds up or slows down with demand.
- **Faking the burn's visibility** — scaling it up silently, or drawing the outflow on its own axis
  next to the inflow so they look comparable. Any magnification is labelled.
- **Repeating the Hypergraph structure.** No hubs, no shells; validators appear only as a receiving
  vessel and as node cards.
- Fabricated numbers where data is missing (rule 10): absent readings are NO SIGNAL / acquiring.

## Approaches considered

1. **Data first, then a 3D sketch, then the view** — protects current-only history from loss;
   slower to the view.
2. **Everything in one branch.**
3. **Scene first, live data only** — **chosen** (user, 2026-12-01: "I want to get the new 3d view
   design right first"). History comes later as more data in the existing view.

Visual directions explored in the companion (`.superpowers/brainstorm/…/basin-variants-v2.html`,
`plant-3d.html`): a reservoir cross-section, a lake-and-glacier water cycle, a lake seen from above,
and **D, the machine (tanks and pipes, MONIAC-inspired) — chosen**, extended with PLC/SCADA
instrument language (totalizers, a flare stack for the burn; its tag codes were dropped on 2026-12-02). For the in-vs-out comparison:
twin log meters, twin measuring glasses with a lens, a balance with counted blocks, a time dial,
and **equal pipes with counted beads — chosen**, with the totalizers moved to the vitals band.
For the plant's layout (2026-12-02, `plant-levels-v4.html`): three levels (a flow deck over a liquid
plane over a staked plane) with brackets (seven since the Metagraphs bracket joined on 2026-12-02) — **chosen**. For tank size (`plant-sizing.html`):
true scale, **same size with level = share of supply — chosen**, and true scale with a minimum size,
drawn side by side; log scale and a magnified inset were rejected in words.

## The design, as decided

### The plant (what stands in the scene)

```
 LEVEL 3 · FLOW DECK (top) — flows only, no stock
 ┌ INFLOW ──────────────────────────────────────────────────────┐ ┌ OUTFLOW ──────────────────────┐
 │ INPUT ══════●●══ mint header ══╦ 30% ╦ 25% ╦ 13.5% ╦ 31.5%  │ │ fee lines ──●──► collector    │
 │                                 ║     ║     ║ manifold  ║     │ │ (one per metagraph) ─► OUTPUT │
 └─────────────────────────────────╫─────╫─────╫───────╫───────┘ └───────────────▲───────────────┘
 LEVEL 2 · LIQUID PLANE (middle)             ▼                     fee lines rise from the Metagraphs tank
 ┌ TEAM ──────────────────┐ ┌ EXCHANGES ┐ ┌ BRIDGE ┐ ┌ METAGRAPHS ┐ ┌ COMMUNITY ┐
 │ Treasury   Stardust    │ │ Exchanges │ │ Bridge │ │ Metagraphs │ │ Community │
 │ Foundation             │ │           │ │        │ │            │ │           │
 │   ◄══ transfer bus: beads only when DAG crosses from one bracket to another ══►            │
 │   lock ↓ / payout ↑, one valve pair per column (idle valves dim)                          │
 LEVEL 1 · STAKED PLANE (floor)               delegators' 31.5% lands here, whole
 │ Team staked            │ │ none      │ │ none   │ │ Metagraphs │ │ Community staked     │
 │                        │ │ staked    │ │ staked │ │ staked     │ │ [principal|unbonding]│
 └────────────────────────┘ └───────────┘ └────────┘ └────────────┘ └──────────────────────┘
                                                                   ▣ Locked (outside every bracket)
```

- **Three levels** (user, 2026-12-02: "mint (in) on the left and flare (out) on the right … on a 3rd
  layer so that it's clear to see what goes in/out and all the tanks sit on lower levels"):
  - **Level 3, the flow deck**, on top: flows only. Its left part is the **INFLOW bracket** (the
    mint pump, its header and its drops), its right part the **OUTFLOW bracket** (the fee lines, the
    collector and the Output terminal — a flare until 2026-12-03, see **Output terminal** below).
    Nothing on the deck holds a level.
  - **Level 2, the liquid plane**, in the middle: what can be spent.
  - **Level 1, the staked plane**, at floor level: what is locked into staking.

  **The levels stack straight up** (user, 2026-12-02: "the 1st and 2nd layer tanks don't have to sit
  behind each other; they are on separate layers so can be positioned above each other"): a
  bracket's liquid tank stands directly above its staked tank, same footprint, no depth offset.
- **Seven brackets** (user, 2026-12-02: "multiple brackets/groupings like team / exchange / bridge /
  community", then "on the 3rd floor we'll have an inflow/outflow bracket"). A bracket is a frame
  around its parts with a named foot, and it is itself a part with a card:
  - the two **flow brackets**, INFLOW and OUTFLOW, on the deck. They are drawn as two frames, for
    the left-in, right-out symmetry, but they are **one subject with one card**, "Inflow and
    outflow" (user, 2026-12-02: "maybe same card as they are directly related"): the mint and the
    burn are the comparison this view exists for, so they are read side by side, never one card at
    a time;
  - the five **holder brackets**, TEAM, EXCHANGES, BRIDGE, METAGRAPHS and COMMUNITY, each a column spanning
    both planes, so its card can state what the group **owns** (both planes) and what it **can
    spend** (the liquid plane).

  **Locked stands outside every bracket**: nobody can move it, so it belongs to no holder.
- **Mint pump**: fixed speed, labelled with its rule (2%/yr of supply).
- **Mint header** splitting into four drops by share. The 30% protocol drop ends in the Treasury
  tank (the protocol wallet is a Treasury wallet), the 25% drop in the Stardust tank, the 13.5%
  validators' drop (10% plus the 3.5% commission) runs through the manifold into Community, and the
  31.5% delegators' drop runs down to the **staked plane** whole, ending on a header along the
  staked plane's edge rather than in any one tank. **It is not split by whose stake earned it** (user,
  2026-12-02: "leave that out for now"): each staked tank's level comes from its own reading, which
  already includes its accrued rewards.
- **Every DAG is counted once** (builder check, my call; separate tanks per holder group, user
  2026-12-01: "separate tanks but ensure the total is correct and everything is counted once"). The
  ledger supply is partitioned into exactly these stocks, which together make the 4.04B whole:
  - **The liquid plane** = circulated supply (2.92B), split into **separate tanks per holder group**:
    - the **team**: **Treasury** (the three protocol-named treasury wallets), **Stardust Collective**
      (its two protocol-named wallets), **Team Foundation** (DAGScan's label). Their membership is
      first-party wherever the protocol names a wallet, and only Team Foundation rests on a label.
      These three tanks sit under one TEAM bracket, which is itself a part with a card;
    - **Exchanges**: every wallet labelled as an exchange; the card breaks it down by exchange;
    - **Bridge**: the bridge's cold and hot wallets, the DAG backing wrapped DAG on other chains (my
      call: 15% of circulating, and left in Community it would read as ordinary holders);
    - **Metagraphs** (user, 2026-12-02, option A: "its safe to assume a fee payer won't be 'just' a
      community member"): the **owner** and **staking** wallets of every listed metagraph, read from
      each network's own snapshot records (first-party; the Metagraph card already shows both). The
      owner wallet pays that network's snapshot fees and the staking wallet's balance sets its fee
      discount, so this tank is the $DAG the metagraphs hold to run. One tank; its card breaks it
      down per network. The fee lines rise from it;
    - **Community** = circulated supply − every labelled or named liquid balance: everyone else (user,
      2026-12-02, the bracket's name; "Regular wallets" in earlier drafts). Lattice Treasury, an
      ecosystem project's wallet, counts here (my call: not the team).

    A liquid tank holds only its wallets' **liquid** balances; each group's staked DAG is the
    staked plane's (below). The stranded Stardust address is in Locked and is never the team's. The
    invariants are pinned by tests: `sum(liquid tanks) = circulated supply` holds by construction
    (Community is the remainder), `sum(staked tanks) = the staked whole` likewise (Community staked
    is the remainder), and no locked-set wallet belongs to a group.
  - **Validators are a MANIFOLD, not a vessel**: the 10% drop and the commission branch run through
    it into Community (~35 node wallets, liquid balances). It holds no level; its card states what
    passed through and the active facilitators. No per-node balance reads.
  - **The staked plane** = ledger supply − liquid − locked (≈ 1.03B), split into one staked tank per
    holder bracket, under that bracket's liquid tank(s) (frosted: "frozen" liquidity):
    - **Team staked** (user, 2026-12-01: "show staked team wallets also separately from the
      staked regular wallets otherwise we can't see how much they really own"): the team wallets'
      stake principal, accrued rewards and unbonding, read first-party from L0
      `/delegated-stakes/{address}/info` per team wallet (today: Team Foundation's 16.0M + 2.87M).
    - **Exchanges staked** and **Bridge staked**, read the same way per labelled
      wallet. Today both are zero, so each stands as a **"none staked" plate**: an empty footprint
      with its tag, a measured zero rather than a missing tank (rule 10). A plate becomes a tank
      the moment its reading is above zero. A plate's lock and payout valves stand **dim** (idle),
      not removed, so every column has the same parts.
    - **Metagraphs staked**, read the same way per owner and staking wallet: a tank when the
      reading is above zero, else a "none staked" plate like the two above.
    - **Community staked** = the staked whole − the four above: delegated principal
      (`totalDelegatedAmount` less the labelled groups', ≈ 1.00B) as a marked line inside it, an
      **unbonding** compartment (the pending withdrawals' principal, ≈ 24.8M less the labelled
      groups'), and the rest (delegators' accrued rewards, undelegated token locks and node
      collateral, allow-spend escrow) labelled as such.

    The delegators' drop ends on this plane, so its beads land where a level actually rises. Each
    holder bracket spans its liquid tank(s) AND its staked tank, and its card states what the group
    **owns** = liquid + staked + accrued + unbonding (the team: ≈ 70M today) and what it **can
    spend** = liquid. A wallet's lock and payout run its beads between its own bracket's two
    planes.
  - **Locked** (sealed, padlocked) = ledger supply − total supply: the seven wallets of the
    protocol's `addresses.locked` list, on which every node rejects transfers, token locks and
    allow-spends. Its card tells two kinds apart, because they are not the same fact:
    - **No key exists** (1 wallet, 43.4M): the old Stardust name-address. A key-derived address is
      always 40 characters (`DAG` + check digit + 36 characters of the key's hash, `address.scala`),
      and this one is 51, admitted only by a hard-coded exception. No signature can ever come from
      it. It has never sent a transaction, and its value was minted again to the new Stardust
      wallet.
    - **Frozen by the protocol** (6 wallets, ≈40.6M): ordinary wallets whose keys exist. Locking
      began with a 2024-03 commit ("Reject transactions for address locked after a set ordinal"),
      the list moved into config in 2024-10, and `DAG3qccr…` was added on 2025-10-17 (PR #1348).
      None of these changes states a reason, so the card states none. A release that removed an
      address from the list would free it.

    Neither kind is "lost forever": only a protocol release could change either, and the card says
    so. The word is "locked by the protocol", never "burned" or "lost".
- **The transfer bus on the liquid plane.** Every DAG transfer in the live window is classified by
  its source and destination group. A transfer that crosses brackets runs as beads along the bus
  from one tank's riser to the other's (team → exchange, exchange → community, community → bridge
  …). One within a bracket moves no bracket's total, so it draws no beads, and its tank's card counts
  it as "moved within". Routing details are a design-round call.
- **Staking valves, in Phase 1** (user, 2026-12-01: "all of it now"):
  One valve pair per holder column, between its liquid tank(s) and its staked tank:
  - **Lock valve**: a token lock moves its amount from the source's liquid tank down into its
    bracket's staked tank.
  - **Delegation**: no DAG moves, so no beads. It flashes the principal line and names the
    validator.
  - **Withdrawal**: principal → the unbonding compartment, a short move inside the staked tank. The
    amount comes from the L0 lookup above.
  - **Payout valve**: when a pending withdrawal's end epoch passes inside the live window, its
    principal and rewards run from unbonding up into its bracket's liquid tank.

  Node collateral rides the same two valves, labelled as collateral. A column whose staked tank is a
  plate shows its valves dim; a lock there wakes them and turns the plate into a tank.
- **Fee lines**: one per metagraph, rising from the **Metagraphs tank** to the burn header in the
  OUTFLOW bracket, in the network's identity hue. The payer is the network's owner wallet, which its
  records publish, and the Flow card names it ("paid by DOR's owner wallet DAG…"). A network whose
  records publish no owner, and every unlisted network (its wallets are not read into the tank),
  rises from Community, and its card says so. DAG transfer fees join the same header in the
  structural colour, rising from the sender's group.
- **Output terminal**, at the deck's right end (it replaced the flare stack on 2026-12-03 — user:
  "drop the word and the flame"): a plate that says Output / Fees, on one line with the **Input**
  terminal (Input / Mint) at the left end. The fee lines stack in lanes over the header, fan in to one
  collector and enter the Output pointing right. What arrives there leaves the supply.
- **No instrument codes** (user, 2026-12-02: "remove the 'T-xxx' codes for the objects/subjects;
  perhaps in PLC is relevant but in our case we just care about the visualization it represents"):
  every part is named by what it is (Treasury, Team staked, Mint pump). Colour only where something
  moves (the ISA-101 principle, mapped onto the app's own tokens).

### Beads: the direct comparison

> **Superseded 2026-12-03 (user, design round 3):** beads are no longer denominations. A bead is one
> event, every bead the same size, and the amounts are stated on the cards. The text below is the
> original design, kept for the record.

- **One bead system on every pipe, at one speed, at one spacing.** The unit never changes from pipe
  to pipe, so density and train length compare directly.
- **Beads come in decimal DENOMINATIONS, like coins** (my call, forced by the staking and transfer
  pipes: a single transfer or withdrawal runs to millions of DAG, which no 1-DAG train can carry). A
  bead is 1, 10, 100 … DAG, one size per power of ten, and the legend states them. An amount is
  released as its digits: 166 DAG = one 100-bead, six 10-beads, six 1-beads; 850K = eight 100K-beads
  and five 10K-beads. The count is exact and the comparison still reads directly: the mint drips
  100-beads every minute, while the fee lines only ever carry 1-beads. **This changes the earlier
  rule "one bead = 1 DAG"**. The mint and fee lines keep 1-DAG beads in practice, because their
  amounts are small.
- **Beads leave when the real event happens.** A mint epoch releases a train from the pump; a
  metagraph snapshot's fee releases beads on that network's line; a transfer, a lock or a payout
  releases its train on its pipe. A train's length is its digit count (fixed pitch).
- **Fractions accumulate.** A line whose events are under 1 DAG (a validator's ~0.47 per epoch,
  most single snapshot fees) keeps a running remainder and releases a bead each time a whole DAG has
  built up. Every bead is a real amount; quiet lines show it by how rarely they drip.
- Bead colour: structural on mint lines, the identity hue on each fee line, frost on the delegators'
  line and the staking valves, and neutral on the transfer pipes (where the beads came from is the
  pipe itself).

### Encodings

- **Every tank is the same size; the LEVEL is its share of the whole supply, on one scale; the
  READOUT is its amount** (user, 2026-12-02, option 2 of three drawn side by side in the companion,
  `plant-sizing.html`; the user's own observation: "in PLCs eventually it will be the numbers that
  show this instead of the actual sizes of elements"). At true scale Treasury (32.7M) and Community
  (~1.75B) differ 50× in volume, and the team's tanks, the group the view exists to watch, became
  slivers too thin to see or click.
  - **Size carries no amount**, so it is free to carry the KIND: liquid tanks share one shape,
    staked tanks a frosted one, Locked a sealed, padlocked one.
  - **The level is share of the ledger supply, one scale for every tank on both planes.** Faint
    scale lines at 25% and 50% run across each plane so levels compare tank to tank. Community
    stands near 44%, Community staked near 25%, the team's tanks are a film under 1%: the true
    reading. A share thinner than the film's minimum drawn thickness is drawn at that minimum, and
    the readout states the real figure.
  - **Every tank carries a readout**: its amount and its share ("32.7M · 0.8%"). A "none staked"
    plate carries "0".
  - **Every holder bracket's foot carries its share bar**, all on one shared 0–100% scale (Team
    ≈1.7%, Exchanges ≈17%, Bridge ≈11%, Metagraphs as measured, Community the remainder, Locked ≈2%
    on its own plate), so a group's
    total reads at a glance without adding its tanks. The mock drew them as one stacked bar; where
    they stand in 3D is a design-round call, the one scale is not.
  - Rejected: **true scale** (the slivers above), **true scale with a minimum size** (two rules in
    one picture: an enlarged Treasury looks a third of Bridge when it is a thirteenth), **log or
    square-root scale** (no one reads it by eye, already ruled out for in vs out), **a magnified
    inset** (fixes the team only).
- **The beads are untouched by this**: every pipe stays at true scale, one denomination system, one
  speed. In vs out is answered there, never by a tank.
- A level never animates on a fabricated value: it moves when a reading lands.

### Interaction (as every view)

- Clicking a vessel or a line **opens its card**, through the decision table and the one executor
  (rule 2). Hover previews through a new shared hover channel for plant parts (convention 9); a fee
  line also pairs on `hoverFilter`, since it is a network.
- **Focus ladder**: Supply (the plant) → **bracket** (Inflow and outflow, Team, Exchanges, Bridge,
  Metagraphs, Community; the deck's two frames are one rung entry) → **part** (a tank, plate, line, valve or the manifold inside that bracket) → a
  validator node (from the manifold). Locked, outside every bracket, stands at the bracket rung
  with no parts under it; the transfer bus, which runs between brackets, likewise. The explorer
  lists the same ladder (my call, the one-list-per-level rule): the brackets, each with its share
  bar as the row's figure, then the opened bracket's parts. A fee line's
  network stands as the Metagraph card (the "Metagraph card is the committed subject's network"
  rule).
- **A click never writes the top-bar filter** (builder check, my call — the Snapshots and rail-browse
  precedent: "doors commit only what they named"). Clicking a fee line commits the part; the
  Metagraph card stands on its network without moving the filter, the way Geography's node does.
  The filter stays a lens the reader sets in the top bar.
- Camera: one resting pose; a commit gets the same-pose nudge (camera principle 3). Emphasis is
  dimming the other parts, not a new pose. Any per-part framing is a design-round decision, held to
  "one pose with one state-keyed variation".
- The filter: a committed metagraph highlights its fee line and dims the rest; the plant's stocks are
  network-wide and do not change with the filter.

### Cards (agreed 2026-12-01)

Reused as they are: **Gate AI note** (new note subject for this view — **Phase 2**, builder check,
my call: it needs server-side facts and a note version, ships reader first, and the notes rule
already lets a view stand without a card until its note exists), **Explorer** (new description),
**Metagraph**, History's **Range / Moment** (untouched here).

Reused with new facts: **Node** gains *delegated stake* and *earned today*; **Metagraph** gains its
*staking address and balance* (the fee discount's source — a comment in `cards.tsx` already reserves
it for "the future Staking view").

New, three kinds:

| Card | Covers | States |
|---|---|---|
| **Supply** | the whole plant (top subject) | total, the split by stock and by holder bracket, the 2%/yr rule since 2026-10-16 (the net over the live window is the Inflow and outflow card's) |
| **Vessel** | the five holder brackets (Team, Exchanges, Bridge, Metagraphs, Community), every liquid tank (Treasury, Stardust, Team Foundation, Exchanges, Bridge, Metagraphs, Community), every staked tank or plate, Locked, the validators manifold | balance and share of supply (the manifold: none), in and out over the live window by counterpart bracket, then the part's own facts (below) |
| **Flow** | the flow deck (**Inflow and outflow**, one card for both frames), each mint drop, each fee line, the transfer bus, the lock and payout valves | amount over the live window and rate, from → to, then the flow's own facts (below) |

**Superseded 2026-12-04 (user): the deck is two subjects, Input and Output, one card each, named as the scene's terminals; the explorer lists a row for each, and under them each mint drop and fee line with its $DAG over the window.** Originally: **The Inflow and outflow card is the mint's and the fees' card in one** (it replaces the Mint and
Flare cards of earlier drafts; either terminal and either frame on the deck open it). Its body
reads the two side by side, over the same live window and in the same unit:

- **In**: the mint and its rate, the 2%/yr rule, the split table (30 / 25 / 13.5 / 31.5), each drop
  a row.
- **Out**: the fees and their rate, one sentence that a fee is deducted from the payer and credited
  to no one, and the by-network breakdown (reusing the breakdown rows).
- **The comparison** that answers the view's question: net (minted − fees) and the fees as a
  share of the mint (the "fees ÷ mint" reading).
- The parts under them keep their own Flow facts: a fee line its fee per KB and staking discount; a
  mint drop its destination; the transfer bus its transfers; a valve pair its locks, delegations by
  validator, withdrawals and payouts.

The Vessel card's own facts, per part:

- **Every holder bracket** states **owns** (its tanks on both planes summed), **can spend** (its
  liquid tank(s)) and its share of supply, against Community's.
- **TEAM bracket**: answers "how much can the team spend, and is it spending?" (user,
  2026-12-01).
  - **Can spend**: the team's liquid tanks summed, against Community's.
  - **Owns**: can spend + Team staked (staked, accrued, unbonding).
  - **Is spending**: everything the team's wallets sent to wallets outside the team over the last 30
    days, by destination group ("to exchanges 1.2M, to community 0.4M"), plus the live window's
    crossings, and, once the last phase lands, **where it went**, the trace (below).
  - The stranded Stardust address is named as stranded and re-minted, never as owned.
- **A team tank**: the same three lines for its own wallets, and its **sent transfers as a list**:
  date, amount, destination (with its label where it has one), and whether it stays inside the team.
  These are record-level reads from the block explorer, paged and exact. The mint share it receives
  is stated beside them (Treasury 30%, Stardust 25%).
- **Exchanges**: the balance per exchange, and in / out over the live window.
- **Bridge**: cold and hot balances, in / out over the live window.
- **Metagraphs**: per network, its owner wallet's balance (what pays its fees) and its staking
  wallet's balance with the fee discount that balance earns; in / out over the live window.
- **Community**: the remainder, stated as one ("circulated supply minus every labelled
  wallet"), with in / out by counterpart bracket.
- **A staked tank**: delegated principal vs accruing, the unbonding queue (count, amount, next
  payouts), and the window's locks, delegations and withdrawals, for its bracket's wallets. A "none
  staked" plate states the zero and how many wallets were read for it.
- **Locked**: its wallets.
- **Validators**: active facilitators and commission.
- **Every group tank** credits its labels: "Labels: DAGScan".

No snapshot cards in this view; the Inflow and outflow card carries a "Snapshot records" door into the
Snapshots view.

### Vitals band

Four cells: **Minted** and **Fees** as running totalizers since 00:00 UTC, **Fees ÷
mint** as a ratio bar with break-even at 100%, **Supply** with its net change.

⚠️ "Today" needs a start: the live window alone does not hold a day. For the basics the totalizers
count over the **live window** (builder check, my call — the Data blocks register's precedent): on
entering the view, the exact reads of the buffered globals (the newest 50, ~25 minutes) are read in
one pass, the counters start at the oldest read tick and say so ("since 14:02"), and new globals add
to them while the view holds the feed. Leaving the view stands the reads down (`feedUse`); coming
back reads the window again. Since-midnight totals come with History's data. Rule 10 — never a
guessed backfill. The card facts written "since 00:00 UTC" above read the same window and say its
start.

**Net change is minted − fees, counted** (builder check, my call), labelled "minted − fees since
14:02" — never a difference of two stock readings, which over minutes is cache noise. The Supply
card's total is the latest stock reading, stated as a reading with its age.

### RAW

The view's own records (`rawSurface: "records"`): the live window's reward transactions, fee
payments, cross-group transfers and staking events (lock, delegation, withdrawal, payout), one row
each, grouped by global snapshot, each address with its group label.

### Data the basics need (live only)

- **Stocks**: a new shared, edge-cached live route (the `/api/live*` pattern — one upstream read per
  cache window however many tabs) reading `/dag/total-supply`, `/dag/circulated-supply`,
  `/delegated-stakes/rewards-info`, and the labelled wallets' balances (below). Locked = ledger supply −
  total-supply (a measured difference, labelled as such); the staked plane = ledger supply −
  liquid − locked, with `totalDelegatedAmount` as the principal line inside Community staked.
- **Mint events**: the exact read of each new global (`app/api/snapshot/cachedExact.ts`) extended to
  decode `rewards[]` by destination class (protocol / Stardust / validator / other) and
  `delegateRewards` (as one sum; no split by whose stake earned it). Its comment saying rewards are always empty predates Metanomics v2. Bump the
  exact-read version.
- **Fee events**: already in the live metagraph feed per listed network; unlisted networks through the
  exact read, as today. Transfer fees: summed from the exact read's DAG blocks.
- **Validators**: `/node-params` (already read for node names) for delegated stake per validator;
  the epoch's facilitators from the reward recipients.
- **Holder groups**:
  - **Team**: the protocol-named wallets are a constant table in the code (from
    `MainnetRewardsConfig.scala`, with a test), plus DAGScan's "Team Foundation" label.
  - **Exchanges and bridge**: a server route reads DAGScan's labelled wallets (`?q=` per group,
    frozen wallets excluded), cached for a day.
  - **Metagraphs**: each listed network's owner and staking address, from its newest snapshot
    record on the block explorer (the read the Metagraph card's owner row already makes), cached
    for a day. First-party, so this tank stands when DAGScan's labels fail.
  - **One wallet, one group**: the locked set is in no group; then the protocol's team list; then
    a metagraph's owner or staking wallet; then DAGScan's label. A wallet two sources name is
    counted once, by that order.
  - **Balances**: labels only. Every balance comes from Constellation's own block explorer
    (`/addresses/{a}/balance` per wallet, ~45 wallets, cached with the stocks), so the numbers stay
    first-party and DAGScan only names the groups.
  - **Group stake**: L0 `/delegated-stakes/{a}/info` per team, exchange, bridge and metagraph wallet (~45
    reads, cached with the stocks); Community staked is the remainder.
  - **When labels fail**: the exchange and bridge tanks (and their plates) fold back into
    Community, with "labels unavailable". The team tanks still stand, since their list is first-party. The row never
    shows a guessed split (rule 10).
- **Team spending**: `/addresses/{a}/transactions/sent` for each team wallet, read when a team card
  opens (record-level, paged; the 30-day sum pages back until it passes 30 days), with destinations
  classified by the same labels.
- **Transfers between groups**: the exact read already decodes each global's DAG blocks' transfers
  (since its v5); classify source and destination by group.
- **Staking flows** (Phase 1, user: "all of it now"): extend the exact read to decode
  `tokenLockBlocks` (source, amount), `activeDelegatedStakes` (source, node, amount),
  `delegatedStakesWithdrawals` (source, stakeRef) and the node collateral pair. The amount of each
  withdrawal comes from L0 `/delegated-stakes/{source}/info`, looked up once and cached by stake hash.
  The **unbonding queue** (every pending withdrawal, with its release epoch), from which payouts are
  detected, comes from DAGScan's `/unstakes`, a second third-party read, credited on the Staked card.
  Our own sources cannot list it without 21 days of withdrawal history, which is History's later
  work and could replace it then. If that read fails, the payout valve and the unbonding compartment
  say NO SIGNAL; locks, delegations and withdrawals keep running.

## Constraints

- All twelve rules apply; in particular rule 1 (domain / scene / engine layering — the bead
  accounting and plant layout are pure `domain/` modules with tests), rule 2 (one selection path),
  rule 3 (CSS tokens only), rule 5 (zero-allocation render loop — beads are one instanced mesh with a
  fixed pool; every slot written or zero-scaled every frame), rule 6 (`SceneView` contract; no `Mode`
  compares in scene modules).
- Convention 7: a new `viewPolicy` row; the view is inert until the row opts in. A new `Mode`
  (`supply`), a view def in `components/views.ts` (slug `/supply`, in the sitemap and footer), a
  stage-light claim (`StagedView`) and a rig row.
- The fleet is parked here, as in History.
- Live feeds are shared, never per-tab; HUD reads go through `useFeedRead`.

## Phasing — lock the basics, then design and polish

**Phase 1 — the basics (lock down).** The view exists end to end with plain geometry: mode, route,
policy row, switch button, resting camera, the plant's parts in their places (the three levels,
the seven brackets with their foot share bars, every tank at the one size with its level and readout,
the "none staked" plates), the live stocks and labels routes, the exact-read
decode (mint, transfers by group, token locks, delegations, withdrawals, collateral), the withdrawal
lookup and the unbonding queue, bead denominations, accounting and trains on every pipe and valve,
picking, the three new cards (the team cards' sent-transfer lists included) and the card
extensions, the explorer description, the four vitals cells, RAW. Plain materials; correct numbers;
the counted-once invariants pinned by tests. Gate: tests, typecheck, build, and a live look in the
running app.

Phase 1 is now larger than first drawn (the holder groups, the transfer pipes and the staking flows
all moved into it on 2026-12-01). The plan should order it so the plant with stocks and the mint /
burn comparison stands first, then the groups, then the staking valves. Each step is a working
state.

**Phase 2 — design rounds, live** (the repo's design workflow: component by component against the
running app, no separate spec per round). Expected topics, not a fixed list: the plant's look and
materials on both grounds, vessel shape and the scale question, bead size / speed / pitch, the
flare, the parts' labels, the stage light and rig row, camera framing, card layouts,
vitals cell design, the Gate AI note's facts, phone and tablet layout, reduced motion (beads still,
counters live).

**Phase 3 — the finishing pass.** Prod build, screenshot suite, reduced-motion, tablet and phone
re-verification, whole-branch review.

**Phase 4 — the team trace, last** (user, 2026-12-02: "move phase 1b last, its basically a bonus to see if we can actually trace it consistently and correctly but might get complicated if amounts are split and obfuscated"; first asked 2026-12-01 as "what if [the]
team directs it via several other wallets to an exchange, any way to track that?"). It is an experiment: if the attribution cannot be made consistent on
real wallets, it ends at a written finding and nothing ships. It comes after the finishing pass:

- **A scheduled server job** (a Vercel cron beside the trends sampler, under `CRON_SECRET`, failing
  closed on previews). It walks each team wallet's sent transfers (`be-mainnet`
  `/addresses/{a}/transactions/sent`), following each destination's sent transfers up to **3 hops**,
  and stops at a labelled wallet (exchange, bridge, team) or below a size floor. It stores the result
  in a new Upstash key family (`trace:mainnet:…`, under `STORE_NS`, with a keys test pinning the
  strings). It runs incrementally, from a cursor per wallet, the sampler's way. **Reader first**: the
  view's reader of the family ships before the job writes.
- **Attribution is proportional** (the haircut method). An intermediary passes on the team's share
  of what it received, never more, so a wallet that mixes team and other DAG is credited to the team
  only in proportion. The test suite pins the arithmetic.
- **Pass-through wallets are marked by measurement**: received from the team (directly or via a hop)
  and sent most of it on within a few days. This is a fact about the transfers, never a claim about
  who controls the wallet.
- **Nothing traced changes a tank.** An intermediary's balance stays in Community. The trace
  adds a **dashed "traced" pipe** from the TEAM bracket to Exchanges and Bridge, with its amount over
  the trace's span, and a **"Where it went"** section on the TEAM and team-tank cards, listing paths
  ("Treasury → 1 wallet → KuCoin: 146.5M, 2024–2025") with each hop's address and date span. The
  words are "reached KuCoin within 2 hops", never "sold".
- Its cards say how far back the trace reaches and when it last ran. A trace that has not run yet
  is "not traced yet" (rule 10).

## Left to the builder

- Module names and file layout within the rules; the exact `viewPolicy` field values.
- The view's lucide icon (my default: one that reads as a gauge or a tank; final in design rounds).
- How the exact-read decode classifies reward destinations, given the addresses above. The locked
  set is the seven wallets of `addresses.locked` in Tessellation v3.6.2's `application.conf`.
- The trace job's size floor, cadence, pass-through window and attempt budget per run (the
  2026-12-01 two-hop trace took ~60 block-explorer reads for three wallets).
- The minimum drawn thickness of a tank's film (a share below it is drawn at it; the readout is the
  number).
- The bead pool size, pitch and denomination sizes (tuned in Phase 2).
- The live routes' cache windows.
- The label query terms per group (which DAGScan label strings map to which tank), as one table
  with a test. A label the table does not know falls to Community and is listed on Community's
  card ("labelled, not grouped").
- The exact-read version bump for the new decodes, and how the withdrawal-amount lookup is cached.
