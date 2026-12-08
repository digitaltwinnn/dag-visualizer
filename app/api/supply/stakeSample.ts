// THE PATH'S ONE SAMPLER: THE LEDGER READING AND THE HOLDER WALLETS' STAKE, SAMPLED AND STORED
// (2026-12-03 — user: "can't we schedule this and store it as a complete fact in upstash"; the ledger
// read joined it 2026-12-08 — user: the ledger read moves to the cron). Everything the Supply view reads
// on L0's rate-limited `/delegated-stakes/*` path (`delegatedStakes.ts`) is read HERE, by the production
// cron `/api/supply/stakes/sample` every 10 minutes, and written to Upstash; `/api/live/supply` only
// reads the stored readings. No visitor, preview or dev server asks anything on that path.
//
// THE LEDGER (`stake:mainnet:ledger`, `trends/keys.ts`), one current reading:
//   reading    JSON { ledger, delegated, locked, at }   the last reading that landed, in $DAG
//   tried      ms epoch   when `rewards-info` was last asked
//   _refused   ms epoch   when the path last refused this read (403 / 429)
// A run asks `rewards-info` once, unless it was asked under `LEDGER_GAP_MS` ago (a re-run or a manual
// hit never doubles the cron's pace), and only after `/dag/total-supply` (an open path) has landed:
// `locked` is the ledger less THAT total (`stocks.ledgerPartOf`). A failed read keeps the last reading.
//
// THE WALLETS (`stake:mainnet:wallets`), one current reading per wallet:
//   <address>        JSON { staked, accrued, unbonding, at }   the last reading that landed, in $DAG
//   tried.<address>  ms epoch                                   when the wallet was last asked
//   _cycle           ms epoch   when every wanted wallet had first been asked once
//   _refused         ms epoch   when the path last refused the sampler (403 / 429)
//
// A RUN reads the ledger, then the `STAKE_BATCH` (2) wanted wallets asked longest ago (never asked
// first, then in the queue's order), `STAKE_GAP_MS` apart, and writes what landed in one transaction.
// A wallet whose read fails keeps its last reading and still takes its turn (`tried.`); a wallet left
// with NO reading is asked again on the next run, in one slot only, so one bad wallet never starves
// the rest. A refusal ends the run, is stored on the key whose read drew it (`_refused`), and either
// key's refusal holds every run for `BREAKER_MS` — the breaker is stored because each cron run may be
// a cold instance (`pathShutUntil` is the one reading of the two).
//
// THE SET IS SERVED ONLY ONCE IT HAS BEEN ROUND (`_cycle`): until then the route hands the partition
// no stake at all and the staked tanks say "reading…", never a partial sum. After that a wallet with no
// reading (a new label, a read that keeps failing) is that group's stated floor, as any failed read is.
import type { StoredHash, TrendsStore } from "../trends/store";
import { stakeLedgerKeyOf, stakeWalletsKeyOf } from "../trends/keys";
import { HOSTS } from "@/src/engine/config";
import { BREAKER_MS, PathRefused, STAKE_BATCH, STAKE_GAP_MS, delegatedStakes, type DelegatedStakes, type StakeAmounts, type StakeReading } from "./delegatedStakes";
import { ledgerPartOf, totalOf, type GetJson, type LedgerReading } from "./stocks";

const TRIED = "tried.";
const CYCLE = "_cycle";
const REFUSED = "_refused";
const READING = "reading";
const LEDGER_TRIED = "tried";

/** The least time between two `rewards-info` reads: under the cron's 10 minutes, so every run reads
 *  one, and a re-run or a manual hit inside it reads none. */
export const LEDGER_GAP_MS = 5 * 60_000;

/** The stored set, read back: each wallet's last reading, when each was last asked, and the markers. */
export type StoredStakes = {
  readings: Map<string, StakeReading>;
  tried: Map<string, number>;
  /** When the set had first been round (ms epoch); null while its first cycle is still running. */
  cycleAt: number | null;
  refusedAt: number | null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** A stored reading in either form the client hands back (an object, or the JSON string). */
function readingOf(v: unknown): StakeReading | null {
  let o: unknown = v;
  if (typeof v === "string") {
    try { o = JSON.parse(v); } catch { return null; }
  }
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  const staked = num(r.staked), accrued = num(r.accrued), unbonding = num(r.unbonding), at = num(r.at);
  return staked == null || accrued == null || unbonding == null || at == null ? null : { staked, accrued, unbonding, at };
}

/** The hash as HGETALL hands it back, parsed. An absent hash is an empty set. */
export function storedStakes(hash: StoredHash | null): StoredStakes {
  const out: StoredStakes = { readings: new Map(), tried: new Map(), cycleAt: null, refusedAt: null };
  for (const [field, v] of Object.entries(hash ?? {})) {
    if (field === CYCLE) out.cycleAt = num(v);
    else if (field === REFUSED) out.refusedAt = num(v);
    else if (field.slice(0, TRIED.length) === TRIED) {
      const at = num(v);
      if (at != null) out.tried.set(field.slice(TRIED.length), at);
    } else {
      const r = readingOf(v);
      if (r) out.readings.set(field, r);
    }
  }
  return out;
}

/** The stored ledger reading, read back: the last reading that landed, when it was last asked and
 *  when the path last refused it. */
export type StoredLedger = { reading: LedgerReading | null; triedAt: number | null; refusedAt: number | null };

/** The ledger hash as HGETALL hands it back, parsed. An absent hash, or a reading that is not one, is
 *  no reading. */
export function storedLedger(hash: StoredHash | null): StoredLedger {
  const h = hash ?? {};
  let o: unknown = h[READING];
  if (typeof o === "string") {
    try { o = JSON.parse(o); } catch { o = null; }
  }
  const r = o && typeof o === "object" ? (o as Record<string, unknown>) : {};
  const ledger = num(r.ledger), delegated = num(r.delegated), locked = num(r.locked), at = num(r.at);
  const reading = ledger == null || delegated == null || locked == null || at == null ? null : { ledger, delegated, locked, at };
  return { reading, triedAt: num(h[LEDGER_TRIED]), refusedAt: num(h[REFUSED]) };
}

/** Until when the path stands shut by a refusal either key stored (ms epoch), or null when neither
 *  holds it now. */
export function pathShutUntil(refusals: readonly (number | null)[], now: number): number | null {
  const last = Math.max(...refusals.map((r) => r ?? -Infinity));
  return now < last + BREAKER_MS ? last + BREAKER_MS : null;
}

/** The ledger part as one sampler run reads it: `/dag/total-supply` first (an open path), then
 *  `rewards-info` through the gateway, paired (`ledgerPartOf`). Throws `PathRefused` on a refusal. */
export async function readLedger(
  getJson: GetJson,
  gate: Pick<DelegatedStakes, "ledger"> = delegatedStakes,
  l0: string = HOSTS.l0,
): Promise<Omit<LedgerReading, "at">> {
  const total = totalOf(await getJson(`${l0}/dag/total-supply`));
  return ledgerPartOf(await gate.ledger(getJson, l0), total);
}

/** The wallets a run asks: the `n` wanted ones asked longest ago, a never-asked wallet first, ties in
 *  the queue's own order. ONE slot goes first to a wallet that was asked and has no reading (`unread`,
 *  the one asked longest ago): a read that timed out is asked again on the next run instead of a whole
 *  round later, and it takes one slot only, so a wallet that keeps failing never stops the round. */
export function dueWallets(
  wanted: readonly string[],
  tried: ReadonlyMap<string, number>,
  n: number = STAKE_BATCH,
  unread: (address: string) => boolean = () => false,
): string[] {
  const queue = [...new Set(wanted)]
    .map((address, i) => ({ address, i, at: tried.get(address) ?? -Infinity }))
    .sort((a, b) => a.at - b.at || a.i - b.i)
    .map((w) => w.address);
  const retry = queue.find((a) => tried.has(a) && unread(a));
  return (retry == null ? queue : [retry, ...queue.filter((a) => a !== retry)]).slice(0, n);
}

/** What the route serves from a stored set: each wallet's reading once the set has been round, and
 *  nothing before (a partial set is never summed). */
export function servedStakes(s: StoredStakes): { get(address: string): StakeReading | null } {
  return { get: (address) => (s.cycleAt == null ? null : s.readings.get(address) ?? null) };
}

export type StakeSampleResult =
  | { state: "held"; until: number }
  | { state: "ran"; ledger: "read" | "failed" | "refused" | "recent"; read: number; failed: number; refused: boolean; wanted: number; cycle: boolean };

/** One sampler run (above). `complete` says the wanted list is whole (the labels were read): a short
 *  list never closes the first cycle. */
export async function runStakeSample(d: {
  wanted: readonly string[];
  complete: boolean;
  store: Pick<TrendsStore, "hgetall" | "applyWrites">;
  readLedger: () => Promise<Omit<LedgerReading, "at">>;
  read: (address: string) => Promise<StakeAmounts>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}): Promise<StakeSampleResult> {
  const key = stakeWalletsKeyOf();
  const ledgerKey = stakeLedgerKeyOf();
  const [stored, ledgerStored] = await Promise.all([d.store.hgetall(key).then(storedStakes), d.store.hgetall(ledgerKey).then(storedLedger)]);
  const shut = pathShutUntil([stored.refusedAt, ledgerStored.refusedAt], d.now());
  if (shut != null) return { state: "held", until: shut };

  const ledgerMap: Record<string, string | number> = {};
  let ledger: Extract<StakeSampleResult, { state: "ran" }>["ledger"] = "recent";
  let refused = false;
  if (ledgerStored.triedAt == null || d.now() - ledgerStored.triedAt >= LEDGER_GAP_MS) {
    try {
      const got = await d.readLedger();
      ledgerMap[READING] = JSON.stringify({ ...got, at: d.now() } satisfies LedgerReading);
      ledger = "read";
    } catch (e) {
      if (e instanceof PathRefused) {
        ledgerMap[REFUSED] = d.now();
        refused = true;
        ledger = "refused";
      } else {
        console.error("supply/ledger: unread", e instanceof Error ? e.message : "");
        ledger = "failed";
      }
    }
    // A refusal is not the ledger's answer: like a wallet's, it leaves `tried` where it was.
    if (!refused) ledgerMap[LEDGER_TRIED] = d.now();
  }

  const map: Record<string, string | number> = {};
  const tried = new Map(stored.tried);
  let read = 0, failed = 0, asked = 0;
  for (const address of refused ? [] : dueWallets(d.wanted, stored.tried, STAKE_BATCH, (a) => !stored.readings.has(a))) {
    if (asked++) await d.sleep(STAKE_GAP_MS);
    try {
      const got = await d.read(address);
      map[address] = JSON.stringify({ ...got, at: d.now() } satisfies StakeReading);
      read++;
    } catch (e) {
      if (e instanceof PathRefused) {
        // Not this wallet's answer: it keeps its turn, and every run holds for the breaker's hour.
        map[REFUSED] = d.now();
        refused = true;
        break;
      }
      console.error(`supply/stake: ${address} unread`, e instanceof Error ? e.message : "");
      failed++;
    }
    map[`${TRIED}${address}`] = d.now();
    tried.set(address, d.now());
  }
  const cycle = stored.cycleAt != null || (d.complete && d.wanted.length > 0 && d.wanted.every((a) => tried.has(a)));
  if (cycle && stored.cycleAt == null) map[CYCLE] = d.now();
  await d.store.applyWrites([{ key: ledgerKey, map: ledgerMap, ttlS: null }, { key, map, ttlS: null }]);
  return { state: "ran", ledger, read, failed, refused, wanted: new Set(d.wanted).size, cycle };
}
