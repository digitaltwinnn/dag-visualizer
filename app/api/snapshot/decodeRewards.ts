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
// 23,313.8 $DAG to one wallet in an epoch that minted 166.
//
// THE CLASSES ARE THE PROTOCOL'S OWN RULE, NEVER A GUESS (user, 2026-12-05: "always go for exact and
// correct figures, never infer"):
//   · the epoch's mint is paid on a TimeTrigger snapshot, which is the one that carries a reserved
//     reward or `delegateRewards` (`carriesMint`); on any other snapshot the pools are zero by
//     construction, so every entry is an unstake's reward payout and there is no mint;
//   · the VALIDATORS rewarded are the signers of the PREVIOUS snapshot
//     (`GlobalSnapshotConsensusFunctions`: `lastArtifact.proofs`, each paid at its own id's address;
//     the commission goes to the node parameters' `source`, which the protocol requires to be the
//     node's own key). So a destination is a validator exactly when it is the wallet of one of
//     `facilitators`, the previous snapshot's proof ids — a second read, made by `cachedExact`;
//   · every other entry is an unstake's reward PAYOUT, listed in `payouts` and left out of the mint.
// Two limits, stated rather than papered over: a validator whose own unstake pays out in the same
// snapshot gets ONE combined entry (the protocol sums by destination), which nothing in the snapshot
// can split, so it stays the validator's; and the protocol's two one-time mint epochs
// (`MainnetRewardsConfig.oneTimeRewards`, long past) paid configured wallets through this list too,
// so on those epochs no payout is stated.

const DATUM = 1e8;
const PROTOCOL = PROTOCOL_WALLET;
const STARDUST = STARDUST_WALLET;
/** The epochs of the protocol's one-time rewards (`MainnetRewardsConfig`). */
const ONE_TIME_EPOCHS: ReadonlySet<number> = new Set([1353745, 1928500]);

const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);

type Shape = { rewards?: unknown; delegateRewards?: unknown; epochProgress?: unknown };
const rewardsOf = (v: Shape): { destination?: unknown; amount?: unknown }[] => (Array.isArray(v.rewards) ? v.rewards : []);
const delegateOf = (v: Shape): Record<string, unknown> =>
  v.delegateRewards && typeof v.delegateRewards === "object" ? (v.delegateRewards as Record<string, unknown>) : {};

/** Does this snapshot pay an epoch's mint (a TimeTrigger)? Then `decodeRewards` needs the previous
 *  snapshot's signers. */
export function carriesMint(value: unknown): boolean {
  const v = (value ?? {}) as Shape;
  return rewardsOf(v).some((r) => r?.destination === PROTOCOL || r?.destination === STARDUST) || Object.keys(delegateOf(v)).length > 0;
}

export type RewardsRead = { mint?: MintRead; payouts?: { address: string; amount: number }[] };

/** `facilitators`: the peer ids in the PREVIOUS snapshot's `proofs`. Required when the snapshot
 *  carries a mint (`carriesMint`) — without them the classes are not known, and this throws rather
 *  than guess. */
export function decodeRewards(value: unknown, facilitators?: readonly string[]): RewardsRead {
  const v = (value ?? {}) as Shape;
  const rewards = rewardsOf(v);
  if (rewards.length === 0) return {};
  const statesPayouts = !ONE_TIME_EPOCHS.has(num(v.epochProgress));
  const payouts: { address: string; amount: number }[] = [];
  const payout = (r: { destination?: unknown; amount?: unknown }) => {
    const a = num(r?.amount);
    if (typeof r?.destination === "string" && a > 0) payouts.push({ address: r.destination, amount: a / DATUM });
  };
  if (!carriesMint(v)) {
    for (const r of rewards) payout(r);
    return statesPayouts && payouts.length ? { payouts } : {};
  }
  if (!facilitators?.length) throw new Error("decodeRewards: a snapshot with a mint needs the previous snapshot's signers");
  const validators = new Set<string>();
  for (const id of facilitators) {
    const a = addressOfPeerId(id);
    if (a) validators.add(a);
  }
  const dr = delegateOf(v);
  const byClass: Record<MintClass, number> = { protocol: 0, stardust: 0, validators: 0, delegators: 0 };
  let recipients = 0;
  const validatorRewards: { address: string; amount: number }[] = [];
  for (const r of rewards) {
    const a = num(r?.amount);
    if (r?.destination === PROTOCOL) byClass.protocol += a;
    else if (r?.destination === STARDUST) byClass.stardust += a;
    else if (typeof r?.destination === "string" && validators.has(r.destination)) {
      byClass.validators += a;
      recipients++;
      validatorRewards.push({ address: r.destination, amount: a / DATUM });
    } else payout(r);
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
  return { mint: { byClass: out, recipients, delegators: out.delegators, validatorRewards }, ...(statesPayouts && payouts.length ? { payouts } : {}) };
}
