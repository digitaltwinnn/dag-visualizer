import { describe, expect, it } from "vitest";
import { peerByAddress } from "./manifoldRows";

describe("resolving a recipient to a node", () => {
  it("inverts the wallets map", () => {
    expect(peerByAddress({ p1: "DAGa", p2: "DAGb" }).get("DAGb")).toBe("p2");
    expect(peerByAddress({}).get("DAGa")).toBeUndefined();
  });
});
