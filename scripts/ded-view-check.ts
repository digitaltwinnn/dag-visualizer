// THE PAGE VIEWS' HAND CHECK (2026-11-28, `docs/superpowers/specs/2026-11-28-ded-page-views-design.md`).
// Builds ONE view record for `/` exactly as `/api/views` does, signs it with the app's key and asks
// Digital Evidence about it:
//
//   npx tsx scripts/ded-view-check.ts validate   — DED checks the submission; nothing stored, no credits
//   npx tsx scripts/ded-view-check.ts submit     — one REAL record (it costs a credit and is permanent)
//
// Needs DED_API_KEY, DED_ORG_ID and DED_TENANT_ID in the environment (your own shell — never a file
// in the repo), and the signing key in DED_SIGNING_KEY or else ~/.config/ded/signing-key. Prints no key.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DedClient } from "@constellation-network/digital-evidence-sdk/network";
import { recordOf } from "../src/data/pageView";
import { buildSubmission, dedConfig, submitView } from "../app/api/views/ded";

const DED_BASE_URL = "https://de-api.constellationnetwork.io";

async function main() {
  const mode = process.argv[2];
  if (mode !== "validate" && mode !== "submit") {
    console.error("usage: npx tsx scripts/ded-view-check.ts validate|submit");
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
  const record = recordOf({ path: "/", id: randomUUID() }, Date.now());
  console.log("record:", JSON.stringify(record));

  if (mode === "validate") {
    const sub = await buildSubmission(record, conf.cfg);
    const client = new DedClient({ baseUrl: DED_BASE_URL, apiKey: conf.cfg.apiKey, timeout: 10_000 });
    const [res] = await client.fingerprints.validate([sub]);
    console.log("validate:", JSON.stringify(res));
    process.exit(res?.accepted ? 0 : 1);
  }

  const line = await submitView(record, conf.cfg);
  console.log(line);
  const hash = /^accepted \S+ (\S+)/.exec(line)?.[1];
  if (!hash) process.exit(1);
  console.log(`explorer: https://digitalevidence.constellationnetwork.io/fingerprint/${hash}`);
  console.log(`status:   ${DED_BASE_URL}/v1/fingerprints/${hash}`);
}

main().catch((e) => {
  // The error's NAME only: fetch quotes a bad header value — the API key — in its message.
  console.error("failed:", e instanceof Error ? e.name : "error", (e as { status?: unknown })?.status ?? "");
  process.exit(1);
});
