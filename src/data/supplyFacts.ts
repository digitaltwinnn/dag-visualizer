// The protocol's supply constants: the mint, its split, the team wallets the protocol itself names
// and the locked set. Static facts, no I/O. The vocabulary unions below are the supply
// view's one home; `domain/` imports them as types.

/** The mint: 2% a year of the current supply. */
export const MINT_RATE = 0.02;

/** Epochs per year, so the per-epoch mint is `MINT_RATE * supply / EPOCHS_PER_YEAR`. */
export const EPOCHS_PER_YEAR = 485_502;

/** THE MINT RULE'S ONE HOME: the share of the ledger supply ONE epoch mints. Every reading of the mint
 *  starts here — the 30 days' issued (`supplyMonth.monthIssued`, compounded over the epochs) and the
 *  mint a year at a measured pace (`supplyWindow.mintRate`). Verified exact on a decoded epoch
 *  (166.40171 $DAG minted against 166.40166 by the rule, 2026-12-07). */
export const MINT_PER_EPOCH = MINT_RATE / EPOCHS_PER_YEAR;

/** Who the mint pays. */
export type MintClass = "protocol" | "stardust" | "validators" | "delegators";

/** The mint's classes in the deck's order: Treasury, Stardust, validators, delegators. */
export const MINT_CLASSES: readonly MintClass[] = ["protocol", "stardust", "validators", "delegators"];

/** Each mint class's name in the cards (the deck's Issued tab, the vitals' Minted cell): who it pays. */
export const MINT_CLASS_NAME: Readonly<Record<MintClass, string>> = {
  protocol: "Treasury",
  stardust: "Stardust",
  validators: "Validators",
  delegators: "Delegators",
};

/** The holder groups the supply view reads. */
export type HolderGroup = "team" | "exchanges" | "metagraphs" | "community";

/** The liquid tanks the plant draws. */
export type LiquidTank =
  | "treasury"
  | "stardust"
  | "foundation"
  | "exchanges"
  | "bridge"
  | "metagraphs"
  | "community";

/** EVERY LIQUID TANK, ONCE: the holder partition's keys, the tanks the holder groups read and the
 *  plant's per-tank timers all walk this one list. */
export const LIQUID_TANKS: readonly LiquidTank[] = ["treasury", "stardust", "foundation", "exchanges", "bridge", "metagraphs", "community"];

/** THE TANKS THAT STAKE — every liquid tank but Exchanges' and the Bridge's (user, 2026-12-11: "there is
 *  no staked tank required (they will not stake, like locked also won't stake)"; the Bridge the same
 *  evening: "not an active tokenomics participant"): each has its staked tank and its staking pipe.
 *  Exchanges and the Bridge hold liquid $DAG alone, outside the flow like Locked. */
export type StakingTank = Exclude<LiquidTank, "exchanges" | "bridge">;
export const STAKING_TANKS: readonly StakingTank[] = ["treasury", "stardust", "foundation", "metagraphs", "community"];

/** The team's four containers. THE BRIDGE IS THE TEAM'S (user, 2026-12-05: "The bridge is also owned by
 *  the team … add it to the right on their shelf" — his statement; the wallets themselves are DAGScan's
 *  "Bridge" labels, which name what they are and not who runs them). */
export type TeamTank = "treasury" | "stardust" | "foundation" | "bridge";
export const TEAM_TANKS: readonly TeamTank[] = ["treasury", "stardust", "foundation", "bridge"];

/** Share of each epoch's mint by class: protocol 0.30, Stardust 0.25, validators 0.135 (0.10 + 0.035 commission), delegators 0.315.
 *  Source: Constellation-Labs/tessellation v3.6.2,
 *  modules/node-shared/src/main/scala/io/constellationnetwork/node/shared/config/DelegatedRewardsConfigProvider.scala
 *  (`metanomicsV2DistributionProgram`, active from epoch 2,913,350 — `mainnetMetanomicsV2Epoch`): protocol 30%,
 *  Stardust 25%, validators 10%, delegators 35% gross, of which `fixedCommission` (10%) goes to the validators.
 *  The wallets it pays are named in `MainnetRewardsConfig.scala` (below). */
export const MINT_SPLIT: Readonly<Record<MintClass, number>> = {
  protocol: 0.3,
  stardust: 0.25,
  validators: 0.135,
  delegators: 0.315,
};

/** The protocol wallet, which receives the protocol share of each mint (tessellation v3.6.2). */
export const PROTOCOL_WALLET = "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX";
/** The Stardust Collective's primary wallet, which receives the Stardust share of each mint. */
export const STARDUST_WALLET = "DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh";

/**
 * Wallets the protocol names as team holdings. Source: Constellation-Labs/tessellation v3.6.2,
 * modules/node-shared/src/main/scala/io/constellationnetwork/node/shared/config/MainnetRewardsConfig.scala
 * (the protocol and treasury wallets, the Stardust wallets, the four reward pools).
 * The reward pools sit in the treasury tank: protocol-named, empty today.
 */
export const TEAM_WALLETS: readonly { address: string; tank: TeamTank; name: string }[] = [
  { address: PROTOCOL_WALLET, tank: "treasury", name: "Protocol wallet" },
  { address: "DAG3tC21XtXvoUD8hTMQzHm7T21MHahuFPVrPBtR", tank: "treasury", name: "Treasury wallet 1" },
  { address: "DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", tank: "treasury", name: "Treasury wallet 3" },
  { address: "DAG77VVVRvdZiYxZ2hCtkHz68h85ApT5b2xzdTkn", tank: "treasury", name: "Soft staking pool" },
  { address: "DAG3RXBWBJq1Bf38rawASakLHKYMbRhsDckaGvGu", tank: "treasury", name: "Data pool" },
  { address: "DAG8jE4CHy9T2izWFEv8K6rp5hNJq11SyLEVYnt8", tank: "treasury", name: "IntegrationNet pool" },
  { address: "DAG0qE5tkz6cMUD5M2dkqgfV4TQCzUUdAP5MFM9P", tank: "treasury", name: "Testnet pool" },
  { address: STARDUST_WALLET, tank: "stardust", name: "Stardust primary" },
  { address: "DAG8VT7bxjs1XXBAzJGYJDaeyNxuThikHeUTp9XY", tank: "stardust", name: "Stardust secondary" },
];

/**
 * The stranded Stardust address: its final balance was moved to the new primary at epoch 1353745,
 * and it is also in the locked list. Source: MainnetRewardsConfig.scala (stardustPrimary) and
 * application.conf (addresses.locked), tessellation v3.6.2.
 */
export const STRANDED_STARDUST = "DAGSTARDUSTCOLLECTIVEHZOIPHXZUBFGNXWJETZVSPAPAHMLXS";

/**
 * The seven addresses the protocol locks. Source: Constellation-Labs/tessellation v3.6.2,
 * modules/node-shared/src/main/resources/application.conf, `addresses.locked`.
 */
export const LOCKED_ADDRESSES: readonly string[] = [
  STRANDED_STARDUST,
  "DAG0qgcEbMk8vQL6VrnbhMreNeEFXk12v1BvERCb",
  "DAG2KQrN97LpA5gRerJAQ5mDuy6kjC2dDtMr58fe",
  "DAG0Ch2kLMWV6kxdDouLcsHzJdtTNbQurtdVQsL1",
  "DAG79sKbzxfUB1UmjePJAeyNWt7ghYdPiya8LPPa",
  "DAG3qccrwmjRcQLa7sRtRioHFE8GRyf2XxC1PJ3j",
  "DAG0y9cvwP9hgTMNoSbXYgjyroCNPirzkHagsuqk",
];
