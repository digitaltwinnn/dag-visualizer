// THE STORED READINGS, READ BACK (2026-12-08, split from `stakeSample.ts`): the read side of what the
// path's one sampler writes — the ledger reading (`stake:mainnet:ledger`) and the holder wallets' stake
// (`stake:mainnet:wallets`), their parse, the stored breaker and what the route may serve. The serving
// route `/api/live/supply` imports THIS, never the sampler: the sampler value-imports the gateway to
// L0's rate-limited `/delegated-stakes/*`, and a serving route that could reach the gateway is a
// per-poll read waiting to happen (`delegatedStakesBoundary.test.ts` follows value imports and holds
// every module but the sampler and its cron route out of the gateway's reach).
//
// It imports nothing from the gateway: the gateway imports its breaker's hour and the stake reading's
// shape from here, so the two can never disagree and the import graph stays acyclic
// (`src/data/noImportCycles.test.ts`).
//
// The hashes' fields (`stakeSample.ts` writes them, its header has the design):
//   ledger   reading (JSON { ledger, delegated, excess, at, ordinal? }), tried, _refused — a reading stored before
//            2026-12-09 names `excess` `locked` (the same figure, ledger − that pass's total): read under
//            either name (`storedLedger`), never rewritten
//   wallets  <address> (JSON { staked, accrued, unbonding, at }), tried.<address>, _cycle, _refused
import type { StoredHash } from "../trends/store";
import type { LedgerReading } from "./stocks";

/** How long a 403 or 429 shuts the whole path: the gateway's breaker per instance, and the stored
 *  refusal across every instance (`pathShutUntil`). */
export const BREAKER_MS = 60 * 60_000;

/** The oldest ledger reading the route serves (2026-12-08). The sampler writes one every 10 minutes;
 *  past a day it has stopped, and the reading is ABSENT — the same instrument state as an empty store
 *  (no stocks reading can complete, a 503 where none is held), never a figure dated only in a field
 *  nobody reads. */
export const LEDGER_MAX_AGE_MS = 24 * 3_600_000;

/** One wallet's stake as the L0 states it, in $DAG, and when it was read (ms epoch). */
export type StakeReading = { staked: number; accrued: number; unbonding: number; at: number };

/** The hashes' field names, shared with the sampler that writes them. */
export const FIELD = {
  /** Wallets: `tried.<address>`, when the wallet was last asked. */
  tried: "tried.",
  /** Wallets: when every wanted wallet had first been asked once. */
  cycle: "_cycle",
  /** Either hash: when the path last refused a read of that key. */
  refused: "_refused",
  /** Ledger: the last reading that landed. */
  reading: "reading",
  /** Ledger: when `rewards-info` was last asked. */
  ledgerTried: "tried",
} as const;

/** The stored set, read back: each wallet's last reading, when each was last asked, and the markers. */
export type StoredStakes = {
  readings: Map<string, StakeReading>;
  tried: Map<string, number>;
  /** When the set had first been round (ms epoch); null while its first cycle is still running. */
  cycleAt: number | null;
  refusedAt: number | null;
};

/** The stored ledger reading, read back: the last reading that landed, when it was last asked and
 *  when the path last refused it. */
export type StoredLedger = { reading: LedgerReading | null; triedAt: number | null; refusedAt: number | null };

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** A stored JSON value in either form the client hands back (an object, or the JSON string), as its
 *  numeric fields `keys`; null when it is not an object or any field is not an amount. */
function parsedObject(v: unknown): Record<string, unknown> | null {
  let o: unknown = v;
  if (typeof v === "string") {
    try { o = JSON.parse(v); } catch { return null; }
  }
  return o && typeof o === "object" ? (o as Record<string, unknown>) : null;
}
function parsedReading<K extends string>(v: unknown, keys: readonly K[]): Record<K, number> | null {
  const o = parsedObject(v);
  if (!o) return null;
  const out = {} as Record<K, number>;
  for (const k of keys) {
    const n = num((o as Record<string, unknown>)[k]);
    if (n == null) return null;
    out[k] = n;
  }
  return out;
}

const STAKE_KEYS = ["staked", "accrued", "unbonding", "at"] as const;
const LEDGER_KEYS = ["ledger", "delegated", "excess", "at"] as const;
/** A ledger reading stored before 2026-12-09 named its excess `locked` (it was misread as Locked). */
const LEDGER_KEYS_BEFORE = ["ledger", "delegated", "locked", "at"] as const;

/** A stored ledger reading in either naming, with the global it stands at when the sampler stored one
 *  (`ordinal`, since 2026-12-10; absent on an older reading, and on one whose total came without it). */
function ledgerReading(v: unknown): LedgerReading | null {
  const now = parsedReading(v, LEDGER_KEYS);
  const before = now ? null : parsedReading(v, LEDGER_KEYS_BEFORE);
  const r: LedgerReading | null = now ?? (before ? { ledger: before.ledger, delegated: before.delegated, excess: before.locked, at: before.at } : null);
  if (!r) return null;
  const ordinal = num(parsedObject(v)?.ordinal);
  return ordinal != null && Number.isInteger(ordinal) ? { ...r, ordinal } : r;
}

/** The wallets hash as HGETALL hands it back, parsed. An absent hash is an empty set. */
export function storedStakes(hash: StoredHash | null): StoredStakes {
  const out: StoredStakes = { readings: new Map(), tried: new Map(), cycleAt: null, refusedAt: null };
  for (const [field, v] of Object.entries(hash ?? {})) {
    if (field === FIELD.cycle) out.cycleAt = num(v);
    else if (field === FIELD.refused) out.refusedAt = num(v);
    else if (field.slice(0, FIELD.tried.length) === FIELD.tried) {
      const at = num(v);
      if (at != null) out.tried.set(field.slice(FIELD.tried.length), at);
    } else {
      const r = parsedReading(v, STAKE_KEYS);
      if (r) out.readings.set(field, r);
    }
  }
  return out;
}

/** The ledger hash as HGETALL hands it back, parsed. An absent hash, or a reading that is not one, is
 *  no reading. */
export function storedLedger(hash: StoredHash | null): StoredLedger {
  const h = hash ?? {};
  return { reading: ledgerReading(h[FIELD.reading]), triedAt: num(h[FIELD.ledgerTried]), refusedAt: num(h[FIELD.refused]) };
}

/** Until when the path stands shut by a refusal either key stored (ms epoch), or null when neither
 *  holds it now. */
export function pathShutUntil(refusals: readonly (number | null)[], now: number): number | null {
  const last = Math.max(...refusals.map((r) => r ?? -Infinity));
  return now < last + BREAKER_MS ? last + BREAKER_MS : null;
}

/** What the route serves from a stored set: each wallet's reading once the set has been round, and
 *  nothing before (a partial set is never summed). */
export function servedStakes(s: StoredStakes): { get(address: string): StakeReading | null } {
  return { get: (address) => (s.cycleAt == null ? null : s.readings.get(address) ?? null) };
}

/** Whether a ledger reading dated `at` may still be served at `now`: no older than
 *  `LEDGER_MAX_AGE_MS`. Past it the reading is absent, whether the store or the instance holds it. */
export function ledgerCurrent(at: number, now: number): boolean {
  return now - at <= LEDGER_MAX_AGE_MS;
}
