import { describe, expect, it } from "vitest";
import { earnedBy, manifoldReading, nodeRowOfPeer, peerByAddress } from "./manifoldRows";
import type { NodeRow, SnapshotExact } from "./types";

const read = (rewards?: { address: string; amount: number }[]) =>
  ({ mint: { byClass: { protocol: 0, stardust: 0, validators: 0, delegators: 0 }, recipients: rewards?.length ?? 2, delegators: 0, validatorRewards: rewards } }) as unknown as SnapshotExact;

describe("manifoldReading", () => {
  it("sums each recipient over the window, largest first", () => {
    const exact = { 1: read([{ address: "A", amount: 1 }, { address: "B", amount: 5 }]), 2: read([{ address: "A", amount: 2 }]) };
    const r = manifoldReading([{ ordinal: 1 }, { ordinal: 2 }, { ordinal: 2 }, { ordinal: 3 }], exact);
    expect(r.rows).toEqual([{ address: "B", amount: 5 }, { address: "A", amount: 3 }]);
    expect(r.complete).toBe(true);
  });
  it("counts the active validators in the newest mint read, not the window", () => {
    const exact = { 1: read([{ address: "A", amount: 1 }, { address: "B", amount: 1 }, { address: "C", amount: 1 }]), 2: read([{ address: "A", amount: 1 }, { address: "A", amount: 1 }]) };
    const r = manifoldReading([{ ordinal: 2 }, { ordinal: 1 }], exact);
    expect(r.active).toBe(1);
    expect(r.activeOrdinal).toBe(2);
  });
  it("is a floor when a mint read predates the recipient list, and names no one it did not read", () => {
    const r = manifoldReading([{ ordinal: 1 }, { ordinal: 2 }], { 1: read(undefined), 2: read([{ address: "A", amount: 1 }]) });
    expect(r.complete).toBe(false);
    expect(r.rows).toEqual([{ address: "A", amount: 1 }]);
  });
  it("reads nothing when no mint landed", () => {
    const r = manifoldReading([{ ordinal: 1 }], {});
    expect(r).toEqual({ rows: [], active: null, activeOrdinal: null, complete: true });
  });
  it("earnedBy is null for an address no read paid", () => {
    const r = manifoldReading([{ ordinal: 1 }], { 1: read([{ address: "A", amount: 2 }]) });
    expect(earnedBy(r, "A")).toBe(2);
    expect(earnedBy(r, "Z")).toBeNull();
  });
});

describe("resolving a recipient to a node", () => {
  it("inverts the wallets map", () => {
    expect(peerByAddress({ p1: "DAGa", p2: "DAGb" }).get("DAGb")).toBe("p2");
    expect(peerByAddress({}).get("DAGa")).toBeUndefined();
  });
  it("finds the app's row by the primary id or any layer id, else null", () => {
    const rows = [{ id: "p1" }, { id: "x", ids: ["x", "p2"] }] as unknown as NodeRow[];
    expect(nodeRowOfPeer(rows, "p1")).toBe(rows[0]);
    expect(nodeRowOfPeer(rows, "p2")).toBe(rows[1]);
    expect(nodeRowOfPeer(rows, "p3")).toBeNull();
  });
});
