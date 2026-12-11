"use client";

import { useNodeNames } from "@/components/useNodeNames";
import { useMemo, useSyncExternalStore } from "react";
import { useStore } from "@/src/store/store";
import type { SiblingState } from "@/components/railSiblings";
import { useLedgerSource } from "@/components/useLedgerSource";
import { latestRelevant } from "@/src/data/follow";
import { PLANT_FEE_NETS, registerNetworks, tickNetworksLevel, tickPolledRows } from "@/src/data/ladderLevels";
import { blockMetaSnap, tickBlockSnaps, windowBlocks } from "@/src/data/blockWindow";
import { getBlockWindow, onBlockWindow } from "@/src/data/pastWindow";
import { readsBlockWindow, registerOf } from "@/src/engine/domain/viewPolicy";
import { REGISTER_SUBJECTS } from "@/src/data/ledgerMeasure";
import { LISTED_IDS } from "@/src/data/unlisted";
import { tickInStory, tickLocked } from "@/src/data/ledgerStory";
import { POLL } from "@/src/engine/config";
import type { RailCardKind } from "@/components/railCards";
import { useFeedRead } from "@/components/useFeedRead";
import { useSupplyStocks } from "@/components/useSupplyStocks";
import { supplyHolderRows } from "@/src/data/supplyRows";
import { tankReadings } from "@/src/data/supplyStocks";

const EMPTY_SNAPS: never[] = []; // stable ref — the non-snap slots' tick placeholder

/** The plain state `railSiblings` reads, for one rail slot — ONE builder shared by the card's sibling
 *  pager and the next ghost's first-child step (2026-10-07), so the two can never read the rail
 *  differently. The two live reads `railSiblings` can't make itself (the network singleton and the
 *  story rule) are made only for the slot that uses them: the tick window is the snapshot slot's
 *  alone, so only it re-derives on a feed tick. */
export function useSiblingState(slot: RailCardKind | null): SiblingState {
  // The feeds a SLOT's sibling set is made of, held only for that slot (src/data/feedUse.ts): the
  // snapshot chain steps the global window, the metagraph snapshot its tick's reads, the place
  // and node rungs the located fleet.
  useFeedRead(["global", "metasnaps", "exact"], "Card pager", slot === "snap");
  useFeedRead(["metasnaps", "exact"], "Card pager", slot === "metaSnap" || slot === "dataBlock");
  // The Block ghost's step reads the tick's blocks off the window (`tickBlocks`).
  useFeedRead(["api-blocks"], "Block ghost step", slot === "snap");
  useFeedRead(["clusters", "api-metagraphs", "api-geo"], "Card pager", slot === "context" || slot === "country" || slot === "cohort" || slot === "composition" || slot === "node");
  const mode = useStore((s) => s.mode);
  const filter = useStore((s) => s.filter);
  const country = useStore((s) => s.country);
  const cohort = useStore((s) => s.cohort);
  const composition = useStore((s) => s.composition);
  const inspect = useStore((s) => s.inspect);
  const snap = useStore((s) => s.snap);
  const metaSnap = useStore((s) => s.metaSnap);
  const block = useStore((s) => s.block);
  const dataBlock = useStore((s) => s.dataBlock);
  const tickNet = useStore((s) => s.tickNet);
  const railNet = useStore((s) => s.railNet);
  const selNodes = useStore((s) => s.selNodes);
  const metaList = useStore((s) => s.metaList);
  const nodeNames = useNodeNames().names;
  const leaderboard = useStore((s) => s.leaderboard);
  const snapshotExact = useStore((s) => s.snapshotExact);
  const ledgerRegister = useStore((s) => s.ledgerRegister);
  const blockWin = useSyncExternalStore(onBlockWindow, getBlockWindow, () => null);
  const following = useStore((s) => s.following);
  const geoMeasure = useStore((s) => s.geoMeasure);
  const hyperMeasure = useStore((s) => s.hyperMeasure);
  const allNodes = useStore((s) => s.allNodes);
  const trendRange = useStore((s) => s.trendRange);
  const trendCursorMs = useStore((s) => s.trendCursorMs);
  const trendWindow = useStore((s) => s.trendWindow);
  const plantBracket = useStore((s) => s.plantBracket);
  const plantPart = useStore((s) => s.plantPart);
  // THE HOLDERS, the explorer's own sorted list (one list per level): read only where a plant slot
  // asks — the deck's ghost opens its first, the Holders card's pager steps it.
  const plantSlot = slot === "deck" || slot === "bracket";
  const supply = useSupplyStocks("Holders pager", plantSlot);
  const holders = useMemo(
    () => (plantSlot ? supplyHolderRows(PLANT_FEE_NETS, tankReadings(supply?.stocks ?? null, supply?.holders ?? null)).map((r) => r.id) : undefined),
    [plantSlot, supply],
  );
  // The global chain's window — the SAME buffer and cap the vitals band plots, so the plank and the
  // bars step the same sequence. Only the SNAP slot reads it (review find, 2026-09-11: with the feed
  // as a plain dep, every poll re-derived every card) — and only the snap slot SUBSCRIBES: the next ghost reads this hook from Inspector itself, and a
  // subscription there re-rendered the whole rail on every tick in every view (review, 2026-10-04).
  // THE LEDGER SOURCE: inside a past window around an old pin the plank steps that window's ticks.
  const { snaps, source } = useLedgerSource(POLL.maxSnapshots, slot === "snap");
  const snapsForTicks = slot === "snap" ? snaps : EMPTY_SNAPS;
  return useMemo(() => {
    const liveOrd = slot === "snap" ? (latestRelevant("all")?.ordinal ?? null) : null;
    const ticks =
      slot === "snap"
        ? snapsForTicks.map((d) => ({
            data: d,
            isLiveTip: d.ordinal === liveOrd,
            inStory: tickInStory(filter, source?.getAnchor(d.timestamp) ?? null, snapshotExact[d.ordinal]),
            locked: tickLocked(filter, snapshotExact[d.ordinal]),
          }))
        : [];
    // THE SHOWN TICK'S NETWORKS — the ledger explorer's own level, so the Metagraph card's ‹ › and
    // the tick's ghost step what the explorer lists. The polled half lives in the network singleton
    // (read at derivation time, as the tick window's live reads are); the exact read is the store's.
    // Only the slots whose steps read it — the tick's ghost, the Metagraph card and its snapshot's
    // pager — and only that tick's records (final review, 2026-10-07: every slot rebuilt the whole log).
    // The block and the data block too (2026-11-20): the Metagraph card stands at the ledger lane's
    // FOOT, so its ghost's step (`contextStep`) hangs off whichever of the tick's cards is deepest.
    const wantsTick = slot === "snap" || slot === "context" || slot === "metaSnap" || slot === "block" || slot === "dataBlock";
    const tickGlobal = mode === "ledger" && wantsTick ? (snap?.data ?? null) : null;
    const net = tickGlobal ? source : null;
    // …kept to the REGISTER'S SUBJECTS (`REGISTER_SUBJECTS`, 2026-11-08): the data-carrying snapshots in
    // Data blocks, the block-carrying ones in Transaction blocks — the same list the explorer's level is.
    const tickNetsAll = tickGlobal
      ? tickNetworksLevel(
          tickGlobal,
          net ? [...tickPolledRows(net.metaSnaps, tickGlobal), ...tickPolledRows(net.unlistedSnaps, tickGlobal)] : [],
          snapshotExact[tickGlobal.ordinal]?.rows,
          (id) => LISTED_IDS.has(id),
        )
      : null;
    const tickNets = tickNetsAll && tickGlobal ? registerNetworks(REGISTER_SUBJECTS[ledgerRegister], tickNetsAll, snapshotExact[tickGlobal.ordinal]?.rows, tickBlockSnaps(blockWin, tickGlobal.ordinal)) : tickNetsAll;
    // THE SHOWN TICK'S BLOCKS (the Block ghost's step, `blockStep`): the window's blocks on that tick,
    // each with its accepting snapshot — only where the register reads the window.
    const tickBlocks =
      snap && readsBlockWindow(registerOf(mode, ledgerRegister))
        ? windowBlocks(blockWin)
            .filter((b) => b.anchorOrd === snap.data.ordinal)
            .map((b) => ({ sel: { chain: b.chain, hash: b.hash, ordinal: b.ordinal, anchorOrd: b.anchorOrd }, snap: blockMetaSnap(blockWin, b) }))
        : null;
    return {
      mode,
      filter,
      country,
      cohort,
      composition,
      inspect,
      snap,
      tickNet,
      railNet,
      metaSnap,
      block,
      dataBlock,
      tickBlocks,
      selNodes,
      metaList,
      nodeNames,
      isListed: (id: string) => LISTED_IDS.has(id),
      countries: leaderboard?.countries ?? [],
      // The metaSnap rung reads its committed pair's rows; the snap slot reads its own tick's.
      exactRows: metaSnap
        ? (snapshotExact[metaSnap.globalOrdinal]?.rows ?? null)
        : snap
          ? (snapshotExact[snap.data.ordinal]?.rows ?? null)
          : null,
      following,
      ticks,
      geoMeasure,
      hyperMeasure,
      allNodes,
      tickNets,
      trendRange,
      trendCursorMs,
      trendWindow,
      plantBracket,
      plantPart,
      feeNets: PLANT_FEE_NETS,
      holders,
    };
  }, [slot, mode, filter, country, cohort, composition, inspect, snap, tickNet, railNet, metaSnap, block, selNodes, metaList, nodeNames, leaderboard, snapshotExact, ledgerRegister, blockWin, dataBlock, following, snapsForTicks, source, geoMeasure, hyperMeasure, allNodes, trendRange, trendCursorMs, trendWindow, plantBracket, plantPart, holders]);
}
