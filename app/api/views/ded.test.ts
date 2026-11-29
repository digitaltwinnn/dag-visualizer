import { describe, expect, it, vi } from "vitest";
import { generateKeyPair, getPublicKeyId, hashDocument, validateSubmission, type FingerprintSubmission } from "@constellation-network/digital-evidence-sdk";
import { DedApiError } from "@constellation-network/digital-evidence-sdk/network";
import { buildSubmission, dedConfig, isTransient, RETRY_WAITS_MS, submitDoc, viewsWritable, type DedConfig, type DedDoc } from "./ded";

const KEY = generateKeyPair().privateKey; // a throwaway key — never the real one
const CFG: DedConfig = {
  apiKey: "k",
  orgId: "e9d5ffbf-c6f3-44cc-a58f-599baa4765ad",
  tenantId: "0c1d2e3f-4a5b-4c6d-8e7f-8091a2b3c4d5",
  signingKey: KEY,
};
const ID = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";
const R: DedDoc = {
  eventId: ID,
  documentId: "visitors:2026-11-29",
  content: '{"day":"2026-11-29"}',
  at: "2026-11-29T12:00:00.000Z",
  tags: { kind: "visitors", day: "2026-11-29", uniques: "3", views: "10" },
};
const noSleep = vi.fn(async () => {});

describe("viewsWritable — production only", () => {
  it("is true for production and false everywhere else", () => {
    expect(viewsWritable({ VERCEL_ENV: "production" })).toBe(true);
    expect(viewsWritable({ VERCEL_ENV: "preview" })).toBe(false);
    expect(viewsWritable({ VERCEL_ENV: "development" })).toBe(false);
    expect(viewsWritable({})).toBe(false);
  });
});

describe("dedConfig", () => {
  const ALL = { DED_API_KEY: "a", DED_ORG_ID: "o", DED_TENANT_ID: "t", DED_SIGNING_KEY: "s" };
  it("reads the four variables", () => {
    expect(dedConfig(ALL)).toEqual({ ok: true, cfg: { apiKey: "a", orgId: "o", tenantId: "t", signingKey: "s" } });
  });
  it("names the missing ones, an empty value counting as missing", () => {
    expect(dedConfig({ DED_API_KEY: "a", DED_ORG_ID: "o", DED_SIGNING_KEY: "" })).toEqual({ ok: false, missing: ["DED_TENANT_ID", "DED_SIGNING_KEY"] });
  });
});

describe("buildSubmission", () => {
  it("builds a valid, signed fingerprint of the document and nothing else", async () => {
    const sub = await buildSubmission(R, CFG);
    expect(() => validateSubmission(sub)).not.toThrow();
    const c = sub.attestation.content;
    expect(c.eventId).toBe(ID);
    expect(c.documentId).toBe(R.documentId);
    expect(c.timestamp).toBe(R.at);
    expect(c.orgId).toBe(CFG.orgId);
    expect(c.tenantId).toBe(CFG.tenantId);
    expect(c.documentRef).toBe(hashDocument(R.content));
    expect(sub.metadata?.tags).toEqual(R.tags);
    expect(sub.attestation.proofs[0].id).toBe(getPublicKeyId(KEY));
  });
});

describe("isTransient", () => {
  it("retries a network failure, a 5xx and a 429 — never a request DED refused", () => {
    expect(isTransient(new Error("x"))).toBe(true);
    for (const s of [500, 503, 429]) expect(isTransient(new DedApiError("x", s))).toBe(true);
    for (const s of [400, 401, 402]) expect(isTransient(new DedApiError("x", s))).toBe(false);
    expect(RETRY_WAITS_MS).toEqual([2000, 8000]);
  });
});

describe("submitDoc", () => {
  it("reports an accepted record", async () => {
    const submit = vi.fn(async () => [{ accepted: true, eventId: ID, hash: "ab", errors: [] }]);
    expect(await submitDoc(R, CFG, submit, noSleep)).toBe(`accepted ${ID} ab`);
  });
  it("reports a rejected record without retrying it", async () => {
    const submit = vi.fn(async () => [{ accepted: false, eventId: ID, hash: "ab", errors: ["duplicate"] }]);
    expect(await submitDoc(R, CFG, submit, noSleep)).toBe(`rejected ${ID}: duplicate`);
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it("does not retry a 402", async () => {
    const submit = vi.fn(async (): Promise<never> => { throw new DedApiError("x", 402); });
    expect(await submitDoc(R, CFG, submit, noSleep)).toBe(`failed ${ID}: 402`);
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it("retries a timeout twice, waiting 2 s then 8 s, and then gives up", async () => {
    const sleep = vi.fn(async () => {});
    const submit = vi.fn(async (): Promise<never> => { throw new Error("timeout"); });
    expect(await submitDoc(R, CFG, submit, sleep)).toBe(`failed ${ID}: Error (attempt 3)`);
    expect(submit).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[2000], [8000]]);
  });
  it("never logs an error's message — fetch quotes a bad header value, the API key, in it", async () => {
    const leak = new TypeError(`Headers.append: "${CFG.apiKey}-secret-api-key\n" is an invalid header value.`);
    const submit = vi.fn(async (): Promise<never> => { throw leak; });
    const line = await submitDoc(R, { ...CFG, apiKey: `${CFG.apiKey}-secret-api-key\n` }, submit, noSleep);
    expect(line).not.toContain("secret-api-key");
    expect(line).toBe(`failed ${ID}: TypeError (attempt 3)`);
  });
  it("names a network failure by its error code, and a timeout as a timeout", async () => {
    const net = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    expect(await submitDoc(R, CFG, vi.fn(async (): Promise<never> => { throw net; }), noSleep)).toBe(`failed ${ID}: TypeError ECONNRESET (attempt 3)`);
    const abort = new DOMException("This operation was aborted", "AbortError");
    expect(await submitDoc(R, CFG, vi.fn(async (): Promise<never> => { throw abort; }), noSleep)).toBe(`failed ${ID}: timeout (attempt 3)`);
  });
  it("lands on a retry, resending the SAME signed submission", async () => {
    const seen: FingerprintSubmission[][] = [];
    let n = 0;
    const submit = vi.fn(async (s: FingerprintSubmission[]) => {
      seen.push(s);
      if (n++ === 0) throw new DedApiError("x", 503);
      return [{ accepted: true, eventId: ID, hash: "ab", errors: [] }];
    });
    expect(await submitDoc(R, CFG, submit, noSleep)).toBe(`accepted ${ID} ab (attempt 2)`);
    expect(seen[1][0]).toBe(seen[0][0]);
  });
});
