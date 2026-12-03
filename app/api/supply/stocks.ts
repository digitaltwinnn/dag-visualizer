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
// THE LAST COMPLETE READING OUTLIVES THE INSTANCE (`StocksHold`): it is kept in memory, and written
// once an hour to the data cache (`unstable_cache`, key `supply-stocks-last-v1` + the hour), so a cold
// start recalls the current or the previous hour's — a reading up to two hours old, honestly dated —
// rather than answering 503 while the ledger's path is shut. `unstable_cache` is a read-through cache
// with no plain write, so ONE function both reads and writes: given no value it throws (a miss caches
// nothing), given one it returns it (stored on a miss; a hit answers the stored one and keeps it).
// Its source text is part of the key, which is why it is one closure and not a reader and a writer.
import { unstable_cache } from "next/cache";
import { HOSTS } from "@/src/engine/config";
import { isSupplyStocks, newerStocks, type SupplyStocks } from "@/src/data/supplyStocks";
import { delegatedStakes, type DelegatedStakes } from "./delegatedStakes";

const DATUM = 1e8;
const HOUR_MS = 3_600_000;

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

const lastGood = (value: SupplyStocks | null, hour: number): Promise<SupplyStocks> =>
  unstable_cache(
    async () => {
      if (!value) throw new Error("supply: no held reading in this hour");
      return value;
    },
    ["supply-stocks-last-v1", String(hour)],
    { revalidate: 3 * 3600 },
  )();

/** The instance's last COMPLETE stocks reading, and its copy in the data cache for a cold start. */
export class StocksHold {
  private last: SupplyStocks | null = null;
  private recalled = false;
  private writtenHour = -1;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The reading held, or null. */
  held(): SupplyStocks | null {
    return this.last;
  }

  /** On a cold instance, once: the current or the previous hour's reading from the data cache. */
  async recall(): Promise<SupplyStocks | null> {
    if (this.last || this.recalled) return this.last;
    this.recalled = true;
    const hour = Math.floor(this.now() / HOUR_MS);
    for (const h of [hour, hour - 1]) {
      try {
        const v = await lastGood(null, h);
        if (isSupplyStocks(v)) {
          if (!this.last) this.last = v;
          break;
        }
      } catch {
        // a miss: nothing cached for that hour
      }
    }
    return this.last;
  }

  /** Keep a complete reading when it is newer than the one held, and write it to the data cache once
   *  an hour per instance (the first written in an hour stands there). */
  async keep(s: SupplyStocks): Promise<void> {
    const next = newerStocks(this.last, s);
    if (next === this.last) return;
    this.last = next;
    const hour = Math.floor(this.now() / HOUR_MS);
    if (hour === this.writtenHour) return;
    this.writtenHour = hour;
    try {
      await lastGood(next, hour);
    } catch (e) {
      console.error("supply: the reading was not written to the data cache", e instanceof Error ? e.message : e);
    }
  }
}
