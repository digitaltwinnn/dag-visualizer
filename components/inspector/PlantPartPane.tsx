"use client";

import type { CSSProperties } from "react";
import CardHead, { RailPane } from "@/components/CardHead";
import { PulseEdge, useEdgePulse } from "@/components/EdgePulse";
import { KIND_MARK_CLASS, iconForPlant } from "@/components/icons";
import { subjectPairing } from "@/components/useSubjectPairing";
import DeckBody from "@/components/inspector/supplyCards/DeckBody";
import FlowBody from "@/components/inspector/supplyCards/FlowBody";
import VesselBody from "@/components/inspector/supplyCards/VesselBody";
import { plantName } from "@/src/data/plantNames";
import { cardKindOf, feeNetOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { networkMark } from "@/components/explorer/nodeRow";
import { useStore } from "@/src/store/store";
import { UNOWNED_HUE } from "@/src/data/hoverSubject";

// THE SUPPLY VIEW'S BRACKET AND PART CARDS (2026-12-02): the plant's two rungs, one pane keyed by its
// slot. The head is the subject's mark (a bracket's frame, a part's tank — the hover card wears the
// same, `iconForPlant`) and its name (`plantName`, the plant's one home for its words); the body is
// the card's kind, read off the layout (`cardKindOf`): the deck's Inflow and outflow, a flow, or a
// vessel. The × comes from the lane (`plantClearActions` through the executor — rule 2).
// HOVER PAIRS ON THE SUBJECT IT WOULD COMMIT (convention 9): `hoverPlant`, for this slot's own id, the
// channel the scene's tanks, frames and pipes ride (`components/cardHoverBoundary.test.ts`). A plant
// subject belongs to no network, so it pairs in the structural accent it hovers in (`UNOWNED_HUE`) —
// except a FEE LINE, which IS its network: it also pairs on `hoverFilter` for that network (the
// scene's fee line writes both channels through Picking), in the network's own hue.

export default function PlantPartPane({ slot, onClose, collapsed, onToggle }: { slot: "bracket" | "part"; onClose: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const id = useStore((s) => (slot === "bracket" ? s.plantBracket : s.plantPart));
  const hoverPlant = useStore((s) => s.hoverPlant);
  const setHoverPlant = useStore((s) => s.setHoverPlant);
  const hoverFilter = useStore((s) => s.hoverFilter);
  const setHoverFilter = useStore((s) => s.setHoverFilter);
  const pulseKey = useEdgePulse(id);
  if (!id) return null;
  const net = feeNetOf(id);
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
        eyebrow={slot === "bracket" ? "Bracket" : "Part"}
        title={
          <span className="inline-flex items-center gap-2 min-w-0 max-w-full">
            <Mark aria-hidden className={KIND_MARK_CLASS} style={{ color: UNOWNED_HUE } as CSSProperties} />
            <span className="truncate">{plantName(id)}</span>
          </span>
        }
        titleKey={id}
        onClose={onClose}
        collapsed={collapsed}
        onToggle={onToggle}
      />
      {!collapsed && <div>{kind === "deck" ? <DeckBody id={id} /> : kind === "flow" ? <FlowBody id={id} /> : <VesselBody id={id} />}</div>}
      <PulseEdge pulseKey={pulseKey} rail="right" off={collapsed} />
    </RailPane>
  );
}

type Pairing = ReturnType<typeof subjectPairing>;
/** A fee line's card pairs on its part and on its network at once: paired when either channel names
 *  it, and every gesture writes (or clears) both. */
function bothPairings(a: Pairing, b: Pairing): Pairing {
  const lead = a.paired ? a : b;
  return {
    paired: a.paired || b.paired,
    className: lead.className,
    style: lead.style,
    onMouseEnter: () => { a.onMouseEnter(); b.onMouseEnter(); },
    onMouseMove: () => { a.onMouseMove(); b.onMouseMove(); },
    onMouseLeave: () => { a.onMouseLeave(); b.onMouseLeave(); },
    onFocus: () => { a.onFocus(); b.onFocus(); },
    onBlur: () => { a.onBlur(); b.onBlur(); },
  };
}
