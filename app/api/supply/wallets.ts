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
//   l0  each wallet's stake info — read ONLY by the stake sampler (`stakeSample.ts`) through
//       `delegatedStakes.ts`, the one gateway to L0's rate-limited `/delegated-stakes/*`, and served
//       from the stored set; never read from here.
//
// TOLERANT PER WALLET: a wallet whose read fails is a null in its reading (`WalletReading`), so the
// partition leaves it out of its tank and counts it — a floor, stated, never a silently smaller
// number. At most `POOL` balance reads are in flight at once. The whole pass fails only when NO
// balance landed (then there is nothing to partition, and the route serves the stocks alone).
// The STAKE is read apart, by the sampler alone (`stakeSample.ts`): never in the balance pass.
import { unstable_cache } from "next/cache";
import { HOSTS } from "@/src/engine/config";
import { groupOf, type HolderCount, type MetagraphWallet, type WalletReading } from "@/src/data/holderGroups";
import { LOCKED_ADDRESSES, TEAM_WALLETS } from "@/src/data/supplyFacts";
import type { StakeReading } from "./delegatedStakes";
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

/** Every seed's liquid balance, from the block explorer (`be`), at most `POOL` in flight. The stake
 *  is NOT read here (it is the sampler's, stored): every stake field is null until `withStakes` fills
 *  it from the stored set. */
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
export function withStakes(wallets: readonly WalletReading[], wanted: readonly string[], book: { get(address: string): StakeReading | null }): WalletReading[] {
  const want = new Set(wanted);
  return wallets.map((w) => {
    const st = want.has(w.address) ? book.get(w.address) : null;
    return st ? { ...w, staked: st.staked, accrued: st.accrued, unbonding: st.unbonding, stakeAt: st.at } : w;
  });
}

/** The wallets the partition needs: every labelled wallet, the protocol's team list, every metagraph
 *  wallet and the locked set, each once (the first role a wallet is found in is its `meta`).
 *
 *  THE ORDER IS THE STAKE QUEUE'S (`stakeWanted` keeps it, and the sampler reads 2 wallets per 10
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

/** The wallets to read, from the labels and the metagraph records (both cached a day): no balance
 *  and no stake is read. Unavailable labels are `labelsOk: false`, never a failure. */
async function readSeeds(netIds: readonly string[], getJson: GetJson) {
  const [labels, metas] = await Promise.all([
    readLabels(getJson).catch((e) => { console.error("supply/labels: unavailable", e); return null; }),
    readMetagraphWallets(netIds, getJson),
  ]);
  return { seeds: walletSeeds(labels?.labels ?? null, metas.wallets), labelsOk: labels != null, holderCount: labels?.holders ?? null, metas };
}

/** The stake queue alone, for the sampler: the wallets whose stake a staked tank counts, in the
 *  queue's order, and whether the list is whole (the labels and every network's record were read). */
export async function readStakeWanted(netIds: readonly string[], getJson: GetJson): Promise<{ wanted: string[]; complete: boolean }> {
  const { seeds, labelsOk, metas } = await readSeeds(netIds, getJson);
  return { wanted: stakeWanted(seeds), complete: labelsOk && metas.unread.length === 0 };
}

/** One pass of the holder reads: the labels (unavailable is `labelsOk: false`, never a failure), the
 *  metagraph wallets, then every wallet's balance — never its stake (the sampler's). Throws only when
 *  no balance landed. `stakeWanted` names the wallets whose stake the partition counts. */
export async function readHolderWallets(
  netIds: readonly string[],
  getJson: GetJson,
): Promise<{ wallets: WalletReading[]; labelsOk: boolean; holderCount: HolderCount | null; metagraphs: MetagraphWallet[]; unreadNets: string[]; stakeWanted: string[] }> {
  const { seeds, labelsOk, holderCount, metas } = await readSeeds(netIds, getJson);
  const wallets = await readWallets(seeds, getJson);
  if (!wallets.some((w) => w.liquid != null)) throw new Error("supply/wallets: no balance read");
  return { wallets, labelsOk, holderCount, metagraphs: metas.wallets, unreadNets: metas.unread, stakeWanted: stakeWanted(seeds) };
}
