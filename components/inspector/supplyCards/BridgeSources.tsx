"use client";

import { CARD_TABLE, CUT_ROW, Fact, FactGroup, SectionLabel, TABLE_FIG, TABLE_ROW, TableHead, nameWidth } from "@/components/inspector/parts";
import { Note, SplitBar } from "@/components/inspector/supplyCards/holderParts";
import { cn } from "@/lib/utils";
import { BRIDGE_STUDY, backing, sourceRows, sourceShareWords, type SourceKey } from "@/src/data/bridgeSources";
import { compactDag, dagAmount } from "@/src/util/format";
import { bucketStamp } from "@/src/util/localTime";

// THE BRIDGE'S BACKING AND WHERE ITS $DAG CAME FROM (2026-12-15, layout B of the visual companion;
// `docs/superpowers/specs/2026-12-15-bridge-sources-design.md`). A DATED STUDY, not a live reading: both
// sections are read at one global snapshot by `scripts/bake-bridge-sources.ts`, and the Traced date says
// so. The sources are WHOLE-PERCENT SHARES (user, 2026-12-15: "round the figures … they are
// approximations"): they rest on an attribution rule, and the note says they are approximate. The
// Backing figures are exact readings at the study's instant.

const DAY_MS = 86_400_000;
/** The accent stepped down by rank; Not traced in the dim ink — it is the remainder, not a source. */
const RANK_TONES = ["bg-[var(--primary)]", "bg-[var(--primary)]/62", "bg-[var(--primary)]/40", "bg-[var(--primary)]/26"];
const CHAIN_TONES = ["bg-[var(--primary)]", "bg-[var(--primary)]/40", "bg-[var(--primary)]/16"];
const toneOf = (key: SourceKey, rank: number) => (key === "untraced" ? "bg-foreground-dim" : RANK_TONES[rank] ?? RANK_TONES.at(-1)!);

export function BridgeSources() {
  const b = backing(BRIDGE_STUDY);
  const rows = sourceRows(BRIDGE_STUDY);
  return (
    <>
      <SectionLabel label="Backing" className="mt-3" />
      <FactGroup className="mt-1.5">
        <Fact label="Held here">{dagAmount(b.held)}</Fact>
        <Fact label="Issued on other chains">{dagAmount(b.issued)}</Fact>
      </FactGroup>
      <SplitBar tones={CHAIN_TONES} parts={b.chains.map((c) => ({ label: c.name, amount: c.issued, words: compactDag(c.issued) }))} />
      <FactGroup className="mt-1.5">
        <Fact label="Held beyond issued">{dagAmount(b.beyond)}</Fact>
      </FactGroup>

      <SectionLabel label="Where it came from" total={dagAmount(b.held)} className="mt-3" />
      <div aria-hidden className="mt-1.5 flex h-2 gap-0.5 overflow-hidden rounded-full">
        {rows.map((r, i) => <span key={r.key} className={cn("h-full rounded-full", toneOf(r.key, i))} style={{ flex: r.amount }} />)}
      </div>
      <div className={cn(CARD_TABLE, "mt-1.5")} style={{ ...nameWidth(rows.map((r) => r.label), 1.5), ["--cut-fig" as string]: "3.2em" }}>
        <TableHead name="Source" figure="Share" />
        {rows.map((r, i) => (
          <div key={r.key} className={cn(CUT_ROW, TABLE_ROW)}>
            <span className="col-span-2 inline-flex min-w-0 items-center gap-1.5">
              <span aria-hidden className={cn("inline-block size-1.5 flex-none rounded-full", toneOf(r.key, i))} />
              <span className="min-w-0 truncate text-foreground">{r.label}</span>
            </span>
            <span className={cn(TABLE_FIG, "text-foreground")}>{sourceShareWords(r.percent, r.amount)}</span>
          </div>
        ))}
      </div>
      <Note>
        Cross-chain traders move $DAG back and forth between exchanges and the bridge, hundreds of times. This may be
        arbitrage or market making; who they are is not known.
      </Note>
      <Note>Traced up to {BRIDGE_STUDY.study.hops} transfers back and shared pro rata, so the shares are approximate.</Note>
      <FactGroup className="mt-2">
        <Fact label="Traced">{bucketStamp(Date.parse(BRIDGE_STUDY.study.at), DAY_MS, { year: true })}</Fact>
      </FactGroup>
    </>
  );
}
