"use client";

import { useEffect } from "react";
import { useStore } from "@/src/store/store";
import { blockReadKey } from "@/src/data/blockReads";
import { reportPoll } from "@/src/data/api";
import type { BlockRead } from "@/src/engine/domain/blockBraid";
import { useFeedRead } from "@/components/useFeedRead";

/** THE SNAPSHOT'S CURRENCY BLOCKS, READ ON DEMAND for the Transactions tab (the card's and the raw pane's, 2026-11-30): the same token-block read
 *  the Transaction blocks register makes (`BlockReadsBridge`, `/api/network/<id>/snapshots/<n>/blocks`),
 *  held in the same `blockReads` under the same key, so either surface reuses the other's read. Asked
 *  only while the tab stands and the snapshot carried blocks; a failed read is a miss (rule 10: the
 *  tab then says the blocks were not read, never a count it did not see). */
export function useSnapshotBlocks(chain: string, ordinal: number, want: boolean, reader: string): { blocks: readonly BlockRead[] | null; missed: boolean } {
  useFeedRead(["api-blocks"], reader, want);
  const key = blockReadKey(chain, ordinal);
  const held = useStore((s) => s.blockReads[key]);
  const missed = useStore((s) => s.blockReadMiss[key] != null);
  useEffect(() => {
    if (!want || held || missed) return;
    let dead = false;
    fetch(`/api/network/${chain}/snapshots/${ordinal}/blocks`)
      .then((r) => (r.ok ? (r.json() as Promise<{ blocks?: BlockRead[] }>) : null))
      .then((d) => {
        if (dead) return;
        const st = useStore.getState();
        if (d && Array.isArray(d.blocks)) {
          reportPoll("api-blocks", true);
          st.setBlockRead(key, { blocks: d.blocks });
        } else st.setBlockReadMiss(key);
      })
      .catch(() => {
        if (!dead) useStore.getState().setBlockReadMiss(key);
      });
    return () => {
      dead = true;
    };
  }, [want, key, chain, ordinal, held, missed]);
  return { blocks: held?.blocks ?? null, missed };
}
