/** The north rotunda: its ring light, wrapped columns and the exits at its north end. */
import { M, type Build, type Group } from '../../../kit/build';
import { bevelBox } from '../../../kit/bevel';
import type { MeshBuf, Surf, V3 } from '../../../kit/mesh';
import type { Rect } from '../../../walk';
import { FE, FW, PI, S, glow } from '../common';
import { wrapAd } from '../signs';
import { EXIT_H, exitC, exitD } from './exits';
import { F, gfx } from './finish';
import { OFFICE } from './gates';
import { At, lightbox, shade } from './parts';
import { GFX } from './sheet';

const TAU = PI * 2;

/** Annulus of the ring light facing down, with one uv unit per fin. */
function annulus(o: MeshBuf, f: Surf, cx: number, y: number, cz: number, r0: number, r1: number, fins: number, across = 1) {
  const n = 96;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, p = (t: number, r: number): V3 => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
    o.quad(f, p(a, r0), p(b, r0), p(b, r1), p(a, r1), [(i / n) * fins, 0, ((i + 1) / n) * fins, across], 0);
  }
}
/** Cylindrical band facing out or in. */
function band(o: MeshBuf, f: Surf, cx: number, cz: number, r: number, y0: number, y1: number, out: boolean, n = 96, scale = r * TAU, rise = y1 - y0) {
  o.grid(f, n, 1, (u, v) => { const a = (out ? -u : u) * TAU; return [cx + Math.cos(a) * r, y0 + (y1 - y0) * v, cz + Math.sin(a) * r]; }, [scale, rise]);
}

/** Ring of closely spaced green glass fins between two bright coves, around a floating disc. */
export function rotundaRing(B: Build, cx: number, cz: number, y: number, r: number) {
  const o = B.o, t = o.tess; o.tess = 0;
  const W = 1.9, D = 0.5, N = 240, lo = y - D, src = y - 0.03;
  const rim: Surf = { c: 0xa4a6a8, r: 0.4, m: 0.35 };
  annulus(o, F.ring, cx, src, cz, r, r + W, N);
  // inner floating disc
  o.grid(F.disc, 64, 10, (u, v) => { const q = 0.01 + v * (r - 0.21); return [cx + Math.cos(u * TAU) * q, lo, cz + Math.sin(u * TAU) * q]; }, [40, 6], true);
  o.disc(S.dark, cx, lo - 0.004, cz, r - 0.2, 96, true, r - 0.26);
  band(o, F.ring, cx, cz, r - 0.2, lo + 0.1, y, true, 96, N, 0.12);
  band(o, rim, cx, cz, r - 0.2, lo, lo + 0.1, true);
  annulus(o, F.ring, cx, lo + 0.1, cz, r - 0.2, r, N, 0.1);
  // outer drum
  band(o, F.ring, cx, cz, r + W + 0.2, lo + 0.1, y, false, 96, N, 0.12);
  band(o, rim, cx, cz, r + W + 0.2, lo, lo + 0.1, false);
  band(o, rim, cx, cz, r + W + 0.5, lo, y, true);
  o.disc(rim, cx, lo, cz, r + W + 0.5, 96, true, r + W + 0.2);
  annulus(o, F.ring, cx, lo + 0.1, cz, r + W, r + W + 0.2, N, 0.1);
  for (let i = 0; i < N; i++) o.at(cx, 0, cz, (i / N) * TAU, () => {
    const uv: [number, number, number, number] = [i + 0.01, 2, i + 0.99, 3];
    o.wall(F.ring, 0.006, r + W, 0.006, r, lo + 0.04, src, uv); o.wall(F.ring, -0.006, r, -0.006, r + W, lo + 0.04, src, uv);
    o.quad(F.ring, [-0.006, lo + 0.04, r], [0.006, lo + 0.04, r], [0.006, lo + 0.04, r + W], [-0.006, lo + 0.04, r + W], [i + 0.3, 2, i + 0.7, 2.02], 0);
  });
  o.tess = t;
  B.bakes.light(B.zone, [cx - 2, lo - 1.6, cz], [cx + 2, lo - 1.6, cz], 1.0, [0.97, 1, 0.97], 5, 1); // fill bounced under the disc
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; B.bakes.light(B.zone, [cx + Math.cos(a) * (r + 0.7), lo - 0.4, cz + Math.sin(a) * (r + 0.7)], null, 3.0, [0.97, 1, 0.97], 8, 0.7); }
}

/** Round column wrapped in advertising. */
export function wrappedColumn(B: Build, x: number, y: number, z: number, h: number, r = 0.95, turn = 0, first = 0) {
  const o = B.o, t = o.tess; o.tess = 0;
  band(o, M.skirt, x, z, r + 0.01, y, y + 0.12, true, 40);
  band(o, S.steel, x, z, r + 0.01, y + h - 0.3, y + h, true, 40);
  const n = 3, seg = 14, y0 = y + 0.12, y1 = y + h - 0.3;
  for (let k = 0; k < n; k++) {
    const uv = GFX.wraps[(k + first) % 3], f = gfx(0.3);
    for (let i = 0; i < seg; i++) {
      // Walking toward -angle runs left to right for a viewer outside.
      const a = turn - ((k + i / seg) / n) * TAU, b = turn - ((k + (i + 1) / seg) / n) * TAU;
      const u0 = uv[0] + ((uv[2] - uv[0]) * i) / seg, u1 = uv[0] + ((uv[2] - uv[0]) * (i + 1)) / seg;
      const rows = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1], q = o.count;
      for (const t of rows) for (const [an, u] of [[a, u0], [b, u1]]) {
        const ao = 1 - 0.35 * Math.exp(-Math.min(t, 1 - t) * 14);
        o.vert(shade(f, ao), x + Math.cos(an) * r, y0 + (y1 - y0) * t, z + Math.sin(an) * r, Math.cos(an), 0, Math.sin(an), u, uv[1] + (uv[3] - uv[1]) * t);
      }
      for (let j = 0; j < rows.length - 1; j++) { const p = q + j * 2; o.tri(p, p + 1, p + 3); o.tri(p, p + 3, p + 2); }
    }
  }
  o.tess = t;
  B.walk.solid(x - r * 0.85, y, z - r * 0.85, x + r * 0.85, y + h, z + r * 0.85); B.bakes.block(x - r * 0.8, y, z - r * 0.8, x + r * 0.8, y + h, z + r * 0.8);
}

/** Row of backlit campaign panels set between clad pilasters. */
export function adWall(B: Build, x: number, y: number, z: number, rot: number, n: number, k = 0) {
  const A = new At(B, x, y, z, rot), p = 1.7;
  A.draw((o) => {
    for (let i = 0; i < n; i++) lightbox(o, wrapAd(B.atlas, k + i * 3), (i - (n - 1) / 2) * p, 1.6, 0, 1.1, 1.75, 0, 0.12, S.steel, glow(0.7));
    for (let i = 0; i <= n; i++) {
      const c = (i - n / 2) * p;
      bevelBox(o, S.pier, c - 0.16, 0.14, 0, c + 0.16, 3.9, 0.35, 0.02, 'yYz');
      bevelBox(o, M.skirt, c - 0.17, 0, 0, c + 0.17, 0.14, 0.36, 0.02, 'yYz');
      A.block(c - 0.12, -0.1, -0.3, c + 0.12, 3.9, 0.3);
    }
  });
  A.solid((-n / 2) * p - 0.16, 0, (n / 2) * p + 0.16, 0.3, 3, null);
}

/** Exit D on the north wall and exit C on the west wall: [centre, width]. */
export const EXIT_D: [number, number] = [-6.5, 11], EXIT_C: [number, number] = [-96, 7];
const opening = ([c, w, h]: [number, number, number]): [number, number, number] => [c - w / 2, c + w / 2, h];
/** Openings the rotunda's walls need. */
export const OPENINGS = { d: opening([...EXIT_D, EXIT_H]), c: opening([...EXIT_C, EXIT_H]), office: opening(OFFICE) };

/** Wrapped columns around the ring, clear of the bullseye and of the walking routes. */
export const COLUMNS: [number, number][] = [[-10.2, -75.8], [11.6, -76.5], [-12.6, -87.4], [10.4, -101.2]];
export const COLUMN_R = 0.95;

/** Splits crowd areas so that none covers a column. */
export function clearColumns(g: Group) {
  const m = COLUMN_R + 0.5;
  for (const [x, z] of COLUMNS) {
    const h: Rect = [x - m, z - m, x + m, z + m];
    g.areas = g.areas.flatMap((a) => {
      const [x0, z0, x1, z1] = a.r;
      if (h[0] >= x1 || h[2] <= x0 || h[1] >= z1 || h[3] <= z0) return [a];
      const i0 = Math.max(x0, h[0]), i1 = Math.min(x1, h[2]);
      const parts: Rect[] = [[x0, z0, i0, z1], [i1, z0, x1, z1], [i0, z0, i1, h[1]], [i0, h[3], i1, z1]];
      return parts.filter((r) => r[2] - r[0] > 0.5 && r[3] - r[1] > 0.5).map((r) => ({ ...a, r }));
    });
  }
}

export function rotunda(B: Build, o: { west: number; east: number; north: number; y: number; ceil: number; c: [number, number]; g: Group }) {
  const { west, east, north, y, ceil, c, g } = o;
  rotundaRing(B, c[0], c[1], ceil, 6.5);
  exitD(B, EXIT_D[0], y, north, 0, EXIT_D[1]);
  exitC(B, west, y, EXIT_C[0], FE, EXIT_C[1]);
  COLUMNS.forEach(([x, z], i) => wrappedColumn(B, x, y, z, ceil - y, COLUMN_R, i * 1.3, i));
  adWall(B, west, y, -76, FE, 4, 1);
  adWall(B, east, y, -72, FW, 4, 2);
  adWall(B, east, y, -82.5, FW, 2, 5);
  g.spots.push({ p: [EXIT_D[0] + 3, y, north + 1.4], h: 0, pose: 'look' }, { p: [west + 1.3, y, EXIT_C[0] + 2], h: FE, pose: 'phone' }, { p: [west + 1.4, y, -75.2], h: FE, pose: 'look' });
}
