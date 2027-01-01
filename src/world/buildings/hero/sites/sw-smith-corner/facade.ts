// Facade vocabulary of the 1930s terrace: ribbon casements, parapets, awnings and street fittings.
import type { HeroRoom, HeroWindow } from '../../api';
import { arc, art, BOT, FRONT, hash, joinery, LEFT, M, mod, mute, NIGHT, paint, plaster, RIGHT, S, shadeHex, TOP } from './kit';
import type { Hex, HeroSurface, Pen, SignOpts, Vec2, Vec3 } from './kit';
import { KEY, KEY2, tint } from './props';

export function room(seed: number, lit: number, r: HeroRoom = 'home', kelvin = 2900, blind?: number): HeroWindow {
  return { room: r, lit: lit * (NIGHT + 0.15), kelvin, blind: blind ?? (lit > 0 ? 0.2 + hash(seed, 3) * 0.3 : 0.25 + hash(seed, 4) * 0.55), depth: 6, seed, tint: '#7a8286', reflect: 0.6 };
}

export interface Casement {
  col: Hex; leaves: number; rows: number;
  /** Height of the fixed transom above the leaves. */
  transom?: number;
  /** Vertical bars in each transom light. */
  grille?: number;
  recess?: number; sill?: number; trim?: Hex; trimW?: number;
}

/** Timber casement window of `leaves` glazed leaves under an optional transom. */
export function casement(k: Pen, o: number[], c: Casement, wall: HeroSurface, win: HeroWindow, d = 0) {
  const [s0, h0, s1, h1] = o, W = s1 - s0, tr = c.transom ?? 0, g = d - (c.recess ?? 0.16);
  if (k.lod > 0) {
    k.pane(s0, h0, s1, h1, d, { ...win, bars: [c.leaves, c.rows], frame: [0.06, 0.04], frameColor: mute(c.col, 0.1) });
    return;
  }
  k.use(wall); k.reveal(s0, h0, s1, h1, g, d);
  k.pane(s0, h0, s1, h1, g, win);
  const fr = joinery(c.col, { detail: 0.4 }), fz = g + 0.07, t = 0.07, top = h1 - tr;
  k.use(fr);
  k.box(s0, h0, g, s0 + t, h1, fz, FRONT | RIGHT); k.box(s1 - t, h0, g, s1, h1, fz, FRONT | LEFT);
  k.box(s0 + t, h0, g, s1 - t, h0 + t + 0.02, fz, FRONT | TOP); k.box(s0 + t, h1 - t, g, s1 - t, h1, fz, FRONT | BOT);
  const p = (W - 2 * t) / c.leaves;
  for (let i = 1; i < c.leaves; i++) { const x = s0 + t + i * p; k.box(x - 0.05, h0 + t, g, x + 0.05, h1 - t, fz - 0.005, FRONT | LEFT | RIGHT); }
  if (tr) {
    k.box(s0 + t, top - 0.05, g, s1 - t, top + 0.05, fz, FRONT | TOP | BOT);
    if (c.grille) {
      k.use(paint('#b8b4ac', { rough: 0.7 }));
      for (let i = 0; i < c.leaves; i++) for (let j = 1; j <= c.grille; j++) { const x = s0 + t + (i + j / (c.grille + 1)) * p; k.rect(x - 0.018, top + 0.05, x + 0.018, h1 - t, g + 0.03); }
      k.rect(s0 + t, (top + h1) / 2 - 0.018, s1 - t, (top + h1) / 2 + 0.018, g + 0.035);
      k.use(fr);
    }
  }
  const a = h0 + t, b = top - (tr ? 0.05 : t);
  for (let j = 1; j < c.rows; j++) { const y = a + ((b - a) * j) / c.rows; k.box(s0 + t, y - 0.022, g, s1 - t, y + 0.022, g + 0.04, FRONT | TOP | BOT); }
  if (c.trim) { k.use(joinery(c.trim)); k.border(s0, h0, s1, h1, c.trimW ?? 0.08, d, d + 0.04); }
  if (c.sill !== 0) {
    const e = c.sill ?? 0.08;
    k.use(wall); k.mould(s0 - 0.06, s1 + 0.06, [[d - 0.01, h0 - 0.1], [d + e * 0.8, h0 - 0.1], [d + e, h0 - 0.08], [d + e, h0 - 0.01], [d - 0.01, h0 + 0.01]]);
  }
}

/** Horizontal moulding whose top sits at h. */
export function course(k: Pen, s0: number, s1: number, h: number, e: number, t: number, surf: HeroSurface, d = 0) {
  k.use(surf);
  if (k.lod > 0) { k.box(s0, h - t, d, s1, h, d + e, FRONT | TOP | BOT); return; }
  k.mould(s0, s1, [[d, h - t], [d + e - 0.02, h - t], [d + e, h - t + 0.02], [d + e, h - 0.02], [d + e - 0.02, h], [d, h + 0.01]]);
}

/** Cantilevered concrete sun hood over a ribbon window. */
export function hood(k: Pen, s0: number, s1: number, h: number, e: number, col: Hex) {
  course(k, s0, s1, h, e, 0.13, plaster(col, 0.3));
}

/** Parapet cut from a top outline (left to right), standing on `base` between depths -th and d. */
export function parapet(k: Pen, top: Vec2[], base: number, wall: HeroSurface, cope: HeroSurface | null, d = 0, th = 0.25) {
  const out: Vec2[] = [[top[0][0], base], [top[top.length - 1][0], base], ...top.slice().reverse()];
  k.use(wall); k.slab(out, d - th, d, true);
  if (!cope) return;
  k.use(cope);
  // coping follows the outline, mitred at each corner
  const n = top.length, w = 0.11;
  const off = (i: number, o: number): Vec2 => {
    const p = top[i], a = top[Math.max(0, i - 1)], b = top[Math.min(n - 1, i + 1)];
    const N = (u: Vec2, v: Vec2): Vec2 => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; };
    const n0 = i ? N(a, p) : N(p, b), n1 = i < n - 1 ? N(p, b) : n0;
    const m: Vec2 = [n0[0] + n1[0], n0[1] + n1[1]], q = 1 / Math.max(0.4, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    return [p[0] + m[0] * q * o, p[1] + m[1] * q * o];
  };
  const e = k.lod ? 0.03 : 0.05;
  for (let i = 0; i < n - 1; i++) {
    const A = off(i, -0.03), B = off(i + 1, -0.03), C = off(i + 1, w), D = off(i, w);
    k.q([D[0], D[1], d + e], [C[0], C[1], d + e], [B[0], B[1], d + e], [A[0], A[1], d + e], [0, 0, 1]);
    if (k.lod < 2) {
      const up: Vec3 = [A[0] - D[0], A[1] - D[1], 0];
      k.q([A[0], A[1], d + e], [B[0], B[1], d + e], [B[0], B[1], d - th - 0.03], [A[0], A[1], d - th - 0.03], up);
      if (!k.lod) k.q([D[0], D[1], d + e], [C[0], C[1], d + e], [C[0], C[1], d], [D[0], D[1], d], [-up[0], -up[1], 0]);
    }
  }
}

/** Stepped outline centred in width W: [half width, height] from the outside in. */
export function stepped(W: number, st: [number, number][]): Vec2[] {
  const c = W / 2, L: Vec2[] = [];
  st.forEach(([hw, h], i) => { if (i) L.push([c - hw, st[i - 1][1]]); L.push([c - hw, h]); });
  return [...L, ...L.slice().reverse().map(([x, y]) => [W - x, y] as Vec2)];
}

/** Party-wall pier rising the full height of a facade. */
export function pier(k: Pen, a: number, b: number, h0: number, h1: number, surf: HeroSurface, e = 0.12) {
  k.use(surf);
  if (k.lod) { k.box(a, h0, -0.3, b, h1, e, 29); return; }
  k.box(a, h0, -0.3, b, h1, e - 0.03, 28); k.bevel(a, h0, b, h1, e - 0.03, e, 0.03); k.flat(a, b, e - 0.03, e, h1);
}

export function pipe(k: Pen, s: number, h0: number, h1: number, col: Hex, d = 0.12, r = 0.045) {
  k.use(paint(col, { wear: 0.3, rough: 0.65 }));
  k.tube([s, h0, d], [s, h1, d], r, 8);
  k.use(paint(shadeHex(col, 0.85), { wear: 0.3, rough: 0.65 }));
  for (let y = h0 + 1.2; y < h1 - 0.3; y += 1.8) { k.cyl(s, d, r + 0.01, y, y + 0.05, 8, r + 0.01, false); k.box(s - 0.025, y + 0.01, 0, s + 0.025, y + 0.04, d, 60); }
}

/** Small floodlight on a bracket. */
export function spot(k: Pen, s: number, h: number, reach = 0.5, col: Hex = '#c8c8c4') {
  k.use(paint(col, { rough: 0.6 }));
  k.tube([s, h, 0], [s, h + 0.08, reach], 0.025, 4);
  k.tube([s, h + 0.14, reach + 0.06], [s, h, reach - 0.1], 0.08, 6, 0.06);
}

export const say = (k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.3, font: SignOpts['font'] = 'sans', weight = 700) =>
  k.sign(s0, h0, s1, h1, d, { text, color, glow, font, weight });

/** Retractable canvas awning: sagging bays between arms, a rolled front bar and a straight valance. */
export function awning(k: Pen, s0: number, s1: number, h: number, proj: number, col: Hex, o: { drop?: number; val?: number; edge?: Hex; band?: Hex; arms?: number; d?: number; top?: string; front?: string; fill?: number; fixed?: boolean } = {}) {
  const drop = o.drop ?? 0.35, val = o.val ?? 0.22, d0 = o.d ?? 0, y = h - drop, z = d0 + proj;
  const fab = S('fabric', mute(col, 0.12), { wear: 0.25, rough: 0.95, detail: 0.5 });
  const under = { ...fab, tint: shadeHex(fab.tint!, 0.85), fill: o.fill };
  const skin = o.top ? art(o.top, { rough: 0.95, glow: 0.12, glowColor: '#fff0dc', fill: o.fill }) : fab, hem = o.front ? art(o.front, { rough: 0.95, glow: 0.15, glowColor: '#fff0dc', fill: o.fill }) : fab;
  k.use(skin);
  if (o.top || k.lod) k.m.quad(k.p(s0, y, z), k.p(s1, y, z), k.p(s1, h, d0), k.p(s0, h, d0));
  if (k.lod) {
    k.use(hem); k.rect(s0, y - val, s1, y, z);
    k.use(under); k.q([s0, y, z], [s1, y, z], [s1, h, d0], [s0, h, d0], [0, -1, -0.3]);
    return;
  }
  const bays = o.arms ?? Math.max(2, Math.round((s1 - s0) / 2.2)), nx = bays * 4, nz = 4;
  const P = (i: number, j: number, off = 0): Vec3 => {
    const u = i / nx, v = j / nz, sag = o.top ? 0 : Math.sin(((u * bays) % 1) * Math.PI) * Math.sin(v * Math.PI) * 0.05 + Math.sin(v * Math.PI) * 0.025;
    return [s0 + (s1 - s0) * u, h - drop * v - sag + off, d0 + proj * v];
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (!o.top) { k.use(fab); k.q(P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j), [0, 1, 0.3]); }
    k.use(under); k.q(P(i, j + 1, -0.01), P(i + 1, j + 1, -0.01), P(i + 1, j, -0.01), P(i, j, -0.01), [0, -1, -0.3]);
  }
  k.use(hem); k.rect(s0, y - val, s1, y, z + 0.03); k.use(under); k.back(s0, y - val, s1, y, z + 0.02);
  if (o.band) { k.use(S('fabric', o.band, { wear: 0.2, rough: 0.95, detail: 0.4 })); k.rect(s0, y - val * 0.55, s1, y - val * 0.3, z + 0.036); }
  k.use(paint(o.edge ?? '#cfcbc2', { rough: 0.6 }));
  k.tube([s0, y, z], [s1, y, z], 0.04, 6);
  k.box(s0, h - 0.06, d0, s1, h + 0.08, d0 + 0.12, 61);
  if (o.fixed) { k.use(under); for (const [x, dir] of [[s0, -1], [s1, 1]] as const) k.poly([[x, h, d0], [x, y, z], [x, y - val, z]], [dir, 0, 0]); return; }
  for (let i = 0; i <= bays; i++) {
    const x = s0 + 0.08 + ((s1 - s0 - 0.16) * i) / bays, dir = i % 2 ? -1 : 1;
    if (i > 0 && i < bays) continue;
    k.tube([x, h - 0.12, d0 + 0.05], [x + dir * 0.5, h - drop / 2 - 0.12, d0 + proj / 2], 0.025, 4);
    k.tube([x + dir * 0.5, h - drop / 2 - 0.12, d0 + proj / 2], [x, y - 0.04, z - 0.03], 0.025, 4);
  }
}

/** Tapered wheelie bin with a hinged lid, handle and wheels. */
export function bin(k: Pen, s: number, h: number, d: number, ang = 0, col: Hex = '#4e5a52') {
  const md = mod(k.m, 'bin', (q) => {
    const ring = (y: number, w: number, t: number): Vec3[] => {
      const c = 0.07;
      return [[-w + c, y, t], [w - c, y, t], [w, y, t - c], [w, y, -t + c], [w - c, y, -t], [-w + c, y, -t], [-w, y, -t + c], [-w, y, t - c]];
    };
    const skin = (A: Vec3[], B: Vec3[]) => { for (let i = 0; i < 8; i++) { const a = A[i], b = A[(i + 1) % 8]; q.q(a, b, B[(i + 1) % 8], B[i], [a[0] + b[0], 0, a[2] + b[2]]); } };
    q.use(KEY);
    const r0 = ring(0.06, 0.23, 0.27), r1 = ring(0.9, 0.28, 0.34), r2 = ring(0.92, 0.31, 0.37), r3 = ring(1.0, 0.31, 0.37);
    skin(r0, r1); skin(r1, r2); skin(r2, r3);
    q.use(KEY2);
    const l0 = ring(1.0, 0.32, 0.38), l1 = ring(1.04, 0.32, 0.38), l2 = ring(1.08, 0.24, 0.3);
    skin(l0, l1); skin(l1, l2); q.poly(l2, [0, 1, 0]);
    q.tube([-0.25, 0.97, -0.43], [0.25, 0.97, -0.43], 0.025, 5);
    for (const x of [-0.22, 0.22]) q.tube([x, 0.97, -0.43], [x, 0.97, -0.36], 0.02, 4);
    q.use(paint('#1e1e1e', { rough: 0.9 }));
    for (const x of [-0.26, 0.26]) q.tube([x - 0.03, 0.1, -0.24], [x + 0.03, 0.1, -0.24], 0.1, 10);
    for (const x of [-0.29, 0.29]) q.poly(arc(-0.24, 0.1, 0.1, 0, 6.2832, 10).slice(0, 10).map(([a, b]) => [x, b, a] as Vec3), [x, 0, 0]);
    q.use(paint('#3e6a58', { rough: 0.7 })); q.q([-0.14, 0.55, 0.318], [0.14, 0.55, 0.318], [0.14, 0.78, 0.338], [-0.14, 0.78, 0.338], [0, 0, 1]);
  });
  k.rot(s, d, ang).place(md, 0, h, 0, { surf: tint(paint(col, { rough: 0.7, wear: 0.3 }), paint(shadeHex(col, 1.12), { rough: 0.7, wear: 0.3 })) });
}

/** Potted plant with arching leaves. */
export function plant(k: Pen, s: number, h: number, d: number, size = 1, pot: Hex = '#8a5440', v = 0) {
  const md = mod(k.m, `plant${v % 3}`, (q) => {
    q.use(KEY); q.lathe(0, 0, 0, [[0.13, 0], [0.18, 0.28], [0.2, 0.28], [0.2, 0.33], [0.17, 0.33]], 10);
    q.use(S('soil', '#3a2e26')); q.lathe(0, 0.3, 0, [[0.18, 0], [0, 0.01]], 8);
    const tones = ['#4e6a38', '#5e7a40', '#6a8448'].map((c) => S('foliage', c, { wear: 0, rough: 0.8, scale: 0.3 }));
    const n = 22 + (v % 3) * 4;
    for (let i = 0; i < n; i++) {
      const g = i * 2.4 + v, up = 0.35 + hash(i, v, 1) * 0.6, out = 0.2 + hash(i, v, 2) * 0.3, w = 0.05 + hash(i, v, 3) * 0.04;
      const c = Math.cos(g), sn = Math.sin(g);
      const P = (t: number, o: number): Vec3 => { const r = out * t * t + 0.03, y = 0.3 + up * Math.sin(t * 2.1) * 1.05; return [c * r - sn * o, y, sn * r + c * o]; };
      q.use(tones[i % 3]);
      const ts = [0, 0.4, 0.75, 1], ws = [0.2, 1, 0.8, 0.05];
      for (let j = 0; j < 3; j++) for (const f of [1, -1]) q.q(P(ts[j], -w * ws[j]), P(ts[j], w * ws[j]), P(ts[j + 1], w * ws[j + 1]), P(ts[j + 1], -w * ws[j + 1]), [c * f, 0.6 * f, sn * f]);
    }
  });
  k.rot(s, d, v * 1.7).place(md, 0, h, 0, { scale: [size, size, size], surf: tint(S('plaster', pot, { wear: 0.3, rough: 0.8 })) });
}

/** Clump of bamboo in a planter. */
export function bamboo(k: Pen, s: number, h: number, d: number, tall = 2.6) {
  const md = mod(k.m, 'bamboo', (q) => {
    const tones = ['#5a7438', '#6e8644', '#4a6434'].map((c) => S('foliage', c, { wear: 0, rough: 0.8, scale: 0.3 }));
    for (let i = 0; i < 9; i++) {
      const g = i * 2.4, c = Math.cos(g), sn = Math.sin(g), T = 1.8 + hash(i, 4) * 0.9, lean = 0.15 + hash(i, 5) * 0.3;
      const P = (t: number): Vec3 => [c * (0.08 + lean * t * t), 0.4 + T * t, sn * (0.08 + lean * t * t)];
      q.use(paint('#7a8a50', { rough: 0.7 })); q.tube(P(0), P(0.5), 0.018, 4); q.tube(P(0.5), P(1), 0.016, 4, 0.008);
      for (let j = 0; j < 16; j++) {
        const a = P(0.35 + (j / 16) * 0.65), b = g + j * 2.1, L = 0.22 + hash(i, j) * 0.12, u = Math.cos(b), v = Math.sin(b);
        const m: Vec3 = [a[0] + u * L * 0.5, a[1] + 0.02, a[2] + v * L * 0.5], e: Vec3 = [a[0] + u * L, a[1] - 0.1, a[2] + v * L];
        q.use(tones[(i + j) % 3]);
        for (const f of [1, -1]) q.q(a, [m[0] - v * 0.04, m[1] + 0.02, m[2] + u * 0.04], e, [m[0] + v * 0.04, m[1] - 0.02, m[2] - u * 0.04], [0, f, 0]);
      }
    }
  });
  k.use(S('concrete', '#a8a49c', { wear: 0.4 })); k.box(s - 0.3, h, d - 0.3, s + 0.3, h + 0.45, d + 0.3, 31);
  k.place(md, s, h, d, { scale: [1, tall / 2.6, 1] });
}

/** Festoon of small bulbs sagging between two points. */
export function festoon(k: Pen, a: Vec3, b: Vec3, sag: number, n: number) {
  const P = (t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  k.use(M.iron); for (let i = 0; i < 6; i++) k.tube(P(i / 6), P((i + 1) / 6), 0.012, 3);
  k.use(paint('#d8d0c0', { rough: 0.5 }));
  for (let i = 1; i < n; i++) { const p = P(i / n); k.box(p[0] - 0.025, p[1] - 0.09, p[2] - 0.025, p[0] + 0.025, p[1] - 0.02, p[2] + 0.025, 47); }
}

/** Raised emblem: an outline in unit coordinates scaled to (w, h). */
export function emblem(k: Pen, pts: Vec2[], cs: number, ch: number, w: number, h: number, surf: HeroSurface, d = 0, e = 0.06) {
  k.use(surf);
  const o = pts.map(([x, y]) => [cs + x * w, ch + y * h] as Vec2);
  if (k.lod) k.shape(o, d + 0.03); else k.slab(o, d, d + e);
}

/** Stylised horse in profile, facing left, in a 1 x 1 box. */
export const HORSE: Vec2[] = [
  [-0.5, 0.12], [-0.4, 0.36], [-0.3, 0.48], [-0.26, 0.4], [-0.14, 0.3], [-0.04, 0.16], [0.18, 0.14], [0.3, 0.18], [0.42, 0.12], [0.5, -0.12], [0.44, -0.2],
  [0.38, -0.02], [0.34, -0.12], [0.36, -0.48], [0.28, -0.48], [0.24, -0.2], [0.2, -0.16], [0.14, -0.46], [0.07, -0.46], [0.1, -0.14], [-0.08, -0.14],
  [-0.1, -0.48], [-0.18, -0.48], [-0.17, -0.16], [-0.22, -0.14], [-0.3, -0.4], [-0.37, -0.38], [-0.3, -0.08], [-0.28, 0.06], [-0.34, 0.2], [-0.44, 0.06],
];

export const disc = (cx: number, cy: number, r: number, n = 16, ry = r) => arc(cx, cy, r, 0, Math.PI * 2, n, ry).slice(0, n);
