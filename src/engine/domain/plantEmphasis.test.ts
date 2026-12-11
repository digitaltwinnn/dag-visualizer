import { describe, expect, it } from "vitest";
import { EASE_EPS, easeToward, easeUnit, plantEmphasis, type EmphasisInput, type EmphasisPiece, type EmphasisPipe, type EmphasisPort, type PlantUnit } from "./plantEmphasis";
import { FOCUS_ROWS } from "./dimModel";
import {
  bracketOf, feeNetOf, isBracketId, layoutPlant, pipeLit, pipeSubject, tankOfSubject,
  type PartId, type PipeId, type PlantId, type PlantSide,
} from "./plantLayout";

const unit = (id: PlantId): PlantUnit => ({ id, bracket: isBracketId(id) ? id : bracketOf(id), presence: 1, presenceT: 1, focus: 0, focusT: 0 });

/** The drawn units of a real layout, as the view builds them. */
function plant(opts: { subject?: PlantId | null; side?: PlantSide | null; allTanks?: boolean; backShare?: number; filterLine?: PipeId | null; off?: PlantId[]; pieces?: EmphasisPiece[] } = {}) {
  const L = layoutPlant(["dor", "ded"]);
  const tanks = L.tanks.map((t) => unit(t.id));
  const tankBy = new Map(tanks.map((t) => [t.id, t]));
  const frames = L.brackets.map((f) => unit(f.id));
  const pipes: EmphasisPipe[] = [...L.pipes.keys()].map((pipe) => ({ ...unit(pipeSubject(pipe)), pipe, fee: feeNetOf(pipeSubject(pipe)) != null, filterMul: 1 }));
  const pipeBy = new Map<PipeId, EmphasisPipe>(pipes.map((p) => [p.pipe, p]));
  for (const [rev, of] of L.reverse) pipeBy.set(rev, pipeBy.get(of)!);
  const ports: EmphasisPort[] = [{ ...unit("deck"), out: false }, { ...unit("deck"), out: true }];
  const off = new Set(opts.off ?? []);
  const input: EmphasisInput<PlantUnit, EmphasisPipe> = {
    subject: opts.subject ?? null, side: opts.side ?? null, allTanks: opts.allTanks ?? false, backShare: opts.backShare ?? 1,
    filterLine: opts.filterLine ?? null, standing: (t: PartId) => !off.has(t),
    tanks, tankBy, frames, pipes, pipeBy, ports, pieces: opts.pieces ?? [],
  };
  return { L, input, tanks, tankBy, frames, pipes, pipeBy, ports, out: plantEmphasis(input) };
}
const BACK = 1 - FOCUS_ROWS.supply.back;

describe("plantEmphasis — nothing is the subject", () => {
  it("every unit stands at full presence and none is focused", () => {
    const { tanks, frames, pipes, ports, out } = plant();
    for (const u of [...tanks, ...frames, ...pipes, ...ports]) expect([u.presenceT, u.focusT]).toEqual([1, 0]);
    expect(out).toEqual({ spot: null, feeSubject: null });
  });
  it("a piece lights with its own pipe and wears its look", () => {
    const piece: EmphasisPiece = { of: "mint.header", serves: ["liq.treasury"], lit: false };
    plant({ pieces: [piece] });
    expect(piece.lit).toBe(true);
    expect(piece.via).toBe("mint.header");
  });
});

describe("plantEmphasis — the Supply card boxed (`allTanks`)", () => {
  it("lights every tank, keeps the frames, steps every pipe and circle back, lights no piece", () => {
    const piece: EmphasisPiece = { of: "mint.header", serves: ["liq.treasury"], lit: true };
    const tee: EmphasisPiece = { of: "mint.header", serves: [], at: [0, 0, 0], lit: true };
    const { tanks, frames, pipes, ports, out } = plant({ allTanks: true, pieces: [piece, tee] });
    for (const t of tanks) expect([t.presenceT, t.focusT]).toEqual([1, 1]);
    for (const f of frames) expect([f.presenceT, f.focusT]).toEqual([1, 0]);
    for (const u of [...pipes, ...ports]) expect([u.presenceT, u.focusT]).toEqual([BACK, 0]);
    expect([piece.lit, piece.via, tee.lit, tee.via]).toEqual([false, "mint.header", false, "mint.header"]);
    expect(out.spot).toBeNull();
  });
  it("gives way to a subject", () => {
    const { tankBy } = plant({ allTanks: true, subject: "community" });
    expect(tankBy.get("liq.treasury")!.presenceT).toBe(BACK);
  });
});

describe("plantEmphasis — a subject", () => {
  it("a tank lights itself and its own (`tankOfSubject`), steps the rest back, and claims the light", () => {
    const { tanks, tankBy, out } = plant({ subject: "liq.treasury" });
    for (const t of tanks) {
      const own = tankOfSubject(t.id as PartId, "liq.treasury");
      expect([t.presenceT, t.focusT]).toEqual(own ? [1, 1] : [BACK, 0]);
    }
    expect(out.spot).toBe(tankBy.get("liq.treasury"));
  });
  it("a bracket claims no light; its frame keeps its presence and takes the focus", () => {
    const { frames, out } = plant({ subject: "community" });
    expect(out.spot).toBeNull();
    for (const f of frames) expect([f.presenceT, f.focusT]).toEqual(f.id === "community" ? [1, 1] : [BACK, 0]);
  });
  it("a part's frame is its bracket's: lit, not focused", () => {
    const { frames } = plant({ subject: "liq.treasury" });
    expect(frames.find((f) => f.id === "team")!.presenceT).toBe(1);
    expect(frames.find((f) => f.id === "team")!.focusT).toBe(0);
  });
  it("a pipe is lit by `pipeLit`, over the tanks that stand", () => {
    const { pipes } = plant({ subject: "community", off: ["stk.community"] });
    const standing = (t: PartId) => t !== "stk.community";
    for (const p of pipes) {
      const lit = pipeLit(p.pipe, "community", standing);
      expect([p.presenceT, p.focusT]).toEqual(lit ? [1, 1] : [BACK, 0]);
    }
  });
  it("a fee line is the fee subject: Removed lit and focused, Issued stepped back", () => {
    const { ports, pipeBy, out } = plant({ subject: "fee.dor" });
    expect(out.feeSubject).toBe(pipeBy.get("fee.dor"));
    expect([ports[1].presenceT, ports[1].focusT]).toEqual([1, 1]);
    expect([ports[0].presenceT, ports[0].focusT]).toEqual([BACK, 0]);
  });
  it("a mint drop is no fee subject and lights Issued", () => {
    const { ports, out } = plant({ subject: "drop.validators" });
    expect(out.feeSubject).toBeNull();
    expect([ports[0].presenceT, ports[0].focusT]).toEqual([1, 1]);
  });
  it("the deck lights both circles; on one side only that side's", () => {
    expect(plant({ subject: "deck" }).ports.map((m) => [m.presenceT, m.focusT])).toEqual([[1, 1], [1, 1]]);
    expect(plant({ subject: "deck", side: "in" }).ports.map((m) => [m.presenceT, m.focusT])).toEqual([[1, 1], [BACK, 0]]);
  });
  it("a deck side on a holder means nothing, and a holder's side on the deck means nothing", () => {
    const a = plant({ subject: "community", side: "in" }), b = plant({ subject: "community" });
    expect(a.tanks.map((t) => t.presenceT)).toEqual(b.tanks.map((t) => t.presenceT));
    const c = plant({ subject: "deck", side: "staked" }), d = plant({ subject: "deck" });
    expect(c.pipes.map((p) => p.presenceT)).toEqual(d.pipes.map((p) => p.presenceT));
  });
  it("paper steps back less: the ground's share of the row's step", () => {
    const { tankBy } = plant({ subject: "community", backShare: 0.75 });
    expect(tankBy.get("liq.treasury")!.presenceT).toBeCloseTo(1 - FOCUS_ROWS.supply.back * 0.75);
  });
});

describe("plantEmphasis — the pieces", () => {
  it("a piece lit through its tanks wears the subject line's look", () => {
    const piece: EmphasisPiece = { of: "mint.header", serves: ["liq.stardust"], lit: false };
    plant({ subject: "drop.stardust", pieces: [piece] });
    expect(piece.lit).toBe(true);
    expect(piece.via).toBe("drop.stardust");
  });
  it("a piece whose tanks are not the subject's, or do not stand, stays back", () => {
    const piece: EmphasisPiece = { of: "mint.header", serves: ["stk.community"], lit: true };
    plant({ subject: "stk.community" as PlantId, off: ["stk.community"], pieces: [piece] });
    expect(piece.lit).toBe(false);
  });
  it("a through sleeve lights with every tank beyond it (`litBy`), not only the ones it serves", () => {
    const sleeve: EmphasisPiece = { of: "drop.delegators", serves: ["stk.treasury"], litBy: ["stk.treasury", "stk.community"], lit: false };
    plant({ subject: "community", side: "staked", pieces: [sleeve] });
    expect(sleeve.lit).toBe(true);
  });
  it("a draw tube lights under its own lines alone, with its tank, and with the deck's out side (`lines`)", () => {
    const draw = (): EmphasisPiece => ({ of: "burn.header", serves: ["liq.metagraphs"], lines: ["fee.dor", "fee.ded"], lit: false });
    const lit = (o: Parameters<typeof plant>[0]) => { const d = draw(); plant({ ...o, pieces: [d] }); return d.lit; };
    // A line it carries lights it; the transfers' line, which shares the collector but not this tube, does not.
    expect(lit({ subject: "fee.dor" })).toBe(true);
    expect(lit({ subject: "fee.transfers" })).toBe(false);
    // Its tank and the deck's out side light it; the in side does not.
    expect(lit({ subject: "metagraphs" })).toBe(true);
    expect(lit({ subject: "deck", side: "out" })).toBe(true);
    expect(lit({ subject: "deck", side: "in" })).toBe(false);
    // The collector itself (no `lines`) lights under every fee line, the transfers' too.
    const col: EmphasisPiece = { of: "burn.header", serves: ["liq.community", "liq.metagraphs"], lit: false };
    plant({ subject: "fee.transfers", pieces: [col] });
    expect(col.lit).toBe(true);
  });
  it("a tee lights with a lit piece whose run meets it, wearing that piece's look", () => {
    const run: EmphasisPiece = { of: "mint.header", serves: ["liq.stardust"], run: [[0, 0, 0], [1, 0, 0]], lit: false };
    const tee: EmphasisPiece = { of: "burn.header", serves: [], at: [1, 0, 0], lit: false };
    const far: EmphasisPiece = { of: "burn.header", serves: [], at: [5, 0, 0], lit: true };
    plant({ subject: "drop.stardust", pieces: [run, tee, far] });
    expect(tee.meets).toEqual([run]);
    expect([tee.lit, tee.via]).toEqual([true, "drop.stardust"]);
    expect([far.lit, far.via]).toEqual([false, "burn.header"]);
  });
});

describe("plantEmphasis — the filter's line", () => {
  it("only the other fee lines step back, by the row's dim", () => {
    const { pipes } = plant({ filterLine: "fee.dor" });
    for (const p of pipes) {
      const dimmed = p.fee && p.id !== "fee.dor";
      expect(p.filterMul).toBe(dimmed ? 1 - FOCUS_ROWS.supply.dim : 1);
    }
  });
  it("under All nothing does", () => {
    for (const p of plant().pipes) expect(p.filterMul).toBe(1);
  });
});

describe("easeToward — the plant's one eased step", () => {
  it("moves k of the way toward its target, and lands on it within EASE_EPS", () => {
    expect(easeToward(0, 1, 0.25)).toBeCloseTo(0.25, 12);
    expect(easeToward(1, 0, 0.5)).toBeCloseTo(0.5, 12);
    expect(easeToward(1 - EASE_EPS, 1, 0.1)).toBe(1);
    expect(easeToward(1, 1, 0.3)).toBe(1);
  });
});

describe("easeUnit — one eased step", () => {
  it("moves toward the targets and snaps within EASE_EPS", () => {
    const u = unit("community");
    u.presenceT = 0.15; u.focusT = 1;
    expect(easeUnit(u, 0.5)).toBe(true);
    expect(u.presence).toBeCloseTo(0.575);
    expect(u.focus).toBeCloseTo(0.5);
    u.presence = 0.15 + EASE_EPS / 2; u.focus = 1 - EASE_EPS / 2;
    easeUnit(u, 0.1);
    expect([u.presence, u.focus]).toEqual([0.15, 1]);
    expect(easeUnit(u, 0.1)).toBe(false);
  });
});
