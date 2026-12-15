import { describe, expect, it } from "vitest";
import { FIT_WORDS, FLOW_FRAME, PORT_WORDS, SIGN_H, flowFrameBox, signHeight, holderFitBox, outsideFlow, plantFitBox, portWords, type FitBox } from "./plantFit";
import { IO_PORT, TANK_BASE, layoutPlant, pipeSubject, type PlantArrangement, type PlantId } from "./plantLayout";

const ARR: PlantArrangement[] = ["wide", "tall"];
const inside = (b: FitBox, x: number, y: number, z: number) => {
  const e = 1e-9;
  return x >= b.min[0] - e && x <= b.max[0] + e && y >= b.min[1] - e && y <= b.max[1] + e && z >= b.min[2] - e && z <= b.max[2] + e;
};
const all = () => true;

describe("portWords — where a circle's name and clock stand", () => {
  it("the name stands over the port, the clock over the name, its letters' top over both", () => {
    for (const a of ARR) {
      const w = portWords([0, 10, 0], a);
      expect(w.nameY).toBeCloseTo(10 + IO_PORT.r + PORT_WORDS.signGap + PORT_WORDS.signH / 2);
      expect(w.clockY).toBeGreaterThan(w.nameY);
      expect(w.top).toBeGreaterThan(w.clockY);
    }
  });
  it("a phone's clock stands at the name's own size; the wide plant's a size down", () => {
    expect(portWords([0, 0, 0], "tall").clockH).toBe(PORT_WORDS.clockHTall);
    expect(portWords([0, 0, 0], "wide").clockH).toBe(PORT_WORDS.clockH);
    expect(PORT_WORDS.clockHTall).toBe(PORT_WORDS.signH);
    expect(PORT_WORDS.clockH).toBeLessThan(PORT_WORDS.signH);
  });
});

describe("plantFitBox — the plant's box for the camera", () => {
  for (const a of ARR) {
    it(`${a}: holds every tank on its base, each circle with its words, every sign`, () => {
      const L = layoutPlant(["dor", "ded"], a);
      const b = plantFitBox(L)!;
      for (const t of L.tanks) {
        const rb = (t.w / 2) * TANK_BASE.over;
        expect(inside(b, t.x - rb, t.y - TANK_BASE.h, t.z - rb)).toBe(true);
        expect(inside(b, t.x + rb, t.y + t.h, t.z + rb)).toBe(true);
      }
      for (const t of L.terminals) {
        expect(inside(b, t.at[0] - FIT_WORDS.clockHalf * portWords(t.at, a).clockH, t.at[1] - IO_PORT.r, t.at[2])).toBe(true);
        expect(inside(b, t.at[0] + FIT_WORDS.clockHalf * portWords(t.at, a).clockH, portWords(t.at, a).top, t.at[2])).toBe(true);
      }
      for (const sg of L.signs) expect(inside(b, sg.at[0], sg.at[1] - SIGN_H / 4, sg.at[2])).toBe(true);
    });
  }
  it("today's boxes, pinned: no slack round the plant in either arrangement", () => {
    const near = (b: FitBox | null, min: number[], max: number[]) => {
      for (let i = 0; i < 3; i++) {
        expect(b!.min[i]).toBeCloseTo(min[i], 6);
        expect(b!.max[i]).toBeCloseTo(max[i], 6);
      }
    };
    // The flow's frame pads the plant's left, bottom and top (2026-12-11; the top 0.45 higher wide, 0.3 tall,
    // with the circles' names clear of them and the clocks a size up, the same day — the clock's half-width scales with
    // its height, so the wide frame's left edge and the tall plant's right edge moved out with it, and the stack 1.4 right,
    // clear of the grown frame); the wide plant's right end is
    // Exchanges' slab; the tall plant's lowest words are the stack row's names, its left edge the frame
    // round the flow's names.
    near(plantFitBox(layoutPlant(["dor", "ded"], "wide")), [-28.85, -5.71, -1.925], [25.525, 24.175, 1.925]);
    near(plantFitBox(layoutPlant(["dor", "ded"], "tall")), [-15, -4.055, -1.925], [14.5, 55.175, 1.925]);
  });
  it("wide: the stack — the Bridge, Exchanges, Locked — stands inside the frame's height (user, 2026-12-11)", () => {
    const L = layoutPlant(["dor", "ded"], "wide");
    const f = flowFrameBox(L)!;
    for (const id of ["liq.bridge", "liq.exchanges", "locked"] as const) {
      const t = L.tanks.find((x) => x.id === id)!;
      expect(t.y - TANK_BASE.h).toBeGreaterThanOrEqual(f.min[1]);
      expect(t.y + t.h).toBeLessThanOrEqual(f.max[1]);
      expect(t.x - t.w / 2).toBeGreaterThan(f.max[0]);
    }
  });
  it("is null for a layout with no tank", () => {
    expect(plantFitBox({ ...layoutPlant([]), tanks: [] })).toBeNull();
  });
});

describe("flowFrameBox — the dotted boundary round the ecosystem (user, 2026-12-11: 'issues -> removed is a ecosystem so that gets the frame')", () => {
  it("outsideFlow: the stack — Exchanges, the Bridge's tank and Locked; nothing else", () => {
    for (const id of ["exchanges", "liq.exchanges", "liq.bridge", "locked"] as const) expect(outsideFlow(id)).toBe(true);
    for (const id of ["deck", "team", "community", "metagraphs", "liq.treasury", "stk.community", "valve.foundation", "drop.protocol", "fee.dor", "fee.transfers"] as const) expect(outsideFlow(id)).toBe(false);
    expect(outsideFlow(pipeSubject("mint.header"))).toBe(false);
  });
  for (const a of ARR) {
    it(`${a}: holds every tank the flow reaches with its tag, lock and sign, both circles with their words, every pipe — a pad outside them`, () => {
      const L = layoutPlant(["dor", "ded"], a);
      const b = flowFrameBox(L)!;
      const pad = FLOW_FRAME.pad;
      const strictly = (x: number, y: number) => inside(b, x, y, b.min[2]) && x - b.min[0] >= pad - 1e-9 && b.max[0] - x >= pad - 1e-9 && y - b.min[1] >= pad - 1e-9 && b.max[1] - y >= pad - 1e-9;
      for (const t of L.tanks) {
        if (outsideFlow(t.id)) continue;
        const rb = (t.w / 2) * TANK_BASE.over;
        expect(strictly(t.x - rb, t.y - TANK_BASE.h)).toBe(true);
        expect(strictly(t.x + rb, t.y + t.h)).toBe(true);
        const tag = L.tags.get(t.id)!;
        expect(strictly(tag[0], tag[1] - L.tagH)).toBe(true);
        const lock = L.locks.get(t.id);
        if (lock) expect(strictly(lock[0] + L.lockSize / 2, lock[1])).toBe(true);
      }
      for (const t of L.terminals) {
        expect(strictly(t.at[0] - FIT_WORDS.clockHalf * portWords(t.at, a).clockH, t.at[1] - IO_PORT.r)).toBe(true);
        expect(strictly(t.at[0] + FIT_WORDS.clockHalf * portWords(t.at, a).clockH, portWords(t.at, a).top)).toBe(true);
      }
      for (const sg of L.signs) if (!outsideFlow(sg.name)) expect(strictly(sg.at[0], sg.at[1] - SIGN_H / 2)).toBe(true);
      for (const [id, run] of L.pipes) if (!outsideFlow(pipeSubject(id))) for (const p of run) expect(strictly(p[0], p[1])).toBe(true);
    });
    it(`${a}: Exchanges and Locked stand wholly outside it, and the camera's box holds it`, () => {
      const L = layoutPlant(["dor", "ded"], a);
      const b = flowFrameBox(L)!, fit = plantFitBox(L)!;
      for (const t of L.tanks) {
        if (!outsideFlow(t.id)) continue;
        const rb = (t.w / 2) * TANK_BASE.over;
        // Wide: right of the frame; tall: under it.
        if (a === "wide") expect(t.x - rb).toBeGreaterThan(b.max[0]);
        else expect(t.y + t.h).toBeLessThan(b.min[1]);
      }
      expect(inside(fit, b.min[0], b.min[1], b.min[2])).toBe(true);
      expect(inside(fit, b.max[0], b.max[1], b.max[2])).toBe(true);
    });
  }
  it("is null for a layout with no tank in the flow", () => {
    const L = layoutPlant([]);
    expect(flowFrameBox({ ...L, tanks: [], terminals: [], signs: [], pipes: new Map(), stubs: [], pieces: [], tees: [] })).toBeNull();
  });
});

describe("holderFitBox — a holder's box for the camera", () => {
  it("is null for a holder none of whose tanks stand", () => {
    const L = layoutPlant(["dor"]);
    expect(holderFitBox(L, "exchanges", (id) => id !== "liq.exchanges")).toBeNull();
    expect(holderFitBox(L, "liq.treasury", () => false)).toBeNull();
  });
  it("wide: across the container's own tanks, up the FLOW's two rows' height (one zoom for every holder); a stack tank takes that height centred on itself (2026-12-11)", () => {
    const L = layoutPlant(["dor"], "wide");
    const tr = holderFitBox(L, "liq.treasury", all)!, com = holderFitBox(L, "community", all)!;
    expect(tr.min[1]).toBe(com.min[1]);
    expect(tr.max[1]).toBe(com.max[1]);
    // The flow's two rows, not the stack's three: the Bridge's rim stands above the box.
    const br = L.tanks.find((t) => t.id === "liq.bridge")!, stkC = L.tanks.find((t) => t.id === "stk.community")!;
    expect(tr.max[1]).toBeLessThan(br.y + br.h);
    expect(tr.min[1]).toBe(stkC.y - TANK_BASE.h);
    // Each stack tank: the same height, centred on its own tank, across its own column alone.
    for (const id of ["liq.bridge", "liq.exchanges", "locked"] as const) {
      const t = L.tanks.find((x) => x.id === id)!, box = holderFitBox(L, id === "locked" ? "locked" : id === "liq.exchanges" ? "exchanges" : id, all)!;
      expect(box.max[1] - box.min[1]).toBeCloseTo(tr.max[1] - tr.min[1]);
      expect((box.min[1] + box.max[1]) / 2).toBeCloseTo(t.y - TANK_BASE.h + (t.h + TANK_BASE.h) / 2);
      expect(box.min[0]).toBeCloseTo(t.x - (t.w / 2) * TANK_BASE.over);
      expect(box.max[0]).toBeCloseTo(t.x + (t.w / 2) * TANK_BASE.over);
    }
    const liq = L.tanks.find((t) => t.id === "liq.treasury")!, stk = L.tanks.find((t) => t.id === "stk.treasury")!;
    expect(inside(tr, liq.x, liq.y + liq.h, liq.z)).toBe(true);
    expect(inside(tr, stk.x, stk.y - TANK_BASE.h, stk.z)).toBe(true);
    const other = L.tanks.find((t) => t.id === "liq.community")!;
    expect(inside(tr, other.x, tr.min[1], other.z)).toBe(false);
  });
  it("wide: a staked tank off the stage leaves the box's width but not the rows' height", () => {
    const L = layoutPlant(["dor"], "wide");
    const shown = (id: PlantId) => id !== "stk.treasury";
    expect(holderFitBox(L, "liq.treasury", shown)!.max[1]).toBe(holderFitBox(L, "liq.treasury", all)!.max[1]);
  });
  it("tall: one row up, the plant's whole width across — every holder at one zoom, names and all", () => {
    const L = layoutPlant(["dor"], "tall");
    const full = holderFitBox(L, "liq.treasury", all)!;
    const bare = holderFitBox(L, "liq.treasury", (id) => id !== "stk.treasury")!;
    // Across: the flow's names, set against their right edges, reach the furthest left.
    const name = L.signs.find((s) => s.name === "liq.treasury")!;
    expect(full.min[0]).toBeCloseTo(name.at[0] - FIT_WORDS.nameTall);
    for (const h of ["community", "locked", "exchanges", "liq.bridge"] as const) {
      const b = holderFitBox(L, h, all)!;
      expect([b.min[0], b.max[0]]).toEqual([full.min[0], full.max[0]]);
    }
    expect([bare.min[0], bare.max[0]]).toEqual([full.min[0], full.max[0]]);
    // Down to its hanging tag.
    const tag = L.tags.get("liq.treasury")!;
    expect(full.min[1]).toBeLessThanOrEqual(tag[1] - L.tagH);
    // A stack tank's row reaches down to its name under its tag, at the phone's sign size.
    const lk = L.signs.find((s) => s.name === "locked")!;
    expect(holderFitBox(L, "locked", all)!.min[1]).toBeCloseTo(lk.at[1] - signHeight("tall") / 4);
    expect(signHeight("wide")).toBe(SIGN_H);
    expect(holderFitBox(L, "locked", (id) => id !== "locked")).toBeNull();
  });

});
