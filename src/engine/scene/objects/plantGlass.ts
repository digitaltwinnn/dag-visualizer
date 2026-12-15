// THE PLANT'S GLASS: the one shader every vessel,
// rind and pipe of the Supply plant is drawn in (`vesselGlass`), and the slosh's injection into the stock
// materials of a liquid tank's contents (`sloshes`; the spring itself is `domain/plantSlosh.ts`).
import * as THREE from "three";
import { LAID } from "../../domain/plantEntry";
import { LAY_TIP } from "../../domain/pipeLay";
import { PLANT_LOOK } from "./plantLook";

/** THE VESSEL'S GLASS: a flat body plus a Fresnel term, so a round wall firms toward the sides the eye
 *  sees at a grazing angle and the vessel reads as glass with no outline — and a GLINT, one Blinn
 *  highlight from the rig's key direction (`uKey`, world space, the rig's own vector by reference), so
 *  every vessel carries the same streak down the same flank. Otherwise unlit on purpose: glass that
 *  took the rig's diffuse would turn the empty vessels into lit columns. `uOp` is the tank's presence.
 *  The contents' RIND is the same material with no glint of its own strength (`uSpec` 0 is allowed). */
export type GlassMaterial = THREE.ShaderMaterial & { uniforms: {
  uColor: { value: THREE.Color }; uHi: { value: THREE.Color }; uKey: { value: THREE.Vector3 };
  uOp: { value: number }; uBody: { value: number }; uFill: { value: number }; uRim: { value: number }; uPow: { value: number }; uSpec: { value: number }; uGloss: { value: number };
  uSlosh: { value: THREE.Vector2 };
  uLay: { value: number };
} };
/** The lay's tip's glow (its length is `pipeLay.LAY_TIP`). */
const LAY_TIP_GLOW = 0.6;
/** `pipe`: a PIPE'S glass, drawn up to the lay front (`aLay`, baked per vertex at layout time); a
 *  vessel's glass passes `false` and compiles without the attribute, so it stands whole by construction
 *  rather than by WebGL's default 0 for a missing attribute.
 *  A PIPE IS ONE WALL (user, 2026-12-11: the fee lines "sometimes don't look very smooth, edgy and color
 *  artifacts under certain angles especially on phone"): a pipe draws its FRONT faces only and counts that
 *  wall as the two it stands for (`ONE_WALL`: 1 − (1 − a)², the near and far wall of the same glass
 *  stacked), so its tuned density holds. Drawn double-sided, three paints each tube back then front, but
 *  only within one object: between neighbouring tubes — the fee bundle's parallel lines, a tee and its
 *  pipe — the order flips with the camera, and a tube's far wall painted over its neighbour's near wall
 *  in another hue. A vessel keeps both walls: it is one object wide enough to show its far wall. */
export function vesselGlass(keyDir: THREE.Vector3, pipe = true): GlassMaterial {
  return new THREE.ShaderMaterial({ // event-time
    defines: pipe ? { LAYS: "", ONE_WALL: "" } : {},
    uniforms: {
      uColor: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uKey: { value: keyDir }, // event-time
      uOp: { value: 1 }, uBody: { value: 0 }, uFill: { value: 0 }, uRim: { value: 0 }, uPow: { value: PLANT_LOOK.glassPow }, uSpec: { value: 0 }, uGloss: { value: PLANT_LOOK.gloss },
      uSlosh: { value: new THREE.Vector2() }, // event-time
      // The pipes' lay front (`pipeLay`): a pipe's glass shares the plant's one uniform and is drawn up
      // to it along the flow (`aLay`, baked per vertex); every other glass stands whole.
      uLay: { value: LAID },
    },
    transparent: true, depthWrite: false, side: pipe ? THREE.FrontSide : THREE.DoubleSide,
    vertexShader: `
      varying vec3 vN; varying vec3 vW;
      uniform vec2 uSlosh;
      #ifdef LAYS
      attribute float aLay; varying float vLay;
      #endif
      void main() {
        #ifdef LAYS
        vLay = aLay;
        #endif
        vec3 p = position; p.y *= 1.0 + dot(uSlosh, p.xz); vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform vec3 uColor; uniform vec3 uHi; uniform vec3 uKey;
      uniform float uOp; uniform float uBody; uniform float uFill; uniform float uRim; uniform float uPow; uniform float uSpec; uniform float uGloss;
      uniform float uLay;
      varying vec3 vN; varying vec3 vW;
      #ifdef LAYS
      varying float vLay;
      #endif
      void main() {
        #ifdef LAYS
        if (vLay > uLay) discard;
        #endif
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
        float front = dot(N, V) < 0.0 ? 0.0 : 1.0; // the glint lies on the near wall only
        if (front < 0.5) N = -N;
        float a = uBody + uFill + uRim * pow(1.0 - dot(N, V), uPow);
        #ifdef ONE_WALL
        a = min(a, 1.0); a = 1.0 - (1.0 - a) * (1.0 - a);
        #endif
        // A tube's highlight is a STREAK: the half vector is read across the vessel's axis only, so the
        // key's height slides the glint along the wall and never takes it off it.
        vec3 H = normalize(uKey) + V;
        float s = front * uSpec * pow(max(dot(N, normalize(vec3(H.x, 0.0, H.z))), 0.0), uGloss);
        vec3 col = mix(uColor, uHi, s / (a + s + 1e-4));
        // The lay's TIP: the last stretch behind a moving front glows, so the pipe reads as growing.
        float tip = 0.0;
        #ifdef LAYS
        tip = (1.0 - smoothstep(0.0, ${LAY_TIP.toFixed(2)}, uLay - vLay)) * ${LAY_TIP_GLOW.toFixed(2)};
        #endif
        col = mix(col, uHi, tip);
        float al = a + s + tip;
        #ifdef ONE_WALL
        // THE SILHOUETTE IS FADED, NOT CUT (fix 2 of the same report): a tube is a few pixels wide on a phone,
        // and its outline — where the rim term peaks — is a polygon edge the scene target's two samples
        // leave stepped. N·V falls to 0 there, so fading the alpha over ~1.5 of its own screen-space
        // changes (fwidth) antialiases the outline analytically, the SoftLines way, at any zoom.
        float ndv = max(dot(N, V), 0.0);
        al *= smoothstep(0.0, 1.5 * fwidth(ndv) + 1e-4, ndv);
        #endif
        gl_FragColor = vec4(col, min(1.0, al) * uOp);
      }`,
  }) as GlassMaterial;
}
/** THE SLOSH, injected into a stock material's vertex stage: the unit-high contents' top tips, the bottom
 *  stays on the base. `u` is the tank's shared uniform — the slope ÷ the contents' height that
 *  `domain/plantSlosh.ts`'s spring writes, shared by the fill, its surface disc and its rind. */
export function sloshes(mat: THREE.Material, u: { value: THREE.Vector2 }): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSlosh = u;
    sh.vertexShader = "uniform vec2 uSlosh;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed.y *= 1.0 + dot(uSlosh, transformed.xz);");
  };
}
