// THE HOLDER GROUPS' WALLETS, read first-party (2026-12-02): each listed metagraph's owner and
// staking address, and every grouped wallet's balance and stake. DAGScan only names the groups
// (`labels.ts`); every amount here is Constellation's own.
//
// THE UPSTREAMS (probed 2026-12-02):
//   be  GET /currency/{netId}/snapshots?limit=1
//         -> { data: [{ ordinal, ownerAddress, stakingAddress (null on most networks), ... }] }
//   be  GET /addresses/{a}/balance
//         -> { data: { ordinal, balance, address } }   balance in DATUM, a number — or a STRING when
//            it passes 2^53 (KuCoin's 500M $DAG wallet answers "50008429474927300")
//   l0  GET /delegated-stakes/{a}/info
//         -> { address, activeDelegatedStakes: [{ amount, rewardAmount, totalBalance, ... }],
//              pendingWithdrawals: [{ amount, rewardAmount, totalBalance, withdrawalEndEpoch, ... }] }
//            all in datum. Principal = Σ active `amount`; accruing = Σ active `rewardAmount`;
//            unbonding = Σ pending `amount + rewardAmount` (a withdrawal pays both out at its end epoch).
//
// TOLERANT PER WALLET: a wallet whose read fails is a null in its reading (`WalletReading`), so the
// partition leaves it out of its tank and counts it — a floor, stated, never a silently smaller
// number. At most `POOL` balance reads are in flight at once. The whole pass fails only when NO
// balance landed (then there is nothing to partition, and the route serves the stocks alone).
// The STAKE is read apart, rarely and serially (`StakeBook`, below): never in the balance pass.
import { unstable_cache } from "next/cache";
import { HOSTS } from "@/src/engine/config";
import { groupOf, type MetagraphWallet, type WalletReading } from "@/src/data/holderGroups";
import { LOCKED_ADDRESSES, TEAM_WALLETS } from "@/src/data/supplyFacts";
import type { GetJson } from "./stocks";
import { readLabels, type WalletLabel } from "./labels";

const DATUM = 1e8;
const DAY_S = 86_400;
/** At most this many upstream reads at once. */
export const POOL = 8;

const obj = (j: unknown): Record<string, unknown> | null => (j && typeof j === "object" ? (j as Record<string, unknown>) : null);
const isAddress = (v: unknown): v is string => typeof v === "string" && /^DAG[A-Za-z0-9]{30,60}$/.test(v);

/** A datum amount, a number or a numeric string, in $DAG; null when it is not one. */
export function datumOf(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n / DATUM : null;
}

/** Run `tasks` with at most `limit` in flight, in order of start; each settles on its own. */
export async function pooled<T>(tasks: readonly (() => Promise<T>)[], limit: number = POOL): Promise<PromiseSettledResult<T>[]> {
  const out: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      try { out[i] = { status: "fulfilled", value: await tasks[i]!() }; }
      catch (reason) { out[i] = { status: "rejected", reason }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return out;
}

/** One network's wallets off its newest record; [] when the explorer has no record for it. */
async function fetchNetWallets(netId: string, getJson: GetJson, be: string): Promise<MetagraphWallet[]> {
  let j: unknown;
  try {
    j = await getJson(`${be}/currency/${netId}/snapshots?limit=1`);
  } catch (e) {
    if (e instanceof Error && /^404 /.test(e.message)) return []; // no record: publishes neither
    throw e;
  }
  const data = obj(j)?.data;
  const rec = obj(Array.isArray(data) ? data[0] : data);
  const out: MetagraphWallet[] = [];
  if (isAddress(rec?.ownerAddress)) out.push({ netId, role: "owner", address: rec.ownerAddress });
  if (isAddress(rec?.stakingAddress)) out.push({ netId, role: "staking", address: rec.stakingAddress });
  return out;
}

/** Each listed network's owner and staking wallet, from its newest snapshot record (the read the
 *  Metagraph card's owner row makes), cached a day per network. A network whose record publishes
 *  neither contributes nothing; one whose read failed is named in `unread` (and not cached). */
export async function readMetagraphWallets(
  netIds: readonly string[],
  getJson: GetJson,
  be: string = HOSTS.be,
): Promise<{ wallets: MetagraphWallet[]; unread: string[] }> {
  const got = await pooled(netIds.map((id) => () =>
    unstable_cache(() => fetchNetWallets(id, getJson, be), ["supply-meta-wallets-v1", id], { revalidate: DAY_S })(),
  ));
  const wallets: MetagraphWallet[] = [];
  const unread: string[] = [];
  got.forEach((r, i) => {
    if (r.status === "fulfilled") wallets.push(...r.value);
    else { unread.push(netIds[i]!); console.error(`supply/wallets: ${netIds[i]} record unread`, r.reason); }
  });
  return { wallets, unread };
}

/** A wallet to read: its address, its label (null when none or when labels are unavailable) and its
 *  metagraph role (null when none). */
export type WalletSeed = { address: string; label: string | null; meta: MetagraphWallet | null };

/** One wallet's stake as the L0 states it, in $DAG, and when it was read (ms epoch). */
export type StakeReading = { staked: number; accrued: number; unbonding: number; at: number };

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

/** Every seed's liquid balance, from the block explorer (`be`), at most `POOL` in flight. The stake
 *  is NOT read here (it is `StakeBook`'s, read rarely and serially): every stake field is null until
 *  `withStakes` fills it from the book. */
export async function readWallets(seeds: readonly WalletSeed[], getJson: GetJson, be: string = HOSTS.be): Promise<WalletReading[]> {
  const got = await pooled(seeds.map((s) => async () => {
    const v = datumOf(obj(obj(await getJson(`${be}/addresses/${s.address}/balance`))?.data)?.balance);
    if (v == null) throw new Error("balance: not an amount");
    return v;
  }));
  return seeds.map((s, i) => {
    const bal = got[i]!;
    return {
      address: s.address,
      label: s.label,
      meta: s.meta,
      liquid: bal.status === "fulfilled" ? bal.value : null,
      staked: null,
      accrued: null,
      unbonding: null,
      stakeAt: null,
    };
  });
}

/** The wallets whose stake a group's staked tank counts — team, exchange, bridge and metagraph
 *  wallets; a locked or Community wallet's stake is no tank's, and is never read. */
export function stakeWanted(seeds: readonly WalletSeed[]): string[] {
  const metas = new Map(seeds.filter((s) => s.meta).map((s) => [s.address, s.meta!]));
  return seeds.filter((s) => {
    const g = groupOf(s.address, s.label, metas);
    return g != null && g.group !== "community";
  }).map((s) => s.address);
}

/** The wallets with each wanted one's stake filled from the book (null where it holds none). */
export function withStakes(wallets: readonly WalletReading[], wanted: readonly string[], book: Pick<StakeBook, "get">): WalletReading[] {
  const want = new Set(wanted);
  return wallets.map((w) => {
    const st = want.has(w.address) ? book.get(w.address) : null;
    return st ? { ...w, staked: st.staked, accrued: st.accrued, unbonding: st.unbonding, stakeAt: st.at } : w;
  });
}

// ⚠️ L0'S `/delegated-stakes/*` IS RATE-LIMITED BY PATH AT ITS CDN (found 2026-12-02: ~31 per-wallet
// reads every ~55 s drew a CloudFront 403 on the whole path, `rewards-info` included, which the
// stocks read needs — the Supply view went down with it). Stake positions move slowly (a lock is a
// deliberate act, unbonding takes ~21 days), so they are read RARELY AND GENTLY:
//   · each wallet's reading is cached 6 hours across instances (`unstable_cache`, key
//     `stake-info-v1` + the address + the 6-hour bucket, so an entry never goes stale-while-
//     revalidating behind our back — a new bucket is a plain miss this loop paces);
//   · a refresh reads ONE wallet at a time, `STAKE_GAP_MS` after the previous REQUEST (a cache hit
//     costs no request and no wait), at most `STAKE_BATCH` requests, at most one refresh in flight per
//     instance and at most one started per `STAKE_RETRY_MS` — so a cold book fills over several
//     refreshes, by design; a 403 or 429 ends it at once and is never cached;
//   · any other failure is cached for the bucket as UNREAD (never a zero), so a wallet that keeps
//     failing is asked once per 6 hours, not once per refresh on every instance;
//   · it never runs in a request's path: the route serves what the book holds and asks for a refresh
//     in `after()`;
//   · a failed read keeps the wallet's last reading; with none, its stake is unread.
export const STAKE_TTL_MS = 6 * 3_600_000;
export const STAKE_GAP_MS = 300;
export const STAKE_RETRY_MS = 15 * 60_000;
/** At most this many stake REQUESTS a refresh makes (cache hits are free): a cold book fills over
 *  several refreshes, `STAKE_RETRY_MS` apart, by design. */
export const STAKE_BATCH = 12;
const LIMITED = /^(403|429) /;

/** A cached stake answer: a reading, or a read that failed (cached as unread for its bucket — never
 *  confused with a measured zero). */
type CachedStake = StakeReading | { unread: true; at: number };

export class StakeBook {
  private readonly held = new Map<string, StakeReading>();
  /** Wallets whose read failed in a bucket: not due again until it turns. */
  private readonly unreadIn = new Map<string, number>();
  private inflight: Promise<void> | null = null;
  private lastStart = -Infinity;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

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

  /** Start a refresh of the due wallets, unless one is in flight, one started within
   *  `STAKE_RETRY_MS`, or none is due; the running refresh's promise, else null. */
  refresh(addresses: readonly string[], getJson: GetJson, l0: string = HOSTS.l0): Promise<void> | null {
    if (this.inflight) return null;
    const t = this.now();
    if (t - this.lastStart < STAKE_RETRY_MS) return null;
    const due = this.due(addresses);
    if (!due.length) return null;
    this.lastStart = t;
    this.inflight = this.run(due, getJson, l0).finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private async run(addresses: readonly string[], getJson: GetJson, l0: string): Promise<void> {
    let requested = false, requests = 0;
    for (const a of addresses) {
      if (requested) await this.sleep(STAKE_GAP_MS);
      if (requests >= STAKE_BATCH) break; // the rest wait for the next refresh
      requested = false;
      const bucket = Math.floor(this.now() / STAKE_TTL_MS);
      const read = async (): Promise<CachedStake> => {
        requested = true;
        requests++;
        try {
          return { ...stakeOf(await getJson(`${l0}/delegated-stakes/${a}/info`)), at: this.now() };
        } catch (e) {
          const msg = e instanceof Error ? e.message : "";
          if (LIMITED.test(msg)) throw e; // a limiter's refusal is not this wallet's answer: never cached
          console.error(`supply/stake: ${a} unread`, msg);
          return { unread: true, at: this.now() }; // cached for the bucket: not asked again until it turns
        }
      };
      try {
        const got = await unstable_cache(read, ["stake-info-v1", a, String(bucket)], { revalidate: STAKE_TTL_MS / 1000 })();
        if ("unread" in got) this.unreadIn.set(a, bucket); // the last reading, if any, stands
        else { this.held.set(a, got); this.unreadIn.delete(a); }
      } catch (e) {
        // A limiter's refusal ends the refresh; the last reading stands and the next waits its turn.
        console.error(`supply/stake: refresh stopped at ${a}`, e instanceof Error ? e.message : "");
        break;
      }
    }
  }
}

/** The instance's one stake book. */
export const stakeBook = new StakeBook();

/** The wallets the partition needs: every labelled wallet, the protocol's team list, every metagraph
 *  wallet and the locked set, each once (the first role a wallet is found in is its `meta`).
 *
 *  THE ORDER IS THE STAKE QUEUE'S (`stakeWanted` keeps it, and the book reads 12 wallets per 15
 *  minutes): the protocol's nine team wallets, then Team Foundation's label wallets (the wallet known
 *  to hold the team's stake), then exchanges, the bridge, the metagraphs' wallets, and last whatever
 *  else a label or the locked set names. */
export function walletSeeds(labels: readonly WalletLabel[] | null, metas: readonly MetagraphWallet[]): WalletSeed[] {
  const label = new Map((labels ?? []).map((l) => [l.address, l.label]));
  const meta = new Map<string, MetagraphWallet>();
  for (const m of metas) if (!meta.has(m.address)) meta.set(m.address, m);
  const team = TEAM_WALLETS.map((w) => w.address);
  const labelled = (tank: string) => [...label.keys()].filter((a) => !meta.has(a) && groupOf(a, label.get(a) ?? null)?.tank === tank);
  const order = [...team, ...labelled("foundation"), ...labelled("exchanges"), ...labelled("bridge"), ...meta.keys(), ...label.keys(), ...LOCKED_ADDRESSES];
  return [...new Set(order)].map((address) => ({ address, label: label.get(address) ?? null, meta: meta.get(address) ?? null }));
}

/** One pass of the holder reads: the labels (unavailable is `labelsOk: false`, never a failure), the
 *  metagraph wallets, then every wallet's balance — never its stake (`StakeBook`). Throws only when
 *  no balance landed. `stakeWanted` names the wallets whose stake the partition counts. */
export async function readHolderWallets(
  netIds: readonly string[],
  getJson: GetJson,
): Promise<{ wallets: WalletReading[]; labelsOk: boolean; metagraphs: MetagraphWallet[]; unreadNets: string[]; stakeWanted: string[] }> {
  const [labels, metas] = await Promise.all([
    readLabels(getJson).catch((e) => { console.error("supply/labels: unavailable", e); return null; }),
    readMetagraphWallets(netIds, getJson),
  ]);
  const seeds = walletSeeds(labels, metas.wallets);
  const wallets = await readWallets(seeds, getJson);
  if (!wallets.some((w) => w.liquid != null)) throw new Error("supply/wallets: no balance read");
  return { wallets, labelsOk: labels != null, metagraphs: metas.wallets, unreadNets: metas.unread, stakeWanted: stakeWanted(seeds) };
}
