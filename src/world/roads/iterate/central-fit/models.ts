// Street furniture modelled after photographs of Central Boulevard, Raffles Quay and Shenton Way.
import { M, S, cross, dot, scaleHex, sub, type G, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import type { Fit } from './site';

const ZINC = 0x9c9fa2, BACK = 0x74777a, PRINT = 0xd6d6d6;
export const GRANITE = 0x9a978f, GRANITE_DK = 0x6c6b68, SOIL = 0x4a3d30;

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
  if (name === 'nowalk' || name === 'noentry' || name === 'noturn') roundel(g, f.img(name, 0), 0, y + h / 2, 0, w / 2);
  else plate(g, f.img(name, 0), 0, y, 0, w, h);
  if (sub) plate(g, f.img(sub, 0), 0, y - 0.36, 0, 0.6, 0.3);
  f.tally('signs');
}
/** Board on two posts with a framed back. */
export function board(f: Fit, g: G, name: string, w: number, h: number, y = 2.0) {
  for (const x of [-w * 0.32, w * 0.32]) post(g, x, -0.09, y + h - 0.1, 0.05);
  g.m(M.aluminium, 0x8a8d90).bx(-w / 2, y - 0.02, -0.05, w / 2, y, 0.01); g.bx(-w / 2, y + h, -0.05, w / 2, y + h + 0.02, 0.01);
  plate(g, f.img(name, 0), 0, y, 0, w, h);
  f.tally('signs');
}
/** Street name blades. */
export function blades(f: Fit, g: G, a: number, b: number) {
  post(g, 0, 0, 2.75, 0.04, 0x5a5e60);
  g.m(M.paint, 0x2e3032).cyl(0, -0.1, 0, 0.05, 0.7, 10);
  plate(g, f.img('street', a), 0, 2.75, 0.012, 1.2, 0.24, true);
  g.in(g.f.at(0, 0, 0, Math.PI / 2), () => plate(g, f.img('street', b), 0, 3.02, 0.012, 1.2, 0.24, true));
  f.tally('signs');
}

/** Grey bollard with a chevron band, as at the Exit E stop. */
export function bollard(f: Fit, g: G, x = 0, z = 0) {
  g.m(M.paint, 0x86898c).lathe(x, -0.1, z, [[0.11, 0], [0.11, 0.13], [0.085, 0.15], [0.085, 0.66]], 12, { ao: (t) => 0.55 + 0.45 * t });
  g.img(f.img('band', 0), 0.2, S.atlas, 0xdcdcdc).lathe(x, 0.56, z, [[0.087, 0], [0.087, 0.26]], 12);
  g.m(M.paint, 0x86898c).lathe(x, 0.82, z, [[0.085, 0], [0.085, 0.05], [0.07, 0.08], [0, 0.095]], 12);
  f.blob(g.f, x, z, 0.2, 0.2, 0.35);
  f.tally('bollards');
}
/** Bus stop pole. */
export function stopPole(f: Fit, g: G) {
  post(g, 0, -0.07, 3.15, 0.045);
  plate(g, f.img('stop', 0), 0, 1.8, 0, 0.55, 1.32, true);
  f.tally('signs');
}

/** Black oval litter bin with a domed lid and an ash tray, as on Raffles Quay. */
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

/** Stainless handrail along local points on the walking line. */
export function handrail(g: G, pts: V[], h = 0.9) {
  g.metal(0xb8babc, 0.3);
  const top = pts.map((p): V => [p[0], p[1] + h, p[2]]);
  g.tube(top, 0.025, 8, true);
  g.tube(pts.map((p): V => [p[0], p[1] + h * 0.55, p[2]]), 0.016, 6);
  for (const p of pts) g.rod([p[0], p[1] - 0.05, p[2]], [p[0], p[1] + h, p[2]], 0.022, 8);
}

/** Raised granite planter with a recessed foot, jointed cladding and an overhanging coping. */
export function planter(f: Fit, g: G, x0: number, x1: number, z0: number, z1: number, y: number, h: number, o: { hex?: number; green?: number; kind?: 'hedge' | 'broad' | 'none'; at?: number } = {}) {
  const hex = o.hex ?? GRANITE, t = 0.14, cap = 0.08, top = y + h;
  g.m(M.granite, 0x3e3d3c).bx(x0 + 0.04, y - 0.2, z0 + 0.04, x1 - 0.04, y + 0.08, z1 - 0.04, 12, 0.5);
  clad(f, g, x0, x1, z0, z1, y + 0.08, top - cap, hex);
  g.m(M.granite, scaleHex(hex, 1.06));
  const o2 = 0.025;
  g.bx(x0 - o2, top - cap, z1 - t, x1 + o2, top, z1 + o2);
  g.bx(x0 - o2, top - cap, z0 - o2, x1 + o2, top, z0 + t);
  g.bx(x0 - o2, top - cap, z0 + t, x0 + t, top, z1 - t, 48);
  g.bx(x1 - t, top - cap, z0 + t, x1 + o2, top, z1 - t, 48);
  g.m(M.soil, SOIL).top(x0 + t, z0 + t, x1 - t, z1 - t, top - 0.05, 0.6);
  if (o.kind !== 'none') f.bed(g.f, x0 + t - 0.04, x1 - t + 0.04, z0 + t - 0.04, z1 - t + 0.04, top - 0.08, o.green ?? 0.5, o.kind ?? 'hedge', o.at);
  f.tally('planters');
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

/** Flight of granite steps rising toward -z from z (the foot) with dark nosings. */
export function steps(f: Fit, g: G, x0: number, x1: number, z: number, y: number, n: number, rise = 0.15, tread = 0.36, hex = GRANITE) {
  for (let i = 0; i < n; i++) {
    const zf = z - i * tread, yt = y + (i + 1) * rise, zb = z - n * tread;
    g.m(M.granite, scaleHex(hex, f.rng.r(0.95, 1.03)));
    g.bx(x0, y - 0.2, zb, x1, yt, zf, 8 | 32, 0.6);
    g.m(M.granite, GRANITE_DK).top(x0, zf - 0.06, x1, zf - 0.01, yt + 0.004);
  }
}

/** Slatted timber seat laid on a step. */
export function timberSeat(g: G, x0: number, x1: number, z: number, y: number, d = 0.5, h = 0.12, boards = 3) {
  if (h > 0.07) g.m(M['steel-dark'], 0x2a2a2a).bx(x0 + 0.05, y, z - d + 0.05, x1 - 0.05, y + h - 0.05, z - 0.05, 12, 0.5);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = z - d + (d * i) / n;
    g.m(M.timber, scaleHex(0xc0703c, 0.92 + 0.06 * (i % 3))).bx(x0, y + h - 0.06, a + 0.008, x1, y + h, a + d / n - 0.008, 8, 0.7);
  }
  // Front boards dropping over the riser.
  for (let i = 0; i < boards; i++) g.m(M.timber, scaleHex(0xc0703c, 0.9 + 0.07 * i)).bx(x0, y + h - 0.06 - (i + 1) * 0.13 + 0.012, z, x1, y + h - 0.06 - i * 0.13, z + 0.05, 32, 0.75);
}

/** Striped beacon post with an amber globe, as at the Exit E crossing. */
export function beacon(f: Fit, g: G) {
  for (let i = 0; i < 8; i++) g.m(M.paint, i % 2 ? 0xd0a020 : 0x222224, 0, 0.5).cyl(0, i * 0.32 - 0.05, 0, 0.06, 0.32, 10, 0.06, false);
  g.m(M.paint, 0x222224).cyl(0, 2.5, 0, 0.09, 0.08, 10);
  g.m(S.gloss, 0xd8a020, 1.2).ball(0, 2.74, 0, 0.17, 12);
  f.blob(g.f, 0, 0, 0.2, 0.2, 0.3);
  f.tally('signs');
}
