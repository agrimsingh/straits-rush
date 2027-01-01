import { defineBuild, offsetRing, ringEdges, rng, spline, type MeshBuilder, type Surf } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { annexRing, COURTS, CP, CP_ANNEX, FL, LINK, LINK_Y, MB, mbEndScale, place, PODIUM, PODIUM_EAST, PODIUM_H, PODIUM_WEST, PASSAGE_H, PASS_A, PASS_B, POOLS, type Tower } from './layout';
import { face, ledge, panel, side } from './shapes';
import { NIGHT, nightSurface as surface, uber } from './night';
import { fitTowers } from './sail-fit';

const plantS = surface({ color: 0x7c8c94, color2: 0x55656e, pattern: 'louvres', cell: [4, 0.5], fill: [0.6, 1], metalness: 0.4 });
const slab = surface({ color: 0x9aa6a8, roughness: 0.6 });
const roof = surface({ color: 0x7d7f80, pattern: 'concrete' });
const lobby = surface({ color: 0x5d6c72, color2: 0x9a9c9a, pattern: 'curtain', cell: [3.2, 6.4], fill: [0.94, 0.6], shift: -0.1, glow: { mode: 'windows', color: 0xffc080, color2: 0xffe0b0, lit: 0.75, cluster: 3, intensity: 0.8, day: 0.05 } }, NIGHT.low);
const shopS = surface({ color: 0xa9a8a2, color2: 0x4a5456, pattern: 'windows', cell: [6, PASSAGE_H], fill: [0.85, 0.62], shift: -0.1, glow: { mode: 'windows', color: 0xffc080, color2: 0xffe8c8, intensity: 1, lit: 0.8, cluster: 1 } }, NIGHT.low);
const garage = surface({ color: 0xb3b3ac, color2: 0x454a4c, pattern: 'louvres', cell: [8, FL], fill: [0.5, 1], roughness: 0.8, glow: { mode: 'emit', color: 0xd8e0d0, intensity: 0.06 } });
const fins = surface({ color: 0xb9bcba, color2: 0x555c60, pattern: 'fins', cell: [1.6, FL], fill: [0.35, 1] });
const navy = surface({ color: 0x3a4250, pattern: 'panels', cell: [2, 4] });
const concrete = surface({ color: 0x9d9b95, pattern: 'concrete' });
const deck = surface({ color: 0xa49c8e, pattern: 'tiles', cell: [0.8, 0.8] });
const court = surface({ color: 0x7a4a38, roughness: 0.9, variation: 0.2, glow: { mode: 'emit', color: 0xffe8c0, intensity: 0.06 } });
const line = surface({ color: 0xd4d2ca });
const water = surface({ color: 0x3d8a9a, pattern: 'water', glow: { mode: 'emit', color: 0x40b8d0, intensity: 0.35 } });
const green = surface({ color: 0x4c6a2e, pattern: 'foliage' });
const dark = surface({ color: 0x6a6a66, pattern: 'panels', cell: [3, 3], wet: 0, glow: { mode: 'emit', color: 0xffd8a8, intensity: 0.15 } });

const lobbyLight = surface({ color: 0x55524c, wet: 0, glow: { mode: 'emit', color: 0xffc888, intensity: 1.6, day: 0.2 } });

const P = (T: Tower, s: number, c: number, y: number, out = 0): Vec3 => {
  const [x, z] = place(T, s, c, y, out, T === MB ? mbEndScale(y) : 0);
  return [x, y, z];
};
const range = (a: number, b: number, step: number) => { const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

/** Emit an arbitrary-uv quad facing `o`. */
function q(b: MeshBuilder, s: Surf, p: Vec3[], o: Vec3, uv?: number[][]) {
  const [a, c] = [p[0], p[2]];
  let nx = (c[1] - a[1]) * (p[3][2] - p[1][2]) - (c[2] - a[2]) * (p[3][1] - p[1][1]);
  let ny = (c[2] - a[2]) * (p[3][0] - p[1][0]) - (c[0] - a[0]) * (p[3][2] - p[1][2]);
  let nz = (c[0] - a[0]) * (p[3][1] - p[1][1]) - (c[1] - a[1]) * (p[3][0] - p[1][0]);
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-8) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * o[0] + ny * o[1] + nz * o[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  b.begin(s);
  const id = p.map((v, i) => (uv ? b.vert(v[0], v[1], v[2], nx, ny, nz, uv[i][0], uv[i][1]) : b.vert(v[0], v[1], v[2], nx, ny, nz, v[0] * nz - v[2] * nx + (Math.abs(ny) > 0.7 ? v[0] : 0), Math.abs(ny) > 0.7 ? v[2] : v[1])));
  if (flip) { b.tri(id[0], id[2], id[1]); b.tri(id[0], id[3], id[2]); } else { b.tri(id[0], id[1], id[2]); b.tri(id[0], id[2], id[3]); }
}

const nrm = (T: Tower, c: number): Vec3 => [T.n[0] * Math.sign(c), 0, T.n[1] * Math.sign(c)];

/** Facade skin from s0 to s1 and y0 up to y1 (a number or per-station function). c = ±1. */
function skin(b: MeshBuilder, s: Surf, T: Tower, c: number, s0: number, s1: number, y0: number, y1: number | ((s: number) => number), inset = 0) {
  const ds = b.pick(4.5, 7, 12), dy = b.pick(25, 45, 80);
  const top = typeof y1 === 'number' ? () => y1 : y1;
  const ss = range(s0, s1, ds), o = nrm(T, c), out = -inset * c, uo = (c < 0 ? 201.6 : 0) + (T === CP ? 801.6 : 0);
  for (let i = 0; i < ss.length - 1; i++) {
    const a = ss[i], d = ss[i + 1], ta = top(a), td = top(d);
    if (Math.max(ta, td) <= y0) continue;
    const ys = range(y0, Math.min(ta, td), dy);
    const n = ys.length - 1;
    for (let j = 0; j < Math.max(1, n); j++) {
      const lo = ys[j] ?? y0, ha = j >= n - 1 ? Math.max(y0, ta) : ys[j + 1], hd = j >= n - 1 ? Math.max(y0, td) : ys[j + 1];
      q(b, s, [P(T, a, c, lo, out), P(T, d, c, lo, out), P(T, d, c, hd, out), P(T, a, c, ha, out)], o, [[a + uo, lo], [d + uo, lo], [d + uo, hd], [a + uo, ha]]);
    }
  }
}
/** Cross wall at station s facing along the axis (dir -1 toward s=0). */
function cross(b: MeshBuilder, s: Surf, T: Tower, at: number, dir: number, y0: number, y1: number, c0 = -1, c1 = 1) {
  const o: Vec3 = [T.ax[0] * dir, 0, T.ax[1] * dir];
  const w = (T.front(at) - T.back(at)) / 2 + 3;
  const ys = range(y0, y1, b.pick(25, 45, 80));
  for (let j = 0; j < ys.length - 1; j++) {
    const lo = ys[j], hi = ys[j + 1];
    q(b, s, [P(T, at, c0, lo), P(T, at, c1, lo), P(T, at, c1, hi), P(T, at, c0, hi)], o, [[400 + c0 * w, lo], [400 + c1 * w, lo], [400 + c1 * w, hi], [400 + c0 * w, hi]]);
  }
}
function lid(b: MeshBuilder, s: Surf, T: Tower, s0: number, s1: number, y: (s: number) => number) {
  const ss = range(s0, s1, b.pick(4.5, 7, 12));
  for (let i = 0; i < ss.length - 1; i++) {
    const a = ss[i], d = ss[i + 1];
    q(b, s, [P(T, a, -1, y(a)), P(T, d, -1, y(d)), P(T, d, 1, y(d)), P(T, a, 1, y(a))], [0, 1, 0]);
  }
}

function pier(b: MeshBuilder, s: Surf, T: Tower, c: number, at: number, w: number, y0: number, y1: number, depth: number) {
  if (b.lod === 2) { q(b, s, [P(T, at - w, c, y0, 0.4 * c), P(T, at + w, c, y0, 0.4 * c), P(T, at + w, c, y1, 0.4 * c), P(T, at - w, c, y1, 0.4 * c)], nrm(T, c)); return; }
  b.sweep(s, range(y0, y1, 40).map((y) => P(T, at, c, y, (depth / 2) * c)), [[-w / 2, -depth / 2], [w / 2, -depth / 2], [w / 2, depth / 2], [-w / 2, depth / 2]], { caps: b.near, up: [T.n[0], 0, T.n[1]] });
}

const fit = fitTowers({ uber, skin, cross, lid, pier, quad: q, lobby, roof, plant: plantS, concrete });

function annex(b: MeshBuilder) {
  // Low annexe wrapping the south end inside a dark frame.
  const R = annexRing();
  const r: Vec2[] = b.lod < 2 ? [...spline(R.slice(0, 5).map((p) => [p[0], 0, p[1]] as Vec3), 10).map((p) => [p[0], p[2]] as Vec2), ...R.slice(5)] : R;
  b.extrude(navy, r, -3, CP_ANNEX.h, { top: roof, smooth: 40 });
  const es = ringEdges(r);
  let k = 700;
  for (const e of es) {
    const w = 3.2 * Math.max(1, Math.round(e.len / 3.2));
    const f = side(e.a[0], e.a[1], e.b[0], e.b[1], e.n[0], e.n[1]);
    face(b, fit.annex, f.p(0, 3.2), f.p(e.len, 3.2), f.p(e.len, 25.6), f.p(0, 25.6), f.out, [k, 3.2, k + w, 25.6]);
    k += w;
    if (b.near) for (let y = 6.4; y < 25; y += FL) ledge(b, slab, f, 0, e.len, y, 0.3, 0.8);
  }
}

function podium(b: MeshBuilder) {
  const up = PODIUM_H;
  for (const half of [PODIUM_WEST, PODIUM_EAST]) {
    b.extrude(concrete, half, -3, 0, { top: false });
    b.extrude(shopS, half, 0, PASSAGE_H, { top: false, smooth: 0, fit: true });
  }
  b.extrude(garage, PODIUM, PASSAGE_H, up - 1, { top: deck, bottom: dark, smooth: 0 });
  const es = ringEdges(PODIUM);
  const inner = offsetRing(PODIUM, 0.6);
  if (b.lod < 2) {
    b.extrude(concrete, inner, PASSAGE_H - 0.4, PASSAGE_H + 0.6, { top: concrete, bottom: dark });
  }
  b.extrude(navy, offsetRing(PODIUM, 0.3), up - 1.2, up, { top: deck });
  if (b.near) {
    // Columns along the lobbies and lights in the passage.
    for (const T of [MB, CP]) for (const c of [1, -1]) for (const s of range(4, T.len - 3, 8)) {
      const [x, , z] = P(T, s, c, 0, 0.2 * c);
      b.block(concrete, x, -3, z, 0.9, 9.4, 0.9, { rotY: Math.atan2(-T.ax[1], T.ax[0]) });
    }
    for (let k = 0.1; k < 0.92; k += 0.1) {
      const x = PASS_A[0] + (PASS_B[0] - PASS_A[0]) * k, z = PASS_A[1] + (PASS_B[1] - PASS_A[1]) * k;
      b.box(lobbyLight, [x - 1.2, PASSAGE_H - 0.06, z - 0.2], [x + 1.2, PASSAGE_H, z + 0.2], { bottom: true });
    }
    b.box(lobbyLight, [-0.5, LINK_Y - 0.06, -16], [1.5, LINK_Y, -13], { bottom: true });
  }
  for (const e of es) {
    const f = side(e.a[0], e.a[1], e.b[0], e.b[1], e.n[0], e.n[1]);
    if (e.len > 20 && e.n[1] > 0.3 || e.len > 20 && e.n[0] < -0.5) {
      for (let u = 6; u + 10 < e.len; u += 16) panel(b, fins, f, u, u + 7, PASSAGE_H + 0.6, up - 1, 0.4);
    }
    if (b.near && e.len > 6) {
      for (let y = PASSAGE_H + 0.6 + FL - 0.2; y < up - 1.5; y += FL) ledge(b, slab, f, 0, e.len, y - 0.6, 0.3, 0.5);
      if (e.len > 12) for (let u = 0; u < e.len; u += 8) ledge(b, concrete, f, u, u + 0.8, 0, PASSAGE_H, 0.35, true);
    }
  }
  b.extrude(garage, offsetRing(LINK, -0.1), LINK_Y, up - 0.05, { top: deck, bottom: dark });
  // Bridge glazing.
  b.extrude(lobby, offsetRing(LINK, 0.05), LINK_Y + 1, LINK_Y + 4.5, { top: false, fit: false });

  const y = up;
  for (const r of COURTS) {
    b.cap(court, r, y + 0.05);
    if (b.lod === 0) {
      const mix = (u: number, v: number): Vec3 => {
        const L = (a: Vec2, d: Vec2, t: number): Vec2 => [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t];
        const m0 = L(r[0], r[3], v), m1 = L(r[1], r[2], v), p = L(m0, m1, u);
        return [p[0], y + 0.1, p[1]];
      };
      const ln = (u0: number, v0: number, u1: number, v1: number) => q(b, line, [mix(u0, v0), mix(u1, v0), mix(u1, v1), mix(u0, v1)], [0, 1, 0]);
      ln(0.05, 0.1, 0.95, 0.11); ln(0.05, 0.89, 0.95, 0.9); ln(0.05, 0.1, 0.056, 0.9); ln(0.944, 0.1, 0.95, 0.9); ln(0.27, 0.18, 0.276, 0.82); ln(0.724, 0.18, 0.73, 0.82);
      const a = mix(0.5, 0.05), d = mix(0.5, 0.95);
      q(b, line, [a, d, [d[0], y + 1, d[2]], [a[0], y + 1, a[2]]], [1, 0, 0]);
      q(b, line, [a, d, [d[0], y + 1, d[2]], [a[0], y + 1, a[2]]], [-1, 0, 0]);
    }
  }
  for (const r of POOLS) b.cap(water, r, y + 0.06);
  if (b.lod < 2) {
    const rnd = rng('sail-deck');
    for (const e of ringEdges(offsetRing(PODIUM, -2.2))) {
      if (e.len < 10 || e.mid[0] > 5) continue;
      const f = side(e.a[0], e.a[1], e.b[0], e.b[1], e.n[0], e.n[1]);
      ledge(b, green, f, 1, e.len - 1, y, 1.2, 1.4, true);
      if (b.near) for (let u = 4; u < e.len - 3; u += 9) {
        const p = f.p(u, y, 0.6), h = 4 + rnd() * 2;
        b.strut(roof, p, [p[0], y + h, p[2]], 0.18, 4);
        b.ellipsoid(green, [p[0], y + h, p[2]], [2, 0.9, 2], 7, 3);
      }
    }
  }
}

export default defineBuild({
  build(b) {
    // Distant windows average to a flat wash, so damp their glow.
    b.shade({ glow: b.pick(1, 0.85, 0.6) }, () => {
      fit.marinaBay(b);
      fit.centralPark(b);
      annex(b);
    });
    podium(b);
  },
});
