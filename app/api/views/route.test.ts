import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pending: Array<() => unknown> = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { pending.push(fn); } }));
const submitView = vi.fn(async () => "accepted x y");
vi.mock("./ded", async (orig) => ({ ...(await orig<typeof import("./ded")>()), submitView: (...a: unknown[]) => submitView(...(a as [])) }));

import { POST } from "./route";

const ID = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";
const post = (body: string) => POST(new Request("http://x/api/views", { method: "POST", body, headers: { "content-type": "application/json" } }));
const VALID = JSON.stringify({ path: "/geography", id: ID });
const ALL_VARS = { DED_API_KEY: "secret-api-key", DED_ORG_ID: "o", DED_TENANT_ID: "t", DED_SIGNING_KEY: "s" };

function env(vercelEnv: string, vars: Record<string, string> = ALL_VARS) {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  for (const k of Object.keys(ALL_VARS)) vi.stubEnv(k, vars[k] ?? "");
}

beforeEach(() => { pending.length = 0; submitView.mockClear(); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("POST /api/views", () => {
  it("writes nothing off production", async () => {
    env("preview");
    const res = await post(VALID);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(0);
    expect(submitView).not.toHaveBeenCalled();
  });

  it("on production answers 204 and submits the view after the response, stamped with the server's time", async () => {
    env("production");
    const res = await post(VALID);
    expect(res.status).toBe(204);
    expect(submitView).not.toHaveBeenCalled();
    vi.spyOn(console, "log").mockImplementation(() => {});
    await Promise.all(pending.map((fn) => fn()));
    expect(submitView).toHaveBeenCalledTimes(1);
    const [record, cfg] = submitView.mock.calls[0] as unknown as [{ path: string; id: string; at: string }, { apiKey: string }];
    expect(record.path).toBe("/geography");
    expect(record.id).toBe(ID);
    expect(Number.isNaN(Date.parse(record.at))).toBe(false);
    expect(cfg.apiKey).toBe("secret-api-key");
  });

  it.each([
    ["a trailing slash", JSON.stringify({ path: "/geography/", id: ID })],
    ["not JSON", "not json"],
    ["an oversized body", JSON.stringify({ path: "/", id: ID, pad: "x".repeat(2048) })],
  ])("refuses %s with a 400", async (_, body) => {
    env("production");
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(pending).toHaveLength(0);
    expect(submitView).not.toHaveBeenCalled();
  });

  it("on production with a variable missing names it, never a value, and submits nothing", async () => {
    env("production", { ...ALL_VARS, DED_SIGNING_KEY: "" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await post(VALID);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(0);
    const said = warn.mock.calls.flat().join(" ");
    expect(said).toContain("DED_SIGNING_KEY");
    expect(said).not.toContain("secret-api-key");
  });
});
