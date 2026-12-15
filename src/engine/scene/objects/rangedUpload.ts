import type * as THREE from "three";

/** THE RANGED UPLOAD (`src/engine/scene/CLAUDE.md`, "Uploads are ranged, pools draw their count"):
 *  three uploads an attribute WHOLE when it has no update range, and every pool here is sized for
 *  its cap while drawing a few, so a write sends the first `items` alone. three clears the range
 *  after each upload, so it is set again on every write. Allocation-free (rule 5). */
export function uploadFirst(attr: THREE.BufferAttribute, items: number): void {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, items * attr.itemSize);
  attr.needsUpdate = true;
}

/** A pooled instanced mesh's first `n` instances: their matrices, and their colours when it has any. */
export function uploadInstances(mesh: THREE.InstancedMesh, n: number): void {
  uploadFirst(mesh.instanceMatrix, n);
  if (mesh.instanceColor) uploadFirst(mesh.instanceColor, n);
}
