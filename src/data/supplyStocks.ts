// THE SUPPLY VIEW'S STOCKS — the four readings of the ledger the three planes are cut from, and
// the one partition that cuts them. Pure: the server read lives in `app/api/supply/stocks.ts`.
//
// All in $DAG (the L0 answers in datum, 1e8 per $DAG; the conversion is the server's).
//   ledger     — every $DAG the ledger holds, staked or not (`totalDagAmount`)
//   total      — the protocol's total supply (`total`)
//   circulated — the supply that is liquid (`circulated`)
//   delegated  — the $DAG delegated to validators (`totalDelegatedAmount`)
//   at         — ms epoch the four were read
export type SupplyStocks = { ledger: number; total: number; circulated: number; delegated: number; at: number };

/** The three planes the ledger is cut into. They sum to `ledger` whenever the readings agree. */
export type StockPlanes = { liquid: number; staked: number; locked: number };

/** Cut the ledger once: liquid is the circulating supply, staked is what the total holds beyond
 *  it, and locked is the ledger's excess over the total — the $DAG the protocol itself holds out
 *  of supply. Readings taken a moment apart can disagree; then staked clamps at 0 rather than
 *  going negative (and likewise locked), and the planes simply stop summing to the ledger. */
export function stockPlanes(s: SupplyStocks): StockPlanes {
  return {
    liquid: s.circulated,
    staked: Math.max(0, s.total - s.circulated),
    locked: Math.max(0, s.ledger - s.total),
  };
}
