import { describe, expect, it } from "vitest";
import { payoutsBetween, unbondingTotals, withdrawalAmount, type Unbonding } from "./unbonding";

const Q: Unbonding[] = [
  { source: "DAGa", principal: 10, rewards: 1, endEpoch: 110 },
  { source: "DAGb", principal: 20, rewards: 2, endEpoch: 105 },
  { source: "DAGc", principal: 30, rewards: 3, endEpoch: 100 },
  { source: "DAGd", principal: 40, rewards: 4, endEpoch: 121 },
];
const W = (source: string) => ({ source, stakeRef: "r", amount: null, rewards: null });

describe("payoutsBetween", () => {
  it("a payout is detected once, when its end epoch passes (from, to]", () => {
    expect(payoutsBetween(Q, 100, 110).map((u) => u.endEpoch)).toEqual([105, 110]);
    expect(payoutsBetween(Q, 110, 120).map((u) => u.endEpoch)).not.toContain(110);
    expect(payoutsBetween(Q, 110, 121).map((u) => u.endEpoch)).toEqual([121]);
    expect(payoutsBetween(Q, 110, 110)).toEqual([]);
  });
});

describe("withdrawalAmount", () => {
  it("finds a withdrawal's amount by its source", () => {
    expect(withdrawalAmount(W("DAGb"), Q)).toEqual({ principal: 20, rewards: 2 });
  });
  it("is null when the queue has no entry (the card says amount not known)", () => {
    expect(withdrawalAmount(W("DAGz"), Q)).toBeNull();
  });
  const two: Unbonding[] = [
    { source: "DAGa", principal: 1, rewards: 0, endEpoch: 5, acceptedOrdinal: 100 },
    { source: "DAGa", principal: 2, rewards: 0, endEpoch: 6, acceptedOrdinal: 200 },
  ];
  it("tells a source's several entries apart by the global that carried it (accepted = ordinal - 1)", () => {
    expect(withdrawalAmount(W("DAGa"), two, 201)).toEqual({ principal: 2, rewards: 0 });
    expect(withdrawalAmount(W("DAGa"), two, 101)).toEqual({ principal: 1, rewards: 0 });
    expect(withdrawalAmount(W("DAGa"), two)).toBeNull();
    expect(withdrawalAmount(W("DAGa"), two, 300)).toBeNull();
  });
  it("a mixed queue: an entry with no ordinal is no match once a sibling carries a different one", () => {
    const mixed: Unbonding[] = [
      { source: "DAGa", principal: 1, rewards: 0, endEpoch: 5, acceptedOrdinal: 100 },
      { source: "DAGa", principal: 2, rewards: 0, endEpoch: 6 },
    ];
    expect(withdrawalAmount(W("DAGa"), mixed, 300)).toBeNull();
    // A sibling that matches leaves the unordinaled entry a second candidate: ambiguous, not guessed.
    expect(withdrawalAmount(W("DAGa"), mixed, 101)).toBeNull();
    // Without an ordinal the source alone is ambiguous across two entries.
    expect(withdrawalAmount(W("DAGa"), mixed)).toBeNull();
    // An unordinaled entry alone still matches by source.
    expect(withdrawalAmount(W("DAGa"), [mixed[1]!], 300)).toEqual({ principal: 2, rewards: 0 });
  });
  it("a single entry of another withdrawal is not this one's amount", () => {
    const one: Unbonding[] = [{ source: "DAGa", principal: 9, rewards: 0, endEpoch: 6, acceptedOrdinal: 200 }];
    expect(withdrawalAmount(W("DAGa"), one, 100)).toBeNull();
    expect(withdrawalAmount(W("DAGa"), one, 201)).toEqual({ principal: 9, rewards: 0 });
    expect(withdrawalAmount(W("DAGa"), one)).toEqual({ principal: 9, rewards: 0 });
  });
});

describe("unbondingTotals", () => {
  it("counts and sums the queue", () => {
    expect(unbondingTotals(Q)).toEqual({ count: 4, principal: 100, rewards: 10 });
    expect(unbondingTotals([])).toEqual({ count: 0, principal: 0, rewards: 0 });
  });
});
