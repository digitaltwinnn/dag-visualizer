import { describe, expect, it } from "vitest";
import { BUCKETS, cardRows, classifyTraders, traceSources, PACASWAP, type History, type TraceIO, type TraceSetup, type Traders, type Transfer } from "./bridgeTrace";
import { ONE_TIME_REWARDS } from "../../app/api/snapshot/decodeRewards";

const D = 1e8;
let seq = 0;
const tx = (source: string, destination: string, dag: number, ts = "2026-01-01T00:00:00.000Z"): Transfer =>
  ({ hash: `h${seq++}`, source, destination, amount: dag * D, fee: 0, timestamp: ts });
const times = (n: number, f: () => Transfer) => Array.from({ length: n }, f);

const LABELS = new Map([["EX1", "Gate Exchange"], ["EX2", "Kucoin Exchange"], ["FOUND", "Team Foundation"]]);
const MINTED = ONE_TIME_REWARDS.find((r) => r.epoch === 2518521 && !r.address.startsWith("DAG471"))!.address;

function world(rows: Transfer[], opts: { capped?: string[]; genesis?: Record<string, number>; extra?: Record<string, Transfer[]> } = {}): TraceIO {
  return {
    async history(a): Promise<History> {
      return { rows: [...rows.filter((r) => r.source === a || r.destination === a), ...(opts.extra?.[a] ?? [])], capped: opts.capped?.includes(a) ?? false };
    },
    async genesis(a) {
      return opts.genesis?.[a] ?? 0;
    },
  };
}
const setup = (over: Partial<TraceSetup> = {}): TraceSetup =>
  ({ bridge: ["B1", "B2"], cut: "2026-06-01T00:00:00.000Z", labels: LABELS, spends: [], maxHops: 5, prune: 1, ...over });

/** A relay R: 100 transfers in from two exchanges, 10 deposits into the bridge, `back` paid back to it,
 *  and its own exchange deposit address D. */
function relayRows(back: number): Transfer[] {
  return [
    ...times(50, () => tx("EX1", "R", 100)),
    ...times(50, () => tx("EX2", "R", 100)),
    ...times(10, () => tx("R", "B1", 1000)),
    tx("B1", "R", back),
    tx("R", "D", back),
    tx("D", "EX1", back),
  ];
}

describe("classifyTraders", () => {
  it("names a two-way relay and its exchange deposit address", async () => {
    const t = await classifyTraders(setup(), world(relayRows(2000)));
    expect(t).toEqual({ relays: ["R"], owners: { D: "R" } });
  });
  it("drops a relay that takes back less than 10% of what it deposits", async () => {
    const t = await classifyTraders(setup(), world(relayRows(400)));
    expect(t).toEqual({ relays: [], owners: {} });
  });
  it("needs two labelled exchanges: PacaSwap funds a relay but is not one", async () => {
    const rows = relayRows(2000).map((r) => (r.source === "EX2" ? { ...r, source: PACASWAP } : r));
    // Only one exchange left by label (PacaSwap is a venue, not a labelled exchange): not a relay.
    expect((await classifyTraders(setup(), world(rows))).relays).toEqual([]);
  });
});

describe("traceSources", () => {
  const none: Traders = { relays: [], owners: {} };
  const run = async (rows: Transfer[], opts?: Parameters<typeof world>[1], over?: Partial<TraceSetup>, traders = none) =>
    (await traceSources(setup(over), traders, world(rows, opts))).buckets;

  it("shares a deposit pro rata among its funders", async () => {
    const b = await run([tx("EX1", "U", 600), tx("FOUND", "U", 400), tx("U", "B1", 1000)]);
    expect(b.exchanges).toBeCloseTo(600);
    expect(b.team).toBeCloseTo(400);
  });
  it("credits what no transfer explains to the genesis balance first, then to outside transfers", async () => {
    const b = await run([tx("EX1", "U", 300), tx("U", "B1", 800)], { genesis: { U: 200 } });
    expect(b.exchanges).toBeCloseTo(300);
    expect(b.genesis).toBeCloseTo(200);
    expect(b.outside).toBeCloseTo(300);
  });
  it("credits a one-time reward wallet's own balance to the mint", async () => {
    expect((await run([tx(MINTED, "B1", 1000)])).mint).toBeCloseTo(1000);
  });
  it("books a capped history's unexplained share as too long to read", async () => {
    const b = await run([tx("C", "B1", 700)], { capped: ["C"] });
    expect(b.tooLong).toBeCloseTo(700);
    expect(b.genesis).toBe(0);
  });
  it("follows a net withdrawal forward: where it went, and what is still held", async () => {
    const b = await run([tx("B1", "W", 900), tx("W", "EX2", 300)]);
    expect(b.exchanges).toBeCloseTo(-300);
    expect(b.stillHeld).toBeCloseTo(-600);
  });
  it("stops at the last hop and below the pruning size", async () => {
    const b = await run([tx("X3", "X2", 50), tx("X2", "X1", 50), tx("X1", "B1", 50), tx("P", "B1", 0.5)], undefined, { maxHops: 2 });
    expect(b.beyondHops).toBeCloseTo(50);
    expect(b.pruned).toBeCloseTo(0.5);
  });
  it("counts a row two bridge wallets list once, and leaves the bridge's own transfers out", async () => {
    const dep = tx("EX1", "B1", 100);
    const sweep = tx("B1", "B2", 100);
    const b = await run([dep, sweep], { extra: { B2: [dep] } });
    expect(b.exchanges).toBeCloseTo(100);
  });
  it("leaves out every row after the study instant", async () => {
    expect((await run([tx("EX1", "B1", 100, "2026-07-01T00:00:00.000Z")])).exchanges).toBe(0);
  });
  it("names the traders as a terminal source", async () => {
    const b = await run([tx("R", "B1", 1000), tx("D", "B1", 10)], undefined, undefined, { relays: ["R"], owners: { D: "R" } });
    expect(b.traders).toBeCloseTo(1010);
  });
  it("sums to the bridge's net with the world", async () => {
    const rows = [tx("EX1", "U", 600), tx("FOUND", "U", 400), tx("U", "B1", 1000), tx("B1", "W", 900), tx("W", "EX2", 300), tx("C", "B2", 70)];
    const r = await traceSources(setup(), none, world(rows, { capped: ["C"] }));
    const total = BUCKETS.reduce((t, k) => t + r.buckets[k], 0);
    expect(total).toBeCloseTo(r.identity.net + r.identity.mint);
    expect(r.identity.net).toBeCloseTo(170);
  });
});

describe("cardRows", () => {
  it("folds the buckets into the card's five rows", () => {
    const b = Object.fromEntries(BUCKETS.map((k, i) => [k, i + 1])) as Parameters<typeof cardRows>[0];
    const { sources, parts } = cardRows(b);
    expect(sources).toEqual({ traders: 1, regular: 2 + 6 + 7 + 8 + 9, team: 3 + 4, mint: 5, untraced: 10 + 11 + 12 + 13 });
    expect(parts.regular.bridgedBack).toBe(9);
  });
});
