import type { MintClass } from "@/src/data/supplyFacts";
import { UNLISTED_FEE_LINE, communityLine, type PartId, type PipeId } from "@/src/engine/domain/plantLayout";
import type { HolderGroup, LiquidTank } from "@/src/data/supplyFacts";
import { classifyTransfers, type PlaceOf } from "@/src/data/supplyTransfers";
import type { MetagraphWallet } from "@/src/data/holderGroups";
import type { SnapshotExact } from "@/src/data/types";
import { metagraphById } from "@/src/data/network";
import { payoutsBetween, type Unbonding } from "@/src/data/unbonding";

// THE SUPPLY VIEW'S EVENTS (2026-12-02): what one global snapshot's exact read releases on the plant's
// pipes, in $DAG. Pure. The beads are the spec's "direct comparison" — one unit on every pipe — so an
// event is an AMOUNT on a PIPE, never floored here: a fraction is the caller's to accumulate per pipe
// (`domain/beads.BeadRemainders`), so a quiet line still drips a bead each time a whole has built up.
//
// One global's events, in the plant's own order:
//  - a mint epoch (a TimeTrigger global, `exact.mint`): its TOTAL on the mint header — the whole
//    train leaves the pump — and each class's share on its drop, so each drop carries its part;
//  - each LISTED network's snapshot fees on its own fee line (`fee.<id>`), every network outside the
//    catalog summed on the unlisted networks' line (its card says so);
//  - the DAG's transfer fees (Σ blocks' fees) on the transfers' line;
//  - each CROSSING between two holder brackets' tanks, one event on the bus (`from`/`to` the tanks);
//    a transfer inside one bracket is no event, and with no placement (`ctx.placeOf`: the holders
//    reading has not landed) there are no bus events at all;
//  - the STAKING events (Task 18), only with a placement (`ctx.placeOf`) — without one no staking
//    event is said at all, never a Community guess: a token lock on its source's bracket's lock valve
//    (`lock.<group>`, the valve its part), a node collateral lock the same, labelled `collateral`; a
//    DELEGATION moves no $DAG, so it is an event of amount 0 (no beads) carrying its node, which the
//    scene flashes on the staked tank; a WITHDRAWAL is a move inside the staked tank (principal into
//    its unbonding compartment), an event of amount 0 on the staked tank's part. Its amount is the
//    queue's, never the snapshot's (the snapshot carries none, `app/api/snapshot/decodeStaking.ts`);
//  - the global's whole burn on the burn header, the train the flare receives.
// A PAYOUT has no event of its own in any snapshot: it is DETECTED when the epoch passes a queue
// entry's end epoch (`payoutEvents`, which the Engine calls across each new global's epoch).
// WHO PAYS A SNAPSHOT FEE (Tessellation v3.6.2, read 2026-12-02). EVIDENCE: the owner-as-payer rule is
// taken from a CODE COMMENT in `currency-l0/.../snapshot/CurrencySnapshotConsensusStateCreator.scala`
// ("the global L0 charges snapshot fees to the owner address"; the owner is `currencyMessage.fetchOwnerAddress`).
// The function that performs the debit was NOT located. The staking-balance DISCOUNT is confirmed in code:
// `SnapshotBinaryFeeCalculator.make` (`dag-l0/.../snapshot/programs/SnapshotBinaryFeeCalculator.scala`) and
// `StateChannelValidator.validateSnapshotFee` price the fee from `currencyMessage.fetchStakingBalance`
// (the balance of `fetchStakingAddress`), through `FeeCalculator.calculateRecommendedFee`.
// The payer is taken as the owner wallet; with none known the line is counted in Community.
//
// A zero amount is no event. Units: a snapshot fee (`perMeta[…].fee`, `totalFee`) is DATUM on the
// wire (`app/api/snapshot/cachedExact.ts` sums the rows' datum fees into both); a block's `fee` and
// the mint's `byClass` are already $DAG.

const DATUM = 1e8;
/** The mint's classes in the deck's order: Treasury, Stardust, validators, delegators. */
const MINT_CLASSES: readonly MintClass[] = ["protocol", "stardust", "validators", "delegators"];

/** What a staking event is: a token lock, a delegation, a withdrawal started, a payout, a node
 *  collateral lock. */
export type StakingKind = "lock" | "delegation" | "withdrawal" | "payout" | "collateral";

/** One release. A fee line's event also says where it rose from: `fromGroup`, and the owner wallet that
 *  pays (`payer`) when one is known. A staking event says its `kind`; a delegation its validator
 *  (`node`), a withdrawal and a payout the wallet (`source`), a withdrawal its stake (`stakeRef`). */
export type SupplyEvent = {
  pipe: PipeId;
  amount: number;
  part: PartId | "input" | "output" | "bus";
  fromGroup?: HolderGroup;
  payer?: string;
  /** A bus event's two tanks: the beads run from one to the other. */
  from?: LiquidTank;
  to?: LiquidTank;
  kind?: StakingKind;
  node?: string;
  source?: string;
  stakeRef?: string;
};
export type SupplyEventCtx = {
  feeNets: readonly string[];
  /** Every listed network's wallets as the holders reading names them; absent before it lands, so
   *  every fee line is then counted in Community. */
  metaWallets?: readonly MetagraphWallet[];
  /** The group an address counts in (a transfer's sender); an address it does not know is Community. */
  groupOf?: (address: string) => HolderGroup;
  /** Where an address sits (its group and tank), for the bus; absent before the holders reading lands. */
  placeOf?: PlaceOf;
};

/** A listed network's fee payer: its owner wallet's address, if the wallets name one. */
export function payerOf(net: string, wallets: readonly MetagraphWallet[] | undefined): string | undefined {
  return wallets?.find((w) => w.netId === net && w.role === "owner")?.address;
}

/** The listed networks whose payer is NOT known: their lines rise from Community. */
export function payerlessNets(feeNets: readonly string[], wallets: readonly MetagraphWallet[] | undefined): string[] {
  return feeNets.filter((n) => payerOf(n, wallets) == null);
}

export function supplyEvents(exact: SnapshotExact, ctx: SupplyEventCtx): SupplyEvent[] {
  const out: SupplyEvent[] = [];
  const push = (pipe: PipeId, amount: number, part: PartId | "input" | "output" | "bus", who?: Pick<SupplyEvent, "fromGroup" | "payer">) => {
    if (Number.isFinite(amount) && amount > 0) out.push({ pipe, amount, part, ...who });
  };
  if (exact.mint) {
    const by = exact.mint.byClass;
    push("mint.header", MINT_CLASSES.reduce((sum, c) => sum + (by[c] ?? 0), 0), "input");
    for (const c of MINT_CLASSES) push(`drop.${c}`, by[c] ?? 0, `drop.${c}`);
  }
  const fees = snapshotFees(exact, ctx.feeNets);
  for (const net of ctx.feeNets) {
    // A payer-less network's line is the scene's Community variant; the part (and the card) stay `fee.<net>`.
    const payer = payerOf(net, ctx.metaWallets);
    const line: PipeId = `fee.${net}`;
    push(payer ? line : communityLine(line), fees.listed.get(net) ?? 0, line, payer ? { fromGroup: "metagraphs", payer } : { fromGroup: "community" });
  }
  push(UNLISTED_FEE_LINE, fees.unlisted, UNLISTED_FEE_LINE, { fromGroup: "community" });
  const transfers = transferFees(exact);
  push("fee.transfers", transfers, "fee.transfers", transferSource(exact, ctx));
  if (ctx.placeOf) {
    for (const c of classifyTransfers(exact.blocks ?? [], ctx.placeOf).crossings) {
      if (c.amount > 0) out.push({ pipe: "bus", amount: c.amount, part: "bus", from: c.from, to: c.to });
    }
    if (exact.staking) out.push(...stakingEvents(exact.staking, ctx.placeOf));
  }
  push("burn.header", exact.totalFee / DATUM + transfers, "output");
  return out;
}

/** The bracket a staking wallet counts in: its placement's group, an address the placement does not
 *  know being an unnamed wallet (Community, the bus's own rule). */
const stakeGroup = (placeOf: PlaceOf, address: string): HolderGroup => placeOf(address)?.group ?? "community";

function stakingEvents(s: NonNullable<SnapshotExact["staking"]>, placeOf: PlaceOf): SupplyEvent[] {
  const out: SupplyEvent[] = [];
  const amountOk = (v: number) => Number.isFinite(v) && v > 0;
  for (const l of s.locks) {
    const g = stakeGroup(placeOf, l.source);
    if (amountOk(l.amount)) out.push({ pipe: `lock.${g}`, amount: l.amount, part: `valve.${g}`, kind: "lock", source: l.source });
  }
  for (const l of s.collateral.locks) {
    const g = stakeGroup(placeOf, l.source);
    if (amountOk(l.amount)) out.push({ pipe: `lock.${g}`, amount: l.amount, part: `valve.${g}`, kind: "collateral", source: l.source });
  }
  for (const d of s.delegations) {
    const g = stakeGroup(placeOf, d.source);
    out.push({ pipe: `lock.${g}`, amount: 0, part: `valve.${g}`, kind: "delegation", node: d.node, source: d.source });
  }
  for (const w of s.withdrawals) {
    const g = stakeGroup(placeOf, w.source);
    out.push({ pipe: `lock.${g}`, amount: 0, part: `stk.${g}`, kind: "withdrawal", source: w.source, stakeRef: w.stakeRef });
  }
  return out;
}

/** THE PAYOUTS AN EPOCH STEP RELEASES: every queue entry whose end epoch falls in (fromEpoch, toEpoch]
 *  (`payoutsBetween`, so an entry is detected once as the epoch moves on), principal and rewards
 *  together up its bracket's payout valve. The queue is the caller's reading: with none there is no
 *  payout to say (NO SIGNAL), and the caller passes none. */
export function payoutEvents(queue: readonly Unbonding[], fromEpoch: number, toEpoch: number, placeOf: PlaceOf): SupplyEvent[] {
  const out: SupplyEvent[] = [];
  for (const u of payoutsBetween(queue, fromEpoch, toEpoch)) {
    const g = stakeGroup(placeOf, u.source);
    const amount = u.principal + u.rewards;
    if (Number.isFinite(amount) && amount > 0) out.push({ pipe: `payout.${g}`, amount, part: `valve.${g}`, kind: "payout", source: u.source });
  }
  return out;
}

/** THE PAYOUT CURSOR'S STEP (event-time: a new global's exact read arrived for the plant). `cursor` is
 *  the epoch payouts were last detected up to (null before the first epoch is known); the step answers
 *  the next cursor and the payout events to release. The rules, each one a reason a payout is never
 *  said twice, late or guessed:
 *    · a read stating no epoch is no step: the cursor stays;
 *    · an epoch at or below the cursor (an out-of-order or repeated global) is no step;
 *    · the first epoch only seats the cursor — there is no "before" to compare it with;
 *    · with no queue reading (null — NO SIGNAL) or no placement the cursor ADVANCES and nothing is
 *      released, so a queue that lands later never replays the epochs it missed;
 *    · `release` false (reduced motion) advances the same way and releases nothing. */
export function payoutStep(
  cursor: number | null,
  epoch: number | null | undefined,
  queue: readonly Unbonding[] | null,
  placeOf: PlaceOf | undefined,
  release: boolean,
): { cursor: number | null; events: SupplyEvent[] } {
  if (epoch == null || !Number.isFinite(epoch)) return { cursor, events: [] };
  if (cursor != null && epoch <= cursor) return { cursor, events: [] };
  if (cursor == null || !queue || !placeOf || !release) return { cursor: epoch, events: [] };
  return { cursor: epoch, events: payoutEvents(queue, cursor, epoch, placeOf) };
}

/** THE WINDOW'S BURN BY FEE LINE, for the Output card and the explorer's Output rows: each line's $DAG over the window's
 *  landed reads, the same split `supplyEvents` releases (one home for listed vs unlisted). A tick is
 *  counted once. Lines that burned nothing are absent. */
export function feesByLine(
  ticks: readonly { ordinal: number }[],
  exact: Readonly<Record<number, SnapshotExact>>,
  ctx: SupplyEventCtx,
): Map<PipeId, number> {
  const out = new Map<PipeId, number>();
  const add = (pipe: PipeId, amount: number) => {
    if (amount > 0) out.set(pipe, (out.get(pipe) ?? 0) + amount);
  };
  const seen = new Set<number>();
  for (const t of ticks) {
    if (seen.has(t.ordinal)) continue;
    seen.add(t.ordinal);
    const e = exact[t.ordinal];
    if (!e) continue;
    const fees = snapshotFees(e, ctx.feeNets);
    for (const [net, v] of fees.listed) add(`fee.${net}`, v);
    add(UNLISTED_FEE_LINE, fees.unlisted);
    add("fee.transfers", transferFees(e));
  }
  return out;
}

/** One global's snapshot fees in $DAG: per listed network, and the rest summed as unlisted. A
 *  network's FORMER address is that network (`metagraphById` resolves a retired chain to its catalog
 *  row, as `ledgerStory.storyCount` counts it), so a retired chain's fees burn on its own line. */
function snapshotFees(e: SnapshotExact, feeNets: readonly string[]): { listed: Map<string, number>; unlisted: number } {
  const listedIds = new Set(feeNets);
  const listed = new Map<string, number>();
  let unlisted = 0;
  for (const [id, m] of Object.entries(e.perMeta ?? {})) {
    const fee = m.fee / DATUM;
    const net = listedIds.has(id) ? id : metagraphById(id)?.id;
    if (net != null && listedIds.has(net)) listed.set(net, (listed.get(net) ?? 0) + fee);
    else unlisted += fee;
  }
  return { listed, unlisted };
}

/** Where a global's transfer fees came from: the senders' one group when they all share it, else
 *  nothing is said (the line is one pipe for every sender). A fee-less transfer pays nothing and is
 *  not a sender here; with no `groupOf` the claim is Community's. */
export function transferSource(e: SnapshotExact, ctx: SupplyEventCtx): { fromGroup?: HolderGroup } {
  if (!ctx.groupOf) return {};
  const groups = new Set<HolderGroup>();
  for (const b of e.blocks ?? []) for (const t of b.transfers ?? []) if (t.fee > 0) groups.add(ctx.groupOf(t.from));
  return groups.size === 1 ? { fromGroup: [...groups][0] } : {};
}

/** The DAG's transfer fees a global accepted, in $DAG (a block's fee is already $DAG). */
function transferFees(e: SnapshotExact): number {
  let sum = 0;
  for (const b of e.blocks ?? []) sum += b.fee;
  return sum;
}
