import * as THREE from "three";
import { labelInk, type SceneColors } from "../../sceneColors";

// THE SUPPLY PLANT'S SIGNS (user, 2026-12-04: the groups' and shelves' names "as html/css looks too
// detached and attract too much attention … put team, exchanges etc into the scene"). Furniture text
// drawn IN the scene — the chamber's `makeEdgeLabel` idiom, standing upright in the plant's own plane
// and facing its front, so a name turns, scales and fades with the thing it names. The ink is drawn
// WHITE and tinted by the material's colour, so a theme flip is one `setHex` (`retintSign`).

const SS = 2;
const W = 512 * SS, H = 64 * SS;

/** One sign: `text` in capitals, `height` world units tall (the plane; the letters stand about half
 *  of it), with `x` its centre or its left edge. */
export function makeSign(colors: SceneColors, text: string, x: number, y: number, z: number, height: number, align: "left" | "center"): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.font = `400 ${24 * SS}px system-ui, -apple-system, sans-serif`;
  // The HUD's caps tracking, where the canvas supports it.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${3 * SS}px`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.fillText(text.toUpperCase(), align === "center" ? W / 2 : 0, H / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const w = height * (W / H);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, height),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(labelInk(colors, "name")), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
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
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(labelInk(colors, "name")), transparent: true, depthWrite: false, depthTest: false, toneMapped: false }),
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

/** A PADLOCK, printed flat on a lid (user, 2026-12-05: "show a lock printed on the lid"): the HUD's
 *  own lock glyph (lucide's outline, drawn here as canvas strokes), `size` world units square, lying
 *  face up at (`x`, `y`, `z`) with its shackle toward the back, so it reads upright from the front.
 *  White ink tinted by the material, like every sign. */
export function makeLockSign(colors: SceneColors, x: number, y: number, z: number, size: number): THREE.Mesh {
  const N = 256;
  const c = document.createElement("canvas");
  c.width = N;
  c.height = N;
  const ctx = c.getContext("2d")!;
  const u = N / 24;
  ctx.strokeStyle = "rgba(255,255,255,1)";
  ctx.lineWidth = 3 * u;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // The shackle: up from the body, round the top, back down.
  ctx.beginPath();
  ctx.moveTo(7 * u, 11 * u);
  ctx.lineTo(7 * u, 7 * u);
  ctx.arc(12 * u, 7 * u, 5 * u, Math.PI, 0);
  ctx.lineTo(17 * u, 11 * u);
  ctx.stroke();
  // The body.
  ctx.beginPath();
  ctx.roundRect(3 * u, 11 * u, 18 * u, 11 * u, 2 * u);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(labelInk(colors, "name")), transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 4;
  return mesh;
}

export function retintSign(mesh: THREE.Mesh, colors: SceneColors): void {
  (mesh.material as THREE.MeshBasicMaterial).color.setHex(labelInk(colors, "name"));
}

export function disposeSign(mesh: THREE.Mesh): void {
  const m = mesh.material as THREE.MeshBasicMaterial;
  m.map?.dispose();
  m.dispose();
  mesh.geometry.dispose();
  mesh.removeFromParent();
}
