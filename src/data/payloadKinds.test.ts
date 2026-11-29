import { describe, it, expect } from "vitest";
import { dataLaneLead, kindOf, PAYLOAD_LANES, payloadTabs, transactionsLead, parsePayload, payloadKinds, STATE_LANE_LEAD, STATE_PROOF_LABEL, stateSchema, unifyFieldKinds } from "./payloadKinds";

describe("kindOf", () => {
  it("names a single-key wrapper by its key — the shape mainnet actually anchors", () => {
    expect(kindOf({ MetagraphBatchMessage: { batchId: "b1", root: "0xab" } })).toBe(
      "MetagraphBatchMessage",
    );
  });

  it("signs a flat multi-field record with its own field list", () => {
    expect(kindOf({ deviceId: "d1", ts: 12, value: 3 })).toBe("deviceId · ts · value");
  });

  it("names non-objects by JSON type, and keeps null and array distinct from object", () => {
    expect(kindOf(42)).toBe("number");
    expect(kindOf("x")).toBe("string");
    expect(kindOf(true)).toBe("boolean");
    expect(kindOf(null)).toBe("null");
    expect(kindOf([1, 2])).toBe("array");
    expect(kindOf({})).toBe("{}");
  });
});

describe("payloadKinds", () => {
  it("groups records of the same kind and counts them", () => {
    const rows = payloadKinds([
      { MetagraphBatchMessage: { a: 1 } },
      { MetagraphBatchMessage: { a: 2 } },
      { MetagraphBatchMessage: { a: 3 } },
    ]);
    expect(rows).toEqual([{ kind: "MetagraphBatchMessage", fields: null, count: 3 }]);
  });

  it("keeps kinds in order of first appearance, so the table is deterministic", () => {
    const rows = payloadKinds([{ B: 1 }, { A: 1 }, { B: 2 }]);
    expect(rows.map((r) => r.kind)).toEqual(["B", "A"]);
    expect(rows).toEqual([
      { kind: "B", fields: null, count: 2 },
      { kind: "A", fields: null, count: 1 },
    ]);
  });

  it("counts a non-array payload as the one record it is, rather than hiding it", () => {
    expect(payloadKinds({ state: { a: 1 } })).toEqual([{ kind: "state", fields: null, count: 1 }]);
    expect(payloadKinds(7)).toEqual([{ kind: "number", fields: null, count: 1 }]);
  });

  it("reads an absent or empty payload as no rows — the lane then shows only its raw section", () => {
    expect(payloadKinds(null)).toEqual([]);
    expect(payloadKinds(undefined)).toEqual([]);
    expect(payloadKinds([])).toEqual([]);
  });
});

// The lane words are shared by the metagraph-snapshot CARD's two sections and the raw layer's two
// lane tabs — one subject disclosed at two levels, so they must be the same two words.
describe("PAYLOAD_LANES", () => {
  it("names both lanes, distinctly", () => {
    for (const lane of [PAYLOAD_LANES.state, PAYLOAD_LANES.data]) expect(lane.name.length).toBeGreaterThan(0);
    expect(PAYLOAD_LANES.state.name).not.toBe(PAYLOAD_LANES.data.name);
    expect(PAYLOAD_LANES.data.name).toBe("Data blocks");
  });
});

// User, 2026-11-19: each lane says what it is, in plain words, at its top.
describe("the lanes' sentences", () => {
  it("the Data blocks lane counts what came in, singular and plural, and never guesses an unknown count", () => {
    expect(dataLaneLead(12, 3)).toBe("The new data this snapshot received: 12 updates in 3 blocks, from its data layer (dL1).");
    expect(dataLaneLead(1, 1)).toBe("The new data this snapshot received: 1 update in 1 block, from its data layer (dL1).");
    expect(dataLaneLead(0, 0)).toBe("This snapshot received no new data.");
    // Blocks with no updates keep their count (review): an empty block is still a block.
    expect(dataLaneLead(0, 2)).toBe("This snapshot received 2 data blocks with no updates.");
    expect(dataLaneLead(undefined, 3)).toBe("The new data this snapshot received, from its data layer (dL1).");
  });
  it("the State lane names the record and its off-chain proof", () => {
    expect(STATE_LANE_LEAD).toMatch(/own record/);
    expect(STATE_PROOF_LABEL).toBe("Proof of the off-chain record");
  });
});

describe("parsePayload", () => {
  it("decodes JSON, and feeds payloadKinds directly", () => {
    expect(parsePayload('[{"a":1},{"a":2}]')).toEqual([{ a: 1 }, { a: 2 }]);
    expect(payloadKinds(parsePayload('[{"a":1},{"a":2}]'))).toEqual([{ kind: "a", fields: null, count: 2 }]);
  });

  it("keeps an undecodable payload as its own string rather than hiding it", () => {
    expect(parsePayload("not json")).toBe("not json");
  });

  it("treats an absent payload as nothing, which yields no kinds", () => {
    expect(parsePayload(undefined)).toBeNull();
    expect(parsePayload("")).toBeNull();
    expect(payloadKinds(parsePayload(undefined))).toEqual([]);
  });
});

describe("payloadKinds · fields (the schema as structure, 2026-08-13)", () => {
  it("a flat multi-field record carries its field names in record order; one-word kinds carry null", () => {
    const rows = payloadKinds([
      { publicId: 1, signature: "s", dts: 2 },
      { MetagraphBatchMessage: { root: "r" } },
      "str",
    ]);
    expect(rows.find((r) => r.kind === "publicId · signature · dts")?.fields).toEqual(["publicId", "signature", "dts"]);
    expect(rows.find((r) => r.kind === "MetagraphBatchMessage")?.fields).toBeNull();
    expect(rows.find((r) => r.kind === "string")?.fields).toBeNull();
  });
});

describe("stateSchema (user, 2026-08-14 — the state's record schema, one level under each key)", () => {
  it("an array-valued key carries its records' field chips (the DOR shape)", () => {
    const rows = stateSchema({ updates: [{ deviceId: "a", dts: 1 }, { deviceId: "b", dts: 2 }] });
    expect(rows).toEqual([
      { key: "updates", count: 2, kinds: [{ kind: "deviceId · dts", fields: ["deviceId", "dts"], count: 2 }] },
    ]);
  });
  it("a keyed map reads its VALUES as the records (the DED shape); scalars have none", () => {
    const rows = stateSchema({ latestUpdates: { addr1: { ordinal: 1, hash: "h" } }, counter: 7 });
    expect(rows[0]).toEqual({
      key: "latestUpdates", count: 1, kinds: [{ kind: "ordinal · hash", fields: ["ordinal", "hash"], count: 1 }],
    });
    expect(rows[1]).toEqual({ key: "counter", count: 1, kinds: [] });
  });
  it("a non-object state has no schema to claim", () => {
    expect(stateSchema("opaque")).toEqual([]);
    expect(stateSchema(null)).toEqual([]);
  });
});

describe("unifyFieldKinds (user, 2026-08-14 — near-identical shapes stop repeating)", () => {
  it("field-signature kinds merge into one union row, counts summed, order first-appearance", () => {
    const rows = unifyFieldKinds([
      { kind: "a · b", fields: ["a", "b"], count: 5 },
      { kind: "a · b · c", fields: ["a", "b", "c"], count: 2 },
    ]);
    expect(rows).toEqual([{ kind: "a · b · c", fields: ["a", "b", "c"], count: 7 }]);
  });
  it("wrapper/type kinds stay their own rows", () => {
    const rows = unifyFieldKinds([
      { kind: "MetagraphBatchMessage", fields: null, count: 3 },
      { kind: "a · b", fields: ["a", "b"], count: 1 },
      { kind: "b · d", fields: ["b", "d"], count: 1 },
    ]);
    expect(rows).toEqual([
      { kind: "MetagraphBatchMessage", fields: null, count: 3 },
      { kind: "a · b · d", fields: ["a", "b", "d"], count: 2 },
    ]);
  });
  it("a single field kind passes through untouched", () => {
    const one = [{ kind: "a · b", fields: ["a", "b"], count: 4 }];
    expect(unifyFieldKinds(one)).toEqual(one);
  });
});

describe("payloadTabs — a tab per layer the network runs (user, 2026-11-29, option 3 of three-questions C)", () => {
  it("states State always, then the layers the network declares, in the flow's order", () => {
    expect(payloadTabs(["l0", "dl1", "cl1"])).toEqual(["state", "transactions", "data"]);
    expect(payloadTabs(["l0", "cl1"])).toEqual(["state", "transactions"]);
    expect(payloadTabs(["l0", "dl1"])).toEqual(["state", "data"]);
  });
  it("reads nothing declared as unknown, never a guessed absence: every tab stands", () => {
    expect(payloadTabs(null)).toEqual(["state", "transactions", "data"]);
    expect(payloadTabs([])).toEqual(["state", "transactions", "data"]);
  });
  it("names the new lane", () => {
    expect(PAYLOAD_LANES.transactions.name).toBe("Transactions");
  });
});

describe("transactionsLead — what the currency layer brought, one sentence", () => {
  it("says what the lane is while nothing is read", () => {
    expect(transactionsLead(undefined, null)).toBe("The transfers this snapshot accepted, from its currency layer (cL1).");
  });
  it("says none plainly", () => {
    expect(transactionsLead(0, null)).toBe("This snapshot accepted no transaction blocks.");
  });
  it("counts the blocks before their transfers are read", () => {
    expect(transactionsLead(2, null)).toBe("This snapshot accepted 2 transaction blocks.");
    expect(transactionsLead(1, null)).toBe("This snapshot accepted 1 transaction block.");
  });
  it("counts the transfers and what they moved once read", () => {
    expect(transactionsLead(2, { transfers: 4, moved: "1.25K PACA" })).toBe("This snapshot accepted 4 transfers in 2 blocks, moving 1.25K PACA.");
    expect(transactionsLead(1, { transfers: 1, moved: "40 BIOFI" })).toBe("This snapshot accepted 1 transfer in 1 block, moving 40 BIOFI.");
  });
});
