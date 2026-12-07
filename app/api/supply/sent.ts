// A TEAM WALLET'S SENT TRANSFERS, for the Supply view's team cards (2026-12-02). Constellation's own
// block explorer, no identifying headers; classification of each destination is the CLIENT's (it holds
// the partition), so nothing here knows a group.
//
// THE UPSTREAM (probed 2026-12-02): `GET {be}/addresses/{a}/transactions/sent?limit=N[&next=<cursor>]`
//   -> { data: [{ hash, ordinal, amount (DATUM, a number), source, destination, fee, parent, salt,
//                 blockHash, snapshotHash, snapshotOrdinal, timestamp (ISO 8601), ... }],
//        meta: { next: <opaque base64url cursor> } }
// Newest first, any age; `limit` 50 is honoured. A page with no `meta.next` is the oldest page.
//
// NOT AN OPEN PROXY: only the protocol's team wallets (`TEAM_WALLETS`) and Team Foundation's wallets
// are served. Foundation's are known only through DAGScan's labels, checked against the same cached
// label read the supply route uses; with the labels unavailable only `TEAM_WALLETS` are allowed.
import { groupOf } from "@/src/data/holderGroups";
import { TEAM_WALLETS } from "@/src/data/supplyFacts";
import type { SentRaw } from "@/src/data/teamSpending";
import { HOSTS } from "@/src/engine/config";
import type { GetJson } from "./stocks";
import { readLabels } from "./labels";
import { datumOf } from "./wallets";

export const SENT_PAGE = 50;
const TEAM = new Set(TEAM_WALLETS.map((w) => w.address));
const obj = (j: unknown): Record<string, unknown> | null => (j && typeof j === "object" ? (j as Record<string, unknown>) : null);

/** An address shaped like a DAG address, and a cursor shaped like the explorer's (base64url). */
export const isAddressShape = (a: string): boolean => /^DAG[A-Za-z0-9]{30,60}$/.test(a);
export const isCursorShape = (c: string): boolean => /^[A-Za-z0-9_-]{1,512}={0,2}$/.test(c);

/** Is `address` one the route may serve: a protocol team wallet, or (labels readable) one DAGScan's
 *  label places in Team Foundation. The labels are read only for an address the list does not name. */
export async function isTeamAddress(address: string, getJson: GetJson): Promise<boolean> {
  if (!isAddressShape(address)) return false;
  if (TEAM.has(address)) return true;
  try {
    const hit = (await readLabels(getJson)).labels.find((l) => l.address === address);
    const g = hit ? groupOf(address, hit.label) : null;
    return g?.group === "team";
  } catch (e) {
    console.error("supply/sent: labels unavailable; only the protocol's team list is served", e);
    return false;
  }
}

/** One page of an address's sent transfers: rows newest first and the cursor for the next page (null
 *  on the oldest). Throws on any malformed answer — a half-read page is never served. */
export async function readSent(address: string, next: string | null, getJson: GetJson, be: string = HOSTS.be): Promise<{ rows: SentRaw[]; next: string | null }> {
  const j = obj(await getJson(`${be}/addresses/${address}/transactions/sent?limit=${SENT_PAGE}${next ? `&next=${next}` : ""}`));
  if (!j || !Array.isArray(j.data)) throw new Error("sent: no data list");
  const rows = j.data.map((r): SentRaw => {
    const o = obj(r);
    const amount = datumOf(o?.amount);
    const at = typeof o?.timestamp === "string" ? Date.parse(o.timestamp) : NaN;
    if (typeof o?.hash !== "string" || typeof o.destination !== "string" || amount == null || !Number.isFinite(at)) throw new Error("sent: malformed row");
    return { hash: o.hash, at, amount, to: o.destination };
  });
  const cursor = obj(j.meta)?.next;
  return { rows, next: typeof cursor === "string" && cursor ? cursor : null };
}
