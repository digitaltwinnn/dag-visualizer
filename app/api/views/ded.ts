// THE DIGITAL EVIDENCE SUBMISSION — the submission half of the visitor counts (2026-11-29,
// `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`). The two-hourly cron hands a
// document here; this builds the fingerprint, signs it with the app's own key and submits it to DED
// under the app's organisation, so the visualizer counts among DED's active organisations.
//
// ⚠️ PRODUCTION ONLY (`viewsWritable`, the notes' rule): a preview or a local server writes nothing.
// This module knows nothing of visitors — it submits whatever `DedDoc` it is given (the counts are
// `visitors.ts`'s). Neither key ever reaches a returned line or a log.
//
// A TRANSIENT failure is retried in the same call: up to 3 attempts, 2 s then 8 s apart, for a
// network error or timeout, a 5xx or a 429. A request DED refused (400/401/402, `accepted: false`)
// would fail the same way again and is final. Every attempt resends the SAME signed submission, so a
// retry after a lost reply carries the same event id and cannot make a second record. An outage
// longer than the retries loses that run's record — logged, accepted (no queue).
import { generateFingerprint, type FingerprintSubmission, type FingerprintSubmissionResult } from "@constellation-network/digital-evidence-sdk";
import { DedApiError, DedClient } from "@constellation-network/digital-evidence-sdk/network";

/** One document to fingerprint: its event and document ids, the exact content hashed, the time and the tags. */
export type DedDoc = { eventId: string; documentId: string; content: string; at: string; tags: Record<string, string> };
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

/** The signed fingerprint of one document. */
export function buildSubmission(doc: DedDoc, cfg: DedConfig): Promise<FingerprintSubmission> {
  return generateFingerprint(
    {
      orgId: cfg.orgId,
      tenantId: cfg.tenantId,
      eventId: doc.eventId,
      documentId: doc.documentId,
      documentContent: doc.content,
      timestamp: new Date(doc.at),
      includeMetadata: true,
      tags: doc.tags,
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

/** Why a submit failed, in words safe to log: a DED status, else the error's NAME and, for a network
 *  failure, its code (`ECONNRESET`) — NEVER its message: `fetch` quotes a bad header value, the API
 *  key, in its message (final review, 2026-11-28). An abort is the client's own timeout. */
function reasonOf(e: unknown): string {
  if (e instanceof DedApiError) return String(e.status);
  if (!(e instanceof Error)) return "error";
  if (e.name === "AbortError" || e.name === "TimeoutError") return "timeout";
  const code = (e.cause as { code?: unknown } | undefined)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? `${e.name} ${code}` : e.name;
}

/** The backstop: a key that reached a line anyway (a DED error echoing it) is redacted. */
function scrub(line: string, cfg: DedConfig): string {
  let out = line;
  for (const secret of [cfg.apiKey, cfg.signingKey]) if (secret) out = out.split(secret).join("[redacted]");
  return out;
}

/** Submit one document, retrying a transient failure; resolves to ONE log line and never rejects. */
export async function submitDoc(doc: DedDoc, cfg: DedConfig, submit?: Submit, sleep: (ms: number) => Promise<void> = defaultSleep): Promise<string> {
  return scrub(await trySubmit(doc, cfg, submit, sleep), cfg);
}

async function trySubmit(doc: DedDoc, cfg: DedConfig, submit: Submit | undefined, sleep: (ms: number) => Promise<void>): Promise<string> {
  let sub: FingerprintSubmission;
  try {
    sub = await buildSubmission(doc, cfg);
  } catch (e) {
    return `failed ${doc.eventId}: could not sign (${e instanceof Error ? e.name : "error"})`;
  }
  const send: Submit = submit ?? ((s) => new DedClient({ baseUrl: DED_BASE_URL, apiKey: cfg.apiKey, timeout: DED_TIMEOUT_MS }).fingerprints.submit(s));
  const attempts = RETRY_WAITS_MS.length + 1;
  for (let i = 0; ; i++) {
    const tag = i > 0 ? ` (attempt ${i + 1})` : "";
    try {
      const [res] = await send([sub]);
      if (res?.accepted) return `accepted ${doc.eventId} ${res.hash}${tag}`;
      return `rejected ${doc.eventId}: ${res?.errors?.join("; ") || "no result"}${tag}`;
    } catch (e) {
      if (i + 1 >= attempts || !isTransient(e)) {
        return `failed ${doc.eventId}: ${reasonOf(e)}${tag}`;
      }
      await sleep(RETRY_WAITS_MS[i]);
    }
  }
}
