# src/engine/domain — working notes

Pure logic: the view transition choreography and the click/select decision table.

Split out of the root `CLAUDE.md` (2026-08-31) so it loads when you work here rather
than on every session. The root file holds what this is, the twelve rules, run & test,
the architecture map and the dev workflow; **its rules govern this file too**.

## The 3D↔3D view transition

Every switch among the four 3D views runs the same staged **gather choreography**
(`domain/viewTransition.ts`) rather than a cut or a live morph flight: the from-view's nodes fly up,
staggered, to per-network staging grids on a camera-anchored plane while its furniture fades; one
invisible boundary frame where the nodes are gathered, the destination layout snaps in and the camera
tween starts; then the to-view's furniture builds back in fast while its nodes disperse over a longer
window into the already-drawn view. ~3.3s in total (DUR_IN 3.0 → 2.4 on 2026-10-19, user: "a little bit" faster).

**The slow placement reads as staging rather than loading *because* the destination is complete
first.** `morph` and `ledgerT` are boundary-applied layout parameters, not eased flight blends.
Retargeting mid-flight keeps flight weights continuous. Picking is suppressed throughout (raycasting
mid-flight misleads), and HUD-commit camera reframes are held during the out phase — the state commit
stands and the boundary re-derives the pose from committed state, so nothing is lost. Flat views just
cross-fade the canvas.

**The staging block is WIDTH-FIRST, and the chip size is the same in every presentation**
(`domain/gatherLayout.ts`, 2026-08-13). The pack's **depth** is solved against the band measured in
real chip pitches (`gatherRows`) and the columns fall out of it, so a wider band answers with a
longer, shallower block rather than a bigger one; the leftover goes to the **gutters between blocks**
(`gatherSpread`), never to the pitch inside them. ⚠️ The trap this replaced: `cols = ceil(√count)` is
width-agnostic, so the DAG's 162 nodes hung ten rows down while scene mode's band had hundreds of
unused pixels either side. **Tune the band, not the chip.**

**Slack can never become size, and the search stops at the band's own HEIGHT.** Two structural rules
hold the above in place, because it had been fixed once and come back (user, 2026-08-13 — *"find a
structural fix that does not reappear"*). The pitch is a fixed world constant and **the fit may only
ever shrink below it**: the growth cap that used to let it scale UP meant the two presentations agreed
only while the cap bound in both, so any viewport that moved one off the cap re-opened the bug, and
the cap itself had twice been tuned to whatever made *one* band fill — a free fit in disguise. And the
depth search is capped by `floor(availH / pitch)` rather than by `ceil(√deepest)`: the near-square is
width-agnostic, so it stopped the search at a shape the band had nothing to do with and handed the
rest to shrinking while vertical room went unused. Measured at 1600×897: the same 161 DAG chips stage
23×7 with the rails in and 54×3 with them away, at one pitch (~19.5px) in both.


re-commits the node's country and provider, hyper its composition group — exactly the rungs a click on
that node in the destination view would have committed. So every card up to the selection is on the
rail in every view, and a deselect steps back down the local ladder instead of jumping to the network.

**ONE VIEW PARKS THE FLEET INSTEAD OF PLACING IT** (2026-09-18). History is made of DOM chart planes,
so it has nowhere honest to put the shared node population — `viewPolicy.fleet` reads `parked` there,
and the fleet leaves on the doc overlay's own `DOC_ROLL` clock (`NodeFabric.tickFleetFade`) rather
than being given poses. **The choreography itself is unchanged**: the gather still runs, the boundary
still applies the destination layout and flies the camera, the furniture still builds. Only the
fleet's OPACITY answers the row.

`fleetFaded(leaving, entering, docFaded)` is the ONE place the two requests for that fade compose,
and that is why it is a function rather than two Engine conditionals: the doc overlay's bare stage and
a parked view ask for the same thing, and either stomping the other strands the fleet (About opened
over History and closed again used to hand the fleet back in a view with no poses for it).

⚠️ **The two directions are not symmetric, and `leaving` is what carries both.** `leaving` is the view
being left WHILE IT STILL OWNS the gathered fleet, and null once the boundary has handed the fleet to
the destination. ENTERING a parked view fades from the click, so the fade completes inside the shorter
OUT phase and the group hides over nothing; LEAVING one holds the fade until the boundary, where the
fleet is revealed AT THE GRIDS for the entry flight instead of popping back in at the stale poses it
was hidden at.

⚠️ **A switch that reaches NO BOUNDARY has to release the hold itself** — `fleetHolder` reads the
phase right after a switch and answers who still holds it. One such path exists and it is not
theoretical: a reverse-to-origin retarget flips straight from OUT to IN with no boundary tick, so
Hypergraph → History → Hypergraph mid-gather left the fleet invisible in the view it returned to
until some later switch healed it. `"staged"` deliberately KEEPS the hold: a flat/"soon" view fires no
boundary by design, and the fleet stays parked at the grids exactly as the view that left it there
asked.

## Selection semantics

`domain/pickActions.ts` is the click/select decision table: what picking a subject means per view ×
pick kind, as pure data-in/actions-out logic. Two kinds of executor consume it — the Engine's scene
raycast clicks and the React components via named builders — so the scene and the panels can't drift
in semantics. Every caller applies actions through the one executor `src/store/applyClickActions.ts`. Every
caller also hands the builders the same two inputs from one home here: `globalPick(g)`, a global
snapshot as a pick, and `tickContextOf(state)`, the `current` a tick builder reads (the pin — none
while following — the metagraph snapshot, the network inside the tick, the block, the follow), so a
new finer slot is one line there rather than a sweep of hand-built contexts.

**`src/engine/domain/pickActions.test.ts` is the specification.** It pins every ordering contract, the
full-ancestry rule, the deselect stepping, the release rules, and the scene-click-equals-row-select
equivalence; its test names read as the spec. Companions: `src/store/applyClickActions.test.ts` (action
kind → exactly one store effect) and `src/store/followFlow.test.ts` (the follow decision table through
the real builders, executor and store).

The design rules behind the table, which the tests pin but don't explain:

- **Full ancestry.** A node select commits every coarser rung, so deselects step back down predictably.
  The ledger contributes no ancestry. **Except the network, in Geography** (user, 2026-09-26): a geo
  node is a place first, and committing its network from a click emptied the globe and the country
  list down to one network mid-browse. There the ancestry is country → cohort → node and the filter
  stays the top bar's own gesture; hyper's node stands the view on its network, a browse, and it is
  the ONLY view whose node does (`viewPolicy.nodeCommitsNetwork`, pinned by its test — the ledger's
  node stopped on 2026-09-29). **ONE RULE: ONLY THE TOP BAR SETS THE FILTER** (user, 2026-11-02:
  "yes make it one rule everywhere"): Hypergraph's rows, hubs, nodes, groups and notable rows browse
  (`railNet`), which clears on leaving the view, and the top bar is also the only way OUT of a filter
  ("top bar only way out"): a card standing on it has no ×, Hypergraph's explorer has no home step,
  and `components/filterHoldsWiring.test.ts` scans for any other writer. **A FILTER HOLDS THE VIEW**
  (user, 2026-11-02): a browse is a look around from All, so
  with a filter on, the Metagraph card has no swipe, no list offers another network, and that
  network's hubs and nodes stay on screen, dimmed, answering neither click nor hover
  (`viewNetwork.heldOut`, asked by `pickActive`, and once more at the `railNet` write). The stand
  under the globe re-partitions over the network in view instead of dimming the rest. Snapshots holds
  by the TICK instead: a global snapshot the filter's
  network is not in answers nothing, in the explorer, the scene and the pager, unless it is the one on
  screen (`ledgerStory.tickLocked`; the Blocks register's block rows ask the same through
  `ledgerStory.blockRowLocked`), while a tick that holds it opens whole, its pager stepping that
  tick's own networks. ⚠️ Only a landed exact read can lock a tick: a polled zero is also what a tick
  looks like once the buffer has rolled past it, and no read means unknown, never none. **The
  ledger's SNAPSHOT rows never set it either** (design session 2026-09-26, decision 13):
  `metaSnapSelectActions` no longer re-commits the app-wide filter when you browse a tick's anchors
  and pick one.
- **The ledger has a network rung of its own: the network INSIDE a tick** (user, 2026-10-02 — "the
  parent rung is incomplete… it should not actually set the metagraph as the global application
  filter"). Between a global tick and a metagraph snapshot sits the Metagraph rung, and it used to
  have no state but the filter — so decision 13 left it EMPTY under a committed snapshot, and the
  pager's ∨ from the tick still "committed the filter as the step" (2026-09-15), re-scoping the
  whole app from a card and dropping the pin on the way (a filter commit in the ledger re-enters
  live). It is `store.tickNet` now — `{ metaId, globalOrdinal }`, carrying its tick so it can never
  outlive it — and **`domain/tickNet.ledgerNetwork` is the ONE resolver every ledger surface
  reads**: the rail's Metagraph rung and card, the chamber's coloured dim, the
  pager, the explorer row's committed state. The tick-local commit wins inside its tick; elsewhere
  the filter. Full ancestry there is tick → network → snapshot (`metaSnapSelectActions`,
  `bandSelectActions`, `tickNetSelectActions`), every one of which PINS the tick. Only the top
  bar's picker sets the filter; a ledger NODE never does
  (`viewPolicy.nodeCommitsNetwork` is hyper's alone). A filter switch clears it (same rung, one commit
  finer), and so does leaving the view.
- **No selection in Snapshots writes the filter — not even to release it** (user, 2026-10-02:
  "consistent, and a filter should not be changed from the explorer, so no reset also"). The old
  "a filter is a story" rule (2026-08-07) reset the filter to "all" when a pinned tick held nothing
  of the filtered network; it is retired, because rows reset the top bar while tiles and bands kept
  it. A tick the lens has nothing in is SHOWN as that: the chamber dims, the explorer row is faint,
  and the rail's Metagraph card stands down with a hint saying so (`tickNet.ledgerCardNetwork`) —
  the global card's ∨ then steps into the tick's own first snapshot, whichever network's. The global snapshot card's ×
  is no exception (same day): it releases the pin and what hangs under the tick, never the filter.
  Membership still lives in `src/data/ledgerStory.ts`.
- **A committed ancestry rung borrows its members' glow only while it is the FINEST committed rung**
  (user, 2026-08-11). Every other rung has a 3D counterpart you could have clicked — the hub, the
  border, the chip; the **group** rungs (geo's provider cohort, hyper's composition group) have none,
  so lighting their members is the only way they appear in the scene at all. Honest while the group IS
  the subject, a lie once the click lands on a node. `dimModel.ancestryGlow` is the rule and its test
  the spec; hover is untouched. One call site: `Globe._frameCtx`'s glow channel. **The ledger's
  SIGNER set reads the same gate** (user, 2026-08-18): it was exempt on the argument that it is not
  ancestry but a relation from a different subject — true, and beside the point, because a metagraph
  that seals with its whole 3-machine cluster left a committed node reading as one bright chip among
  three. The rule's own reasoning governs it. Since the chamber lost its node rung (2026-11-08) a
  COMMITTED node never reaches the scene there (the carried-node bullet below), so in Snapshots the signers yield only
  to a hovered chip, a preview.
- **A tick drops the metagraph snapshot it can't contain** (user, 2026-08-10). Stronger than the story
  rule one rung up: that one is about set membership, this is a one-to-one join
  (`metagraph.timestamp === global.timestamp`), so committing a DIFFERENT tick provably means the held
  snapshot didn't anchor here. Left in place it sat directly under the global card in the pile — where
  ADJACENCY IS CONTAINMENT — stating that tick B contains a snapshot that landed in tick A. It lives in
  `snapshotSelectActions`, so all remaining consumers (explorer row, the global card's pager,
  the 3D band click) inherit it.
- **A block is a SLOT under its tick, and it is in exactly one snapshot** (the Blocks register,
  2026-11-06). `blockSelectActions` pins the global that accepted it (`follow: false` — a live follow
  would walk the card away from the block), releasing first what hangs under ANOTHER tick (its
  metagraph snapshot, the network committed inside it), and commits the block; the same block again
  releases the block alone. **A TOKEN block commits its accepting metagraph snapshot too** (user,
  2026-11-07: "automatically also populate its metagraph snapshot card, but open the block card as
  that's the subject"): the scene pick carries it (`PickDescriptor.block.snap`), the explorer and RAW
  rows ask the window (`blockWindow.blockMetaSnap`), and the builder's `snapOf` commits the network
  and the snapshot before the block — coarse to fine, the block LAST so it ranks and its card is the
  box. A DAG block's
  accepting snapshot is the global itself, so it commits nothing more. The live follow seats a token
  block's snapshot the same way (`followNewestBlock`, the non-bumping advance). **In Transaction
  blocks a BAR click is its tick's first block** (`Picking`, 2026-11-07, user: the register "loses
  its block card often" — a bar click pinned the tick and released the block): the trail draws only
  block-bearing ticks, so the bar commits the tick and its first block through the same builder, the
  Block ghost's own step; a band click stays a band's. No focus rung and no pose (camera principle 2).
  **A BLOCK STANDS ONLY IN ITS PLACE** (`blockInPlace`, 2026-11-08 — user: a Global snapshot holding
  only DAG blocks opened the DED metagraph as its child, then a DAG block under DED's snapshot, "this
  must be much more structurally sound"): a DAG block is the global's own — Global → Block, no
  network or metagraph snapshot between; a token block is its accepting snapshot's — Global →
  Metagraph → Metagraph snapshot → Block. Every builder that commits a parent releases a block that
  parent leaves out of place through the one `releaseBlock` (another tick; a metagraph snapshot or a
  network's band or card that is not the block's — a DAG block under ANY metagraph snapshot), the tile,
  band, network, arrival and follow builders take the block as a REQUIRED argument so no caller can
  forget it, a DAG block's own commit releases a snapshot or foreign network standing in its tick, the
  card renders only in place (`railCards.parentHolds`), the Block ghost offers only a block in place
  under what the rail shows (`railSiblings.blockStep`: the tick's first under the Global alone, the
  network's under its card, the snapshot's own under its card), and the live follow never seats a
  block out of place under a snapshot the reader holds. The Metagraph snapshot card's × is
  `metaSnapClearActions` (its data block and a token block it accepted go with it; a DAG block is the
  global's and stays). The Block card's × is `blockClearActions`. **A DATA BLOCK is a slot under its metagraph snapshot, in
  exactly one** (the Data blocks register, 2026-11-07, user: "a data block is just like a tx
  block"): `dataBlockSelectActions` commits the snapshot's chain through `metaSnapSelectActions`
  (unless that snapshot already stands pinned), then the data block, last so its card is the box;
  the same again releases it alone (`dataBlockClearActions` is the card's ×). `releaseDataBlock`
  is the one home of its release — another snapshot's commit, the tick's clear
  (`snapshotClearActions`), a register switch out of Data blocks (`registerSwitchActions`) — and the
  store's `advanceMetaSnap` drops it on a live advance onto another snapshot. The block cause and
  the data-block cause each have their own motion-hint words. **While following, a click on the live block PINS it**
  (D3: live follows the newest block in the Blocks register, so the block on screen is the follow's,
  not a pick — the auto-followed metagraph snapshot's rule), and the Block card's LIVE / PINNED
  control is `blockFollowActions`, which re-commits the block LAST either way so its card stays the
  box the reader pressed.
- **A CARRIED NODE HOLDS THROUGH SNAPSHOTS** (user, 2026-11-10): a node selected in Hypergraph or
  Geography and carried into Snapshots is shown nowhere there — the ledger's ladder has no node rung
  and the view no node card (2026-11-08) — but its SELECTION survives, so going back brings the card,
  its country, provider or group back (`LEVEL_CARRY.node` is `"always"`; the destination's ancestry
  re-commits on entry). So no Snapshots builder releases `inspect`: not a tile, a band, a network in
  a tick or its ×, a block, a data block, the tick's × or re-click, nor resuming LIVE. The builders
  take no node as an input at all, and `pickActions.test.ts`' "no Snapshots builder releases the
  node" block pins it, with `followFlow.test.ts` running a held node through a tile, a band, both ×s
  and LIVE. Only the top bar's filter switch still drops a node (a network-level event, in any view).
  **The SCENE holds the same line** (final review 4, I1): the Engine hands the globe the committed
  node only while the view it draws, or the one it is entering, has the node rung
  (`focusLadder.sceneShowsNode`, `Engine._syncSceneNode`), so in the chamber no tray chip takes the
  focus boost or swell, no other chip steps back, and a snapshot's signers glow. Leaving for
  Snapshots the node stands down at the transition boundary (every chip gathered); returning it is
  back at the click, beside the ancestry the entry re-commits, so the provider's borrowed glow
  never flashes first.
- **A register switch is a setting that RELEASES** (2026-11-06; three registers since D6). `registerSwitchActions`
  drops what the register ENTERED cannot draw — entering Transaction blocks drops the metagraph
  snapshot, entering either other (Metagraph snapshots or Data blocks) drops the block, and
  Metagraph snapshots ↔ Data blocks keeps both, since Data blocks' subjects are the same snapshots —
  and keeps the pin and the committed network, which are the tick's own. `switchLedgerRegister` (`src/store/applyClickActions.ts`) is the ONE door: it applies
  that release through the executor, clears a block's hover preview, then sets the field. The store's
  raw `setLedgerRegister` releases nothing and cannot (the executor imports the store; the reverse is
  a cycle), so `selectionBoundary.test.ts` holds every surface — the register control, the footer,
  `RouteSync`, the Briefing — to the door. Pinned by `pickActions.test.ts`'s block and register cases
  and `src/store/registerSwitch.test.ts`.
- **A History plane click is FOCUS ONLY** (2026-09-18). `trendPlaneActions` emits exactly one
  `trendFocus`, toggling like every other rung's subject, and it deliberately does NOT commit the
  plane's network: a committed filter SCOPES the stack to that one network, so committing on a plane
  click would delete the four planes the gesture is about. The top-bar filter stays the separate,
  deliberate way to scope the stack, and a filter change CLEARS the focus (the Engine's filter
  subscription, beside the other finer rungs it drops) — a focus is finer than a network by
  construction, so one left standing either points at a plane the scope no longer shows or silently
  re-deals the stack around one when the filter clears, and the clear is also what keeps the camera to ONE move. The focus is view-local emphasis rather than a ladder rung (no level, no card, no
  deselect step), and it is still in the table and still guarded by `selectionBoundary.test.ts`,
  because it is a committed subject written by a click AND it carries a consequence beyond its own
  channel: a focus on an off-window plane pages that plane into view first, in the executor, where
  every caller inherits it.
- **A History SWIPE turns the deck, it selects nothing** (2026-10-24). Up sends the front card all
  the way to the back and the next comes forward, down brings the back card to the front
  (`planeSwipe.swipeIntent` → `trendStack.rotateOrder`, store `trendRotation`): a VIEW SETTING
  like the scroll, written by its own setter outside the selection boundary. The roster walk it
  replaced committed the next card as the FOCUS, and the focus re-deal slid the old front back one
  slot, which read as a shuffle (user: "counterintuitive"). A standing focus is released through
  the table first, so the focus and the rotation never fight over slot one.
- **The Supply plant's selection is ONE rung under one table** (2026-12-02; one rung since 2026-12-07, user:
  "no 'team' grouping at all"): `plantSelectActions` / `plantClearActions` in `pickActions.ts` emit ONE
  `plant` action (`{ bracket, part }`, the plant's ADDRESS pair written together — a Team container is
  stored as Team's part, a line as the deck's, and null/null is the release) and `applyClickActions`
  applies it. A holder (a group, a Team container) commits and its re-click releases; Team's own
  id and Locked's commit nothing (`isPlantSubject`; Locked's tank is a reading — back in the scene 2026-12-11, never a pick target, its figures the vitals' since 2026-12-07); a mint or fee line commits under the deck and its re-click steps
  back to the deck; the rail reads the holder through `holderOf`. `plantLayout.ts` is the ONE home of the plant's ids,
  paths and pure rules (`bracketOf`, `partsOf`, `cardKindOf`, `levelOf`, `pipeSubject`, `feeLineOfNet`,
  `feeLineDimmed`), and the ladder is bracket → all (no node rung, user 2026-12-04; only a part with a card commits — `cardPartOf`: a Team container or a deck line, any other tank or valve is its group). **The camera follows the rung** (user, 2026-12-07: "camera movement should follow the card rung. When we navigate holders, focus the camera on the container"): the holder rung resolves `supplyHolder`, the plant's own level fit (`cameraRig.plantFit`) over the holder's column — its standing tanks across, both rows' whole height up (`plantFit.holderFitBox`) — at `HOLDER_FIT` (0.52, user 2026-12-08: "zoom out a bit, its too close now") of the band, so every holder is framed at one zoom and stepping holder to holder slides along the plant; on the phone's tall plant the same fit takes the holder's row level at `HOLDER_FIT_TALL` (0.7, 2026-12-08); the deck, a line and Locked (no subject, so no holder box) fall through to the plant's pose. Boxing the Supply card or Issued and removed asks for the `all` rung (`railCards.ladderLevelOfSlot`'s `WHOLE_SLOT`), so the camera goes back to the whole plant and boxing Holders frames the holder again. A carried node holds as in the other views. `beads.ts` is the bead simulation, pure
  (`BeadFlow`: one uniform bead per event). `selectionBoundary.test.ts` holds every writer to the table.
- **New click/select semantics go in the table with a test**, their effects in the executor, never
  inline. `components/selectionBoundary.test.ts` enforces this — and note the rule is **write**-based,
  so read-only facts cards cost nothing and every future explorer card inherits the table.
