// WHAT A SUPPLY EXPLORER ROW STATES — the heading control's two choices. A leaf (no imports): the
// store holds the pick, so this must not reach the modules that reach the store.

/** WHAT A ROW STATES (user, 2026-12-05: "the explorer is missing the control at the top like in the
 *  other explorers"): its share of the ledger supply, or the same holding as an amount of $DAG. One
 *  reading said two ways — the bar is the share under either. A setting, like `hyperMeasure`. */
export type SupplyMeasure = "share" | "dag";
export const SUPPLY_MEASURE_OPTIONS: readonly { id: SupplyMeasure; label: string; unit: string }[] = [
  { id: "share", label: "Share", unit: "percent of the supply" },
  { id: "dag", label: "Amount", unit: "$DAG" },
];
