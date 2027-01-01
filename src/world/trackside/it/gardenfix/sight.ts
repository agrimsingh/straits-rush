// Sightlines from the race camera to the Supertrees and the two conservatories.
import type { Track } from '../../../../sim/track';
import { CF, FD, ORIGIN as DOME_ORIGIN } from '../../../landmarks/flower-dome-cloud-forest/shape';
import { SHAPES } from '../../../landmarks/supertrees/shape';
import { ORIGIN, SITES } from '../../../landmarks/supertrees/sites';
import type { V } from '../garden/geo';

/** A column of a landmark that should stay in view: its foot in plan, the lowest height worth keeping and its half width. */
interface Mark { x: number; z: number; y: number; r: number; dome: boolean }

function marks(): Mark[] {
  const out: Mark[] = [];
  for (const t of SITES) {
    const sh = SHAPES[t.h], x = ORIGIN[0] + t.x, z = ORIGIN[2] + t.z, y = ORIGIN[1];
    out.push({ x, z, y: y + 4, r: sh.r + 1.5, dome: false });
    out.push({ x, z, y: y + sh.y0 + 2, r: sh.R * 0.8, dome: false });
  }
  for (const d of [FD, CF]) for (let b = 0; b <= d.bays; b += 1.5) for (const f of [0.25, 0.5, 0.75]) {
    const p = d.at(b, f);
    out.push({ x: p[0] + DOME_ORIGIN[0], z: p[2] + DOME_ORIGIN[2], y: DOME_ORIGIN[1] + p[1] * 0.55, r: 9, dome: true });
  }
  return out;
}

interface Ray { dx: number; dz: number; d: number; slope: number; r: number }
interface Eye { x: number; y: number; z: number; rays: Ray[] }

const STEP = 6, REACH = 84, FAR = 420, EYE = 2.6, HALF_FOV = 0.95;

/** Stretches where the garden edges give way to the landmarks behind them: [from, to, side]. */
const OPENED: [number, number, number][] = [[1166, 1326, 1], [1166, 1326, -1]];
export const opened = (s: number, side: number) => OPENED.some(([a, b, k]) => k === side && s >= a && s < b);

/** Returns the highest world height an object of radius `r` at `p`, beside route metre `s`, may reach. */
export function sightlines(t: Track) {
  const all = marks(), eyes = new Map<number, Eye>(), len = t.data.paths[0].length;
  const eye = (i: number): Eye => {
    let e = eyes.get(i);
    if (e) return e;
    const s = (((i * STEP) % len) + len) % len, p = t.pointAt(0, s), f = t.frameAt(0, s);
    e = { x: p.x, y: p.y + EYE, z: p.z, rays: [] };
    for (const m of all) {
      const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
      if (d > FAR || d < 20) continue;
      const ux = dx / d, uz = dz / d;
      if (Math.acos(Math.max(-1, Math.min(1, ux * f.fx + uz * f.fz))) - Math.atan(m.r / d) > HALF_FOV) continue;
      // Far off, the trees of the gardens already cover the lower trunks.
      const y = m.dome ? m.y : Math.max(m.y, ORIGIN[1] + 4 + d * 0.04);
      e.rays.push({ dx: ux, dz: uz, d, slope: (y - e.y) / d, r: m.r });
    }
    eyes.set(i, e);
    return e;
  };
  return (p: V, s: number, r = 1.2): number => {
    let top = Infinity;
    for (let i = Math.ceil((s - REACH) / STEP); i * STEP <= s - 3; i++) {
      const e = eye(i), vx = p[0] - e.x, vz = p[2] - e.z;
      for (const q of e.rays) {
        const a = vx * q.dx + vz * q.dz;
        if (a < 3 || a > q.d) continue;
        if (Math.abs(vx * q.dz - vz * q.dx) > r + (q.r * a) / q.d) continue;
        const y = e.y + q.slope * a;
        if (y < top) top = y;
      }
    }
    return top;
  };
}
