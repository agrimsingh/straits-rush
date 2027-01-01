// Oasia Hotel Downtown: a rounded square of red mesh with planted corners, deep sky terraces and an arched, tapering crown.
// After dark the planting stays unlit; light comes from the sign and about half the windows in the central bands.
import type { Building, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { clad, hash, lamp, nrm, on, skin, washed } from './kit';
import type { Kit } from './kit';
import type { RegionName } from './regions';
import { hexMark, lettering, textWidth } from './sign';

const HALF = 24, RAD = 12, FLAT = HALF - RAD, TOP = 150, CROWN = 193, ARCH0 = 156, ARCH1 = 190;
const ARC = (Math.PI / 2) * RAD, QUARTER = FLAT + ARC / 2;

type Opening = [number, number, number, RegionName];
const OPEN_A: Opening[] = [[76, 111, 11, 'oaVm']];
const OPEN_B: Opening[] = [[30, 68, 10, 'oaVl'], [118, 142, 10, 'oaVt']];

const SOFFIT = washed('#8c867c', 0.02, '#f4ece4');
const DECK = clad('#6e6a62', 1, 'paving');
const TRUSS = clad('#80828a', 1.5, 'paint', { detail: 0 });
const RIM = clad('#9a5650', 1.5);
const BACK = clad('#8a5c60', 1.5);
const LEAF: HeroSurface = { mat: 'foliage', tint: '#42502e', scale: 3, ao: 1.2, glow: 0.02, glowColor: '#dfe4ec' };
const TEAL = clad('#4a6872', 1.5, 'panel');

/** Inward taper of the crown shell at height h. */
const taper = (h: number) => { const t = Math.max(0, (h - 158) / (CROWN - 158)); return 1.5 * t + 7.5 * (1 - Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.3) / 0.75) ** 2))); };
/** Half width of the solid crown panel, as a share of the quarter; the arches open between panels. */
const span = (h: number) => (h <= ARCH0 ? 1 : 0.6 + 0.4 * Math.min(1, (h - ARCH0) / (ARCH1 - ARCH0)) ** 5);

export function oasia(k: Kit, b: Building) {
  const o = b.parts[b.main].obb, c = o.c;
  const axes: Vec2[] = [o.u, o.v, [-o.u[0], -o.u[1]], [-o.v[0], -o.v[1]]];
  const N = axes.reduce((a, q) => (q[1] < a[1] ? q : a));
  // Seen from outside facing the north side, right is west: t = (n.z, -n.x). Faces run north, west, south, east.
  const dirs: Vec2[] = [];
  for (let i = 0, n = N; i < 4; i++) { dirs.push(n); n = [n[1], -n[0]]; }
  const W = (n: Vec2, s: number, d: number): Vec2 => [c[0] + n[1] * s + n[0] * d, c[1] - n[0] * s + n[1] * d];
  const seg = k.far ? 3 : k.near ? 8 : 6;

  const outline: Vec2[] = [];
  dirs.forEach((n, i) => {
    const f = frameOn(W(n, -FLAT, HALF), W(n, FLAT, HALF));
    face(k, f, i, i === 0 || i === 1 || (k.near && i === 3));
    const cc = W(n, FLAT, FLAT), m = dirs[(i + 1) % 4];
    const dirAt = (a: number): Vec2 => [n[0] * Math.cos(a) + m[0] * Math.sin(a), n[1] * Math.cos(a) + m[1] * Math.sin(a)];
    const name: RegionName = i % 2 ? 'oaC2' : 'oaC1', S = skin(name);
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI / 2, a1 = ((j + 1) / seg) * Math.PI / 2, d0 = dirAt(a0), d1 = dirAt(a1);
      const P = (d: Vec2, h: number): Vec3 => [cc[0] + d[0] * RAD, k.g + h, cc[1] + d[1] * RAD];
      const n0: Vec3 = [d0[0], 0, d0[1]], n1: Vec3 = [d1[0], 0, d1[1]], x0 = (j / seg) * ARC, x1 = ((j + 1) / seg) * ARC;
      k.tq(S, name, [P(d0, 0), P(d1, 0), P(d1, TOP), P(d0, TOP)], [[x0, 0], [x1, 0], [x1, TOP], [x0, TOP]], [n0, n1, n1, n0]);
      outline.push([cc[0] + d0[0] * RAD, cc[1] + d0[1] * RAD]);
    }
    outline.push(W(m, -FLAT, HALF));
  });
  k.use(DECK); k.cap(outline, TOP + 0.5);

  // Point on the crown shell; a in -1..1 spans from the middle of the previous corner to the middle of the next.
  const shell = (i: number, a: number, h: number, inset = 0): Vec3 => {
    const pull = taper(h), r = RAD - pull * 0.5, half = HALF - pull, flat = half - r;
    const x = a * QUARTER, ax = Math.abs(x), sg = Math.sign(x) || 1;
    let s = (x / FLAT) * flat, d = half - inset;
    if (ax > FLAT) { const th = (ax - FLAT) / RAD, rr = r - inset; s = sg * (flat + rr * Math.sin(th)); d = flat + rr * Math.cos(th); }
    const q = W(dirs[i], s, d);
    return [q[0], k.g + h, q[1]];
  };

  const rows = k.far ? [150, 156, 166, 176, 184, 190, 193] : [150, 156, 160.5, 165, 169.5, 174, 178.5, 182.5, 186, 188.5, 190, 193];
  const S = skin('oaR');
  const U = (a: number, h: number): Vec2 => [(a + 1) * 21, h - TOP];
  for (let i = 0; i < 4; i++) {
    const vis = i !== 2, cols = k.far ? 4 : vis ? 12 : 6;
    for (let j = 0; j + 1 < rows.length; j++) for (let q = 0; q < cols; q++) {
      const h0 = rows[j], h1 = rows[j + 1], u0 = (q / cols) * 2 - 1, u1 = ((q + 1) / cols) * 2 - 1;
      const w0 = h0 < ARCH0 ? 1 : span(h0 + 1e-3), w1 = span(h1);
      const A = [u0 * w0, u1 * w0, u1 * w1, u0 * w1], H = [h0, h0, h1, h1];
      const P = A.map((a, e) => shell(i, a, H[e]));
      const nn = P.map((p) => nrm([p[0] - c[0], (p[1] - k.g - TOP) * 0.4, p[2] - c[1]]));
      k.tq(S, 'oaR', P, A.map((a, e) => U(i % 2 ? -a : a, H[e])), nn);
      if (h0 >= ARCH0 && q % 2 === 0 && i !== 2) {
        const u2 = Math.min(1, u0 + 4 / cols);
        k.use(BACK);
        k.m.quad(shell(i, u2 * w0, h0, 0.6), shell(i, u0 * w0, h0, 0.6), shell(i, u0 * w1, h1, 0.6), shell(i, u2 * w1, h1, 0.6));
      }
    }
    // Diagrid across the arch between this face and the next.
    const C = (t: number, h: number) => (t < 0.5 ? shell(i, 0.53 + 0.94 * t, h, 0.8) : shell((i + 1) % 4, -1 + 0.94 * (t - 0.5), h, 0.8));
    const w = k.far ? 0.9 : 0.55, bays = k.far ? 2 : 3, lv = k.far ? 3 : 5;
    const at = (q: number, j: number) => C(q / bays, ARCH0 + ((ARCH1 - ARCH0) * j) / lv);
    k.use(TRUSS);
    for (let j = 0; j < lv; j++) for (let q = 0; q < bays; q++) {
      const p = at(q, j), n: Vec3 = [p[0] - c[0], 0, p[2] - c[1]];
      k.ribbon(p, at(q + 1, j + 1), w, n); k.ribbon(at(q + 1, j), at(q, j + 1), w, n);
      if (!k.far) k.ribbon(at(q, j + 1), at(q + 1, j + 1), w * 0.8, n);
    }
    k.use(RIM);
    for (let q = 0; q < 8; q++) {
      const a = -1 + q / 4, e = a + 0.25;
      k.m.quad(shell(i, a, CROWN), shell(i, e, CROWN), shell(i, e, CROWN, 2.5), shell(i, a, CROWN, 2.5));
      k.m.quad(shell(i, e, CROWN - 1.5, 2.5), shell(i, a, CROWN - 1.5, 2.5), shell(i, a, CROWN, 2.5), shell(i, e, CROWN, 2.5));
    }
  }
  // Lift core and roof pavilion inside the crown.
  const core = [0, 1, 2, 3].map((i) => W(dirs[i], 8, 8));
  k.use(clad('#545c62', 3, 'louvre')); k.prism(core, TOP + 0.5, 170);
  for (let i = 0; i < 4; i++) {
    const f = frameOn(W(dirs[i], -8, 8.1), W(dirs[i], 8, 8.1));
    k.pane(f, 0, TOP + 1, f.len, TOP + 7, 0, { room: 'restaurant', lit: 0.35, cell: [5.3, 6], litShare: 0.4, kelvin: 3600, tint: '#5c5852', seed: 70 + i });
  }
  if (!k.far) for (let t = 0; t < 7; t++) {
    const a = (t / 7) * Math.PI * 2 + 0.5;
    k.tree(c[0] + Math.cos(a) * 16, c[1] + Math.sin(a) * 16, TOP + 0.5, 11 + 4 * hash(t, 5), t + 1, LEAF);
  }

  // Sign on the north face.
  const f = frameOn(W(dirs[0], -FLAT, HALF), W(dirs[0], FLAT, HALF)), mid = f.len / 2, y = 146.5, H = 3.8, r = 2.7, gap = 0.9, d = 1.5;
  k.use(lamp('#f2f4f8', 0.8, '#f0f0f0'));
  lettering(k, f, 'oasia', mid - r - gap - textWidth('oasia', H), y - H * 0.36, H, d, 0.12);
  lettering(k, f, 'hotel', mid + r + gap, y - H * 0.36, H, d, 0.12);
  hexMark(k, f, mid, y, r, d);
}

function face(k: Kit, f: HeroFrame, i: number, vis: boolean) {
  const name: RegionName = i % 2 === 0 ? 'oaA' : 'oaB', L = f.len;
  let y = 0;
  for (const [y0, y1, dep, v] of i % 2 === 0 ? OPEN_A : OPEN_B) {
    k.tr(name, f, 0, y, L, y0);
    const d = k.far || !vis ? Math.min(dep, 6) : dep;
    k.tfit(v, f, 0, y0, L, y1, -d);
    const K = skin('oaK'), hh = Math.min(38, y1 - y0);
    k.tq(K, 'oaK', [k.p(f, 0, y0, 0), k.p(f, 0, y0, -d), k.p(f, 0, y1, -d), k.p(f, 0, y1, 0)], [[0, 0], [d, 0], [d, hh], [0, hh]]);
    k.tq(K, 'oaK', [k.p(f, L, y0, -d), k.p(f, L, y0, 0), k.p(f, L, y1, 0), k.p(f, L, y1, -d)], [[d, 0], [0, 0], [0, hh], [d, hh]]);
    k.use(SOFFIT); k.flat(f, 0, L, -d, 0, y1, true);
    k.use(DECK); k.flat(f, 0, L, -d, 0, y0);
    if (vis && !k.far) {
      const cc = on(f, L - 3, -d + 1);
      k.use(TEAL); k.m.cyl(cc[0], cc[1], 3, k.g + y0, k.g + y1, 10, 3, false);
      for (let t = 0; t < 4; t++) { const p = on(f, 3.5 + t * 5.5 + hash(t, i) * 1.5, -3.5 - 4 * hash(t, i, 2)); k.tree(p[0], p[1], y0, 6 + 3 * hash(t, i, 3), t + i * 7, LEAF); }
    }
    // Creepers spilling over the sill.
    if (!k.far) {
      k.use(LEAF);
      for (let t = 0; t < 12; t++) {
        const s = (t * L) / 12, drop = 0.8 + 2.4 * hash(t, i, y0);
        k.m.quad(k.p(f, s + 0.5, y0 - drop, 0.25), k.p(f, s + 1.5, y0 - drop, 0.25), k.p(f, s + 2.05, y0 + 1.1, 0.25), k.p(f, s - 0.05, y0 + 1.1, 0.25));
      }
    }
    y = y1;
  }
  k.tr(name, f, 0, y, L, TOP);
}
