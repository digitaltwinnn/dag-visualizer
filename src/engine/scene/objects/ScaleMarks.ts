// THE MEASURING MARKS ON THE PLANT'S VESSELS: one per round step of $DAG on the plant's one scale
// (`plantLayout.scaleMarks` — a full tank is the whole ledger supply), drawn ON each vessel's glass as a short
// arc across its front (user, 2026-12-03: the lines behind the planes distracted; "subtle measurement lines
// on the glass containers itself make more sense"), each with its FIGURE as a patch of the vessel's own
// curved surface right of the arc. A fixed pool per tank (`SCALE_MARKS_MAX`), placed when a reading lands
// (`place`, event-time); mark i reads the same amount on every tank, so one figure texture per mark serves
// them all. The materials are made once and ride the plant's legend (`FadeSet`); the lines and their
// geometry are a layout's, built by `build` and torn down by `clear`.
import * as THREE from "three";
import { SCALE_MARKS_MAX, scaleMarks } from "../../domain/plantLayout";
import { compactNumber } from "@/src/util/format";
import type { FadeSet } from "./FadeSet";
import { PLANT_LOOK } from "./plantLook";
import { makeFigure, setFigureText } from "./PlantSign";

/** A measuring mark: the half-angle of its arc across the vessel's front (rad), and its segments. */
const MARK_ARC = 0.275;
const MARK_SEG = 12;
/** A MARK'S FIGURE (user, 2026-12-04: "put percentage on the container itself for the scale items";
 *  2026-12-05: "instead of % on the container scales use the actual values"): the $DAG the mark
 *  stands for ("400M"), written ON the glass just right of its arc — a patch of the vessel's own
 *  curved surface, like the mark (user, 2026-12-05: "smaller and in the scene on the curved surface").
 *  `h` its patch's height (world; twice as long along the surface), `gap` its distance from the arc's
 *  end, `seg` the patch's segments around the curve, `op` its opacity. Written in the FOREGROUND ink,
 *  semibold, at full opacity (user, 2026-12-07: "too light to read well, make it more visible /
 *  darker" — it stood in the muted ink at 0.85). */
export const MARK_TEXT: Readonly<{ h: number; gap: number; seg: number; op: number }> = { h: 0.4, gap: 0.05, seg: 10, op: 1 };

export class ScaleMarks {
  private readonly _mat: THREE.LineBasicMaterial;
  private readonly _textMats: THREE.MeshBasicMaterial[] = [];
  /** Each tank's marks (a fixed pool) and its height; the marks stand in the tank's own frame, whose origin
   *  is its base. */
  private _rows: { h: number; lines: THREE.Line[] }[] = [];
  private _geo: THREE.BufferGeometry[] = [];
  /** The figures as last drawn, so a reading that moves nothing redraws nothing. */
  private _words = "";

  constructor(fades: FadeSet) {
    this._mat = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
    fades.register(this._mat, PLANT_LOOK.scale);
    for (let i = 0; i < SCALE_MARKS_MAX; i++) {
      const m = makeFigure();
      fades.register(m, MARK_TEXT.op);
      this._textMats.push(m);
    }
  }

  /** A layout's marks (event-time): a pool on each vessel of radius `r`, in its group, hidden until placed. */
  build(r: number, tanks: readonly { group: THREE.Group; h: number }[]): void {
    this.clear();
    const arc: number[] = [];
    for (let k = 0; k <= MARK_SEG; k++) {
      const a = -MARK_ARC + (2 * MARK_ARC * k) / MARK_SEG;
      arc.push(r * 1.003 * Math.sin(a), 0, r * 1.003 * Math.cos(a));
    }
    const markGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(arc, 3)); // event-time
    // The figure's patch: a strip of the same cylinder, from the arc's end round to the right.
    const rr = r * 1.004, a0 = MARK_ARC + MARK_TEXT.gap / r, span = (MARK_TEXT.h * 2) / r;
    const tp: number[] = [], tuv: number[] = [], ti: number[] = [];
    for (let k = 0; k <= MARK_TEXT.seg; k++) {
      const u = k / MARK_TEXT.seg, a = a0 + span * u;
      tp.push(rr * Math.sin(a), -MARK_TEXT.h / 2, rr * Math.cos(a), rr * Math.sin(a), MARK_TEXT.h / 2, rr * Math.cos(a));
      tuv.push(u, 0, u, 1);
      if (k < MARK_TEXT.seg) ti.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
    }
    const textGeo = new THREE.BufferGeometry() // event-time
      .setAttribute("position", new THREE.Float32BufferAttribute(tp, 3))
      .setAttribute("uv", new THREE.Float32BufferAttribute(tuv, 2));
    textGeo.setIndex(ti);
    this._geo.push(markGeo, textGeo);
    for (const t of tanks) {
      const lines: THREE.Line[] = [];
      for (let i = 0; i < SCALE_MARKS_MAX; i++) {
        const line = new THREE.Line(markGeo, this._mat); // event-time
        line.renderOrder = 3;
        const text = new THREE.Mesh(textGeo, this._textMats[i]); // event-time
        text.renderOrder = 3;
        line.add(text);
        lines.push(line);
        t.group.add(line);
      }
      this._rows.push({ h: t.h, lines });
    }
  }

  /** The marks at each round step of $DAG on the scale of `ledger` (event-time: a reading landed), the
   *  pool's rest hidden, and all of it while the ledger is not read. True when the figures changed (their
   *  textures were rewritten). */
  place(ledger: number | null): boolean {
    const marks = scaleMarks(ledger);
    for (const row of this._rows) {
      row.lines.forEach((line, i) => {
        line.visible = i < marks.length;
        if (i < marks.length) line.position.y = marks[i]!.at * row.h;
      });
    }
    const words = marks.map((m) => compactNumber(m.amount));
    const key = words.join("|");
    if (key === this._words) return false;
    this._words = key;
    words.forEach((w, i) => setFigureText(this._textMats[i]!, w));
    return true;
  }

  /** The ground's colours (event-time): the marks in the plant's ink, the figures in the foreground ink. */
  restyle(ink: number, fg: number): void {
    this._mat.color.setHex(ink);
    for (const m of this._textMats) m.color.setHex(fg);
  }

  /** Tear a layout's marks down (a re-layout, and dispose): the lines leave their vessels, their geometry
   *  is freed. The materials stay for the next layout. */
  clear(): void {
    for (const row of this._rows) for (const l of row.lines) l.removeFromParent();
    for (const g of this._geo) g.dispose();
    this._rows = [];
    this._geo = [];
  }

  dispose(): void {
    this.clear();
    this._mat.dispose();
    for (const m of this._textMats) { m.map?.dispose(); m.dispose(); }
  }
}
