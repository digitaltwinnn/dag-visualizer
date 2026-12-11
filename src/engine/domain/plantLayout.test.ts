import { describe, expect, it } from "vitest";
import {
  FILM_MIN, IO_PORT, LOCK_MARK, familyOf, tailOf, SIDE_PORT, SCALE_MARKS_MAX, SCALE_MARK_TOP, TANK_BASE, PARTS_OF, STAKED_HEADER_Y, TANK_SIZE, bracketOf, tankBase, cardPartOf, cardPartsOf, cardSubjectOf, containerStakeOf, communityLine, isCommunityLine, feeLineOfNet, feeLineDimmed, feeNetOf, pipeSubject, cardKindOf, valveTankOf, tankOnStage, stubStands, isBracketId, isPlantSubject, holderOf, layoutPlant, levelOf, partsOf, nearPoint, pipeLit, pipeTanks, tankOfSubject, roundPath, PIPE_BEND, scaleMarks, plantArrangement, SIGN_PLACE, TAG, pipeSide, sideTanks, litTerminals, trimAtTees, isHolderSide, rideEnd, elbowSplit, ELBOW_TURN, ELBOW_REACH, FITTING_R, entryStarts, PLANT_ENTRY_STAG, VALVE_AT, inStack, signTank, rideHeader, FUNNEL, FEE_DIP, POUR, INTAKE,
  type BracketId, type PartId, type PipeId, type PlantId, type PlantLayout, type TankSlot, type BracketFrame, type Vec3,
} from "./plantLayout";
import { MINT_CLASSES, STAKING_TANKS } from "@/src/data/supplyFacts";
import { polyline } from "./polyline";

/** The fees' collector as one span: its two wide pieces, meeting at its tee, from left to right. */
const collectorOf = (L: ReturnType<typeof layoutPlant>): Vec3[] => {
  const ws = L.pieces.filter((p) => p.pipe === "burn.header" && p.wide).flatMap((p) => p.run);
  const xs = ws.map((q) => q[0]);
  return [[Math.min(...xs), ws[0][1], ws[0][2]], [Math.max(...xs), ws[0][1], ws[0][2]]];
};

describe("plantLayout", () => {
  it("the plant draws no transfers between groups: no bus pipe, no bus subject", () => {
    const L = layoutPlant(["dor"]);
    expect([...L.pipes.keys()].some((id) => !/^(mint|burn|drop|fee|lock|payout)\./.test(id))).toBe(false);
    expect(isBracketId("bus" as PlantId)).toBe(false);
  });
  it("every tank is the one size", () => {
    const L = layoutPlant(["dor", "ded"]);
    for (const t of L.tanks) expect([t.w, t.h, t.d]).toEqual([TANK_SIZE.w, TANK_SIZE.h, TANK_SIZE.d]);
  });
  it("the level is share of the ledger supply on one scale, thin shares drawn at the film", () => {
    expect(levelOf(0.44)).toBeCloseTo(0.44);
    expect(levelOf(0.008)).toBe(FILM_MIN);
    expect(levelOf(0)).toBe(0);
    expect(levelOf(1.5)).toBe(1);
  });
  it("a full tank is the whole supply: the level is the share itself", () => {
    expect(levelOf(0.434)).toBeCloseTo(0.434); // Community's 43.4% stands under half full
    expect(levelOf(0.17) / levelOf(0.434)).toBeCloseTo(0.17 / 0.434); // proportions hold
  });
  it("the scale marks stand at round amounts of $DAG under the tank's top", () => {
    const marks = scaleMarks(4.04e9); // the whole supply to the top
    expect(marks.map((m) => m.amount)).toEqual([500e6, 1e9, 1.5e9, 2e9, 2.5e9, 3e9, 3.5e9]); // 4B is at 99%: crowds the rim
    marks.forEach((m) => expect(m.at).toBeCloseTo(m.amount / 4.04e9));
    marks.forEach((m) => expect(m.at).toBeLessThan(1 - SCALE_MARK_TOP));
    expect(scaleMarks(1000).map((m) => m.amount)).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900]); // a mark AT the top is not drawn
    for (const full of [3.7e9, 1.2e6, 999, 12345678]) {
      const n = scaleMarks(full).length;
      expect(n).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(SCALE_MARKS_MAX);
    }
  });
  it("no ledger reading, no marks: an amount is never drawn off a supply nobody read", () => {
    expect(scaleMarks(null)).toEqual([]);
    expect(scaleMarks(0)).toEqual([]);
  });
  it("the levels stack straight up: deck above liquid above staked, one z", () => {
    const L = layoutPlant([]);
    const y = (id: PlantId) => L.anchors.get(id)![1], z = (id: PlantId) => L.anchors.get(id)![2];
    expect(y("deck")).toBeGreaterThan(y("liq.community"));
    expect(y("liq.community")).toBeGreaterThan(y("stk.community"));
    expect(z("stk.community")).toBe(z("liq.community"));
  });
  it("a bracket's liquid tank stands directly above its staked tank, clear of it; the stack — the Bridge over Exchanges over Locked — one column at the row pitch (2026-12-11)", () => {
    const L = layoutPlant([]);
    const slot = (id: string) => L.tanks.find((t) => t.id === id)!;
    for (const g of ["metagraphs", "community"] as const) {
      const l = slot(`liq.${g}`), s = slot(`stk.${g}`);
      expect([l.x, l.z]).toEqual([s.x, s.z]);
      expect(l.y).toBeGreaterThanOrEqual(s.y + s.h + 2);
    }
    // Exchanges and the Bridge have NO staked tank (they will not stake, user 2026-12-11): Locked stands
    // in Exchanges' staked place, and the Bridge one pitch OVER Exchanges, the stack's top.
    for (const id of ["stk.exchanges", "stk.bridge"]) expect(L.tanks.some((t) => (t.id as string) === id)).toBe(false);
    const ex = slot("liq.exchanges"), lk = slot("locked"), br = slot("liq.bridge");
    expect([lk.x, lk.y, lk.z]).toEqual([ex.x, slot("stk.community").y, ex.z]);
    expect([br.x, br.z]).toEqual([ex.x, ex.z]);
    expect(br.y).toBeCloseTo(ex.y + (ex.y - lk.y), 9);
    for (const id of ["bridge", "exchanges", "locked"] as const) expect(inStack(id === "locked" ? id : `liq.${id}`)).toBe(true);
    for (const id of ["liq.treasury", "stk.community", "valve.foundation", "team", "deck", "fee.dor"] as const) expect(inStack(id)).toBe(false);
    // Team's three containers each stand over their own staked tank.
    for (const t of ["treasury", "stardust", "foundation"] as const) {
      const l = slot(`liq.${t}`), s = slot(`stk.${t}`);
      expect([l.x, l.z]).toEqual([s.x, s.z]);
      expect(l.y).toBeGreaterThanOrEqual(s.y + s.h + 2);
    }
    expect(L.tanks.some((t) => (t.id as string) === "stk.team")).toBe(false);
  });
  it("each holder bracket spans its liquid tank(s) and its staked tank; Locked is in none", () => {
    expect(PARTS_OF.team).toEqual(expect.arrayContaining(["liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge", "stk.treasury", "stk.stardust", "stk.foundation", "valve.treasury", "valve.stardust", "valve.foundation"]));
    expect(PARTS_OF.team).toHaveLength(10);
    expect(PARTS_OF.metagraphs).toEqual(expect.arrayContaining(["liq.metagraphs", "stk.metagraphs", "valve.metagraphs"]));
    for (const b of ["deck", "team", "exchanges", "metagraphs", "community"] as const) expect(PARTS_OF[b]).not.toContain("locked");
    expect(PARTS_OF.locked).toEqual([]);
  });
  it("every box, anchor, slot and word is FINITE on both arrangements, with and without fee lines (review 2026-12-11: an emptied row filter made the tall plant's Exchanges bracket NaN)", () => {
    const fin = (v: readonly number[]) => v.every((n) => Number.isFinite(n));
    for (const arrangement of ["wide", "tall"] as const) for (const nets of [[], ["dor", "ded"]]) {
      const L = layoutPlant(nets, arrangement);
      for (const b of L.brackets) { expect(fin(b.min)).toBe(true); expect(fin(b.max)).toBe(true); }
      for (const [, a] of L.anchors) expect(fin(a)).toBe(true);
      for (const t of L.tanks) expect(fin([t.x, t.y, t.z, t.w, t.h, t.d])).toBe(true);
      for (const [, run] of L.pipes) for (const p of run) expect(fin(p)).toBe(true);
      for (const sg of L.signs) expect(fin(sg.at)).toBe(true);
      for (const [, at] of L.tags) expect(fin(at)).toBe(true);
      for (const [, at] of L.locks) expect(fin(at)).toBe(true);
      // A group every tank of which stands in the stack keeps its anchor (its tank's base) and gets no
      // pick frame (Exchanges on the phone); the wide plant frames its slab.
      expect(L.anchors.has("exchanges")).toBe(true);
      expect(L.brackets.some((b) => b.id === "exchanges")).toBe(arrangement === "wide");
    }
  });
  it("every metagraph's fee line rises from the Metagraphs tank", () => {
    const L = layoutPlant(["dor", "ded"]);
    // Each from its OWN port in the tank's mouth, `FEE_DIP` under the rim (it draws from inside the tank,
    // deeper than a mint line's funnel reaches): the lines stand apart at the tank and meet only at the Output.
    const top = L.anchors.get("liq.metagraphs")!;
    expect(FEE_DIP).toBeGreaterThan(0);
    const ports = ["dor", "ded"].map((net) => L.pipes.get(`fee.${net}`)![0]);
    for (const p of ports) {
      expect([p[1], p[2]]).toEqual([top[1] - FEE_DIP, top[2]]);
      expect(Math.abs(p[0] - top[0])).toBeLessThan(TANK_SIZE.w / 2);
    }
    expect(new Set(ports.map((p) => p[0])).size).toBe(2);
    // The riser stands straight up from the port.
    for (const net of ["dor", "ded", "transfers"]) { const p = L.pipes.get(`fee.${net}`)!; expect(p[1][0]).toBe(p[0][0]); }
    expect(L.anchors.get("fee.dor")).toEqual(L.pipes.get("fee.dor")![0]);
    // Community's in and out stand apart: the mint lands left of its top's centre, the transfers' fee
    // leaves from the right, at the same height.
    const com = L.anchors.get("liq.community")!, out = L.pipes.get("fee.transfers")![0], inn = L.pipes.get("drop.validators")!.at(-1)!;
    expect(out[0]).toBeGreaterThan(com[0]); expect(inn[0]).toBeLessThan(com[0]);
    expect(out[0] - com[0]).toBeCloseTo(com[0] - inn[0]); expect(out[0] - com[0]).toBeLessThan(TANK_SIZE.w / 2);
    // The mint ends at its funnel's mouth, `POUR` over the rim; the fee starts `FEE_DIP` under it.
    expect([out[1], out[2], inn[1], inn[2]]).toEqual([com[1] - FEE_DIP, com[2], com[1] + POUR, com[2]]);
    // Community stands LEFT of Metagraphs; every line rises straight from its port into the
    // collector, all of them ending at one height.
    const met = L.anchors.get("liq.metagraphs")!;
    expect(com[0]).toBeLessThan(met[0]);
    const lines = ["dor", "ded"].map((id) => L.pipes.get(`fee.${id}`)!);
    for (const p of lines) expect(p).toHaveLength(2);
    expect(new Set(lines.map((p) => p[1][1])).size).toBe(1);
    // The transfers' riser rises straight too, then turns into the collector through its elbow.
    const tr = L.pipes.get("fee.transfers")!;
    expect(tr).toHaveLength(3);
    expect(tr[1][0]).toBe(tr[0][0]);
    // NO UNLISTED LINE (user, 2026-12-10): the plant lays the listed networks' lines and the transfers' only.
    for (const arr of ["wide", "tall"] as const) {
      expect([...layoutPlant(["dor"], arr).pipes.keys()].some((p) => p.includes("unlisted"))).toBe(false);
      expect([...layoutPlant([], arr).pipes.keys()].filter((p) => p.startsWith("fee."))).toEqual(["fee.transfers"]);
    }
  });
  it("the deck is one subject: the mint's drops and the fee lines are its parts", () => {
    expect(partsOf("deck", ["dor"])).toEqual(expect.arrayContaining(["drop.protocol", "drop.delegators", "fee.dor", "fee.transfers"]));
    // The mint's drops are the protocol's own classes, in its order: the layout keeps a copy (domain
    // imports data TYPES only), held to `supplyFacts.MINT_CLASSES` here.
    expect(partsOf("deck", []).filter((p) => familyOf(p) === "drop")).toEqual(MINT_CLASSES.map((c) => `drop.${c}`));
    expect(partsOf("team", ["dor"])).toEqual(PARTS_OF.team);
    // Listed networks first, then the transfers' — no unlisted line (user, 2026-12-10).
    expect(partsOf("deck", ["dor", "ded"]).slice(-3)).toEqual(["fee.dor", "fee.ded", "fee.transfers"]);
    expect(partsOf("deck", ["dor", "ded"]).some((p) => p.includes("unlisted"))).toBe(false);
    expect(cardKindOf("deck")).toBe("deck");
    expect(cardKindOf("fee.dor")).toBe("flow");
    expect(cardKindOf("stk.treasury")).toBe("vessel");
    expect(cardKindOf("locked")).toBe("vessel");
  });
  it("the delegators' drop turns into the staked row's header: a stub into each staked tank's middle, header segments out to them", () => {
    const L = layoutPlant([]);
    const drop = L.pipes.get("drop.delegators")!;
    const end = drop.at(-1)!, corner = drop.at(-2)!;
    expect(end[1]).toBeCloseTo(STAKED_HEADER_Y);
    // It comes down and turns along the header in the plant's own plane: no jog back, no extra bend
    // (user, 2026-12-11: "this avoids the extra bend").
    expect(corner[1]).toBeCloseTo(STAKED_HEADER_Y);
    expect(corner[2]).toBe(end[2]);
    expect(drop.at(-3)![0]).toBe(corner[0]);
    const down = L.stubs.filter((s) => s.run[0][0] === s.run[1][0]);
    const along = L.stubs.filter((s) => s.run[0][0] !== s.run[1][0]);
    // One stub per staked tank, from the header to the tank's top, serving that tank alone.
    const staked = L.tanks.filter((t) => t.plane === "staked");
    expect(down).toHaveLength(staked.length);
    for (const t of staked) {
      const st = down.find((s) => s.serves[0] === t.id)!;
      expect(st.serves).toEqual([t.id]);
      // Over the tank's middle, as the top row's drops; the staking pipe stands behind it and off-centre
      // (`VALVE_AT`, SIDE_PORT's high across), so the stub never hides it, inside both rims.
      expect(st.run[0]).toEqual([t.x, end[1], t.z]);
      expect(st.run[1][1]).toBe(t.y + t.h + POUR);
      const lock = L.pipes.get(`lock.${t.id.slice(4)}` as never)!;
      expect(lock.every((p) => p[0] === t.x + VALVE_AT.dx && p[2] === t.z + VALVE_AT.dz)).toBe(true);
      expect(VALVE_AT.dx).toBeCloseTo((SIDE_PORT.high - SIDE_PORT.mid) * TANK_SIZE.w, 9);
      expect(Math.abs(VALVE_AT.dz)).toBeGreaterThan(2 * FITTING_R);
      expect(VALVE_AT.dx).toBeGreaterThan(FUNNEL.r + FITTING_R);
      expect(Math.hypot(VALVE_AT.dx, VALVE_AT.dz) + FITTING_R).toBeLessThan(t.w / 2);
    }
    // The drop comes down first, left of every tank, and turns into the header at the first stub: the
    // header's segments join end to end from there to the rightmost tank, under the liquid tanks' bases.
    const xs = staked.map((t) => t.x);
    expect(corner[0]).toBeLessThan(Math.min(...L.tanks.map((t) => t.x - (t.w / 2) * TANK_BASE.over)));
    expect(end[0]).toBe(Math.min(...xs));
    expect(along[0].run[0][0]).toBe(end[0]);
    expect(end[1]).toBeLessThan(Math.min(...L.tanks.filter((t) => t.plane === "liquid").map((t) => t.y - TANK_BASE.h)));
    expect(along.at(-1)!.run[1][0]).toBe(Math.max(...xs));
    for (let i = 1; i < along.length; i++) expect(along[i].run[0]).toEqual(along[i - 1].run[1]);
    expect(along.some((s) => s.run[0][0] === end[0] || s.run[1][0] === end[0])).toBe(true);
    // A segment feeds exactly the tanks at its far end and beyond, away from the drop.
    for (const s of along) {
      const left = s.run[1][0] <= end[0];
      const want = staked.filter((t) => (left ? t.x <= s.run[0][0] : t.x >= s.run[1][0])).map((t) => t.id);
      expect([...s.serves].sort()).toEqual([...want].sort());
      expect(s.serves.length).toBeGreaterThan(0);
    }
  });
  it("the WIDE plant flows ACROSS: Issued and Removed on one line, the header leaving Issued's side and the collector entering Removed's (2026-12-07)", () => {
    const L = layoutPlant(["dor", "ded"]);
    const [tin, tout] = L.terminals;
    expect([tin.id, tout.id]).toEqual(["io.in", "io.out"]);
    expect(tin.at[1]).toBe(tout.at[1]);
    const mint = L.pipes.get("mint.header")!, out = L.pipes.get("burn.header")!;
    // The header starts on Issued's right side and runs level; the collector ends on Removed's left side.
    expect(mint[0]).toEqual([tin.at[0] + IO_PORT.r, tin.at[1], tin.at[2]]);
    for (const p of mint) expect(p[1]).toBe(tin.at[1]);
    expect(out.at(-1)).toEqual([tout.at[0] - IO_PORT.r, tout.at[1], tout.at[2]]);
    for (const p of out) expect(p[1]).toBe(tout.at[1]);
    // Every fee riser ends just under that line, so no line passes over the ports' row.
    // (The transfers' riser turns into the collector through its elbow, on the line itself.)
    for (const [id, run] of L.pipes) if (id.startsWith("fee.") && id !== "fee.transfers") expect(run.at(-1)![1], id).toBeLessThan(tout.at[1]);
    // Removed stands clear of the Exchanges tank past it.
    const ex = L.tanks.find((t) => t.id === "liq.exchanges")!;
    expect(ex.x - (ex.w / 2) * 1.1).toBeGreaterThan(tout.at[0] + IO_PORT.r);
  });
  it("a container's own staked tank and valve pair open the container's card", () => {
    for (const t of ["treasury", "stardust", "foundation"] as const) {
      expect(cardPartOf(`stk.${t}`)).toBe(`liq.${t}`);
      expect(cardSubjectOf(`valve.${t}`)).toBe(`liq.${t}`);
      expect(bracketOf(`stk.${t}`)).toBe("team");
      expect(bracketOf(`valve.${t}`)).toBe("team");
    }
  });
  it("every liquid tank that stakes stands over its own staked tank, with one valve pair between them; Exchanges and the Bridge have none", () => {
    const L = layoutPlant([]);
    const liquid = L.tanks.filter((t) => t.plane === "liquid");
    expect(liquid).toHaveLength(7);
    expect(L.tanks.filter((t) => t.plane === "staked").map((t) => t.id).sort()).toEqual(STAKING_TANKS.map((t) => `stk.${t}`).sort());
    for (const t of liquid) {
      const name = t.id.slice(4);
      if (name === "exchanges" || name === "bridge") { expect(L.pipes.has(`lock.${name}` as PipeId)).toBe(false); continue; }
      const stk = L.tanks.find((x) => x.id === `stk.${name}`)!;
      expect(stk.plane).toBe("staked");
      expect(stk.x).toBe(t.x);
      expect(L.pipes.has(`lock.${name}` as PipeId)).toBe(true);
      expect(L.pipes.has(`payout.${name}` as PipeId)).toBe(false);
      expect(L.reverse.get(`payout.${name}` as PipeId)).toBe(`lock.${name}`);
    }
  });
  it("only a container or a deck line has a card of its own; every other tank and valve is its group", () => {
    for (const id of ["liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge", "drop.protocol", "fee.ded"] as const) {
      expect(cardPartOf(id)).toBe(id);
      expect(cardSubjectOf(id)).toBe(id);
    }
    for (const [id, group] of [["liq.exchanges", "exchanges"], ["valve.metagraphs", "metagraphs"], ["stk.community", "community"], ["liq.community", "community"]] as const) {
      expect(cardPartOf(id)).toBeNull();
      expect(cardSubjectOf(id)).toBe(group);
    }
    for (const b of Object.keys(PARTS_OF) as BracketId[]) {
      expect(cardPartOf(b)).toBeNull();
      expect(cardSubjectOf(b)).toBe(b);
    }
    expect(cardPartsOf("team", [])).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge"]);
    // Team Foundation is a container: its staked tank and valve open its card.
    expect(cardSubjectOf("valve.foundation")).toBe("liq.foundation");
    expect(cardPartsOf("exchanges", [])).toEqual([]);
    expect(cardPartsOf("deck", ["a"])).toEqual([...partsOf("deck", ["a"])]);
  });
  it("a container's stake stands in its own staked tank", () => {
    expect(containerStakeOf("liq.treasury")).toBe("stk.treasury");
    expect(containerStakeOf("liq.foundation")).toBe("stk.foundation");
    // The Bridge is a container with no staked tank (2026-12-11).
    for (const id of ["liq.exchanges", "liq.bridge", "stk.foundation", "team", "fee.ded"] as const) expect(containerStakeOf(id)).toBeNull();
  });
  it("bracketOf places every part in its bracket", () => {
    expect(bracketOf("liq.treasury")).toBe("team");
    // The stack's tanks — the Bridge's, Exchanges' and Locked — stand on a slab, every other tank on the dish; a valve or a bracket is no tank.
    for (const id of ["liq.bridge", "liq.exchanges", "locked"] as const) expect(tankBase(id)).toBe("slab");
    for (const id of ["liq.treasury", "stk.community", "liq.metagraphs", "liq.foundation"] as const) expect(tankBase(id)).toBe("dish");
    expect(tankBase("valve.metagraphs")).toBe("dish");
    expect(tankBase("exchanges")).toBe("dish");
    expect(bracketOf("liq.exchanges")).toBe("exchanges");
    expect(bracketOf("stk.foundation")).toBe("team");
    expect(bracketOf("liq.bridge")).toBe("team");
    expect(bracketOf("drop.validators")).toBe("deck");
    expect(bracketOf("fee.ded")).toBe("deck");
    for (const b of Object.keys(PARTS_OF) as BracketId[]) for (const p of PARTS_OF[b]) expect(bracketOf(p as PartId)).toBe(b);
  });
  it("anchors cover every plant id, the deck has two frames and Locked none", () => {
    const L: PlantLayout = layoutPlant(["dor"]);
    const ids: PlantId[] = [...L.tanks.map((t: TankSlot) => t.id), "deck", "fee.dor", "valve.treasury", "team", "drop.protocol"];
    for (const id of ids) expect(L.anchors.has(id)).toBe(true);
    const deck = L.brackets.filter((b: BracketFrame) => b.id === "deck");
    expect(deck.map((b) => b.side).sort()).toEqual(["in", "out"]);
    expect(L.brackets.some((b) => b.id === "locked")).toBe(false);
  });
  it("nothing stands under the tanks: the layout names no pad, upright or pane", () => {
    for (const arrangement of ["wide", "tall"] as const) {
      const L = layoutPlant([], arrangement);
      expect("shelves" in L).toBe(false);
      expect("posts" in L).toBe(false);
    }
    // The groups stay apart by their columns' spacing: no two groups' bases in a row come within a gap
    // (the stack's tanks stand on different rows).
    const L = layoutPlant([]);
    const rb = (TANK_SIZE.w / 2) * TANK_BASE.over;
    for (const a of L.tanks) for (const o of L.tanks) {
      if (a.plane !== o.plane || a.y !== o.y || bracketOf(a.id as PartId) === bracketOf(o.id as PartId)) continue;
      expect(Math.abs(a.x - o.x) - 2 * rb).toBeGreaterThan(1);
    }
  });
  it("Locked is one tank no pipe reaches: stacked under Exchanges in the staked row's place (wide), beside it in the stack's row (tall); a slab, no lock, no frame", () => {
    for (const arrangement of ["wide", "tall"] as const) {
      const L = layoutPlant(["dor"], arrangement);
      const lk = L.tanks.find((t) => t.id === "locked")!;
      expect(lk.plane).toBe("locked");
      expect(L.tanks.filter((t) => t.plane === "locked")).toHaveLength(1);
      const ex = L.tanks.find((t) => t.id === "liq.exchanges")!;
      if (arrangement === "wide") {
        // THE STACK (user, 2026-12-11, option B reversed: "Exchanges & locked stacked (no frame, they are
        // also unrelated)"): Locked's base is the staked row's, directly under Exchanges' liquid tank.
        expect(lk.x).toBe(ex.x);
        expect(lk.y).toBe(L.tanks.find((t) => t.id === "stk.community")!.y);
        expect(ex.y).toBeGreaterThanOrEqual(lk.y + lk.h + 2);
        // Exchanges' sign stands between the two, under its own tank; Locked's under Locked.
        const sx = L.signs.find((s) => s.name === "exchanges")!, sl = L.signs.find((s) => s.name === "locked")!;
        expect([sx.at[0], sl.at[0]]).toEqual([ex.x, lk.x]);
        expect(sx.at[1]).toBeGreaterThan(lk.y + lk.h);
        expect(sx.at[1]).toBeLessThan(ex.y - TANK_BASE.h - TAG.gap - TAG.h);
        expect(sl.at[1]).toBeLessThan(lk.y - TANK_BASE.h - TAG.gap - TAG.h);
      } else {
        // THE STACK'S ROW (user, 2026-12-11: "On phone, put the bridge, exchange and locked containers
        // next to eachother"): the Bridge, Exchanges and Locked side by side on the floor, left to right,
        // their tags clear of each other, every flow row above them.
        const br = L.tanks.find((t) => t.id === "liq.bridge")!;
        expect([br.y, ex.y, lk.y]).toEqual([0, 0, 0]);
        expect(br.x).toBeLessThan(ex.x);
        expect(ex.x).toBeLessThan(lk.x);
        expect(ex.x - br.x - br.w * L.tagW).toBeGreaterThan(0.3);
        expect(lk.x - ex.x - ex.w * L.tagW).toBeGreaterThan(0.3);
        const flow = L.tanks.filter((t) => !inStack(t.id));
        expect(Math.min(...flow.map((t) => t.y))).toBeGreaterThan(lk.y + TANK_SIZE.h + TANK_BASE.h + TAG.gapTall + TAG.hTall);
        // Each is named under its own tag, centred on it.
        for (const [name, t] of [["liq.bridge", br], ["exchanges", ex], ["locked", lk]] as const) {
          const sg = L.signs.find((x) => x.name === name)!;
          expect(sg.align).toBe("center");
          expect(sg.at[0]).toBe(t.x);
          expect(sg.at[1]).toBeLessThan(t.y - TANK_BASE.h - TAG.gapTall - TAG.hTall);
        }
      }
      // No pipe, ride, stub, piece or tee comes within its footprint; no valve, lock or frame is its.
      const rb = (lk.w / 2) * TANK_BASE.over;
      const inside = (p: readonly number[]) => Math.abs(p[0] - lk.x) < rb + 0.5 && p[1] > lk.y - TANK_BASE.h - 0.5 && p[1] < lk.y + lk.h + 0.5;
      for (const run of [...L.pipes.values(), ...L.beadPaths.values(), ...L.stubs.map((s) => s.run), ...L.pieces.map((s) => s.run)]) for (const p of run) expect(inside(p)).toBe(false);
      for (const t of L.tees) expect(inside(t.at)).toBe(false);
      expect(L.pipes.has("lock.locked" as never)).toBe(false);
      expect(L.locks.has("locked")).toBe(false);
      expect(L.brackets.some((b) => b.id === "locked")).toBe(false);
      expect(L.anchors.get("locked")).toEqual([lk.x, lk.y + lk.h, lk.z]);
      expect(L.tags.has("locked")).toBe(true);
    }
    expect(tankBase("locked")).toBe("slab");
    expect(layoutPlant([], "wide").signs.find((s) => s.name === "locked")).toBeTruthy();
    expect(layoutPlant([], "tall").signs.find((s) => s.name === "locked")).toBeTruthy();
  });
  it("the delegators' bead parts at the staked header: one ride per staked tank, the drop's path and on into that tank", () => {
    const L = layoutPlant([]);
    const main = L.beadPaths.get("drop.delegators")!;
    const rides = L.branches.get("drop.delegators")!;
    expect(rides.map((r) => r.to).sort()).toEqual(L.tanks.filter((t: TankSlot) => t.plane === "staked").map((t) => t.id).sort());
    for (const r of rides) {
      expect(r.ride).toBe(`drop.delegators>${r.to}`);
      // Every ride shares the drop's whole path, so beads released together travel as one to the tee.
      expect(r.path.slice(0, main.length)).toEqual(main);
      const t = L.tanks.find((k: TankSlot) => k.id === r.to)!;
      const end = r.path[r.path.length - 1];
      expect(end[0]).toBe(t.x);
      // On through the stub's funnel to the rim.
      expect(end[1]).toBeCloseTo(t.y + t.h);
      expect(r.path[r.path.length - 2][1]).toBeCloseTo(t.y + t.h + POUR);
      expect(r.path[r.path.length - 3][1]).toBe(STAKED_HEADER_Y);
    }
    expect([...L.branches.keys()]).toEqual(["drop.delegators"]);
  });
  it("pipes exist for every id and stay in the frame", () => {
    const L = layoutPlant(["dor", "ded"]);
    const need: PipeId[] = ["mint.header", "burn.header", "drop.protocol", "drop.stardust", "drop.validators", "lock.treasury", "lock.community"];
    for (const id of need) expect(L.pipes.get(id)!.length).toBeGreaterThan(1);
    // The fee lanes stack over the burn header, inside the deck's own frame.
    const top = Math.max(...L.brackets.filter((b) => b.id === "deck").map((b) => b.max[1]));
    for (const p of L.pipes.values()) for (const [x, y, z] of p) {
      expect(Math.abs(x)).toBeLessThanOrEqual(30); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(top); expect(Math.abs(z)).toBeLessThanOrEqual(8);
    }
  });
  it("every fee line rises STRAIGHT into the collector's underside, each at its own x, with no bend (both plants)", () => {
    for (const arr of ["wide", "tall"] as const) {
      const L = layoutPlant(["dor", "ded", "pacaswap"], arr);
      const c = collectorOf(L);
      const ids = [...L.pipes.keys()].filter((id) => id.startsWith("fee."));
      // The wide plant's transfers riser ends in the elbow into the collector's start (its own test).
      for (const id of ids.filter((id) => arr === "tall" || id !== "fee.transfers")) {
        const run = L.pipes.get(id)!, end = run.at(-1)!, before = run.at(-2)!;
        // The last run is vertical, upward, and stops just inside the collector's wall.
        expect(end[0], id).toBe(before[0]);
        expect(end[1], id).toBeGreaterThan(before[1]);
        expect(c[0][1] - end[1], id).toBeGreaterThan(0);
        expect(c[0][1] - end[1], id).toBeLessThan(FITTING_R);
        expect(end[0], id).toBeGreaterThan(c[0][0]);
        expect(end[0], id).toBeLessThan(c[1][0]);
      }
      // A network's line and its Community variant may share a riser (the tall plant); otherwise each its own.
      const own = ids.filter((id) => !isCommunityLine(id)).map((id) => L.pipes.get(id)!.at(-1)![0]);
      expect(new Set(own).size).toBe(own.length);
    }
  });
  it("the PHONE's collector is level, closed at both ends, and its tee points up into Removed's bottom, with no riser under it", () => {
    for (const arr of ["tall"] as const) {
      const L = layoutPlant(["dor", "ded"], arr);
      const wide = L.pieces.filter((p) => p.pipe === "burn.header" && p.wide);
      const neck = L.pipes.get("burn.header")!;
      const tee = L.tees.find((t) => t.pipe === "burn.header")!;
      const out = L.terminals.find((t) => t.id === "io.out")!;
      // Two capped halves, level, meeting at the tee.
      expect(wide).toHaveLength(2);
      for (const w of wide) { expect(w.capped).toBe(true); expect(w.run[0][1]).toBe(w.run[1][1]); }
      expect(tee.at).toEqual(neck[0]);
      expect(tee.run).toEqual([1, 0, 0]);
      expect(tee.branch).toEqual([0, 1, 0]);
      // The neck rises from the tee into Removed's bottom.
      expect(neck[1]).toEqual([out.at[0], out.at[1] - IO_PORT.r, out.at[2]]);
      expect(neck[0][0]).toBe(neck[1][0]);
      // Each half is long enough for the fitting's sleeve, and the halves and the neck stop at it.
      for (const w of wide) expect(Math.abs(w.run[1][0] - w.run[0][0])).toBeGreaterThan(0.6);
      const neckPiece = L.pieces.find((p) => p.pipe === "burn.header" && !p.wide)!.run;
      expect(trimAtTees(neckPiece[0], neckPiece[1], L.tees, 0.42, 0.5).cutA).toBe(true);
      for (const w of wide) {
        const c = trimAtTees(w.run[0], w.run[1], L.tees, 0.42, 0.5);
        expect(c.cutA || c.cutB).toBe(true);
      }
      // No riser stands within the tee's sleeve and a tube either side of it.
      for (const [id, run] of L.pipes) if (id.startsWith("fee.")) expect(Math.abs(run.at(-1)![0] - tee.at[0]), id).toBeGreaterThan(0.6);
    }
  });
  it("a wide mint line pours in through a FUNNEL at its tank's rim; the phone's meet the sides and have none", () => {
    const L = layoutPlant(["dor"]);
    // One per drop into a liquid tank and one per staked tank the delegators' stubs reach, each at its line's end.
    expect(L.funnels.map((f) => f.pipe).sort()).toEqual([...STAKING_TANKS.map(() => "drop.delegators"), "drop.protocol", "drop.stardust", "drop.validators"]);
    for (const f of L.funnels) {
      const tank = L.tanks.find((t) => t.id === f.serves[0])!;
      expect(f.serves).toHaveLength(1);
      // At the line's end, the funnel's mouth, `POUR` over the rim: hung from it, its neck clear of the
      // rim; its mouth inside the vessel's round wall.
      expect(f.at[1]).toBeCloseTo(tank.y + tank.h + POUR);
      expect(POUR - FUNNEL.h).toBe(FUNNEL.up);
      expect(FUNNEL.up).toBeGreaterThan(0);
      expect(Math.hypot(f.at[0] - tank.x, f.at[2] - tank.z) + FUNNEL.r).toBeLessThan(tank.w / 2);
      if (f.pipe !== "drop.delegators") expect(f.at).toEqual(L.pipes.get(f.pipe)!.at(-1));
    }
    expect(layoutPlant(["dor"], "tall").funnels).toEqual([]);
    // Every fee line's open end inside its tank wears a collar a little wider than its tube, the phone's none.
    const fees = [...L.pipes.keys()].filter((id) => id.startsWith("fee."));
    expect(L.intakes.map((i) => i.pipe).sort()).toEqual(fees.sort());
    for (const i of L.intakes) expect(i.at).toEqual(L.pipes.get(i.pipe)![0]);
    expect(INTAKE.r).toBe(FITTING_R);
    expect(layoutPlant(["dor"], "tall").intakes).toEqual([]);
  });
  it("the WIDE plant's collector is ONE level piece, from its first riser's elbow into Removed's side — no tee", () => {
    const L = layoutPlant(["dor", "ded"]);
    const wide = L.pieces.filter((p) => p.pipe === "burn.header");
    expect(wide).toHaveLength(1);
    expect(wide[0].run[0][1]).toBe(wide[0].run[1][1]);
    expect(L.tees.find((t) => t.pipe === "burn.header")).toBeUndefined();
    // Every other riser meets it past its start.
    const left = Math.min(...[...L.pipes].filter(([id]) => id.startsWith("fee.") && id !== "fee.transfers").map(([, run]) => run.at(-1)![0]));
    expect(wide[0].run[0][0]).toBeLessThan(left);
  });
  it("a column has ONE staking pipe, straight down between its tanks, and an unstake rides it back up", () => {
    const L = layoutPlant([]);
    for (const g of STAKING_TANKS) {
      const lock = L.pipes.get(`lock.${g}`)!;
      expect(lock).toHaveLength(2);
      expect(lock[0][0]).toBe(lock[1][0]);
      expect(lock[0][1]).toBeGreaterThan(lock[1][1]);
      expect(L.pipes.has(`payout.${g}`)).toBe(false);
      expect(L.reverse.get(`payout.${g}`)).toBe(`lock.${g}`);
    }
    // Exchanges and the Bridge have no staking pipe: they will not stake (user, 2026-12-11).
    expect([...L.pipes.keys()].some((p) => p.endsWith(".exchanges") || p.endsWith(".bridge"))).toBe(false);
  });
  it("a fee line is its network; the transfers' line is the DAG's under a filter", () => {
    expect(feeNetOf("fee.dor")).toBe("dor");
    expect(feeNetOf("fee.transfers")).toBe("dag");
    expect(feeNetOf("drop.protocol")).toBeNull();
    expect(feeNetOf("deck")).toBeNull();
    const nets = ["dor", "ded"];
    expect(feeLineOfNet("all", nets)).toBeNull();
    expect(feeLineOfNet(null, nets)).toBeNull();
    expect(feeLineOfNet("dor", nets)).toBe("fee.dor");
    expect(feeLineOfNet("dag", nets)).toBe("fee.transfers");
    // A network outside the catalog has no line (user, 2026-12-10): its filter lights nothing.
    expect(feeLineOfNet("unlisted", nets)).toBeNull();
    expect(feeLineOfNet("DAGsomeoneelse", nets)).toBeNull();
    // The two are inverse on every fee line, so a hover runs both ways.
    for (const line of ["fee.dor", "fee.ded", "fee.transfers"] as const) expect(feeLineOfNet(feeNetOf(line), nets)).toBe(line);
  });
  it("a filter keeps its own fee line lit and dims the other fee lines only", () => {
    const nets = ["dor", "ded"];
    const dimmed = (net: string | null, pipe: string) => feeLineDimmed(pipe, feeLineOfNet(net, nets));
    expect(dimmed("dor", "fee.dor")).toBe(false);
    expect(dimmed("dor", "fee.ded")).toBe(true);
    expect(dimmed("dor", "fee.transfers")).toBe(true);
    // A network with no line (an unlisted chain) lights none and dims none.
    expect(dimmed("someone", "fee.dor")).toBe(false);
    expect(dimmed("unlisted", "fee.dor")).toBe(false);
    expect(dimmed("dag", "fee.transfers")).toBe(false);
    expect(dimmed("dag", "fee.dor")).toBe(true);
    for (const pipe of [...layoutPlant(nets).pipes.keys()]) {
      expect(dimmed("all", pipe)).toBe(false);
      expect(dimmed(null, pipe)).toBe(false);
      if (pipe.slice(0, 4) !== "fee.") expect(dimmed("dor", pipe)).toBe(false);
    }
  });
  it("a pipe picks as its subject: headers the deck, valve runs their valve, drops and fee lines themselves", () => {
    expect(pipeSubject("mint.header")).toBe("deck");
    expect(pipeSubject("burn.header")).toBe("deck");
    expect(pipeSubject("lock.treasury")).toBe("valve.treasury");
    expect(pipeSubject("payout.foundation")).toBe("valve.foundation");
    expect(pipeSubject("drop.delegators")).toBe("drop.delegators");
    expect(pipeSubject("fee.dor")).toBe("fee.dor");
  });
  it("roundPath turns each corner as a curve that leaves and rejoins the straight runs, ends kept", () => {
    const path: [number, number, number][] = [[0, 0, 0], [10, 0, 0], [10, -10, 0]];
    const r = roundPath(path);
    expect(r[0]).toEqual([0, 0, 0]);
    expect(r.at(-1)).toEqual([10, -10, 0]);
    expect(r).toContainEqual([10 - PIPE_BEND, 0, 0]); // leaves the run a bend before the corner
    expect(r).toContainEqual([10, -PIPE_BEND, 0]); // joins the next a bend after it
    expect(r).not.toContainEqual([10, 0, 0]); // the sharp corner itself is gone
    // No step turns sharply: consecutive directions differ a little each.
    for (let i = 2; i < r.length; i++) {
      const a = [r[i - 1][0] - r[i - 2][0], r[i - 1][1] - r[i - 2][1]], b = [r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]];
      const cos = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]));
      expect(cos).toBeGreaterThan(0.95);
    }
    expect(polyline(r).len).toBeLessThan(polyline(path).len); // a bend cuts the corner
  });
  it("roundPath never takes more than half of a short run, and keeps a straight-through point", () => {
    const short = roundPath([[0, 0, 0], [0.4, 0, 0], [0.4, 5, 0]]);
    expect(short).toContainEqual([0.2, 0, 0]);
    expect(roundPath([[0, 0, 0], [1, 0, 0], [2, 0, 0]])).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
    expect(roundPath([[0, 0, 0], [1, 0, 0]])).toEqual([[0, 0, 0], [1, 0, 0]]);
  });
  it("a mint drop's bead leaves the Input, runs the header and turns down its own drop", () => {
    const L = layoutPlant(["dor"]);
    const header = L.pipes.get("mint.header")!;
    for (const c of ["protocol", "stardust", "validators", "delegators"] as const) {
      const ride = L.beadPaths.get(`drop.${c}`)!, own = L.pipes.get(`drop.${c}`)!;
      expect(ride[0]).toEqual(header[0]);
      // A drop into a liquid tank falls on through its funnel to the rim (the delegators' drop parts first).
      const o = own.at(-1)!;
      expect(ride.at(-1)).toEqual(c === "delegators" ? o : [o[0], o[1] - POUR, o[2]]);
    }
    // The header stops where its last drop's bend begins: the validators' drop curves out of it.
    const last = L.pipes.get("drop.validators")!;
    expect(header.at(-1)![0]).toBe(last[0][0]);
    expect(last[0][0]).toBeLessThan(last[1][0]);
    expect(L.tees.some((t) => t.pipe === "drop.validators")).toBe(false);
  });
  it("a drop the header carries on past leaves through a tee — the delegators' too, in the wide plant — and so does each staked stub", () => {
    const L = layoutPlant(["dor"]);
    for (const c of ["protocol", "stardust", "delegators"] as const) {
      const own = L.pipes.get(`drop.${c}`)!;
      const tee = L.tees.find((t) => t.pipe === `drop.${c}` && t.at[1] === own[0][1] && !t.serves && t.run[0] === 1 && t.branch[1] === -1)!;
      expect(tee.at).toEqual(own[0]); // the drawn drop starts at the junction
      expect(tee.run).toEqual([1, 0, 0]);
    }
    // The header leaves Issued sideways: no feed, so no tee of its own.
    expect(L.tees.find((t) => t.pipe === "mint.header")).toBeUndefined();
    const stubTees = L.tees.filter((t) => t.serves);
    expect(stubTees.map((t) => t.serves![0]).sort()).toEqual(L.tanks.filter((t) => t.plane === "staked").map((t) => t.id).sort());
    for (const t of L.tees) expect(Math.hypot(...t.branch)).toBe(1);
  });
  it("a fee line's bead runs up its riser and along the collector — on the phone to the tee and up into Removed, on the wide plant straight on into its side", () => {
    for (const arr of ["wide", "tall"] as const) {
      const L = layoutPlant(["dor"], arr);
      const neck = L.pipes.get("burn.header")!;
      for (const id of ["fee.dor", "fee.transfers", communityLine("fee.dor")] as const) {
        const ride = L.beadPaths.get(id)!, all = L.pipes.get(id)!;
        // The wide transfers riser's drawn end is its elbow's leg: its ride turns at the corner.
        const own = arr === "wide" && id === "fee.transfers" ? all.slice(0, -1) : all;
        expect(ride.slice(0, own.length - 1)).toEqual(own.slice(0, -1));
        // Onto the collector's axis at its own x, then along it to the way out.
        expect(ride[own.length - 1]).toEqual([own.at(-1)![0], neck[0][1], neck[0][2]]);
        expect(ride.at(-1)).toEqual(neck.at(-1));
        if (arr === "tall") expect(ride.at(-2)).toEqual(neck[0]);
      }
    }
  });
  it("nearPoint takes two points within a millionth of a unit as one place, and no further", () => {
    expect(nearPoint([1, 2, 3], [1, 2, 3])).toBe(true);
    expect(nearPoint([1, 2, 3], [1 + 4e-7, 2, 3 - 4e-7])).toBe(true);
    expect(nearPoint([1, 2, 3], [1, 2 + 2e-6, 3])).toBe(false);
  });
  it("isBracketId tells a bracket from a part, by the bracket table rather than a spelling", () => {
    for (const b of Object.keys(PARTS_OF) as BracketId[]) expect(isBracketId(b)).toBe(true);
    for (const id of ["deck", "team", "exchanges", "metagraphs", "community", "locked"] as const) expect(isBracketId(id)).toBe(true);
    expect(isBracketId("bridge" as PlantId)).toBe(false);
    for (const id of ["liq.treasury", "stk.treasury", "drop.protocol", "fee.dor", "fee.transfers", "valve.foundation"] as const) expect(isBracketId(id)).toBe(false);
  });
  it("Team is no holder, nor Locked: every id is a subject but theirs (2026-12-07)", () => {
    expect(isPlantSubject("team")).toBe(false);
    // Locked is a holder again (2026-12-11: "treat it again like any other container").
    for (const id of ["deck", "exchanges", "community", "metagraphs", "locked", "liq.treasury", "liq.bridge", "stk.foundation", "fee.dor"] as const) expect(isPlantSubject(id)).toBe(true);
  });
  it("holderOf: a container, else a group or Locked (2026-12-11) — never the deck or its lines, never Team alone", () => {
    expect(holderOf("team", "liq.foundation")).toBe("liq.foundation");
    expect(holderOf("community", null)).toBe("community");
    expect(holderOf("locked", null)).toBe("locked");
    expect(holderOf("team", null)).toBeNull();
    expect(holderOf("deck", null)).toBeNull();
    expect(holderOf("deck", "fee.dor")).toBeNull();
    expect(holderOf(null, null)).toBeNull();
  });
});

describe("the id grammar: family.tail", () => {
  it("familyOf is the part before the first dot, \"\" for a bracket", () => {
    expect(familyOf("liq.treasury")).toBe("liq");
    expect(familyOf("fee.ded")).toBe("fee");
    expect(familyOf("payout.bridge")).toBe("payout");
    expect(familyOf("drop.delegators>stk.community")).toBe("drop");
    expect(familyOf("deck")).toBe("");
  });
  it("tailOf is the part after the first dot, the id itself for a bracket", () => {
    expect(tailOf("liq.treasury")).toBe("treasury");
    expect(tailOf("fee.ded")).toBe("ded");
    expect(tailOf("drop.protocol")).toBe("protocol");
    expect(tailOf("community")).toBe("community");
  });
});

describe("tankOnStage", () => {
  it("a tank with no reading source is off the stage; one being read stands", () => {
    expect(tankOnStage("liq.exchanges", undefined)).toBe(false);
    expect(tankOnStage("stk.metagraphs", null)).toBe(true);
    expect(tankOnStage("liq.exchanges", null)).toBe(true);
  });
  it("a staked tank at a measured zero leaves the stage; a liquid tank or Locked at zero keeps its plate", () => {
    expect(tankOnStage("stk.metagraphs", 0)).toBe(false);
    expect(tankOnStage("stk.metagraphs", 0.001)).toBe(true);
    expect(tankOnStage("liq.exchanges", 0)).toBe(true);
    expect(tankOnStage("locked", 0)).toBe(true);
  });
});

describe("valveTankOf", () => {
  it("a valve pair serves its group's staked tank; nothing else is a valve", () => {
    expect(valveTankOf("valve.metagraphs")).toBe("stk.metagraphs");
    expect(valveTankOf(pipeSubject("lock.treasury"))).toBe("stk.treasury");
    expect(valveTankOf(pipeSubject("payout.foundation"))).toBe("stk.foundation");
    for (const id of ["stk.foundation", "liq.bridge", "fee.dor", "team"] as PlantId[]) expect(valveTankOf(id)).toBeNull();
  });
});

describe("a fee line's Community variant", () => {
  it("every listed network has a second path from Community, on the same lane to the same end", () => {
    const L = layoutPlant(["dor", "ded"]);
    for (const n of ["dor", "ded"]) {
      const base = L.pipes.get(`fee.${n}`)!, alt = L.pipes.get(communityLine(`fee.${n}`))!;
      // Its own port on Community's top, right of the transfers' line, inside the tank.
      const com = L.anchors.get("liq.community")!;
      expect(alt[0][0]).toBeGreaterThan(L.pipes.get("fee.transfers")![0][0]);
      expect(alt[0][0] - com[0]).toBeLessThan(TANK_SIZE.w / 2);
      expect(alt[0][1]).toBe(com[1] - FEE_DIP);
      // Into the same collector, and its beads end where the network's own do.
      expect(alt.at(-1)![1]).toBe(base.at(-1)![1]);
      expect(L.beadPaths.get(communityLine(`fee.${n}`))!.at(-1)).toEqual(L.beadPaths.get(`fee.${n}`)!.at(-1));
      expect(isCommunityLine(communityLine(`fee.${n}`))).toBe(true);
      expect(pipeSubject(communityLine(`fee.${n}`))).toBe(`fee.${n}`);
    }
    expect(isCommunityLine("fee.dor")).toBe(false);
  });
  it("the transfers line has no variant", () => {
    const L = layoutPlant(["dor"]);
    expect(L.pipes.has("fee.transfers.community")).toBe(false);
  });
});

describe("a container's pipes", () => {
  it("pipeTanks names the tanks a pipe starts or ends on", () => {
    expect(pipeTanks("drop.protocol")).toEqual(["liq.treasury"]);
    expect(pipeTanks("drop.stardust")).toEqual(["liq.stardust"]);
    expect(pipeTanks("drop.validators")).toEqual(["liq.community"]);
    expect(pipeTanks("drop.delegators")).toContain("stk.community");
    expect(pipeTanks("drop.delegators").every((t) => t.startsWith("stk."))).toBe(true);
    expect(pipeTanks("fee.dor")).toEqual(["liq.metagraphs"]);
    expect(pipeTanks("fee.transfers")).toEqual(["liq.community"]);
    expect(pipeTanks(communityLine("fee.dor"))).toEqual(["liq.community"]);
    expect(pipeTanks("lock.foundation")).toEqual(["liq.foundation", "stk.foundation"]);
    expect(pipeTanks("payout.treasury")).toEqual(["liq.treasury", "stk.treasury"]);
    expect(pipeTanks("burn.header")).toEqual(["liq.community", "liq.metagraphs"]);
    expect(pipeTanks("mint.header")).toContain("liq.treasury");
  });

  it("with no subject every pipe is lit", () => {
    for (const p of ["mint.header", "drop.protocol", "fee.dor", "lock.bridge"] as PipeId[]) expect(pipeLit(p, null)).toBe(true);
  });

  it("a group lights the pipes on its tanks and dims the others", () => {
    expect(pipeLit("fee.dor", "metagraphs")).toBe(true);
    expect(pipeLit("burn.header", "metagraphs")).toBe(true);
    expect(pipeLit("lock.metagraphs", "metagraphs")).toBe(true);
    expect(pipeLit("fee.transfers", "metagraphs")).toBe(false);
    expect(pipeLit("drop.validators", "metagraphs")).toBe(false);
    expect(pipeLit("drop.validators", "community")).toBe(true);
    expect(pipeLit("fee.transfers", "community")).toBe(true);
    expect(pipeLit("fee.dor", "community")).toBe(false);
    expect(pipeLit("drop.protocol", "exchanges")).toBe(false);
    // Exchanges has no staked tank, so the delegators' drop is never its.
    expect(pipeLit("drop.delegators", "exchanges")).toBe(false);
  });

  it("a container lights the pipes on its liquid tank and its stake, not its neighbours'", () => {
    expect(pipeLit("drop.protocol", "liq.treasury")).toBe(true);
    expect(pipeLit("mint.header", "liq.treasury")).toBe(true);
    expect(pipeLit("lock.treasury", "liq.treasury")).toBe(true);
    expect(pipeLit("drop.delegators", "liq.treasury")).toBe(true);
    expect(pipeLit("drop.stardust", "liq.treasury")).toBe(false);
    expect(pipeLit("lock.stardust", "liq.treasury")).toBe(false);
    expect(pipeLit("fee.dor", "liq.treasury")).toBe(false);
  });

  it("a deck line lights itself alone, and the deck its own lines", () => {
    expect(pipeLit("fee.dor", "fee.dor")).toBe(true);
    expect(pipeLit(communityLine("fee.dor"), "fee.dor")).toBe(true);
    expect(pipeLit("fee.transfers", "fee.dor")).toBe(false);
    expect(pipeLit("drop.protocol", "deck")).toBe(true);
    expect(pipeLit("lock.foundation", "deck")).toBe(false);
  });

  it("tankOfSubject: a group's tanks, a container's liquid tank and its stake", () => {
    expect(tankOfSubject("liq.metagraphs", "metagraphs")).toBe(true);
    expect(tankOfSubject("stk.metagraphs", "metagraphs")).toBe(true);
    expect(tankOfSubject("liq.community", "metagraphs")).toBe(false);
    expect(tankOfSubject("liq.treasury", "liq.treasury")).toBe(true);
    expect(tankOfSubject("stk.treasury", "liq.treasury")).toBe(true);
    expect(tankOfSubject("liq.stardust", "liq.treasury")).toBe(false);
    expect(tankOfSubject("liq.treasury", null)).toBe(false);
  });

  it("a fee line lights the tank it leaves, its own runs and the fees' header into Removed, and no other fee line", () => {
    expect(tankOfSubject("liq.metagraphs", "fee.dor")).toBe(true);
    expect(tankOfSubject("liq.community", "fee.dor")).toBe(false);
    expect(tankOfSubject("liq.community", "fee.transfers")).toBe(true);
    expect(tankOfSubject("liq.metagraphs", "fee.transfers")).toBe(false);
    expect(pipeLit("fee.dor", "fee.dor")).toBe(true);
    expect(pipeLit(communityLine("fee.dor"), "fee.dor")).toBe(true);
    expect(pipeLit("burn.header", "fee.dor")).toBe(true);
    expect(pipeLit("fee.ded", "fee.dor")).toBe(false);
    expect(pipeLit("fee.transfers", "fee.dor")).toBe(false);
    expect(pipeLit("lock.metagraphs", "fee.dor")).toBe(false);
    expect(pipeLit("mint.header", "fee.dor")).toBe(false);
  });

  it("a pipe on a tank that does not stand is not that subject's", () => {
    const noStake = (t: PartId) => !t.startsWith("stk.");
    expect(pipeLit("drop.delegators", "metagraphs", noStake)).toBe(false);
    expect(pipeLit("lock.metagraphs", "metagraphs", noStake)).toBe(true);
    expect(pipeLit("drop.validators", "community", noStake)).toBe(true);
  });
});

describe("the columns' order and the mint header's pieces", () => {
  const L = layoutPlant(["dor"]);
  const x = (id: string) => L.tanks.find((t: TankSlot) => t.id === id)!.x;

  it("the order: Team's three, Community, Metagraphs, then the stack past Output with no pipe over it — the Bridge on Exchanges' column", () => {
    expect(x("liq.stardust")).toBeLessThan(x("liq.foundation"));
    expect(x("liq.foundation")).toBeLessThan(x("liq.community"));
    expect(x("liq.community")).toBeLessThan(x("liq.metagraphs"));
    expect(x("liq.metagraphs")).toBeLessThan(x("liq.exchanges"));
    // The Bridge takes no mint and pays no fee (2026-12-11): it stands in the stack, over Exchanges.
    expect(x("liq.bridge")).toBe(x("liq.exchanges"));
    // Output's port ends left of the stack, and no deck pipe reaches past it.
    const out = L.terminals.find((t) => t.id === "io.out")!;
    const edge = x("liq.exchanges") - TANK_SIZE.w / 2;
    expect(out.at[0] + IO_PORT.r).toBeLessThan(edge);
    for (const [id, path] of L.pipes) {
      if (!/^(mint|burn|drop|fee)\./.test(id)) continue;
      for (const pt of path) expect(pt[0]).toBeLessThan(edge);
    }
  });

  it("the mint header is cut at every drop, and a piece serves only the drops beyond it", () => {
    const head = L.pieces.filter((p) => p.pipe === "mint.header");
    expect(head).toHaveLength(4);
    for (let i = 1; i < head.length; i++) expect(head[i].run[0]).toEqual(head[i - 1].run[1]);
    expect(head[0].run[0]).toEqual(L.pipes.get("mint.header")![0]);
    expect(head.at(-1)!.run[1]).toEqual(L.pipes.get("mint.header")!.at(-1));
    // The delegators' drop leaves first: only the first piece carries the staked tanks' mint.
    expect(head[0].serves).toContain("stk.foundation");
    expect(head[1].serves).not.toContain("stk.foundation");
    expect(head[1].serves).toContain("liq.treasury");
    expect(head[2].serves).not.toContain("liq.treasury");
    expect(head[2].serves).toContain("liq.stardust");
    expect(head.at(-1)!.serves).toEqual(["liq.community"]);
  });
});

describe("the tall arrangement (a phone)", () => {
  const nets = ["dor", "ded", "pacaswap"];
  const W = layoutPlant(nets), T = layoutPlant(nets, "tall");
  const slot = (L: PlantLayout, id: string) => L.tanks.find((t) => t.id === id)!;

  it("a phone takes the tall plant, every other tier the wide one, and wide is the default", () => {
    expect(plantArrangement("phone")).toBe("tall");
    expect(plantArrangement("tablet")).toBe("wide");
    expect(plantArrangement("desktop")).toBe("wide");
    expect(W.arrangement).toBe("wide");
    expect(T.arrangement).toBe("tall");
  });
  it("it is the same plant: the same tanks, pipes, anchors, branches and terminals by id", () => {
    expect(T.tanks.map((t) => t.id)).toEqual(W.tanks.map((t) => t.id));
    expect([...T.pipes.keys()].sort()).toEqual([...W.pipes.keys()].sort());
    expect([...T.anchors.keys()].sort()).toEqual([...W.anchors.keys()].sort());
    expect(T.branches.get("drop.delegators")!.map((b) => b.ride).sort()).toEqual(W.branches.get("drop.delegators")!.map((b) => b.ride).sort());
    expect(T.terminals.map((t) => t.id)).toEqual(W.terminals.map((t) => t.id));
    // The same names: one sign per column of the wide plant, one per row of the tall one.
    expect(T.signs.map((s) => s.name).sort()).toEqual(W.signs.map((s) => s.name).sort());
  });
  it("Team's containers stand well apart: more than a tank's height and a third again between rows", () => {
    expect(slot(T, "liq.treasury").y - slot(T, "liq.stardust").y).toBeGreaterThan(TANK_SIZE.h * 1.4);
  });
  it("one row per container: its liquid tank on the left, its staked tank (where it stakes) beside it at the same height", () => {
    for (const t of T.tanks.filter((x) => x.plane === "liquid")) {
      if (t.id === "liq.exchanges" || t.id === "liq.bridge") { expect(T.tanks.some((x) => (x.id as string) === t.id.replace("liq.", "stk."))).toBe(false); continue; }
      expect(t.x).toBe(slot(T, "liq.treasury").x);
      const s = slot(T, t.id.replace("liq.", "stk."));
      expect(s.y).toBe(t.y);
      expect(s.x - s.w / 2).toBeGreaterThan(t.x + t.w / 2);
    }
    const rows = T.tanks.filter((x) => x.plane === "liquid").sort((a, b) => b.y - a.y).map((x) => x.id);
    // The flow's rows, then the stack's one row (the Bridge and Exchanges beside Locked — its own test).
    expect(rows.slice(0, 5)).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "liq.community", "liq.metagraphs"]);
    expect(rows.slice(5).sort()).toEqual(["liq.bridge", "liq.exchanges"]);
    // No row overlaps the next, and the lowest row stands on the floor.
    const ys = [...new Set(T.tanks.map((t) => t.y))].sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(TANK_SIZE.h + TANK_BASE.h);
    expect(ys[0]).toBe(0);
  });
  it("every network's fee line runs straight and level from the Metagraphs tank's side to the collector", () => {
    const met = slot(T, "liq.metagraphs");
    for (const id of nets.map((n) => `fee.${n}` as const)) {
      const run = T.pipes.get(id)!;
      expect(run[0][0]).toBe(met.x + met.w / 2);
      expect(run[0][1]).toBeGreaterThan(met.y);
      expect(run[0][1]).toBeLessThan(met.y + met.h);
      expect(run[1][1]).toBe(run[0][1]); // level to its riser
      expect(run.at(-1)![0]).toBe(run.at(-2)![0]); // straight up into the collector
    }
    // Each on its own lane.
    const lanes = [...T.pipes].filter(([id]) => id.startsWith("fee.") && !isCommunityLine(id)).map(([, run]) => run.at(-2)![1]);
    expect(new Set(lanes).size).toBe(lanes.length);
  });
  it("Removed stands top right, level with Issued, over the collector; each lane rises on its own and they meet only there", () => {
    const out = T.terminals.find((t) => t.id === "io.out")!, mint = T.terminals.find((t) => t.id === "io.in")!, stk = slot(T, "stk.treasury");
    expect(out.at[1]).toBe(mint.at[1]);
    expect(out.at[0]).toBeGreaterThan(stk.x + stk.w / 2);
    const neck = T.pipes.get("burn.header")!;
    // The collector stands by the top row, right of the staked column (the risers', below); the neck
    // rises into the port's bottom.
    expect(neck[0][1]).toBeGreaterThan(stk.y + stk.h / 2);
    expect(neck.at(-1)).toEqual([out.at[0], out.at[1] - IO_PORT.r, out.at[2]]);
    const fees = [...T.pipes].filter(([id]) => id.startsWith("fee.") && !isCommunityLine(id)).map(([, run]) => run);
    // Every riser stands outside the staked column, each on its own x.
    const risers = fees.map((run) => run.at(-1)![0]);
    expect(Math.min(...risers)).toBeGreaterThan(stk.x + stk.w / 2);
    expect(new Set(risers).size).toBe(risers.length);
    // The lowest lane rises furthest out, so none crosses another.
    const byRiser = [...fees].sort((a, b) => a.at(-1)![0] - b.at(-1)![0]);
    for (let i = 1; i < byRiser.length; i++) expect(byRiser[i].at(-2)![1]).toBeLessThan(byRiser[i - 1].at(-2)![1]);
    // A fee bead rides its lane, the collector and the neck, into the terminal.
    expect(T.beadPaths.get("fee.dor")!.at(-1)).toEqual(neck.at(-1));
  });
  it("Community's lines leave its side and come down the channel onto their lane, nested: further right is higher", () => {
    const com = slot(T, "liq.community");
    const via = ["fee.transfers" as const, ...nets.map((n) => communityLine(`fee.${n}`))].map((id) => T.pipes.get(id)!);
    for (const run of via) {
      expect(run[0][0]).toBe(com.x + com.w / 2);
      expect(run[0][1]).toBeGreaterThan(com.y);
      expect(run[1][1]).toBe(run[0][1]);
      expect(run[2][0]).toBe(run[1][0]); // straight down
      expect(run.at(-1)![1]).toBe(T.pipes.get("fee.dor")!.at(-1)![1]); // into the collector
    }
    const byX = [...via].sort((a, b) => a[1][0] - b[1][0]);
    for (let i = 1; i < byX.length; i++) {
      expect(byX[i][0][1]).toBeGreaterThan(byX[i - 1][0][1]);
      expect(byX[i][2][1]).toBeGreaterThan(byX[i - 1][2][1]);
    }
    // A network's Community variant joins that network's own lane.
    for (const n of nets) expect(T.pipes.get(communityLine(`fee.${n}`))![2][1]).toBe(T.pipes.get(`fee.${n}`)![0][1]);
    // Under Community's valve runs, so none is crossed.
    expect(Math.max(...via.map((r) => r[0][1]))).toBeLessThan(T.pipes.get("lock.community")![0][1]);
  });
  it("a row has ONE level staking pipe between its tanks, and an unstake rides it back", () => {
    for (const t of T.tanks.filter((x) => x.plane === "liquid" && !inStack(x.id))) {
      const name = t.id.slice(4), s = slot(T, `stk.${name}`);
      const lock = T.pipes.get(`lock.${name}` as PipeId)!;
      expect(lock).toEqual([[t.x + t.w / 2, lock[0][1], t.z], [s.x - s.w / 2, lock[0][1], s.z]]);
      expect(T.pipes.has(`payout.${name}` as PipeId)).toBe(false);
      expect(T.reverse.get(`payout.${name}` as PipeId)).toBe(`lock.${name}`);
    }
  });
  it("the mint header runs down outside the liquid column and each drop turns in to its tank's side", () => {
    const head = T.pipes.get("mint.header")!, mint = T.terminals.find((t) => t.id === "io.in")!;
    expect(head[0]).toEqual([mint.at[0], mint.at[1] - IO_PORT.r, mint.at[2]]);
    expect(head[1][0]).toBe(head[0][0]);
    for (const [c, tank] of [["protocol", "liq.treasury"], ["stardust", "liq.stardust"], ["validators", "liq.community"]] as const) {
      const t = slot(T, tank), end = T.pipes.get(`drop.${c}`)!.at(-1)!;
      expect(end[0]).toBe(t.x - t.w / 2);
      expect(end[1]).toBeGreaterThan(t.y);
      expect(end[1]).toBeLessThan(t.y + t.h);
      expect(T.beadPaths.get(`drop.${c}`)![0]).toEqual(head[0]);
      expect(T.beadPaths.get(`drop.${c}`)!.at(-1)).toEqual(end);
    }
    expect(head[0][0]).toBeLessThan(slot(T, "liq.treasury").x - TANK_SIZE.w / 2);
    // The header's pieces run end to end, and the first serves every tank a drop on it reaches.
    const cut = T.pieces.filter((p) => p.pipe === "mint.header");
    expect(cut[0].run[0]).toEqual(head[0]);
    expect(cut.at(-1)!.run[1]).toEqual(head[1]);
    for (let i = 1; i < cut.length; i++) expect(cut[i].run[0]).toEqual(cut[i - 1].run[1]);
    expect([...cut[0].serves].sort()).toEqual(["liq.community", "liq.stardust", "liq.treasury"]);
    expect(cut.at(-1)!.serves).toEqual(["liq.community"]);
  });
  it("the delegators' bead parts down the staked column: one ride per staked tank, ending in that tank's side", () => {
    const drop = T.pipes.get("drop.delegators")!;
    for (const b of T.branches.get("drop.delegators")!) {
      const s = slot(T, b.to);
      expect(b.path.slice(0, drop.length)).toEqual(drop);
      expect(b.path.at(-1)![0]).toBeLessThan(s.x);
      expect(Math.hypot(b.path.at(-1)![0] - s.x, b.path.at(-1)![2] - s.z)).toBeCloseTo(s.w / 2, 9); // on the round wall
      expect(b.path.at(-1)![1]).toBeGreaterThan(s.y);
      expect(b.path.at(-1)![1]).toBeLessThan(s.y + s.h);
      // A stub and a tee serve each tank.
      expect(T.stubs.some((st) => st.serves.length === 1 && st.serves[0] === b.to)).toBe(true);
      expect(T.tees.some((te) => te.pipe === "drop.delegators" && te.serves?.[0] === b.to)).toBe(true);
      // No ride doubles back on a point.
      for (let i = 1; i < b.path.length; i++) expect(b.path[i]).not.toEqual(b.path[i - 1]);
    }
    // Down the channel, between the columns and behind the valve runs.
    expect(drop.at(-1)![0]).toBeGreaterThan(slot(T, "liq.treasury").x + TANK_SIZE.w / 2);
    expect(drop.at(-1)![0]).toBeLessThan(slot(T, "stk.treasury").x - TANK_SIZE.w / 2);
    expect(drop.at(-1)![2]).toBeLessThan(T.pipes.get("lock.treasury")![0][2]);
  });
  it("the tall plant names no column: a flow row's name stands in the scene beside its liquid tank, set against the mint's drops", () => {
    // The circles stand over the top tanks, clear of their rims.
    const top = slot(T, "liq.treasury").y + TANK_SIZE.h;
    for (const t of T.terminals) expect(t.at[1] - IO_PORT.r).toBeGreaterThan(top);
    const headX = T.pipes.get("mint.header")![0][0];
    const beside = T.signs.filter((s) => s.align === "right");
    expect(beside.map((s) => s.name)).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "community", "metagraphs"]);
    for (const s of beside) {
      const t = slot(T, signTank(s.name));
      expect(s.at[1]).toBe(t.y + t.h / 2);
      expect(s.at[0]).toBeLessThan(headX);
    }
    expect(signTank("community")).toBe("liq.community");
    expect(signTank("liq.bridge")).toBe("liq.bridge");
    expect(signTank("locked")).toBe("locked");
  });
  it("the wide plant's signs: a name under each column's staked tags — Team's containers by their own names — and no row word", () => {
    expect(W.signs.map((s) => s.name)).toEqual(["liq.treasury", "liq.stardust", "liq.foundation", "liq.bridge", "exchanges", "community", "metagraphs", "locked"]);
    const floor = Math.min(...W.tanks.map((t) => t.y - TANK_BASE.h));
    for (const s of W.signs) {
      const liq = s.name === "locked" ? "locked" : s.name.startsWith("liq.") ? s.name : `liq.${s.name}`;
      const own = W.tanks.find((t) => t.id === liq)!;
      // A stacked tank's sign hangs under its OWN tank's tag (the Bridge's over Exchanges, Exchanges' over
      // Locked); every other under the staked row's.
      expect(s.at[1]).toBeCloseTo((s.name === "exchanges" || s.name === "liq.bridge" ? own.y - TANK_BASE.h : floor) - TAG.gap - TAG.h - SIGN_PLACE.drop);
      expect(s.at[0]).toBe(own.x);
    }
  });
  it("a wide column whose staked tank can leave the stage names a place under the staked header; the stack's signs none", () => {
    for (const s of W.signs) {
      const t = s.name === "locked" ? null : (s.name.startsWith("liq.") ? s.name.slice(4) : s.name);
      if (t != null && (STAKING_TANKS as readonly string[]).includes(t)) {
        expect(s.bare?.tank).toBe(`stk.${t}`);
        expect(s.bare!.at).toEqual([s.at[0], STAKED_HEADER_Y - SIGN_PLACE.bare, s.at[2]]);
        // Nearer its liquid tank than the staked row's place, and under the header, never on it.
        expect(s.bare!.at[1]).toBeGreaterThan(s.at[1]);
        expect(s.bare!.at[1]).toBeLessThan(STAKED_HEADER_Y);
      } else expect(s.bare).toBeUndefined();
    }
    for (const s of T.signs) expect(s.bare).toBeUndefined();
  });
  it("a pipe meets a tank's face at its middle, else at SIDE_PORT's low or high (the phone's sides)", () => {
    expect(SIDE_PORT.low).toBeLessThan(SIDE_PORT.mid);
    expect(SIDE_PORT.mid).toBeLessThan(SIDE_PORT.high);
    const many = Array.from({ length: 12 }, (_, i) => `net${i}`) as never[];
    for (const nets of [["dor", "ded"] as never[], many]) {
      const L = layoutPlant(nets, "tall");
      const at = (id: string, f: number) => { const t = L.tanks.find((x) => x.id === id)!; return t.y + t.h * f; };
      for (const t of L.tanks.filter((x) => x.plane === "liquid")) {
        const name = t.id.slice(4);
        // The staking pipe on the middle of both tanks' sides.
        const lock = L.pipes.get(`lock.${name}` as PipeId);
        if (lock) expect(lock[0][1]).toBeCloseTo(at(t.id, SIDE_PORT.mid), 9);
      }
      // A staked stub enters high.
      for (const st of L.stubs.filter((x) => x.run[0][1] === x.run[1][1])) {
        const t = L.tanks.find((x) => x.id === st.serves[0])!;
        expect(st.run[0][1]).toBeCloseTo(at(t.id, SIDE_PORT.high), 9);
      }
      // Community's fee lines leave low: the transfers' at SIDE_PORT.low, the rest under it, all well
      // under the staking pipe.
      const tr = L.pipes.get("fee.transfers")![0][1];
      expect(tr).toBeCloseTo(at("liq.community", SIDE_PORT.low), 9);
      const ly = L.pipes.get("lock.community")![0][1];
      for (const [id, run] of L.pipes) if (isCommunityLine(id)) {
        expect(run[0][1]).toBeLessThan(tr);
        expect(run[0][1]).toBeGreaterThan(L.tanks.find((x) => x.id === "liq.community")!.y);
      }
      expect(tr).toBeLessThan(ly - 3 * FITTING_R);
    }
  });
  it("each staked tank's lock stands beside it, its top just under the rim, clear of its neighbours", () => {
    for (const [L, size, gap] of [[W, LOCK_MARK.size, LOCK_MARK.gap], [T, LOCK_MARK.sizeTall, LOCK_MARK.gapTall]] as const) {
      const staked = L.tanks.filter((t) => t.plane === "staked");
      expect([...L.locks.keys()].sort()).toEqual(staked.map((t) => t.id).sort());
      expect(L.lockSize).toBe(size);
      for (const t of staked) {
        const at = L.locks.get(t.id)!;
        expect(at[0] - size / 2).toBeCloseTo(t.x + (t.w / 2) * TANK_BASE.band + gap, 9);
        expect(at[1] + size / 2).toBeCloseTo(t.y + t.h - LOCK_MARK.top, 9);
        expect(at[1] - size / 2).toBeGreaterThan(t.y + t.h / 2 - size / 2);
        // Clear of every other rim band on its row (the wide plant's next column, staking or not) —
        // the lock stands up by the rims, above the wider bases.
        expect(at[1] - size / 2).toBeGreaterThan(t.y + TANK_BASE.h);
        for (const u of L.tanks) if (u !== t && u.plane === t.plane) {
          const lo = u.x - (u.w / 2) * TANK_BASE.band, hi = u.x + (u.w / 2) * TANK_BASE.band;
          expect(at[0] + size / 2 <= lo || at[0] - size / 2 >= hi).toBe(true);
        }
      }
    }
    // On the phone, short of the first fee riser.
    const risers = [...T.pipes].filter(([id]) => id.startsWith("fee.") && !isCommunityLine(id)).map(([, run]) => run.at(-1)![0]);
    for (const at of T.locks.values()) expect(at[0] + LOCK_MARK.sizeTall / 2).toBeLessThan(Math.min(...risers) - FITTING_R);
  });
  it("each tank's panel hangs a gap under its base's front edge (the row's rule), clear of the staked header; the tall plant's a size up", () => {
    expect([...W.tags.keys()].sort()).toEqual(W.tanks.map((t) => t.id).sort());
    expect(TAG.gap).toBeGreaterThan(0);
    for (const t of W.tanks) expect(W.tags.get(t.id)).toEqual([t.x, t.y - TANK_BASE.h - TAG.gap, t.z + (t.w / 2) * TANK_BASE.over]);
    // The tall plant hangs one too, a size up, clear of the next row's tank.
    const T = layoutPlant([], "tall");
    expect([...T.tags.keys()].sort()).toEqual(T.tanks.map((t) => t.id).sort());
    expect(W.tagH).toBe(TAG.h);
    expect(T.tagH).toBe(TAG.hTall);
    expect(W.tagW).toBe(1);
    expect(T.tagW).toBe(TAG.wTall);
    expect(T.tagH * T.tagType).toBeGreaterThan(W.tagH * W.tagType);
    for (const t of T.tanks) {
      // Hung a gap under its base's front edge, clear of its own base's far edge seen from below.
      expect(T.tags.get(t.id)![1]).toBeCloseTo(t.y - TANK_BASE.h - TAG.gapTall, 9);
      const below = T.tanks.filter((u) => u.x === t.x && u.y < t.y);
      for (const u of below) expect(T.tags.get(t.id)![1] - T.tagH).toBeGreaterThan(u.y + u.h + 0.2);
    }
    // A liquid tank's tag stands above the staked row's header pipe (its top plus the tube's radius).
    for (const t of W.tanks) if (t.plane === "liquid") expect(W.tags.get(t.id)![1] - TAG.h).toBeGreaterThan(STAKED_HEADER_Y + 0.3);
  });
});

describe("the deck's two sides", () => {
  const L = layoutPlant(["dor"]);
  it("the mint header and its drops are the Mint's, the fee lines and their collector the Fees', a valve run neither", () => {
    for (const pipe of L.pipes.keys()) {
      const want = pipe === "mint.header" || pipe.startsWith("drop.") ? "in" : pipe === "burn.header" || pipe.startsWith("fee.") ? "out" : null;
      expect(pipeSide(pipe), pipe).toBe(want);
    }
  });
  it("a bead on a drop also runs the mint header, one on a fee line the collector; a header or a valve run names none", () => {
    for (const pipe of L.pipes.keys()) {
      const side = pipeSide(pipe);
      const want = pipe === "mint.header" || pipe === "burn.header" ? null : side === "in" ? "mint.header" : side === "out" ? "burn.header" : null;
      expect(rideHeader(pipe, L.beadPaths), pipe).toBe(want);
      if (want) expect(L.pipes.has(want), want).toBe(true);
    }
    expect(rideHeader("drop.delegators", L.beadPaths)).toBe("mint.header");
    expect(rideHeader("fee.transfers", L.beadPaths)).toBe("burn.header");
    expect(rideHeader("lock.community", L.beadPaths)).toBeNull();
  });
  it("on the tall plant the delegators' beads leave Issued on their own, so they pale no header", () => {
    const T = layoutPlant(["dor"], "tall");
    // Their path is the drop's own pipe, never one that starts along the header.
    expect(T.beadPaths.has("drop.delegators")).toBe(false);
    expect(rideHeader("drop.delegators", T.beadPaths)).toBeNull();
    for (const c of ["protocol", "stardust", "validators"] as const) expect(rideHeader(`drop.${c}`, T.beadPaths), c).toBe("mint.header");
    expect(rideHeader("fee.transfers", T.beadPaths)).toBe("burn.header");
  });
  it("a subject lights the circles its lit pipes reach: a line its own end, a holder each side it touches", () => {
    const ids = [...L.pipes.keys()];
    for (const pipe of ids) {
      const subject = pipeSubject(pipe);
      const t = litTerminals(subject, ids);
      if (pipe.startsWith("drop.")) expect(t, pipe).toEqual({ in: true, out: false });
      if (pipe.startsWith("fee.")) expect(t, pipe).toEqual({ in: false, out: true });
    }
    // Community takes the validators' drop in and pays the transfers' fees out: both circles.
    expect(litTerminals("community", ids)).toEqual({ in: true, out: true });
    // Metagraphs pays fees and, with no stake standing, takes no mint; Exchanges neither — and it has no
    // staked tank, so never. A staked tank that stands takes the delegators' drop, so Issued lights for it.
    const noStake = (t: PartId) => t.slice(0, 4) !== "stk.";
    expect(litTerminals("metagraphs", ids, noStake)).toEqual({ in: false, out: true });
    expect(litTerminals("metagraphs", ids)).toEqual({ in: true, out: true });
    expect(litTerminals("exchanges", ids)).toEqual({ in: false, out: false });
    // The deck's circles are its side rule's; no subject lights none.
    expect(litTerminals("deck", ids)).toEqual({ in: false, out: false });
    expect(litTerminals(null, ids)).toEqual({ in: false, out: false });
  });
  it("under one side only that side's pipes are lit; with no side the whole deck is", () => {
    for (const pipe of L.pipes.keys()) {
      const side = pipeSide(pipe);
      expect(pipeLit(pipe, "deck", () => true, "in"), pipe).toBe(side === "in");
      expect(pipeLit(pipe, "deck", () => true, "out"), pipe).toBe(side === "out");
      if (side != null) expect(pipeLit(pipe, "deck")).toBe(true);
    }
  });
  it("the Mint lights the tanks the mint pays into, the Fees the tanks the fees are paid from; the whole deck lights no tank", () => {
    expect(sideTanks("out")).toEqual(["liq.community", "liq.metagraphs"]);
    for (const t of ["liq.treasury", "liq.stardust", "liq.community", "stk.community", "stk.foundation"] as const) expect(tankOfSubject(t, "deck", "in")).toBe(true);
    for (const t of ["liq.foundation", "liq.bridge", "liq.metagraphs", "liq.exchanges"] as const) expect(tankOfSubject(t, "deck", "in")).toBe(false);
    expect(tankOfSubject("liq.metagraphs", "deck", "out")).toBe(true);
    expect(tankOfSubject("liq.treasury", "deck", "out")).toBe(false);
    expect(tankOfSubject("liq.treasury", "deck")).toBe(false);
    // A side means nothing under any other subject.
    expect(tankOfSubject("liq.treasury", "team", "out")).toBe(true);
    expect(pipeLit("lock.treasury", "team", () => true, "out")).toBe(true);
  });
  it("a staked tank's side lights its staked tank, the delegators' line into it and its one staking pipe, and nothing else", () => {
    expect(tankOfSubject("stk.community", "community", "staked")).toBe(true);
    expect(tankOfSubject("liq.community", "community", "staked")).toBe(false);
    expect(tankOfSubject("stk.metagraphs", "community", "staked")).toBe(false);
    const lit = [...L.pipes.keys()].filter((p) => pipeLit(p, "community", () => true, "staked"));
    expect(lit.sort()).toEqual(["drop.delegators", "lock.community"]);
    // A staked tank off the stage lights no pipe.
    expect(pipeLit("lock.community", "community", () => false, "staked")).toBe(false);
  });
  it("a staking pipe's side lights that pipe and its liquid and staked tanks, and nothing else", () => {
    expect(isHolderSide("valve")).toBe(true);
    expect(isHolderSide("staked")).toBe(true);
    expect(isHolderSide("in")).toBe(false);
    expect(isHolderSide(null)).toBe(false);
    const tanks = L.tanks.map((t) => t.id as PartId).filter((t) => tankOfSubject(t, "community", "valve"));
    expect(tanks.sort()).toEqual(["liq.community", "stk.community"]);
    expect(L.tanks.map((t) => t.id as PartId).filter((t) => tankOfSubject(t, "liq.foundation", "valve")).sort()).toEqual(["liq.foundation", "stk.foundation"]);
    const lit = [...L.pipes.keys()].filter((p) => pipeLit(p, "community", () => true, "valve"));
    expect(lit).toEqual(["lock.community"]);
    expect(pipeLit("lock.community", "community", () => false, "valve")).toBe(false);
  });
  it("a mint line lights itself and the tanks it pays into: a drop its recipient, the delegators' line every staked tank", () => {
    expect(L.tanks.map((t) => t.id as PartId).filter((t) => tankOfSubject(t, "drop.protocol"))).toEqual(["liq.treasury"]);
    expect(L.tanks.map((t) => t.id as PartId).filter((t) => tankOfSubject(t, "drop.delegators")).sort()).toEqual(L.tanks.filter((t) => t.plane === "staked").map((t) => t.id).sort());
    expect([...L.pipes.keys()].filter((p) => pipeLit(p, "drop.delegators"))).toEqual(["drop.delegators"]);
  });
});

describe("elbowSplit", () => {
  it("on the phone every branch from a mainline into a tank is ONE length, liquid and staked alike", () => {
    const L = layoutPlant(["dor"], "tall");
    const lens: number[] = [];
    for (const c of ["protocol", "stardust", "validators"] as const) {
      const p = L.pipes.get(`drop.${c}`)!;
      lens.push(p.at(-1)![0] - p.at(-2)![0]);
    }
    // Each measured to the tank's side as the level camera sees it (a staked stub runs on behind it).
    for (const s of L.stubs) if (s.serves.length === 1 && s.run[0][1] === s.run[1][1]) {
      const t = L.tanks.find((k) => k.id === s.serves[0])!;
      lens.push(t.x - t.w / 2 - s.run[0][0]);
    }
    expect(lens.length).toBeGreaterThan(5);
    for (const l of lens) expect(l).toBeCloseTo(lens[0]);
  });
  it("the path's LAST leg may be all elbow: no straight run is left after it", () => {
    const { runs, elbows } = elbowSplit([[0, 0, 0], [0, 5, 0], [ELBOW_REACH, 5, 0]], ELBOW_REACH);
    expect(elbows).toHaveLength(1);
    expect(elbows[0].a[1]).toBeCloseTo(5 - ELBOW_REACH);
    expect(elbows[0].b).toEqual([ELBOW_REACH, 5, 0]);
    expect(runs).toEqual([[[0, 0, 0], elbows[0].a]]);
  });
  it("the wide plant's transfers riser TURNS into the collector through an elbow, and the collector starts where it ends", () => {
    for (const nets of [[], ["a", "b", "c"]]) {
      const L = layoutPlant(nets);
      const col = L.pieces.filter((c) => c.pipe === "burn.header");
      expect(col).toHaveLength(1);
      // Open where the elbow meets it, closed at Removed's side.
      expect(col[0].elbowed).toBe(true);
      expect(col[0].capped).toBe(true);
      const tr = L.pipes.get("fee.transfers")!;
      const [corner, end] = tr.slice(-2);
      // Up the riser, then level along the collector for exactly the elbow's reach.
      expect(tr[tr.length - 3][0]).toBeCloseTo(corner[0]);
      expect(end[1]).toBeCloseTo(corner[1]);
      expect(end[0] - corner[0]).toBeCloseTo(ELBOW_REACH);
      expect(col[0].run[0]).toEqual(end);
      // The split draws it as one elbow ending on the collector's open start, no stub after it.
      const split = elbowSplit(tr, ELBOW_REACH);
      expect(split.elbows.at(-1)!.b).toEqual(end);
      // Every other riser meets the collector itself, clear of the elbow by a tube's width.
      for (const [id, p] of L.pipes) {
        if (!id.startsWith("fee.") || id === "fee.transfers") continue;
        expect(p.at(-1)![0]).toBeGreaterThan(end[0] + 0.13);
      }
    }
  });
  it("an L becomes two straight runs stopped `reach` short of the corner, and one elbow round it", () => {
    const { runs, elbows } = elbowSplit([[0, 0, 0], [0, 5, 0], [4, 5, 0]], 0.3);
    expect(elbows).toHaveLength(1);
    expect(elbows[0].at).toEqual([0, 5, 0]);
    expect(elbows[0].a[1]).toBeCloseTo(4.7);
    expect(elbows[0].b[0]).toBeCloseTo(0.3);
    expect(runs).toEqual([[[0, 0, 0], elbows[0].a], [elbows[0].b, [4, 5, 0]]]);
  });
  it("a short leg gives each of its corners half of it; a straight-through point or a gentle turn is no corner", () => {
    const { runs, elbows } = elbowSplit([[0, 0, 0], [0, 1, 0], [0.4, 1, 0], [0.4, 3, 0]], 0.3);
    expect(elbows).toHaveLength(2);
    expect(elbows[0].b[0]).toBeCloseTo(0.2);
    expect(elbows[1].a[0]).toBeCloseTo(0.2);
    // The 0.4 leg is all fitting: no straight run between the two elbows.
    expect(runs).toHaveLength(2);
    const straight = elbowSplit([[0, 0, 0], [0, 1, 0], [0, 2, 0]], 0.3);
    expect(straight.elbows).toHaveLength(0);
    expect(straight.runs).toEqual([[[0, 0, 0], [0, 1, 0], [0, 2, 0]]]);
    // A 45° turn (the fee lanes' turn in to Fees) stays a bend of its run, under ELBOW_TURN.
    const gentle = elbowSplit([[0, 0, 0], [0, 4, 0], [3, 4, 0], [5, 6, 0]], 0.3);
    expect(gentle.elbows.map((e) => e.at)).toEqual([[0, 4, 0]]);
    expect(gentle.runs[1]).toEqual([gentle.elbows[0].b, [3, 4, 0], [5, 6, 0]]);
    expect(ELBOW_TURN).toBeGreaterThan(45);
    expect(ELBOW_TURN).toBeLessThan(90);
  });
  it("the plant's fee risers stand at least a tube's width apart and inside their tank's top", () => {
    const L = layoutPlant(Array.from({ length: 11 }, (_, i) => `net${i}`));
    const met = L.tanks.find((t) => t.id === "liq.metagraphs")!;
    const xs = [...L.pipes.entries()].filter(([k]) => k.startsWith("fee.") && !isCommunityLine(k) && k !== "fee.transfers").map(([, v]) => v[0][0]).sort((a, b) => a - b);
    expect(xs).toHaveLength(11);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(0.28);
    for (const x of xs) expect(Math.abs(x - met.x)).toBeLessThan(met.w / 2 - 0.13);
  });
});

describe("rideEnd", () => {
  it("a bead's ride ends in the tank it enters: a drop its recipient, a delegators' ride its staked tank, a stake staked, an unstake liquid", () => {
    expect(rideEnd("drop.protocol")).toBe("liq.treasury");
    expect(rideEnd("drop.validators")).toBe("liq.community");
    expect(rideEnd("drop.delegators>stk.community")).toBe("stk.community");
    expect(rideEnd("lock.foundation")).toBe("stk.foundation");
    expect(rideEnd("payout.foundation")).toBe("liq.foundation");
  });
  it("a ride that ends in no tank answers null: a fee line, a header, the delegators' drop itself", () => {
    expect(rideEnd("fee.transfers")).toBeNull();
    expect(rideEnd("burn.header")).toBeNull();
    expect(rideEnd("mint.header")).toBeNull();
    expect(rideEnd("drop.delegators")).toBeNull();
  });
});

describe("trimAtTees", () => {
  const tee = { at: [0, 0, 0] as Vec3, run: [1, 0, 0] as Vec3, branch: [0, -1, 0] as Vec3 };
  it("a piece along the through direction stops the run's reach short of the junction, at either end", () => {
    expect(trimAtTees([-5, 0, 0], [0, 0, 0], [tee], 0.4, 0.5)).toEqual({ a: [-5, 0, 0], b: [-0.4, 0, 0], cutA: false, cutB: true });
    expect(trimAtTees([0, 0, 0], [5, 0, 0], [tee], 0.4, 0.5)).toEqual({ a: [0.4, 0, 0], b: [5, 0, 0], cutA: true, cutB: false });
  });
  it("a piece that leaves along the branch starts the branch's reach down it; any other piece is left whole", () => {
    expect(trimAtTees([0, 0, 0], [0, -3, 0], [tee], 0.4, 0.5).a).toEqual([0, -0.5, 0]);
    expect(trimAtTees([0, 0, 0], [0, 3, 0], [tee], 0.4, 0.5)).toEqual({ a: [0, 0, 0], b: [0, 3, 0], cutA: false, cutB: false });
    expect(trimAtTees([1, 0, 0], [5, 0, 0], [tee], 0.4, 0.5).cutA).toBe(false);
  });
  it("never more than half the piece, and a zero-length piece is left alone", () => {
    expect(trimAtTees([0, 0, 0], [0.6, 0, 0], [tee], 0.4, 0.5).a).toEqual([0.3, 0, 0]);
    expect(trimAtTees([0, 0, 0], [0, 0, 0], [tee], 0.4, 0.5).cutA).toBe(false);
  });
  it("in both arrangements every drop that leaves through a tee, and every stub, is cut at its fitting", () => {
    for (const L of [layoutPlant(["dor"]), layoutPlant(["dor"], "tall")]) {
      for (const st of L.stubs.filter((x) => x.serves.length === 1)) expect(trimAtTees(st.run[0], st.run[1], L.tees, 0.4, 0.5).cutA).toBe(true);
      const drop = L.pipes.get("drop.protocol")!;
      expect(trimAtTees(drop[0], drop[1], L.tees, 0.4, 0.5).cutA).toBe(true);
    }
  });
});

describe("the plant's arrival order", () => {
  it("wide: columns land left to right, each column's staked tank before its liquid tank", () => {
    const L = layoutPlant(["dor"], "wide");
    const s = entryStarts(L.tanks, "wide");
    // In one column the staked tank lands first, or Locked (the staked row's place), then the liquid
    // tank(s) — the stack's Bridge and Exchanges together, after Locked.
    const rank = (t: { plane: string }) => (t.plane === "staked" ? -1 : t.plane === "liquid" ? 1 : 0);
    const byX = [...L.tanks].sort((a, b) => a.x - b.x || rank(a) - rank(b));
    for (let i = 1; i < byX.length; i++) expect(s.get(byX[i].id)!).toBeGreaterThanOrEqual(s.get(byX[i - 1].id)!);
    for (const t of L.tanks) {
      const pair = L.tanks.find((u) => u !== t && u.plane !== "liquid" && Math.abs(u.x - t.x) < 0.01);
      if (pair && t.plane === "liquid") expect(s.get(t.id)! - s.get(pair.id)!).toBeCloseTo(PLANT_ENTRY_STAG / 2);
    }
    expect(Math.min(...s.values())).toBe(0);
  });
  it("tall: rows land top to bottom", () => {
    const L = layoutPlant(["dor"], "tall");
    const s = entryStarts(L.tanks, "tall");
    const top = L.tanks.reduce((a, b) => (b.y > a.y ? b : a));
    const bottom = L.tanks.reduce((a, b) => (b.y < a.y ? b : a));
    expect(s.get(top.id)!).toBeLessThan(s.get(bottom.id)!);
  });
});

describe("stubStands — a piece of pipe stands with the tanks it reaches", () => {
  const on = (...ids: PlantId[]) => (id: PlantId) => ids.includes(id);
  it("a piece stands while any tank it serves does", () => {
    expect(stubStands({ serves: ["stk.treasury", "stk.stardust"] }, on("stk.stardust"))).toBe(true);
    expect(stubStands({ serves: ["stk.treasury"] }, on())).toBe(false);
    expect(stubStands({ serves: [] }, on("stk.treasury"))).toBe(false);
  });
  it("a filler stands only while the fitting it replaces does not (the header stays one pipe)", () => {
    const filler = { serves: ["stk.stardust"] as PlantId[], unless: ["stk.treasury"] as PlantId[] };
    expect(stubStands(filler, on("stk.stardust"))).toBe(true);
    expect(stubStands(filler, on("stk.stardust", "stk.treasury"))).toBe(false);
  });
  it("a fitting stands only while the line runs on past it to a tank that stands (else the last tank takes a bend)", () => {
    const tee = { serves: ["stk.treasury"] as PlantId[], needs: ["stk.stardust"] as PlantId[] };
    expect(stubStands(tee, on("stk.treasury"))).toBe(false);
    expect(stubStands(tee, on("stk.treasury", "stk.stardust"))).toBe(true);
    expect(stubStands(tee, on("stk.stardust"))).toBe(false);
    const bend = { serves: ["stk.treasury"] as PlantId[], unless: ["stk.stardust"] as PlantId[] };
    expect(stubStands(bend, on("stk.treasury"))).toBe(true);
    expect(stubStands(bend, on("stk.treasury", "stk.stardust"))).toBe(false);
  });
});
