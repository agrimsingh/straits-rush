import { LOCAL, type HeroMesh, type HeroSurface } from '../../api';
import { inset } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { deck, add, BAND, clad, cross, dot, quadTo, frames, hedge, lamp, louvres, norm, placeTree, POST, rngOf, SHELL, sub, type K } from './kit';
import { BAYS, CAGE, eastU, FACES, fr, GLASS, L37, L38, L40, OUTLINE, poly, SKIN, SLAB, TIP, W, W3, WARM, WHITE } from './plan';
import { circle } from './tower';

const RED: HeroSurface = { mat: 'paint', tint: '#b8324a', rough: 0.4, detail: 0, glow: 0.6, glowColor: '#ff2a30', ao: 2 };
const SILVER: HeroSurface = { mat: 'paint', tint: '#c8bfbd', rough: 0.4, detail: 0, ao: 2, glow: 0.25, glowColor: '#ff3a34' };
const CAGE_S: HeroSurface = clad('#9fb2b8', 0.4);
const FIN_S: HeroSurface = clad('#93aab0', 0.35);
const CAGE_FAR: HeroSurface = clad('#d4e0e4', 0.5, { ao: 3 });
const rect = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

export function crown(k: K) {
  const { m, lod, g } = k, r = rngOf(4040), outer = poly(OUTLINE);
  const y37 = g + L37, y38 = g + L38, y40 = g + L40, top = g + CAGE;

  // L37 plant floor
  const plant = inset(outer, 2.4);
  m.use(SLAB); m.prism(outer, y37 - 0.45, y37, true, false);
  m.use({ mat: 'louvre', tint: '#5c6466' }); m.prism(plant, y37, y38, false);
  m.use({ mat: 'roof', tint: '#8a8a86' }); m.cap(outer, y38);
  m.use(SLAB); m.prism(outer, y38 - 0.6, y38, false);
  FACES.forEach((f, fi) => {
    const w = f.len / BAYS[fi];
    // slim band of fins around the plant floor
    if (lod === 2) { m.use(CAGE_FAR); m.rect(f, 0, y37, f.len, y37 + 1.4, 0.1); return; }
    m.use(FIN_S);
    for (let i = 0; i < BAYS[fi] * 4; i++) { const s = (i + 0.35) * (w / 4); m.rect(f, s, y37, s + w / 14, y38 - 0.6, 0.1); }
    m.rect(f, 0, y37, f.len, y37 + 0.8, 0.05);
    for (let b = 0; b < BAYS[fi]; b++) {
      m.use(WHITE); m.box(f, b * w - 0.5, y37, -2.4, b * w + 0.5, y38 - 0.6, -1.2, SHELL);
      if (lod === 0 && (fi === 0 || fi === 4)) { m.use(clad('#7c8688')); louvres(m, f, b * w + 0.6, y37 + 0.6, (b + 1) * w - 0.6, y38 - 1.2, -2.1, 0.6, 0.3); }
    }
  });

  // gym block and pool on L38
  const gym = rect(12, 16, 42, 50);
  block(k, gym, y38, y40, 2, 0.6);
  const poolDeck = rect(14, 3, 52, 15);
  m.use({ mat: 'timber', tint: '#8a6c50' }); m.cap(poly(poolDeck), y38 + 0.1);
  m.use({ mat: 'spandrel', tint: '#3aa6c0', rough: 0.08, glow: 0.8, glowColor: '#40c8ff' }); m.cap(poly(rect(18, 5, 46, 10)), y38 + 0.16);
  if (lod === 0) {
    m.use(clad('#e8e4dc'));
    for (let u = 19; u < 46; u += 3) { const f = fr([u, 12], [u + 1, 12]); m.box(f, 0, y38 + 0.1, -1.8, 0.8, y38 + 0.5, 0, 31); }
  }
  // side plant enclosure
  m.use({ mat: 'louvre', tint: '#6a7274' }); m.prism(poly(rect(42, 18, 52, 30)), y38, y38 + 6);

  // restaurant on L40
  const rest = rect(15, 20, 38, 44);
  block(k, rest, y40, y40 + 5.5, 1, 1);
  m.use({ mat: 'foliage', tint: '#4a6a30' }); deck(m, poly(gym), y40 + 0.05);
  m.use({ mat: 'roof', tint: '#8a8a86' }); deck(m, poly(rest), y40 + 5.55);
  // plant on the restaurant roof
  m.use({ mat: 'louvre', tint: '#7a8284' }); m.prism(poly(rect(18, 23, 25, 41)), y40 + 5.5, y40 + 8.5);
  m.use(clad('#a8aeb0')); for (const v of [24, 37]) m.prism(poly(rect(31, v, 35, v + 3)), y40 + 5.5, y40 + 7.5);
  if (lod < 2) {
    const spots: Vec2[] = [[14, 18], [22, 18], [32, 18], [40, 19], [40, 28], [40, 38], [40, 47], [30, 47.5], [20, 47.5], [13.5, 40], [13.5, 30]];
    for (const [u, v] of spots) placeTree(m, W(u, v), y40, r.range(5, 8), r, lod === 0 ? 0.3 : 0);
    for (const [u, v] of [[6, 22], [6, 40], [6, 55], [20, 56], [48, 36], [8, 10], [53, 8]] as Vec2[]) if (u < eastU(v) - 2) placeTree(m, W(u, v), y38, r.range(6, 9), r, lod === 0 ? 0.3 : 0);
    if (lod === 0) {
      for (const f of frames(poly(gym))) hedge(m, f, 0.5, f.len - 0.5, y40, -0.8, r, 0.8, 0);
      for (const [u, v] of [[20, 18], [40, 32], [26, 47], [13.5, 32]] as Vec2[]) m.light({ pos: W3(u, v, y40 + 2), color: WARM, intensity: 1.2, range: 14 });
    }
  } else {
    m.use({ mat: 'foliage', tint: '#4a6e2e' }); m.prism(poly(rect(13, 17, 41, 49)), y40, y40 + 4, false);
  }

  // cage
  const rows = 7, rh = (top - y38) / rows;
  FACES.forEach((f, fi) => {
    const n = BAYS[fi], w = f.len / n;
    const mod = m.module(`cage${lod}${fi}`, (q) => {
      q.use(CAGE_S);
      if (lod < 2) q.box(LOCAL, -0.3, 0, -0.9, 0.3, rh, -0.2, lod === 0 ? POST : 1 | 2);
      q.box(LOCAL, 0, rh - 0.45, -0.8, w, rh, -0.3, lod === 0 ? 1 | 2 | 16 | 32 : 1 | 2);
      if (lod === 0) q.box(LOCAL, 0, rh / 2, -0.25, w, rh / 2 + 0.15, -0.1, 1 | 2);
    });
    // the facade's strip rhythm carries on up the cage
    const fins = m.module(`cagef${lod}${fi}`, (q) => {
      q.use(lod === 2 ? CAGE_FAR : FIN_S);
      if (lod === 2) { q.rect(LOCAL, w / 2 - 0.4, 0, w / 2 + 0.4, top - y38, 0); return; }
      for (let i = 0; i < 4; i++) { const s = (i + 0.5) * (w / 4), h = 0.22; q.box(LOCAL, s - h, 0, -0.15, s + h, top - y38, 0, 1 | 2); }
    });
    for (let b = 0; b < n; b++) {
      m.place(fins, f, b * w, y38, 0);
      if (lod === 2) { m.use(CAGE_FAR); m.rect(f, b * w - 0.55, y38, b * w + 0.55, top, -0.2); }
    }
    const pane = m.module(`cageg${fi}`, (q) => { q.use({ ...SKIN, tint: '#8cc0d0', frost: 0.25 }); q.rect(LOCAL, 0, 0, w, rh - 0.45, 0.05); });
    if (lod === 2) { m.use(CAGE_FAR); for (let j = 0; j < rows; j++) m.rect(f, 0, y38 + (j + 1) * rh - 0.9, f.len, y38 + (j + 1) * rh, -0.3); }
    else for (let j = 0; j < rows; j++) for (let b = 0; b < n; b++) {
      m.place(mod, f, b * w, y38 + j * rh, 0);
      if (lod < 2) m.place(pane, f, b * w, y38 + j * rh, 0);
    }
    if (lod < 2) { m.use(CAGE_S); m.box(f, -0.3, y38, -0.9, 0.3, top, -0.2, POST); }
    // obstruction light
    const o = lod ? 0.6 : 0.3; m.use(lamp('#ff2010', 4, '#802020')); m.box(f, -o, top - o, -0.5 - o, o, top + o, -0.5 + o, 31);
  });

  scoop(k);
}

function block(k: K, p: Vec2[], y0: number, y1: number, floors: number, lit: number) {
  const { m, lod } = k, h = (y1 - y0) / floors;
  frames(poly(p)).forEach((f, i) => {
    for (let j = 0; j < floors; j++) {
      const y = y0 + j * h;
      m.pane(f, 0, y, f.len, y + h - 1, 0, { room: floors === 1 ? 'restaurant' : 'office-open', tint: GLASS, lit: lit * 0.8, kelvin: 3000, reflect: 0.4, cell: [6, h], litShare: 0.8, bars: [3, 1], frameColor: '#9aa0a0', seed: 300 + i * 3 + j + floors * 20 });
      m.use(WHITE); m.box(f, -0.3, y + h - 1, 0, f.len + 0.3, y + h, 0.6, lod === 2 ? 1 : BAND | 4 | 8);
    }
  });
  m.use(WHITE); deck(m, poly(p), y1);
}

/** One flared petal of the wind scoop, its concave face turned toward the axis. */
function petal(m: HeroMesh, c: Vec3, ang: number, H: number, reach: number, width: number, flare: number, nu: number, nv: number, outerRed: boolean) {
  const ca = Math.cos(ang), sa = Math.sin(ang), th = 0.9;
  // profile: near-vertical stem flaring out toward the lip
  const prof = (t: number): [number, number] => [3 + reach * (0.25 * t + 0.75 * Math.pow(t, flare)), H * (1 - Math.pow(1 - t, 1.35))];
  const P = (i: number, j: number, off = 0): Vec3 => {
    const t = j / nv, s = (i / nu) * 2 - 1, [r0, y0] = prof(t), [r1, y1] = prof(Math.min(1, t + 0.02)), [ra, ya] = prof(Math.max(0, t - 0.02));
    const dl = Math.hypot(r1 - ra, y1 - ya), nr = (y1 - ya) / dl, ny = -(r1 - ra) / dl;
    const half = 2.6 + (width - 2.6) * Math.pow(t, 1.4);
    const x = s * half, cup = 0.22 * s * s * half;
    const r = r0 - cup * nr + off * nr, y = y0 - cup * ny + off * ny - 0.08 * s * s * half * t;
    return [c[0] + ca * r - sa * x, c[1] + y, c[2] + sa * r + ca * x];
  };
  const N = (i: number, j: number): Vec3 => {
    const du = sub(P(Math.min(nu, i + 1), j), P(Math.max(0, i - 1), j)), dv = sub(P(i, Math.min(nv, j + 1)), P(i, Math.max(0, j - 1)));
    const n = norm(cross(dv, du));
    return dot(n, sub(P(i, j, 1), P(i, j))) < 0 ? [-n[0], -n[1], -n[2]] : n;
  };
  const face = (ids: [number, number][], sign: number, off: number) => {
    const ps = ids.map(([i, j]) => P(i, j, off)), ns = ids.map(([i, j]) => N(i, j).map((x) => x * sign) as Vec3);
    const ok = dot(cross(sub(ps[1], ps[0]), sub(ps[3], ps[0])), ns[0]) > 0;
    m.raw(ps, ns, ids.map(([i, j]) => [i * 2, j * 2] as Vec2), ok ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const ids: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    m.use(RED); face(ids, -1, 0);
    m.use(outerRed ? RED : SILVER); face(ids, 1, th);
  }
  // closed rim
  m.use(SILVER);
  for (let i = 0; i < nu; i++) quadTo(m, P(i, nv), P(i + 1, nv), P(i + 1, nv, th), P(i, nv, th), sub(P(i, nv), P(i, nv - 1)));
  for (let j = 0; j < nv; j++) for (const [i, o] of [[0, 1], [nu, nu - 1]]) quadTo(m, P(i, j), P(i, j + 1), P(i, j + 1, th), P(i, j, th), sub(P(i, j), P(o, j)));
}

function scoop(k: K) {
  const { m, lod, g } = k, base = 208, c = W3(27, 32, g + base), H = TIP - base;
  const [nu, nv] = [[10, 14], [4, 8], [2, 5]][lod];
  const a0 = -0.9;
  m.use(RED); m.prism(circle([c[0], c[2]], 4.3, lod ? 6 : 12), g + 202, g + base + 1);
  petal(m, c, a0, H, 8, 8.5, 2.2, nu, nv, true);
  petal(m, c, a0 + Math.PI, H, 8, 8.5, 2.2, nu, nv, false);
  petal(m, c, a0 + Math.PI / 2, 24, 10, 9.5, 3, nu, nv, false);
  petal(m, c, a0 - Math.PI / 2, 24, 10, 9.5, 3, nu, nv, true);
  if (lod === 0) m.light({ pos: add(c, [0, 18, 0]), color: '#ff3020', intensity: 1, range: 30 });
}
