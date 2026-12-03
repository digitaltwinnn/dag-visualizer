// THE SUPPLY STOCKS, READ FROM THE GLOBAL L0 (measured 2026-12-02). Three endpoints:
//   GET /dag/total-supply          -> { ordinal, total }                                     (datum)
//   GET /dag/circulated-supply     -> { ordinal, circulated }                                (datum)
//   the ledger's `rewards-info`    -> { totalDagAmount, totalDelegatedAmount, epochsPerYear, ... } (datum)
// Every amount is an integer in DATUM (1e8 per $DAG; ~3.95e17 for the total, past 2^53 but exact
// enough for a $DAG figure). Live: total 3.95B, circulated 2.92B, totalDagAmount 4.04B, delegated 1.00B.
//
// TWO PASSES OF DIFFERENT AGES (2026-12-03, the L0 path limit). The ledger figure rides L0's
// rate-limited `/delegated-stakes/*` path, so it is asked only through `delegatedStakes.ts`, at most
// once every 10 minutes per instance; total and circulated are read on every pass. A pass is
// COMPLETE when total and circulated landed and a ledger reading stands — this pass's, else the one
// held from an earlier pass. `locked` is taken in the ledger's own pass (ledger − that pass's total)
// and carried as a value (`src/data/supplyStocks.ts` says why). A pass that cannot complete throws;
// the route then serves the last complete reading it holds (`StocksHold`), dated.
//
// THE LAST COMPLETE READING OUTLIVES THE INSTANCE (`StocksHold`): it is kept in memory, and written to
// the data cache each time its LEDGER part is refreshed (at most once per 10 minutes; `unstable_cache`,
// key `supply-stocks-last-v2` + the 10-minute slot of `ledgerAt`). A cold start recalls the newest of
// the last `RECALL_SLOTS` slots (two hours), honestly dated, rather than answering 503 while the
// ledger's path is shut — and a recalled `ledgerAt` under 10 minutes old holds the cold start's own
// ledger read back (`ledgerIfDue`), so a cold start, a dev restart or a module re-evaluation spends no
// `rewards-info` when one was read moments ago. Every request awaits the ONE recall, so a second request
// arriving during it never starts a pass with nothing held. `unstable_cache` is a read-through cache
// with no plain write, so ONE function both reads and writes: given no value it throws (a miss caches
// nothing), given one it returns it (stored on a miss; a hit answers the stored one and keeps it).
// Its source text is part of the key, which is why it is one closure and not a reader and a writer.
// A data-cache failure is logged, never the route's failure.
import { unstable_cache } from "next/cache";
import { HOSTS } from "@/src/engine/config";
import { isSupplyStocks, newerStocks, type SupplyStocks } from "@/src/data/supplyStocks";
import { delegatedStakes, type DelegatedStakes } from "./delegatedStakes";

const DATUM = 1e8;
/** The persisted reading's slot: the ledger read's own interval (`LEDGER_EVERY_MS`). */
export const PERSIST_SLOT_MS = 10 * 60_000;
/** How many slots back a cold start looks: two hours. */
export const RECALL_SLOTS = 12;

export type GetJson = (url: string) => Promise<unknown>;

const datum = (v: unknown, what: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`supply: ${what} is not an amount`);
  return v / DATUM;
};
const field = (j: unknown, k: string): unknown => (j && typeof j === "object" ? (j as Record<string, unknown>)[k] : undefined);

/** One complete stocks reading: this pass's total and circulated, and the ledger part — this pass's
 *  when the gateway asked `rewards-info` and it landed, else `held`'s. Throws when total or
 *  circulated failed, or when no ledger reading stands at all. */
export async function readStocks(
  getJson: GetJson,
  held: SupplyStocks | null,
  gate: Pick<DelegatedStakes, "ledgerIfDue"> = delegatedStakes,
  l0: string = HOSTS.l0,
  now: () => number = Date.now,
): Promise<SupplyStocks> {
  const [t, c, r] = await Promise.allSettled([
    getJson(`${l0}/dag/total-supply`),
    getJson(`${l0}/dag/circulated-supply`),
    gate.ledgerIfDue(getJson, held?.ledgerAt ?? null, l0),
  ]);
  if (t.status === "rejected") throw t.reason;
  if (c.status === "rejected") throw c.reason;
  const total = datum(field(t.value, "total"), "total");
  const circulated = datum(field(c.value, "circulated"), "circulated");
  const at = now();
  let fresh: Pick<SupplyStocks, "ledger" | "delegated" | "locked" | "ledgerAt"> | null = null;
  if (r.status === "rejected") console.error("supply: the ledger read failed; the held one stands", r.reason instanceof Error ? r.reason.message : r.reason);
  else if (r.value) {
    try {
      const ledger = datum(field(r.value.body, "totalDagAmount"), "totalDagAmount");
      const delegated = datum(field(r.value.body, "totalDelegatedAmount"), "totalDelegatedAmount");
      // Locked from the ledger and the total of THIS pass — the only pairing that does not drift.
      fresh = { ledger, delegated, locked: Math.max(0, ledger - total), ledgerAt: r.value.at };
    } catch (e) {
      console.error("supply: the ledger answer is not a reading; the held one stands", e instanceof Error ? e.message : e);
    }
  }
  const ledgerPart = fresh ?? (held && { ledger: held.ledger, delegated: held.delegated, locked: held.locked, ledgerAt: held.ledgerAt });
  if (!ledgerPart) throw new Error("supply: no ledger reading yet");
  return { ...ledgerPart, total, circulated, at };
}

const lastGood = (value: SupplyStocks | null, slot: number): Promise<SupplyStocks> =>
  unstable_cache(
    async () => {
      if (!value) throw new Error("supply: no held reading in this slot");
      return value;
    },
    ["supply-stocks-last-v2", String(slot)],
    { revalidate: 3 * 3600 },
  )();

/** The instance's last COMPLETE stocks reading, and its copy in the data cache for a cold start. */
export class StocksHold {
  private last: SupplyStocks | null = null;
  private recalling: Promise<SupplyStocks | null> | null = null;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The reading held, or null. */
  held(): SupplyStocks | null {
    return this.last;
  }

  /** On a cold instance, once — every caller awaits the same recall: the newest reading persisted in
   *  the last `RECALL_SLOTS` slots, newest slot first. */
  recall(): Promise<SupplyStocks | null> {
    this.recalling ??= this.scan();
    return this.recalling;
  }

  private async scan(): Promise<SupplyStocks | null> {
    const slot = Math.floor(this.now() / PERSIST_SLOT_MS);
    for (let k = 0; k < RECALL_SLOTS && !this.last; k++) {
      try {
        const v = await lastGood(null, slot - k);
        if (isSupplyStocks(v)) {
          if (!this.last) this.last = v;
          break;
        }
      } catch {
        // a miss (nothing persisted in that slot) or a cache failure: look one slot further back
      }
    }
    return this.last;
  }

  /** Keep a complete reading when it is newer than the one held; persist it when its LEDGER part is
   *  new (so at most once per ledger read). */
  async keep(s: SupplyStocks): Promise<void> {
    const prev = this.last;
    const next = newerStocks(prev, s);
    if (next === prev) return;
    this.last = next;
    if (prev && next.ledgerAt === prev.ledgerAt) return;
    try {
      await lastGood(next, Math.floor(next.ledgerAt / PERSIST_SLOT_MS));
    } catch (e) {
      console.error("supply: the reading was not written to the data cache", e instanceof Error ? e.message : e);
    }
  }
}
