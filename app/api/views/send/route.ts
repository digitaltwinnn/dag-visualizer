import { NextResponse } from "next/server";
import { viewsWritable } from "../ded";
import { runSend, type SendResult } from "../send";
import { viewsStore } from "../store";

// The VISITOR-COUNTS send — Vercel Cron hits this every 2 hours (vercel.json, `0 */2 * * *`). It folds
// the day's unique visitors and views into the keep-forever `days` hash, then signs and submits ONE
// Digital Evidence record for the two-hour slot (`../send.ts`). Auth is the samplers':
// `Authorization: Bearer ${CRON_SECRET}`. PRODUCTION ONLY (`viewsWritable`): elsewhere it answers
// `{ state: "off" }` and touches nothing. The answer is the run's result — the record holds counts
// only, nothing about a visitor. The log line carries the state, slot, figures and DED's line, never a
// key or a secret.
export const runtime = "nodejs";
// One submission with its retries (10 s timeout, 2 s and 8 s waits) fits well inside this.
export const maxDuration = 60;

function logLine(r: SendResult): string {
  switch (r.state) {
    case "unconfigured":
      return `[visitors] unconfigured: missing ${r.missing.join(", ")}`;
    case "duplicate":
      return `[visitors] duplicate ${r.slot}`;
    case "capped":
      return `[visitors] capped ${r.month}: attempt ${r.sent} is past the monthly ceiling`;
    default: {
      const x = r.record;
      return `[visitors] ${r.state} ${r.slot} ${x.day} uniques ${x.uniques} views ${x.views} visitorDays ${x.visitorDays} viewsAllTime ${x.viewsAllTime}: ${r.line}`;
    }
  }
}

export async function GET(req: Request) {
  // ⚠️ `!process.env.CRON_SECRET` is load-bearing: without it, an unset secret turns the
  // template literal into the literal string "Bearer undefined" and authenticates anyone
  // who sends exactly that — concretely reachable on a preview deploy sharing prod Redis.
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!viewsWritable(process.env)) return NextResponse.json({ state: "off" });
  try {
    const res = await runSend({ store: viewsStore(), env: process.env, nowMs: Date.now() });
    console.log(logLine(res));
    return NextResponse.json(res);
  } catch (e) {
    // A store failure: its NAME only — an Upstash error can quote the host or the token.
    const name = e instanceof Error ? e.name : "error";
    console.error(`[visitors] store failed: ${name}`);
    return NextResponse.json({ error: name }, { status: 500 });
  }
}
