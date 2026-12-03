import { NextResponse, connection } from "next/server";
import { unstable_cache } from "next/cache";
import { HOSTS } from "@/src/engine/config";
import { addressOfPeerId } from "@/src/data/nodeAddress";

// VALIDATOR NAMES + DELEGATED-STAKING OPT-IN from the Global L0's delegated-staking registry
// (`/node-params` — probed 2026-08-14: ~181 entries of peerId + nodeMetadataParameters.name,
// operators name their own machines: "DOR - Node 1", "CEO Ben Jorgensen"…). An ENTRY means the
// operator registered as a delegated-staking candidate (user, 2026-08-16), so the map keeps
// every registered peerId — name or not ("" when unnamed) — and the client reads presence for
// the opt-in and the non-empty name for the Nickname. Served as a flat { peerId: name } map.
// Cached 1h (operator metadata moves on operator timescales); 503 on failure — the client
// keeps quiet and retries next mount (the /api/geo pattern; absent data stays absent).
export const runtime = "nodejs";
export const revalidate = 3600;
export const maxDuration = 30;

interface RegistryEntry {
  peerId?: string;
  nodeMetadataParameters?: { name?: string };
  totalAmountDelegated?: number;
}

const DATUM = 1e8;
type Registry = { names: Record<string, string>; delegated: Record<string, number>; wallets: Record<string, string> };

const getNames = () =>
  unstable_cache(
  async (): Promise<Registry> => {
    const r = await fetch(HOSTS.l0 + "/node-params", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`registry ${r.status}`);
    const arr = (await r.json()) as RegistryEntry[];
    const map: Record<string, string> = {};
    const delegated: Record<string, number> = {};
    // Each peer id's wallet address, derived (`nodeAddress.ts`): how a mint's reward recipient finds its node.
    const wallets: Record<string, string> = {};
    for (const e of arr) {
      if (!e.peerId) continue;
      const w = addressOfPeerId(e.peerId);
      if (w) wallets[e.peerId] = w;
      map[e.peerId] = e.nodeMetadataParameters?.name?.trim() ?? "";
      // The registry's own total (datum on the wire), in $DAG; an entry that states none states none.
      if (typeof e.totalAmountDelegated === "number" && Number.isFinite(e.totalAmountDelegated)) delegated[e.peerId] = e.totalAmountDelegated / DATUM;
    }
    if (!Object.keys(map).length) throw new Error("registry empty");
    return { names: map, delegated, wallets };
  },
  ["node-names-v4"],
  { revalidate },
  )();

export async function GET() {
  // Per request, never prerendered: the CDN caches the answer by its own Cache-Control.
  await connection();
  try {
    const { names, delegated, wallets } = await getNames();
    return NextResponse.json(
      { names, delegated, wallets },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200" } },
    );
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
