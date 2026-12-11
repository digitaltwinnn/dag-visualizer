import * as THREE from "three";
import { isLightGround, type SceneColors } from "../../sceneColors";

// THE SUPPLY PLANT'S SIGNS (user, 2026-12-04: the groups' and shelves' names "as html/css looks too
// detached and attract too much attention … put team, exchanges etc into the scene"). Furniture text
// drawn IN the scene — the chamber's `makeEdgeLabel` idiom, standing upright in the plant's own plane
// and facing its front, so a name turns, scales and fades with the thing it names. The ink is drawn
// WHITE and tinted by the material's colour, so a theme flip is one `setHex` (`retintSign`).

/** THE PLANT'S WORDS ARE THE HUD'S MUTED INK ON BOTH GROUNDS (user, 2026-12-07: "treasury, stardust
 *  text etc on phone are gray but cyan on normal. Overall, there is a lot of cyan in the view"): the
 *  phone's names are DOM in `text-muted-foreground`, so the scene's signs, row words, rules, tags and
 *  clocks take the same token, and the accent is left to the $DAG itself. */
export const wordInk = (colors: SceneColors): number =>
  isLightGround(colors) ? _ink.setHex(colors.muted).lerp(_fg.setHex(colors.fg), WORD_LOOK.inkPaper).getHex() : colors.muted;
const _ink = new THREE.Color(), _fg = new THREE.Color();

/** THE WORDS ON PAPER (user, 2026-12-08: "light mode … the texts, little contrast I feel. The plates with
 *  the % are also hardly visible"). Dark ink on a bright page has no glow to carry a thin stroke shrunk
 *  to a few pixels, so on paper the words take the muted ink `inkPaper` of the way to the foreground, at
 *  `weightPaper`, and a tag's plate a firmer fill and edge (`plateFill`/`plateEdge` against dark's
 *  `PANEL_LOOK`). Dark keeps the muted ink at `weight`. Mipmapped textures were tried and blurred the
 *  shrunk words lighter still; a heavier stroke is what holds them. */
export const WORD_LOOK: Readonly<{ weight: number; weightPaper: number; inkPaper: number; plateFill: number; plateEdge: number; plateLine: number }> = {
  weight: 400, weightPaper: 600, inkPaper: 0.6, plateFill: 0.13, plateEdge: 0.75, plateLine: 2.5,
};
const weightOf = (colors: SceneColors): number => (isLightGround(colors) ? WORD_LOOK.weightPaper : WORD_LOOK.weight);

/** A sign's paint state, kept on the mesh so a theme flip can repaint it at its ground's weight. */
interface SignPaint { canvas: HTMLCanvasElement; align: "left" | "center" | "right"; text: string; weight: number }

const SS = 2;
const W = 512 * SS, H = 64 * SS;


/** A STAKED TANK'S LOCK (user, 2026-12-08: "lock icon too small, should be much more clear (perhaps even
 *  large and next to the container"): lucide's `lock`, the app's one glyph set, `size` world units square
 *  centred at (`x`, `y`, `z`), white ink tinted by the material like every sign, at `LOCK_STROKE`. */
export function makeLock(colors: SceneColors, x: number, y: number, z: number, size: number): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = c.height = LOCK_CANVAS;
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(wordInk(colors)), transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.position.set(x, y, z);
  mesh.renderOrder = 4;
  const ctx = c.getContext("2d")!;
  drawLock(ctx, LOCK_CANVAS * 0.08, LOCK_CANVAS / 2, LOCK_CANVAS * 0.84, isLightGround(colors) ? LOCK_STROKE.paper : LOCK_STROKE.dark);
  tex.needsUpdate = true;
  return mesh;
}
const LOCK_CANVAS = 128 * SS;
/** THE LOCK'S STROKE, in lucide's 24-unit box (its own is 2): lighter than the glyph set's (user,
 *  2026-12-11: "The locked icon is too thick/bold"), a little heavier on paper as the words are. */
const LOCK_STROKE: Readonly<{ dark: number; paper: number }> = { dark: 1.4, paper: 1.7 };

/** Lucide's `lock` (24-unit box, `stroke`-unit stroke), `px` square, its left at `x`, centred on `cy`. */
function drawLock(ctx: CanvasRenderingContext2D, x: number, cy: number, px: number, stroke = 2): void {
  const k = px / 24;
  ctx.save();
  ctx.translate(x, cy - px / 2);
  ctx.scale(k, k);
  ctx.strokeStyle = "rgba(255,255,255,1)";
  ctx.lineWidth = stroke;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.roundRect(3, 11, 18, 11, 2);
  ctx.stroke();
  ctx.stroke(new Path2D("M7 11V7a5 5 0 0 1 10 0v4"));
  ctx.restore();
}

/** One sign: `text` in capitals, `height` world units tall (the plane; the letters stand about half
 *  of it), with `x` its centre or the edge its words are set against. */
export function makeSign(colors: SceneColors, text: string, x: number, y: number, z: number, height: number, align: "left" | "center" | "right"): THREE.Mesh {
  const mesh = signMesh(colors, height);
  const w = height * (W / H);
  mesh.position.set(align === "center" ? x : align === "left" ? x + w / 2 : x - w / 2, y, z);
  mesh.userData.sign = { canvas: (mesh.material as THREE.MeshBasicMaterial).map!.image as HTMLCanvasElement, align, text, weight: weightOf(colors) } satisfies SignPaint;
  paintSign(mesh);
  return mesh;
}

/** The plane every sign is drawn on: a `W`×`H` canvas, mipmapped, tinted by the ground's word ink. */
function signMesh(colors: SceneColors, height: number): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(height * (W / H), height),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(wordInk(colors)), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
  );
  mesh.renderOrder = 4;
  return mesh;
}

/** Paint a sign's words from its paint state (event-time): capitals in the HUD's caps tracking, at its
 *  weight, set against its edge or centred. */
function paintSign(mesh: THREE.Mesh): void {
  const d = mesh.userData.sign as SignPaint;
  const ctx = d.canvas.getContext("2d")!;
  ctx.clearRect(0, 0, W, H);
  ctx.font = `${d.weight} ${24 * SS}px system-ui, -apple-system, sans-serif`;
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${3 * SS}px`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.textAlign = d.align;
  ctx.fillText(d.text.toUpperCase(), d.align === "center" ? W / 2 : d.align === "left" ? 0 : W, H / 2);
  ((mesh.material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture).needsUpdate = true;
}

/** A LIVE sign (user, 2026-12-06: the epoch and the fee's age were the only words not in the scene
 *  — "add it inside the scene; we use css/html for the popovers, anchors etc"): the same plane and
 *  ink as `makeSign`, whose words `setSignText` redraws when they change. `x` is its centre, or the
 *  edge the words are set against. */
export function makeLiveSign(colors: SceneColors, x: number, y: number, z: number, height: number, align: "left" | "center" | "right"): THREE.Mesh {
  const mesh = signMesh(colors, height);
  const w = height * (W / H);
  mesh.position.set(align === "center" ? x : align === "left" ? x + w / 2 : x - w / 2, y, z);
  mesh.userData.sign = { canvas: (mesh.material as THREE.MeshBasicMaterial).map!.image as HTMLCanvasElement, align, text: "", weight: weightOf(colors) } satisfies SignPaint;
  return mesh;
}

/** Redraw a live sign's words (event-time: only when they differ from what stands). */
export function setSignText(mesh: THREE.Mesh, text: string): void {
  const d = mesh.userData.sign as SignPaint;
  if (d.text === text) return;
  d.text = text;
  paintSign(mesh);
}

/** A TANK'S PANEL (user, 2026-12-06: "a front panel to each place to show the amount + percentage";
 *  then the amount went, the scale marks state it): a tag `w` × `h` world units hanging with its top
 *  centre at (`x`, `y`, `z`) — a faint plate with a hairline edge and the tank's share. White ink
 *  tinted by the material, like every sign; its words are written by `setPanelText`, only when they
 *  change. */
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
  mesh.userData.panel = { canvas: c, text: "\u0000", type, paper: isLightGround(colors) } satisfies PanelPaint;
  return mesh;
}

/** A panel's paint state: its words' key, the figures' size multiple and the ground it was painted for. */
interface PanelPaint { canvas: HTMLCanvasElement; text: string; type: number; paper: boolean }

/** The panel's canvas height (px); its width follows the tag's proportions. */
const PANEL_PX = 96 * SS;
/** The panel's look: the plate's fill and edge alpha, and the line's size as a fraction of the
 *  panel's height (a share's, a state's). */
const PANEL_LOOK = { fill: 0.07, edge: 0.4, share: 0.5, state: 0.42 } as const;

/** Write a panel's words (event-time: only when they differ): the tank's `share`, else its `state`
 *  ("reading…", "readings disagree") in a lighter hand. */
export function setPanelText(mesh: THREE.Mesh, share: string | null, state: string): void {
  const d = mesh.userData.panel as PanelPaint;
  const key = share ?? `\u0001${state}`;
  if (d.text === key) return;
  d.text = key;
  paintPanel(mesh, share, state);
}

function paintPanel(mesh: THREE.Mesh, share: string | null, state: string): void {
  const d = mesh.userData.panel as PanelPaint;
  const cw = d.canvas.width, ch = d.canvas.height;
  const ctx = d.canvas.getContext("2d")!;
  ctx.clearRect(0, 0, cw, ch);
  const lw = (d.paper ? WORD_LOOK.plateLine : 1.5) * SS, r = 6 * SS;
  ctx.beginPath();
  ctx.roundRect(lw, lw, cw - 2 * lw, ch - 2 * lw, r);
  ctx.fillStyle = `rgba(255,255,255,${d.paper ? WORD_LOOK.plateFill : PANEL_LOOK.fill})`;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = `rgba(255,255,255,${d.paper ? WORD_LOOK.plateEdge : PANEL_LOOK.edge})`;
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
    ctx.font = font(PANEL_LOOK.share, d.paper ? WORD_LOOK.weightPaper : 500);
    ctx.fillText(share, cw / 2, ch / 2, cw - 8 * SS);
  }
  ((mesh.material as THREE.MeshBasicMaterial).map as THREE.CanvasTexture).needsUpdate = true;
}

/** A MEASURING MARK'S FIGURE ("400M"), written on the vessel's curved glass beside its mark: a 128×64
 *  canvas, white ink tinted by the material like every sign (the caller sets its colour), its words
 *  written by `setFigureText`. One material per mark, shared by every tank (one scale). */
export function makeFigure(): THREE.MeshBasicMaterial {
  const c = document.createElement("canvas");
  c.width = FIGURE_W;
  c.height = FIGURE_H;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}
const FIGURE_W = 128, FIGURE_H = 64;

/** Write a figure's words (event-time: the caller writes only a change), set against its left edge. */
export function setFigureText(mat: THREE.MeshBasicMaterial, text: string): void {
  const map = mat.map as THREE.CanvasTexture;
  const ctx = (map.image as HTMLCanvasElement).getContext("2d")!;
  ctx.clearRect(0, 0, FIGURE_W, FIGURE_H);
  ctx.font = "600 40px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.fillText(text, 0, 34);
  map.needsUpdate = true;
}

/** A theme flip: the ground's word ink, and a repaint where the ground's weight or plate differs. */
export function retintSign(mesh: THREE.Mesh, colors: SceneColors): void {
  (mesh.material as THREE.MeshBasicMaterial).color.setHex(wordInk(colors));
  const sign = mesh.userData.sign as SignPaint | undefined;
  if (sign && sign.weight !== weightOf(colors)) { sign.weight = weightOf(colors); paintSign(mesh); }
  const panel = mesh.userData.panel as PanelPaint | undefined;
  if (panel && panel.paper !== isLightGround(colors)) {
    panel.paper = isLightGround(colors);
    const key = panel.text;
    if (key !== "\u0000") paintPanel(mesh, key.charAt(0) === "\u0001" ? null : key, key.slice(1));
  }
}

export function disposeSign(mesh: THREE.Mesh): void {
  const m = mesh.material as THREE.MeshBasicMaterial;
  m.map?.dispose();
  m.dispose();
  mesh.geometry.dispose();
  mesh.removeFromParent();
}
