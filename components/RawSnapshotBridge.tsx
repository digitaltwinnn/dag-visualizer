"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { feedInUse, holdFeed, onFeedUse } from "@/src/data/feedUse";
import { useStore } from "@/src/store/store";
import type { SnapshotExact, ChannelSnapDeep } from "@/src/data/types";
import { metaSnapDeepKey } from "@/src/data/types";
import { reportPoll } from "@/src/data/api";
import { probableLineage } from "@/src/data/network";
import { LISTED_IDS } from "@/src/data/unlisted";
import { getNetwork } from "@/src/data/network";
import { getPastWindow, ledgerSource, onPastWindow } from "@/src/data/pastWindow";
import { unreadOrdinals } from "@/src/data/dataStats";
import { VIEW_POLICIES, drawsDataBlocks, registerOf } from "@/src/engine/domain/viewPolicy";

// Addresses already named this session — the warning says each once.
const warnedLineage = new Set<string>();

// Keeps the EXACT per-snapshot totals (fee + listed/unlisted breakdown) in the store for the
// snapshots currently in focus — the LIVE tick and any SELECTED one — by pulling them from
// /api/snapshot/[ordinal]. It's view-agnostic on purpose: the data lands in the store so the
// snapshot card (or anything else, in any view) can prefer exact figures over the polled floor.
// One fetch per ordinal, app-wide (the route is cached per ordinal too).
//
// Also backfills the previous few ticks' exact reads (paced at boot to avoid bursts) and
// fetches the deep channel decode for any selected metagraph snapshot.

const inflight = new Set<number>();
const deepInflight = new Set<string>();

/** See the note inside the component: measured slow-path latency (12.8–14.1s) + margin. */
export const DEEP_GIVE_UP_MS = 20_000;

// The byte bar needs a MEASURED width for every tick in the trail, and only the live tick is read
// as it happens. A cold page load therefore starts with a trail of unmeasured seams, so the bridge
// backfills the previous few ordinals ONCE, in the background, paced so it never bursts the route
// (each ordinal is immutable and cached for a day, so this is cheap after the first visitor).
export const BACKFILL_N = 8;
export const BACKFILL_GAP_MS = 450;

// A BACKFILL miss is usually about TIMING, not about the ordinal. The client's ordinals come from
// the EXPLORER while the payload comes from the L0 LB, and a just-finalized snapshot is not yet
// fetchable from whichever node the LB routes to (the per-request lottery). Measured live
// 2026-08-31: the newest 1-3 ordinals of a cold load 404, and the SAME ordinals answer 200 a few
// seconds later. Left alone those rows stay unmeasured seeds for the whole session, because
// `ensure` only ever re-fires for the LIVE and SELECTED ticks — nothing revisits the trail.
//
// So a backfill miss gets a bounded retry, and the bounds are the whole design:
//   • BY COUNT — a fixed tiny budget per ordinal, so this can never become the poll the deep-read
//     rule exists to prevent. Two retries over ~15s, inside one ~28s snapshot cadence.
//   • BY ORIGIN — only ordinals the BACKFILL queued. A miss on a user-SELECTED ordinal is left
//     exactly as it was: that one is the honest give-up the acquiring surfaces key on (rule 10),
//     and an old ordinal outside the LB's serving band would never come good anyway.
// A landed read clears the miss through `setSnapshotExact`, so a successful retry needs no
// special path — and `ensure`'s own early-out means a row that arrived some other way is skipped.
export const RETRY_MAX = 2;
export const RETRY_BASE_MS = 5000;

/** Delay before retry `attempt` (0-based), or null once the budget is spent. Pure for the test. */
export function retryDelay(attempt: number): number | null {
  return attempt < RETRY_MAX ? RETRY_BASE_MS * (attempt + 1) : null;
}

const retried = new Map<number, number>(); // ordinal -> retries already SPENT
const retryTimers = new Set<ReturnType<typeof setTimeout>>();

export function backfillOrdinals(
  latest: number | null,
  have: Readonly<Record<number, unknown>>,
  n: number = BACKFILL_N,
): number[] {
  if (latest == null) return [];
  const out: number[] = [];
  for (let i = 1; i <= n; i++) {
    const ord = latest - i;
    if (ord < 1) break;
    if (!have[ord]) out.push(ord);
  }
  return out;
}

function scheduleRetry(ordinal: number) {
  const spent = retried.get(ordinal) ?? 0;
  const delay = retryDelay(spent);
  if (delay == null) return; // budget spent — the recorded miss stands
  retried.set(ordinal, spent + 1);
  const t = setTimeout(() => {
    retryTimers.delete(t);
    void ensure(ordinal, true);
  }, delay);
  retryTimers.add(t);
}

/** PACE A RUN OF ORDINALS INTO the same one-per-ordinal `ensure`, for a surface that has just
 *  put a WHOLE PAGE of ticks in focus (2026-09-13 — the Snapshots explorer's pager). The
 *  bridge's charter is "the snapshots currently in focus", and a page the reader is looking at
 *  is exactly that; without this, paging back showed a column of honest dashes, because only
 *  the live tick, the selected one and BACKFILL_N behind them are ever read.
 *
 *  It reuses the backfill's own pacing and dedupe rather than adding a second fetch policy:
 *  `ensure` early-outs on anything already held or in flight, each ordinal is immutable and
 *  cached for a day, and misses take the same bounded retry the backfill queue takes. The
 *  returned canceller stops the run when the reader pages away mid-walk. */
export function ensurePage(ordinals: number[]): () => void {
  let i = 0;
  const t = setInterval(() => {
    if (i >= ordinals.length) { clearInterval(t); return; }
    void ensure(ordinals[i++], true);
  }, BACKFILL_GAP_MS);
  return () => clearInterval(t);
}

/** How many of a WINDOW's reads run at once (`ensureMany`). Each ordinal is immutable and cached a
 *  day on our own server, so a few in flight cost the upstream nothing it would not pay anyway; the
 *  number only bounds the burst. 16 since 2026-11-19 (user: "can we go from 8 to 16 in parallel?" —
 *  the Transaction blocks braid waits for every read). Production's HTTP/2 runs all 16; local dev's
 *  HTTP/1.1 caps a host at 6 connections, so the gain does not show there. */
export const WINDOW_READ_POOL = 16;

/** READ A WHOLE WINDOW OF ORDINALS, a few at a time with no gap (user, 2026-11-07: "do the exact
 *  reads need to be sequential?" — they did not: the Transaction blocks window asks 50 ticks, and at
 *  `ensurePage`'s one-every-450 ms that was ~23 s before its last read landed, each landing read
 *  re-laying the DAG). `WINDOW_READ_POOL` in flight; the next starts as one settles. The same
 *  `ensure` as every other read — dedupe, the miss, the bounded retry. The canceller stops what has
 *  not started. */
export function ensureMany(ordinals: number[], pool: number = WINDOW_READ_POOL): () => void {
  let i = 0;
  let live = true;
  const next = (): void => {
    if (!live || i >= ordinals.length) return;
    void ensure(ordinals[i++], true).then(next);
  };
  for (let k = 0; k < pool; k++) next();
  return () => { live = false; };
}

/** One exact read, settled (held, missed or deduped) when the promise resolves. */
function ensure(ordinal: number | null | undefined, retry = false): Promise<void> {
  if (ordinal == null) return Promise.resolve();
  const st = useStore.getState();
  if (st.snapshotExact[ordinal] || inflight.has(ordinal)) return Promise.resolve(); // already have it / fetching
  inflight.add(ordinal);
  return fetch(`/api/snapshot/${ordinal}`)
    .then((r) => (r.ok ? (r.json() as Promise<SnapshotExact>) : null))
    .then((data) => {
      const ok = !!data && typeof data.totalFee === "number";
      reportPoll("exact", ok); // the pulse strip's "Snapshot reads" row
      if (ok) st.setSnapshotExact(data);
      // A NETWORK'S NEW ADDRESS, NAMED (2026-10-08): an untracked chain signed only by one catalog
      // network's nodes is that network re-registered — say so in dev so it lands in `formerIds`
      // (src/engine/config.ts) instead of reading as unlisted. Evidence for a human, never applied.
      if (ok && process.env.NODE_ENV !== "production") {
        for (const p of probableLineage(data.rows ?? [], st.metaList, (id) => LISTED_IDS.has(id))) {
          if (warnedLineage.has(p.address)) continue;
          warnedLineage.add(p.address);
          console.warn(`[catalog] untracked chain ${p.address} is signed only by ${p.networkName}'s nodes — probably its new address; add it to ${p.networkName}'s formerIds after checking`);
        }
      }
      // On unavailable (transient blip / outside the served window) record the MISS instead of
      // storing nothing: the acquiring surfaces (fee node-stars, "resolving", "reading…") key
      // their give-up on it, so a failed read on a pinned tick terminates honestly instead of
      // twinkling forever with nothing in flight (rule 10). A later trigger (reselecting, the
      // next live tick) still retries exactly as before, and a landing read clears the miss.
      else {
        st.setExactMiss(ordinal);
        if (retry) scheduleRetry(ordinal);
      }
    })
    .catch(() => {
      reportPoll("exact", false);
      st.setExactMiss(ordinal);
      if (retry) scheduleRetry(ordinal);
    })
    .finally(() => inflight.delete(ordinal));
}

export default function RawSnapshotBridge() {
  // ⚠️ READ ONLY WHILE SOMETHING READS (2026-10-25 — user: "why is it reading while nobody is
  // looking?"). The live tick's exact read used to fire every ~4s in every view as a prefetch for
  // the Snapshots chamber. It now fires only while a reader holds the feed (src/data/feedUse.ts:
  // the chamber, a snapshot card, the log), and the backfill re-runs on each idle → used edge, so
  // arriving in Snapshots measures the last BACKFILL_N ticks (~30s of chain) in a few seconds.
  const wanted = useSyncExternalStore(onFeedUse, () => feedInUse("exact"), () => false);
  const liveOrd = useStore((s) => s.latestSnapshot?.ordinal ?? null);
  const selOrd = useStore((s) => s.snap?.data.ordinal ?? null);
  const deepSel = useStore((s) => s.metaSnap);
  const following = useStore((s) => s.following);
  const section = useStore((s) => s.section);
  const deepWanted = useStore((s) => s.deepWanted);
  const backfilled = useRef(false);

  useEffect(() => { if (wanted) void ensure(liveOrd); }, [liveOrd, wanted]);

  // THE DATA BLOCKS REGISTER READS ITS WHOLE WINDOW (user, 2026-11-20: "why it says 'at least'?" →
  // "yes"): its tiles' data marks and every count in its band and explorer are read off the exact
  // reads, and the backfill above covers only the newest BACKFILL_N — so for ~20 minutes the older
  // tiles drew no mark and every figure was a floor. While the register is on screen, every unread
  // snapshot of its window (the live buffer or a past window) is read, `WINDOW_READ_POOL` at a time,
  // the Transaction blocks window's own mechanism; each new tick re-asks only what is missing.
  const dataOn = useStore((s) => drawsDataBlocks(registerOf(s.mode, s.ledgerRegister)));
  const past = useSyncExternalStore(onPastWindow, getPastWindow, () => null);
  useEffect(() => {
    if (!wanted || !dataOn) return;
    const src = ledgerSource(getNetwork(), "data");
    const st = useStore.getState();
    const want = unreadOrdinals(src?.globalSnapshots ?? [], st.snapshotExact, st.exactMiss);
    return want.length ? ensureMany(want) : undefined;
  }, [wanted, dataOn, liveOrd, past]);
  // THE SUPPLY VIEW READS ITS WHOLE WINDOW TOO (2026-12-02): its minted / burned totals are folded
  // from every buffered global's exact read (`supplyWindow.foldWindow`), so a view whose policy says
  // `exactWindow` holds the `exact` feed itself while it is on screen and reads every unread global
  // of the live buffer, the Data register's way (`unreadOrdinals`, `ensureMany`); each new tick
  // re-asks only what is missing. The hold is what turns `wanted` on, so the live read and the
  // backfill above run too.
  const windowOn = useStore((s) => VIEW_POLICIES[s.mode].exactWindow);
  useEffect(() => (windowOn ? holdFeed("exact", "RawSnapshotBridge window") : undefined), [windowOn]);
  useEffect(() => {
    if (!wanted || !windowOn) return;
    const st = useStore.getState();
    const want = unreadOrdinals(getNetwork()?.globalSnapshots ?? [], st.snapshotExact, st.exactMiss);
    return want.length ? ensureMany(want) : undefined;
  }, [wanted, windowOn, liveOrd]);
  useEffect(() => { void ensure(selOrd); }, [selOrd]);

  // One-shot, on the first live tick. The timer lives in a ref and is NOT cleaned per dep
  // change (2026-08-08, review fix): the queue takes ~3.6s+ and the next tick lands in ~4s,
  // so a dep-scoped cleanup routinely truncated the backfill and left trail rows unmeasured.
  const backfillTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    // Re-arms each time the feed goes idle, so the NEXT reader gets its own backfill.
    // Idle stops the queue too (review, 2026-10-25): resetting the flag alone left a running
    // backfill reading the rest of its ordinals after the reader left.
    if (!wanted) {
      backfilled.current = false;
      if (backfillTimer.current) { clearInterval(backfillTimer.current); backfillTimer.current = null; }
      return;
    }
    if (backfilled.current || liveOrd == null) return;
    backfilled.current = true;
    if (backfillTimer.current) clearInterval(backfillTimer.current);
    const queue = backfillOrdinals(liveOrd, useStore.getState().snapshotExact);
    let i = 0;
    backfillTimer.current = setInterval(() => {
      if (i >= queue.length) {
        if (backfillTimer.current) clearInterval(backfillTimer.current);
        backfillTimer.current = null;
        return;
      }
      void ensure(queue[i++], true); // backfill misses retry; the live/selected ones do not
    }, BACKFILL_GAP_MS);
  }, [liveOrd, wanted]);
  useEffect(
    () => () => {
      if (backfillTimer.current) clearInterval(backfillTimer.current);
      for (const t of retryTimers) clearTimeout(t);
      retryTimers.clear();
    },
    [],
  );

  // HOW LONG THE PANES WAIT BEFORE CALLING THE DEEP READ FAILED. Sized by the MEASURED latency
  // of the read's own slow path, never a pleasing constant (the tick-handoff grace's lesson, in
  // src/data/CLAUDE.md): a history ordinal goes LB (fast 404) → the archival-node walk
  // (fetchGlobal: 8s LB timeout, 4s per probe, then a multi-MB download), measured 2026-09-02 at
  // 12.8–14.1s on SUCCESSFUL reads — and the old 12s timer sat just under that, so every history
  // row flashed "decompression failed" a second before its content landed, which the user read
  // as failing all the time. 20s covers the measured band with download variance; the give-up is
  // COPY, not an abort — a read landing later still replaces it. Exported so the two panes that
  // render the word cannot drift from each other or from this rationale.
  // (module scope below; both consumers import it)

  // The deeper read: only ever for the ONE selected metagraph snapshot, never a poll.
  useEffect(() => {
    if (!deepSel) return;
    // The decode rule is CLICK-scoped (user, 2026-08-07): while following, the shown snapshot
    // was never clicked — fetching its ~2.5 MB decode per tick would turn the explicit-gesture
    // route into a poll. `following` is a DEPENDENCY, not just a guard: pinning via the LIVE
    // control (no metaSnap change) must fire the decode for the snapshot already on screen.
    if (following) return;
    const key = metaSnapDeepKey(deepSel.globalOrdinal, deepSel.metaId, deepSel.ordinal);
    // …and BEING PINNED IS NOT THE SAME AS ASKING (user, 2026-08-10). Selecting a snapshot used to
    // be the whole trigger, which made the read follow a BROWSE gesture: every pager step and
    // every explorer leaf fetched. Measured live, a single tick anchors up to 20 DOR snapshots, so
    // a swipe through that pager cost 20 × ~2.5 MB against Constellation's public L0 LB at ~1.8s
    // cold each. The gate is therefore the SURFACE, not the mode:
    //
    //   • the CARD states the SHAPE, so it never reads on its own — its `Read this snapshot`
    //     button writes `deepWanted`, and that is the whole request. One press, one read.
    //   • the RAW LAYER *is* the payload surface, so being there IS the request — nothing else
    //     is down there, and arriving took a deliberate depth change.
    //
    // Client cost is small either way (the decoded row is ~0.6–4.4 KB); what is being rationed is
    // the server's fetch of the whole global and the latency the user waits through.
    if (section !== "data" && deepWanted !== key) return;
    const st = useStore.getState();
    if (st.metaSnapDeep[key] || deepInflight.has(key)) return;

    deepInflight.add(key);
    fetch(`/api/snapshot/${deepSel.globalOrdinal}/channel/${deepSel.metaId}?snap=${deepSel.ordinal}`)
      .then((r) => (r.ok ? (r.json() as Promise<ChannelSnapDeep>) : null))
      .then((d) => {
        // Store under the REQUESTED key: when the route fell back (an undecodable row asks
        // with 0), the decode's own identity would file it where the card never reads — the
        // decode itself stays untouched (2026-08-08: explicit key, no field override).
        if (d && typeof d.ordinal === "number") st.setMetaSnapDeep(d, key);
      })
      .catch(() => {})
      .finally(() => deepInflight.delete(key));
  }, [deepSel, following, section, deepWanted]);

  return null;
}
