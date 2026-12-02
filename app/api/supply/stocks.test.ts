import { describe, expect, it, vi } from "vitest";
import { readStocks } from "./stocks";

const answers: Record<string, unknown> = {
  "/dag/total-supply": { ordinal: 1, total: 395600000000000000 },
  "/dag/circulated-supply": { ordinal: 1, circulated: 292470000000000000 },
  "/delegated-stakes/rewards-info": { totalDagAmount: 404000000000000000, totalDelegatedAmount: 100000000000000000 },
};
const byPath = (url: string) => Promise.resolve(answers[new URL(url).pathname]);

describe("readStocks", () => {
  it("throws when any of the three reads fails, never a mixed reading", async () => {
    const getJson = vi.fn()
      .mockResolvedValueOnce({ total: 395600000000000000 })
      .mockResolvedValueOnce({ circulated: 292470000000000000 })
      .mockRejectedValueOnce(new Error("503"));
    await expect(readStocks(getJson)).rejects.toThrow();
  });
  it("converts datum to $DAG, each field from its own endpoint", async () => {
    expect(await readStocks(byPath, "https://l0.test", () => 7)).toEqual({
      ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9, at: 7,
    });
  });
  it("throws on a body that is not an amount", async () => {
    await expect(readStocks((u) => (u.endsWith("total-supply") ? Promise.resolve({ total: "x" }) : byPath(u)))).rejects.toThrow();
    await expect(readStocks(() => Promise.resolve(null))).rejects.toThrow();
  });
});
