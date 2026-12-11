// THE SUPPLY PLANT'S BOXES FOR THE CAMERA, AND WHERE THE CIRCLES' WORDS STAND (final review B3: moved out of
// `scene/views/SupplyView.ts`, which drew them and computed them in one place). Layout data, rule 6: every box
// is read off `plantLayout`'s own places and the words' measured sizes, never a rendered transform. The camera
// fits them (`cameraRig.plantFit`); the ports build their signs at `portWords`'s heights, so the box and the
// drawn words can never disagree.
import { IO_PORT, TANK_BASE, tankOfSubject, type PartId, type PlantArrangement, type PlantId, type PlantLayout, type Vec3 } from "./plantLayout";

/** THE CIRCLES' WORDS: the name's sign height and its gap over the port (`signH`, `signGap`), the clock's
 *  sign height (`clockH`, `clockHTall` on a phone) and its gap over the name (`clockOver`). A sign's
 *  letters stand about half its plane. */
export const PORT_WORDS: Readonly<{ signH: number; signGap: number; clockH: number; clockHTall: number; clockOver: number }> =
  { signH: 2.1, signGap: -0.35, clockH: 1.6, clockHTall: 2.1, clockOver: 0.35 };
/** A group sign's plane height (the capitals stand about half of it). Where each stands is the layout's
 *  (`PlantLayout.signs`). */
export const SIGN_H = 1.5;
/** The widest reading of the words the camera fits (`plantFitBox`, `holderFitBox`), world units: half a
 *  clock's line ("epoch 2,988,112", centred over its circle), and on a phone a holder's name beside its
 *  liquid tank (measured: "Community" ends ~4.7 left of the base). */
export const FIT_WORDS: Readonly<{ clockHalf: number; nameTall: number }> = { clockHalf: 3.2, nameTall: 5 };

export type FitBox = { min: Vec3; max: Vec3 };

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

/** THE BOX THE CAMERA FITS (`cameraRig.plantFit`): the tanks on their bases, the two circles with their
 *  names and clocks over them, the group signs under the tanks. A sign's words are narrower than its plane,
 *  so the clocks reach their widest reading (`FIT_WORDS`), not their canvases. Null for a layout with no
 *  tank. */
export function plantFitBox(L: PlantLayout): FitBox | null {
  if (L.tanks.length === 0) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const take = (x: number, y: number, z: number) => {
    min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
    max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
  };
  for (const t of L.tanks) {
    const rb = (t.w / 2) * TANK_BASE.over;
    take(t.x - rb, t.y - TANK_BASE.h, t.z - rb);
    take(t.x + rb, t.y + t.h, t.z + rb);
  }
  const r = IO_PORT.r;
  for (const t of L.terminals) {
    const { top } = portWords(t.at, L.arrangement);
    const half = Math.max(r, FIT_WORDS.clockHalf);
    take(t.at[0] - half, t.at[1] - r, t.at[2]);
    take(t.at[0] + half, top, t.at[2]);
  }
  for (const sg of L.signs) take(sg.at[0], sg.at[1] - SIGN_H / 4, sg.at[2]);
  return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
}

/** THE BOX THE CAMERA FITS FOR A HOLDER (user, 2026-12-07: "when we navigate holders, focus the camera on
 *  the container"): ACROSS, the holder's standing tanks — a container's liquid tank and its stake, a
 *  group's, the tanks its emphasis lights (`tankOfSubject`); UP, both rows' whole height, every standing
 *  tank's, so every holder is framed at one zoom (a holder with no stake is not brought closer) and stepping
 *  holder to holder slides along the plant. On a phone's TALL plant a holder is one ROW: UP its own tanks'
 *  height down to its hanging tag, ACROSS its name, its liquid tank and the staked column (whether a stake
 *  stands), so every row is framed at one zoom. `shown` says which tanks stand. Null for a holder with
 *  no tank on the stage. */
export function holderFitBox(L: PlantLayout, holder: PlantId, shown: (id: PlantId) => boolean): FitBox | null {
  const tall = L.arrangement === "tall";
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let n = 0;
  for (const s of L.tanks) {
    if (!shown(s.id)) continue;
    const rb = (s.w / 2) * TANK_BASE.over;
    const own = tankOfSubject(s.id as PartId, holder);
    if (!tall || own) {
      const tag = tall ? L.tags.get(s.id) : undefined;
      min[1] = Math.min(min[1], s.y - TANK_BASE.h, tag ? tag[1] - L.tagH : Infinity);
      max[1] = Math.max(max[1], s.y + s.h);
    }
    if (!own) continue;
    // The phone's names stand beside the liquid tank (and Locked's), to its left: the frame keeps them.
    min[0] = Math.min(min[0], s.x - rb - (tall && s.plane !== "staked" ? FIT_WORDS.nameTall : 0)); min[2] = Math.min(min[2], s.z - rb);
    max[0] = Math.max(max[0], s.x + rb); max[2] = Math.max(max[2], s.z + rb);
    n++;
  }
  // On a phone every row is framed at one zoom: across, the staked column too, whether its tank stands.
  if (tall && n > 0) for (const s of L.tanks) max[0] = Math.max(max[0], s.x + (s.w / 2) * TANK_BASE.over);
  return n > 0 ? { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] } : null;
}
