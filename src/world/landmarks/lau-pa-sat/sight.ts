// Which people in the hall can be seen from the race route. Pure data.
import type { CrowdSpot } from '../../crowds/api';
import { toLocal } from '../_kit/meta';
import { CORES, KIOSK, KIOSK_X, ORIGIN, ROT, RUNS, corners, edgeDist, inRect, type P2 } from './plan';
import { INSIDE, TRACK } from './route';

const frame = { origin: ORIGIN, rotationY: ROT };
const RINGS: P2[][] = [...RUNS.map((r) => corners(r, -0.15)), ...CORES, Array.from({ length: 8 }, (_, k): P2 => [KIOSK_X + Math.sin(k * 0.7854 + 0.39) * KIOSK * 0.7, Math.cos(k * 0.7854 + 0.39) * KIOSK * 0.7])];
const BOX = RINGS.map((r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))]);

const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
function blocked(a: P2, b: P2) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
  for (let k = 0; k < RINGS.length; k++) {
    const q = BOX[k];
    if (q[0] > x1 || q[2] < x0 || q[1] > z1 || q[3] < z0) continue;
    const r = RINGS[k];
    for (let i = 0; i < r.length; i++) {
      const c = r[i], d = r[(i + 1) % r.length];
      if (cross(a[0], a[1], b[0], b[1], c[0], c[1]) * cross(a[0], a[1], b[0], b[1], d[0], d[1]) < 0 && cross(c[0], c[1], d[0], d[1], a[0], a[1]) * cross(c[0], c[1], d[0], d[1], b[0], b[1]) < 0) return true;
    }
  }
  return false;
}

/** Eyes along the centre and both sides of the corridor, a little beyond each gate. */
const EYES: P2[] = [];
for (let i = INSIDE[0] - 4; i <= INSIDE[1] + 4; i += 2) {
  const [x, z, hw] = TRACK[i], [nx, nz] = TRACK[i + 1], l = Math.hypot(nx - x, nz - z);
  for (const s of [-0.8, 0, 0.8]) EYES.push([x - ((nz - z) / l) * hw * s, z + ((nx - x) / l) * hw * s]);
}

/** Beyond this distance from the corridor people are small figures behind the furniture. */
const FAR = 12;

/** Whether someone standing at local (x, z) shows from the route. Staff are judged by the front of their stall. */
export function seenFromRoute(x: number, z: number): boolean {
  if (edgeDist(x, z) < 8) return true;
  let p: P2 = [x, z];
  for (const r of RUNS) {
    const c = Math.cos(r.rot), s = Math.sin(r.rot), a = (x - r.x) * c - (z - r.z) * s, b = (x - r.x) * s + (z - r.z) * c;
    if (Math.abs(a) < r.w / 2 && Math.abs(b) < r.d / 2) { p = inRect(r, a, r.d / 2 + 0.3); break; }
  }
  let n = 0;
  for (const e of EYES) if (!blocked(e, p) && ++n >= 2) return true;
  return false;
}

/** The people worth placing during a race: none hidden from the route, and every other one far from it. */
export function raceCrowd(spots: CrowdSpot[]): CrowdSpot[] {
  let far = 0;
  return spots.filter((s) => {
    const [x, , z] = toLocal(frame, [s.pos.x, s.pos.y, s.pos.z]);
    return seenFromRoute(x, z) && (edgeDist(x, z) < FAR || far++ % 2 === 0);
  });
}
