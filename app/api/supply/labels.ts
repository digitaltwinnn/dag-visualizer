// DAGSCAN'S WALLET LABELS, for the Supply view's holder groups (2026-12-02). Labels only: every
// balance comes from Constellation's own block explorer (`wallets.ts`), so DAGScan names the groups
// and nothing else. Cached a day (`unstable_cache`): labels change rarely, and one read a day per
// region is all the third party sees of us.
//
// THE UPSTREAM (probed 2026-12-02): `GET https://api.dagscan.io/wallets?q=<term>[&offset=N]` searches
// labels (and, loosely, addresses) and answers
//   { currency, sort, q, includeFrozen: false, holderCount, frozenHolders, matchCount,
//     holders: [{ rank, address, balance, locked, accrued, total, label: string|null, isNew,
//                 frozen: boolean, validator, nodeRoles }] }   — at most 100 holders a page.
// Frozen wallets are left out by default (`includeFrozen=false`); the protocol's locked set is
// dropped here as well, so a locked wallet never reaches a group. An entry with no label (an address
// match) is dropped. There is no listing of every labelled wallet, so each group is SEARCHED by the
// terms below; on 2026-12-02 they found 10 exchange wallets, 3 bridge wallets, 7 "Team Foundation",
// the two "Treasury" and two "Stardust Collective" team wallets and "Lattice Treasury"; "distribution"
// (2026-12-09, the data verification: ~390K $DAG sat in Community unlabelled) finds the reward pools'
// payout wallets, "Data Pool Distribution" and "Softnode Reward Distribution", both the Treasury
// container's by the user's ruling.
//
// THE HOLDER COUNT (user, 2026-12-07: "can we show the number of addresses perhaps?"): every page
// also carries `holderCount` (the addresses holding $DAG, frozen ones left out — 30,202 on 2026-12-07)
// and `frozenHolders` (5; `includeFrozen=true` answers 30,207, so the stranded Stardust address is one
// of them). The read keeps the first page's pair; `holderGroups.communityAddresses` turns it into
// Community's count. A page without it is no count, never a failed read.
//
// ALL OR NOTHING: a search that fails would silently fold its group into Community, so any failed or
// malformed read throws (nothing is cached) and the caller reads the labels as unavailable.
import { unstable_cache } from "next/cache";
import { DAGSCAN_API } from "@/src/engine/config";
import type { HolderCount } from "@/src/data/holderGroups";
import { LOCKED_ADDRESSES } from "@/src/data/supplyFacts";
import type { GetJson } from "./stocks";

/** The searches, one per term DAGScan's labels carry. "treasury" and "stardust" find the team's own
 *  wallets (placed by the protocol's list anyway) and the labels no group claims (Lattice Treasury). */
export const LABEL_QUERIES: readonly string[] = ["exchange", "bridge", "team foundation", "treasury", "stardust", "distribution"];

/** Past this many pages a search is not a label search any more: stop. */
const MAX_PAGES = 5;
const DAY_S = 86_400;

export type WalletLabel = { address: string; label: string };
/** One labels read: the labelled wallets and, when the pages stated it, the holder count. */
export type LabelRead = { labels: WalletLabel[]; holders: HolderCount | null };

const isAddress = (v: unknown): v is string => typeof v === "string" && /^DAG[A-Za-z0-9]{30,60}$/.test(v);
type Page = { matchCount: number | null; count: HolderCount | null; holders: { address?: unknown; label?: unknown; frozen?: unknown }[] };

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function page(j: unknown): Page {
  const o = j && typeof j === "object" ? (j as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o.holders)) throw new Error("dagscan: no holders list");
  return {
    matchCount: typeof o.matchCount === "number" ? o.matchCount : null,
    count: whole(o.holderCount) && whole(o.frozenHolders) ? { count: o.holderCount, frozen: o.frozenHolders } : null,
    holders: o.holders as Page["holders"],
  };
}

/** Every labelled wallet the searches find, frozen and locked wallets excluded, one label per
 *  address (the first seen; a second, different one is logged). Uncached: `readLabels` caches it. */
export async function fetchLabels(getJson: GetJson, host: string = DAGSCAN_API): Promise<LabelRead> {
  const locked = new Set(LOCKED_ADDRESSES);
  let count: HolderCount | null = null;
  const pages = await Promise.all(LABEL_QUERIES.map(async (q) => {
    const out: Page["holders"] = [];
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = page(await getJson(`${host}/wallets?q=${encodeURIComponent(q)}${out.length ? `&offset=${out.length}` : ""}`));
      count ??= p.count;
      out.push(...p.holders);
      if (!p.holders.length || p.matchCount == null || out.length >= p.matchCount) return out;
    }
    // Past the page cap with matches left: a partial group would fold the rest into Community unseen.
    throw new Error(`dagscan: "${q}" holds more than ${MAX_PAGES} pages`);
  }));
  const byAddress = new Map<string, string>();
  for (const h of pages.flat()) {
    // A label's address is put into first-party URLs (the balance and stake reads), so only a DAG
    // address shape passes (review 2026-12-11) — a third party's string with a `/` or `?` could
    // otherwise redirect a read to another path on the host.
    if (!isAddress(h.address) || typeof h.label !== "string" || !h.label.trim()) continue;
    if (h.frozen === true || locked.has(h.address)) continue;
    const had = byAddress.get(h.address);
    if (had == null) byAddress.set(h.address, h.label.trim());
    else if (had !== h.label.trim()) console.warn(`supply/labels: ${h.address} carries two labels; kept "${had}"`);
  }
  return { labels: [...byAddress].map(([address, label]) => ({ address, label })), holders: count };
}

/** DAGScan's labels and holder count, cached a day. Throws when any search fails (never cached). */
export async function readLabels(getJson: GetJson): Promise<LabelRead> {
  return unstable_cache(() => fetchLabels(getJson), ["supply-labels-v3"], { revalidate: DAY_S })();
}
