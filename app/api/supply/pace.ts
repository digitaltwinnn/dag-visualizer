import { HOSTS } from "@/src/engine/config";
import { isEpochPace, type EpochMark, type EpochPace } from "@/src/data/supplyWindow";
import type { GetJson } from "./stocks";

// THE EPOCH PACE (2026-12-07; user: "so its more than 2% inflation?" → "yes"). The protocol mints a
// fixed share of the supply every EPOCH and calls 485,502 epochs a year, which is 2% a year only at
// 65 seconds an epoch; measured, the network has run anywhere from ~58 to ~65 seconds. So the net
// inflation annualises the mint from the MEASURED pace: the newest global snapshot and the one
// `SPAN_ORDINALS` before it (about 30 days at ~10.5 seconds a global), each with its `epochProgress`
// and `timestamp`, from the block explorer — never L0. The span is what the two timestamps say, not
// the ordinal count. Two reads, served once an hour (the supply route's memo). ALL OR NOTHING: a read
// that fails or lacks a field throws, and the route keeps the last pace it held (rule 10).

/** How far back the pace's older snapshot stands, in global ordinals (~30 days). */
export const SPAN_ORDINALS = 250_000;

function markOf(j: unknown): EpochMark {
  const d = j && typeof j === "object" ? (j as Record<string, unknown>).data : null;
  const o = d && typeof d === "object" ? (d as Record<string, unknown>) : null;
  const ts = typeof o?.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
  if (!o || typeof o.ordinal !== "number" || typeof o.epochProgress !== "number" || !Number.isFinite(ts)) {
    throw new Error("pace: a global snapshot without its ordinal, epoch or time");
  }
  return { ordinal: o.ordinal, epoch: o.epochProgress, ts };
}

export async function readEpochPace(getJson: GetJson, be: string = HOSTS.be): Promise<EpochPace> {
  const to = markOf(await getJson(`${be}/global-snapshots/latest`));
  const from = markOf(await getJson(`${be}/global-snapshots/${to.ordinal - SPAN_ORDINALS}`));
  const pace = { from, to };
  if (!isEpochPace(pace)) throw new Error("pace: the two snapshots do not run forward");
  return pace;
}
