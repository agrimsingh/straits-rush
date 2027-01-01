// Keeps fittings of the glide gates off the ArtScience Museum as drivers see it on the approach.
import type { Glide, Track } from '../../../../sim/track';
import { flightAt, routeAt, skyPlan } from '../../../../tracks/skyline-glide/sky-routes';
import { BELLY_Y, DISH_Y, SPECS } from '../../../landmarks/artscience-museum/lotus';

type V3 = [number, number, number];
const O: V3 = [687, 4, -339];

/** Balls filling the lotus shell: [x, y, z, radius]. */
const SHELL: [number, number, number, number][] = [[O[0], O[1] + (BELLY_Y + DISH_Y) / 2, O[2], 20]];
for (const s of SPECS) {
  const b = (s.b * Math.PI) / 180;
  for (const u of [0.45, 0.65, 0.82, 1]) {
    const r = s.r * u, y = BELLY_Y + (s.h - BELLY_Y) * u ** 1.6;
    SHELL.push([O[0] + Math.sin(b) * r, O[1] + y - 1, O[2] - Math.cos(b) * r, s.hw + 2]);
  }
}

/** Whether a ball of radius r at p stands in front of the shell seen from `eye`. */
function covers(eye: V3, p: V3, r: number) {
  const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2], d = Math.hypot(dx, dy, dz);
  for (const [x, y, z, R] of SHELL) {
    const ex = x - eye[0], ey = y - eye[1], ez = z - eye[2], e = Math.hypot(ex, ey, ez);
    if (e < d) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * ex + dy * ey + dz * ez) / (d * e))));
    if (ang < Math.asin(Math.min(1, (R + 2) / e)) + Math.asin(Math.min(1, r / d))) return true;
  }
  return false;
}

/** Share of approach cameras, between `from` and `to` metres before route position s, for which a ball covers the museum. */
export function sightlines(t: Track, gl: Glide, s: number, from = 110, to = 25) {
  const plan = skyPlan(t.data), eyes: V3[] = [];
  for (let k = to; k <= from; k += 10) {
    const q = Math.max(gl.s0, s - k), y = flightAt(gl, q) + 4;
    const add = (off: number, dy: number) => { const p = t.pointAt(0, q, off); eyes.push([p.x, y + dy, p.z]); };
    add(0, 0); add(0, 5);
    if (plan) for (const r of plan.routes) { const a = routeAt(r, (q - gl.s0) / plan.length); add(a.off, a.dy); }
  }
  return (p: V3, r: number) => eyes.filter((e) => covers(e, p, r)).length / eyes.length;
}
