// Emblem and small street furniture for City House.
import { add3, at, C, circle, E, disc, face, I, lathe, LOCAL, M, out3, plate, S, sub, sub3, tube } from './kit';
import type { HeroFrame, HeroMesh, HeroModule, HeroSurface, Lod, Vec2, Vec3 } from './kit';
import { bbox3, K, quadTile } from './look';

/** Stroke along a polyline in a facade plane. */
function stroke(m: HeroMesh, f: HeroFrame, pts: Vec2[], w: number, d0: number, d1: number, closed = false) {
  const n = pts.length, L: Vec2[] = [], R: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let x = b[0] - a[0], y = b[1] - a[1]; const l = Math.hypot(x, y) || 1; x /= l; y /= l;
    L.push([pts[i][0] - y * w / 2, pts[i][1] + x * w / 2]); R.push([pts[i][0] + y * w / 2, pts[i][1] - x * w / 2]);
  }
  const P = (p: Vec2, d: number) => at(f, p[0], p[1], d);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    face(m, P(R[i], d1), P(R[j], d1), P(L[j], d1), P(L[i], d1), out3(f));
    if (d1 - d0 > 0.01) {
      const nx = L[i][0] - R[i][0], ny = L[i][1] - R[i][1], tw: Vec3 = [f.t[0] * nx, ny, f.t[1] * nx];
      face(m, P(L[i], d0), P(L[j], d0), P(L[j], d1), P(L[i], d1), tw);
      face(m, P(R[i], d0), P(R[j], d0), P(R[j], d1), P(R[i], d1), [-tw[0], -tw[1], -tw[2]]);
    }
  }
}

const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });

/** Shield with the interlaced CDL monogram. `k` is half its width. */
export function shield(m: HeroMesh, lod: Lod, f: HeroFrame, c: number, h: number, k: number, filled: boolean) {
  const T = (p: Vec2[]): Vec2[] => p.map(([x, y]) => [c + x * k, h + y * k]);
  const outline: Vec2[] = [[-1, 0.95], [1, 0.95], [0.8, 0.72], [0.8, -0.62], [0, -0.98], [-0.8, -0.62], [-0.8, 0.72]];
  const th = lod === 0 ? 0.08 * k : 0;
  const n = lod === 0 ? 14 : lod === 1 ? 6 : 4;
  let d = 0.04;
  // after dark the outline and letters of the tower emblems glow gold over a dim field
  const lit = S('bronze', '#c8b48a', { rough: 0.4, metal: 0.4, glow: 1.3, glowColor: '#ffd070' });
  if (filled) {
    m.use(K.gold);
    plate(m, f, T([[-0.8, -0.62], [0, -0.98], [0.8, -0.62], [0.8, 0.72], [-0.8, 0.72]]), d, d + th);
    plate(m, f, T([[-0.8, 0.72], [0.8, 0.72], [1, 0.95], [-1, 0.95]]), d, d + th);
    d += th;
    m.use(lit); stroke(m, f, T(outline), 0.08 * k, 0.04, d + 0.06, true);
  } else {
    m.use(K.silverDark); stroke(m, f, T(outline), 0.1 * k, d, d + th, true);
    m.use(K.silver);
  }
  if (lod === 2 && !filled) return;
  const w = (filled ? 0.12 : 0.16) * k, e = d + (lod === 0 ? 0.06 * k + 0.02 : 0.05);
  stroke(m, f, T(arc(-0.1, 0.42, 0.42, 0.34, 30, 300, n)), w, d, e);
  stroke(m, f, T(arc(0.1, 0.0, 0.44, 0.36, 110, -110, n)), w, d, e + 0.01);
  stroke(m, f, T([[0.04, 0.44], [-0.2, -0.24]]), w * 1.1, d, e + 0.02);
  stroke(m, f, T([[0.26, 0.12], [0.0, -0.6]]), w * 1.1, d, e + 0.02);
  stroke(m, f, T([[-0.16, -0.6], [0.4, -0.6], [0.48, -0.48]]), w * 0.8, d, e + 0.02);
  if (lod === 2) return;
  stroke(m, f, T([[-0.34, -0.24], [-0.04, -0.24]]), w * 0.7, d, e + 0.02);
  stroke(m, f, T([[-0.08, 0.44], [0.16, 0.44]]), w * 0.7, d, e + 0.02);
}

// ---------- modules ----------
export const binModule = (m: HeroMesh) => m.module('bin', (q) => {
  q.use(M.steel); lathe(q, [0, 0, 0], [[0.24, 0], [0.26, 0.03], [0.26, 0.78], [0.25, 0.8]], 12);
  q.use(M.black); q.cyl(0, 0, 0.265, 0.55, 0.72, 12, 0.265, false);
  q.use(M.steel); lathe(q, [0, 0, 0], [[0.25, 0.8], [0.2, 0.86], [0.08, 0.88]], 12);
  q.use(M.void); disc(q, [0, 0.881, 0], 0.08, 8);
  q.use(M.dark); q.cyl(0, 0, 0.27, 0, 0.06, 12, 0.27, false);
});

/** Ceiling CCTV dome. */
export const cctvModule = (m: HeroMesh) => m.module('cctv', (q) => {
  q.use(C('#c8c6c0', { indoor: 0.3 })); q.cyl(0, 0, 0.1, -0.06, 0, 8, 0.1, false);
  q.use(M.black); lathe(q, [0, 0, 0], [[0.01, -0.17], [0.07, -0.13], [0.09, -0.06]], 8);
});

/** Recessed downlight with a trim ring. */
export const lampModule = (m: HeroMesh) => m.module('lamp', (q) => {
  q.use(M.dark); disc(q, [0, -0.015, 0], 0.14, 8, true);
  q.use(M.lamp); disc(q, [0, -0.025, 0], 0.1, 8, true);
});

/** Small point fixing for frameless glass. */
export const spiderModule = (m: HeroMesh) => m.module('spider', (q) => {
  q.use(S('steel-brushed', '#6a6e6e', { rough: 0.45 }));
  for (const x of [-0.06, 0.06]) plate(q, LOCAL, circle(x, 0, 0.025, 6), 0, 0.02);
  q.rect(LOCAL, -0.06, -0.01, 0.06, 0.01, 0.015);
});

/** A-frame signboard. */
export const aframeModule = (m: HeroMesh) => m.module('aframe', (q) => {
  for (const k of [1, -1]) {
    const g = sub(LOCAL, 0, 0, k > 0 ? 0 : Math.PI);
    q.use(M.dark); face(q, at(g, -0.3, 0, 0.25), at(g, 0.3, 0, 0.25), at(g, 0.3, 0.95, 0.02), at(g, -0.3, 0.95, 0.02), out3(g));
    q.use(C('#b8b4a8')); face(q, at(g, -0.22, 0.55, 0.13), at(g, 0.22, 0.55, 0.13), at(g, 0.22, 0.8, 0.07), at(g, -0.22, 0.8, 0.07), out3(g));
    q.use(C('#8a6a4a')); face(q, at(g, -0.18, 0.25, 0.205), at(g, 0.1, 0.25, 0.205), at(g, 0.1, 0.45, 0.157), at(g, -0.18, 0.45, 0.157), out3(g));
  }
});

/** Café parasol in blue-green cloth with lettering on every other valance. */
export const parasolModule = (m: HeroMesh) => m.module('parasol', (q) => {
  q.use(M.dark); q.cyl(0, 0, 0.3, 0, 0.08, 8, 0.26);
  q.use(S('timber', '#7a5c44')); q.cyl(0, 0, 0.03, 0.08, 2.6, 6, 0.03, false);
  const cloth = S('fabric', '#00645c', { rough: 0.95, wear: 0, sculpt: 'parasol', weather: 0 }), under = S('fabric', '#06443e', { rough: 0.95, indoor: 0.2 });
  const n = 8, R = 1.6, pt = (i: number, r: number, h: number): Vec3 => [Math.cos((i / n) * 6.2832) * r, h, Math.sin((i / n) * 6.2832) * r];
  const H0 = 2.25, H1 = 2.7;
  for (let i = 0; i < n; i++) {
    // wound so the cloth faces outward
    const a = pt(i + 1, R, H0), b = pt(i, R, H0), ta = pt(i + 1, 0.05, H1), tb = pt(i, 0.05, H1);
    const u0 = (i % 2) * 0.5, u1 = u0 + 0.5;
    const lo = (p: Vec3): Vec3 => [p[0], H0 - 0.24, p[2]];
    q.use(cloth);
    quadTile(q, a, b, tb, ta, [[u0, 0.2], [u1, 0.2], [u0 + 0.26, 1], [u0 + 0.24, 1]]);
    quadTile(q, lo(a), lo(b), b, a, [[u0, 0], [u1, 0], [u1, 0.18], [u0, 0.18]]);
    q.use(under);
    q.quad(b, a, ta, tb); q.quad(lo(b), lo(a), a, b);
  }
  q.use(under); q.cyl(0, 0, 0.3, 2.66, 2.84, 8, 0.02);
});

/** Round lit cafe emblem. */
export function emblem(m: HeroMesh, f: HeroFrame, c: number, h: number, r: number, d: number) {
  m.use(M.dark); plate(m, f, circle(c, h, r + 0.03, 20), d - 0.08, d);
  m.use(S('paint', '#00704a', { sculpt: 'emblem', fill: 0.5, glow: 0.8, glowColor: '#ffffff', weather: 0 }));
  const pos: Vec3[] = [at(f, c, h, d + 0.01)], uv: Vec2[] = [[0.5, 0.5]], idx: number[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * 6.2832, x = Math.cos(a), y = Math.sin(a);
    pos.push(at(f, c + x * r, h + y * r, d + 0.01)); uv.push([0.5 + x * 0.5, 0.5 + y * 0.5]); idx.push(0, 1 + i, 1 + ((i + 1) % 20));
  }
  m.raw(pos, pos.map(() => out3(f)), uv, idx);
}

/** Small recessed ceiling light that stays on by day. */
export const spotModule = (m: HeroMesh) => m.module('spot', (q) => {
  q.use(E('#ffc070', 1.1, '#f0c890', { indoor: 1 })); lathe(q, [0, 0, 0], [[0.01, -0.07], [0.1, -0.04], [0.13, 0]], 8);
});

/** Warm bulb pendant. */
export const bulbModule = (m: HeroMesh) => m.module('bulb', (q) => {
  q.use(M.inDark); q.cyl(0, 0, 0.01, 0.08, 1.0, 3, 0.01, false);
  q.use(E('#ffa040', 1.4, '#ffb868', { indoor: 1 })); lathe(q, [0, 0, 0], [[0.01, -0.09], [0.07, -0.05], [0.08, 0], [0.06, 0.06], [0.02, 0.09]], 6);
});

/** Lounge sofa. */
export const sofaModule = (m: HeroMesh) => m.module('sofa', (q) => {
  const fab = I('fabric', '#6e5e52');
  q.use(M.inDark); for (const s of [-0.9, 0.85]) for (const d of [-0.35, 0.3]) q.box(LOCAL, s, 0, d, s + 0.05, 0.15, d + 0.05, 15);
  q.use(fab); bbox3(q, LOCAL, -1, 0.15, -0.42, 1, 0.45, 0.42, 0.05, 62);
  bbox3(q, LOCAL, -1, 0.45, -0.42, 1, 0.85, -0.2, 0.05, 30);
  for (const s of [-1, 0.82]) bbox3(q, LOCAL, s, 0.45, -0.2, s + 0.18, 0.62, 0.42, 0.04, 28);
  q.use(I('fabric', '#a08a60')); bbox3(q, LOCAL, -0.6, 0.45, -0.2, -0.2, 0.78, -0.08, 0.04, 30);
});

/** Low coffee table with a few things left on it. */
export const lowTableModule = (m: HeroMesh) => m.module('lowtable', (q) => {
  q.use(M.inTimber); q.cyl(0, 0, 0.45, 0.4, 0.44, 12);
  q.use(M.inDark); q.cyl(0, 0, 0.05, 0, 0.4, 6, 0.05, false); disc(q, [0, 0.02, 0], 0.25, 8);
  q.use(I('paint', '#8a4a3a')); q.box(sub(LOCAL, 0.1, 0.05, 0.4), -0.12, 0.44, -0.16, 0.12, 0.47, 0.16, 31);
  q.use(I('paint', '#d8d4cc')); q.cyl(-0.2, -0.1, 0.04, 0.44, 0.54, 6);
});

export const coneModule = (m: HeroMesh) => m.module('cone', (q) => {
  q.use(M.black); q.box(LOCAL, -0.18, 0, -0.18, 0.18, 0.04, 0.18, 31);
  q.use(C('#c0602c')); q.cyl(0, 0, 0.14, 0.04, 0.7, 8, 0.03);
  q.use(C('#d0ccc4')); q.cyl(0, 0, 0.098, 0.32, 0.45, 8, 0.077, false);
});

/** Fire hose reel cabinet. */
export const hoseModule = (m: HeroMesh) => m.module('hose', (q) => {
  q.use(C('#9a3a30', { wear: 0.2 })); bbox3(q, LOCAL, -0.4, 0, 0, 0.4, 1.1, 0.25, 0.02);
  q.use(C('#cfc8bc')); q.rect(LOCAL, -0.25, 0.8, 0.25, 0.95, 0.256);
  q.use(M.steel); q.box(LOCAL, 0.25, 0.45, 0.25, 0.29, 0.6, 0.28, 29);
});

/** Hanging banner on a pier, with a gentle wave. `tile` names its artwork. */
export function banner(m: HeroMesh, f: HeroFrame, c: number, h0: number, w: number, hgt: number, d: number, tile: string, seed: number) {
  const n = 6, z = (i: number) => d + 0.08 + Math.sin(i * 1.3 + seed) * 0.012;
  m.use(S('fabric', '#a03a48', { rough: 0.9, sculpt: tile }));
  for (let i = 0; i < n; i++) {
    const a = h0 + (hgt * i) / n, b = h0 + (hgt * (i + 1)) / n;
    quadTile(m, at(f, c - w / 2, a, z(i)), at(f, c + w / 2, a, z(i)), at(f, c + w / 2, b, z(i + 1)), at(f, c - w / 2, b, z(i + 1)), [[0, i / n], [1, i / n], [1, (i + 1) / n], [0, (i + 1) / n]]);
  }
  m.use(M.steel); for (const h of [h0, h0 + hgt]) m.box(f, c - w / 2 - 0.05, h - 0.02, d, c + w / 2 + 0.05, h + 0.02, d + 0.11, 61);
}

/** Conduit run along a wall with clips. */
export function conduit(m: HeroMesh, pts: Vec3[], r = 0.025, mat: HeroSurface = M.alu) {
  m.use(mat);
  for (let i = 0; i + 1 < pts.length; i++) {
    tube(m, pts[i], pts[i + 1], r, 5);
    const v = sub3(pts[i + 1], pts[i]), l = Math.hypot(...v), n = Math.floor(l / 1.5);
    for (let k = 1; k <= n; k++) { const p = add3(pts[i], v, k / (n + 1)); tube(m, add3(p, v, -0.03 / l), add3(p, v, 0.03 / l), r * 1.5, 5); }
  }
}

export function put(m: HeroMesh, mod: HeroModule, f: HeroFrame, s: number, h: number, d: number, a = 0) { m.place(mod, a ? sub(f, s, d, a) : f, a ? 0 : s, h, a ? 0 : d); }
