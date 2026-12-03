"use client";

import { CircleHelp } from "lucide-react";
import { useTickHasFilter } from "@/components/useTickHasFilter";
import { tickNetClearActions } from "@/src/engine/domain/pickActions";
import { VIEW_POLICIES } from "@/src/engine/domain/viewPolicy";
import { useStore } from "@/src/store/store";
import { applyClickActions } from "@/src/store/applyClickActions";
import { UNLISTED_ID, UNLISTED_CFG, displayNetwork } from "@/src/data/unlisted";
import { metagraphById } from "@/src/data/network";
import { identityHudCss } from "@/src/palette/identity";
import { subjectPairing } from "@/components/useSubjectPairing";
import CardHead, { RailPane } from "@/components/CardHead";
import InspectorCard from "@/components/InspectorCard";
import { MetaCard } from "@/components/inspector/cards";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { KIND_MARK_CLASS } from "@/components/icons";
import type { PickDescriptor } from "@/src/data/types";
import { cardOnDagBlock, metagraphCardNetwork } from "@/components/railCards";

// The Context (parent) card at the top of the right-rail subject stack. It mirrors the
// top-bar filter: a metagraph selected there shows its dossier here; on "all" (no selection)
// the card simply doesn't render — the resting "All · whole network" summary card was removed
// (Task 13 follow-up, user: it added little value and took space; the counts live in the filter
// picker's All row). Non-dismissible while it IS the filter: only the top bar leaves one.
// Read-only identity; its live readout is the top-bar vitals.
export default function ContextCard({
  collapsed,
  onToggle,
}: {
  // CONTROLLED collapse from Inspector's ladder lane (the network rung); omitted on tablet/phone
  // where the card falls back to its own local +/−.
  collapsed?: boolean;
  onToggle?: () => void;
} = {}) {
  // THE NETWORK THIS CARD SHOWS. Everywhere but the ledger it is the app filter. In the ledger it
  // is the chamber's network — the one committed INSIDE the pinned tick, else the filter
  // (`ledgerNetwork`, 2026-10-02) — so the Metagraph rung under a tick is this same dossier
  // without the top bar being written. `filter` below is that resolved id.
  const appFilter = useStore((s) => s.filter);
  // …and it STANDS DOWN ("all") under a tick the filtered network did not anchor into
  // (`ledgerCardNetwork`) — the filter itself is left alone.
  const tickHasFilter = useTickHasFilter();
  // In HISTORY it is the plane brought forward, else the filter (`trendStack.cardNetwork`, user
  // 2026-10-07) — a network row there names this card without writing the top bar.
  const filter = useStore((s) => metagraphCardNetwork({ ...s, tickHasFilter }));
  // The × clears what the card STANDS ON: a browse ends, a tick-local network clears itself and
  // what hangs under it (the tick stays), and a plane focus releases the focus. Standing on the
  // filter the card has no × (user, 2026-11-02: "top bar only way out").
  // THE PLANE IN FRONT stands the card up with nothing committed (2026-10-08): no filter, no focus —
  // so there is nothing for an × to clear, and the head shows none.
  const trendFocus = useStore((s) => s.trendFocus);
  const chartStack = useStore((s) => VIEW_POLICIES[s.mode].chartStack);
  // …and in GEOGRAPHY a card standing on the committed node's network has nothing of its own to
  // clear: the node card's × releases the node (2026-10-18); in SUPPLY the part card's × releases the fee line.
  const cardFrom = useStore((s) => VIEW_POLICIES[s.mode].metagraphCard);
  const railNet = useStore((s) => s.railNet);
  const onNode = (cardFrom === "node" || cardFrom === "feeLine") && filter !== appFilter && !railNet;
  // …nor in Snapshots when it stands on a committed DAG block's network (`cardOnDagBlock`, 2026-11-20).
  const onDagBlock = useStore((s) => VIEW_POLICIES[s.mode].metagraphCard === "tickNet" && cardOnDagBlock(s));
  // A commit finer than the filter has its × even on the filter's own network.
  const tickNet = useStore((s) => (VIEW_POLICIES[s.mode].tickScoped ? s.tickNet : null));
  const finer = chartStack ? trendFocus != null : tickNet != null;
  const clearable = !onNode && !(onDagBlock && filter !== appFilter) && (finer || (filter !== appFilter && !chartStack));
  const close = () => {
    const st = useStore.getState();
    applyClickActions(
      st.railNet != null
        ? [{ kind: "railNet", id: null }]
        : VIEW_POLICIES[st.mode].metagraphCard === "plane"
          ? [{ kind: "trendFocus", id: null }]
          : tickNetClearActions({ metaSnap: st.metaSnap }),
    );
  };
  // THE CARD'S EFFECTS WEAR THE NETWORK'S HUE ONLY WHILE IT IS THE FILTER (user, 2026-10-03: "a
  // metagraph card, in snapshot view for example, when shown but not actually the filter should
  // be cyan"). In Snapshots this card also stands for a network picked INSIDE a tick (`tickNet`),
  // with the top bar still on All — and its hover edge and pairing glowed in that network's
  // colour, as if the app were scoped to it. The identity hue is the mark of a committed filter
  // (the structural-cyan rule); a tick-local network is a subject like any other, so its edge
  // signals take the accent. The marks that NAME it — avatar ring, ticker chip — keep their hue.
  const effectHue = (own: string): string => (filter === appFilter ? own : "var(--primary)");
  const hoverFilter = useStore((s) => s.hoverFilter);
  const setHoverFilter = useStore((s) => s.setHoverFilter);
  const mgCfg = metagraphById(filter);
  // Subject = the filter value itself. The hook lives at the component top — NOT inside the
  // branch — so it stays mounted across the dossier ⇄ nothing swap and a metagraph→metagraph
  // change still pulses.
  const pulseKey = useEdgePulse(filter);

  // The UNLISTED pseudo-network's dossier (2026-08-08 — committing "unlisted" used to leave the
  // slot an empty HOLE: the manifest marks it present, suppressing the ghost, while this card
  // self-nulled on the missing catalog record). Everything shown comes from the one-home
  // identity (`displayNetwork`, neutral gray) + honest instrument states — a mixed uncataloged
  // set has no dossier facts to fabricate. The kind mark is a QUESTION MARK (user): the slot
  // noun stays Metagraph like every dossier, the "?" says which kind this one is.
  if (filter === UNLISTED_ID) {
    const dn = displayNetwork(UNLISTED_ID)!;
    const pair = subjectPairing<string>(hoverFilter, dn.id, setHoverFilter, effectHue(dn.hue));
    return (
      <RailPane
        entry={collapsed}
        id="metapane"
        className={pair.className}
        style={pair.style}
        onMouseEnter={pair.onMouseEnter}
      onMouseMove={pair.onMouseMove}
        onMouseLeave={pair.onMouseLeave}
        onFocus={pair.onFocus}
        onBlur={pair.onBlur}
      >
        <CardHead
          eyebrow="Metagraph"
          title={
            <span className="inline-flex items-center gap-2 min-w-0">
              <CircleHelp aria-hidden className={KIND_MARK_CLASS} style={{ color: dn.hue }} />
              <span className="italic truncate">{dn.name}</span>
            </span>
          }
          titleKey={dn.id}
          onClose={clearable ? close : undefined}
          collapsed={collapsed}
          onToggle={onToggle}
        />
        {/* The BODY is the one dossier component (user, 2026-08-14 — "I'd rather not just
            share grammar but prefer sharing components"): MetaCard renders the unlisted set
            through the same code path as every catalog metagraph — counted blurb, member
            facts, and the shared Foot. Only the HEAD stays bespoke (the "?" mark, italic
            name): a mixed set has no logo, brand hue or site. */}
        {!collapsed && <MetaCard cfg={UNLISTED_CFG} />}
        <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
      </RailPane>
    );
  }

  if (!mgCfg) return null; // "all" — no resting context card; the rail rests quiet.

  const context: PickDescriptor = { kind: "meta", title: mgCfg.name, cfg: mgCfg };
  // Pair the dossier (the outer rounded pane) with its 3D hub: hovering either glows both in the
  // metagraph's hue, via the shared hoverFilter channel.
  const pair = subjectPairing<string>(hoverFilter, mgCfg.id, setHoverFilter, effectHue(identityHudCss(mgCfg.id)));
  return (
    <RailPane
      entry={collapsed}
      id="metapane"
      className={pair.className}
      style={pair.style}
      onMouseEnter={pair.onMouseEnter}
      onMouseMove={pair.onMouseMove}
      onMouseLeave={pair.onMouseLeave}
      onFocus={pair.onFocus}
      onBlur={pair.onBlur}
    >
      <InspectorCard
        p={context}
        eyebrow="Metagraph"
        onClose={clearable ? close : undefined}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {/* Scene-facing (left) edge pulse on a new subject (metagraph picked) — synced with the
          dossier title's own roll-in (MetaCard keys it on cfg.name; both fire on the filter
          change). */}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}
