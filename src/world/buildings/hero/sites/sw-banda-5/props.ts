// Repeated parts: furniture, condensers, awnings, signs and street clutter.
import { ALL, arc, art, hash, inside, lamp, M, mod, mute, paint, S, shadeHex } from './kit';
import type { Hex, HeroSurface, Pen, Vec3 } from './kit';

export const KEY: HeroSurface = paint('#ff00ff');
export const KEY2: HeroSurface = paint('#00ff00');
export const KEY3: HeroSurface = paint('#0000ff');
/** Recolour the marker surfaces of a module. */
export const tint = (a: HeroSurface, b?: HeroSurface, c?: HeroSurface) => (s: HeroSurface) =>
  s.tint === '#ff00ff' ? a : s.tint === '#00ff00' ? b : s.tint === '#0000ff' ? c : undefined;

// ---------- furniture (indoor) ----------
/** Interior surface: a share of ambient fill plus warm light from the room's fittings. */
export const IN = (mat: HeroSurface['mat'], c: Hex, g = 0.45, o: Partial<HeroSurface> = {}) => inside(mat, c, { indoor: 0.35, fill: 0.05, glow: g * 0.6, glowColor: '#ffe2c0', ...o });
/** Painted display or shelving block facing +d. */
export function cabinet(k: Pen, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, tile: string, body: HeroSurface, g = 0.6, day = 0.45) {
  k.use(body); k.box(s0, h0, d0, s1, h1, d1, 28);
  k.use(lit(tile, g, { indoor: day })); k.rect(s0, h0, s1, h1, d1);
}
/** Interior artwork lit by the room. */
export const lit = (tile: string, g = 0.5, o: Partial<HeroSurface> = {}) => art(tile, { indoor: 0.45, fill: 0.05, glow: g * 0.5, glowColor: '#ffe8cc', wear: 0, ...o });

export function acUnit(k: Pen, s: number, h: number, d = 0) {
  const md = mod(k.m, 'ac', (q) => {
    q.use(M.ac); q.box(-0.42, 0, 0.08, 0.42, 0.58, 0.38, 62); q.panel(-0.42, 0, 0.42, 0.58, 0.38, 0.4, 0.02);
    q.use(S('paint', '#3a3c3e', { rough: 0.8 })); q.shape(arc(-0.12, 0.29, 0.22, 0, 6.2832, 12).slice(0, 12), 0.405);
    q.use(M.ac); q.shape(arc(-0.12, 0.29, 0.06, 0, 6.2832, 8).slice(0, 8), 0.412);
    q.use(M.acGrill); q.rect(0.18, 0.1, 0.36, 0.48, 0.405);
    q.use(M.iron); q.box(-0.3, -0.05, 0, -0.26, 0, 0.42, ALL); q.box(0.26, -0.05, 0, 0.3, 0, 0.42, ALL);
    q.use(paint('#b8b4aa', { wear: 0.4 })); q.box(0.42, 0.15, 0, 0.6, 0.23, 0.2, 57); q.box(0.52, 0.15, 0, 0.6, 1.4, 0.08, 13);
  });
  k.place(md, s, h, d);
}

/** Meter cabinet with a conduit rising to `to`. */
export function meter(k: Pen, s: number, h: number, to: number) {
  k.use(paint('#a8a8a0', { wear: 0.4, rough: 0.6 })); k.box(s - 0.25, h, 0, s + 0.25, h + 0.6, 0.14, 62); k.panel(s - 0.25, h, s + 0.25, h + 0.6, 0.14, 0.16, 0.02);
  k.use(M.darkGlass); k.rect(s - 0.12, h + 0.32, s + 0.12, h + 0.48, 0.165);
  k.use(paint('#b4b0a6', { wear: 0.4 })); k.box(s - 0.03, h + 0.6, 0, s + 0.03, to, 0.06, 13);
}

/** Wall-mounted camera. */
export function cctv(k: Pen, s: number, h: number) {
  k.use(paint('#e4e4e0', { indoor: 0.3 })); k.box(s - 0.025, h, 0, s + 0.025, h + 0.05, 0.14, ALL);
  k.tube([s, h + 0.02, 0.1], [s + 0.06, h - 0.05, 0.32], 0.055, 8);
  k.use(M.darkGlass); k.tube([s + 0.06, h - 0.05, 0.32], [s + 0.065, h - 0.056, 0.34], 0.042, 8, 0.01);
}

/** Ceiling fan under the walkway. */
export function fan(k: Pen, s: number, h: number, d: number, v: number) {
  k.use(M.iron); k.box(s - 0.025, h - 0.4, d - 0.025, s + 0.025, h, d + 0.025, 15);
  k.use(paint('#b8b4aa', { rough: 0.6 })); k.cyl(s, d, 0.12, h - 0.52, h - 0.4, 10); k.lathe(s, h - 0.56, d, [[0, 0], [0.12, 0.04]], 10);
  for (let i = 0; i < 3; i++) k.rot(s, d, v + i * 2.094).box(0.1, h - 0.48, -0.07, 0.65, h - 0.46, 0.07, 48);
}

/** Painted sign or board with a thin backing. */
export function plate(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, edge: Hex = '#3a302a', g = 0.4, th = 0.04) {
  if (th) { k.use(paint(edge, { rough: 0.6 })); k.box(s0, h0, d, s1, h1, d + th, 60); }
  k.use(art(tile, { indoor: 0.5, glow: g * 0.7, glowColor: '#fff4e8', wear: 0, rough: 0.85 })); k.rect(s0, h0, s1, h1, d + th + (th ? 0 : 0.008));
}

/** Menu board on a stand, turned toward oncoming traffic. */
export function standee(k: Pen, s: number, h: number, d: number, tile: string, ang = -0.7, t = 1.3) {
  const F = k.rot(s, d, ang, 0.7, h);
  F.use(M.iron); F.box(0.05, 0, -0.2, 0.65, 0.05, 0.15, 31); F.box(0.32, 0, -0.08, 0.38, 0.45, -0.03, 15);
  F.use(paint('#3a3430')); F.box(-0.03, 0.42, -0.05, 0.73, 0.48 + t, 0, 62);
  plate(F, 0, 0.45, 0.7, 0.45 + t, 0, tile, '#000000', 0.35, 0);
}

/** Counter block with a painted front. */
export function counter(k: Pen, s0: number, s1: number, h: number, d: number, body: Hex, top: Hex, tile = 'slats', g = 0.5, day = 0.45) {
  cabinet(k, s0, h, s1, h + 0.95, d - 0.6, d, tile, IN('paint', body, 0.45, { indoor: Math.min(0.35, day) }), g, day);
  k.use(IN('paint', top, 0.5, { rough: 0.4 })); k.box(s0 - 0.03, h + 0.95, d - 0.63, s1 + 0.03, h + 1.0, d + 0.03, ALL);
}
export function pipe(k: Pen, s: number, h0: number, h1: number, col: Hex, d = 0.12, r = 0.045) {
  k.use(paint(col, { wear: 0.3, rough: 0.65 }));
  k.tube([s, h0, d], [s, h1, d], r, 8);
  k.use(paint(shadeHex(col, 0.85), { wear: 0.3, rough: 0.65 }));
  for (let y = h0 + 1.2; y < h1 - 0.3; y += 1.8) { k.cyl(s, d, r + 0.01, y, y + 0.05, 8, r + 0.01, false); k.box(s - 0.025, y + 0.01, 0, s + 0.025, y + 0.04, d, 60); }
}

/** Retractable canvas awning: sagging bays between arms, a rolled front bar and a straight valance. */
export function awning(k: Pen, s0: number, s1: number, h: number, proj: number, col: Hex, o: { drop?: number; val?: number; edge?: Hex; band?: Hex; arms?: number; d?: number; top?: string; front?: string; fill?: number; fixed?: boolean } = {}) {
  const drop = o.drop ?? 0.35, val = o.val ?? 0.22, d0 = o.d ?? 0, y = h - drop, z = d0 + proj;
  const fab = S('fabric', mute(col, 0.05), { wear: 0.2, rough: 0.95, detail: 0.5 });
  const under = { ...fab, tint: shadeHex(fab.tint!, 0.85), fill: o.fill };
  const skin = o.top ? art(o.top, { rough: 0.95, glow: 0.12, glowColor: '#fff0dc', fill: o.fill }) : fab, hem = o.front ? art(o.front, { rough: 0.95, glow: 0.15, glowColor: '#fff0dc', fill: o.fill }) : fab;
  k.use(skin);
  if (o.top || k.lod) k.m.quad(k.p(s0, y, z), k.p(s1, y, z), k.p(s1, h, d0), k.p(s0, h, d0));
  if (k.lod) {
    k.use(hem); k.rect(s0, y - val, s1, y, z);
    k.use(under); k.q([s0, y, z], [s1, y, z], [s1, h, d0], [s0, h, d0], [0, -1, -0.3]);
    return;
  }
  const bays = o.arms ?? Math.max(2, Math.round((s1 - s0) / 2.2)), nx = o.top ? 1 : bays * 4, nz = o.top ? 1 : 4;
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
  k.tube([s0, y - 0.03, z - 0.01], [s1, y - 0.03, z - 0.01], 0.035, 6);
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

/** Light clump of leaves for gallery planters. */
export function shrub(k: Pen, s: number, h: number, d: number, size = 1, v = 0, pot = true) {
  const md = mod(k.m, `shrub${v % 3}${pot ? 'p' : ''}`, (q) => {
    if (pot) { q.use(KEY); q.cyl(0, 0, 0.2, 0, 0.35, 7, 0.24, false); }
    const tones = ['#5a7444', '#6a8450', '#7a945c'].map((c) => S('foliage', c, { wear: 0, rough: 0.85, scale: 0.3, fill: 0.5 }));
    const y0 = pot ? 0.3 : 0;
    for (let i = 0; i < 22; i++) {
      const g = i * 2.4 + v, c = Math.cos(g), sn = Math.sin(g), up = 0.4 + hash(i, v, 1) * 0.7, out = 0.25 + hash(i, v, 2) * 0.35, w = 0.07;
      const a: Vec3 = [0, y0, 0], m: Vec3 = [c * out * 0.5, y0 + up, sn * out * 0.5], e: Vec3 = [c * out, y0 + up * 0.8, sn * out];
      q.use(tones[i % 3]);
      for (const f of [1, -1]) q.q(a, [m[0] - sn * w, m[1] + 0.04, m[2] + c * w], e, [m[0] + sn * w, m[1] - 0.04, m[2] - c * w], [c * 0.4 * f, f, sn * 0.4 * f]);
    }
  });
  k.rot(s, d, v * 1.3).place(md, 0, h, 0, { scale: [size, size, size], surf: tint(S('plaster', ['#8a5440', '#b8b0a4', '#5a5048'][v % 3], { wear: 0.3, rough: 0.8 })) });
}

/** Kopitiam table with four stools. */
export function tableSet(k: Pen, s: number, h: number, d: number, round: boolean, outdoor: boolean) {
  const md = mod(k.m, `tset${round}${outdoor}`, (q) => {
    const mk = (mat: HeroSurface['mat'], c: Hex) => (outdoor ? S(mat, c, { wear: 0.15, rough: 0.6, fill: 0.2 }) : IN(mat, c, 1.2, { indoor: 0.2, glowColor: '#fff4e8' }));
    q.use(mk('paint', '#a89c90'));
    if (round) q.cyl(0, 0, 0.55, 0.72, 0.76, 12); else q.box(-0.55, 0.72, -0.35, 0.55, 0.76, 0.35, ALL);
    q.use(mk('steel-dark', '#3a3836')); q.box(-0.04, 0, -0.04, 0.04, 0.72, 0.04, 15); q.box(-0.25, 0, -0.25, 0.25, 0.04, 0.25, 31);
    const seats: [number, number][] = round ? [[0.75, 0], [-0.75, 0.1], [0.05, 0.75], [-0.1, -0.72]] : [[-0.28, 0.6], [0.3, 0.62], [-0.3, -0.6], [0.27, -0.58]];
    seats.forEach(([x, z], i) => {
      q.use(mk('paint', ['#7a5a44', '#5e7a4a', '#8a6a50', '#6a6a6a'][(i + (round ? 1 : 0)) % 4]));
      q.box(x - 0.16, 0.42, z - 0.16, x + 0.16, 0.46, z + 0.16, 31);
      q.use(mk('steel-dark', '#3a3836'));
      for (const [u, v] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) q.box(x + u - 0.015, 0, z + v - 0.015, x + u + 0.015, 0.42, z + v + 0.015, 9);
    });
    q.use(mk('paint', '#f0ece4')); q.cyl(0.15, 0.05, 0.04, 0.76, 0.86, 6); q.cyl(-0.15, -0.08, 0.11, 0.76, 0.78, 8);
  });
  k.place(md, s, h, d);
  if (outdoor) k.contact(s, h, d, 1.0, 1.0, 0.4);
}

/** Yellow and black bollard. */
export function bollard(k: Pen, s: number, h: number, d: number) {
  k.place(mod(k.m, 'bollard', (q) => {
    q.use(paint('#c8a030', { wear: 0.3 })); q.cyl(0, 0, 0.06, 0, 0.9, 8);
    q.use(paint('#2a2a2a')); q.cyl(0, 0, 0.063, 0.55, 0.7, 8, 0.063, false);
  }), s, h, d);
}

/** Drum lantern. */
export function lantern(k: Pen, s: number, h: number, d: number) {
  k.place(mod(k.m, 'lantern', (q) => {
    q.use(S('fabric', '#c87a3a', { glow: 0.6, glowColor: '#ffb060', wear: 0, fill: 0.3, detail: 0.3 }));
    q.lathe(0, -0.75, 0, [[0.1, 0], [0.15, 0.08], [0.16, 0.25], [0.15, 0.42], [0.1, 0.5]], 10);
    q.use(M.iron); q.box(-0.01, -0.25, -0.01, 0.01, 0, 0.01, 9); q.cyl(0, 0, 0.11, -0.27, -0.23, 8);
  }), s, h, d);
}
