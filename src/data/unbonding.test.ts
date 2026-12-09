import { describe, expect, it } from "vitest";
import { WITHDRAWAL_TIME_LIMIT, unbondingTotals, withdrawalAmount, type Unbonding } from "./unbonding";

const Q: Unbonding[] = [
  { source: "DAGa", principal: 10, rewards: 1, endEpoch: 110 },
  { source: "DAGb", principal: 20, rewards: 2, endEpoch: 105 },
  { source: "DAGc", principal: 30, rewards: 3, endEpoch: 100 },
  { source: "DAGd", principal: 40, rewards: 4, endEpoch: 121 },
];
const W = (source: string) => ({ source, stakeRef: "r", amount: null, rewards: null });

describe("withdrawalAmount", () => {
  // A withdrawal accepted in epoch E is released at E + WITHDRAWAL_TIME_LIMIT (Tessellation v3.6.2).
  const E = 2_963_764;
  it("the mainnet withdrawal limit is the protocol's 27,914 epochs", () => {
    expect(WITHDRAWAL_TIME_LIMIT).toBe(27_914);
  });
  it("the live sample: global 7366761 (epoch 2963764) carries the withdrawal DAGScan ends at 2991678, its acceptedOrdinal two before", () => {
    // fees-dagscan-unstakes-now.json, 2026-12-09: three of DAG0q1oV…'s entries, one epoch apart.
    const live: Unbonding[] = [
      { source: "DAG0q1oV3MPZtRWCKeMufuip1M4bMLuihToeLTxZ", principal: 50_000, rewards: 1354.24864384, endEpoch: 2_991_678, acceptedOrdinal: 7_366_759 },
      { source: "DAG0q1oV3MPZtRWCKeMufuip1M4bMLuihToeLTxZ", principal: 50_000, rewards: 1354.28674122, endEpoch: 2_991_679, acceptedOrdinal: 7_366_765 },
      { source: "DAG0q1oV3MPZtRWCKeMufuip1M4bMLuihToeLTxZ", principal: 50_000, rewards: 1354.32484288, endEpoch: 2_991_680, acceptedOrdinal: 7_366_771 },
    ];
    expect(withdrawalAmount(W("DAG0q1oV3MPZtRWCKeMufuip1M4bMLuihToeLTxZ"), live, 2_963_764)).toEqual({ principal: 50_000, rewards: 1354.24864384 });
    expect(withdrawalAmount(W("DAG0q1oV3MPZtRWCKeMufuip1M4bMLuihToeLTxZ"), live, 2_963_765)).toEqual({ principal: 50_000, rewards: 1354.28674122 });
  });
  it("finds a withdrawal's amount by its source and the carrying global's epoch", () => {
    const q: Unbonding[] = [
      { source: "DAGa", principal: 10, rewards: 1, endEpoch: E + WITHDRAWAL_TIME_LIMIT },
      { source: "DAGb", principal: 20, rewards: 2, endEpoch: E + WITHDRAWAL_TIME_LIMIT },
    ];
    expect(withdrawalAmount(W("DAGb"), q, E)).toEqual({ principal: 20, rewards: 2 });
  });
  it("is null when the queue has no entry of that source and epoch (the card says amount not known)", () => {
    const q: Unbonding[] = [{ source: "DAGa", principal: 10, rewards: 1, endEpoch: E + WITHDRAWAL_TIME_LIMIT }];
    expect(withdrawalAmount(W("DAGz"), q, E)).toBeNull();
    // The same wallet's withdrawal of another epoch is not this one's (a paid one left the queue).
    expect(withdrawalAmount(W("DAGa"), q, E - 1)).toBeNull();
    expect(withdrawalAmount(W("DAGa"), q, E + 1)).toBeNull();
  });
  it("is null without the carrying epoch: the source alone is never the join", () => {
    const q: Unbonding[] = [{ source: "DAGa", principal: 10, rewards: 1, endEpoch: E + WITHDRAWAL_TIME_LIMIT }];
    expect(withdrawalAmount(W("DAGa"), q)).toBeNull();
  });
  it("one wallet's several withdrawals in one epoch are ambiguous: none is picked", () => {
    const two: Unbonding[] = [
      { source: "DAGa", principal: 1, rewards: 0, endEpoch: E + WITHDRAWAL_TIME_LIMIT },
      { source: "DAGa", principal: 2, rewards: 0, endEpoch: E + WITHDRAWAL_TIME_LIMIT },
    ];
    expect(withdrawalAmount(W("DAGa"), two, E)).toBeNull();
  });
  it("never reads the queue's acceptedOrdinal as the carrying global", () => {
    const q: Unbonding[] = [{ source: "DAGa", principal: 9, rewards: 0, endEpoch: E + WITHDRAWAL_TIME_LIMIT, acceptedOrdinal: 100 }];
    expect(withdrawalAmount(W("DAGa"), q, E)).toEqual({ principal: 9, rewards: 0 });
  });
});

describe("unbondingTotals", () => {
  it("counts and sums the queue", () => {
    expect(unbondingTotals(Q)).toEqual({ count: 4, principal: 100, rewards: 10 });
    expect(unbondingTotals([])).toEqual({ count: 0, principal: 0, rewards: 0 });
  });
});
