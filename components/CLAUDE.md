# components — working notes

The React HUD: the four-zone shell, the card grammar and the Instrument-Glass design system.

Split out of the root `CLAUDE.md` (2026-08-31) so it loads when you work here rather
than on every session. The root file holds what this is, the twelve rules, run & test,
the architecture map and the dev workflow; **its rules govern this file too**.

## Layout — the four-zone HUD over a raw data layer

The page is one fixed shell in **two layers at different depths** (`SectionShell` + `store.section`).
**The raw layer's anchor log carries a SEARCH BAR** (`datasection/LogSearchBar.tsx` +
`src/data/chainSeek.ts`; every decision about what a search means is pure in `src/data/logSearch.ts`): three named criteria in a hairline box, and ONE Search button, revealed by
a `search snapshots` toggle in a toolbar above the table.

⚠️ **SEARCHING IS ASKED FOR, AND THE TRIGGER SITS WITH WHAT IT REVEALS.** Two placements were
rejected and both lessons are load-bearing. The controls first sat PERMANENTLY under the header
cells they answer for — a real pattern with a real virtue, context — but a standing line of
placeholders under the header reads as a first data row whose values happen to be words, and a
table's job is to open as data (user: "it kinda looks like the search row is actually part of the
data, and the hint looks ugly"). The second cut put the toggle in the PAGER strip below the table
while the inputs opened above it: "makes no sense to put search at the bottom and the inputs at the
top". Progressive disclosure works by ADJACENCY — search belongs in a toolbar above the table, and
the fields open directly beneath it.

⚠️ **AND THE FIELDS CAME OFF THE TABLE ENTIRELY** (user: "just three named search fields … this way
it does not fight with the table"). Seated in header cells, the TABLE's geometry was the form's
budget and the table won every argument: two date inputs cannot render `mm/dd/yyyy` inside a ~165px
AGE column, so they stacked; hints had to fit column widths, so they were cramped; and every column
needed a cell even where it could answer nothing. Off the table they are just fields — the date
range fits one line, each is named by a LABEL rather than by whatever column it sat under, and the
AGE column went back to its natural 115px from the 232 the stacked pair forced. The bar sits in its
own hairline box: measured, the toolbar, the fields and the table header sat at 0px from each other
and the criteria read as more table chrome. Outline only, no fill — the fields carry `--panel-plate`
and a plate on a plate flattens them.

**The Global field carries a MENU of the retained global snapshots** (2026-10-18, user: "easy to
add a dropdown for global snapshot? If also filter on metagraph is selected show only those that
are applicable"): newest first with its age, and under a scope only the ticks that network
anchored into (`snapsAtTick`), so a pick is never a miss; a pick runs the search at once
(`seekTick(ordinal)`). The typed field stays for any ordinal in the chain. **Both ordinal fields carry one
`RecentMenu`** (2026-10-19, user: the first trigger "is smaller than the text box it relates to
and hover is standard"): the trigger stretches to the field's height and joins its right edge, the
rows wear the explorer's wash on hover, and under a scope the Metagraph field lists that chain's
recent snapshots too (`snapshotOptions`). **The applied chips name their record kind** — "Global
snapshot: N", "Metagraph snapshot: DOR N" (same day: "'in global' → 'global snapshot:'").
**An EARLIER chain says what it is above the table** (same day — the words beside the Current |
Earlier toggle went back off): the explorer's hint plate, "A previous registration of BIOFI, Sep
2026 — a chain of its own, with its own snapshot numbers.", only while an earlier chain is paged.
**The signer roster's row is the NODE ID alone** (2026-10-19, two rounds: "signed as c9a1…" became
"other layer's key c9a1…" in the morning, and by noon "what 'key'? … just show the node id"): a peer
id belongs to a LAYER, the app's node id is the L0 layer's, and a hybrid's dL1 signing key under it
read as a second identity — `signerRoster`'s note in `src/data/network.ts` says why it is gone.

⚠️ **ONE BUTTON, AND ALL THREE CRITERIA VISIBLE.** A submit beside every field was rejected ("I want
a search button"), and so was a "search by" chooser that hid two criteria to make one button
unambiguous ("no 'search by'"). A reader wants to see everything they can search by, with one thing
to press; `onSubmit` states the precedence, most specific first. Enter anywhere in the bar runs the
same search — both, never one: implicit submission for everyone who knows it, a visible control for
everyone who does not.

⚠️ **THE METAGRAPH CRITERION IS ONE COMPOSITE FIELD — a chain picker joined to its ordinal — and
under a commit the picker is a READOUT, not a choice.** Ordinals are PER CHAIN: DOR's 27,813,700 and
DED's are unrelated snapshots of unrelated ledgers. Under "all" the log is a window over every
network at once, so there is nothing to infer and the reader picks (user: "in all there are multiple
networks, so it's needed") — and the window search is SCOPED by that pick, which is the whole point;
an unscoped scan matches whichever network reached the number first. Under a committed filter the
table IS that network's chain and pages it server-side, so `histNet` WINS over the local pick and the
picker locks, stating the scope rather than offering a search this surface cannot run. Changing which
chain is searched is the top bar's job — the same boundary the pager and the explorer already keep.

⚠️ **THREE CRITERIA IS ITSELF THE STATEMENT** — the old row said it with empty cells. Only three axes
are searchable across a chain of >1M pages. SNAPSHOT is arithmetic (ordinals are gapless), one
request. ANCHORED INTO asks the GLOBAL SNAPSHOT ITSELF — it carries the list of what anchored into it
(`/api/snapshot/[ordinal]` decodes one row per channel with that channel's own ordinal), so the
answer is ONE exact read, measured: one request, zero walk probes. It is also the only mechanism that
can say *this network did not anchor there* — a time-based search answers that case by landing on
whatever came next, which reads as a hit. AGE is a date, and there is no date lookup upstream
(verified: `startTime`/`endTime`, `timestamp`, `from`, `startDate`, `before` are all silently ignored
and return the live tip), so it is the only criterion that walks. SIZE (and the fee, which the log
no longer lists) has no index at any layer — a field there could only filter the 25 rows on screen,
and a reader who typed a size and got "no match" would reasonably conclude no such snapshot exists
when we looked at 25 of 1.1 million.

⚠️ **UNDER ALL THE LOG IS EVERY NETWORK'S WHOLE CHAIN, MERGED BY TIME, WITH THE REAL TOTAL**
(user, 2026-10-07: "I care about actual real totals not technical implementation … that should be
solved under the hood and indifferent to the user"). It was a live window of the last minutes that
called itself "recent" and explained its buffer on hover — terminology no reader has. Now
`useMergedLog` (pure merge: `src/data/mergedLog.ts`) pages each listed network's chain together;
a page boundary is a cursor per chain, so newest, oldest and each step are exact (no jump to an
arbitrary page — the pager's four buttons are exactly those). The total is the sum of the chains'
spans, written out in full. It reads ONLY while the raw layer is open (the table is mounted behind
the scene — ungated it cost every Snapshots page load 28 requests). The unlisted lens keeps the
live window and its one plain word, "recent": an unlisted channel has no public chain.

⚠️ **A DATE RANGE IS A FILTER, NOT A JUMP** (user, 2026-10-07 — the log reached from a Range card
should keep to the range). On a chain `chainSeek.seekSpan` resolves the span's first and last
ordinals and the pager pages only between them; under All the same runs per network in parallel,
and a global-snapshot search cuts the merged log to exactly what that global carries (its own
manifest, one read). The count is the cut's real total. A door hands its exact instants and its own
words for the chip; a typed range is whole UTC days. A snapshot or global search, a clear, or
another chain drops the range. Waiting states follow the atom rules: a word beside the
node-stars, held by `useMinHold`; a page turn dims the previous page rather than blanking it; a
total being counted twinkles in its slot.

**The toolbar carries the two states the first cuts had nowhere to put**, both named in every guide
on table filtering: what is APPLIED (in words, so a folded bar can never leave the table on a search
with nothing explaining it) and a way to CLEAR it.

⚠️ **AND SIZE STANDS DOWN ON PHONE.** Six columns cannot fit a 500px viewport — measured, the
table ran 494px inside a 403px pane and took the log into horizontal scroll, which on a log you SCAN
is worse than showing less of each row. SIZE goes: the other four IDENTIFY a row (whose chain,
which snapshot, where it anchored, when) while size is a measure ABOUT it, stated in full on the
snapshot card one tap away — and it is the one the search bar cannot answer for anyway. One
class on the header cell and its body cells, so a column can never half-hide. **The log has no FEE
column on any tier** (user, 2026-10-08: "too crowded"): the fee is the snapshot card's reading.

⚠️ **AND ANCHORED INTO HAS NO FALLBACK, DELIBERATELY.** The payload host serves only the recent band
of global ordinals and 404s older ones. A first cut answered that by resolving the ordinal to a
timestamp and walking for an equal stamp — a whole second mechanism, carrying its own near-miss
caveat, for a case the reader already has two working routes to (the Snapshot field pages the entire
chain; the date range reaches any point in it). An unserved ordinal is simply SAID, and the message
names the route that does work (user: "keep it simple, no obsolete code to work around things").

⚠️ **VOCABULARY: never "tick" in anything a reader sees.** The column key is `tick` and the code
says tick throughout, but the app's word is GLOBAL SNAPSHOT — the first cut of this control shipped
"go to tick #" as a placeholder and the user caught it ("whatever tick means to you, it's not the
vocabulary we use in our app").

The walk is **interpolating, not bisecting** — cadence is regular enough that false position lands in
a handful of probes where binary search needs ~21. ⚠️ But false position **stagnates one-sided on a
curved chain** (a network that changed cadence), so it carries the textbook guard: after the same end
is kept twice running, that probe bisects. Measured, without the guard a synthetic chain that sped up
midway failed to converge in 24 probes. It returns **null rather than a plausible page** when it runs
out — a walk that did not prove a bracket has not searched the chain, and paging somewhere close
would let the reader believe it had.

Two traps already paid for: the controls must render in the table's LOADING branch too (a seek swaps
the table into that state, and unmounting mid-seek loses what was typed), and a "clear" must fire
from the change EVENT rather than an effect on the empty value — an effect also fires on mount, so
every remount silently wiped the landing mark. That mark is an OUTLINE and deliberately not a wash:
the washes are the selection language, and looking something up is not committing it (rule 2 keeps
one write path).

The scene layer is the four-zone HUD over the 3D canvas; the raw layer is *the same subject one level
down*, not a second page. ⚠️ The store value for that layer is **`"data"`,
not `"raw"`** — every word the user reads says RAW, so the two registers don't match and grepping for
`"raw"` finds nothing. The RAW switch runs one GSAP timeline: the HUD
fades, the scene recedes (still live behind), the raw layer surfaces out of that depth. Back is the
mirror, with three ways to ask for it — the switch, Escape, the layer's own × — all calling
`setSection("scene")`. Reduced motion makes it an instant swap.

⚠️ **WHAT RAW DOES IS A POLICY ROW** (2026-09-18; RAW IS THE RECORDS in every view since
2026-10-07). `VIEW_POLICIES[mode].rawSurface` is where each view says it: `"records"` for the
structural views, whose own records the layer shows (the anchor log, the node roster), and
`"buckets"` for History — the STORED BUCKETS of the measured history
(`datasection/TrendBucketsSurface.tsx`, user 2026-10-08: "just show upstash records"): one row
per bucket of the window or range on screen, the STORED fields of the committed scope (the plane
brought forward, else the filter — `trendStack.cardNetwork`; the resting front plane is a reading
of the deck, not a commit), named as the sampler names them, a dash where a bucket holds no
reading. The fold's derived totals (`g.fee`/`g.kb` = floor + unlisted, the summed `m.unlisted.*`)
are not stored and are left out; under Unlisted the per-address chains show as stored. It reads
the planes' own payload (`useTrendsSlice`).
For one day (2026-10-07) History's RAW was a door onto the anchor log; the Range and Moment
cards' "Snapshot records" still is (`trendDoors.openRecords`). History's measured-history
DOCUMENT, which RAW showed before that, was retired on 2026-10-07 (user: "not really raw, and
mostly replaced by the scene"). `components/DataSection.tsx` is the keyed map from the row to a
surface — a new answer is a compile error, never a silent fall-through, and gated on the row
rather than a mode (convention 7); `components/rawSurfaceBoundary.test.ts` pins it, and that the
toggle only raises the layer. The mode compares that pick WHICH TABLE the records surface draws
are records-internal, which is why they sit inside that surface and never in the dispatch.

**The page never scrolls.** The scene wrapper is `position:fixed; inset:0` with an identity transform
from first paint, which makes it the containing block for every fixed descendant — see CSS trap 2,
where both halves of that arrangement are load-bearing. The raw layer and the vitals band are siblings
of that wrapper, not children. Whichever layer is away carries `inert`.

The HUD is **four fixed zones, one scope each, stable across views. Gate new chrome by which
zone/scope it belongs to, not by what a particular view puts there** — a card is defined by its scope,
and its contents are view-specific examples that keep changing.

**Top — the command bar.** One full-width glass bar, edges aligned with the rail columns: the ECG +
wordmark + filter on the left, the view switch centered, and on the right the view-scoped pair
(SCENE⇄HUD + RAW + ABOUT) followed by ONE settings gear (2026-09-08 — the app-wide settings
folded into `topbar/SettingsMenu.tsx`, labeled sections of one popover; `ThemeToggle` is the theme
section's rows. **The pages section left on 2026-09-28** — user: "doc pages are not settings"; the
footer's About link is their one door. One mount at every width; the filter strip's second row, the trio's old phone home, retired with it). The bar has **one grow-downward slot with four tenants** (a which-strip enum makes
them mutually exclusive by construction): the FILTER button opens the network-chip strip (hovering
previews the dim, picking closes it), **The phone face's name is a step up (title size) and ROLLS SIDEWAYS on a ‹ › press or a swipe**
(user, 2026-10-19: "the text has the odometer effect while here it should animate horizontally";
2026-11-09: "too fast") — a horizontal ODOMETER, `components/SlideFace.tsx`, shared with the register
face: the old name leaves as the new one arrives, on `--tempo-roll` and `--ease-roll`, each travelling
the mean of the two widths so they abut and never cross; a pick from the list keeps the roll-in. **on phone the view switch is ONE face — the current view's
icon and name, FLANKED BY ‹ › since 2026-10-18 (Vercel analytics: three quarters of visitors on a
phone and most never leaving "/"; the swipe and the pip row were the only hints that other views
exist, and neither reads as a control — the chevrons step through the same `stepView`, dimmed at
the ends; the pip row retired with them the same evening — "has both … the <> is
more intuitive". **Since 2026-10-23 they are the rail pager's chevron species, flush to the face**
(user: the 44px accent pair was "too wide and don't look related to the actual view switcher";
design A of the brainstorm mock — a 24px box, 16px muted glyph, `TOUCH_HIT`'s pad, measured: the
centre cell 213px → 161px with the face at `px-0.5` and the brand's width floor swapped for the pad, which ended the left zone's clip of the filter face to "A" at 360–390px; the filter KEEPS its `touch:min-w-11` — without it the zone's shrink cut "All" to "Al…")) — that opens the view list as a strip tenant** (`topbar/ViewPicker.tsx`, 2026-09-28: a
row of 44px icons cannot scale with the view count — History made it five and the filter ran under
the first tab — and hiding entries per tier is a patch the next view undoes; the segmented switch
stays from 700px up, both presentations live in the DOM and CSS picks, and the hanging caption
stands down on phone because the face already prints the name), **the view-scoped island's info
button opens the ABOUT row** (`topbar/AboutStrip.tsx`, 2026-09-28 — the per-view orientation prose
that used to lead the left rail as a card; user: "the static about card is a bit out-of-place on the
left column … about belongs where?" — the four zones are instruments and prose is documentation,
whose one home is /about, so the in-view door sits beside the ECG's "how live is this app" strip,
closed by default, view-scoped like Scene and Raw), and the ECG opens the **pulse strip** — RHYTHM LANES since 2026-10-25
(design pass, user picked the compact lanes with a "next due" mark): one sentence answering "is it
live?" (`pulseVerdict`), then one lane per data FEED from the poll-health registry
(`src/data/api.ts` `reportPoll`/`pollHealthRows`, each outcome kept WITH ITS TIME), fastest
first, on one real two-minute axis: each poll a tick where it landed, a dashed mark where a
scheduled feed's next poll is due, an amber dashed stretch where a feed is overdue, the age on
the right inked by status (ok / stale past ~2.5× its own cadence / failing — never fabricated,
rule 10). The order, the lane geometry and the verdict are pure in `src/data/pollStatus.ts`. It
replaced six equal cards whose run of marks drew a 4-second feed and a 5-minute feed as the same
picture. **Each lane says whether the current view reads that feed** (same day — user: "consistent by
code, not an assumption"): measured at the READ, never the fetch (most feeds are fetched by
background timers in every view, and one fetch serves several surfaces). A HUD reader holds its
feeds while it is mounted AND showing them (`useFeedRead`, fenced by
`components/feedReadBoundary.test.ts`; the trends hooks REQUIRE a reader argument); the scene holds
the feeds its current view draws, derived from the view-policy flags that switch the drawing on
(`domain/sceneFeeds.ts`). A lane nothing reads dims (no label — the "idle here" words left the same day); the feed keeps running,
because the app keeps one live model so a view switch needs no reload. Each lane carries its
readers' names in `data-readers` for debugging. **And a fetcher may gate on it**: the snapshot reads fetch only while
something holds that feed (`RawSnapshotBridge` via `feedInUse`/`onFeedUse`, user, same day: "why is
it reading while nobody is looking?"), re-running the BACKFILL_N backfill on each idle → used edge —
measured, 0 reads in Geography, ~10 on entering Snapshots, then one per tick. The metagraph
snapshots stay always on: the anchor index is the Snapshots chamber's recent HISTORY, and a reader
arriving later could not recover the stretch it was away for. Either strip is a **layout participant, not a popup** — TopBar publishes its
height and both the rails and the canvas add it to their `top`, a pure position shift that keeps
the buffer viewport-sized so nothing distorts and the engine never resizes.

The command bar is spineless — the ECG mark is its identity cue (a BUTTON now, the pulse strip's
toggle). The wordmark is plain unlinked chrome (`select-none`, default cursor — the footer owns
/about) shown at every width except phone, where it doesn't fit; the old 1439 hide band was
measured with the vitals cluster aboard and died with it. The presentation control is TWO controls
on the store's own axes (2026-08-30): a SCENE⇄HUD toggle over `railsHidden` (one button that
flips, desktop-only) beside a RAW pressed-toggle over `section` — popping out of RAW restores
whichever presentation you had. **The bar's remaining narrow-width thresholds are MEASURED, not
guessed**: the view-switch labels are the body step from 1340px and the label step below it
(2026-10-19 — at 1300px the body labels squeezed the filter face to "A…"), they drop at `max-[1299px]`, the dividers plus the "soon" views at
`max-[820px]` — re-measure any threshold when content moves in or out of the bar (the vitals'
departure is what freed the wordmark). When the labels go, the ACTIVE view's name reappears as a
caption strip under the bar (`aria-hidden`, non-interactive).

**Left rail — the explore/interact scope.** The view's one tool card, if it has one (the About
orientation card that led every rail from 2026-08-08 retired on 2026-09-28 into the command bar's
ABOUT row, above). What each explorer contains is view-specific, but three
decisions inside them are design, not detail:

- geo's cohort rows carry **no status and no identity dot** — health belongs to the node card, and
  network isn't in the cohort key, so no single hue can speak for the row.
- hyper's **composition group is committable** — a real focus rung with its own card, so one click
  commits and expands it and the disclosure state IS `store.composition`, single-open by construction
  with no local state. The grouping math lives once in `src/data/composition.ts`, shared by the row,
  the card and the Engine's group glow, so a count can't drift.
- ledger's explorer is **ONE AXIS: TIME** (user, 2026-08-09) — a single path, tick → network →
  that network's snapshots in the tick → that snapshot's signers, coarse→fine like every other ladder
  in the app, built as an `Explorer` description since 2026-09-26 (`components/LedgerPanel.tsx`).
  The transposed second group (network → its ordinals across the window) was **retired**: two trees
  over the same rows made the user choose an axis before browsing, and time is the view's own axis.
  Three rules the description keeps: **a network row under a tick OPENS and PREVIEWS but commits
  nothing** (user, 2026-08-10 — a click that moved the top-bar filter reached past what the row is
  about), and **a snapshot row commits tick + snapshot, never the filter** (design decision 13,
  2026-09-26 — `metaSnapSelectActions` lost its filter-first arm); **a committed filter is a LENS**:
  every tick still lists (they all happened — rule 10 doesn't let a lens edit the facts), a tick the
  network anchored into carries its count in the network's hue as the row's tag, one it sat out is
  `faint`, and inside a tick only the committed network's row is drillable (`outOfLens`); **the
  explorer RESTS ON THE GLOBAL SNAPSHOT LIST** — this view is the `"axis"` row of
  `viewPolicy.explorerDepth` (user, 2026-10-07): its first level is the view's own axis, N
  snapshots in time, the most valuable list it has. A selection made anywhere (live, a pin, a
  tile, the rail's ghost or ‹ ›) is a highlighted row on its page, never a drill; the selected
  row's click DRILLS (opens its networks, selection untouched — the pin's release is the card's);
  a drill the reader made returns to the list when the selection moves to another tick
  (`src/data/ledgerPath.ts`). The LIVE/PINNED
  control rides the CARD HEAD's eyebrow row with the shown snapshot's ticking age (2026-09-28 —
  it rode the heading row as the level's setting, design decision 15, until then), and the pager
  states the TIME the rows span ("last 11 min" — the word "cache" rode it from 2026-10-19 until
  the user dropped it on 2026-10-25: "avoid cache") rather than "52 recent". **The ticks that arrived
  behind a pin are the list's FIRST ROW** (user, 2026-10-18: "fits better as the top row inside
  the explorer, similar to the scene, which animates the extra thin bar at the front when new
  snapshots arrive"): a live-dot row, "12 newer", sliding in from the top (`ExplorerRowSpec.
  className`), its click the follow switch through the one executor — it rode the heading as a
  setting-style button until then. Each level shows
  the ONE vocabulary minus what it cannot state (ticks fees · anchors · metagraphs · size, a network
  in a tick fees · anchors · size, a snapshot fees · size), and ONE pick serves every level: a level
  shows it where it applies and its own first measure where it doesn't, without overwriting it
  (user, 2026-09-29 — `src/data/explorerMeasure.ts`, which Geography's cohort level shares; every
  explorer follows the rule). Figures are BARE because the heading names the unit, in a 48px figure
  column (`figureW` — a 4-decimal fee does not fit the default 40).

- **History's tool card is its roster, with the MEASURE on its heading**
  (`components/TrendExplore.tsx`, an `Explorer` description since 2026-09-26). ONE level: the
  ranked networks, busiest first, each with its SPAN reading — the average per day (a gauge's
  plain average) over the window on screen, `spanAverage` — and a bar of its share. **The list
  follows the range** (user, 2026-09-29, design A): the hint names the span ("Average per day ·
  last 7 days"), a new range re-ranks the list and the stack together, and the planes' headline
  states the SAME number — the roster's one `head` (user, same day: "keep it consistent"). Under a
  day's window (1H, a short brush) there is no measured day to average, so the list and the
  headline both say the latest full day instead. The Moment card is the one INSTANT — crosshair, time headline, "At
  that moment" over its list — so the two lists never read as copies. The METRIC is the explorer's MEASURE TILES (since 2026-10-23 — the figure column's
  heading was a radio list behind a caret until then); `Same scale` left
  the heading on 2026-09-28 for the band's pill group — it draws the planes and never changed a
  row here (user), so it sits with the stack's other stack-wide settings, the window and the
  range, and stands down under a committed filter where the stack is one plane. Neither the
  metric nor the scale is a selection, so both write their setters directly
  (`selectionBoundary`'s own scope note says why, and why the plane FOCUS is in the table instead).
  A row click applies the SAME `trendPlaneActions` the plane's header strip runs. **The highlighted
  row is the Metagraph card's network** (user, 2026-10-18: "should be in sync always"): `on` reads
  `cardNetwork` — the focus, else the filter, else the plane in front — not the focus alone. No scope mark in
  the head at all (2026-09-26): the top bar's filter names the committed network and is the one
  place to clear it. **The whole roster lists and nothing pages** (user, 2026-09-28: "other
  views just expand the card; only Snapshots pages, because that number is huge" — a dozen
  networks is a list, not a chain). The stack still shows `VISIBLE_PLANES` at a time, and the
  rows drive it: a click brings that plane to the front and the store's `scrollToKeep` pages the
  window after it, so no control in the card names `trendScroll`. Two pagers came and went the
  same day — one under all the rows that moved only the stack's window ("3–7 of 11" under eleven
  rows), then a list cut to the five on stage — and neither is to come back. **The scene says
  the roster continues**: while networks remain behind the window, a SIXTH, UNNAMED plane sits
  one slot behind the deck (`trendStack.morePose`, rendered by `TrendStack` and projected like
  any other anchor) printing only "N more" — no network, no chart, no pointer events; a roster
  that fits shows no ghost.
  **The DAG is a PINNED row above the list** (user, 2026-10-03: "isn't it basically the
  hypergraph metrics?" — "ok as pinned row, show that it's the totals of the rows below"): the
  hypergraph's own reading (`roster.total`, the same pass and head rule its plane uses), above
  a hairline, with no bar. **ONE tag, and only where it is true**: "total" for the three measures
  where the figure IS the rows below added up (`GLOBAL_READING`: snapshots, fees, data), and no
  tag where it is the DAG's own figure — its nodes (`f.nodes.dag`, never the fleet total), its
  blocks, its cadence — because an untagged row is a network's own, like
  every row beneath it. Four rounds of wording got here ("total"/"base ledger", "sum of rows
  below"/"DAG's own", "sum"/"all"/"only" — user: "make it consistent where possible, it's too
  random"): three tags for three shades of meaning was the randomness. Never ranked among the
  networks: it would always be first with a full bar. **A click brings the DAG's chart forward and never sets the page filter** (user, same
  day, two rounds: "don't set the page filter", then "why is the dag pinned row not clickable?
  we have the chart data, no?"). The DAG's plane — the one the DAG filter always drew — stands at the
  deck's FRONT under All (`trendStack.deckOf`; user, 2026-11-02: "that should be DAG which is the
  'all' basically") and steps out only behind a network's focus; releasing a focus turns the deck
  back to it. The row runs the same plane focus every other row does.
  (Parked at the back of the deck it paged the stack to its tail on focus.) It stays out of the
  RANK and off the shared ceiling: it is what the layers add up to. **History ARRIVES on it**
  (user, 2026-10-26: "set DAG the default in explorer (and thereby also the charts, cards etc)"):
  under All, the view switch brings the DAG's plane forward (`viewPolicy.entryPlane`, applied by
  `trendStack.entryFocus` inside the store's `setMode`) — the same focus its row's click makes,
  so its row, plane, Metagraph and Range cards all stand on the DAG, except that the arrival ranks
  nothing in `selStack` (R70, 2026-10-29): the click is a choice and opens the Range card, the
  arrival is the view's own and leaves the AI notes card the box; a committed filter arrives as itself.
  **Two snapshot measures, because the DAG has two snapshot counts** (user, 2026-10-26 — dagscan's
  1Y "snapshots" read ~10× below ours): **Snapshots anchored** (`snapshots`) is each network's own
  snapshots, the DAG row their sum (`g.anchors`, tagged); **In global snapshots** (`globals` — "In" because a bare "Global snapshots" read as a network's own;
  "Part of …" and "Anchored into …" fail on the DAG row, which creates them — so on the DAG the
  name is "Global snapshots", user: "a valid exception … looking at it from either side";
  `metricLabel(metric, subject)`: a plane by its own network, the tiles and the hint by the deck's
  `cardNetwork`) is the
  DAG's OWN count (`g.ticks`, one per global tick — dagscan's figure, untagged) and, per network,
  the global snapshots that CARRIED it (`anchorSeries`). Never "L1 snapshots": a metagraph's
  snapshots come from its own L0, and its L1s make the Blocks. The leads say it by subject — "The
  hypergraph created …", "DOR was part of …" (user: a network does not create them) (`rangePhrase`/`momentPhrase`'s `hypergraph` flag).
  ⚠️ **The roster is computed ONCE, in `components/useTrendRoster.ts`** — the planes, this list and
  the cursor card all read it, counter EDGE TRIM included. A surface reading the payload directly
  is one bucket out of step with the axis, which is exactly how the cursor card briefly quoted
  yesterday's number; `components/trendRailBoundary.test.ts` pins all three "one home" rules.

**EVERY EXPLORER CARD IS FOUR SECTIONS BY SURFACE: head · CONTROL BAND · list · plate foot**
(user, 2026-10-23, design B of the brainstorm's `explorer-sections.html` — the card "reads like
lots and lots of buttons, lines and values … all the same padding and no very clear distinction";
and "what about design consistency??" when the first cut was History's alone). The CONTROL BAND
is one full-bleed `--panel-plate` under the head holding what the reader SETS: the MEASURE
CONTROL (`MeasureTiles` — every measure of the level named at once, glyph and word, the current
one in the view switch's on-state; four sit two by two, seven 2 · 3 · 2 (`explorer/tileRows.ts`), two/three/six in three columns,
and a set may state its own plan (`MeasureControl.rows`, `tileRows.planFor`): Hypergraph's is WHOLE OVER PARTS, 1 · 3 —
"All nodes" alone on the top row, Consensus · Currency · Data under it (user, 2026-11-08: "nodes is a different shape
because it's all of the other 3"; `hyperMeasure.HYPER_MEASURE_ROWS`);
`MEASURE_ICONS` in `components/icons.tsx` is the one glyph map, keyed by measure id across the
four measure modules — **ONE SEGMENTED CONTROL since 2026-10-25**, design pass: one hairline
frame around the set, dividers between columns, a hairline between rows, the lit cell filled;
user: the card "reads like lots and lots of buttons"; **a tile shows its UNIT SYMBOL** where the
measure is in one — a ticker or KB, the all-caps units — small and muted after the word, since the
rows state bare figures and the tile is their one heading: user, 2026-11-08, "size control should say
also 'kb'"). **The PATH stands on the glass directly above the list, not in the band** (user,
2026-11-08: "it should be below the divider and attached to the row section" — it rode the band under
the tiles from 2026-10-23 to then; `ExplorerPath bare`, the house keeps its wash as the one accent
mark, and a level with one measure has no band at all). The list sits on the glass. The pager or span sits on the PLATE FOOT, full-bleed to the
card's bottom edge, the right-rail foot's own device — and EVERY card ends in one: Hypergraph's
and Geography's lists are the live poll, so their foot is the live atom (`explorer/LiveFoot.tsx`,
`LiveDot` + "live"); Snapshots keeps "last N min" because there "live" is a SELECTION state
(live vs pinned, on the tick row and the card head) and the foot's word would collide with it.
No section labels: "Networks" would be said twice. Four rules the same day finished it: **the
measure set is bounded** (a hairline ring per tile then, the one frame since 2026-10-25; the lit
cell's ring in the selection pair, both `!` — the toggle primitive's `data-[spacing=0]:shadow-none`
outranked the plain ring; user: unlit "they are just texts on the same plane"); **the band shows the explorer's WHOLE measure set on every level**,
the measures a level cannot show INACTIVE at reduced strength, a node level all of them (user:
"instead of removing the control band … just make them inactive? I don't like it just
disappears" — the plank's rule); **a row with a hued bar carries no identity dot**, and the glyph
column collapses with it on the network levels, the DAG lead included (user: "do we need colored
pill and the colored bar? … just drop the whole column"); and **on Print the plate is the faint
WASH, not a grey** (`--panel-plate` light = `--wash-faint`; user: the band and foot "a bit too gray
in light mode … the Snapshot records link section for example is a light blue instead" — dark keeps
its neutral white lift, where a tinted lift would read as selected). The dropdown the tiles replaced (`MeasureMenu`, 2026-09-26 → 2026-10-23) hid the breadth
behind a caret and stacked 6px under the card's − toggle, which left the same day (user: "don't
need it"). The path plate stays on every explorer, History's one-level card included (user, same
day: "where did the breadcrumb go?" — a cut had dropped it there as a plate that never shows a path).

**Naming and copy rules:** the ABOUT row states the view's point of view ("How the network is built"); the tool
card says what you BROWSE — by the AXIS the rows break the network down along, never by the
figure they show, as a PLURAL NOUN ("Networks", "Countries", "Snapshots", and History's "Networks" —
2026-09-28, user: "every explorer card has 'breakdown', perhaps it's redundant?" — the EXPLORE eyebrow
already says what the card is; they were "X breakdown" from 2026-09-26, and History's rows are networks, "layer" was the stack's word for a plane; 2026-09-26
— user, 2026-09-26: once every explorer carries the measure HEADING CONTROL, a title like "Nodes by
country" names one measure of three). Eyebrows are bare role words, and each explorer's usage
hint leads its card rather than trailing it. An explorer ROW is a browse target — mark, name, count,
nothing more; **the prose that EXPLAINS a subject belongs to that subject's right-rail card, once**,
and since a row commits its card in the same click, nothing is lost by keeping the sentence in one
place. **THE EXPLORER SHOWS THE OPEN CARD'S CHILDREN — UNLESS ITS FIRST LEVEL IS THE VIEW'S AXIS**
(user, 2026-10-07 — one rule for every view, after a day of per-case fixes; the exception is the
`viewPolicy.explorerDepth` row, `"follow"` | `"axis"`: a root of N records along the view's axis
— Snapshots' global snapshots in time — is where the explorer rests, a selection a highlighted
row there; a root of scopes — countries, networks — follows). Following: the selected child's row highlighted, and a card with no children
(a node) showing its siblings. A view hands `Explorer` every level its SELECTION opens, each level
naming the rail card whose children it lists (`ExplorerLevelSpec.parent`), and the Explorer cuts
the path at `store.boxedCard` (`components/explorer/boxLevel.ts`). Every new selection opens its
own card, so normally nothing is cut; opening an already-selected card higher up (Country while a
node is held) steps the explorer up to that card's children without unselecting anything — the
camera and the callout already follow the open card, and now so does the explorer. A crumb, by
contrast, releases the finer selections. So every level's rows mark their selected child (`on`)
and carry its card (`rung`), even where a deeper level used to hide it.
**Every row click shows its card** (user, 2026-10-04: "happens for some but not for all"):
a row tagged with its card's slot (`ExplorerRowSpec.rung`) that is already committed brings that card
back to the front when another card is the box, and only deselects once its own card is in front
(`openOrToggle` in `Explorer.tsx` — view state, no selection written). Snapshots' network row commits
the network inside its tick (`tickNetSelectActions`, never the filter), so it opens the Metagraph
card as well as the level; a committed TICK row stays untagged, because its click also opens the
tick in the explorer's own path state.

**Right rail — the facts scope, read-only.** A set of fixed card slots in one stable order — network
dossier, country, provider, composition, then the snapshot chain (global snapshot ABOVE the metagraph
snapshot it anchors), then node. `components/railCards.ts` is the manifest and
`components/railCards.test.ts` pins the order, the availability and every hint.

**In Snapshots the Metagraph card stands at the lane's FOOT** (user, 2026-11-20: "we're looking at
blocks/snapshots as the main subjects, so metagraph is additional information and should not be at
the top levels of the rung"): Global snapshot · Metagraph snapshot · Transaction block · Data block ·
Metagraph, one lane for all three registers. It sat between the tick and its snapshot from 2026-09-15
— and since the live follow seats the snapshot chain without its network, its ghost waited below the
chosen cards and jumped up between them on a click. The tick's ∨ ghost opens its first snapshot
(`CHILD_OF.ledger`), whose builder commits the network inside the tick with it (`tickNetOf`), so the
card fills at the foot; the card's own ghost is a step like the block's (`railSiblings.contextStep`):
the network of the snapshot or token block on screen, else the tick's first, and none under a DAG
block (the global's own — opening a network would release it). Selection ancestry is unchanged:
tick → network → snapshot.

**A vertical swipe TURNS THE DECK, and so does Shift + ↑/↓ from inside a card** (2026-10-24; `src/engine/domain/CLAUDE.md` has the rule): the
rotation (`trendRotation`) sits under the held order and the focus re-deal in `TrendStack`, and a
swipe releases a standing focus and rewinds the window first, so the deck's front is the rotation's.

**History ARRIVES as a deal, LEAVES as one, and a swiped measure rolls SIDEWAYS** (2026-10-18/19,
user: the entry "looks faster than the other views" and "the leaving animation is still
missing"): the stack rides the choreography's own clock — the deal is paced to the IN phase's node
placement (260ms a slot, `DEAL_MS` in TrendStackSync), and on a switch away the layer LINGERS for
`DUR_OUT` (TrendStack) while the projector keeps placing the cards and they drop out back-of-deck
first (`data-leave="1"` holds the layer, `"2"` lets it fade; the next deal clears it). **And the
cards keep their CHARTS while they linger** (2026-10-19, second round — user: it "still does not
look good"; a screencast showed the slice was asked for only while the policy was on, so the frame
the view changed every plot unmounted and the cards collapsed into thin empty strips with the ‹ ›
pills floating on them, and only those strips dropped — `useTrendsSlice(on || lingering …)`). The
deploy was current; it was never a cache. Originally: each plane card
falls into its slot a beat after the one in front (`planeDrop` in globals.css, keyed off the
layer's `data-on`, staggered by the depth rank React writes as `--slot` — `transform` only, so the
anchor's matrix and the card's own `translate` are untouched; the leave stays the layer's fade),
and a left/right swipe sends the plots out the way the finger went with the next measure's
arriving from the other side (`swipeAxis` in `TrendStack`, the roll's x offsets; a picked or keyed
measure keeps the vertical roll).

**A RANGE OR WINDOW CHANGE FADES THE NEW AXIS IN** (2026-10-19, user: a widened range "scrambled"
the lines and a shortened one slid them in from the right — "make it consistent and smooth"). The
held picture stays exactly where it was drawn under the stack's `data-stale` dim, and the plot
that renders for the new axis starts transparent and eases to full over the measure roll's own
320ms (`TrendChart held`, its layout effect) — the same arrival whether the new series landed
after a hold (another tier fetched) or in the same render as the press (a window hop inside one
payload). It replaced two transforms: the held-picture ZOOM to the span being loaded (`heldZoom`,
2026-09-29, deleted) and the FLIP that ran the same move backwards on a hop. Opacity only; nothing
in the plot scales or slides on a range change any more. The explorer's node row sets its
TICKER(S) in semibold (same day — "it should have the ticker(s) in bold").

**History's lane is the network dossier, the RANGE, then the MOMENT** (the Range since 2026-10-07 —
user: "range -> moment is also a logical parent - child relation"). The Range card is the brushed
`trendRange` as a committed subject: a slot with no rung (the Moment's precedent, `selStack`
place included), titled in the explorer's span words, with ONE lead sentence about the network
above over the span (`rangePhrase` — a counter's total, a floor when a bucket is unmeasured; a
gauge's average) and the shared `RecordsDoor`. No per-network list: the left rail's Networks list
already IS that list over the span. Under a range the Moment's ‹ › steps the range's WHOLE buckets
(`rangeBuckets` — the charts trim the part-buckets at the edges, so they are no moments), through
the executor's `trendCursor` action, and the Range's next ghost opens its first moment. The Moment's
lead is the same sentence shape for one bucket (`momentPhrase`: "DED anchored 7 snapshots in those
5 minutes" — never a rate, never a rank). **Its Start and End are DRAWN** (`inspector/RangeSpark.tsx` over the Moment's
`Hairline`, design H, 2026-11-09): the subject's line over a FRAME around the range (`rangeSpark.rangeFrame`,
a window pill ending now), the range in full ink and its dates under its ends. **The dates show while
the line loads** (user, 2026-11-10): the box stands at once at the line's own height, the range's band
and its two dates — the span's own, no fetch — placed by the span's FRACTIONS of the frame
(`rangeSpark.pendingPlacement`), muted like the acquiring state, no ink; the line draws in over them
(the frame's own start date waits for its buckets). A frame that measured nothing, or a failed read,
still draws nothing. The caption row is one line tall whatever it holds, so nothing jumps.

**Under the Range stands the DATA SUBMITTERS card** (2026-11-27, `inspector/TrendSubmittersPane.tsx`,
its pure half `inspector/trendSubmitters.ts`): who sent the network's data blocks over the Range card's
own span (the brushed range, else the window's), on the network the deck stands on (`cardNetwork`; All
and the DAG's plane read as every network). A card slot with no rung, always present in History, no ×,
named "Data submitters" in the slot titles. Four bodies (`submittersCardState`): under All, one row per
network with a `SUBMITTERS` row and its count over the span ("5 organisations", "about 57 devices") —
a count over a span not wholly measured is a floor in its own figure, "at least 5 organisations"
(`spanCount`, R23) — each row
bringing that plane forward through `trendPlaneActions` and the executor (paired on `hoverFilter`, the
Moment's rows' exemption in `cardHoverBoundary`), plain rows under a filter; a network with no row says
"<network>'s data names no submitter this app reads, so there is no one to show" (`noSubmitterLine`,
R21 — true by construction, never a claim about what the chain carried) and is never fetched for;
Digital Evidence draws the span's TOTAL batches per bucket with its organisations as bands that
partition it (ruling R4 — the top five palette members by the span's totals in their own hue,
`TrendBand.hue`, every other one "Other (n)" in the neutral), the bands' share table as its key (the
chart's own legend is off — `TrendChart legend`) and "N active of M seen"; Dor its devices per bucket
and "about N devices checked in" (an estimate, R19), never named. A bucket outside the sampler's measured span (or in a hole, R20) is null,
drawn as empty, and nothing under the chart explains it (user, 2026-11-29: the "not measured before …"
line went, "it does not matter for what it shows"): a count over a span not wholly measured says
"at least" in its figure (`spanCount`), and a span with no measured bucket at all — the 1h pill's one
bucket still being written, a range past where the sampler stopped — is the plot's own "not measured
yet" (`anyMeasured`). The read asks the span with both
ends moved up to the hour (`querySpan`) — a stable URL that keeps the window's length, so 30 days
stay hourly. Because it always stands under the Range, the lane's subject run ends on it, so its next
ghost is the Range's (`CHILD_OF.trend.submitters`, the span's first moment), and with no note and
nothing chosen the Range, not it, is the box (`LANE_REST` in `railCards.ts`).

**The Metagraph card is the committed subject's network, in every view** (2026-10-18, one rule
after the user asked for Geography's node to "also populate the dossier card"): Snapshots' is the
network inside the tick (`tickNet`), History's the plane brought forward (`cardNetwork`), and
Geography's the committed NODE's network while the filter is All (`metagraphCardNetwork` reads
`inspect` — a geo node never writes the filter, so the card had stayed a ghost under a committed
node). It carries no × there (the node card's × releases the node), its ghost hint names the node
route, and a machine on two networks — UP's nodes also validate the DAG — pages between them
(`siblingSet("context")`, "This node's networks": each step is the same node select the row's
click runs, so the place and provider are re-committed and the filter untouched). Hypergraph
stands on a carried node's network again on entry (`viewEntryActions`). **Which subject the card stands on is a
policy row, `viewPolicy.metagraphCard`** (PR review, 2026-10-19 — it had become three
`mode === "geo"` compares): `railCards.metagraphCardNetwork` resolves it, and the card's × and
the slot's hint read the same row.

**The Metagraph card names who submitted the last 24 hours, for a network with a `SUBMITTERS` row**
(2026-11-27; `ActiveSubmitters` in `inspector/cards.tsx`, the same in every view — last 24 hours
always). Digital Evidence's organisations are a `ScheduleGroup` under Online nodes (header count =
`rangeDistinct`, rows = the History card's own `CUT_ROW`/`UnitMarks`/`TableHead` pieces through
`activeSubmitterRows` into the shared `SubmitterTable`, OPEN by default; user, 2026-11-29); Dor's devices
are one "Active devices" Fact, counted, never named. Not yet read is the stars, unmeasured is the dash, a
failed read says nothing (rule 10); a count over hours not all measured is a FLOOR and says so in the
figure, "at least 6" (ruling R23, `trendSubmitters.countLead`, which also says "about" for Dor's
estimate). The all-time "N seen since" line is History's alone (user, 2026-11-29: the explanatory lines
under the count were implementation detail); `useSubmitters` is called only inside that component, so
no other network fetches.

**The node card states the same facts in every view** (user, 2026-11-23; `GeoLiveNode`): place,
host and ASN no longer yield to a committed country or provider card. A folded entry shows only its
name, so under the pile rule the node's city and ASN were on screen nowhere. It is the one subject
card exempt from that rule (its layer cells already were — the "Runs" label row went on 2026-11-29); every other card still never restates
its ancestors.

**A node is named by its ALIAS wherever one is registered** (user, 2026-11-30: "if alias exist use
that everywhere instead of the id"): the operator's self-registered handle from the delegated-staking
registry (`useNodeNames` / `nodeName`, matched over every layer id) titles the node card and the
callout and names the explorer row, the hover card, the rail pager's steps, the RAW roster (which
sorts the Node column by what it shows) and the raw pane's signer table — in the plain face, the id's
mono kept for an id. The node card's Alias row went with it (the title says it); the foot's Node ID
stays the reference.

**The raw pane's lanes and tables are the card's** (user, 2026-11-30): counted tabs over the underline
row and the open lane in `CARD_TAB_PANEL`, the schema and signer tables framed and banded
(`CARD_TABLE`, `TABLE_ROW`, `TABLE_HEAD`). Its JSON well scrolls sideways only — `overscroll-y-auto`
over `.slim-scroll`'s `contain`, which held the vertical wheel and kept the pane from scrolling.

**The phone's tour hand-over opens no sheet** (user, 2026-12-11: "After intro, don't open the bottom
section on the phone"; it opened the Explore sheet from 2026-11-03): the phone lands on the live view
with its dock closed, and the hand-over pulses the dock bar alone.

**The phone's cleared stage** (`PhoneSceneYield` in `RailShade.tsx`, `html[data-scene-deep]` in
globals.css; user, 2026-11-23: the phone has no scene mode, so "if the bottom section is collapsed,
can we apply that [dim] to bottom section AND top bar also and make the dim even stronger"). With
no sheet open, a drag or a pinch on the scene takes the dock bar, the top bar and the register
switch down to a tenth of their presence for as long as the hand is on it. With a sheet open the
bars stay solid, as before: there they are the sheet's handles, and the sheet takes the ordinary
0.4. Only the reader's own hand raises it, never a commit flight — a flight follows a tap on a
control, and the bar just tapped must not vanish under the finger.

**An edge pulse's carrier lives until its sweep ends** (`usePulseWindow`, 2026-11-23): the mount
window closes on the sweep's own `animationend` (a 2.4 s timer is only the backstop). It was a 1.3 s
timer over a 1.2 s sweep, and on a phone the sweep starts late on a view switch's heavy frame, so
the dock's top line was cut mid-travel. **A half's UPDATE pulse runs the dock's whole width** (same
day — user: it "should cover the width, but only covers the right button section"): it starts at
its own half's screen edge, since the card that changed is that half's, and is a page-level overlay
like `PhoneDockSweep`'s, because each half's group is a stacking context the other half paints over.

**A deck turn is SEEN** (`TrendStack.turnDeck`, "THE DECK'S TURN" in globals.css; user, 2026-11-23:
the swipe "looks ugly how the cards move up/down, hardly visible"). A turn re-deals every card one
slot, but the card that turns away usually leaves the five-card window and is unmounted on the spot,
so the deck's contents simply changed. Forward, the front card lifts off the deck and fades
(`data-turn="out"`), and the rotation is written only when it has gone (`TURN_OUT_MS`); back, the
rotation is written at once and the card taking the front drops into it (`"in"`). A turn made while
one is pending lands the pending one first. Reduced motion commits at once. The swipe's duration
is read from the events' own `timeStamp`, not the clock inside the handler.

**The timeline's window wears the front card's colour** (`TrendTrack`, `TrendTether`; user,
2026-11-23: give the band's chart "an effect of the card it shows, like the sliding window with
some color-effects according to the card color"): the window's frame, its grips, a soft wash inside
it and the tether's legs and axis mark take the identity hue of the card `cardNetwork` names — the
plane brought forward, else the filter, else the plane in front — and turn with the deck. ⚠️ The
band's LINE stays the structural accent: it is the whole network's series, and in a card's colour it
would claim to be that card's.

**The front card's plot states its scale** (`TrendChart yTicks`, 2026-11-22): the gridlines sit on
round values (`yTickValues` — one home for the recharts grid and the figures beside it) and each
carries a small figure at its left end, the top one with the plot's unit at its cadence ("2.5K per
hour"). That unit is what separates the plot's buckets from the head's per-day readings. The figures
are DOM beside the memoised plot, placed by the cursor's own box arithmetic, each on a chip of the
card's ground (a plane takes no shadow). A hover reads its bucket two digits finer than the head
(`useTrendRoster.formatFine`: "2.03K"). The series line takes round joins, the plot has a floor
line, and the tether's axis mark under it is a hairline. **The fill carries the shape and the
stroke is a hairline** (user, 2026-11-23: the dense hourly line read as thick, and no bucket was to
be merged away): the area's gradient has a bright lip just under the series and a long faint tail
(four stops, each a multiple of `--trend-fill-top`), and the stack draws the line at 0.75.

**The plane's head is NETWORK · MEASURE · READINGS — on the FRONT card; a rear card's head is the
NETWORK ALONE** (user, 2026-10-19, later the same day: the title and values "repeated on each
background card" were "quite duplicate" — `TrendChart nameOnly`, passed for every non-interactive
plane; the front card states the measure and its readings for the whole deck, and the legend stays
on a rear card because it keys bands that are drawn). The front card's head (user, 2026-10-19): the network at the left,
the measure's name centred as the card's title (`TrendChart heading` — the unit caption and the
plot's "peak" corner went), and at the right the peak beside the daily average in one label-then-
value group ("make one visually designed place and keep them together"). With a heading the head
is a THREE-COLUMN GRID (`minmax(0,1fr) auto minmax(0,1fr)`), so the title sits on the card's centre
whatever the network's name weighs (user: it "depends on the text size of the metagraph but it
shouldn't"); the readings are plain label-then-value text, not pills — a pill here reads as a
tag or a control — and the pair wraps onto a second line on the phone's 360px card. **The peak is
on the readout's own unit** (same day — "average is higher than peak, can't be": the plot's
busiest HOURLY bucket stood beside an average PER DAY): over a span it is the busiest DAY
(`peakReading`, a counter's day summed, a gauge's averaged), under a day the busiest bucket named
by its cadence ("peak 5 min"). The word is "average", not "daily average" (user: shorter); the
explorer's heading still says "Average per day". The ‹ › pills say their
word in the plain label step, not caps (the caps read "way too large").

**The Range card's next ghost opens the first bucket of the SPAN it stands on — the brushed range,
else the window's** (user, 2026-10-18: "with a range the Moment card does not open the first
entry" — the card read "last 30 days" and its step read only a brushed range; `spanOf` in
`railSiblings`, the Moment's pager steps the same span, captioned "Window" then). **The Range card's ‹ › page the SAME SPAN through time** (user, 2026-10-23: "keep the range and
just select the next/previous window … Sept–Oct (30 days) instead of changing the range itself";
from 2026-10-18 until then they stepped the six window pills — a change of the range itself): ‹
is the span of this length ending where this one begins, › the one starting where it ends, and the
step that reaches the present is the LIVE window again, a release of the range — so one back and
one forward is "last 30 days" once more, never a committed copy of it. Day-long spans walk the UTC
day grid (`snapRange`'s own threshold), so a stepped span is exactly the days its title names. The
rules are pure and tested in `src/data/trendWindow.ts` (`spanStep`); it is a SETTING step
(`SiblingStep.setting`, the pager writes `setTrendRange` as the timeline does, never a selection
through the executor), an OPEN set like the global snapshot's (no n / N — the chain back has no
end), and the All window has no span, so no plank. A brushed range pages by its own length. **The Moment card's head
says it is a bucket** (same day — a chip in the cadence's own words, "5-min bucket", so the
plank's squares read as stepping buckets, not changing the subject).

**The Metagraph card stands on the plane brought forward** (user, 2026-10-07: "if we click a
network in explorer, should we set the metagraph card accordingly? (not the global filter
though)"): `trendStack.cardNetwork` — the focus, else the filter — read by the manifest and the
card, the Snapshots tick-local network's precedent; its × releases the focus, never the filter; and
it carries no ‹ › while it stands on a focus (a filter step would write the top bar, and the stack's
order lives only in React). **A focus OPENS THE RANGE CARD, not the dossier** (user, 2026-10-25: a
row click "focuses on the metagraph card, makes sense but in this situation the range is more
interesting" — asked for "without breaking any rules or creating exceptions"): the rule every
commit follows is that a selection opens its own card, and the focused plane's own card is the
Range — a plane IS its network's chart over the span on screen, which is what the Range card
states. So `setTrendFocus` bumps the `range` slot (it bumped `network` from 2026-10-07), the
dossier stands above it as a parent entry, and nothing is view-compared: the setter is History's
own. **And the Range and Moment leads name the network the deck stands on** — `cardNetwork`, the
focus, else the filter, else the plane in FRONT — the same rule the dossier and the explorer's
highlighted row read (same day: under All the explorer highlighted the front plane's row while the
Range card said "All networks"; one subject, every surface).

**History's lane was the network dossier, then the MOMENT** (2026-09-19; named "Instant" until 2026-09-26) — the cursor card, a slot
with NO focus rung, exactly as the two snapshot slots are. Its subject is `trendCursorMs`, which the
band's timeline writes at most once per BUCKET (`sameBucket`, both gestures since 2026-09-19), so the
title roll, the edge pulse and the tray highlight fire once per bucket rather than once per
pointermove. Three rules are worth knowing before touching it:

- **Presence is VIEW-SCOPED, unlike a pinned snapshot's.** A pinned snapshot keeps meaning wherever
  you carry it, which is why its card renders in any 3D view; an instant is a reading OF THIS STACK,
  so outside History it names no chart and ranks no roster. The cursor itself survives the switch;
  only the card stands down.
- **The cursor takes a place in `selStack`.** Without it the mode-entry collapse snapshot pinned the
  slot shut and nothing in this view was a selection change that would drop it, so a click on the
  timeline populated a card that stayed collapsed under its own eyebrow. It is still not a rung: no
  pose, no deselect step, and the × clears the channel alone (`setTrendCursor`, deliberately outside
  the pickActions table).
- **THE ONE EXIT IS THE CARD'S FOOT CONTROL, and it is shared.** `Snapshot records` — a full-bleed
  control on the wash ladder at the card's foot (2026-09-26, `moment-door.html` A; the bare text
  links read as prose) — and History's RAW toggle call ONE helper
  (`components/trendDoors.ts`): commit the network through the table (guarded — that builder
  TOGGLES), hand the span to the log, switch the mode, open the raw layer. Two copies of four
  ordered steps is how two surfaces start landing a reader in different places. The card's
  `All charts` link went the same day. **And the door remembers where it was** (2026-09-26):
  `openRecords` records the view it left in `store.rawReturnMode`, and `setSection("scene")` —
  the toggle, Escape and the layer's × all end there — returns to it and clears it; a view switch
  made inside the layer clears it too. Closing the log used to strand the reader in Snapshots.

**The motion hint says what the scene is doing while it moves** (user, 2026-09-26 — `MotionHint`,
one quiet sentence on the command bar's own plate and hairline as a pill (2026-11-23: the
ground-coloured plate vanished on paper), centred just under the command bar — or one line lower, under the
register switch, where the view offers more than one register: D3). Two store channels, and nothing else feeds it.
`sceneMoving` is ENGINE → REACT: the Engine's `_publishMotion` derives it each frame from the four
structures that already drive motion — `ViewTransition.active()`, `CameraDirector.flying`, the
controls' `sceneDragging`, and `TrendStackSync.settled()` where the view has a stack — and writes it
on edges only; there is no second clock. `motionCause` is WHY, stamped once per gesture by whoever
owns the gesture: the click executor for every selection (its `motionCauseOf`, the FINEST action of
the click), the store's own setters for the settings that move the scene (view, window, range,
measure, page), the Engine for a drag. `domain/motionHint.ts` turns a cause into words (tested);
names are resolved by the component through `HintNames`, so the view vocabulary stays in `views.ts`.
The line fades in after 150ms (a same-pose NUDGE never flashes it) and holds its last sentence
through the fade-out. A window pill says "Showing the last …", the range and the measure their own
sentences; a deselect names the rung it LANDS on in the select's own words (the executor restamps
a release as `finestRung`), never "stepping back".

**The History view has three axes and each has one home** (user, 2026-09-19): left/right on the
timeline is WHEN, the depth of the stack is WHO, and UP/DOWN is WHAT — the measure. Its control is
the Networks card's HEADING CONTROL (the explorer's figure heading opening `METRIC_ORDER` as a radio
list with each measure's unit at the current cadence — design 2026-09-26; `Same scale` rode the
same heading row until 2026-09-28, when it moved to the band's pill group). It replaced a `∧ SNAPSHOTS ∨` stepper, which walked a
list the reader could not see, which itself replaced the six-pill picker no other surface used),
plus `↑`/`↓` from inside a card; both write
`trendMetric` from `METRIC_ORDER` (`src/data/trendSeries.ts`), so the two controls are one list. It is a view-level control because
every card steps together (a stack whose planes showed different measures would stop being a
comparison) — it first rode the front card's header as two bare chevrons, which said the measure
belonged to that network and stepped through a list the reader could not see; then it was the view's
title under the command bar, where it collided with the rear card's header. The ends go INACTIVE
rather than wrapping (the plank's rule). A setting, not a selection: it writes its setter directly.

⚠️ **A MEASURE CHANGE IS TWO MOTIONS THAT TAKE TURNS** (`components/useStagedMeasure.ts`, user: "the
animation is not smooth … load the new chart (smoothly) and then re-order"). The cards show a
measure that LAGS the picked one: the old plots leave on a CSS transition (compositor-only — nothing
re-renders), the shown measure swaps WHILE THE PLOTS ARE INVISIBLE (the one expensive render, where
a hitch cannot be seen), the new plots ease in with the cards still in place, and only then is the
HELD order released (`holdOrder`) so the projector eases each card to its new rank. The first cut
remounted five recharts plots inside an enter animation while the stack re-ranked — three things at
once, and the stutter was exactly that. The roll is ONE attribute on the stack root (`data-roll`,
`group/stack`), read by every plot's wrapper; the title answers the press at once and the cards
follow. **A card the reader focused stays in front through the re-rank** (user, 2026-09-19): the
re-deal holds it at slot 0 whatever its new rank, and where the new order would drop it out of the
visible window the store pages the window after it in the SAME write that publishes the order
(`trendStack.scrollToKeep`, inside `setTrendIds`) — one write, so the camera's lean never releases.
A step taken mid-sequence RETARGETS, never queues; reduced motion skips the sequence (an
exit with transitions off is a 140ms blank).

⚠️ **A DRAG ACROSS THE FRONT CHART BRUSHES THE RANGE** (2026-09-26; user: "create a window also
in the main chart"). It is `TrendChart`'s `onRange` gesture, and it commits
`trendRange` for the whole stack exactly as the band's timeline does. It replaced the orbit
handoff (`orbitHandoff.ts`, 2026-09-19, retired): History lost its orbit the same day
(`viewPolicy.rotate` is false — the cards hold their implied places, a click brings one forward,
the wheel still zooms), so a drag on a card was free. A click on the plot picks the INSTANT
(`onPick`); `dragged` in `TrendStack` keeps the click the browser synthesises after a brush from
also landing as a pick. Rear cards keep their bodies inert. This is also why the cards carry NO
swipe gesture: a vertical touch swipe stepped the measure for a few hours, until one gesture had
to mean two things.

**Hovering pairs over `hoverFilter`, the app's own network channel** (convention 9). A Networks row
and a cursor-card row WRITE it; a plane READS it and writes nothing (user, 2026-11-22: hovering a
card's head lit its row and the rail's Metagraph card, and the card's face took a 12% wash of its
hue that tinted the head, the plot box and the area fill as separate pieces — "shows different
elements"). So hovering a row turns that card's hairline to its network's hue, and hovering a card
moves nothing but the head's own wash. The
hairline is the ONLY thing that changes — a preview that re-staggered the stack would read as a
commit, the cards are opaque so there is no opacity to lift, and `.subject-paired`'s glow is a
box-shadow, which a transformed plane may not carry.

The chain runs coarse→fine like every other rung: a lane whose committed cards abut as one body reads
adjacency as containment (the AI notes card, which tops the pile, is the one member that contains
nothing below it — see THE AI NOTES SLOT). (The chamber's storeys are the other way round — ribbons fall INTO the global
floor; geometry shows the fall, the rail states the containment.) The snapshot cards are slots that
ride the lane **without being focus rungs** — `railLadderBoundary.test.ts` asserts rung → slot, not the
reverse, so a slot without a rung is fine and a rung without a slot is not.

**A HEAD THAT IS NOT THE OPEN BOX IS ONE ROW** (design pass, 2026-10-25 — user: the right rail
"is pretty dense with all the header displayed. I don't want to lose info"): a folded ENTRY lays
its eyebrow and its title on one line (`CardHead`'s entry branch — the eyebrow takes
one column width so the pile's titles align; a two-line title node marks its block
`data-titleblock` and its lines go inline, so the node's chips are kept, not dropped, while the
dossier's ticker line is dropped), and the explorer card's head does the same (the panel layout:
EXPLORE · mark · title · aside). **The qualifier pill yields in the fold** (user, 2026-10-30, design
D of four in the brainstorming companion): the eyebrow, the mark and the pill were taking the
320px row and the NAME truncated ("Dor …"), so a folded entry is slot + name; every `QualifierChip`
is `data-pill` and the entry's aside hides it, and the kind, the country code, the bucket and the
span are read on the open box. Status pills, layer chips and the metagraph snapshot's state are
`data-pill` too, so the rule covers every pill an aside holds (user, 2026-10-31: the first cut caught
only the qualifier chip). A CONTROL in the aside (the tick's live / pinned) stays.
**The Metagraph head's pill is the KIND** ("hypergraph", "currency", "data", "data and currency",
`MetaKindAside`, the same day): the ticker chip stood down where the ticker IS the name (DAG,
USDC.dag), which left those entries bare; the ticker now rides under the name on the open box. The BOX keeps the two-row head — it is the one materialized card, and the tiers
carry the depth. Measured at 1600×950 with three ancestors committed: the pile 175 → 143px, the
explorer head 60 → 44. (A one-line dossier head was rejected once, 2026-07-12, when the kind text
truncated into the site link; the link has lived in the body since 2026-08-08.)

**The card grammar: ONE materialized box, unboxed entries, tucked into a SLAB.** Only the expanded rung
renders as a glass panel; every other committed rung sheds its frame into an unboxed `.rail-entry` —
solid glass, no border, chrome-less, the whole entry one stretched toggle, distance-dimmed toward the box
and released on hover as a materialize preview. Expanding an entry materializes it and dissolves the open
box — single-open accordion, so the box can be ANY committed rung, not just the focus one. Full
expand-on-hover is deliberately not done: layout shift under the pointer.

The committed rungs **abut into ONE contiguous pile** (the `.rail-ladder` lane at `gap: 0`, seams as 1px
`--border` hairlines on each member's wrapper `::before` — inset at rest, full width under hover —
interior corners squared) and the box is
**the ONE ROUNDED PLANK in that pile**, wherever the expanded rung sits: zero gap to its neighbours, but
it keeps its full radius on all four corners and its own hairline all the way round, so the pile visibly
opens around it. Its border is NOT handed to a seam the way an entry↔entry joint is — a rounded border
curves in at each corner, so it never draws the full-width division the inset-seam rule exists to
prevent; it reads as the box cut into the pile. **The stack carries DEPTH, the thread carries STATE**;
adjacency is what reads as containment, which is why the snapshot chain runs coarse→fine above — among
SUBJECT cards. The AI notes card abuts the top of the pile and contains neither the tick nor the
dossier under it: it is written context about the pile, not a rung of it. Ghosts
stay outside the slab. The block's GEOMETRY never animates (seams, corners, washes) — but since
2026-09-04 every rung's HEIGHT eases (`HeightEase` on the Inspector rung wrappers; the no-pop bullet
below carries the rules). Reduced motion snaps, so the no-op guarantee holds there.

⚠️ **The lift shadow is not the box's distinguisher and can't be** — squaring the box mid-pile was tried
(2026-08-09) and left it with no geometry at all: square corners, both borders handed to seams, and a
y-positive-only lift its own following neighbour painted over at `z-index: auto`. The box wrapper is
raised unconditionally (`position: relative; z-index: 2` — a box FIRST in the lane isn't matched by the
member+member rule and would stay `static`, making z-index inert) and the shadow casts both ways, but the
radius is what actually reads.

⚠️ **The slab keys on ONE marker, `data-tier` (`ghost` | `entry` | `box`), written by `Inspector.tsx`
from the same `effCollapsed` that decides the render** — so marker and render cannot disagree, and the
box is whichever rung is EXPANDED, never the finest COMMITTED one. `[data-focus]` here was the bug the
user reported as "a gap at the bottom to the node card, happens in many places": expand a coarser entry
and both joints around it matched no member arm and fell back to the plain gap. **The tier is what the
geometry depends on, so the tier is what the wrapper states** — `components/railTierBoundary.test.ts`
holds the two markers apart, `data-focus` to the thread's dot state and everything geometric to the
tier. The lane's DOM shape is load-bearing too: members are selected by
`:has()` on the per-rung WRAPPER divs, so **the selectors must be descendant, not child** — `RailPager`
nests the box one level deeper inside its gesture wrapper.

⚠️ **THE ACCORDION SLIDE HAS THREE TRAPS, both found by a user report (2026-09-01) and both invisible
in code review.** *(1) Sanitizing the outgoing clone strips its GROUND.* The clone drops `.ig-panel` /
`.rail-entry` so the `RailThread`'s measurement and the slab's `:has()` selectors cannot see it — but
`.ig-panel` is what PAINTS a card (glass gradient, blur, border, radius, padding), so the card sliding
out was bare text drifting over the scene: *"just text on transparent background moving quite quick,
which hurts my eyes"*. `carryLook` copies the computed look across as inline style BEFORE the classes
are dropped — the clone keeps its face and loses its identity, which is all sanitizing was ever for.
*(2) The clone REPLAYS every animation the card carries.* `cloneNode(true)` copies class names, so
inserting it restarts each one from frame 0 — the card materialize, the odometer's roll, the edge
pulse (*"it tries to rotate the metagraph header (the odometer) with the same value as it moves out,
it makes the whole card flash as well"*). And the flash was the lesser half: `cardMaterialize`
animates TRANSFORM, and a running animation OVERRIDES inline style, so for its first 0.26s the
animation — not the slide — owned the clone's transform. ⚠️ The kill must be a STYLESHEET rule
(`[data-pager-ghost]` in globals.css), never an inline pass: inline style cannot reach a PSEUDO
element, and `.edge-pulse::before` runs one, measured still pulsing on the ghost after the inline
version shipped. The attribute also survives `clone.style.cssText = …`, which replaces the whole
inline style and silently discarded the inline version's work on the root. *(3) The lane's height
jumps the instant the slide starts.* The clone is absolutely positioned so holds
no height, and the store commits synchronously, so the slot becomes the NEW card's height while an
820ms HORIZONTAL slide is only beginning — everything below jumped (*"things jump vertically"*).
`commitStep` pins the old height before the swap and eases to the new one on the slide's own clock, one
frame later (the new height is unknowable until React has painted it). Both restore in `fin()` beside
the position/overflow it already saved.

⚠️ **A FOURTH, 2026-10-03 ("the swipe left/right on the card has some flashes"): THE SLIDE'S
HOVER-INERT WINDOW HAS TO BE STATED IN CSS.** `commitStep` set `pointer-events: none` inline on its
wrapper, and the panel inside carries its own `pointer-events-auto` (it must — `#rightcol` is
inert), so the card was never inert at all: as the lane's height eased under a resting pointer it
took the hover, wore the pairing ring for ~45ms (its explorer row and scene tile with it) and
dropped it. The wrapper is marked `data-sliding` for the window and globals.css carries it past
the class; the same rule holds the incoming card's hover edge dark (a LATCHED `:hover` lit it on
mount), and the ghost is pointer-inert and edge-less by its own rule. The same report turned up
two neighbours: `HeightEase` opens an expanding rung's `data-arriving` window WITH THE COMMIT (a
frame later, the fresh box took the pointer and blinked its ring on, off, on), and `RailShade`
is `flex-none`, never `min-h-0` — shrinkable, it made `.rail-clip` flip every frame whenever the
cards overran the lane by less than `--rail-fade`.

**The pull SHOWS THE NEIGHBOUR** (`showPeek`, 2026-09-01 — user: "the new card only appears after
I've moved the old card … I expect to already see it appearing before that"). A card-shaped peek
carrying the incoming sibling's NAME rides the same damped travel, one width out on the side it will
arrive from, so the pair moves as one strip and the pull reveals instead of merely resisting.
⚠️ **It is a placeholder, and that is the honest ceiling.** The lane renders exactly ONE live card,
whose body is built from the COMMITTED subject — a sibling's body does not exist until its commit
runs, which is precisely why the accordion clones the OUTGOING card rather than pre-rendering the
incoming one. Showing real content would mean rendering a card for an uncommitted subject; that is a
different piece of work, not a tweak to this one. The peek is built imperatively for the same reason
the drag transform is: a pull touches the DOM and never React state, so a 60-120Hz gesture cannot
re-render a subscribed card. It carries `data-pager-ghost` too, so it neither animates nor is heard.

Two details the first cut got wrong, both reported: it offset by the card's WIDTH alone, butting the
two flush — a rhythm the app uses nowhere, since stacked panels breathe by `--rail-gap` and a card
never sits tight against anything. The gap is READ from that token (and the commit slide takes it
too, so the release continues the gesture's spacing rather than changing it). And it appeared at full
strength the moment the drag engaged, which read as the next card having already won while the card
under the finger — still the live one — read as discarded. Its opacity now rides the SAME progress
the commit does, on a smoothstep, reaching full exactly at `STEP_PX`: faint through the early travel
a cancel lives in, present only once the step is certain.

**The box can carry a SIBLING PAGER** (`RailPager`): where the expanded rung has 1-N siblings under the
same committed parent, a slim `‹ n / N ›` plank rides the card's OWN bottom edge, inside the glass, plus
a horizontal swipe on the body. The set comes from the pure resolver `railSiblings.ts` and every step
applies `pickActions` through the one executor, so a pager step and the equivalent explorer click can't
drift. The plank stays chrome-less by the same grammar rule — no fill, no border, no frame of its own —
and the card reserves its strip with a padding utility (see CSS trap 1). It does carry **one inset
hairline** dividing it from the body (2026-08-10): once the foot became a small muted mono column, a
CONTROL sat directly under DATA at the same weight and read as one more foot row. That rule is the same
device `Foot` uses at the same inset, which is the point — **every resting division in a card shares one
left/right edge, and the inset is ARITHMETIC**: the pager's wrapper is the positioning containing block,
so an absolute inset measures from the card's BORDER box and the correct value is 1px border + 18px pad
= **19**, matching the head rule and the `Fact` separators. Both the hairline and the plank row use it;
at 18 the hairline overhung the separators by a pixel and the chevrons' hover wash overhung the content
edge. **The gate is BOXED and nothing else**
(an absolutely-positioned plank over a ~28px collapsed entry is a defect; single-open already makes the
box unique) — it is the tier's own `boxed` condition, and `railTierBoundary.test.ts` pins that the two
can't drift. Keying it to the FOCUS rung was the same mistake `data-tier` fixed above, and it also shut
out the two snapshot slots, which ride the lane with no focus rung at all.

**ONE LIST PER LEVEL** (user, 2026-10-07 — `docs/superpowers/specs/2026-10-07-one-list-per-level-design.md`):
a level's subjects and order are defined once, in `src/data/ladderLevels.ts`, and the explorer,
the next ghost and the pager all read it — including the figure picked in the explorer's heading.
Two projections are declared where they are applied, never re-sorted: time levels step oldest →
newest in the pager (› = forward), and the node pager steps nodes, not layer rows (`machinesOf`).
`railSiblings.test.ts`' one-list block pins it; a new `CHILD_OF` entry trips it until it is covered.

**The ladder pair is RETIRED; the plank is ONE AXIS** (user, 2026-10-04: "do we still need it
actually? … now the ghost is clickable"). `∧ ∨` (2026-09-11) re-boxed the coarser/finer committed
card — both one click away on the cards themselves — and, with nothing finer committed, ∨ committed
the rung's FIRST child. That one unique job moved into the **NEXT GHOST**: the ghost directly below
the deepest committed rung IS the step — a click commits that rung's first child — the first row of
the explorer's own list for that level (`src/data/ladderLevels.ts`, read by `childStep` through
`useSiblingState`) through the one executor, and the ghost becomes the real card (user, 2026-10-07;
the three quick picks it opened to on 2026-10-04 are retired). Only a ghost with no
committed parent above it is a true ghost: it opens to its hint and offers no choice. The plank is `‹` at the card's left edge, the
position squares centred, `›` at its right edge — the position DRAWN, never written: one small square
per sibling with the current one lit, a set past fifteen sliding a fifteen-wide window whose ends
are drawn small (`positionMarks`; user, 2026-10-04). An exhausted direction DIMS rather than
vanishing (a vanishing chevron re-composes the row at every edge), and a card that is the only
record at its rung has no plank at all. Permanently dead chrome is not a control.

**Ladder steps are QUIET, and the quiet is PROVENANCE, not a timer** (user, 2026-09-11, four
rounds ending in "solve it structurally"): `store.navQuiet` records HOW the current state was
reached — set true by `toggleCollapse` (any manual expand — the never-roll-on-a-manual-expand
rule the retired About card first set) and by the one executor when a caller passes `quiet` (the
plank's first-child ∨); reset false by every ordinary commit, by `setMode`, and by the
`advanceSnap`/`advanceMetaSnap` heartbeat writes (a new tick IS an arrival — without that
reset a stale quiet suppressed every later live-advance roll). `CardHead.useRolledTitle`
freezes the answer per (mount, titleKey) via `getState` — no subscription, no re-trigger by
class change — so a card mounting seconds late off a quiet gesture still skips its roll while
explorer clicks and the ‹ › sibling steps keep theirs. The `data-stepping` attribute is the
separate MOTION window (lane-owned timer on the `--tempo-roll` token; the sibling slide arms
it on its own clock): it gates only the hover TREATMENTS — entry lift, seam reach, whisper,
copy reveals — because a latched `:hover` survives `pointer-events` changes; it deliberately
does NOT make the lane pointer-inert (clicks would fall through `#rightcol` to the canvas).

**A pager's parent scope is whatever the step must NOT change, which for the metagraph snapshot makes it
a PAIR — this metagraph × this tick** (user, 2026-08-09). The set is the subject's own `metaId` rows of the
pinned tick's exact read, ordinal-desc, never every contributor: a cross-network step would change WHICH
NETWORK the card is about, a coarser fact than the swipe names. The explorer still LISTS every network
under a tick, but it doesn't commit one either — its network rows open and preview only, so both
surfaces keep the same boundary (and since 2026-09-26 neither surface moves the filter at all —
`metaSnapSelectActions` lost its filter-first arm, design decision 13). And the pair is the honest total
— a fast metagraph batches dozens of snapshots
into one tick (DOR routinely 9-plus), so a tick-wide `N` would contradict the breakdown pills.

**The global snapshot's set is OPEN** (user, 2026-08-09): time is ongoing, so the same plank steps one
tick at a time but shows **no `n / N`** — a window into an unbounded chain has no total to state, and
`SiblingSet.open` is what says so. The plank is a nudge to the adjacent tick: it steps the retained
global window (the same buffer the vitals band's tick chart plots) oldest→newest through the same
descriptor the old strip's bar click built (the chart is non-interactive now, 2026-08-30 — the plank
and the explorer rows ARE the tick-stepping routes), so stepping back from the front pins and stepping
onto the live tip resumes following; a pin aged out of the retained window gets no pager rather than a
guessed neighbour.

**Expanding a rung's card FLIES THE CAMERA to it** (user, 2026-08-09 — "we do the same when we click a
row in the explorer"): the box is the subject, so it gets the subject's pose. `ladderLevelOfSlot()` in
`railCards.ts` is the inverse of the lane's slot table, so a card can only ask for a pose a real rung —
and therefore a real resolver — already defines, and the two snapshot slots (no rung) ask for nothing.
The request rides one store channel, `focusRung: { level } | null` (an OBJECT, so re-expanding the same
rung is a fresh reference the Engine's `!==` bridge sees), and `Engine._resolveFocus(from?)` starts its
existing ladder walk at that named rung instead of the finest. No second camera path.

**NO BOX OPEN IS NOT A REST** (user, 2026-10-18: "snapshot is collapsed but it is no longer
supported (no − icon etc)"). With nothing committed the live Global snapshot card — a slot with no
rung, never the focus — sat folded above three ghosts on every tier: the mode-entry collapse
pinned the ABSENT slot shut, and the live ordinal is kept out of the selection key on purpose
(heartbeats must not reset the +/− overrides), so nothing ever dropped the pin. Two rules now:
the mode-entry snapshot pins PRESENT SUBJECT slots only (`overridesOnViewEntry`), and with no
focus rung the FIRST present ladder card is the box (`openDefaultOf`). Both live in
**`components/railCollapse.ts`, the one home of the open/fold decision** — which card is the box,
what a view switch pins, what a selection moment drops — with `railCollapse.test.ts` as its
specification, driven by outcome (exactly one box); Inspector asks it and renders the answer.
**And the step ghost hangs off the UNBROKEN run of SUBJECT cards from the top** (same day,
`subjectRunEnd`): a node standing in Snapshots has no card above it in the ladder (its ladder gives
a node no ancestry), and read as "the deepest" it left the Global snapshot card with no step down
to the tick's networks. The AI notes slot neither starts that run nor breaks it.

**THE AI NOTES SLOT** (2026-10-27, R57) — on screen the card wears the rail's own head grammar
(user, 2026-10-29): NO eyebrow — the title is the product that writes it, **"Gate AI"** (shortened
2026-11-03 to save room), with the sparkles mark in `--ai-mark` at its left on both tiers as the one sign it is an AI
card — and the SPAN the note covers ("last 7 days") is the head's qualifier chip on the right, like
the dossier's ticker; "AI notes" stays the code's and these docs' name for
the slot. **The top card is the VIEW's note on the metagraph card's network** (`metagraphCardNetwork`:
everything, the filtered network, or the network a committed node or tick belongs to) and does not follow a drill — a country, a provider or a
brushed range is a subject with a card of its own, below (user, 2026-10-29); History's top card is
the window pill's note always. **A register reads its own note** (2026-11-06): in the Snapshots view's
Blocks register the top card is the block DAG's note (view `blocks`), the Data blocks register's the data
blocks' (view `data`), the Metagraph snapshots register's the ledger's — and **every register's note stands on
the Metagraph card's network** (user, 2026-11-20: "should respond to the filter"; the block and data notes
read every chain whatever the rung stood on until then): the whole network's, else that network's own token
blocks or data blocks, warmed hourly per network, a network with none having no note — `REGISTER_NOTES` in `noteSubject.ts`,
read only where the view's policy offers the register, and the Briefing's stops ask through the same
derivation. Every view that has a note (`viewPolicy.aiNotes`) leads its
display lane with the `notes` slot (`DISPLAY_LANE` in `railCards.ts`), and the manifest leads with it
too. It is **not a rung**: no ladder level, no camera pose, never in `selStack`, a static subject
key so a view switch never lights the tray, and `isSubjectSlot` says no. So it is the FOCUS only at
rest — and REST IS "NOTHING CHOSEN", not "no subject card" (user, 2026-10-29; R70): the moment a
subject card the reader committed stands (every commit bumps `selStack`), that card is the focus
and the note folds to an ENTRY above the subject box; a card the VIEW seated by itself — History's
Range card on the window's span and its Metagraph card on the front plane, Snapshots' live tick
(`advanceSnap` bumps nothing) — leaves the note the box, so the note never arrives folded and a
notable-day hover on History's timeline lights a row the reader can see.
It has **no ghost**, and **every view has its note** (user, 2026-11-19: "each view has a note, if no
data you can just mention that right?" — retiring R67): the card is absent only where the view's
subject has no note at all (`noteCardAbsent` — no request, the unlisted set outside History). The
server's `none` and a failed READ keep it, saying "No note right now", muted, with no door — the
subject cards' own words; a first fetch in flight stands, reading. `unavailable` answering the
reader's own "Write notes" gesture says "Couldn't write notes just now" above the same door (R68,
`useNote`'s `via`), so a click is never answered by a dead end. And it is **outside every subject rule** of `railCollapse.ts`: a view switch pins it OPEN and
the subject cards folded (R78, above — the one pin it ever gets), and where no note stands pins
nothing at all when it was the departing box (else every subject card arrived folded beside an
unpinned note: no box); the step ghost's run skips it.

**Supply's note is the plant's, whole** (2026-12-05): `noteScope: "whole"` asks `supply/all` whatever the
filter or the tank chosen, its lane leads with `notes`, and the view is entered on it with the Supply card
folded under it (R78's rule, unchanged).

**SUBJECT NOTES** (user, 2026-10-29: "I like consistency"). One rule: **every subject card whose
subject has a stored series over the note's span carries its own Gate AI note, scoped the way the
card's own lead is scoped; the top card is the view's.** The finest rungs are live records with no
stored history, so they carry none and show nothing extra.

| View | Card | Note is about | Scope |
|---|---|---|---|
| Geography | Country | the country's nodes | the FILTER: fleet-wide, or that network's nodes there |
| Geography | Provider (`cohort`) | the provider's nodes, named network-wide | the provider across the filter's scope |
| Hypergraph | Composition | the make-up's nodes | its network |
| History | Range | the brushed span | the plane's network (`cardNetwork`) |
| all | Node, Tick, Metagraph snapshot, Moment | none | no per-subject series |

The Metagraph card carries none: filtered, it is the same subject as the top card. **History's top
card reads the FILTER, not the plane brought forward** (user, 2026-10-30): a focus re-deals the
stack and scopes the Range card, but the view's note keeps saying what the top bar says, so under
All it stays the hypergraph's note whichever plane is forward (`noteSubjectOf`). **The Range card
standing on the window carries the plane's SPAN FACET over the window pill** (`rangeCardNoteReq`
→ `<net>/span`, `app/api/notes/keys.ts` kind `span`, the same day): the plane's own facts, asked
the span's question (where it began and ended, its busiest and quietest day, how steady the run
was) rather than the top card's "what changed" — a first cut left the card bare where it would have
repeated the top card, a second repeated it ("direct copy looks strange"). It is a subject note:
on request, limited, never warmed. The facet's figures are its own (`trendFacts shape`): the span's busiest, quietest and typical day by
those names, never the notable days, or the model calls a chain's thin last day the busiest and the
gate, which checks figures and not meaning, passes it. **A plane's coin pairs like the band's**: hover
previews the day through `hoverNoteDay`. **A notable day commits through one home**
(`components/notes/commitNoteDay.ts`, the row, the band's mark and the plane's coin): under All its
plane comes forward through the executor (`noteDayActions`, a focus, never the filter), then the
day becomes the range. **The unlisted set has notes in History alone** (the same day): the sampler
measures its chains, which publish no nodes or places. Named as a set ("Unlisted networks"), its
days read `u.cov` as coverage (never the spine, or an unread day is a dip) and carry no pause (the
folded widest gap is one chain's), and a silent span states when the set last anchored. The block is
`components/notes/SubjectNote.tsx`, and **it IS the card's lead** (user, 2026-10-30, design option D
of four shown in the brainstorming companion, then "no fallback"): the measured lead sentences
("Hosts 25% of the selection's nodes", the Range card's "DOR anchored N snapshots in this range")
served one purpose, what this subject is to the whole it sits in, and the note says it better — it
names its span and places the subject in its rung, share and rank among the other countries,
providers or make-ups (the prompt asks for that always) — so they are gone. The note is the LAST LINE OF THE HEAD (user, 2026-10-31, option B of six: a plate read as a box
inside the card, "not embedded enough"): no box, no fill, no edge, the mark under the title's kind
mark and the words on the title's column, no label row, and the head's rule stands down while it
stands (`data-note-lead`), so a card with no note keeps its rule. The mark and the writing say AI. `aiSweep.ts`
is the chips' ring alone. The note's place shows "reading…" while the note is in flight (ONE word, user 2026-10-30: held or still
being written is the cache's business); `none` renders
nothing (no note to have), and `unavailable` renders "no note right now", muted, with no door (user,
2026-10-30: the Gate refused a brushed range's write and the note was simply missing for the 15
minutes `FAIL_TTL_S` remembers it; a card with no lead and no reason read as broken). **A note's network names wear their colour** (user, 2026-10-31; `src/data/noteNames.ts`, `NoteText`): code finds them against the catalog after the note is written, whole words, full names, tickers of three letters or more and two hand-picked short forms, never "333 DAG" the amount; the text ink (`IDENT_INK`), same weight, no link. **The AI card's note has a SHAPE** (user, 2026-11-29: a headline, then a paragraph per sentence —
`noteParagraphs` — and then options 2 + 3 of `gate-note-shape`, "combine 2 and 3"): the figures and a
measured change ("fell 12%") bold in full ink, the countries and providers the note names in full ink,
and each paragraph a mark in a narrow gutter for what it is about — the headline the view's icon, a
change its direction in the accent (a change, never a verdict), else the country, provider or network
it names, else a small dot (`src/data/noteMarks.ts`, `TypedNote shape`). Code finds all of it after the
note is written; the words are the model's. Which names are countries and providers only the writer
knows, so it stores them with the note (`NoteRecord.subjects`, `namedIn`); a note written before that
marks its figures alone. **A note writes itself in** (user, 2026-10-31: "appear letter by letter as if it's written by the
AI", the AI card and the cards' notes alike; `TypedNote`, `typedNote.ts`): at most 2.4s, only for a note the
reader watched arrive, never for one already held and never under reduced motion. The full text
holds the height invisibly, so the card grows once, and a screen reader gets it whole. **A head with
no eyebrow marks its title** (`data-eyebrow` on the h3): `HeightEase` finds a head by that marker,
and the AI card, the one card with no eyebrow, used to fade from 0 on every expand. **A note's rows fold into the card's foot** (user, 2026-10-31, option B of five): one door on the bottom edge with up to three coins stacked and the count, the rows unfolding below it. **A reader's commit is told from arrival's** (`readerCommits`, 2026-10-31): the entry's grace window holds the rail's pins through what a view entry commits, never through a reader's own commit. **A note's words are the model's own, and every change is a fact it copies** (user, 2026-11-03: "from x to y, up z%" → "the current value and its increase", and "remove hardcoded text changes on the prompt response"): `withChangeFacts` (`src/data/noteFacts.ts`) gives each measured pair a "change against" share fact, so the model writes "fell 6% to 66" or "averaged 7,553 per day, up 85% on the 30 days before" without arithmetic and the gate backs the percentage like any figure; no code edits the checked text. What the model still gets wrong in form (an earlier figure, a span written as a climb, "held" beside a change, a unit as a letter, a missing capital, "3 of the 3") is named by `styleSlips` in `app/api/notes/generate.ts` and asked for once more, and the checked note stands if the second answer is no better. The percentages code used to splice in (`withMovePercents`, 2026-10-31) were removed: a splice garbled a sentence live ("up 11% before"). **The other views' notes carry NOTABLE CHANGES** (user, 2026-10-31; `src/data/noteChanges.ts`, `components/notes/noteChangeTarget.ts`): zero to three rows of what moved over the span, each a subject the row commits and hovers exactly as the view's explorer row does, so Snapshots commits inside a tick and never writes the filter. Code picks them and code words them, one measured move in one set sentence, so a span where nothing moved has no rows. A provider's city comes only from `f.site.*` measured at both ends. **A notable day's marker travels** (user, 2026-10-30, `components/notes/noteDays.ts`): the Moment
card's head wears the day's kind chip (`NoteKindChip`, mark in the network hue + the kind's word)
beside its bucket chip when its bucket falls on a notable day, the Range card's when its span IS
that day, and each chart plane draws the note's days on its own baseline (`TrendChart marks`, the
cursor hairline's rule: beside the memoised plot, never in it; a whole-network day goes on the DAG
plane, so under All with no DAG plane forward it shows on the timeline alone). **A plane focus
never takes the box from the Moment card** (the same day: "the card itself also goes out of focus
and the range card gets it instead"): `focusPatch` ranks the Range card in behind a Moment that leads
the stack. `components/notes/subjectNote.ts` is the pure home of the request derivations. **It is asked
for by the selection itself**: a read that answers `request` is asked once, automatically, with no
door — the reader's gesture was choosing the card. The 1h pill's door stays on the top card. A network-scoped country or provider
note states no change until a week of the geo family exists, so until then its facts hold no
"a week ago" and the note describes the level.

**A view is entered on its note** (user, 2026-10-29, R78): in a view with a note, the switch pins
the Gate AI card open and every present subject card folded — the subject cards are the carried
selection, unchanged from the last view, and the note is this view's reading of it, the one thing
new on arrival. A click after the grace window drops the pins and opens its own card as ever
(`overridesOnViewEntry`, `railCollapse.ts`). **And a note that stands down after the entry drops those pins** (review 2026-10-29, `overridesOnNoteStandDown`): the view is entered while the note is still READ, so the pinned slot may answer `none`/`unavailable` and leave the lane, and the pins alone would hold every card folded with no box; Inspector drops them when the notes slot goes absent under an open pin, and the auto rule opens the focus rung. Where no note stands, **expanded state survives a view
switch** (user, 2026-09-04 — reversing 2026-08-08's scene-first collapse: with rung heights easing,
the collapse-and-reopen cycle WAS the "card size jumps between views"; the note arriving open folds a
subject card once and leaves it, so that cycle does not return): a switch is arrival machinery, not a
selection moment, so the +/− overrides hold through the mode change and its grace window, and only a
post-window selection change resets them to the only-the-focus-rung-open default. Both live-advancing ordinals stay guarded in the selection key so
heartbeats never materialize a card. Conversely **the heartbeat is felt on closed
cards**: both snapshot asides carry the beating dot and are the same tap-to-follow toggle, but **only
one of them owns the clock.** The global aside ticks a `live · Xs` counter (the shown snapshot's age,
never overstating); the metagraph aside says **`anchored to N`** whenever the card above already shows
the very tick it anchored into — the anchor join is exact, so a counter there would be the same number
twice. It falls back to its own counter when that carries real information: a global ghost, or
following a lane through anchor-less global ticks, where this card holds an older tick. **The
anchoring ordinal rides all three states** (`anchored to N` / `live · Xs ago → N` / `◷ Xs ago → N`),
because the two counter states are precisely the ones where the card above shows a *different* tick, so
the number is then the only thing saying which global this snapshot landed in. It moved into the head
from a body row on 2026-08-10 — a join is not a fact ABOUT the snapshot, it is the relation the aside
already names — and the metagraph TICKER that shared that row went with it under the pile rule, since
the METAGRAPH card sits directly above and this card's own mark already carries the hue.

**THE RAW LISTS ARE GROUPED, AND A GROUP PLATE HAS TWO SHAPES** (user, 2026-10-25, a run of rounds).
Every raw list groups on every tier — Snapshots by global snapshot, Geography by country (whenever
the order is the country's; another header sort flattens it), Hypergraph's phone roster by network,
History's records by UTC day. One component draws every plate (`datasection/GroupToggle.tsx`,
shadcn's data-table pattern: a native button with `aria-expanded`, since Radix Collapsible cannot
wrap table rows). A plate whose group is a SUBJECT the raw layer may commit — the global snapshot
— selects and releases it on a click and folds on its chevron (the global snapshot's plate itself,
its number, LIVE / PINNED mark and age, is ONE component, `GlobalGroupPlate`, beside it, which the
anchor log and the Blocks table both draw); every other plate (country,
network, day) ONLY folds. ⚠️ **A plate never reloads its own list**: History's day plate committed
the day as the range for an hour, which re-read the records at a finer tier under the click
("the whole dataset changes … looks different from what I clicked on"). Groups fold by default
on the phone and stand open on the wider tiers, except that a group holding the committed or
landed row always starts open. A selected subject says LIVE or PINNED in mark AND word, right
after the number it qualifies, on plate and row alike; ages count on the one shared
`useNowTick` clock. History's records page by whole DAYS ("1–7 of 31 days"), and the Snapshots
log's newest page leads with the live buffer's newer rows (on top, never cutting a merged row to
no page), because its own tips re-read only every 30s.

**THE RAW PANE IS ONE SCROLLING DOCUMENT ON EVERY TIER** (user, 2026-10-18: "a scroll on the whole
panel, so tabs always fully visible without their own scroll and height/sub-height etc only
appears when scrolled to the bottom"). It was the phone's shape alone since 2026-10-08; the
desktop pane handed the lane's leftover height to one inner scroller with the foot pinned under
it. `RecordsSurface`'s pane wrapper scrolls, the tabs' box and the JSON well take their natural
height (`ChannelStatePanel`), the foot is the document's last block; the pane is 42% of the layer
(was 36 — "the snapshot column is very wide"), and the signers page ten rows. **On the phone's
snapshot page the × is the PAGE's** (same day): it returns to the list beside "‹ Snapshots", and
the layer's × hides while the page is up (`data-raw-detail`, read by `SectionShell`) — the layer's
× there closed the whole raw layer while it read as the pane's close.

**ONE RULE FOR EVERY DATE: a day is a UTC day; a clock time is the reader's and names its zone**
(user, 2026-10-07: "Instead of saying UTC, can we show all the dates in the actual locale?", then
"any figure shown with days will be UTC right? … if a user shares a screenshot it should be the same
for other users. If we show a local date and/or time also use that label"). A day-only label — a
daily bucket, a range, the raw log's date fields — reads the same for every reader, so it needs no
zone. A clock time is in the reader's locale and zone with that zone named ("2:00 PM GMT+2"), so a
screenshot is never ambiguous.
`src/util/localTime.ts` is the one home.

**An ordinal is written BARE — no `#`** (user, 2026-08-10). Every surface that renders one as a value
already did (the snapshot card titles, the explorer rows, the anchor-log cells, the old strip's tooltip
head); the sigil only survived where a number got glued into a sentence — this aside, the raw layer's
channel pane head, the pager's step labels, the ledger explorer's tooltips and the scene tooltip. It is
noise in all of them: the label beside it already says what the number is. Internal `PickDescriptor.title`
strings still read `Global snapshot #N`, but nothing renders that field for a snapshot.

Every SUBJECT card the current view CAN produce is always visible — populated when its subject is
selected, else a **ghost card** — so the rail shows the view's whole possibility space and a deselect
returns its slot to the ghosts below. (The AI notes slot is no subject card and has no ghost: an
absent note is no card.) A ghost is a card like every other (user, 2026-10-04 — option A of
`docs/superpowers/design/2026-10-04-ghost-cards`, "the structure is always present, but the visual
and content differ"): FOLDED it is the rung's name alone, one quiet line; OPEN it is a dashed,
glassless box whose body is the hint. It opens on its own, outside the single-open accordion — it
holds no subject, so reading a hint never dissolves the committed box, its callout or its camera —
through the same per-selection `railCollapse` override, so a new selection folds it back.

**A hint is the gesture and nothing else.** The slot label already names the subject and the dashed
frame already says "nothing here yet", so a hint must not end "… to inspect it" — four ghosts stacked
in a rail would read as one sentence repeated with the verb swapped. Each names its own route, and
where a subject is reached from a parent row the hint says which ("under a country"), stating in words
the containment the slab shows.

Two honesty rules: when the filtered network has nothing pickable in geo the node ghost turns into the
honest variant naming that fact; but "all" with 0 nodes is boot, so that ghost stays silent rather than
flashing a false invite. The ghost only appears where the view can actually produce the card.

**The rail browses in Hypergraph and Geography** (user, 2026-10-31: "open the 1st of that set and allow left/right swipe without setting the filter"): the Metagraph ghost opens the first network (`ROOT_OF`, `rootStep`), unless a node is held, a swipe steps that list, and what hangs under it reads the same network, all without writing the filter. The store's `railNet` holds it and `domain/viewNetwork.ts` is the one reading: the card, the scene, the explorer, the band and the callout stand on it, the top bar and the accent hue stay the filter's. A real filter commit replaces it, the card's × releases it, and leaving the view clears it without dropping what was selected under it. **A card speaks only in a view whose lane holds it** (user, 2026-10-31, option B of four, replacing a
hairline above a full card running off the rail): `detailsCards` states a card off its view's lane
as absent, so a node carried into History leaves the rail — **and into Snapshots** (user, 2026-11-08:
"remove the node card entirely from the snapshots view"; it stood there when picked there or when it
signed the snapshot on screen, `nodeHereOf`, from 2026-10-31 until then). The chamber's subjects are
the snapshots and what they carry; a node is a signer, stated as the snapshot card's "Signed by N L0
validators" — the explorer's signer level left with the rung (user, 2026-11-09: "remove it also from
the explorer level"), so a metagraph snapshot is the explorer's leaf and it rests on the snapshot list,
the row lit. The ledger's ladder has no node rung (`LADDERS.ledger`), a tray chip's click commits
nothing (`clickActions`: a node commits only where the view's ladder has the rung), and the metagraph
snapshot is the lane's last rung (no child step). The SELECTION is untouched, so going back restores
the card, as the placeholder views do; a pinned snapshot needs no such rule, since leaving Snapshots
clears the pin. **Ghosts sink** (same day, option B of four): chosen cards close up
at the top and the ghosts wait below in lane order, the next step's ghost first (`displayOrder`), so
a ghost can never split the stack — **except at a lane's FOOT** (`laneFootOf`, Snapshots' Metagraph
card, 2026-11-20): the foot is drawn last, card or ghost, so a gap in the snapshot chain above it shows
as that chain's ghosts between the Global card and the Metagraph card, never as the Metagraph card
closed up into the chain. The lane stays the ladder's one order; this is only its layout.
**And the Snapshots explorer's held head is the PIN itself** (same
day: "put it on the 1st row and directly show x newer") — it froze at the newest tick on screen
from 2026-10-02; `src/data/ledgerHold.ts`.

**The Snapshots view's registers are one control and four surfaces each.** Three registers since D6
(2026-11-07, user: "Threeway."), named on the switch **Metagraph snapshots | Transaction blocks | Data
blocks** (`REGISTER_NAMES`, `components/views.ts` — user: "Since they all converge into snapshots, the
control 'snapshots' should be 'metagraph snapshots'"; the VIEW stays "Snapshots"; "Blocks" in code and
below is the Transaction blocks register). The explorer's title is the ACTIVE REGISTER's name, the
switch's own (`REGISTER_NAMES`; user, 2026-11-19: "Explorer should show the label of the active
switch" — the D6 carry ruling had kept the view's axis word "Snapshots" in every register). **The
register switch is the FLOW since 2026-11-29** (user: "3 flow", `RegisterSwitch.tsx`'s header): one line
of what flows where — Data blocks → Metagraph snapshots → Global snapshot ← Transaction blocks — the
Global snapshot an unpressable stop, drawn arrows between. **FRAMED = PRESSABLE** (user, 2026-11-30:
"its not very clear that the 'global snapshot' element is inactive"): each register chip wears a
hairline at rest and Global snapshot is an unframed muted label — it was a dashed chip, and a dashed
box is this app's ghost slot, so beside unframed chips it read as the one control; 40px tall from 1500px wide, folded
below that and on the phone into two rows (78px), the Metagraph snapshots' own ↓ into Global between
them (`useFlowWide`, the one read the motion hint shares). The layered face it replaced is described
next, for its history: the register
switch was LAYERED from 2026-11-19 (user: "show that container concept in the view switcher itself";
design round options A → A4 → A4·1, then readings option 2 — `RegisterSwitch.tsx`'s header): the tiles
stand as the protocol stacks them — Transaction blocks a tall tile down to the base (the DAG's blocks go
straight into the global snapshot), Data blocks on the Metagraph snapshots bar, a fixed, unpressable
"Global snapshot" base — and they are NAMES ONLY. **No readings line since 2026-11-20** (user: "we can
remove the 9 min | 326 | live if we move live to the button and ensure the other two can be included
somewhere"): the lit tile wears the state mark (live dot and word; the dot alone on the phone; the pin;
n/a), its accessible name keeps the span and count, and the span and the register's count are the
explorer foot's ("LAST 8 MIN ◈ 326", `ledgerSpan.metaSnapsInWindow` — the paragraphs below that speak
of the halves' readings describe that state before it moved). Every tile stands on a hairline LEDGE
(H1, the lit one's in the accent), and the base is a RULED LABEL — the hairline with "Global snapshot"
set into it, no plate (option A, the same day). **The same layered face on the phone** (2026-11-19: "I
want the layered switcher also on phone"; the single face with ‹ › went), 78px since 2026-11-20 (134
before): two 24px tile rows, every name on one line at the label step, the right column wider so
"Metagraph snapshots" fits, 6px padding and a 4px gap so the lit "Transaction blocks" fits at 360px. **The register's sentence is a CAPTION at the
scene's bottom** (layout option 3: the readings stay with the switch, the sentence moves down), above
the vitals band or the phone's dock, `#register-caption` — a marker contract like the switch's: the
callout's free band ends above it (`ChromeBounds.captionTop`), so the label moves up with it.
Where the paragraphs below speak of "halves" and their second line, read the tiles and the readings
line. The register
switch stands ON THE SCENE (D3, 2026-11-07 — option A of the user's mock,
`components/RegisterSwitch.tsx`): one glass segmented control centred under the command bar, each
half carrying its own SPAN ("Metagraph snapshots · last 11 min", "Transaction blocks · last 14 h",
"Data blocks · last 11 min" — it reads the snapshots' source, so the same words; a pinned stretch names
itself, "9 min, 3d ago"; a window not held says its state in a word — "reading…", "not read", "not
reached") **and, beside a stretch, its COUNT** (user, 2026-11-07: "last 9 min | 52 snapshots, last 15
days | 53 blocks"): what fills the stretch — the source's ticks for the two snapshot registers (the live
buffer's fixed depth, or the past window's), the window's blocks for Transaction blocks
(`ledgerSpan.countWord`; none beside a read state; desktop only — on a phone the lit half's full words
already reach the gutters). **The second line is TWO GLYPHED READINGS and no divider** (user,
2026-11-08: "too much text … '8 mins' and some range icon? | is just text" — design option A of four):
a clock glyph before the BARE span ("8 min", "16 h" — `SpanOpts.bare` drops "last", the clock says it;
a pinned stretch "9 min, 3d ago" and a read state keep their words) and the register's own glyph
before the BARE count ("244", a floor "37+", `ledgerSpan.countFigure`), a gap between them — a typed
`|` read as text and a hairline rule vanished on the glass. The name line says what is counted, the
glyphs carry the units, and the button's accessible name keeps every word ("Transaction blocks, last
16 h, 55 blocks"); the explorer's foot keeps "last". **The state mark's room is reserved on every half**
(same day: the frame's width shifted with each switch, since only the lit half rendered the mark and the
halves are equal columns as wide as the widest): an unlit half carries it invisible. **The lit station is a WASH, not a frame** (user,
2026-11-07, design round: option 5 without the underline): the unlit halves' second line recedes
(`opacity-75`), the lit half carries the selection wash alone — no inset ring — its name and count in
the accent, its span in the foreground ink, **and the state mark as the third column of its readings
row**, after the span and the count, its room reserved invisibly on the unlit halves (`StateMark`: the
live dot and its word, or the pin — user, same day, option 2 "with the 'live' text also"; it ended the
name line until 2026-11-09: "Move the live / pinned indicator … to the bottom row, so a 3rd column
there" — the phone face reads the same; and the same day, "if live mode … is not applicable have the 2
columns centered": the row is two layers in one grid cell, an invisible sizer holding all three columns
so the halves stay equal, the visible row centred over it with the mark on the lit half alone, `mt-1`
under the name): one live mode per view, read per register — the newest global (and the filtered network's
newest snapshot) in Metagraph snapshots and Data blocks, the newest block (and its global) in
Transaction blocks — so the register's own half says which state its subject is in. **Each half counts ITS OWN
SUBJECT** (user, same day: "its subject is metagraph snapshots, count those instead of global, same
for data blocks"): the metagraph snapshots the source's ticks anchored (the feed's per-tick count,
"333 snapshots"), the data blocks their exact reads carry (`dataStats.dataBlocksInWindow`, a labelled
floor "77+ data blocks" while reads are landing — rule 10), the window's blocks ("52 blocks"). **On a phone the switch is the same layered face** (2026-11-19, replacing the one face with ‹ › of
2026-11-08): names at the label step, the right column wider so "Metagraph snapshots" stays one line,
no touch pads on the tiles (they would reach past the 3px gaps into the neighbours). The glyphs are `REGISTER_ICONS` (Data blocks wears `Database`: the metagraph
kind "data" wears `Blocks`, the transaction block's own mark). The span words are
`src/data/ledgerSpan.ts`'s, the ONE home the explorer's foot reads too
(`ledgerSpan.test.ts`), and the Transaction blocks half reads the block window from every register
(`blockWanted` holds the live window across the whole view — read again every 5 minutes outside
Transaction blocks, where the half needs only its reach, every 30 s inside it: `blockRefreshMs`). Its cells are the view's
`viewPolicy.registers`, shown only where the row offers more than one; it waits out a view transition
(`motionPhase`), the motion hint drops the switch block's height (`registerSwitchH`) beneath it, and `#register-switch` is a
marker contract — a callout's free band starts under it (`ChromeBounds.sceneTop`). The explorer card's
control band holds only the measure tiles (its `control` slot went with the switch). A press goes
through `switchLedgerRegister`, the one door (`selectionBoundary.test.ts` holds every surface to it),
and the URL follows (`/snapshots`, `/blocks`, `/data-blocks` — `REGISTER_PAGES`, the one map the
routes, the sitemap, the footer's "Transaction blocks" and "Data blocks" links and `RouteSync` read;
`views.test.ts`). A switch releases what the register entered cannot draw: only Transaction blocks
releases the metagraph snapshot, and either other register releases the block — Data blocks' subjects
are the Metagraph snapshots register's own (`metaSnap`, `tickNet`, the pin).
**LIVE in this register follows the newest BLOCK** (D3, user: "live mode should be applied to the
block and not the snapshot"): while following, `followLatest` (FollowController's heartbeat — every
global, anchor and block-window change) seats the window's newest block of its network
(`blockWindow.newestBlock`) and its accepting global through the non-bumping `advanceBlock` /
`advanceSnap`; **a block hovers like everything else** (`hoverSubject.tooltipSubject`'s `block`
kind, 2026-11-07 — user: "blocks are missing a hover card"): the hover card wears the block mark in
the chain's hue, the chain's ticker as the identity and the short hash, mono; the Block card is TRANSFER-LED (design round pick T1, 2026-11-07): its lead says only
how much moved ("Moved 19K DAG", "… in 3 transfers" — no addresses, user: the sentence was "already
shown in the table below"), the transfers are its one table — FROM · TO · <unit> under caps headers,
each address a short mono token, the amount right-aligned, no per-row fee (Fees paid sums it) —
"Signed by N L1/cL1" and Fees paid are its facts; Parents and Children in view left the body (the scene draws the DAG, the foot
keeps the parent hashes). The explorer's committed block row carries the LIVE / PINNED mark the tick
rows carry (user: "'live' is fine in the header but is not shown in the explorer"). Its head carries the LIVE / PINNED control (`FollowControl subject="block"`,
its write `blockFollowActions`), the Global snapshot card keeps only its age there WHILE A BLOCK CARD
STANDS — with none (a pin carried in from another register, the block's ×, a re-click releasing it)
the Global card carries the control again (`blockWindow.liveControlCard`, review I1: else nothing said
PINNED and nothing offered LIVE) — a click on the live block PINS it, and the Block card is the register's SEAT: the card the AI note folds onto, ahead of a NETWORK FILTER's card
(user, 2026-11-08: under a DOR filter the Metagraph dossier opened as the box and pushed the live
block out of the rail; the filter is a lens there, so its card stands folded above the block) (`focusSlotId`;
the register is entered on its note — **A REGISTER OPENS ON ITS NOTE**, below). Pinned by
`src/store/followFlow.test.ts`'s Blocks cases, `selStack.test.ts`, `railCards.test.ts` and
`railCollapse.test.ts`. **A pin keeps saying PINNED while the feed is down** (ruling, 2026-11-07,
both subjects of `FollowControl`): the pin is a selection fact an unreachable feed does not change, and
the feed's own state is the pulse strip's; only a control with nothing pinned, which would otherwise
claim LIVE, says "no signal". **Its callout is the BLOCK's** (user: "no snapshot callout but a block
callout"): one label on the Block card's subject, in its head's grammar (mark, short hash — `shortBlockHash`, `src/util/format.ts`, the ONE short form a block hash takes in the card's head, the callout, the explorer's and RAW's rows — the AGE chip (user, 2026-11-08: "instead of 'height' use the 'x seconds ago' tag" — the accepting global's age on the shared clock, the Global card's own register; the height is a fact row),
live / pinned, then `blockLead`'s SHORT form — how much moved, no from/to; user, 2026-11-07), anchored at the block's place in the chamber
(`LedgerView.selectedBlockAnchor`, layout data plus the rewind offset). In Blocks the explorer lists the window's blocks, and the
Block card (`inspector/BlockPane.tsx`; its eyebrow, ghost, callout and pick title say "Transaction block" — user, 2026-11-07) stands under its tick: a card slot with NO rung, between the
metagraph snapshot and the node in the ledger's lane (`DISPLAY_LANE`), present only in the Blocks
register and only IN ITS PLACE (`parentHolds` → `pickActions.blockInPlace`, 2026-11-08: a DAG block
under the global alone, a token block under its own snapshot — the one rule the releases, the ghost's
step and the card share; `src/engine/domain/CLAUDE.md`), its ghost hint "one on a bar or a
tile". **A register's tick levels list ITS subjects** (`ledgerMeasure.REGISTER_SUBJECTS`, the same day
— the Global card's next ghost offered DED under a tick whose only blocks were the DAG's): every
anchored snapshot in Metagraph snapshots and in Data blocks (since 2026-11-29: a tick whose snapshots
carried no data block still opens them, its cards say so), the block-carrying ones in Transaction blocks
(the block window's `tickBlockSnaps`) — `ladderLevels.registerNetworks`,
read by the explorer's level, the Metagraph card's pager and the tick ghost's step alike, and the
scene's tiles are the same row (`LedgerView`'s cargo reads it), so no surface lists a snapshot the
chamber does not draw. **Under a committed block the Metagraph snapshot slot is card or nothing** (user, 2026-11-08:
the two cards "switch places" — a DAG block commits no snapshot, and the slot's ghost dropped below
the block card, since ghosts wait under the chosen cards): a token block's snapshot is present, a DAG
block's slot shows no ghost, so the lane holds still. **No Node card there** (user, 2026-11-07: "node is really out of place in this view") —
nor anywhere in the view since 2026-11-08 (above). **A REGISTER OPENS ON ITS NOTE, AND THE NOTE
FOLDS ONTO ITS SEAT** (user, 2026-11-09: "Each view opens on the Gate AI cards, each sub-view should
do the same. The 'default' callout should be a 'metagraph snapshot' | 'transaction block' | 'data
block', when we close the AI card … the actual called out subject should be shown" — superseding
2026-11-08's "transaction block is the best card to open when we enter this view/mode"; then, the
same day: "changed my mind, for view-mode metagraph snapshots and data blocks the default callout when
AI cards is shown should be the global snapshot"). The card under the note is `REGISTER_REST`
(`src/store/mode.ts`): the GLOBAL SNAPSHOT in Metagraph snapshots and Data blocks, the live BLOCK in
Transaction blocks. A register switch is an ENTRY like a view's (Inspector counts it as one, so
`overridesOnViewEntry` pins the note open); the note is the box while nothing is chosen
(`focusSlotId`) and the callout names the rest card meanwhile (`calloutSubject`'s rest rule); the
note's − opens the card under it (`overridesOnNoteFold`, the focus the lane has without its note —
`useLadderFocus(true)`), so the callout and the box never disagree. `REGISTER_SEAT` stays what the
live follow seats (the block, the data block) and the lens-proof box under a filter. The store's `setLedgerRegister` drops the tick's rank on the way in, so a Global snapshot
card carried in is not the card under the note. A block is a sibling subject of the
tick, not the snapshot's child — so **its ghost has a step of its
own** (`railSiblings.blockStep`, 2026-11-07, user: "when clicked nothing happens"): the shown tick's
first block from the window (`useSiblingState`'s `tickBlocks`), through the block click's builder,
and the ghost keeps its lane place — `railCollapse.displayOrder` promotes the next-step ghost but
never past another step ghost (user: the node "sits above it"). Data blocks has no block slot: a
data block has no identity to select (not indexed, no parents, counted by the exact read), so its
subject is the snapshot's tile with the mark, and the Metagraph snapshot card's Data tab says the rest. Its six slots read only what is
held — the height as the head's chip; what it moved as the lead, ONE transfer named from → to in
short addresses (`midHash`), several counted; several transfers as the breakdown, one row each
from → to · amount · fee (`BlockRead.transfers`); parents, CHILDREN IN VIEW (a count within the
window's held reads, labelled so, never a total), signatures and fees as facts; the hashes in the
foot — and no sub-height (a `BlockRead` carries none); `railCards.test.ts`'s block cases pin the
slot. **The Blocks level's Amount and Fees count ONE chain** (user, 2026-11-10): a block's amount
and fee are in its chain's unit, so the list bars and states only the window's own network's —
the DAG's under All and the DAG filter, the token's under its filter (`blockMeasure.blockMeasureCounts`,
the band MOVED's rule, `movedChainOf`); under All a token block's row states neither (no bar, no
figure) and the two tiles say "$DAG" (`blockMeasureUnit`; "DAG only" until 2026-11-30 — user: "why
say $DAG only? Just $DAG"), the ticker under a filter; the set is Amount · Fees on one row
(`BLOCK_MEASURE_ROWS` — Height left the explorer on 2026-11-30), so the tag never cuts a name. The explorer's Blocks level states its one FLOOR on the heading row ("The DAG and the listed
networks; unlisted networks' blocks are not read" — the trail reads the listed transfer lists only),
and under it, where a token chain's walk was cut by its page cap (`BlockWindow.partial`), the blocks
not reached ("Older DOR blocks are not reached"). Under a network filter the window is that
network's own blocks (`src/data/CLAUDE.md`), so its span can read "last 15 days"; under the unlisted
filter the list, the band and RAW say "Unlisted networks' blocks are not read" (the list's empty state
says it, so the heading's floor line stands down — once, not twice). Every way the block window is
not here — not read, not reached, a failed read (around a pin or live), reading, a window holding no
block — is ONE sentence on all three surfaces, `ledgerSpan.blockAbsence` (beside the span words).
A filter holds the rows as it holds the chamber: a block whose accepting global the filter's
network is not in answers nothing — no commit, no hover, faint — in the explorer and in RAW
(`ledgerStory.blockRowLocked`, the tick rows' `tickLocked` and `Picking.tickHeldOut`'s rule). The vitals band swaps to `BlocksCells` and RAW to `datasection/BlocksTable`. The band's swap key
is the view, or `"ledger:blocks"` in that register (`useCellsKey` in `VitalsBand.tsx`, the one dispatch
for band and phone sheet, so the swap rolls). Its four cells (design round D5, 2026-11-07 — user: "do
your suggestion for vitals") are pure arithmetic in `src/data/blockStats.ts`: **BLOCKS**, the window's
block count with a per-hour sparkline across its span; **MOVED**, the sum of its blocks' transfer
amounts from LANDED reads only (each read's own `amount`, the decoder's transfer sum; `movedInWindow`; "12 of 30 blocks read" under the unit while any is
pending or missed, an hour holding an unread block a gap in its sparkline) in ONE unit — the DAG's own
under All or the DAG filter, labelled "DAG", since a sum across tokens would add unlike units, and the
token's ticker under its filter (`tickerOf`, the Block card's home); **BY NETWORK**, a `MicroBars`
share of the window's blocks per network in the catalog's order, named and hued (`nodeRow.networkMark`,
the one label-and-hue rule, the unlisted set's neutral included), past four rows folded by
`bandParts.foldOther` (Geography's regions and Data blocks' BY NETWORK fold through it too), one row under a
filter; **LAST BLOCK**, the age of the window's newest block in `ageWords` (seconds under a minute) beside
its network. **Since 2026-11-20 LAST BLOCK leads the band** (user: "move it to the top of the list"; the
phone sheet's first card, the desktop's leftmost) and states the AGE ALONE (user, 2026-11-30: "just
the age" — the usual-gap track with its needle and "longer than usual", design A2 of 2026-11-20, went),
and BY NETWORK is **NETWORKS TRANSACTING** in the Metagraphs anchoring card's shape — the total on
the left, busiest first, the window's reach in its aside. BLOCKS and
MOVED state the window's reach in the aside, the register switch's own span words (`blockSpanWord`); a
window pinned around a past time is read as that window (its frame ends at its newest tick), and only
LAST BLOCK, a claim about now, says "Window pinned to a past time". The window lists only
block-bearing global snapshots, so an hour with no tick is zero blocks; a bin wholly older than a FULL
(or cut) window's oldest tick is a gap, and a full window that does not reach back an hour states
BLOCKS as a floor, "at least N" (rule 10). The DAG's height is not on the band: the Block card's chip
and the note state it. No tip is shown anywhere (user: "Open tips remove it from the AI note and also
from the vitals"). RAW lists ONE ROW PER
TRANSFER (D3, user: "per transfer is useful" — `BlockRead.transfers`): FROM · TO · AMOUNT · FEE · BLOCK
· ACCEPTED INTO, grouped by accepting global with the log's own `GlobalGroupPlate` (the plate
commits/releases the global, the chevron folds); a block whose read has not landed lists one row
"reading…", a failed read says "read failed", and the phone keeps from, to and the block (the measures
are the card's). A row's click commits its block (`blockSelectActions`), the committed block's rows
say LIVE or PINNED in the state species, and its group starts open. The Block card's door is `trendDoors.openBlockRecord` (spends any armed `logSeek`,
so a door after a door inherits nothing). Pinned by `src/data/blockStats.test.ts`,
`components/feedReadBoundary.test.ts` (`api-blocks` readers hold the feed) and
`components/rawSurfaceBoundary.test.ts` (the register compare stays inside `RecordsSurface`).

**WHICH SUBJECT THE SNAPSHOTS VIEW LABELS ON THE SCENE is one pure decision**
(`src/engine/domain/calloutSubjects.ts`, 2026-11-07 — user: the Data block "has no callout yet", and
in Transaction blocks the block label stood "even if the metagraph rung is selected … needs proper
code and testing"): `SceneCallout` draws the model it names and `CalloutSync` anchors the same
subject, so neither owner carries a chain of its own. **ONE LABEL, THE BOX'S** (user, 2026-11-08: "Two
callouts is too much in the snapshot view, 1 callout that relates to the subject, nothing else" — the
pair's second label on the global's bar, 2026-10-03, is retired with `#callout-2`): the open card's
subject — the Global snapshot card's bar, the Metagraph snapshot card's tile, the Transaction block's
place, the Data block's mark, the Metagraph card's lane (else the snapshot inside it, else the global);
with no subject card open, the register's live subject — the newest block in Transaction blocks (no
global is drawn there, D3), the global snapshot in the other two. Its test is the matrix.

**A register the filtered network makes no subject for says so, and is INACTIVE** (user, 2026-11-29, reversing 2026-11-19's "stays selectable"; first asked 2026-11-19: "what to do when we filter on … UP and are looking at transaction
blocks … or use the switcher?"). A transaction block is a cL1's, a data block a dL1's
(`viewPolicy.REGISTER_LAYER`); `composition.registerHasSubject` — the ONE question the Engine, the
follow and the HUD ask — reads the layers the network DECLARES (`MetaInfo.layers`: the directory's layer
URLs for a metagraph, the protocol's own L0 + cL1 for the DAG), never its node roster: a cluster read that
failed comes back as no nodes, and an absence inferred from it would state what nobody observed (review
I1). Nothing declared is UNKNOWN, never a guessed absence. Metagraph snapshots is never gated. Under a
no-subject register the follow is paused and releases the seat it held under the previous lens (the live
block or data block). `components/useRegisterScope.ts` is the HUD's reading: the switch's chip is
dimmed and not pressable (user, 2026-11-29: "says 'n/a' but it's still clickable, make it inactive";
from 2026-11-19 it kept its full strength and stayed pressable), its accessible name saying which
layer is missing (`views.layerPhrase`, one home); entering it under the filter releases the
snapshot the last register's follow seated (`switchLedgerRegister`), and open when the filter is
set, which never moves it, the chip stays lit and the line under the switch, the band (one card), the
explorer and RAW all say ONE sentence
(`views.registerAbsence`: "UP runs no data layer (dL1), so it makes no data blocks"; the DAG's keeps "The DAG's own
snapshots carry no data blocks"), and Transaction blocks reads no window for it (`blockWanted`'s
`makesBlocks`, status `unread`).

**The Data blocks register (D6, 2026-11-07) is the Metagraph snapshots register's surfaces with the
DATA leading.** The global snapshot's scene label speaks the register's subject there (user,
2026-11-07: "snapshot anchor should show information related to the sub-view"): "10 data blocks" with
a "23 updates" chip from the exact read (`SceneCallout`'s `dataLead`, keyed on
`REGISTER_MEASURES[register].dataOnly`; under a committed network, that network's own; NO lead until
the read lands — never the other register's anchors fact, user 2026-11-07 on a reload), where the
Metagraph snapshots register says "N metagraph snapshots" and its size. **The DATA BLOCK card**
(`inspector/DataBlockPane.tsx`, 2026-11-07 — design round pick D2, "the batch"): the register's
own slot under the Metagraph snapshot (`DISPLAY_LANE.ledger`, after `block`, the lane's last; a
subject of its own, not the snapshot's child rung), present in Data
blocks alone and only under the snapshot that carried it (`parentHolds`), named by its place in
that snapshot ("3 of 10"), its UPDATES BY KIND as the body — and on a Digital Evidence block a
second table, BY ORGANISATION (2026-11-27): each organisation's dot in its palette hue
(`palette/submitterHue.submitterHudCss`, the muted ink outside the busiest seven), its name or "Org
<first 8 of id>" (`submitterLabel`, names from `useSubmitters`' 24-hour answer), its batches right-aligned,
each row previewing its organisation on `hoverSubmitter` (the chamber lights its bands; a preview, never
a commit), while a Dor block states one fact, "Checked in by N devices" (devices are counted, never
named), and an unread block keeps its unread wording — "Signed by N dL1 validators" and Size as
facts (a fact row, as the global and metagraph snapshot cards state theirs), a "Block records" door onto the snapshot's RAW record, and a foot with the
snapshot's ordinal and the DIGEST (`DataBlockSummary`, never a hash). Its ghost's step is the pinned
snapshot's first data block (`railSiblings.dataBlockStep`), its pager EVERY data block of its global snapshot,
across the tick's data-carrying snapshots, oldest snapshot first — a step into another snapshot commits
it, the click's own builder (`siblingSet("dataBlock")`; user, 2026-11-09: "ensure they have the range to
swipe of >1 blocks in its parent global snapshot" — it paged its own snapshot only, and the Block card
had no pager at all: `siblingSet("block")` now steps every block of the tick), **and LIVE seats it** (user, 2026-11-08: "entering data blocks, open the
data block card"): the register's follow rides the live snapshot's FIRST data block through the
non-bumping `advanceDataBlock`, as Transaction blocks rides its newest block, so the Data block card
is the register's seat (`REGISTER_SEAT`, `src/store/mode.ts`, the one home of which subject a register's
live follow seats; the card under the note is the global snapshot's, `REGISTER_REST`); a reader's step to another block holds, and a release re-seats on the
next beat, the live block's own rule.
**The Global snapshot CARD's body holds every register's section as COUNTED TABS** (user, 2026-11-29: "what about always showing both?" — Snapshots · Transactions · Data blocks, each with its count, the Metagraph snapshot card's shape, `CABINET_COUNT_TAB`; the card opens on the switcher's register and a register switch re-opens its tab; it showed the register's section alone from 2026-11-07, user: "work on the global snapshot body also"):
`inspector/SnapshotRegister.tsx` (the design round's picks, data 1 / transaction 1) —
`BlocksAnchored` in Transaction blocks: "Accepted N blocks" and THE BLOCKS THEMSELVES as rows
(the explorer's block row: ticker in its hue, short hash, amount moved — a dash until the read
lands) — READINGS, not doors, like every breakdown row (user: the block rows were "clickable /
colored" where the others are not), the committed block highlighted in place in its hue; `DataAnchored`
in Data blocks: "Carried N data blocks with M updates" and a DATA UPDATES breakdown by network
(`AnchoredTags.BreakdownRows`, the one breakdown-table row; a network with none left out) — else
`AnchoredTags`. The explorer keeps every Snapshots level and its measure set is **Data updates · Fees · Metagraphs ·
Size** (D7, user: "instead of adding 'data updates' use it to replace 'anchors'" — Data updates takes
Anchors' place and leads, four tiles two by two so its name is whole; the network level is Data
updates · Fees · Size; `ledgerMeasure`'s `DATA_*` lists; the register's own pick, `store.dataMeasure`,
starting on it; the Metagraph snapshots register keeps Fees · Anchors · Metagraphs · Size): a
tick row's figure is its data updates, a network's and a snapshot's their own, read off the exact read
(`ChannelSnapRow.dataTxCount`); **the tick's levels list only the snapshots that carried data
blocks** (user, 2026-11-07: "a metagraph that anchored but had no datablock … don't show it" — a
dataless snapshot is not the register's subject, as a blockless one is not Transaction blocks';
`ladderLevels.dataCarryingNetworks` under `REGISTER_MEASURES.data.dataOnly`, the same list the
Metagraph card's pager steps in `useSiblingState`; before the tick's exact read lands nothing is known
to carry data, so the level is empty, never guessed), a tick none of whose snapshots did is FAINT (it
is a global snapshot and stays), and a network one of whose snapshots there could not be decoded
states no figure (the exact read leaves its `perMeta` count off — unknown, never 0, review M5). The card is the metagraph snapshot card, whose
Data tab states "Data updates N" from the exact read with no Decompress (`metaSnapDataCount.test.ts`).
RAW is the Metagraph snapshots register's anchor log (its records are metagraph snapshots). **The
note is the register's own** (2026-11-07, user: "AI card content for each sub-view … focus on each
separately" → option 2): `noteSubject`'s `REGISTER_NOTES.data` is the `data` NoteView — the DATA
BLOCKS note, written from the LIVE WINDOW (the newest 50 global snapshots' exact reads,
`app/api/notes/dataWindow.ts` through the route's own day-long cache, `app/api/snapshot/cachedExact.ts`)
when the note is written, hourly with the ledger's and the block DAG's (`warm.ts` HOURLY): which
networks carried data blocks over those minutes, how many, with how many updates, over the ticks
read (`src/data/noteFactsData.ts`, a floor where a read did not land). Its span chip reads "the live
window"; the note names the minutes itself and the window's END, never "right now" (user,
2026-11-10: it is written hourly and read for up to an hour after) — "Over the last 8 minutes to
07:21 UTC, …", the end a `time` fact (a UTC clock time, the zone named, since a note is written for
every reader) that the honesty gate reads as a phrase, not as numbers. No sampled series holds a
data-block count, which is why it is the live window and not the last 24 hours. The band swaps to `DataCells` (`"ledger:data"`, `REGISTER_CELLS` in `VitalsBand.tsx`)
— TWO cells since 2026-11-20, `src/data/dataStats.ts`'s arithmetic over the ledger source's ticks as far
as their reads have SETTLED (`settledTicks`: a tick whose read is in flight is arriving, not unread, so a
new global never flashes a floor): **METAGRAPHS WRITING DATA** (user: "'last data block' and 'metagraphs
writing data' can be combined") — each metagraph's data blocks as the bars, busiest first, the age of its
last one in a column after the count (`MicroBars`' `trail`, `relativeAge`; none in a past window), the
total on the left, the window's reach in the aside; and **DATA UPDATES** — the count, a floor said "at
least" (user: "in data updates sometimes there is a text underneath? it's confusing"), drawn as the
Anchors by metagraph chart (`StackColumns`, one column per global snapshot, its updates stacked by
metagraph, `dataUpdatesStack`; an unread tick the neutral stub). The register reads its WHOLE window on
arrival (`RawSnapshotBridge`, `dataStats.unreadOrdinals` — a missed read is its own retry's, never
re-asked per tick). The Snapshots band's "Anchors by metagraph" chart is NOT a fourth cell: it plots the
measured history's 24 hours, and the band states one window — here the source's minutes. Under the
DAG filter every cell says "The DAG's own snapshots carry no data blocks".

**The placeholder views host NO facts cards at all** — `detailsCards` returns `[]` outside the 3D
views (user, 2026-08-10). A live node card, status pill and real ids beside a `preview · in development`
wireframe is exactly the mixed signal rule 10 exists to prevent, and it arrived half-formed anyway: with
no ladder for those views every present card fell through to Inspector's trailing non-ladder pass, which
excludes the context card, so the node card rendered with **no network plank above it** — and correctly
re-grew Country and Hosting, since the pile-dedup rule found no ancestors. It is a view gate, not a
selection change: the store is untouched, so returning to a 3D view restores the whole pile. This
matches the left rail, which shows no tool card there either.

**Bottom — the VITALS BAND** (`components/VitalsBand.tsx`, 2026-08-30 — the vitals left the crowded
command bar; docs/superpowers/plans/2026-08-30-vitals-bottom-band.md is the plan). A slim full-width
row of **read-only info cards**, one set per STRUCTURAL 3D view (History's band holds the timeline
instead — see the `bandContent` rule below): hyper leads with a composition DONUT (the four
counts are shares of one fleet — the one honest home for a donut) plus its legend; geo shows its
footprint numbers plus a nodes-by-country micro-bar row; the ledger shows its two rate cards (number +
sparkline off the live buffers) beside the declicked tick bar-chart. This deliberately widens the old
snapshots-only rule (2026-08-12): each band is the view's OWN vitals — the numbers the bar's vitals
region used to show — so nothing generic returned. **The band's plate takes no pointer events**
(`pointer-events-none` — user: "no clicking etc required"): every route the old strip's clicks served
survives in the explorer rows and the global card's pager. **No exceptions in the structural
views**: the band carries no link to the History view (user, 2026-09-19 — the command bar's view
switch opens it at every width, so a tab on the band was a second door to the same room); the
band's one interactive tenant is the History view's own timeline (`bandContent === "timeline"`).
Colour is rule 3's: structural cyan, the
identity hue only under a committed filter — resolved once per band (`useVitalsScope`) and handed to
every chart as its `accent` prop; the band wears NO filter-scope hairline (user, 2026-08-30 — the
charts themselves state the scope). Identity is never colour-alone — every donut segment, country bar
and rate is named by its own label. Both presentations (the desktop band and the phone strip row)
render ONE `ViewCells` dispatch, so a cell added or gated reaches both in the same edit; the ledger
row reads the snapshot feed ONCE and passes it down.

The cells are per-view and ordered by the user (2026-08-30): hyper coarse→fine (METAGRAPHS with a
by-type breakdown — `networkKind` is the type's one home, icons from `METATYPE_ICONS` on the
filtered face — then NODES, the NODE COMPOSITION donut, NETWORK LAYERS as RoleChips micro-bars);
geo is three cards of ONE shape since 2026-10-18 (TOP REGIONS · TOP COUNTRIES · TOP PROVIDERS —
the regions card was NODES, a fleet total over a sub-region breakdown, until the user asked for
it to count regions in its hole like its neighbours count countries and providers); before that
geo paired each total with its breakdown (NODES · TOP COUNTRIES · TOP PROVIDERS — the first two
renamed/reshaped 2026-09-01: NODES gained a located/unplaced split, because a card with no breakdown
is the boring case by construction and that split is the one breakdown belonging to THIS view rather
than its neighbours — a node the lookup could not place sits in no country ring and no provider ring,
so it is also the basis both cards beside it silently assume; and "nodes by country" became "top
countries", since the card shows three plus a remainder and the old name promised the whole
distribution); the ledger reads the rates first (number + stretch sparkline, units spelled `/hour`),
then WHO AND HOW MANY — METAGRAPHS ANCHORING, the total of metagraph snapshots anchored over the
window on the left and each network's count as a bar row, busiest first, folded to four rows (user,
2026-11-09: "show how many each metagraph anchored with the total on the left … after global
snapshots"; it was a roster of ticker chips with the NUMBER of networks as its lead) — then the
declicked tick bar-chart, which is **STACKED per metagraph when unfiltered** (user pick,
2026-09-01 — every metagraph, always, not a top-N). The bar's HEIGHT is unchanged, so it reads as it
always did at a glance and gains WHO underneath. Three rules keep it honest: the segments must SUM
to the bar, so whatever `metaCounts` could not attribute is drawn as its own neutral segment rather
than dropped (the donuts' `other` rule); a tick with no attribution is not a tick with no anchors,
so it paints whole in the accent — "this many anchored, by whom is not known here"; and order is the
CATALOG's, never the per-tick counts, since sorting by size repaints every bar as the window shifts
and a segment that moves cannot be followed. Identity is not colour-alone: the METAGRAPHS ANCHORING
card immediately to its left is its NUMERIC legend — the same `m.<id>.snaps` series summed over the
same window (the live anchor index's `metaCounts` until the store answers), the same `identityHudCss`
hues — so the pair reads "how many, by whom" then "when".

**A TOTAL LIVES INSIDE ITS OWN BREAKDOWN, AND LEADS IT** (user, 2026-08-31): a bare number card
beside the list that breaks that number down says the same thing twice, so `COUNTRIES` folded into
nodes-by-country and `PROVIDERS` into top-providers, and hyper's `NODES` went entirely — the
composition donut already totalled the same fleet. The merged shape is `DonutTotal` + `MicroBars`:
ring, then the total at the band's own number size, then the rows. Two rules hold it honest — the
ring must PARTITION the population, so a top-N chart carries its remainder as an `other` segment
rather than drawing three slices as the whole (a list's fold is `bandParts.foldOther`); and the total is the LARGEST type in the card, never
the smallest (it briefly sat in the 44px donut hole at 11px, which made merging a demotion).

**A card is TWO SEGMENTS: a LEAD and a DETAIL, split by a hairline** (user, 2026-09-01). The lead is
the headline total the card exists to say; the detail is its breakdown. `BandCard` takes the lead as
a prop and the detail as children, and draws the divider only when both are present — either may
stand alone (geo's `NODES` is lead-only; `NETWORK LAYERS` and PulseStrip's poll cards are
detail-only). Three rules keep the row from going ragged, and all three answer the same complaint
("the details are right next to the total while there is a lot of white space on the right"):

- **Every card takes an EQUAL share of the row** (`flex-1 basis-0` with `min-w-0`, `bandParts.tsx`'s
  `BandCard`; it takes no width prop): a cell's share is its designated space and its content fills
  it, the eyebrow truncating first when the card is tight. A `className` (e.g. a `min-w` floor for
  the stacked chart) is the only per-card adjustment.
- **`MicroBars`' track is proportional but CAPPED** (`BAR_TRACK_MAX`), and the block is sized to
  what its rows can spend and marked `data-fit`, so `BandCard` shrinks the detail to it and CENTRES
  the whole body — lead, hairline, breakdown — in the card's share (user, 2026-09-29: "centered in
  their allocated space"). The phone sheet's uncapped column keeps filling (its own tier). The
  original 72px constant made every bar row intrinsically sized, which is where the dangling white
  space came from; an uncapped track is the opposite failure — a bar running the width of a 1600px
  row stops reading as a quantity.
- **A card may merge a claim with its EVIDENCE.** Hyper's type and layers were two cards until
  2026-09-01, when the user pointed out they are one reading: "the type is the 'total' and left
  section, while the layers are the details that confirm that type — e.g. a 'data' type has a number
  of L0 and dL1 layers and 0 cL1". Split, the reader had to carry the type in their head to the card
  beside it. Merged, the lead states the characteristic and the breakdown evidences it — which is what
  the two-segment grammar is for. It merges only under a COMMIT: unfiltered there is no single type to
  lead with, so the layers keep a card of their own.
- **An instrument CLAIMS the card's height.** The body is `items-stretch`, `MicroBars` distributes
  its rows with `justify-evenly`, and the charts fill rather than sitting at a fixed box. Once the
  band went to a fixed `--vitals-h` the leftover showed up as dead bands above and below every
  reading — a four-row card filled its body while a two-row one floated in the middle of one. Watch
  for wrappers BETWEEN the body and the instrument (the country card has one): they need
  `self-stretch` too, or the rows bunch inside a content-height box while their neighbours breathe.
- **A sparkline is bucketed, not sliced** (`Sparkline maxPoints`) — bucketing by mean keeps the
  window and lowers the frequency; slicing would silently shorten the window the rim states. A
  null bucket breaks the line (hole ≠ zero) and an isolated measured point draws a DOT
  (TrendChart's device — under connectNulls=false a dotless isolated point paints nothing).
  It draws History's line — straight segments, round joins — over a faint fade of the same hue,
  with a dot on the newest measured point (2026-11-22; a smoothed curve swings past its buckets).
  The fade runs to the window's own minimum, so it carries shape, never magnitude.
- **Bar rows keep ONE pitch** (`MicroBars`, a fixed gap, centred): spread evenly, a three-row card
  had a looser rhythm than the four-row card beside it. **A stacked column is slim** (`StackColumns`,
  7px at most with 4px between): wide and near-touching, a window of them read as one saturated
  slab. **Node status leads with the share ready**, derived from its own rows.
- **The dropped-feed dot is `inline-block`** (`NoSignalDot`): as a plain inline box it ignored its
  width and height and only its halo painted, a dim red square at the band's left edge.
- **The band's height is FIXED** (`--vitals-h`), not content height. Left to its content it measured
  81 / 72 / 62px across hyper / geo / ledger, and since the band is anchored at the BOTTOM that
  showed up as its top edge jumping on every view switch.

⚠️ **THE OPACITY LADDER IS THE DONUT'S ALONE.** `MicroBars` mirrored `DONUT_STEPS` until 2026-09-01
so a ring beside rows had a key — but only the cards WITH a ring passed them, so `Node composition`
ran bright→faint beside `Network layers` running flat, and two cards in one row read as two different
hues of one token (user). Adjacent arcs of a single colour genuinely need separating; labelled rows
do not — every row is NAMED and the slices are in the same order, which is how a legend works.
Don't reintroduce per-bar opacity.

`compositionCounts` lives IN VitalsBand (its one consumer since the
top-bar cluster retired). The band dims with the rails on `useSceneYield` and its plate is the
command bar's own `--topbar-glass`. **Its horizontal inset is `--bar-margin`, the COMMAND BAR's own**
(user, 2026-09-01: "the bottom bar should be the same exactly as the top bar") — one token read by
both, resolving to `--rail-margin` at desktop, where the band's edges must align with the rail cards
and clear the RailThread rulers, and to a wider 16px below 1100px, where the rails are edge tabs and
there is nothing to align with.

`BottomStream` is the **one publisher**: it both mounts the band and writes `--bottom-reserve`, from
the one policy flag `VIEW_POLICIES[mode].vitalsLane` **AND three deliberate gates** — the scene pose
(user, 2026-08-15: the raw layer pages history the lane wouldn't describe, and needs the space), the
rails (user, 2026-08-30: presentation mode shows just the 3D, so rails-hidden hides the band too), and
the phone (the dock + sheet own that edge; the dock's own VITALS section hosts the SAME cards as
a full-width stack — `VitalsDock` + `VitalsSheetBody`, since 2026-09-03; the filter strip's
second row was their first phone home and was retired the same day, because riding the top bar's
one grow-downward slot surfaced them under WHICHEVER strip opened, the pulse strip included).
Presence and
reserved space can't drift once hydrated; the token's static default in `globals.css` is the band's
own reserve (**`112px`**), matching the BOOT state (hyper's lane is on, SSR assumes desktop) so the
rails keep clear of the band before the effect runs. The SCENE⇄HUD toggle is the one `railsHidden`
writer, and it clears its own state when the viewport drops below 1100px — below that the control is
CSS-hidden and SCENE has no meaning, so a stuck `true` would strand the band and the camera's
rails-lean with no visible way back.

⚠️ **THE BAND'S CONTENT IS A POLICY ROW, AND ITS ONE INTERACTIVE TENANT IS THE TIMELINE**
(2026-09-18). `vitalsLane` says whether the band MOUNTS and reserves space; `bandContent`
(`"vitals" | "timeline"`) says what it HOLDS — two questions, two rows, because the History view
answers them differently: it mounts the same band at the same `--vitals-h` behind the same
`--bar-margin`, and fills it with `components/TrendTimeline.tsx` instead of read-only cells. The
dispatch is the ONE `ViewCells` function, so the desktop band and the phone Vitals sheet can never
hold different things, and the gate is the policy row rather than `mode === "trend"` (convention 7 —
a sixth view must answer for itself instead of inheriting "vitals" by silence).
**The plate stays `pointer-events-none`.** "No clicking etc required on any visualization here at
the bottom" (user, 2026-08-30) is a rule about VITALS, which are readings; a timeline is a control,
and a track you cannot press is a picture of one. So the timeline re-enables pointer events on ITS
OWN ROOT and nothing else — every other view's band keeps the charter and the orbit drag keeps
passing through. The sheets' `sceneCover` clip still governs it: measured, a covered strip hands
both paint and hit-testing to the sheet above.
**The Time range group stands above the band's right corner again since 2026-10-03** (user: "what about moving the time-range control just above the vitals section, right side?" — it was inside the band, on the left, from 2026-09-29; `TrendTimeline` records all three placements and why, without the "Time range" words: "it's obvious"). The original note: **The track takes the whole band and the window pills stand above its top-right corner** (user,
2026-09-26, two rounds — first over the corner, then "above the bottom section, not on top of it";
the band's clip opens its top edge for them, and `BottomStream` reserves their room while the
band holds the timeline). The band held three columns — the track, a CURSOR readout with a 16ch reserve, the
pills — and the two side columns cost the track a third of the lane. The readout is gone: no cursor
line IS "none picked" (the brush's own rule for ALL), and a picked instant is stamped on the track
beside its line, low by the handle where the pills cannot cover it, flipping to the line's left near
the right edge. On the phone arm the pills keep their own row above the track.
**The gesture split is the decision: a CLICK sets the cursor (`trendCursorMs`), a DRAG brushes the
range (`trendRange`)** — press inside the span ON SCREEN to pan it, press an edge to resize it, `×`
or Escape clears it. ⚠️ **What is DRAWN is what is GRABBED** (`drawnSpan`, one function read by both
the paint and the hit test): the track shows `trendRange` when one stands and otherwise the span the
window pill implies, and computing those two separately left the visible rectangle ungrabbable in
five of the six window states. Panning or resizing a window-implied span COMMITS it as a range —
that is what the gesture means. Both gestures want the whole track and the alternative (a modifier
for one of them) is unreachable on touch, which is the surface this most needs to work on; TRAVEL is
the one discriminator every pointer type reports. The cursor is a COMMIT — it persists when the
pointer leaves, because the rail reads it — while hovering previews a faint line locally and writes
nothing (rule 9). Every decision a pointer makes is pure and tested in
`src/data/trendTimeline.ts`; the component is a shell over it, split in two at ~300 lines —
`TrendTimeline.tsx` is the band TENANT (which payload, the readout, the pills, the honesty
states) and `TrendTrack.tsx` the INSTRUMENT (the SVG and every gesture), because the track's whole
subject is a geometry it measures itself and nothing above it has those numbers. The window pills
and the scale pill live in `components/trendPickers.tsx`.

**THE SCRUB IS THIS VIEW'S PRIMARY GESTURE, AND FOUR SEPARATE MEMO FAILURES MADE IT UNUSABLE.** All
four were invisible in review and visible only in a frame counter, so they are recorded with their
measurements — this is the shape the next one will take too.

⚠️ **The scrub writes ONCE PER BUCKET, not per pointermove** (`sameBucket`, both gestures): the whole
stack subscribes to `trendCursorMs`, so every write re-plans the fetch and repaints five charts,
while two instants inside one bucket paint the identical frame. Measured on phone, a 300-event
precise scrub went 271 writes / 1084 slice assemblies / 2.9 FPS → 45 / 0 / 9.8.

⚠️ **A memo is only worth its key.** Two references were being rebuilt on the very renders the
memos existed for: the shell's `leadingTrim` call (it returns its input unchanged ONLY when there is
no leading gap, and the live `all` window always has one), and the stack's triple `metricSeries`
pass. Both are memoised — and instrumenting the scrub turned up a third, a LAYOUT one: the cursor
readout was content-sized beside a `flex-1` track, so a stamp changing width re-measured the track
and re-derived its whole x↔ms geometry mid-gesture. A value slot reserves its width (the `NodeStars`
rule, reaching a committed value). Across a 200-event scrub: `metricSeries` 8262 → **0**,
`globalSeries`/`trackRuns`/`axisTicks` 306/334/334 → **0**.

⚠️ **The charts themselves were the rest of it — the cursor is DRAWN OUTSIDE the memo** (2026-09-19).
With the shared cursor as a recharts `ReferenceLine`, a bucket write re-rendered all five planes'
charts: measured over a 60-step scrub of the `all` window at 1500×1000, **22.1s / 2.7 FPS / 600 plot
renders → 1.4s / 40.7 FPS / 0**, and the hover sweep over the Networks rows **8.0s / 2.7 FPS / 220 →
0.44s / 36.5 FPS / 0**. Two halves, both structural: `TrendChart`'s recharts subtree is a
`React.memo` child (`TrendPlot`) whose props are the SERIES alone, and the cursor is a 1px CSS
overlay beside it, positioned by `cursorFraction` over the chart's own numeric axis — `calc()` on a
percentage of the plot box, so it needs no measurement and rides the plane's projected scale for
free. `components/trendStackBoundary.test.ts` pins both halves, and the plot box they rest on: the
chart keeps `<YAxis hide` (a shown axis would reserve width) and the one `PLOT_MARGIN` that both the
plot and the overlay inset by.

⚠️ **A memo is only worth its PROPS, and a hook that composes a fresh view object every render
defeats one silently.** `useTrendRoster` runs its expensive pass in a `useMemo` and then returns a
`{…}` built from it — which for one round was a new reference on every render, so a consumer's
`useMemo([roster])` could not tell content-free churn from a real change, and the first cut of the
measurement above came back no faster at all. The hook memoises its RETURN as well, on the pass plus
stable or primitive fields, so `roster` itself holds still and a consumer may depend on it or on
`roster.rows` alike. Keep it that way: every field it returns has to be the memoised pass, a
reference its caller holds still, or something derived from a primitive dep — a field computed
inline in the return would quietly restore the bug for every consumer at once.

### Boot entrance, routes & the doc overlay (2026-09-04)

**Adding a view is registry-driven — consistency is the default, not a checklist.**
- A **3D view**: `Mode` union → a `viewPolicy` row (convention 7: inert until it opts in) → a
  `focusLadder` row → a `SceneView` (rule 6's contract) → a `VIEWS` entry in
  `components/views.ts` (name + slug + desc). The bar button, the route (`app/[view]` +
  sitemap read `ROUTED_VIEWS`), the footer link, the gather/entry choreography, boot staging
  and the URL bridge all follow from those homes.
  **History proved it** (2026-09-18): a fourth view landed through exactly those registries plus
  `cameraRig`'s `FOCI`/rest-pose entry and a `sceneRig` row, and the policy row grew six fields
  rather than the app growing six mode compares — `fleet` (placed or parked), `rawSurface` (which
  register RAW shows), `chartStack` (does the DOM plane layer mount), `autoRotate` (does the camera
  idle-orbit; it replaced a `mode !== "geo"` deny-list that had already silently handed the new view
  hyper's spin), `bandContent` (vitals cells or the timeline) and `show.trendGround`. Each is the
  same move: a question the app was answering by silence becomes a question every view answers.
- **The placeholder is ONE view** ("soon", consolidated 2026-09-04 — three modes said the same
  nothing three times): one dimmed "Coming soon" bar entry, one FLAT policy row, and the
  Blueprint GALLERY inside it previews every coming feature (each keeping the mark it wore as a
  bar button). A future placeholder is a gallery entry, not a Mode.
  **The gallery is DRAWINGS ONLY on a loose table** (user, 2026-10-02 — option B of
  `docs/superpowers/design/2026-10-02-soon-gallery`): no names, icons or captions, the wireframes
  at different sizes and slightly turned with empty dashed frames among them, so nothing reads
  as first — a captioned row was a roadmap. Static, takes no pointer events; a tall arrangement
  on phone keeps clear of the parked node columns.
- **The doc page's one door is the footer's About link** (2026-09-28 — user: "doc pages
  are not settings"; they rode the SettingsMenu as a Pages section from 2026-09-08 until then,
  and `InfoMenu.tsx` retired with it). The in-view ABOUT row in the bar is orientation for the
  current view, not a doc page.
- A **doc page**: one `DOC_PAGES` entry (everything derives: type, paths, titles, docForPath),
  its component in `components/docs/` + one line in DocLayer's `DOC_COMPONENTS` map, a thin
  route file passing `doc`, a footer `DocToggle`. The engine's bare stage, both transition
  signals and the roll grammar follow automatically; the store's `docPage` union is the one
  deliberate duplicate, and tsc flags it the moment the registries disagree.
  ⚠️ **The registry is for PROSE OVER THE BARE STAGE, and nothing else** (2026-09-18). A view's
  data belongs to the raw layer through its `rawSurface` row, never to a doc page.

- **The HUD arrives staged** (`useBootStage` + `BootFade`, wired in `AppShell`): command bar when
  the engine is up (or failed — chrome is controls), rails/dock/footer on first data, vitals band
  on live; latched, paced `STEP_MS` apart, force-completed by an 8s timeout so chrome never hides
  behind a dead feed. `BootFade` is a plain opacity wrapper (trap-2 safe, `inert` while hidden) —
  never add a transform there, RailThread measures rects mid-fade.
- **`AppShell` is the app** — `/`, `app/[view]` AND the doc routes all render it; `RouteSync` is
  the URL↔state bridge (seed mode on mount, shallow pushState for `docPage ?? mode`, popstate
  back), `components/views.ts` the one view/doc vocabulary home (TopBar's VIEWS lives there).
- **/about is the DOC OVERLAY, not a page** (user: footer navigation must not reboot
  the engine, and the live scene is the backdrop): `store.docPage` + `DocLayer` (scrollable
  veil over the scene, Escape closes; content in `components/docs/`, dynamic-imported so the
  chunks split; the routes pass `doc` so /about's prose still server-renders for crawlers) +
  `DocGate` (rails/dock/band/callout/sweep UNMOUNT while open — BottomStream's cleanup zeroes
  the reserve, which also folds the footer tuck). TopBar hides its scene-action controls
  (filter, presentation) while a doc is open; `setMode` closes any open doc by design.
  **The doc's edge rulers are `RailThread standalone`** — the SAME component, deriving its x
  from `--rail-margin` instead of measuring the (unmounted) rail columns, rendering ruler +
  identity spine with no card marks; DocLayer keys its `signal` prop on the RISEN document so
  the travelling switch-pulse plays on each arrival. Two wrong cuts preceded it the same day
  (column-flanking spans; an `.ig-sheet-edge` reuse whose comb pointed the wrong way) — the
  rails belong at the VIEW edges, drawn by the one existing instrument, never re-built.
- **The footer is a full-width strip, one row, one separator species (the mid-dot)**: view links
  (`FooterViewLinks`, store-committed) · About (a store toggle via `DocToggle`) ·
  Source code (octocat) · Constellation (the $DAG mark + siteUrl via `metagraphById("dag")`).
  In-app it tucks `min(10px, --bottom-reserve)` under the vitals band (the corner-notch fix) and
  the band sits flush on it. The brand waveform's one `d` is `components/brand.tsx`.
- **The vitals band does NOT inset by the tablet sheets** (user reversal, same day it shipped):
  the sheets overlay both bars alike; `sceneCover` stays published for the callout — and the
  band **CLIPS its paint by those covers** (user, 2026-09-04: "flickering when the explore and
  bottom bar overlap" — the sheet's glass is translucent, so a band still painting under it
  bled through as shimmer on every tick and a double-exposure under the yield dim; the
  clip-path rides the covers with CSS max() so desktop/phone's 0 cover is identity).
  ⚠️ Its transition is ONE `[transition:…]` arbitrary property on purpose: two `transition-*`
  utilities in one `cn()` are a twMerge group, so the later silently DROPS the earlier (the old
  `transition-[left,right]` died this way under `transition-opacity`, found by reading the
  computed style), and the comma'd `transition-[a,b]` arbitrary-VALUE form is the DocLayer
  compile trap besides. `motion-reduce:!transition-none` needs its `!` against an
  equal-specificity single class (trap 4's family).
- **The tempo family is tokenized** — `--tempo-beat` / `--tempo-signal` / `--tempo-roll` (0.65s,
  with `--ease-roll` its one ENTRANCE curve — exits keep ease-out) in globals.css `:root`, plus the
  text-arrival pair `--tempo-doc-sheet`/`--tempo-doc-rise` and the card lag `--tempo-roll-lag`;
  the 150ms disclosure clock deliberately is not (its header says why). Titles (`.roll-in`) ride
  the text clock; the odometer keeps `--tempo-roll` — digits are an instrument, not arriving text.
- **THE NO-POP RULE** (user, 2026-09-04, several rounds): a view-scoped HUD surface never pops on
  navigation, and **the swap unit is what CHANGES, not the zone**. Fully view-scoped content (the
  vitals cells, both presentations) takes `components/RollSwap.tsx` — out-beat then keyed arrival
  in tw-animate's own vocabulary; render from the KEY, never live state; the vitals' `[&>*]` cell
  rules ride the wrapper or it becomes their subject. A surface with a PERSISTENT resident reads
  the rule per card: the explore rail keys only the view-scoped tool card, transform-free (a
  materialize's scale visibly pulls a tall card's top edge; the About card that once persisted
  beside it retired 2026-09-28). HEIGHTS ease everywhere via `components/HeightEase.tsx` (every Inspector rung +
  both explore cards): measured content, WAAPI on the roll tokens, the whole chain down to the
  panel stretched so the CARD BORDER rides the ease (one `auto` link parks a percentage height), a
  one-frame re-measure standing down for foreign animators (the pager's pinned slides,
  disclosures), `growIn` easing lane-joining slots from 0 once the host lane booted. In-card
  arrivals take `CONTENT_EASE`, live bar widths `BAR_EASE` (both exported beside RollSwap; persist
  vs remount decides which). Reduced motion snaps all of it.
- **The canvas's display box is CSS-owned** (`setSize(..., false)` + a 2px viewport overdraw in
  `.scene-canvas`) — integer inline sizing left fractional-DPR background slivers at the edges.

### Responsive shell

- **THE TOUCH TIER IS ONE RULE** (2026-10-09): `touch:` in `globals.css` = a coarse pointer on the
  phone or tablet tier, and `useTouch` answers the same two media queries (`touchTierBoundary.test.ts`
  pins them). It replaced Tailwind's pointer-only `pointer-coarse:` after a touch laptop's DESKTOP
  rail grew 44px rows and a History list that ran off the viewport (user: "look like mobile
  controls on normal view"). The desktop tier is a mouse layout whatever the primary pointer says;
  an iPad Pro in landscape is wide enough for it and loses the floor there — the accepted edge.
  Written as two nested `@media` blocks (a coarse pointer, then `not all and (min-width: 1100px)`
  — the arm `useBreakpoint` uses), and the hook reads the same two strings. (Tailwind already
  compiles every `max-[…]` arm to the Level-4 `not (min-width: …)`, so this is one rule written
  one way, not browser support.)
- **The filter strip is chips above 700px and rows on the phone** (user, 2026-10-09, after design
  A1 had made every tier rows): one element list in `FilterPicker` wearing both through the 700
  arms — a vertical bar between chip groups, a hairline across the phone's column.
- **History's cards take a SWIPE on touch** (2026-10-09, `domain/planeSwipe.ts`; **the plane's touch
  drag no longer brushes** since 2026-10-18 — user: it "looks like it's selecting a range, but it
  only works in the vitals selector … so that it's clear the control in vitals is meant for it";
  `TrendChart touchBrush={false}` on a plane, the band's timeline is the one touch range control,
  a horizontal flick anywhere on the card steps the measure, and **‹ › on the front card's side
  edges step it on every tier** — pills that NAME the measure they step to ("‹ SNAPSHOTS", "FEES ›",
  user 2026-10-19), a dimmed bare chevron at an end): a flick along one
  axis — up/down TURN THE DECK (2026-10-24, `trendStack.rotateOrder`, store `trendRotation`:
  the front card goes all the way to the back, or the back card comes to the front, whatever
  card the finger was on; the roster walk it replaced focused the next card and the re-deal slid
  the old front back one slot, which read as a shuffle — the rule is in
  `src/engine/domain/CLAUDE.md`), left/right step the measure (the ↑/↓ keys'
  steps). The plot's HORIZONTAL drag
  stays the brush; a vertical-dominant gesture on the plot is the plane's and never brushes
  (`onTouchMoveCapture`/`onTouchEndCapture` stop it reaching the chart).

Only the rails restructure; everything else holds the four-zone shape. Desktop (≥1100px) has both rails
inline with their `RailThread` siblings; tablet (700–1099px) collapses them to edge tabs opening
**non-modal** sheets (both can be open, orbit still works behind them — the sheets OVERLAY the
vitals band, which CLIPS its paint by their published `sceneCover`, see the band bullet). **The
tablet tab is its sheet's one control** (user, 2026-10-04 — option C2 of
`docs/superpowers/design/2026-10-04-tablet-tabs`): a single chevron pointing into the scene, which
travels WITH the opened sheet to ride its inner edge, flipped, and closes it — no header row, no ×.
An unseen card update colours the chevron in that card's hue rather than adding a mark; phone
(<700px) has a persistent bottom bar — Explore | Vitals | Details thirds where the view has a
vitals lane, halves elsewhere (`barGeom`; the icon trays compact to one unseen-update dot at
thirds) — and ONE sheet at a time, with a grabber that drags and flick-dismisses. **The bottom
section (dock bar + sheet) RESTS at no more than 50% of the viewport** (user, 2026-10-04 — "so
that there is always room for the scene to show", 60% then; 50% since 2026-10-18; `RailDock`'s
`sectionCeilingPx`): the sheet's resting height is its content's fit under that ceiling, a taller
card scrolls inside it. **And it has a FULL detent again** (user, 2026-10-18: "swipe down closes
it; can we swipe up to use the full screen?" — the ~80% detent retired on 2026-10-04 is back as
the whole free height): a throw up on the grabber, or a release past the midpoint, stands the
sheet up to the command bar's bottom edge (`fullPx` — the bar stays, so the view switch and the
layer toggles are never out of reach); from full a pull past the midpoint lands on the rest, and
a flick down or a pull well below the rest dismisses from anywhere. **From full the first detent down is the rest** (user, same evening: it "goes
straight to collapsed a bit too quickly, it's too sensitive"): a flick or a pull from the top lands
on the resting fit, and only a pull that leaves the sheet below half the rest — by position, never
projected — dismisses from there. A dock EXCHANGE drops the held height (`setPhoneDock`), so the
other sheet opens at its own fit. **An open sheet
shifts the scene up into the band above it** (2026-09-28): the dock publishes its target height as
a bottom cover (`sceneCoverBExplore` / `sceneCoverBDetails` / `sceneCoverBVitals`, one per dock because their exits lag)
and the Engine eases a projection offset — `camera.setViewOffset`, never a camera move, so every
pose, the callout, the chart planes and picking follow — by half the cover
(`domain/sheetShift.ts`). Shift only, no zoom. **Desktop and tablet take the same offset for the
CHROME** (user, 2026-10-04: "move the scene slightly up"): the band + footer are taller than the
top bar, so `chromeShiftPx` moves the framing centre up by half the difference, measured off the
two bars while the band is in the lane (not on the phone, not under the SCENE toggle). The sheet GROWS out
of the dock (a height transition from a zero armed on the open flip — the content mounts a commit
later, the portal trap), fits its content live, and shrinks back on a
render-phase-derived exit. Dismissing a sheet only collapses it — it does not clear the selection.
On phone the Explore card opens EXPANDED like everywhere else (2026-09-28 — it opened collapsed
while the About card shared the sheet, as a two-head chooser; one card has nothing to choose
between), and the teaching copy says the pointer's own word (`useTouch` — Tap/Click, one
home; geo's node ghost alone advertises the long-press preview).

**No auto-open, ever** (global): a pick never opens a sheet or dock. The dock's icon tray announces it;
the user always taps the trigger.

SSR and first paint assume desktop, so the desktop rails carry a `max-[1099px]:!hidden` safety net.

## The design system — Instrument-Glass

The HUD's character is **Instrument-Glass**: translucent glass panels over a live 3D scene,
instrument-channel rulers and threads, one cyan heartbeat, restrained identity hues, calm transient
signals. **Bespoke design elements are the product — don't genericize them into stock-component
defaults.**

**The reference is the running app and `globals.css`** — the `/design` styleguide page was deleted on
2026-10-07 (user: users don't need it). The tokens (colour lanes, type scale, the sans/mono split)
live in `globals.css` and the palette generator; the signature elements (the icon map in
`components/icons.tsx`, the ECG and Odometer, the card states, the status pills, the state atoms,
`SELECTED_ROW`, the edge signal levels, the instrument ruler) are their own components, verified
against the running app. What neither carries is the prohibitions and the traps; those are below.

**All styling lives in `app/globals.css`** plus Tailwind utilities in the JSX — **one name per token,
no aliases**, and component code doesn't re-derive paddings, radii or cyan tints. The SVG `RailThread`
mirrors the thread literals in code because an SVG stroke attribute can't resolve `var()` — keep the
two in sync.

**The HUD type scale is THREE steps, FLUID, plus the FIGURE step for the vitals band's headline
numbers (`text-figure`, 2026-10-19 — it was a static `text-xl`) and the documents' prose step** (2026-10-02, two
rounds: "the fonts are tiny while there is a lot of empty space", then "the filter text is still
smaller"). `--text-label/body/title` are `clamp()`s — 12/14/16 hold to a 1440px viewport, a linear
ramp lands at 13.5/16/18.5 by 2560px — at least 2px apart, because the retired `micro` step sat
1px under `label` and a pixel is not a hierarchy: an eyebrow is caps + tracking + ink at the label
step. A container measured for a fixed figure must be stated in `em` or against the token, never in
px (ExplorerRow's figure column, the ghost rung's eyebrow column). `text-prose` (15px / 1.65) is for
the doc overlay's paragraphs ONLY; a card's description stays `text-body`. The rail widths (`--rail-w`,
`--detail-w`) and the vitals band (`--vitals-h`, paired with BottomStream's `RESERVE`) grew with it.
**The accent is a glow, `--primary-ink` is the accent as TEXT**: links, eyebrows and tickers set in
the accent take `text-primary-ink` (the accent itself on dark; a third toward black on paper, where
the bare accent measured 2.3–3.1:1). **An identity hue set as TEXT takes `IDENT_INK`** (`components/identInk.ts`): it
re-points `--ident-l` to `--ident-ink-l` on that element — 0.48 on paper, the lane's own 0.74 on dark —
because the lane's L is a MARK's lightness and a ticker in it measured 3.2:1. Dots, bars and icons keep
the lane. The shared "present, not your subject" dim is `opacity-65` (0.55 still measured 3.6:1 on paper).

### Two colour lanes

The palette generator (`src/palette/`) owns both lanes, including the hue precedence (baked brand >
`config.METAGRAPHS` colour > hash fallback) and the zone snapping. Rule 3 enforces the mechanics. What
neither shows:

- **Structural tokens are never repointed at an identity hue.** Structural cyan (`--primary`) is the
  sole accent/affordance signal — live dots, the ECG, selection washes, sparklines, blueprint chrome,
  the "all" identity; warn/ready use `--destructive`/`--success`. Identity appears only via inline vars
  on subject marks (`--mg`, `--spine`, `--filter-accent`, `--row-hue`, `--pulse-hue`, `--edge-hue`).
  `--core` is one blue for the whole DAG core, its L0/L1 shells included, like any metagraph.
- **The palette generates per medium**: a HUD lane (flat on glass) and a scene lane (bloom-tuned, so an
  emissive bloomed node keeps its hue instead of blowing out). The page shows the HUD lane only.
- **The 3D scene sources its structural colours from the CSS tokens.** At construction the Engine reads
  them through a hidden probe plus a 1×1 canvas (which normalises whatever computed-colour format the
  browser returns for an oklch token) and threads the result into every scene module. Calm and dim
  variants are the same token at low opacity, never a bespoke tone. `config.COLORS` is the static
  mirror the non-DOM layers need (SSR, bake scripts); the Engine dev-warns if it drifts.

### The signal language

In one line: **thread = resting identity cue; card edge = purely transient signal channel.**

- **Cards are spineless at rest, everywhere** — no steady or selected edge state, including the command
  bar and popovers.
- **Resting identity lives in the rail threads.** Both rails carry a mirrored fixed SVG in the margin —
  neutral ruler and ticks, an identity-hued spine, a node-dot at each card's middle measured live. The
  thread must stay a **sibling** of the rail: the rail's clip/mask would blank a child.
- **The facts rail's thread is its ONE instrument, and it carries STATE — the SLAB carries depth.** That
  division of labour is the rule: the pile's abutting geometry says what contains what, and the thread
  says what each slot IS — **dot state = slot state** (hollow ghost, solid populated, solid + halo for
  the focus rung), on uniform short measured tie-lines (0.9 opacity at the focus rung, 0.55 for an
  entry, 0.7 for the box) anchored at each card's `[data-eyebrow]`. A depth-REACH FUNNEL on those ties
  was tried and **retired** — like the `.rung` descent spine before it, it was a second hierarchy
  instrument competing with the first. **Never grow a second vertical instrument in a rail**; two
  attempts are recorded here precisely so a third isn't made.
  ⚠️ The SVG box is drawn wider than the visible lane because **the thread's fade mask clips ink
  overflow** — lines drawn outside the box render invisibly. Attribute checks pass, pixels don't;
  screenshot it. The same clip makes the box's **ORIGIN** load-bearing: when the funnel's `REACH_PAD`
  left the ink math it stayed in the width *and* the left offset, silently shifting the whole right-hand
  thread off the rail. **Width and origin must be changed together.**
  ⚠️ **The thread measures in SHELL-LOCAL coordinates, never viewport ones**: every rect is divided by
  `k = shellRect.width / shell.offsetWidth`, the live scale of whatever transform an ancestor is running
  (`components/RailThread.tsx`). Raw viewport rects are correct only while that scale is 1, which is why
  the dots landed off their eyebrows after `raw → switch view → scene` — GSAP leaves the scene wrapper
  mid-scale, and **an ancestor transform change fires no ResizeObserver, scroll or resize event**, so
  there is no signal to re-measure on either. Dividing by the measured scale makes the numbers
  transform-agnostic and the missing event moot.
- **Every card edge signal renders on the scene-facing (inner) edge**, in three levels whose hierarchy
  must stay readable at a glance — **grey whisper < hued pairing < moving pulse**. Pairing wins over the whisper by source order. The pulse fires once per subject
  change, skips mount, debounces, leaves nothing behind, and is **synchronized with the title's
  roll-in** so title and edge move as one moment.

  All edge lines share one soft-tipped gradient recipe riding `--edge-hue`, and **only opacity may
  animate on these pseudos, never colour** — swapping the hue var rather than the background keeps
  hover-out fades from flashing.
- **Sheets stay calm**: inside sheet content the whisper and pairing edges are suppressed, because the
  sheet's own edge spine is its single identity cue. The subject-change pulse still plays.
- **Dock icon trays** show a quiet legend of the cards the sheet hosts. A card updating while the sheet
  is closed goes vivid in its identity hue, still — colour alone since 2026-09-28 — until the sheet opens — purely visual, it
  **never opens the sheet**, and a pure deselect announces nothing.
- **Calm tempo.** The heartbeat family beats at 1.5s and transient signals run around 1.2s, debounced
  so a 5s-poll live feed never reads as a strobe. **Navigation moves on its own, slower clock** — the
  depth change is 0.55s and the view choreography ~3.3s — because that's the user's own gesture
  resolving, not the instrument speaking.
- **Reduced motion is guarded on every animation**: theme-var animations carry
  `motion-reduce:animate-none` at the call site, CSS recipes carry their own media override. The edge
  pulse degrades to one static blink; a hold collapses its fade (the hold is timing, not motion); a
  signal chip still swaps glyphs, because that's information.

### Inside a card — one grammar, three weights

The slab grammar above says how cards sit together; this says what a card BODY is made of. **One row
grammar everywhere: label left, value right, one line.** The stacked micro-uppercase-label-above-value
form is retired — it cost two lines per fact and read as a form, not an instrument. Its last survivor was
the `Composition` label over the dossier's composition table, which outlived the sweep only because that
table isn't a `Fact`; dropped 2026-08-10, since each row already names its own composition and without it
the description above reads as the card's lead. **THE BREAKDOWN IS ONE TABLE, ON EVERY CARD THAT HAS ONE** (user, 2026-10-02 —
`docs/superpowers/design/2026-10-02-right-rail-cards/`, D2 then `visuals.html`): rows of **name ·
count · mark**, where the mark is one SQUARE per countable thing (a node, an anchored snapshot) and
a BAR for a rate or a cut above 60 — never both in one cut, no dots, no legend. The dossier's three
cuts (composition in the network's hue, status in the bucket colours, archive depth in the neutral)
carry the cut's name in a leading column (`ScheduleTable` with an `axis`); a card with ONE cut drops
that column because its section label names it (`CUT_ROW` — the global snapshot's anchored rows, the
Moment's readings, a provider's and a country's nodes by network; the composition card is a plain
fact card — its strip and status row were built and removed the same day). Rows that are their own controls wear `CUT_ROW` themselves and
draw `UnitMarks`, so every card shares the columns. It replaced the stacked bars with a wrapping dot
legend, the dot · name · track · count rows and the inline network dots — three recipes. A zero part
is a muted row with no mark. **EVERY CARD TABLE IS ONE SECTION, STANDARDIZED BY DATA TYPE** (user, 2026-11-09,
option A of the brainstorm's `card-tables.html` — "one table: header rule, column caps, hairline rows"):
`SectionLabel` stands on the border rule (every section, so a Node card's Runs and Archive too), a
`TableHead` caps row names the columns (the name column's noun, the figure column's unit — `#` for a
count; a unit wider than its figures reaches left into the mark column), and rows divide on `TABLE_ROW`'s
faint hairline. The mark follows the data: COUNTS by category (snapshots anchored, data updates by
network, a data block's updates by kind, a country's nodes by provider, a provider's by network) draw
`UnitMarks`; READINGS (the Moment's "At that moment", its hand-built header retired) a bar against the
largest; RECORDS (a block's transfers, a global snapshot's blocks) their own field columns. The
multi-cut `ScheduleTable` (the Metagraph card's composition / status / depth) is one small table per cut, its
name above its own frame (2026-11-29). **A FOLD'S CHEVRON LEADS ITS NAME, never sits beside the figure** (user, 2026-11-29, option 1 of
`fold-sections`, after 2026-10-03's two rounds): a chevron in the row's flow beside the total pushed
that row's figure left of every row without one ("numbers should be on the right side and aligned"),
and hung in the card's padding it "touches the edge, there is simply no place there for a control".
From 2026-10-03 the label wore a dotted underline instead, which did not say "this opens, and what
is below belongs to it"; now the chevron stands before the name (right closed, down open) and what
it opens hangs indented under the name (`ScheduleGroup`), so every figure in a card still shares one
right edge. ⚠️ A row with a `-mx-N` hover wash must be `w-[calc(100%+2N)]`, never `w-full`: at 100% the
negative margin only shifts the box, and its figures stop 2N short of the edge. The node card is a record and carries one mark only: the archive REACH
bar, the share of its chain's ordinals it still serves (`archiveReach`, `components/useArchive.ts`).

**Every right-rail card is the same SIX SLOTS in one order** (user, 2026-10-02 — the design and its
deviations are in `docs/superpowers/design/2026-10-02-right-rail-cards/`): **head · lead · breakdown
· facts · doors · foot + pager**, and a card uses the slots it has content for. The primitives beside
`Fact` and `Foot` in `inspector/parts.tsx` are the one way to draw each: `Lead` (the one dim line
a card says first, two lines at most — what the subject is to its parent; no full stop, it is a
label, not prose — user, 2026-10-07), `SectionLabel` (a caps
label with the section's one headline figure on the right), `Empty` (the ONE empty value: a dash,
its reason only for assistive tech — the cards used to say "not known", "none" and "n/a"), `QualifierChip` and
`Door`. Three rules ride them: **a head's aside is a qualifier chip or a state pill**, never bare
text, a relation or an age (those are the lead's); **facts are regular weight** (the headline figure
lives on the section label); **every way out of a card is a `Door`** — a full-bleed row on the wash
ladder. The lead still obeys the pile rule: a piece an ancestor card states is left out, and a lead
with nothing left to say is omitted rather than filled.

Three weights, and a fact's weight is a claim about what the card is FOR:

| weight | holds | built from |
|---|---|---|
| **lead** | the 1–2 things the card exists to say | composed by the card itself — merges facts onto one line and drops labels the unit already carries (`1.8 KB of state · 4 data updates`, no "State"/"Updates") |
| **detail** | the measured facts | `Fact` inside `FactGroup` |
| **foot** | hashes, ids, bookkeeping numbers | `Foot` + `FootRow` — small muted mono on its own BASE PLATE, **always last** |

The four primitives live in `components/inspector/parts.tsx` and are the only way a card body draws a
fact row; nothing re-derives the layout locally. They carry no animation, so reduced motion is a no-op
here exactly as it is for the slab.

**The foot is a look-up column, not a demotion bin.** A value goes there when you'd only ever read it to
compare it against something else — the node card's NODE ID, the snapshot cards' hash and parent. That
is also why the node card's "NODE ID last" rule falls out of the grammar rather than being a special
case.

**The foot changes GROUND, not just type** (user, 2026-08-10 — the tier read as "only the font"). It
full-bleeds by the card's own padding to the panel's bottom edge, picks the inner radius back up and
sits on `--panel-plate`; that replaces the `Separator` outright, because a rule on top of a ground
change is redundant noise. **The fill is a neutral white LIFT, and the mechanism is the rule**: a dark
scrim composites multiplicatively, so it separates beautifully over the ledger's glow and dies to a
~4/255 step over the black scene the right rail actually rests on — it shipped that way for an
afternoon before being measured on both grounds. A white overlay is additive and therefore
ground-independent. Keep it neutral: `--wash-*` is accent-hued and IS the selection language, so a
tinted lift would read as selected. The bottom bleed is `--foot-bleed`, which `RailPager` overrides to
its own strip height so a paged box's plank rides ON the plate — one number, two consumers.

On the two snapshot cards the foot has one shape: **the artifact's chain identity — what it is, what it
links to, what it proves.** They are the same `Signed[]` artifact, so they carry the same set, and the
metagraph card's `State hash` is the one addition (renamed from `State proof` 2026-08-14 — it collided
with the signers' `snapshot proof`, a SIGNATURE set, while this is a digest, kin to Hash/Previous),
because only a metagraph snapshot proves an
application state. **Counters are not chain identity**: `Height`, `Blocks` and `epochProgress` are all
carried by the types and none of them appear.

⚠️ **"PREVIOUS HASH", NOT "PARENT HASH"** (user, 2026-09-01). Upstream calls the field
`lastSnapshotHash` and that is literally what it is: the hash of the snapshot before this one in
the SAME chain. "Parent" borrows tree/DAG vocabulary for a link that is strictly linear — a
snapshot has exactly one predecessor, never several — and on the metagraph card it invited the
reading that the parent was the GLOBAL snapshot it anchored into, which is a different relation
entirely (the head aside's `anchored to N`). All three surfaces say "Previous hash": both snapshot
cards and the raw layer's channel pane.

**The PILE is the unit of consistency: a card never re-states an ancestor's identity.** Adjacency is what
the slab uses to say containment, so a leaf repeating its parent at equal weight is noise, not
reassurance. The node card drops Country, Composition and Hosting exactly when the country, composition
or provider rung above it is committed — each of those cards states that fact as its own TITLE, and a
title survives the collapse into an entry, so the plank speaks whether it is open or not. **Gate on
presence, not view** (convention 7): the `!= null` rung checks, never `mode`, so the rule holds as
ladders change and the fact grows back wherever nothing above it says it. Read down the pile, the fact
set is identical in every view — only its distribution across planks moves. Whichever facts survive keep
one fixed reading order, **place → role → host → reference**, so the card always reads the same way; it
just has fewer lines.

**CARDS TELL THE STORY, NOT A STATIC RECORD** (user, 2026-08-15 — the named principle behind the pile
rule and its kin). A card is its subject *as seen from the current scene*: the same facts, redistributed
to lead with what the present context makes relevant. Three forms, one principle:

- **Across cards** — the pile dedup above: a fact moves to whichever plank states it best, never
  duplicated at equal weight.
- **Within a card** — the node card's LEAD is contextual (user, 2026-10-02: "in snapshot view it
  should say something like 'validated snapshot 123'. This should be the principle for that
  section"): it opens with what the node is TO THE SUBJECT ON SCREEN, then where it sits and who
  hosts it. With a metagraph snapshot committed and its signer list read, a node of that network
  reads `Signed snapshot N.` or `Did not sign snapshot N.` and NOTHING ELSE (user, 2026-10-03: "too
  much text, just say that it signed the snapshot") — the place and host step down into `Location`
  and `Hosting` fact rows while the relation holds the lead; another network's node has no relation
  to it and says nothing. The head aside keeps the status. A new view's relation
  joins the lead the same way — presence-gated, one sentence, before the place.
- **Across surfaces** — the subject callout mirrors the BOX (`store.boxedCard`, published by Inspector
  from the same state that renders it): the box is the subject — it already gets the camera — so
  re-boxing an ancestor card steps the scene label up with it.

The gate is always **presence** (a committed rung, a live relation, the box), never `mode` — `metaSnap`
being ledger-scoped is what scopes the signed relation to the chamber, with no view check anywhere. A
new per-context variation must name the story state it answers to, not the view it appears in.

**Density came from culling, not from tightening.** `Data blocks`, `Height` and `Blocks` (metagraph
snapshot) and `Epoch` (global snapshot) were removed outright — a fact nobody reads costs more than the
pixels it takes.
Measured at 1600×950: the ledger box 649px → 459px, and the ledger's committed ladder went from
overflowing its lane (831 in 663) to fitting (629 in 641). Don't re-add a culled fact without saying
what question it answers.

**A code appended to a value is a THIRD COLUMN in disguise** (user, 2026-08-10 — asked whether the node
card wanted three columns). It doesn't want one: three columns break the one row grammar, and the codes
themselves ran 2ch (`US`) to 8ch (`AS212317`), so a fixed column is either gappy or truncating. The codes
are **culled** instead — `US` restates "United States" and nobody looks a country code up. The role chips
STAY on the Composition line: they qualify the word, and a value column can't hold them. Measured live,
the raggedness was at the **left** edge of the value block anyway — a third column would not have
addressed it.

**The ASN is a BODY fact, beside the host it names** (user, 2026-08-13). It spent three days in the foot
on the look-up rule, and that reading is too literal here: the foot holds the card's own REFERENCES, and
the ASN is not this node's reference, it is the provider's — read down the foot it sat above `Node id` as
if the two identified the same thing. In the body it lands where the fixed reading order already puts it,
one line under the provider NAME it is the number for, and the foot is left saying exactly one thing:
which node this card is about. It keeps the **provider rung** condition the Hosting line above it uses, so
the two can't disagree about who owns the host. The look-up rule still governs what the foot is FOR; it
just doesn't reach a value that belongs to a different subject.

### CardHead — the one card header

Every rail card leads with `CardHead`: eyebrow / title / inset hairline / body.

- The **eyebrow** is a view tag or the bare slot noun; the populated card wears the same slot label as
  its ghost state, with no breadcrumb grammar. The provider card's user-facing word is **provider**
  while every internal identifier stays `cohort` — one concept, two registers.
- The **title** is one standard, with `titleKey` keying the roll-in remount on a subject change. Panel
  titles carry a leading identity dot on the shared beat. The node card is titled by the node's
  id (2026-09-29 — it was city-first), shown exactly as the explorer's node row shows it, with a
  City fact in the body that yields to the provider card; the foot still carries the full NODE ID.
  A provider reads provider-first everywhere ("Hetzner · Falkenstein" — row, crumb, pager, card).
- **Card-head kind marks tint with the ACTIVE FILTER's identity** via
  `text-[var(--filter-accent,var(--primary))]`. Hardcoding a mark to cyan is a recurring bug; node
  marks use their node's own hue inline.
- The **`aside`** is the right-aligned title-row companion — bodies render no title rows of their own.
  Every rail card fills it; the country card was the last one leaving it empty, and now carries its ISO
  code (2026-08-10) — the subject's own short form, the role the dossier's ticker plays, so it takes the
  same weight but **muted rather than hued**, because a place carries no identity and the head's tinted
  mark is already the filter accent. It suppresses itself when the display name is unknown, since the
  title has then fallen back to the code and a head must not say the same thing twice.
- **Every RESTING division is inset by its card's own horizontal padding** — the head hairline included
  (user, 2026-08-09). One weight for anything that is simply *there*: the slab's resting seam, the head
  rule, the Fact-row separators all line up at the same left/right spacing, so a card reads as one body
  quietly divided rather than a stack of slices. The panel layout insets with `--panel-pad-x`; the
  inspector layout just sits inside `--card-pad` and needs no bleed at all. Full width is **reserved
  for the hovered seam**, where it is a transient signal, not a resting edge.
  **The inset is ARITHMETIC, not an eyeball**: a division nested inside a body that already has padding
  carries the difference, so the explorer's instrument/list rule is `mx-[2px]` — 14px of body padding
  plus 2px to reach the 16px `--panel-pad-x` the head rule uses. Deriving it from the tokens is what
  makes the lines actually share an edge.
- **One close**: every dismissible card's × is CardHead's ghost close labelled "Clear selection", with
  no per-card variants. A right-rail ENTRY expands on click (the whole entry is one invisible
  stretched toggle, required for touch) — and the BOX wears a **−** beside its × on every tier
  (`RailFold`; user, 2026-11-29: "just always have it for convenience" — it was the AI notes card's
  and the phone's alone from 2026-11-03, after the 2026-09-11 removal as "hardly used"). The LEFT rail's explore card lost its +/− too on 2026-10-23 (user: "don't need it" — the view's one tool card, in a rail that scrolls). The × and the aside float
  above the entry overlay so closing and links keep working. ⚠️ **Floating above it means
  `pointer-events-none` on the wrapper and `pointer-events-auto` on its own links/buttons**
  (`[&_a]:pointer-events-auto`, `[&_button]:pointer-events-auto`) — a `z-index` alone leaves the
  whole aside eating the toggle click, which is exactly how a collapsed head stopped expanding.
- **The cards ARE the rail's controls — there is no rail toolbar.** The collapse-all/restore + clear-all
  pair above the pile was removed (2026-08-09): every head is already a disclosure toggle, so a
  collapse-all button restates what a click says, and its × was the coarsest card's own × — clearing
  from the top rung cascades down. `clearAllActions` went with it. Don't grow the toolbar back.
- **A head hairline only exists where there's a body to divide.** Collapsed, the rule would fall on the
  card's own bottom edge, with nothing above it to separate — both `CardHead` layouts gate it on
  `!collapsed`.
- **FULL WIDTH is a hover signal, not a structural weight** — and the slab's seam is the one line that
  carries both states (user, 2026-08-09): inset at rest, reaching out to full width on hover, because
  hover is the entry's materialize preview and a materialized card owns its own edges. **Both joints
  around the hovered entry switch together** (its own `::before` plus the NEXT member's, which draws its
  bottom edge) or it half-materializes.

### Selection & pairing

- **ONE SELECTION, EVERY SURFACE** (user, 2026-10-09 — "a consistent behaviour and clear design
  principle"). The app has one committed subject, written only through the decision table; no
  surface owns a selection of its own. Each surface SHOWS the committed subject at the rung it has,
  in its own vocabulary: the scene frames it, the explorer washes its row, the card boxes, the raw
  layer washes its row and opens its pane, History brings its network's plane forward. "Pinned" is
  only Snapshots' word for a committed tick held against the live stream; Hyper and Geo have no
  stream (the committed node is simply the focus) and neither does History (the committed network
  IS the plane in front). Three corollaries carry the code:
  · **A door carries context, and only what the gesture named is committed.** A card's snapshot door
    names a snapshot already committed; a Range door scoped to a network lands on and commits that
    network's row at the span's edge; an UNSCOPED Range door (All) marks its landing row and commits
    nothing — `AnchorLogTable`'s `landScoped`, and a door spends the layer's first-row arm
    (`doorSeen`, which survives StrictMode's second effect pass). The Unlisted set is a scope the
    log takes from a door or its own picker, through the lens the Unlisted filter already gives it.
  · **Returning from the raw layer carries the commit back at the source view's rung.** Closing a
    log a door opened brings forward the network of the snapshot committed in it
    (`store.setSection` → `focusOnReturn` + `planeOfChain`, domain), else the plane that was in
    front — and takes the reader's OWN date search as the committed range (`store.logCut`, written
    by the log's `cutIsOwn` mirror; a door's span never writes it, it came from History). Snapshots
    needs nothing: a raw row click pins, and the explorer and card show the pin.
  · **State marks are one species.** `LiveDot` + "live", `PinnedMark` alone, the word for screen readers only (user, 2026-10-31; StateAtoms, 14px; RAW's rows and plates draw both through StateAtoms' `StateMark`),
    on the explorer's tick row, the Global snapshot card's control, the scene callout, the raw log's
    selected row and the raw pane's head — and in the Blocks register on the Block card's control,
    the block callout and the committed block's RAW rows (D3: live follows the block there). Since 2026-10-18 the METAGRAPH snapshot's label and card head
    carry them too (user: "that's also pinned") — a committed pair is live or pinned together.

- **`SELECTED_ROW`** is the one committed-selection language for list rows: the wash plus a 1px inset
  ring **as a single box-shadow** — deliberate, because the transient states it composes with are
  background-based and box-shadow is an independent property. **No ✓** (user, 2026-10-07: "obsolete
  as the whole row is highlighted") — the raw tables' check mark and its reserved slot retired.
- **`subjectPairing`** is the one scene↔HUD hover coupling: a subject is paired when its key equals its
  store channel's value, using the same channels the engine reads and writes. Hovering a card glows its
  3D object and vice versa. This coupling is rule 9; `components/useSubjectPairing.test.ts` asserts the
  selectors.
- **`IdentityDot`** is the shared flat identity-hue dot, no glow.

### State atoms & timing

- **`PinMark`** is the one pinned glyph (2026-10-09), `LiveDot` its live counterpart — see
  "one selection, every surface" above. Never a hollow dot or bare text for either state.

`components/state/StateAtoms.tsx` builds empty and loading states from the app's own marks, so an absent feed reads as part of the instrument rather than a spinner. The
sonar ring is remounted per retry, so the animation IS the retry.

**`useMinHold`** gives every *transient* signal a minimum calm cycle even when data resolves instantly,
then eases out — no blink. **Steady** states like NO SIGNAL and STANDBY never hold or fade; they
persist by nature. Boot latches once live, so a later feed drop is the per-panel NO SIGNAL rather than
the boot overlay returning.

**Acquiring has two forms, and the choice is about the SLOT, not the wait** (2026-08-10). `NodeStars`
fills a value slot a real number is arriving into — it reserves that slot's width so nothing reflows
when the number lands, and carries no text because the label already names what's coming (the global
card's `Fees paid`, `AnchoredTags`, the metagraph card's Data count). A **word** is for everything
else: no slot is being held, so it states the situation and is replaced wholesale — `reading…` for a
block acquiring, `unread` for a value nobody has looked up yet, `unavailable — read failed` where
nothing is coming. Stars where nothing is in flight would promise an arrival that isn't coming; a word
in a held slot reflows the row when the number replaces it.
⚠️ **Every acquiring state needs its give-up path wired.** A read that fails otherwise shows
`reading…` forever, which rule 10 counts as a fabricated state exactly
like a fabricated number. The exact read's signal is `store.exactMiss` (recorded by
`RawSnapshotBridge`, cleared when the read lands); the deep read's is the 12s `decodeGaveUp` timer.
⚠️ **The payload host's depth is a PER-REQUEST LOTTERY — the LB fronts pruned and archival
nodes.** Probed node-by-node 2026-08-14: of 152 Ready L0 validators, **143 serve only a rolling
~78-day window and 9 serve deep history**, so a deep read through the LB succeeds on roughly a
1-in-17 draw — which is how the same probe measured "entire history" one day, a hard ~78-day band
the next, and genesis again the day after. All three were real. Deep history itself starts at
**ordinal 766,718 (2023-11-13 11:44 UTC** — right after a 27-minute cadence gap, the
metagraph-era upgrade restart); nothing behind the LB serves anything older, and nothing needs
to: every metagraph snapshot ever anchored postdates it (DOR's genesis anchored 43 minutes
after). **Reach is not completeness**: the deep archives share holes (~2.4–2.8M missing on all
nine, ~3.5M on eight — common holes mean a shared sync source), so "archival" means "serves deep
history", never "serves every ordinal". `app/api/archive/probe.ts` is the census's one home
(cached 6h; feeds the node card's Archive fact via `/api/archive` and `useArchive`), and
`app/api/snapshot/fetchGlobal.ts` is the one global-snapshot pull — LB first, then every
archival node in random order on a 404. So **no failed old read is provably permanent** and no
serving horizon may be stated in copy — the give-up copy invites a retry, and the channel
route's upstream-404-throws-as-transient choice is what makes each retry a fresh draw. The
explorer separately serves tiny full-history RECORDS at any depth (its own indexer storage, not
the validators), which is what the anchor log's history paging and the timestamp→ordinal
resolver ride.

**A value slot states a READING; an invitation is a CONTROL** (user, 2026-08-10 — "I don't like the
word 'pin', it's not very clear to me"). The metagraph snapshot card's Data slot said `pin to read`:
internal vocabulary in user copy, naming a gesture whose only control was the head aside — top of the
card, labelled with a *time*. The words moved out of the slot and became the block's own button,
because the deep read fills **both** payload sections' shape rows, so an instruction sitting in one
section's value slot was governing the whole block. What stays is the honest reading, and **`unread`
and `none` are different facts** — haven't looked vs looked and found nothing. Rejected on the way:
"encrypted"/"decrypt" (it is brotli-compressed public JSON — no key, no cipher, and it says the
opposite of the one thing that matters, since this read is gated *because* one channel publishes
personal records in the clear) and "uncompress" (true, but it puts the cost on local bytes when the
cost is the ~2.5 MB fetch). **The raw pane's invitation states the WAIT, not a download** (2026-10-19,
user: "is this still true? … is this really another extra and costly call?"): the reader never
downloads the global — the server reads it from the L0 nodes — and since that day a tick the
exact read just pulled is served from that pull (`fetchGlobal.ts`'s recent-global keep).

**One control position, two tiers**, because there are two costs and the card charges the second only
once the first is paid: `Read this snapshot` runs the deep read and states the SHAPE in place;
`Show the raw data` opens the raw layer for the payload (named for the MODE, 2026-08-13 — the pane shows state, data and signers, so naming one lane undersold it). Tier 1 is the card's ONLY route to
the read — the card never fetches on its own, because being pinned is not the same as asking (the
surface gate, in `src/engine/scene/CLAUDE.md`); the button writes `deepWanted` and that is the whole
request. Tier 2 gates on the deep read having
LANDED, not on decodability — while following it used to land on a pane whose own copy said to pin,
with the pin control back in the HUD the raw layer had just marked `inert`. The cost rides the
**button's** title, never a value row: `PAYLOAD_LANES` is one home shared with the raw pane's tabs, and
"only when you ask" is stale the moment the read lands. ⚠️ The read pins through
**`metaSnapSelectActions`**, not the aside's `followToggleActions` — the aside's builder commits the
GLOBAL tick as the subject, which moved the box to the Global snapshot card and collapsed the card you
were reading. Same builder as the anchor-log row, so a read and the equivalent row click can't drift.

### Disclosures — one Radix primitive, one panel recipe

Every collapsible body in the app is `Collapsible` + `.disclose-panel` (2026-09-01). The migration
off `{open && …}` bought two things `{open && …}` structurally could not: an **animated** body (an
unmounted node cannot travel, and it also popped into existence under `RailThread`'s measurement)
and the **trigger↔panel id pairing** AT needs. (The explorers no longer disclose at all: since
2026-09-26 depth there is a PATH — one level on screen, the ancestry a breadcrumb — so
`components/ExploreRows.tsx` and its `Disclosure` recipe retired with the old trees.)

⚠️ **RADIX HOLDS THE PAIRING, NEVER THE STATE.** A collapsible whose open state is a selection —
the dossier's Online-nodes schedule is a plain toggle, but a rung-driven one would be — derives
`open` from the store and runs the same builder the click always did. Rule 2's one write path is
untouched; Radix decides nothing about what a click means.

⚠️ **150ms, and it is the CHEVRON's clock.** The arrow already rotates at `duration-150` and the two
are one gesture; a panel on its own timing reads as two things happening. Changing `.disclose-panel`
means changing every chevron with it.

**Four sites deliberately do NOT migrate**, each for a structural reason rather than an oversight:

- **`CardHead`'s three** — the head toggles the card BODY, which its PARENT renders as a sibling in
  another component. A Collapsible root would have to wrap both, restructuring every rail card for
  an `aria-controls`.
- **`TopBar`'s two strips** — the grow-downward slot is a LAYOUT PARTICIPANT: TopBar publishes its
  height and the rails and canvas add it to their `top`. A height animation would fight a published
  measurement, and the strip is not hidden content but a resized bar.
- **The `Explorer`'s levels** (every explorer since 2026-09-26) — depth there is a PATH, not a
  tree: one level on screen, the ancestry a breadcrumb, so nothing is ever hidden-when-closed
  under a trigger. There is no disclosure to migrate.
- **`Desc`'s show-more** (`inspector/parts.tsx`) — evaluated and rejected on its own merits before
  this sweep: Collapsible's model is hidden-when-closed, this is always-visible-but-CLAMPED.
- **`ChannelStatePanel`'s raw-JSON well** takes the primitive but NOT `.disclose-panel`: it opens to
  its SIBLINGS' leftover height (`flex-1`, and it is the lane's one scroller), not to its content's,
  so a measured height animation would hand the scrolling back to the box — the double-scrollbar bug
  the header there records fixing twice.

### shadcn primitives

`components/ui/` holds the adopted primitives; compose classes with `cn()`. **`Button` is adopted only
for small text/icon controls that map cleanly onto a variant** — accordion rows,
rail edge-tabs, phone-dock halves, the view switch and the filter button are deliberately NOT Buttons,
and that boundary is the convention. The filter picker is NOT a `Command` palette — it is the top
bar's own network-chip strip (see the command bar's grow-downward slot); `cmdk` and the adopted
`Command` were removed 2026-08-31 once nothing had imported them for some time, so don't reach for a
palette here without deciding it afresh. `Table` + `ScrollArea` are the raw layer
only, with `Table` adopted MINUS its scroll container so the header stays sticky while the body scrolls
under it. **`Tabs` is the channel pane's lane axis** (2026-09-01, swapped off `ToggleGroup`): the two
looked and behaved alike, but a toggle group announces "three buttons, one pressed" while this is a
tablist over three panels — AT never learned the region below belonged to the pressed chip, and there
was no arrow-key navigation between lanes. ⚠️ **Every lane's `TabsContent` must carry the flex chain
its plain `<div>` did** (`min-h-0 flex flex-col`): the primitive inserts a layer between the bordered
box and the lane body, and one default `block` in the middle hands the scrolling back to the box.
**`Calendar` (react-day-picker) is the raw log's date range** — see `components/ui/calendar.tsx` for
why every surface it paints is restated in this app's tokens, and the two traps in its own
composition (the doubled caption, the three-orientation chevron). The engine-anchored `Tooltip` stays custom, because a Radix tooltip can't track a raycast.

### CSS traps

Each has cost real debugging time. Traps 3, 6, 8 and 10 are executable — `components/cssTrapBoundary.test.ts`
for 3, 6 and 10, `components/breakpointArmBoundary.test.ts` for 8; the rest are yours to remember.

1. **Recipes that must beat element utilities stay UNLAYERED.** Tailwind v4 orders `theme, base,
   components, utilities`, so a rule in `@layer components` loses to a utility **at ANY specificity** —
   raising the selector weight does nothing. Unlayered CSS beats every layer at equal specificity.
   `.subject-paired` and the card signal system live unlayered on purpose — new must-win recipes go
   there too. The other escape is to stay in the SAME layer: an arbitrary variant like
   `[&>.ig-panel]:pb-[30px]` is (0,2,0) in the utilities layer and beats `RIGHT_CARD`'s `p-[18px]`
   (0,1,0) — how `RailPager` reserves its footer strip without touching globals.css.
2. **A transform on an ancestor re-anchors every `position:fixed` descendant to it**; `opacity` does
   NOT (it only makes a stacking context). Both halves are load-bearing: the scene wrapper is `fixed
   inset-0` with an inline identity transform **from first paint**, precisely so the canvas and rails
   resolve their fixed boxes against the wrapper before anything renders — geometry never jumps when
   GSAP later writes that same property. Its HUD child is animated by **opacity only**: a transform
   there would make that zero-size static div the rails' containing block. A plain `<div>` with no
   transform/filter/will-change is safe to nest. Anything that must stay pinned to the real viewport
   goes outside the wrapper or through a portal.
3. **`bg-[var(--x)]` compiles to background-COLOR.** A token holding a gradient or shorthand silently
   renders nothing — use the arbitrary property form `[background:var(--x)]`.
4. **Variant selectors compile to class+attribute specificity.** `data-[state=open]:…` is (0,2,0) and
   beats a single-class override like `motion-reduce:animate-none` (0,1,0). When a variant must win,
   use the important modifier.
5. **JS-toggled classes must remain real CSS classes** — `.scene-in`, `.rail-clip`, `.rail-dragging`
   are added and removed at runtime, so they can't be inlined into utility strings.
6. **Custom `@theme` utilities whose prefix collides with a tailwind-merge group MUST be registered in
   `lib/utils.ts`.** Unregistered, twMerge classifies e.g. `text-body` as a COLOR, so
   `cn("text-body", "text-muted-foreground")` silently drops the size class and text falls back to
   16px. Register any new `text-*`/`rounded-*`/`tracking-*` token utility in the same breath.
7. **`:has()` cannot nest inside `:has()`** — CSS forbids it and the whole rule is dropped SILENTLY
   (the slab's corner-squaring vanished this way). Reach through a sibling with ONE `:has()`
   (`+ div > .rail-entry`), and comma-join when several subjects need the same rule rather than nesting
   a second one. `:is()` inside `:has()` is fine.
8. **`max-[N]` is EXCLUSIVE** — Tailwind v4 compiles it to `@media not (min-width: N)`, so it stops
   applying **at** N, not after it. A tier boundary is therefore written with the SAME number on both
   arms (`max-[1100px]` / `min-[1100px]`), which is how the rail widths pair. Never pair `max-[N]` with
   `min-[N+1]` thinking it closes the gap: it opens one, and the hole is invisible to every other gate
   here because both arms are individually well-formed. **The phone tier had one** (fixed 2026-08-19):
   `max-[699px]` against `min-[700px]` left exactly 699px with the dock CSS-hidden and the tablet tabs
   not yet matching — no rail control at all, neither rail openable. Every arm names 700 now, which is
   `breakpointOf`'s own boundary, and `components/breakpointArmBoundary.test.ts` is the rule; its header
   carries the ONE exemption, the `max-[1099px]:!hidden` safety nets, where the desktop rails fill in at
   the same width the tabs vanish so nothing goes missing. Don't copy that older form into a new
   boundary.
9. **One slim scrollbar recipe, `.slim-scroll`.** Any scroll region **on glass** wears it — the platform
   default paints a chunky bright bar that reads as a browser part laid over the panel. It's a class
   rather than a token because its consumers are reusable primitives (the filter strip's phone overflow,
   the raw layer's lane pane), and it styles **both axes**, because a JSON tree scrolls sideways too.
10. **A decorative pseudo that COVERS its host must declare `pointer-events: none`.** An absolutely
   positioned `::before`/`::after` at `inset: 0` paints above the host's in-flow content, so with the
   default `pointer-events` it becomes the hit target for the whole box. Cost real time on 2026-09-14:
   the card signal edge grew from a 2px bar into a full-box border ring (so the ink could bend into the
   corners) and silently took every click in the rail cards — and the tell was that only SOME controls
   died, because a descendant with a positioned box of its own still wins. `pointer-events` inherits, so
   an already-inert host (`.edge-pulse`) needs no declaration of its own.

**Settle any cascade or specificity question by reading the compiled CSS in the browser**, not by
reasoning about it.

### Marker classes and ids queried by JS — these are contracts

Rename only with all consumers. These are **CSS contracts as much as JS ones** — the slab's member,
seam and corner rules select on the same markers the thread measures:

| Marker | Consumer |
|---|---|
| `#leftcol` / `#rightcol` | RailScroll, RailThread, the globals rules |
| `.ig-panel` | RailThread's card-dot measurement — every rail card must carry it (the `Card` baseline supplies it) |
| `.rail-ladder` | The facts rail's lane — the slab CSS is scoped to it (`gap: 0` + the seams) |
| `.rail-entry` | The unboxed entry tier; the thread queries both tiers |
| `[data-eyebrow]` | Where a card's tie-line anchors vertically — **both `CardHead` layouts must emit it**; without it the thread silently falls back to the card MIDDLE, which on a tall explorer card drops the mark hundreds of px below its own header |
| `data-tier` (`ghost`\|`entry`\|`box`) | **The slab's ONE discriminator** — members, seams, squared corners and the box's raise/lift all key off it |
| `data-depth` / `data-focus` / `data-ghost` | The thread's read — depth dimming and dot state |
| `.nb-row` | The pairing row-wash selector |
| `#topbar`, `#metapane`, `#tooltip` | Layout and positioning |
| `canvas.scene-canvas` | `SceneCanvas` renders it; the engine's controls listen on it (the card-drag handoff that once queried it is retired) |
| `#callout` (+ `data-on`) | The subject callout's 0-size anchor wrapper — `SceneCallout` renders it, `CalloutSync` writes its transform + `data-on` per frame (the Tooltip discipline: position never renders React) |
| `#register-switch` | `RegisterSwitch` renders it (the Snapshots view's register switch on the scene); `ChromeBounds` reads its bottom edge as the callout's free-band top (`sceneTop`) |
| `#trend-stack` (+ `data-on`) | The trend view's chart-plane layer — `TrendStack` renders it, the engine queries it to find the planes. It waits at `opacity: 0` and `TrendStackSync` writes `data-on="1"` once the view has ARRIVED (policy `chartStack` + the trend furniture alpha at full), so the stack fades in with the room rather than riding the camera's flight — the `#callout` `data-on` precedent |
| `[data-plane]` (the network id) | One chart plane, as an ANCHOR + a CHILD. The anchor is a **0-size box at the layer's top-left with `origin-top-left`**, mounted `invisible`; its one child is the plane, `planeFormat(tier).pxW` wide (640 on desktop and tablet; 360 on phone, so the card is drawn at about scale 1 and its type is legible — the projector divides by the same number, and on phone the head drops its unit into the front plot's caption, `unitInPlot`), centred on it by `-translate-x-1/2 -translate-y-1/2`. **React renders the plane and owns everything inside it** plus the anchor's `opacity` / `zIndex` / `pointer-events` (all from the same `PlanePose`); `TrendStackSync` (engine layer) writes the anchor's `transform` — a `matrix3d` translate + uniform scale, never a rotation — and its `style.visibility` per frame. The anchor's geometry IS that matrix's coordinate system, so don't give it a size, an origin or a transform of its own; `components/trendStackBoundary.test.ts` pins it |

⚠️ The card query is deliberately **depth-agnostic** (filtered to outermost panels): a `:scope >
.ig-panel` form silently matches nothing once the ladder lane nests the cards.

## The Supply view's lane and cards (2026-12-02)

**One lane, one box, THREE CARDS** (user, 2026-12-07: "Cards; supply (ok), flow (ok, rename to 'issued
and removed'), holders (=each individual container, no 'team' grouping at all)"). The rail's lane is
`notes` · `supply` · `deck` · `bracket` (`components/railCards.ts`). **Issued and removed** (slot `deck`)
always stands; its eyebrow is "Inflation" and its TITLE IS THE NET INFLATION — "2.2% a year" (the "Approx." it wore went on 2026-12-07, card and band: "Inflation 'approx' remove that text", "Remove 'approx' from card also")
(user, same day: "what about inflation, then the issued vs removed can show a percentage (2% minus the
fees distributed)", then "say 'approx'", then "go to 1 digit and if that digit is 0 go to 0 digits"): the mint a year at the
span's MEASURED epoch pace (`supplyWindow.mintRate`; user, same day, "so its more than 2% inflation?"
→ "yes": the rule's 2% assumes 65 seconds an epoch) less the span's fees a year, over the ledger supply
(`supplyMonth.monthInflation` / `inflationPercent`), "Based on last 30-day issuance" as the head's subtitle and
under the vitals' Inflation. **Every figure on the card is THE LAST 30 DAYS** (user, same day: "if we know
exact across 30 days, use that instead of saying 'since…' x epochs. Skip the entire short-term numbers"):
the route's `month` reading (`src/data/supplyMonth.ts`) — the span's exact epochs, the mint they issued by
the protocol's rule, the fees from History's store. Its name until the reading and the supply are read
(stars in the body); the callout carries the title with the 30 days' "Issued N $DAG" and "Removed N $DAG".
The live window drives the scene's beads alone; the band reads the same 30 days. **Its body is design 2B**
(user, 2026-12-07, in the brainstorming companion: "since x PM should be in the section below … dont count
the events, [put] the value in the tab header … combine the tab and section above"), over the 30 days:
"Last 30 days" with the span's epochs as the chip, then THREE VALUE TABS — the cards' counted tabs with the
AMOUNT in the count's place (`CountTabLabel` takes a written figure) — Issued (the mint by destination, then
Epoch pace; no "Issued a year", the head states the inflation — user, 2026-12-07), Removed (the fees by fee line — each listed fee network, the transfers; no unlisted row since 2026-12-10, the plant
lays no unlisted line, a fee no line carries stays in the total only — and "Hours read N of 720, so at least …" only when the store did not
cover every hour), Increase ("Added to supply", "Removed by fees" as a share of issued, the inflation — words, not arithmetic: "Net" with
"Issued − removed" / "Removed ÷ issued" until the user's 2026-12-10 "'Net' could be named 'Increase'?" and "Find better labels for
the arithmetic text"), each panel the shared
`BreakdownRows`; no records door (user, 2026-12-07). The fee sentence and the mint rule left the card. **The Supply card
is design 1A**: the stock split as `BreakdownRows` (share bar, amount) (no read time — user, 2026-12-07). **Holders** (slot `bracket`) is
ONE card for any holder — a group or one of Team's containers, each its own (`plantLayout.holderOf`;
eyebrow "Holders"). **Its body is design 3A** (user, 2026-12-07; `supplyCards/VesselBody.tsx`): what it
owns is the head's chip (`HolderAmount` in `aside`; user, 2026-12-07: "next to the title mention the
amount"), then its Share of supply and ONE SPLIT BAR of Liquid and Staked
with its legend, then STACKED SECTIONS, NO TABS (user, 2026-12-07: Transfers "remove the tab"; the list and
the staking "are unrelated to be both tabs next to each other") — the holder's own list under the heading LIQUID
with its amount (what makes the level up: by exchange, by network, a container's wallets, EVERY table LARGEST FIRST, an
unread wallet last — `holderCards.bySize`, user 2026-12-10: "Sort the table in the cards where it makes sense, treasury wallets are not
sorted on size" — user, 2026-12-10: "'wallets' and
'staking' is inconsistent; all is related to wallets, and it's liquid vs staking"; Community lists none — "ignore the lattice treasury" — and counts its
ADDRESSES in the table's place, "Held by N addresses", `communityAddresses` — user, 2026-12-10: the share-of-supply head is the SAME
for every holder, "show the addresses count if the individual addresses are too much to show in table"); the Bridge's wallets are followed by its STUDY (2026-12-15, `BridgeSources`,
`docs/superpowers/specs/2026-12-15-bridge-sources-design.md`): BACKING — held here against the wrapped $DAG issued on Ink, Base and
Ethereum (`config.BRIDGE_CHAINS`; Ethereum back 2026-12-15, its WDAG paid out by the same bridge Safe), one split bar by chain — and
WHERE IT CAME FROM, five sources as WHOLE-PERCENT SHARES (user, 2026-12-15: "round the figures … they are approximations": they rest
on an attribution rule, so no amount is stated), Not traced last, one note on the traders and the approximation, and the Traced
date; both read at one global snapshot from `data/bridge-sources.json`, baked by hand (`scripts/bake-bridge-sources.ts`). The
"Chains" fact it replaced said what the Backing legend says. Then STAKED, headed by the amount staked (ONE component for a group's staked tank and a container's own
wallets' stake, `StakeSection` — user, 2026-12-10: "Standard component for the staking section, if 0 just show a simple text, if not
0 show the principal/accruing/unstaking section but without the 'stake read'": a measured zero is the one line "Nothing staked", else
Principal, Accruing, Unstaking, "at least" with wallets unread; no read time, no wallet count. **STAKED STANDS ON EVERY HOLDERS CARD**
(user, 2026-12-11: "Always show staked section in the holders card, just use the 0 option"): a holder with no staked tank in the plant
— Exchanges, whose wallets' stake the sampler reads all the same, and Locked, whose addresses the protocol refuses every transaction
from, a delegation included, so its zero is the protocol's rule and no wallet read — carries the split bar's Staked side and the
section, "Nothing staked" at zero; a group with no staked tank reads its wallets' stake as a container does (`walletStakeSide`). **THE MINT LEADS EVERY HOLDERS CARD**
(user, 2026-12-10: "Move 'receives x % of each mint' as the 1st section. If it does not receive a mint, mention that instead";
`holderCards.mintShareOf`, `MintReceipt` in `VesselBody`): its first fact group is "Receives · 30% of each mint" (Treasury, the
protocol's share), 25% (Stardust), or 45% on Community, stated BY CLASS under it — "As validators · 13.5%", "As delegators · 31.5%"
(user, same day: "show how much % for each type") — and "No share of the mint" on every other holder, never left out. On Community,
whose staked tank is a remainder, the same STAKED heading with its amount stands over THE SAME THREE LINES as remainders of exact
totals (`holderCards.communityStake`, `CommunityStakeSection` — user, 2026-12-10, later the same day: the card "has extra 'unstake queue'
section for 'staked'; use the standard we agreed on": "Principal and accruing" as ONE line — the ledger's delegated total counts every
active delegation's principal WITH its accrued rewards (measured 2026-12-10 against the 2026-12-09 decomposition) and nothing reads the
rewards apart, so a split line would be a guess (rule 10) — less the named groups' own, and Unstaking = Community's own queue entries;
the tank's few million of plain token locks and escrow are stated nowhere; the queue's own section, its sum and
withdrawal count, went with it; until then the queue stood alone — "no empty Staking heading", when the heading carried no figure; the queue's
sum "Principal + Issued rewards = Waiting to unstake" and its Withdrawals count stood from 2026-12-07 to 2026-12-10). The queue
is COMMUNITY'S OWN entries, its sources placed by the partition's rule, `holderGroups.queueOfGroup` — a named or locked wallet's
withdrawal is not Community's, and a named holder's unbonding is its own "Unstaking"; NO SIGNAL while the queue is not read (rule 10),
never an empty sum; **the scene's unbonding band on Community's staked tank is the SAME sum**, `holderCards.unbondingByGroup` reading
`queueOfGroup` — it was the whole queue less the named groups' stake reads, hours older, until 2026-12-09; the section stands under
the card's own "Labels: unavailable" fact when the labels are down, where the fold puts an exchange wallet's withdrawal in
Community's (user, 2026-12-07: "don't repeat the same visual … as for addresses": the holding's Liquid/Staked split bar is `SplitBar`,
the stake lines are not). No next payouts and no live window's staking (user, same day: "Remove the 'next to unstake'
section entirely (users can go to dagscan.io which provides much better insights, my focus is on 3d viz)"). A section with nothing
to hold is left out; the card's SOURCE is its last fact, on EVERY card, right-aligned (user, 2026-12-11:
the foot's "Source dagscan.io" was "tiny" and on the labelled cards only — `HolderSourceFact`, its rule
`holderCards.holderSources`: Tessellation for the team list and the locked set, dagscan.io for the labels,
"Snapshot records" for the metagraphs' wallets; no credit inside a section); the explaining sentences left the card. Team is no subject (`isPlantSubject`: its slab picks nothing, its id commits nothing),
and Locked IS one (user, 2026-12-11: "hover card, and also holders card, treat it again like any other container" — from 2026-12-07 to then it was the vitals' alone, "No holder card for protocol"): its card leads with "No share of the mint", its split bar is one LOCKED part (its addresses can neither spend nor stake), its list the locked set's seven wallets (`holderCards.lockedWallets`: the stranded Stardust address named, the frozen six by DAGScan's label or bare), and the explorer's second level lists the same; a container's re-click releases, and the card's × releases the plant. **A mint or fee
line opens Issued and removed** (user: "Open Issued and removed"): it commits under the deck, the scene
lights it, and the card is unchanged — a line adds NO section (user, 2026-12-10: "its not the whole story
that one tube so it should not be shown inside that card", "similar info is also already in the tabs"; a
`FlowBody` section led the card from 2026-12-02 until then). There is no part card. The **Supply card** (`inspector/SupplyPane.tsx`, the plant read whole —
the ledger supply split into Liquid, Staked and Locked; eyebrow "Supply", TITLE THE FIGURE, "4.0 Billion
$DAG" — `supplyStocks.supplyTitle`, "Ledger supply" until read; user, same day) is the lane's REST (`LANE_REST.supply`) and the
view is ENTERED on it, a carried node and its ancestors folded to entries (`entryRestOf`,
`overridesOnViewEntry`; a view with an AI note is entered on the note instead — `railCollapse.test.ts`).
A committed holder takes the box and the Supply card rests as an entry above it; the plant's address pair
is in the selection key, so a commit is a new moment and the pins drop. **The marks** (`icons.tsx`, same
day): the Supply card the coins (the $DAG amount's own mark), Issued and removed and its lines the gauge
(a rate — user: "Inflation says something about a rate"), every holder the gem (user: "for holders, use
a diamond icon"); `iconForPlant` is the one map, so the card, the rail entry, the callout and the hover
card agree.

**Two bodies, one reading.** `PlantPartPane` keys the bracket and part cards by `cardKindOf`:
`supplyCards/VesselBody` (a bracket, tank or Locked) and `DeckBody` (the ONE Input and output card, user 2026-12-04; a group card states its staked tank too, a container card its liquid and its own wallets' stake; the lane holds no Metagraph or Node card). Every tank amount and share comes from
`tankReadings` (`src/data/CLAUDE.md`), the one reading the scene's levels, the labels and the explorer
rows are drawn from, and every window figure from `useSupplyWindow`, the one derivation, so a card and
the scene cannot disagree. A line's own figure is the deck card's tabs' (`monthFeeLines`, `monthIssuedBy`).

**Honesty, in the words (rule 10).** Before a reading lands the figure is the stars or "reading…", never
a number. **The live window is "reading…" until its reads have settled, then stated whole** (user,
2026-12-04; `supplyWindow.settledWindow`): no window figure is a floor, and where a read FAILED the
figures stand bare with "N of M snapshots read" beside them (`windowNote`). A SUM over WALLETS that did
not all land is a floor — "at least" — and a remainder that still holds unread named wallets a ceiling —
"at most". A tank the readings do not name is "not read yet", and with DAGScan's labels down
it says "Labels unavailable". A remainder driven below zero says "readings disagree". A measured zero is
a statement ("Nothing staked", "Nothing burned since <time>"), never an omission.

**Credits.** Every Holders card names what placed its wallets as its Source fact (`holderCards.holderSources`,
2026-12-11); Community names DAGScan because Community is defined by what the labels did not name. A
metagraph wallet's row names its ROLE in the snapshot record, "Owner" or "Staking" — never "pays its fees"
(user, same day: a network that seals no snapshot, NDT, pays nothing).

**The explorer** (`SupplyExplore.tsx`, a description for the one `Explorer`): the holders, Team
spelled as its containers, SORTED HIGH TO LOW (user, 2026-12-07: "Sort the explorer and vitals from high
to low"; `supplyRows.supplyHolderRows`, a row with no reading last); the measure is Share or Amount,
figures bare, a bound's word riding the row's tag. Every row opens the Holders card and pairs on
`hoverPlant`. The Holders pager and the ghost under Issued and removed step the SAME sorted list
(`SiblingState.holders`, one list per level). **Under a committed holder a SECOND LEVEL opens: what it
is made of** (user, 2026-12-10; `supplyRows.insideRows`, the rows the Holders card tables, largest
first — a container's wallets, Exchanges by exchange with its wallet count, Metagraphs by wallet with
its network and role, Community's Liquid and Staked with its addresses counted). READING ROWS: the
ladder has no rung under a holder, so they commit nothing, pair with nothing and page nothing, and
`ladderLevels` lists nothing for the level; a wallet not read has no figure and no bar, a floor says
"at least" in the tag. The crumbs release the holder (`plantClearActions`).

**The band** (`vitals/SupplyCells.tsx`) holds four cells — INFLATION, MINTED, FEES and SUPPLY (user,
2026-12-11: "Inflation as 1st vitals, supply as last"; Supply led from 2026-12-07). INFLATION (over FEES ÷ MINT: "show inflation … (data must be accurate, no approximation).
Otherwise, just a large number") is the Issued and removed card's `monthInflation` as the large figure
(`inflationFigure`) with "a year" beside it (user, same day: "to avoid confusion", "not under but next to
it"), and "Based on last 30-day issuance" under them. NO TRENDLINE: the store keeps past fees but no
past supply and no mint per bucket, so a past point would divide old fees by today's supply. **MINTED and
FEES are the LAST 30 DAYS too** (user, same day: "Vitals's minted and fees also based on the 30 days (use
the live figures only for live animations)"): the card's reading, the mint by recipient
(`monthIssuedBy`) and the fees by fee line (`supplyMonth.monthFeeLines`, the card's Removed rows too),
"30 days" as the aside (and the hours read when the store did not cover them all). The live window drives
the scene's beads alone. SUPPLY states no time (user: "pretty stable and rounded anyways"). Every cell's
rows run HIGH TO LOW (user, 2026-12-07), a tie keeping the deck's order.

**RAW** (`datasection/SupplyRecordsTable.tsx`, `src/data/supplyRecords.ts`) lists the window's records —
rewards, fee payments, cross-bracket transfers, staking events — GROUPED BY GLOBAL. The lane has no
snapshot card, so a global is a group, not a subject: its plate folds and commits nothing, and rows are
records that neither commit nor hover. `recordPartyLabel` decides a party's name by the record's KIND
(a fee row says "<Network> owner wallet", never the alias a wallet's other role would win).

**A mint recipient is named by its node** in RAW (`manifoldRows.peerByAddress`): the wallet address
derived from the peer id (`/api/node-names`' `wallets`) resolves it to a registered validator, any other
recipient is a plain address. There is no validators' card (the manifold is no subject).

## The subject callout & furniture labels

**One split, decided in a spike (2026-08-15) and matching the user's own instinct: FURNITURE text is
in-scene (`scene/objects/TextLabel.ts` canvas-texture meshes — blooms on the scene lane, rides group
transforms and shader fades); the SUBJECT callout is real HUD DOM** (`components/SceneCallout.tsx`),
composited crisp over the bloom pass so it reuses the HUD's tokens and grammar directly.
CSS2DRenderer was evaluated and declined — the node chips are InstancedMesh instances, so per-frame
anchor resolution must live in the Engine either way; the renderer would only replace the final
projection while adding its container, render pass and a React-portal handshake. Contained swap if
callouts ever multiply.

**Geography's ladder has a callout on every rung since 2026-10-24**: node > provider cohort >
country > the committed NETWORK, the last anchored on the network's own arc of the base ring
under the globe (`BaseRing.networkAnchor`) — a filtered fleet is spread across the globe, so no
surface point stands for it and the rung used to show nothing. `SceneCallout`'s geo branch falls
through to `netModel()` exactly where `CalloutSync` falls through to the ring (the mirrored
order the boundary test's rule 2 expects).

**The geo explorer's foot states the FLEET's count, not the rows' sum** (2026-10-24): nodes add up
across countries, but a network or host in several countries is one, so Metagraphs and Providers
read `countryMeasure` over the whole selection — the same number the vitals band's donut holes
state (user: "explorer says total 15 providers while vitals says 11"). **History's planes say
`acquiring…` while the first payload is in flight** (`TrendStack`'s `acquiring`, the band's own
word): the chart mounts on the catalog roster with its plot replaced by the note, never an empty
card and never "no measurements", which is the other fact.

**`components/calloutBoundary.test.ts` pins the contracts**: `#callout` has exactly two homes (React
renders + owns content, `CalloutSync` writes transform + `data-on` per frame — the Tooltip
discipline); BOTH owners consult `store.boxedCard`; and `SCENE_GLASS` is the one container the hover
Tooltip shares (hover and commit are one species — identity never tints the frame; it lives on the
hued ticker, the anchor ring and the `.edge-spine`). The design rules the test can't carry:

- **The box leads.** The callout mirrors the expanded card (`boxedCard`, published by Inspector from
  the same state that renders the box), exactly as the camera answers it; the component picks the
  MODEL and the Engine the ANCHOR from one mirrored preference, falling through to the finest
  committed rung.
- **A fold changes the rail and nothing else, in every view** (user, 2026-12-07: "Folding still keeps
  the callout? What is most logical? We need to ensure this behaves consistently across all views").
  The SELECTION decides what the scene shows — emphasis, camera, label — and the box only which rung
  of it they point at; the − folds a card, the × releases. So with no subject card open the label
  stays on what is still committed (Hypergraph's node or network, Geography's node, provider or
  country, Snapshots' register rest subject, Supply's holder or deck), and only a card with nothing
  committed behind it (Supply's Issued and removed opened on its own) takes its label with it. Supply
  joined the rule that day (`calloutSubjects.plantCalloutSubject`, tested), over 2026-12-04's "if rung
  is not active it has no callout".
- **The Blocks register stands ONE callout, the block's** (D3, user 2026-11-07: "In blocks, no
  snapshot callout but a block callout"). `#callout` names the Block card's subject — the live
  newest block or the pinned one — at the block's own place in the chamber (the live global is not
  drawn there). Its key is `blk|live` while following, so a newer block re-points the label rather
  than replaying its entrance; a pin is a new subject.
- **Snapshots stands ONE callout, the box's** (user, 2026-11-08: "Two callouts is too much in the
  snapshot view, 1 callout that relates to the subject, nothing else"). From 2026-10-03 until then
  it stood TWO on fixed anchors — the metagraph snapshot's tile and, under it, the global's bar
  (`#callout-2`, retired) — on the argument that a committed snapshot is always read against its
  global; the user's eye said the second label was noise. Now `#callout` follows the open card
  (`domain/calloutSubjects.ts`, one decision both owners consult), so a re-box moves the one label
  to the new subject, which is the acknowledgement; the global's bar is one of the anchors it may
  take (`_ledgerBarAnchor`), the resolved network's segment of it under a lens.
  **The Metagraph card has a label too** (user, same day: "the dossier on snapshots page has no
  callout on the scene" — reversing 2026-08-16's "a lane gets no label", which read as a
  forgotten card once both snapshots were labelled): the hyper dossier's own model, at the head
  of the network's lane. It SHARES `#callout` with the metagraph snapshot — the two stand at
  the same end of the same lane — and takes it when the Metagraph card is the box or no
  snapshot of that network is committed.
  **The global's label HANGS** (design A of `docs/superpowers/design/2026-10-03-snapshot-callouts`,
  user: "ok A, but make the angle of the lines the same"; kept for the one label when its subject
  is the global): below-left of its bar, into the strip between the floor and the bottom band, on
  the standing label's own diagonal turned half a circle — `--co-k` shortens both axes by one
  factor, so a hanging and a standing leader are parallel. Standing
  up-right from the floor put its panel over the ribbons. `calloutHangs` (domain, tested) says
  whether the strip has room; where it has not, the label stands as it always did.
- **The HOVER card is the name of the thing with its mark** (user, 2026-10-03 — all three of
  `docs/superpowers/design/2026-10-03-hover-cards`): the same mark (`SceneMark`, shared with the
  callout), no "click to inspect", no "L0" chip on a global snapshot, and a country is named
  where only its border lit. **Its colour is the hovered OBJECT's own, never the filter's**
  (same day): a network's hue, the unlisted neutral, the DAG's identity hue for what is the
  DAG's (its nodes, its core, a global snapshot), the structural accent only for a country.
- **A callout wears its card's MARK** before the title (user, 2026-10-03 — picks 1, 4 and 5 of
  `docs/superpowers/design/2026-10-03-callout-cards`): the cube, the stacked cubes, the globe,
  the pin, the server, or a network's logo — `iconForPick`, the cards' own glyph home, in the
  card head's own hue rule. A label and its card pair at a glance instead of by reading both.
- **The global snapshot's label names BOTH things its bar shows**: the count in the card's word
  ("3 of 5 snapshots") and the size as a chip on the right ("8.9 of 15 KB"), because the band its
  ring points at is drawn in BYTES. The size is the exact read's or absent — never estimated.
  Its aside reads age, then state, the order the card's head uses.
- **The desktop rails pull the band in, and Scene mode gives it all back** (user, 2026-10-18: the
  label "is sometimes placed behind the right rail cards"; "in scene mode it could use the entire
  space"). `ChromeBounds.railL/railR` are the two columns' inner edges while they are on screen
  (slid away under the SCENE toggle they free their side); the band is the canvas pulled in by
  them, and the placement tests the panel's MEASURED reach. Where neither side holds it the rails'
  band is SOFT — the panel takes the roomier side — because a hub framed at the centre of a
  1400px viewport is under the widest reach on both; the sheets' band keeps rule 2 (hidden).
- **The free band starts under the command bar.** The canvas runs behind the bar, so "near the
  top" was measured from y = 0 and a label stood up into it; `CalloutSync` hands
  `calloutPlacement` the bar's bottom edge as `top`.
- **Ring and leader wear a ground-coloured casing** (same day): a ring in its subject's hue lands
  on a block of that hue, and the dashed line crosses lit geometry — both read as nothing there.
- **A hyper NODE's callout points at EVERY layer bead** (the multi-leader, 2026-08-30): a machine
  is one record per layer on separate shells, so up to two extra dashed legs fan **from the
  panel's own corner** (the beads are peers — user's second-round correction of a bead-to-bead
  chain) to the non-primary beads, each ending in a small identity ring. Engine-written per frame
  into the callout's `.co-multi` SVG (the Tooltip discipline); `Globe.selectedNodeHyperAnchors`
  resolves the siblings by `nodeId` through the one `_hyperAnchorOf` home.
- **Anchors are object-level**: a geo node's own chip (the spotlight's per-record resolution), the
  pinned snapshot's own tile (live position recorded as the trail draws, rewind included). Group
  anchors are fallbacks only. A distributed subject (a filtered fleet in geo, unlisted anywhere)
  gets NO callout — a single anchor would lie about where it is.
- **It is a label, not a control**: `pointer-events-none`, no ×, dismissal is the selection's own.
  Content mirrors the cards' grammar rung for rung (eyebrow ink, bare ordinals, aside rules,
  RoleChips, the ticking age on the global tick).
- **The entrance is a sequence: panel rolls in, THEN the leader draws panel→anchor, THEN the ring
  lands** (user, 2026-09-05 — the tie was fully drawn while the panel was still arriving). An
  SVG-mask ink line (`.co-draw`) eases its normalized dash offset so the dashes reveal without
  crawling, and it's PAUSED until the Engine's `data-on` — after a commit flight it plays at
  reveal, not invisibly mid-flight. Clock is the panel's own (lag + rise, then --tempo-roll);
  reduced motion snaps it.
- **A label already standing GLIDES to a new subject** (user, 2026-11-09: "can we avoid the re-draw
  and animate it to its new location? This happens in live mode for example, or when users swipes
  left / right on the subject's card"). The wrapper is no longer keyed by subject (it was from
  2026-09-05, so every change replayed the whole entrance): it carries the subject's exact identity in
  `data-subject` (`CalloutModel.at` — a live snapshot's ordinal, a live block's hash, where the panel's
  `key` says `live`), and `CalloutSync` answers a change by WHERE THE LABEL IS. Shown → the anchor
  moves from its last drawn point to the new subject's over `domain/calloutGlide.ts` (0.65 s, the
  odometer's clock, in-out cubic, closing on the moving target), the leader and ring carried with it,
  the ring's hue easing, only the panel's words re-rolling (the panel keeps its `key`). Hidden (a
  commit's camera flight, a view switch) → the entrance's CSS animations are rewound
  (`getAnimations`, event-time) and play from the top when the label reappears; a glide the label is
  hidden through ends the same way. Measured live: a pager step kept the element and the finished
  leader draw and moved the anchor over ~0.6 s; a geo country step behind its flight drew in fresh.
  **The title is an ODOMETER and the panel holds its width** (user, 2026-11-09: "use the odometer on
  the callout headers, for example global snapshot #, also avoid that the width jumps when 10s goes
  to 1s"): the panel is keyed by its subject's KIND (`eyebrow`), so a live tick or a pager step keeps
  it and rolls the title (`Odometer`'s `text` mode); a new kind still rolls the whole panel in. The
  age chip and the lead's size chip stand on a tabular floor (`min-w` in `ch`) and the lead row is
  tabular, so the width held at one value across four live ticks (measured).
- **Every callout is ONE SIZE** (user, 2026-11-09: "callout still re-size when data changes … As a
  general rule, give callouts a fixed width and height to avoid the resize"): `CALLOUT_W` ×
  `CALLOUT_H` (288 × 86; the global's "N metagraphs anchored M snapshots" lead carries no size chip so it fits) on the desktop, `CALLOUT_H_PHONE` (56) on a phone, where the lead is dropped —
  one home, `domain/calloutPlacement.ts`, whose reach constants derive from them, so the flip/drop
  tests and the drawn box agree. A line too long for the box truncates (a node's "Boardman, Amazon.com,
  Inc."); a label with no reading of its own gets one (the metagraph snapshot's "Anchored to N" and its
  size), so no kind comes up short. Measured: global, metagraph snapshot, block, data block and a
  hyper node all 288 × 86, the global unchanged through 16 s of live ticks.
- **The phone declines it** (user, 2026-08-18). Co-location is the whole promise — the panel stands
  beside its subject and points at it — and a phone has no width to stand beside anything: the panel
  is a third of the viewport, so it lands ON the subject or over the dock, and the flip rule has no
  roomier side to flip to. **Both owners decline, through the same `breakpointOf` home** the rails
  restructure on, so presence and anchor can't disagree; `components/calloutBoundary.test.ts` pins
  that neither grows a threshold of its own. Tablet keeps it — there the flip has somewhere to go.
- **Placement measures the FREE CANVAS BAND, not the canvas** (`domain/calloutPlacement.ts`, its
  test the spec). Below 1100px the rails are sheets that OVERLAY a viewport-sized canvas, so a
  placement measured against the canvas rect puts the panel under one: at 900px with both sheets
  open a geo node's callout rendered as a ~25px fragment in the strip between them, while the
  Details sheet behind it showed the whole node card anyway. The band is the canvas pulled in by
  `store.sceneCover{L,R}` — the px each open side sheet covers, MEASURED by `RailDock` and reported
  through an `onCoverPx` prop so the dock stays store-free. An anchor outside the band, or a panel
  that fits on neither side, gets no callout: this is the phone rule's own reasoning reaching the
  width the SHEETS create rather than only the width the device does. It is a no-op on desktop and
  phone, where the cover is 0. ⚠️ The sheet mounts a commit LATER than the one that opens it (radix
  portals its content), so the cover is published off a callback REF, not an effect keyed on `open`
  — keyed on `open` it measures a null node and publishes 0 forever, which passes tsc and vitest
  and fails only in the browser.
- **A phone's label is the subject's NAME beside its ring** (user, 2026-11-29, design 4 of
  `phone-callout`: the panel "takes space on the scene"). No panel, no leader: the ring stands on the
  subject and the name sits to its right, or its left near the right edge, cut to the room on its side
  (`calloutPhoneName`, tested; `--co-name-max`), inside the canvas the dock bar (`[data-phone-dock]`)
  and the open sheet (`sceneCoverB`) leave. **The other tiers' callouts carry an × at the top-right**
  (user, 2026-10-04): it hides that label FOR ITS VIEW until the view's subject changes — keyed by
  view and slot, so the same subject's label in another view stands, and a new selection brings
  it back. The phone's name has no panel to carry one.
- **Furniture labels are sparse by review**: geo's hosting-country names (the set states where the
  network runs — empty countries staying nameless is information) are the only ones standing. Hyper's
  hub tickers AND its "Global L0" were built and removed the same day (clutter over what hues,
  tooltip and callout already answer) — HyperView's header records it; don't re-grow without a live
  look.
