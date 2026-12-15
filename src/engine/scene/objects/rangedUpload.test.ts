import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { uploadFirst, uploadInstances } from "./rangedUpload";

describe("the ranged upload", () => {
  it("sends the first items of an attribute, counted in its own item size", () => {
    const a = new THREE.Float32BufferAttribute(new Float32Array(40), 4);
    uploadFirst(a, 3);
    expect(a.updateRanges).toEqual([{ start: 0, count: 12 }]);
    expect(a.version).toBe(1);
    uploadFirst(a, 1);
    expect(a.updateRanges).toEqual([{ start: 0, count: 4 }]);
  });

  it("sends a mesh's first instances, matrices and colours alike", () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 10);
    mesh.setColorAt(0, new THREE.Color());
    uploadInstances(mesh, 2);
    expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }]);
    expect(mesh.instanceColor!.updateRanges).toEqual([{ start: 0, count: 6 }]);
  });

  it("passes over a mesh with no colours", () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 4);
    uploadInstances(mesh, 4);
    expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 64 }]);
  });
});
