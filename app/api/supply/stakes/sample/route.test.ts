import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.hoisted(() => vi.fn(async (_d: { wanted: string[]; complete: boolean }) => ({ state: "ran", read: 2, failed: 0, refused: false, wanted: 42, cycle: true })));
vi.mock("../../stakeSample", () => ({ runStakeSample: run, readLedger: vi.fn() }));
vi.mock("../../wallets", () => ({ readStakeWanted: async () => ({ wanted: ["DAGa", "DAGb"], complete: true }) }));
vi.mock("../../../trends/store", () => ({ writeStore: () => ({}) }));

import { GET } from "./route";

const ask = (auth?: string) => GET(new Request("https://x.test/api/supply/stakes/sample", auth ? { headers: { authorization: auth } } : undefined));

beforeEach(() => { run.mockClear(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("/api/supply/stakes/sample", () => {
  it("fails closed without the secret, even for the literal `Bearer undefined`", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await ask("Bearer undefined")).status).toBe(401);
    expect((await ask()).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await ask("Bearer wrong")).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });
  it("runs one sample — the ledger and the stake queue — and answers its result", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const res = await ask("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ state: "ran", read: 2, cycle: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![0]).toMatchObject({ wanted: ["DAGa", "DAGb"], complete: true, readLedger: expect.any(Function) });
  });
  it("answers busy when another run holds the claim", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    run.mockResolvedValueOnce({ state: "busy" } as never);
    const res = await ask("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: "busy" });
  });
});
