// OFFLINE bake — run by hand when the Bridge card's study should be re-dated:
//   npx tsx scripts/bake-bridge-sources.ts [--ordinal=N] [--cache=DIR] [--hops=5] [--prune=1000] [--cap=30000]
// Writes data/bridge-sources.json: the Bridge's BACKING (its native $DAG against the wrapped $DAG issued
// on Ink, Base and Ethereum) and WHERE ITS $DAG CAME FROM, both read at ONE global snapshot (default the
// newest). The design and every figure's meaning: docs/superpowers/specs/2026-12-15-bridge-sources-design.md;
// the rules: scripts/lib/bridgeTrace.ts. NEVER imported by the app; the card imports the JSON.
//
// Reads (all public, all read once and cached on disk, so a run that stops resumes where it was):
//   · the block explorer — the instant, every wallet's transfers (the bridge's whole history, anyone
//     else's newest 30,000), balances at the instant and at the first global snapshot, PacaSwap's spends;
//   · DAGScan's labels, through the Supply view's own reader (`fetchLabels`);
//   · three EVM RPCs — each token's supply and the bridge Safe's and reserve's balances at the last block
//     at or before the instant (Ethereum's history needs an archive node: eth.drpc.org answers, with 429s).
// Never L0's rate-limited /delegated-stakes/* path. All or nothing: a read that still fails after
// `retrying` throws and nothing is written; so does a balance that does not reconcile, or a card row ≤ 0.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { retrying } from "./lib/scriptKit";
import { cardRows, classifyTraders, traceSources, type History, type TraceSetup, type Transfer } from "./lib/bridgeTrace";
import { BRIDGE_CHAINS, HOSTS } from "../src/engine/config";
import { LABEL_GROUPS } from "../src/data/holderGroups";
import { fetchLabels } from "../app/api/supply/labels";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const HOPS = Number(arg("hops") ?? 5);
const PRUNE = Number(arg("prune") ?? 1000);
const CAP = Number(arg("cap") ?? 30000);
const DATUM = 1e8;
const BE = HOSTS.be;
const PAGE = 3000;
const IN_FLIGHT = 6;

/** A bridge hot wallet DAGScan does not label: 2025-04-01 → 2025-10-29 it took 1,629 user deposits (mostly
 *  100K pieces) and swept 20.07M to the cold wallet. Part of the study, not of the app's Bridge. */
const FORMER_HOT = "DAG4Ad2AWHwAJgHHtqma2NNXPkGkXVQfcCKykYbc";
/** The bridge's Safe (tokens in flight) and its reserve (unissued tokens): the same addresses on all three chains. */
const SAFE = "0x38Ec515FE36b359b9d54e94337497C2D982aA1B1";
const RESERVE = "0xb700B2E7dEe61549e66851F862F313E94f4C5fde";
const RPC: Record<string, string> = {
  Base: "https://mainnet.base.org",
  Ink: "https://rpc-gel.inkonchain.com",
  Ethereum: "https://eth.drpc.org",
};

async function getJson(url: string): Promise<unknown> {
  return retrying(async () => {
    const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "dag-visualizer-bake" }, signal: AbortSignal.timeout(90_000) });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  });
}
const explorer = (path: string) => getJson(`${BE}${path}`) as Promise<{ data: any; meta?: { next?: string } }>;

/** At most `n` reads at once. */
function limiter(n: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(op: () => Promise<T>): Promise<T> => {
    while (active >= n) await new Promise<void>((res) => queue.push(res));
    active++;
    try {
      return await op();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}

function cached<T>(dir: string, name: string, read: () => Promise<T>): Promise<T> {
  const p = join(dir, name);
  if (existsSync(p)) return Promise.resolve(JSON.parse(readFileSync(p, "utf8")) as T);
  return read().then((v) => (writeFileSync(p, JSON.stringify(v)), v));
}

const slim = (r: any): Transfer => ({ ...(r.hash ? { hash: r.hash } : {}), source: r.source, destination: r.destination, amount: r.amount, fee: r.fee ?? 0, timestamp: r.timestamp });

async function main() {
  const top = await explorer(`/global-snapshots/${arg("ordinal") ?? "latest"}`);
  const ordinal: number = top.data.ordinal;
  const cut: string = top.data.timestamp;
  const dir = arg("cache") ?? `.bridge-sources/${ordinal}`;
  mkdirSync(join(dir, "spend"), { recursive: true });
  console.log(`study instant: global ${ordinal}, ${cut}; cache ${dir}`);

  // The labels, as the Supply view reads them (the cache keeps the analysis's `{ address: label }` shape).
  const labelMap = await cached<Record<string, string>>(dir, "labels.json", async () =>
    Object.fromEntries((await fetchLabels(getJson)).labels.map((l) => [l.address, l.label])));
  const labels = new Map(Object.entries(labelMap));
  const bridgeLabelled = [...labels].filter(([, l]) => LABEL_GROUPS.find((g) => g.match.test(l))?.group === "bridge").map(([a]) => a);
  if (!bridgeLabelled.length) throw new Error("no Bridge label read — nothing baked");
  const bridge = [...new Set([...bridgeLabelled, FORMER_HOT])].sort();

  const spendRows = await cached<any[]>(dir, "spend/all.json", async () => {
    const rows: any[] = [];
    for (let next: string | undefined; ; ) {
      const page = await explorer(`/spend-transactions?limit=1000${next ? `&next=${encodeURIComponent(next)}` : ""}`);
      rows.push(...page.data);
      next = page.meta?.next;
      if (!next || !page.data.length) return rows;
    }
  });
  const spends = spendRows.filter((r) => r.currencyId == null).map(slim);

  const gate = limiter(IN_FLIGHT);
  const histories = new Map<string, Promise<History>>();
  const inBridge = new Set(bridge);
  let read = 0;
  const history = (a: string): Promise<History> => {
    if (!histories.has(a)) {
      histories.set(a, gate(() => cached<any>(dir, `tx_${a}.json`, async () => {
        const rows: any[] = [];
        let next: string | undefined;
        do {
          const page = await explorer(`/addresses/${a}/transactions?limit=${PAGE}${next ? `&next=${next}` : ""}`);
          rows.push(...page.data);
          next = page.data.length ? page.meta?.next : undefined;
        } while (next && (inBridge.has(a) || rows.length < CAP));
        if (++read % 100 === 0) console.log(`  read ${read} histories`);
        const out = rows.map(slim);
        return next ? { capped: true, rows: out } : out;
      })).then((x) => (Array.isArray(x) ? { rows: x, capped: false } : { rows: x.rows, capped: true })));
    }
    return histories.get(a)!;
  };
  const genesis = (a: string) => gate(() => cached<number>(dir, `gen_${a}.json`, async () => Number((await explorer(`/addresses/${a}/balance?ordinal=1`)).data.balance) / DATUM));
  const io = { history, genesis };

  const setup: TraceSetup = { bridge, cut, labels, spends, maxHops: HOPS, prune: PRUNE };
  console.log("classifying the cross-chain traders…");
  const traders = await classifyTraders(setup, io);
  console.log(`  ${traders.relays.length} traders, ${Object.keys(traders.owners).length} deposit addresses`);
  console.log(`tracing ${HOPS} hops…`);
  const trace = await traceSources(setup, traders, io);
  const { sources, parts } = cardRows(trace.buckets);

  // THE BALANCE IDENTITY: the trace starts from the exact balance, or nothing is baked.
  const balances = await Promise.all(bridge.map(async (a) => Number((await explorer(`/addresses/${a}/balance?ordinal=${ordinal}`)).data.balance) / DATUM));
  const held = balances.reduce((t, v) => t + v, 0);
  const { net, mint, fees } = trace.identity;
  if (Math.abs(held - (net + mint - fees)) > 0.01) throw new Error(`balance ${held} ≠ transfers ${net} + one-time reward ${mint} − fees ${fees}`);
  for (const [k, v] of Object.entries(sources)) if (!(v > 0)) throw new Error(`card row ${k} is ${v} — no honest share; nothing baked`);

  console.log("reading the wrapped supply…");
  const chains = await Promise.all(BRIDGE_CHAINS.map((c) => issuedAt(c.name, c.token, Date.parse(cut) / 1000)));

  const cents = (v: number) => Math.round(v * 100) / 100;
  const round = <T extends Record<string, number>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, cents(v)])) as T;
  const study = {
    study: { ordinal, at: cut, hops: HOPS, prune: PRUNE, cap: CAP },
    held: cents(held),
    chains,
    sources: round(sources),
    parts: { regular: round(parts.regular), team: round(parts.team), untraced: round(parts.untraced) },
    traders: { wallets: traders.relays.length, depositAddresses: Object.keys(traders.owners).length },
    bridge,
    labels: Object.fromEntries([...labels].sort(([a], [b]) => a.localeCompare(b))),
  };
  writeFileSync("data/bridge-sources.json", JSON.stringify(study, null, 2) + "\n");
  console.log(JSON.stringify({ held: study.held, sources: study.sources, chains }, null, 2));
}

async function rpc(chain: string, method: string, params: unknown[]): Promise<any> {
  return retrying(async () => {
    const r = await fetch(RPC[chain]!, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`${chain} ${r.status}`);
    const j = (await r.json()) as { result?: unknown; error?: { message: string } };
    if (j.error || j.result == null) throw new Error(`${chain} ${method}: ${j.error?.message ?? "no result"}`);
    return j.result;
  });
}

/** The last block at or before `t` (seconds), by binary search. */
async function blockAt(chain: string, t: number): Promise<number> {
  const stamp = async (n: number) => Number((await rpc(chain, "eth_getBlockByNumber", [`0x${n.toString(16)}`, false])).timestamp);
  let lo = 0;
  let hi = Number(await rpc(chain, "eth_blockNumber", []));
  if ((await stamp(hi)) <= t) return hi;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await stamp(mid)) <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Wrapped $DAG in users' hands: the token's supply less the Safe's (in flight) and the reserve's (unissued). */
async function issuedAt(name: string, token: string, t: number) {
  const block = await blockAt(name, t);
  const tag = `0x${block.toString(16)}`;
  const call = async (data: string) => BigInt(await rpc(name, "eth_call", [{ to: token, data }, tag]));
  const balanceOf = (a: string) => call(`0x70a08231${a.slice(2).toLowerCase().padStart(64, "0")}`);
  const [supply, safe, reserve, decimals] = await Promise.all([call("0x18160ddd"), balanceOf(SAFE), balanceOf(RESERVE), call("0x313ce567")]);
  const raw = supply - safe - reserve;
  const scale = 10n ** decimals;
  const issued = Number(raw / scale) + Number(raw % scale) / Number(scale);
  return { name, block, issued: Math.round(issued * 100) / 100 };
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
