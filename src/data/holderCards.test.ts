import { describe, expect, it } from "vitest";
import { partitionHolders, type MetagraphWallet, type WalletReading } from "./holderGroups";
import { bracketHoldings, bracketTanks, bridgeRows, exchangeRows, metagraphRows, stakeFacts, tankWallets, unreadOf } from "./holderCards";
import { tankReadings, type SupplyStocks } from "./supplyStocks";

const S: SupplyStocks = { ledger: 4.04e9, total: 3.956e9, circulated: 2.9247e9, delegated: 1.0e9, at: 0 };
const DOR = "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM", SWAP = "DAG7X5idd4aLfp4XC6WQdG1eDfR3LGPVEwtUUB2W";
const DOR_OWNER = "DAG0o6WSyvc7XfzujwJB1e25mfyzgXoLYDD6wqnk", SWAP_STAKING = "DAG6w5m3bBG1VQKRyJdULzTGWT3azidb5w7eoHrb";
const METAS: MetagraphWallet[] = [
  { netId: DOR, role: "owner", address: DOR_OWNER },
  { netId: SWAP, role: "staking", address: SWAP_STAKING },
];
const w = (address: string, label: string | null, liquid: number | null, stake: [number, number, number] | null = [0, 0, 0], meta: MetagraphWallet | null = null): WalletReading => ({
  address, label, meta, liquid, staked: stake?.[0] ?? null, accrued: stake?.[1] ?? null, unbonding: stake?.[2] ?? null,
});
const WALLETS = [
  w("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", "Treasury", 10e6),
  w("DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", "Treasury", 20e6),
  w("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", "Team Foundation", 9e6, [16e6, 2e6, 1e6]),
  w("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange", 500e6),
  w("DAG3WnpWbwnnKBLtu8FvBp3VUkmxJgdcs41dTHg5", "Kucoin Exchange", 12e6),
  w("DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar", "Gate Exchange", 83e6),
  w("DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", "Bridge Cold Wallet", 420e6),
  w("DAG7R9cHuBgWS7w2tybcJHrTHFxtMdNB6523JAMQ", "Bridge Hot Wallet", 10e6),
  w("DAG3pBTP4AKQQa6Vpbk59Np7MVa7ogToqujCKa1B", "Bridge Hot Wallet", null),
  w(DOR_OWNER, null, 0.2e6, [0, 0, 0], METAS[0]!),
  w(SWAP_STAKING, null, 5e6, [0, 0, 0], METAS[1]!),
];
const H = partitionHolders(S, WALLETS, true, { metagraphs: METAS });
const R = tankReadings(S, H);

describe("the holder cards' facts", () => {
  it("a bracket owns its tanks on both planes and can spend its liquid ones", () => {
    const team = bracketHoldings("team", R)!;
    expect(team.canSpend).toEqual({ amount: 39e6, floor: false });
    expect(team.owns).toEqual({ amount: 58e6, floor: false });
    expect(bracketHoldings("bridge", R)!.canSpend).toEqual({ amount: 430e6, floor: true }); // one hot wallet unread
    expect(bracketHoldings("team", tankReadings(null, H))).toBeNull();
    expect(bracketHoldings("exchanges", tankReadings(S, partitionHolders(S, WALLETS, false)))).toBeNull(); // folded: off the stage
  });
  it("a bracket's tanks are its vessel parts on both planes", () => {
    expect(bracketTanks("team")).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "stk.team"]);
    expect(bracketTanks("deck")).toEqual([]);
  });
  it("a tank lists its wallets, a team wallet by the protocol's name", () => {
    expect(tankWallets(H, "treasury")).toEqual([
      { address: "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", name: "Protocol wallet", balance: 10e6 },
      { address: "DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", name: "Treasury wallet 3", balance: 20e6 },
    ]);
    expect(tankWallets(H, "foundation").map((r) => r.name)).toEqual(["Team Foundation"]);
  });
  it("exchanges by exchange and the bridge by label, largest first, a wallet not read counted", () => {
    expect(exchangeRows(H)).toEqual([
      { name: "Kucoin", balance: 512e6, wallets: 2, unread: 0 },
      { name: "Gate", balance: 83e6, wallets: 1, unread: 0 },
    ]);
    expect(bridgeRows(H)).toEqual([
      { name: "Bridge Cold Wallet", balance: 420e6, wallets: 1, unread: 0 },
      { name: "Bridge Hot Wallet", balance: 10e6, wallets: 2, unread: 1 },
    ]);
  });
  it("each network's owner pays its fees and its staking wallet earns the fee rule's discount", () => {
    expect(metagraphRows(H)).toEqual([
      { netId: DOR, owner: { address: DOR_OWNER, balance: 0.2e6 }, staking: null },
      { netId: SWAP, owner: null, staking: { address: SWAP_STAKING, balance: 5e6, discount: expect.closeTo(0.5, 9) } },
    ]);
  });
  it("a group's stake is summed over its wallets, with how many were read", () => {
    expect(stakeFacts(H, "team")).toEqual({ principal: 16e6, accruing: 2e6, unbonding: 1e6, read: 3, unread: 0 });
    expect(stakeFacts(H, "exchanges")).toEqual({ principal: 0, accruing: 0, unbonding: 0, read: 3, unread: 0 });
    expect(stakeFacts(H, "community").read).toBe(0);
  });
  it("counts the wallets a tank or a bracket could not read", () => {
    expect(unreadOf(H, "liq.bridge")).toBe(1);
    expect(unreadOf(H, "bridge")).toBe(1);
    expect(unreadOf(H, "liq.community")).toBe(0);
    expect(unreadOf(H, "locked")).toBe(0);
    const nets = partitionHolders(S, WALLETS, true, { unreadNets: [SWAP] });
    expect(unreadOf(nets, "metagraphs")).toBe(1);
    expect(unreadOf(nets, "stk.metagraphs")).toBe(1);
  });
});
