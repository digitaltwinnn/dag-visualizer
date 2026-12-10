// THE SUPPLY STOCKS, READ FROM THE GLOBAL L0 (measured 2026-12-02). Three endpoints:
//   GET /dag/total-supply          -> { ordinal, total }                                     (datum)
//   GET /dag/circulated-supply     -> { ordinal, circulated }                                (datum)
//   the ledger's `rewards-info`    -> { totalDagAmount, totalDelegatedAmount, epochsPerYear, ... } (datum)
// Every amount is an integer in DATUM (1e8 per $DAG; ~3.95e17 for the total, past 2^53 but exact
// enough for a $DAG figure). Live: total 3.95B, circulated 2.92B, totalDagAmount 4.04B, delegated 1.00B.
//
// TWO PASSES OF DIFFERENT AGES. The ledger figure rides L0's rate-limited `/delegated-stakes/*` path,
// so NO serving instance asks for it (2026-12-08 — user: the ledger read moves to the cron): the
// 10-minute sampler reads it with that run's total and stores it (`stakeSample.ts`, `ledgerPartOf`
// below takes the pair), and the route hands `readStocks` the stored reading. Total and circulated
// are read here on every pass. A pass is COMPLETE when total and circulated landed and a stored
// ledger reading stands. `excess` is taken in the ledger's own pass (ledger − THAT pass's total) and
// carried as a value; it is NOT Locked — the locked set's holdings plus the pending withdrawals' rewards
// and a little escrow (`src/data/supplyStocks.ts` says what it holds and how it is cut). A pass that cannot complete throws; the
// route then serves the last complete reading the instance holds (`StocksHold`), dated.
import { HOSTS } from "@/src/engine/config";
import { newerStocks, type SupplyStocks } from "@/src/data/supplyStocks";

const DATUM = 1e8;

export type GetJson = (url: string) => Promise<unknown>;

/** The ledger part of a stocks reading: what the sampler stores, and when `rewards-info` landed.
 *  `ordinal` (2026-12-10) is the global `/dag/total-supply` answered AT in the same pass — the global
 *  the figure stands at — stored with the reading; a reading stored before it has none. The live route resolves
 *  it to its epoch from the block explorer (`ledgerEpochOf`) and serves that as `SupplyStocks.ledgerEpoch`,
 *  what the issued amount compounds back from (`supplyMonth.monthIssued`); the epoch is never stored. */
export type LedgerReading = Pick<SupplyStocks, "ledger" | "delegated" | "excess"> & { at: number; ordinal?: number };

const datum = (v: unknown, what: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`supply: ${what} is not an amount`);
  return v / DATUM;
};
const field = (j: unknown, k: string): unknown => (j && typeof j === "object" ? (j as Record<string, unknown>)[k] : undefined);

/** The total supply in $DAG, from a `/dag/total-supply` answer. Throws on a body that is not one. */
export function totalOf(body: unknown): number {
  return datum(field(body, "total"), "total");
}

/** The total AND the global it was answered at (`ordinal`; null when the body carries none — the total
 *  still reads, the figure is then dated by time alone). */
export function totalReadOf(body: unknown): { total: number; ordinal: number | null } {
  const o = field(body, "ordinal");
  return { total: totalOf(body), ordinal: typeof o === "number" && Number.isInteger(o) && o >= 0 ? o : null };
}

/** The ledger part from a `rewards-info` answer and the total read IN THE SAME PASS — `excess` is the
 *  ledger's excess over that total, the only pairing that does not drift. Throws on a body that is
 *  not a reading. */
export function ledgerPartOf(rewards: unknown, total: number): Omit<LedgerReading, "at"> {
  const ledger = datum(field(rewards, "totalDagAmount"), "totalDagAmount");
  const delegated = datum(field(rewards, "totalDelegatedAmount"), "totalDelegatedAmount");
  return { ledger, delegated, excess: Math.max(0, ledger - total) };
}

/** One complete stocks reading: this pass's total and circulated, and the stored ledger part. Throws
 *  when total or circulated failed, or when no ledger reading is stored yet. */
export async function readStocks(
  getJson: GetJson,
  ledger: LedgerReading | null,
  l0: string = HOSTS.l0,
  now: () => number = Date.now,
): Promise<SupplyStocks> {
  // No ledger reading, no complete pass: an empty store spends no L0 read.
  if (!ledger) throw new Error("supply: no ledger reading stored yet");
  const [t, c] = await Promise.all([getJson(`${l0}/dag/total-supply`), getJson(`${l0}/dag/circulated-supply`)]);
  const total = totalOf(t);
  const circulated = datum(field(c, "circulated"), "circulated");
  return { ledger: ledger.ledger, delegated: ledger.delegated, excess: ledger.excess, ledgerAt: ledger.at, total, circulated, at: now() };
}

/** The instance's last COMPLETE stocks reading, kept part by part (`newerStocks`): an older answer
 *  moves nothing. In memory only — the ledger part lives in the store, so a cold start completes as
 *  soon as total and circulated land. */
export class StocksHold {
  private last: SupplyStocks | null = null;

  /** The reading held, or null. */
  held(): SupplyStocks | null {
    return this.last;
  }

  /** Keep a complete reading when either part is newer than the one held. */
  keep(s: SupplyStocks): void {
    this.last = newerStocks(this.last, s);
  }
}
