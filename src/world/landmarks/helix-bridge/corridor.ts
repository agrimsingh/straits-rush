// The clear volume over the race route, used to keep steel out of it and to check the built mesh.
import { route, type St, type V3 } from './layout';

/** Half width and height of the volume that must stay free of geometry. */
export const CLEAR_HALF = 3.0, CLEAR_H = 4.0;

const CELL = 4;
const st: St[] = route(1);
const grid = new Map<number, number[]>();
const key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
st.forEach((p, i) => {
  const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
  const l = grid.get(k);
  if (l) l.push(i); else grid.set(k, [i]);
});

/** Offset from the route centreline and height above it, or null away from the route. */
export function inRoute(x: number, y: number, z: number): { i: number; lat: number; h: number } | null {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
  let best = -1, bd = 25;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const l = grid.get(key(ci + a, cj + b));
    if (l) for (const i of l) { const d = (st[i].x - x) ** 2 + (st[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } }
  }
  if (best < 0) return null;
  const p = st[best], dx = x - p.x, dz = z - p.z;
  const along = dx * p.tx + dz * p.tz;
  if (Math.abs(along) > 1.5) return null;
  return { i: best, lat: -dx * p.tz + dz * p.tx, h: y - p.y };
}

/** Whether a straight member of radius r stays outside the corridor. */
export function clearOfRoute(a: readonly number[], b: readonly number[], r = 0): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.3));
  for (let k = 0; k <= n; k++) {
    const t = k / n, q = inRoute(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
    if (q && Math.abs(q.lat) < CLEAR_HALF + r + 0.1 && q.h > 0.2 - r && q.h < CLEAR_H + r + 0.05) return false;
  }
  return true;
}

/** Lowest geometry over the route in 0.5 m lateral bands, from indexed triangles in landmark space. */
export function headroom(meshes: { pos: ArrayLike<number>; idx: ArrayLike<number> }[], floor = 0.3) {
  const bands = Array.from({ length: 8 }, () => ({ h: 99, at: [0, 0, 0] as V3, i: 0 }));
  const hit = (x: number, y: number, z: number) => {
    const q = inRoute(x, y, z);
    if (!q || q.h < floor) return;
    const b = bands[Math.floor(Math.abs(q.lat) / 0.5)];
    if (b && q.h < b.h) { b.h = q.h; b.at = [x, y, z]; b.i = q.i; }
  };
  for (const { pos: P, idx: I } of meshes) for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, vx = P[c] - ax, vy = P[c + 1] - ay, vz = P[c + 2] - az;
    const nu = Math.min(80, Math.max(1, Math.ceil(Math.hypot(ux, uy, uz) / 0.3))), nv = Math.min(80, Math.max(1, Math.ceil(Math.hypot(vx, vy, vz) / 0.3)));
    for (let i = 0; i <= nu; i++) {
      const s = i / nu, m = Math.ceil(nv * (1 - s));
      for (let j = 0; j <= m; j++) {
        const r = m ? ((1 - s) * j) / m : 0;
        hit(ax + ux * s + vx * r, ay + uy * s + vy * r, az + uz * s + vz * r);
      }
    }
  }
  return bands;
}
