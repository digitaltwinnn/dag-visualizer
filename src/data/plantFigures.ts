import { bracketHoldings } from "@/src/data/holderCards";
import { DISAGREE_WORDS, boundWords, sharePercent, type tankReadings } from "@/src/data/supplyStocks";
import { containerStakeOf, familyOf, isBracketId, type PlantId } from "@/src/engine/domain/plantLayout";
import { compactDag, dagAmount } from "@/src/util/format";

// THE FIGURES A PLANT SUBJECT STATES OFF THE SCENE (user, 2026-12-04: "lots of texts hovering around
// … callouts … only show text for focused sections"). The tanks' amounts left the scene at rest; the
// hover card and the subject callout state them, and both read this one function, so the two can
// never state different figures for one subject. Every figure is `tankReadings`' — the reading the
// scene's levels are drawn from.

type Readings = ReturnType<typeof tankReadings>;

/** `text` is the subject's main figure, `chip` a second measure of the same subject. */
export type PlantFigure = { text: string; chip?: string };


/** A subject's figures: a figure (a tank's amount and share, a group's holdings and share); `null`
 *  while its reading has not landed (the caller draws the acquiring state; readings that disagree say so);
 *  `undefined` for a subject that holds no balance (the deck, a pipe, a valve, the transfers) or has no
 *  reading source. `container` words a Team container's tank as its card does: liquid, then its stake. */
export function plantFigure(id: PlantId, readings: Readings, container = false): PlantFigure | null | undefined {
  if (isBracketId(id)) {
    if (id === "deck") return undefined;
    // Locked is ONE tank (2026-12-11): its reading, as a tank states it — amount and share, or the
    // readings' disagreement.
    if (id === "locked") {
      if (!readings.has(id)) return undefined;
      const r = readings.get(id);
      if (!r) return null;
      return r.disagree ? { text: DISAGREE_WORDS } : { text: boundWords(r, dagAmount(r.amount)), chip: sharePercent(r.share) };
    }
    const h = bracketHoldings(id, readings);
    return h ? { text: `Owns ${boundWords(h.owns, dagAmount(h.owns.amount))}`, chip: sharePercent(h.share) } : null;
  }
  const family = familyOf(id);
  if (family !== "liq" && family !== "stk") return undefined;
  if (!readings.has(id)) return undefined;
  const r = readings.get(id);
  if (!r) return null;
  if (r.disagree) return { text: DISAGREE_WORDS };
  const stakeId = container ? containerStakeOf(id) : null;
  if (!stakeId) return { text: boundWords(r, dagAmount(r.amount)), chip: sharePercent(r.share) };
  const s = readings.get(stakeId);
  const staked = s && !s.disagree && s.amount > 0 ? `${boundWords(s, compactDag(s.amount))} staked` : undefined;
  return { text: `${boundWords(r, dagAmount(r.amount))} liquid`, chip: staked ?? sharePercent(r.share) };
}
