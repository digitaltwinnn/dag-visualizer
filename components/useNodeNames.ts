"use client";

import { useEffect, useState } from "react";

// The validator-name registry, client side (user, 2026-08-16 — identity enrichment): one fetch
// per page load shared by every consumer via a module cache (the useArchive pattern). Names come
// from the Global L0's delegated-staking registry (/api/node-names), keyed by peerId.
//
// ⚠️ A peer id belongs to a LAYER, not a machine (CLAUDE.md): the registry keys on the L0
// layer's id, so `nodeName` matches against EVERY layer id a node carries (`ids`), the same
// per-layer discipline as the signer matchers — matching the primary alone would miss a hybrid
// whose primary record is another layer.
let cached: Record<string, string> | null = null;
let cachedDelegated: Record<string, number> = {};
let cachedWallets: Record<string, string> = {};
let inflight: Promise<Record<string, string> | null> | null = null;

async function load(): Promise<Record<string, string> | null> {
  try {
    const r = await fetch("/api/node-names");
    if (!r.ok) return null;
    const j = (await r.json()) as { names: Record<string, string>; delegated?: Record<string, number>; wallets?: Record<string, string> };
    cachedDelegated = j.delegated ?? {};
    cachedWallets = j.wallets ?? {};
    cached = j.names;
    return cached;
  } catch {
    return null;
  } finally {
    if (!cached) inflight = null; // a failure must not pin null — the next mount asks again
  }
}

export interface NodeNamesState {
  names: Record<string, string> | null;
  /** Each registered validator's total delegated stake in $DAG, by peer id (an entry absent states none). */
  delegated: Record<string, number>;
  /** Each registered validator's wallet address by peer id (derived from the peer id on the server). */
  wallets: Record<string, string>;
  settled: boolean; // resolved, success OR failure — the acquiring/give-up distinction
}
export function useNodeNames(): NodeNamesState {
  const [state, setState] = useState<NodeNamesState>(() => ({ names: cached, delegated: cachedDelegated, wallets: cachedWallets, settled: cached != null }));
  useEffect(() => {
    if (cached) return;
    let dead = false;
    (inflight ??= load()).then((v) => {
      if (!dead) setState({ names: v, delegated: cachedDelegated, wallets: cachedWallets, settled: true });
    });
    return () => {
      dead = true;
    };
  }, []);
  return state;
}

/** The registered operator name for a node, matched across every LAYER id it carries.
 *  Empty-string entries (registered but unnamed) yield null — the name and the opt-in are
 *  separate facts, and this answers only the name. */
export function nodeName(
  names: Record<string, string> | null,
  node: { id?: string | null; ids?: string[] } | null | undefined,
): string | null {
  if (!names || !node) return null;
  for (const id of node.ids?.length ? node.ids : node.id ? [node.id] : []) {
    const n = names[id];
    if (n) return n;
  }
  return null;
}

/** A node's total delegated stake ($DAG) from the registry, matched across every layer id it carries;
 *  null when the registry holds no entry for it (the fact is then omitted, never 0). */
export function nodeDelegated(
  delegated: Record<string, number>,
  node: { id?: string | null; ids?: string[] } | null | undefined,
): number | null {
  if (!node) return null;
  for (const id of node.ids?.length ? node.ids : node.id ? [node.id] : []) {
    const v = delegated[id];
    if (v != null) return v;
  }
  return null;
}

/** A node's derived wallet address from the registry, matched across every layer id it carries. */
export function walletOfNode(
  wallets: Record<string, string>,
  node: { id?: string | null; ids?: string[] } | null | undefined,
): string | null {
  if (!node) return null;
  for (const id of node.ids?.length ? node.ids : node.id ? [node.id] : []) {
    const v = wallets[id];
    if (v) return v;
  }
  return null;
}
