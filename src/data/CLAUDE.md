# src/data — working notes

The live feed: the snapshot stream and the anchoring/fee model.

Split out of the root `CLAUDE.md` (2026-08-31) so it loads when you work here rather
than on every session. The root file holds what this is, the twelve rules, run & test,
the architecture map and the dev workflow; **its rules govern this file too**.

## The snapshot stream

Global L0 produces a snapshot roughly every **28 seconds** — measured live, mean 28.1s over a full
window, range 4.6–114.8, so the cadence is irregular and a "few seconds" intuition will mislead any
timing you build on it (the tick chart's window, a hold, a settle gate). Three counters, which the UI
keeps separate on purpose:

- **`ordinal`** — sequence number, +1 every snapshot even when empty.
- **`height`** — depth of the *block DAG*. It only rises when blocks actually deepen it, and because
  it's a DAG with parallel siblings, a snapshot can carry blocks **without** raising height. Idle
  snapshots keep it flat for long stretches. Real mainnet behaviour, not a bug.
- **`subHeight`** — orders snapshots sharing a height.

**The three live feeds (global snapshots, metagraph snapshots, node lists) are shared, not per-tab**
(2026-10-25; `docs/superpowers/specs/2026-10-25-shared-live-feed-design.md`). A tab never calls
Constellation for them: it polls our own edge-cached `/api/live*` routes (`NetworkData._fetchLive`),
so the upstream sees one read per cache window however many tabs are open. A beat is stamped with
the time its data was true — receipt time less the edge `Age` and the body's `memoAgeMs` — not the
time the response arrived. ⚠️ **TWO CLOCKS, AND EACH HAS ONE JOB** (learned the same day, twice): the
beats and the ages read the DATA's time; everything about THIS TAB's polling — the "next poll due"
mark, failing vs ok, stale, the late stretch — reads the tab's own wall clock (`lastAttemptAt`,
`lastWasOk`, `lastOkWallAt`). Mixing them drew the due mark seconds early (an out-of-sync cadence)
and read a recovered feed as failing, because an ok carrying a cache window's age sat before the
failure it followed.

**The live poll never drops a global** (2026-10-25). Each poll reads the shared answer's window of
the 12 newest globals and appends every one after the newest this tab holds, in order
(`globalsToAppend`, tested). A tab that fell behind that window (a sleeping laptop, a stalled
poll) reads `/api/live/globals` once for the whole retained buffer and appends every missed global
(`missedGlobals`, tested); a failed catch-up keeps the window's append. The metagraph feed
self-heals the same way (its catch-up limit, below), so the poll interval is a latency choice only,
never a completeness one. **One tick runs at a time** — a tick that finds one in flight returns —
and a global at or below the newest held is never appended, so an overlap can never push an ordinal
twice.

**A global snapshot's real work is settlement, not blocks.** Most carry zero (mainnet: ~1 in 50), so
block count is the wrong activity signal. The meaningful field is **`metagraphSnapshotCount`** — how
many metagraph snapshots this global anchored, typically 1–24 and sometimes 100+. So the strip bars
scale by anchors, and the snapshot card leads with the anchors, breaks them down by metagraph and
states the derived fee and the bytes anchored. **The card carries no height, sub-height or block
count at all** — a counter that answers no question the card raises, culled 2026-08-10 with the rest.

**The tick bar-chart** is the vitals band's ledger cell (`VitalsBand`'s `TickBars` — the LiveStrip's
successor, 2026-08-30, declicked per the plan). One bar per tick, height = anchors, last ~32 ticks.
Unfiltered, bars plot each tick's total in cyan. **Filtered, each bar plots that metagraph's own
anchors on its OWN scale in its identity hue** — its own cadence, with empty ticks as honest gaps. A
~1-anchor-per-tick metagraph reads sparse and 0-in-window reads blank; that honesty is the design.
**No interaction at all** — the strip's bar-click (pin) and hover cross-highlight died with the band's
`pointer-events-none`; the pin routes live on in the explorer rows and the global card's pager.

**The raw data layer's table** is the same per-view projection in table form, dispatching on `mode`.
The ledger one is a master–detail split: the anchor log on the left, the channel-state panel as the
always-present right pane. hyper and geo get the node roster with per-view column order; flat views get
the honest `preview · in development` line, never a fabricated table. **The layer opens on a subject**:
with nothing selected the ledger's log commits its own first row on mount, so the pane opens populated
instead of on an empty-state the user has to dismiss by guessing where to click; an existing selection is
never overridden.

That pane is the metagraph-snapshot card's **two-step disclosure** — the CARD states the SHAPE of the
application state, the pane renders the PAYLOAD one level down **on a second deliberate gesture, because
one anchoring channel publishes personal records.** The gate guards payload RENDERING, not counting
(ruling, 2026-11-07): the card's "Data updates" COUNT comes from the tick's exact read
(`ChannelSnapRow.dataTxCount`, `app/api/snapshot/exactRow.ts`), so the card states it with no
Decompress and no `/channel/` request (`components/inspector/metaSnapDataCount.test.ts`); the deep read
serves the payload, the state's shape and the dL1 signers. Arriving here IS that gesture, so the pane reads its
own subject's payload on arrival (the surface gate, in `src/engine/scene/CLAUDE.md`). Its shape is
**ONE LANE AXIS** (2026-08-09): the
snapshot's facts stay pinned at the top, and the payload sits behind THE CARD'S TABS, THEN SIGNERS
(user, 2026-11-30: the pane was "missing the data blocks tab; should it actually be the same
component?"): one counted tab per layer the network runs (`payloadKinds.payloadTabs` — State, then
Transactions for a cL1, Data blocks for a dL1), the card's own set and counts, and Signers last, the
records tier's own. **An empty tab stands and says `none`** (it was dropped until then), so the card
and the pane show one snapshot the same way. Transactions lists the snapshot's transfers (from, to,
amount, fee, block) off the card's own block read (`components/useSnapshotBlocks.ts`).

⚠️ **An empty state must name a gesture available on ITS OWN surface.** The pane's read invitation said
"pin this snapshot", a gesture whose control lives in the HUD — which the raw layer has marked `inert`,
so the instruction was unfollowable from where it was read. It names the anchor-log row instead, which
is right there and commits the same selection.

Every lane renders the **same body grammar: note → shape table → collapsed `RAW JSON`.** The note is the
lane's one plain sentence, the card's tab says the same (`payloadKinds`' `STATE_LANE_LEAD` /
`dataLaneLead`, user 2026-11-19: "explain to me in more simple terms … clarify this in our app as well"):
DATA BLOCKS is the new data the snapshot received this round, STATE the metagraph's own record written
into the snapshot after processing it — and the state's PROOF, a fingerprint of the record the metagraph
keeps off chain, is the State lane's last row ("Proof of the off-chain record"; it was the foot's "State
hash" until then), the table is the
shape (`src/data/payloadKinds.ts` is the data lane's shape read — kinds and counts, never a guess at
meaning), and the raw tree is the last tier, collapsed, its open state living on the PANE so switching
lanes doesn't smuggle a disclosure across. **SIGNERS gets no disclosure**: a signer list is already the
raw thing.

⚠️ **The shape table must never size to its content** (found live 2026-08-09, as a `<table>` without
`table-fixed`): one long field list widened the table past the pane, pushed the count column out of view
and defeated the cell's own `truncate`. Since 2026-11-30 it is the card table (`CARD_TABLE`, a framed div
column): its rows are flex lines whose name is `min-w-0 truncate` and whose figure is `flex-none`, so a
long name truncates and the count keeps the right edge.

**An old pin goes BACK IN TIME** (user, 2026-11-03; `docs/superpowers/specs/2026-11-03-snapshots-past-window-design.md`).
The live buffer holds the newest 50 global snapshots (`POLL.maxSnapshots`), so a pin older than that (a notable row's
longest gap) used to leave the chamber and the explorer on the live feed. Every Snapshots surface
now reads ONE ledger source — `pastWindow.ts`'s held window around the pin (39 before, the pin, up
to 10 after — the live buffer's own 50 — from `/api/ledger/window`), else the live buffer — through `ledgerSource()` (the
Engine) and `useLedgerSource` (the explorer, the global card's ‹ ›). `pastWanted` is the one rule
for when; `components/PastWindowBridge.tsx` is the one writer, and the store carries only the
status. A switch starts the chamber on a fresh history and the pin's rewind lands it; while past
the live edge stands down. The vitals band and the raw log stay live: the band is the live
instrument, and the raw log pages any depth itself.

**The Blocks register reads a THIRD ledger source: the block window** (2026-11-06,
`blockWindow.ts`; the chamber side is in `src/engine/scene/CLAUDE.md`). WHICH source a register reads
is ONE keyed row, `viewPolicy.REGISTER_SOURCE` (asked as `readsBlockWindow(register)` by the data
layer, the pick table, the feed set and every component — never a `register === "blocks"` compare;
it sits in the domain because the domain asks it too, rule 1), and `useLedgerSource` calls
`ledgerSource()` rather than re-deriving it. `ledgerSource(live,
register)` answers it ALONE in that register — the live buffer's ticks are the wrong set, so with no
window yet the chamber draws nothing — and the past window or the live buffer in the Snapshots
register (`pastWanted` stands down in Blocks). The window is the newest 50 global snapshots at or
below the pin that HOLD a block (a DAG block, or an anchored metagraph snapshot carrying token
blocks), from `/api/blocks/trail`, folded pure by `foldBlockWindow` into the live buffer's own
shapes, so the slot model is unchanged. `blockWanted` is the one rule for when (entering the
view — the Snapshots register reads and holds the LIVE window too, for the register switch's Blocks
span (D3), and only the Blocks register re-centres it on a pin outside the held range); `components/BlockWindowBridge.tsx` is the one writer, and the store carries only
`blockWindowStatus` (`loading | failed | ready | beyond | unread`) — the REQUEST's state. The held
window carries its OWN provenance, `BlockWindow.around` (null: the live edge) and `.chain`, stamped by
the bridge on every answer (review M1/M2): the follow, the Engine's front run, the band and the tip
append ask the WINDOW, never the request in flight, which says "live" through a resume while the
pinned window is still the one held; and a read that spends its retries keeps the window only when it
is the live window of the network asked (`failedReadKeeps`) — a filter's failed refetch clears the
other network's window (and the live block with it) rather than drawing its numbers under this
filter. While the LIVE window is held (`liveWindowRuns`: following, or a pin the held live
window covers or lies NEWER than — the band is the live instrument, and a block or tick clicked inside
the live window never freezes it) it refreshes on `blockRefreshMs` — every 30 s in Transaction blocks,
every 5 minutes in the other registers, whose switch half needs only
the window's reach (review M3) — and takes a tick the feed announces at once. **A pin newer than the
held live window's newest block tick KEEPS the live window** (`blockWanted`, review I1): it lies in
the live edge's silence, the front run, not in the past, so a seconds-old pin carried into
Transaction blocks never reads as "a past time". A pin older than it is a past window, which holds
still; **a live refresh never drops a newer tick it
already holds** (`mergeLiveAnswer` — the edge cache and the explorer's lagging index can answer an
older trail), while a pinned answer replaces. A pin deeper than the trail can walk is **beyond
reach**: an answer, stated, never retried (`beyond: true`). **Under a network filter the window is
THAT network's** (2026-11-07, user: "when I filter on a metagraph it should get the blocks to
populate the furniture"): `blockChainOf(filter)` asks the trail for the filter's network
(`trailPath`'s `&chain=`), so the window is its newest 50 block ticks however far back they lie. **A
metagraph's window holds its own blocks ONLY** (design round D8, user: "If we filter on a metagraph,
does it make sense to show the DAG blocks? They are unrelated right"): the trail may carry the DAG
blocks its ticks also accepted, and `foldBlockWindow` drops them (and a tick left with nothing), so
the chamber, the explorer, RAW and the band — all of which read the window — state no DAG block
there; the DAG's window is the braid alone, and All keeps both. A filter change refetches (`blockWanted` holds
only a window read for the same network) and the answer replaces the window (`mergeLiveAnswer` never
merges two networks'); the live feed's announced tick joins only a window holding the DAG's ticks
(`tipJoins`). Under All it is every network's, as before. The unlisted filter reads nothing
(`blockWanted`'s `unread`, status `unread`): the explorer, the band and RAW state the floor, never
"no blocks". A token chain cut by its walk's page cap is named in the window's `partial`, and the
band's readings count the window's own network's blocks, a cut window read like a full one — CUT only
by the chain that drives it (`blockStats.blockScopeOf`: any chain under All, the filter's own under a
filter). **Live in DATA BLOCKS follows the newest tick that carried data** (2026-11-08, user: "similar to a
metagraph filter … keep the global snapshot that actually has a data block as the live element; fast
forward when there is a new snapshot with a data block"): `follow.ts`'s `followNewestData` seats the
newest buffered global whose exact read holds a data-carrying snapshot in the filter's scope, and that
tick's newest such snapshot (so the rung below is always open — the Metagraph ghost's step had nothing
to open under a dataless live tick), through the non-bumping advances; a landing exact read is a beat
there (`FollowController`), since a tick is known to carry data only once read. With no read tick
carrying data the plain follow stands. **Live in the Blocks register follows the newest block** (D3): `follow.ts`'s `followLatest` seats
`blockWindow.newestBlock` — the window's newest block of the network it was read for — and its
accepting global through the non-bumping `advanceBlock` / `advanceSnap`, never from a window read for
another network or around a pin (pinned by `src/store/followFlow.test.ts`). Pinned by `blockWindow.test.ts` and `blockStats.test.ts`.

**The exact row carries the state's SHAPE and the dL1 signers too** (`stateKeys`, `dataBlockSigners`;
2026-11-07, user: "'decompress this snapshot', is it still needed?" — no: the decoder had both, so
the metagraph snapshot card states its State tab, Data tab and dL1 signer count off the row and its
"Decompress this snapshot" door went; `snapshot-exact-v9`). The deep channel read is the RAW pane's
payload alone, read on arrival there. **And ONE SUMMARY PER DATA BLOCK** (`ChannelSnapRow.dataBlockRows`,
`DataBlockSummary`: updates by kind — `payloadKinds`' mechanical names, "records" for a flat record —
dL1 signers, bytes, and a sha256 DIGEST the decoder takes over the block's bytes, never called a hash
since the chain publishes none; `snapshot-exact-v10`): the Data block card reads it, so no surface
reads deep for a data block. **A data block the decoder cannot read is UNREAD** (`unread: true`,
review M3, 2026-11-09; `snapshot-exact-v11`): its snapshot's `dataTxCount` is absent (unknown), so
every sum of data updates and the register switch's data-block count read that tick as unread, never
a 0. **Each data block also carries who submitted it** (`DataBlockSummary.submitters`,
`snapshot-exact-v12`; v13 added the mint, decoded from rewards; v14 the staking events and the epoch; v15 the validators rewarded by address (`mint.validatorRewards`); v16 leaves an unstake's reward payout out of the mint; v17 classes the validators by the previous snapshot's signers and lists the payouts and the unlocks; see "Who submits the data" below).

**A block's parents come only from a FULL READ** of the snapshot that accepted it
(`blockReads.ts`, `components/BlockReadsBridge.tsx`): one read per block-bearing snapshot in the
window, newest first, `WINDOW_READ_POOL` (8) in flight with no gap (user, 2026-11-07: "do the exact
reads need to be sequential?" — the paced one-per-450 ms queue took ~23 s over a 52-tick window) —
the DAG's through the chamber's own exact read (`ensureMany`, mirrored into `store.blockReads`), a
token chain's through the metagraph blocks route — pruned with the window. The exact-read queue asks EVERY window tick (`wantedExactReads`), a token-only tick too, so
every bar on the trail is measured — and the bounded exact cache never evicts a HELD window's ordinal
(`blockReads.exactEvictions` over `pastWindow.heldOrdinals`, review I3 2026-11-09: it dropped the lowest
ordinals, which a window's ticks always are, so its bars decayed to a block-only floor within half an
hour, and nothing re-asked). A read carries each transfer (`BlockRead.transfers`: from, to,
amount, fee) beside the totals; MOVED sums the read's own `amount` (the decoder's transfer sum), so a
read cached before `transfers` was carried still counts (review M4). A failed read is a MISS (`blockReadMiss`, rule 10: blocks with no links, never invented
ones); a DAG miss is displayed but never excluded, so a DAG ordinal is always re-asked of
`ensurePage`, which bounds its own retries. A read is the blocks alone — a snapshot's `tips` are
not read anywhere (design round D5, 2026-11-07: open tips left every surface), so retention keeps
exactly the window's reads and nothing beside them. The band's MOVED sums only landed reads and
states how many it read. The DAG's HEIGHT has
ONE source on every surface — the global snapshot's own `height`/`subHeight`; a Block card states
the block's own height, a different subject. Pinned by `blockReads.test.ts` and `blockStats.test.ts`.

## Anchoring, fees & the metagraph data layer

⚠️ **THE TIMESTAMP JOIN HAS EXCEPTIONS — measure a quantity from its OWN records, never as the
difference of two record kinds** (found 2026-10-08). The explorer normally stamps a metagraph
snapshot with its anchoring global's own timestamp, and the join (`/api/global/at`, the raw log's
ANCHORED INTO) relies on that. It is not always true: global 6976288 (2026-09-29 19:59:50.964Z)
carried 38 listed snapshots the explorer stamped 20:00:30.735Z — a stamp no global carries. Any
per-bucket arithmetic across the two kinds then splits one event over two buckets: History's
unlisted count was "anchors − listed snapshots" and showed 38 phantom unlisted snapshots. That
count is now measured from the unlisted chains themselves (`withUnlisted`), and the same rule
holds for anything new: a figure about snapshots comes from snapshot records.

**Vocabulary rule:** in user-facing copy the Snapshots stack **anchors state** — "settlement" is
reserved for the DAG a snapshot actually pays. One word for both reads as if Snapshots were where
*money* settles, which is what the separate Transactions view is for. So: "Anchoring layers", "the base
ledger", "N KB anchored". Internal identifiers keep their existing names; the rule is about words the
user reads.

Verified live against mainnet:

- **Each metagraph snapshots independently and faster than Global L0.** The explorer stamps each
  metagraph snapshot with the timestamp of the global it anchored into, so the anchor join is
  `metagraph.timestamp === global.timestamp` — exact, 0 orphans observed.
- **Fees are the core economic model.** Every metagraph snapshot pays a fee in DAG, confirmed because
  data metagraphs with no token of their own still pay. ⚠️ **Treat the fee as an opaque reported value
  — do NOT derive size, or anything else, from it.** It correlates with size, but Constellation
  computes it with a non-trivial calculator and size is measured separately.
- **Count is exact, fee is a floor.** `metagraphSnapshotCount` is authoritative. The derived fee covers
  only the publicly listed metagraphs, so the summed fee is a lower bound, shown with `~` and a `FLOOR`
  tag that flips to `COMPLETE` when the tracked count reaches the total. "Listed" ≠ protocol
  registration — anchoring still requires being a recognised L0 state channel; these are just absent
  from the public catalog.
- **The genuinely-unlisted count is tiny (~0–4 per tick), so a high "unlisted" reading is a bug, not
  reality.** `metagraphSnapshotCount` counts *snapshots*, not metagraphs, and **one fast metagraph can
  batch dozens into a single tick** (verified: DOR 83 in one, DED 41 — both listed). The ground truth
  for *who* anchored is the raw L0 snapshot's `stateChannelSnapshots`, not the explorer, which only
  gives the count.

**An animation bridging an async gap is sized by the MEASURED latency, never a pleasing
constant** (2026-08-16). The tick-handoff grace was first given a 0.8s fade — shorter than the
~1.5-2s exact-read gap it exists to bridge — so it died into the same dead air it was built to
cover; the user's original glitch, wearing a new face. The grace now decays over 2.5s (≈ the
latency) and crossfades on arrival; the forming byte-bar block covers the same window from the
other side. When a beat covers a wait, measure the wait first.

### The tick lifecycle — why a breakdown *settles*

Read this before touching the ledger view. A metagraph snapshot is stamped with its anchoring global
timestamp **only as it anchors**, over the few seconds after the global tick appears. So a tick has a
lifecycle, and the polled breakdown lags it:

1. Global tick `T` appears. Its **total is correct and final immediately** — a field of the finalized
   snapshot.
2. Over the next seconds metagraphs keep getting stamped `T`, and the per-metagraph poll needs a cycle
   to fold them in. During this window a naive `unlisted = total − count` reads **transiently high**.
   That's the settling period, not real unlisted metagraphs.
3. Once no new snapshot has landed in `T` for the settle window, the remaining gap is the real floor.

**The snapshot card sidesteps all this with an exact read**, which is the primary source: the raw L0
snapshot's `stateChannelSnapshots` carry every anchored snapshot with its own fee and content, so the
exact fee, size, breakdown and record count are final the instant the snapshot exists. **The live card
never falls back to the polled floor** — while the exact read is in flight it shows a brief held
"reading…"; a FAILED read records `store.exactMiss` and the card terminates on an honest word (never
a hang — the acquiring give-up rule above).

Two mechanisms back the polled fallback, which is used for old ticks, the strip and activity rates
because exact reads are too heavy across many ticks:

- **Self-healing catch-up**: each chain's newest snapshots, listed and unlisted, arrive in the
  shared `/api/live` answer, which also carries the unlisted chain ids and leaves out the chains the
  server found quiet. When a chain's shared tail starts past the newest ordinal this tab holds
  (`chainNeedsCatchUp`, tested), the tab reads `/api/live/meta/[id]` and grows its limit until the
  batch reaches back to that ordinal; the shared tail is then taken only if that batch also reaches
  up to it (`chainToRecord` — the two caches age independently), else it waits a poll — provably
  no gap regardless of burst size. A fixed tail silently drops DOR-sized bursts and mislabels them
  "unlisted".
- **Polled floor**: what was identified; the gap is a lower bound, shown only on old ticks.

`api.ts` keeps rolling per-metagraph snapshot buffers plus an anchor index keyed by global timestamp,
carrying fee, count, the id set, **per-id counts** and a `touched` stamp for the settling gate. Per-id
counts exist because a single metagraph can anchor several snapshots into one tick — presence alone
isn't enough.

The snapshot card renders the breakdown as colour-coded pills with the authoritative total in parens,
from the exact read when available. It deliberately shows **no block count**, since blocks aren't the
activity signal here. (A snapshot's `content` is the serialized snapshot as a *byte array*, not a list
of records — don't surface its length as an update count.)

**The Data blocks register reads the data updates off the same exact reads** (D6, 2026-11-07). Its
source is the Metagraph snapshots register's own (`ledgerSource(live, "data")` answers as for
`snapshots`: the live buffer or a past window, never the block window), and its numbers are the rows'
`dataTxCount` — the count of data transactions in a snapshot's data blocks, which IS an update count
(unlike `content`'s length above). The explorer's lead measure (`ledgerMeasure.tickDataUpdates`, the
`DATA_*` measure lists — Data updates · Fees · Metagraphs · Size, Data updates in Anchors' place — the
store's own `dataMeasure` pick; each register's lists, pick and fade are ONE keyed row,
`ledgerMeasure.REGISTER_MEASURES`, which the explorer reads instead of choosing per register) and the band's
two cards (`dataStats.ts`, 2026-11-20: METAGRAPHS WRITING DATA — each metagraph's data blocks with
the age of its last one beside the count, `dataBlocksByNetwork` / `lastDataByNetwork`; DATA UPDATES
over the ticks read, a floor said "at least") are pure arithmetic over them; a tick whose read has not landed is
a gap, never a zero (rule 10). **Every sum of the counts asks ONE rule, `ledgerMeasure.dataUpdatesOf`**
(the exact route's per-network figure, the tick row, the band's three): a row the decoder could not
read makes its sum UNKNOWN, so a tick holding one reads as unread on every surface — never as 0. The explorer index lists no data blocks (DED's records carry
`blocks: []`), and a data chain anchors data in nearly every snapshot, so the snapshot trail IS the
data trail — no window of its own is read. **But its whole window IS read on arrival** (user, 2026-11-20: "why it says 'at least'?"): the backfill covered only the newest `BACKFILL_N`, so for ~20 minutes the older tiles drew no data mark and every count was a floor. While the register is on screen, `RawSnapshotBridge` reads every unread snapshot of its window (`dataStats.unreadOrdinals`, `ensureMany`, the Transaction blocks window's own pool) — measured, 49 of 50 in 3 s, most served from the route's day cache the hourly Data blocks note warms.

**A data metagraph's real payload rides in its blocks' `dataTransactions`, not necessarily in
`onChainState`** — verified live. DED anchors fingerprint batch commitments (a batch id and a Merkle
root) per snapshot while its on-chain state stays empty; the individual fingerprints live in DED's
backend and the chain holds the tamper-proof roots. So the decoder surfaces decoded transaction values
and the card shows "Data updates: N". This is structural, not per-network: probed across all anchoring
channels over 12 live ticks, zero undecodable entries and three distinct payload shapes all rendering
honestly through the same generic extraction.

## The supply

The Supply view's reads, each a pure module with its colocated test (the server halves are in
`app/api/CLAUDE.md`). Amounts are $DAG throughout.

- **The stocks** (`supplyStocks.ts`): ledger, total, circulated and delegated supply, one reading dated
  `at` (its ledger part `ledgerAt`), and the one cut into Liquid, Staked and Locked. **`tankReadings` is the ONE source of every
  tank's amount, share and bound** — the scene's levels, the readouts, the explorer rows and the cards all
  read it, so none can state a figure another does not. **A reading is two passes of different ages**
  (2026-12-03): the ledger part (`ledger`, `delegated`, `excess`, dated `ledgerAt`) is read every
  10 minutes off a rate-limited path by the sampler and stored, total and circulated (dated `at`) every window; `excess` is HELD from
  the ledger's own pass (ledger − that pass's total, never `ledgerOld − totalNew`), shares divide by the
  held ledger, and Σ planes may exceed it by the mint since `ledgerAt` — expected, never a mismatch.
  **The excess is NOT Locked** (read in Tessellation v3.6.2, 2026-12-09): `rewards-info`'s ledger counts
  every balance, the locked set's included, and the pending withdrawals' rewards and the allow-spend escrow,
  where `/dag/total-supply` leaves the locked set out and counts no pending reward. So **Locked is the
  locked set's own balances** — the holder pass's exact reads (`HolderPartition.locked`, `lockedHoldings`)
  — and the rest of the excess (the unbonding queue's rewards, beside their principal, and ~5.6K of escrow
  and the locked set's token locks) is **Staked**, Community's remainder taking it (`stockPlanes`). Until
  the locked set is read Locked is unread and Staked a floor; the Supply card, the vitals' cut and the
  note state no cut until then. 2026-12-09: Locked 81.25M (2.0%), the excess 83.15M. **The locked set's
  balances beyond the excess are a DISAGREEMENT, stated** (`StockPlanes.lockedOver`, review 2026-12-09):
  Staked takes none of the excess, the three parts would overrun the ledger, so `tankReadings` marks Locked
  and the staked remainder `disagree` and the Supply card and the band's Supply cell draw no cut — every
  surface in the one wording, `DISAGREE_WORDS` ("readings disagree"). A floor plane is never disagreed
  with: `partitionHolders` states no `stakedMismatch` against one (a floor cannot be exceeded).
  `newerStocks` takes each part only when newer, so a held or older answer moves no level; the band's
  Supply cell is dated by `ledgerAt`, the time of the figure it shows. **What Staked is made of**
  (checked at global 7,528,998, 2026-12-09, zero residue): the delegated principal 87.65%, the accrued
  UNPAID REWARDS 10.26%, the unbonding queue's principal and rewards 1.79%, the plain $DAG token locks
  0.30%, the locked set's own locks. The name stays and the Supply card states the rewards' share (user,
  2026-12-10): `StakedRewards` is DAGScan's `/stats/staking` reading — `accruedRewards` (every stake's
  unpaid reward, the queue's included) and `totalLocked` (the rest of Staked) at one `asOfOrdinal` —
  carried as `SupplyReading.staking`, taken only at a later global, and `rewardsWords` states the amount
  and the share accrued ÷ (locked + accrued) from that one record, never over our plane of another age.
- **Who holds it** (`holderGroups.ts`, `partitionHolders`): one wallet, ONE group, the first source that
  names it — the protocol's locked set (no group, Locked stands outside) → the protocol's own team list
  (`TEAM_WALLETS`, with `PROTOCOL_WALLET` and `STARDUST_WALLET` named) → a listed metagraph's owner or
  staking wallet → its one DAGScan label (Exchanges; Team Foundation and Bridge, both Team's containers — the bridge by the user's statement, 2026-12-05; "Data Pool Distribution" and "Softnode Reward Distribution", the reward pools' payout wallets, the Treasury container — user, 2026-12-09) → Community, the REMAINDER,
  so every $DAG is counted once. A wallet whose read failed is left out and counted `unread`, so its tank
  is a floor; a tank none of whose wallets was read is not read; with the labels unavailable no label is
  trusted and those tanks fold into Community and leave the stage. **Community's ADDRESSES**
  (`communityAddresses`, user 2026-12-07): DAGScan's holder count (frozen wallets left out) less every
  group wallet that holds $DAG (a labelled one always — DAGScan's search returned it as a holder) and
  the locked wallets holding $DAG, by balance, past DAGScan's frozen ones; an unread, unlabelled
  group wallet makes it "at most". 30,165 on 2026-12-07.
- **The live window** (`supplyWindow.ts`): `foldWindow` over the buffered globals and their exact reads
  gives minted (total and by class), burned (snapshot fees and transfer fees) and net; **`useSupplyWindow`
  (`components/`) is the one derivation** every window reader takes — the fees by line (`feeLines`)
  included, which a held fee line's facts read. **The window is WHOLE EPOCHS** (user, 2026-12-07: "ensure that the comparison
  is valid and take into account they operate at different cadences"): the mint lands once an epoch, on
  the first global of the next (measured: every sixth global, 166 $DAG), the fees in nearly every global,
  so a window cut anywhere held 8 or 9 mints against the same fees. `epochSpan` cuts it at the mints —
  open on the oldest mint-carrying read (its amounts left out: they arrived before the span), closed on
  the newest — and `foldSpan` / `spanRates` give the totals, the "since" and the rates over that one span,
  so every surface compares the mint and the fees over the same globals. No span before a second mint. SUMS over reads that did not all land are floors (`complete`); a quantity DERIVED from
  two sums is bare with `windowNote`'s "N of M snapshots read". `windowAmount` is the card wording's one
  rule for an absent, zero or floor amount.
- **Events** (`supplyEvents.ts`): what a global's exact read releases on the plant's pipes — the mint on
  the header and its drops, each network's snapshot fees on its fee line (`feesByLine`, unlisted summed on
  one line), the transfers' fees, each crossing on the bus (`transferSource`), the staking events
  (locks, collateral, delegations, withdrawals, and up the payout valve each UNLOCK — the snapshot's
  `TokenUnlock` — and each unstake's reward payment, `exact.payouts`), the burn on the burn header. Fees are paid by the
  network's owner wallet and credited to NO address (read in Tessellation v3.6.2, 2026-12-03:
  `GlobalSnapshotStateChannelEventsProcessor.process` subtracts `head.fee` from the Owner message's
  address and nothing adds it anywhere; `BlockAcceptanceLogic.processBalances` debits a transfer's
  amount and fee from the source and credits only the amount). Total supply is a sum over balances,
  token locks and stake rewards (`AddressService.calculateTotalSupply`), so a fee lowers it by the
  fee. There is no burn wallet and no burn operation: "burned" here means exactly that debit.
- **Transfers** (`supplyTransfers.ts`, `classifyTransfers`): a transfer between two groups CROSSES (a bus
  event); inside one group it is "moved within" and draws nothing; into a locked wallet it is `toLocked`;
  with no placement nothing is classified, never a Community guess.
- **Staking** (`supplyStaking.ts`; `unbonding.ts`): the live window's epochs and their measured length,
  which time Issued's epoch clock (the window's per-group staking lines left the Holders card with
  their fold, user 2026-12-07: "Remove 'live window' and related staking activity", and the queue's
  next payouts the same day: "users can go to dagscan.io … my focus is on 3d viz"). A withdrawal's amount is never in the snapshot — it is the
  unbonding queue's, matched by `withdrawalAmount` on its SOURCE AND THE CARRYING GLOBAL'S EPOCH: the
  protocol tags an accepted withdrawal with the current epoch and releases it `WITHDRAWAL_TIME_LIMIT`
  (27,914 on mainnet) later, which is DAGScan's `releaseEpoch` — so the entry is the source's with
  `endEpoch − 27,914 = epoch` (Tessellation v3.6.2, `unbonding.ts`'s header has the lines). The queue's
  `acceptedOrdinal` is NOT the withdrawal's global: the protocol fills it with the stake RECORD's
  `createdAt` (sample: global 7366761 carries the entry whose `acceptedOrdinal` is 7366759). No epoch, no
  entry, or several entries of one source in one epoch is "amount not known", never a pick. What was PAID is the
  snapshots' own record, never the queue's (user, 2026-12-05: "always go for exact and correct figures,
  never infer"): an unlock is stated as an unlock — the protocol emits one for an ended unstake and for a
  plain lock reaching its unlock epoch alike, and nothing joins it to a reward payment by guess.
- **The last 30 days** (`supplyMonth.ts`; read server-side by `app/api/supply/month.ts`, served as
  `/api/live/supply`'s `month`): the Issued and removed card, its callout and the vitals' Inflation read
  ONLY this (user, 2026-12-07: "if we know exact across 30 days, use that … skip the entire short-term
  numbers"). The epochs are exact (`to.epoch − from.epoch`, the last global before each hour edge);
  ISSUED is those epochs under the protocol's rule, `MINT_RATE / EPOCHS_PER_YEAR` of the ledger each,
  compounded back from the ledger read (`monthIssued`; the route serves that read no older than a day,
  `LEDGER_MAX_AGE_MS`) — FROM THE EPOCH THE LEDGER FIGURE STANDS AT (`SupplyStocks.ledgerEpoch`, user
  2026-12-10: the sampler stores the global `/dag/total-supply` answered at with the reading, the route
  resolves its epoch from the block explorer and attaches it; placing a 10-minute-old reading at the TIP
  epoch understated 30 days' issue by ~210 $DAG), else from `tipEpoch` while no epoch is served — the rule
  verified exact on a decoded epoch (166.40171 $DAG minted against 166.40166), since the store keeps no
  mint and no upstream serves a past supply; its split is `MINT_SPLIT`. The epoch count is exact and the
  amount is BY THE RULE: the ledger dips below the 2% curve (fees, a withdrawal's dropped rewards), so
  compounding back reads each earlier base a little low — measured 327 $DAG under the decoded mints over
  30 days (0.005%), inherent, accepted. REMOVED is History's stored fees over the same 720 hours, exact per
  snapshot (`monthRemoved`), a floor said with the hours read when `measured < hours`.
  `monthInflation` annualises the mint at the span's measured epoch pace less its fees per measured hour
  — the fees paid IN the measured hours (`measuredFees`) over their count, so a partly read hour adds to
  neither.
  The dagexplorer serves a 90-day fee total only, and L0 no past supply, so this is the one source.
- **A node's wallet** (`nodeAddress.ts`, SERVER-ONLY, it hashes with `node:crypto`): the address derived from
  a peer id by the protocol's key → address rule. The gate it passed: 32 of the mint fixture's 35 validator
  recipients are derived addresses of registry nodes (in the review report, not a repo test). The route
  ships the result (`wallets`); the client matches recipients through `manifoldRows.ts`.
- **The exact read's cache key** is `snapshot-exact-v17` (`app/api/snapshot/cachedExact.ts` carries the
  literal and the history): v13 added the mint, v14 the staking events and the global's epoch, v15 the
  validators rewarded by address, v16 an unstake's accrued rewards — paid through the same `rewards` list
  when its waiting period ends, minted when they accrued — left out of the mint, v17 the protocol's own rule: the validators an epoch's mint rewards are the signers of the
  PREVIOUS snapshot (one more read, for a snapshot that carries a mint), every other non-reserved entry is an
  unstake's reward payment (`payouts`), and the $DAG unlocks are listed (`staking.unlocks`) (`decodeRewards.ts`'s
  header has the protocol reading and the two stated limits). Each bump also moves `exactRow.test.ts`'s pin.

## Who submits the data

**One table, `src/data/submitters.ts`** (2026-11-27, pinned by `submitters.test.ts`): one row per network
whose updates name their submitter, read mechanically off the update (`submitterOf`, `tallySubmitters`).
Digital Evidence's updates are `MetagraphBatchMessage`s carrying an `orgId` — an ORGANISATION, unit
"batches"; Dor's carry a `publicId` — a DEVICE, unit "check-ins". Every other network has no row and
answers null: absent is absent, never a guess (rule 10). An update naming no submitter is not counted;
the block's other figures never depend on it.

**Dor is counted, not named.** A device id is lower-cased and cut to `DEVICE_ID_LEN` — a spelling that is part of the sketch's
fixed-forever format (ruling R25) — and only ever counted, never given
a name, a colour or a breakdown — a device is not a party anyone can name. **The count over time is an
ESTIMATE** (ruling R19, 2026-11-27): measured, one hour of Dor holds ~1,400 distinct devices, which as
per-device hash fields came to ~1M fields per month hash. **The estimate is our OWN HyperLogLog**
(ruling R22, 2026-11-28, `app/api/submitters/sketch.ts`): p = 12 (4,096 one-byte registers, ~1.6%
standard error), sha256 of each id, stored as a plain string `hll12:<base64>` per UTC hour and per
UTC day (`sub:mainnet:<DOR>:sketch:1h:YYYY-MM-DD-HH`, `…:sketch:1d:YYYY-MM-DD`, `keys.subSketchKeyOf`).
Why not Redis's own HLL: the public read route runs on the READ-ONLY token, and that token is refused
PFCOUNT (Redis classes it a write — it caches its count in the key); GET and MGET it may do. The
format is fixed forever once shipped. Beside each sketch, in the same transaction, the bucket's
COUNT FIELD — `estimate()` of that sketch — sits in the tier hash DED's fields live in (`subSlotOf`;
a Dor field is the bucket label alone, `DD-HH` / `MM-DD`, where DED's always holds a `|`), so a
bucket's line is a plain HGETALL. **The day is the union of its hours**: the sampler adds the same
ids to both, and the walk rebuilds the day as the merge of its 24 hour sketches — the devices' form
of 1d = Σ1h. **A range's figure is the estimate of the UNION** of its measured buckets' sketches
(a device seen in two hours is one device), fetched by MGET: on the daily tier each measured day's
sketch; on the hourly tier each UTC day's DAY sketch when all 24 of its hours lie in the range and
are measured, else that day's measured hours (`assemble.measuredSketchKeys`). An absent sketch is no
devices; one that will not decode makes the range's figure null (not measured, never a guess), while
the buckets' lines still read — and on the write side it fails Dor's sampler run rather than being
replaced by an empty one, which would drop its history silently. No device id leaves the store. Every surface says so: the window
carries `estimate: true`, and History's line and "about N devices checked in", the Metagraph card's
"Active devices" and the notes' device facts all read "about N". One data block's own "Checked in by
N devices" is exact (its ids are in hand), and so is the Data blocks note's count over the live window.
DED's organisations are named from DED's own public API (`/v1/fingerprints/latest`, read each sampler
run) and, for organisations that stopped before the sampler started, a one-off seed from dagscan's
evidence summary (`scripts/seed-ded-names.ts`, never over a name DED gave). An organisation without a
name is "Org xxxxxxxx" (its id's first eight characters), never a made-up one.

**Colour is a PALETTE, not a hue per organisation** (`src/palette/submitterHue.ts`,
`SubmittersWindow.palette`): the seven busiest organisations of all time, the same in every window,
take distinct hues kept clear of DED's and Dor's identity hues and of the chamber's core cyan; every
other organisation draws the neutral "Other". The chamber reads the palette from the store's
`submitterPalette` (a single-publisher channel, `components/publishChannelBoundary.test.ts`); every
surface hovers an organisation on `hoverSubmitter`.

**The honesty rules.** The sampler measures a SPAN (`sub:…:span`, `from`–`to`); a bucket is measured
only when it lies wholly inside the span at its tier and overlaps no HOLE (ruling R20: the hours a gap
left unread, `sub:…:holes`, until `walk-submitters --holes` fills them), and everything else is NULL —
"not measured", never a zero (`app/api/submitters/assemble.test.ts`). A gap never restarts the span: the
history before it stays measured. An organisation's day (1d) is exactly the sum of its hours (1h): the
sampler adds both tiers in one transaction (`bucket.test.ts`) and the walk recomputes each day it
touched from its stored hours (`runSubmitters.test.ts`, "1d = Σ1h"). A device day is its own HLL, the
union of its hours by construction, never a sum of per-bucket counts. The in-progress bucket is null, History's partial-edge rule. A network with no
submitters row says only what is true by construction — "<network>'s data names no submitter this app
reads, so there is no one to show" (`trendSubmitters.noSubmitterLine`, R21) — never what its chain carried
in a range, which nothing here measures.
Read through `/api/submitters` (`useSubmitters`), written by the sampler and `scripts/walk-submitters.ts`
(`app/api/CLAUDE.md`).

## The measured history — one data path

Everything the History view reads about the past — its chart planes, its rail cards and its
timeline — comes from `/api/trends` through four pure modules here. They exist because those
surfaces ask the same questions, and the honesty rules below are what the app ASSERTS about a
network — two copies would be two chances to assert different things about the same reading.

- **`trendWindow.ts` — WHAT IS ON SCREEN.** The window/range vocabulary (`ZOOMS`), the fetch PLAN a
  window implies (`planTrendFetch`: which stored tiers and tiles a span needs) and the assembled
  answer (`assembleTrendSlice`), plus the cuts themselves — `sliceWindow`, `cutRange`, `leadingTrim`,
  `monthlySum`, `stitchWindows`. Two readings live here too: `bucketAt`, which answers with the
  bucket CONTAINING an instant, and `cursorFraction`, which places that bucket on the chart's own
  numeric axis as a pure fraction. A brushed range of two days or more snaps outward to whole UTC
  days (`snapRange`, applied in the store's one range setter).
- **`trendSeries.ts` — WHAT A METRIC IS.** Which stored row a metric reads, whether it rescales,
  whether it is a counter or a gauge, the formatter and unit word, the busiest-first rank, and the
  instant readings the cursor card quotes (`valueAt` / `rankAt` / `orderAt` / `placeInstant`).
- **`trendScope.ts` — WHAT A COMMITTED FILTER DOES TO IT.** Four states, not two: every network, one
  network, and the two commits the trends store keeps no per-network record for — the base ledger
  (which anchors metagraph snapshots rather than producing them) and the unlisted channels, measured
  from their own chains and folded into one network on load (`trendSeries.withUnlisted`) — every
  measure but nodes, which they do not publish. What is missing is a FACT to state, never an empty list to draw, so the
  SENTENCES live here as well as the
  classification, split into a fact and a route because the route names a gesture available on
  whichever surface is saying it.
- **`trendTimeline.ts` — WHAT A POINTER MEANS ON THE BAND'S TRACK.** Click versus drag, what is under
  the finger, where a panned or resized span lands, how far an arrow key moves. Pure because none of
  it is exercisable from the component in a `node` test environment, and every one of those decisions
  is arithmetic over a width and a span of milliseconds.

Four honesty rules (rule 10) run through all of them, and each is a claim a chart would otherwise make
without evidence:

- **A null bucket is NOT MEASURED and survives as null** — never a zero, never an interpolation.
  Coverage is `g.ticks`, the store's one marker.
- **A derived value with an absent or zero denominator is null.** A chain that sealed nothing in a
  bucket has no spacing; "0 seconds between snapshots" is a fabricated claim.
- **A counter's partial EDGE buckets are trimmed, a gauge's are not** (`trimCounterEdges`). A partial
  sum drawn whole reads as a crash; a gauge's newest reading is simply its newest reading. The trim is
  against the PAYLOAD's own clock, never the client's — a CDN-cached payload is honestly assembled in
  the past, while a client clock is just wrong. ⚠️ It has to be ONE decision per surface set: the
  HUD's rails read the trimmed series through `components/useTrendRoster.ts` for exactly this reason,
  or a cursor parked on the newest bucket quotes a number no chart on screen agrees with.
- **The CONTAINING bucket, never the nearest** (`bucketAt`). A mark one bucket off is a chart naming
  the wrong day in the one place a reader could never catch it, so an instant outside a chart's span
  draws nothing at all.
