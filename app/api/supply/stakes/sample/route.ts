import { NextResponse } from "next/server";
import { sampledIds } from "@/src/net/lineage";
import { getJson } from "../../../live/upstream";
import { writeStore } from "../../../trends/store";
import { delegatedStakes } from "../../delegatedStakes";
import { readLedger, runStakeSample } from "../../stakeSample";
import { readStakeWanted } from "../../wallets";

// The supply's SAMPLER — Vercel Cron hits this every 10 minutes (vercel.json). It reads the ledger
// reading (`rewards-info`, beside that moment's total) and 2 wallets' stake from L0 through the one
// gateway and writes them to Upstash (`supply/stakeSample.ts` has the design); `/api/live/supply` serves
// the stored readings. A run that finds another holding the claim answers `{ state: "busy" }` and asks
// nothing (200: the other run is the sample). Auth: `Authorization: Bearer
// ${CRON_SECRET}`, failing closed without the secret (a preview has none, so it never writes). No
// `force-dynamic`: the wallet list leans on `unstable_cache` (the labels, the metagraph records).
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  // `!process.env.CRON_SECRET` is load-bearing (see `trends/sample/route.ts`).
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { wanted, complete } = await readStakeWanted(sampledIds(), getJson);
    const res = await runStakeSample({
      wanted,
      complete,
      store: writeStore(),
      readLedger: () => readLedger(getJson),
      read: (address) => delegatedStakes.stake(address, getJson),
      now: () => Date.now(),
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    });
    return NextResponse.json(res);
  } catch (e) {
    console.error("supply/stakes/sample: run failed", e);
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
