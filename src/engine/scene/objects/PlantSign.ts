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
