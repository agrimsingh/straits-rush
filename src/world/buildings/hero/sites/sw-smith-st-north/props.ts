// Repeated parts: shutter leaves, furniture, lanterns, signs and street clutter.
import type { HeroMesh } from '../../api';
import { ALL, arc, carved, glow, hash, inside, joinery, lit, M, mixHex, mod, mute, OUT, paint, S, shadeHex, wood } from './kit';
import type { Hex, HeroSurface, Pen, Vec2, Vec3 } from './kit';

const KEY: HeroSurface = paint('#ff00ff');
const KEY2: HeroSurface = paint('#00ff00');
const KEY3: HeroSurface = paint('#0000ff');
/** Recolour the marker surfaces of a module. */
const tint = (a: HeroSurface, b?: HeroSurface, c?: HeroSurface) => (s: HeroSurface) =>
  s.tint === '#ff00ff' ? a : s.tint === '#00ff00' ? b : s.tint === '#0000ff' ? c : undefined;

export type Leaf = 'louvre' | 'panel' | 'glazed' | 'half' | 'solid';
const LEAF: Record<Leaf, string> = { louvre: 'l_louvre', panel: 'l_panel', half: 'l_panel', solid: 'l_solid', glazed: 'l_chengdu' };

const RAILS: Record<string, number[][]> = {
  l_louvre: [[0, 0.12], [0.72, 0.8], [1.42, 1.5], [2.12, 2.2]],
  l_panel: [[0, 0.12], [0.75, 0.85], [1.45, 1.53], [2.12, 2.2]],
  l_solid: [[0, 0.12], [0.8, 0.9], [1.6, 1.68], [2.12, 2.2]],
  l_chengdu: [[0, 0.12], [0.7, 0.8], [1.3, 1.4], [1.85, 1.93], [2.12, 2.2]],
};
/** One shutter leaf, 0.5 x 2.2 m, hinged at s = 0. Louvres and panels are baked relief. */
function leafMod(m: HeroMesh, tile: string, both: boolean) {
  return mod(m, `leaf-${tile}-${both ? 2 : 1}`, (k) => {
    const W = 0.5, H = 2.2, z = 0.015, t = 0.07, e = 0.02;
    k.use(KEY); k.box(0, 0, -z - e, W, H, z + e, 60);
    k.use({ ...KEY2, sculpt: tile }); k.rect(0, 0, W, H, z); if (both) k.back(0, 0, W, H, -z);
    // modelled stiles and rails stand proud of the baked infill
    k.use(KEY);
    const frame = (F: Pen) => {
      F.box(0, 0, z, t, H, z + e, 9); F.box(W - t, 0, z, W, H, z + e, 5);
      for (const [r0, r1] of RAILS[tile]) F.box(t, r0, z, W - t, r1, z + e, 49);
    };
    frame(k); if (both) frame(k.sub(W, 0, 0, 0));
  });
}

/** A pair of shutters on an opening. `open` is the swing in radians (0 closed). */
export function shutters(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, kind: Leaf, col: Hex, open: number, open2 = open) {
  const w = (s1 - s0) / 2, o = { scale: [w / 0.5, (h1 - h0) / 2.2, 1] as [number, number, number], surf: tint(joinery(col), { mat: 'timber-painted', tint: mute(col), wear: 0.15 }) };
  const place = (hinge: number, dir: 1 | -1, a: number) => {
    const md = leafMod(k.m, LEAF[kind], a > 0.05);
    if (dir > 0) k.rot(hinge, d, a).place(md, 0, h0, 0, o);
    else k.rot(hinge - Math.cos(a) * w, d + Math.sin(a) * w, -a).place(md, 0, h0, 0, o);
  };
  place(s0, 1, open); place(s1, -1, open2);
}

// ---------- lanterns ----------
const bulb = (r: number, h: number, cap: number, n = 6): Vec2[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [cap + (r - cap) * Math.pow(Math.sin(t * Math.PI), 0.6), t * h] as Vec2; });
export function lantern(k: Pen, s: number, h: number, d: number, kind: 'round' | 'drum' | 'diamond' | 'globe', col: Hex, r = 0.2, drop = 0.3) {
  const n = parseInt(col.slice(1), 16), gold = ((n >> 8) & 255) > 110;
  const tile = gold ? 'lan_gold' : kind === 'drum' ? 'lan_drum' : 'lan_red';
  const md = mod(k.m, `lantern-${kind}-${tile}`, (q) => {
    q.use(glow(tile, 0.6, gold ? '#ffd890' : '#ff6040', { indoor: 0.3 }));
    if (kind === 'round') {
      q.lathe(0, -0.4, 0, bulb(0.23, 0.4, 0.08), 12, false, true);
      q.use(M.brass); q.cyl(0, 0, 0.09, -0.02, 0.02, 8); q.cyl(0, 0, 0.09, -0.43, -0.39, 8, 0.09, false);
      q.use(KEY2); q.cyl(0, 0, 0.025, -0.7, -0.43, 4, 0.012, false);
    } else if (kind === 'drum') {
      q.lathe(0, -0.5, 0, [[0.12, 0], [0.16, 0.06], [0.18, 0.16], [0.185, 0.25], [0.18, 0.34], [0.16, 0.44], [0.12, 0.5]], 12, false, true);
      q.use(M.iron); q.cyl(0, 0, 0.13, -0.01, 0.03, 10); q.lathe(0, -0.53, 0, [[0, 0], [0.13, 0], [0.13, 0.04]], 10);
      q.use(KEY2); q.cyl(0, 0, 0.025, -0.8, -0.53, 4, 0.012, false);
    } else if (kind === 'diamond') {
      q.lathe(0, -0.36, 0, [[0.06, 0], [0.16, 0.08], [0.25, 0.16], [0.25, 0.19], [0.14, 0.28], [0.05, 0.36]], 10, false, true);
      q.use(KEY2); q.cyl(0, 0, 0.025, -0.75, -0.36, 4, 0.015, false);
    } else q.lathe(0, -0.36, 0, bulb(0.18, 0.36, 0.01), 12, false, true);
  });
  const sc = r / 0.2;
  k.place(md, s, h - drop, d, { scale: [sc, sc, sc], surf: tint(KEY, paint(kind === 'diamond' ? '#b02a24' : '#c8322a')) });
  if (drop > 0.02) { k.use(M.iron); k.box(s - 0.01, h - drop, d - 0.01, s + 0.01, h, d + 0.01, 15); }
}

// ---------- furniture (indoor) ----------
export const IN = (mat: HeroSurface['mat'], c: Hex, g = 0.3, o: Partial<HeroSurface> = {}) => inside(mat, c, { indoor: 0.55, glow: g, glowColor: '#ffe2c0', ...o });
export function table(k: Pen, s: number, h: number, d: number, top: Hex, kind: 'square' | 'round' | 'long' = 'square', cloth?: Hex) {
  const md = mod(k.m, `table-${kind}`, (q) => {
    q.use(KEY);
    if (kind === 'round') { q.cyl(0, 0, 0.65, 0.7, 0.76, 12); q.use(KEY2); q.cyl(0, 0, 0.66, 0.5, 0.77, 12); q.use(IN('paint', '#e8e2d6')); q.cyl(0, 0, 0.32, 0.77, 0.8, 10); }
    else {
      const a = kind === 'long' ? 0.9 : 0.4, b = 0.4;
      q.box(-a, 0.71, -b, a, 0.76, b, ALL);
      q.use(KEY2); q.box(-a * 0.5, 0.76, -0.14, a * 0.5, 0.775, 0.14, 29);
      q.use(IN('paint', '#ece6da')); q.cyl(-a * 0.55, 0.22, 0.1, 0.76, 0.78, 6); q.cyl(a * 0.55, -0.22, 0.1, 0.76, 0.78, 6);
    }
    q.use(IN('steel-dark', '#2c2a28'));
    if (kind === 'round') q.cyl(0, 0, 0.12, 0, 0.7, 6, 0.08, false);
    else for (const x of [-1, 1]) for (const z of [-1, 1]) { const a = (kind === 'long' ? 0.84 : 0.34) * x, b = 0.34 * z; q.box(a - 0.025, 0, b - 0.025, a + 0.025, 0.71, b + 0.025, 15); }
  });
  k.place(md, s, h, d, { surf: tint(IN('timber', top), IN('fabric', cloth ?? top)) });
}

/** Chair facing direction `ang` (0 faces -d, i.e. the sitter looks inward). */
export function chair(k: Pen, s: number, h: number, d: number, ang: number, col: Hex, kind: 'wood' | 'stool' | 'soft' = 'wood', outdoor = false) {
  const md = mod(k.m, `chair-${kind}`, (q) => {
    q.use(KEY);
    if (kind === 'stool') { q.cyl(0, 0, 0.18, 0.6, 0.66, 8); q.use(KEY2); q.cyl(0, 0, 0.03, 0, 0.6, 5, 0.03, false); q.cyl(0, 0, 0.18, 0, 0.03, 8); return; }
    q.box(-0.21, 0.42, -0.21, 0.21, 0.47, 0.21, ALL);
    if (kind === 'soft') q.box(-0.21, 0.47, 0.15, 0.21, 0.92, 0.22, ALL);
    else { q.box(-0.2, 0.72, 0.17, 0.2, 0.88, 0.21, ALL); q.box(-0.2, 0.47, 0.17, -0.16, 0.72, 0.21, 15); q.box(0.16, 0.47, 0.17, 0.2, 0.72, 0.21, 15); }
    q.use(KEY2);
    for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) q.box(x - 0.02, 0, z - 0.02, x + 0.02, 0.42, z + 0.02, 15);
  });
  const mk = (mat: HeroSurface['mat'], c: Hex) => (outdoor ? S(mat, c, { wear: 0.1, glow: 0.1, glowColor: '#ffd8b0' }) : IN(mat, c));
  k.rot(s, d, ang).place(md, 0, h, 0, { surf: tint(mk(kind === 'soft' ? 'fabric' : 'paint', col), mk('steel-dark', '#2e2c2a')) });
}

/** Table with chairs on its front and back. */
export function dining(k: Pen, s: number, h: number, d: number, top: Hex, seat: Hex, kind: 'square' | 'round' | 'long' = 'square', ck: 'wood' | 'stool' | 'soft' = 'wood', cloth?: Hex) {
  table(k, s, h, d, top, kind, cloth);
  if (kind === 'round') for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; chair(k, s + Math.sin(a) * 0.9, h, d + Math.cos(a) * 0.9, -a, seat, ck); }
  else for (const x of kind === 'long' ? [-0.45, 0.45] : [0]) { chair(k, s + x, h, d + 0.62, 0, seat, ck); chair(k, s + x, h, d - 0.62, Math.PI, seat, ck); }
}

export const GOODS = ['#a84a3a', '#c89a50', '#4f7690', '#d8ceb8', '#66885c', '#b87080', '#6e5480', '#c07a48'];
/** Potted palm-like shrub built from arching leaves. */
export function plant(k: Pen, s: number, h: number, d: number, sc = 1, red = false, indoor = false) {
  const md = mod(k.m, 'plant', (q) => {
    q.use(KEY2); q.lathe(0, 0, 0, [[0.15, 0], [0.22, 0.36], [0.24, 0.38], [0.24, 0.43], [0.21, 0.43], [0.2, 0.38]], 10);
    q.use(S('soil', '#3e3028')); q.lathe(0, 0.38, 0, [[0.2, 0], [0, 0.02]], 8);
    const N = 22;
    for (let i = 0; i < N; i++) {
      const a = i * 2.4, c = Math.cos(a), n = Math.sin(a), up = i / N;
      const reach = 0.55 - up * 0.35 + hash(i, 1) * 0.1, lift = 0.45 + up * 0.75 + hash(i, 2) * 0.1, wd = 0.07 + hash(i, 3) * 0.03;
      const P = (t: number, side: number): Vec3 => { const r = 0.04 + reach * t, y = 0.4 + lift * (1.5 * t - (0.9 - up * 0.5) * t * t); return [c * r - n * side, y, n * r + c * side]; };
      q.use(i % 3 ? KEY : KEY3);
      const p0 = P(0, 0), l1 = P(0.4, -wd), r1 = P(0.4, wd), l2 = P(0.75, -wd * 0.7), r2 = P(0.75, wd * 0.7), p3 = P(1, 0);
      for (const f of [1, -1]) { q.poly([p0, r1, l1], [0, f, 0]); q.q(l1, r1, r2, l2, [0, f, 0]); q.poly([l2, r2, p3], [0, f, 0]); }
    }
  });
  const o = indoor ? { indoor: 0.8 } : {}, lf = red ? M.leafRed : M.leaf;
  k.rot(s, d, hash(Math.round(s * 10), Math.round(d * 10)) * 6).place(md, 0, h, 0, { scale: [sc, sc, sc], surf: tint({ ...lf, ...o }, { ...M.pot, ...o }, { ...lf, tint: shadeHex(lf.tint!, 0.75), ...o }) });
}

export function acUnit(k: Pen, s: number, h: number, d = 0) {
  const md = mod(k.m, 'ac', (q) => {
    q.use(M.ac); q.box(-0.42, 0, 0.08, 0.42, 0.58, 0.4, ALL);
    q.use(M.acGrill); q.rect(-0.36, 0.07, 0.12, 0.51, 0.41);
    q.use(M.iron); q.box(-0.3, -0.05, 0, -0.26, 0, 0.42, ALL); q.box(0.26, -0.05, 0, 0.3, 0, 0.42, ALL);
  });
  k.place(md, s, h, d);
}

// ---------- signs ----------
export interface Blade { s: number; h: number; w: number; t: number; tile: string; gap?: number; bg?: Hex; edge?: Hex; glow?: number; shape?: 'rect' | 'round' | 'arch' | 'disc' | 'eye' }

/** Double-sided projecting sign with baked lettering. */
export function blade(k: Pen, b: Blade) {
  const { w, t } = b, g = b.gap ?? 0.45, th = 0.07, shape = b.shape ?? 'rect';
  let out: Vec2[] = [[0, 0], [w, 0], [w, t], [0, t]];
  if (shape === 'round') { const r = Math.min(0.25, w / 3); out = [...arc(w - r, r, r, -1.5708, 0, 3), ...arc(w - r, t - r, r, 0, 1.5708, 3), ...arc(r, t - r, r, 1.5708, 3.1416, 3), ...arc(r, r, r, 3.1416, 4.7124, 3)]; }
  if (shape === 'arch') out = [...arc(w / 2, w / 2, w / 2, 3.1416, 6.2832, 6), ...arc(w / 2, t - w / 2, w / 2, 0, 3.1416, 6)];
  if (shape === 'disc') out = arc(w / 2, t / 2, w / 2, 0, 6.2832, 18, t / 2).slice(0, 18);
  // spectacles resting on an oval over an arrow, matching the tile
  const lens = (x: number): Vec2[] => [[x - 0.16, 1.08], [x + 0.16, 1.08], [x + 0.26, 1.18], [x + 0.26, 1.4], [x + 0.2, 1.45], [x - 0.2, 1.45], [x - 0.26, 1.4], [x - 0.26, 1.18]];
  const parts: Vec2[][] = shape === 'eye' ? [
    arc(0.6, 0.66, 0.6, 0, 6.2832, 18, 0.36).slice(0, 18),
    lens(0.32), lens(0.88),
    [[0.5, 0.98], [0.7, 0.98], [0.7, 1.36], [0.5, 1.36]],
    [[0.25, 0.09], [0.75, 0.09], [0.75, 0.01], [1.0, 0.15], [0.75, 0.29], [0.75, 0.21], [0.25, 0.21]],
    [[0.57, 0.2], [0.63, 0.2], [0.63, 0.33], [0.57, 0.33]],
  ] : [out];
  if (k.lod === 0) {
    k.use(M.iron);
    for (const y of [b.h + t * 0.2, b.h + t * 0.8]) k.box(b.s - 0.03, y, 0, b.s + 0.03, y + 0.06, g + 0.1, ALL);
  }
  // A faces drivers approaching from the SE (+s)
  const A = k.sub(b.s, g + w, b.s, g, b.h), B = k.sub(b.s, g, b.s, g + w, b.h);
  A.use(S('panel', b.edge ?? '#2a2a2a', { rough: 0.5 }));
  for (const p of parts) { if (shape === 'rect' || (k.lod > 0 && shape !== 'eye' && shape !== 'disc')) A.box(0, 0, -th, w, t, th, 60); else A.slab(p, -th, th); }
  const face = lit(b.tile, b.glow ?? 0.9, b.bg);
  for (const F of [A, B]) {
    F.use(face);
    if (shape === 'rect' || (k.lod > 0 && shape !== 'eye' && shape !== 'disc')) F.rect(0, 0, w, t, th + 0.005);
    else for (const p of parts) F.pic(p, th + 0.005, [0, 0, w, t]);
  }
}

/** Fascia board across the front. */
export function fascia(k: Pen, s0: number, s1: number, h0: number, h1: number, tile: string, o: { d?: number; glow?: number; edge?: Hex; bg?: Hex } = {}) {
  const d = o.d ?? 0.14;
  k.use(S('panel', o.edge ?? '#2a2826', { rough: 0.5 })); k.box(s0 - 0.03, h0 - 0.03, -0.02, s1 + 0.03, h1 + 0.03, d, 60);
  k.use(lit(tile, o.glow ?? 0.9, o.bg)); k.rect(s0, h0, s1, h1, d);
  if (k.lod === 0) { k.use(S('panel', o.edge ?? '#2a2826', { rough: 0.5 })); k.wall(s0 - 0.03, h0 - 0.03, s1 + 0.03, h1 + 0.03, [[s0, h0, s1, h1]], d); }
}

/** Framed photographic poster. */
export function poster(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, g = 0.5) {
  k.use(M.iron); k.box(s0 - 0.03, h0 - 0.03, d - 0.06, s1 + 0.03, h1 + 0.03, d, OUT);
  k.use(lit(tile, g)); k.rect(s0, h0, s1, h1, d + 0.008);
}

/** Poster on a pier, turned a little toward oncoming drivers. */
export function wrap(k: Pen, s: number, h0: number, h1: number, w: number, tile: string, g = 0.5) {
  const F = k.rot(s - 0.05, 0.3, -0.36, w);
  poster(F, 0, h0, w, h1, 0, tile, g);
  k.use(M.iron); F.back(-0.03, h0 - 0.03, w + 0.03, h1 + 0.03, -0.06);
  for (const h of [h0 + 0.3, h1 - 0.35]) k.box(s + 0.1, h, 0, s + 0.2, h + 0.05, 0.2, 60);
}

/** Backlit menu hung across the walkway. */
export function hanger(k: Pen, s: number, h: number, d: number, tile: string, w = 1.2, t = 0.6) {
  const F = k.sub(s, d + w / 2, s, d - w / 2), y = h - 0.3 - t;
  k.use(M.iron); for (const x of [0.2, w - 0.2]) F.box(x - 0.012, y + t, -0.04, x + 0.012, h, -0.016, 15);
  poster(F, 0, y, w, y + t, 0, tile, 0.55);
}

/** Pink-canopied sugar-art cart. */
export function cart(k: Pen, s: number, h: number, d: number) {
  const F = k.rot(s, d, -0.8, 1.6, h), w = 1.6, dp = 0.7;
  k.use(paint('#a8283a')); F.box(0, 0.2, -dp, w, 1.0, 0, 62);
  k.use(lit('cart', 0.5)); F.rect(0, 0.2, w, 1.0, 0.005);
  k.use(M.steel); F.box(-0.03, 1.0, -dp - 0.03, w + 0.03, 1.05, 0.03, ALL);
  for (const x of [0.04, w - 0.04]) for (const z of [-0.04, -dp + 0.04]) F.box(x - 0.02, 1.05, z - 0.02, x + 0.02, 2.0, z + 0.02, 15);
  k.use(M.iron); for (const x of [0.2, w - 0.2]) for (const z of [-0.1, -dp + 0.1]) F.box(x - 0.07, 0, z - 0.03, x + 0.07, 0.2, z + 0.03, 15);
  k.use(S('fabric', '#c86a80', { glow: 0.15, glowColor: '#ffd0d8' }));
  F.mould(-0.12, w + 0.12, [[0.12, 1.95], [0.12, 2.15], [-dp / 2, 2.38], [-dp - 0.12, 2.15], [-dp - 0.12, 1.95]]);
  F.flat(-0.12, w + 0.12, -dp - 0.12, 0.12, 2.0, true);
  k.use(lit('cart2', 0.5)); F.rect(0, 1.95, w, 2.17, 0.125);
  k.use(S('emissive', '#fff0e0', { glow: 0.9, glowColor: '#fff0e0', wear: 0 })); F.flat(0.3, w - 0.3, -0.4, -0.3, 1.98, true);
  k.use(paint('#e0c890')); for (let i = 0; i < 4; i++) F.cyl(0.3 + i * 0.33, -0.3, 0.09, 1.05, 1.2, 8);
}

/** Standing menu board turned toward oncoming traffic. */
export function standee(k: Pen, s: number, h: number, d: number, tile: string, ang = -1.0, w = 0.75, t = 1.3, foot = 0.25) {
  const F = k.rot(s, d, ang, w, h);
  F.use(M.iron); F.box(0.05, 0, -0.25, w - 0.05, 0.04, 0.15, 31);
  for (const x of [0.12, w - 0.12]) F.box(x - 0.02, 0, -0.06, x + 0.02, foot, -0.02, 15);
  F.back(-0.03, foot - 0.03, w + 0.03, foot + t + 0.03, -0.06);
  poster(F, 0, foot, w, foot + t, 0, tile, 0.45);
}

/** Leaning A-frame board. */
export function aframe(k: Pen, s: number, h: number, d: number, tile: string, ang = -1.0, w = 0.65, t = 1.15, frame: HeroSurface = M.iron) {
  const F = k.rot(s, d, ang, w, h), lean = t * 0.25;
  F.use(frame);
  F.q([0, 0, -0.02], [w, 0, -0.02], [w, t, -lean - 0.02], [0, t, -lean - 0.02], [0, 0.2, 1]);
  F.q([-0.0, 0, -2 * lean], [w, 0, -2 * lean], [w, t, -lean - 0.02], [0, t, -lean - 0.02], [0, 0.2, -1]);
  F.use(lit(tile, 0.45)); F.uvq([0.03, 0.08, -0.08 * 0.25], [w - 0.03, 0.08, -0.02], [w - 0.03, t - 0.03, -lean + 0.008], [0.03, t - 0.03, -lean + 0.008]);
}

/** Host lectern with a moulded base and sloped top. */
export function lectern(k: Pen, s: number, h: number, d: number, col = '#a8743e') {
  const F = k.rot(s, d, -0.9, 1, h);
  F.use(wood(col)); F.box(-0.32, 0, -0.26, 0.32, 0.1, 0.26, 31);
  F.box(-0.22, 0.1, -0.16, 0.22, 0.98, 0.16, 15); F.box(-0.26, 0.94, -0.2, 0.26, 1.0, 0.2, ALL);
  F.mould(-0.34, 0.34, [[-0.24, 1.0], [0.26, 1.0], [0.26, 1.2], [0.22, 1.22], [-0.24, 1.08]]);
  F.use(carved('door', shadeHex(col, 0.95))); F.crop(-0.17, 0.2, 0.17, 0.88, 0.165, [0, 0, 0.5, 0.45]);
  F.use(paint('#e8e0d0')); F.q([-0.25, 1.11, -0.18], [0.25, 1.11, -0.18], [0.25, 1.21, 0.15], [-0.25, 1.21, 0.15], [0, 1, 0]);
}

export function bench(k: Pen, s0: number, s1: number, h: number, d: number, col = '#6a4a34') {
  k.use(wood(col));
  for (let i = 0; i < 4; i++) k.box(s0, h + 0.41, d - 0.18 + i * 0.095, s1, h + 0.45, d - 0.105 + i * 0.095, ALL);
  k.use(M.iron);
  for (const s of [s0 + 0.15, s1 - 0.15]) { k.box(s - 0.02, h + 0.37, d - 0.17, s + 0.02, h + 0.41, d + 0.17, ALL); for (const z of [-0.14, 0.14]) k.tube([s, h, d + z * 1.2], [s, h + 0.38, d + z], 0.022, 5); }
  k.box(s0 + 0.15, h + 0.15, d - 0.015, s1 - 0.15, h + 0.18, d + 0.015, 51);
}

/** Wall-mounted fan under the walkway ceiling. */
export function wallFan(k: Pen, s: number, h: number, d: number) {
  k.use(paint('#d8d6d0')); k.box(s - 0.015, h - 0.3, d - 0.015, s + 0.015, h, d + 0.015, 15);
  k.lathe(s, h - 0.42, d, [[0, 0], [0.1, 0.03], [0.11, 0.1], [0.04, 0.14]], 10);
  for (let i = 0; i < 3; i++) k.rot(s, d, i * 2.094 + s).box(0.08, h - 0.38, -0.05, 0.42, h - 0.37, 0.05, 48);
  k.use(M.iron);
  const ring = arc(0, 0, 0.45, 0, 6.2832, 10);
  for (let i = 0; i < 10; i++) k.tube([s + ring[i][0], h - 0.4, d + ring[i][1]], [s + ring[i + 1][0], h - 0.4, d + ring[i + 1][1]], 0.008, 3);
}

/** Display rack of photographed stock, turned toward oncoming traffic. */
export function rack(k: Pen, s: number, h: number, d: number, tile: string, uv: number[], w = 1.0, t = 1.6, ang = -1.2) {
  const F = k.rot(s, d, ang, w, h);
  F.use(wood('#8a6a50')); F.box(0, 0, -0.35, w, t, 0, 62); F.rect(0, 0, w, 0.15, 0);
  F.use(glow(tile, 0.5, '#fff0dc', { indoor: 0.2 })); F.crop(0, 0.15, w, t, 0.005, uv);
  F.use(wood('#8a6a50')); for (let i = 1; i <= 4; i++) F.box(0, 0.12 + ((t - 0.15) * i) / 4, 0, w, 0.15 + ((t - 0.15) * i) / 4, 0.07, 49);
}

/** Retracted roller awning in its cassette. */
export function roller(k: Pen, s0: number, s1: number, h: number, col: Hex = '#4a4a48') {
  k.use(paint(col, { rough: 0.5 })); k.box(s0, h - 0.14, 0.05, s1, h, 0.25, ALL);
  k.use(S('fabric', mixHex(col, '#8a8478', 0.5))); k.box(s0 + 0.05, h - 0.2, 0.12, s1 - 0.05, h - 0.14, 0.2, 45);
  k.use(M.iron); for (const x of [s0 + 0.4, s1 - 0.4]) k.tube([x, h - 0.2, 0.1], [x + 0.9, h - 0.22, 0.18], 0.02, 4);
}
