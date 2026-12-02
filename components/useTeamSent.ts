"use client";
import { useFeedRead } from "@/components/useFeedRead";
import { reportPoll, touchPoll } from "@/src/data/api";
import { SPENDING_MS, type SentRaw } from "@/src/data/teamSpending";
import { useCallback, useEffect, useReducer, useRef } from "react";

// The team wallets' sent transfers (/api/supply/sent/[address]), client side, for the Team cards
// (2026-12-02) — `useSubmitters`' discipline: read only while a card holds it open (no polling), a
// module cache keyed by URL so reopening a card within the edge window asks nothing, a shared in-flight
// promise per URL, and a failure as a signal on its wallet with the rows already read kept.
//
// PAGING: each wallet's page 1 is read on mount, then the older pages one after another until its rows
// pass 30 days (`SPENDING_MS`) or its list ends — at most `MAX_AUTO_PAGES`, past which the spending
// stays a floor (`teamSpending.spendingBy`'s `complete: false`). `loadMore` is the list's own paging
// and has no cap: it reads one older page on demand.

export const MAX_AUTO_PAGES = 6;
const FRESH_MS = 60_000;

/** One wallet's pages so far. `next` is the cursor of the page not yet read (null before the first
 *  page is asked for and again once the list has ended — `exhausted` tells which). */
export type WalletSent = { rows: SentRaw[]; next: string | null; pages: number; exhausted: boolean; loading: boolean; failed: boolean };
export const emptyWallet = (): WalletSent => ({ rows: [], next: null, pages: 0, exhausted: false, loading: false, failed: false });

type Page = { rows: SentRaw[]; next: string | null };

/** Does the automatic walk want another page: the list goes on, the last read did not fail, none is
 *  in flight, the cap is not reached and the oldest row read is still inside the window. */
export function wantsAutoPage(s: WalletSent, sinceMs: number): boolean {
  if (s.exhausted || s.failed || s.loading || s.pages >= MAX_AUTO_PAGES) return false;
  const oldest = s.rows[s.rows.length - 1];
  return !oldest || oldest.at >= sinceMs;
}

/** A wallet after a page landed: its rows appended, its cursor and its end noted. */
export function landed(s: WalletSent, p: Page): WalletSent {
  return { rows: [...s.rows, ...p.rows], next: p.next, pages: s.pages + 1, exhausted: p.next == null, loading: false, failed: false };
}

export const sentUrl = (address: string, next: string | null): string =>
  `/api/supply/sent/${encodeURIComponent(address)}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

const cache = new Map<string, { at: number; page: Page }>();
const inflight = new Map<string, Promise<Page | null>>();

async function load(url: string): Promise<Page | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) {
      reportPoll("api-supply-sent", false);
      return null;
    }
    const j = (await r.json()) as Page;
    if (!Array.isArray(j.rows)) throw new Error("no rows");
    const page: Page = { rows: j.rows, next: j.next ?? null };
    cache.set(url, { at: Date.now(), page });
    reportPoll("api-supply-sent", true);
    return page;
  } catch {
    reportPoll("api-supply-sent", false);
    return null;
  } finally {
    inflight.delete(url);
  }
}

function read(url: string): Promise<Page | null> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < FRESH_MS) return Promise.resolve(hit.page);
  let p = inflight.get(url);
  if (!p) {
    p = load(url);
    inflight.set(url, p);
  }
  return p;
}

export type TeamSent = {
  /** Each wallet's pages so far, by address (a wallet not asked for yet is absent). */
  wallets: Readonly<Record<string, WalletSent>>;
  /** The start of the 30-day window, fixed when the card opened. */
  sinceMs: number;
  /** Read one older page of `address`. */
  loadMore: (address: string) => void;
};

/** A null or empty list reads nothing (a hook cannot be conditional). */
export default function useTeamSent(addresses: readonly string[] | null, who: string): TeamSent {
  const key = addresses?.join(",") ?? "";
  useFeedRead(["api-supply-sent"], who, key !== "");
  const store = useRef<Record<string, WalletSent>>({});
  const since = useRef(0);
  const live = useRef({ dead: true });
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const step = useCallback((address: string, force: boolean) => {
    const s = store.current[address];
    const token = live.current;
    if (!s || s.loading || token.dead) return;
    if (!force && !wantsAutoPage(s, since.current)) return;
    if (force && s.exhausted) return;
    store.current = { ...store.current, [address]: { ...s, loading: true, failed: false } };
    bump();
    read(sentUrl(address, s.next)).then((p) => {
      if (token.dead) return;
      const cur = store.current[address]!;
      store.current = { ...store.current, [address]: p ? landed(cur, p) : { ...cur, loading: false, failed: true } };
      bump();
      if (p) step(address, false);
    });
  }, []);

  useEffect(() => {
    const list = key ? key.split(",") : [];
    const token = { dead: false };
    live.current = token;
    since.current = Date.now() - SPENDING_MS;
    store.current = Object.fromEntries(list.map((a) => [a, emptyWallet()]));
    if (list.length) touchPoll("api-supply-sent");
    for (const a of list) step(a, false);
    bump();
    return () => { token.dead = true; };
  }, [key, step]);

  const loadMore = useCallback((address: string) => step(address, true), [step]);
  return { wallets: store.current, sinceMs: since.current, loadMore };
}
