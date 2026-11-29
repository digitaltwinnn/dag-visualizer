import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pending: Array<() => unknown> = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { pending.push(fn); } }));
const countView = vi.fn(async (..._a: unknown[]) => {});
vi.mock("./count", () => ({ countView: (...a: unknown[]) => countView(...a) }));
vi.mock("./store", () => ({ viewsStore: () => ({}) }));

import { POST } from "./route";
import { SITE_ORIGIN } from "@/src/data/site";

const ID = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";
const HOST = "dag-visualizer-git-x.vercel.app";
const OWN = `https://${HOST}`;
const post = (body: string, extra: Record<string, string> = { origin: OWN }) =>
  POST(new Request("http://x/api/views", { method: "POST", body, headers: { "content-type": "application/json", host: HOST, "x-forwarded-for": "203.0.113.7", "user-agent": "test-agent", ...extra } }));
const VALID = JSON.stringify({ path: "/geography", id: ID });

function env(vercelEnv: string, secret = "cron-secret") {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  vi.stubEnv("CRON_SECRET", secret);
}

beforeEach(() => { pending.length = 0; countView.mockClear(); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("POST /api/views", () => {
  it("writes nothing off production", async () => {
    env("preview");
    const res = await post(VALID);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(0);
    expect(countView).not.toHaveBeenCalled();
  });

  it("on production answers 204 and counts the view after the response", async () => {
    env("production");
    const res = await post(VALID);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(1);
    await Promise.all(pending.map((fn) => fn()));
    expect(countView).toHaveBeenCalledTimes(1);
    const a = countView.mock.calls[0];
    expect(a[1]).toBeInstanceOf(Headers);
    expect((a[1] as Headers).get("x-forwarded-for")).toBe("203.0.113.7");
    expect((a[1] as Headers).get("user-agent")).toBe("test-agent");
    expect(a[3]).toBe("cron-secret");
    expect(typeof a[2]).toBe("number");
  });

  it.each([
    ["a foreign origin", { origin: "https://evil.example" }],
    ["no origin", {}],
    ["an http origin of the same host", { origin: `http://${HOST}` }],
  ])("refuses %s with a 204, counting nothing", async (_, extra) => {
    env("production");
    const res = await post(VALID, extra);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(0);
  });

  it("refuses a foreign origin before the body is read", async () => {
    env("production");
    const res = await post("not json", { origin: "https://evil.example" });
    expect(res.status).toBe(204);
  });

  it.each([
    ["the request's own host", { origin: OWN }],
    ["the forwarded host", { origin: "https://dag-visualizer.vercel.app", "x-forwarded-host": "dag-visualizer.vercel.app, internal" }],
    ["SITE_ORIGIN", { origin: SITE_ORIGIN }],
  ])("counts a beacon from %s", async (_, extra) => {
    env("production");
    const res = await post(VALID, extra);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(1);
    await Promise.all(pending.map((fn) => fn()));
    expect(countView).toHaveBeenCalledTimes(1);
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
  });

  it("on production without CRON_SECRET names it and counts nothing", async () => {
    env("production", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await post(VALID);
    expect(res.status).toBe(204);
    expect(pending).toHaveLength(0);
    expect(warn.mock.calls.flat().join(" ")).toContain("CRON_SECRET");
  });

  it("a failing count still answers 204 and logs the error name, never its message", async () => {
    env("production");
    countView.mockRejectedValueOnce(new Error("redis down 10.0.0.1"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await post(VALID);
    expect(res.status).toBe(204);
    await Promise.all(pending.map((fn) => fn()));
    const said = warn.mock.calls.flat().join(" ");
    expect(said).toContain("Error");
    expect(said).not.toContain("10.0.0.1");
  });
});
