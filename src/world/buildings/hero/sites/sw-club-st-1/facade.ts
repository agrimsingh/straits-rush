// Facade vocabulary of 1–7 Club Street.
import type { HeroRoom, HeroWindow } from '../../api';
import { ALL, arc, art, BOT, FRONT, hash, joinery, M, mod, mute, NIGHT, paint, S, shadeHex, TOP } from './kit';
import type { Hex, HeroSurface, Pen, Vec3 } from './kit';
import { KEY, tint } from './props';

export function room(seed: number, lit: number, r: HeroRoom = 'home', kelvin = 2900, blind?: number): HeroWindow {
  return { room: r, lit: lit * (NIGHT + 0.15), kelvin, blind: blind ?? (lit > 0 ? 0.2 + hash(seed, 3) * 0.3 : 0.25 + hash(seed, 4) * 0.55), depth: 6, seed, tint: '#5e666a', reflect: 0.6 };
}

/** Horizontal moulding whose top sits at h. */
export function course(k: Pen, s0: number, s1: number, h: number, e: number, t: number, surf: HeroSurface, d = 0) {
  k.use(surf);
  if (k.lod > 0) { k.box(s0, h - t, d, s1, h, d + e, FRONT | TOP | BOT); return; }
  k.mould(s0, s1, [[d, h - t], [d + e - 0.02, h - t], [d + e, h - t + 0.02], [d + e, h - 0.02], [d + e - 0.02, h], [d, h + 0.01]]);
}

/** Retractable canvas awning: sagging bays between arms, a rolled front bar and a straight valance. */
export function awning(k: Pen, s0: number, s1: number, h: number, proj: number, col: Hex, o: { drop?: number; val?: number; top?: string; front?: string; fill?: number } = {}) {
  const drop = o.drop ?? 0.35, val = o.val ?? 0.22, d0 = 0, y = h - drop, z = d0 + proj;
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
  const bays = Math.max(2, Math.round((s1 - s0) / 2.2)), nx = bays * 4, nz = 4;
  const P = (i: number, j: number, off = 0): Vec3 => {
    const u = i / nx, v = j / nz, sag = o.top ? 0 : Math.sin(((u * bays) % 1) * Math.PI) * Math.sin(v * Math.PI) * 0.05 + Math.sin(v * Math.PI) * 0.025;
    return [s0 + (s1 - s0) * u, h - drop * v - sag + off, d0 + proj * v];
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    if (!o.top) { k.use(fab); k.q(P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j), [0, 1, 0.3]); }
    k.use(under); k.q(P(i, j + 1, -0.01), P(i + 1, j + 1, -0.01), P(i + 1, j, -0.01), P(i, j, -0.01), [0, -1, -0.3]);
  }
  k.use(hem); k.rect(s0, y - val, s1, y, z + 0.03); k.use(under); k.back(s0, y - val, s1, y, z + 0.02);
  k.use(paint('#cfcbc2', { rough: 0.6 }));
  k.tube([s0, y, z], [s1, y, z], 0.04, 6);
  k.box(s0, h - 0.06, d0, s1, h + 0.08, d0 + 0.12, 61);
  for (let i = 0; i <= bays; i++) {
    const x = s0 + 0.08 + ((s1 - s0 - 0.16) * i) / bays, dir = i % 2 ? -1 : 1;
    if (i > 0 && i < bays) continue;
    k.tube([x, h - 0.12, d0 + 0.05], [x + dir * 0.5, h - drop / 2 - 0.12, d0 + proj / 2], 0.025, 4);
    k.tube([x + dir * 0.5, h - drop / 2 - 0.12, d0 + proj / 2], [x, y - 0.04, z - 0.03], 0.025, 4);
  }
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

// ---------- palette ----------
export const WHITE: Hex = '#e4e2dc', SHUTTER: Hex = '#a9b2ac', FRAME: Hex = '#d2d3cc', SILL: Hex = '#6c6c68', FASCIA: Hex = '#4a4846';
export const wall = (c: Hex = WHITE, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', c, { wear: 0.15, rough: 0.88, detail: 0.5, age: 0.16, bounce: 0.2, ...o });
export const rough = (c: Hex = WHITE, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', c, { wear: 0.2, rough: 0.92, detail: 0.7, age: 0.25, bounce: 0.2, ...o });
export const sillS = S('granite', SILL, { wear: 0.3, rough: 0.7 });

/** One shutter leaf, 0.55 x 1.6 m, hinged at s = 0. `glazed` leaves carry four panes over louvres. */
function leaf(k: Pen, glazed: boolean) {
  return mod(k.m, glazed ? 'leaf-g' : 'leaf-l', (q) => {
    const W = 0.55, H = 1.6, t = 0.065, z = 0.022;
    q.use(KEY);
    q.box(0, 0, -z, t, H, z, ALL); q.box(W - t, 0, -z, W, H, z, ALL);
    const rail = (h: number, r = 0.07) => q.box(t, h, -z, W - t, h + r, z, FRONT | TOP | BOT | 2);
    const slats = (h0: number, h1: number) => {
      const n = Math.round((h1 - h0) / 0.075), p = (h1 - h0) / n;
      for (let i = 0; i < n; i++) {
        const y = h0 + i * p, A: Vec3 = [t, y, 0.016], B: Vec3 = [W - t, y, 0.016], C: Vec3 = [W - t, y + p * 1.15, -0.016], D: Vec3 = [t, y + p * 1.15, -0.016];
        q.q(A, B, C, D, [0, 0.5, 1]); q.q(A, B, C, D, [0, -0.5, -1]);
      }
    };
    rail(0, 0.1); rail(H - 0.08);
    if (glazed) {
      slats(0.1, 0.85); rail(0.85, 0.08); rail(1.2, 0.04);
      q.box(W / 2 - 0.02, 0.93, -0.015, W / 2 + 0.02, H - 0.08, 0.015, 15);
      q.use(S('spandrel', '#3a4448', { rough: 0.15 })); q.box(t, 0.93, -0.004, W - t, H - 0.08, 0.004, 3);
    } else { slats(0.1, 0.55); rail(0.55); slats(0.62, 1.05); rail(1.05); slats(1.12, H - 0.08); }
  });
}

/** A pair of shutters hinged at the jambs; swing in radians, 0 closed. */
export function shutters(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, glazed: boolean, col: Hex, a: number, b = a) {
  const w = (s1 - s0) / 2, o = { scale: [w / 0.55, (h1 - h0) / 1.6, 1] as Vec3, surf: tint(joinery(col, { fill: 0.1, wear: 0.15 })) };
  const md = leaf(k, glazed);
  k.rot(s0, d, a).place(md, 0, h0, 0, o);
  k.rot(s1 - Math.cos(b) * w, d + Math.sin(b) * w, -b).place(md, 0, h0, 0, o);
}

/** Fixed louvred transom over a window. */
export function louvreHead(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, n: number, col: Hex) {
  const md = mod(k.m, 'head', (q) => {
    q.use(KEY); q.box(0, 0, -0.03, 1, 0.05, 0.03, 49); q.box(0, 0.35, -0.03, 1, 0.4, 0.03, 33);
    for (let i = 0; i < 5; i++) { const y = 0.05 + i * 0.06; q.q([0, y, 0.015], [1, y, 0.015], [1, y + 0.07, -0.015], [0, y + 0.07, -0.015], [0, 0.5, 1]); }
  });
  const j = joinery(col, { fill: 0.1 });
  k.place(md, s0, h0, d, { scale: [s1 - s0, (h1 - h0) / 0.4, 1], surf: tint(j) });
  k.use(j);
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(Math.max(s0, x - 0.04), h0, d - 0.03, Math.min(s1, x + 0.04), h1, d + 0.035, 13); }
}

export interface Win { o: number[]; a: number; b?: number; lit?: number; kelvin?: number; seed: number; col?: Hex; r?: HeroRoom }

/** Recessed window with a louvred transom, a pair of part-glazed shutters and a dark stone sill. */
export function window1(k: Pen, w: Win, surf: HeroSurface) {
  const [s0, h0, s1, h1] = w.o, col = w.col ?? SHUTTER, g = -0.26, tr = h1 - 0.42;
  const win = room(w.seed, w.lit ?? 0, w.r ?? 'office', w.kelvin ?? 3200, w.lit ? 0.1 : 0.3);
  if (k.lod) {
    if (k.lod === 2) { k.use(w.lit ? S('paint', '#4a4a48', { glow: 0.5, glowColor: '#ffd8a8' }) : S('paint', '#55595a')); k.rect(s0, h0, s1, h1, 0.04); return; }
    // LOD1 doubles as the shadow proxy: keep the recess and the open leaves
    k.use(surf); k.reveal(s0, h0, s1, h1, g, 0);
    k.pane(s0, h0, s1, h1, g, { ...win, bars: [2, 4], frameColor: '#8a908c' });
    k.use(sillS); k.box(s0 - 0.1, h0 - 0.14, 0, s1 + 0.1, h0, 0.14, 49);
    k.use(joinery(col));
    const lw = (s1 - s0) / 2;
    for (const [x, sg, an] of [[s0, 1, w.a], [s1, -1, w.b ?? w.a]]) {
      if (!an) continue;
      const ex = x + sg * Math.cos(an) * lw, ez = -0.03 + Math.sin(an) * lw;
      k.both([x, h0, -0.03], [ex, h0, ez], [ex, tr - 0.06, ez], [x, tr - 0.06, -0.03], [-sg * Math.sin(an), 0, Math.cos(an)]);
    }
    return;
  }
  k.use({ ...surf, ao: 0.75 }); k.reveal(s0, h0, s1, h1, g, 0);
  k.pane(s0, h0, s1, h1, g, { ...win, grade: { gain: 0.7, recess: [0.2, 0.26] } });
  k.use(joinery(FRAME)); k.box(s0, tr - 0.06, g, s1, tr + 0.02, g + 0.08, 49);
  k.box(s0, h0, g, s1, h0 + 0.06, g + 0.06, 17);
  louvreHead(k, s0, tr, s1, h1, g + 0.05, 2, col);
  shutters(k, s0, h0, s1, tr - 0.06, -0.03, true, col, w.a, w.b ?? w.a);
  k.use(sillS); k.mould(s0 - 0.12, s1 + 0.12, [[0, h0 - 0.16], [0.08, h0 - 0.16], [0.13, h0 - 0.1], [0.13, h0 - 0.01], [0.11, h0 + 0.01], [0, h0 + 0.01]]);
  k.flat(s0, s1, g, 0, h0 + 0.01);
}

/** Rusticated pilaster: stacked bevelled blocks over a recessed core. */
export function quoins(k: Pen, a: number, b: number, h0: number, h1: number, surf: HeroSurface, e = 0.12, pitch = 0.42) {
  if (k.lod) { if (k.lod === 1) { k.use(surf); k.box(a, h0, 0, b, h1, e, 29); } return; }
  k.use({ ...surf, tint: shadeHex(surf.tint!, 0.95), ao: 0.95 }); k.box(a + 0.02, h0, 0, b - 0.02, h1, e - 0.02, 13);
  k.use(surf);
  const n = Math.round((h1 - h0) / pitch), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    k.box(a, y + 0.014, 0, b, y + p - 0.014, e - 0.015, 60); k.panel(a, y + 0.014, b, y + p - 0.014, e - 0.015, e, 0.015);
  }
}

/** Fill the corners above a semicircular or segmental head inside the box [s0, s1] x [spring, top]. */
export function spandrel(k: Pen, c: number, spring: number, r: number, ry: number, top: number, d0: number, d1 = 0, n = 12) {
  const A = arc(c, spring, r, 0, Math.PI, n, ry);
  for (let i = 0; i < n; i++) {
    const p = A[i], q = A[i + 1];
    k.q([q[0], q[1], d1], [p[0], p[1], d1], [p[0], top, d1], [q[0], top, d1], [0, 0, 1]);
    k.q([p[0], p[1], d0], [q[0], q[1], d0], [q[0], q[1], d1], [p[0], p[1], d1], [c - (p[0] + q[0]) / 2, spring - (p[1] + q[1]) / 2 - 0.01, 0]);
  }
}
/** Moulded archivolt around an arch. */
export function archivolt(k: Pen, c: number, spring: number, r: number, ry: number, t: number, e: number, n = 12) {
  const A = arc(c, spring, r, 0, Math.PI, n, ry), B = arc(c, spring, r + t, 0, Math.PI, n, ry + t);
  for (let i = 0; i < n; i++) k.slab([A[i], B[i], B[i + 1], A[i + 1]], 0, e);
}

/** Downpipe with a swan neck from the gutter at `out`. */
export function downpipe(k: Pen, s: number, h0: number, h1: number, out: number, d = 0.22) {
  if (k.lod) return;
  k.use(paint('#dcdcd8', { wear: 0.2, rough: 0.55, fill: 0.08 }));
  k.pipe([[s, h1 + 0.05, out], [s, h1 - 0.3, out], [s, h1 - 0.7, d], [s, h0, d]], 0.055, 8, 0.12);
  k.box(s - 0.13, h1 - 0.25, out - 0.12, s + 0.13, h1 + 0.05, out + 0.1, 61);
  for (let y = h0 + 1.5; y < h1 - 1; y += 2.2) { k.cyl(s, d, 0.065, y, y + 0.05, 8, 0.065, false); k.box(s - 0.02, y + 0.01, 0, s + 0.02, y + 0.04, d, 60); }
}

/** Pair of small floodlights on rods below a sill. */
export function uplight(k: Pen, s: number, h: number, gap = 0.2) {
  for (const o of gap ? [-gap, gap] : [0]) {
    const x = s + o;
    k.use(paint('#8e8e8a', { rough: 0.5, metal: 0.3 })); k.box(x - 0.03, h - 0.04, 0, x + 0.03, h + 0.04, 0.02, 61);
    k.pipe([[x, h, 0.01], [x, h, 0.32], [x, h + 0.1, 0.38]], 0.01, 4, 0.06);
    k.use(paint('#a4a4a0', { rough: 0.5, metal: 0.3, bounce: 0.2 })); k.tube([x, h + 0.08, 0.4], [x, h + 0.2, 0.34], 0.04, 8, 0.055);
    k.use(M.darkGlass); k.tube([x, h + 0.2, 0.34], [x, h + 0.205, 0.337], 0.05, 8, 0.01);
  }
}
