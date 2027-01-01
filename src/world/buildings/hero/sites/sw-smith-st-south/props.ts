// Repeated parts: shutter leaves, furniture, lanterns, signs and street clutter.
import type { HeroMesh } from '../../api';
import { ALL, arc, art, BACK, board, BOT, FRONT, GAIN, glow, TUNE, hash, inside, joinery, lamp, M, mod, mute, OUT, paint, S, shadeHex, TOP, wood } from './kit';
import type { Hex, HeroSurface, Pen, SignOpts, Vec2, Vec3 } from './kit';

const KEY: HeroSurface = paint('#ff00ff');
const KEY2: HeroSurface = paint('#00ff00');
const KEY3: HeroSurface = paint('#0000ff');
/** Recolour the marker surfaces of a module. */
const tint = (a: HeroSurface, b?: HeroSurface, c?: HeroSurface) => (s: HeroSurface) =>
  s.tint === '#ff00ff' ? a : s.tint === '#00ff00' ? b : s.tint === '#0000ff' ? c : undefined;

export type Leaf = 'louvre' | 'panel' | 'glazed' | 'half' | 'solid' | 'door';

/** One shutter leaf, 0.5 x 2.2 m, hinged at s = 0. */
function leafMod(m: HeroMesh, kind: Leaf, both: boolean, slat = 'louvre') {
  return mod(m, `leaf-${kind}-${both ? 2 : 1}-${slat}`, (k) => {
    const W = 0.5, H = 2.2, t = 0.07, z = 0.025, sd = both ? ALL : OUT;
    k.use(KEY);
    k.box(0, 0, -z, t, H, z, sd); k.box(W - t, 0, -z, W, H, z, sd);
    const rail = (h: number, r = 0.08) => k.use(KEY).box(t, h, -z, W - t, h + r, z, FRONT | TOP | BOT | (both ? BACK : 0));
    const slats = (h0: number, h1: number) => {
      k.use({ ...KEY2, atlas: slat }); k.rect(t, h0, W - t, h1, 0);
      if (both) k.back(t, h0, W - t, h1, -0.01);
    };
    const fill = (h0: number, h1: number) => {
      k.use(KEY3); k.rect(t, h0, W - t, h1, 0); if (both) k.back(t, h0, W - t, h1, -0.005);
      k.panel(t + 0.04, h0 + 0.05, W - t - 0.04, h1 - 0.05, 0, 0.018, 0.025);
      k.use(KEY);
    };
    rail(0, 0.12); rail(H - 0.08);
    if (kind === 'louvre') { slats(0.12, 0.72); rail(0.72); slats(0.8, 1.42); rail(1.42); slats(1.5, H - 0.08); }
    else if (kind === 'panel') { fill(0.12, 0.75); rail(0.75, 0.1); slats(0.85, 1.45); rail(1.45); slats(1.53, H - 0.08); }
    else if (kind === 'half') { fill(0.12, 0.5); rail(0.5); slats(0.58, 1.3); rail(1.3, 0.1); if (both) { k.use(S('spandrel', '#343c40', { rough: 0.2 })); k.box(t, 1.4, -0.01, W - t, H - 0.08, 0.005, 3); } k.use(KEY); rail(1.74, 0.04); }
    else if (kind === 'door') { fill(0.12, 0.8); rail(0.8, 0.08); fill(0.88, 1.15); rail(1.15, 0.08); slats(1.23, H - 0.08); }
    else if (kind === 'solid') { fill(0.12, 0.8); rail(0.8, 0.1); fill(0.9, 1.6); rail(1.6); fill(1.68, H - 0.08); }
    else {
      fill(0.12, 0.62); rail(0.62, 0.1); rail(1.12, 0.05); rail(1.62, 0.07);
      k.use(S('spandrel', '#343c40', { rough: 0.2 }));
      for (const [a, b] of [[0.72, 1.12], [1.17, 1.62], [1.69, H - 0.08]]) k.box(t, a, -0.008, W - t, b, 0.004, both ? 3 : 1);
    }
  });
}

/** A pair of shutters on an opening. `open` is the swing in radians (0 closed); `infill` colours slats and panels. */
export function shutters(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, kind: Leaf, col: Hex, open: number, open2 = open, infill?: Hex, leak?: HeroSurface) {
  const f = infill ?? col;
  const w = (s1 - s0) / 2, o = { scale: [w / 0.5, (h1 - h0) / 2.2, 1] as [number, number, number], surf: tint(joinery(col), leak ?? art('louvre', { tint: mute(f, 0.06) }), joinery(f, { wear: 0.2 })) };
  const place = (hinge: number, dir: 1 | -1, a: number) => {
    const md = leafMod(k.m, kind, a > 0.05, leak ? String(leak.sculpt) : 'louvre');
    if (dir > 0) k.rot(hinge, d, a).place(md, 0, h0, 0, o);
    else k.rot(hinge - Math.cos(a) * w, d + Math.sin(a) * w, -a).place(md, 0, h0, 0, o);
  };
  place(s0, 1, open); place(s1, -1, open2);
}

// ---------- lanterns ----------
export function lantern(k: Pen, s: number, h: number, d: number, kind: 'round' | 'drum' | 'globe', col: Hex, r = 0.2, drop = 0.3) {
  const tile = r > 0.25 ? 'lantern2' : 'lantern';
  // module UVs are fixed, so each atlas tile needs its own module
  const md = mod(k.m, `lantern-${kind === 'round' ? tile : kind}`, (q) => {
    q.use(kind === 'round' ? glow(tile, 0.75, '#ff6a40', { indoor: 0.3 }) : KEY);
    if (kind === 'round') {
      // ovoid silk body; ribs are painted in the atlas
      q.lathe(0, -0.44, 0, Array.from({ length: 9 }, (_, i): Vec2 => [0.09 + 0.17 * Math.pow(Math.sin((i / 8) * Math.PI), 0.6), (i / 8) * 0.44]), 16, false, true);
      q.use(KEY3); q.cyl(0, 0, 0.1, -0.03, 0.03, 10); q.cyl(0, 0, 0.1, -0.48, -0.42, 10, 0.1, false);
      q.use(KEY2); q.cyl(0, 0, 0.035, -0.72, -0.48, 6, 0.015, false);
    } else if (kind === 'drum') {
      q.lathe(0, -0.5, 0, [[0.13, 0], [0.16, 0.06], [0.17, 0.25], [0.16, 0.44], [0.13, 0.5]], 12);
      q.use(M.iron); q.cyl(0, 0, 0.14, -0.01, 0.03, 12); q.lathe(0, -0.53, 0, [[0, 0], [0.14, 0], [0.14, 0.04]], 12);
      q.use(KEY2); q.cyl(0, 0, 0.025, -0.8, -0.53, 4, 0.012, false);
    } else q.lathe(0, -0.36, 0, [[0, 0], [0.1, 0.03], [0.16, 0.1], [0.18, 0.18], [0.16, 0.26], [0.1, 0.33], [0, 0.36]], 12);
  });
  const sc = r / 0.2, gold = paint('#d8b048', { indoor: 0.5, glow: 0.3, glowColor: '#ffd890' });
  const body = kind === 'round' ? KEY : S('fabric', mute(col, 0.08), { glow: 0.5, glowColor: mute(col, 0.15), wear: 0, indoor: 0.45, detail: 0.3 });
  k.place(md, s, h - drop, d, { scale: kind === 'round' && r > 0.25 ? [sc, sc * 0.9, sc] : [sc, sc, sc], surf: tint(body, kind === 'round' ? paint('#c02a20', { indoor: 0.5, glow: 0.4, glowColor: '#ff8060' }) : gold, gold) });
  if (drop > 0.02) { k.use(M.iron); k.box(s - 0.01, h - drop, d - 0.01, s + 0.01, h, d + 0.01, 15); }
}

// ---------- furniture (indoor) ----------
/** Interior surface: a share of ambient fill plus warm light from the room's fittings. */
export const IN = (mat: HeroSurface['mat'], c: Hex, g = 0.45, o: Partial<HeroSurface> = {}) => inside(mat, c, { indoor: 0.55, fill: 0.1, glow: g * 0.6, glowColor: '#ffe2c0', ...o });
/** Surface under the walkway, catching some of the shop light. */
export const out = (mat: HeroSurface['mat'], c: Hex, g = 0.1, o: Partial<HeroSurface> = {}): HeroSurface => S(mat, c, { wear: 0.15, detail: mat === 'timber' ? 0.7 : 0.4, glow: Math.round(g * 150 * GAIN) / 100, glowColor: '#ffe4c8', ...o });

/** Chair facing direction `ang` (0 faces -d, i.e. the sitter looks inward). */
export function chair(k: Pen, s: number, h: number, d: number, ang: number, col: Hex, kind: 'wood' | 'stool' | 'soft' | 'slat' = 'wood', outdoor = false) {
  const md = mod(k.m, `chair-${kind}`, (q) => {
    q.use(KEY);
    if (kind === 'stool') {
      q.cyl(0, 0, 0.16, 0.42, 0.46, 10); q.use(KEY2);
      const leg = (i: number, y: number): Vec3 => { const a = i * 1.5708 + 0.78, r = 0.18 - (y / 0.42) * 0.07; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
      for (let i = 0; i < 4; i++) { q.tube(leg(i, 0), leg(i, 0.42), 0.022, 4); q.tube(leg(i, 0.16), leg(i + 1, 0.16), 0.014, 3); }
      return;
    }
    if (kind === 'slat') {
      // bistro chair with a slatted seat and back
      for (let i = 0; i < 4; i++) q.box(-0.2, 0.43, -0.2 + i * 0.1, 0.2, 0.45, -0.12 + i * 0.1, 51);
      for (const y of [0.66, 0.78]) q.box(-0.2, y, 0.19, 0.2, y + 0.08, 0.21, 51);
      for (const x of [-0.18, 0.18]) { q.tube([x, 0, -0.22], [x, 0.44, -0.16], 0.016, 5); q.tube([x, 0, 0.24], [x, 0.86, 0.2], 0.016, 5); q.tube([x, 0.2, -0.19], [x, 0.2, 0.23], 0.012, 4); }
      return;
    }
    if (kind === 'soft') {
      // banquet chair: padded oval back in a brass hoop
      q.box(-0.21, 0.41, -0.21, 0.21, 0.48, 0.2, ALL);
      const o = arc(0, 0.73, 0.18, 0, 6.2832, 10, 0.22).slice(0, 10), O = arc(0, 0.73, 0.205, 0, 6.2832, 10, 0.245).slice(0, 10);
      q.shape(o, 0.215); q.shape(o, 0.165, true); q.use(KEY2); q.slab(O, 0.17, 0.21, true);
      for (const x of [-0.12, 0.12]) q.box(x - 0.012, 0.45, 0.18, x + 0.012, 0.58, 0.2, 15);
      for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.18]) q.tube([x * 1.1, 0, z * 1.1], [x, 0.42, z], 0.016, 4);
      return;
    }
    q.box(-0.21, 0.42, -0.21, 0.21, 0.47, 0.21, ALL);
    if (kind === 'wood') {
    q.box(-0.2, 0.72, 0.17, 0.2, 0.88, 0.21, ALL); q.box(-0.2, 0.47, 0.17, -0.16, 0.72, 0.21, 15); q.box(0.16, 0.47, 0.17, 0.2, 0.72, 0.21, 15); }
    q.use(KEY2);
    for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) q.box(x - 0.02, 0, z - 0.02, x + 0.02, 0.42, z + 0.02, 15);
  });
  const mk = (mat: HeroSurface['mat'], c: Hex) => (outdoor ? out(mat, c) : IN(mat, c, 0.6));
  const j = hash(Math.round(s * 20), Math.round(d * 20), 5) - 0.5;
  k.rot(s + j * 0.08, d + j * 0.06, ang + j * 0.4).place(md, 0, h, 0, { surf: tint(mk(kind === 'soft' ? 'fabric' : kind === 'stool' ? 'timber' : 'paint', col), kind === 'stool' ? mk('timber', shadeHex(col, 0.85)) : kind === 'soft' ? { ...mk('bronze', '#c0a060'), metal: 0.5 } : mk('steel-dark', '#2e2c2a')) });
}

/** Painted display or shelving block facing +d. */
export function cabinet(k: Pen, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, tile: string, body: HeroSurface, g = 0.6) {
  k.use(body); k.box(s0, h0, d0, s1, h1, d1, 28);
  k.use(lit(tile, g)); k.rect(s0, h0, s1, h1, d1);
}
/** Interior artwork lit by the room. */
export const lit = (tile: string, g = 0.5, o: Partial<HeroSurface> = {}) => art(tile, { indoor: 0.75, fill: 0.15, glow: g * 0.5, glowColor: '#ffe8cc', wear: 0, ...o });

export function pendant(k: Pen, s: number, h: number, d: number, col: Hex, kind: 'cone' | 'globe' | 'bar' = 'cone') {
  const md = mod(k.m, `pendant-${kind}`, (q) => {
    q.use(IN('steel-dark', '#222222')); q.box(-0.012, -0.6, -0.012, 0.012, 0, 0.012, 15);
    q.use(KEY);
    if (kind === 'cone') { q.lathe(0, -0.85, 0, [[0.22, 0], [0.05, 0.25]], 12); q.use(KEY2); q.lathe(0, -0.86, 0, [[0, 0], [0.2, 0.02]], 12); }
    else if (kind === 'globe') { q.use(KEY2); q.lathe(0, -0.9, 0, [[0, 0], [0.11, 0.04], [0.16, 0.155], [0.11, 0.27], [0, 0.31]], 10); }
    else { q.box(-0.6, -0.68, -0.05, 0.6, -0.6, 0.05, 31); q.use(KEY2); q.flat(-0.58, 0.58, -0.04, 0.04, -0.68, true); }
  });
  k.place(md, s, h, d, { scale: [0.8, 0.8, 0.8], surf: tint(IN('paint', '#3a3028'), lamp(col, 1.4, { indoor: 0.8 })) });
}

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

// ---------- signs ----------
export interface Blade {
  s: number; h: number; w?: number; t?: number; gap?: number;
  bg: Hex; fg: Hex; text: string; sub?: string; edge?: Hex; glow?: number; bgGlow?: number;
  tile?: string; mode?: 'v' | 'h'; shape?: 'rect' | 'round' | 'disc'; font?: SignOpts['font'];
}

/** Double-sided projecting sign. */
export function blade(k: Pen, b: Blade) {
  const w = b.w ?? 0.8, t = b.t ?? 2.2, g = b.gap ?? 0.45, th = 0.06, power = b.glow ?? 1.3;
  const face = board(b.bg, b.bgGlow ?? 0.4), edge = S('panel', b.edge ?? '#2a2a2a', { rough: 0.55 });
  const shape = b.shape ?? 'rect';
  let out: Vec2[] = [[0, 0], [w, 0], [w, t], [0, t]];
  if (shape === 'round') { const r = Math.min(0.22, w / 3); out = [...arc(w - r, r, r, -1.5708, 0, 3), ...arc(w - r, t - r, r, 0, 1.5708, 3), ...arc(r, t - r, r, 1.5708, 3.1416, 3), ...arc(r, r, r, 3.1416, 4.7124, 3)]; }
  if (shape === 'disc') out = arc(w / 2, t / 2, w / 2, 0, 6.2832, 20, t / 2).slice(0, 20);
  if (k.lod === 0) {
    k.use(M.iron);
    for (const y of [b.h + t * 0.2, b.h + t * 0.8]) k.box(b.s - 0.035, y, 0, b.s + 0.035, y + 0.07, g + 0.05, ALL);
  }
  // both faces of the blade; B faces drivers approaching from the SE
  const A = k.sub(b.s, g + w, b.s, g, b.h), B = k.sub(b.s, g, b.s, g + w, b.h);
  A.use(edge);
  if (k.lod > 0) A.box(0, 0, -th, w, t, th, ALL); else A.slab(out, -th, th, true);
  const ins = shape === 'rect' ? 0.05 : 0.07;
  const inner = out.map(([x, y]) => [w / 2 + (x - w / 2) * (1 - (2 * ins) / w), t / 2 + (y - t / 2) * (1 - (2 * ins) / t)] as Vec2);
  for (const F of [A, B]) {
    if (b.tile) { F.use(glow(b.tile, power, '#fff4e4', { indoor: 0, tint: b.bg })); F.rect(0.03, 0.03, w - 0.03, t - 0.03, th + 0.01); continue; }
    F.use(face);
    if (shape === 'rect' || k.lod > 0) F.rect(ins, ins, w - ins, t - ins, th + 0.01); else F.shape(inner, th + 0.01);
    const o: SignOpts = { text: b.text, color: mute(b.fg, 0.15), glow: power, font: b.font ?? 'sans', weight: 700 };
    const px = shape === 'disc' ? w * 0.18 : 0.11, py = shape === 'disc' ? t * 0.22 : 0.13;
    let y0 = py;
    if (k.lod > 1) continue;
    if (b.sub) { F.sign(px, py, w - px, py + Math.min(0.4, t * 0.16), th + 0.04, { ...o, text: b.sub }); y0 = py + Math.min(0.4, t * 0.16) + 0.1; }
    const mode = b.mode ?? 'v';
    if (mode === 'v') F.vsign(px, y0, w - px, t - py, th + 0.04, o);
    else { const ls = b.text.split('\n'), p = (t - py - y0) / ls.length; ls.forEach((l, i) => F.sign(px, t - py - (i + 0.92) * p, w - px, t - py - (i + 0.08) * p, th + 0.04, { ...o, text: l })); }
  }
}

/** Applied lettering on the cream beam of a refurbished front. */
export function letters(k: Pen, gf: number, text: string, w: number, col: Hex, o: { font?: SignOpts['font']; h?: number; bg?: Hex; dx?: number; framed?: boolean; halo?: string; g?: number; gc?: Hex } = {}) {
  const c = k.w / 2 + (o.dx ?? 0), h = o.h ?? 0.38, y = gf - 0.39;
  if (o.halo && k.lod === 1) { k.use({ mat: 'paint', sculpt: o.halo, tint: '#e8e2d6', glow: o.g ?? TUNE.beam, glowColor: o.gc ?? '#f4f4ff', wear: 0 }); k.rect(0.32, gf - 0.6, k.w - 0.32, gf - 0.12, 0.02); return; }
  if (o.halo && k.lod === 0) {
    // halo-lit letters painted across the whole beam face
    k.use({ mat: 'paint', sculpt: o.halo, glow: o.g ?? TUNE.beam, glowColor: o.gc ?? '#f4f4ff', wear: 0, weather: 0 }); k.rect(0.32, gf - 0.6, k.w - 0.32, gf - 0.12, 0);
    return;
  }
  if (o.bg) { k.use(S('panel', mute(o.bg, 0.1), { wear: 0.1, rough: 0.6, detail: 0.4, glow: 0.08, glowColor: '#fff0e0' })); k.box(c - w / 2 - 0.2, gf - 0.59, 0, c + w / 2 + 0.2, gf - 0.19, 0.04, 61); }
  if (o.framed) { k.use(S('plaster', '#f8f2e6', { wear: 0.1 })); k.border(c - w / 2 - 0.12, gf - 0.565, c + w / 2 + 0.12, gf - 0.215, 0.03, 0, 0.03); }
  k.sign(c - w / 2, y - h / 2, c + w / 2, y + h / 2, o.bg ? 0.07 : 0.05, { text, color: mute(col, 0.06), glow: o.bg ? 0.6 : 0.7, font: o.font ?? 'sans', weight: 700 });
}

/** Painted sign or board with a thin backing. */
export function plate(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, edge: Hex = '#3a302a', g = 0.4, th = 0.04) {
  if (th) { k.use(paint(edge, { rough: 0.6 })); k.box(s0, h0, d, s1, h1, d + th, 60); }
  k.use(glow(tile, g, '#fff4e8', { indoor: 0.4 })); k.rect(s0, h0, s1, h1, d + th + (th ? 0 : 0.008));
}

/** Menu board on a stand, turned toward oncoming traffic. */
export function standee(k: Pen, s: number, h: number, d: number, tile: string, ang = 0.9, t = 1.3) {
  const F = k.turn(s, d, ang, 0.7, h);
  F.use(M.iron); F.box(0.05, 0, -0.2, 0.65, 0.05, 0.15, 31); F.box(0.32, 0, -0.08, 0.38, 0.45, -0.03, 15);
  F.use(paint('#3a3430')); F.box(-0.03, 0.42, -0.05, 0.73, 0.48 + t, 0, 62);
  plate(F, 0, 0.45, 0.7, 0.45 + t, 0, tile, '#000000', 0.35, 0);
}

/** Marble-topped table on a cast-iron foot, for the walkway. */
export function cafeTable(k: Pen, s: number, h: number, d: number, top: Hex = '#dcd8d0', round = false) {
  k.use(out('marble', top, 0.1, { rough: 0.45 }));
  if (round) k.cyl(s, d, 0.32, h + 0.72, h + 0.75, 12); else k.box(s - 0.3, h + 0.72, d - 0.3, s + 0.3, h + 0.75, d + 0.3, ALL);
  k.use(M.iron); k.cyl(s, d, 0.035, h, h + 0.72, 6); k.cyl(s, d, 0.22, h, h + 0.03, 10);
}

const fruit = (m: HeroMesh) => mod(m, 'durian', (q) => {
  q.use({ ...KEY, atlas: 'husk' }); q.lathe(0, 0, 0, [[0.01, 0], [0.09, 0.05], [0.11, 0.13], [0.07, 0.22], [0.005, 0.255]], 7, false, true);
  q.use(wood('#6a5038')); q.cyl(0, 0, 0.016, 0.25, 0.3, 4, 0.012, false);
});
const HUSK = ['#ffffff', '#e8e0c8', '#d8dcc0'].map((t) => art('husk', { tint: t, rough: 0.85, indoor: 0.35, ao: 1.4, glow: 0.3, glowColor: '#fff0d8' }));
function durian(k: Pen, s: number, h: number, d: number, i: number) {
  const z = 1.25 + hash(i, 3) * 0.25;
  k.rot(s, d, hash(i, 2) * 6).place(fruit(k.m), 0, h, 0, { scale: [z, z * (0.9 + hash(i, 5) * 0.2), z], surf: tint(HUSK[i % 3]) });
}

/** Stack of black plastic fruit crates, the top one heaped with durians. */
export function crates(k: Pen, s: number, h: number, d: number, n: number, v: number) {
  for (let i = 0; i < n; i++) {
    const F = k.rot(s, d, (hash(v, i) - 0.5) * 0.12), y = h + i * 0.24;
    F.use(art('crate', { glow: 0.2, glowColor: '#fff0d8' })); F.box(-0.3, y, -0.2, 0.3, y + 0.24, 0.2, 15);
    if (i === n - 1) {
      F.use(paint('#161616')); F.flat(-0.3, 0.3, -0.2, 0.2, y + 0.2);
      for (let j = 0; j < 3; j++) durian(F, -0.18 + j * 0.18, y + 0.12, (j % 2) * 0.12 - 0.06, v * 7 + j);
    }
  }
}

/** Leaning steel rack of durians over a turf-draped stand. */
export function durianRack(k: Pen, s0: number, s1: number, h: number, d: number) {
  k.use(art('turf', { rough: 0.95, glow: 0.4, glowColor: '#fff0d8' })); k.box(s0, h, d - 0.75, s1, h + 0.75, d, 31);
  const y0 = h + 0.8, z = (r: number) => d - 0.15 - r * 0.13;
  k.use(M.iron);
  for (const x of [s0 + 0.05, s1 - 0.05]) { k.tube([x, h + 0.75, z(0)], [x, y0 + 0.95, z(4)], 0.02, 4); k.tube([x, h + 0.75, d - 0.72], [x, y0 + 0.95, z(4)], 0.02, 4); }
  for (let r = 0; r < 4; r++) {
    const y = y0 + r * 0.27;
    k.use(M.iron); for (const o of [-0.07, 0.07]) k.box(s0 + 0.03, y - 0.02, z(r) + o - 0.012, s1 - 0.03, y, z(r) + o + 0.012, 51);
    const cnt = Math.floor((s1 - s0 - 0.1) / 0.27) - (r % 2);
    for (let i = 0; i < cnt; i++) if (hash(r, i, 9) > 0.05) durian(k, s0 + 0.17 + (r % 2) * 0.1 + i * ((s1 - s0 - 0.34 - (r % 2) * 0.2) / (cnt - 1)), y - 0.04, z(r), r * 11 + i);
  }
  k.use(art('card', { indoor: 0.3, glow: 0.5, glowColor: '#fff0d8' })); k.rect(s0 + 0.15, h + 0.4, s0 + 0.65, h + 0.8, d + 0.05); k.rect(s1 - 0.7, h + 0.45, s1 - 0.25, h + 0.81, d + 0.05);
}

/** Deep canvas awning with a pale band over a tall scalloped valance. */
export function awning(k: Pen, s0: number, s1: number, h: number, proj: number, col: Hex, drop = 0.5) {
  const cloth = S('fabric', mute(col, 0.2), { wear: 0.4, rough: 0.95 }), y = h - drop, v = y - 0.3;
  k.use(cloth);
  // the canvas sags a little between its rafters
  const n = Math.max(1, Math.round((s1 - s0) / 1.3)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, m = (a + b) / 2, zm = proj / 2, ym = h - drop / 2;
    for (const [p, q, sp, sq] of [[a, m, 0, 0.05], [m, b, 0.05, 0]]) for (const up of [1, -1]) {
      const to: Vec3 = [0, up, 0.4 * up];
      k.q([p, y, proj], [q, y, proj], [q, ym - sq, zm], [p, ym - sp, zm], to);
      k.q([p, ym - sp, zm], [q, ym - sq, zm], [q, h, 0], [p, h, 0], to);
    }
  }
  k.rect(s0, v, s1, y, proj); k.back(s0, v, s1, y, proj);
  const cnt = Math.round((s1 - s0) / 0.36), sw = (s1 - s0) / cnt;
  for (let i = 0; i < cnt; i++) {
    const pts = arc(s0 + (i + 0.5) * sw, v, sw / 2, Math.PI, 2 * Math.PI, 4, 0.14).map(([x, yy]) => [x, yy, proj] as Vec3);
    k.poly(pts, [0, 0, 1]); k.poly(pts, [0, 0, -1]);
  }
  for (const [x, dir] of [[s0, -1], [s1, 1]] as const) {
    const o: Vec2[] = [[0, h], [proj, y], [proj, v - 0.08], [0, v - 0.08]];
    k.profile(o, x, dir); k.profile(o, x, dir > 0 ? -1 : 1);
  }
  k.use(paint('#d8d2c6', { wear: 0.4, rough: 0.7 })); k.box(s0 - 0.01, y - 0.1, proj - 0.03, s1 + 0.01, y + 0.04, proj + 0.03, ALL);
  for (const x of [s0, s1]) k.box(x - 0.015, y - 0.1, 0, x + 0.015, y, proj, 12);
  k.use(M.iron);
  for (let i = 0; i <= n; i += 2) { const x = Math.min(s1 - 0.05, s0 + 0.05 + i * w); k.tube([x, v - 0.3, 0], [x, y - 0.03, proj - 0.05], 0.02, 4); }
}

/** Striped canvas canopy over an entrance inside the walkway. */
export function canopy(k: Pen, s0: number, s1: number, h: number, d: number, proj: number, tile: string, drop = 0.35) {
  const y = h - drop, o = d + proj, n = Math.max(1, Math.round((s1 - s0) / 1.6)), w = (s1 - s0) / n;
  k.use(art(tile, { rough: 0.95, glow: 0.3, glowColor: '#fff4ec', wear: 0.1 }));
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w;
    k.uvq([a, y, o], [b, y, o], [b, h, d], [a, h, d]); k.uvq([b, y, o], [a, y, o], [a, h, d], [b, h, d]);
    k.uvq([a, y - 0.2, o], [b, y - 0.2, o], [b, y, o], [a, y, o], [0, 0, 1, 0.2]); k.uvq([b, y - 0.2, o], [a, y - 0.2, o], [a, y, o], [b, y, o], [0, 0, 1, 0.2]);
  }
  for (const x of [s0, s1]) {
    const p: Vec3[] = [[x, y - 0.2, d], [x, y - 0.2, o], [x, y, o], [x, h, d]];
    k.uvq(p[0], p[1], p[2], p[3], [0, 0, 0.5, 0.5]); k.uvq(p[1], p[0], p[3], p[2], [0, 0, 0.5, 0.5]);
  }
  k.use(M.iron); for (const x of [s0 + 0.05, s1 - 0.05]) k.tube([x, y - 0.45, d], [x, y - 0.02, o], 0.018, 4);
}

/** Lit board hung across the walkway, facing along the street. */
export function hanger(k: Pen, s: number, ceil: number, d: number, tile: string, w = 1.2, t = 0.55, g = 0.6, drop = 0.5) {
  const y = ceil - drop - t, F = k.sub(s, d - w / 2, s, d + w / 2), B = k.sub(s, d + w / 2, s, d - w / 2);
  k.use(M.iron); F.box(-0.03, y - 0.03, -0.04, w + 0.03, y + t + 0.03, 0.04, 60);
  for (const x of [0.15, w - 0.15]) F.box(x - 0.012, y + t, -0.012, x + 0.012, ceil, 0.012, 15);
  for (const P of [F, B]) { P.use(glow(tile, g, '#fff4e4', { indoor: 0.3 })); P.rect(0, y, w, y + t, 0.04); }
}

/** Projecting fascia board on the beam. */
export function fasciaBoard(k: Pen, gf: number, tile: string, w: number, edge: Hex, g = 0.5) {
  const c = k.w / 2, y0 = gf - 0.6, y1 = gf - 0.14;
  k.use(paint(edge, { rough: 0.6 })); k.box(c - w / 2 - 0.03, y0 - 0.03, 0, c + w / 2 + 0.03, y1 + 0.03, 0.1, 60);
  k.use(glow(tile, g, '#fff4e4', { indoor: 0, tint: edge })); k.rect(c - w / 2, y0, c + w / 2, y1, 0.105);
}

/** A-frame menu board centred on (s, d), turned toward oncoming traffic. */
export function aframe(k: Pen, s: number, h: number, d: number, tile: string, ang = 0.9, t = 1.3, w = t * 0.58, g = TUNE.poster) {
  const F = k.turn(s, d, ang, w, h), top = t + 0.2, lean = t * 0.22, zz = (y: number) => 0.1 - (lean * y) / top;
  F.use(out('paint', '#26262a', 0.1));
  for (const x of [0.03, w - 0.03]) { F.tube([x, 0, zz(0)], [x, top, zz(top)], 0.022, 4); F.tube([x, 0, zz(top) - lean], [x, top, zz(top)], 0.022, 4); }
  F.q([0, 0.14, zz(0.14) - 0.01], [w, 0.14, zz(0.14) - 0.01], [w, top, zz(top) - 0.01], [0, top, zz(top) - 0.01], [0, 0.2, 1]);
  F.q([0, 0.14, zz(0.14) - 0.02], [w, 0.14, zz(0.14) - 0.02], [w, top, zz(top) - 0.02], [0, top, zz(top) - 0.02], [0, 0, -1]);
  F.use(glow(tile, g, '#fff4e8', { indoor: 0.2 }));
  F.uvq([0.03, 0.17, zz(0.17) + 0.005], [w - 0.03, 0.17, zz(0.17) + 0.005], [w - 0.03, top - 0.03, zz(top - 0.03) + 0.005], [0.03, top - 0.03, zz(top - 0.03) + 0.005]);
}

/** Potted plant: a tapered pot under crossed sprays of leaves. */
export function plant(k: Pen, s: number, h: number, d: number, size = 1, pot: Hex = '#a8644a', v = 0) {
  const md = mod(k.m, 'plant', (q) => {
    q.use(KEY); q.cyl(0, 0, 0.16, 0, 0.4, 8, 0.22, false);
    q.use(S('soil', '#3a2c24')); q.cyl(0, 0, 0.2, 0.36, 0.37, 6);
    q.use(out('timber', '#5a4634')); q.box(-0.025, 0.36, -0.025, 0.025, 1.0, 0.025, 15);
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4, y0 = 0.55 + hash(i, 1) * 0.75, r = 0.18 + hash(i, 2) * 0.22, ca = Math.cos(a), sa = Math.sin(a), wd = 0.06;
      q.use(i % 3 ? KEY2 : KEY3);
      const P = (rr: number, y: number, o: number): Vec3 => [ca * rr - sa * o, y, sa * rr + ca * o];
      const pts = [P(0.02, y0, 0), P(r * 0.55, y0 + 0.16, wd), P(r, y0 + 0.1 + hash(i, 3) * 0.2, 0), P(r * 0.55, y0 + 0.16, -wd)];
      q.poly(pts, [ca, 1, sa]); q.poly(pts, [-ca, -1, -sa]);
    }
  });
  k.rot(s, d, v).place(md, 0, h, 0, { scale: [size, size, size], surf: tint(out('terracotta-floor', pot, 0.12), out('foliage', '#3e5a30', 0.12), out('foliage', '#56703a', 0.12)) });
}

/** Cushioned timber bench running along s of its frame. */
export function bench(k: Pen, s: number, h: number, d: number, len: number, ang: number, cushion: Hex) {
  const F = k.rot(s, d, ang, len, h);
  F.use(out('timber', '#b08a60')); F.box(0, 0, -0.5, len, 0.38, 0, 29);
  F.use(out('fabric', '#d8ccb8')); F.box(0.03, 0.38, -0.48, len - 0.03, 0.48, -0.02, 29);
  F.use(out('fabric', cushion)); F.tube([0.05, 0.72, -0.42], [len - 0.05, 0.72, -0.42], 0.1, 7);
  F.use(out('timber', '#b08a60')); for (const x of [0.15, len - 0.15]) F.box(x - 0.03, 0.4, -0.46, x + 0.03, 0.7, -0.4, 15);
}

/** Flower stand left over from an opening. */
export function flowers(k: Pen, s: number, h: number, d: number) {
  k.use(out('fabric', '#a82420', 0.2)); k.box(s - 0.18, h, d - 0.18, s + 0.18, h + 1.1, d + 0.18, 29);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = i ? 0.2 : 0;
    k.use(out('fabric', (['#d8402c', '#e88a30', '#c83040', '#4e6a38'] as Hex[])[i % 4], 0.25));
    k.lathe(s + Math.cos(a) * r, h + 1.1 + (i ? (i % 3) * 0.08 : 0.2), d + Math.sin(a) * r, [[0.02, 0], [0.13, 0.1], [0.02, 0.22]], 5);
  }
}

/** Display rack of stock standing on the walkway, turned toward oncoming traffic. */
export function rack(k: Pen, s: number, h: number, d: number, tile: string, uv: number[], w = 1.0, t = 1.6, ang = 1.0, shelves = 4) {
  const F = k.turn(s, d, ang, w, h);
  F.use(out('timber', '#8a6a50')); F.box(0, 0, -0.35, w, t, 0, 62); F.box(-0.02, t, -0.37, w + 0.02, t + 0.04, 0.04, 61);
  F.use(glow(tile, 0.6, '#fff0dc', { indoor: 0.2 })); F.crop(0.03, 0.15, w - 0.03, t - 0.03, 0.005, uv);
  F.use(out('timber', '#8a6a50')); F.rect(0, 0, w, 0.15, 0.005);
  for (let i = 1; i < shelves; i++) F.box(0, 0.15 + ((t - 0.18) * i) / shelves, 0, w, 0.18 + ((t - 0.18) * i) / shelves, 0.06, 49);
}

/** Fluorescent batten under the walkway ceiling. */
export function batten(k: Pen, s: number, h: number, d: number, col: Hex = '#fff0dc', along = true) {
  k.use(lamp(col, 1.6, { indoor: 0.8 }));
  if (along) k.box(s - 0.6, h - 0.08, d - 0.04, s + 0.6, h - 0.02, d + 0.04, 47); else k.box(s - 0.04, h - 0.08, d - 0.55, s + 0.04, h - 0.02, d + 0.55, 47);
}

/** Floodlight on a short arm over the cornice. */
export function flood(k: Pen, s: number, h: number) {
  k.use(M.iron); k.box(s - 0.02, h, 0, s + 0.02, h + 0.04, 0.45, 45); k.box(s - 0.14, h - 0.1, 0.4, s + 0.14, h + 0.1, 0.52, ALL);
  k.use(lamp('#ffe0b0', 1.2)); k.back(s - 0.11, h - 0.07, s + 0.11, h + 0.07, 0.395);
}

/** Market parasol on a weighted foot. */
export function parasol(k: Pen, s: number, h: number, d: number, col: Hex = '#ece6da', r = 1.1) {
  k.use(out('paint', '#3a3836')); k.box(s - 0.22, h, d - 0.22, s + 0.22, h + 0.12, d + 0.22, 29); k.cyl(s, d, 0.025, h + 0.12, h + 2.5, 6);
  k.use(S('fabric', col, { wear: 0.1, rough: 0.95, glow: 0.25, glowColor: '#ffe0b8' }));
  const n = 8, P = (i: number): Vec3 => [s + Math.cos((i / n) * 6.2832) * r, h + 2.15, d + Math.sin((i / n) * 6.2832) * r];
  for (let i = 0; i < n; i++) {
    const a = P(i), b = P(i + 1), c: Vec3 = [s, h + 2.55, d];
    k.poly([a, b, c], [0, 1, 0]); k.poly([a, b, c], [0, -1, 0]);
    const a2: Vec3 = [a[0], a[1] - 0.12, a[2]], b2: Vec3 = [b[0], b[1] - 0.12, b[2]], o: Vec3 = [(a[0] + b[0]) / 2 - s, 0, (a[2] + b[2]) / 2 - d];
    k.q(a2, b2, b, a, o); k.q(a2, b2, b, a, [-o[0], 0, -o[2]]);
  }
}

/** Small uplight at the foot of a pilaster. */
export function uplight(k: Pen, s: number, h: number, col: Hex = '#ffd8a8') {
  k.use(M.iron); k.box(s - 0.07, h, 0.05, s + 0.07, h + 0.12, 0.2, 45);
  k.use(lamp(col, 1.4)); k.box(s - 0.05, h + 0.08, 0.07, s + 0.05, h + 0.14, 0.21, 17);
}
