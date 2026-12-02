// THE SUPPLY STOCKS, READ FROM THE GLOBAL L0 (measured 2026-12-02). Three endpoints, one reading:
//   GET /dag/total-supply                  -> { ordinal, total }          (datum)
//   GET /dag/circulated-supply             -> { ordinal, circulated }     (datum)
//   GET /delegated-stakes/rewards-info     -> { totalDagAmount, totalDelegatedAmount, epochsPerYear, ... } (datum)
// Every amount is an integer in DATUM (1e8 per $DAG; ~3.95e17 for the total, past 2^53 but exact
// enough for a $DAG figure). Live: total 3.95B, circulated 2.92B, totalDagAmount 4.04B, delegated 1.00B.
//
// ⚠️ ALL OR NOTHING: a reading made of two fresh stocks and one missing one would partition into
// a lie (rule 10), so a failed or malformed read throws and the route answers 503.
import { HOSTS } from "@/src/engine/config";
import type { SupplyStocks } from "@/src/data/supplyStocks";

const DATUM = 1e8;

export type GetJson = (url: string) => Promise<unknown>;

const datum = (v: unknown, what: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`supply: ${what} is not an amount`);
  return v / DATUM;
};
const field = (j: unknown, k: string): unknown => (j && typeof j === "object" ? (j as Record<string, unknown>)[k] : undefined);

export async function readStocks(getJson: GetJson, l0: string = HOSTS.l0, now: () => number = Date.now): Promise<SupplyStocks> {
  const [t, c, r] = await Promise.all([
    getJson(`${l0}/dag/total-supply`),
    getJson(`${l0}/dag/circulated-supply`),
    getJson(`${l0}/delegated-stakes/rewards-info`),
  ]);
  return {
    ledger: datum(field(r, "totalDagAmount"), "totalDagAmount"),
    total: datum(field(t, "total"), "total"),
    circulated: datum(field(c, "circulated"), "circulated"),
    delegated: datum(field(r, "totalDelegatedAmount"), "totalDelegatedAmount"),
    at: now(),
  };
}
