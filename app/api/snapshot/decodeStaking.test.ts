import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { decodeStaking } from "./decodeStaking";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/staking-${n}-global.json`, import.meta.url), "utf8")).value;
const LOCK = fx("lock"); // global 7465851
const DELEGATION = fx("delegation"); // global 7465860
const WITHDRAWAL = fx("withdrawal"); // global 7457171

describe("decodeStaking (real fixtures)", () => {
  it("decodes a token lock's source and amount in $DAG", () => {
    expect(decodeStaking(LOCK).staking!.locks[0]).toEqual({ source: "DAG8natv4F8eFmpbXGavfrQTsgDoon5zetYWxmCt", amount: 17805 });
  });
  it("decodes a delegation's source, node and amount", () => {
    const d = decodeStaking(DELEGATION).staking!.delegations;
    expect(d).toHaveLength(1);
    expect(d[0]).toEqual({
      source: "DAG8natv4F8eFmpbXGavfrQTsgDoon5zetYWxmCt",
      node: "c9c4e6d13463f38b1b6e4b21f4e44c5653f49a72b2330c2d20e35408e5e41e7128b6092b3a585d57bbebf12f96631ef4f7de1a47b02f699f92b2e59e88232e01",
      amount: 17805,
    });
  });
  it("a withdrawal carries no amount in the snapshot: the decoder leaves it null", () => {
    expect(decodeStaking(WITHDRAWAL).staking!.withdrawals).toEqual([
      { source: "DAG0bNEyf2gYocbbnL4h1rytaXnPkZy9DS5c6mvS", stakeRef: "35fa9e52af10d9047c4344e318d267a892027b4235eeb5e78d1d0acd1f0b4fb6", amount: null, rewards: null },
    ]);
  });
  it("a global with no staking event has no staking", () => {
    expect(decodeStaking({ tokenLockBlocks: [], activeDelegatedStakes: {}, delegatedStakesWithdrawals: {} }).staking).toBeUndefined();
    expect(decodeStaking(undefined)).toEqual({});
  });
});

describe("decodeStaking (tolerance)", () => {
  it("skips wrong types and missing keys, never throws", () => {
    const bad = {
      tokenLockBlocks: [null, { value: { tokenLocks: [{ value: { source: 5, amount: 1 } }, { value: { source: "DAGa", amount: "x" } }, { value: { source: "DAGa", amount: 2e8 } }] } }],
      activeDelegatedStakes: { DAGa: [{ value: { source: "DAGa", amount: 1e8 } }, "x"], DAGb: "nope" },
      delegatedStakesWithdrawals: [],
    };
    expect(decodeStaking(bad).staking).toEqual({ locks: [{ source: "DAGa", amount: 2 }], unlocks: [], delegations: [], withdrawals: [], collateral: { locks: [], withdrawals: [] } });
  });
  it("decodes node collateral (SYNTHETIC sample: no live example exists, shape follows the delegation schema)", () => {
    const s = decodeStaking({
      activeNodeCollaterals: { DAGn: [{ value: { source: "DAGn", nodeId: "abc", amount: 25e12, tokenLockRef: "h" } }] },
      nodeCollateralWithdrawals: { DAGn: [{ value: { source: "DAGn", collateralRef: "ref1" } }] },
    }).staking!;
    expect(s.collateral.locks).toEqual([{ source: "DAGn", amount: 250000 }]);
    expect(s.collateral.withdrawals).toEqual([{ source: "DAGn", ref: "ref1", amount: null }]);
  });
  it("reads the $DAG a snapshot unlocks from its TokenUnlock artifacts, and no other token's", () => {
    const artifacts = [
      { TokenUnlock: { tokenLockRef: "a", amount: 5e13, currencyId: null, source: "DAGw" } },
      { TokenUnlock: { tokenLockRef: "b", amount: 7e8, currencyId: "DAGmeta", source: "DAGw" } },
      { SomethingElse: {} },
    ];
    expect(decodeStaking({ artifacts }).staking!.unlocks).toEqual([{ source: "DAGw", amount: 500000 }]);
  });
  it("a lock of a metagraph's token is not a $DAG lock", () => {
    const lock = (currencyId: string | null) => ({ value: { tokenLocks: [{ value: { source: "DAGa", amount: 2e8, currencyId } }] } });
    expect(decodeStaking({ tokenLockBlocks: [lock("DAGmeta")] }).staking).toBeUndefined();
    expect(decodeStaking({ tokenLockBlocks: [lock(null)] }).staking!.locks).toHaveLength(1);
  });
});
