// ONE DIGITAL EVIDENCE RECORD PER VIEW — the submission half (2026-11-28,
// `docs/superpowers/specs/2026-11-28-ded-page-views-design.md`). `/api/views` hands each view here
// inside `after()`; this builds the fingerprint, signs it with the app's own key and submits it to
// DED under the app's organisation, so the visualizer counts among DED's active organisations.
//
// ⚠️ PRODUCTION ONLY (`viewsWritable`, the notes' rule): a preview or a local server writes nothing.
// What a record holds is `src/data/pageView.ts`'s record — path, server time, a random id — and
// nothing about the visitor. Neither key ever reaches a returned line or a log.
//
// A TRANSIENT failure is retried in the same call (user, 2026-11-28: "there could just be some
// network / API outage"): up to 3 attempts, 2 s then 8 s apart, for a network error or timeout, a
// 5xx or a 429. A request DED refused (400/401/402, `accepted: false`) would fail the same way again
// and is final. Every attempt resends the SAME signed submission, so a retry after a lost reply
// carries the same event id and cannot make a second record. An outage longer than the retries
// loses that view's record — logged, accepted (no queue, no store).
import { generateFingerprint, type FingerprintSubmission, type FingerprintSubmissionResult } from "@constellation-network/digital-evidence-sdk";
import { DedApiError, DedClient } from "@constellation-network/digital-evidence-sdk/network";
import { recordJson, type PageViewRecord } from "@/src/data/pageView";

export type DedConfig = { apiKey: string; orgId: string; tenantId: string; signingKey: string };
/** The environment as read here: `process.env` or a test's plain object. */
export type Env = Readonly<Record<string, string | undefined>>;
export type Submit = (s: FingerprintSubmission[]) => Promise<FingerprintSubmissionResult[]>;

const DED_BASE_URL = "https://de-api.constellationnetwork.io";
const DED_TIMEOUT_MS = 10_000;
/** The waits before the second and the third attempt. */
export const RETRY_WAITS_MS: readonly number[] = [2000, 8000];

const VARS = [
  ["DED_API_KEY", "apiKey"],
  ["DED_ORG_ID", "orgId"],
  ["DED_TENANT_ID", "tenantId"],
  ["DED_SIGNING_KEY", "signingKey"],
] as const;

/** Records are written by the production deployment only. */
export function viewsWritable(env: Env): boolean {
  return env.VERCEL_ENV === "production";
}

/** The four DED variables, or the NAMES of those missing (an empty value is missing). */
export function dedConfig(env: Env): { ok: true; cfg: DedConfig } | { ok: false; missing: string[] } {
  const missing = VARS.filter(([name]) => !env[name]).map(([name]) => name);
  if (missing.length) return { ok: false, missing };
  const cfg = Object.fromEntries(VARS.map(([name, field]) => [field, env[name] as string])) as DedConfig;
  return { ok: true, cfg };
}

/** The signed fingerprint of one view. */
export function buildSubmission(r: PageViewRecord, cfg: DedConfig): Promise<FingerprintSubmission> {
  return generateFingerprint(
    {
      orgId: cfg.orgId,
      tenantId: cfg.tenantId,
      eventId: r.id,
      documentId: `view:${r.path}`,
      documentContent: recordJson(r),
      timestamp: new Date(r.at),
      includeMetadata: true,
      tags: { kind: "page-view", path: r.path },
    },
    cfg.signingKey,
  );
}

/** A failure worth another attempt: the network, a timeout, a 5xx or a 429 — never a request DED refused. */
export function isTransient(e: unknown): boolean {
  if (e instanceof DedApiError) return e.status >= 500 || e.status === 429;
  return true;
}

const defaultSleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

/** Submit one view, retrying a transient failure; resolves to ONE log line and never rejects. */
export async function submitView(r: PageViewRecord, cfg: DedConfig, submit?: Submit, sleep: (ms: number) => Promise<void> = defaultSleep): Promise<string> {
  let sub: FingerprintSubmission;
  try {
    sub = await buildSubmission(r, cfg);
  } catch (e) {
    return `failed ${r.id}: could not sign (${e instanceof Error ? e.name : "error"})`;
  }
  const send: Submit = submit ?? ((s) => new DedClient({ baseUrl: DED_BASE_URL, apiKey: cfg.apiKey, timeout: DED_TIMEOUT_MS }).fingerprints.submit(s));
  const attempts = RETRY_WAITS_MS.length + 1;
  for (let i = 0; ; i++) {
    const tag = i > 0 ? ` (attempt ${i + 1})` : "";
    try {
      const [res] = await send([sub]);
      if (res?.accepted) return `accepted ${r.id} ${res.hash}${tag}`;
      return `rejected ${r.id}: ${res?.errors?.join("; ") || "no result"}${tag}`;
    } catch (e) {
      if (i + 1 >= attempts || !isTransient(e)) {
        const why = e instanceof DedApiError ? String(e.status) : e instanceof Error ? e.message : "error";
        return `failed ${r.id}: ${why}${tag}`;
      }
      await sleep(RETRY_WAITS_MS[i]);
    }
  }
}
