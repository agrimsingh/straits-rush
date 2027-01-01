/** Facades built from real geometry: recessed openings, reveals, fins, ledges and balconies. */
import atlas from '../../../src/phone/city/atlas.json';
import { Rng, clamp } from '../../../src/world/buildings/core/geom';
import { cells, mix, mul, type Frame, type RGB, type Sink, type V3 } from './mesh';

type Kind = 'hole' | 'band' | 'slot' | 'loggia' | 'glass';
/** Opening inside one cell, as fractions from the left and from the bottom. */
interface Open { kind: Kind; x0: number; x1: number; y0: number; y1: number; depth: number; per?: number; rail?: 'glass' | 'solid' | 'bars'; arch?: boolean }

const win = (w: number, h: number, sill: number, depth: number, kind: Kind = 'hole'): Open => ({ kind, x0: (1 - w) / 2, x1: (1 + w) / 2, y0: sill, y1: sill + h, depth });
const shop = (per: number, arch = false): Open => ({ kind: 'hole', x0: 40 / 480, x1: 440 / 480, y0: 1 - 390 / 480, y1: 1 - 120 / 480, depth: 0.5, per, arch });

export const OPENINGS: Record<string, Open> = {
  curtain: { kind: 'glass', x0: 0, x1: 1, y0: 0.22, y1: 1, depth: 0.5 },
  curtain2: { kind: 'glass', x0: 0, x1: 1, y0: 0.3, y1: 1, depth: 0.6 },
  bands: { kind: 'band', x0: 0, x1: 1, y0: 0.4, y1: 1, depth: 0.9 },
  mullion: { kind: 'glass', x0: 0, x1: 1, y0: 0.15, y1: 1, depth: 0.8 },
  grid: win(0.72, 0.62, 0.2, 0.6),
  ribbon: win(1, 0.55, 0.25, 0.8, 'band'),
  vertical: win(0.6, 0.9, 0.05, 0.8, 'slot'),
  punched: win(0.5, 0.55, 0.25, 0.4),
  punched2: win(0.62, 0.6, 0.22, 0.55),
  eggcrate: win(0.8, 0.78, 0.1, 1.1),
  home: win(0.6, 0.5, 0.36, 0.4),
  balcony: { kind: 'loggia', x0: 0.1, x1: 0.9, y0: 0.04, y1: 0.925, depth: 1.7, rail: 'glass' },
  balcony2: { kind: 'loggia', x0: 0.15, x1: 0.85, y0: 0.04, y1: 0.925, depth: 1.5, rail: 'solid' },
  corridor: { kind: 'loggia', x0: 0, x1: 1, y0: 0.04, y1: 0.925, depth: 1.6, rail: 'bars' },
  hdb: { kind: 'hole', x0: 0.11, x1: 0.89, y0: 0.3, y1: 0.825, depth: 0.45 },
  shophouse: shop(3), shophouse2: shop(2, true), shophouse3: shop(3, true), shophouse4: shop(2),
  arched: { kind: 'hole', x0: 44 / 160, x1: 116 / 160, y0: 40 / 240, y1: 1 - 80 / 240, depth: 0.45, arch: true },
  colonial: { kind: 'hole', x0: 44 / 160, x1: 116 / 160, y0: 40 / 240, y1: 1 - 80 / 240, depth: 0.45 },
  mall: { kind: 'band', x0: 0, x1: 1, y0: 1 - 300 / 480, y1: 1 - 150 / 480, depth: 0.9 },
  carpark: { kind: 'band', x0: 0, x1: 1, y0: 60 / 160, y1: 140 / 160, depth: 2.2 },
};

export const openingOf = (tile: number): Open | undefined => OPENINGS[atlas.tiles[tile].name];

/** Sun direction in a wall frame: along, up, outward. */
export function sunIn(f: Frame, sun: V3 | null | undefined): V3 | null {
  if (!sun) return null;
  const n = sun[0] * f.nx + sun[2] * f.nz;
  return n > 0.05 ? [sun[0] * f.tx + sun[2] * f.tz, sun[1], n] : null;
}

/** Per-corner shadow for a quad whose first `t` share from the top is shaded. */
export function topShadow(t: number): number[] {
  if (t <= 0.02) return [0, 0, 0, 0];
  if (t >= 0.98) return [1, 1, 1, 1];
  const hi = 0.5 + t * 0.5, lo = 0.5 - (1 - t) * 0.5;
  return [lo, lo, hi, hi];
}
/** Same for a quad shaded from the left (t > 0) or the right (t < 0). */
export function sideShadow(t: number): number[] {
  const a = Math.abs(t);
  if (a <= 0.02) return [0, 0, 0, 0];
  if (a >= 0.98) return [1, 1, 1, 1];
  const hi = 0.5 + a * 0.5, lo = 0.5 - (1 - a) * 0.5;
  return t > 0 ? [hi, lo, lo, hi] : [lo, hi, hi, lo];
}

/** Shadow cast by a ledge `out` metres deep onto a wall patch whose top lies `gap` below it. */
export function ledgeShadow(S: V3 | null, out: number, h: number, gap = 0): number[] | undefined {
  if (!S) return undefined;
  return topShadow(((out * S[1]) / S[2] - gap) / h);
}

export interface WallSpec {
  f: Frame; y0: number; y1: number; bays: number; floors: number;
  tile: number; col: RGB; trim: RGB; plain: string; glass: boolean;
  u0: number; v0: number;
  /** Plane of the outer face and the most depth available. */
  front: number; maxDepth: number;
  sun: V3 | null;
  /** 0 full, 1 reduced. */
  tier: number;
  ao: number;
  seed: number;
  /** Extra overhang of a ledge above each opening. */
  hood?: number;
  /** Room in front of the outer face. */
  proud?: number;
  /** Scales recess depth and overhangs. */
  boost?: number;
}

/** Triangles a modelled wall will roughly cost. */
export function costOf(tile: number, bays: number, floors: number, tier: number) {
  const o = openingOf(tile); if (!o) return 0;
  switch (o.kind) {
    case 'glass': return bays * 8 + floors * 8;
    case 'band': return floors * 12 + (bays / 2) * 6 + 4;
    case 'slot': return bays * (10 + floors * 4);
    case 'loggia': return bays * floors * (tier ? 14 : 22);
    default: return bays * floors * (o.per ?? 1) * (tier ? 12 : 18);
  }
}

export function deepWall(g: Sink, w: WallSpec) {
  const o = openingOf(w.tile)!, f = w.f, L = f.len, H = w.y1 - w.y0;
  const bw = L / w.bays, fh = H / w.floors, [cx, cy] = cells(w.tile);
  const S = sunIn(f, w.sun), r = new Rng(w.seed);
  const D = Math.min(o.depth * (o.per ? 1 : 1.3) * (w.boost ?? 1), w.maxDepth), F = w.front, B = F - D;
  const U = (s: number) => w.u0 + s / bw / cx, V = (y: number) => w.v0 + (y - w.y0) / fh / cy;
  const wallCol = w.glass ? w.trim : w.col, wallTile = w.glass ? 'cladding' : w.plain;
  const face = (s0: number, s1: number, y0: number, y1: number, d: number, a0 = 1, a1 = 1, sh?: number[]) => {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    g.fq(f, [[s0, y0, d], [s1, y0, d], [s1, y1, d], [s0, y1, d]], [0, 0, 1], [U(s0), V(y0), U(s1), V(y0), U(s1), V(y1), U(s0), V(y1)], [a0, a0, a1, a1], sh);
  };
  const tex = () => g.set(w.tile, w.col);
  const solid = (c: RGB = wallCol) => g.set(wallTile, c, 4);
  const inner = 1 - clamp(D * 0.45, 0.22, 0.55);
  /** Shadow inside an opening. */
  const shadow = (wd: number, ht: number, d: number, sides = true) => {
    if (!S) return undefined;
    const ty = (d * S[1]) / S[2] / ht, tx = sides ? (d * -S[0]) / S[2] / wd : 0;
    return Math.abs(tx) > ty * 1.3 ? sideShadow(tx) : topShadow(ty);
  };
  /** Reveals of an opening between depths `fr` and `bk`. */
  const reveal = (s0: number, s1: number, y0: number, y1: number, fr: number, bk: number, sides = true, sill = true, head = true) => {
    const k = inner;
    if (head) g.fq(f, [[s0, y1, fr], [s1, y1, fr], [s1, y1, bk], [s0, y1, bk]], [0, -1, 0], undefined, [0.75, 0.75, k * 0.8, k * 0.8]);
    if (sill) {
      // share of the sill, from the back, that the head shades
      const t = S ? clamp(1 - ((y1 - y0) * S[2]) / S[1] / (fr - bk), 0, 1) : 0, hi = 0.5 + t * 0.5, lo = hi - 0.5;
      g.fq(f, [[s0, y0, fr], [s1, y0, fr], [s1, y0, bk], [s0, y0, bk]], [0, 1, 0], undefined, [1, 1, k, k], t > 0.02 ? [lo, lo, hi, hi] : undefined);
    }
    if (sides) {
      const litL = S && S[0] > 0, litR = S && S[0] < 0;
      const t = S ? clamp(((fr - bk) * Math.abs(S[0])) / S[2] / (s1 - s0), 0, 4) : 0;
      const hi = 0.5 + (1 - 1 / Math.max(1, t)) * 0.5, lo = hi - 0.5, sh = t > 1 ? [lo, hi, hi, lo] : undefined;
      g.fq(f, [[s0, y0, fr], [s0, y0, bk], [s0, y1, bk], [s0, y1, fr]], [1, 0, 0], undefined, [0.9, k, k * 0.85, 0.8], litL ? sh : undefined);
      g.fq(f, [[s1, y0, fr], [s1, y0, bk], [s1, y1, bk], [s1, y1, fr]], [-1, 0, 0], undefined, [0.9, k, k * 0.85, 0.8], litR ? sh : undefined);
    }
  };
  const hood = w.hood ?? 0;

  switch (o.kind) {
    case 'glass': {
      // curtain wall behind projecting fins and slab edges
      const name = atlas.tiles[w.tile].name;
      const mode = name === 'mullion' ? 0 : name === 'curtain2' ? 1 : r.int(0, 2);
      const d = Math.min(w.maxDepth, (mode === 0 ? 1.1 : 1.0) * (w.boost ?? 1)), bk = F - d;
      const step = Math.max(1, Math.round((mode === 0 ? 1.8 : mode === 1 ? 6 : 4.5) / bw));
      const fw = mode === 0 ? 0.14 : 0.3;
      const col = mode === 0 ? mix(w.trim, [200, 204, 208], 0.5) : w.trim;
      for (let k = 0; k < w.floors; k++) {
        const y = w.y0 + k * fh;
        tex();
        const every = mode === 1 ? 1 : mode === 2 ? 2 : 5;
        const under = (k + 1) % every === 0 || k === w.floors - 1;
        if (mode === 0 && S && Math.abs(S[0]) > 0.2) {
          for (let i = 0; i < w.bays; i += step) { const s1 = Math.min(L, (i + step) * bw); face(i * bw, s1, y, y + fh, bk, 0.85, 0.8, shadow(s1 - i * bw, fh, d * 0.6)); }
        } else face(0, L, y, y + fh, bk, 0.85, under ? 0.7 : 0.85, under ? ledgeShadow(S, d, fh) : undefined);
        if (under && k < w.floors - 1) {
          g.set('cladding', col, 4);
          const t = mode === 1 ? fh * 0.28 : 0.3, yt = y + fh + t * 0.5;
          g.box(f, 0, L, yt - t, yt, bk, F, 1 | 16 | 32);
        }
      }
      g.set('cladding', col, 4);
      for (let i = 0; i <= w.bays; i += step) {
        const x = clamp(i * bw, fw, L - fw);
        g.box(f, x - fw, x + fw, w.y0, w.y1, bk, F + (mode === 0 ? 0.1 : -0.05), 1 | 4 | 8 | 16, 0.85);
      }
      g.box(f, L - fw * 2, L, w.y0, w.y1, bk, F, 1 | 4 | 8);
      g.box(f, 0, L, w.y1 - 0.6, w.y1, bk, F, 1 | 16 | 32);
      g.box(f, 0, L, w.y0, w.y0 + 0.3, bk, F, 1 | 16);
      return;
    }
    case 'band': {
      const e = Math.min(0.8, L * 0.08), carpark = atlas.tiles[w.tile].name === 'carpark';
      const out = Math.min(hood, 0.6 * (w.boost ?? 1));
      for (let k = 0; k < w.floors; k++) {
        const y = w.y0 + k * fh, a = y + o.y0 * fh, b = y + o.y1 * fh;
        tex();
        face(0, L, y, a, F, k ? 0.95 : w.ao, 1);
        face(0, L, b, y + fh, F, 0.9, 0.95);
        face(0, e, a, b, F); face(L - e, L, a, b, F);
        face(e, L - e, a, b, B, inner + 0.1, inner - 0.1, shadow(L, b - a, D + out, false));
        solid(mul(wallCol, 0.95));
        reveal(e, L - e, a, b, F, B);
        if (out > 0.05) { solid(w.trim); g.box(f, e, L - e, b, b + 0.18, F, F + out, 1 | 16 | 32 | 4 | 8); }
        if (carpark && !w.tier) { solid(); for (let i = 1; i < w.bays; i++) g.box(f, i * bw - 0.3, i * bw + 0.3, a, b, B, F - 0.2, 1 | 4 | 8, 0.7); }
      }
      if (!carpark) {
        // mullion fins tying the bands together
        const step = Math.max(1, Math.round(7 / bw));
        solid(w.trim);
        for (let i = step; i < w.bays - 0.5; i += step) g.box(f, i * bw - 0.22, i * bw + 0.22, w.y0, w.y1, B, F + Math.min(0.35, out + 0.05), 1 | 4 | 8, 0.85);
      }
      return;
    }
    case 'slot': {
      let prev = 0;
      for (let i = 0; i < w.bays; i++) {
        const s0 = (i + o.x0) * bw, s1 = (i + o.x1) * bw;
        tex(); face(prev, s0, w.y0, w.y1, F, w.ao, 1); prev = s1;
        face(s0, s1, w.y0, w.y1, B, inner, inner, S ? sideShadow(((D * -S[0]) / S[2]) / (s1 - s0)) : undefined);
        solid(); reveal(s0, s1, w.y0, w.y1, F, B);
        if (!w.tier) { solid(w.trim); for (let k = 1; k < w.floors; k++) g.box(f, s0, s1, w.y0 + k * fh - 0.2, w.y0 + k * fh + 0.2, B, B + D * 0.5, 1 | 32); }
      }
      tex(); face(prev, L, w.y0, w.y1, F, w.ao, 1);
      return;
    }
  }

  // openings in a grid
  const per = o.per ?? 1, run = o.kind === 'loggia' && o.x0 === 0;
  const spans: [number, number][] = [];
  if (run) spans.push([0.4, L - 0.4]);
  else for (let i = 0; i < w.bays; i++) {
    const sw = (o.x1 - o.x0) / per;
    for (let j = 0; j < per; j++) {
      const m = per > 1 ? sw * 0.14 : 0;
      spans.push([(i + o.x0 + j * sw + m) * bw, (i + o.x0 + (j + 1) * sw - m) * bw]);
    }
  }
  const trimC = mix(w.trim, [235, 232, 225], 0.2);
  const sills = !w.tier && o.kind === 'hole' && !o.per;
  const acs = !w.tier && (atlas.tiles[w.tile].name === 'home' || atlas.tiles[w.tile].name === 'punched');
  let yPrev = w.y0;
  for (let k = 0; k < w.floors; k++) {
    const y = w.y0 + k * fh, a = y + o.y0 * fh, b = y + o.y1 * fh;
    tex();
    face(0, L, yPrev, a, F, k ? 0.95 : w.ao, 1);
    yPrev = b;
    let prev = 0;
    for (const [s0, s1] of spans) {
      tex();
      face(prev, s0, a, b, F, 0.97, 0.97); prev = s1;
      const wd = s1 - s0, ht = b - a;
      if (o.kind === 'loggia') {
        // the back wall shows the glazed part of the tile
        const vb = w.v0 + (k + 0.36) / cy, vt = w.v0 + (k + 0.84) / cy, inset = run ? 0 : 0.06 * bw;
        g.fq(f, [[s0, a, B], [s1, a, B], [s1, b, B], [s0, b, B]], [0, 0, 1], [U(s0 + inset), vb, U(s1 - inset), vb, U(s1 - inset), vt, U(s0 + inset), vt], [0.75, 0.75, 0.5, 0.5], shadow(wd, ht, D, !run));
        solid(); reveal(s0, s1, a, b, F, B);
        const rh = 1.05, rd = F - 0.08;
        if (o.rail === 'glass') {
          g.set('flat', [118, 140, 150]); g.box(f, s0, s1, a, a + rh, rd - 0.05, rd, 1, 0.8);
          if (!w.tier) { g.set('flat', [190, 192, 194]); g.box(f, s0, s1, a + rh, a + rh + 0.07, rd - 0.08, rd + 0.02, 1 | 16); }
        } else if (o.rail === 'solid') { solid(w.trim); g.box(f, s0, s1, a, a + rh, rd - 0.15, rd + 0.06, 1 | 16, 0.9); }
        else {
          solid(w.trim); g.box(f, s0, s1, a, a + 0.9, rd - 0.15, rd, 1 | 16, 0.9);
          for (let i = 1; i < w.bays; i++) g.box(f, i * bw - 0.15, i * bw + 0.15, a, b, rd - 0.3, rd, 1 | 4 | 8, 0.8);
        }
        if (!w.tier && !run && r.chance(0.3)) { g.set('hedge', [255, 255, 255], 2); const x = s0 + r.range(0.1, Math.max(0.2, wd - 1.2)); g.box(f, x, x + 1, a + 0.6, a + 1.5, rd - 0.6, rd - 0.2, 1 | 4 | 8 | 16, 0.7); }
        continue;
      }
      face(s0, s1, a, b, B, Math.min(1, inner + 0.12), inner - 0.05, shadow(wd, ht, D + hood));
      solid(o.per ? trimC : wallCol);
      reveal(s0, s1, a, b, F, B, true, true, true);
      if (sills) {
        solid(w.trim);
        g.box(f, s0 - 0.1, s1 + 0.1, a - 0.14, a + 0.02, F, F + 0.22, 1 | 32);
        if (hood > 0.05) g.box(f, s0 - 0.15, s1 + 0.15, b + 0.05, b + 0.22, F, F + hood, 1 | 32 | 4 | 8);
      }
      if (acs && r.chance(0.3)) {
        const x = s0 + 0.1;
        g.set('flat', [205, 203, 196]); g.box(f, x, x + 0.85, a - 0.85, a - 0.3, F, F + 0.35, 1 | 4 | 8 | 32);
        g.set('flat', [70, 72, 74]); g.rect(f, x + 0.1, x + 0.55, a - 0.78, a - 0.37, F + 0.37);
      }
    }
    tex(); face(prev, L, a, b, F, 0.97, 0.97);
  }
  tex(); face(0, L, yPrev, w.y1, F, 1, 0.9);
  if (o.per || o.arch) return;
  // structural rhythm over the grid: piers every few bays or a string course every few floors
  const proud = Math.min(0.6 * (w.boost ?? 1), w.proud ?? 0);
  if (proud < 0.2) return;
  solid(mix(w.trim, wallCol, 0.4));
  const pier = Math.max(0.3, Math.min(0.7, o.x0 * bw)), rhythm = new Rng(w.seed ^ 0x51ed);
  if (o.kind === 'loggia' || rhythm.chance(0.55)) {
    const step = o.kind === 'loggia' ? 2 : rhythm.int(2, 4);
    if (!run) for (let i = 0; i <= w.bays; i += step) { const x = clamp(i * bw, pier, L - pier); g.box(f, x - pier * 0.8, x + pier * 0.8, w.y0, w.y1, F, F + proud, 1 | 4 | 8 | 16, 0.85); }
  } else for (let k = w.v0 > 0 && w.tier && !w.boost ? 0 : 1; k < w.floors; k += 3) g.box(f, 0, L, w.y0 + k * fh - 0.15, w.y0 + k * fh + 0.2, F, F + proud, 1 | 16 | 32 | 4 | 8);
}

/** Closes the sides, top and underside of a slab of facade standing proud of the wall. */
export function cheeks(g: Sink, f: Frame, y0: number, y1: number, d0: number, d1: number) {
  if (d1 - d0 < 0.03) return;
  g.box(f, 0, f.len, y0, y1, d0, d1, 4 | 8 | 16 | 32, 0.85);
}
