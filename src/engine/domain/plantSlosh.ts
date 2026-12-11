// THE SLOSH (user, 2026-12-03: "build the slosh"), as a pure step (final review B3: moved out of
// `scene/views/SupplyView.ts`). A liquid tank's surface is a plane that TIPS: its slope along world x and z
// is a damped spring kicked by the camera's turn — an orbit pushes the liquid along the camera's right, a
// pitch along its forward — which swings and settles back LEVEL, so the level at rest is the measured one
// (rule 10: the surface's mean height never moves, only its slope). The frozen stake does not slosh. Still
// under reduced motion. Allocation-free (rule 5): every call writes into the caller's records.

/** `omega` rad/s, `damp` the damping ratio, `kick` slope-speed per radian of camera turn, `max` the
 *  steepest slope; each tank's frequency is spread a little (`spread`) so the row does not swing as one. */
export const SLOSH: Readonly<{ omega: number; damp: number; kick: number; max: number; spread: number }> = { omega: 6.5, damp: 0.11, kick: 2.6, max: 0.3, spread: 0.12 };

/** The `i`-th tank's own frequency: `SLOSH.omega` spread a little, so the row does not swing as one. */
export const sloshOmega = (i: number): number => SLOSH.omega * (1 + SLOSH.spread * Math.sin(i * 2.4));

/** The camera's last bearing and pitch (`az` NaN before the first frame). */
export type SloshCam = { az: number; el: number };
export const sloshCam = (): SloshCam => ({ az: NaN, el: 0 });
/** One tank's spring: the surface's slope (`tx`, `tz`), its speed (`vx`, `vz`) and its frequency. */
export type SloshSpring = { tx: number; tz: number; vx: number; vz: number; omega: number };

/** THE CAMERA'S TURN SINCE THE LAST FRAME AS A KICK, into `out` (`x`, `z`): from the camera's world matrix
 *  `e` (column-major), whose −Z is where it looks — the bearing and pitch of that axis, and its right
 *  (column 0). The first frame, and every frame under reduced motion, kicks nothing. Updates `cam`. */
export function sloshKick(e: ArrayLike<number>, cam: SloshCam, still: boolean, out: { x: number; z: number }): void {
  const az = Math.atan2(e[8], e[10]), el = Math.asin(Math.max(-1, Math.min(1, e[9])));
  let dAz = 0, dEl = 0;
  if (!Number.isNaN(cam.az) && !still) {
    dAz = az - cam.az;
    if (dAz > Math.PI) dAz -= 2 * Math.PI; else if (dAz < -Math.PI) dAz += 2 * Math.PI;
    dEl = el - cam.el;
  }
  cam.az = az;
  cam.el = el;
  const rl = Math.hypot(e[0], e[2]) || 1, rx = e[0] / rl, rz = e[2] / rl;
  // A turn pushes the liquid along the camera's right; a pitch along its horizontal forward.
  out.x = SLOSH.kick * (dAz * rx + dEl * rz);
  out.z = SLOSH.kick * (dAz * rz - dEl * rx);
}

/** ONE STEP OF A TANK'S SPRING (`dt` clamped to the scene's 0.05), kicked by `kick`, and the slope its
 *  contents' top takes, into `out` (`x`, `y` — the shader's per-unit-height slope along x and z, ÷ the
 *  contents' height `fillH`): held under `SLOSH.max` and never through the base or the rim of a vessel of
 *  `radius` and `height`. A spring that has all but settled, and every spring under reduced motion, rests
 *  level at exactly 0. */
export function sloshStep(s: SloshSpring, kick: { x: number; z: number }, dt: number, fillH: number, radius: number, height: number, still: boolean, out: { x: number; y: number }): void {
  if (still) { s.tx = s.tz = s.vx = s.vz = 0; out.x = 0; out.y = 0; return; }
  const step = Math.min(dt, 0.05), zeta = SLOSH.damp, w = s.omega;
  s.vx += kick.x + (-w * w * s.tx - 2 * zeta * w * s.vx) * step;
  s.vz += kick.z + (-w * w * s.tz - 2 * zeta * w * s.vz) * step;
  s.tx += s.vx * step;
  s.tz += s.vz * step;
  if (Math.abs(s.tx) < 1e-4 && Math.abs(s.tz) < 1e-4 && Math.abs(s.vx) < 1e-3 && Math.abs(s.vz) < 1e-3) { s.tx = s.tz = s.vx = s.vz = 0; out.x = 0; out.y = 0; return; }
  // The slope the vessel can hold: under `max`, and never through the base or the rim.
  const cap = Math.min(SLOSH.max, (0.9 * fillH) / radius, (0.9 * Math.max(height - fillH, 0)) / radius);
  const m = Math.hypot(s.tx, s.tz), k = m > cap && m > 0 ? cap / m : 1;
  out.x = (s.tx * k) / fillH;
  out.y = (s.tz * k) / fillH;
}
