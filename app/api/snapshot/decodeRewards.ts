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
//   · an entry the protocol CONFIGURED as a one-time reward (`ONE_TIME_REWARDS` below: its epoch, its
//     wallet and its exact amount) is new supply minted by configuration, neither the epoch's emission
//     nor a payout: it is listed in `oneTime` and left out of both (2026-12-14 — epoch 2518521's 37.8M,
//     12.19M of it to the bridge's cold wallet, had read as payouts);
//   · every other entry is an unstake's reward PAYOUT, listed in `payouts` and left out of the mint.
// One limit, stated rather than papered over: a validator whose own unstake pays out in the same
// snapshot gets ONE combined entry (the protocol sums by destination), which nothing in the snapshot
// can split, so it stays the validator's.

const DATUM = 1e8;
const PROTOCOL = PROTOCOL_WALLET;
const STARDUST = STARDUST_WALLET;
/** THE PROTOCOL'S ONE-TIME REWARDS ON MAINNET, as Tessellation configures them: `Rewards.scala` appends
 *  every entry whose epoch is the snapshot's to that epoch's `rewards` list. Two configs carry them —
 *  `MainnetRewardsConfig.oneTimeRewards` (1353745: the stranded Stardust balance re-minted to the new
 *  primary; 1928500: the metanomics mint to the protocol wallet and two treasury wallets) and
 *  `DelegatedRewardsConfigProvider.oneTimeRewards` (2518521 = `mintEpoch1`, 2,507,521 + 11,000, paid in
 *  global 5330032 on 2025-11-08; commit cca846a4 "chore: one time mint"). Amounts in datum, exact: an
 *  entry matches only on all three, so a real payout to one of these wallets in the same epoch is
 *  still a payout. A new one-time mint in the protocol needs a row here. */
export const ONE_TIME_REWARDS: readonly { epoch: number; address: string; datum: number }[] = [
  { epoch: 1353745, address: STARDUST_WALLET, datum: 4_343_029_488_479_231 },
  { epoch: 1928500, address: "DAG3tC21XtXvoUD8hTMQzHm7T21MHahuFPVrPBtR", datum: 15_000_000_000_000_000 },
  { epoch: 1928500, address: PROTOCOL_WALLET, datum: 15_000_000_000_000_000 },
  { epoch: 1928500, address: "DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", datum: 15_000_000_000_000_000 },
  { epoch: 2518521, address: "DAG6bg5PHo9etT9wbnbxyDbnRdv7ge12RujwfeKR", datum: 2_208_890_468_069_284 },
  { epoch: 2518521, address: "DAG4ARHfARnth2EW94GNVhWwwtZV6hqMkYYAEf46", datum: 352_568_463_988_921 },
  { epoch: 2518521, address: "DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", datum: 1_219_027_780_692_726 },
];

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

export type RewardsRead = {
  mint?: MintRead;
  payouts?: { address: string; amount: number }[];
  /** The protocol's configured one-time rewards this snapshot pays (`ONE_TIME_REWARDS`), in $DAG. */
  oneTime?: { address: string; amount: number }[];
};

/** `facilitators`: the peer ids in the PREVIOUS snapshot's `proofs`. Required when the snapshot
 *  carries a mint (`carriesMint`) — without them the classes are not known, and this throws rather
 *  than guess. */
export function decodeRewards(value: unknown, facilitators?: readonly string[]): RewardsRead {
  const v = (value ?? {}) as Shape;
  const rewards = rewardsOf(v);
  if (rewards.length === 0) return {};
  const epoch = num(v.epochProgress);
  const configured = ONE_TIME_REWARDS.filter((o) => o.epoch === epoch);
  const oneTime: { address: string; amount: number }[] = [];
  const isOneTime = (r: { destination?: unknown; amount?: unknown }): boolean => {
    const a = num(r?.amount);
    const i = configured.findIndex((o) => o.address === r?.destination && o.datum === a);
    if (i < 0) return false;
    configured.splice(i, 1); // each configured entry is paid once
    oneTime.push({ address: r.destination as string, amount: a / DATUM });
    return true;
  };
  const payouts: { address: string; amount: number }[] = [];
  const payout = (r: { destination?: unknown; amount?: unknown }) => {
    const a = num(r?.amount);
    if (typeof r?.destination === "string" && a > 0) payouts.push({ address: r.destination, amount: a / DATUM });
  };
  const listed = () => ({ ...(payouts.length ? { payouts } : {}), ...(oneTime.length ? { oneTime } : {}) });
  if (!carriesMint(v)) {
    for (const r of rewards) if (!isOneTime(r)) payout(r);
    return listed();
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
    if (isOneTime(r)) continue;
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
  return { mint: { byClass: out, recipients, delegators: out.delegators, validatorRewards }, ...listed() };
}
