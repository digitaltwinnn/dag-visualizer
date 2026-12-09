import { describe, expect, it } from "vitest";
import type { HolderPartition } from "./holderGroups";
import { MINT_TO, supplyNoteFacts, type SupplyNoteInput } from "./noteFactsSupply";
import { MINT_CLASSES } from "./supplyFacts";
import type { MonthRead } from "./supplyMonth";
import type { SupplyStocks } from "./supplyStocks";

// THE SUPPLY NOTE'S FACTS (2026-12-05; the last 30 days since 2026-12-08): what the 30 days issued and
// removed and the net inflation they make, the stock, its cut and who holds it as the explorer lists
// them — the screen's own figures in the screen's own notation, and a floor only ever stated as one.

const STOCKS: SupplyStocks = { ledger: 4_000, delegated: 900, excess: 80, ledgerAt: 1, total: 3_920, circulated: 2_900, at: 2 };
const DOR = "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM";
const DED = "DAG0eQr94qUQSUhmYGNXt6CoBKWu5K6htvRMGC6M";
const names = { [DOR]: "Dor Technologies", [DED]: "Digital Evidence" };
const H = 3_600_000;
// 43,200 epochs ending at the newest one: issued = 4,000 × (1 − (1 + r)^−43,200) at the rule's rate.
const MONTH: MonthRead = {
  from: { ordinal: 7_260_000, epoch: 2_945_000, ts: 0 },
  to: { ordinal: 7_510_000, epoch: 2_988_200, ts: 720 * H },
  tipEpoch: 2_988_200,
  hours: 720,
  measured: 720,
  measuredFees: 3.05,
  fees: { byNet: { [DOR]: 2, [DED]: 0.8, unlistedChain: 0.15 }, unlisted: 0.05, transfers: 0.05 },
};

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
  month: MONTH,
  names,
  ...over,
});
const lines = (facts: { label: string; text: string }[]) => facts.map((f) => `${f.label}: ${f.text}`);

describe("supplyNoteFacts", () => {
  it("states the 30 days' issue and its split, the fees by line, the net inflation, the cut and each holder's whole share", () => {
    const out = supplyNoteFacts(input())!;
    expect(lines(out.facts)).toEqual([
      "$DAG issued in the last 30 days: 7.11",
      "$DAG issued to the Treasury in the last 30 days: 2.13",
      "$DAG issued to Stardust in the last 30 days: 1.78",
      "$DAG issued to validators in the last 30 days: 0.96",
      "$DAG issued to delegators in the last 30 days: 2.24",
      "$DAG removed in fees in the last 30 days: 3.05",
      "Dor Technologies fees in the last 30 days, in $DAG: 2",
      "Digital Evidence fees in the last 30 days, in $DAG: 0.8",
      "Unlisted networks' fees in the last 30 days, in $DAG: 0.2",
      "Transfer fees in the last 30 days, in $DAG: 0.05",
      "Net inflation a year, from the last 30 days: 1.2%",
      "The supply, in $DAG: 4K",
      "Liquid share of the supply: 72.5%",
      "Staked share of the supply: 25.5%",
      "Locked share of the supply: 2.0%",
      "Community share of the supply: 69.5%",
      "Exchanges share of the supply: 17.0%",
      "Bridge share of the supply: 10.0%",
      "Treasury share of the supply: 1.0%",
      "Team Foundation share of the supply: 0.5%",
    ]);
    expect(out.lead).toEqual({ kind: "now" });
    expect(out.names).toEqual(expect.arrayContaining(["Dor Technologies", "Exchanges", "Bridge", "Treasury"]));
    // No Team grouping: Team is spelled as its containers (user, 2026-12-07).
    expect(out.facts.some((f) => f.label.startsWith("Team share"))).toBe(false);
  });
  it("names every class of the mint by who receives it", () => {
    expect(Object.keys(MINT_TO).sort()).toEqual([...MINT_CLASSES].sort());
  });
  it("a share is held to the gate as a share: its value is the fraction, its text the screen's", () => {
    const f = supplyNoteFacts(input())!.facts.find((x) => x.label === "Exchanges share of the supply")!;
    expect(f.kind).toBe("share");
    expect(f.value).toBeCloseTo(0.17, 8);
  });
  it("leaves out a holder whose share is a floor or a ceiling", () => {
    const h = holders();
    h.unread.liquid.exchanges = 1;
    const labels = supplyNoteFacts(input({ holders: h }))!.facts.map((f) => f.label);
    expect(labels).not.toContain("Exchanges share of the supply");
    // Community is the remainder: a ceiling while a named wallet it subtracts was not read.
    expect(labels).not.toContain("Community share of the supply");
    expect(labels).toContain("Bridge share of the supply");
  });
  it("states the cut once the locked set's balances are read, and no cut at all before (Locked is theirs)", () => {
    const labels = supplyNoteFacts(input({ holders: null }))!.facts.map((f) => f.label);
    expect(labels).not.toContain("Liquid share of the supply");
    expect(labels).not.toContain("Locked share of the supply");
    expect(labels.some((l) => l.startsWith("Exchanges"))).toBe(false);
    expect(supplyNoteFacts(input())!.facts.map((f) => f.label)).toEqual(expect.arrayContaining(["Liquid share of the supply", "Staked share of the supply", "Locked share of the supply"]));
    const h = holders();
    h.locked = { noKey: null, frozen: 79 };
    expect(supplyNoteFacts(input({ holders: h }))!.facts.map((f) => f.label)).not.toContain("Locked share of the supply");
  });
  it("states the fees as a floor, with the hours read, only when an hour was not read", () => {
    const whole = supplyNoteFacts(input())!.facts.map((f) => f.label);
    expect(whole).not.toContain("Hours whose fees were read");
    expect(whole.some((l) => l.includes("at least"))).toBe(false);
    const short = supplyNoteFacts(input({ month: { ...MONTH, measured: 700 } }))!;
    expect(lines(short.facts)).toEqual(expect.arrayContaining([
      "Hours whose fees were read: 700",
      "Hours in the span: 720",
      "$DAG removed in fees in the last 30 days, at least: 3.05",
      "Dor Technologies fees in the last 30 days, in $DAG, at least: 2",
    ]));
  });
  it("is null with no stocks reading, no ledger or no 30-day reading", () => {
    expect(supplyNoteFacts(input({ stocks: null }))).toBeNull();
    expect(supplyNoteFacts(input({ stocks: { ...STOCKS, ledger: 0 } }))).toBeNull();
    expect(supplyNoteFacts(input({ month: null }))).toBeNull();
  });
});
