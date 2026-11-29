// The SHAPE of a decoded payload — one row per record KIND, with how many of that kind the
// snapshot carried (user, 2026-08-09: "for data- and state-tab for sure we can come with a more
// uniform approach"). The raw layer's state lane already opens with a shape table, because the
// server computes it (`decodeChannel.shapeOf` → `stateKeys`); the data lane had nothing but a naked
// JSON tree, because its records ride as ONE serialized array. This is that missing read, so both
// payload lanes present identically: a small shape table first, the raw tree behind a disclosure.
//
// It is deliberately MECHANICAL — every kind label is read off the record's own keys, never
// inferred from a schema we don't have (rule 10). A single top-level key IS the record's name in
// the wrapper idiom mainnet actually uses (`{"MetagraphBatchMessage":{…}}`, verified live); a flat
// multi-field record has no name, so its own field list stands in as its signature; anything that
// isn't an object is named by its JSON type.

/** The two payload lanes' words. ONE home, because the same two reads are disclosed at two
 *  levels — as SECTIONS on the metagraph-snapshot card (the shape) and as LANES in the raw
 *  layer's channel pane (the payload) — and a card whose sections disagreed with the pane's tabs
 *  would read as two different subjects rather than one subject twice. `State` is the accumulated
 *  on-chain state, `Data blocks` is what THIS snapshot's data blocks carried. (Their hover titles — the size
 *  distinction between decoded content and the anchored KB — went with the tooltips, 2026-10-08.) */
export const PAYLOAD_LANES = {
  state: { name: "State" },
  // "Data blocks" since 2026-11-19 (user: the tab holds the snapshot's data blocks and the updates in
  // them, the same subject the Data blocks register is named for).
  data: { name: "Data blocks" },
  // The currency layer's lane (user, 2026-11-29, option 3 of `three-questions` C: "shouldn't there be a
  // transactions tab as well when they run cL1 nodes in the network?"): the card's tab; the raw pane
  // keeps its State and Data lanes.
  transactions: { name: "Transactions" },
} as const;

/** One payload tab of the metagraph snapshot card. */
export type PayloadTab = "state" | "transactions" | "data";

/** THE CARD'S TABS, ONE PER LAYER THE NETWORK RUNS (option 3 of `three-questions` C): State always,
 *  Transactions where it declares a currency layer (cL1), Data blocks where it declares a data layer
 *  (dL1), in the flow switch's order. Nothing declared is UNKNOWN, never a guessed absence
 *  (`viewPolicy.registerRuns`' rule): every tab stands. */
export function payloadTabs(layers: readonly string[] | null | undefined): PayloadTab[] {
  const known = !!layers && layers.length > 0;
  const out: PayloadTab[] = ["state"];
  if (!known || layers!.includes("cl1")) out.push("transactions");
  if (!known || layers!.includes("dl1")) out.push("data");
  return out;
}

/** WHAT EACH LANE IS, ONE SENTENCE AT ITS TOP (user, 2026-11-19: "explain to me in more simple terms,
 *  I feel we need to clarify this in our app as well"). A snapshot's data blocks are the new data it
 *  received this round; its state is the metagraph's own record, written into the snapshot after
 *  processing that data — and, where the metagraph keeps a larger record off chain, a fingerprint of it
 *  (`STATE_PROOF_LABEL`). Said the same on the card's tabs and the raw pane's lanes. */
export const STATE_LANE_LEAD = "The metagraph's own record, saved in this snapshot after processing the new data";
/** The state proof's name where it is shown, in the State lane under the record. */
export const STATE_PROOF_LABEL = "Proof of the off-chain record";
/** THE DATA AND TRANSACTIONS LANES SAY WHAT THEY ARE, AS THE STATE LANE DOES (user, 2026-11-29: the
 *  Data blocks tab's long sentence "basically just repeats what's already shown. Unlike state, which has
 *  an explanatory text and then the facts as rows"). One sentence each, the same on the card's tabs and
 *  the raw pane's lanes; the figures are the lane's ROWS (`dataLaneRows`, `transactionsLaneRows`). */
export const DATA_LANE_LEAD = "The new data this snapshot received, from its data layer (dL1)";
export const TRANSACTIONS_LANE_LEAD = "The transfers this snapshot accepted, from its currency layer (cL1)";

export interface LaneRow {
  name: string;
  value: string;
}

/** The Data blocks lane's figures, from the read that fills the lane. An unknown count (the read has
 *  not landed, or a block could not be decoded) is left out, never a guessed 0 (rule 10). */
export function dataLaneRows(updates: number | null | undefined, blocks: number | null | undefined): LaneRow[] {
  if (blocks == null) return [];
  const out: LaneRow[] = [{ name: "Data blocks", value: blocks.toLocaleString("en-US") }];
  if (updates != null && blocks > 0) out.push({ name: "Updates", value: updates.toLocaleString("en-US") });
  return out;
}

/** The Transactions lane's figures: the blocks once the snapshot's exact read counts them, the transfers
 *  and what they moved once the blocks are read (`moved` already in the chain's own unit). */
export function transactionsLaneRows(blocks: number | null | undefined, read: { transfers: number; moved: string } | null): LaneRow[] {
  if (blocks == null) return [];
  const out: LaneRow[] = [{ name: "Blocks", value: blocks.toLocaleString("en-US") }];
  if (read && blocks > 0) out.push({ name: "Transfers", value: read.transfers.toLocaleString("en-US") }, { name: "Moved", value: read.moved });
  return out;
}

/** A decoded payload string → a tree-renderable value, tolerating an undecodable one (which
 *  renders as a single string value rather than being hidden). */
export function parsePayload(s: string | undefined): unknown {
  if (!s) return null;
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return s;
  }
}

/** One record's kind: its wrapper name, its field signature, or its JSON type. */
export function kindOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v !== "object") return typeof v;
  const keys = Object.keys(v as object);
  if (keys.length === 0) return "{}";
  return keys.length === 1 ? keys[0] : keys.join(" · ");
}

/** Group a decoded payload's records by kind, in order of first appearance (so the table is
 *  deterministic and reads in payload order). A non-array payload counts as one record — the whole
 *  value — rather than being hidden.
 *
 *  `fields` carries a flat record's signature as STRUCTURE (user, 2026-08-13 — the joined
 *  "attribute · attribute · …" string read as one unparseable token): the field names of a
 *  multi-field record, in the record's own order, so the UI can render a schema as discrete
 *  tokens. Null for everything whose kind is already one word — a wrapper name, a JSON type. */
export function payloadKinds(v: unknown): { kind: string; fields: string[] | null; count: number }[] {
  const items = Array.isArray(v) ? v : v == null ? [] : [v];
  const byKind = new Map<string, { fields: string[] | null; count: number }>();
  for (const it of items) {
    const k = kindOf(it);
    const g = byKind.get(k);
    if (g) g.count++;
    else {
      const keys = it !== null && typeof it === "object" && !Array.isArray(it) ? Object.keys(it as object) : [];
      byKind.set(k, { fields: keys.length > 1 ? keys : null, count: 1 });
    }
  }
  return [...byKind].map(([kind, g]) => ({ kind, fields: g.fields, count: g.count }));
}

/** The STATE's schema, one level down (user, 2026-08-14 — DOR's `updates` key is only the
 *  PARENT of the real record schema, so the state table read `updates · 13` while the data lane
 *  showed the actual fields of sibling-shaped records). Per top-level key: its record count
 *  (shapeOf's own units — array length, map size, scalar 1) and the KINDS of the records under
 *  it, read mechanically off the values exactly as `payloadKinds` reads a payload — a keyed map's
 *  records are its values, an array's its items, and a scalar has no records to describe. Never
 *  an inferred schema (rule 10): every chip is a field name a real record carries. */
export function stateSchema(
  state: unknown,
): { key: string; count: number; kinds: { kind: string; fields: string[] | null; count: number }[] }[] {
  if (!state || typeof state !== "object" || Array.isArray(state)) return [];
  return Object.entries(state as Record<string, unknown>).map(([key, v]) => {
    const count = Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v as object).length : v == null ? 0 : 1;
    const items = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as object) : [];
    return { key, count, kinds: items.length ? unifyFieldKinds(payloadKinds(items)) : [] };
  });
}

/** MERGE the field-signature kinds into ONE schema row (user, 2026-08-14 — records differing by
 *  an optional field counted as distinct kinds, so the lane repeated near-identical chip rows).
 *  Fields union in first-appearance order, counts sum; a chip then reads "a field records carry"
 *  (some optionally), which is what a schema line claims. Kinds that are NOT field signatures —
 *  a wrapper name, a JSON type — stay their own rows: merging distinct record TYPES would mush
 *  real structure, and the union takes the position of the first field kind. */
export function unifyFieldKinds(
  kinds: { kind: string; fields: string[] | null; count: number }[],
): { kind: string; fields: string[] | null; count: number }[] {
  const fieldKinds = kinds.filter((k) => k.fields != null);
  if (fieldKinds.length <= 1) return kinds;
  const fields: string[] = [];
  for (const k of fieldKinds) for (const f of k.fields!) if (!fields.includes(f)) fields.push(f);
  const merged = { kind: fields.join(" · "), fields, count: fieldKinds.reduce((s, k) => s + k.count, 0) };
  let placed = false;
  const out: typeof kinds = [];
  for (const k of kinds) {
    if (k.fields != null) {
      if (!placed) { out.push(merged); placed = true; }
    } else out.push(k);
  }
  return out;
}
