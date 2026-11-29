"use client";
// The METAGRAPH SNAPSHOT card (spec §7) — the tile on the ledger's upper floor as a subject.
// Three TIERS of fact, each honest about where it came from: tier 1 is free from the 4-second
// poll (it named the tile in the first place), tier 2 arrives with the tick's exact read, tier 3
// is the application state — disclosed as a SHAPE here and as a payload in the raw layer.
// Like the global snapshot card this is a card SLOT, not a focus-ladder rung: it has its own
// store channel (`store.metaSnap`) and a fixed rail slot, and appears in no ladder.
import { StateMark } from "@/components/state/StateAtoms";
import { useFollowPaused } from "@/components/useRegisterScope";
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import LiveDot from "@/components/LiveDot";
import { PinnedMark } from "@/components/state/StateAtoms";
import CardHead, { RailPane } from "@/components/CardHead";
import { DEEP_GIVE_UP_MS } from "@/components/RawSnapshotBridge";
import { subjectPairing } from "@/components/useSubjectPairing";
import { CARD_TABLE, CopyButton, CUT_ROW, Door, Empty, Fact, FactGroup, Foot, FOOT_HASH, FootRow, LayerWho, Lead, TABLE_FIG, TABLE_ROW, TableHead, figWidth, nameWidth } from "@/components/inspector/parts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CABINET_BODY, CABINET_LIST, CABINET_TRIGGER } from "@/components/cabinetTabs";
import { ArrowUpRight } from "lucide-react";
import { useSnapRecord } from "@/components/useArchive";
import { Separator } from "@/components/ui/separator";
import { useStore } from "@/src/store/store";
import { openSnapshotRecord } from "@/components/trendDoors";
import { metaSnapDeepKey, metaSnapHoverKey } from "@/src/data/types";
import type { ChannelSnapDeep, ChannelSnapRow } from "@/src/data/types";
import { getNetwork, SIGNER_GROUPS, metagraphById } from "@/src/data/network";
import { getBlockWindow, getPastWindow, ledgerSource, onBlockWindow, onPastWindow } from "@/src/data/pastWindow";
import { currentIdOf } from "@/src/net/lineage";
import { UNLISTED_HUE } from "@/src/data/unlisted";
import { snapsAtTick } from "@/src/data/anchorLog";
import { PAYLOAD_LANES, STATE_LANE_LEAD, STATE_PROOF_LABEL, dataLaneLead, payloadTabs, transactionsLead, type PayloadTab } from "@/src/data/payloadKinds";
import { blockReadKey } from "@/src/data/blockReads";
import { reportPoll } from "@/src/data/api";
import { tickerOf } from "@/components/explorer/nodeRow";
import type { BlockRead } from "@/src/engine/domain/blockBraid";
import { compactDag, fmtDagShort, fmtKB, midHash, shortBlockHash } from "@/src/util/format";
import { relativeAge } from "@/src/util/relativeAge";
import { useMinHold } from "@/components/useMinHold";
import { CONTENT_EASE } from "@/components/RollSwap";
import { useNowTick } from "@/components/useNowTick";
import { identityHudCss } from "@/src/palette/identity";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { METASNAP_ICON, KIND_MARK_CLASS } from "@/components/icons";
import { netKeyOf } from "@/src/engine/domain/pickActions";
import { cn } from "@/lib/utils";
import { selectedRow, selectionHue } from "@/components/selection";
import { useFeedRead } from "@/components/useFeedRead";
import { readsBlockWindow } from "@/src/engine/domain/viewPolicy";

// The body's row grammar and its three weights live in ./parts (`Fact` / `FactGroup` / `Foot`)
// — shared with every other rail card, so this one can't drift into a dialect of its own. The
// LEAD is composed here rather than imported: it merges facts and drops labels their units
// already carry, which is card-specific by nature.

export default function MetaSnapPane({
  onClose,
  collapsed,
  onToggle,
}: {
  onClose: () => void;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  useFeedRead(["global", "exact"], "MetaSnapPane");
  const sel = useStore((s) => s.metaSnap);
  const exact = useStore((s) => (sel ? s.snapshotExact[sel.globalOrdinal] : undefined));
  // The tick's exact read FAILED (RawSnapshotBridge records the miss) — the give-up signal the
  // "reading…" state below terminates on. Without it that state could never end: `useMinHold`
  // only falls when its `active` goes false, and with no failure signal `active` stayed true for
  // as long as the row was absent, so the old "tick pruned" fallback was unreachable and a failed
  // read said "reading…" forever with nothing in flight (rule 10).
  const missedExact = useStore((s) => (sel ? s.exactMiss[sel.globalOrdinal] != null : false));
  const deepKey = sel ? metaSnapDeepKey(sel.globalOrdinal, sel.metaId, sel.ordinal) : null;
  const deep = useStore((s) => (deepKey ? s.metaSnapDeep[deepKey] : undefined));
  const following = useStore((s) => s.following);
  const paused = useFollowPaused("MetaSnapPane");
  // Rule 9's missing consumer (user, 2026-08-15 — "a gray edge effect even though it's filtered
  // on DOR; happens when I swipe"): this card never paired, so its edge could only ever show
  // the grey whisper — hovering now rides `hoverMetaSnap`, the SAME channel the anchor-log row,
  // the explorer leaf and the scene's tile use (a row is a snapshot, not its tick), which
  // supplies `.subject-paired` + the hued `--row-hue` the edge recipes read, and glows the tile
  // bidirectionally. The pairing's onMouseMove healer covers the swipe's swap-under-pointer.
  const hoverMetaSnap = useStore((s) => s.hoverMetaSnap);
  const setHoverMetaSnap = useStore((s) => s.setHoverMetaSnap);
  const snap = useStore((s) => s.snap);
  const appFilter = useStore((s) => s.filter);
  const setSection = useStore((s) => s.setSection);
  const deepWanted = useStore((s) => s.deepWanted);
  // Has a deep read been ASKED FOR for this exact snapshot? Selecting one is not asking — the card
  // states the SHAPE and only reads on its button, so a pager skim costs nothing (user, 2026-08-10;
  // the reasoning lives on `deepWanted` in the store and on the bridge's own gate). Everything in
  // the block below that used to branch on `following` branches on this instead: `following` was
  // only ever a proxy for "no read is coming", and it stopped being an accurate one.
  const deepAsked = !following && deepKey != null && deepKey === deepWanted;



  const past = useSyncExternalStore(onPastWindow, getPastWindow, () => null);
  const register = useStore((s) => s.ledgerRegister);
  const blockWin = useSyncExternalStore(onBlockWindow, getBlockWindow, () => null);
  // The Blocks register's records come from its window: reading it holds the block feed.
  useFeedRead(["api-blocks"], "MetaSnapPane blocks", readsBlockWindow(register));
  // Tier 1 — the polled record this tile was named from (free: the metagraph snapshot buffers
  // are already in memory, keyed by the anchoring tick's timestamp).
  const polled = useMemo(() => {
    if (!sel) return null;
    // The LEDGER SOURCE: an old pin's records are in its past window.
    const net = ledgerSource(getNetwork(), register);
    if (!net) return null;
    const own = snapsAtTick(net.metaSnaps, sel.metaId, sel.ts).find((r) => r.ordinal === sel.ordinal);
    if (own) return own;
    // A former address a past window filed under its network's current id (`MetaSnapRecord.chain`).
    return snapsAtTick(net.metaSnaps, currentIdOf(sel.metaId), sel.ts).find((r) => r.chain === sel.metaId && r.ordinal === sel.ordinal) ?? null;
  }, [sel, past, register, blockWin]);

  // Tier 2 — this snapshot's own row inside the tick's exact read.
  const row = useMemo(() => {
    if (!sel || !exact) return null;
    // A row the quick decoder couldn't read carries ordinal 0 — fall back to the address match
    // so the card still finds it (2026-08-07: the miss hid the whole exact tier and the state
    // invitation for snapshots whose deep decode worked fine).
    return (
      exact.rows.find((r) => r.metaId === sel.metaId && r.ordinal === sel.ordinal) ??
      exact.rows.find((r) => r.metaId === sel.metaId && r.ordinal === 0) ??
      null
    );
  }, [sel, exact]);
  const reading = useMinHold(!!sel && !row && !exact && !missedExact);
  // The pinned decode's give-up timer (2026-08-08, review fix): a failed deep read left
  // "decoding…" forever — after a patient window the instrument states the honest terminal. It
  // runs off `deepAsked`, not `following`: a snapshot nobody asked to read has no read to give up
  // on, and starting the clock anyway would ripen `unread` into a false "unavailable".
  const [decodeGaveUp, setDecodeGaveUp] = useState(false);
  useEffect(() => {
    setDecodeGaveUp(false);
    if (!sel || !deepAsked || deep) return;
    const t = setTimeout(() => setDecodeGaveUp(true), DEEP_GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [sel, deepAsked, deep]);

  const pulseKey = useEdgePulse(sel ? `${sel.metaId}:${sel.ordinal}` : null);
  // The metagraph snapshot is exactly as LIVE as the global while following (advanceMetaSnap rides
  // the same heartbeat), so its aside is the same tap-to-follow toggle as SnapshotAside — but it
  // does NOT repeat the clock. The anchor join is exact (a metagraph snapshot is stamped with the
  // timestamp of the global it anchored into), so whenever the card above shows that same tick the
  // two counters were literally the same number twice (user, 2026-08-09: "both say live · x
  // seconds ago; looks redundant"). The GLOBAL card owns the clock; this one states the relation
  // instead — `anchored`, the house word for what the Snapshots stack does. The counter comes back
  // the moment it carries real information: while following a metagraph lane through anchor-less
  // global ticks this card holds an OLDER tick, and then its age is not a repeat. The anchoring
  // ordinal rides ALL THREE states, because the two counter states are precisely the ones where the
  // card above shows a different tick (or is a ghost) — there the number is the only thing saying
  // which global this snapshot actually landed in.
  const now = useNowTick(1000);

  if (!sel) return null;
  const cfg = metagraphById(sel.metaId);
  // An UNLISTED metagraph has no config row, so its hue is the unlisted set's NEUTRAL gray
  // (2026-08-08: hashing the address through the identity palette minted a random hue per channel —
  // pink icons for a set that deliberately has no identity of its own).
  const hue = cfg ? identityHudCss(sel.metaId) : UNLISTED_HUE;
  // THE EDGE SIGNALS FOLLOW THE FILTER, like the Metagraph card above (user, 2026-10-03: "snapshot
  // card should follow"). A snapshot reached inside a global snapshot with the top bar on All is
  // a subject like any other, so its hover edge and ring take the accent; they wear the network's
  // hue only while that network IS the filter. The mark that names it keeps its hue.
  const pairHue = netKeyOf(sel.metaId) === appFilter ? hue : "var(--primary)";
  const pair = subjectPairing<string>(hoverMetaSnap, metaSnapHoverKey(sel.metaId, sel.ordinal), setHoverMetaSnap, pairHue);
  const polledHash = sel.hash || polled?.hash || "";
  // The polled buffers track only the catalog, so an UNLISTED snapshot arrived hash-less — a
  // hash is not a field of the thing it hashes; the indexer computes it. The explorer indexes
  // every anchoring chain, so one immutable ~330 B record read fills hash AND parent exactly
  // where the polls can't (user, 2026-08-14). Skipped whenever the polls already answered.
  const record = useSnapRecord(sel.metaId, sel.ordinal, !!polledHash);
  const hash = polledHash || record?.hash || "";
  const parent = polled?.parent || record?.parent || "";
  const rel = relativeAge(now - Date.parse(sel.ts));
  // ⚠️ The `!!snap` half is load-bearing: the ledger contributes no ancestry, so the global card
  // can be a GHOST while this one is populated — there the clock has to stay here.
  const sameTick = !!snap && snap.data.ordinal === sel.globalOrdinal;
  // The tick this snapshot anchored INTO. It used to open the body as a row of its own, paired with
  // the metagraph's ticker; both are gone (user, 2026-08-10). The ticker was the pile rule broken at
  // the head — the METAGRAPH card sits directly above and states it as its own title — and the
  // ordinal is not a fact ABOUT the snapshot so much as the relation the aside is already naming,
  // so it belongs to the relation word rather than to a body row under it.
  // No `#`: an ordinal is a VALUE and every surface that renders it as one — this card's own title,
  // the explorer rows, the anchor-log cells — writes it bare. The sigil only ever survived where a
  // number got glued into a sentence (user, 2026-08-10).
  const anchor = sel.globalOrdinal.toLocaleString();
  // THE RELATION IS THE LEAD (the card skeleton, 2026-10-02). It rode the head's aside as a
  // follow-toggle button ("anchored to N" / "live · Xs → N" / "◷ Xs → N") — a relation, an age and
  // a control in the slot that is a qualifier or a state everywhere else. The control is the
  // GLOBAL snapshot card's alone now (B1: the card that owns the tick owns live / pinned), and
  // this card says what it is to that tick in its first sentence.
  // ⚠️ NO TICKER CHIP in the aside, although the proposal drew one: a pill there yields in the
  // fold anyway, and the network has its sentence now (below).
  // THE LEAD NAMES THE NETWORK (user, 2026-11-20: "add a row … about which network it belongs to …
  // 'anchored to N' + 'by <metagraph>'"). The Metagraph card stood directly above this one and
  // stated it, so the pile rule kept it out (2026-08-10); since the Metagraph card moved to the
  // lane's FOOT (the same day) nothing above says whose snapshot this is, and the relation sentence
  // is where it reads: anchored to that global, by this network. An uncatalogued channel is one of
  // the unlisted set, named as such.
  // The AGE is the lead's chip, not a clause after a mid-dot (user, 2026-10-03).
  const by = cfg?.name ?? "an unlisted network";
  const lead = `${following && !paused && !sameTick ? "Following live, anchored" : "Anchored"} to ${anchor} by ${by}`;

  return (
    <RailPane
      entry={collapsed}
      className={pair.className}
      style={pair.style}
      onMouseEnter={pair.onMouseEnter}
      onMouseMove={pair.onMouseMove}
      onMouseLeave={pair.onMouseLeave}
      onFocus={pair.onFocus}
      onBlur={pair.onBlur}
    >
      <CardHead
          eyebrow="Metagraph snapshot"
          title={
            <span className="inline-flex items-center gap-2 min-w-0">
              {/* A subject-specific mark carries its OWN subject's hue (the node-mark idiom) —
                  this card is about one metagraph even when the filter is "all". */}
              <METASNAP_ICON aria-hidden className={KIND_MARK_CLASS} style={{ color: hue } as CSSProperties} />
              <span className="truncate font-mono tabular-nums">{sel.ordinal.toLocaleString()}</span>
            </span>
          }
          // LIVE OR PINNED, as the global card and the raw pane say it (user, 2026-10-18) — a state,
          // never a control: the switch stays the Global snapshot card's. It wears THAT card's chip
          // (user, 2026-10-25: the global's "pinned" is a tag, this one was bare text) — one box in
          // both states, the selection wash when pinned, here in this snapshot's own hue.
          // N/A (no subject in this register under the filter — the network runs no such layer):
          // the state mark says so, never LIVE.
          aside={following && paused ? <StateMark following na /> : (
            <span
              data-pill=""
              className={cn(
                "inline-flex items-center gap-1.5 rounded-sm px-1.5 py-[3px] border border-transparent whitespace-nowrap text-label font-normal",
                following ? "text-muted-foreground" : cn(selectedRow(true), "text-foreground"),
              )}
              style={following ? undefined : selectionHue(hue)}
            >
              {following ? (
                <>
                  <LiveDot />
                  live
                </>
              ) : (
                <PinnedMark className="text-foreground" />
              )}
            </span>
          )}
          titleKey={`${sel.metaId}:${sel.ordinal}`}
          onClose={onClose}
          collapsed={collapsed}
          onToggle={onToggle}
        />
        {!collapsed && (
          <div>
            {/* ── THE CENTRE: what this metagraph actually anchored ────────────────────────
                Two labelled sections, State and Data — the same two payload lanes the raw layer
                opens one tier down, so the card states their SHAPE and the pane renders them.
                Both always render, each honest about its own tier. */}
            <Lead aside={rel || undefined}>{lead}</Lead>
            {/* NO RULE ABOVE THE TABS (user, 2026-10-07): the tab row draws its own baseline, so a
                separator here put two hairlines a row apart around one control. */}
            <PayloadBlock metaId={sel.metaId} ordinal={sel.ordinal} row={row} deep={deep ?? null} asked={deepAsked} decodeGaveUp={decodeGaveUp} />

            {/* ── DETAIL: the measured facts ─────────────────────────────────────────────── */}
            <Separator className="my-2" />
            <FactGroup>
              {row ? (
                // The landed facts EASE IN (the no-pop arrival ease) — this branch mounts when
                // the exact read resolves out of "reading…". The inner column re-states
                // FactGroup's own gap so the wrapper is rhythm-invisible.
                <div className={cn("flex flex-col gap-1", CONTENT_EASE)}>
                  {/* Fee leads, size rides under it — the global card's own two-line value, so
                      the pair reads identically on both storeys of the chain. */}
                  <Fact label="Fees paid">
                    <span className="whitespace-nowrap">{fmtDagShort(row.fee)} $DAG</span>
                  </Fact>
                  <Fact label="Size">
                    <span className="flex flex-col items-end">
                      {/* "· compressed" names the BASIS (user, 2026-08-13 — "the state size plus
                          data size does not match… I think user will expect these to add up"):
                          this number is the snapshot's brotli-compressed wire footprint as
                          carried in the global, while the two section sizes above are DECODED
                          content — the three can never sum, and without the word the mismatch
                          reads as a bug. Verified in the decoder: `bytes` is the content
                          byte-array length pre-inflate; stateBytes/dataBytes are post-inflate. */}
                      {/* "N KB compressed" (user, 2026-08-14): the head's aside already says "anchored
                          to N", so the word was doing the same work twice — the subline states the
                          wire weight alone, basis included. */}
                      <span className="whitespace-nowrap">{fmtKB(row.bytes / 1024)} compressed</span>
                    </span>
                  </Fact>
                  {/* The L0 seal is a BODY fact again (user's post-read rework, 2026-08-13): it
                      vouches for the WHOLE snapshot, so it must survive a snapshot with no State
                      section at all — NDT's envelope-only heartbeat is sealed like any other.
                      Free tier (the exact row carries the proofs), so it never waits on the
                      deep read; the dL1 signers stay inside the Data section they produce. */}
                  <Fact label="Signed by">
                    <span className="inline-flex items-center gap-1">
                      {(deep?.signers ?? row.signers)?.length ?? 0} <LayerWho who={SIGNER_GROUPS.proof.who} />
                    </span>
                  </Fact>
                </div>
              ) : !row && exact ? (
                // The tick's exact read landed and is immutable, and this snapshot's row is not
                // in it (aged past the buffer's join, or never anchored here) — a terminal fact,
                // stated as one. "reading…" here would claim a read that already finished.
                <Fact label="Exact read">not in this tick’s read</Fact>
              ) : missedExact && !reading.show ? (
                // The read failed (transient blip, or outside the served window) — the honest
                // terminal. Reselecting or the next live tick retries; the miss clears on landing.
                <Fact label="Exact read"><span className="text-muted-foreground"><Empty why="The exact read of this tick failed; reselecting or the next live tick retries" /> <span className="text-label">read failed</span></span></Fact>
              ) : (
                <Fact label="Exact read">
                  <span className={cn(reading.fading && "animate-hold-fade-out motion-reduce:animate-none")}>reading…</span>
                </Fact>
              )}
            </FactGroup>

            {/* ── THE ONE CONTROL, TWO TIERS ───────────────────────────────────────────────
                One button position, two states, because there are two different costs and the
                card should only charge the second one when the first has been paid.

                TIER 1 — `Read this snapshot`. The deep read (~2.5 MB, one channel entry out of a
                whole global) fills BOTH payload sections' shape rows in place, so the card can
                state the SHAPE without a depth change — which is what this card's whole contract
                claims it does. It was previously reachable ONLY as the words `pin to read` in the
                Data value slot, an instruction whose control lived elsewhere (the head aside,
                labelled with a time) and whose verb appeared on nothing clickable.

                It pins WHEN FOLLOWING, because a following card advances every ~4s and a read that
                left it following would answer about a snapshot already gone. Pinned already, it
                pins nothing — it only records the request. The pin does not need naming here; it
                announces itself one line up, where the aside flips from `live · Xs → N` to
                `◷ Xs ago → N` and the dot stops beating.

                ⚠️ It pins through `metaSnapSelectActions`, NOT the aside's `followToggleActions`.
                The aside's builder acts on the GLOBAL descriptor, so it commits the tick as the
                subject — correct for a control labelled with the tick's own age, but here it moved
                the box to the Global snapshot card and COLLAPSED the card you were reading, on a
                button that says `this snapshot`. The row builder commits the tick with
                `follow: false` AND re-commits this metagraph snapshot, so the subject never moves.
                It is the same builder the anchor-log row and the ledger explorer use, which is the
                point: a read and the equivalent row click cannot drift. ⚠️ Its deselect
                early-return needs `!current.following`, which is exactly why the call is inside
                the `if (following)` — re-committing an already-pinned snapshot would CLEAR it.

                ⚠️ The button renders on `!deepAsked`, NOT on `following` (user, 2026-08-10 — "when
                I read the 1st metagraph snapshot and I use the swipe to go to 2nd, 3rd etc it
                starts doing it automatically"). Gating on `following` left every OTHER pinned
                selection reading by itself, so the pager — a BROWSE control, whose whole point is
                skimming a set — fetched per step: measured live, one tick anchors 20 DOR
                snapshots at ~1.8s and ~2.5 MB of server↔L0 traffic each. So the read follows the
                REQUEST, and this button is the only place the card makes one.

                TIER 2 — `Show the raw data`. The raw layer, for the payload itself — named for
                the MODE it opens (RAW is the presentation toggle's own word), because the pane
                shows state AND data AND signers, so naming one lane undersold the destination
                (user, 2026-08-13; was "Show the application state"). It
                gates on `deep`, not on `decoded`: it used to render over an unread snapshot and
                land on a pane whose own copy said to pin — with the pin control back in the HUD
                the raw layer has just marked `inert`. A button that leaves the view and then tells
                you to come back is worse than no button. (The raw layer reads on ARRIVAL, because
                unlike this card it is the payload surface and nothing else is down there.)

                The cost (the server pulls the whole ~2.5 MB global, ~1.8s) is no longer stated:
                it rode the button's hover title until the tooltips went (user, 2026-10-08), and
                the button's own decompressing state already shows the wait.

                ONE VERB FAMILY: compressed → Decompress → decompressing (user, 2026-08-13).
                "uncompress" was REJECTED on 2026-08-10 for putting the cost on local bytes —
                but that was before the lead printed "anchored · compressed" directly above this
                button. With the basis named, the verb closes the loop the old copy left open
                (WHY a read is needed at all).
                "Read"/"decoding" made three word families for one action. */}
            {deep != null || (row?.decoded === true && snap && sel) ? (
              <div className="mt-2.5">
                <Door
                  // THE LOG OPENS ON THIS SNAPSHOT (user, 2026-10-04: "it should filter on that
                  // metagraph snapshot — now I see lots of records, and quickly the one from my card
                  // is not even shown on the list"): the door hands the log its network and number,
                  // and the log's own snapshot search pages to the row and marks it. An uncataloged
                  // channel has no chain to search, so it just opens.
                  onClick={() => (sel && metagraphById(sel.metaId) ? openSnapshotRecord(sel.metaId, sel.ordinal, sel.ts) : setSection("data"))}
                  glyph={<ArrowUpRight className="size-3.5" />}
                  flushFoot
                >
                  Show the raw data
                </Door>
              </div>
            ) : null}
            {/* The card's own "Decompress this snapshot" door went on 2026-11-07 (user: "is it still
                needed? … it already did it"): everything the card states is on the exact row now,
                and the RAW pane reads the payload on arrival, so the door above is the only step. */}

            {/* ── FOOT: the artifact's CHAIN IDENTITY ─────────────────────────────────────
                What it is, what it links to, what it proves — and nothing else. The three
                hashes used to cost 114px as stacked label-above blocks; same values, same
                full-hash-on-hover, one small muted column (user, 2026-08-10).
                HEIGHT and BLOCKS were culled the same day: the global snapshot card's foot
                carries hash + parent only, and the two cards are the SAME Signed[] artifact, so
                the asymmetry was an accident of history rather than a difference in the data
                (GlobalSnapshot carries height/blocks too). Reconciled DOWN, not up — CLAUDE.md
                already rules that a tick's block count is the wrong activity signal, and the
                facts that answer a question about this snapshot are all above. The state's proof
                (only a metagraph snapshot carries one) lives in the State tab since 2026-11-19,
                under the record it vouches for. */}
            <Foot>
              {/* The descriptor's hash is not the only source, and for a PAGER step it isn't a
                  source at all: `railSiblings` builds its siblings from the tick's exact read,
                  which carries no hash field (`hash: ""`), so stepping to a sibling left HASH as
                  an em-dash — while PARENT, one row below, populated fine from the polled record.
                  Both come off the same record; this row was simply not reading it. So it tiers
                  like `stateProof` does: descriptor first, polled buffer behind it. The em-dash
                  survives for the one case that is genuinely unknown — a snapshot stepped to
                  after it aged out of the retained buffer — where stating the gap is the point. */}
              {hash && <FootRow label="Hash" value={midHash(hash, FOOT_HASH)} copy={hash} copyName="hash" />}
              {parent && (
                <FootRow label="Previous" value={midHash(parent, FOOT_HASH)} copy={parent} copyName="previous hash" />
              )}
              {/* (The state's proof moved into the State tab, under the record it vouches for —
                  user, 2026-11-19.) */}
            </Foot>
          </div>
        )}
        <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

// ── The payload block: this card's centre of gravity ─────────────────────────────────────────
// TWO SECTIONS, State and Data, both always present (user, 2026-08-10: "I feel two sections
// (state & data) with a separator is the clearest way to present it, no?" and "can we make it
// always show both and be honest if data / state is not applicable or just not present in that
// particular snapshot"). They are genuinely different reads that were merged into one composed
// line: STATE is the metagraph's accumulated on-chain state, DATA is what THIS snapshot's blocks
// carried. Merged, DOR read `1.8 KB of state · 4 data updates` above a bar labelled `updates 4` —
// a state key that happens to be NAMED `updates` sitting beside an unrelated count of the same
// number. The section labels are what disambiguate them, and they are the raw layer's own lane
// words (PAYLOAD_LANES), so the card and the pane can't name one subject two ways.
//
// THE SHARE-OF-TOTAL BAR IS GONE and can't come back (user: "if it is filled, how do we measure
// the length of the bar — I think a bar might not be the right element here"). Correct, and
// structurally so: `shapeOf` sets each state key's count in whatever unit that branch happens to
// be — array → length, object → field count, scalar → 1 — so summing them and taking a share is a
// percentage of a quantity nobody can name (rule 10). It degenerated in both live cases anyway:
// one key is always 100% (DOR), all-zero keys always 0% (SWAP, which declares three record kinds
// and carried none of them), so the length encoded nothing either way. The global card's
// `AnchoredTags` bars STAY, because every one of their rows is the same unit — snapshots
// anchored — against a real total; the instrument was honest there and borrowed to here. Dropping
// the track also returns the full width to the key NAMES, which is what actually needed it
// (`processedRewardWithdrawal` had 68px), and retires the header's "no application state", which
// contradicted the very keys listed under it.
//
// ONE RULE for whether the tier shows at all (user, 2026-08-07: DED's empty state hid the
// invitation while the raw layer rendered the decoded shape — the two surfaces apply one
// standard): if the payload DECODED, the block shows; an empty payload says so honestly instead
// of hiding. Both routes share one decoder, so decoded-ness can't disagree between them.
//
// THE SECTIONS ARE HEADERS — ALWAYS BOTH, NEVER A VALUE COLUMN (user, 2026-08-13, twice in one
// day): the morning's "size on both" headline retired the same evening, and the first cut of the
// retirement over-rotated into hiding the sections pre-read, which the user pulled straight back
// ("I did not ask for that; only to treat them as headers and skip the right column"). So the
// two headers render in every state — 2026-08-10's always-both decision stands — bare before the
// deep read, their rows appearing underneath once it lands, a quiet `none` where the read found
// nothing. Two live findings killed the size headlines:
//   · THE SIZES CAN NEVER SUM and readers expect them to: the anchored KB is the compressed
//     wire footprint, the section sizes were decoded fragments, and "· compressed" only
//     explained the mismatch without removing it.
//   · A SNAPSHOT'S BYTES MAY BELONG TO NEITHER SECTION. Probed live: NDT anchors ~3.1 KB per
//     tick with stateBytes 0, dataBytes 0, blocks 0 — the whole payload is the snapshot's own
//     ENVELOPE (chain header + its three L0 signatures), the heartbeat of an idle currency
//     metagraph. "State none / Data none" under "3.1 KB anchored" was true and still read as a
//     contradiction, because the sections claimed to account for bytes they never could.
// So the card keeps exactly ONE size — the wire truth under Fees paid — and the sections carry
// SHAPE (keys, record counts, the dL1 signers), never bytes. The decoded weights live in the raw
// pane's lane notes, where the payload actually renders.
// The proof signers moved to the BODY: the L0 cluster seals the whole snapshot — NDT's
// envelope-only heartbeat included — so its line must not depend on any section's contents.
function PayloadBlock({
  metaId,
  ordinal,
  row,
  deep,
  asked,
  decodeGaveUp,
}: {
  metaId: string;
  ordinal: number;
  row: ChannelSnapRow | null;
  deep: ChannelSnapDeep | null;
  /** A deep read for THIS snapshot has been requested and is in flight. Not the same as "pinned":
   *  the card reads only on its own button, so a browsed snapshot is `asked: false` and says so. */
  asked: boolean;
  decodeGaveUp: boolean;
}) {
  // State's shape is computed server-side (`stateKeys`); Data's is the same mechanical read the
  // raw layer's data lane uses, so the two sections' rows mean the same thing.
  // THE SHAPE IS THE EXACT ROW'S (2026-11-07, user: "'decompress this snapshot' — is it still
  // needed? for data blocks it already did it"): the tick's exact read inflates every channel, so
  // the row carries the state's keys and the dL1 signers, and the card asks no deep read at all. The
  // deep read (the RAW pane's) still wins where it is held.
  const stateKeys = deep?.stateKeys ?? row?.stateKeys;
  const stateRows = useMemo(
    () => (stateKeys ? [...stateKeys].sort((a, b) => b.count - a.count).map((k) => ({ name: k.key, count: k.count })) : []),
    [stateKeys],
  );
  const dataBlockSigners = deep?.dataBlockSigners ?? row?.dataBlockSigners ?? [];
  /** The payload is READ once the row states its shape (or the deep read has landed). */
  const shapeRead = stateKeys != null || !!deep;
  // Data's one shape row is the COUNT, never the attribute kinds (user, 2026-08-13 — "instead of
  // showing the data attributes just say 'records'"): the kinds are the raw layer's reading, where
  // the payload actually renders. THE COUNT IS THE EXACT READ'S (D6, 2026-11-07 — the ruling on the
  // two-step gate: it guards payload RENDERING, not counting): the tick's exact read already inflates
  // every anchored channel, so the row carries the data updates and the card states them with no
  // Decompress at all. "Data updates", the protocol's word for what a dL1 validates (`composition.ts`).
  // A snapshot whose data blocks carry no update still names its blocks; none of either is `none`.
  // THE COUNTS RIDE THE LANE'S SENTENCE now (user, 2026-11-19, `dataLaneLead`: "12 updates in 3
  // blocks"), so the tab lists no count row of its own — the same figure twice.
  const dataTx = row?.dataTxCount;
  const dataBlocks = row?.dataBlocks;
  // The state's proof — the deep read wins where it exists; the exact row carries it otherwise.
  const stateProof = deep?.stateProof ?? row?.stateProof;
  /** The data section is READ once the exact row states its count, or the deep read has landed. */
  const dataRead = dataTx != null || !!deep;
  // A TAB PER LAYER THE NETWORK RUNS (user, 2026-11-29, option 3 of `three-questions` C): State always,
  // Transactions for a currency layer (cL1), Data blocks for a data layer (dL1), as it declares them.
  useFeedRead(["api-metagraphs"], "MetaSnapPane");
  const layers = useStore((s) => s.metaList.find((m) => m.id === metaId)?.layers);
  const tabs = payloadTabs(layers);
  // The currency blocks: the exact row counts them, their transfers come from the snapshot's block read.
  const txBlocks = deep?.blocks ?? row?.blocks;
  const tx = useSnapshotBlocks(metaId, ordinal, tabs.includes("transactions") && (txBlocks ?? 0) > 0);
  const transfers = tx.blocks ? tx.blocks.reduce((n, b) => n + b.transfers.length, 0) : txBlocks === 0 ? 0 : null;
  const moved = tx.blocks ? `${compactDag(tx.blocks.reduce((n, b) => n + b.amount, 0))} ${tickerOf(metaId)}` : null;
  // EACH TAB STATES ITS FIGURE (option 3): what the lane holds — the record's keys, the transfers, the
  // data updates — so the card answers "what did this snapshot carry" before a click. Unread is no figure.
  const count: Record<PayloadTab, number | null> = {
    state: shapeRead ? stateRows.length : null,
    transactions: transfers,
    data: dataRead ? (dataTx ?? 0) : null,
  };

  if (row && !row.decoded && !deep) {
    // An undecodable exact row is a terminal for the whole block (both surfaces apply one
    // standard, 2026-08-07); an asked read shows its own state in the same slot.
    return (
      <div className="mt-1.5 text-body text-muted-foreground italic">
        {!asked ? "undecodable payload" : decodeGaveUp ? "decompression unavailable. The read failed: old snapshots are served by only some of the chain\u2019s nodes, so asking again can land." : "decompressing…"}
      </div>
    );
  }

  // The in-flight word renders PER SECTION (user, 2026-08-13 — a single line under both read as
  // DATA's alone while STATE sat bare): both sections are being decompressed by the one read, so
  // both say so, exactly as each states its own verified `none` after it.
  const pending = asked && !deep ? (decodeGaveUp ? "decompression unavailable. The read failed: old snapshots are served by only some of the chain\u2019s nodes, so asking again can land." : "decompressing…") : null;

  return (
    <div className="mt-1.5">
      {/* …and no transaction block either (2026-11-29: a USDC.dag snapshot carrying a transfer read as idle). */}
      {shapeRead && stateRows.length === 0 && !dataTx && !dataBlocks && !txBlocks && dataBlockSigners.length === 0 && (deep?.stateBytes ?? row?.stateBytes ?? 0) === 0 && (
        // THE IDLE SNAPSHOT, NAMED — and FIRST (user, 2026-08-13: "it should be the 1st thing
        // to read so that the rest of the card is easy to ignore"). Post-read only: idleness is
        // a verified whole-snapshot reading — the anchored bytes are the envelope (chain header
        // + proofs), the heartbeat of a quiet network. It leads the payload block so the two
        // `none` sections below become confirmation rather than a puzzle; "idle" is the app's
        // existing word for a tick that moves nothing (CLAUDE.md, the height counter).
        <p className={cn("mb-2 text-label text-muted-foreground", CONTENT_EASE)}>
          An idle snapshot: it anchored only its envelope and proofs.
        </p>
      )}
      {/* STATE AND DATA ARE TABS (user, 2026-10-02, on the card skeleton: "have state & data as
          tabs instead?") — the cabinet recipe the raw pane's own State / Data / Signers wear, so
          the card's two payload lanes and the pane one tier down are the same control. They were
          two stacked caps headers, which read as eyebrows with nothing under them until a read. */}
      <Tabs defaultValue="state" className="gap-0">
        <TabsList variant="line" className={CABINET_LIST} aria-label="Which part of the snapshot's payload to read">
          {/* EQUAL COLUMNS, THE COUNT OVER THE NAME (user, 2026-11-29: the three caps tabs "don't fit
              the card" — 391px of tabs in a 282px card). Each tab takes an equal share of the row and
              stacks its figure over its name in plain case, so "Transactions" fits a third of the card
              whatever the counts grow to. An unknown count holds its line invisibly, so the names stay
              level (never a 0 it did not see — rule 10). */}
          {tabs.map((t) => (
            <TabsTrigger key={t} value={t} className={cn(CABINET_TRIGGER, "h-auto min-w-0 flex-1 basis-0 flex-col gap-0 pb-1.5 text-label normal-case tracking-normal")}>
              <span className={cn("tabular-nums font-semibold", count[t] == null && "invisible")} aria-hidden={count[t] == null || undefined}>
                {count[t] != null ? count[t]!.toLocaleString() : "0"}
              </span>
              <span className="max-w-full truncate">{PAYLOAD_LANES[t].name}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <div className={cn(CABINET_BODY, "pt-2")}>
          <TabsContent value="state">
            <PayloadSection rows={stateRows} read={shapeRead} pending={pending} lead={STATE_LANE_LEAD} proof={stateProof} />
          </TabsContent>
          {tabs.includes("transactions") && (
            <TabsContent value="transactions">
              <TransactionsSection blocks={txBlocks} read={tx.blocks} missed={tx.missed} moved={moved} transfers={transfers} chain={metaId} />
            </TabsContent>
          )}
          {tabs.includes("data") && (
            <TabsContent value="data">
              <PayloadSection
                rows={[]}
                read={dataRead}
                lead={dataLaneLead(dataTx, dataBlocks)}
                pending={pending}
                // "Signed by" here as in the body (user, 2026-08-13): the layer word carries the
                // difference (dL1 vs the body's L0), SIGNER_GROUPS owns the words.
                signers={dataBlockSigners.length > 0 ? { label: "Signed by", count: dataBlockSigners.length, who: SIGNER_GROUPS.dataBlocks.who } : null}
              />
            </TabsContent>
          )}
        </div>
      </Tabs>
    </div>
  );
}

/** THE SNAPSHOT'S CURRENCY BLOCKS, READ ON DEMAND for the Transactions tab: the same token-block read
 *  the Transaction blocks register makes (`BlockReadsBridge`, `/api/network/<id>/snapshots/<n>/blocks`),
 *  held in the same `blockReads` under the same key, so either surface reuses the other's read. Asked
 *  only while the tab stands and the snapshot carried blocks; a failed read is a miss (rule 10: the
 *  tab then says the blocks were not read, never a count it did not see). */
function useSnapshotBlocks(chain: string, ordinal: number, want: boolean): { blocks: readonly BlockRead[] | null; missed: boolean } {
  useFeedRead(["api-blocks"], "MetaSnapPane", want);
  const key = blockReadKey(chain, ordinal);
  const held = useStore((s) => s.blockReads[key]);
  const missed = useStore((s) => s.blockReadMiss[key] != null);
  useEffect(() => {
    if (!want || held || missed) return;
    let dead = false;
    fetch(`/api/network/${chain}/snapshots/${ordinal}/blocks`)
      .then((r) => (r.ok ? (r.json() as Promise<{ blocks?: BlockRead[] }>) : null))
      .then((d) => {
        if (dead) return;
        const st = useStore.getState();
        if (d && Array.isArray(d.blocks)) {
          reportPoll("api-blocks", true);
          st.setBlockRead(key, { blocks: d.blocks });
        } else st.setBlockReadMiss(key);
      })
      .catch(() => {
        if (!dead) useStore.getState().setBlockReadMiss(key);
      });
    return () => {
      dead = true;
    };
  }, [want, key, chain, ordinal, held, missed]);
  return { blocks: held?.blocks ?? null, missed };
}

/** The Transactions tab: the lane's sentence, then the blocks, one reading per row (the Global snapshot
 *  card's block rows: the short hash and what it moved, in the chain's own unit). */
function TransactionsSection({ blocks, read, missed, moved, transfers, chain }: {
  blocks: number | null | undefined;
  read: readonly BlockRead[] | null;
  missed: boolean;
  moved: string | null;
  transfers: number | null;
  chain: string;
}) {
  const lead = transactionsLead(blocks, read && transfers != null && moved ? { transfers, moved } : null);
  const rows = read && read.length > 1 ? read : null;
  const figures = rows ? rows.map((b) => compactDag(b.amount)) : [];
  return (
    <div className="flex flex-col gap-1">
      <p className={cn("m-0 mb-1 text-label text-muted-foreground", CONTENT_EASE)}>{lead}</p>
      {missed && !read && (blocks ?? 0) > 0 && <p className="m-0 text-label text-muted-foreground italic">The blocks could not be read just now.</p>}
      {rows && (
        <div className={cn(CARD_TABLE, CONTENT_EASE)} style={{ ...figWidth(figures), ...nameWidth(rows.map((b) => shortBlockHash(b.hash))) }}>
          <TableHead name="Block" figure={tickerOf(chain)} />
          {rows.map((b, i) => (
            <div key={b.hash || i} className={cn(CUT_ROW, TABLE_ROW)}>
              <span className="min-w-0 truncate font-mono tabular-nums text-foreground">{shortBlockHash(b.hash)}</span>
              <span />
              <span className={cn(TABLE_FIG, "text-foreground")}>{figures[i]}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** One payload section — a SECTION HEAD (the caps-micro register every section label in the app
 *  wears — the raw pane's lane tabs, the shape table's own column heads) and nothing else on its
 *  line (user, 2026-08-13: "just treat it as a header" — the size headline retired with the
 *  post-read rework above), then the shape rows one weight down. The optional `signers` line
 *  closes the section at the row weight: the cluster that vouches for this section's contents,
 *  its words from SIGNER_GROUPS (the one home). */
function PayloadSection({
  rows,
  read,
  pending,
  signers,
  lead,
  proof,
}: {
  rows: { name: string; count: number }[];
  /** The deep read has landed — an empty section may now say `none` as a verified fact; before
   *  it, the bare header claims nothing (a `none` pre-read would be a fabricated reading). */
  read: boolean;
  /** The one read's in-flight/give-up word, rendered under EVERY section it is decompressing. */
  pending?: string | null;
  signers?: { label: string; count: number; who: string } | null;
  /** WHAT THE LANE IS, its one sentence at the top once read (`payloadKinds`' lane sentences). */
  lead?: string;
  /** The state's PROOF — a fingerprint of the record the metagraph keeps off chain — shown under the
   *  record it vouches for (user, 2026-11-19: it moved here from the card's foot). */
  proof?: string | null;
}) {
  return (
    <div className="flex flex-col gap-1">
      {/* The TAB names the section now, so there is no head here. An UNREAD section says so in one
          muted line — a tab opening onto nothing would read as an empty reading, and "unread and
          none are different facts". It names no control: the Decompress door below shows only
          when this snapshot can be read, and a sentence pointing at an absent door is a dead end. */}
      {!read && !pending && <p className="m-0 text-label text-muted-foreground">Not decompressed yet.</p>}
      {pending && <p className="m-0 text-label text-muted-foreground italic">{pending}</p>}
      {read && lead && <p className={cn("m-0 mb-1 text-label text-muted-foreground", CONTENT_EASE)}>{lead}</p>}
      {read && rows.length === 0 && !signers && !proof && !lead && (
        // MEASURED empty — the deep read landed and this section carries nothing. A reading,
        // not a state, so it takes the section rows' own register; the italic-muted treatment
        // is `pending`'s (unread / reading…), and "unread and none are different facts".
        <p className={cn("m-0 text-label text-foreground-dim", CONTENT_EASE)}>none</p>
      )}
      {/* The shape rows ease in as the read lands (the no-pop arrival ease) — keyed, so they
          play once and never on a re-render. */}
      {rows.map((r) => (
        <div key={r.name} className={cn("flex items-start justify-between gap-2.5", CONTENT_EASE)}>
          <span className="min-w-0 truncate text-label text-foreground-dim">{r.name}</span>
          <span className="shrink-0 text-label text-foreground-dim tabular-nums">{r.count.toLocaleString()}</span>
        </div>
      ))}
      {read && proof && (
        <div className={cn("flex items-center justify-between gap-2.5", CONTENT_EASE)}>
          <span className="min-w-0 truncate text-label text-muted-foreground">{STATE_PROOF_LABEL}</span>
          <span className="shrink-0 inline-flex items-center gap-1 font-mono text-label text-foreground-dim">
            {midHash(proof, 14)}
            <CopyButton value={proof} subject="state proof" always className="my-0" />
          </span>
        </div>
      )}
      {signers && (
        <div className={cn("flex items-start justify-between gap-2.5", CONTENT_EASE)}>
          <span className="min-w-0 truncate text-label text-muted-foreground">{signers.label}</span>
          <span className="shrink-0 text-label text-foreground-dim tabular-nums">
            <span className="inline-flex items-center gap-1">{signers.count} <LayerWho who={signers.who} /></span>
          </span>
        </div>
      )}
    </div>
  );
}
