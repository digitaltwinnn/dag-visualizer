// ⚠️ THE ONE GATEWAY TO L0'S `/delegated-stakes/*` (2026-12-03). That path is rate-limited at the L0
// load balancer's CDN, and the limit is UNKNOWN — do not probe it. Measured twice: on 2026-12-02,
// ~30 per-wallet stake reads every ~55 s drew a CloudFront 403 "Request blocked" on the whole path
// (`rewards-info` included) while `/dag/total-supply` on the same host answered 200; on 2026-12-03 it
// blocked again under gentler pacing (each wallet cached 6 h, 12 stake reads per 15-minute refresh,
// `rewards-info` once a ~55 s supply window, and dev-server restarts resetting the refresh clock).
//
// So EVERY request on that path is made here, and nowhere else (`delegatedStakesBoundary.test.ts`
// holds the literal to this one module, and this module to the path's one SAMPLER), which makes the
// budget a property of the code rather than of each caller's restraint:
//   · only the sampler asks (`stakeSample.ts`, behind the production cron `/api/supply/stakes/sample`,
//     a run every 10 minutes): ONE `rewards-info` a run (the ledger supply and the delegated total,
//     2026-12-08 — user: the ledger read moves to the cron) and 2 wallets' stake info, 1 s apart, every
//     reading stored in Upstash. No instance that serves a visitor asks anything on the path — the
//     route reads the stored readings;
//   · so at most 6 `rewards-info` and 12 stake requests an hour IN ALL, whatever the traffic;
//   · ONE BREAKER for the path: any 403 or 429 from any request here opens it for `BREAKER_MS`
//     (60 minutes), and while it is open nothing on the path is asked at all. When it closes, one
//     request is allowed; a refusal of that one opens it again. The breaker is per instance, so the
//     sampler also STORES each refusal beside its readings and holds every run on it for the same hour
//     (`stakeSample.pathShutUntil`): each of its runs may be a cold instance.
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

export class DelegatedStakes {
  private openUntil = -Infinity;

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

  /** `rewards-info`, as L0 sent it: the ledger supply and the delegated total. Only the sampler asks,
   *  once a run. Throws `PathRefused` on a refusal, any other error on a failed read. */
  ledger(getJson: GetJson, l0: string = HOSTS.l0): Promise<unknown> {
    return this.request(getJson, `${l0}/delegated-stakes/rewards-info`);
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
