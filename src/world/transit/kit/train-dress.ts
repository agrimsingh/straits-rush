/** Small interior fittings seen in photographs of the cars. */
import type { UV } from './atlas';
import { P, type Surf, type V3 } from './mesh';
import { DOOR_H } from './stock';
import { Geo, add, decal, lerp, norm, range, type V2 } from './train-geo';
import { BAY_X, CAV_IN, PIL_X, litSurf, mat } from './train-shell';

export const aspectOf = (uv: UV) => Math.abs(uv[2] - uv[0]) / Math.max(1e-6, Math.abs(uv[3] - uv[1]));
const UP: V3 = [0, 1, 0];

/** Label on a side wall at |x|, facing the aisle. */
export function label(b: Geo, s: number, x: number, y: number, z: number, h: number, uv: UV, f: Surf = mat.paper) {
  decal(b, f, [s * (x - 0.004), y, z], [0, 0, s], UP, h * aspectOf(uv), h, [-s, 0, 0], uv);
}
/** Label on an end wall at z, facing back into the car from end `e`. */
export function endLabel(b: Geo, e: number, x: number, y: number, z: number, h: number, uv: UV, f: Surf = mat.paper) {
  decal(b, f, [x, y, z - e * 0.004], [-e, 0, 0], UP, h * aspectOf(uv), h, [0, 0, -e], uv);
}
/** Moulded housing on a side wall. Returns |x| of its face. */
export function housing(b: Geo, f: Surf, s: number, x: number, y: number, z: number, w: number, h: number, d: number, r: number) {
  b.pad(f, [s * x, y, z], [0, 0, s], UP, [-s, 0, 0], w, h, d, r);
  return x - d;
}

const LEVELS = [0, 0.12, 0.3, 0.55, 0.9, 1.3, 1.65, 1.85, DOOR_H], FULL = LEVELS, LEAN = [0, 0.25, 0.7, 1.3, 1.8, DOOR_H];

/** Door-pocket pillar with rolled corners. `z` is the doorway edge and `dir` points away from the doorway. */
export function pillar(b: Geo, wall: Surf, jamb: Surf, s: number, z: number, dir: number, kick: number, lean = false) {
  const r = 0.03, n = lean ? 2 : 3, LEVELS = lean ? LEAN : FULL;
  // plan outline as [|x|, distance from the doorway] with outward normals
  const ring: [number, number, number, number][] = [[CAV_IN, 0, 0, -1]];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; ring.push([PIL_X + r - r * Math.sin(a), r - r * Math.cos(a), -Math.sin(a), -Math.cos(a)]); }
  if (!lean) ring.push([PIL_X, 0.2, -1, 0]);
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; ring.push([PIL_X + r - r * Math.cos(a), 0.4 - r + r * Math.sin(a), -Math.cos(a), Math.sin(a)]); }
  ring.push([BAY_X, 0.4, 0, 1]);
  const run = (f: Surf, from: number, to: number, ys: number[], grow = 0) => {
    const base = b.count, n = to - from + 1;
    for (const y of ys) for (let i = from; i <= to; i++) {
      const [x, d, nx, nd] = ring[i];
      b.vert(f, s * (x + nx * grow), y, z + dir * (d + nd * grow), s * nx, 0, dir * nd, d + x, y);
    }
    for (let j = 1; j < ys.length; j++) for (let i = 1; i < n; i++) { const k = base + j * n + i; b.triF(k - n - 1, k - n, k); b.triF(k - n - 1, k, k - 1); }
  };
  const last = ring.length - 1;
  if (jamb === wall) run(wall, 0, last, LEVELS);
  else { run(jamb, 0, n + 1, LEVELS); run(wall, n + 1, last, LEVELS); }
  run(mat.steel, 1, last, lean ? [0, kick] : [0, kick * 0.5, kick], 0.003);
}

/** Flat lining on a side wall, divided so baked light can vary across it. */
export function lining(b: Geo, f: Surf, s: number, x: number, z0: number, z1: number, y0 = 0, y1 = DOOR_H, step = 0.6) {
  const a = Math.min(z0, z1), c = Math.max(z0, z1);
  if (c - a < 1e-4 || y1 - y0 < 1e-4) return;
  const ys = [y0, ...(step > 0.7 ? LEAN : LEVELS).filter((y) => y > y0 + 0.05 && y < y1 - 0.05), y1];
  b.lattice(f, range(a, c, Math.max(1, Math.round((c - a) / step))), ys, (z, y) => [s * x, y, z], [-s, 0, 0]);
}

/** Ceiling luminaire: a diffuser in a shallow bezel. */
export function luminaire(b: Geo, f: Surf, x: number, y: number, z0: number, z1: number, hw: number, trim: Surf) {
  b.ry(f, y - 0.012, x - hw, x + hw, z0, z1, -1);
  for (const k of [-1, 1]) {
    const e = x + k * hw;
    b.q(trim, [e, y - 0.012, z0], [e, y - 0.012, z1], [e + k * 0.018, y + 0.004, z1], [e + k * 0.018, y + 0.004, z0], [k, -1, 0]);
  }
}

/** Dome camera under the ceiling. */
export function dome(b: Geo, x: number, y: number, z: number) {
  b.tube({ c: 0xc8c8c4, r: 0.45 }, [x, y + 0.01, z], [x, y - 0.025, z], 0.065, 8, false, 0.055);
  b.tube({ c: 0x1c1e22, r: 0.2 }, [x, y - 0.025, z], [x, y - 0.06, z], 0.048, 8, true, 0.022);
}

/** Round speaker grille. */
export function speaker(b: Geo, c: V3, n: V3, r = 0.07) {
  b.dot({ c: 0xb0b1ae, r: 0.6 }, c, n, r, 10);
  b.dot({ c: 0x8c8e8e, p: P.louvre, r: 0.7 }, add(c, n, 0.003), n, r * 0.78, 10);
}

/** Collar where a hanger meets the ceiling. */
export function collar(b: Geo, f: Surf, x: number, y: number, z: number) {
  b.tube(f, [x, y - 0.05, z], [x, y + 0.01, z], 0.015, 6, false, 0.032);
}

/** Double-sided display hung from the ceiling. */
export function hungDisplay(b: Geo, z: number, top: number, y: number, w: number, h: number, shell: Surf, uv: UV | undefined, tint: number, rail: Surf) {
  b.bbox(shell, -w / 2 - 0.04, y - h / 2 - 0.025, z - 0.035, w / 2 + 0.04, y + h / 2 + 0.025, z + 0.035, 0.015);
  for (const x of [-w * 0.32, w * 0.32]) b.cyl(rail, x, y + h / 2, z, 0.012, top - y - h / 2 + 0.02, 5);
  for (const e of [-1, 1]) {
    decal(b, mat.black, [0, y, z + e * 0.037], [e, 0, 0], UP, w + 0.03, h + 0.02, [0, 0, e]);
    if (uv) decal(b, litSurf(1.2, tint), [0, y, z + e * 0.04], [e, 0, 0], UP, w, h, [0, 0, e], uv);
  }
}

/** Fire extinguisher in an open cabinet on an end wall. */
export function extinguisher(b: Geo, g: Geo, e: number, x: number, z: number) {
  const red: Surf = { c: 0xa82c28, r: 0.38 }, zc = z - e * 0.075;
  b.rz({ c: 0x2a2c2e, r: 0.7, ao: 0.6 }, z - e * 0.006, x - 0.12, x + 0.12, 0.38, 0.98, -e);
  const fr: Surf = { c: 0x8e9296, r: 0.4, m: 0.6 }, zf = z - e * 0.15;
  for (const k of [-1, 1]) b.bbox(fr, x + k * 0.12, 0.38, z, x + k * 0.135, 0.98, zf, 0.004);
  b.bbox(fr, x - 0.135, 0.365, z, x + 0.135, 0.38, zf, 0.004); b.bbox(fr, x - 0.135, 0.98, z, x + 0.135, 0.995, zf, 0.004);
  b.cyl(red, x, 0.42, zc, 0.062, 0.36, 10);
  b.tube(red, [x, 0.78, zc], [x, 0.83, zc], 0.062, 10, false, 0.025);
  b.cyl(mat.steel, x, 0.83, zc, 0.02, 0.05, 6);
  b.box(mat.black, x - 0.06, 0.88, zc - 0.012, x + 0.05, 0.9, zc + 0.012);
  b.rz({ c: 0xd8d8d0, r: 0.5 }, zc - e * 0.064, x - 0.035, x + 0.035, 0.55, 0.7, -e);
  b.rod(mat.rubber, [[x + 0.02, 0.86, zc], [x + 0.09, 0.82, zc], [x + 0.085, 0.55, zc]], 0.009, 0.04, 4, 1);
  g.rz({ c: 0x2a3436, r: 0.08, e: 0.15 * 8 }, zf, x - 0.12, x + 0.12, 0.38, 0.98, -e);
}

/** Raised bezel around a display on the cove. */
export function bezel(b: Geo, f: Surf, c: V3, R: V3, U: V3, n: V3, w: number, h: number, d = 0.02) {
  b.pad(f, c, R, U, n, w, h, d, 0.03, 2);
}

/** Perch bench: a row of leaning pads on a carrier, as on the refurbished C751A. */
export function perchRow(b: Geo, s: number, zc: number, n: number, c: number) {
  const pitch = 0.47, L = n * pitch, z0 = zc - L / 2, z1 = zc + L / 2, x = BAY_X;
  const M = (p: V2[]): V2[] => p.map(([a, y]) => [s * a, y]);
  const carrier: Surf = { c: 0xb8bab8, r: 0.45 };
  b.solid(carrier, M([[x, 0.66], [x - 0.2, 0.7], [x - 0.21, 0.74], [x - 0.08, 0.95], [x, 0.96]]), z0 - 0.02, z1 + 0.02, { soft: 0.3 });
  const pad = M([[x - 0.19, 0.7], [x - 0.235, 0.71], [x - 0.245, 0.75], [x - 0.2, 0.84], [x - 0.13, 0.95], [x - 0.09, 0.975], [x - 0.07, 0.95]]);
  for (let i = 0; i < n; i++) {
    const a = z0 + i * pitch;
    b.sweep({ c, r: 0.32 }, pad, [a + 0.012, a + pitch - 0.012], -s, { caps: true, soft: 0.3, ao: (k) => (k === 0 || k === 6 ? 0.7 : 1) });
  }
  for (const z of [z0 + 0.2, zc, z1 - 0.2]) b.box(mat.steel, s * x, 0.6, z - 0.02, s * (x - 0.14), 0.7, z + 0.02, s > 0 ? 'X' : 'x');
}

/** Point and frame on a cove slope. */
export function coveFrame(cA: V2, cB: V2, s: number, z: number, t: number, lift: number) {
  const up = norm([cB[0] - cA[0], cB[1] - cA[1], 0]);
  const U: V3 = [s * up[0], up[1], 0], n: V3 = [-s * up[1], up[0], 0], R: V3 = [0, 0, s];
  return { c: add([s * lerp(cA[0], cB[0], t), lerp(cA[1], cB[1], t), z], n, lift), R, U, n };
}

/** Arc of a digit stroke in glyph units (x 0..0.5, y 0..1). */
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 8): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = (lerp(a0, a1, i / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
const SIX_GLYPH: V2[] = [...arc(0.27, 0.55, 0.27, 0.45, 50, 180, 5), ...arc(0.25, 0.29, 0.25, 0.29, 180, 540, 10)];
const GLYPHS: V2[][][] = [
  [arc(0.25, 0.5, 0.25, 0.5, 0, 360, 12)],
  [[[0.08, 0.8], [0.28, 1], [0.28, 0]]],
  [[...arc(0.25, 0.73, 0.24, 0.27, 170, -40, 7), [0, 0], [0.5, 0]]],
  [[...arc(0.24, 0.77, 0.22, 0.23, 160, -90, 7), ...arc(0.24, 0.27, 0.26, 0.27, 90, -160, 8)]],
  [[[0.38, 0], [0.38, 1], [0, 0.3], [0.52, 0.3]]],
  [[[0.46, 1], [0.08, 1], [0.04, 0.55], ...arc(0.24, 0.33, 0.26, 0.33, 140, -155, 9)]],
  [SIX_GLYPH],
  [[[0, 1], [0.5, 1], [0.16, 0]]],
  [arc(0.25, 0.77, 0.21, 0.23, 0, 360, 10), arc(0.25, 0.27, 0.25, 0.27, 0, 360, 10)],
  [SIX_GLYPH.map(([x, y]): V2 => [0.5 - x, 1 - y])],
];

/** Vinyl digits applied straight onto a panel, centred at c. `h` is the cap height. */
export function digits(b: Geo, s: string, c: V3, R: V3, n: V3, h: number, f: Surf = { c: 0x26282b, r: 0.45 }) {
  const adv = 0.82, w = 0.095, x0 = -((s.length - 1) * adv + 0.5) / 2;
  [...s].forEach((ch, i) => {
    const at = (p: V2): V3 => add(add(c, R, (x0 + i * adv + p[0]) * h), UP, (p[1] - 0.5) * h);
    for (const g of GLYPHS[+ch] ?? []) {
      const side = (k: number, o: number): V2 => {
        const p = g[Math.max(0, k - 1)], q = g[Math.min(g.length - 1, k + 1)], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
        return [g[k][0] - (dy / l) * w * o, g[k][1] + (dx / l) * w * o];
      };
      for (let k = 0; k + 1 < g.length; k++) {
        const p = g[k], q = g[k + 1], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
        // square off sharp corners by extending each leg
        const sharp = (j: number) => {
          if (j <= 0 || j >= g.length - 1) return false;
          const A = g[j - 1], B = g[j], C = g[j + 1], u = Math.hypot(B[0] - A[0], B[1] - A[1]), v = Math.hypot(C[0] - B[0], C[1] - B[1]);
          return ((B[0] - A[0]) * (C[0] - B[0]) + (B[1] - A[1]) * (C[1] - B[1])) / (u * v || 1) < 0.7;
        };
        const end = (j: number, o: number, ext: number): V3 => at(sharp(j) ? [g[j][0] + (dx / l) * w * ext - (dy / l) * w * o, g[j][1] + (dy / l) * w * ext + (dx / l) * w * o] : side(j, o));
        b.q(f, end(k, -1, -0.6), end(k + 1, -1, 0.6), end(k + 1, 1, 0.6), end(k, 1, -0.6), n);
      }
    }
  });
}
