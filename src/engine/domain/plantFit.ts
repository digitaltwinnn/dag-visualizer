// THE SUPPLY PLANT'S BOXES FOR THE CAMERA, AND WHERE THE CIRCLES' WORDS STAND (final review B3: moved out of
// `scene/views/SupplyView.ts`, which drew them and computed them in one place). Layout data, rule 6: every box
// is read off `plantLayout`'s own places and the words' measured sizes, never a rendered transform. The camera
// fits them (`cameraRig.plantFit`); the ports build their signs at `portWords`'s heights, so the box and the
// drawn words can never disagree.
import { IO_PORT, TANK_BASE, inStack, pipeSubject, signTank, tankOfSubject, type PartId, type PlantArrangement, type PlantId, type PlantLayout, type PlantSign, type Vec3 } from "./plantLayout";

/** THE CIRCLES' WORDS: the name's sign height and its gap over the port (`signH`, `signGap`), the clock's
 *  sign height (`clockH`, `clockHTall` on a phone) and its gap over the name (`clockOver`). A sign's
 *  letters stand about half its plane. */
export const PORT_WORDS: Readonly<{ signH: number; signGap: number; clockH: number; clockHTall: number; clockOver: number }> =
  // The name a little clear of its circle and the wide plant's clock a size up (user, 2026-12-11: "issue &
  // removed text sits a bit too close to the circle. Make the epoch and x seconds ago a bit larger"):
  // signGap -0.35 to -0.05, clockH 1.6 to 1.9. The phone's clock stays at the name's own size.
  { signH: 2.1, signGap: -0.05, clockH: 1.9, clockHTall: 2.1, clockOver: 0.35 };
/** A group sign's plane height (the capitals stand about half of it). Where each stands is the layout's
 *  (`PlantLayout.signs`). */
export const SIGN_H = 1.5;
/** A sign's plane height in an arrangement: the wide plant's `SIGN_H`; on a phone the circles' names'
 *  own (`PORT_WORDS.signH`), so every name in the tall plant is one size. */
export const signHeight = (a: PlantArrangement): number => (a === "tall" ? PORT_WORDS.signH : SIGN_H);
/** The widest reading of the words the camera fits (`plantFitBox`, `holderFitBox`), world units: half a
 *  clock's line ("epoch 2,988,112", centred over its circle) PER UNIT OF ITS SIGN'S HEIGHT (3.2 at 1.6
 *  measured; it grows with the clock, 2026-12-11), the widest phone name set against its
 *  sign's right edge (`nameTall`, "FOUNDATION" at `signHeight("tall")`), and half the widest centred
 *  name under a stack tank there (`stackHalf`, "EXCHANGES"). */
export const FIT_WORDS: Readonly<{ clockHalf: number; nameTall: number; stackHalf: number }> = { clockHalf: 2, nameTall: 6.4, stackHalf: 3 };

export type FitBox = { min: Vec3; max: Vec3 };

/** THE FLOW'S FRAME: how far outside everything it holds the dotted boundary stands (world units), and
 *  half a sign's words (a sign's plane is wider than its name; "FOUNDATION" measures ~1.4 either side). */
export const FLOW_FRAME: Readonly<{ pad: number; signHalf: number }> = { pad: 0.9, signHalf: 1.6 };

/** WHERE A CIRCLE'S WORDS STAND over its port centred at `at`: the name's middle (`nameY`), the clock's
 *  (`clockY`) and its sign height (`clockH`), and the top of the clock's letters (`top`). The clock stands
 *  OVER its name on both plants, at the name's own size on a phone (`clockHTall`). */
export function portWords(at: Vec3, arrangement: PlantArrangement): { nameY: number; clockY: number; clockH: number; top: number } {
  const nameY = at[1] + IO_PORT.r + PORT_WORDS.signGap + PORT_WORDS.signH / 2;
  const clockH = arrangement === "tall" ? PORT_WORDS.clockHTall : PORT_WORDS.clockH;
  // A sign's letters stand about half its plane, so a quarter of each height is half a line.
  const clockY = nameY + PORT_WORDS.signH / 4 + PORT_WORDS.clockOver + clockH / 4;
  const top = nameY + PORT_WORDS.signH / 4 + PORT_WORDS.clockOver + clockH / 2;
  return { nameY, clockY, clockH, top };
}

/** Is this tank, sign or pipe OUTSIDE THE FLOW — the stack's (the Bridge's, Exchanges', Locked)? The
 *  holders no pipe reaches (user, 2026-12-11: "issues -> removed is a ecosystem so that gets the frame.
 *  Exchanges & locked stacked (no frame, they are also unrelated)"; the Bridge joined them that evening). */
export function outsideFlow(id: PlantId | PartId): boolean {
  return inStack(id);
}

/** A SIGN'S WORDS in the plant's plane, `yHalf` of its plane's height either side of its middle:
 *  [x0, x1, y0, y1]. A centred name reaches `FLOW_FRAME.signHalf` either side (wide) or
 *  `FIT_WORDS.stackHalf` (a phone's stack row); a name set against its right edge reaches `FIT_WORDS.nameTall` left. */
function signBox(sg: PlantSign, a: PlantArrangement, yHalf: number): [number, number, number, number] {
  const x = sg.at[0], y = sg.at[1], dy = signHeight(a) * yHalf;
  if (sg.align === "right") return [x - FIT_WORDS.nameTall, x, y - dy, y + dy];
  const half = a === "tall" ? FIT_WORDS.stackHalf : FLOW_FRAME.signHalf;
  return [x - half, x + half, y - dy, y + dy];
}

/** A box gatherer: the running min/max, and `box()` once anything was taken (null for nothing). */
function gather(): { take: (x: number, y: number, z: number) => void; box: () => FitBox | null } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  return {
    take: (x, y, z) => {
      min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
      max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
    },
    box: () => (min[0] === Infinity ? null : { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] }),
  };
}

/** THE FLOW'S FRAME (user, 2026-12-11, design option B reversed): the box round everything the mint and the
 *  fees touch — Issued and Removed with their words, every pipe, the tanks they reach on their bases, those
 *  tanks' tags, locks and signs (on a phone their names beside them) — `FLOW_FRAME.pad` outside it, so
 *  the dotted boundary the view draws round the ecosystem leaves the stack outside. Layout
 *  data, like every box here. Null for a layout with no tank in the flow. */
export function flowFrameBox(L: PlantLayout): FitBox | null {
  const g = gather();
  for (const t of L.tanks) {
    if (outsideFlow(t.id)) continue;
    const rb = (t.w / 2) * TANK_BASE.over;
    g.take(t.x - rb, t.y - TANK_BASE.h, t.z - rb);
    g.take(t.x + rb, t.y + t.h, t.z + rb);
    const tag = L.tags.get(t.id);
    if (tag) { g.take(tag[0] - (t.w * L.tagW) / 2, tag[1] - L.tagH, tag[2]); g.take(tag[0] + (t.w * L.tagW) / 2, tag[1], tag[2]); }
    const lock = L.locks.get(t.id);
    if (lock) { g.take(lock[0] - L.lockSize / 2, lock[1] - L.lockSize / 2, lock[2]); g.take(lock[0] + L.lockSize / 2, lock[1] + L.lockSize / 2, lock[2]); }
  }
  const r = IO_PORT.r;
  for (const t of L.terminals) {
    const { top, clockH } = portWords(t.at, L.arrangement);
    const half = Math.max(r, FIT_WORDS.clockHalf * clockH);
    g.take(t.at[0] - half, t.at[1] - r, t.at[2]);
    g.take(t.at[0] + half, top, t.at[2]);
  }
  // A sign's whole plane, not its letters' half: measured, the names sat on the frame's bottom line.
  for (const sg of L.signs) {
    if (outsideFlow(sg.name)) continue;
    const [x0, x1, y0, y1] = signBox(sg, L.arrangement, 0.5);
    g.take(x0, y0, sg.at[2]);
    g.take(x1, y1, sg.at[2]);
  }
  // Every pipe is the flow's (no pipe reaches the stack); the guard stays for a piece, stub or tee that
  // would serve a stack tank alone.
  const ownRun = (serves: readonly PlantId[] | undefined) => !serves || serves.some((id) => !outsideFlow(id));
  for (const [id, run] of L.pipes) if (!outsideFlow(pipeSubject(id))) for (const p of run) g.take(p[0], p[1], p[2]);
  for (const s of [...L.stubs, ...L.pieces]) if (ownRun(s.serves)) for (const p of s.run) g.take(p[0], p[1], p[2]);
  for (const t of L.tees) if (ownRun(t.serves)) g.take(t.at[0], t.at[1], t.at[2]);
  const b = g.box();
  if (!b) return null;
  const pad = FLOW_FRAME.pad;
  return { min: [b.min[0] - pad, b.min[1] - pad, b.min[2]], max: [b.max[0] + pad, b.max[1] + pad, b.max[2]] };
}

/** THE BOX THE CAMERA FITS (`cameraRig.plantFit`): the tanks on their bases, the two circles with their
 *  names and clocks over them, the group signs under the tanks, and the flow's frame (`flowFrameBox`). A
 *  sign's words are narrower than its plane, so the clocks reach their widest reading (`FIT_WORDS`), not
 *  their canvases. Null for a layout with no tank. */
export function plantFitBox(L: PlantLayout): FitBox | null {
  if (L.tanks.length === 0) return null;
  const g = gather();
  for (const t of L.tanks) {
    const rb = (t.w / 2) * TANK_BASE.over;
    g.take(t.x - rb, t.y - TANK_BASE.h, t.z - rb);
    g.take(t.x + rb, t.y + t.h, t.z + rb);
  }
  const r = IO_PORT.r;
  for (const t of L.terminals) {
    const { top, clockH } = portWords(t.at, L.arrangement);
    const half = Math.max(r, FIT_WORDS.clockHalf * clockH);
    g.take(t.at[0] - half, t.at[1] - r, t.at[2]);
    g.take(t.at[0] + half, top, t.at[2]);
  }
  // A sign's letters, about half its plane.
  for (const sg of L.signs) {
    const [x0, x1, y0, y1] = signBox(sg, L.arrangement, 0.25);
    g.take(x0, y0, sg.at[2]);
    g.take(x1, y1, sg.at[2]);
  }
  const f = flowFrameBox(L);
  if (f) { g.take(f.min[0], f.min[1], f.min[2]); g.take(f.max[0], f.max[1], f.max[2]); }
  return g.box();
}

/** THE BOX THE CAMERA FITS FOR A HOLDER (user, 2026-12-07: "when we navigate holders, focus the camera on
 *  the container"): ACROSS, the holder's standing tanks — a container's liquid tank and its stake, a
 *  group's, the tanks its emphasis lights (`tankOfSubject`); UP, the FLOW'S two rows' whole height, every
 *  standing tank's outside the stack, so every holder is framed at one zoom (a holder with no stake is not
 *  brought closer) and stepping holder to holder slides along the plant. A STACK tank (the Bridge's,
 *  Exchanges', Locked — three rows in one column since 2026-12-11) takes that same height centred on its own
 *  tank, so it is framed at the one zoom too and sits in the middle of the frame (the stack's whole height
 *  would frame every holder a row wider — user: "it used to zoom into each container"). On a phone's TALL
 *  plant a holder is one ROW (`holderRowBox`), framed across the plant's whole width. `shown` says
 *  which tanks stand. Null for a holder with no tank on the stage. */
export function holderFitBox(L: PlantLayout, holder: PlantId, shown: (id: PlantId) => boolean): FitBox | null {
  if (L.arrangement === "tall") return holderRowBox(L, holder, shown);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let n = 0, flowLo = Infinity, flowHi = -Infinity, ownLo = Infinity, ownHi = -Infinity;
  for (const s of L.tanks) {
    if (!shown(s.id)) continue;
    const rb = (s.w / 2) * TANK_BASE.over;
    const own = tankOfSubject(s.id as PartId, holder);
    if (!inStack(s.id)) {
      min[1] = Math.min(min[1], s.y - TANK_BASE.h);
      max[1] = Math.max(max[1], s.y + s.h);
      flowLo = Math.min(flowLo, s.y - TANK_BASE.h); flowHi = Math.max(flowHi, s.y + s.h);
    }
    if (!own) continue;
    ownLo = Math.min(ownLo, s.y - TANK_BASE.h); ownHi = Math.max(ownHi, s.y + s.h);
    min[0] = Math.min(min[0], s.x - rb); min[2] = Math.min(min[2], s.z - rb);
    max[0] = Math.max(max[0], s.x + rb); max[2] = Math.max(max[2], s.z + rb);
    n++;
  }
  // A stack tank: the flow's height, centred on its own tank (its own height with no flow standing).
  if (n > 0 && inStack(holder)) {
    const span = Number.isFinite(flowHi - flowLo) ? flowHi - flowLo : ownHi - ownLo, mid = (ownLo + ownHi) / 2;
    min[1] = mid - span / 2; max[1] = mid + span / 2;
  }
  return n > 0 ? { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] } : null;
}

/** THE PHONE'S HOLDER BOX: ACROSS, the plant's whole width — every tank on its base and every name — so
 *  every holder is framed at one zoom and stepping holder to holder slides the camera up and down; UP, the
 *  holder's own row: its standing tanks down to their hanging tags, and its names (a stack tank's under its
 *  tag). Null for a holder with no tank on the stage. */
function holderRowBox(L: PlantLayout, holder: PlantId, shown: (id: PlantId) => boolean): FitBox | null {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let n = 0;
  for (const s of L.tanks) {
    const rb = (s.w / 2) * TANK_BASE.over;
    min[0] = Math.min(min[0], s.x - rb); max[0] = Math.max(max[0], s.x + rb);
    if (!shown(s.id) || !tankOfSubject(s.id as PartId, holder)) continue;
    const tag = L.tags.get(s.id);
    min[1] = Math.min(min[1], s.y - TANK_BASE.h, tag ? tag[1] - L.tagH : Infinity);
    max[1] = Math.max(max[1], s.y + s.h);
    min[2] = Math.min(min[2], s.z - rb); max[2] = Math.max(max[2], s.z + rb);
    n++;
  }
  if (n === 0) return null;
  for (const sg of L.signs) {
    const [x0, x1, y0, y1] = signBox(sg, L.arrangement, 0.25);
    min[0] = Math.min(min[0], x0); max[0] = Math.max(max[0], x1);
    if (shown(signTank(sg.name)) && tankOfSubject(signTank(sg.name) as PartId, holder)) { min[1] = Math.min(min[1], y0); max[1] = Math.max(max[1], y1); }
  }
  return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
}
