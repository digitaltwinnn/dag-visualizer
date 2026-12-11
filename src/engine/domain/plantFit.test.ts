import { describe, expect, it } from "vitest";
import { FIT_WORDS, PORT_WORDS, SIGN_H, holderFitBox, plantFitBox, portWords, type FitBox } from "./plantFit";
import { IO_PORT, TANK_BASE, layoutPlant, type PlantArrangement, type PlantId } from "./plantLayout";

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
        expect(inside(b, t.at[0] - FIT_WORDS.clockHalf, t.at[1] - IO_PORT.r, t.at[2])).toBe(true);
        expect(inside(b, t.at[0] + FIT_WORDS.clockHalf, portWords(t.at, a).top, t.at[2])).toBe(true);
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
    // Locked's tank (2026-12-11) is the wide plant's right end and the tall plant's lowest row.
    near(plantFitBox(layoutPlant(["dor", "ded"], "wide")), [-27.35, -4.435, -1.925], [26.625, 22.825, 1.925]);
    near(plantFitBox(layoutPlant(["dor", "ded"], "tall")), [-10.4, -0.28, -1.925], [12.6, 69.975, 1.925]);
  });
  it("is null for a layout with no tank", () => {
    expect(plantFitBox({ ...layoutPlant([]), tanks: [] })).toBeNull();
  });
});

describe("holderFitBox — a holder's box for the camera", () => {
  it("is null for a holder none of whose tanks stand", () => {
    const L = layoutPlant(["dor"]);
    expect(holderFitBox(L, "exchanges", (id) => id !== "liq.exchanges" && id !== "stk.exchanges")).toBeNull();
    expect(holderFitBox(L, "liq.treasury", () => false)).toBeNull();
  });
  it("wide: across the container's own tanks, up every standing tank's height (one zoom for every holder)", () => {
    const L = layoutPlant(["dor"], "wide");
    const tr = holderFitBox(L, "liq.treasury", all)!, com = holderFitBox(L, "community", all)!;
    expect(tr.min[1]).toBe(com.min[1]);
    expect(tr.max[1]).toBe(com.max[1]);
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
  it("tall: one row, its name beside the liquid tank kept, the staked column across whether its tank stands", () => {
    const L = layoutPlant(["dor"], "tall");
    const liq = L.tanks.find((t) => t.id === "liq.treasury")!;
    const full = holderFitBox(L, "liq.treasury", all)!;
    const bare = holderFitBox(L, "liq.treasury", (id) => id !== "stk.treasury")!;
    expect(full.min[0]).toBeCloseTo(liq.x - (liq.w / 2) * TANK_BASE.over - FIT_WORDS.nameTall);
    expect(bare.max[0]).toBe(full.max[0]);
    // Down to its hanging tag.
    const tag = L.tags.get("liq.treasury");
    if (tag) expect(full.min[1]).toBeLessThanOrEqual(tag[1] - L.tagH);
  });
});
