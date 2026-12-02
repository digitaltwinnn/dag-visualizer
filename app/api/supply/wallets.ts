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
// number. At most `POOL` reads are in flight at once. The whole pass fails only when NO balance
// landed (then there is nothing to partition, and the route serves the stocks alone).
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

type Stake = { staked: number; accrued: number; unbonding: number };

function stakeOf(j: unknown): Stake {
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

/** Every seed's liquid balance, and the stake of each one a group's staked tank counts (team,
 *  exchange, bridge and metagraph wallets; a locked or Community wallet's stake is no tank's). */
export async function readWallets(
  seeds: readonly WalletSeed[],
  getJson: GetJson,
  hosts: { be: string; l0: string } = HOSTS,
): Promise<WalletReading[]> {
  const metas = new Map(seeds.filter((s) => s.meta).map((s) => [s.address, s.meta!]));
  const wantsStake = seeds.map((s) => {
    const g = groupOf(s.address, s.label, metas);
    return g != null && g.group !== "community";
  });
  const tasks: (() => Promise<number | Stake>)[] = [];
  for (const s of seeds) {
    tasks.push(async () => {
      const v = datumOf(obj(obj(await getJson(`${hosts.be}/addresses/${s.address}/balance`))?.data)?.balance);
      if (v == null) throw new Error("balance: not an amount");
      return v;
    });
  }
  seeds.forEach((s, i) => { if (wantsStake[i]) tasks.push(async () => stakeOf(await getJson(`${hosts.l0}/delegated-stakes/${s.address}/info`))); });
  const got = await pooled(tasks);
  let k = seeds.length;
  return seeds.map((s, i) => {
    const bal = got[i]!;
    const st = wantsStake[i] ? got[k++]! : null;
    const stake = st?.status === "fulfilled" ? (st.value as Stake) : null;
    return {
      address: s.address,
      label: s.label,
      meta: s.meta,
      liquid: bal.status === "fulfilled" ? (bal.value as number) : null,
      staked: stake?.staked ?? null,
      accrued: stake?.accrued ?? null,
      unbonding: stake?.unbonding ?? null,
    };
  });
}

/** The wallets the partition needs: every labelled wallet, the protocol's team list, every metagraph
 *  wallet and the locked set, each once (the first role a wallet is found in is its `meta`). */
export function walletSeeds(labels: readonly WalletLabel[] | null, metas: readonly MetagraphWallet[]): WalletSeed[] {
  const label = new Map((labels ?? []).map((l) => [l.address, l.label]));
  const meta = new Map<string, MetagraphWallet>();
  for (const m of metas) if (!meta.has(m.address)) meta.set(m.address, m);
  const order = [...TEAM_WALLETS.map((w) => w.address), ...meta.keys(), ...label.keys(), ...LOCKED_ADDRESSES];
  return [...new Set(order)].map((address) => ({ address, label: label.get(address) ?? null, meta: meta.get(address) ?? null }));
}

/** One pass of the holder reads: the labels (unavailable is `labelsOk: false`, never a failure), the
 *  metagraph wallets, then every wallet's balance and stake. Throws only when no balance landed. */
export async function readHolderWallets(
  netIds: readonly string[],
  getJson: GetJson,
): Promise<{ wallets: WalletReading[]; labelsOk: boolean; metagraphs: MetagraphWallet[]; unreadNets: string[] }> {
  const [labels, metas] = await Promise.all([
    readLabels(getJson).catch((e) => { console.error("supply/labels: unavailable", e); return null; }),
    readMetagraphWallets(netIds, getJson),
  ]);
  const wallets = await readWallets(walletSeeds(labels, metas.wallets), getJson);
  if (!wallets.some((w) => w.liquid != null)) throw new Error("supply/wallets: no balance read");
  return { wallets, labelsOk: labels != null, metagraphs: metas.wallets, unreadNets: metas.unread };
}
