// Terrace and dining-room furniture, authored once and placed many times.
import type { Hex, Vec3 } from '../../../core/types';
import { LOCAL as F } from '../../api';
import type { HeroFrame, HeroModule, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { art, cloth, inner, lamp, M, paint, wood } from './look';

const mat = (ind: boolean, c: Hex, kind: 'paint' | 'timber' | 'fabric' = 'paint'): HeroSurface =>
  ind ? { ...inner(kind, c, 0.05), indoor: 0.85 } : kind === 'timber' ? wood(c) : kind === 'fabric' ? cloth(c, 0.15) : paint(c, { rough: 0.6 });

/** Café chair facing +d. `tub` gives a wrap-around bistro back. */
export function chair(k: Kit, c: Hex, tub = false, ind = false): HeroModule {
  return k.mod(`chair${c}${+tub}${+ind}`, (q) => {
    q.use(mat(ind, c));
    q.turn(0, 0, [[0.22, 0.42], [0.22, 0.46], [0.001, 0.47]], ind ? 6 : 8);
    const span = tub ? 1.9 : 1.05, G: Vec3[][] = [];
    for (let i = 0; i <= 1; i++) {
      const row: Vec3[] = [], N = tub ? 5 : 3;
      for (let j = 0; j <= N; j++) {
        const a = -span + (2 * span * j) / N, edge = Math.abs(a) / span;
        const top = tub ? 0.84 - 0.2 * edge * edge : 0.86 - 0.05 * edge, bot = tub ? 0.46 : 0.6;
        const y = bot + ((top - bot) * i), r = 0.22 + (y - 0.45) * 0.16;
        row.push([Math.sin(a) * r, y, -Math.cos(a) * r]);
      }
      G.push(row);
    }
    q.grid(G, [0, 0, -1], false);
    // Rolled top edge gives the back some thickness.
    q.grid([G[1], G[1].map(([x, y, z]): Vec3 => [x * 0.86, y - 0.01, z * 0.86]), G[0].map(([x, y, z]): Vec3 => [x * 0.88, y, z * 0.88])], [0, 0.2, 1], false);
    q.use(ind ? inner('paint', '#3a3530', 0.03) : tub ? paint('#4a4440') : M.iron);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) q.rod([x * 0.2, 0, z * 0.2], [x * 0.14, 0.43, z * 0.14], 0.022, 3);
    if (!tub) for (const x of [-1, 1]) q.rod([x * 0.17, 0.44, -0.12], [x * 0.2, 0.7, -0.15], 0.022, 3);
  });
}

/** Table with a draped cloth or a timber top, laid for two. */
export function tableTop(k: Kit, c: Hex, kind: 'cloth' | 'wood' | 'round', ind = false, v = 0, over?: Hex): HeroModule {
  return k.mod(`table${c}${kind}${+ind}${v}${over ?? ''}`, (q) => {
    const r = q.rng;
    q.use(ind ? inner('paint', '#34302c', 0.03) : M.iron);
    q.cyl(0, 0, 0.04, 0, 0.73, 4, 0.04, false); if (kind !== 'cloth') q.cyl(0, 0, 0.25, 0, 0.05, 5, 0.06, false);
    if (kind === 'round') {
      q.use(mat(ind, c, 'fabric'));
      q.turn(0, 0, [[0.6, 0.42], [0.56, 0.74], [0.53, 0.765], [0.001, 0.765]], 10);
      q.use(mat(ind, '#cfc8bc')); q.cyl(0, 0, 0.3, 0.765, 0.785, 8);
    } else if (kind === 'cloth') {
      q.use(mat(ind, c, 'fabric'));
      q.floor(F, -0.38, -0.38, 0.38, 0.38, 0.765);
      // Skirt with soft folds and longer corners.
      const ring: [number, number, number][] = [];
      for (let e = 0; e < 4; e++) for (let i = 0; i < 3; i++) {
        const t = i / 3, u = -0.38 + 0.76 * t, [x, z] = [[u, 0.38], [0.38, -u], [-u, -0.38], [-0.38, u]][e];
        ring.push([x, z, 1 - Math.sin(t * Math.PI)]);
      }
      ring.push(ring[0]);
      const G: Vec3[][] = [0, 2].map((i) => ring.map(([x, z, cnr], j): Vec3 => {
        const g = 1 + i * 0.04 + (i && j % 2 ? 0.03 : 0);
        return [x * g, 0.765 - i * (0.11 + 0.05 * cnr * cnr), z * g];
      }));
      // Each side is its own strip so the winding faces out.
      for (let e = 0; e < 4; e++) {
        const side = G.map((row) => row.slice(e * 3, e * 3 + 4));
        q.grid(side, [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][e] as Vec3, false);
      }
    } else {
      q.use(mat(ind, c, 'timber'));
      q.box(F, -0.4, 0.72, -0.4, 0.4, 0.765, 0.4, 63);
    }
    if (over) {
      // Second cloth laid across the first on the diagonal.
      q.use(mat(ind, over, 'fabric'));
      const C4: [number, number][] = [[0, 0.5], [0.5, 0], [0, -0.5], [-0.5, 0]];
      q.polyT(C4.map(([x, z]): Vec3 => [x * 0.8, 0.772, z * 0.8]), [0, 1, 0]);
      for (const [x, z] of C4) {
        const px = -z * 0.36, pz = x * 0.36, ox = x * 0.8, oz = z * 0.8;
        q.polyT([[ox + px, 0.772, oz + pz], [ox - px, 0.772, oz - pz], [x * 0.86, 0.6, z * 0.86]], [x, 0.3, z]);
      }
    }
    // Place settings: mats or napkins, plates, glasses and a centrepiece.
    const y = 0.775, off = kind === 'round' ? 0.42 : 0.24, n = kind === 'round' ? 4 : 2;
    const at = (i: number, a: number, b: number): [number, number] => { const t = (i / n) * Math.PI * 2; return [Math.cos(t) * a + Math.sin(t) * b, -Math.sin(t) * a + Math.cos(t) * b]; };
    if (kind !== 'round') {
      q.use(mat(ind, kind === 'wood' ? (v ? '#8a6a4a' : '#6a6458') : (v ? '#e8e4dc' : '#7a3e36'), 'fabric'));
      for (let i = 0; i < n; i++) { const [x, z] = at(i, 0, off); q.floor(F, x - 0.17, z - 0.12, x + 0.17, z + 0.12, y - 0.002); }
    }
    q.use(mat(ind, '#ece8e0'));
    for (let i = 0; i < n; i++) { const [x, z] = at(i, 0, off); q.turn(x, z, [[0.11, y + 0.016], [0.001, y + 0.006]], 7); }
    q.use(mat(ind, '#b8c4c4'));
    for (let i = 0; i < n; i++) { const [x, z] = at(i, 0.2, off * 0.75); q.cyl(x, z, 0.028, y, y + 0.11, 5, 0.036); }
    if (kind === 'round') {
      q.use(mat(ind, '#e8e2d6')); q.turn(0, 0, [[0.06, y + 0.01], [0.08, y + 0.07], [0.03, y + 0.13]], 6);
      q.use(mat(ind, '#b0603a')); q.cyl(0.17, 0.05, 0.09, y + 0.01, y + 0.04, 6, 0.1);
    } else if (v === 0) {
      q.use(mat(ind, '#3e5a34')); q.turn(0.04, 0, [[0.035, y], [0.035, y + 0.14], [0.014, y + 0.24]], 5);
      q.use(mat(ind, '#c8c0b0')); q.box(F, -0.14, y, -0.03, -0.04, y + 0.1, 0.03, 31);
    } else if (v === 1) {
      q.use({ ...lamp('#ffb060', 1.4, '#d8c8a8'), ...(ind ? { indoor: 0.8 } : {}) }); q.cyl(0, 0, 0.035, y, y + 0.08, 5);
      q.use(mat(ind, '#4a3028')); q.box(F, 0.2, y, -0.1, 0.34, y + 0.02, 0.1, 31);
    } else {
      q.use(mat(ind, '#d8d0c0')); q.cyl(0, 0, 0.03, y, y + 0.14, 5, 0.02);
      q.use(mat(ind, '#b86a50')); q.blob([0, y + 0.19, 0], 0.06, 0.05, 0.06, 5);
    }
  });
}

/** A laid table with chairs, each nudged a little out of line. */
export function setting(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: HeroModule, seat: HeroModule, n = 2, turn = 0, gap = 0.62) {
  const r = k.rng;
  k.place(top, f, s, h, d, turn + r.range(-0.06, 0.06));
  for (let i = 0; i < n; i++) {
    const a = turn + (n === 2 ? i * Math.PI : (i * Math.PI * 2) / n) + r.range(-0.08, 0.08), g = gap + r.range(-0.04, 0.1);
    // Local +d of the module maps to world (f.n) turned by `a`.
    const ox = -Math.sin(a) * g, oz = Math.cos(a) * g;
    const x = f.o[0] + f.t[0] * s + f.n[0] * d + f.t[0] * ox - f.t[1] * oz, z = f.o[1] + f.t[1] * s + f.n[1] * d + f.t[1] * ox + f.t[0] * oz;
    const g2: HeroFrame = { o: [x, z], t: f.t, n: [-f.t[1], f.t[0]], len: 1 };
    k.place(seat, g2, 0, h, 0, a + Math.PI + r.range(-0.25, 0.25));
  }
}

export function lantern(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, c: Hex = '#a8433a', glow: Hex = '#ff6a40') {
  const m = k.mod(`lantern${c}`, (q) => {
    q.use({ mat: 'fabric', tint: c, glow: 1.3, glowColor: glow, indoor: 0.5, scale: 1 });
    q.turn(0, 0, Array.from({ length: 5 }, (_, i): [number, number] => { const a = -1.2 + (2.4 * i) / 4; return [Math.cos(a) * 0.24, Math.sin(a) * 0.24]; }), 10);
    q.use(paint('#8a7040', { metal: 0.4 })); q.cyl(0, 0, 0.1, 0.21, 0.26, 6); q.cyl(0, 0, 0.1, -0.26, -0.21, 6, 0.1, false);
    q.use(paint(c)); q.cyl(0, 0, 0.035, -0.5, -0.26, 4, 0.015, false);
  });
  k.place(m, f, s, h, d);
  k.use(M.iron); k.post(f, s, d, 0.012, h + 0.25, top, 3, 0.012, false);
}

export function pendant(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, shade: Hex, glow: Hex) {
  const m = k.mod(`pend${shade}${glow}`, (q) => {
    q.use({ mat: 'paint', tint: shade, glow: 0.5, glowColor: glow, indoor: 1, rough: 0.5 });
    q.turn(0, 0, [[0.2, 0], [0.16, 0.11], [0.05, 0.2], [0.001, 0.22]], 10);
    q.use({ ...lamp(glow, 1.5, '#f0e2c8'), indoor: 1 }); q.turn(0, 0, [[0.001, -0.03], [0.19, 0.005]], 10);
  });
  k.place(m, f, s, h, d);
  k.use(M.iron); k.post(f, s, d, 0.012, h + 0.2, top, 3, 0.012, false);
}

/** Globe lamp on a cord. */
export function globe(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, glow: Hex, r = 0.13) {
  const m = k.mod(`globe${glow}${r}`, (q) => { q.use({ ...lamp(glow, 1.3, '#f0e6d4'), indoor: 0.8 }); q.blob([0, 0, 0], r, r, r, 8); });
  k.place(m, f, s, h, d);
  k.use(M.iron); k.post(f, s, d, 0.012, h + r * 0.8, top, 3, 0.012, false);
}

export function bulb(k: Kit, f: HeroFrame, s: number, h: number, d: number, glow: Hex, size = 1) {
  const m = k.mod(`bulb${glow}`, (q) => { q.use(lamp(glow, 1.6, '#e6dcc8')); q.turn(0, 0, [[0.001, -0.06], [0.045, 0], [0.001, 0.06]], 4); });
  k.place(m, f, s, h, d, 0, size);
}

/** Backlit photo menu on a stand, facing +d. `lean` makes an A-board. */
export function menu(k: Kit, f: HeroFrame, s: number, h: number, d: number, name: string, rot = 0, lean = false) {
  const m = k.mod(`menu${name}${+lean}`, (q) => {
    const W = 0.34, H = 1.02;
    q.use(art(name, 0.75, { rough: 0.4, glowColor: '#ffecd8' }));
    if (lean) {
      const y0 = 0.22, z0 = 0.24, z1 = 0.04;
      q.quad([-W, y0, z0], [W, y0, z0], [W, y0 + H, z1], [-W, y0 + H, z1]);
      q.quad([W, y0, -z0], [-W, y0, -z0], [-W, y0 + H, -z1], [W, y0 + H, -z1]);
      q.use(wood('#4a3a2e'));
      for (const x of [-W - 0.02, W + 0.02]) for (const sg of [1, -1]) q.rod([x, 0, sg * 0.29], [x, y0 + H + 0.04, sg * 0.03], 0.025, 4);
      q.box(F, -W, y0 - 0.05, -z0, W, y0, z0, 51); q.box(F, -W, y0 + H, -0.05, W, y0 + H + 0.05, 0.05, 19);
      return;
    }
    const y0 = 0.62;
    q.rect(F, -W, y0, W, y0 + H, 0.045); q.quad([W, y0, -0.045], [-W, y0, -0.045], [-W, y0 + H, -0.045], [W, y0 + H, -0.045]);
    q.use(paint('#2a2928', { rough: 0.5 }));
    q.box(F, -W - 0.04, y0 - 0.04, -0.04, W + 0.04, y0 + H + 0.04, 0.04, 63);
    for (const x of [-0.22, 0.22]) q.box(F, x - 0.025, 0.03, -0.025, x + 0.025, y0, 0.025, 15);
    q.box(F, -0.32, 0, -0.2, 0.32, 0.04, 0.2, 31);
  });
  k.place(m, f, s, h, d, rot);
}

/** Stack of live seafood tanks on a cabinet, facing +d. */
export function tanks(k: Kit, f: HeroFrame, s: number, h: number, d: number, v = 0, rot = 0, tiers = 2) {
  const m = k.mod(`tank${v}${tiers}`, (q) => {
    const W = 0.75, D = 0.3, y0 = 0.6, T = 0.72;
    q.use(paint(v ? '#3a4046' : '#4a3a30', { wear: 0.4 })); q.box(F, -W, 0, -D, W, y0, D, 31);
    for (let i = 0; i < tiers; i++) {
      const y = y0 + i * T;
      q.use(art(`tank${(v + i * 2) % 4}`, 0.9, { indoor: 0.6, glowColor: '#cfe4ff', rough: 0.3 }));
      q.rect(F, -W + 0.03, y + 0.04, W - 0.03, y + T - 0.04, D - 0.06);
      q.quad([-W + 0.03, y + 0.04, -D + 0.03], [-W + 0.03, y + 0.04, D - 0.06], [-W + 0.03, y + T - 0.04, D - 0.06], [-W + 0.03, y + T - 0.04, -D + 0.03]);
      q.quad([W - 0.03, y + 0.04, D - 0.06], [W - 0.03, y + 0.04, -D + 0.03], [W - 0.03, y + T - 0.04, -D + 0.03], [W - 0.03, y + T - 0.04, D - 0.06]);
      q.use(M.glass); q.rect(F, -W + 0.03, y + 0.04, W - 0.03, y + T - 0.04, D - 0.01);
      q.use(M.iron); q.box(F, -W, y + T - 0.04, -D, W, y + T + 0.04, D, 63); q.box(F, -W, y, -D, W, y + 0.04, D, 15); q.box(F, -W, y, -D, W, y + T, -D, 2);
    }
    q.use(M.iron); for (const x of [-W, W - 0.04]) for (const z of [-D, D - 0.04]) q.box(F, x, y0, z, x + 0.04, y0 + tiers * T, z + 0.04, 15);
    q.use(paint('#c8c8c4')); q.cyl(W + 0.05, -0.15, 0.025, 0.1, y0 + tiers * T, 5);
  });
  k.place(m, f, s, h, d, rot);
}

/** Potted shrub. */
export function planter(k: Kit, f: HeroFrame, s: number, h: number, d: number, sc = 1) {
  const m = k.mod('planter', (q) => {
    q.use(paint('#5e544a', { wear: 0.5 })); q.turn(0, 0, [[0.14, 0], [0.19, 0.2], [0.21, 0.42], [0.19, 0.42]], 12);
    q.use(paint('#3a3028', { rough: 0.95 })); q.turn(0, 0, [[0.19, 0.4], [0.001, 0.4]], 12);
    // Arching strap leaves in three tones.
    (['#3e5a32', '#4c6a3a', '#5a7440'] as Hex[]).forEach((c, t) => {
      q.use(paint(c, { rough: 0.7, wear: 0.1, weather: 0 }));
      for (let i = t; i < 24; i += 3) {
        const a = i * 2.4, u = (i * 0.618) % 1, R = 0.16 + 0.24 * u, H = 0.85 - 0.4 * u, ca = Math.cos(a), sa = Math.sin(a);
        const P = (v: number, o: number): Vec3 => { const rr = 0.06 + R * v * v, w = o * 0.045 * Math.sin(Math.PI * Math.min(0.97, 0.15 + v * 0.85)); return [ca * rr - sa * w, 0.4 + H * Math.sin(v * (1.5 + u)), sa * rr + ca * w]; };
        for (let j = 0; j < 4; j++) {
          const A = P(j / 4, -1), B = P(j / 4, 1), C = P(j / 4 + 0.25, 1), D = P(j / 4 + 0.25, -1);
          q.quad(A, B, C, D); q.quad(B, A, D, C);
        }
      }
    });
  });
  k.place(m, f, s, h, d, s, sc);
}

export function bin(k: Kit, f: HeroFrame, s: number, h: number, d: number, rot = 0, c: Hex = '#4c6650') {
  const m = k.mod(`bin${c}`, (q) => {
    q.use(paint(c, { wear: 0.4, rough: 0.7 })); q.bevel(F, -0.28, 0.1, -0.3, 0.28, 0.98, 0.3, 0.05, 13); q.box(F, -0.28, 0.1, -0.3, 0.28, 0.98, 0.3, 2);
    q.use(paint(c, { wear: 0.6, rough: 0.7 })); q.box(F, -0.31, 0.98, -0.33, 0.31, 1.05, 0.33, 63);
    q.use(M.iron); q.rod([-0.3, 0.1, -0.24], [0.3, 0.1, -0.24], 0.1, 8);
  });
  k.place(m, f, s, h, d, rot);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(paint('#d8d6d0')); k.box(f, s - 0.03, h - 0.03, d, s + 0.03, h + 0.03, d + 0.18, 61);
  k.stick(f, [s - 0.05, h + 0.06, d + 0.12], [s + 0.08, h - 0.04, d + 0.36], 0.055, 8);
}
