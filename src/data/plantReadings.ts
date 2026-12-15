// What the Supply plant's tanks are handed from a supply reading: each tank's LEVEL and each staked
// tank's UNBONDING share. Pure, event-time: the Engine calls these when a reading lands and hands the
// maps to `SupplyView.setLevels` / `setUnbonding` (moved out of the Engine, structural review
// 2026-12-11, so the rules have a test).
import { familyOf, type PlantId } from "@/src/engine/domain/plantLayout";
import { unbondingFractions } from "./holderCards";
import type { SupplyReading } from "./holderGroups";
import { STAKING_TANKS, type LiquidTank, type StakingTank } from "./supplyFacts";
import { HOLDER_TANKS, tankReadings } from "./supplyStocks";
import type { Unbonding } from "./unbonding";

/** The read tanks' shares of the ledger supply — the one reading (`tankReadings`) the HUD's readouts
 *  state as numbers. A tank absent from the map is off the stage; `null` stands as its empty shell. */
export function plantShares(supply: SupplyReading | null): Map<PlantId, number | null> {
  const out = new Map<PlantId, number | null>();
  // A remainder the readings drove below zero has no level to draw: its shell stands, as unread.
  for (const [id, r] of tankReadings(supply?.stocks ?? null, supply?.holders ?? null)) {
    // BEFORE ANY READING no staked tank stands — Community's included (user, 2026-12-08: Foundation's
    // staked tank "enters later than the rest, another implementation issue"): the unread fallback
    // stood Community's as a shell from boot while every other staked tank waited for the reading,
    // so the row arrived in two parts. Whether a staked tank stands is a reading's to say, for all
    // of them alike.
    if (!supply && familyOf(id) === "stk") continue;
    out.set(id, r && !r.disagree ? r.share : null);
  }
  // A VESSEL IS FURNITURE (user, 2026-12-08: "does not need to wait on any data"): until the holders
  // are read, every liquid tank stands as its empty shell, acquiring (rule 10). A staked tank stands
  // only once a reading says it holds something, and falls in then.
  if (!supply?.holders) for (const id of HOLDER_TANKS) if (familyOf(id) === "liq" && !out.has(id)) out.set(id, null);
  return out;
}

/** Each staked tank's unbonding share of its fill (`unbondingFractions`: a named group's from its
 *  wallets, Community's from the queue). No holders reading: none. */
export function plantUnbonding(supply: SupplyReading | null, queue: readonly Unbonding[] | null): Map<PlantId, number | null> {
  const out = new Map<PlantId, number | null>();
  const h = supply?.holders;
  if (!h) return out;
  for (const [g, f] of Object.entries(unbondingFractions(h, queue)) as [LiquidTank, number | null][]) {
    if ((STAKING_TANKS as readonly LiquidTank[]).includes(g)) out.set(`stk.${g as StakingTank}`, f);
  }
  return out;
}
