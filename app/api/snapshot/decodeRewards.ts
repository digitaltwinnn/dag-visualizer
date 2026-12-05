import { addressOfPeerId } from "@/src/data/nodeAddress";
import type { MintClass } from "@/src/data/supplyFacts";
import { PROTOCOL_WALLET, STARDUST_WALLET } from "@/src/data/supplyFacts";
import type { MintRead } from "@/src/data/types";

// THE MINT A GLOBAL SNAPSHOT CARRIES. Only a TimeTrigger global (about one in six) has rewards; the
// epoch's whole mint is paid in that one snapshot. Shapes observed live, global 7467789 (2026-12-02),
// fixture `fixtures/timetrigger-global.json`:
//   value.rewards         [{ destination: "DAG…", amount: <int datum> }, …]  (37 entries there)
//   value.delegateRewards { "<node peer id, 128 hex>": { "<delegator DAG address>": <int datum>, … }, … }
//                         (136 nodes there) — the delegators' mint; one sum is all the view reads.
// Amounts are datum (1e8 per $DAG) on the wire and $DAG here. On the fixture the shares of the epoch
// total were protocol 30.00%, Stardust 25.00%, validators 13.50%, delegators 31.50%.
// Classes: protocol = the protocol wallet, stardust = the Stardust primary, delegators = the
// `delegateRewards` sum, validators = the `rewards` paid to the epoch's validators, each also listed by
// address in `validatorRewards` (the 10% plus the 3.5% commission both land on node wallets, drawn as
// one drop). Absent rewards stay absent (rule 10): no `mint`.
//
// NOT EVERY `rewards` ENTRY IS MINT (2026-12-05; read in Tessellation v3.6.2). When an unstake's
// waiting period ends, the rewards it accrued are paid to the delegator's wallet as a reward
// transaction in the same list (`GlobalDelegatedRewardsDistributor.applyDistribution`'s
// `withdrawalRewardTxs`, joined to the validators' and the reserved rewards in
// `GlobalSnapshotAcceptanceManager`). They were minted when they accrued (`delegateRewards`), and the
// protocol's own minted total leaves them out (`sumMintedAmount` takes the reserved, the validators'
// and the delegators' only), so counting them here counted them twice — seen live in global 7489284,
// 23,313.8 $DAG to one wallet in an epoch that minted 166. The list does not label them, but the
// snapshot does say who was paid out: the same expired withdrawals release their locked stake as
// `TokenUnlock` entries in `value.artifacts` (`generateTokenUnlocks`), each naming the wallet as its
// `source` — on 7489284 one unlock of 500,000 $DAG, source the wallet the 23,313.8 went to. So:
//   · a snapshot with no reserved reward and no `delegateRewards` is not a TimeTrigger: its pools are
//     zero by construction, every entry is a payout, and there is no mint;
//   · in a TimeTrigger a destination is a VALIDATOR when it is the wallet of a node that signed this
//     snapshot or of a node delegators stake with (the protocol pays the previous snapshot's signers
//     and their commission; on 7489284 all 36 were both);
//   · else it is a PAYOUT when the snapshot unlocks that wallet's stake — the protocol's own record;
//   · else a validator when its amount is the static reward, every validator's equal share and so the
//     one amount the list repeats (a signer of the previous snapshot only, with no delegators);
//   · anything left is a payout whose lock was already gone (the protocol unlocks nothing for it).
// Payouts are left out of the mint. A validator whose own unstake pays out in the same snapshot gets
// ONE combined entry (the protocol sums by destination); it stays a validator's, which nothing in
// the snapshot can split.

const DATUM = 1e8;
const PROTOCOL = PROTOCOL_WALLET;
const STARDUST = STARDUST_WALLET;

const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/** `signers`: the peer ids in the snapshot's own `proofs`. */
export function decodeRewards(value: unknown, signers: readonly string[] = []): { mint?: MintRead } {
  const v = (value ?? {}) as { rewards?: unknown; delegateRewards?: unknown; artifacts?: unknown };
  const rewards = Array.isArray(v.rewards) ? (v.rewards as { destination?: unknown; amount?: unknown }[]) : [];
  if (rewards.length === 0) return {};
  const dr = v.delegateRewards && typeof v.delegateRewards === "object" ? (v.delegateRewards as Record<string, unknown>) : {};
  const reserved = rewards.some((r) => r?.destination === PROTOCOL || r?.destination === STARDUST);
  if (!reserved && Object.keys(dr).length === 0) return {}; // no epoch mint here: unstake payouts only
  const nodeWallets = new Set<string>();
  for (const id of [...signers, ...Object.keys(dr)]) {
    const a = addressOfPeerId(id);
    if (a) nodeWallets.add(a);
  }
  // The wallets whose stake this snapshot unlocks.
  const unlocked = new Set<string>();
  for (const a of Array.isArray(v.artifacts) ? (v.artifacts as { TokenUnlock?: { source?: unknown } }[]) : []) {
    if (typeof a?.TokenUnlock?.source === "string") unlocked.add(a.TokenUnlock.source);
  }
  // The static reward: the one amount the non-reserved entries repeat.
  const seen = new Map<number, number>();
  for (const r of rewards) if (r?.destination !== PROTOCOL && r?.destination !== STARDUST) seen.set(num(r?.amount), (seen.get(num(r?.amount)) ?? 0) + 1);
  let staticReward = 0;
  let most = 1;
  for (const [amount, n] of seen) if (amount > 0 && n > most) [staticReward, most] = [amount, n];
  const byClass: Record<MintClass, number> = { protocol: 0, stardust: 0, validators: 0, delegators: 0 };
  let recipients = 0;
  const validatorRewards: { address: string; amount: number }[] = [];
  for (const r of rewards) {
    const a = num(r?.amount);
    if (r?.destination === PROTOCOL) byClass.protocol += a;
    else if (r?.destination === STARDUST) byClass.stardust += a;
    else if (typeof r?.destination === "string" && (nodeWallets.has(r.destination) || (!unlocked.has(r.destination) && staticReward > 0 && a === staticReward))) {
      byClass.validators += a;
      recipients++;
      if (typeof r?.destination === "string") validatorRewards.push({ address: r.destination, amount: a / DATUM });
    }
  }
  for (const node of Object.values(dr)) {
    if (node && typeof node === "object") for (const a of Object.values(node as Record<string, unknown>)) byClass.delegators += num(a);
  }
  const out: Record<MintClass, number> = {
    protocol: byClass.protocol / DATUM,
    stardust: byClass.stardust / DATUM,
    validators: byClass.validators / DATUM,
    delegators: byClass.delegators / DATUM,
  };
  return { mint: { byClass: out, recipients, delegators: out.delegators, validatorRewards } };
}
