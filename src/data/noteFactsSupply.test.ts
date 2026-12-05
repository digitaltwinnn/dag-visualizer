import { describe, expect, it } from "vitest";
import type { HolderPartition } from "./holderGroups";
import { NOTE_FEE_NETS, NOTE_GROUPS, supplyNoteFacts, type SupplyNoteInput } from "./noteFactsSupply";
import type { SupplyStocks } from "./supplyStocks";
import type { SnapshotExact } from "./types";

// THE SUPPLY NOTE'S FACTS (2026-12-05): the stock, its cut, who holds it, and the live window's mint
// and fees — the screen's own figures in the screen's own notation, and nothing that is a floor.

const STOCKS: SupplyStocks = { ledger: 4_000, delegated: 900, locked: 80, ledgerAt: 1, total: 3_920, circulated: 2_900, at: 2 };
const names = { dor: "Dor Technologies", ded: "Digital Evidence", ndt: "NDT" };
const keyOf = (id: string) => (id in names ? id : null);

const ex = (ordinal: number, perMeta: Record<string, number>, blockFee: number[] = [], mint?: number): SnapshotExact =>
  ({
    ordinal,
    totalFee: Object.values(perMeta).reduce((a, b) => a + b, 0),
    perMeta: Object.fromEntries(Object.entries(perMeta).map(([id, fee]) => [id, { fee }])),
    blocks: blockFee.map((fee) => ({ fee })),
    ...(mint != null ? { mint: { byClass: { protocol: mint * 0.3, stardust: mint * 0.25, validators: mint * 0.135, delegators: mint * 0.315 } } } : {}),
  }) as unknown as SnapshotExact;

const zeros = { treasury: 0, stardust: 0, foundation: 0, exchanges: 0, bridge: 0, metagraphs: 0, community: 0 };
const holders = (over: Partial<HolderPartition> = {}): HolderPartition => ({
  liquid: { ...zeros, treasury: 40, exchanges: 680, bridge: 400, community: 1_780 },
  staked: { ...zeros, foundation: 20, community: 1_000 },
  locked: { noKey: 1, frozen: 79 },
  labelsOk: true,
  mismatch: null,
  stakedMismatch: null,
  wallets: [],
  ungrouped: [],
  unread: { liquid: { ...zeros }, staked: { ...zeros }, wallets: 0 },
  read: { liquid: { ...zeros, treasury: 1, exchanges: 1, bridge: 1 }, staked: { ...zeros, foundation: 1 } },
  stakeAt: null,
  stakeAtOf: { treasury: null, stardust: null, foundation: null, exchanges: null, bridge: null, metagraphs: null, community: null },
  holdersAt: null,
  metagraphs: [],
  unreadNets: [],
  partial: false,
  ...over,
});

const input = (over: Partial<SupplyNoteInput> = {}): SupplyNoteInput => ({
  stocks: STOCKS,
  holders: holders(),
  ticks: [
    { ordinal: 1, exact: ex(1, { dor: 1.5e8, ded: 0.5e8, ndt: 0.1e8, other: 0.2e8 }, [0.25], 1_000) },
    { ordinal: 2, exact: ex(2, { dor: 0.5e8 }) },
  ],
  names,
  keyOf,
  endMs: Date.UTC(2026, 11, 5, 9, 45),
  ...over,
});
const lines = (facts: { label: string; text: string }[]) => facts.map((f) => `${f.label}: ${f.text}`);

describe("supplyNoteFacts", () => {
  it("states the window's mint and fees, the busiest payers, the supply's cut and each group's whole share", () => {
    const out = supplyNoteFacts(input())!;
    expect(lines(out.facts)).toEqual([
      "Window end, the newest global snapshot: 09:45 UTC",
      "$DAG minted in the window: 1K",
      "$DAG paid in fees in the window: 3.05",
      "Fees as a share of the mint, in the window: 0.3%",
      "Dor Technologies $DAG paid in fees in the window: 2",
      "Digital Evidence $DAG paid in fees in the window: 0.5",
      "The supply, in $DAG: 4K",
      "Liquid share of the supply: 72.5%",
      "Staked share of the supply: 25.5%",
      "Locked share of the supply: 2.0%",
      "Team share of the supply: 1.5%",
      "Exchanges share of the supply: 17.0%",
      "Bridge share of the supply: 10.0%",
      "Community share of the supply: 69.5%",
    ]);
    expect(out.lead).toEqual({ kind: "now" });
    expect(out.names).toEqual(expect.arrayContaining(["Dor Technologies", "Exchanges", "Community"]));
    expect(out.facts.filter((f) => f.label.endsWith("paid in fees in the window") && f.label !== "$DAG paid in fees in the window")).toHaveLength(NOTE_FEE_NETS);
    // Metagraphs holds nothing here: an empty group is not listed.
    expect(NOTE_GROUPS).toEqual(["team", "exchanges", "bridge", "community", "metagraphs"]);
  });
  it("a share is held to the gate as a share: its value is the fraction, its text the screen's", () => {
    const f = supplyNoteFacts(input())!.facts.find((x) => x.label === "Exchanges share of the supply")!;
    expect(f.kind).toBe("share");
    expect(f.value).toBeCloseTo(0.17, 8);
  });
  it("leaves out a group whose share is a floor or a ceiling", () => {
    const h = holders();
    h.unread.liquid.exchanges = 1;
    const labels = supplyNoteFacts(input({ holders: h }))!.facts.map((f) => f.label);
    expect(labels).not.toContain("Exchanges share of the supply");
    // Community is the remainder: a ceiling while a named wallet it subtracts was not read.
    expect(labels).not.toContain("Community share of the supply");
    expect(labels).toContain("Bridge share of the supply");
  });
  it("states the cut alone when the holder groups were not read", () => {
    const labels = supplyNoteFacts(input({ holders: null }))!.facts.map((f) => f.label);
    expect(labels).toContain("Liquid share of the supply");
    expect(labels.some((l) => l.startsWith("Exchanges"))).toBe(false);
  });
  it("says how many global snapshots were read only when a read is missing", () => {
    const whole = supplyNoteFacts(input())!.facts.map((f) => f.label);
    expect(whole).not.toContain("Global snapshots read");
    const short = supplyNoteFacts(input({ ticks: [...input().ticks, { ordinal: 3, exact: null }] }))!;
    expect(lines(short.facts)).toEqual(expect.arrayContaining(["Global snapshots read: 2", "Global snapshots in the window: 3"]));
  });
  it("states no share of the mint where nothing was minted", () => {
    const out = supplyNoteFacts(input({ ticks: [{ ordinal: 2, exact: ex(2, { dor: 0.5e8 }) }] }))!;
    expect(out.facts.map((f) => f.label)).not.toContain("Fees as a share of the mint, in the window");
  });
  it("is null with no stocks reading or no exact read", () => {
    expect(supplyNoteFacts(input({ stocks: null }))).toBeNull();
    expect(supplyNoteFacts(input({ ticks: [{ ordinal: 1, exact: null }] }))).toBeNull();
    expect(supplyNoteFacts(input({ ticks: [] }))).toBeNull();
  });
});
