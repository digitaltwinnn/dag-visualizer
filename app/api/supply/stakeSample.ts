// THE PATH'S ONE SAMPLER: THE LEDGER READING AND THE HOLDER WALLETS' STAKE, SAMPLED AND STORED
// (2026-12-03 — user: "can't we schedule this and store it as a complete fact in upstash"; the ledger
// read joined it 2026-12-08 — user: the ledger read moves to the cron). Everything the Supply view reads
// on L0's rate-limited `/delegated-stakes/*` path (`delegatedStakes.ts`) is read HERE, by the production
// cron `/api/supply/stakes/sample` every 10 minutes, and written to Upstash; `/api/live/supply` only
// reads the stored readings. No visitor, preview or dev server asks anything on that path.
//
// THE LEDGER (`stake:mainnet:ledger`, `trends/keys.ts`), one current reading:
//   reading    JSON { ledger, delegated, excess, at, ordinal }   the last reading that landed, in $DAG;
//              `ordinal` the global `/dag/total-supply` answered at (since 2026-12-10; older readings have none)
//   tried      ms epoch   when `rewards-info` was last asked
//   _refused   ms epoch   when the path last refused this read (403 / 429)
// A run asks `rewards-info` once, unless it was asked under `LEDGER_GAP_MS` ago (a re-run or a manual
// hit never doubles the cron's pace), and only after `/dag/total-supply` (an open path) has landed:
// `excess` is the ledger less THAT total (`stocks.ledgerPartOf`). A failed read keeps the last reading.
//
// THE WALLETS (`stake:mainnet:wallets`), one current reading per wallet:
//   <address>        JSON { staked, accrued, unbonding, at }   the last reading that landed, in $DAG
//   tried.<address>  ms epoch                                   when the wallet was last asked
//   _cycle           ms epoch   when every wanted wallet had first been asked once
//   _refused         ms epoch   when the path last refused the sampler (403 / 429)
//
// A RUN first takes its claim (`stake:mainnet:lock`, SET NX, `STAKE_LOCK_TTL_S`; a second run at once
// answers `busy` and asks nothing), then reads the ledger, then the `STAKE_BATCH` (2) wanted wallets
// asked longest ago (never asked first, then in the queue's order), `STAKE_GAP_MS` apart, and writes
// what landed in one transaction.
// A wallet whose read fails keeps its last reading and still takes its turn (`tried.`); a wallet left
// with NO reading is asked again on the next run, in one slot only, so one bad wallet never starves
// the rest. A refusal ends the run, is stored on the key whose read drew it (`_refused`), and either
// key's refusal holds every run for `BREAKER_MS` — the breaker is stored because each cron run may be
// a cold instance (`stakeStore.pathShutUntil` is the one reading of the two).
//
// THE SET IS SERVED ONLY ONCE IT HAS BEEN ROUND (`_cycle`): until then the route hands the partition
// no stake at all and the staked tanks say "reading…", never a partial sum. After that a wallet with no
// reading (a new label, a read that keeps failing) is that group's stated floor, as any failed read is.
// THE READ SIDE (the parse, the stored breaker, what the route serves) is `stakeStore.ts`: the serving
// route imports that, never this module, which reaches the gateway.
import type { TrendsStore } from "../trends/store";
import { stakeLedgerKeyOf, stakeLockKeyOf, stakeWalletsKeyOf } from "../trends/keys";
import { HOSTS } from "@/src/engine/config";
import { PathRefused, STAKE_BATCH, STAKE_GAP_MS, delegatedStakes, type DelegatedStakes, type StakeAmounts } from "./delegatedStakes";
import { FIELD, pathShutUntil, storedLedger, storedStakes, type StakeReading } from "./stakeStore";
import { ledgerPartOf, totalReadOf, type GetJson, type LedgerReading } from "./stocks";

/** The least time between two `rewards-info` reads: under the cron's 10 minutes, so every run reads
 *  one, and a re-run or a manual hit inside it reads none. */
export const LEDGER_GAP_MS = 5 * 60_000;

/** The ledger part as one sampler run reads it: `/dag/total-supply` first (an open path), then
 *  `rewards-info` through the gateway, paired (`ledgerPartOf`). Throws `PathRefused` on a refusal. */
export async function readLedger(
  getJson: GetJson,
  gate: Pick<DelegatedStakes, "ledger"> = delegatedStakes,
  l0: string = HOSTS.l0,
): Promise<Omit<LedgerReading, "at">> {
  const { total, ordinal } = totalReadOf(await getJson(`${l0}/dag/total-supply`));
  // The global the total stands at rides with the reading (2026-12-10): the issued amount compounds
  // back from ITS epoch, not the tip's — the ledger is read every 10 minutes and the tip may be an hour on.
  return { ...ledgerPartOf(await gate.ledger(getJson, l0), total), ...(ordinal != null ? { ordinal } : {}) };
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

/** The run's claim's expiry (`stake:mainnet:lock`, SET NX): above the cron route's `maxDuration` (60 s),
 *  so a run is always over before its claim can lapse and be taken by the next — the condition the
 *  store's unconditional release needs (`trends/store.ts` `releaseLock`) — and short enough that a run
 *  killed before its release holds the next for two minutes at most, never a 10-minute turn. */
export const STAKE_LOCK_TTL_S = 120;

export type StakeSampleResult =
  | { state: "busy" }
  | { state: "held"; until: number }
  | { state: "ran"; ledger: "read" | "failed" | "refused" | "recent"; read: number; failed: number; refused: boolean; wanted: number; cycle: boolean };

type SampleDeps = {
  wanted: readonly string[];
  complete: boolean;
  store: Pick<TrendsStore, "hgetall" | "applyWrites" | "acquireLock" | "releaseLock">;
  readLedger: () => Promise<Omit<LedgerReading, "at">>;
  read: (address: string) => Promise<StakeAmounts>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

/** One sampler run (above). `complete` says the wanted list is whole (the labels were read): a short
 *  list never closes the first cycle. THE RUN IS CLAIMED FIRST (2026-12-08): it reads its gaps from the
 *  store at the start and writes at the end, so two runs at once would both find the same wallets due
 *  and double the requests on the rate-limited path. A run that cannot take the claim
 *  (`stakeLockKeyOf`, SET NX, `STAKE_LOCK_TTL_S`) reads nothing and answers `busy`. */
export async function runStakeSample(d: SampleDeps): Promise<StakeSampleResult> {
  const lock = stakeLockKeyOf();
  if (!(await d.store.acquireLock(lock, STAKE_LOCK_TTL_S))) return { state: "busy" };
  try {
    return await sampleClaimed(d);
  } finally {
    // A release that fails leaves the claim to its expiry: the run's own result still stands.
    await d.store.releaseLock(lock).catch((e) => console.error("supply/stake: claim not released", e instanceof Error ? e.message : ""));
  }
}

async function sampleClaimed(d: SampleDeps): Promise<StakeSampleResult> {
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
      ledgerMap[FIELD.reading] = JSON.stringify({ ...got, at: d.now() } satisfies LedgerReading);
      ledger = "read";
    } catch (e) {
      if (e instanceof PathRefused) {
        ledgerMap[FIELD.refused] = d.now();
        refused = true;
        ledger = "refused";
      } else {
        console.error("supply/ledger: unread", e instanceof Error ? e.message : "");
        ledger = "failed";
      }
    }
    // A refusal is not the ledger's answer: like a wallet's, it leaves `tried` where it was.
    if (!refused) ledgerMap[FIELD.ledgerTried] = d.now();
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
        map[FIELD.refused] = d.now();
        refused = true;
        break;
      }
      console.error(`supply/stake: ${address} unread`, e instanceof Error ? e.message : "");
      failed++;
    }
    map[`${FIELD.tried}${address}`] = d.now();
    tried.set(address, d.now());
  }
  const cycle = stored.cycleAt != null || (d.complete && d.wanted.length > 0 && d.wanted.every((a) => tried.has(a)));
  if (cycle && stored.cycleAt == null) map[FIELD.cycle] = d.now();
  await d.store.applyWrites([{ key: ledgerKey, map: ledgerMap, ttlS: null }, { key, map, ttlS: null }]);
  return { state: "ran", ledger, read, failed, refused, wanted: new Set(d.wanted).size, cycle };
}
