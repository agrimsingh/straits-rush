// Street furniture modelled after photographs of Shenton Way and Park Street.
import { M, S, add, cross, dot, lerp, scaleHex, sub, up, type G, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import type { Fit } from './site';

const ZINC = 0x9c9fa2, BACK = 0x74777a, PRINT = 0xd6d6d6;
export const GRANITE = 0x9a978f, SOIL = 0x4a3d30;

/** World quad facing `toward`. */
export function quadTo(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1, uv?: number[]) {
  if (dot(cross(sub(b, a), sub(d, a)), toward) >= 0) g.quadW(a, b, c, d, ao0, ao1, uv);
  else g.quadW(b, a, d, c, ao0, ao1, uv && [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]);
}

/** Printed plate with a folded rim and a clamp to the post behind it. */
export function plate(g: G, r: Rect, x: number, y: number, z: number, w: number, h: number, two = false) {
  g.m(M.aluminium, BACK).bx(x - w / 2 - 0.012, y - 0.012, z - 0.025, x + w / 2 + 0.012, y + h + 0.012, z, 16 | (two ? 32 : 0));
  g.img(r, 0.12, S.atlas, PRINT).panel(x - w / 2, y, x + w / 2, y + h, z + 0.003);
  if (two) g.back(x - w / 2, y, x + w / 2, y + h, z - 0.028);
  else { g.m(M.aluminium, 0x8a8d90); for (const k of [0.22, 0.78]) g.bx(x - w * 0.4, y + h * k - 0.02, z - 0.045, x + w * 0.4, y + h * k + 0.02, z - 0.025, 16); }
}
export function roundel(g: G, r: Rect, x: number, y: number, z: number, rad = 0.3) {
  g.img(r, 0.12, S.atlas, PRINT).disc(x, y, z + 0.01, rad, 22);
  g.m(M.aluminium, BACK).disc(x, y, z - 0.012, rad, 22, -1);
  g.in(g.f.tilt(x, y, z - 0.012, Math.PI / 2), () => g.cyl(0, 0, 0, rad, 0.022, 22, rad, false));
}
export function post(g: G, x: number, z: number, h: number, r = 0.038, hex = ZINC) {
  g.m(M.aluminium, hex).cyl(x, -0.1, z, r, h + 0.1, 10);
  g.m(M.concrete, 0x7c7a76).cyl(x, -0.1, z, r + 0.06, 0.14, 10, r + 0.04);
}

/** Sign on a single post. */
export function signPost(f: Fit, g: G, name: string, w = 0.6, h = 0.6, y = 2.1, sub?: string) {
  post(g, 0, -0.07, y + h - 0.05);
  if (name === 'nowalk') roundel(g, f.img(name, 0), 0, y + h / 2, 0, w / 2);
  else plate(g, f.img(name, 0), 0, y, 0, w, h);
  if (sub) plate(g, f.img(sub, 0), 0, y - 0.36, 0, 0.6, 0.3);
  f.tally('signs');
}
/** Sign on two posts. */
export function board(f: Fit, g: G, name: string, w: number, h: number, y = 2.0) {
  for (const x of [-w * 0.32, w * 0.32]) post(g, x, -0.09, y + h - 0.1, 0.05);
  g.m(M.aluminium, 0x8a8d90).bx(-w / 2, y - 0.02, -0.05, w / 2, y, 0.01); g.bx(-w / 2, y + h, -0.05, w / 2, y + h + 0.02, 0.01);
  plate(g, f.img(name, 0), 0, y, 0, w, h);
  f.tally('signs');
}

/** Grey bollard with a chevron band, as at the bus stops on Shenton Way. */
export function bollard(f: Fit, g: G, x = 0, z = 0) {
  g.m(M.paint, 0x86898c).lathe(x, -0.1, z, [[0.11, 0], [0.11, 0.13], [0.085, 0.15], [0.085, 0.66]], 12, { ao: (t) => 0.55 + 0.45 * t });
  g.img(f.img('band', 0), 0.2, S.atlas, 0xdcdcdc).lathe(x, 0.56, z, [[0.087, 0], [0.087, 0.26]], 12);
  g.m(M.paint, 0x86898c).lathe(x, 0.82, z, [[0.085, 0], [0.085, 0.05], [0.07, 0.08], [0, 0.095]], 12);
  f.blob(g.f, x, z, 0.2, 0.2, 0.35);
  f.tally('bollards');
}
/** Bus stop pole. */
export function stopPole(f: Fit, g: G, i = 0) {
  post(g, 0, -0.07, 3.15, 0.045);
  plate(g, f.img('stop', i), 0, 1.8, 0, 0.55, 1.32, true);
  f.tally('signs');
}

/** Black oval litter bin with a domed lid and an ash tray. */
export function bin(f: Fit, g: G, x = 0, z = 0) {
  const sz = 0.78;
  g.m(M.paint, 0x26272a, 0, 0.45).lathe(x, -0.05, z, [[0.25, 0], [0.27, 0.08], [0.27, 0.72], [0.25, 0.74]], 16, { sz, ao: (t) => 0.6 + 0.4 * t });
  g.flat(0x0e0e0e, 0.9).lathe(x, 0.69, z, [[0.2, 0], [0.2, 0.14]], 12, { sz });
  g.m(M.paint, 0x2c2d30, 0, 0.4).lathe(x, 0.69, z, [[0.27, 0], [0.27, 0.14]], 16, { sz, a0: Math.PI * 0.85, a1: Math.PI * 2.15 });
  g.lathe(x, 0.83, z, [[0.27, 0], [0.27, 0.08], [0.22, 0.14], [0.1, 0.16]], 16, { sz });
  g.metal(0xa8a8a4, 0.4).cyl(x, 0.98, z, 0.09, 0.015, 10);
  f.blob(g.f, x, z, 0.5, 0.4, 0.45);
  f.tally('bins');
}

/** Utility cabinet on a concrete plinth: separate doors, rain hood, louvres and a warning label. */
export function cabinet(f: Fit, g: G, w = 0.9, h = 1.2, d = 0.5, hex = 0x8e9296, meter = false) {
  const y0 = 0.12, z = d / 2;
  g.m(M.concrete, 0x8a8782).cbox(0, -0.15, 0, w + 0.14, y0 + 0.15, d + 0.14, 0.02, 0.7);
  g.m(M.paint, scaleHex(hex, 0.8), 0, 0.5).cbox(0, y0, 0, w, h, d, 0.015, 0.7);
  g.m(M.paint, hex, 0, 0.5).cbox(0, y0 + h, 0.01, w + 0.06, 0.06, d + 0.08, 0.02);
  const n = w > 0.75 ? 2 : 1, dw = (w - 0.06) / n;
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + 0.03 + i * dw + 0.008, x1 = x0 + dw - 0.016, xm = (x0 + x1) / 2;
    g.m(M.paint, hex, 0, 0.5).bx(x0, y0 + 0.05, z, x1, y0 + h - 0.05, z + 0.015, 32, 0.8);
    // Pressed louvres.
    g.m(M.paint, scaleHex(hex, 0.7));
    for (let k = 0; k < 5; k++) { const y = y0 + 0.14 + k * 0.045; g.quad([xm - dw * 0.3, y, z + 0.03], [xm + dw * 0.3, y, z + 0.03], [xm + dw * 0.3, y + 0.03, z + 0.016], [xm - dw * 0.3, y + 0.03, z + 0.016], 0.5, 1); }
    g.metal(0x55585a, 0.4).box(n === 2 ? (i ? x0 + 0.05 : x1 - 0.05) : x1 - 0.06, y0 + h * 0.5, z + 0.025, 0.025, 0.14, 0.025);
    const r = meter && i === 0 ? 'meter' : 'warn', s = meter && i === 0 ? 0.26 : 0.16;
    if (i === 0 || n === 2 && meter) g.img(f.img(r, 0), 0, S.atlas, PRINT).panel(xm - s / 2, y0 + h - 0.16 - s * 1.33, xm + s / 2, y0 + h - 0.16, z + 0.019);
  }
  f.blob(g.f, 0, 0, w, d, 0.45);
  f.tally('cabinets');
}

/** Block of granite clad in jointed panels. */
export function clad(f: Fit, g: G, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, hex = GRANITE, top = false) {
  g.m(M.granite, scaleHex(hex, 0.55)).bx(x0 + 0.01, y0, z0 + 0.01, x1 - 0.01, y1, z1 - 0.01, top ? 8 : 12, 0.6);
  const run = (a: number, b: number, put: (u0: number, u1: number) => void) => {
    const n = Math.max(1, Math.round((b - a) / 1.2));
    for (let i = 0; i < n; i++) { g.m(M.granite, scaleHex(hex, f.rng.r(0.92, 1.05))); put(a + ((b - a) * i) / n + 0.006, a + ((b - a) * (i + 1)) / n - 0.006); }
  };
  run(x0, x1, (u, v) => { g.panel(u, y0, v, y1, z1, 0.65, 0.95); g.back(u, y0, v, y1, z0); });
  run(z0, z1, (u, v) => {
    g.quad([x1, y0, v], [x1, y0, u], [x1, y1, u], [x1, y1, v], 0.65, 0.95);
    g.quad([x0, y0, u], [x0, y0, v], [x0, y1, v], [x0, y1, u], 0.65, 0.95);
  });
  if (top) g.m(S.slabs, scaleHex(hex, 1.05), 0, 3.6).top(x0, z0, x1, z1, y1);
}

/** Square grey bollard, as at the side road by V on Shenton. */
export function postBollard(f: Fit, g: G) {
  g.m(M.granite, 0x8e8c88).cbox(0, -0.1, 0, 0.22, 1.0, 0.22, 0.02, 0.6);
  g.m(M.granite, 0x5a5956).box(0, 0.7, 0, 0.226, 0.05, 0.226, 12);
  f.blob(g.f, 0, 0, 0.3, 0.3, 0.35);
  f.tally('bollards');
}

/** Red pillar hydrant. */
export function hydrant(f: Fit, g: G) {
  g.m(M.paint, 0xa82a20, 0, 0.45).lathe(0, -0.05, 0, [[0.16, 0], [0.16, 0.1], [0.11, 0.13], [0.11, 0.62], [0.14, 0.64], [0.14, 0.7], [0.1, 0.78], [0.03, 0.84], [0, 0.85]], 12, { ao: (t) => 0.6 + 0.4 * t });
  g.m(M.paint, 0xc8a030, 0, 0.45);
  for (const s of [-1, 1]) g.rod([s * 0.08, 0.45, 0], [s * 0.2, 0.45, 0], 0.06, 8);
  g.rod([0, 0.45, 0.08], [0, 0.45, 0.2], 0.07, 8);
  f.tally('hydrants');
}

/** Railing of thin vertical bars between world points on the ground line. */
export function barRail(g: G, pts: V[], hex: number, h = 1.1, pitch = 0.16) {
  g.m(M.paint, hex, 0, 0.5);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, d = sub(b, a), L = Math.hypot(d[0], d[2]);
    if (L < 0.05) continue;
    const t: V = [d[0] / L, 0, d[2] / L], n: V = [-t[2], 0, t[0]];
    g.barW(up(a, h), up(b, h), 0.05, 0.045);
    g.barW(up(a, 0.14), up(b, 0.14), 0.035, 0.035);
    g.barW(up(a, -0.1), up(a, h + 0.04), 0.07);
    if (i === pts.length - 2) g.barW(up(b, -0.1), up(b, h + 0.04), 0.07);
    const k = Math.max(1, Math.round(L / pitch));
    for (let j = 1; j < k; j++) {
      const p = lerp(a, b, j / k), w = 0.014;
      // Two crossed strips read as a bar from any side.
      for (const [u, v] of [[t, n], [n, t]] as const) {
        const A0 = add(up(p, 0.14), u, -w), B0 = add(up(p, 0.14), u, w), A1 = add(up(p, h), u, -w), B1 = add(up(p, h), u, w);
        quadTo(g, A0, B0, B1, A1, v, 0.7, 1); quadTo(g, A0, B0, B1, A1, [-v[0], 0, -v[2]], 0.7, 1);
      }
    }
  }
}

/** Tubular steel handrail with three rails along world points. */
export function tubeRail(g: G, pts: V[], h = 1.0, rails = [1, 0.68, 0.36]) {
  g.m(M.paint, 0xb8babc, 0, 0.4);
  for (const k of rails) g.tubeW(pts.map((p) => up(p, h * k)), k === 1 ? 0.035 : 0.025, 6);
  for (const p of pts) g.tubeW([up(p, -0.05), up(p, h)], 0.032, 6);
}
