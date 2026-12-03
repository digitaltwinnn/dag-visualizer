// ⚠️ THE ONE GATEWAY TO L0'S `/delegated-stakes/*` (2026-12-03). That path is rate-limited at the L0
// load balancer's CDN, and the limit is UNKNOWN — do not probe it. Measured twice: on 2026-12-02,
// ~30 per-wallet stake reads every ~55 s drew a CloudFront 403 "Request blocked" on the whole path
// (`rewards-info` included) while `/dag/total-supply` on the same host answered 200; on 2026-12-03 it
// blocked again under gentler pacing (each wallet cached 6 h, 12 stake reads per 15-minute refresh,
// `rewards-info` once a ~55 s supply window, and dev-server restarts resetting the refresh clock).
//
// So EVERY request on that path is made here, and nowhere else (`delegatedStakesBoundary.test.ts`
// holds the literal to this one module), which makes the budget a property of the code rather than
// of each caller's restraint. Per instance:
//   · `rewards-info` (the ledger supply and the delegated total) at most once every
//     `LEDGER_EVERY_MS` (10 minutes), an attempt counting whether it lands or not;
//   · a wallet's stake info (`StakeBook`) cached `STAKE_TTL_MS` (24 hours) across instances; a refresh
//     makes at most `STAKE_BATCH` (2) requests, `STAKE_GAP_MS` (1 s) apart, at most one refresh started
//     per `STAKE_EVERY_MS` (10 minutes), one in flight, and a FRESH instance waits one whole interval
//     before its first (a cold start or a dev restart never bursts);
//   · so at most 6 `rewards-info` and 12 stake requests an hour;
//   · ONE BREAKER for the path: any 403 or 429 from any request here opens it for `BREAKER_MS`
//     (60 minutes), and while it is open nothing on the path is asked at all — the route serves the
//     readings it holds and the stake book does not start. When it closes, one request is allowed;
//     a refusal of that one opens it again.
// Nothing here runs in a request's path except the ledger read, which the stocks pass makes only
// when it is due (`app/api/supply/stocks.ts`); the stake book runs only in `after()`.
import { unstable_cache } from "next/cache";
import { HOSTS } from "@/src/engine/config";

/** `stocks.ts`' `GetJson`, stated here: the gateway is a leaf of the supply modules (they import it,
 *  never the reverse — `src/data/noImportCycles.test.ts`). */
type GetJson = (url: string) => Promise<unknown>;

/** A datum amount, a number or a numeric string, in $DAG; null when it is not one (`wallets.ts`'
 *  `datumOf`, restated for the same reason). */
const datumOf = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n / 1e8 : null;
};

/** How often `rewards-info` may be asked, per instance. */
export const LEDGER_EVERY_MS = 10 * 60_000;
/** How long a 403 or 429 shuts the whole path, per instance. */
export const BREAKER_MS = 60 * 60_000;
/** How long a wallet's stake reading is cached, across instances (its cache bucket). */
export const STAKE_TTL_MS = 24 * 3_600_000;
/** The least time between two stake requests of one refresh. */
export const STAKE_GAP_MS = 1000;
/** The least time between two refresh starts — and how long a fresh instance waits for its first. */
export const STAKE_EVERY_MS = 10 * 60_000;
/** At most this many stake REQUESTS a refresh makes (cache hits are free): a cold book of ~42
 *  wallets fills over about three and a half hours, by design. */
export const STAKE_BATCH = 2;

const LIMITED = /^(403|429) /;

/** The path refused us, or the breaker is open: never a wallet's answer, never cached. */
export class PathRefused extends Error {}

/** One `rewards-info` answer, as L0 sent it, and when it landed (ms epoch). */
export type LedgerBody = { body: unknown; at: number };

export class DelegatedStakes {
  private openUntil = -Infinity;
  private ledgerTriedAt = -Infinity;
  private ledgerRead: Promise<LedgerBody | null> | null = null;

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** When the breaker closes again (ms epoch), or null while it is closed. */
  breakerOpenUntil(): number | null {
    return this.now() < this.openUntil ? this.openUntil : null;
  }

  /** THE one request on the path: refused unasked while the breaker is open; a 403 or 429 opens it. */
  private async request(getJson: GetJson, url: string): Promise<unknown> {
    if (this.breakerOpenUntil() != null) throw new PathRefused(`breaker open until ${new Date(this.openUntil).toISOString()}`);
    try {
      return await getJson(url);
    } catch (e) {
      if (e instanceof Error && LIMITED.test(e.message)) {
        this.openUntil = this.now() + BREAKER_MS;
        console.error(`supply/delegated-stakes: ${e.message.slice(0, 3)}; breaker open for ${BREAKER_MS / 60_000} minutes`);
        throw new PathRefused(e.message);
      }
      throw e;
    }
  }

  /** `rewards-info`, when it is due: null when it is not — asked within `LEDGER_EVERY_MS` (success or
   *  not), the breaker open, or the reading the caller already holds (`heldAt`, e.g. one recalled on
   *  a cold start) younger than the interval. Throws when the read failed. Concurrent callers share
   *  one request. */
  ledgerIfDue(getJson: GetJson, heldAt: number | null, l0: string = HOSTS.l0): Promise<LedgerBody | null> {
    if (this.ledgerRead) return this.ledgerRead;
    const t = this.now();
    if (this.breakerOpenUntil() != null) return Promise.resolve(null);
    if (t - Math.max(this.ledgerTriedAt, heldAt ?? -Infinity) < LEDGER_EVERY_MS) return Promise.resolve(null);
    this.ledgerTriedAt = t;
    const read = this.request(getJson, `${l0}/delegated-stakes/rewards-info`).then((body) => ({ body, at: this.now() }));
    this.ledgerRead = read.finally(() => { this.ledgerRead = null; });
    return this.ledgerRead;
  }

  /** One wallet's stake info, as L0 sent it. Only `StakeBook` asks, under its pacing. */
  stakeInfo(address: string, getJson: GetJson, l0: string = HOSTS.l0): Promise<unknown> {
    return this.request(getJson, `${l0}/delegated-stakes/${address}/info`);
  }
}

/** The instance's one gateway. */
export const delegatedStakes = new DelegatedStakes();

// ---- the stake book ----
//   l0  GET /delegated-stakes/{a}/info
//         -> { address, activeDelegatedStakes: [{ amount, rewardAmount, totalBalance, ... }],
//              pendingWithdrawals: [{ amount, rewardAmount, totalBalance, withdrawalEndEpoch, ... }] }
//            all in datum. Principal = Σ active `amount`; accruing = Σ active `rewardAmount`;
//            unbonding = Σ pending `amount + rewardAmount` (a withdrawal pays both out at its end epoch).
// Stake positions move slowly (a lock is a deliberate act, unbonding takes ~21 days), so they are read
// RARELY AND GENTLY (the pacing above). Each wallet's reading is cached across instances
// (`unstable_cache`, key `stake-info-v2` + the address + the 24-hour bucket, so an entry never goes
// stale-while-revalidating behind our back — a new bucket is a plain miss this loop paces). A refusal
// (403, 429, the breaker) ends the refresh and is never cached; any other failure is cached for the
// bucket as UNREAD (never a zero), so a wallet that keeps failing is asked once a day, not once per
// refresh on every instance. A failed read keeps the wallet's last reading; with none, it is unread.

/** One wallet's stake as the L0 states it, in $DAG, and when it was read (ms epoch). */
export type StakeReading = { staked: number; accrued: number; unbonding: number; at: number };

const obj = (j: unknown): Record<string, unknown> | null => (j && typeof j === "object" ? (j as Record<string, unknown>) : null);

function stakeOf(j: unknown): Omit<StakeReading, "at"> {
  const o = obj(j);
  const active = o?.activeDelegatedStakes, pending = o?.pendingWithdrawals;
  if (!Array.isArray(active) || !Array.isArray(pending)) throw new Error("stake info: malformed");
  const sum = (rows: unknown[], ...keys: string[]) => rows.reduce<number>((a, r) => {
    for (const k of keys) {
      const v = datumOf(obj(r)?.[k]);
      if (v == null) throw new Error(`stake info: ${k} is not an amount`);
      a += v;
    }
    return a;
  }, 0);
  return { staked: sum(active, "amount"), accrued: sum(active, "rewardAmount"), unbonding: sum(pending, "amount", "rewardAmount") };
}

/** A cached stake answer: a reading, or a read that failed (cached as unread for its bucket — never
 *  confused with a measured zero). */
type CachedStake = StakeReading | { unread: true; at: number };

export class StakeBook {
  private readonly held = new Map<string, StakeReading>();
  /** Wallets whose read failed in a bucket: not due again until it turns. */
  private readonly unreadIn = new Map<string, number>();
  private inflight: Promise<void> | null = null;
  /** A fresh book counts as just started: its first refresh waits one whole `STAKE_EVERY_MS`. */
  private lastStart: number;

  constructor(
    private readonly gate: DelegatedStakes = delegatedStakes,
    private readonly now: () => number = () => Date.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    this.lastStart = now();
  }

  /** A wallet's last stake reading, or null. */
  get(address: string): StakeReading | null {
    return this.held.get(address) ?? null;
  }

  /** The wallets among `addresses` with no reading, or one older than `STAKE_TTL_MS`. */
  due(addresses: readonly string[]): string[] {
    const t = this.now();
    const bucket = Math.floor(t / STAKE_TTL_MS);
    return addresses.filter((a) => {
      if (this.unreadIn.get(a) === bucket) return false;
      const h = this.held.get(a);
      return !h || t - h.at >= STAKE_TTL_MS;
    });
  }

  /** Start a refresh of the due wallets, unless one is in flight, one started (or the book was made)
   *  within `STAKE_EVERY_MS`, the path's breaker is open, or none is due; the running refresh's
   *  promise, else null. */
  refresh(addresses: readonly string[], getJson: GetJson, l0: string = HOSTS.l0): Promise<void> | null {
    if (this.inflight) return null;
    const t = this.now();
    if (t - this.lastStart < STAKE_EVERY_MS) return null;
    if (this.gate.breakerOpenUntil() != null) return null;
    const due = this.due(addresses);
    if (!due.length) return null;
    this.lastStart = t;
    this.inflight = this.run(due, getJson, l0).finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private async run(addresses: readonly string[], getJson: GetJson, l0: string): Promise<void> {
    let requested = false, requests = 0;
    for (const a of addresses) {
      if (requests >= STAKE_BATCH) break; // the rest wait for the next refresh
      if (requested) await this.sleep(STAKE_GAP_MS);
      requested = false;
      const bucket = Math.floor(this.now() / STAKE_TTL_MS);
      const read = async (): Promise<CachedStake> => {
        requested = true;
        requests++;
        try {
          return { ...stakeOf(await this.gate.stakeInfo(a, getJson, l0)), at: this.now() };
        } catch (e) {
          if (e instanceof PathRefused) throw e; // a refusal is not this wallet's answer: never cached
          console.error(`supply/stake: ${a} unread`, e instanceof Error ? e.message : "");
          return { unread: true, at: this.now() }; // cached for the bucket: not asked again until it turns
        }
      };
      try {
        const got = await unstable_cache(read, ["stake-info-v2", a, String(bucket)], { revalidate: STAKE_TTL_MS / 1000 })();
        if ("unread" in got) this.unreadIn.set(a, bucket); // the last reading, if any, stands
        else { this.held.set(a, got); this.unreadIn.delete(a); }
      } catch (e) {
        // A refusal ends the refresh; the last reading stands and the next waits its turn.
        console.error(`supply/stake: refresh stopped at ${a}`, e instanceof Error ? e.message : "");
        break;
      }
    }
  }
}

/** The instance's one stake book. */
export const stakeBook = new StakeBook();
