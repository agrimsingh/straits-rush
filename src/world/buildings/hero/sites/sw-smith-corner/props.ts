// Repeated parts: shutter leaves, furniture, lanterns, signs and street clutter.
import type { HeroMesh } from '../../api';
import { ALL, arc, art, BACK, board, BOT, FRONT, glowSign, hash, inside, joinery, lamp, M, mod, mute, OUT, paint, S, shadeHex, TOP, wood } from './kit';
import type { Hex, HeroSurface, Pen, SignOpts, Vec2, Vec3 } from './kit';

export const KEY: HeroSurface = paint('#ff00ff');
export const KEY2: HeroSurface = paint('#00ff00');
export const KEY3: HeroSurface = paint('#0000ff');
/** Recolour the marker surfaces of a module. */
export const tint = (a: HeroSurface, b?: HeroSurface, c?: HeroSurface) => (s: HeroSurface) =>
  s.tint === '#ff00ff' ? a : s.tint === '#00ff00' ? b : s.tint === '#0000ff' ? c : undefined;

export type Leaf = 'louvre' | 'panel' | 'glazed' | 'half' | 'solid' | 'door';

/** One shutter leaf, 0.5 x 2.2 m, hinged at s = 0. */
function leafMod(m: HeroMesh, kind: Leaf, both: boolean) {
  return mod(m, `leaf-${kind}-${both ? 2 : 1}`, (k) => {
    const W = 0.5, H = 2.2, t = 0.07, z = 0.025, sd = both ? ALL : OUT;
    k.use(KEY);
    k.box(0, 0, -z, t, H, z, sd); k.box(W - t, 0, -z, W, H, z, sd);
    const rail = (h: number, r = 0.08) => k.use(KEY).box(t, h, -z, W - t, h + r, z, FRONT | TOP | BOT | (both ? BACK : 0));
    const slats = (h0: number, h1: number) => {
      k.use({ ...KEY2, atlas: 'louvre' }); k.rect(t, h0, W - t, h1, 0);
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
export function shutters(k: Pen, s0: number, h0: number, s1: number, h1: number, d: number, kind: Leaf, col: Hex, open: number, open2 = open, infill?: Hex) {
  const f = infill ?? col;
  const w = (s1 - s0) / 2, o = { scale: [w / 0.5, (h1 - h0) / 2.2, 1] as [number, number, number], surf: tint(joinery(col), art('louvre', { tint: mute(f, 0.06) }), joinery(f, { wear: 0.2 })) };
  const place = (hinge: number, dir: 1 | -1, a: number) => {
    const md = leafMod(k.m, kind, a > 0.05);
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
    q.use(kind === 'round' ? { ...KEY, atlas: tile } : KEY);
    if (kind === 'round') {
      // ovoid silk body; ribs are painted in the atlas
      q.lathe(0, -0.44, 0, [[0.07, 0], [0.15, 0.07], [0.195, 0.16], [0.2, 0.24], [0.18, 0.32], [0.13, 0.4], [0.07, 0.44]], 14, false, true);
      q.use(KEY3); q.cyl(0, 0, 0.08, -0.02, 0.02, 8); q.cyl(0, 0, 0.08, -0.47, -0.43, 8, 0.08, false);
      q.use(KEY2); q.cyl(0, 0, 0.03, -0.7, -0.47, 5, 0.012, false);
    } else if (kind === 'drum') {
      q.lathe(0, -0.5, 0, [[0.13, 0], [0.16, 0.06], [0.17, 0.25], [0.16, 0.44], [0.13, 0.5]], 12);
      q.use(M.iron); q.cyl(0, 0, 0.14, -0.01, 0.03, 12); q.lathe(0, -0.53, 0, [[0, 0], [0.14, 0], [0.14, 0.04]], 12);
      q.use(KEY2); q.cyl(0, 0, 0.025, -0.8, -0.53, 4, 0.012, false);
    } else q.lathe(0, -0.36, 0, [[0, 0], [0.1, 0.03], [0.16, 0.1], [0.18, 0.18], [0.16, 0.26], [0.1, 0.33], [0, 0.36]], 12);
  });
  const sc = r / 0.2, gold = paint('#d8b048', { indoor: 0.5, glow: 0.3, glowColor: '#ffd890' });
  const body = kind === 'round' ? art(tile, { indoor: 0.6, glow: 0.6, glowColor: '#ffb070' }) : S('fabric', mute(col, 0.08), { glow: 0.5, glowColor: mute(col, 0.15), wear: 0, indoor: 0.45, detail: 0.3 });
  k.place(md, s, h - drop, d, { scale: kind === 'round' && r > 0.25 ? [sc * 1.2, sc * 0.85, sc * 1.2] : [sc, sc, sc], surf: tint(body, gold, gold) });
  if (drop > 0.02) { k.use(M.iron); k.box(s - 0.01, h - drop, d - 0.01, s + 0.01, h, d + 0.01, 15); }
}

// ---------- furniture (indoor) ----------
/** Interior surface: a share of ambient fill plus warm light from the room's fittings. */
export const IN = (mat: HeroSurface['mat'], c: Hex, g = 0.45, o: Partial<HeroSurface> = {}) => inside(mat, c, { indoor: 0.55, fill: 0.1, glow: g * 0.6, glowColor: '#ffe2c0', ...o });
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
  const mk = (mat: HeroSurface['mat'], c: Hex) => (outdoor ? S(mat, c, { wear: 0.1, detail: mat === 'timber' ? 0.7 : 0.4 }) : IN(mat, c));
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
  mode?: 'v' | 'h';
  /** Atlas tile with masked glow, replacing the typeset face. */
  tile?: string; shape?: 'rect' | 'round' | 'disc'; font?: SignOpts['font'];
}

/** Double-sided projecting sign. */
export function blade(k: Pen, b: Blade) {
  const w = b.w ?? 0.8, t = b.t ?? 2.2, g = b.gap ?? 0.45, th = 0.06, glow = b.glow ?? 1.3;
  const face = board(b.bg, b.bgGlow ?? 0.4), edge = S('panel', b.edge ?? '#2a2a2a', { rough: 0.55 });
  const shape = b.shape ?? 'rect';
  let out: Vec2[] = [[0, 0], [w, 0], [w, t], [0, t]];
  if (shape === 'round') { const r = Math.min(0.22, w / 3); out = [...arc(w - r, r, r, -1.5708, 0, 3), ...arc(w - r, t - r, r, 0, 1.5708, 3), ...arc(r, t - r, r, 1.5708, 3.1416, 3), ...arc(r, r, r, 3.1416, 4.7124, 3)]; }
  if (shape === 'disc') out = arc(w / 2, t / 2, w / 2, 0, 6.2832, 20, t / 2).slice(0, 20);
  if (k.lod === 0) {
    k.use(M.iron);
    for (const y of [b.h + t * 0.2, b.h + t * 0.8]) k.box(b.s - 0.035, y, 0, b.s + 0.035, y + 0.07, g + 0.05, ALL);
  }
  // both faces of the blade; B faces drivers approaching from the NE
  const A = k.sub(b.s, g + w, b.s, g, b.h), B = k.sub(b.s, g, b.s, g + w, b.h);
  A.use(edge);
  if (k.lod > 0) A.box(0, 0, -th, w, t, th, ALL); else A.slab(out, -th, th, true);
  const ins = shape === 'rect' ? 0.05 : 0.07;
  const inner = out.map(([x, y]) => [w / 2 + (x - w / 2) * (1 - (2 * ins) / w), t / 2 + (y - t / 2) * (1 - (2 * ins) / t)] as Vec2);
  for (const F of [A, B]) {
    if (b.tile) {
      F.use(k.lod > 1 ? face : b.bgGlow === undefined ? glowSign(b.tile, glow) : art(b.tile, { glow: b.bgGlow, glowColor: '#fff0dc', wear: 0 }));
      if (shape === 'rect' || k.lod > 0) F.rect(ins, ins, w - ins, t - ins, th + 0.01); else F.pic(inner, th + 0.01);
      continue;
    }
    F.use(face);
    if (shape === 'rect' || k.lod > 0) F.rect(ins, ins, w - ins, t - ins, th + 0.01); else F.shape(inner, th + 0.01);
    const o: SignOpts = { text: b.text, color: mute(b.fg, 0.15), glow, font: b.font ?? 'sans', weight: 700 };
    const px = shape === 'disc' ? w * 0.18 : 0.11, py = shape === 'disc' ? t * 0.22 : 0.13;
    let y0 = py;
    if (k.lod > 1) continue;
    if (b.sub) { F.sign(px, py, w - px, py + Math.min(0.4, t * 0.16), th + 0.04, { ...o, text: b.sub }); y0 = py + Math.min(0.4, t * 0.16) + 0.1; }
    const mode = b.mode ?? 'v';
    if (mode === 'v') F.vsign(px, y0, w - px, t - py, th + 0.04, o);
    else { const ls = b.text.split('\n'), p = (t - py - y0) / ls.length; ls.forEach((l, i) => F.sign(px, t - py - (i + 0.92) * p, w - px, t - py - (i + 0.08) * p, th + 0.04, { ...o, text: l })); }
  }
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
export function counter(k: Pen, s0: number, s1: number, h: number, d: number, body: Hex, top: Hex, tile = 'slats', g = 0.5) {
  cabinet(k, s0, h, s1, h + 0.95, d - 0.6, d, tile, IN('paint', body), g);
  k.use(IN('paint', top, 0.5, { rough: 0.4 })); k.box(s0 - 0.03, h + 0.95, d - 0.63, s1 + 0.03, h + 1.0, d + 0.03, ALL);
}
