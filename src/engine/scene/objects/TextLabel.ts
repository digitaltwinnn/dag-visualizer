import * as THREE from "three";

// The generic in-scene TEXT LABEL — canvas-texture → flat plane mesh, the FURNITURE half of the
// label split (user, 2026-08-15: "furniture can be regular threejs object text, subjects more
// 2d/3d html type of content"). Scene text blooms on the scene lane and rides group transforms
// and shader fades, which HUD DOM never could; the SUBJECT callout is the other half
// (components/SceneCallout.tsx). The chamber's `makeEdgeLabel` (SnapshotPlane.ts) predates this
// and stays the chamber-frame WRAPPER — its canvas metrics and +X-frame orientation are the
// chamber's own idiom; new call sites build here and orient themselves.
//
// The mesh is a PlaneGeometry in XY facing +Z, centered on its text, positioned at the origin —
// the CALLER owns orientation and placement. Event-time only (one canvas per label); dispose
// geometry, material and map when rebuilt.
export function makeTextLabel(toneCss: string, text: string, height: number, weight = 400): THREE.Mesh {
  const SS = 2;
  const { mesh, canvas: c } = canvasPlane(512 * SS, 64 * SS, height * 8, height, {});
  const ctx = c.getContext("2d")!;
  ctx.font = `${weight} ${26 * SS}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = toneCss;
  ctx.fillText(text, c.width / 2, c.height / 2 + 2 * SS);
  mesh.renderOrder = 2;
  return mesh;
}

/** Dispose a label built above — geometry, material and its canvas texture. */
export function disposeTextLabel(mesh: THREE.Mesh): void {
  disposeCanvasPlane(mesh);
}

/** THE CANVAS PLANE every scene word stands on — the edge labels, the gather legend, the plant's signs,
 *  tags and lock (structural review, 2026-12-11: four copies of these lines had grown): a `pxW`×`pxH`
 *  canvas on a `w`×`h` plane in XY facing +Z, its texture sampled linearly (no mipmaps — they blurred
 *  shrunk words lighter) in sRGB, on a transparent `MeshBasicMaterial` that writes no depth, `mat` its
 *  own settings (a tint, `depthTest`, `toneMapped`). The caller paints the canvas — a later repaint sets
 *  the map's `needsUpdate` — and owns placement and render order. Event-time. */
export function canvasPlane(pxW: number, pxH: number, w: number, h: number, mat: THREE.MeshBasicMaterialParameters): { mesh: THREE.Mesh; canvas: HTMLCanvasElement } {
  const canvas = document.createElement("canvas");
  canvas.width = pxW;
  canvas.height = pxH;
  const map = new THREE.CanvasTexture(canvas);
  map.minFilter = THREE.LinearFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...mat, map }));
  return { mesh, canvas };
}

/** Dispose a canvas plane — its geometry, material and canvas texture — and take it out of its parent. */
export function disposeCanvasPlane(mesh: THREE.Mesh): void {
  mesh.geometry.dispose();
  const m = mesh.material as THREE.MeshBasicMaterial;
  m.map?.dispose();
  m.dispose();
  mesh.removeFromParent();
}
