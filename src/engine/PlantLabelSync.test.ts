import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { PlantLabelSync, type PlantLabelEl, type PlantLabelRect } from "./PlantLabelSync";
import { FOCI } from "./domain/cameraRig";
import type { PlantId, Vec3 } from "./domain/plantLayout";

// THE READOUTS' PROJECTOR, made executable — `TrendStackSync`'s sibling, on the same terms: a node
// environment with no DOM, so an element is exactly the surface the projector writes (a `style`),
// and a write is COUNTED through that style's setters. The idle skip is the rule that fails
// silently in the browser (a parked camera still paying a style write per label per frame), so it
// is pinned here rather than looked at.
//
// EXEMPTIONS: none.

/** A label element whose `transform` and `visibility` writes are counted. */
function mkEl() {
  const counts = { transform: 0, visibility: 0 };
  let transform = "";
  let visibility = "";
  const el: PlantLabelEl = {
    style: {
      get transform() { return transform; },
      set transform(v: string) { counts.transform++; transform = v; },
      get visibility() { return visibility; },
      set visibility(v: string) { counts.visibility++; visibility = v; },
    },
  };
  return { el, counts };
}

function mkCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(55, 1500 / 1000, 0.1, 2000);
  camera.position.copy(FOCI.supply.pos);
  camera.lookAt(FOCI.supply.target);
  camera.updateMatrixWorld();
  return camera;
}

const RECT: PlantLabelRect = { left: 0, top: 0, width: 1500, height: 1000 };

function setup() {
  const camera = mkCamera();
  const anchors = new Map<PlantId, Vec3>([
    ["liq.community", [14, 12, -3]],
    ["stk.community", [14, 5, 3]],
    ["locked", [24, 5, 0]],
  ]);
  const made = [...anchors.keys()].map((id) => [id, mkEl()] as const);
  const els = new Map<PlantId, PlantLabelEl>(made.map(([id, m]) => [id, m.el]));
  const counts = new Map(made.map(([id, m]) => [id, m.counts]));
  return { camera, anchors, els, counts, sync: new PlantLabelSync() };
}

const writes = (counts: Map<PlantId, { transform: number }>) => [...counts.values()].map((c) => c.transform);

describe("PlantLabelSync", () => {
  it("the first frame places every label once, at its anchor's projection", () => {
    const { camera, anchors, els, counts, sync } = setup();
    sync.write(camera, RECT, anchors, els);
    expect(writes(counts)).toEqual([1, 1, 1]);
    const v = new THREE.Vector3(14, 12, -3).project(camera);
    const x = (v.x * 0.5 + 0.5) * RECT.width;
    const y = (-v.y * 0.5 + 0.5) * RECT.height;
    const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px, 0\)/.exec(els.get("liq.community")!.style.transform)!;
    expect(Number(m[1])).toBeCloseTo(x, 0);
    expect(Number(m[2])).toBeCloseTo(y, 0);
    expect(els.get("liq.community")!.style.visibility).toBe("visible");
  });

  it("an unchanged camera, rect and anchors write nothing", () => {
    const { camera, anchors, els, counts, sync } = setup();
    sync.write(camera, RECT, anchors, els);
    for (const c of counts.values()) { c.transform = 0; c.visibility = 0; }
    for (let i = 0; i < 5; i++) sync.write(camera, { ...RECT }, anchors, els);
    expect(writes(counts)).toEqual([0, 0, 0]);
    expect([...counts.values()].map((c) => c.visibility)).toEqual([0, 0, 0]);
  });

  it("a moved camera writes each label exactly once", () => {
    const { camera, anchors, els, counts, sync } = setup();
    sync.write(camera, RECT, anchors, els);
    for (const c of counts.values()) c.transform = 0;
    camera.position.x += 2;
    camera.updateMatrixWorld();
    sync.write(camera, RECT, anchors, els);
    expect(writes(counts)).toEqual([1, 1, 1]);
  });

  it("a resized canvas, a new anchor set or a remounted label set writes again", () => {
    const { camera, anchors, els, counts, sync } = setup();
    sync.write(camera, RECT, anchors, els);
    for (const c of counts.values()) c.transform = 0;
    sync.write(camera, { ...RECT, width: 1200 }, anchors, els);
    expect(writes(counts)).toEqual([1, 1, 1]);
    sync.write(camera, { ...RECT, width: 1200 }, new Map(anchors), els);
    expect(writes(counts)).toEqual([2, 2, 2]);
    sync.write(camera, { ...RECT, width: 1200 }, anchors, new Map(els));
    expect(writes(counts)).toEqual([3, 3, 3]);
  });

  it("a label with no anchor, or an anchor behind the camera, is hidden rather than placed", () => {
    const { camera, anchors, els, sync } = setup();
    const lone = mkEl();
    const withStray = new Map(els).set("liq.treasury", lone.el);
    const behind = new Map(anchors).set("locked", [0, 16, 200]);
    sync.write(camera, RECT, behind, withStray);
    expect(lone.el.style.visibility).toBe("hidden");
    expect(lone.counts.transform).toBe(0);
    expect(els.get("locked")!.style.visibility).toBe("hidden");
    expect(els.get("stk.community")!.style.visibility).toBe("visible");
  });
});
