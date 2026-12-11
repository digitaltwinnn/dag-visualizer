import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));

import { STRANDED_STARDUST } from "@/src/data/supplyFacts";
import { LABEL_QUERIES, fetchLabels, readLabels } from "./labels";

const H = "https://dagscan.test";
const holder = (address: string, label: string | null, frozen = false) => ({ address, label, frozen, balance: 1 });
const ANSWERS: Record<string, unknown> = {
  exchange: { matchCount: 2, holderCount: 30202, frozenHolders: 5, holders: [holder("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange"), holder("DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar", "Gate Exchange")] },
  bridge: { matchCount: 1, holders: [holder("DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", "Bridge Cold Wallet")] },
  "team foundation": { matchCount: 1, holders: [holder("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", "Team Foundation")] },
  treasury: { matchCount: 2, holders: [holder("DAG4nBMH7KwFAnpfB6VaFRaKEwACNSidzeMuPtgV", "Lattice Treasury"), holder("DAG3RunYhpmsCkcnxTEAMk8dPj6uPDsdcLi7wG99", null)] },
  stardust: { matchCount: 2, holders: [holder(STRANDED_STARDUST, "Stardust Collective", true), holder("DAG0qgcEbMk8vQL6VrnbhMreNeEFXk12v1BvERCb", "Stardust Collective")] },
  distribution: { matchCount: 2, holders: [holder("DAG8BSw4tGn269vbF9wor4FGd4yt9XGdJuiMb6uS", "Data Pool Distribution"), holder("DAG6stSuh8C46VVHvFybyCjdC4UPu42xXq2Si9Z3", "Softnode Reward Distribution")] },
};
const byQuery = (u: string) => Promise.resolve(ANSWERS[new URL(u).searchParams.get("q")!]);

describe("DAGScan's labels", () => {
  it("searches every term, keeping labelled wallets and dropping frozen, locked and unlabelled ones", async () => {
    const getJson = vi.fn(byQuery);
    const got = (await fetchLabels(getJson, H)).labels;
    expect(getJson.mock.calls.map((c) => new URL(c[0]).searchParams.get("q"))).toEqual([...LABEL_QUERIES]);
    expect(getJson.mock.calls[0]![0]).toBe(`${H}/wallets?q=exchange`);
    expect(got).toEqual([
      { address: "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", label: "Kucoin Exchange" },
      { address: "DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar", label: "Gate Exchange" },
      { address: "DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", label: "Bridge Cold Wallet" },
      { address: "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", label: "Team Foundation" },
      { address: "DAG4nBMH7KwFAnpfB6VaFRaKEwACNSidzeMuPtgV", label: "Lattice Treasury" },
      { address: "DAG8BSw4tGn269vbF9wor4FGd4yt9XGdJuiMb6uS", label: "Data Pool Distribution" },
      { address: "DAG6stSuh8C46VVHvFybyCjdC4UPu42xXq2Si9Z3", label: "Softnode Reward Distribution" },
    ]);
  });
  it("pages a search past one page by offset", async () => {
    const getJson = vi.fn(async (u: string) => {
      const q = new URL(u).searchParams;
      if (q.get("q") !== "exchange") return { matchCount: 0, holders: [] };
      return q.get("offset") === "1"
        ? { matchCount: 2, holders: [holder("DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar", "Gate Exchange")] }
        : { matchCount: 2, holders: [holder("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange")] };
    });
    expect((await fetchLabels(getJson, H)).labels.map((l) => l.label)).toEqual(["Kucoin Exchange", "Gate Exchange"]);
  });
  it("is all or nothing past the page cap: a search with matches left over throws, never a partial group", async () => {
    let n = 0;
    const getJson = async (u: string) => {
      if (new URL(u).searchParams.get("q") !== "exchange") return { matchCount: 0, holders: [] };
      return { matchCount: 1000, holders: [holder(`DAG${String(n++).padStart(37, "x")}`, "Kucoin Exchange")] };
    };
    await expect(fetchLabels(getJson, H)).rejects.toThrow(/more than 5 pages/);
  });
  it("keeps the first of two labels for one address, and says so", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2";
    const getJson = (u: string) => Promise.resolve({ matchCount: 1, holders: [holder(a, new URL(u).searchParams.get("q") === "exchange" ? "Kucoin Exchange" : "Bridge Hot Wallet")] });
    expect((await fetchLabels(getJson, H)).labels).toEqual([{ address: a, label: "Kucoin Exchange" }]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it("is all or nothing: one failed or malformed search throws", async () => {
    await expect(fetchLabels((u) => (u.includes("bridge") ? Promise.reject(new Error("503")) : byQuery(u)), H)).rejects.toThrow();
    await expect(fetchLabels((u) => (u.includes("bridge") ? Promise.resolve({ error: "x" }) : byQuery(u)), H)).rejects.toThrow();
  });
  it("keeps DAGScan's holder count — the holders and the frozen ones it leaves out — from the pages", async () => {
    expect((await fetchLabels(byQuery, H)).holders).toEqual({ count: 30202, frozen: 5 });
  });
  it("reads no holder count when the pages state none, without failing the labels", async () => {
    const getJson = () => Promise.resolve({ matchCount: 0, holderCount: "many", holders: [] });
    expect(await fetchLabels(getJson, H)).toEqual({ labels: [], holders: null });
  });
  it("readLabels reads through the day cache", async () => {
    expect((await readLabels(byQuery)).labels.length).toBe(7);
  });
});
