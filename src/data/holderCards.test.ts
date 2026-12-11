import { describe, expect, it } from "vitest";
import { partitionHolders, type MetagraphWallet, type WalletReading } from "./holderGroups";
import { STRANDED_NAME, bySize, communityStake, mintShareOf, groupStaked, bracketHoldings, bracketTanks, exchangeRows, feePayerFacts, holderSources, lockedWallets, metagraphRows, sentPlacement, stakeFacts, tankPlacement, tankStakeFacts, tankWallets, unbondingByGroup, unbondingFractions, unreadOf, unreadWords } from "./holderCards";
import { LOCKED_ADDRESSES, STRANDED_STARDUST } from "./supplyFacts";
import { tankReadings, type SupplyStocks } from "./supplyStocks";

const S: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, excess: 0.084e9, ledgerAt: 0, total: 3.956e9, circulated: 2.9247e9, at: 0 };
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
    // The Bridge is Team's fourth container: its 430M counts in, and its one unread hot wallet makes Team a floor.
    expect(team.canSpend).toEqual({ amount: 469e6, floor: true, ceiling: false });
    expect(team.owns).toEqual({ amount: 488e6, floor: true, ceiling: false });
    expect(team.share).toBeCloseTo(488e6 / S.ledger, 12);
    expect(bracketHoldings("team", tankReadings(null, H))).toBeNull();
    expect(bracketHoldings("exchanges", tankReadings(S, partitionHolders(S, WALLETS, false)))).toBeNull(); // folded: off the stage
    // Locked (a holder since 2026-12-11): its one tank's reading is what it owns, none of it spendable.
    expect(bracketHoldings("locked", R)).toBeNull(); // the fixture reads no locked wallet
    const lockedR = tankReadings(S, partitionHolders(S, [...WALLETS, ...LOCKED_ADDRESSES.map((a) => w(a, null, a === STRANDED_STARDUST ? 40e6 : 5e6, null))], true, { metagraphs: METAS }));
    const lk = bracketHoldings("locked", lockedR)!;
    expect(lk.owns.amount).toBe(70e6);
    expect(lk.canSpend).toEqual({ amount: 0, floor: false, ceiling: false });
    expect(lk.share).toBe(lockedR.get("locked")!.share);
    // Its wallets, largest first: the stranded Stardust address named, the frozen six bare.
    const lw = lockedWallets(partitionHolders(S, [...WALLETS, ...LOCKED_ADDRESSES.map((a) => w(a, null, a === STRANDED_STARDUST ? 40e6 : 5e6, null))], true));
    expect(lw).toHaveLength(LOCKED_ADDRESSES.length);
    expect(lw[0]).toEqual({ address: STRANDED_STARDUST, name: STRANDED_NAME, balance: 40e6 });
    expect(lw.slice(1).every((x) => x.name === null && x.balance === 5e6)).toBe(true);
    expect(lockedWallets(H)).toEqual([]);
    expect(bracketHoldings("deck", R)).toBeNull();
  });
  it("a staked tank not read leaves Can spend whole and Owns and the share a floor of what was read", () => {
    const cold = WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null }));
    const r = tankReadings(S, partitionHolders(S, cold, true, { metagraphs: METAS }));
    const team = bracketHoldings("team", r)!;
    expect(team.canSpend).toEqual({ amount: 469e6, floor: true, ceiling: false }); // a floor by the bridge's unread hot wallet
    expect(team.owns).toEqual({ amount: 469e6, floor: true, ceiling: false });
    expect(team.share).toBeCloseTo(469e6 / S.ledger, 12);
    // Community's remainder still holds every named stake: a ceiling.
    expect(bracketHoldings("community", r)!.owns.ceiling).toBe(true);
  });
  it("a bracket whose liquid tank is not read has no holdings", () => {
    const r = tankReadings(S, partitionHolders(S, WALLETS.map((x) => (x.label === "Gate Exchange" || x.label === "Kucoin Exchange" ? { ...x, liquid: null } : x)), true));
    expect(r.get("liq.exchanges")).toBeNull();
    expect(bracketHoldings("exchanges", r)).toBeNull();
  });
  it("a group's staked reading sums its staked tanks; Team's is its three containers'", () => {
    expect(groupStaked("team", R)).toEqual({ amount: 19e6, share: 19e6 / S.ledger });
    expect(groupStaked("exchanges", R)).toBeUndefined(); // no staked tank (user, 2026-12-11)
    expect(groupStaked("metagraphs", R)).toEqual({ amount: 0, share: 0 });
    expect(groupStaked("team", new Map())).toBeUndefined(); // off the stage
    const cold = partitionHolders(S, WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null })), true, { metagraphs: METAS });
    expect(groupStaked("team", tankReadings(S, cold))).toBeNull(); // not read yet
  });
  it("a bracket's tanks are its vessel parts on both planes", () => {
    expect(bracketTanks("team")).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge", "stk.treasury", "stk.stardust", "stk.foundation"]);
    expect(bracketTanks("deck")).toEqual([]);
  });
  it("a tank lists its wallets largest first, a team wallet by the protocol's name", () => {
    expect(tankWallets(H, "treasury")).toEqual([
      { address: "DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", name: "Treasury wallet 3", balance: 20e6 },
      { address: "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", name: "Protocol wallet", balance: 10e6 },
    ]);
    // An unread wallet stands last, whatever its place in the partition.
    expect(bySize([{ balance: null, n: 1 }, { balance: 2, n: 2 }, { balance: 5, n: 3 }, { balance: 2, n: 4 }]).map((r) => r.n)).toEqual([3, 2, 4, 1]);
    expect(tankWallets(H, "foundation").map((r) => r.name)).toEqual(["Team Foundation"]);
  });
  it("exchanges by exchange, largest first; the bridge's wallets stand in Team's Bridge container", () => {
    expect(exchangeRows(H)).toEqual([
      { name: "Kucoin", balance: 512e6, wallets: 2, unread: 0 },
      { name: "Gate", balance: 83e6, wallets: 1, unread: 0 },
    ]);
    expect(tankWallets(H, "bridge").map((r) => r.name)).toEqual(["Bridge Cold Wallet", "Bridge Hot Wallet", "Bridge Hot Wallet"]);
  });
  it("the Metagraphs rows are the wallets the tank sums, largest first, each once with every role it holds", () => {
    const BOTH = "DAG5DATZApWhWE1QaCfuf5JDABwubh8xzLNRbGmC";
    const TEAM = "DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX"; // the protocol wallet, also named as a network's staking wallet
    const metas: MetagraphWallet[] = [
      ...METAS,
      { netId: SWAP, role: "owner", address: BOTH },
      { netId: SWAP, role: "staking", address: BOTH },
      { netId: DOR, role: "staking", address: TEAM },
    ];
    const wallets = [
      ...WALLETS.filter((x) => x.address !== TEAM),
      w(TEAM, "Treasury", 10e6, [0, 0, 0], metas[4]!),
      w(BOTH, null, 1e6, [0, 0, 0], metas[2]!),
    ];
    const h = partitionHolders(S, wallets, true, { metagraphs: metas });
    const rows = metagraphRows(h);
    expect(rows).toEqual([
      { netId: SWAP, address: SWAP_STAKING, roles: ["staking"], balance: 5e6, discount: expect.closeTo(0.5, 9) },
      { netId: SWAP, address: BOTH, roles: ["owner", "staking"], balance: 1e6, discount: expect.closeTo(1 - 1 / 1.2, 9) },
      { netId: DOR, address: DOR_OWNER, roles: ["owner"], balance: 0.2e6, discount: null },
    ]);
    expect(rows.reduce((a, r) => a + (r.balance ?? 0), 0)).toBeCloseTo(h.liquid.metagraphs, 6); // the rows are the tank
  });
  it("a group's stake is summed over its wallets, with how many were read", () => {
    expect(stakeFacts(H, "team")).toEqual({ principal: 16e6, accruing: 2e6, unbonding: 1e6, read: 6, unread: 0 });
    expect(stakeFacts(H, "exchanges")).toEqual({ principal: 0, accruing: 0, unbonding: 0, read: 3, unread: 0 });
    expect(stakeFacts(H, "community").read).toBe(0);
  });
  it("a container's stake is its own wallets', and the containers of a group sum to the group's", () => {
    const tanks = (["treasury", "stardust", "foundation", "bridge"] as const).map((t) => tankStakeFacts(H, t));
    const team = stakeFacts(H, "team");
    for (const k of ["principal", "accruing", "unbonding", "read", "unread"] as const) expect(tanks.reduce((a, t) => a + t[k], 0)).toBeCloseTo(team[k], 6);
    expect(tankStakeFacts(H, "treasury").read).toBeGreaterThan(0);
  });
  it("counts what a tank or a bracket could not read, each in its own noun", () => {
    expect(unreadOf(H, "liq.bridge")).toEqual({ wallets: 1, networks: 0 });
    expect(unreadOf(H, "team")).toEqual({ wallets: 1, networks: 0 });
    expect(unreadOf(H, "liq.community")).toEqual({ wallets: 0, networks: 0 });
    expect(unreadOf(H, "locked")).toEqual({ wallets: 0, networks: 0 });
    const nets = partitionHolders(S, WALLETS, true, { unreadNets: [SWAP] });
    expect(unreadOf(nets, "metagraphs")).toEqual({ wallets: 0, networks: 1 });
    expect(unreadOf(nets, "stk.metagraphs")).toEqual({ wallets: 0, networks: 1 });
    expect(unreadWords({ wallets: 3, networks: 1 })).toBe("3 wallets and 1 network's record");
    expect(unreadWords({ wallets: 1, networks: 2 })).toBe("1 wallet and 2 networks' records");
    expect(unreadWords({ wallets: 0, networks: 0 })).toBeNull();
  });
});

describe("sentPlacement", () => {
  const at = sentPlacement(H, (id) => (id === DOR ? "Dor" : "Swap"));
  it("names a team wallet by the protocol's name, an exchange or the bridge by DAGScan's label, a metagraph's wallet by network and role", () => {
    expect(at("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX")).toEqual({ group: "team", label: "Protocol wallet" });
    expect(at("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U")).toEqual({ group: "team", label: "Team Foundation" });
    expect(at("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2")).toEqual({ group: "exchanges", label: "Kucoin Exchange" });
    expect(at("DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge")).toEqual({ group: "team", label: "Bridge Cold Wallet" });
    expect(at(DOR_OWNER)).toEqual({ group: "metagraphs", label: "Dor owner" });
  });
  it("leaves an address the partition does not hold unplaced", () => {
    expect(at("DAGnobodyatall")).toBeNull();
  });
});

describe("feePayerFacts", () => {
  const OWN = "DAGownerownerownerownerownerownerownerow", STK = "DAGstakingstakingstakingstakingstakingstaki";
  const metas: MetagraphWallet[] = [
    { netId: "dor", role: "owner", address: OWN },
    { netId: "dor", role: "staking", address: STK },
    { netId: "ded", role: "staking", address: "DAGonlystakingonlystakingonlystaking000" },
  ];
  const h = partitionHolders(S, [w(OWN, null, 1e6, [0, 0, 0], metas[0]!), w(STK, null, 5e6, [0, 0, 0], metas[1]!)], true, { metagraphs: metas });
  it("names the owner as the payer and the staking wallet's balance as the discount", () => {
    expect(feePayerFacts(h, "dor")).toEqual({ owner: OWN, staking: { address: STK, balance: 5e6, discount: expect.closeTo(0.5, 9) } });
  });
  it("states no discount for a staking wallet that was not read, and no owner when none is published", () => {
    expect(feePayerFacts(h, "ded")).toEqual({ owner: null, staking: { address: "DAGonlystakingonlystakingonlystaking000", balance: null, discount: null } });
    expect(feePayerFacts(h, "pacaswap")).toEqual({ owner: null, staking: null });
  });
});

describe("tankPlacement", () => {
  const at = tankPlacement(H)!;
  it("places a wallet in its group and liquid tank, by the same rule as the sent lists", () => {
    expect(at("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX")).toEqual({ group: "team", tank: "treasury" });
    expect(at("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U")).toEqual({ group: "team", tank: "foundation" });
    expect(at("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2")).toEqual({ group: "exchanges", tank: "exchanges" });
    expect(at(DOR_OWNER)).toEqual({ group: "metagraphs", tank: "metagraphs" });
  });
  it("leaves an address the partition does not hold unplaced", () => {
    expect(at("DAGnobodyatall")).toBeNull();
  });
  it("is not classifiable without DAGScan's labels", () => {
    expect(tankPlacement({ ...H, labelsOk: false })).toBeNull();
  });
});

describe("each staked tank's unbonding", () => {
  const QUEUE = [
    { source: "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", principal: 1e6, rewards: 0.1e6, endEpoch: 10 },
    { source: "DAGsomeone", principal: 23.8e6, rewards: 2.7e6, endEpoch: 11 },
  ];
  // Unbonding is principal PLUS rewards on both sides (L0's per-wallet figure, the queue's entries).
  it("a named group's is its wallets' own stake read; Community's is its OWN queue entries' principal + rewards", () => {
    const u = unbondingByGroup(H, QUEUE);
    expect(u.team).toEqual({ amount: 1e6 });
    expect(u.exchanges).toEqual({ amount: 0 });
    // The entries whose source the partition places in Community (`queueOfGroup`), never a remainder.
    expect(u.community).toEqual({ amount: 23.8e6 + 2.7e6 });
  });
  it("a named wallet's queue entry is not Community's — whatever its stake read says, or whether it was read at all", () => {
    // Team Foundation's stake read is hours older than the queue: its entry stays its own, Community's figure is unmoved.
    const stale = partitionHolders(S, WALLETS.map((x) => (x.label === "Team Foundation" ? { ...x, unbonding: 0 } : x)), true, { metagraphs: METAS });
    expect(unbondingByGroup(stale, QUEUE).team).toEqual({ amount: 0 });
    expect(unbondingByGroup(stale, QUEUE).community).toEqual({ amount: 26.5e6 });
    // Its stake not read at all: the named group has no figure, and its entry is still not Community's (no ceiling).
    const cold = partitionHolders(S, WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null })), true, { metagraphs: METAS });
    expect(unbondingByGroup(cold, QUEUE).team).toEqual({ amount: null });
    expect(unbondingByGroup(cold, QUEUE).community).toEqual({ amount: 26.5e6 });
    // A named group with some of its wallets unread is a floor.
    const half = partitionHolders(S, WALLETS.map((x) => (x.label === "Gate Exchange" ? { ...x, staked: null } : x)), true, { metagraphs: METAS });
    expect(unbondingByGroup(half, QUEUE).exchanges).toEqual({ amount: 0, floor: true });
  });
  it("with the labels down an exchange wallet's entry IS Community's: the partition's own fold", () => {
    const q = [...QUEUE, { source: "DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", principal: 4e6, rewards: 0.5e6, endEpoch: 12 }];
    expect(unbondingByGroup(H, q).community).toEqual({ amount: 26.5e6 });
    const noLabels = partitionHolders(S, WALLETS, false, { metagraphs: METAS });
    // Team Foundation is placed by its LABEL too (not the protocol's team list), so its entry folds with the exchange's.
    expect(unbondingByGroup(noLabels, q).community).toEqual({ amount: 26.5e6 + 4.5e6 + 1.1e6 });
    expect(unbondingByGroup(noLabels, q).team).toEqual({ amount: 0 }); // the protocol-listed Treasury wallets, nothing unbonding
  });
  it("no queue reading: Community's is null (NO SIGNAL); a queue that names no Community source is a measured 0", () => {
    expect(unbondingByGroup(H, null).community).toEqual({ amount: null });
  });
  it("who receives the mint: Treasury the protocol share, Stardust its own, Community the validators' and delegators', every other holder none", () => {
    expect(mintShareOf("treasury")).toEqual({ share: 0.3, parts: [] });
    expect(mintShareOf("stardust")).toEqual({ share: 0.25, parts: [] });
    // Community's share is stated by class (user, 2026-12-10), and the classes add up to it.
    const c = mintShareOf("community")!;
    expect(c.share).toBeCloseTo(0.45, 9);
    expect(c.parts).toEqual([{ as: "validators", share: 0.135 }, { as: "delegators", share: 0.315 }]);
    expect(c.parts.reduce((a, p) => a + p.share, 0)).toBeCloseTo(c.share, 9);
    for (const h of ["foundation", "bridge", "exchanges", "metagraphs", "team"] as const) expect(mintShareOf(h)).toBeNull();
  });
  it("Community's stake in the standard's lines: principal and accruing = the delegated total less the named groups' (principal and accrued), unstaking its own queue", () => {
    const named = (["team", "exchanges", "metagraphs"] as const).reduce((a, g) => a + stakeFacts(H, g).principal + stakeFacts(H, g).accruing, 0);
    expect(named).toBeGreaterThan(stakeFacts(H, "team").principal); // the accrued rewards count too
    const s = communityStake(H, 100e6, QUEUE);
    expect(s.active).toBeCloseTo(100e6 - named, 6);
    expect(s.unstaking).toBeCloseTo(26.5e6, 6); // Community's own entries, principal and rewards
    // No queue: unstaking is unknown, never 0.
    expect(communityStake(H, 100e6, null)).toEqual({ active: 100e6 - named, unstaking: null });
    // Readings a moment apart never go negative.
    expect(communityStake(H, 1e6, QUEUE).active).toBe(0);
    expect(unbondingByGroup(H, [QUEUE[0]!]).community).toEqual({ amount: 0 });
  });
  it("the compartment is the unbonding's share of its tank; nothing to draw in an empty tank", () => {
    const f = unbondingFractions(H, QUEUE);
    expect(f.foundation).toBeCloseTo(1e6 / 19e6, 12);
    expect(f.treasury).toBeNull(); // nothing staked there: no tank to draw it in
    expect(f.exchanges).toBeNull(); // a plate: zero staked
    expect(f.community).toBeCloseTo(26.5e6 / H.staked.community, 12);
    expect(unbondingFractions(H, null).community).toBeNull();
  });
});

describe("holderSources — what places a holder's wallets (user, 2026-12-11: a source on every Holders card)", () => {
  it("names the protocol's lists, DAGScan's labels or the metagraphs' records, by holder", () => {
    expect(holderSources("liq.treasury", true)).toEqual(["tessellation", "dagscan"]);
    expect(holderSources("liq.stardust", true)).toEqual(["tessellation"]);
    expect(holderSources("locked", true)).toEqual(["tessellation"]);
    expect(holderSources("metagraphs", true)).toEqual(["records"]);
    for (const id of ["liq.foundation", "liq.bridge", "exchanges", "community"] as const) expect(holderSources(id, true)).toEqual(["dagscan"]);
  });
  it("names no DAGScan while its labels are untrusted", () => {
    expect(holderSources("liq.treasury", false)).toEqual(["tessellation"]);
    expect(holderSources("community", false)).toEqual([]);
  });
});
