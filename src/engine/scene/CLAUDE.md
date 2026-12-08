# src/engine/scene — working notes

The Three.js adapter layer: what the views draw and how the chamber is built.

Split out of the root `CLAUDE.md` (2026-08-31) so it loads when you work here rather
than on every session. The root file holds what this is, the twelve rules, run & test,
the architecture map and the dev workflow; **its rules govern this file too**.

## Nodes, layers & the filter

**Vocabulary rule — a validator is a LAYER, never a machine** (user, 2026-08-10, app-wide sweep): a
**node** is one host — one machine, one IP, one city, one status; a **layer** is an L0 / cL1 / dL1
process on it, with **its own keypair and its own peer id**; a node's **composition** is the set of
layers it runs; and a **validator** is a layer acting, so the word is *always* layer-qualified and never
a synonym for "node". The global snapshot card's bare `155 validators` is what surfaced this — under
the unified node model its seal is the DAG's own L0 cluster, so it reads `155 L0 validators` like every
other signer count. There is **ONE layer vocabulary** app-wide, the codes the composition chips already
use (`L0` / `cL1` / `dL1`); the signer copy's `data-L1` was a second dialect for the same three layers
and is gone, `ROLE_FR` with it. `src/data/network.test.ts` makes both halves executable — every
`SIGNER_GROUPS.who` must match `/^(L0|cL1|dL1) validators$/`, and no group's words may say `data-L1`.
Internal identifiers keep their existing names (`validatorDim`, `NodeFabric`, `machineRows`) — one
concept, two registers — and a phrase naming a SHELL rather than a machine ("the validator shells around
it") is correct as it stands.

Validators and metagraph nodes are `InstancedMesh`es with a patched smooth-shaded material. In hyper
they're small spheres; on the globe they cross-fade to standing round chips, edge-lit so stacks read
as lit chips rather than a flat mass; in the ledger they're the same chips in the trays.

- **DAG L0/L1 are two armillary shells around the core**, and each metagraph is laid out the same way
  around its hub — L0 inner, dL1 middle, cL1 outer. Each ring is drawn from the *same* curve function
  the nodes use, so nodes and hoops can't drift. Metagraph nodes live in the rotating globe group but
  stay glued to their orbiting hub in hyper.
- **A metagraph's identity hue is the same everywhere it appears** — hub, globe nodes, filter dot,
  rail thread, card marks — matched by metagraph `id`.
- **Two sources, kept different on purpose.** Hyper hubs come from `config.METAGRAPHS` (all of them,
  unconditionally); globe nodes come from `globe.metaList`, filtered to metagraphs with at least one
  *locatable* node. A metagraph with 0 locatable nodes has a hub but can't be plotted — the picker
  keeps those rows clickable but dimmed with a bare `0`. They're real, selectable in hyper/ledger,
  just not plottable.
- **Co-located nodes are deterministic poker-chip stacks** in a honeycomb, one hex per real node,
  sizes always summing to the true count. Never randomized — don't add jitter.
- **Arcs are travelling packets**, not fixed lines: comet agents hopping node→node, all sharing one
  `LineSegments`, rebuilt on every filter change. Tuned calm.

Everything routes through `Engine.applyFilter()`. The ladder per view is data in
`domain/focusLadder.ts`; what a click commits is `domain/pickActions.ts`.

**Geography** — network → country → provider cohort → node, each deselect stepping back one. Selecting
dims the rest in place, the stacks unmoved (user, 2026-11-02: "dim the other nodes not remove them") —
a BROWSE dims the other networks to 0.75, and a held top-bar FILTER hides them (user, 2026-11-03: "a
selected metagraph but without filter should dim other nodes … and when filter it should hide
others"; `dimModel`'s `held`) — refreshes the leaderboard, and rotates the globe so the densest part of the
selection faces the camera (Y rotation only — north stays up). A metagraph frames deliberately wider
than the country pose so drilling still reads as a zoom.

**A DRAG ORBITS THE SUBJECT** (2026-10-19, two rounds — user: with a node selected "dragging across
the view feels very counter intuitive … it keeps the globe centre as reference while the camera has
a very specific position for this layer"; then, of a first cut that turned the globe under a fixed
camera, "now the selection rotates out of the view"). Every rung brings its subject to the front by
turning the globe (`_aimAt`'s yaw, plus a lean on the country/node/cohort rungs only — the network aim keeps the axis upright, 2026-10-25) while the camera flies to a pose that looks at a composed
point in the sky rather than at the subject, so the stock orbit — about OrbitControls' look-at —
swung the node out of the frame. `viewPolicy.dragOrbitsSubject` switches the stock orbit off for
this view and the Engine turns the camera's (pos, target) pair RIGIDLY about the finest committed
subject's own anchor — the node's chip, the cohort's centroid, the country's, the same resolution the
callout points at (`Engine._dragPivot`), else the globe centre — through `domain/subjectOrbit.ts`:
OrbitControls' own rate, yaw about the world up (north stays up), pitch about the camera's right,
a step under the altitude floor or past the zenith declined rather than clamped. The subject keeps
its exact place in the frame while the ground around it swings (measured: the callout anchor held
its pixel through a drag); at the resting pose the pivot is the centre and it is the orbit that was
always there. The release picks nothing (`_handleClick`'s travel gate), the wheel and the pinch
still dolly toward the moved target, and a drag mid-flight is ignored rather than fought.

**The country drill is a lens, not a filter**: it flies to the country, draws its border, firms the
land glass and marks the row, but the other nodes stay fully visible, pickable and fanned. The drill is
shape-driven — the globe spins to the polygon centroid and every country is viewed at the same surface
angle, north up, never over the zenith, with only distance varying to fit the angular extent. Framing
composes on the **main landmass** (France's geometry includes French Guiana; the US's includes Alaska
and Hawaii).

**The country hover/click pairing is bidirectional** (geo only): pointer-moving over a drillable
country writes the same `hoverCountry` channel the explorer rows do, and clicking toggles the drill
exactly like the row. A canvas `pointerleave` clears every hover channel, because cards overlay the
canvas and pointer moves stop at their edge.

⚠️ **Data rebuilds must not wipe the drill.** `Globe.setMetagraphs` restores its own `countryFilter`
around the internal `setFilter`, and `Engine.applyFilter`'s geo branch re-asserts `this.country` —
otherwise the background cluster poll silently clears the border seconds after every drill. A real
filter *switch* still clears it by design.

**THE LIVE DIRECTORY DECIDES WHICH HUBS EXIST** (2026-10-25, user: "the real data should always
lead and decide"). Hyper's hubs are pre-allocated one per catalog entry, because the catalog index
is each hub's stable layout slot, but a hub is drawn, tethered, pulsed and pickable only once
`/api/metagraphs` lists it (`MetaHubRec.present`, set by the Engine's `_publishMetaList`); the
active set starts EMPTY, never null. Before the answer the scene is the DAG core alone, like the
HUD. A directory entry missing from the catalog still gets no hub (it has no slot) — the Engine's
"bake them" warning is that case. The Snapshots chamber's lanes are still one per catalog entry;
moving them onto the live list is a separate piece of work.

**Hypergraph** — committing a metagraph eases the whole structure's shared tilt to near-flat (the
structure moves, the camera never rolls) and flies to the hub using its **local/unscaled** position:
the root is morph-scaled, so a world position would aim at the origin mid-morph. The hub's orbit pauses
while focused, and picking is filter-gated to the in-focus selection's nodes. Depth of field is wired
but no view opts in — the bokeh read as fuzz on the selected atom.

**Snapshots** — the ladder is network → all (the node rung retired 2026-11-08: a node is a
snapshot's signer here, a reading, never a committed subject). The chamber has one pose, at a subtle angle, and
a commit moves neither it nor the lanes; floors and trays are visual aid, and the real subjects are
the snapshots themselves.

**Hover previews at the same strength as a committed filter**, but never runs the click's camera
flight. Hovering an explorer node row glows that node and nothing else; a country row previews its
border at a whisper level; a cohort row glows the whole stack and lights its country border. A hover
always cleans up after itself.

## Geography's base rings and the exact occlusion

**THE BASE RINGS** (2026-10-23, user: "think of a graphic / data visualization to put under the
globe? Like some subtle circle/circles representing the metagraphs / nodes / providers"): three
nested rings on a plane a little below the globe — a STAND, not a hoop through its base (the first
cut on the base plane centred its ellipse on the silhouette's bottom edge; user: "our angle is a
bit unusual or the circle is strangely positioned"). They follow the Geography explorer's OWN
LADDER (user: "Country should be the outer layer? … use the rung functionality"): the outer ring
the located fleet by COUNTRY, the next in each country's arc by PROVIDER, the innermost each
provider's arc by NETWORK in the identity hues — denser toward the centre. One fixed picture of the
whole fleet, read at the rest pose (the base plane leaves the frame at the deeper poses, which is
why a ring that re-dealt per rung was not built); the committed or hovered subject LIGHTS its arcs
on every level. `domain/baseRing.ts` is the arithmetic (every PARTICIPANT counted once per level —
a node is a participant, so a machine running a validator and a metagraph node is two, exactly as
the Countries list counts; the metagraphs take theirs in list order, the DAG core last, unknown
place or host is an UNKNOWN sub-arc; tested), `objects/BaseRing.ts` the meshes (furniture: `geoFades`
for presence × morph × ground, `geoBlends` for the ground's blend, the DAG remainder and the two
outer levels in the structural accent through `geoTints`), `Globe` the feed (machines with their
`cc`/`isp` from the geo map at both arrivals) and the selectors (`_applyDim`'s network selector,
`setCountry`/`setHoverCountry`'s country). The tiers come from the geo FOCUS ROW
(`dimModel.FOCUS_ROWS.geo`: lit = base × (1 + boost), dim = base × (1 − back)) — no dim of the
ring's own (user: "be careful with one-off deviations if there is a clear standard"). The group is
the Globe's SIBLING in the scene, never a child: it must not turn with the globe. The outer arcs
pick as the COUNTRY (`userData.country` — the Engine's pick loop keeps a country-tagged hit with no
descriptor, and the hover and click paths read it where they would resolve the land under the
cursor, so an arc commits exactly what the explorer's country row commits), the inner arcs as the
NETWORK through the hub's `kind: "meta"` descriptor; a provider arc has no route yet.

**The pie slice and the two things the ring is for** (2026-10-24). Under a lit arc a WEDGE (centre
→ the arc's inner edge, its hue) fills on the level that NAMES the subject — the network band under
a network selector, the country ruler otherwise — and it is weighted by the selector's KIND: a
HOVER's slice at `WEDGE_PRESENCE_*`, a COMMIT rests it like any other slice (user: "more visible
when hover, and less visible when the filter is active" — a committed network re-partitions the
whole ring, so its wedge is the whole disc and must read as a floor). `setSubject`/`setCountry`
take the `preview` flag from `Globe`'s own hover-vs-commit knowledge; the tiers do not change.
And the committed NETWORK's subject callout anchors on the ring (`BaseRing.networkAnchor`: the
point of its inner arcs nearest the ring's RIGHT side, clear of the globe's silhouette, ring-local;
`CalloutSync._geoCalloutAnchor`'s last fallthrough)
— the one object that stands for a fleet spread across the globe, where no surface point could
(user: "a nice place to anchor the metagraph callout which is missing in this view"). The
network rung therefore keeps the rings in frame by having NO pose of its own (user, 2026-10-25:
"it makes little sense to have two different angles" — `FOCI.geoNetwork` was a dive, then a wide
pose, then a short step in, and left that day): it inherits the rest pose, the globe spins to the
network, and the camera answers with the same-pose nudge, a subtle zoom in and back. The ruler is built on the FIRST `setLevels`, not in the constructor — the Globe
constructs the ring before its ink and ground are set, and a material born then was black until
a theme flip retinted it. The arrival beat lifts each RING as one piece, outer to inner
(`RING_ENTRY_STAG`), not arc by arc (user: "too detailed, just animate each circle"). The
density pools (`_densityGlow`) follow the same selector the chips follow — a hover preview mutes
the off-selector pools exactly as a commit does, and the PACKETS stand down the same way
(`Arcs.setSelector`: a packet with an endpoint off the selector is written at the centre, where the
exact occlusion hides it — the pool itself is only rebuilt by a commit, since rebuilding restarts
every packet). **Each packet also draws its whole hop as a PATH TRACE** (same day): a second
LineSegments through the trail's own material, flagged by `aTail > 1` so the shader gives it one
brightness per ground (`PATH_B_DARK` under the quadratic additive falloff, `PATH_B_PAPER` under the
linear ink), rewritten only on a retarget or a selector change.

**The pie, second pass** (later the same day): it RESTS visible (`WEDGE_REST_MUL` of the hover
presence on the level naming the subject, `WEDGE_DIM_MUL` for a dimmed slice), a hover brings one
slice up, a commit RESTS the pie (a commit is not a third state; only a hover raises a slice); the wedges are PICKABLE with their arc's
route (the country's on the outer level, the network's on the inner — the country wedge sits
highest so the interior answers as the outer ring does). The DAG's inner arcs wear the DAG's own
scene hue (`sceneColors.dag`, blue on paper) rather than the structure ink (user: "same as the node
and arc colour"); the rulers stay structure. `STRUCT_INK_MIX` went 0.5 → 0.7 for the globe's own
paper ink (user: "a bit more cyan"). **The gaps are STRIPES of constant width** (`RING_GAP_W`,
`arcGeometry`): the domain's arcs are contiguous (a share is an angle), and the adapter insets
every arc by half a gap width at each radius, so the gap's edges run parallel through the three
rings and the pie and a slice closes where the stripe is all of it — an angular gap tapered and
"angled to the centre" (user, same day). Under a committed network the inner ring is one arc per
COUNTRY (the per-provider split only repeated the ring above), and a lone arc is a whole circle.

**EXACT OCCLUSION BY THE GLOBE** (same day — user: "fade it when the globe sits in front? I
believe this is also an issue with the arc animation"): the hologram globe is additive and writes
no depth, so nothing behind it was ever depth-occluded. The rings and BOTH arc shaders
(`objects/Arcs.ts`) now ask the exact question per fragment — does the line of sight from the eye
pass through the plateau sphere (closest approach of the eye→fragment segment to the centre
against R + LAND_H, smoothed over a short rim so a comet crossing the limb never pops). The arcs
had a hemisphere FACING dim (`dot(vDir, uCamN)`, floors 0.22/0.03 — "the hologram reads through",
2026-08-01) which the user reversed. The test needs the eye's POSITION, not its direction:
`Globe._camL` (the camera in the group's local frame, unnormalised, written beside `_camN`) is
shared with the arcs by reference; the ring, a world-space object, copies the camera's world
position per frame.

## The Snapshots view

A 3D anchoring chamber on the shared canvas, composing four adapters over the pure modules
`ledgerBands`, `ledgerRails`, `ledgerLayout` and `ledgerModel` — **their tests carry the geometry and
the slot model; this section carries the intent.**

**The frame.** The group is rotated so that **+X faces the camera** (the lead slot nearest the
camera-side floor edge, time trailing away), **+Y** is floor height and **+Z** the lane/width field. X
is owned by the view, Y and Z by `ledgerLayout`.

**Two storeys, and the upper one is per-metagraph planes.** The global floor is one whole plane
spanning the same symmetric field as the planes above it — **the only place the metagraphs come
together.** The upper storey is not a shared floor: one narrow plane per lane (the unknown lane
included), gapped, each with a small ticker label, machines hanging in one tray under its front edge.
The storey heights give the ribbons a deliberate long run.

**The byte bar IS the global snapshot.** One bar per tick on the global floor, fixed height and depth,
**its width alone encoding the bytes that tick carried** against a FIXED baked reference — **~p70 of
anchored KB/tick** (user, 2026-08-16: "more often too filled than too small" — the earlier p99 bake
made the median bar a sliver of unreadable segments), so a heavy tick clips at the floor edge instead
of rescaling the whole past — and states its true size in words in the SIZE column below, which is the
honest answer the clip never had. (`spec.clipped` / `spec.overflow` were computed in `ledgerBands.ts`
for an `×N` overflow label that was never built, and were removed 2026-08-19 — the size column
supersedes them, so a clipped bar states its size in words rather than in a multiplier.)
`scripts/bake-ledger-scale.ts`
re-measures it; its header carries the complete-window sampling trap. The bar is centered on the lane field and split into bands, one
per contributing metagraph plus unlisted, each its own pickable mesh from a pool allocated once.
**Bands follow lane order, so band order and lane order agree and the ribbons never cross.**

**The honesty is in the domain, not the adapter** (`ledgerBands.ts`): **no exact read → no bands.** A
composition is never inferred from the anchor count and never from the fee.

**HEIGHT says whether a measurement exists; WIDTH says how big it is** (user, 2026-08-18 — *"it shows a
snapshot in that view which can't be drawn … now it's just empty"*). An unmeasured row used to draw
nothing at all, so a tick whose exact read failed was blank floor with a dotted anchor line pointing at
it — the HUD said `EXACT READ FAILED` while the scene said nothing had happened. A row with no
measurement now draws the **SEED**: a flush block lying in the glass, `SEED_W × SEED_H`.
Lying in the glass it is not a bar, so it makes **no width claim** — which is exactly what lets its
footprint be nominal under `ledgerBands.ts`'s ban on inferring a width from anchor count or fee — and
when a read lands the row RISES into its bands through the machinery that already existed. It sits
**still and dim**, because nothing is arriving: a read that failed or was never taken is not in
flight. A seed stays **pickable** — selecting an unread tick
is what asks for its read. ⚠️ `s.forming` stays true for a still seed: it is what short-circuits the
grow loop, which would otherwise ease the mark into a full-height bar.

**The tick still FORMING is not a row at all — it is the LIVE EDGE** (user, 2026-08-18: *"what if we
don't show an actual snapshot for [forming], but instead a dim line in front of the snapshots with
some relevant info about what's happening, to indicate it's forming, live, filtered"*). A tick arrives
and its exact read is in flight for ~1.8–2.5s; drawn as a seed in the lead slot that window had no
honest place to stand, because under filter + follow the rewind holds the NETWORK's own newest
anchored tick at the lead, so the forming tick sat ahead of the front edge and dissolved. **A row that
cannot be placed is not a row.** `scene/objects/LiveEdge.ts` is the boundary with NOW instead: a thin
line lying flush in the glass at `LIVE_X`, mounted straight into the view root — **never into a group
the rewind offsets**, because now does not slide with the trail — running WIDER than `BAR_MAX_W` so it
can never be misread as a bar, and not pickable, because there is no snapshot there to select. It
**breathes** on the calm beat while a read is in flight and **rests still** in standby, and it takes
the committed network's identity hue, which is how it says *filtered* without a word. `liveEdgePhase`
(`domain/ledgerModel.ts`) is the resolver and **`LedgerView._liveOrd()` the one predicate** all three
consumers ask — the slot's mute, the ordinal column's suppression and the edge's own phase — so the
line and the row can never both claim the tick, and the column can never name it twice.
⚠️ It carries **no label**, measured rather than omitted: the strip it would occupy is ~10px at the
resting pose and already holds the floor's front rim, the floor's own `GLOBAL SNAPSHOTS` name and the
lead bar's bloom, so the words washed out. Hyper's hub tickers are the precedent — furniture labels are
sparse by review, the line's own behaviour says all three states, and words about the live tick belong
to the HUD, where the global snapshot card already ticks its age. Don't re-grow it without a live look.

And the **SEAM** — a measured tick that anchored nothing — is a MEASUREMENT, so it draws at full
height, riding the real write path through one synthetic neutral band. Since 2026-08-30 it wears
**the SEED's own square footprint** (`SEED_W`, promoted to `domain/ledgerLayout.ts` as the two
special rows' SHARED shape): height is the only thing separating them — flat = unread, standing =
measured-empty — so neither ever makes a width claim (user: "use the same shape and just use the
height").

**Ribbons carry the anchor.** One tapering sheet per anchoring lane, from that metagraph's lane tiles
down to **its own band** — the literal statement of which bytes came from where. Both edges are eased
identically so adjacent ribbons can't cross, and a **hidden lane draws no ribbon** (its old-position
sheet would overlap the committed lane's field). Only FOUR rows get a sheet — lead, hot, hover
preview, grace — because N networks × every row is a wall of glass.

**Each register wears its own sheet** (user, 2026-11-09: "the ribbon for metagraph snapshots and data
blocks to the global snapshot is identical"; `REGISTER_CARGO.anchors` → `Ribbons.setStriped`, two
uniforms, no rewrite or recompile). The **Metagraph snapshots** sheet is LINED ("can we give it a outer
lining?"): a hairline along both long sides at 1 + `liningLine` (1.8) = 2.8× the fill's level, so the
sheet reads as a defined shape. The **Data blocks** sheet is STRIPED (design option A): fine stripes
running along its fall, `round(top width / stripeSp)` of them (0.22 world units, at least 3),
converging with the sheet on its own sweep, over a fill at `stripeFill` (0.6) of the snapshot sheet's
level and peaking at 0.6 + `stripeLine` (1.6) = 2.2× it — items in a stream on a quieter film, against
one continuous state. It takes no lining: the stripes already draw its shape, and the two registers stay
apart. Both are **one fragment term over a per-vertex across-sheet coordinate** (0 → n), antialiased
in screen space with `fwidth` — the triangular 1-device-pixel profile of `SoftLines` — because the
scene target's few MSAA samples do not resolve a 1px stripe and the half-res bloom haloes a hard step into a crawling fringe. The lining sits
one pixel INSIDE each edge, never on the polygon's own stepped edge; stripes closer than ~3 px hand
over to their average and linings on a sheet under ~6 px wide hand over to the plain sheet, so nothing
aliases as the camera moves. Both ride the sheet's alpha, so `inkPresence` on paper and the dims and
row fades apply unchanged.

⚠️ **That cap answers the UNFILTERED chamber, and it used to be inherited by the filtered one.** This
paragraph claimed for months that "older ticks keep a hairline strut"; there was no such strut — it had
been retired and the sentence outlived it — so under a commit the two readings that run the length of
the trail (the lane's tiles above, its bands below) had nothing joining them, and the user asked why
"the trail when filtered doesn't show any relation between global and meta snapshot" (2026-09-01).
**THREADS** (`Ribbons.setThreads`) are the honest version of that sentence: under a commit, one
hairline per trail row that actually anchored the committed network, on the rows the sheets don't
cover. Commit a network and there is at most ONE line per row — a twelfth of the load the cap protects
against — so the cap does not apply. Three rules hold it: only under a commit (unfiltered draws
nothing and the chamber is byte-identical); only where the anchor exists, so a tick that network
missed draws no line and **the gap is the fact** (rule 10, the byte bar's own zero rule); and it
follows the **sheets' own eased sweep**, never a straight segment — the ribbon geometry falls, sweeps
and lands vertically precisely so nothing slices diagonally across the chamber, and sharing `sweep()`
is what stops a thread drifting off the ribbon it stands in for. Geometry is event-time, alpha is
per-frame (`setThreadFades`, on the same rewind ramp the bands and tiles answer).

**Composition.** Every storey surface is the same composed unit — glass plane, optional edge label, its
own tray — instantiated per position. What it deliberately does not own is the snapshots: tiles, bars
and ribbons stay pooled instanced meshes spanning every plane, and the lead-identity/neutral-trail rule
stays one shared code path.

**The chamber's look is plain constants** — `RIBBON_LOOK`, `BAR_LOOK`, `TILE_LOOK` and the two plane
channels `GLOBAL_PLANE_LOOK` / `META_PLANE_LOOK` — any of which `?tune` can bind again with one
manifest entry (see `src/engine/CLAUDE.md`).

**Node trays** hold each metagraph's machines under its own plane and the whole validator fleet under
the global floor, with no role split. **Machines are deduped — a hybrid appears once**, since roles
belong to other views. Trays are pure visual aid — no picks, no rungs, no labels of their own, because
the plane above each one is already named — but the machines inside stay pickable as nodes.

**Reuse, not clones.** The node chips are the SAME instances from hyper/geo; the ledger branches
rewrite *those* matrices to the tray positions. The Engine freezes `morph` while settled here, and
`ledgerT` is a boundary-snapped layout parameter, not an eased blend. The hubs, the globe surface and
the starfield are gated off so none lingers when arriving from geo.

**The DAG's nodes dim in the chamber like any other** (user, 2026-11-02, reversing 2026-08-30's
"never dimmed"): `Globe._applyDim` has one rule in every view. The floor and its snapshots are not
nodes and stay as they were, because every metagraph still anchors into the global.

**Lanes and the committed filter. The field is fixed**: every lane always owns its own slice, and a
committed filter never moves or hides geometry, or the camera.
The emphasis is a **coloured dim** on every identity-coloured element — the others drop to their *own
hue* at the row's `dim`, a tier between full colour and the neutral trail, so the committed network
leads while the rest stay identifiable. `src/engine/scene/objects/dimTiers.test.ts` keeps the tier
hierarchy ordered through tuning: **the order is the design**, the numbers may move.

A committed metagraph puts the view in **live metagraph mode**: entering with one committed, or
committing one while there, flips following on and the whole card chain rides the heartbeat. **"Live"
under a filter means the NETWORK's anchors**, so the network's newest anchored row holds the front
through anchor-less global ticks. Browsing or pinning drops live mode; leaving clears the cards, so
coming back starts live again.

⚠️ **The ~2.5 MB deep read is gated by the SURFACE, not by the mode** (user, 2026-08-10). Being PINNED
is not the same as ASKING: selection used to be the whole trigger, which put the read behind a BROWSE
gesture — every pager step and every explorer leaf fetched. So:

- the **card never reads on its own** — it states the SHAPE, and its `Read this snapshot` button writes
  the store's `deepWanted` key, which IS the request. One press, one read; a pager skim costs nothing.
- the **raw layer always reads on arrival** — that surface exists for nothing but the payload, so being
  there is the request, and getting there took a deliberate depth change.
- `following` stays a hard guard on top: an auto-advancing card must never turn an explicit-gesture
  route into a poll.

The measurements are the justification: the client only ever receives the decoded row (**599 B** for
DED, **4.4 KB** for DOR) — what's rationed is the SERVER's fetch of the whole global and the latency
the user waits through, **~1.8 s cold**, ~1 ms warm from the immutable per-ordinal cache. And it
MULTIPLIES: tick 6,741,486 anchored **20 DOR snapshots**, so one swipe through that pager was 20 ×
2.5 MB against Constellation's public L0 LB, ~36 s. Privacy is the other half — one anchoring channel
publishes personal records, which is why the payload is two deliberate gestures deep at all.

**Labels.** The global floor is named by subtle flat edge-aligned text rather than billboards, and each
metagraph plane carries a smaller ticker label the same way. Every visible tick row is named at BOTH
ends, by two mirrored dotted columns: a global ordinal screen-left — the exact reading of what POSITION
encodes — and its SIZE in kB screen-right, the exact reading of what WIDTH encodes, through the HUD's
own `fmtKB` so scene and cards can't disagree about a size. Each is tied to its row's bar by a dotted
anchor line whose end tracks the bar's live width, keyed by ordinal so labels and lines ride their row
down the trail. The two columns share one line recipe, one aim and one dispose, so they can't drift.
⚠️ The size column reads **outward** — ink pinned at the inner boundary, growing away from the chamber
— because a bar already reaches ±(`LANE_HALF_Z` − `BAR_EDGE_MARGIN`) and a value growing inward would
land on top of it; outward there is no bound, so a 1.2 MB tick states its size as calmly as a 4 KB one.
Only a MEASURED row gets a number (rule 10): reading down the column a GAP means *not read*, never
zero, and a measured-empty seam honestly reads its own tiny size. The forming tick is named by neither
column — the live edge stands for it, and a label there would run its anchor line out to a bar that
doesn't exist.

**Glass, emphasis and the rewind.** The glass fill shader is shared but the looks are split: the PLANES
are square with a soft-rim drop-off, the node TRAYS are flat rounded-corner panels. Rounded corners are
the trays' signature, the drop-off is the floors'. **The floors are pick blockers** — a normal surface
swallows the ray, so content under a floor can never be hovered or clicked through it. Related: **a
tile is only pickable once a resolver can name it from the polled feed** — a tile the buffer can't name
is anonymous, drawn but not pickable. The chamber shows that the anchor happened without inventing an
identity for it.

**Emphasis is TWO independent readings — brightness, and colour** (user, 2026-08-11), and in both the
order is the design.

*Brightness is the node vocabulary*, resolved for every band, tile and ribbon by `snapBright()`: the
SELECTED row takes the `ledger` row's full focus `boost`; a HOVERED row takes the same boost at
the group tier, **without demoting the selected row**, because the hover previews what a click would pin;
while any focus exists every other row steps back by `back`; and an off-filter network drops by `dim`,
the same knob its node chips in the trays answer to. **A COMMITTED member is HELD above the trail's
resting weight** by `snapHold` and never steps back — the ledger follows the live row, so `anyFocus`
is true almost always, and a member's bands and tiles were sitting at the resting weight of an
UNFILTERED neutral trail on every row but one (measured: 0.12 against a focused row's 0.82). The point
of naming a network here is to trace it back through time, and a trail you cannot follow is a commit
that did nothing. It is a multiplier taken in the *else*-of the boost, never additive — added to the
focused row's boost it would clip past 1 and flatten the row meant to lead.

⚠️ **On paper the bands take an ink FLOOR** (`BarLook.ink`), exactly as the lane tiles have always
taken `TileLook.ink`. The bands never had one, which is why an off-filter band composited at 0.165
alpha while the tile beside it was already lifted into `[0.3, 1]` — the floor is affine, so every tier
above it keeps its order and only the bottom of the span lifts off the glass. `dimTiers.test.ts`
pins primary > preview > resting > stepped back, and that off-filter dims without vanishing. Exactly one
hot row — a committed older snapshot beats the live lead, a hover doesn't steal it.

⚠️ **THE BOOST ANSWERS THE SELECTION, AND THE BARE LEAD IS NOT ONE** (user, 2026-08-11). With nothing
selected the chamber is simply running: its front row is already named by its place at the front edge
and by keeping identity hue, so lifting it made `boost` a second `rest` — the whole trail permanently
stepped back against a row the chamber walked onto by itself, with nothing left for a hover or a click
to add. That is also what made the RIBBONS read as undimmed: a ribbon takes no boost, so an
automatically-boosted band separated from its off-filter neighbours ~30× while the ribbons only halved
by `1 − dim`, and the mismatch read as the dim missing from the ribbon rather than as a boost that
shouldn't be there. But **live/not-live is HOW a row was reached, not WHAT it is** (user, 2026-08-11):
a live follow's row IS selected, so it reads exactly like a pin. Suppressing the boost while following
left live metagraph mode — which the committed filter turns on by itself — with no focus at all, and
the user read the whole chamber as dull. So there is one question and `model.selectedSlot` answers it;
the scene no longer reads `following`, and `LedgerView._focusSlot()` / `ByteBar.setFocusSlot()` are gone.

⚠️ **A ROW'S FOCUS IS THE COMMITTED NETWORK'S, NOT THE WHOLE ROW'S** (user, 2026-08-11). A row is a
TICK, and a tick holds every network's snapshot side by side — so under a filter the boost reaches the
committed network's band and tile alone (`snapFocusOf()`, the one home). The boost is added UNDIMMED,
which is exactly what made a row-wide focus swamp the dim: on the shown row every band came up together
by the same `+boost`, so at the moment the filter matters most the committed network had no lead. The
one exception is a directly hovered TILE — that IS the subject, so it takes the primary weight whatever
the filter says, the same answer the node model gives a hovered off-filter node. Kept OUT of
`snapBright` on purpose: subject identity is a call-site question, like colour, and `snapBright` stays
term-for-term faithful to `nodeEmissive`.

⚠️ **`back` IS THE ROW'S ANSWER, SO THE FOCUSED ROW NEVER STEPS ITSELF BACK** (user, 2026-08-11 — *"the
snapshots look dimmed too much, almost gray/black, next to a ribbon I like the colour of"*). Its
OFF-FILTER members included: they take the `dim` alone, which is exactly the tier the RIBBON landing on
them takes (`Ribbons` passes no focus and no back at all), so a ribbon and its two endpoints read at one
level. Compounding the two knobs made `dim × back` ≈ 0.28 against the ribbon's 0.5 and left the band and
the tile above it near-black under a sheet that was only gently dimmed. `dimTiers.test.ts` pins it per
instrument.

*Colour is decided separately at the call sites and no dim knob may touch it.* The active and hovered
rows take identity hue; with a network committed, **that network's OWN bands and lane tiles keep their
identity hue down the WHOLE trail**, so the committed story reads as one coloured thread through the
chamber, while every other resting snapshot stays neutral cyan. Under a filter the trail therefore
separates by HUE where it used to separate by brightness as well — `dim · off-filter` is the knob that
buys contrast back if the thread ever reads too quiet.

**Selecting a non-live snapshot rewinds the trail**: the whole time trail eases forward until the
selected row sits at the lead position, so the active selection owns the front instead of fighting the
live lead's arrivals, and rows newer than the selection slide past the front edge and dissolve. The
rewind follows only the committed pin — a hover previews the hot row in place. There is no scene fog and
no depth fade on the trail: every row keeps one brightness, and recency reads from position plus the
ordinal labels.

⚠️ **A ROW IS ONE OBJECT — every instrument that rides a row derives its x from the SLOT, and the
rewind offset is the trail's one source of motion** (user, 2026-08-18 — *"it does not jump to the exact
row location and then corrects itself directly after"*). The bars, the ribbons and both label columns
all read `LEAD_X - slot * SLOT_SP` in the frame that draws them; the lane tiles alone used to keep a
stored `x` on the block and ease it toward that same expression, snapping only while a `holding` flag
said a pin held the front. So a tile chased its row rather than riding it. It tore worst exactly where
the flag dropped: under a filtered follow a fresh anchor moves the held ordinal to slot 0, so `holding`
went false in the same event that incremented every slot, and the tiles started a full `SLOT_SP` behind
their own bars. `LaneBlock.x` and `TrailRewind.holding` are both gone — **a second home for row
position is a tear waiting for the frame that separates them**, and easing one instrument toward a
number every other instrument already has is not motion the chamber has.

**A held row arrives in ONE movement, and `scene/objects/TrailRewind.test.ts` is that contract** —
the offset's jump-vs-ease rules as pure scalars, asserting direction and standing still rather than
the easing rate. The same bug class recurred the next day (user, 2026-08-18 — *"active snapshot moves
to the back, then a bit to the front now and then arrives at its trail row … only appears when
current and new is both active?"*): the calm jump's guard read `_slotPrev > 0` where it meant *was the
held row VISIBLE*, and slot **0 is the lead** — the one state a filtered live follow sits in. So the
advance drew the row a slot back, the missing jump let the offset ease up after it, and the store's
follow then named the fresh ordinal and unwound that ease. Three movements from one tick. Only `−1`
may skip the jump.

⚠️ **A DISSOLVED ROW MUST ZERO-SCALE, NOT JUST GO DARK** (user, 2026-08-11). The lane tiles are one
instanced mesh on an **opaque, depth-writing** material whose brightness rides the instance COLOUR, so a
row multiplied to brightness 0 is a BLACK BLOCK — it occluded the ribbons and glass behind it in front
of the active row, and the raycaster ignores `visible`, so it still ate clicks. Both POSITION dissolves
(the rewind's front edge and the horizon below) resolve to one `edge` factor per row, and `edge <= 0`
takes the same zero-scale branch an unfilled tick already gets. The byte bar never showed this — its
bands are `transparent` with `depthWrite: false`, which is why a brightness dissolve is enough there.

**The far end is a HORIZON, not an edge** (user, 2026-08-09). The one exception to "no depth fade": the
trail's last slots dissolve at the far boundary, the mirror of the rewind's own front-edge dissolve, so
the chamber reads as continuing into history rather than stopping at a hard rim. It is **one function
with one home** — `horizonAt(x)` in `domain/ledgerModel.ts` (`HORIZON_X`, `HORIZON_SPAN`) — and the
furniture half is the shared glass shader's `uFadeDir`/`uFadeAt`/`uFadeSpan` plus
`SnapshotPlane.setHorizon`, so planes, trays and their labels fade on the same ramp. **No trail
instrument may float on glass that has faded out**: the ordinal labels, their anchor lines, the lane
tiles and the byte bars all multiply their own brightness by `horizonAt`, because a label hanging over
dissolved floor is worse than a hard edge. The **node trays are deliberately exempt** — they sit at the
front of the chamber, where an end is simply the truth. Deliberately **not** a look constant: it is the
frame's own shape, not a look.

**The trail has TWO boundaries, one home each, and every row-riding instrument reads both** —
`horizonAt` above and `frontAt` beside it, where the rewind pushes rows off the front. ⚠️ The front
one is what a filtered follow leans on hardest (user, 2026-08-18): the rewind holds the *network's*
own newest anchored tick at the lead, so every global tick that anchored nothing of it sits ahead of
the front edge, and a forming row is exactly the kind that piles up there. The byte bar's SEED branch
skipped the call and left those blocks hanging in the air off the glass — **a seed is a row too.**
They are not dropped and must not be: **POSITION IS TIME**, so a row is drawn where its tick belongs
and dissolves when that is off the chamber, never pinned to the glass to keep it visible; when the
network anchors again the offset eases back and they slide onto the panel in their own place. The
front formula had two homes when this happened (`TrailRewind.fadeAtX` plus an inline copy in the
bar), which is how one write path came to miss it at all.

⚠️ **A BOUNDARY MUST FINISH INSIDE THE GLASS, AND THE RAMP IS DERIVED FROM THE RIM** (user,
2026-08-19 — *"nothing is ever drawn in front of the plane; I still see sometimes something
drawn/flash in front"*). Every row-riding write path already multiplied by `frontAt`, so the hunt
for a missing call found nothing: the defect was one level up. `frontAt` dissolved over
`SLOT_SP * 0.9`, a length picked for how the fade LOOKED, which put its zero at x 7.14 while the
glass stops at 6.5 — and a byte bar reaches `BAR_D / 2` ahead of its own centre, so the last ink of
a fading row sat at 7.94, nearly a slot and a half out in mid-air. Visible only while the rewind
pushes rows forward (a pin, a filtered follow), which is exactly why it read as an intermittent
flash. The chamber's footprint is now `FLOOR_W` / `FLOOR_CX` in `domain/ledgerLayout.ts` with
`FLOOR_FRONT_X` / `FLOOR_BACK_X` beside them (promoted out of `LedgerView`, which keeps only the
label X and the glass shader's drop-off reference), and the ramp ends at `FRONT_INK_X =
FLOOR_FRONT_X − ROW_HALF_D` — so at `frontAt = 0` the row's leading face lands ON the rim. Retune
the rim, the slot spacing or the bar's depth and the ramp follows; there is no second number to
keep in step. **Two tests, because the rule has two halves that fail independently**: the sweep in
`domain/ledgerModel.test.ts` proves the ramps are short enough (both ends, pick set included), and
`scene/rowBoundary.test.ts` proves they are asked — any non-test `scene/` module referencing
`SLOT_SP` must reference a boundary, with `setRowFade` the one stated exemption for `Ribbons`,
whose vertex colours are baked at event time so the view pushes its fade in.

**Signer glow.** When the selected metagraph snapshot changes, the Engine resolves its signers to IPs
and lights those machines in the trays — the scene keys metagraph nodes by IP, not id, so the machines
that actually signed are the ones that glow.

**Three signer groups, and the layer is the point** (`SIGNER_GROUPS` in `src/data/network.ts` is the ONE
home for their words). A metagraph seals every snapshot with its **own L0 cluster**, so the proof signer
set IS that cluster — DOR's is the same 3 machines every time, out of 20. Its **data blocks** are produced
by the **dL1 cluster**, each block by a rotating subset, so that count varies per snapshot and is 0 when a
snapshot carries none. The third group is the **global** snapshot's own proof, which is the same thing one
storey down: the DAG's own L0 cluster. A bare "signed by 3" against a 20-machine fleet reads as a bug, so
every signer surface (the two snapshot cards, the raw layer's SIGNERS lane, the ledger panel's list) names
the producing layer beside the count from that one constant. The ledger panel can only ever show the PROOF
group — data-block signers exist solely in the ~2.5 MB deep read, which browsing must never trigger.

**The two snapshot cards are ONE shape** (user, 2026-08-10 — "global has no signed table, just a count"):
lead → the payload block with its bars → `Fees paid` (DAG over `N KB anchored`) → the signer
COUNTS → foot. The global card composes its lead as a body row; the metagraph card's lead moved INTO its
head (above), so its body opens straight on the payload. So the metagraph card's own signer TABLE is
gone: a list whose first column was a CITY
said cities sign, it sat at equal weight below the facts with nothing dividing it, and it put the
secondary fact first. The good version already lives one tier down in the raw layer's SIGNERS lane, which
is what the card's "Show the raw data" link opens — the card states the SHAPE, the pane renders
the payload. The named cost is the card's signer↔tray hover pairing; the Engine's signer glow on
selection is separate and unaffected. The card gains `Blocks by N dL1 validators` beside
`Signed by N L0 validators`, because the user's question — "general signing is L0 validator, and data
updates are separate and have separate signers as dL1's?" — is exactly right, and two counts of two
different things need two labelled lines.

**A signer that can't be named is named as such, once.** `resolveSigner` in `src/data/network.ts` is the
ONE home for that: given the view's node rows, a metagraph id and a signer prefix it returns either the
real node or the honest unknown, with `SIGNER_UNKNOWN` carrying the two copies (a network-level and a
node-level phrasing). It keys on **the DATA, not the network id** — an unlisted channel is just the
common case of a signer whose machine isn't knowable, and a listed metagraph with an unmatched signer
gets exactly the same answer. So no surface fabricates a node card, and no surface grows its own
special-case for unlisted.

### The Blocks register

The chamber reads three REGISTERS (`store.ledgerRegister`, a setting of the view, never a Mode —
`docs/superpowers/specs/2026-11-05-block-dag-view-design.md`): Metagraph snapshots, Transaction blocks
(this section — "Blocks" in the code) and Data blocks (the next). It is the SAME chamber: floor, planes,
bars, labels, the rewind and the pose. What differs answers through ONE keyed map, `LedgerView`'s
`REGISTER_CARGO` (a new register is a compile error there):

- **The trail's source.** `ledgerSource(live, register)` answers the block window
  (`src/data/blockWindow.ts`) in Blocks, so the slots are the block-bearing ticks; the slot model is
  unchanged. A register flip, a past window and a block window that does not CONTINUE the one held
  (`blockWindowContinues` — a refold or one new block tick at the front advances like a live tick)
  all re-seat the chamber through the Engine's one `_reseatLedger`. An EMPTY source is an empty trail
  (`_emptyTrail`), so the Snapshots rows never stand in for a window still loading, and a shorter
  trail clears the slots it leaves behind. The live edge stands down in Blocks (`liveEdge: false`):
  the trail's newest tick is sealed, never forming. What the front says there instead is the FRONT
  RUN (below).
- **The cargo on top** (`blocks: true`): two `objects/BlockTier.ts` tiers (the DAG's and the
  tokens', one material each) and `objects/SilentStretch.ts`, drawn per frame only in that register
  and CLEARED at the switch, so nothing of theirs is left to write. The tiers' meshes join
  `pickables` in that register only (the raycaster ignores `visible`).
- **Anchors are SEAL LINES, not sheets** (`anchors: "lines"`, user, design rounds D1, D2 and D8:
  the sheets' width states snapshot size, which the blocks have nothing to do with, and read as
  noise). The four sheet rows stand empty and `Ribbons.setAnchorLines` draws the threads' hairline
  geometry on its OWN material (`SEAL_LOOK`): one per metagraph snapshot that carries a block, from
  ITS tile down to its network's band (the bar's centre while the tick's exact read has not landed),
  one per TOKEN block, STRAIGHT down from the block to its tile (`AnchorLine.yBot`, 2026-11-08 —
  block → metagraph snapshot, then the tile's line says snapshot → global, each step once),
  and one per DAG block, from the block down to the CENTRE of its tick's data bar (the bar spec's own
  band extent), the floor-bound ones on the sheets' eased sweep, a DAG block's line in the chamber's muted NEUTRAL (`SceneColors.muted`) and a token block's
  and tile's lines in its NETWORK HUE (the tile's own lane colour), all at the thin seal weight dark 0.28 / paper 0.5. It is a different species from the block links on purpose (D8: "the line
  that 'seals' the block … looks the same"): links are the blocks' cyan S-curves running along the
  trail, seals thin threads falling to the floor (grey from a DAG block, the network's hue from a tile). Off the lens a seal takes the row's `dim`.
  `_syncThreads` is the one dispatch, so a filter change redraws the seals, never the
  committed-network threads.
- **Bare tiles are not drawn** (`tiles: "blocks"` — the register's SUBJECTS, `ledgerMeasure.REGISTER_SUBJECTS`,
  the one row the explorer's and the rail's tick levels read too, 2026-11-08; same round): a metagraph snapshot carrying no
  block zero-scales and leaves the pick table (`_blockTiles`, rebuilt with the tier; `_tileDrawn` is
  the one question every pass asks); a tile that carries a token block stands, with its line.

**Where a block stands is layout data, placed at event time** (`_rebuildBlockTier`, on every slot
rebuild and read; a window change reaches it through the refresh that follows): a DAG block above
its tick's bar, a token block OVER the tile of the metagraph snapshot that accepted it — the k-th
filled tile of that tick, `k` the tile resolver's own index (`_tileOf`). `_tileTop` is the ONE
copy of the tile arithmetic: the per-frame tile draw, the selected tile's callout anchor and the
token placement all read it, the first two adding the frame's offsets. The BLOCK CALLOUT's anchor
(D3) reads the same placed items: `BlockTier.anchorOf` is a block's placed top plus the rewind offset
the view wrote, false while its row is off the trail, and `LedgerView.selectedBlockAnchor` asks it for
the committed block (live or pinned) — layout data, rule 6.

**The DAG's blocks are a LAYERED DAG DRAWING that opens VERTICALLY over the floor's centre line**
(user, design rounds D2 and D8: "a DAG is shaped differently usually — isn't there some algo for
it?" — the Sugiyama method, held to the chamber's time axis; then "no horizontal space … use the
height instead"). Along the trail a block stands over its own tick — time, which never moves; its
FORK SPREAD (`blockBraid.forkSpread`, heights from the lowest up, so parents are placed first) is the
vertical: a block takes the LATTICE place nearest the mean of its placed parents' places, a half
rounding TOWARD the centre line so a merge above and its mirror below land alike and the main
chain never drifts off its line (review N2) (a pure
mean decays every fork into a sliver of a lane down a long chain, and the trail read flat — found
live), and blocks of one height sharing that place split symmetrically around it, one unit above
and one below for a pair. So the main chain is a straight line, a fork opens into a diamond and
closes where the blocks rejoin. The braid stands at z = the floor's centre, its centre line MID-WAY
in the band between the bars' top face and the metagraph planes (`BRAID_LO` = bar top + a block's
edge, `BRAID_HI` = the planes' y − a block's edge, `BRAID_Y` their middle — all layout data), and
the window's widest fork fills that band above and below (`_braidScale`, which only ever tightens
when a wider fork arrives and starts afresh with a window that shares no block with the last). Each
block is tied down to its bar by a seal line (above). **The spread is the FORK's, never the
protocol's block height** (user: "ignore the height"). The blocks wear the global snapshot's own
glass — normal-blended, translucent, no depth write, the chamber's neutral cyan (`SceneColors.core`)
— at `BLOCK_GLASS` (dark 0.5, paper 0.85).

**A block holds still** (rounds D1, D2). A block placed once KEEPS its place: the last layout is
handed back to `forkSpread` as `prior` (`LedgerView._blockZ`, pruned to the window by every rebuild),
so neither a newer block nor the window's oldest block leaving moves one already standing, and a
re-seated window that overlaps the last (the live window's own 30 s refresh) keeps what both hold.
**And it is laid out ONCE** (user, 2026-11-07: "the layout for the DAG shifts around before it
finally settles; can't this just be calculated and once positions are determined draw it once
properly"): a window sharing no block with the last starts UNLAID (`_laid`), and an unlaid window
draws no block at all until every read it wants has landed or missed — `blockReads.windowReadsSettled`,
handed with the reads by the Engine (`setBlockReads(reads, settled)`, re-handed on every read, miss
and window change); the band's "N of M blocks read" is the wait's instrument. On that edge the whole
window is laid out from every read at once and holds. After it, a block is drawn only once its own
read has settled — a new live tick's lands onto the laid drawing, a missed one stands on the centre
line with no links — so nothing placed ever moves. The reads themselves land `WINDOW_READ_POOL`
(16 since 2026-11-19) at a time (`ensureMany`; ~6 s for 52 ticks at 4, measured, against ~23 s one every 450 ms).
⚠️ A layout recomputed from the window moves: D1's lane from the
window's lowest height swung the whole braid as reads landed, and D2's first cut — a pure barycenter
pass over the window — re-dealt every block whenever the window slid by one tick (found live both
times). The prior is what holds it.

**Every reference is drawn, always** (round D2: "each block in view draws the line in the direction
of the child block … draw it always"). `blockBraid.referenceSegments` draws both of a block's
references: to the parent where it is placed on the trail, else as a STUB toward the older side at
the block's own place, ending one slot past the trail's deepest row with its far end faded to
nothing (row −1 in `BlockTier`). **A link is an S-CURVE** (D8: "start horizontal, curve, end
horizontal"): `blockBraid.sCurve`, a cubic whose control points lie along the trail only
(`LINK_BEND` × the run), sampled into `LINK_SAMPLES` segments at event time, its alpha eased from one
end's row weight to the other's per frame; at rest it draws at `BLOCK_LOOK.link` (dark 0.8, paper
0.92) in the blocks' cyan, IN the bloom layer (user, 2026-11-07: "add a bit of bloom" — its alpha is
what meters the glow). ⚠️ A link that needs both ends ON the trail draws only for a
selected block: the trail holds only the visible rows until a selection grows its reach. Both ends
must be READ facts, not both drawn — the stub is what keeps every reference on screen. A block whose
read has not landed states no references and draws none.

**A token block stands OVER its tile, laid out as the DAG blocks are, in a pane the DAG pane's height** (user,
2026-11-07: "identical to how they are laid out for $DAG, so vertical, no long horizontal" — it
superseded the on-the-tile nudge; 2026-11-08: the band was the DAG band's height, re-based on the tile,
and it climbed out of the chamber's frame while every block's line ran on to the floor, so the blocks
read as hung off the GLOBAL snapshots — "it attached to the global snapshots … not shown correctly"):
centred on the tile of the metagraph snapshot that accepted it, its fork's height in the band its pane
holds (`TOKEN_BRAID_HALF`) — the pane the DAG pane's own height, `BRAID_PANE_H` (user, 2026-11-20: "does
the vertical plane for metagraph transaction blocks have the same height as the hypergraph (DAG) plane?
looks smaller, should be same"; it was a quarter of it from 2026-11-08, and the user kept the full height
with a tall fork reaching up behind the register switch at the resting camera), `TOKEN_GAP` of clear room above the tile's top (`forkSpread` over
every token chain at once, the widest token fork fitted to that half — `_tokenBraidScale`, held as
`_braidScale` is), siblings at one height stepping aside along the trail by `TOKEN_STEP`, in the
lane's hue, opaque like the tile. The protocol's two steps are drawn once each: a seal line falls
STRAIGHT from each block to its tile (block → metagraph snapshot), and one line per block-carrying
tile falls on to its network's band (snapshot → global). The DAG braid keeps its floor-bound lines:
a DAG block is accepted straight into the global snapshot. A snapshot whose tile is not drawn puts no
block anywhere.

**Honesty (rule 10).** A block is drawn from the FEED's hashes, so a tick whose full read has not
landed, or failed (`blockReadMiss`), shows its blocks with no links; a link is drawn only from a
landed read (`referenceSegments`), its far end a placed parent or a fading stub. A landed block
with no parents is a data block and is not drawn. **A block has ONE resting look** (`BLOCK_LOOK.rest`;
design round D5, user on breathing the open tips: "don't"): the chamber states no tip state, so no
block breathes, and a block's only emphasis is the hover and the selection below. Nothing reads a
snapshot's `tips`.

**The marks' brightness is the snapshots' vocabulary**: `snapBright` (the ledger row's dim, boost
and back — a block is data) and `inkMix`/`inkPresence` with an ink floor on paper, joined to the
bloom layer; a token block is opaque and depth-writing like its tile, a DAG block glass like its bar.
A row is one object: blocks and each link END ask the trail's boundaries at their ROW's x (a block
offset along a tile grid must not fade apart from its tile; an end's row is handed in beside the
endpoints from the same `referenceSegments` walk), dissolve by zero-scale, and drop with
their slot's entry beat. Links are SOFT LINES (`objects/SoftLines.ts`, 2026-11-09 — user: "color/jagged artifacts for the lines
from certain angles … more with the bloom"): each segment a screen-space strip whose alpha falls off
linearly to 0 one DEVICE pixel from its centre, so a link carries a 1px line's light without the
beaded stair-step a GL line keeps even under the scene target's MSAA — the step a bloom haloes into a
crawling fringe. FXAA over the whole frame was tried and dropped the same day: it smeared every 1px
mark (the floor's ordinals, the dotted anchor lines). Positions at event time, alpha per segment end
per frame, ranged uploads, `glowBlend` on each ground. The silent stretch is one dashed `LineSegments` flush in the floor
between two rows' bars, plus a flat edge label ("1,364 snapshots · 4h", `relativeAge` — the app's one
short span) past 200 snapshots (`blockBraid.stretchLabel`, the one home for both stretches' words); flat, not a billboard, because the floor's text is flat everywhere.
**The live edge is the silent stretch growing at the front** (spec 2): in the LIVE window one more
stretch, the FRONT RUN, stands ahead of the lead row's bar (`FRONT_RUN_X0` to `FRONT_INK_X`) for the
globals since the newest block tick up to the live global, worded by the same rule. The Engine hands
the live global (`setLiveGlobal`, null for a pinned past window) before each refresh, so it is
rebuilt at event time on every live tick and its words grow with the silence. It rides the lead row
(`ledgerModel.frontRunAt`): whole at rest, and gone before its far end reaches the rim when the
rewind pushes the trail forward — never `frontAt`, which reads anything ahead of the lead as pushed
off. It sits in the strip `LiveEdge.ts` measured as crowded (the floor's name, the front rim), so
its words read faintly at the resting pose. **Over a PINNED PAST window the front claims no NOW**
(user, 2026-11-10): no front run and no live line (`LedgerView.setPastFront`, which the Engine hands
the clock while the held window's own `around` is set; the line's phase reads it beside `_frozen`),
and in their place ONE label at the run's own place — the window's AGE, its newest tick's age
in the app's one short span ("18h ago", `relativeAge`), words alone with no dash (`dash: false`) on
the stretch's `frontRunAt` ride. It STANDS UP at the head of the ordinal column, facing the camera,
larger and firmer than a row's ordinal (`FRONT_AGE_H`/`FRONT_AGE_OP`, `StretchItem.column`; user,
2026-11-10: "fix the age label") — lying flat in the front strip at the stretch's size it was a few
foreshortened pixels beside the rim and the floor's name. It is the chamber's one upright word,
because it is the one statement about the whole chamber rather than about a row. `blockBraid.frontMark` is the one decision —
run, age or nothing — and its test the spec; the label is re-laid at event time only when its words
change. The other two registers already claim nothing over a past window (`setFrozen`: the live
edge is off, and they draw no front run), so they carry no age label.

**The selection** is a slot under the tick, no focus rung and no pose (camera principle 2):
`blockSelectActions` pins the accepting global and commits the block; the same block releases it
alone. **A block is in exactly one snapshot**, so EVERY builder that pins a tick (the tick, a tile,
a band, a network inside a tick, the raw layer's arrival, the follow switch) releases a block of
another tick first, through `pickActions.releaseBlock` (the tile, band, network, arrival and follow
builders take the block as a REQUIRED argument, so no caller can forget it); resuming live releases
it whatever tick is shown. Hover rides `hoverBlock` (a block, not its tick) and previews only; the
explorer row, the Block card, RAW's row and the chamber pair on it (convention 9). The selection
rules are `src/engine/domain/CLAUDE.md`'s.

**Pinned by** `domain/blockBraid.test.ts` (`forkSpread`'s placement, its lattice and its prior, the
S-curve, every reference `referenceSegments` draws, the silent run), `src/data/blockWindow.test.ts`
(the source, when it continues, and a metagraph's window holding its own blocks only) and
`domain/pickActions.test.ts`'s block cases.

### The Data blocks register

The third register (D6, 2026-11-07 — user: "a 3rd option 'data blocks' which can visualize the DED
which would inherit the snapshot layout?" → "Threeway."). Its `REGISTER_CARGO` row says all of it:
`blocks: false, liveEdge: true, anchors: "striped"` — the Metagraph snapshots chamber (the same
source, ribbons, bands and live edge; its sheets striped, see *Each register wears its own sheet*) — and
`tiles: "all", marks: true`: **every anchored snapshot is drawn, and one that carried data blocks wears
the mark** (user, 2026-11-29, reversing 2026-11-07's "a metagraph that anchored but had no datablock …
don't show it": global snapshot 7439773 anchored six snapshots and none carried data, so the rail had
nothing to open while the callout counted two networks — one list per level, so the scene draws what
the explorer and the rail open). A tick whose read has not landed carries no mark yet (rule 10). The
explorer and the Metagraph card's pager read the same subjects (`REGISTER_SUBJECTS.data`); the measures
stay data-only (`REGISTER_MEASURES.data.dataOnly`), so a dataless tick reads 0 there. Data blocks have no
parents, so there is no braid and no link; nothing else in `update` branches on the register.

**Between Metagraph snapshots and Data blocks only the COLUMNS arrive** (user, 2026-11-23: "the
whole elements drop from the sky but in fact we could just drop the blocks on the snapshots, keep
the rest stable"). The two read one source and draw one chamber, so the Engine arms the whole beat
below only when the source changes (to or from Transaction blocks); entering Data blocks from
Metagraph snapshots it calls `LedgerView.beginDataArrival` instead, and the columns come down onto
snapshots that never moved (`DATA_ARRIVAL`: from above, growing in, their mist rising under them).
Leaving Data blocks the columns simply go.

**A register switch plays the arrival beat at its own tempo** (user, 2026-11-07: "when switching
modes within a view, I think we need a transition time as well, although shorter than the view in/out
animation"): the Engine arms `beginEntry(REGISTER_BEAT)` (`domain/entryBeat.ts`, 2.2 — the one beat,
~0.4–0.6 s instead of ~1.3 s) and releases it at once, since there is no choreography to wait out
inside a view; the tiles, bars and the block tier all ride the same `_entryDrop` / `_entryFade`.

**The mark is a COLUMN OF BLOCKS, one box per data block** (user, 2026-11-23: the marks "look kinda
flat, sitting right on top of the metagraph snapshots … give it some more vertical presence, like we
did for the DAG transactions"; `domain/dataMark.ts`: `DATA_STACK`, `dataStackBoxes`). Each box is a
cube `DATA_MARK.foot` of its tile's footprint wide, the boxes `DATA_STACK.gap` of a box apart, the
first lifted `DATA_MARK.lift` tile heights off the tile (6.5 since 2026-11-23, "they are too
close"; a tile is a thin slab, so 2.5 left a cube barely its own height up). A snapshot that carried three data
blocks is three boxes tall; more than `DATA_STACK.max` draws `max` (a labelled ceiling — the card
and the explorer state the number, as they state the count of updates). It was one box the tile's
own size from 2026-11-08, and a column of those slabs still read as flat.
One `InstancedMesh` (`_dataMarkMesh`, the tiles' own species: solid, normal-blended, depth-writing,
in the bloom set, not pickable — the tile under it answers the click). **Its pool is PACKED**: a
tile's boxes take the next slots (`si`), so `count` draws exactly the boxes standing this frame and
nothing past them needs zeroing; a tile the register does not draw writes none. **The column HOVERS OVER A MIST**
(`objects/LiftMist.ts`, `MIST_LOOK`; `DATA_HOVER`; user, 2026-11-23: "what about some levitating /
glow / mist from the snapshot instead of hard lines?"). One instanced SHEET per drawn column stands
on the tile and always faces the viewer (turned in the vertex shader): as wide as the tile at its
foot, narrowing to the block's width, soft right across, strongest where it leaves the tile and
gone before it reaches the block, a slow band drifting up it; the column's ink, added light on dark
and a thin wash on paper. It was a four-faced shell for an hour, and four faces read as four blades
with corners between them ("the mist has 4 corners, can we make it more smooth?"). Its proportions
are `DATA_MARK`'s, fractions of the tile, so one unit geometry serves every column at its tile's
size; its pool is packed like the boxes' (`li`). The column itself rides up
and down `DATA_HOVER.rise` of its tile's size, each on its own phase. Reduced motion holds both
still (`LedgerView.setStill`, from the Engine). A drawn tie was tried twice the same day — one
hairline up the middle (from 2026-11-09), then four from the tile's corners — and a drawn tie reads
as a strut: the block stood on a frame instead of hanging over its snapshot.
The row behind both numbers is resolved at event time
with the pick table (`_rebuildTilePicks` → `_dataRowOf`, the snapshot's own row in its tick's exact
read): `dataMarkCount` gates the tile (a mark only where the row says it carried data blocks) and
`dataStackBoxes` sizes the column; a tile whose read has not landed shows none (rule 10, never
guessed). The column wears its TILE's hue — identity on the active row, a hover and the committed
network's trail, the neutral trail elsewhere (user, 2026-11-23) — at the tile's own eased brightness lifted by
`DATA_MARK_GAIN` — so the dim, the focus, the boundary fades and the entry beat all reach it through
its tile — and a hovered data block lights its snapshot's whole column. A switch between the two
registers that read the same source re-lays the trail (`_refreshLedger`) rather than re-seating it;
only a switch to or from Transaction blocks changes the source and re-seats (`Engine`, the register
subscription).

**A DED box is BANDED BY ITS ORGANISATIONS** (2026-11-27, the data-submitters feature;
`domain/dataMark.ts`: `DATA_BANDS`, `dataBoxBands`): each data block's box stacks up to
`DATA_BANDS.max` sub-boxes, each its organisation's share of the block's attributed updates (busiest
first; past the ceiling the busiest `max − 1` and one unnamed remainder band), read off the exact row's
`dataBlockRows[bx].submitters`. Only an ORGANISATION network bands (`SUBMITTERS[id].kind`): Dor's
devices are counted, never broken down, and a block with no submitters draws as one plain box, as
before. The bands live in the same packed pool, grown to `META_TRAIL_MAX × DATA_BANDS.max`
(`DATA_POOL`); the per-box band count, start, share and interned organisation are resolved at event
time with the pick table (`_fillBands`), and each organisation's ink once per palette change and theme
flip (`_resolveOrgCols`), never per frame. **The colour is the column's own rule** (user's ruling: "own
hues, chamber rule"): down the neutral trail a banded box is one neutral column; on a LIT column — the
active row, a hover into it (its tile, its row, its data block, or `hoverSubmitter` naming an
organisation it holds), the committed network's trail — each band wears its organisation's scene ink
(`palette/submitterHue.submitterSceneHex`: the seven-strong palette's hue, the chamber's neutral
outside it and for the remainder). A hovered organisation's bands take the subject's full weight — still
through their tile's fades (rewind, horizon, view fade, entry beat), since the hover reaches every
column down the trail — and the other bands of its columns step back (`BAND_BACK`). The palette is plain data from the Engine
(`setSubmitterPalette`), published by `components/SubmitterPaletteBridge.tsx` (a React → Engine
channel, `components/publishChannelBoundary.test.ts`); the hover arrives as `setHoveredSubmitter`.

Pinned by `domain/dataMark.test.ts` (which snapshot is marked, how many boxes its column holds, how a
box is banded).

### The unlisted network

**`unlisted` is a first-class network with one home** (`src/data/unlisted.ts`): the module owns its
identity — **neutral gray in both lanes**, because no single identity can speak for a mixed set, so
none does — and its data, which reads like a listed network's (2026-10-08): its chains are POLLED
into `NetworkData.unlistedSnaps` and counted under `UNLISTED_ID` in the anchor index, and the
tick's exact read wins where it has landed (it also names a chain the hourly list has not caught).
A chain silent for `RETIRE_QUIET_DAYS` is re-checked hourly instead of every tick. It is
committable in every view with no stage note: hyper rests on the overview, geo's explorer says
"No nodes reported.", the ledger lights its lane and dims the rest.

`components/unlistedBoundary.test.ts` enforces the single home. Its two identity LITERALS sit one
file down in `src/data/unlistedId.ts`, a leaf with no imports, re-exported by `unlisted.ts` — the
only way network.ts and ledgerStory.ts can name the id without closing an import cycle back
through it (`src/data/noImportCycles.test.ts` keeps the graph acyclic).

⚠️ **AN INSTANCED MESH WHOSE INSTANCES MOVE MUST BE HANDED ITS BOUNDS** (2026-09-01), or picking
silently dies. three's `InstancedMesh.raycast` opens `if (this.boundingSphere === null)
this.computeBoundingSphere();` then rejects the ray against that sphere — **computed lazily, exactly
once, from whatever the instance matrices were on the FIRST raycast this mesh ever received, and never
invalidated.** Every pool here moves constantly (the view morph, the hyper structure flattening on a
commit, the hub orbits, the trail sliding a slot per tick), so the sphere goes stale immediately and
the ray is tested against where the instances USED to be; when it misses, the whole mesh returns before
a single per-instance test runs. `frustumCulled = false` does NOT help — that governs drawing, not
raycasting.

It is a SILENT failure, and it reached a user as "in hyper, click a metagraph, then its node spheres
don't select": the hub is a separate object and still picked, while the shared node mesh was skipped
wholesale, so the ray carried on to whichever pool's stale sphere still covered it and landed on
ANOTHER network's node — which is what `?clickdebug` showed, the committed filter and the picked node
naming two different networks. The fix at every site is `NodeFabric.openBounds`: bounds three cannot
reject with, so the early-out is a no-op and the accurate per-instance loop does the work. That loop is
O(count), but picking is EVENT-TIME only, whereas recomputing the sphere per frame would pay O(count)
every frame to serve the occasional click. `scene/instancedBounds.test.ts` pins it — and note its own
lesson: it must strip COMMENTS before counting, because the notes at these sites quote three's API and
a naive regex counted the prose, which let the test pass with the fix deliberately removed.

## Supply — the plant

`views/SupplyView.ts` draws `domain/plantLayout.ts`'s layout and decides none of it (spec:
`docs/superpowers/specs/2026-12-01-supply-view-design.md`). It implements `SceneView`, never writes its
root's `visible` (the Engine does, from `viewPolicy.show.supplyPlant`) and names no `Mode`.

- **It ENTERS in four steps, one after the other** (user, 2026-12-08: "load the view like others do",
  then "Drop the containers into the view, lay the pipes, fill the containers", then "Show the circles
  and text lines & legend as the last step"). On the plant's OWN clock from the boundary, where the
  Engine arms the begin/release pair (`entryBeatBoundary.test.ts` lists this view): (1) the VESSELS FALL
  INTO PLACE at once, while the camera flies in — each from `VESSEL_LIFT` vessel heights above, fading in
  on the shared fall (`entryBeat.entryStep`), column after column along the plant's long axis, each
  column's staked tank before its liquid one (`plantLayout.entryStarts`, `PLANT_ENTRY_STAG`). **ALL THE
  CONTAINERS FALL TOGETHER** (user, 2026-12-08: "draw all containers, then input pipes, then output pipes,
  then fills" — Foundation's staked tank fell on its own seconds after the rest): which staked tanks stand
  is a reading's to say (`tankOnStage`), so the fall waits until the plant's CAST is known (`setLevels`'
  `castKnown`, true from the first supply reading; a re-entry knows it at once), at most `CAST_WAIT_S`
  (4 s). Before any reading NO staked tank stands, Community's included (`Engine._plantShares`), and
  every liquid tank stands as its empty shell (rule 10); past the wait the shells fall alone and a staked
  tank a later reading brings falls in then (`Tank.onAt`). Measured on a cold load: the cast at ~3 s.
  (2) The PIPES LAY THEMSELVES once the camera has landed (`cameraRig.FLIGHT_DUR`, counted from the
  entry's start) and the last vessel stands, in TWO PHASES (user, same day: "draw the pipes first for
  issued, then for removed and they each their own timing"): the Issued side over `LAY_IN_S` (1.1 s), then
  the Removed side over `LAY_OUT_S` (0.8 s). Every pipe's glass is drawn up to a moving FRONT along the
  flow, with a glowing tip behind it — from Issued along the header and down each drop and along each
  staking pipe, then from each holder up its fee lane and on into Removed (the Removed side's rides are
  measured from where the Issued side ends, `pipeLay.laySegments`' `start`). `domain/pipeLay.ts` measures a point's distance as the earliest any bead ride through it has
  travelled there, baked once per layout into a per-vertex `aLay` (`SupplyView._bakeLay`, ~7 ms) that
  the shared glass shader discards past `uLay`. (3) Once the pipes are laid AND the choreography has
  released the beat, each tank's CONTENTS GROW UP FROM THE VESSEL'S BOTTOM to their level (eased out, the
  same column order). (4) Last, the LEGEND fades in over `LEGEND_S`: the names Issued and Removed with their
  clocks (the CIRCLES themselves arrive with their pipes, each as its side starts laying — `PORT_IN_S`;
  user, 2026-12-08: "first draw the related circle as well (not both at last)"), every sign and word, the rules, the measuring marks and their figures, the share tags (`_fades`
  rides the furniture alpha × this step; the vessels and pipes ride the furniture alpha alone), and the
  phone's DOM names with them (`SupplyView.wordsAlpha`, the layer's opacity, set by the Engine: the
  names rendered from the supply READINGS' keys and showed once the furniture faded in, so before the
  holders were read Community's name stood alone, before anything else — user: "this points to bad
  code"; `PlantLabels` now names every liquid tank of the roster and the scene's anchors decide). Then
  the beads flow. Until then NOTHING PICKS and NO BEAD IS RELEASED (`SupplyView.pickables`, `release`):
  a part not yet drawn answers no pointer, and a bead drawn at nothing would still arrive and restart
  Removed's clock (reduced motion stands everything at once and picks). Measured from a Geography switch: vessels 0–1.0 s after the boundary, pipes 1.4–2.5 s,
  contents 2.5–3.5 s, legend 3.5–4.0 s. The rise is the arrival's alone: the level it reaches is the
  measured one, and every later reading lands whole (rule 10). Reduced motion takes the fades alone:
  nothing falls, the pipes stand laid, nothing grows.
- **Its doors, all event-time.** `setLayout(feeNets)` builds the tanks, shelves, bracket pick slabs, pipes and valves
  for the listed networks' fee lines (re-called when the catalog's fee set changes); `setLevels(shares)`
  is the ONE door a tank's level goes through — a tank absent from the map is hidden, unpickable and
  unlabelled, `null` stands EMPTY (its shell only, acquiring), a measured zero is a PLATE (the film drawn
  muted) — except a STAKED tank, which at a measured zero leaves the stage with its valve pair
  (`plantLayout.tankOnStage`, user 2026-12-04; its slot on the shelf stays); `setEmphasis(sel, hover, filterNet)` resolves the subject and the filter's line;
  `release(events)` hands a global's events to the beads; `setUnbonding` feeds the staked
  tanks' unbonding band.
- **A level moves only when a reading lands** (rule 10): it is set, never eased toward a value nobody
  measured, and an event (a lock, a delegation) wakes a valve or pulses an outline but never moves a
  level. A share under the film's minimum is drawn at `FILM_MIN` and the readout states the real figure.
- **One scale, a full tank the WHOLE supply** (user, 2026-12-08: "scale to the whole supply", over
  2026-12-03's largest tank 90% full — that drew Community's 43% as a full tank beside its own "43.4%"
  tag, and the small holders it meant to lift were films either way): `levelOf(share)` is the share
  itself on both planes, and the
  MEASURING MARKS on each vessel's glass — a short arc across its front — mark each round step of $DAG
  on that scale (`scaleMarks(ledger)`: 1, 2 or 5 × a power of ten, at most 9 — "500M" … "3.5B", none
  within `SCALE_MARK_TOP` of the rim; none while the ledger is unread; a fixed pool of 9 per tank, `objects/ScaleMarks.ts`, placed in `setLevels`), each with its FIGURE as a patch of the vessel's own curved surface right of the arc (`MARK_TEXT`, nine shared textures written when the figures change; user, 2026-12-05: "instead of % on the container scales use the actual values", "smaller and in the scene on the curved surface"); lines
  behind the planes were removed, user 2026-12-03: "distracting"). The scale moves only when a reading lands. The
  plant draws NO transfers between groups (the transfer bus was removed, user 2026-12-05: "focus on the
  mint / fees, it logical that it can move between groups no need to show it"; a group's card still
  states the window's transfers).
- **Every tank is the same round GLASS VESSEL** (design round 1, user 2026-12-03: "glass and liquid",
  liquid variant C, container 3). An open cylinder standing in `TANK_SIZE`'s box (`w`/`d` are its
  diameter) on a base, a band around its rim; the glass is one unlit fresnel material (`vesselGlass`)
  that firms toward the sides, with its own numbers per ground (`PLANT_LOOK.glass*` / `glass*Paper`).
  LIQUID is the accent colour, translucent, under a paler surface disc; a STAKED tank holds the same
  amount FROZEN — the tone taken most of the way to pale (`frozen`), denser, no lid — so the two rows
  differ by substance. Its UNBONDING BAND at the top of the fill is the frozen tone halfway back to
  liquid (`thaw`; not drawn while that reading is absent or zero).
  A bracket DRAWS NOTHING of its own (its footprint went once the shelves stood, user 2026-12-03):
  its column, its name at the foot and an invisible pick slab are the bracket.
- **Plain light, frozen material** (user, 2026-12-03: "simple lights and it's the material (not all,
  just the staked ones) that should look frozen"). The plant's rig row (`SCENE_RIG.supply`) is neutral
  white, and the Engine blends it by the plant's presence like the other three lit views. Every
  vessel's glass takes a GLINT — a streak down the near wall from the rig's key direction, read across
  the vessel's axis (the one `keyDir` vector, by reference) — and the contents are glossy
  `MeshPhysicalMaterial` mirroring the chips' studio env. Only the STAKED CONTENTS are frozen: a
  near-white block under a clear coat, wearing a RIND (the glass's Fresnel material). The glass is
  the same clear glass on every vessel — procedural frost on the staked walls was built and removed
  the same day (user: "just looks dirty and distracts"). The base, band and lid are lit metal. The STAGE
  LIGHT is claimed for the subject TANK only (hovered, else committed; `STAGE_LIGHTS.supply`), at the
  tank's eased focus — a bracket, a pipe or the deck claims nothing.
- **The liquid sloshes; the stake does not** (user, 2026-12-03: "build the slosh"). A liquid tank's
  surface is a plane that TIPS — a damped spring per tank (`plantSlosh.SLOSH`, `sloshStep`), kicked by the camera's turn
  between frames and settling back level — written as one shared uniform into the fill, its surface
  disc and its rind (`sloshes` injects it into the stock materials). Only the SLOPE moves: the
  surface's mean height is the measured level throughout (rule 10), the slope is held inside the base
  and the rim, and reduced motion stands it level (`setStill`). The view's orbit is limited to match
  (`viewPolicy.maxPolarAngle` / `azimuthSpan`: never round the back; off a phone ~26° under level and ~83° to either side, user 2026-12-07: "i should be able to move the scene cam around more freely"), held by
  the Engine only while no flight or transition runs.
- **EVERY PIPE AND LINE IS AXIS-ALIGNED, ON SCREEN TOO** (user, 2026-12-07: "check all tubes and lines on
  normal and mobile, ensure they are perfectly horizontal or vertical"): the layouts' every segment is
  horizontal or vertical (audited, both plants, with and without networks), and the wide plant's camera
  rests LEVEL with a vertical LENS SHIFT (`cameraRig.plantFit` returns it, `viewPolicy.levelLens`, the
  Engine applies it with the sheet and gap shifts): a pitched camera leaned every vertical toward a
  vanishing point under the plant. The view from above is kept (`PLANT_RISE`, the camera's height over
  the plant's middle per unit of distance, the old ~15°). Measured on screen: 0px lean at 1268×812, the
  820×1180 tablet and the 390×844 phone (whose pose was already level). An orbit drag still tilts it.
  On a tablet the fit keeps clear of the two edge tabs (`gatherLayout.clearGapPx`).
- **THE WIDE PLANT IS FITTED TO THE RAIL GAP** (user, 2026-12-07: "fit the plant"; it ran under the
  explorer at 1268px): the resting pose keeps `FOCI.supply`'s axis, and `cameraRig.plantFit` solves the
  distance at which the plant's box (`SupplyView.fitBox`, `plantFit.plantFitBox` — tanks on their bases, the circles with their
  words, the signs; layout data) spans `PLANT_FIT` of the gap between the rails (`railGapPx`, the whole
  width on a tablet) and of the band between the bars, aimed at the box's middle height — History's
  species of fit, flown `dolly: false`. `viewPolicy.railGapCentre` moves the framing centre sideways to
  the gap's middle (a projection offset beside the sheet shift). The phone's tall plant keeps `supplyTall`.
- **THE PIPES LEAVE THE CIRCLES DOWNWARD, and the fees meet in a LEVEL COLLECTOR** (user, 2026-12-07:
  "if the pipes move down from the circles we'll win some space and have less angled pipes", then
  "make the collector horizontal with the t-junction pointing the 1 end upwards"). Issued stands over
  the delegators' drop: a FEED falls from its bottom to the mint header, the drop carries straight on
  down, and the header leaves the feed through a tee (`mint.header`'s own, lit through the feed piece,
  which serves every drop's tanks). Removed stands over the fee COLLECTOR (`plantLayout.feeCollector`,
  the one home for both plants): every fee line (and transfers) rises STRAIGHT into one horizontal
  pipe, capped at both ends, with no last bend, and a tee in its middle sends ONE neck straight up into
  Removed's bottom. In the wide plant the tee stands between Community and Metagraphs. On the phone
  Removed is fed from below the same way (no side neck), its tee standing as the wide plant's does,
  between Community's riser (the transfers') and Metagraphs' with `TEE_CLEAR` either side, so the
  networks' risers keep one pitch with no gap inside the bundle (user, same day: "do it like you do it
  for normal mode"); its clock stands BESIDE it like Issued's. In the wide plant the collector runs
  well over the mint header (`COLLECT_UP`, user, same day: "the fee pipes are quite short so animation is
  also short"), so the fee risers are long enough for their beads to read, and both circles rise with it. Exchanges came in with Removed. A lower
  resting camera (about 8°) was tried and turned down the same day; `FOCI.supply` keeps its pitch. Older
  passages below on the neck, the manifold and its tee describe the plant before this.
- **THE WIDE PLANT FLOWS ACROSS** (user, 2026-12-07: "I still prefer the horizontal issued -> removed
  flow where the pipes exit/enter horizontally on the normal mode (phone is fine vertically)"): Issued
  and Removed stand on ONE line `COLLECT_UP` over the deck; the mint header leaves Issued's SIDE and every
  drop (the delegators' too) leaves it through a tee, and the fee risers run straight up into a level
  collector that carries on into Removed's side (`plantLayout.feeCollectorAcross`: no tee, no neck).
  Exchanges stands at 15.5, clear of Removed. The phone keeps the collector with its tee and neck under
  Removed (the bullet above). **The transfers' riser TURNS into the collector** (user, same day: "transfer
  fees needs a curved element to meet the horizontal fee collector"): it is the collector's leftmost, so
  it ends in an ELBOW and the collector starts where that elbow ends (`ELBOW_REACH`, `elbowed`: open
  there, capped at Removed) instead of butting into a capped stub; `elbowSplit` lets a path's LAST leg be
  all elbow for it. A payer-less network's Community riser stands clear of that elbow (`FEE_COM_OFF`).
- **THE MINT'S RIDES TAKE THE SAME 3-SECOND TRIP** (user, 2026-12-08: "On normal mode, the issued
  bead animations is much slower than the fee output. On phone its fine"): the wide plant's mint rides
  run up to ~59 units against its fee lines' ~15, so at the fee pace an Issued bead took up to 11 s; the
  tall plant's two families are nearly one length. Every mint line (and the delegators' rides on along
  the staked row) rides at one multiple of the plant's pace (`beads.ridePace`, `BeadFlow.release`'s
  `pace`) that runs the longest of them in `FEE_TRIP_S` — ~3.8× in the wide plant, ~1 on the phone — so
  the delegators' beads still part together. The bullet below is the fee half of it.
- **ONE BEAD SPEED PER PLANT, from a 3-second fee trip** (user, 2026-12-07: the fee beads "take a long
  time to enter on phone while on normal they are a bit too quick, because the tubes are placed
  differently" → "Yes, 3sec"): `setLayout` sets the flow's pace (`beads.feePace`, `BeadFlow.setPace`) so a
  bead runs the plant's LONGEST fee ride (a Community variant left out) in `FEE_TRIP_S`, every pipe at
  that one speed, the pitch scaled so the time between beads holds. Measured: the wide plant ~15.5 units
  (the transfers' line) → ~5.1/s, from a fixed 8; the tall plant ~69 → ~23/s.
- **A fee line does NOT glow while a bead rides it** (user, 2026-12-07, the same day it was added:
  "its too much"): the bead is the event; the tube lights only for emphasis.
- **A fitting holds a little more fill than its pipe** (user, 2026-12-07: "give the connecting elements
  subtle bit of extra fill"): every tee sleeve and elbow adds `PLANT_LOOK.fit` to the glass body. A
  fitting draws in its PIPE'S material (so it lights and fades with the line), so the fill is a `uFill`
  uniform raised around the fitting's own draw (`onBeforeRender` / `onAfterRender` with
  `uniformsNeedUpdate`; `objects/PlantPipes.ts`'s `_fitting`), never a second material.
- **The boxed card is the emphasis when nothing is committed** (user, 2026-12-07: "Inflation should also
  highlight all tubes (works on card hover, but is lost after hover is gone)"; "Likewise, supply should
  (only) highlight all containers"): boxing Issued and removed makes the deck the subject (every line
  lit, unless a deck line is the commit); boxing the Supply card lights every tank and steps every pipe
  and circle back (`setEmphasis`'s `allTanks`). The Engine reads `boxedCard` for it, as the callout does.
- **Callouts fit beside the plant** (user, 2026-12-07: "check all callouts positions"): Issued and
  removed's label stands on the Issued circle (the plant's left, room on its right; the deck's own anchor,
  mid-line, put it under the right rail), and the holder framing stands the column left of the rail gap's
  middle by `calloutPlacement.calloutRoomShift` of the MEASURED band (`ChromeBounds`), so the label fits on
  its right (it ran 107px under the explorer). The leader is 56/78 app-wide (user: "make the callouts
  shorter in most cases"). **A callout reaches every part of its subject** (user, 2026-12-08: "draw the
  line to both issued & removed circle", "holders with both liquid and staked $DAG should be drawn to
  both containers"): `SupplyView.calloutLegs` hands `CalloutSync`'s multi-leader (Hypergraph's, the one
  species) its extra legs — Issued and removed's to the top of Removed, a holder's to each of its
  standing staked tanks (a group's, or a Team container's own). Layout data, read at event time.
  **A holder's legs meet each tank at its RIM'S SIDE** (user, 2026-12-08: "connect the line to the side
  of the top of container, too much going on already at the center"; `SupplyView._rimSide`), a group's
  on its rightmost standing liquid tank.
- **On the phone every branch into a tank is ONE length** (user, 2026-12-07: "the length of the vertical
  pipe section from its mainline should be the same for the liquid and staking containers"; the wide
  plant was left as it is — "fine like this"): `TALL.stub` (1.15) is a mint drop's run from the header to
  the liquid tank's side and a stub's from the delegators' channel to the staked tank's side, both
  measured to the side the level camera sees (a staked stub runs on behind it into the round wall). The
  mint header and Issued moved in to it (was 2.1 out).
- **NOTHING STANDS UNDER THE TANKS** (user, 2026-12-07: "Do we really need the plates and backwall? It
  looks distracting at times"): the pads, the uprights and the faint panes between them are gone. Each
  vessel stands on its own base (`plantLayout.TANK_BASE`, the one home for its size); its tag hangs
  `TAG.gap` under it (user, 2026-12-08: "the plates with % should keep a little distance from the line"),
  and each column's sign stands under its staked tags — Team's four columns by their containers' names,
  never "Team" (user, 2026-12-07: "mention the separate container names (like on phone)"). The columns'
  spacing says the groups; the staking pipe and the shared highlight join a column's two tanks. (Row
  words on hairline rules, a lock drawn before the Staked word, then a lock on each staked tag stood here
  from 2026-12-07 to 2026-12-08; the no-words bullet below is what replaced them.) The next bullet
  describes the plant before this.
- **A PAD stood under each group in each row, and two UPRIGHTS joined a group's pair** (user,
  2026-12-05: option D in the companion, over the long shelves and the back walls — "I'm not sure
  about showing the actual shelves and backpanels"). `plantLayout.shelves` is one slab per group per
  row (Team's runs under its three containers); pads of one row never
  touch, so the gaps say the groups. `plantLayout.posts` is two hairlines per holder group at the
  pads' back corners, staked pad to liquid pad — what ties the upper and lower tank of a column into
  one subject (the alignment, the lock and unstake pipes and the shared highlight tie them too).
  Furniture: never picked, never emphasised. Each group's sign is centred under its staked pad, and
  "Liquid" / "Staked" are named once, past the last pad of each row. A group with no stake keeps an
  empty staked pad: the place stands, the tank is not drawn.
- **A PHONE STANDS THE PLANT TALL** (user, 2026-12-05: "a more vertical option, would look better on
  phone" — then "B, metagraph are not staking so you can use a straight horizontal line"). ONE plant,
  TWO arrangements, both `plantLayout.layoutPlant(feeNets, arrangement)`: `wide` is the plant above,
  `tall` one ROW per container — liquid tank left, staked tank beside it, joined by its two level valve
  runs; Team's four rows, Community, Metagraphs, Exchanges. Pipes meet
  a tank's SIDE there. Mint stands top left and FEES TOP RIGHT, on one line (user, 2026-12-05: "Fees
  was also supposed to be at the top (right side)"): the mint header runs down outside the liquid
  column; the delegators' drop leaves the port sideways and runs down the CHANNEL, just left of the
  staked column and behind the valve runs, with a stub into each staked tank. Every network's fee line
  runs straight and level from the Metagraphs tank's side across its row — through the staked place
  Metagraphs never fill (same day: "Metagraphs won't stake, so use the space wisely and don't reserve
  room for future unexpected scenario") — and the lanes fan in to ONE collector that rises outside the
  staked column to Fees. Team's rows stand well apart. Community's lines leave low on its side
  and come down the channel, nested, the highest (the transfers') `TALL.lockClear` under the staking pipe
  leaving the same side (user, 2026-12-08: it overlapped it; the lines' step closes up with many networks). The view draws whatever the layout returns and knows no
  arrangement: sign places (`signs`) and label places (`labels`) are layout data too. The Engine picks
  by tier (`plantArrangement(breakpointOf(width))`), re-lays on a resize that crosses it
  (`_relayPlant`), and the tall plant has the view's one state-keyed pose (`FOCI.supplyTall`).
  `PlantLabels` hangs a phone's words BESIDE the tank (liquid left, staked right); the tall plant has no
  group signs, so every liquid tank says its name.
- **Mint and Fees each light their own side** (user, 2026-12-05). The deck is one subject with one card,
  and a SIDE rides its hover and its commit (`plantLayout.DeckSide`; `store.hoverPlantSide` /
  `plantSide`, the `plant` action's `side`): taken on the Mint port, the mint header or the deck's `in`
  frame it lights the mint's pipes and the tanks the mint pays into; on the Fees side the fee lines,
  the collector and the tanks the fees are paid from. No side is the whole deck, as a card's hover is.
- **A pipe stops at a tee's ends** (user, 2026-12-06): the glass is see-through, so a pipe running
  inside a fitting showed through it. Header pieces, stubs and each swept tube are cut where they
  meet a junction (`plantLayout.trimAtTees`), flush with the sleeve; the branch sleeve starts on the
  through sleeve's wall. The bead paths are not cut.
- **In the wide plant the staking pipe goes down first** (user, 2026-12-06): Mint stands left of Team's
  pads, the delegators' drop is the header's first — straight down outside the pads — and the staked
  row's header runs right under the liquid pads to every staked tank. Passages here that bring that
  drop down between Team and Community describe the plant before this.
- **On a phone the plant's pitch is locked, and a finger slides it** (user, 2026-12-05; phone only
  since 2026-12-06 — tablet and desktop orbit freely inside the view's limits). `viewPolicy.pitchLocked`:
  the Engine pins both polar limits to the pitch the pose rests at, so a drag turns the plant sideways
  only (inside `azimuthSpan`); a solo touch drag's vertical travel moves the camera and its look-at up
  or down together, inside the plant's own height (`cameraRig.panRise`, `SupplyView.heightSpan`). The
  next pose flight takes the camera back. **The lock keeps a little tilt** (user, 2026-12-08: "on phone
  allow for a bit of vertical camera movement"): the polar limits stand `viewPolicy.PITCH_PLAY` (~10°)
  either side of the resting pitch, and the finger's slide stays as it is. **A holder commit frames
  the holder's ROW on the phone too** (same day: "the camera does not zoom on the container when a
  holder is selected"): `supplyHolder` fits `holderBox` — the row's standing tanks, the name beside the
  liquid tank, its tag — level (`rise` 0) at `cameraRig.HOLDER_FIT_TALL`, so every holder stands at one
  zoom.
- **THE BRIDGE IS TEAM'S FOURTH CONTAINER** (user, 2026-12-05: "The bridge is also owned by the team? I
  think we should add it to the right on their shelf" — "yes moveit"). It stands at the right end of
  Team's pads (Treasury, Stardust, Team Foundation, Bridge), under the mint header with no drop of its
  own; there is no Bridge group, bracket or sign, and its balance counts in Team's total. The columns
  now read Team · Community · Metagraphs, then past Fees Exchanges. Passages in this file
  that place Bridge beside Exchanges, or name five holder groups, describe the plant before this.
- **Where one tube becomes two, the bead parts too** (user, 2026-12-05). `plantLayout.branches` names
  one ride per staked tank for the delegators' drop (`RideId`): the drop's own bead path, on along the
  staked header and down that tank's stub. The view releases one bead on every STANDING tank's ride at
  once, so they travel as one and part at each tee. Every pipe but a fee line is the structural ink —
  the staking pipes wore a paler frost until the same day ("the same color as the rest").
- **Fee lines have two paths.** A listed network's line runs from the deck to the burn header in its
  identity hue; while its owner wallet is unread, a second line (`communityLine`) rises from Community
  along the same lane for the beads of a payer-less network. The unlisted networks share one line
  (`UNLISTED_FEE_LINE`), which rises from the METAGRAPHS tank with the listed ones (user, 2026-12-04:
  "place unlisted network fees onto the metagraphs container"; it has no Community variant); the
  transfers' line is `fee.transfers`, from Community. **Community's in and out stand apart** (same
  round: its output "should not start from same place as input"): the validators' drop lands left
  of the tank top's centre, the lines leaving Community start right of it (`plantLayout`'s
  `PORT_SIDE`). **Community stands LEFT of Metagraphs** (same day: "switch the containers of
  community and metagraph … and their pipes"), so the fee stack rises beside Output; the explorer
  keeps its own order. A hairline is a poor ray target, so each
  pipe carries an invisible thicker PICK PROXY per segment.
- **A container lights its pipes** (user, 2026-12-05: "when we hover a container, highlight it and also
  its pipes while dimming the others", on hover and on select). `plantLayout.pipeTanks` names the tanks
  a pipe starts or ends on, `tankOfSubject` which tanks are the subject's, and `pipeLit(pipe, subject,
  standing)` is the one rule (tested): a pipe is lit when it is the subject, one of the subject group's
  own lines, or runs to one of the subject's tanks that STANDS (a staked tank at zero is off the stage,
  so the delegators' drop is not that group's). Every other tank and pipe keeps `1 − back` of its
  presence (`FOCUS_ROWS.supply.back`, 0.85; on paper `PLANT_LOOK.backPaper` 0.75 of it, so an unlit unit
  keeps ~0.36 — user, 2026-12-08: "reduce the fade/dim effect a bit in light mode"). **The highlight is the tube's BODY, not its opacity** (same
  day: "you only dim or also highlight?" — a pipe rests at 0.8 opacity, so the boost had no room): a lit
  pipe's glass fills with its colour (`PLANT_LOOK.tubeLit` × focus on `uBody`). A valve run stands
  awake while it is the subject's (its focus overrides `idle`). Each piece of the staked row's header
  and each stub wears its OWN glass and is lit with the tanks it `serves`, not with the whole drop.
  The beads ride their pipe's presence. Shelves, walls and signs do not answer.
- **The columns' order: Team, Community, Metagraphs — then, past Fees, Exchanges and Bridge** (user,
  2026-12-05, two rounds: "Bridge & exchange don't get mints", then should they "sit somewhere else, so
  it does not visually imply that its affected by either mints or fees"). The deck — Mint, the mint
  header, the fee lanes, Fees — spans only the holders the mint pays or whose fees leave; the Fees
  terminal stands right after Metagraphs, and Exchanges and Bridge stand right of it, a gap away, with
  no pipe over them. They stay on shelves of their own (they hold
  liquid $DAG, can stake and take part in transfers). The delegators' drop comes down between Team and
  Community. The explorer keeps its own order. **The mint header is drawn in PIECES** (`layout.pieces`, cut at every
  drop; same day: under a Team container "the top tube extends too long"): a piece serves the tanks of
  the drops beyond it and is lit with them, so under Treasury the header is lit from Mint to Treasury's
  drop and no further.
- **Locked is NOT in the scene** (user, 2026-12-06, option C of three, after "it looks disconnected and
  off in the scene as a container": "leave the scene, its still shows in the supply vitals and we'll
  mention it in the cards as well once we do a design pass there"). It stood past Exchanges as a frozen
  tank with a padlock (`makeLockSign`, deleted); no pipe ever reached it, since the protocol moves
  nothing in or out. It keeps its bracket, reading and the vitals' Supply cell — and since 2026-12-07
  nothing else (user: "No holder card for protocol (nothing to show on screen). Vitals is enough"): no
  explorer row, card or commit (`isPlantSubject`). The wide plant is re-centred on its axis without it
  (`plantLayout.WIDE_SHIFT`, one shift on the x tables — the camera keeps looking at x = 0).
- **The filter lights its line.** `feeLineOfNet` maps the committed network to its line and
  `feeLineDimmed` (both `plantLayout`, tested) says which pipes step back by the row's `dim`: only the
  OTHER fee lines; tanks, mint pipes and valves never answer the filter.
- **Valves.** Every lock/payout run stands DIM (`PLANT_LOOK.idle`) while idle, wakes while beads ride it
  or within `wakeS` of a release, and eases at the shared rate. A payout run carries the snapshot's own unlocks and unstake
  reward payments (2026-12-05), so it needs no queue and has no no-signal look. Reduced motion releases nothing.
- **Pipes are GLASS TUBES, and a bead is one EVENT** (user, 2026-12-03). Each pipe draws the vessels'
  own glass (`vesselGlass`, no glint) as ONE tube swept along its path with every bend ROUNDED
  (`plantLayout.roundPath`, `PIPE_BEND`; user, 2026-12-05: cylinders meeting at a corner read as "two straight lines
  attached to each other"). **ONE bend for every pipe** (user, 2026-12-06: "make the pipe curve a bit more
  angular for the fee pipes; also keep it consistent across the scene"). **A right-angle turn wears an ELBOW
  fitting** (same day, option A: a swept tube's inner wall turns far tighter than its outer one, and
  neighbouring lanes' bends did not nest): `plantLayout.elbowSplit` cuts a path at every turn of
  `ELBOW_TURN` (80°) or more into straight runs and elbows; an elbow is a short sleeve at the fittings' one
  radius (`FITTING_R`, the tee's too) bent at `PIPE_BEND` 0.2, so a pipe's corner reads as a part, not a
  curve. A gentler turn stays inside its run and is rounded there ("only use it for 90% angles"). The bead
  paths are not cut. **Where a pipe SPLITS it wears a TEE** (`layout.tees`: a sleeve round the through pipe and
  one round the branch, `PlantPipes.TEE`; same day: "when tube splits, shouldn't you use a t-junction instead?") — the mint
  drops off the header, the staked row's stubs; the header's LAST drop is the header turning, so it is a bend.
  **A bead rides the whole way** (`layout.beadPaths`): a mint drop's leaves the Input, runs the header and turns down its
  own drop; a fee line's runs its lane and on through the neck into the Output; the two headers release no bead of their own.
  (`PLANT_LOOK.tubeBody` / `tubeRim` and their paper pair, `tubeR`; one material per pipe on the
  pipe's opacity and hue). A lit translucent tube with joint balls was built first and read "fuzzy".
  A pipe has no axis line; its opacity is a field the frame writes. `release` puts ONE
  uniform bead on a pipe per event with an amount — beads sized by power of ten were built and
  removed (a log scale nobody reads as one); amounts are the cards'.
- **The fee lanes STACK over the burn header and NEST** (user, same day: "don't put pipes behind each
  other but on top so that they can all be seen from our camera angle"). One height per line in the
  header's own plane (`plantLayout`'s `FEE_DY_MIN` / `FEE_DY`); a higher lane's riser stands further
  left and its drop lands further right than every lane under it, so no line crosses another, and
  the transfers' line, rising from Community left of the stack, takes the HIGHEST lane and passes
  over every network's riser; the unlisted networks' takes the lowest. The deck's out frame reaches over the
  stack. A payer-less network's Community variant keeps its lane and so can cross lower runs.
  **The lanes meet in a MANIFOLD** (user, 2026-12-06: "instead of curving all into 1, why not each to
  1 tube at 90% to gather all then t-junction to the fees circle?"): `plantLayout.feeManifold` (both
  arrangements) stands one upright collector at the fittings' radius just before Fees, every lane runs
  level into its side, and `burn.header` is the neck leaving its middle in a T to the port. The lanes'
  risers stand at least a tube and a gap apart (`FEE_RISE`). A bead runs its lane, the collector to the
  middle and the neck. **Closed at both ends, and the neck leaves by a REAL TEE** (same day: "should have
  top and bottom closed, and use an actual t-junction for the outgoing line"): the collector is two capped
  pieces meeting at a `layout.tees` fitting (`capped`, a disc of the tube's glass at each far end), and
  that tee is `wide` — a size up (`TEE.wide`), since a sleeve the collector's own width read as the pipe.
- **INPUT and OUTPUT are GLASS PORTS on one line** (user, 2026-12-04, option B in the companion: the
  words on the pointed plates were "hard to read", the two ends "need attention"; the plates had
  replaced a pump box and a flare cone on 2026-12-03). `plantLayout.terminals` places two round ports
  (`IO_PORT`) at one height, each touching its pipe's end: the mint header's, which is the fee lanes'
  MIDDLE (`ioY`), the manifold's middle. A port is a film of glass, a dim
  rim and a hub (`objects/PlantPorts.ts`, `PORT`); both pick the deck. **Input's rim IS the epoch
  clock**: it fills clockwise from the top as the epoch runs out (a draw range, `setEpochClock` —
  the Engine's `_syncPlantClock` hands it `epochClock` over the settled window, the fold the label
  reads) and stands empty unmeasured. **Output's rim lights when a fee lands**
  (`feeLanded`, from `_releaseSupply`). The names are signs over the ports (`PlantSign`); under each
  port `PlantLabels` writes what flows and its clock ("Mint / Epoch N", "Fees / last N seconds ago",
  `IoId` anchors). The word "burn" is identifiers-only: the source read (`src/data/CLAUDE.md`, "The
  supply") found no burn operation.
- **The delegators' drop lands on the STAKED ROW'S HEADER** (user, 2026-12-03: the drop "goes down
  through the top layer into nowhere"): `plantLayout.stubs` is a header just over the staked tanks
  and a stub into each, drawn in the drop's own material, that no bead rides. Each piece names the
  staked tanks it `serves` — a stub its own tank, a header piece every tank at its far end and
  beyond — and `setLevels` draws a piece only while one of them stands (user, 2026-12-04: "hide the
  stub when its tank is hidden"), so the header reaches the outermost standing tank and no further.
  The beads end where the drop meets the header: the reward is the staked tanks', and its split
  between them is not read, so no bead picks a tank. **In the wide plant a stub enters
  `STAKED_STUB_DX` left of its column's middle** (user, 2026-12-08: "move the entry point a bit to the
  left so that it does not overlap with the pipe connecting to its liquid container"), clear of the
  staking pipe on the middle and inside the rim; the tees, the header's cuts and the delegators' rides
  follow it. The phone's stubs already meet the tank's side at another height than the staking pipe.
- **Beads.** `domain/beads.ts`'s `BeadFlow` is the simulation (lanes per pipe segment, so beads on
  disjoint bus segments never serialise; a FIFO for beads waiting for a
  slot; never a dropped bead) and `objects/BeadPool.ts` draws it: ONE `InstancedMesh`, a fixed pool,
  every drawn slot written or zero-scaled each frame (rule 5), ranged uploads, bounds handed open,
  in the bloom set, not a pick target (a bead is not a subject — its pipe is).
- **The readouts are DOM** (`components/PlantLabels.tsx` renders the words, `src/engine/PlantLabelSync.ts`
  places them): the History planes' split again — the view derives world anchors
  (`SupplyView.labelAnchors`), the sync projects them per frame with an idle skip and no store import,
  React never re-renders for a camera move.
- **The plant's three clocks are DOM too** (user, 2026-12-04: the flows are not continuous, so "show
  some sort of timer, countdown or similar"; then "count/show the epoch + a bar filling" and
  "snapshots don't come from input"). Under INPUT the epoch's number; the ring that closes as the
  epoch runs out is the port's own rim (above; the mint is paid once per epoch; the fill uses the
  epoch's length timed start to start over the window's own reads, `supplyStaking.epochClock`). Under
  OUTPUT "last N seconds ago" counting up from the last fee read — fees have no schedule, so Output
  never counts down (`supplyWindow.lastFeeAt`); the port's rim lights when one lands. No "Next unstake" line
  stands in the scene or on a valve's hover card (user, 2026-12-05: unrelated to the mint and the
  fees and too rare to draw; the unbonding queue is the cards' — never "payout" on screen, the word
  survives in identifiers). No snapshot
  tick: a snapshot is the whole network's event, not the plant's.
- **The amounts are the hover card's and the callout's, not the scene's** (user, 2026-12-04: "lots
  of texts hovering around … callouts … only show text for focused sections"). Off a phone a tank's
  label states only "reading…" or "readings disagree"; the scene at rest keeps
  the groups' and the shelves' names and the two terminals. **The groups' and shelves' names are
  SIGNS in the scene** (`objects/PlantSign.ts`, user 2026-12-04: as DOM they "look too detached and
  attract too much attention"): upright canvas-texture planes in the plant's own plane, a group's
  under the staked shelf's front edge, a shelf's past its right end, tinted `labelInk` and faded with
  the furniture. The groups' shares are the explorer's and the hover card's, no longer the scene's. The hover card
  states a tank's amount and share and a group's holdings; the SUBJECT CALLOUT (`viewPolicy.callout`,
  the app's one species) names the BOXED card's subject — a container on its liquid tank, a group
  over its liquid tanks, Input and output on the deck (`SupplyView.calloutAnchor`, layout data) —
  and one home, `src/data/plantFigures.ts`, words the figures for both. A phone has neither, so
  there the labels below stand as written.
- **On a phone: each fact once, in a fixed place, the rest on hover** (user, 2026-12-03: the labels "make it very
  busy and they often overlap"). A tank's label hangs under the FRONT EDGE of its shelf (below the
  tank, clear of the pipes and the deck's title) and states its AMOUNT alone — its level already draws
  the share, and a measured zero says nothing at rest. The column's name and its share (muted) stand
  at the bracket's foot, under the staked row's amounts; the deck carries no name in the scene (user, 2026-12-04) — its Input and Output terminals name it; one card and one explorer row, "Input and output", cover both (the `deck` bracket). A committed container lights its liquid tank and its group's staked tank (`containerStakeOf`). **Team's slab picks nothing** (user, 2026-12-07: "no 'team' grouping at all"): `isPlantSubject` keeps it out of the pick list, so only its containers answer the pointer. **The staked row stands lower** (`plantLayout` `STK_Y` −1.6: a unit on 2026-12-07, the delegators' header "sits way to close" to the staked tanks; 0.6 more on 2026-12-08 with the header, `STAKED_HEADER_Y` 4.85, so the liquid row's share tags stand clear of it — "the plates with % should stay clear of the horizontal stake pipe"). Team's
  liquid tanks are said short on the scene (`plantNames.plantSceneName`: "Stardust", "Foundation"; the
  cards, the hover card and the callout keep the full names). **A scene word names its tank, never the
  emphasis** (user, 2026-12-08: "Stardust becomes Stardust Collective" on a highlight → "structural
  fix"): the phone's names read no hover or selection channel (`components/PlantLabels.test.ts`), so a
  highlight lights a tank and never rewrites its words.
- **One staking pipe per container, and the staked side** (user, 2026-12-06): `lock.<t>` is the one
  tube between a liquid tank and its staked tank, on the column's middle; an unstake rides it backwards (`PlantLayout.reverse`).
  A staked tank emphasises on `PlantSide` `"staked"`: its staked tank, the delegators' line into it and
  its staking pipe, nothing else. Its STAKING PIPE emphasises on `"valve"` (user, 2026-12-06: "should
  only highlight that tube and the containers"): the pipe, its liquid tank and its staked tank
  (`isHolderSide` is the one test for either). A MINT LINE lights itself and the tanks it pays into
  (a drop its recipient, the delegators' line every staked tank); the staked row's header pieces carry
  pick proxies, so the whole mint-to-staking line hovers as one (they were dead to the pointer). The staked row's header reads as ONE pipe: a plain length fills
  a tee whose tank is off the stage, and a tee's through sleeve lights with the line (`litBy`). A faint
  pane (`PLANT_LOOK.wall`) stands between each group's uprights so the frame is not a wireframe.
  The line's LAST standing tank takes a rounded bend, not a tee (a tee stands only while a tank beyond
  it does), and the staking pipe is centred on its column.
- **One bead colour; the Fees port wears the fee's network** (user, 2026-12-06): every bead is $DAG,
  so every bead is the structure ink, and a fee line's network is its pipe's colour. A fee bead
  reaching the port lights its rim and face in that hue for `PORT.flashS`.
- **A bead entering a tank lights it** (user, 2026-12-06: "same principle as when it hits the fees
  circle"): `plantLayout.rideEnd` names the tank a ride ends in (a drop's recipient, a delegators' ride's
  staked tank, a stake's staked tank, an unstake's liquid tank; none for a fee line), and the tank's rim,
  outline and grazing glass lift by `PLANT_LOOK.arrive` (the focus's own size) and fade over
  `PORT.flashS`. The vessel, never its contents — the focus rule.
- **The two clocks are scene signs** (user, 2026-12-06: "we use css/html for the popovers, anchors
  etc"): "Epoch N" at Issued and "N seconds ago" at Removed are `makeLiveSign`s, redrawn only when
  their words change. DOM stays for hover cards, callouts and the phone's tank labels. Where they stand
  is the next bullets'.
- **The focus lights the vessel, never its contents** (user, 2026-12-06: the contents "gets too
  bright"): a tank's rims, base, band and lid rise by `PLANT_LOOK.ring`, its glass rim by `shine`; the
  fill keeps its resting glow. Dark lifts less than paper (`ring`/`shine` 1.5/1 against
  `ringPaper`/`shinePaper` 2.2/1.4; user, 2026-12-07: "In dark mode, the highlight is a little bit too
  bright") — on dark the lift is emitted light and blooms.
- **On a phone the fee lines meet only at Fees** (user, 2026-12-06): each lane rises on its own riser
  outside the staked column and runs level into the manifold just before the port; the phone camera is
  level, so every vertical stays vertical on screen.
- **A bead leaves a trail in its pipe's colour** (user, 2026-12-06: "Give each bead a trail based on
  the metagraph color"): `BEAD_LOOK.trail` marks behind each bead along its own path, shrinking and
  fading, in the pipe's colour — a fee line's network, the structure ink elsewhere. The bead itself
  stays the ink.
- **Mint's epoch fill reads at a glance** (user, 2026-12-06: "hard to see, needs a bit more design /
  contrast"): a wider rim (`PORT.arcT`) over a fainter track, the face filling behind it as a sector
  (`pie`), and a glowing head at the leading edge — the one part in the bloom set, so a nearly full
  epoch does not wash into one blob.
- **Fees answers in the same instrument** (user, 2026-12-06: "same outer ring width and color that when
  ever a bead arrives, also good contrast like you fixed for the mint"): a landing fee lights the
  same wide rim whole in its network's colour, over a faint face (`PORT.pie`). **It holds full and goes
  out, no fade** (same day: "drop the fade to make it more pop").
- **The Fees clock counts from the last ARRIVAL** (user, 2026-12-06: "should go to 0", chosen over the
  fee's on-chain age): a fee is replayed once its snapshot is read, so its bead arrives ~15 s after the
  fee was paid. The sign states the paid time only until the first bead arrives; from then on each
  arrival (or, with motion reduced, each fee landing) restarts it at "0 seconds ago", and a read
  landing ahead of its bead never moves it.
- **Every tank wears a panel** (user, 2026-12-06: "a front panel to each place to show the amount +
  percentage in 3d scene? Phone and normal mode", on the base's front): in the wide plant a tag
  (`TAG`, `PlantLayout.tags`) hangs from each pad's front edge — a faint plate with a hairline edge, the
  SHARE alone, one smaller line (user, same day: "don't show size because its on the container
  measurement already"; `TAG` 1.7 → 1.0; a plate with no share states its reading state) (`makePanel` / `setPanelText`, words from `supplyStocks.panelWords`, the one
  reading the levels are drawn from), "reading…" and "readings disagree" alike; the foot signs stand
  under the tags. The phone's tall plant hangs none (at its scale the words stood ~7px and a tag met
  the next row's tank): there the same words stand beside each tank with its name (`PlantLabels`).

## The History view's ground

`views/TrendsView.ts` is the ONLY thing History draws in WebGL, and it is one level plane: the DOT
FLOOR under the deck (`DOT_FLOOR`; "The finish" below has its design). The view's content is DOM
(`components/TrendStack.tsx`, placed per frame by the engine's `TrendStackSync`), so the canvas under
it is empty by design — and empty is the problem. A composited DOM layer carries no depth cues of its
own, so with nothing behind them five planes read as five unrelated cards rather than as one stack
receding into history. The floor is that depth axis made visible.

Four decisions are recorded in the file's header and worth knowing before touching it:

- **It is furniture.** Its colours are set on a theme flip or a change of deck and there is no
  `update(dt)`; per frame it takes the transition's furniture alpha through the shared `FadeSet`,
  and `face(count, dt, phone)` — which sets the floor's height under the deck's eased stagger
  centre, hides it under a scope with no card, and returns early while its inputs hold still. Its
  root's `visible` is the Engine's, from `viewPolicy.show.trendGround` (rule 6).
- **It is not a shadow under each card.** One soft band per slot was the first ground, in several
  colours and positions, and it read as a smudge under a crisp DOM card each time. A chart plane
  composites in front of the canvas whatever the depth buffer says, and the planes are opaque
  cards — so any 3D mark in this view is only ever seen beside and below the deck. The floor's
  drop is a fraction of the card's own height (`planeFormat(...).worldH`, per tier), so enlarging
  a card moves the floor with it.
- **The floor is LEVEL and has no lines in depth.** The deck's up-stagger is smaller than a card's
  own height, so a floor rising with the stack would run through the plot in front of it; lines
  along the depth axis converge as hard diagonals across the front chart.
- **The time cursor is NOT here.** One WebGL quad spanning the stack cannot line up with five
  differently placed, differently scaled recharts plot areas, so the mark would miss its bucket on
  four planes out of five — a cursor that misstates the data (rule 10). It is drawn per plane, in the
  plane's own coordinate system, by the chart that owns the scale.

## Uploads are ranged, pools draw their count

**A pooled attribute uploads only the slots written** (perf review, 2026-11-07, applied the same
day). three uploads a `BufferAttribute` WHOLE when it has no update range, and every pool here is
sized for its cap (6,000 tiles, 1,200 links) while drawing a few dozen — so the chamber shipped
~1 MB a frame doing nothing. Every per-frame or event-time write to a pooled attribute now adds its
range before the flag (`clearUpdateRanges(); addUpdateRange(0, n × itemSize); needsUpdate = true` —
three clears the range after each upload, so the flag re-adds it every time): the lane tiles and the
data marks (`LedgerView`), the two block tiers' matrices, colours and link buffers (`BlockTier`), the
silent stretch's positions, distances and alphas (`SilentStretch`, whose line distances are a
preallocated attribute written at rebuild — `computeLineDistances` allocated a fresh one per rebuild).
A pool at zero twice in a row uploads nothing. **And a pool DRAWS its `count`**: the data marks draw
the tiles drawn in the Data blocks register and none elsewhere (`_dataMarkMesh.count = markTo` — the
pool's 6,000 zero-scaled boxes were 45% of the chamber's submitted triangles in every register).
Measured after: Transaction blocks 2 KB a pass against ~1 MB, one 50 ms task per 10 s against ten of
113–236 ms (the RAW blocks table re-rendering while hidden — it mounts only while the layer is up
now). The block tier REBUILDS ONCE PER FRAME (`_tierDirty`, set by `setBlockReads`, run at the top
of `update`): a landing exact read reached it three ways. The window REFOLDS only when a tick IN it
changed (`BlockWindowBridge`'s `foldSig`). `CalloutSync` resolves the Snapshots view's label
subjects once per `sync` into reused structs. The Engine's three feed listeners come off with it and
it disposes the chamber (dev: a recreated Engine used to leave the old one's handlers running).

## The instance audit (dev only)

`scene/instanceAudit.ts` + `Engine._auditPass` sweep what the frame ACTUALLY wrote into the node
fabric's instanced buffers, and report a corrupt slot as a console error naming the mesh and index.

It exists because this directory is the app's largest untested surface and its bugs are silent by
nature: measured 2026-08-31, `scene/` is ~8,400 lines at a ~0.03 test ratio with a HIGHER branch
density than pure `domain/` (6.6 vs 5.4 decisions per 100 lines). That is not neglect — these
modules write GPU buffers, so their correctness is pixels and no unit test can see them — but it is
why a defect survives here: a single NaN entering a transform renders as an object silently
VANISHING, which looks exactly like a node that legitimately left the set.

Two checks, both about that one failure: non-finite values in a matrix or instance colour, and
finite-but-absurd coordinates (drawn, but nowhere the camera goes). Cheap by construction — every
15th frame, one mesh per sweep in rotation, findings capped, and each distinct problem reported
ONCE per session rather than once per frame. Dev, or `?audit` in any build (the `?stats` idiom).

⚠️ **It finds corruption, not omission.** "Every instanced slot is written or zero-scaled every
frame" is a real discipline here, but proving it needs the WRITE PATH instrumented — in the buffer,
an unwritten slot and a deliberately zero-scaled one are the same bytes. The audit reads buffers
only and stays honest about that limit; don't cite it as enforcing the write rule.

`Globe.auditMeshes()` is the one accessor it uses, deliberately narrow: the audit needs to READ four
buffers, not to reach `fabric`, and keeping that distinction is what stops a dev-only check from
becoming a public seam into the node pool.

## The overlay layer — scene text that must not bloom

`SceneContext`'s `OVERLAY_LAYER` (2026-09-28) is the third render path beside the main chain and
the paper selective-bloom mark pass (`BLOOM_LAYER`). A member joins with `joinOverlay` (and leaves
with `leaveOverlay` when disposed): `layers.set` takes it off layer 0, so NO composer pass sees it,
and `renderFrame` draws the layer in one plain render onto the finished frame — no clear, depth
cleared, background nulled, every field restored — and skips the render when no member is showing.
It exists so scene text can sit outside the composer altogether (user: "I don't want the text to
bloom", on the gather legend; the dark bloom was a whole-frame pass then). Two costs make membership
opt-in, one mark at a time: a member draws OVER everything (right for a legend above the staging
grids, wrong for most marks), and it goes around the OutputPass's tone map, so it sets
`toneMapped = false`. Its one member today is the gather legend (`Globe._rebuildGatherLabels`).

## The finish — antialiasing, bloom by membership, the backdrop pool, the dither, face shading, the floor mirror

What belongs to the frame rather than to a view (2026-11-22, user: "ignore what I decided
in the past, make it looks more refined" — which lifted the earlier no-MSAA and flat-void decisions).

**The scene target is multisampled** (`SceneContext`, `msaa`): the composer's own targets carry the
samples — 4 at a pixel ratio ≤ 1.5, 2 above — and the renderer's `antialias` stays false, because only
the final quad reaches the default framebuffer. It smooths geometry edges (coast walls, chips, tiles)
and softens GL lines; the analytic strips (`SoftLines`, the ribbon linings) stay, since a few samples
do not resolve a 1px mark. ⚠️ Measured on a desktop GPU only, where the whole frame is under 1 ms
either way; a phone or tablet's cost is unmeasured.

⚠️ **The mark pass sees no LAMP.** three applies a camera's layer mask to lights as well as
meshes, and neither the rig nor the stage light is on `BLOOM_LAYER`/`GLOW_LAYER`, so a member is
blurred as its emissive and environment alone. The lit frame still shows the stage light's wash on
a node; the halo around it no longer grows with the lamp. Putting the lights on the layers is the
lever if a claim should bloom.

**Dark blooms by MEMBERSHIP, like paper** (`SceneContext.renderFrame`): no whole-frame highpass sits
in the chain. The mark pass draws `BLOOM_LAYER` plus, on dark only, `GLOW_LAYER` (`joinGlow` — the
coast walls, the comet trails, the anchor sheets, hyper's anchor packets), blurs it at half
resolution with the view's own `viewPolicy.bloom` knobs, and the mix adds the blur ALONE (the pass's
own composite target; the marks themselves are in the main frame). So text, glass, the graticule and
the atmosphere never halo. `ctx.bloom` is a plain knobs object the Engine writes per frame. A new
mark that should glow on dark must join one of the two layers, or it draws crisp and unbloomed —
the failure is silent. `inMarkPass()` is true for PAPER's mark pass only (the halo input lifts).

**The last pass is the FINISH** (`FINISH_SHADER`, after the OutputPass, so in display space): the
backdrop POOL — a radial lift toward `SceneColors.panel`, screen-blended, dark ground only
(`BACKDROP_LOOK`) — and one LSB of triangular DITHER on both grounds. The pool takes the token's own
bytes: a `THREE.Color` hands back the linear value, a third of the level. It is screen-space, so it
never changes with the camera's distance. The overlay layer draws after it and is untouched.

**The globe has an ATMOSPHERE on dark** (`GeoView.buildAtmosphere`, `ATMO_LOOK`): one back-faced
additive shell shaded by how close each line of sight passes to the centre — a halo outside the limb,
a rim light inside — leaning on the rig's sun. The limb carries the roundness, so the far side's walls
and graticule rest at `FAR_SIDE` (0.14). Paper never draws it and keeps its ocean plate. It is in
neither bloom layer on purpose, and its inner term is a HAIRLINE (exponent 120): bloomed, and then
as a band a tenth of the disc wide, it read as fuzz over the limb's coast walls (user, same day,
twice).

**The base ring's pie takes a hairline gap** (`WEDGE_GAP_W`, 0.07, against the rings' `RING_GAP_W`):
over the pie's faint fill a ring-width gap was the darkest thing on the disc.

**The global floor MIRRORS what stands on it** (`objects/FloorMirror.ts`, `MIRROR_LOOK`): three's
planar `Reflector`, feathered at the floor's edges; one more render of the members at 2048×1280, only while
the chamber is on screen. Five rules, each a user round the same day:
- **Membership, like bloom** (`MIRROR_LAYER`, `joinMirror`): the mirror's camera sees only the bars,
  lane tiles, data marks, blocks, links and anchor sheets. A plain mirror also reflected the labels
  and dotted lines lying in the floor (ghost copies under their own text) and the metagraph planes a
  storey up ("too much of the top metagraph plane in the mirror"). A new mark that should appear in
  the glass must join. ⚠️ `renderer.clippingPlanes` set around the Reflector's nested render LEAKS
  into the outer render (the tray chips under the floor vanished); do not clip that way.
- **The plane sits `depth` BELOW the glass**, so a block's image starts a gap under its base and
  the block reads as standing ON the surface ("it kinda transitions into its mirror"). The image is
  read SHARP, from a 2048×1280 target: a softer mip and the first 1024×640 target both read as
  "fuzzy blocks" (user, same day). The gap separates block from image; the spill carries the softness.
- **Dark adds it, paper MULTIPLIES it**: the reflection divided by the plate's colour is 1 where the
  mirror sees the page and the mark's ink where it sees a mark. Levels are the user's (image 0.2
  dark; paper 0.13 with its spill at 0.22, after the multiply of the trail's grey-teal bars read as
  "dirty gray/green"). `depth` is 0.17 ("a bit closer to the plane again", from 0.3).
- **Only bright marks spill on dark** (`spillFloor`): the spill is a blur, and blurring every dim
  trail bar laid a haze over the trail that read as "fuzzy blocks"; below the floor a mark lights
  nothing and keeps its sharp image alone.
- **The floor takes LIGHT as well as an image** (`spill`, 1.1 dark / 0.22 paper):
  the same reflection at two coarse mips is a soft pool of each mark's colour around its
  reflection, so the light is the marks' own and follows their emphasis with no lamp.

**History's ground is a DOT FLOOR** (`TrendsView`, `DOT_FLOOR`; user, 2026-11-22, after four rounds
on shadow bands — grey, hued, hugging the card, then a DOM mirror of the front chart: "drop mirror
and wash and come with a completely different but subtle scene background"). One level plane under
the deck draws a lattice of small dots, round at any distance (`fwidth`), fading out over a pool
and dissolving where the pitch falls under a few pixels. Perspective closing the rows up toward the
horizon is the depth cue. It was level hairlines for a day ("we use dots also for nodes, can we use
something else (lines?)") and the user came back to the dots: "I actually like the earlier proposal
where we had a plane of dots". **The dots wear the deck's colours** ("can we give it metagraph
colors and make it more visible in light mode?"): the cards' identity hues in the deck's order,
front to back, a band per card (`band` slot gaps deep), the structure ink beyond the last card; fed
by `setSlotHues` from `Engine._syncTrendHues`. Paper draws the dot larger (`paperDot`) and at a gain
above 1, because ink has no glow to carry a two-pixel dot. **The pool is per tier** (`centre`,
`reach`, and their `phone` twins): on a wide screen it is centred behind the deck, so the lattice
thins toward the viewer; on a phone the card covers everything behind it, so the pool is centred in
front of the deck and the field runs down the screen to the dock.

**Light that means something** (user, 2026-11-22: "can we use it for some nice effects?"). Five
were agreed; four are built, each tied to something real, each a plain `Readonly` look constant:

- **The focus rim** (`NodeFabric`, `RIM_LOOK`): a thin edge of white light on the hovered or
  committed node, riding the record's eased focus weight through a per-instance `aRim`. An edge
  separates a node from a crowded shell where brightness has no room left. Dark only.
- **The core lights its metagraphs** (`HyperView`, `CORE_LIGHT`): a hub's glow is brighter on the
  side facing the core and darker on the far side — a shading term on the hub's own emissive, from
  one shared view-space uniform, not a light (a point light in the field flattens the population).
  Dark only.
- **The selection's pool** (`FloorMirror.pool`, `MIRROR_LOOK.pool*`): a soft pool on the global
  floor under the row the reader points at, else the one they hold. Structure colour added on
  dark; on paper the page is lifted a little toward white, a gain over 1 on the mirror's multiply.
- **The arrival glint** (`objects/Glint.ts`, `GLINT_LOOK`): one highlight that runs once along a
  global snapshot's bar when its exact read lands. An event, not a state; one mesh for the chamber.

**The subject's air** (`SceneContext.setBackdropTint`, `BACKDROP_LOOK.subject`; user, 2026-11-22:
use Hypergraph's blur more, "maybe combine it with a subtle background color change"). While one
network is the subject in Hypergraph, the dark backdrop's pool TURNS to its identity colour (it
replaces the pool's blue; added on top, an orange landed as grey-brown). The hue is dark's alone:
a tint of the page was tried on paper and read as paper of two colours, warm under one network
and cool under the next. Paper gets one effect for every network instead (`subjectPaper`): the
page shades evenly toward its edges, every channel by the same factor, and the middle stays as it
was. Both ride the SAME eased number as the
depth-of-field blur (`Engine._dofMix`), so the structure falling out of focus and the air changing
colour are one move — and the blur, which used to snap on, eases with it. The DAG as subject takes
the colour and no blur: its shells are far wider than the blur's sharp zone, and its own nodes
came out soft.

Not built: **contact pools under the lane tiles.** A shared-buffer skirt was written and removed
the same day — the metagraph planes are seen edge-on or from below at the chamber's one pose, so
nothing it drew reached the reader. The global floor already anchors what stands on it (the
mirror, its spill, and on paper its ink pool). **A visible beam** from the stage light to its
subject was built and removed (user: "it doesn't fit the design") — a grey-white cone in the air
is a stage prop, and nothing else here draws the light itself. A sun glint on the globe was declined: the globe is
drawn as a diagram, and a photographic highlight would be the one realistic thing on it.

**The dark ground HOLDS A BRIGHT MARK'S HUE** (`SceneContext`, `HUE_HOLD`): one pass after the bloom
mix and before the tone map scales a pixel's channels together so its brightest stays under a soft
ceiling. The filmic curve rolls channels off one by one, so a boosted bar came out peach and a hub's
core near-white. Below the knee nothing changes; paper runs neither. Khronos Neutral, which holds
hue by design, was tried again (2026-11-22) and still casts dark halos around the globe's nodes.

**On paper the chamber's network hues sit at the HUD's presence** (`LedgerView.setSceneColors`,
`PAPER_IDENT_LIFT`; user, 2026-11-23: they looked "darker than the regular css elements carrying the
same color"). Both lanes resolve a hue to nearly one hex, but the HUD draws its identity bars at
0.6–0.75 opacity (measured L 0.66) while the chamber's opaque tiles and bars stood at the full ink
(0.59, sides lower). The ledger's map is composited a quarter toward the page in sRGB, once, at
event time — tiles, bands, ribbons, columns and blocks alike. Dark is untouched.

**The chamber's tray chips rest quieter** (`dimModel.FOCUS_ROWS[view].rest`, a per-view gain on the
nodes' resting glow: 1 where nodes are the subject, 0.45 in Snapshots, where the row of chips was the
brightest thing in a view about snapshots).

**Hypergraph's tethers are SOFT LINES** (`objects/SoftLines.ts`, the block links' strips): an even
hairline at every zoom, the tip-fade profile on the strips' alpha, so the ground question is the
blend mode's and nothing is baked toward black or the page. The hoops stay GL lines (dashed
`LineLoop`s); under the multisampled target they render clean.

**The Snapshots floor states no row figures** (`LedgerView`'s `ROW_TEXT`, false; user: "remove
texts", then "keep the dotted lines as texture"): the ordinal and size texts were specks at the
resting pose, so they are off, and the dotted lines that tied them to their rows stay as the floor's
texture — each still ends at its row's bar edge, the size side only for a measured row.
⚠️ The "Labels" paragraph above describes the texts as they were; their code is still in
`_syncOrdLabels`, behind `ROW_TEXT`.

**The chamber's boxes are FACE-SHADED** (`objects/faceShade.ts`): the bars, lane tiles, data marks and
blocks stay unlit, and a per-vertex multiplier by face direction is baked into the geometry (the
material sets `vertexColors`). It multiplies the instance colour, so every emphasis tier keeps its
order and the top face keeps its level.

- **Issued and Removed, and one clock each** (user, 2026-12-06, option A: "the thing we show is how
  much DAG enters and leaves the supply … use mint and fees more as the thing doing it"): the ports' signs
  say "Issued" / "Removed", CENTRED over their circles (same day). The mechanism's words ("by the mint"
  / "as fees") stood on a line under each and LEFT THE SCENE the same day ("we'll mention those details
  elsewhere"), so each clock is one line ("epoch N" / "N seconds ago"). On the wide plant it stands OVER
  its name, centred (`plantFit.PORT_WORDS.clockOver`): under Issued the delegators' drop leaves the circle on a slant and
  crossed it, and the explorer stands to its left. On a phone Issued's stands beside it, right-aligned,
  and Removed's under it, both a size down (`PORT_WORDS.clockHTall`) — one line runs wider than its circle and
  both circles stand near the screen's edges. The deck's card is "Issued and removed".
- **A phone hangs the plates too** (user, 2026-12-06: "add the % cards on the phone as well instead of the
  css/html text next to it (keep only the team, community etc label)"): the tall plant's tags carry the
  share with figures `TAG.typeTall` × larger on a `TAG.hTall` tag hung `TAG.gapTall` under the pad — the
  phone camera is level, so on a row above it the far edge of the tank's base shows below the pad's front
  edge and crossed a flush tag (the base glows, so drawing the plate last did not help). The rows stand
  further apart for it (`TALL.pitch` 7.8), and two groups a little more (`TALL.gap` 1.2: on the low
  rows the level camera looks down, so a tank's back rim rises into the plate over it). The phone pose
  sits on the plant's middle (`FOCI.supplyTall`, 0–55.4 since Locked left), back far enough for the
  clocks to stay inside the screen. `PlantLabels` keeps only the names beside the tanks.
- **No "Liquid" / "Staked" words and no rules; a LARGE LOCK stands beside each staked tank** (user,
  2026-12-08, on the phone: "can you place the liquid/staked text elsewhere so we can zoom in the
  starting position a bit more?"; then "If we have the locks, remove the thin horizontal line also" and
  "lock icon too small, should be much more clear (perhaps even large and next to the container …)").
  Neither plant names a row or a column (`PlantLayout.signs` holds the groups' names alone, the tall
  plant none) and neither draws a row rule: the liquid reads as liquid, and every staked tank has
  lucide's lock beside it, in the words' ink (`PlantLayout.locks` / `lockSize`, `LOCK_MARK`;
  `PlantSign.makeLock`), fading with the legend. It ANSWERS ITS TANK (same day: "dim/highlight the lock
  icon as well"): it steps back with the vessel's presence and turns from the words' ink to the accent
  with its focus. It stands up by the RIM (same day: "a bit larger and
  placed more to the top of the container"), its top `LOCK_MARK.top` under it and measured from the rim
  band (`TANK_BASE.band`), where Team's columns leave more room than at the wider bases; on the phone
  the fee bundle stands further right for it (`TALL.rise0` 2.4: "its touching the transfer fees line"). The tags hang `TAG.gap` under the base. On the phone
  the column heads went, the circles came down onto the tanks (`TALL.portUp` 1.7), the columns moved right to centre the
  plant with the names beside it (`TALL.off` 0.1), its tags are `TAG.wTall` × the tank wide, and
  `FOCI.supplyTall` stands ~7% closer. **Both clocks stand OVER their names on the phone too** (same day:
  "the 'epoch' and 'seconds ago' text is very small on phone" — beside the circle there was no room to
  grow them), at the names' size (`PORT_WORDS.clockHTall` 2.1).
- **The accent is the $DAG's, the plant is neutral** (user, 2026-12-07: "treasury, stardust text etc on
  phone are gray but cyan on normal. Overall, there is a lot of cyan in the view"). Every word the scene
  draws (signs, row words, rules, tags, clocks, scale figures) is the HUD's muted ink on both grounds
  (`PlantSign.wordInk`), as the phone's DOM names are. The vessel glass, bases, rims, measuring marks,
  plain pipes and both circles rest in the muted ink taken `PLANT_LOOK.inkTint` (paper `inkTintPaper`; the pipes further, `pipeTint`, user: "bit more cyan back on the pipes")
  toward the structure ink (one colour for every plain pipe: an accent on the Issued side over neutral
  fee pipes was tried and undone the same day, user 2026-12-08: "it does not add much value"). The accent stays on the liquid, the beads (a plain pipe's bead trail too),
  Issued's epoch fill and on FOCUS: a hovered or committed tank's vessel, a bead entering it, a lit
  plain pipe and the deck's circles turn from the neutral ink to the accent with their eased focus, per
  frame (`_inkC` → `_accentC`). Fee lines keep their network hues. The staked contents stay frozen pale.
  **Paper is its own case** (user, 2026-12-08: "the pipes are too soft colored", then "too dark
  green/gray; should be more vivid cyan", "the plates with the % are also hardly visible", "the colored
  beads in light mode … need to be vibrant"): paper blends in linear light, so translucent dark ink reads
  pale. There a plain pipe IS the accent (`SceneColors.core`) at a denser body (`tubeBodyPaper` 0.62 — 0.75
  until the same evening, when the beads needed more contrast against it: "make the pipes a bit lighter";
  0.5 went too far — "previous change reduced it too much"),
  lit or not; a bead and a plain pipe's trail are the accent on both grounds — and on paper a bead is
  DEEPER than its pipe (same day: they were "lighter than the pipe fill instead of darker/vivid"): it and
  its trail's head take `BEAD_LOOK.deepPaper` of the way to the foreground ink, and the trail fades back
  into the PIPE'S own colour, never toward the page (that fade read as a pale streak in the dense
  tube); the liquid's SURFACE DISC is opaque on paper (`PLANT_LOOK.capPaper`) and keeps the accent
  (`capLiftPaper`; same day: a near-empty tank showed "too much of the dark bottom", and Metagraphs'
  film mirrored the studio env white — "why is the metagraph fill so shiny on top"); the words take the muted ink
  `WORD_LOOK.inkPaper` of the way to the foreground at weight 600, and the tags' plates a firmer fill,
  edge and line (`WORD_LOOK.plate*`). Measured on the page: words and plates 5.6:1 (the header pipe 3.6:1 at the earlier 0.75 body). The
  STAKE on paper is the accent only `frozenPaper` (0.3) of the way to the page (same day: "the fill for
  staked dag is hardly visible in light mode" — at 0.88, and the lerp runs in linear light, it was
  near-white).
- **A hovered line lights its whole way** (user, 2026-12-06: "hover a pipe from metagraph to fees should
  also highlight the container", then "t-junctions part of the highlighted pipes should highlight too").
  A FEE LINE lights the tank it leaves (`tankOfSubject`) and the fees' header it runs on into Removed —
  the manifold, its tee and the neck — and no other fee line (`pipeLit`). A piece lit through its tanks
  wears the look of the subject's line (`PlantPiece.via`), so a hovered mint line lights the header it rides
  from Issued, not a stepped-back copy of it. A TEE that serves no tank is a piece of its own: it lights
  with its own pipe or with any lit piece whose run meets it (`PlantPiece.meets`), so a lit line has no dark
  joint where another pipe branches off it. And the line lights the TERMINAL it runs to (user, 2026-12-07:
  "light the terminal too"): Issued under a mint line, Removed under a fee line, so the line reads end
  to end. **Under a fee line Removed wears the line's colour** (user, 2026-12-08: "also color the removed
  circle the same way (like when a bead enters it)"): its rim and face take the network's hue, a landing
  bead's look, eased in with the circle's focus (`SupplyView._feeSubject`); a bead landing meanwhile shows its own
  fee's colour, and the transfers' plain line lights it in the accent. **A container lights its circles too** (user, 2026-12-08: "When you highlight the pipe and
  container, also highlight the circle(s) it connects to"): `plantLayout.litTerminals` asks every lit
  pipe which side it runs to, so Community lights both, Metagraphs Removed alone, a staked tank Issued
  through the delegators' drop, Exchanges neither.
