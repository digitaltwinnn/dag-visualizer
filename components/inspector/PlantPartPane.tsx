"use client";

import type { CSSProperties } from "react";
import CardHead, { RailPane } from "@/components/CardHead";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { KIND_MARK_CLASS, iconForPlant } from "@/components/icons";
import { bothPairings, subjectPairing } from "@/components/useSubjectPairing";
import DeckBody from "@/components/inspector/supplyCards/DeckBody";
import FlowBody from "@/components/inspector/supplyCards/FlowBody";
import VesselBody, { HolderShare } from "@/components/inspector/supplyCards/VesselBody";
import { plantKind, plantName } from "@/src/data/plantNames";
import { cardKindOf, feeNetOf, holderOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { QualifierChip, SectionLabel } from "@/components/inspector/parts";
import { useSupplyWindow } from "@/components/useSupplyWindow";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { INFLATION_BASIS, inflationPercent, netInflation, secondsPerEpoch } from "@/src/data/supplyWindow";
import { networkMark } from "@/components/explorer/nodeRow";
import { useStore } from "@/src/store/store";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";

// THE SUPPLY VIEW'S HOLDER AND DECK CARDS (2026-12-02; two slots since 2026-12-07 — user: "holders
// (=each individual container, no 'team' grouping at all)"): one pane keyed by its slot. `deck` is
// Issued and removed (always standing, its id fixed, no ×); `bracket` is the committed HOLDER — a group,
// Locked or one of Team's containers (`holderOf`). The head is the subject's mark (`iconForPlant`, the
// hover card's too) and its name (`plantName`, the plant's one home for its words) — but THE DECK'S
// TITLE IS THE NET INFLATION (user, same day: "what about inflation, then the issued vs removed can show a
// percentage (2% minus the fees distributed)"): "Approx. 2% a year" under the eyebrow "Inflation"
// (`netInflation`), its name until the fee rate and the supply are read. The body is
// the card's kind (`cardKindOf`): the deck's, or a vessel (a group, or a container: its liquid tank and
// its stake together). A MINT OR FEE LINE held under the deck opens this card (user, same day: "Open
// Issued and removed") and leads its body with the line's own facts, under the line's name.
// The eyebrow says what kind of thing it is in a reader's words (`plantKind`), never "Bracket"/"Part". The × comes from the lane (`plantClearActions` through the executor — rule 2).
// HOVER PAIRS ON THE SUBJECT IT WOULD COMMIT (convention 9): `hoverPlant`, for this slot's own id, the
// channel the scene's tanks, frames and pipes ride (`components/cardHoverBoundary.test.ts`). A plant
// subject belongs to no network, so it pairs in the structural accent it hovers in (`UNOWNED_HUE`) —
// except a held FEE LINE, which IS its network: the deck card then also pairs on `hoverFilter` for that
// network, in the network's own hue.

/** The deck's title: the net inflation a year, the mint at the measured 30-day epoch pace less the fees
 *  at the window's rate (`netInflation`), else its name while the pace, the rate or the supply is still
 *  being read. */
function DeckTitle() {
  const { rates } = useSupplyWindow("Issued and removed card");
  const supply = useSupplyStocks("Issued and removed card");
  const v = netInflation(rates?.burned, supply?.stocks.ledger, secondsPerEpoch(supply?.pace));
  return <>{v != null ? inflationPercent(v) : plantName("deck")}</>;
}

/** What the deck's title rests on, once it states the inflation. */
function DeckBasis() {
  const { rates } = useSupplyWindow("Issued and removed card");
  const supply = useSupplyStocks("Issued and removed card");
  return netInflation(rates?.burned, supply?.stocks.ledger, secondsPerEpoch(supply?.pace)) != null ? <>{INFLATION_BASIS}</> : null;
}

export default function PlantPartPane({ slot, onClose, collapsed, onToggle }: { slot: "deck" | "bracket"; onClose?: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const bracket = useStore((s) => s.plantBracket);
  const part = useStore((s) => s.plantPart);
  const id: PlantId | null = slot === "deck" ? "deck" : holderOf(bracket, part);
  // The deck's held line, if any: read on this card, lit in the scene.
  const line: PlantId | null = slot === "deck" && bracket === "deck" ? part : null;
  const hoverPlant = useStore((s) => s.hoverPlant);
  const setHoverPlant = useStore((s) => s.setHoverPlant);
  const hoverFilter = useStore((s) => s.hoverFilter);
  const setHoverFilter = useStore((s) => s.setHoverFilter);
  const pulseKey = useEdgePulse(line ?? id);
  if (!id) return null;
  const net = line ? feeNetOf(line) : null;
  // The transfers' line is the DAG's but drawn structural, so it pairs in the structural accent.
  const hue = net && net !== "dag" ? networkMark(net).hue : UNOWNED_HUE;
  const plantPair = subjectPairing<PlantId>(hoverPlant, id, setHoverPlant, hue);
  const pair = net ? bothPairings(plantPair, subjectPairing<string>(hoverFilter, net, setHoverFilter, hue)) : plantPair;
  const Mark = iconForPlant(id);
  const kind = cardKindOf(id);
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
        eyebrow={plantKind(id)}
        title={
          <span className="inline-flex items-center gap-2 min-w-0 max-w-full">
            <Mark aria-hidden className={KIND_MARK_CLASS} style={{ color: UNOWNED_HUE } as CSSProperties} />
            <span className="truncate">{kind === "deck" ? <DeckTitle /> : plantName(id)}</span>
          </span>
        }
        titleKey={id}
        // Under the deck's title, what the inflation rests on (user, 2026-12-07).
        subtitle={kind === "deck" ? <DeckBasis /> : undefined}
        // A holder's share of the supply is its head chip (design 3A, user 2026-12-07).
        aside={kind !== "deck" && id !== "manifold" ? <QualifierChip><HolderShare id={id} /></QualifierChip> : undefined}
        onClose={onClose}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && (
        <div>
          {line && (
            <>
              <SectionLabel label={plantName(line)} />
              {cardKindOf(line) === "flow" ? <FlowBody id={line} /> : <VesselBody id={line} />}
              <div className="mt-3" />
            </>
          )}
          {kind === "deck" ? <DeckBody /> : <VesselBody id={id} />}
        </div>
      )}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}
