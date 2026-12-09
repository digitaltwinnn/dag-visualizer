import { describe, expect, it } from "vitest";
import { LOCKED_ADDRESSES, STRANDED_STARDUST } from "./supplyFacts";
import { lockedHoldings, stockPlanes, type SupplyStocks } from "./supplyStocks";
import {
  LABEL_GROUPS, addressGroupOf, communityAddresses, queueOfGroup, exchangeName, feeDiscount, groupOf, isHolderPartition, partitionHolders, repartition,
  type MetagraphWallet, type WalletReading,
} from "./holderGroups";

// The excess over the total holds the locked set's balances (84.03M in WALLETS below) and the pending
// withdrawals' rewards (`supplyStocks.ts`): 2M of them here.
const STOCKS: SupplyStocks = { ledger: 4.04e9, delegated: 1.0e9, excess: 0.08603e9, ledgerAt: 0, total: 3.956e9, circulated: 2.9247e9, at: 0 };

const DOR = "DAG0CyySf35ftDQDQBnd1bdQ9aPyUdacMghpnCuM";
const DOR_OWNER = "DAG0o6WSyvc7XfzujwJB1e25mfyzgXoLYDD6wqnk";
const SWAP = "DAG7X5idd4aLfp4XC6WQdG1eDfR3LGPVEwtUUB2W";
const SWAP_STAKING = "DAG6w5m3bBG1VQKRyJdULzTGWT3azidb5w7eoHrb";
const ADDR = "DAG4nBMH7KwFAnpfB6VaFRaKEwACNSidzeMuPtgV";
const META = new Map<string, MetagraphWallet>([
  [DOR_OWNER, { netId: DOR, role: "owner", address: DOR_OWNER }],
  [SWAP_STAKING, { netId: SWAP, role: "staking", address: SWAP_STAKING }],
]);

const w = (address: string, label: string | null, liquid: number | null, stake: [number, number, number] | null = [0, 0, 0], meta: MetagraphWallet | null = null): WalletReading => ({
  address, label, meta, liquid,
  staked: stake ? stake[0] : null, accrued: stake ? stake[1] : null, unbonding: stake ? stake[2] : null,
});

// The 2026-12-01 picture, rounded: DAGScan's labels, the protocol's team list, two metagraph wallets
// and the locked set.
const FROZEN_SIX = LOCKED_ADDRESSES.filter((a) => a !== STRANDED_STARDUST);
const WALLETS: WalletReading[] = [
  w("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", "Treasury", 10.9e6),
  w("DAG1nw5WkZdQf96Df3PkrjLxeHj2EV3oLkWPZQcD", "Treasury", 21.9e6),
  w("DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh", "Stardust Collective", 7.23e6),
  w("DAG8VT7bxjs1XXBAzJGYJDaeyNxuThikHeUTp9XY", "Stardust Collective", 2.31e6),
  w("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", "Team Foundation", 9.0e6, [16.0e6, 2.87e6, 0]),
  w("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange", 500.1e6),
  w("DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar", "Gate Exchange", 83.3e6),
  w("DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", "Bridge Cold Wallet", 423.7e6),
  w("DAG7R9cHuBgWS7w2tybcJHrTHFxtMdNB6523JAMQ", "Bridge Hot Wallet", 10.0e6),
  w(DOR_OWNER, null, 0.2e6, [0, 0, 0], META.get(DOR_OWNER)!),
  w(SWAP_STAKING, null, 5.0e6, [1.0e6, 0.1e6, 0.05e6], META.get(SWAP_STAKING)!),
  w(ADDR, "Lattice Treasury", 1.43e6, null),
  w(STRANDED_STARDUST, "Stardust Collective", 43_430_294.88, null),
  ...FROZEN_SIX.map((a) => w(a, null, 40.6e6 / 6, null)),
];
/** The staked plane cut with the locked set's balances the WALLETS pass reads. */
const PLANE = () => stockPlanes(STOCKS, lockedHoldings(partitionHolders(STOCKS, WALLETS, true).locked)).staked;

const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

describe("groupOf — one wallet, one group", () => {
  it("no locked-set wallet is in a group", () => {
    expect(groupOf(STRANDED_STARDUST, "Stardust Collective")).toBeNull();
    for (const a of LOCKED_ADDRESSES) expect(groupOf(a, "Kucoin Exchange", META)).toBeNull();
  });
  it("a wallet both sources name counts once, as the protocol's list says (Review Focus 4)", () => {
    expect(groupOf("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX", "Treasury")).toEqual({ group: "team", tank: "treasury" });
    expect(groupOf("DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh", "Stardust Collective")).toEqual({ group: "team", tank: "stardust" });
    expect(groupOf("DAG8vD8BUhCpTnYXEadQVGhHjgxEZZiafbzwmKKh", "Kucoin Exchange")).toEqual({ group: "team", tank: "stardust" });
  });
  it("a metagraph's owner and staking wallets are the Metagraphs tank, first-party", () => {
    expect(groupOf(DOR_OWNER, null, META)).toEqual({ group: "metagraphs", tank: "metagraphs" });
    expect(groupOf(SWAP_STAKING, "Kucoin Exchange", META)).toEqual({ group: "metagraphs", tank: "metagraphs" });
  });
  it("DAGScan's labels place exchanges, the bridge and Team Foundation through the one table", () => {
    expect(groupOf("DAG8xxL12vUzgeiCXkH8uC76spbRuVofaAkovyL2", "Kucoin Exchange")).toEqual({ group: "exchanges", tank: "exchanges" });
    expect(groupOf("DAG471pakWWz3ZAFvX5uhA7uyufSkv7E41Lh77Ge", "Bridge Cold Wallet")).toEqual({ group: "team", tank: "bridge" });
    expect(groupOf("DAG7R9cHuBgWS7w2tybcJHrTHFxtMdNB6523JAMQ", "Bridge Hot Wallet")).toEqual({ group: "team", tank: "bridge" });
    expect(groupOf("DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U", "Team Foundation")).toEqual({ group: "team", tank: "foundation" });
    // The reward pools' payout wallets join the Treasury container (user, 2026-12-09, both).
    expect(groupOf("DAG8BSw4tGn269vbF9wor4FGd4yt9XGdJuiMb6uS", "Data Pool Distribution")).toEqual({ group: "team", tank: "treasury" });
    expect(groupOf("DAG6stSuh8C46VVHvFybyCjdC4UPu42xXq2Si9Z3", "Softnode Reward Distribution")).toEqual({ group: "team", tank: "treasury" });
    expect(groupOf(ADDR, "Token Distribution")).toEqual({ group: "community", tank: "community" });
    expect(LABEL_GROUPS.map((g) => g.group)).toEqual(["exchanges", "bridge", "foundation", "treasury"]);
  });
  it("an unknown label falls to Community, and so does no label", () => {
    expect(groupOf(ADDR, "Some Project")?.group).toBe("community");
    expect(groupOf(ADDR, "Lattice Treasury")).toEqual({ group: "community", tank: "community" });
    expect(groupOf(ADDR, null)).toEqual({ group: "community", tank: "community" });
  });
});

describe("partitionHolders — every $DAG counted once", () => {
  it("sum of the liquid tanks is circulated supply (Community is the remainder)", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    expect(sum(p.liquid)).toBeCloseTo(STOCKS.circulated, 0);
    expect(p.liquid.exchanges).toBeCloseTo(583.4e6, 0);
    expect(p.liquid.bridge).toBeCloseTo(433.7e6, 0);
    expect(p.liquid.treasury).toBeCloseTo(32.8e6, 0);
    expect(p.liquid.stardust).toBeCloseTo(9.54e6, 0);
    expect(p.liquid.foundation).toBeCloseTo(9.0e6, 0);
    expect(p.liquid.metagraphs).toBeCloseTo(5.2e6, 0);
    expect(p.mismatch).toBeNull();
  });
  it("sum of the staked tanks is the staked plane (Community staked is the remainder)", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    expect(sum(p.staked)).toBeCloseTo(PLANE(), 0);
    expect(p.staked.foundation).toBeCloseTo(18.87e6, 0);
    expect(p.staked.treasury).toBe(0);
    expect(p.staked.stardust).toBe(0);
    expect(p.staked.metagraphs).toBeCloseTo(1.15e6, 0);
    expect(p.staked.exchanges).toBe(0);
    expect(p.staked.bridge).toBe(0);
  });
  it("the stranded address is noKey, the other six are frozen, and neither is in a group", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    expect(p.locked.noKey).toBeCloseTo(43_430_294.88, 2);
    expect(p.locked.frozen).toBeCloseTo(40.6e6, 0);
    expect(p.liquid.stardust).toBeCloseTo(9.54e6, 0); // the stranded 43.4M is not the team's
  });
  it("a locked wallet that was not read leaves its kind unknown, never 0", () => {
    const noStranded = WALLETS.map((x) => (x.address === STRANDED_STARDUST ? { ...x, liquid: null } : x));
    expect(partitionHolders(STOCKS, noStranded, true).locked).toEqual({ noKey: null, frozen: expect.closeTo(40.6e6, 0) });
    const oneFrozen = WALLETS.map((x) => (x.address === FROZEN_SIX[2] ? { ...x, liquid: null } : x));
    expect(partitionHolders(STOCKS, oneFrozen, true).locked.frozen).toBeNull();
    expect(partitionHolders(STOCKS, WALLETS.filter((x) => x.address !== FROZEN_SIX[0]), true).locked.frozen).toBeNull();
  });
  it("a metagraph's wallets stand when labels fail", () => {
    expect(partitionHolders(STOCKS, WALLETS, false).liquid.metagraphs).toBeGreaterThan(0);
  });
  it("when labels fail, exchanges, the bridge and Team Foundation fold into Community; the protocol's team still stands", () => {
    const p = partitionHolders(STOCKS, WALLETS, false);
    expect(p.labelsOk).toBe(false);
    expect(p.liquid.exchanges).toBe(0);
    expect(p.liquid.bridge).toBe(0);
    expect(p.liquid.foundation).toBe(0);
    expect(p.staked.foundation).toBe(0); // Team Foundation's stake was the team's only stake
    expect(p.liquid.treasury).toBeGreaterThan(0);
    expect(sum(p.liquid)).toBeCloseTo(STOCKS.circulated, 0);
    expect(p.ungrouped).toEqual([]); // no label is trusted, so none is listed
  });
  it("readings that disagree never draw a negative Community; the mismatch is stated (Review Focus 2)", () => {
    const p = partitionHolders({ ...STOCKS, circulated: 1e6 }, WALLETS, true);
    expect(p.liquid.community).toBe(0);
    expect(p.mismatch).toBeGreaterThan(0);
    expect(p.mismatch).toBeCloseTo(sum(p.liquid) - 1e6, 0);
  });
  it("a labelled wallet no group claims counts in Community and is listed", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    expect(p.ungrouped).toEqual([{ address: ADDR, label: "Lattice Treasury" }]);
  });
  it("a wallet whose read failed is left out of its tank's sum and counted, so the tank is a floor", () => {
    const failed = WALLETS.map((x) =>
      x.address === "DAG4TETUwraLYX1mYdC8ymUxxWsoNZPffUpDf4Ar" ? { ...x, liquid: null }
        : x.address === "DAG1ZieMRm7ALEbSjmvwztvtZYu7srPaXwxbC14U" ? { ...x, staked: null, accrued: null, unbonding: null }
          : x,
    );
    const p = partitionHolders(STOCKS, failed, true);
    expect(p.partial).toBe(true);
    expect(p.unread.wallets).toBe(2);
    expect(p.unread.liquid.exchanges).toBe(1);
    expect(p.unread.staked.foundation).toBe(1);
    expect(p.unread.liquid.treasury).toBe(0);
    expect(p.liquid.exchanges).toBeCloseTo(500.1e6, 0);
    expect(p.liquid.foundation).toBeCloseTo(9.0e6, 0); // its balance landed; only its stake did not
    expect(p.staked.foundation).toBe(0);
    expect(partitionHolders(STOCKS, WALLETS, true).partial).toBe(false);
  });
  it("carries every metagraph wallet by role, and a network whose record was not read makes it partial", () => {
    const both: MetagraphWallet[] = [...META.values(), { netId: DOR, role: "staking", address: DOR_OWNER }];
    const p = partitionHolders(STOCKS, WALLETS, true, { metagraphs: both, unreadNets: [SWAP] });
    expect(p.metagraphs).toEqual(both);
    expect(p.unreadNets).toEqual([SWAP]);
    expect(p.partial).toBe(true);
    expect(partitionHolders(STOCKS, WALLETS, true).metagraphs).toEqual([...META.values()]);
  });
});

describe("partitionHolders — the staked plane holds the excess beyond the locked set", () => {
  it("Community staked takes the pending withdrawals' rewards: the excess less the locked set's own balances", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    const held = lockedHoldings(p.locked)!;
    expect(held).toBeCloseTo(84.03e6, -3);
    expect(PLANE()).toBeCloseTo(STOCKS.total - STOCKS.circulated + (STOCKS.excess - held), 0);
    const noExcess = partitionHolders({ ...STOCKS, excess: held }, WALLETS, true);
    expect(p.staked.community - noExcess.staked.community).toBeCloseTo(STOCKS.excess - held, 0);
  });
  it("with the locked set not read, the plane is the total's part alone (a floor, `tankReadings` says so)", () => {
    const p = partitionHolders(STOCKS, WALLETS.filter((x) => x.address !== STRANDED_STARDUST), true);
    expect(lockedHoldings(p.locked)).toBeNull();
    expect(sum(p.staked)).toBeCloseTo(STOCKS.total - STOCKS.circulated, 0);
  });
});

describe("partitionHolders — the stake, read apart and older", () => {
  const cold = WALLETS.map((x) => ({ ...x, staked: null, accrued: null, unbonding: null, stakeAt: null }));
  it("no stored stake set yet: no named group's stake is read, and Community staked holds the whole staked plane", () => {
    const p = partitionHolders(STOCKS, cold, true);
    expect(p.staked.community).toBeCloseTo(PLANE(), 0);
    expect(p.read.staked).toEqual({ treasury: 0, stardust: 0, foundation: 0, exchanges: 0, bridge: 0, metagraphs: 0, community: 0 });
    expect(p.unread.staked).toMatchObject({ treasury: 2, stardust: 2, foundation: 1 });
    expect(p.partial).toBe(true);
    expect(p.stakeAt).toBeNull();
    expect(p.liquid.exchanges).toBeCloseTo(583.4e6, 0); // the balances stand
  });
  it("stakeAt is the oldest stake reading the staked tanks sum", () => {
    const at = WALLETS.map((x, i) => (x.staked == null ? x : { ...x, stakeAt: 1000 + i }));
    expect(partitionHolders(STOCKS, at, true).stakeAt).toBe(1000);
    expect(partitionHolders(STOCKS, at.slice(1), true).stakeAt).toBe(1001);
    expect(partitionHolders(STOCKS, WALLETS, true).stakeAt).toBeNull(); // no times given
  });
  it("stakeAtOf dates each group's stake by its own oldest reading", () => {
    const at = WALLETS.map((x) => (x.staked == null ? x : { ...x, stakeAt: x.meta ? 500 : 2000 }));
    const p = partitionHolders(STOCKS, at, true);
    expect(p.stakeAtOf).toEqual({ treasury: 2000, stardust: 2000, foundation: 2000, exchanges: 2000, bridge: 2000, metagraphs: 500, community: null });
    expect(p.stakeAt).toBe(500);
  });
  it("named stake beyond the staked plane clamps Community staked and states the excess", () => {
    const big = WALLETS.map((x) => (x.label === "Team Foundation" ? { ...x, staked: 2e9 } : x));
    const p = partitionHolders(STOCKS, big, true);
    expect(p.staked.community).toBe(0);
    expect(p.stakedMismatch).toBeCloseTo(2e9 + 2.87e6 + 1.15e6 - PLANE(), 0);
    expect(partitionHolders(STOCKS, WALLETS, true).stakedMismatch).toBeNull();
  });
  it("a FLOOR plane cannot be exceeded: with the locked set unread, named stake above it is no mismatch", () => {
    // The plane is the total's part alone (a floor, `stockPlanes.stakedFloor`): the excess it cannot cut
    // may hold the rest, so a named stake above it disagrees with nothing.
    const floorPlane = STOCKS.total - STOCKS.circulated;
    const over = WALLETS.map((x) => (x.label === "Team Foundation" ? { ...x, staked: floorPlane + 1e6 } : x));
    const unreadLocked = over.filter((x) => x.address !== STRANDED_STARDUST);
    const p = partitionHolders(STOCKS, unreadLocked, true);
    expect(lockedHoldings(p.locked)).toBeNull();
    expect(p.staked.community).toBe(0); // still clamped: a remainder never goes negative
    expect(p.stakedMismatch).toBeNull();
    // The same stake with the locked set read: the plane is whole, and the excess over it is stated.
    const q = partitionHolders(STOCKS, over, true);
    expect(q.stakedMismatch).toBeCloseTo(floorPlane + 1e6 + 2.87e6 + 1.15e6 - PLANE(), 0);
  });
  it("carries when its wallets were read, and re-cuts them against fresher stocks", () => {
    const p = partitionHolders(STOCKS, WALLETS, true, { metagraphs: [...META.values()], unreadNets: ["n"], at: 1234 });
    expect(p.holdersAt).toBe(1234);
    const fresh = { ...STOCKS, circulated: STOCKS.circulated + 1e6, at: 9 };
    const q = repartition(fresh, p);
    expect(q.holdersAt).toBe(1234);
    expect(q.liquid.exchanges).toBe(p.liquid.exchanges);
    expect(q.liquid.community).toBeCloseTo(p.liquid.community + 1e6, 0);
    expect(q.unreadNets).toEqual(["n"]);
    expect(q.metagraphs).toEqual(p.metagraphs);
  });
  it("re-cut against a fresh pass beside a HELD ledger: the staked remainder follows the fresh total, never the held ledger", () => {
    const p = partitionHolders(STOCKS, WALLETS, true, { at: 1 });
    // The flow pass moved on by a mint; the ledger part (and its locked) is the one read earlier.
    const fresh = { ...STOCKS, total: STOCKS.total + 2e6, at: 600_000 };
    const q = repartition(fresh, p);
    expect(q.staked.community).toBeCloseTo(p.staked.community + 2e6, 0);
    expect(q.liquid.community).toBeCloseTo(p.liquid.community, 0);
    expect(q.mismatch).toBeNull();
    expect(q.stakedMismatch).toBeNull();
    const held = lockedHoldings(p.locked);
    expect(stockPlanes(fresh, held).locked).toBe(held); // the locked set's balances, never ledger − the new total
    expect(stockPlanes(fresh, held).staked - stockPlanes(STOCKS, held).staked).toBeCloseTo(2e6, 0); // the excess held
  });
  it("a partition every reader can use is recognised, and a malformed one is not", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    expect(isHolderPartition(JSON.parse(JSON.stringify(p)))).toBe(true);
    for (const bad of [null, {}, { ...p, read: undefined }, { ...p, unreadNets: undefined }, { ...p, unread: { ...p.unread, liquid: {} } }, { ...p, staked: { ...p.staked, foundation: "1" } }, { ...p, stakeAtOf: undefined }]) {
      expect(isHolderPartition(bad)).toBe(false);
    }
  });
  it("counts the wallets read per tank", () => {
    const p = partitionHolders(STOCKS, WALLETS, true);
    expect(p.read.liquid.treasury).toBe(2);
    expect(p.read.staked).toMatchObject({ treasury: 2, stardust: 2, foundation: 1 });
    expect(p.read.liquid.community).toBe(0); // the remainder is not a sum of wallets
  });
});

describe("addressGroupOf and queueOfGroup — a queue's sources placed by the partition's own rule", () => {
  const p = partitionHolders(STOCKS, WALLETS, true);
  const q = (source: string) => ({ source, principal: 1, rewards: 0, endEpoch: 0 });
  it("places a read wallet by its label and role, an unread one by the protocol's lists, the locked set in none", () => {
    const of = addressGroupOf(p);
    expect(of("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX")).toBe("team");
    expect(of(DOR_OWNER)).toBe("metagraphs");
    expect(of(WALLETS.find((x) => x.label === "Kucoin Exchange")!.address)).toBe("exchanges");
    expect(of(STRANDED_STARDUST)).toBeNull();
    expect(of("DAGsomeoneelsesomeoneelsesomeoneelsesome")).toBe("community");
    // Labels unavailable: no label is trusted, and an exchange's wallet is Community's, as the partition cuts it.
    expect(addressGroupOf({ ...p, labelsOk: false })(WALLETS.find((x) => x.label === "Kucoin Exchange")!.address)).toBe("community");
  });
  it("keeps the entries whose source is in the group: Community's queue holds no named or locked wallet's", () => {
    const kucoin = WALLETS.find((x) => x.label === "Kucoin Exchange")!.address;
    const queue = [q("DAGsomeoneelsesomeoneelsesomeoneelsesome"), q(kucoin), q(STRANDED_STARDUST), q("DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX")];
    expect(queueOfGroup(p, queue, "community").map((u) => u.source)).toEqual(["DAGsomeoneelsesomeoneelsesomeoneelsesome"]);
    expect(queueOfGroup(p, queue, "exchanges").map((u) => u.source)).toEqual([kucoin]);
    expect(queueOfGroup(p, queue, "team").map((u) => u.source)).toEqual(["DAG86Joz5S7hkL8N9yqTuVs5vo1bzQLwF3MUTUMX"]);
  });
});

describe("the vocabulary the cards state", () => {
  it("an exchange is named as DAGScan names it, less the word", () => {
    expect(exchangeName("Kucoin Exchange")).toBe("Kucoin");
    expect(exchangeName("MEXC Exchange")).toBe("MEXC");
    expect(exchangeName("Exchange")).toBe("Exchange");
  });
  it("a staking balance earns the fee rule's discount, 1 ÷ (1 + balance × 2e-7) of the fee", () => {
    expect(feeDiscount(0)).toBe(0);
    expect(feeDiscount(5e6)).toBeCloseTo(0.5, 9);
    expect(feeDiscount(15e6)).toBeCloseTo(0.75, 9);
  });
});

describe("communityAddresses — DAGScan's holder count less every address a group or Locked holds", () => {
  // Eleven group wallets hold $DAG (two Treasury, two Stardust, Team Foundation, two exchanges, two
  // bridge wallets, two metagraph wallets); Lattice Treasury is Community's own; all seven locked hold.
  const HC = { count: 30_202, frozen: 7 };
  const cut = (wallets: readonly WalletReading[], holderCount = HC, labelsOk = true) =>
    communityAddresses(partitionHolders(STOCKS, wallets, labelsOk, { metagraphs: [...META.values()], holderCount }));
  it("takes the group wallets that hold $DAG off the count, never Community's own labelled one", () => {
    expect(cut(WALLETS)).toEqual({ count: 30_202 - 11, atMost: false });
  });
  it("takes the locked wallets past DAGScan's frozen ones off too, by balance alone", () => {
    expect(cut(WALLETS, { count: 30_202, frozen: 5 })).toEqual({ count: 30_202 - 11 - 2, atMost: false });
    const twoEmpty = WALLETS.map((x) => (x.address === FROZEN_SIX[0] || x.address === FROZEN_SIX[1] ? { ...x, liquid: 0 } : x));
    expect(cut(twoEmpty, { count: 30_202, frozen: 5 })).toEqual({ count: 30_202 - 11, atMost: false });
  });
  it("leaves a group wallet holding nothing in the count — DAGScan does not count it", () => {
    const empty = WALLETS.map((x) => (x.address === DOR_OWNER ? w(DOR_OWNER, null, 0, [0, 0, 0], META.get(DOR_OWNER)!) : x));
    expect(cut(empty)).toEqual({ count: 30_202 - 10, atMost: false });
  });
  it("counts an unread labelled wallet as held (DAGScan returned it), and an unread unlabelled one makes the count at most", () => {
    const unreadLabel = WALLETS.map((x) => (x.label === "Gate Exchange" ? { ...x, liquid: null } : x));
    expect(cut(unreadLabel)).toEqual({ count: 30_202 - 11, atMost: false });
    const unreadMeta = WALLETS.map((x) => (x.address === DOR_OWNER ? { ...x, liquid: null } : x));
    expect(cut(unreadMeta)).toEqual({ count: 30_202 - 10, atMost: true });
  });
  it("is no count without DAGScan's figure or with its labels unavailable, and repartition keeps it", () => {
    expect(communityAddresses(partitionHolders(STOCKS, WALLETS, true))).toBeNull();
    expect(cut(WALLETS, HC, false)).toBeNull();
    const p = partitionHolders(STOCKS, WALLETS, true, { holderCount: HC });
    expect(p.holderCount).toEqual(HC);
    expect(repartition(STOCKS, p).holderCount).toEqual(HC);
  });
});
