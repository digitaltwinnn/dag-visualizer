// THE VISITOR RECORD'S HAND CHECK (2026-11-29, `docs/superpowers/specs/2026-11-29-ded-visitor-counts-design.md`).
// Builds a visitor record of zeros exactly as the cron builds one, signs it with the app's key and
// asks Digital Evidence to VALIDATE it:
//
//   npx tsx scripts/ded-view-check.ts validate   — DED checks the submission; nothing stored, no credits
//
// VALIDATE ONLY: submitting is the cron's job, and a hand submit would spend the credit budget.
// Needs DED_API_KEY, DED_ORG_ID and DED_TENANT_ID in the environment (your own shell — never a file
// in the repo), and the signing key in DED_SIGNING_KEY or else ~/.config/ded/signing-key. Prints no key.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DedClient } from "@constellation-network/digital-evidence-sdk/network";
import { buildSubmission, dedConfig } from "../app/api/views/ded";
import { dayOf, slotStartOf, visitorDoc, type VisitorRecord } from "../app/api/views/visitors";

const DED_BASE_URL = "https://de-api.constellationnetwork.io";

async function main() {
  const mode = process.argv[2];
  if (mode !== "validate") {
    console.error("usage: npx tsx scripts/ded-view-check.ts validate");
    process.exit(2);
  }
  const env = { ...process.env };
  if (!env.DED_SIGNING_KEY) {
    try {
      env.DED_SIGNING_KEY = readFileSync(join(homedir(), ".config/ded/signing-key"), "utf8").trim();
    } catch {
      /* reported as missing below */
    }
  }
  const conf = dedConfig(env);
  if (!conf.ok) {
    console.error("missing:", conf.missing.join(", "));
    process.exit(2);
  }
  const now = Date.now();
  const record: VisitorRecord = { day: dayOf(now), through: new Date(now).toISOString(), uniques: 0, views: 0, visitorDays: 0, viewsAllTime: 0 };
  const doc = visitorDoc(record, slotStartOf(now));
  console.log("document:", JSON.stringify(doc));

  const sub = await buildSubmission(doc, conf.cfg);
  const client = new DedClient({ baseUrl: DED_BASE_URL, apiKey: conf.cfg.apiKey, timeout: 10_000 });
  const [res] = await client.fingerprints.validate([sub]);
  console.log("validate:", JSON.stringify(res));
  process.exit(res?.accepted ? 0 : 1);
}

main().catch((e) => {
  // The error's NAME only: fetch quotes a bad header value — the API key — in its message.
  console.error("failed:", e instanceof Error ? e.name : "error", (e as { status?: unknown })?.status ?? "");
  process.exit(1);
});
