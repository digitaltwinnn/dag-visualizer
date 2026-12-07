import * as THREE from "three";
import type { SceneColors } from "../../sceneColors";

// THE SUPPLY PLANT'S SIGNS (user, 2026-12-04: the groups' and shelves' names "as html/css looks too
// detached and attract too much attention … put team, exchanges etc into the scene"). Furniture text
// drawn IN the scene — the chamber's `makeEdgeLabel` idiom, standing upright in the plant's own plane
// and facing its front, so a name turns, scales and fades with the thing it names. The ink is drawn
// WHITE and tinted by the material's colour, so a theme flip is one `setHex` (`retintSign`).

/** THE PLANT'S WORDS ARE THE HUD'S MUTED INK ON BOTH GROUNDS (user, 2026-12-07: "treasury, stardust
 *  text etc on phone are gray but cyan on normal. Overall, there is a lot of cyan in the view"): the
 *  phone's names are DOM in `text-muted-foreground`, so the scene's signs, row words, rules, tags and
 *  clocks take the same token, and the accent is left to the $DAG itself. */
export const wordInk = (colors: SceneColors): number => colors.muted;

const SS = 2;
const W = 512 * SS, H = 64 * SS;

/** THE STAKED ROW'S LOCK (user, 2026-12-07, option B in the companion over a lock on each staked
 *  tank: "go with the lock by the label"): lucide's `lock`, the app's one glyph set, drawn in the sign's
 *  own ink just before its word, so the row reads as locked up once, however many tanks stake. Its box
 *  and the gap after it, in canvas pixels. */
const LOCK_PX = 22 * SS, LOCK_GAP = 10 * SS;
/** How far a leading glyph pushes a sign's word, in world units at the sign's `height`. */
export const signLead = (height: number): number => ((LOCK_PX + LOCK_GAP) / H) * height;

/** Lucide's `lock` (24-unit box, 2-unit stroke) at `x`, vertically centred. */
function drawLock(ctx: CanvasRenderingContext2D, x: number): void {
  const k = LOCK_PX / 24;
  ctx.save();
  ctx.translate(x, H / 2 - LOCK_PX / 2);
  ctx.scale(k, k);
  ctx.strokeStyle = "rgba(255,255,255,1)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.roundRect(3, 11, 18, 11, 2);
  ctx.stroke();
  ctx.stroke(new Path2D("M7 11V7a5 5 0 0 1 10 0v4"));
  ctx.restore();
}

/** One sign: `text` in capitals, `height` world units tall (the plane; the letters stand about half
 *  of it), with `x` its centre or its left edge; `lead` a glyph standing just before the word (a left
 *  sign's word moves right by `signLead`, a centred sign centres the pair). */
export function makeSign(colors: SceneColors, text: string, x: number, y: number, z: number, height: number, align: "left" | "center", lead?: "lock"): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.font = `400 ${24 * SS}px system-ui, -apple-system, sans-serif`;
  // The HUD's caps tracking, where the canvas supports it.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${3 * SS}px`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,1)";
  const word = text.toUpperCase();
  const pad = lead ? LOCK_PX + LOCK_GAP : 0;
  const start = align === "center" ? (W - (ctx.measureText(word).width + pad)) / 2 : 0;
  if (lead) drawLock(ctx, start);
  ctx.textAlign = "left";
  ctx.fillText(word, start + pad, H / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const w = height * (W / H);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, height),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(wordInk(colors)), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
  );
  mesh.position.set(align === "center" ? x : x + w / 2, y, z);
  mesh.renderOrder = 4;
  return mesh;
}

/** A LIVE sign (user, 2026-12-06: the epoch and the fee's age were the only words not in the scene
 *  — "add it inside the scene; we use css/html for the popovers, anchors etc"): the same plane and
 *  ink as `makeSign`, whose words `setSignText` redraws when they change. `x` is its centre, or the
 *  edge the words are set against. */
export function makeLiveSign(colors: SceneColors, x: number, y: number, z: number, height: number, align: "left" | "center" | "right"): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const w = height * (W / H);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, height),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(wordInk(colors)), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
  );
  mesh.position.set(align === "center" ? x : align === "left" ? x + w / 2 : x - w / 2, y, z);
  mesh.renderOrder = 4;
  mesh.userData.sign = { canvas: c, align, text: "" };
  return mesh;
}

/** Redraw a live sign's words (event-time: only when they differ from what stands). */
export function setSignText(mesh: THREE.Mesh, text: string): void {
  const d = mesh.userData.sign as { canvas: HTMLCanvasElement; align: "left" | "center" | "right"; text: string };
  if (d.text === text) return;
  d.text = text;
  const ctx = d.canvas.getContext("2d")!;
  ctx.clearRect(0, 0, W, H);
  ctx.font = `400 ${24 * SS}px system-ui, -apple-system, sans-serif`;
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${3 * SS}px`;
  ctx.textAlign = d.align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.fillText(text.toUpperCase(), d.align === "center" ? W / 2 : d.align === "left" ? 0 : W, H / 2);
  ((mesh.material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture).needsUpdate = true;
}

/** A TANK'S PANEL (user, 2026-12-06: "a front panel to each place to show the amount + percentage";
 *  then the amount went, the scale marks state it): a tag `w` × `h` world units hanging with its top
 *  centre at (`x`, `y`, `z`) — a faint plate with a hairline edge and the tank's share. White ink tinted by the material, like every sign; its
 *  words are written by `setPanelText`, only when they change. */
export function makePanel(colors: SceneColors, x: number, y: number, z: number, w: number, h: number, type = 1): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = Math.round(PANEL_PX * (w / h));
  c.height = PANEL_PX;
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(wordInk(colors)), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
  );
  mesh.position.set(x, y - h / 2, z);
  mesh.renderOrder = 4;
  // `type`: the figures' size as a multiple of the shipped fractions (`PANEL_LOOK`).
  mesh.userData.panel = { canvas: c, text: "\u0000", type };
  return mesh;
}

/** The panel's canvas height (px); its width follows the tag's proportions. */
const PANEL_PX = 96 * SS;
/** The panel's look: the plate's fill and edge alpha, and the line's size as a fraction of the
 *  panel's height (a share's, a state's). */
const PANEL_LOOK = { fill: 0.07, edge: 0.4, share: 0.5, state: 0.42 } as const;

/** Write a panel's words (event-time: only when they differ): the tank's `share`, else its `state`
 *  ("reading…", "readings disagree") in a lighter hand. */
export function setPanelText(mesh: THREE.Mesh, share: string | null, state: string): void {
  const d = mesh.userData.panel as { canvas: HTMLCanvasElement; text: string; type: number };
  const key = share ?? `\u0001${state}`;
  if (d.text === key) return;
  d.text = key;
  const cw = d.canvas.width, ch = d.canvas.height;
  const ctx = d.canvas.getContext("2d")!;
  ctx.clearRect(0, 0, cw, ch);
  const lw = 1.5 * SS, r = 6 * SS;
  ctx.beginPath();
  ctx.roundRect(lw, lw, cw - 2 * lw, ch - 2 * lw, r);
  ctx.fillStyle = `rgba(255,255,255,${PANEL_LOOK.fill})`;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = `rgba(255,255,255,${PANEL_LOOK.edge})`;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const font = (frac: number, weight: number) => `${weight} ${Math.round(ch * Math.min(0.8, frac * d.type))}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,1)";
  if (share == null) {
    ctx.font = font(PANEL_LOOK.state, 400);
    ctx.fillText(state, cw / 2, ch / 2, cw - 8 * SS);
  } else {
    (ctx as CanvasRenderingContext2D & { fontVariantNumeric?: string }).fontVariantNumeric = "tabular-nums";
    ctx.font = font(PANEL_LOOK.share, 500);
    ctx.fillText(share, cw / 2, ch / 2, cw - 8 * SS);
  }
  ((mesh.material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture).needsUpdate = true;
}

export function retintSign(mesh: THREE.Mesh, colors: SceneColors): void {
  (mesh.material as THREE.MeshBasicMaterial).color.setHex(wordInk(colors));
}

export function disposeSign(mesh: THREE.Mesh): void {
  const m = mesh.material as THREE.MeshBasicMaterial;
  m.map?.dispose();
  m.dispose();
  mesh.geometry.dispose();
  mesh.removeFromParent();
}
