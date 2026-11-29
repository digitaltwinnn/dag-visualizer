import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.fn(async (_d?: unknown): Promise<unknown> => ({ state: "duplicate", slot: "2026-11-29T10:00:00.000Z" }));
vi.mock("../send", () => ({ runSend: (d: unknown) => run(d) }));
vi.mock("../store", () => ({ viewsStore: () => ({}) }));

import { GET } from "./route";

const req = (auth?: string) => new Request("http://x/api/views/send", { headers: auth ? { authorization: auth } : {} });

describe("GET /api/views/send", () => {
  beforeEach(() => run.mockClear());
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("fails closed when CRON_SECRET is unset, even for 'Bearer undefined'", async () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await GET(req("Bearer undefined"))).status).toBe(401);
    expect((await GET(req("Bearer "))).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects a wrong bearer", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    expect((await GET(req())).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("off production answers off and runs nothing", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("VERCEL_ENV", "preview");
    const r = await GET(req("Bearer s3cret"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ state: "off" });
    expect(run).not.toHaveBeenCalled();
  });

  it("on production runs once, logs one [visitors] line without a secret, answers the result", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("DED_API_KEY", "api-secret");
    const record = { day: "2026-11-29", through: "2026-11-29T10:05:00.000Z", uniques: 2, views: 3, visitorDays: 6, viewsAllTime: 12 };
    const result = { state: "sent", slot: "2026-11-29T10:00:00.000Z", line: "accepted e h1", record };
    run.mockResolvedValueOnce(result);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const r = await GET(req("Bearer s3cret"));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(result);
    expect(run).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]![0]);
    expect(line).toMatch(/^\[visitors\] sent /);
    expect(line).toContain("2026-11-29T10:00:00.000Z");
    expect(line).toContain("accepted e h1");
    expect(line).toContain("uniques 2");
    expect(line).not.toContain("s3cret");
    expect(line).not.toContain("api-secret");
    expect(line).not.toContain("views:");
  });

  it("a thrown store error answers 500 with its name only", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("VERCEL_ENV", "production");
    run.mockRejectedValueOnce(new TypeError("https://secret-host token=abc"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await GET(req("Bearer s3cret"));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: "TypeError" });
  });
});
