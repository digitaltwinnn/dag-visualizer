import type { MintClass } from "@/src/data/supplyFacts";
import { TEAM_WALLETS } from "@/src/data/supplyFacts";
import type { MintRead } from "@/src/data/types";

// THE MINT A GLOBAL SNAPSHOT CARRIES. Only a TimeTrigger global (about one in six) has rewards; the
// epoch's whole mint is paid in that one snapshot. Shapes observed live, global 7467789 (2026-12-02),
// fixture `fixtures/timetrigger-global.json`:
//   value.rewards         [{ destination: "DAG…", amount: <int datum> }, …]  (37 entries there)
//   value.delegateRewards { "<node peer id, 128 hex>": { "<delegator DAG address>": <int datum>, … }, … }
//                         (136 nodes there) — the delegators' mint; one sum is all the view reads.
// Amounts are datum (1e8 per $DAG) on the wire and $DAG here. On the fixture the shares of the epoch
// total were protocol 30.00%, Stardust 25.00%, validators 13.50%, delegators 31.50%.
// Classes: protocol = the protocol wallet, stardust = the Stardust primary, validators = every other
// `rewards` destination, each also listed by address in `validatorRewards` (the 10% plus the 3.5% commission both land on node wallets, drawn as one
// drop), delegators = the `delegateRewards` sum. Absent rewards stay absent (rule 10): no `mint`.

const DATUM = 1e8;
const PROTOCOL = TEAM_WALLETS.find((w) => w.name === "Protocol wallet")!.address;
const STARDUST = TEAM_WALLETS.find((w) => w.name === "Stardust primary")!.address;

const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);

export function decodeRewards(value: unknown): { mint?: MintRead } {
  const v = (value ?? {}) as { rewards?: unknown; delegateRewards?: unknown };
  const rewards = Array.isArray(v.rewards) ? (v.rewards as { destination?: unknown; amount?: unknown }[]) : [];
  if (rewards.length === 0) return {};
  const byClass: Record<MintClass, number> = { protocol: 0, stardust: 0, validators: 0, delegators: 0 };
  let recipients = 0;
  const validatorRewards: { address: string; amount: number }[] = [];
  for (const r of rewards) {
    const a = num(r?.amount);
    if (r?.destination === PROTOCOL) byClass.protocol += a;
    else if (r?.destination === STARDUST) byClass.stardust += a;
    else {
      byClass.validators += a;
      recipients++;
      if (typeof r?.destination === "string") validatorRewards.push({ address: r.destination, amount: a / DATUM });
    }
  }
  const dr = v.delegateRewards && typeof v.delegateRewards === "object" ? (v.delegateRewards as Record<string, unknown>) : {};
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
