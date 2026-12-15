// THE BRIDGE'S SOURCES, TRACED (2026-12-15; `docs/superpowers/specs/2026-12-15-bridge-sources-design.md`).
// Pure: every read comes through `TraceIO`, so the bake script owns the network and the cache and this
// module owns the rules. A port of the analysis that produced the spec's figures (`classify.py` and
// `trace.py` v5): the same rules, in the same order, so the bake reproduces them.
//
// Two steps:
//   1. WHO THE CROSS-CHAIN TRADERS ARE (`classifyTraders`): a counterparty of the bridge funded mostly by
//      exchanges (or PacaSwap), by at least two of them, with 100+ transfers and as much out as in — a
//      relay — plus the exchange deposit addresses it pays into, kept only if it also takes back at
//      least 10% of what it deposits (the two-way rule: a one-way wallet is a large buyer, and the 100K
//      bridge limit alone pushes anyone who bridges 10M past the 100-transfer rule).
//   2. WHERE EACH WALLET'S NET CAME FROM (`traceSources`): every counterparty's net with the bridge (all
//      it deposited less all it received back), walked back through its own funders, up to `maxHops`
//      transfers, until it reaches a source it can name. PRO RATA: what a wallet sent is credited to the
//      transfers it received in proportion; only what it sent BEYOND everything it received is credited
//      to what no transfer explains (its 2022 genesis balance first, then "received outside transfers" —
//      for a one-time reward wallet, the reward). A net WITHDRAWAL is followed forward instead, to where
//      the wallet sent it, and what it still holds is "bridged back and still held" (negative).
// Every history is read up to the study instant (`cut`) and no further.
import { LABEL_GROUPS } from "../../src/data/holderGroups";
import { TEAM_WALLETS } from "../../src/data/supplyFacts";
import { ONE_TIME_REWARDS } from "../../app/api/snapshot/decodeRewards";
import { METAGRAPHS } from "../../src/engine/config";

const DATUM = 1e8;

/** One transfer as the block explorer lists it (amounts in datum). A PacaSwap spend joins as one with fee 0. */
export type Transfer = { hash?: string; source: string; destination: string; amount: number; fee: number; timestamp: string };
/** A wallet's transfers, newest first; `capped` when the read stopped at the page cap with more left. */
export type History = { rows: Transfer[]; capped: boolean };
export type TraceIO = {
  /** A wallet's history. Throws when it cannot be read (all or nothing). */
  history(a: string): Promise<History>;
  /** A wallet's balance at the first global snapshot (2022), in $DAG. */
  genesis(a: string): Promise<number>;
};
export type TraceSetup = {
  /** The bridge's own wallets: its transfers between them are not flows. */
  bridge: readonly string[];
  /** The study instant, in the explorer's ISO form; later rows are left out. */
  cut: string;
  /** DAGScan's labels, by address. */
  labels: ReadonlyMap<string, string>;
  /** PacaSwap's $DAG spends: a swap is a transfer from or to PacaSwap. */
  spends: readonly Transfer[];
  maxHops: number;
  /** A path below this many $DAG is not expanded. */
  prune: number;
};
export type Traders = { relays: string[]; owners: Record<string, string> };

export const BUCKETS = ["traders", "exchanges", "team", "teamPayouts", "mint", "pacaswap", "genesis", "outside", "stillHeld", "beyondHops", "tooLong", "pruned", "noCounterparty"] as const;
export type Bucket = (typeof BUCKETS)[number];
export type TraceResult = {
  buckets: Record<Bucket, number>;
  /** The bridge's side: its net with every counterparty, the one-time reward paid to it, the fees it paid ($DAG). */
  identity: { net: number; mint: number; fees: number };
};

export const PACASWAP = METAGRAPHS.find((m) => m.name === "PacaSwap")!.id;
const TEAM: ReadonlySet<string> = new Set(TEAM_WALLETS.map((w) => w.address));
const groupOf = (label: string | undefined) => (label ? LABEL_GROUPS.find((g) => g.match.test(label))?.group : undefined);

/** The rows of one wallet the study reads: its transfers and PacaSwap spends, up to the instant. */
function rowsOf(h: History, a: string, spendsOf: ReadonlyMap<string, Transfer[]>, cut: string): Transfer[] {
  return [...h.rows, ...(spendsOf.get(a) ?? [])].filter((r) => r.timestamp <= cut);
}

function spendIndex(spends: readonly Transfer[]): Map<string, Transfer[]> {
  const m = new Map<string, Transfer[]>();
  const add = (a: string, r: Transfer) => (m.get(a) ?? m.set(a, []).get(a)!).push(r);
  for (const s of spends) {
    const r = { ...s, fee: 0 };
    add(r.source, r);
    if (r.destination !== r.source) add(r.destination, r);
  }
  return m;
}

/** Every flow between the bridge and the world, each row once (a row two bridge wallets list is one). */
async function bridgeFlows(setup: TraceSetup, io: TraceIO) {
  const inside = new Set(setup.bridge);
  const seen = new Set<string>();
  const flows: { kind: "dep" | "pay"; party: string; amount: number }[] = [];
  let fees = 0;
  for (const w of setup.bridge) {
    for (const r of (await io.history(w)).rows) {
      if (r.timestamp > setup.cut) continue;
      const key = r.hash ?? `${r.source}|${r.destination}|${r.timestamp}|${r.amount}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (inside.has(r.source)) fees += r.fee;
      if (inside.has(r.source) && inside.has(r.destination)) continue;
      if (inside.has(r.destination)) flows.push({ kind: "dep", party: r.source, amount: r.amount / DATUM });
      else if (inside.has(r.source)) flows.push({ kind: "pay", party: r.destination, amount: r.amount / DATUM });
    }
  }
  return { flows, fees: fees / DATUM };
}

type Feats = { n: number; tin: number; tout: number; fromBridge: number; fromExchange: number; outToExchange: number; exchanges: Set<string> };

/** STEP 1 — the relays and their deposit addresses, after the two-way rule. */
export async function classifyTraders(setup: TraceSetup, io: TraceIO): Promise<Traders> {
  const inside = new Set(setup.bridge);
  const spendsOf = spendIndex(setup.spends);
  const isEx = (a: string) => groupOf(setup.labels.get(a)) === "exchanges";
  const memo = new Map<string, Feats>();
  const feats = async (a: string): Promise<Feats> => {
    const had = memo.get(a);
    if (had) return had;
    const rows = rowsOf(await io.history(a), a, spendsOf, setup.cut);
    const f: Feats = { n: rows.length, tin: 0, tout: 0, fromBridge: 0, fromExchange: 0, outToExchange: 0, exchanges: new Set() };
    for (const r of rows) {
      if (r.destination === a) {
        f.tin += r.amount;
        if (inside.has(r.source)) f.fromBridge += r.amount;
        else if (isEx(r.source) || r.source === PACASWAP) f.fromExchange += r.amount;
        if (isEx(r.source)) f.exchanges.add(setup.labels.get(r.source)!);
      }
      if (r.source === a) {
        f.tout += r.amount;
        if (!inside.has(r.destination) && isEx(r.destination)) f.outToExchange += r.amount;
        if (isEx(r.destination)) f.exchanges.add(setup.labels.get(r.destination)!);
      }
    }
    memo.set(a, f);
    return f;
  };
  const relayLike = (x: Feats) => {
    const nonBridge = x.tin - x.fromBridge;
    return nonBridge > 0 && x.fromExchange / nonBridge >= 0.6 && x.exchanges.size >= 2 && x.n >= 100 && x.tout > 0 && Math.abs(x.tin - x.tout) <= 0.05 * x.tin;
  };
  const depositAddress = (x: Feats) => x.tout > 0 && x.outToExchange >= 0.9 * x.tout && Math.abs(x.tin - x.tout) <= 0.02 * x.tin;

  const { flows } = await bridgeFlows(setup, io);
  const parties = [...new Set(flows.map((f) => f.party))].sort();
  const all = await Promise.all(parties.map(async (a) => [a, await feats(a)] as const));
  const relays = new Set(all.filter(([a, x]) => relayLike(x) && !isEx(a)).map(([a]) => a));

  const owners = new Map<string, string>();
  for (const rl of [...relays].sort()) {
    const rows = rowsOf(await io.history(rl), rl, spendsOf, setup.cut);
    const dests = [...new Set(rows.filter((r) => r.source === rl && !inside.has(r.destination) && !isEx(r.destination)).map((r) => r.destination))];
    const read = await Promise.all(dests.map(async (d) => [d, await feats(d)] as const));
    for (const [d, x] of read) if (depositAddress(x) && !owners.has(d)) owners.set(d, rl);
  }
  // THE TWO-WAY RULE.
  for (const rl of [...relays].sort()) {
    const own = new Set([...owners].filter(([, o]) => o === rl).map(([d]) => d));
    const of = (kind: "dep" | "pay") => flows.filter((f) => f.kind === kind && (f.party === rl || own.has(f.party))).reduce((t, f) => t + f.amount, 0);
    const dep = of("dep");
    if (dep > 0 && of("pay") < 0.1 * dep) {
      relays.delete(rl);
      for (const d of own) owners.delete(d);
    }
  }
  return { relays: [...relays].sort(), owners: Object.fromEntries([...owners].sort()) };
}

const NO_TRANSFER = "<no transfer>";
const STILL_HELD = "<still held>";

/** STEP 2 — the bridge's net, traced back to its sources. */
export async function traceSources(setup: TraceSetup, traders: Traders, io: TraceIO): Promise<TraceResult> {
  const inside = new Set(setup.bridge);
  const spendsOf = spendIndex(setup.spends);
  const relay = new Set([...traders.relays, ...Object.keys(traders.owners)]);
  const oneTime = ONE_TIME_REWARDS.filter((r) => inside.has(r.address));
  const mintWallets = new Set(ONE_TIME_REWARDS.map((r) => r.address).filter((a) => !inside.has(a)));
  const terminal = (a: string): Bucket | null => {
    if (a === PACASWAP) return "pacaswap";
    if (relay.has(a)) return "traders";
    const g = groupOf(setup.labels.get(a));
    if (g === "exchanges") return "exchanges";
    if (TEAM.has(a) || g === "foundation") return "team";
    if (g === "treasury") return "teamPayouts";
    return null;
  };

  // Where a wallet's $DAG came from (back) or went (forward), as fractions; the bridge's own left out
  // (a round trip is already netted). `back` also keeps the untransferred remainder in $DAG.
  type Mix = { parts: Map<string, number>; capped: boolean; remainder: number };
  const backMemo = new Map<string, Mix>();
  const fwdMemo = new Map<string, Mix>();
  const back = async (a: string): Promise<Mix> => {
    if (backMemo.has(a)) return backMemo.get(a)!;
    const h = await io.history(a);
    const src = new Map<string, number>();
    let tin = 0, tout = 0;
    for (const r of rowsOf(h, a, spendsOf, setup.cut)) {
      if (r.destination === a) {
        tin += r.amount;
        if (!inside.has(r.source)) src.set(r.source, (src.get(r.source) ?? 0) + r.amount);
      }
      if (r.source === a) tout += r.amount + r.fee;
    }
    const rem = Math.max(0, tout - tin);
    if (rem > 0) src.set(NO_TRANSFER, (src.get(NO_TRANSFER) ?? 0) + rem);
    const m = { parts: normalised(src), capped: h.capped, remainder: rem / DATUM };
    backMemo.set(a, m);
    return m;
  };
  const forward = async (a: string): Promise<Mix> => {
    if (fwdMemo.has(a)) return fwdMemo.get(a)!;
    const h = await io.history(a);
    const dst = new Map<string, number>();
    let tin = 0, tout = 0;
    for (const r of rowsOf(h, a, spendsOf, setup.cut)) {
      if (r.destination === a) tin += r.amount;
      if (r.source === a) {
        tout += r.amount;
        if (!inside.has(r.destination)) dst.set(r.destination, (dst.get(r.destination) ?? 0) + r.amount);
      }
    }
    if (tin - tout > 0) dst.set(STILL_HELD, (dst.get(STILL_HELD) ?? 0) + (tin - tout));
    const m = { parts: normalised(dst), capped: h.capped, remainder: 0 };
    fwdMemo.set(a, m);
    return m;
  };

  const buckets = Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;
  const { flows, fees } = await bridgeFlows(setup, io);
  const net = new Map<string, number>();
  for (const f of flows) net.set(f.party, (net.get(f.party) ?? 0) + (f.kind === "dep" ? f.amount : -f.amount));
  const mint = oneTime.reduce((t, r) => t + r.datum, 0) / DATUM;
  buckets.mint += mint;

  let frontier = new Map<string, number>();
  for (const [a, v] of net) {
    const t = terminal(a);
    if (t) buckets[t] += v;
    else frontier.set(a, (frontier.get(a) ?? 0) + v);
  }
  const genesis = new Map<string, number>();
  for (let hop = 1; hop <= setup.maxHops; hop++) {
    const big = [...frontier].filter(([, v]) => Math.abs(v) >= setup.prune);
    for (const [, v] of frontier) if (Math.abs(v) < setup.prune) buckets.pruned += v;
    await Promise.all(big.map(([a, v]) => (v > 0 ? back(a) : forward(a))));
    // The genesis balance is read only where the untransferred share is worth tracing (the analysis's rule).
    await Promise.all(big.filter(([a, v]) => v > 0 && !genesis.has(a) && (backMemo.get(a)!.parts.get(NO_TRANSFER) ?? 0) * v >= setup.prune)
      .map(async ([a]) => genesis.set(a, await io.genesis(a))));
    const next = new Map<string, number>();
    for (const [a, v] of big) {
      const m = v > 0 ? backMemo.get(a)! : fwdMemo.get(a)!;
      if (m.parts.size === 0) { buckets.noCounterparty += v; continue; }
      for (const [s, f] of m.parts) {
        const w = v * f;
        if (s === NO_TRANSFER) {
          if (mintWallets.has(a)) buckets.mint += w;
          else if (m.capped) buckets.tooLong += w;
          else {
            const g = Math.min(genesis.get(a) ?? 0, m.remainder);
            const gShare = m.remainder ? g / m.remainder : 0;
            buckets.genesis += w * gShare;
            buckets.outside += w * (1 - gShare);
          }
          continue;
        }
        if (s === STILL_HELD) { buckets.stillHeld += w; continue; }
        const t = terminal(s);
        if (t) buckets[t] += w;
        else next.set(s, (next.get(s) ?? 0) + w);
      }
    }
    frontier = next;
  }
  for (const [, v] of frontier) buckets.beyondHops += v;
  return { buckets, identity: { net: [...net.values()].reduce((t, v) => t + v, 0), mint, fees } };
}

function normalised(m: Map<string, number>): Map<string, number> {
  let tot = 0;
  for (const v of m.values()) tot += v;
  return tot > 0 ? new Map([...m].map(([k, v]) => [k, v / tot])) : new Map();
}

export type Sources = { traders: number; regular: number; team: number; mint: number; untraced: number };
export type Parts = {
  regular: { exchanges: number; genesis: number; pacaswap: number; outside: number; bridgedBack: number };
  team: { team: number; payouts: number };
  untraced: { beyondHops: number; tooLong: number; pruned: number; noCounterparty: number };
};

/** The card's five rows and what each is made of (the spec's "What each row is"). */
export function cardRows(b: Record<Bucket, number>): { sources: Sources; parts: Parts } {
  const parts: Parts = {
    regular: { exchanges: b.exchanges, genesis: b.genesis, pacaswap: b.pacaswap, outside: b.outside, bridgedBack: b.stillHeld },
    team: { team: b.team, payouts: b.teamPayouts },
    untraced: { beyondHops: b.beyondHops, tooLong: b.tooLong, pruned: b.pruned, noCounterparty: b.noCounterparty },
  };
  const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0);
  return { sources: { traders: b.traders, regular: sum(parts.regular), team: sum(parts.team), mint: b.mint, untraced: sum(parts.untraced) }, parts };
}
