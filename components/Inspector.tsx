"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { viewNetwork } from "@/src/engine/domain/viewNetwork";
import { useStore } from "@/src/store/store";
import { cn } from "@/lib/utils";
import { VIEW_POLICIES, registerOf } from "@/src/engine/domain/viewPolicy";
import { displayNetwork } from "@/src/data/unlisted";
import { applyClickActions } from "@/src/store/applyClickActions";
import { filterAccent } from "@/src/data/network";
import { identityHudCss } from "@/src/palette/identity";
import { hoverKeyOf } from "@/src/data/hoverSubject";
import { compositionGroups } from "@/src/data/composition";
import { subjectPairing } from "@/components/useSubjectPairing";
import CardHead, { RailFold, RailPane } from "@/components/CardHead";
import { useTickHasFilter } from "@/components/useTickHasFilter";
import InspectorCard from "@/components/InspectorCard";
import ContextCardView from "@/components/ContextCard";
import RailThread from "@/components/RailThread";
import { RailShade } from "@/components/RailShade";
import RailDock from "@/components/RailDock";
import RailPager from "@/components/RailPager";
import HeightEase from "@/components/HeightEase";
import { useBreakpoint } from "@/components/useBreakpoint";
import { useTouch } from "@/components/useTouch";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { detailsCards, isSubjectSlot, ladderSlotIds, laneFootOf, noteCardAbsent, type RailCard } from "@/components/railCards";
import { CHILD_OF, childStep, rootOf, rootStep, type SiblingStep, blockStep, contextStep, dataBlockStep } from "@/components/railSiblings";
import { displayOrder, isCollapsed, boxedSlotOf, overridesOnNoteFold, overridesOnNoteStandDown, overridesOnSelection, overridesOnViewEntry, railSelectionKey, subjectRunEnd, type LaneCollapseState } from "@/components/railCollapse";
import { useSiblingState } from "@/components/useSiblingState";
import { openRailCard } from "@/components/railOpen";
import { useLadderFocus } from "@/components/useLadderFocus";
import { useTrayActives } from "@/components/useTrayActives";
import { blockClearActions, countryClearActions, cohortToggleActions, compositionToggleActions, metaSnapClearActions, snapshotClearActions, dataBlockClearActions } from "@/src/engine/domain/pickActions";
import { CountryTitle, CountryAside, CountryCard, ProviderTitle, ProviderCard, ProviderAside, CompositionTitle, CompositionCard, CompositionAside } from "@/components/inspector/cards";
import MetaSnapPaneView from "@/components/inspector/MetaSnapPane";
import BlockPaneView from "@/components/inspector/BlockPane";
import DataBlockPaneView from "@/components/inspector/DataBlockPane";
import TrendRangePaneView from "@/components/inspector/TrendRangePane";
import TrendSubmittersPaneView from "@/components/inspector/TrendSubmittersPane";
import TrendInstantPaneView from "@/components/inspector/TrendInstantPane";
import NotesCardView from "@/components/notes/NotesCard";
import { useAiNote } from "@/components/notes/useAiNote";
import type { TabSignal } from "@/components/RailDock";
import type { PickDescriptor } from "@/src/data/types";
import type { Mode } from "@/src/store/store";
import type { CohortSel, CompositionSel } from "@/src/engine/domain/focusLadder";
import { useFeedRead } from "@/components/useFeedRead";

// Luminance stepping (card-redesign 2026-08-08): unboxed ancestor entries dim with their distance
// from the materialized box — the nearest parent is almost lit, the coarsest faintest — so the
// path reads as a dimmer→bright run ending at the box. (The old RUNG_STEP width step-back is
// retired: all slots share ONE fixed width, and depth moved to the thread's connector reach.)
// 0.12 (was 0.14): two rungs from the box an entry's caps label measured 4.37:1 on paper at 0.72;
// at 0.76 it clears 4.5.
const ENTRY_DIM_STEP = 0.12;
const ENTRY_DIM_FLOOR = 0.55;

// One pane in the right-rail **card stack**. Each pane is its own panel with its own
// "new subject" edge pulse (keyed on its subject) and its own close — rendering every card
// through this component is what makes the stack generic: `useEdgePulse` runs per pane, so
// any number of cards each pulse + close independently.
function CardPaneView({
  pick,
  eyebrow,
  onClose,
  collapsed,
  onToggle,
}: {
  pick: PickDescriptor;
  eyebrow: string;
  onClose: () => void;
  // CONTROLLED collapse from the ladder lane (ancestors rest collapsed); omitted → InspectorCard
  // falls back to its own local +/−.
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const inspect = useStore((s) => s.inspect);
  const hoverNodeId = useStore((s) => s.hoverNodeId);
  const hoverSnapOrd = useStore((s) => s.hoverSnapOrd);
  const setHoverNodeId = useStore((s) => s.setHoverNodeId);
  const setHoverSnapOrd = useStore((s) => s.setHoverSnapOrd);
  const filter = useStore((s) => s.filter);

  // The pairing lives on the OUTER pane (the rounded card), not an inner wrapper — so the synced
  // hover glow lights the card's rounded edge, and hovering anywhere on the card glows its 3D object.
  // `subjectKey` is the SAME identity that keys the body's title roll-in (node id row / ordinal
  // Odometer), so the title roll and the edge pulse fire together as one "new subject" moment —
  // and it is stable across same-subject data refreshes (no pulse on a re-render, only a new pick).
  let pair;
  let subjectKey: string | number | null;
  if (pick.kind === "snapshot") {
    // Snapshot pairing hue follows the active filter's identity: the selected metagraph's (or
    // the DAG's own) brand hue, or the network cyan for "all" — `filterAccent` already draws
    // that exact line (metagraphById resolves "dag" through the identity map too).
    pair = subjectPairing<number>(hoverSnapOrd, pick.data.ordinal, setHoverSnapOrd, filterAccent(filter));
    subjectKey = pick.data.ordinal;
  } else {
    // geoLive → the selected node, read from the store like GeoLiveCard does.
    const node =
      inspect && (inspect.kind === "l0" || inspect.kind === "l1" || inspect.kind === "metanode")
        ? inspect
        : null;
    const nodeHue = identityHudCss(node?.kind === "metanode" && node.meta ? node.meta.id : "dag");
    subjectKey = hoverKeyOf(node);
    pair = subjectPairing<string>(hoverNodeId, subjectKey as string | null, setHoverNodeId, nodeHue);
  }
  const pulseKey = useEdgePulse(subjectKey);

  return (
    // No steady/selected edge state — the edge is purely transient (pulse + hover pairing);
    // a Detail pane exists only while its pick is live, so a permanent edge would just read
    // as a spine, which the design removed. `entry` = the card-redesign's collapsed tier: an
    // ancestor rung sheds its glass box entirely and rests as a one-line thread entry.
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
      {/* Every card's × is CardHead's shared ghost-Button close — one baseline close (the node
          card's old hand-rolled × was removed). */}
      <InspectorCard p={pick} eyebrow={eyebrow} onClose={onClose} collapsed={collapsed} onToggle={onToggle} />
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

// The COUNTRY and PROVIDER (internal id: cohort) panes — the geo focus ladder's two coarse rungs.
// Neither `store.country` (a bare cc code) nor `store.cohort` (a `CohortSel`) is a PickDescriptor,
// so they don't fit CardPane's `pick`-dispatch above; rendering them directly from the store
// channel here (same head/body split, same RIGHT_CARD frame, same close-through-the-executor
// rule) is the smaller change than widening PickDescriptor + InspectorCard's switch for two
// kinds that only this rail ever shows. See the task report for this call.
function CountryPaneView({ cc, onClose, collapsed, onToggle }: { cc: string; onClose: () => void; collapsed: boolean; onToggle: () => void }) {
  const hoverCountry = useStore((s) => s.hoverCountry);
  const setHoverCountry = useStore((s) => s.setHoverCountry);
  const filter = useStore((s) => s.filter);
  // Same channel GeoExplore's own country rows pair on, so hovering this card previews the
  // border on the globe and vice versa. The HUE follows the active filter (user, 2026-08-02):
  // every right-rail card's edge signal now speaks the rail's scope colour — the hardcoded
  // structural cyan here (a PLACE, not an identity) read as a broken card next to its
  // metagraph-hued siblings once a network was committed. `filterAccent` still gives cyan on "all".
  const pair = subjectPairing<string>(hoverCountry, cc, setHoverCountry, filterAccent(filter));
  const pulseKey = useEdgePulse(cc);
  return (
    <RailPane entry={collapsed} className={pair.className} style={pair.style} onMouseEnter={pair.onMouseEnter} onMouseMove={pair.onMouseMove} onMouseLeave={pair.onMouseLeave} onFocus={pair.onFocus} onBlur={pair.onBlur}>
      <CardHead
        eyebrow="Country"
        title={<CountryTitle cc={cc} />}
        aside={<CountryAside cc={cc} />}
        titleKey={cc}
        onClose={onClose}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && <CountryCard cc={cc} />}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

function ProviderPaneView({ sel, onClose, collapsed, onToggle }: { sel: CohortSel; onClose: () => void; collapsed: boolean; onToggle: () => void }) {
  useFeedRead(["clusters", "api-geo"], "ProviderPane");
  const selNodes = useStore((s) => s.selNodes);
  const setHoverCohort = useStore((s) => s.setHoverCohort);
  const hoverGroup = useStore((s) => s.hoverGroup);
  const setHoverGroup = useStore((s) => s.setHoverGroup);
  const filter = useStore((s) => s.filter);
  const subjectKey = `${sel.cc}|${sel.city}|${sel.isp}`;
  const pulseKey = useEdgePulse(subjectKey);
  // TWO channels, one gesture: `hoverCohort` carries the member ids (the whole 3D honeycomb
  // stack glows together) and `hoverGroup` carries the group's scalar KEY, which is what
  // `subjectPairing` can compare — so this card pairs BIDIRECTIONALLY with its explorer row
  // exactly like the country/node/network cards do (user, 2026-08-02: the group cards were the
  // odd ones out, lighting nothing in the rail opposite).
  const pair = subjectPairing<string>(hoverGroup, subjectKey, setHoverGroup, filterAccent(filter));
  const ids = useMemo(
    () =>
      selNodes
        .filter((r) => {
          const geo = "geo" in r.pick ? r.pick.geo : undefined;
          return r.cc === sel.cc && (r.city || null) === sel.city && (geo?.isp || null) === sel.isp;
        })
        .map((r) => hoverKeyOf(r.pick))
        .filter((k): k is string => !!k),
    [selNodes, sel.cc, sel.city, sel.isp],
  );
  return (
    <RailPane
      entry={collapsed}
      className={pair.className}
      style={pair.style}
      onMouseEnter={() => {
        pair.onMouseEnter();
        setHoverCohort(ids);
      }}
      onMouseLeave={() => {
        pair.onMouseLeave();
        setHoverCohort(null);
      }}
      onFocus={() => {
        pair.onFocus();
        setHoverCohort(ids);
      }}
      onBlur={() => {
        pair.onBlur();
        setHoverCohort(null);
      }}
    >
      <CardHead
        eyebrow="Provider"
        title={<ProviderTitle sel={sel} />}
        aside={<ProviderAside sel={sel} />}
        titleKey={subjectKey}
        onClose={onClose}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && <ProviderCard sel={sel} />}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

// Hyper's twin of ProviderPane: the committed COMPOSITION group (make-up × network). Same
// reasoning for living here rather than in InspectorCard's `pick` switch (a `CompositionSel` is
// not a PickDescriptor), and the same two-channel hover coupling — `hoverCohort` carries the
// member ids for the 3D glow, `hoverGroup` the scalar key the row pairing compares.
function CompositionPaneView({ sel, onClose, collapsed, onToggle }: { sel: CompositionSel; onClose: () => void; collapsed: boolean; onToggle: () => void }) {
  useFeedRead(["clusters", "api-geo"], "CompositionPane");
  const selNodes = useStore((s) => s.selNodes);
  const setHoverCohort = useStore((s) => s.setHoverCohort);
  const hoverGroup = useStore((s) => s.hoverGroup);
  const setHoverGroup = useStore((s) => s.setHoverGroup);
  const subjectKey = `${sel.netId}|${sel.key}`;
  const pulseKey = useEdgePulse(subjectKey);
  // The pairing hue is the group's NETWORK identity — the same expression its explorer row and
  // this card's own IdentityDot use (the DAG reads structural cyan). Not `filterAccent`: the two
  // ends of one pairing must light in the same hue, and the row is the fixed end.
  const pair = subjectPairing<string>(
    hoverGroup,
    subjectKey,
    setHoverGroup,
    identityHudCss(sel.netId),
  );
  // The SAME grouping the explorer rows and the Engine's glow resolution use — one helper, so
  // the card, the row and the 3D highlight always speak about the same machines.
  const ids = useMemo(
    () =>
      (compositionGroups(selNodes).find((g) => g.key === sel.key)?.rows ?? [])
        .map((r) => hoverKeyOf(r.pick))
        .filter((k): k is string => !!k),
    [selNodes, sel.key],
  );
  return (
    <RailPane
      entry={collapsed}
      className={pair.className}
      style={pair.style}
      onMouseEnter={() => {
        pair.onMouseEnter();
        setHoverCohort(ids);
      }}
      onMouseLeave={() => {
        pair.onMouseLeave();
        setHoverCohort(null);
      }}
      onFocus={() => {
        pair.onFocus();
        setHoverCohort(ids);
      }}
      onBlur={() => {
        pair.onBlur();
        setHoverCohort(null);
      }}
    >
      <CardHead
        eyebrow="Composition"
        title={<CompositionTitle sel={sel} />}
        aside={<CompositionAside sel={sel} />}
        titleKey={subjectKey}
        onClose={onClose}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && <CompositionCard sel={sel} />}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

// THE SUPPLY VIEW'S CARDS, STANDING IN (2026-12-02): the view's top card and the plant's two rungs
// have no body yet — the card frame with its eyebrow and the subject's id as the title, until the
// cards' own panes land. No × here: the plant is released through the scene (a re-click steps back).
function PlantPlaceholderPaneView({ eyebrow, name, collapsed, onToggle }: { eyebrow: string; name: string; collapsed: boolean; onToggle: () => void }) {
  const pulseKey = useEdgePulse(name);
  return (
    <RailPane entry={collapsed}>
      <CardHead eyebrow={eyebrow} title={name} titleKey={name} collapsed={collapsed} onToggle={onToggle} />
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

// ── EVERY CARD IS MEMOISED (2026-11-29) ─────────────────────────────────────────────────────────
// The lane re-renders on every open, fold and step: it reads the selection, the overrides and the
// manifest. Without a memo each of those re-rendered EVERY card in it — the dossier's tables, the
// snapshot breakdowns, the notes — so a tap on one card paid for all of them (measured ~80ms at 4×
// CPU before the animation could start). Memoised, a card re-renders when its own props change (its
// fold state, its subject) or when a store slice it reads itself does — its hover pairing included,
// which is the card's own subscription and never passes through here. Its handlers come from
// `useStableHandlers` below, so a fresh closure per lane render does not defeat the memo.
const CardPane = memo(CardPaneView);
const CountryPane = memo(CountryPaneView);
const ProviderPane = memo(ProviderPaneView);
const CompositionPane = memo(CompositionPaneView);
const ContextCard = memo(ContextCardView);
const MetaSnapPane = memo(MetaSnapPaneView);
const BlockPane = memo(BlockPaneView);
const DataBlockPane = memo(DataBlockPaneView);
const TrendRangePane = memo(TrendRangePaneView);
const TrendSubmittersPane = memo(TrendSubmittersPaneView);
const TrendInstantPane = memo(TrendInstantPaneView);
const NotesCard = memo(NotesCardView);
const PlantPlaceholderPane = memo(PlantPlaceholderPaneView);
// The node card's pick is a constant: an inline literal is a new object per render, which a memo
// reads as a new subject.
const NODE_PICK: PickDescriptor = { kind: "geoLive" };

/** One STABLE function per key for the lane's card handlers: the identity never changes, and a call
 *  runs the closure from the latest committed render, so a handler still reads the selection it was
 *  rendered with. An absent handler stays absent (the Range card hides its × on the window). The
 *  latest closures are published after commit, so a render React throws away never replaces them. */
function useStableHandlers() {
  const latest = useRef<Record<string, () => void>>({});
  const [cache] = useState(() => new Map<string, () => void>());
  const pending: Record<string, () => void> = {};
  useLayoutEffect(() => {
    latest.current = pending;
  });
  return <F extends (() => void) | undefined>(key: string, fn: F): F => {
    if (!fn) return fn;
    pending[key] = fn;
    let stable = cache.get(key);
    if (!stable) {
      stable = () => latest.current[key]?.();
      cache.set(key, stable);
    }
    return stable as F;
  };
}

// A GHOST card — the hint state of a Detail slot (user design, 2026-07-10; replaces the single
// floating pick-invite). Every card the current view CAN produce is always visible: populated
// with its subject, or as this quiet placeholder saying what to interact with. AS SUBTLE AS
// POSSIBLE (user refinement): ONE line — kind mark · slot name · instruction — dashed hairline,
// slim vertical pad, no halo/animation, so the possibility space reads at a glance without the
// rail losing its calm. Availability + copy come from the rail manifest (railCards.ts), the
// same single source of truth the dock trays read.
const GHOST_EYEBROW: Record<string, string> = {
  context: "Metagraph", country: "Country", cohort: "Provider", composition: "Composition", node: "Node", snap: "Global snapshot",
  metaSnap: "Metagraph snapshot", block: "Transaction block", dataBlock: "Data block", range: "Range", submitters: "Data submitters", instant: "Moment",
  supply: "Supply", bracket: "Bracket", part: "Part",
};
/** An EMPTY RUNG, drawn as a card like every other (user, 2026-10-04 — option A of
 *  `docs/superpowers/design/2026-10-04-ghost-cards`, with "like any other card it can be expanded
 *  and then you show the hint instead of the actual contents … the structure is always present,
 *  but the visual (ghost vs normal) and content (hint vs real content) differ").
 *
 *  FOLDED it is the rung's name alone — one quiet line, no hint, so the rail reads as the list of
 *  what this view can show. OPEN it is a box whose body is the HINT: the gesture that fills it.
 *  The ghost look is the frame: a dashed hairline, no glass and no lift, so an open ghost can never
 *  read as the committed box.
 *
 *  It opens ON ITS OWN — not through the single-open accordion — because it holds no subject:
 *  opening a hint must not dissolve the committed card, its callout or its camera framing. Its
 *  open state is the same per-selection `railCollapse` override (false = open), so a new selection
 *  folds every ghost back. `.rail-entry` keeps it in the thread's query and `data-ghost` keeps its
 *  dot hollow, open or folded. */
function GhostCard({ card, open = false, onToggle, step }: { card: RailCard; open?: boolean; onToggle?: () => void; step?: SiblingStep }) {
  const Icon = card.icon;
  const label = GHOST_EYEBROW[card.id] ?? card.id;
  return (
    <aside
      data-ghost=""
      data-open={open && !step ? "" : undefined}
      aria-label={`${label}: nothing selected yet`}
      // ONE BOX IN BOTH STATES (user, 2026-10-04: "the ghost card flashes — header hides/shows and
      // text jumps"): the same padding and the same 1px dashed border, transparent while folded, so
      // opening changes the frame's COLOUR and the hint below — never where the name sits.
      className={cn(
        "rail-entry relative block w-auto pointer-events-auto min-h-0 flex-none text-foreground-dim",
        // A LIGHT GLASS, not bare scene (user, 2026-10-04: "the ghost card should have some fill, not
        // fully transparent — to read text"), and since 2026-10-30 its OWN fill and a dashed edge
        // that shows folded too (user: "the background and outline for ghost cards in light and
        // dark mode is too faint"): `--ghost-fill` / `--ghost-edge`, a step below the committed
        // entry's `--panel-solid` + hairline ring, so empty still reads lighter than held.
        "px-[18px] py-2 rounded-[var(--radius)] border border-dashed bg-[var(--ghost-fill)] backdrop-blur-[8px] transition-colors duration-150 motion-reduce:transition-none",
        open && !step ? "border-border pb-3" : "border-[var(--ghost-edge)]",
        step && "hover:border-border hover:text-foreground",
      )}
    >
      {/* THE WHOLE CARD IS THE CONTROL, the entry's own stretched-button device: one invisible button
          over the card, the head (and hint) drawn beneath it.
          THE NEXT RUNG IS A STEP, NOT A HINT (user, 2026-10-07 — "without the buttons … it can just
          open the actual 1st card when a ghost is clicked, like the down button did"): directly
          below the deepest committed card, the click commits that rung's FIRST child (`childStep`,
          the retired ∨'s own target, through the one executor — rule 2), and the ghost becomes the
          real card. Only a rung with NO committed parent is a true ghost: nothing to choose from
          yet, so it just opens to its hint ("the hint should be clickable as well to close it
          again", 2026-10-04). */}
      {step ? (
        <button
          type="button"
          onClick={() => applyClickActions(step.actions)}
          className="absolute inset-0 z-[1] appearance-none bg-transparent border-0 p-0 m-0 cursor-pointer rounded-[inherit] focus-visible:outline-1 focus-visible:outline-ring/60"
        >
          <span className="sr-only">{`Open ${label}: ${step.label}`}</span>
        </button>
      ) : onToggle && (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="absolute inset-0 z-[1] appearance-none bg-transparent border-0 p-0 m-0 cursor-pointer rounded-[inherit] focus-visible:outline-1 focus-visible:outline-ring/60"
        >
          <span className="sr-only">{open ? `Collapse ${label}` : `Expand ${label}`}</span>
        </button>
      )}
      <span className="flex items-center gap-2.5">
        <Icon aria-hidden className="size-3.5 flex-none text-[var(--filter-accent,var(--primary))] opacity-45" />
        <span className="text-label tracking-caps uppercase">{label}</span>
      </span>
      {/* FULL INK, NO OPACITY (design review 2026-10-02): the hint is the only text that says how to
          reach this rung, so it takes `--foreground-dim`, one step under a card's own copy, upright —
          it is the card's body now, not an aside. ONLY THE HINT ARRIVES (user, 2026-10-04, two rounds:
          it stood at full size before the frame grew, then a whole-card fade blinked the header):
          the lane's HeightEase grows the frame, and the hint alone fades in on the same tempo. */}
      {open && !step && <p className="ghost-hint-in m-0 mt-1.5 pl-6 text-body text-foreground-dim">{card.hint}</p>}
    </aside>
  );
}

// NO rail-top toolbar (user 2026-08-09, removing the last of it): the cards ARE the controls. Every
// head is a disclosure toggle, so a collapse-all button is a second way to say what a click already
// says, and its × was the coarsest card's own × — clearing the ladder from the top rung cascades
// down anyway. A toolbar in the rail's margin is chrome the grammar doesn't need; the pile speaks
// for itself. Don't grow it back.

// Right column — the **facts** rail: a DESCENT-SPINE LADDER of selected-subject cards (variant-A
// redesign, 2026-07-19). The focus-ladder rungs (network → country → provider → node in geo;
// network → snapshot → metagraph snapshot → node in ledger; network → composition → node in
// hyper) render in a `.rail-ladder` lane
// (`store.selStack`, most-recent first → on top), so you can hold several selections at once
// (a node AND a snapshot AND, later, more) and the one you picked last sits on top. Each card
// type is one entry in the registry below — add a future card by adding a slot (a store field +
// `setSel`) and an entry here; the stacking, ordering, flashing and empty-hint are all generic.
// An **instrument-channel thread** (`RailThread`) runs the rail's outer edge as the identity cue.
export default function Inspector() {
  const bp = useBreakpoint();
  const inspect = useStore((s) => s.inspect);
  const snap = useStore((s) => s.snap);
  const metaSnap = useStore((s) => s.metaSnap);
  const ledgerRegister = useStore((s) => s.ledgerRegister);
  const block = useStore((s) => s.block);
  const dataBlock = useStore((s) => s.dataBlock);
  const plantBracket = useStore((s) => s.plantBracket);
  const plantPart = useStore((s) => s.plantPart);
  const tickNet = useStore((s) => s.tickNet);
  const country = useStore((s) => s.country);
  const cohort = useStore((s) => s.cohort);
  const composition = useStore((s) => s.composition);
  const filter = useStore((s) => s.filter);
  const railNet = useStore((s) => s.railNet);
  const mode = useStore((s) => s.mode) as Mode;
  // The rail's node hints count the located fleet — only where the view publishes one (the policy's
  // own `nodeList` flag, the same one that gates `selNodes`).
  useFeedRead(["clusters", "api-geo"], "Details rail", VIEW_POLICIES[mode].nodeList);

  const phoneDock = useStore((s) => s.phoneDock);
  const setPhoneDock = useStore((s) => s.setPhoneDock);
  const phoneSheetPx = useStore((s) => s.phoneSheetPx);
  const setSceneCover = useStore((s) => s.setSceneCover);
  // The other docks' published heights — the seed an exchange starts this sheet from.
  const coverExplore = useStore((s) => s.sceneCoverBExplore);
  const coverVitals = useStore((s) => s.sceneCoverBVitals);
  const setPhoneSheetPx = useStore((s) => s.setPhoneSheetPx);

  const accent = { ["--filter-accent"]: filterAccent(filter) } as CSSProperties;

  // ── ONE source of truth for the hosted card set (railCards.ts) ──────────────────────────────
  // The manifest derives, from the store, the ordered list of cards this rail hosts + each card's
  // presence and EdgePulse subject. BOTH the rendered Detail panes AND the dock tray read it, so
  // the tray can never drift from what actually renders (the old bug: the tray drew the Context
  // icon even at the "all" filter, where ContextCard renders nothing). The Context card itself
  // stays ALWAYS-mounted below (via <ContextCard/>, which self-nulls on "all") so its EdgePulse
  // survives the dossier ⇄ nothing swap; the manifest only decides its tray-icon presence.
  const selNodes = useStore((s) => s.selNodes);
  const coarse = useTouch();
  const trendCursorMs = useStore((s) => s.trendCursorMs);
  const trendRange = useStore((s) => s.trendRange);
  const trendFocus = useStore((s) => s.trendFocus);
  const trendFront = useStore((s) => s.trendFront);
  const trendWindow = useStore((s) => s.trendWindow);
  const tickHasFilter = useTickHasFilter();
  // The AI note on screen (the card shares this fetch): its card — the top slot of the lane —
  // stands down only when the view's subject has no note at all; a `none` or a failed read keeps it,
  // saying "No note right now" (user, 2026-11-19, retiring R67), and while its first answer is read
  // it stands, reading (`noteCardAbsent`).
  const aiNote = useAiNote();
  const noteAbsent = noteCardAbsent(aiNote.req != null);
  const manifest = detailsCards({
    mode, filter, railNet, tickNet, tickHasFilter, inspect, snap, country, cohort, composition, metaSnap, ledgerRegister, block, dataBlock, plantBracket, plantPart, coarse, trendCursorMs, trendRange, trendFocus, trendFront, trendWindow,
    noteAbsent,
    selNodesCount: selNodes.length,
    filterLabel: displayNetwork(railNet ?? filter)?.ticker ?? null, // one lookup — catalog + the unlisted pseudo-network
  });

  // ── The descent-spine ladder collapse model (variant-A, 2026-07-19) ──────────────────────────
  // The facts rail's focus-ladder rungs render in a lane, coarsest→finest, indented one step per
  // level. Only the FOCUSED rung (the finest committed one) rests expanded; its committed
  // ANCESTORS auto-collapse to eyebrow+title — that's what makes the containment read at a glance.
  // A per-slot store override (`railCollapse`, written by the card's own +/− or the rail-top
  // minimize/expand controls) beats the auto default; a non-ladder card (snapshot) defaults open.
  const railCollapse = useStore((s) => s.railCollapse);
  const setRailCollapse = useStore((s) => s.setRailCollapse);
  const setRailCollapseMany = useStore((s) => s.setRailCollapseMany);
  const ladderIds = ladderSlotIds(mode);
  const presentOf = (id: string) => manifest.find((c) => c.id === id)?.present ?? false;
  // The focus rung comes from the shared derivation the EXPLORE rail reads too (`focusSlotId`),
  // so the row emphasis over there and the collapse/halo over here can't disagree.
  // …with the AI notes slot's presence, so at rest the notes card is the focus (R57).
  const focusId = useLadderFocus(noteAbsent);
  // NO BOX OPEN IS NOT A REST ANY MORE (user, 2026-10-18: "snapshot is collapsed but it is no
  // longer supported (no − icon etc)"). With nothing committed the live Global snapshot card —
  // a slot with no rung, so never the focus — sat folded above three ghosts on every tier, and
  // since the box lost its minimize (2026-09-11) a folded card with no box beside it is a state
  // nothing else can produce. With no focus rung the FIRST present ladder card opens by default.
  // The decision itself is pure (`railCollapse.ts`, tested by outcome): the default card, the auto
  // fold, the box.
  const collapseState: LaneCollapseState = { lane: ladderIds, present: presentOf, focusId, overrides: railCollapse };
  // …and the focus the lane has WITHOUT its note: the card folding the note opens (user, 2026-11-09 —
  // `overridesOnNoteFold`), the subject the callout names while the note is the box.
  const underNote = useLadderFocus(true);
  const effCollapsed = (id: string) => isCollapsed(collapseState, id);
  // Publish which slot is the BOX (store.boxedCard) — the same `present && !effCollapsed` that
  // renders it, so channel and render can't disagree (the data-tier lesson). The subject
  // callout reads it to mirror the box exactly as the camera does: re-boxing an ancestor card
  // (clicking a committed node's hub) steps the scene label up with it (user, 2026-08-15).
  const boxedId = boxedSlotOf(collapseState);
  const setBoxedCard = useStore((s) => s.setBoxedCard);
  useEffect(() => {
    setBoxedCard(boxedId);
    return () => setBoxedCard(null);
  }, [boxedId, setBoxedCard]);
  // ONE BOX AT A TIME (card-redesign 2026-08-08): the rail's grammar is "the box = you are here",
  // so manually expanding an entry re-materializes IT as the box and dissolves whichever box was
  // open — single-open accordion semantics across the present ladder rungs, written as overrides
  // in one store update. Collapsing the open box just closes it (no box open is a legal rest).
  const presentLadderIds = ladderIds.filter(presentOf);
  // THE NEXT RUNG (user, 2026-10-07 — the ∧∨ pair retired for it on 2026-10-04): the ghost directly
  // below the deepest committed card is a STEP — clicking it commits that card's first child
  // (`childStep`, the explorer's own first row), so stepping down happens where the level is drawn.
  // The rail's state is read by the pager's own builder, so the step and the pager cannot disagree.
  // …the deepest rung of the UNBROKEN run from the top, not the deepest present card: a node
  // standing in Snapshots has no card above it in the ladder (its ladder gives a node no
  // ancestry), and read as "the deepest" it left the Global snapshot card with no step down to
  // the tick's networks (user, 2026-10-18: "we can't navigate the rung down from the snapshot card
  // to the metagraph card, lower in the rung there is the node card").
  // …starting at the FIRST present card, not the top slot (user, 2026-10-18, the same evening:
  // "with a range the Moment card does not open the first entry" — History's Metagraph card is a
  // reading that can be absent, and a run that had to begin at slot 0 left the Range card below a
  // gap with no step). The run begins at the first present card and ends at the first gap after it.
  // …and the run is a run of SUBJECT cards: the AI notes card tops the lane (R57) but is no
  // subject, so it neither starts the run nor leaves a gap that ends it (`subjectRunEnd`).
  const deepestId = subjectRunEnd(ladderIds, presentOf, (id) => manifest.find((c) => c.id === id)?.hint != null);
  const deepestKind = deepestId ? (manifest.find((c) => c.id === deepestId)?.kind ?? null) : null;
  const siblingState = useSiblingState(deepestKind);
  const nextStep = useMemo(() => {
    if (!deepestId || !deepestKind) return null;
    // The CHILD'S slot is the first lane slot below of the kind the table names — the next one, but
    // for the slots a step passes over (`railLadderBoundary`'s list: the Blocks register's block
    // sits between a metagraph snapshot and its signers). The step's ghost leads the ghosts
    // (`displayOrder`), so it still draws directly under the card it steps down from.
    const to = CHILD_OF[mode]?.[deepestKind]?.to;
    const below = to ? ladderIds.slice(ladderIds.indexOf(deepestId) + 1).find((id) => manifest.find((c) => c.id === id)?.kind === to) : undefined;
    if (!below || presentOf(below)) return null;
    const step = childStep(deepestKind, siblingState);
    return step ? { id: below, step } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `manifest`/`ladderIds` derive from the same store slices
  }, [deepestId, deepestKind, siblingState, mode]);
  // THE VIEW'S OWN FIRST STEP (user, 2026-10-31: "open the 1st of that set"): its ghost has no parent
  // to step from, so it would only open its hint.
  const rootId = rootOf(mode)?.to ?? null;
  const rootGhost = rootId && !presentOf(rootId) ? rootStep(siblingState) : null;
  // THE BLOCK GHOST'S OWN STEP (user, 2026-11-07: "when clicked nothing happens"): the shown tick's
  // first block (`blockStep`) — its own, not `CHILD_OF`'s, since a block is the tick's sibling subject.
  const blockGhost = !presentOf("block") && manifest.find((c) => c.id === "block")?.hint != null ? blockStep(siblingState) : null;
  // …and the DATA BLOCK ghost's (2026-11-07): the pinned metagraph snapshot's first data block.
  const dataBlockGhost = !presentOf("dataBlock") && manifest.find((c) => c.id === "dataBlock")?.hint != null ? dataBlockStep(siblingState) : null;
  // …and, in the views whose Metagraph card stands at the lane's FOOT (Snapshots, 2026-11-20: the
  // network is a reading about the snapshots above it, no rung between them), that card's own step —
  // the network of the subject on screen (`contextStep`). Elsewhere the Metagraph card heads the lane
  // and is a CHILD_OF parent, or the view's root step.
  const contextAtFoot = laneFootOf(mode) === "context";
  const contextGhost = contextAtFoot && !presentOf("context") && manifest.find((c) => c.id === "context")?.hint != null ? contextStep(siblingState) : null;
  const ghostStep = (id: string) =>
    id === nextStep?.id ? nextStep.step : id === rootId ? (rootGhost ?? undefined) : id === "block" ? (blockGhost ?? undefined) : id === "dataBlock" ? (dataBlockGhost ?? undefined) : id === "context" ? (contextGhost ?? undefined) : undefined;
  const stepIds = [nextStep?.id, blockGhost ? "block" : null, dataBlockGhost ? "dataBlock" : null, contextGhost ? "context" : null].filter((x): x is string => !!x);
  // An entry's stretched toggle OPENS `id` (single-open folds the rest). The box's − FOLDS it, and
  // that may leave no box open: every card wears the − (`RailFold`, user 2026-11-29), and folding is
  // the reader's own choice, an override like any other that the next selection moment clears.
  const toggleCollapse = (id: string) =>
    effCollapsed(id)
      // The one open-a-card routine (railOpen.ts). A non-ladder card (the snapshot slots) folds nothing.
      ? openRailCard(id, ladderIds.includes(id) ? presentLadderIds : [])
      // FOLDING THE NOTE OPENS ITS SUBJECT (user, 2026-11-09): the card under it, never a lane of folds.
      : !isSubjectSlot(id) && ladderIds.includes(id)
        ? setRailCollapseMany(overridesOnNoteFold({ ...collapseState, overrides: useStore.getState().railCollapse }, id, underNote))
        : setRailCollapse(id, true);
  const stable = useStableHandlers();
  const cx = (id: string) => ({ collapsed: effCollapsed(id), onToggle: stable(`toggle:${id}`, () => toggleCollapse(id)) });
  // A GHOST's disclosure (GhostCard's header has the why): its own override, outside the
  // single-open accordion — folded by default, `false` = open, cleared back to folded.
  const ghostCx = (id: string) => {
    const open = railCollapse[id] === false;
    return { open, onToggle: () => setRailCollapse(id, open ? null : false) };
  };

  // The overrides are scoped to ONE selection moment (user, 2026-08-02: "only in geo it minimises
  // the parent card, not in the other views"). They were permanent: expanding the Metagraph card
  // once wrote `railCollapse.context = false`, which then beat the auto rule FOREVER and in EVERY
  // view — so the rail looked like it auto-collapsed in the view where the user hadn't touched a
  // +/− and not in the ones where they had. A new selection is a new moment, so every override is
  // dropped whenever the committed ladder changes (subject identity, not just depth) and the auto
  // "only the focus rung is open" default governs again. Within one selection the +/− still holds.
  const following = useStore((s) => s.following);
  // One pure key (`railCollapse.railSelectionKey` carries every member's reason).
  const selectionKey = railSelectionKey({ mode, filter, railNet, country, cohort, composition, inspect, trendCursorMs, trendRange, trendFocus, tickNet, following, snap, metaSnap, block, dataBlock, ledgerRegister });
  // Arms HeightEase's growIn for slots that JOIN the lane after boot (false on the first
  // render pass, true on every later one — a mounting slot's wrapper then eases from 0
  // instead of shoving the pile in one frame). DESKTOP ONLY, as ExploreRail's (its note has
  // the measurement): a sheet remounts its whole lane on every open, and every rung growing
  // from 0 inside a sheet growing to fit them is the staggered double motion the user saw.
  const laneBooted = useRef(false);
  useEffect(() => {
    laneBooted.current = true;
  }, []);
  const lastSelection = useRef(selectionKey);
  const lastMode = useRef(mode);
  // A REGISTER is entered like a view (user, 2026-11-09: "each sub-view should do the same"): on its note.
  const lastRegister = useRef(ledgerRegister);
  const modeEnteredAt = useRef(0);
  const lastCommits = useRef(0);
  useEffect(() => {
    if (lastSelection.current === selectionKey) return;
    lastSelection.current = selectionKey;
    // A register switch is a change of what the view shows, in the views that offer one (`registerOf`).
    const modeChanged = lastMode.current !== mode || registerOf(mode, lastRegister.current) !== registerOf(mode, ledgerRegister);
    lastMode.current = mode;
    lastRegister.current = ledgerRegister;
    // The reader's commits, counted ahead of the entry's return: the window below is for what ARRIVAL
    // commits, and a reader's commit inside it has to drop the pins, or the note the view was entered
    // on stands open beside the new card.
    const commits = useStore.getState().readerCommits;
    const reader = !modeChanged && lastCommits.current !== commits;
    lastCommits.current = commits;
    // Read the live overrides rather than closing over them: `railCollapse` changes on every
    // +/− too, and this effect must fire on a SELECTION change only.
    const live: LaneCollapseState = { ...collapseState, overrides: useStore.getState().railCollapse };
    const staleNulls = overridesOnSelection(live);
    // EXPANDED STATE SURVIVES A VIEW SWITCH (user, 2026-09-04 — reversing 2026-08-08's
    // scene-first entry, which collapsed the whole ladder on arrival: with every rung's height
    // now EASING, the collapse-and-reopen cycle was the "node card size jumps between views"
    // itself). A switch is ARRIVAL machinery, not a new selection moment — so through the mode
    // change and its grace window the overrides are left exactly as they stand: the boundary's
    // ancestry re-derive (`viewEntryActions`) and the ledger's live-follow entry are selection
    // changes, but dropping the +/− state for them would re-collapse what the user had open.
    // Only a selection change AFTER the window is a user gesture, and that still resets to the
    // auto only-the-focus-rung-is-open default exactly as before.
    // ⚠️ The freeze is EXPLICIT, not an absence of writes (found live, first cut): the
    // boundary's re-derive lands its commits one after another, and with no overrides the
    // auto default follows the FOCUS — which tracks the last arrival commit, so the box
    // drifted onto the provider mid-choreography while the node card the user had open fell
    // back to an entry. Snapshotting the departure state into explicit overrides at the mode
    // flip pins what is open and closed; the arrival can then shuffle focus freely under an
    // unchanged pile, and the first post-window selection drops the snapshot like any other
    // override set.
    const ENTRY_GRACE_MS = 4200; // ≥ the ~3.9s 3D↔3D choreography
    if (modeChanged) {
      modeEnteredAt.current = Date.now();
      // Open = "is a PRESENT box right now" — a not-yet-present slot's autoCollapsed is
      // false (ghosts aren't collapsed), so a bare effCollapsed snapshot pinned the arriving
      // ancestor slots OPEN and the re-derive materialized three boxes at once (measured).
      // PRESENT slots only (2026-10-18): an ABSENT slot pinned shut here stayed shut when its card
      // arrived — the live Global snapshot lands a tick after the view, and its ordinal is kept
      // out of the selection key on purpose (heartbeats must not reset the +/− overrides), so
      // nothing ever dropped the pin and the only populated card sat folded above three ghosts.
      // An absent slot keeps no override and the auto rule (`openDefault`) governs its arrival.
      // ⚠️ …and A VIEW IS ENTERED ON ITS NOTE (R78): when the notes slot stands, it is pinned open
      // and the present subject cards folded; without one, only SUBJECT cards are pinned, and
      // nothing at all when the departing box was no subject (review I1) — `overridesOnViewEntry`
      // has every reason and their tests.
      setRailCollapseMany(overridesOnViewEntry(live));
      return;
    }
    if (!reader && Date.now() - modeEnteredAt.current < ENTRY_GRACE_MS) return;
    if (Object.keys(staleNulls).length) setRailCollapseMany(staleNulls);
  }, [selectionKey, setRailCollapseMany]); // eslint-disable-line react-hooks/exhaustive-deps -- mode/ladderIds ride selectionKey (mode is a component of it)
  // THE NOTE'S STAND-DOWN (review 2026-10-29): a view is entered while its note is still read, so
  // the entry above pins a slot that may then answer `none`/`unavailable` and leave the lane — the
  // pins would hold every card folded with no box. `overridesOnNoteStandDown` drops them (and only
  // them); the lane is read live, as the entry reads it.
  useEffect(() => {
    if (!noteAbsent) return;
    const live: LaneCollapseState = { ...collapseState, overrides: useStore.getState().railCollapse };
    const drop = overridesOnNoteStandDown(live);
    if (Object.keys(drop).length) setRailCollapseMany(drop);
  }, [noteAbsent, setRailCollapseMany]); // eslint-disable-line react-hooks/exhaustive-deps -- fires on the stand-down only; the lane is read live

  const detailPane: Record<string, ReactNode> = {
    // Country/provider CLOSED through the tested table — the country's × is `countryClearActions`
    // (it drops any finer rung first, matching the zoom-level rule, and releases the country even
    // with a node held, where a re-click of the country now steps up to it instead).
    country: country ? (
      <CountryPane
        key="country"
        cc={country}
        onClose={stable("close:country", () => applyClickActions(countryClearActions({ hasInspect: !!inspect, cohort })))}
        {...cx("country")}
      />
    ) : null,
    cohort: cohort ? (
      <ProviderPane
        key="cohort"
        sel={cohort}
        onClose={stable("close:cohort", () => applyClickActions(cohortToggleActions(cohort, { cohort, hasInspect: !!inspect })))}
        {...cx("cohort")}
      />
    ) : null,
    composition: composition ? (
      <CompositionPane
        key="composition"
        sel={composition}
        onClose={stable("close:composition", () =>
          applyClickActions(compositionToggleActions(composition, { composition, hasInspect: !!inspect, filter: railNet ?? filter })),
        )}
        {...cx("composition")}
      />
    ) : null,
    // geoLive reads the node from the store; its × is CardHead's shared close like every card.
    node: (
      <CardPane key="node" pick={NODE_PICK} eyebrow="Node" onClose={stable("close:node", () => applyClickActions([{ kind: "inspect", pick: null }]))} {...cx("node")} />
    ),
    snap: snap ? (
      <CardPane key="snap" pick={snap} eyebrow="Global snapshot" onClose={stable("close:snap", () => applyClickActions(snapshotClearActions({ metaSnap, tickNet, block: useStore.getState().block })))} {...cx("snap")} />
    ) : null,
    // History's committed INSTANT: a card slot with no ladder rung, so its × clears its own
    // channel and nothing cascades. It is NOT a selection write (`setTrendCursor` is deliberately
    // outside the pickActions table — see selectionBoundary.test.ts's scope note), so it calls
    // the setter rather than the executor.
    // History's brushed RANGE (2026-10-07): a card slot with no rung, like the Moment below it;
    // its × clears the range (a setting's setter, as the timeline's own × does).
    // …and it STANDS ON THE WINDOW while nothing is brushed (2026-10-08), so it mounts in History
    // whenever the view is on; the × then has nothing to clear and the pane hides it.
    range: VIEW_POLICIES[mode].chartStack ? (
      <TrendRangePane key="range" onClose={stable("close:range", trendRange ? () => useStore.getState().setTrendRange(null) : undefined)} {...cx("range")} />
    ) : null,
    // History's DATA SUBMITTERS (2026-11-27): who sent the network's data over the Range card's span.
    // A card slot with no rung that always stands in History, so it has no × (nothing to clear).
    submitters: VIEW_POLICIES[mode].chartStack ? <TrendSubmittersPane key="submitters" {...cx("submitters")} /> : null,
    instant: trendCursorMs != null ? (
      <TrendInstantPane key="instant" onClose={stable("close:instant", () => useStore.getState().setTrendCursor(null))} {...cx("instant")} />
    ) : null,
    // The metagraph-snapshot tile: a card slot with no ladder rung (spec §7.1), so its × just
    // clears its own channel — there is no coarser rung for it to step back to.
    metaSnap: metaSnap ? (
      <MetaSnapPane key="metaSnap" onClose={stable("close:metaSnap", () => applyClickActions(metaSnapClearActions({ metaSnap, block: useStore.getState().block, dataBlock })))} {...cx("metaSnap")} />
    ) : null,
    // The Blocks register's BLOCK: a card slot with no rung, under its tick; its × releases the
    // block alone (`blockClearActions`) — the tick it hangs under stays pinned.
    block: block ? (
      <BlockPane key="block" onClose={stable("close:block", () => applyClickActions(blockClearActions({ block: useStore.getState().block })))} {...cx("block")} />
    ) : null,
    // The Data blocks register's DATA BLOCK: a slot under its metagraph snapshot; its × releases the
    // data block alone (`dataBlockClearActions`).
    dataBlock: dataBlock ? (
      <DataBlockPane key="dataBlock" onClose={stable("close:dataBlock", () => applyClickActions(dataBlockClearActions({ dataBlock: useStore.getState().dataBlock })))} {...cx("dataBlock")} />
    ) : null,
    // THE SUPPLY VIEW'S CARDS — placeholders through the card frame until their bodies land: the
    // view's own top card (always standing in its lane), then a committed bracket and part.
    supply: <PlantPlaceholderPane key="supply" eyebrow={GHOST_EYEBROW.supply} name="Supply" {...cx("supply")} />,
    bracket: plantBracket ? <PlantPlaceholderPane key="bracket" eyebrow={GHOST_EYEBROW.bracket} name={plantBracket} {...cx("bracket")} /> : null,
    part: plantPart ? <PlantPlaceholderPane key="part" eyebrow={GHOST_EYEBROW.part} name={plantPart} {...cx("part")} /> : null,
    // The AI notes card: the lane's top slot, no rung, no ×, no ghost — it renders while the
    // manifest says a note stands.
    notes: <NotesCard key="notes" {...cx("notes")} />,
  };

  // ── The desktop LADDER LANE + the flat tablet/phone stack ────────────────────────────────────
  // Ladder slots render in a lane, in display order (coarsest→finest), ALL AT ONE FIXED WIDTH
  // (card-redesign 2026-08-08 — the RUNG_STEP width step-back is retired). Hierarchy is carried by
  // STATE CONTRAST along the fixed order: the focus rung is the ONE materialized glass box, its
  // committed ancestors rest as unboxed entries dimming with distance (ENTRY_DIM_STEP), ghosts are
  // quiet hint lines below. Since the SLAB (`.rail-ladder`, globals.css) the committed rungs also
  // ABUT — no gap, hairline seams, squared interior corners — so the ancestry and the box read as
  // one pile. That is a physical stack, NOT the retired in-lane descent spine (which
  // drew a line in the thread's own vocabulary and gave the rail two instruments): nothing is drawn,
  // the cards simply touch. It splits the labour — THE STACK CARRIES DEPTH, THE THREAD CARRIES
  // STATE (hollow ghost / solid populated / solid+halo focus, see RailThread).
  // `data-depth`/`data-focus` are the thread's read; the slab keys off `data-tier` alone. Context is
  // special: ALWAYS mounted (self-nulling on "all") so its EdgePulse survives the dossier⇄nothing
  // swap — so its rung always renders ContextCard, plus the context ghost when nothing's committed.
  const entryDim = (id: string): number | undefined => {
    if (!presentOf(id) || !effCollapsed(id)) return undefined;
    const pi = presentLadderIds.indexOf(id);
    if (pi < 0) return undefined;
    // Distance to the open box (the focus rung when present, else the finest present rung).
    const anchor = focusId && presentLadderIds.includes(focusId) ? presentLadderIds.indexOf(focusId) : presentLadderIds.length - 1;
    const dist = Math.abs(anchor - pi);
    return Math.max(ENTRY_DIM_FLOOR, 1 - ENTRY_DIM_STEP * dist);
  };
  const ladderLane = (
    // NO TEXT SELECTION ANYWHERE IN THE LANE (user, 2026-11-09: "all text elements are selectable,
    // while in other cards I get the regular mousepointer"): the pager's swipe turned selection off
    // on a card WITH siblings (`RailPager`), so a card without one — a lone block — answered the
    // pointer with a text caret. One rule for the lane: a value worth taking has its copy control.
    <div className="rail-ladder flex flex-col select-none" style={{ ["--entry-col"]: VIEW_POLICIES[mode].entryColumn } as CSSProperties}>
      {displayOrder(ladderIds, presentOf, stepIds, laneFootOf(mode)).map((id, depth) => {
        const card = manifest.find((c) => c.id === id);
        if (!card) return null;
        const body: ReactNode =
          id === "context" ? (
            <>
              <ContextCard {...cx("context")} />
              {/* Context is a ladder rung like any other, so it can be the NEXT rung too — in
                  Snapshots it sits under the global snapshot, and its step opens the tick's
                  first network. */}
              {!card.present && card.hint != null && (
                <GhostCard card={card} {...ghostCx(id)} step={ghostStep(id)} />
              )}
            </>
          ) : card.present ? (
            detailPane[id]
          ) : card.hint != null ? (
            <GhostCard card={card} {...ghostCx(id)} step={ghostStep(id)} />
          ) : null;
        if (!body) return null;
        // The rung's PRESENTATION TIER, stated on the wrapper for the slab CSS (globals.css) —
        // `entry` | `box` | `ghost`, from the same `effCollapsed` that decides what renders, so
        // marker and render can't disagree. The slab needs the tier and nothing else: it was
        // previously sniffed with `:has()` and the box read off `[data-focus]`, which is wrong
        // whenever a coarser rung is manually expanded (single-open then demotes the focus rung to
        // an entry and the box sits mid-pile) — both joints around it fell back to `--rail-gap`.
        const boxed = card.present && !effCollapsed(id);
        const tier = !card.present ? "ghost" : boxed ? "box" : "entry";
        // The materialized BOX carries the sibling pager + swipe — the plank is drawn on the card's
        // own bottom edge, so it must never ride a one-line entry. That's the whole gate: `boxed`,
        // not the focus rung. Single-open makes the box unique, and it can be ANY committed rung, so
        // keying on `[data-focus]` here had the same bug the tier marker fixed above — and it also
        // shut out the two SNAPSHOT slots, which are lane members with no focus rung at all
        // (`railLadderBoundary.test.ts` asserts rung → slot, never the reverse). RailPager renders
        // children in a plain shell when the rung has no sibling set or is not the box.
        const focused = id === focusId;
        // ⚠️ ALWAYS THROUGH RailPager, boxed or not (user, 2026-10-25: the dossier "shows a flash
        // when I click it"): wrapping only the box put the two tiers at different tree positions,
        // so an entry→box swap REMOUNTED the card — the title re-created, the avatar back to its
        // fallback for a frame. The pager renders the same element shape on both tiers and is a
        // plain pass-through while `active` is off; the plank and the gesture come with the box.
        // The − (`RailFold`) on EVERY card, every tier (user, 2026-11-29: "just always have it for
        // convenience"; it was the notes card's and the phone's alone from 2026-11-03).
        const wrapped = (
          <RailFold.Provider value={card.present}>
            <RailPager slot={card.kind} active={boxed}>{body}</RailPager>
          </RailFold.Provider>
        );
        return (
          // The distance-dim rides a VAR, not wrapper opacity (2026-08-08): the entry itself
          // applies `opacity-[var(--entry-dim,1)]` and RELEASES it on hover (the materialize
          // preview) — a wrapper opacity would clamp the hover lift from outside.
          // ⚠️ `data-rung` + `tabIndex={-1}` make the wrapper the RUNG'S FOCUS HOME (2026-09-14).
          // React keys it by slot id, so it is the one node that is the same object across a
          // tier change — which is exactly what a disclosure needs when activating it destroys
          // the control that had focus. CardHead hands focus here BEFORE the toggle, so the
          // unmount never has a successor to pick; see `keepFocusOnRung` for the full reasoning.
          // -1, so it is programmatically focusable but never a tab stop of its own: Tab still
          // walks the card's real controls, not the box around them.
          <div key={id} data-rung={id} tabIndex={-1} data-depth={depth} data-tier={tier} data-focus={focused ? "" : undefined} style={{ ["--entry-dim" as string]: entryDim(id) } as CSSProperties}>
            {/* Every rung's height EASES (HeightEase — its header carries the rule and the
                follow-don't-fight heuristic that keeps it off the pager's own slides). The
                slab selectors are descendant, not child, so the extra level is free — the
                RailPager precedent. */}
            {/* `settleKey` is the rung's TIER, stated (2026-09-13): when it changes, this slot
                is showing a different thing and HeightEase fades the new occupant in on the
                very animation that resizes the slot. It used to be inferred — CSS keyframes
                restarting because React swapped `.rail-entry` for `.ig-panel` — which made the
                arrival an accident of reconciliation and put it on a second clock. */}
            <HeightEase growIn={laneBooted.current && bp === "desktop"} settleKey={tier}>{wrapped}</HeightEase>
          </div>
        );
      })}
    </div>
  );
  // The tablet/phone sheets host the SAME LADDER LANE as the desktop rail (card-redesign
  // 2026-08-08 — sheets used to keep a flat populated-first/ghosts-last stack; with ghosts now
  // one-line entries the scroll-cost rationale is gone, and the lane brings the entry
  // distance-dim, the single-open accordion and the lane order in one move). The tucked SLAB
  // rides along (its CSS is `.rail-ladder`-scoped, so it applies wherever the lane renders) —
  // that's intended: the slab is the cards' own geometry, not an instrument. What IS
  // desktop-only is the THREAD, which the sheets don't render — their single instrument is the
  // sheet edge.

  // ── Dock icon TRAY (tablet/phone) ───────────────────────────────────────────────────────────
  // GLOBAL CONSTRAINT: nothing here ever opens the sheet — the tray is purely visual; `open` is
  // still owned by the user tapping the trigger (RailDock's own state on tablet, `store.phoneDock`
  // on phone). `useTrayActives` (keyed to the manifest) marks a card's icon vivid/heartbeat when
  // its subjectKey changes while the sheet is closed, and bumps `updateKey` per event → RailDock
  // replays the travelling edge pulse. Opening clears all highlights (`onOpenChange`).
  const { actives, updateKey, onOpenChange: onTrayOpenChange } = useTrayActives(manifest);
  // ⚠️ ON PHONE THE STORE IS THE OPENNESS TRUTH, and it must be SYNCED, not only heard through
  // RailDock's onOpenChange (user, 2026-09-03: "if I click a node in geo the cue does not
  // show"). A controlled Radix sheet fires onOpenChange only for interactions it mediates — when
  // the OTHER dock section opens, this sheet's `open` prop flips false externally and no
  // callback runs, so the tracker still believed the sheet was open and swallowed every later
  // pick as "seen". Tablet keeps the callback wiring alone: its sheet state is RailDock's own,
  // and every close there is user-driven through Radix.
  useEffect(() => {
    if (bp === "phone") onTrayOpenChange(phoneDock === "details");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bp, phoneDock]);

  // Icon per hosted card comes from the manifest; hue is the tray's own presentation: the node's
  // metagraph hue (or core cyan), everything else the filter accent.
  const nodeHue =
    inspect?.kind === "metanode" ? (inspect.meta ? identityHudCss(inspect.meta.id) : undefined) : identityHudCss("dag");
  const tray: TabSignal[] = manifest
    .filter((c) => c.present)
    .map((c) => ({
      id: c.id,
      icon: c.icon,
      hue: c.kind === "node" ? nodeHue : filterAccent(filter),
      active: actives.has(c.id),
    }));

  // Tablet + phone host the same ladder-lane `content` (see the note above the lane).
  const content = (
    <>
      {ladderLane}
    </>
  );

  if (bp === "desktop") {
    // RailThread is a SIBLING of #rightcol, not a child: #rightcol gets the `.rail-clip` bottom-fade
    // mask when it overflows, and a mask composites its whole subtree — since the fixed thread doesn't
    // scroll with the rail, that mask's solid band slides off it and blanks the whole spine. Kept
    // outside, the thread manages its own top/bottom fade (inline mask, RailThread.tsx) independently.
    return (
      <>
        <RailThread />
        {/* `max-[1099px]:!hidden` + arbitrary width tweaks re-home 16/11-responsive.css (Task 9):
            the safety-net hide below the desktop breakpoint (SSR/first-paint assume desktop) and the
            small-laptop / tablet rail-width narrowing. `!` beats the `#rightcol` id rule in globals.css. */}
        <div
          id="rightcol"
          className="max-[1100px]:!w-[calc(288px+2*var(--rail-bleed))] max-[860px]:!w-[min(300px,calc(100vw-32px))] max-[1099px]:!hidden"
          style={accent}
        >
          <RailShade>{ladderLane}</RailShade>
        </div>
      </>
    );
  }

  // Fix wave (auto-open + double-pulse): the phone right rail used to derive its sheet's `open`
  // as `open && hasDetail`. That derivation meant a scene pick (which flips `hasDetail`
  // false→true) could slide the sheet up on its own — an auto-open, violating the no-auto-open
  // invariant. `open` must ALWAYS be purely user-tap-driven (RailDock's own state, or on phone
  // `store.phoneDock` — see below) — never derived from `hasDetail`. `hasDetail`/`hint` still
  // only ever affect the hint dot and the sheet's CONTENT, never its open state.
  //
  // Dismissing the sheet just COLLAPSES it — it does NOT clear the selection (a closed panel
  // isn't a deselection). This matches the tablet side sheet, and keeps the picks so reopening
  // shows the same stack; a specific pick is cleared via its own pane's × (or a new pick). (An
  // earlier phone-only variant cleared the top pick on dismiss, which was both inconsistent with
  // tablet and lossy when a node AND a snapshot were stacked — only the top one cleared.)

  if (bp === "tablet") {
    // Tablet: unchanged — the right edge tab opening a right-side Sheet, independent of the
    // left "Explore" dock (both can be open at once).
    return (
      <RailDock
        side="right"
        label="Details"
        style={accent}
        signals={tray}
        updateKey={updateKey}
        signalKey={`${mode}|${viewNetwork({ filter, railNet })}`}
        onOpenChange={onTrayOpenChange}
        // See `store.sceneCoverR` — this sheet takes width off the canvas the Engine places
        // the subject callout against.
        onCoverPx={(px) => setSceneCover("right", px)}
      >
        {content}
      </RailDock>
    );
  }

  // Phone: the RIGHT half of the persistent bottom bar, mutually exclusive with the "Explore"
  // dock via the shared `store.phoneDock` field (see ExploreRail) — never auto-opened by a pick
  // (only the icon tray reacts to updates; `open` is 100% derived from `phoneDock`,
  // which only a tap (here), a toggle-collapse, or a dismiss (handleDismiss, below) ever writes).
  // No `signalKey` here — the view/filter-switch pulse for the phone dock is a single full-width
  // overlay spanning both halves (`PhoneDockSweep`, mounted once in page.tsx), not a per-half prop.
  return (
    <RailDock
      side="right"
      label="Details"
      style={accent}
      trigger="bottom-bar-half"
      // Thirds with the Vitals section — see ExploreRail's matching arm.
      barGeom={VIEW_POLICIES[mode].vitalsLane ? "w-1/3 right-0" : undefined}
      sheetSide="bottom"
      // Compact tray at thirds — see ExploreRail's matching arm.
      signals={tray}
      trayCompact={VIEW_POLICIES[mode].vitalsLane}
      updateKey={updateKey}
      open={phoneDock === "details"}
      sheetPx={phoneSheetPx}
      onSheetPx={setPhoneSheetPx}
      onOpenChange={(next) => {
        onTrayOpenChange(next);
        setPhoneDock(next ? "details" : null);
      }}
      // ONE motion on a section switch — see ExploreRail's matching arm.
      seedPx={Math.max(coverExplore, coverVitals)}
      exchange={phoneDock !== null && phoneDock !== "details"}
      // The sheet's HEIGHT off the canvas — see ExploreRail's matching arm.
      onCoverPx={(px) => setSceneCover("details", px)}
    >
      {content}
    </RailDock>
  );
}
