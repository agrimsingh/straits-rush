// Street furniture modelled after photographs of each site.
import { M, S, lerp, scaleHex, type G, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import type { Fit } from './site';

export const ZINC = 0x9a9ea2, PALE = 0xd8d8d4, FRAME = 0xb4b6b6, WARM = 0xffe6c8, COOL = 0xf2f4ff;

/** Printed face in a frame, both sides when `two`. */
export function sign(g: G, r: Rect, x: number, y: number, z: number, w: number, h: number, em = 0.15, two = false, back = 0x6a6c6e) {
  g.flat(back, 0.5).bx(x - w / 2 - 0.015, y - 0.015, z - 0.03, x + w / 2 + 0.015, y + h + 0.015, z, 16 | (two ? 32 : 0));
  g.img(r, em, S.atlas, 0xd8d8d8).panel(x - w / 2, y, x + w / 2, y + h, z + 0.004);
  if (two) g.back(x - w / 2, y, x + w / 2, y + h, z - 0.034);
}
/** Round sign. */
export function round(g: G, r: Rect, x: number, y: number, z: number, rad: number) {
  g.img(r, 0.15, S.atlas, 0xd8d8d8).disc(x, y, z + 0.012, rad, 20);
  g.flat(0x6a6c6e, 0.5).disc(x, y, z - 0.012, rad, 20, -1);
}
export function post(g: G, x: number, z: number, h: number, r = 0.035, hex = ZINC) {
  g.m(M.paint, hex, 0, 0.4).cyl(x, -0.1, z, r, h + 0.1, 8);
}

/** Grey LTA bollard with a chevron band. */
export function bollard(f: Fit, g: G, x: number, z: number) {
  g.m(M.paint, 0x8c9094).lathe(x, -0.05, z, [[0.09, 0], [0.09, 0.55]], 10, { ao: (t) => 0.6 + 0.4 * t });
  g.img(f.img('band', 0), 0.2, S.atlas, 0xe0e0e0).lathe(x, 0.5, z, [[0.092, 0], [0.092, 0.28]], 10);
  g.m(M.paint, 0x8c9094).lathe(x, 0.78, z, [[0.09, 0], [0.09, 0.08], [0.06, 0.12], [0, 0.13]], 10);
}
/** Short granite bollard with a turned collar, as at Telok Ayer and the South Bridge corner. */
export function stoneBollard(g: G, x: number, z: number) {
  g.m(M.granite, 0x8a8680).lathe(x, -0.05, z, [[0.15, 0], [0.15, 0.72], [0.13, 0.8], [0.08, 0.85], [0, 0.86]], 12, { ao: (t) => 0.65 + 0.35 * t });
}
export function steelPost(g: G, x: number, z: number, h = 0.9) {
  g.m(M.paint, 0xb8bcc0, 0, 0.3).lathe(x, -0.05, z, [[0.06, 0], [0.06, h], [0.04, h + 0.04], [0, h + 0.05]], 8);
}

/** 240-litre wheelie bin. */
export function wheelie(f: Fit, g: G, x: number, z: number, yaw = 0, hex = 0x2c4a36) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    const a = 0.24, b = 0.29, c = 0.27, d = 0.34, y0 = 0.06, y1 = 0.98;
    g.flat(hex, 0.55);
    const A: V[] = [[-a, y0, c], [a, y0, c], [a, y0, -c], [-a, y0, -c]], B: V[] = [[-b, y1, d], [b, y1, d], [b, y1, -d], [-b, y1, -d]];
    for (let i = 0; i < 4; i++) g.quad(A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i], 0.55, 1);
    g.flat(scaleHex(hex, 0.85), 0.5).bx(-b - 0.02, y1 - 0.06, -d - 0.02, b + 0.02, y1, d + 0.02, 4);
    g.flat(scaleHex(hex, 0.9), 0.45).cbox(0, y1, 0.01, 0.64, 0.07, 0.76, 0.03);
    g.flat(scaleHex(hex, 0.7), 0.6).box(0, 0.45, c + 0.04, 0.3, 0.3, 0.05);
    g.rod([-0.25, y1 - 0.04, -d - 0.08], [0.25, y1 - 0.04, -d - 0.08], 0.02, 5);
    if (hex === 0x2c4a36) g.img(f.img('binmark', 0), 0).quad([-0.2, 0.76, 0.328], [0.2, 0.76, 0.328], [0.2, 0.9, 0.34], [-0.2, 0.9, 0.34]);
    g.m(S.rubber, 0x151515);
    for (const s of [-0.27, 0.27]) g.in(g.f.roll(s, 0.1, -0.24, Math.PI / 2), () => g.cyl(0, -0.03, 0, 0.1, 0.06, 10));
  });
  f.blob(g.f, x, z, 0.6, 0.7, 0.45);
}

/** Stainless litter bin of the kind at bus stops. */
export function litter(f: Fit, g: G, x: number, z: number) {
  g.m(M.paint, 0xa8acae, 0, 0.35).lathe(x, 0, z, [[0.2, 0], [0.22, 0.05], [0.22, 0.62]], 12, { ao: (t) => 0.6 + 0.4 * t });
  g.flat(0x1a1a1a).cyl(x, 0.62, z, 0.18, 0.16, 10, 0.18, false);
  g.m(M.paint, 0xa8acae, 0, 0.35).lathe(x, 0.78, z, [[0.23, 0], [0.23, 0.86 - 0.78], [0.15, 0.14], [0, 0.16]], 12);
  f.blob(g.f, x, z, 0.45, 0.45, 0.4);
}

/** Roadside utility cabinet. */
export function cabinet(f: Fit, g: G, x: number, z: number, w = 0.9, h = 1.3, hex = 0x9a9c98) {
  g.m(M.concrete, 0x8a8884).box(x, -0.1, z, w + 0.12, 0.25, 0.56, 8, 0.7);
  g.m(M.paint, hex).cbox(x, 0.15, z, w, h, 0.45, 0.02, 0.75);
  g.m(M.paint, scaleHex(hex, 0.9)).box(x, 0.15 + h, z, w + 0.06, 0.05, 0.52, 0);
  g.img(f.img('meter', 0)).panel(x - w / 2 + 0.05, 0.22, x + w / 2 - 0.05, 0.08 + h, z + 0.23);
  f.blob(g.f, x, z, w, 0.5);
}

/** Bench of separate moulded seats on a steel beam, along local x, facing +z. */
export function seats(g: G, x: number, z: number, n: number, hex = 0xa8acb0) {
  const w = n * 0.55;
  g.m(M.paint, 0x7a7e82, 0, 0.4).bx(x - w / 2, 0.34, z - 0.04, x + w / 2, 0.4, z + 0.04);
  for (const s of [-w / 2 + 0.3, w / 2 - 0.3]) { g.box(x + s, 0, z, 0.06, 0.36, 0.06); g.box(x + s, 0, z, 0.08, 0.03, 0.4); }
  g.m(M.paint, hex, 0, 0.35);
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + 0.275 + i * 0.55;
    g.grid(1, 4, (u, v) => { const t = v * 4; const P: [number, number][] = [[0.24, 0.42], [0.16, 0.46], [-0.14, 0.44], [-0.2, 0.56], [-0.24, 0.82]]; const k = Math.min(3, Math.floor(t)), q = t - k; return [cx - 0.22 + u * 0.44, P[k][1] + (P[k + 1][1] - P[k][1]) * q, z + P[k][0] + (P[k + 1][0] - P[k][0]) * q]; }, 0.44, 0.8, true);
  }
}
/** Flat slatted bench. */
export function bench(g: G, x: number, z: number, w: number, hex = 0x9a9ea2, mat: number = M.paint) {
  g.m(M.paint, 0x4a4c4e); for (const s of [-w / 2 + 0.2, w / 2 - 0.2]) g.box(x + s, 0, z, 0.06, 0.42, 0.3);
  g.m(mat, hex); for (let i = 0; i < 4; i++) g.bx(x - w / 2, 0.42, z - 0.2 + i * 0.105, x + w / 2, 0.46, z - 0.11 + i * 0.105);
}

/** Fluorescent batten under a soffit. */
export function batten(g: G, x: number, y: number, z: number, L = 1.2, along = true, hex = COOL, em = 3) {
  const a = along ? L / 2 : 0.08, b = along ? 0.08 : L / 2;
  g.flat(0xc8c8c4).bx(x - a, y - 0.05, z - b, x + a, y + 0.1, z + b, 4);
  g.glow(hex, em).bx(x - a + 0.02, y - 0.12, z - b + 0.02, x + a - 0.02, y - 0.05, z + b - 0.02, 4);
}

/** Bus stop pole with its service board, facing local +z. */
export function stopPole(f: Fit, g: G, i: number, y = 1.75) {
  post(g, 0, -0.06, y + 1.5, 0.045);
  sign(g, f.img('stop', i), 0, y, 0, 0.6, 1.5, 0.3, true);
}

/** Freestanding information case on two legs. */
export function infoCase(f: Fit, g: G, x: number, z: number, r: Rect, w = 0.9, h = 1.2, em = 0.4) {
  g.m(M.paint, ZINC); for (const s of [-w / 2, w / 2]) g.box(x + s, 0, z, 0.06, 1.0 + h, 0.06);
  g.m(M.paint, 0x7a7e82, 0, 0.4).bx(x - w / 2, 0.95, z - 0.05, x + w / 2, 1.05 + h, z + 0.05);
  g.board(r, em, 0xd0d0d0).panel(x - w / 2 + 0.05, 1.0, x + w / 2 - 0.05, 1.0 + h, z + 0.055);
  g.back(x - w / 2 + 0.05, 1.0, x + w / 2 - 0.05, 1.0 + h, z - 0.055);
}

/** Back screen of a shelter bay: dark frame around frosted panels. */
export function screen(g: G, x: number, z: number, w: number, n = 3) {
  const x0 = x - w / 2, x1 = x + w / 2, y0 = 0.25, y1 = 2.35;
  g.m(M.paint, 0x2e3134, 0, 0.4);
  g.bx(x0, y0 - 0.06, z - 0.04, x1, y0, z + 0.04); g.bx(x0, y1, z - 0.04, x1, y1 + 0.07, z + 0.04);
  for (let i = 0; i <= n; i++) { const px = x0 + (w * i) / n; g.bx(px - 0.035, i % n ? y0 : 0, z - 0.04, px + 0.035, y1, z + 0.04, 12); }
  g.bx(x0, 1.0, z - 0.03, x1, 1.04, z + 0.03, 3);
  for (let i = 0; i < n; i++) {
    const a = x0 + (w * i) / n + 0.035, b = a + w / n - 0.07;
    g.gloss(0x8e9a9c).quad2([a, 1.04, z], [b, 1.04, z], [b, y1, z], [a, y1, z]);
    g.gloss(0x4a5458).quad2([a, y0, z], [b, y0, z], [b, 1.0, z], [a, 1.0, z]);
  }
}

/** Freestanding lit information pylon, double sided. */
export function pylon(f: Fit, g: G, x: number, z: number, yaw = 0) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.m(M.paint, 0x8a8e92).box(0, 0, 0, 1.5, 0.12, 0.5);
    g.m(M.paint, 0x6a6e72).bx(-0.7, 0.1, -0.12, 0.7, 2.6, 0.12);
    g.board(f.img('ad', 0), 0.45, 0xc8c8c8).panel(-0.58, 0.6, 0.58, 2.4, 0.125);
    g.board(f.img('ad', 1), 0.45, 0xc8c8c8).back(-0.58, 0.6, 0.58, 2.4, -0.125);
    f.light(g.f.p(0, 1.5, 0.8), 0xe8e4ff, 1.2, 3);
  });
}

/** Tall black wayfinding pylon at the hotel drop-off. */
export function totem(f: Fit, g: G, x: number, z: number, yaw = 0) {
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.m(M.paint, 0x26282a).box(0, -0.1, 0, 0.8, 3.1, 0.22);
    g.board(f.img('totem', 0), 0.5, 0xd0d0d0).panel(-0.36, 1.1, 0.36, 2.9, 0.115);
    g.back(-0.36, 1.1, 0.36, 2.9, -0.115);
  });
}

/** Two-rail tubular railing between world points. */
export function rail(g: G, pts: V[], hex: number, h = 1.0, o: { mid?: number; bars?: number; r?: number; step?: number } = {}) {
  const r = o.r ?? 0.03, step = o.step ?? 2;
  g.m(M.paint, hex, 0, 0.45);
  for (const y of [h, o.mid ?? h * 0.55]) g.tubeW(pts.map((p) => [p[0], p[1] + y, p[2]] as V), y === h ? r : r * 0.8, 6, true);
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / step));
    for (let k = i ? 1 : 0; k <= n; k++) { const p = lerp(a, b, k / n); g.tubeW([[p[0], p[1] - 0.1, p[2]], [p[0], p[1] + h, p[2]]], r * 1.1, 6); }
    if (o.bars) for (let d = o.bars; d < L; d += o.bars) { const p = lerp(a, b, d / L); g.barW([p[0], p[1] + 0.15, p[2]], [p[0], p[1] + h, p[2]], 0.025); }
  }
}

/** Bicycle standing along local z. */
export function bike(g: G, x: number, z: number, hex: number) {
  g.in(g.f.at(x, 0, z, 0).roll(0, 0, 0, 0.08), () => {
    g.m(S.rubber, 0x181818);
    for (const c of [-0.52, 0.52]) g.tube(Array.from({ length: 13 }, (_, i) => [0, 0.34 + Math.sin((i / 12) * 6.2832) * 0.32, c + Math.cos((i / 12) * 6.2832) * 0.32] as V), 0.022, 4);
    g.gloss(hex);
    const A: V = [0, 0.34, -0.52], B: V = [0, 0.32, -0.05], C: V = [0, 0.82, -0.2], D: V = [0, 0.85, 0.36], E: V = [0, 0.34, 0.52];
    for (const [p, q] of [[A, B], [A, C], [B, C], [C, D], [B, D], [D, E]]) g.rod(p, q, 0.018, 4);
    g.flat(0x1a1a1a).box(0, 0.9, -0.22, 0.14, 0.05, 0.26, 0); g.rod([0, 0.82, -0.2], [0, 0.9, -0.22], 0.015, 4);
    g.rod([-0.28, 1.02, 0.32], [0.28, 1.02, 0.32], 0.015, 4); g.rod(D, [0, 1.02, 0.32], 0.018, 4);
  });
}
export function bikeRack(f: Fit, g: G, x: number, z: number, n: number) {
  for (let i = 0; i < n; i++) {
    const px = x + (i - (n - 1) / 2) * 0.8;
    g.m(M.paint, 0xa8acb0, 0, 0.35).tube([[px, 0, z - 0.35], [px, 0.65, z - 0.35], [px, 0.78, z - 0.22], [px, 0.78, z + 0.22], [px, 0.65, z + 0.35], [px, 0, z + 0.35]], 0.025, 5);
    if (f.rng.p(0.75)) bike(g, px + 0.12, z, f.rng.pick([0x9ac020, 0x9ac020, 0x3a8ac8, 0x2a2a2a, 0x8a2a24]));
  }
}

