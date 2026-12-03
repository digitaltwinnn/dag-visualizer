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
//   · a wallet's stake info is asked ONLY by the stake sampler (`stakeSample.ts`, behind the
//     production cron `/api/supply/stakes/sample`): 2 wallets a run, 1 s apart, a run every 10 minutes, the readings stored in Upstash (`stake:mainnet:wallets`). No instance that
//     serves a visitor asks for a wallet's stake at all — the route reads the stored set;
//   · so at most 6 `rewards-info` an hour per instance, and 12 stake requests an hour IN ALL;
//   · ONE BREAKER for the path: any 403 or 429 from any request here opens it for `BREAKER_MS`
//     (60 minutes), and while it is open nothing on the path is asked at all — the route serves the
//     readings it holds and the sampler reads nothing. When it closes, one request is allowed; a
//     refusal of that one opens it again. The breaker is per instance; the SAMPLER'S is stored
//     beside its readings (`stakeSample.ts`), since each of its runs may be a cold instance.
// Nothing here runs in a visitor's request path except the ledger read, which the stocks pass makes
// only when it is due (`app/api/supply/stocks.ts`).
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
/** The least time between two stake requests of one sampler run. */
export const STAKE_GAP_MS = 1000;
/** At most this many stake requests a sampler run makes: a set of ~42 wallets is read round in about
 *  three and a half hours at a run every 10 minutes. */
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

  /** Shut the path as a refusal at `refusedAt` (ms epoch) would have: the stake sampler's breaker is
   *  STORED (its instances are cold each run), and it hands the stored refusal to its gateway here. */
  holdFrom(refusedAt: number): void {
    this.openUntil = Math.max(this.openUntil, refusedAt + BREAKER_MS);
  }

  /** One wallet's stake, as L0 states it. Only the stake sampler asks, under its pacing. Throws
   *  `PathRefused` on a refusal, any other error on a failed or malformed read. */
  async stake(address: string, getJson: GetJson, l0: string = HOSTS.l0): Promise<StakeAmounts> {
    return stakeOf(await this.request(getJson, `${l0}/delegated-stakes/${address}/info`));
  }
}

/** The instance's one gateway. */
export const delegatedStakes = new DelegatedStakes();

// ---- a wallet's stake ----
//   l0  GET /delegated-stakes/{a}/info
//         -> { address, activeDelegatedStakes: [{ amount, rewardAmount, totalBalance, ... }],
//              pendingWithdrawals: [{ amount, rewardAmount, totalBalance, withdrawalEndEpoch, ... }] }
//            all in datum. Principal = Σ active `amount`; accruing = Σ active `rewardAmount`;
//            unbonding = Σ pending `amount + rewardAmount` (a withdrawal pays both out at its end epoch).

/** One wallet's stake as the L0 states it, in $DAG. */
export type StakeAmounts = { staked: number; accrued: number; unbonding: number };
/** The same, and when it was read (ms epoch). */
export type StakeReading = StakeAmounts & { at: number };

const obj = (j: unknown): Record<string, unknown> | null => (j && typeof j === "object" ? (j as Record<string, unknown>) : null);

function stakeOf(j: unknown): StakeAmounts {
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
