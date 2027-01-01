// Shared state, materials and modelling helpers for the branch dressing.
import { SPECIES, headingAlong, type PlantSpec, type SpeciesId } from '../../../vegetation/core/api';
import { sign } from '../../barriers';
import { E, Frame, Geo, UP, add, cross, dot, len, lerp, lerp3, lin, mat, mul, norm, sub, type Mat, type V3 } from '../../geo';
import { glow } from '../../props';
import type { Cell } from '../../textures';
import { contact, trail } from '../../water/parts';
import { Line } from '../leap/edges';
import { K, Yard, type B } from '../leap/kit';
import { LAND } from '../stunts/kit';
import type { Signs } from './art';
import type { Verge } from './crowd';
import type { Variant } from './flag';
import { X } from './shader';

export { Line, type B };

const mk = (c: number, pat: number, rough: number, metal = 0, glow = 0) => mat(c, { pat, rough, metal, glow, mode: E.none });
export const M = {
  ...K,
  hull: (c: number, rust = 0.8) => mk(c, X.hull, 0.6, 0.15, rust),
  stone: (c: number, course = 0.3) => mk(c, X.stone, 0.85, 0, course),
  sand: (c = 0xa69278) => mk(c, X.sand, 0.95),
  slabs: (c: number, depth = 0.6) => mk(c, X.slabs, 0.8, 0, depth),
  rope: (c = 0x9a8664) => mk(c, X.rope, 0.95),
  soil: (c = 0x4a3a2c) => mk(c, X.soil, 1),
  render: (c: number) => mk(c, X.render, 0.85),
  /** Painted steel kept diffuse, so baked light shows on it. */
  paint: (c: number, rough = 0.55) => ({ ...K.coat(c, rough), metal: 0.05 }),
};

export const WARM = 0xffc890, OCHRE = 0xc09a3a;

export interface Lamp { p: V3; r: number; k: number }
type Prof = [number, number][];

/** One build: geometry, planting, the lamps baked into it and its glows. */
export class Works extends Yard {
  lamps: Lamp[] = [];
  plants: PlantSpec[] = [];
  /** Beds whose onlookers move behind them. When set, no bed is cleared of onlookers. */
  verges: Verge[] = [];
  fx = new Geo();
  decal = new Geo();
  fill = 0;
  /** Water level for what is drawn next. */
  water = LAND;
  constructor(readonly v: Variant, readonly signs: Signs, hi: boolean, readonly night: boolean) { super('clad', signs, hi); }
  get open() { return this.v === 'open'; }
  lamp(p: V3, r: number, k: number) { if (this.night) this.lamps.push({ p, r, k }); }
  halo(p: V3, c: number, size: number, k: number) { if (this.night) glow(this.fx, p, lin(c), size, k); }
  foam(f: Frame, hx: number, hz: number, reach = 0.8, k = 0.8) { contact(this.decal, f, hx, hz, reach, k); }
  wake(pts: V3[], hw: number, reach = 0.8, k = 0.7) { trail(this.decal, pts, hw, reach, k); }
  plant(species: SpeciesId, p: V3, height: number, crown?: number, variant?: number) {
    this.plants.push({ species, position: p, height, crown, variant });
  }
  /** A joined run of hedge or bed between two distances along a line, facing the track. */
  hedge(species: SpeciesId, l: Line, d0: number, d1: number, e: number, y: number, h: number, depth: number, variant = 0) {
    const info = SPECIES[species], len = d1 - d0;
    if (len < 0.8) return;
    const k = Math.max(0.5, Math.min(1.6, h / info.height)), n = Math.max(1, Math.round(len / (info.length * k * 0.95)));
    for (let i = 0; i < n; i++) {
      const p = l.at(d0 + (len * i) / n, e, y), q = l.at(d0 + (len * (i + 1)) / n, e, y), dx = q[0] - p[0], dz = q[2] - p[2], o = l.o(d0 + (len * (i + 0.5)) / n);
      // A segment's front lies to the left of its run.
      const left = dz * o[0] - dx * o[2] > 0;
      this.plants.push({ species, position: lerp3(p, q, 0.5), scale: Math.hypot(dx, dz) / info.length, crown: depth, heading: headingAlong(dx, dz) + (left ? Math.PI : 0), variant });
    }
  }
  override draw(key: number, seed: number, fn: (b: B) => void) {
    super.draw(key, seed, (b) => { b.water = this.water; b.use(); fn(b); });
  }
  /** Keep a strip along a line clear of undergrowth and onlookers. */
  strip(l: Line, e0: number, e1: number, trees = false) {
    const n = Math.max(1, Math.ceil(l.length / 12));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * l.length, c = ((i + 1) / n) * l.length, m = (a + c) / 2;
      const ring = [l.at(a, e0), l.at(m, e0), l.at(c, e0), l.at(c, e1), l.at(m, e1), l.at(a, e1)].map((p): [number, number] => [p[0], p[2]]);
      this.clear.push({ ring, y: l.at(m)[1], trees });
    }
  }
}

/** Extrude a profile [out, up] between two distances along a line. uv = (along, height). */
export function unit(b: B, l: Line, d0: number, d1: number, prof: Prof, m: Mat | Mat[], o: { ao?: number[]; bev?: number; caps?: boolean; v0?: number; step?: number } = {}) {
  const g = b.g, bev = b.fine ? o.bev ?? 0 : 0, mid = (prof[0]![0] + prof[prof.length - 1]![0]) / 2;
  const n = Math.max(1, Math.ceil((d1 - d0) / (o.step ?? 99)));
  const rings: [number, number][] = [];
  if (bev > 0) { rings.push([d0, bev], [d0 + bev * 1.5, 0], [d1 - bev * 1.5, 0], [d1, bev]); }
  else for (let i = 0; i <= n; i++) rings.push([lerp(d0, d1, i / n), 0]);
  const P = (r: number, k: number) => { const [d, e] = rings[r]!, [q, h] = prof[k]!; return l.at(d, q + (q < mid ? e : -e), h > 0.05 ? h - e * 0.6 : h); };
  const fwd = norm(sub(l.at(d1), l.at(d0)));
  const flip = dot(cross(fwd, UP), l.o((d0 + d1) / 2)) > 0;
  const outs = rings.map(([d]) => l.o(d));
  for (let k = 0; k < prof.length - 1; k++) {
    const mm = Array.isArray(m) ? m[Math.min(k, m.length - 1)]! : m;
    const dx = prof[k + 1]![0] - prof[k]![0], dy = prof[k + 1]![1] - prof[k]![1], s = Math.hypot(dx, dy) || 1;
    const flat = Math.abs(dx) > Math.abs(dy), base = g.count;
    rings.forEach(([d, e], r) => {
      const N = norm(add(mul(outs[r]!, -dy / s), UP, dx / s));
      for (const q of [k, k + 1]) g.vert(P(r, q), N, (o.v0 ?? 0) + d, flat ? prof[q]![0] + 2 : prof[q]![1], mm, (o.ao?.[q] ?? (q === 0 || q === prof.length - 1 ? 0.6 : 1)) * (e > 0 ? 0.78 : 1));
    });
    for (let r = 0; r < rings.length - 1; r++) {
      const i = base + r * 2;
      if (flip) g.idx.push(i, i + 1, i + 3, i, i + 3, i + 2); else g.idx.push(i, i + 2, i + 3, i, i + 3, i + 1);
    }
  }
  if (o.caps === false) return;
  const mm = Array.isArray(m) ? m[0]! : m, low = Math.min(...prof.map((p) => p[1]));
  for (const r of [0, rings.length - 1]) {
    const nn = mul(fwd, r ? 1 : -1), c = l.at(rings[r]![0], mid, low);
    for (let k = 0; k < prof.length - 1; k++) b.tri(c, P(r, k), P(r, k + 1), nn, mm, 0.75);
  }
}

/** Rectangular section for `unit`. */
export const sect = (e0: number, e1: number, y0: number, y1: number, ch = 0): Prof =>
  ch > 0 ? [[e0, y0], [e0, y1 - ch], [e0 + ch, y1], [e1 - ch, y1], [e1, y1 - ch], [e1, y0]] : [[e0, y0], [e0, y1], [e1, y1], [e1, y0]];

/** Frame on a line whose +z faces the track. */
export const facing = (l: Line, d: number, e = 0, h = 0, turn = 0): Frame => {
  const o = l.o(d), f = norm(sub(l.at(Math.min(l.length, d + 0.5)), l.at(Math.max(0, d - 0.5))));
  const z = norm(add(mul(o, -Math.cos(turn)), f, -Math.sin(turn)));
  return Frame.at(l.at(d, e, h), Math.atan2(z[0], z[2]));
};
/** Printed face, drawn once. */
export function print(b: B, f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, glowK = 0.3, age = 0.15) {
  if (b.fine) sign(b.part.sign, f.p(x - w / 2, y - h / 2, z), f.p(x + w / 2, y - h / 2, z), f.p(x + w / 2, y + h / 2, z), f.p(x - w / 2, y + h / 2, z), cell, glowK, 0.4, { age, back: true });
}
/** Framed board. Height follows the print unless given. */
export function board(b: B, f: Frame, x: number, y: number, z: number, w: number, cell: Cell, o: { h?: number; both?: boolean; depth?: number; frame?: Mat; glow?: number; rim?: number } = {}) {
  const h = o.h ?? w / cell.aspect, d = o.depth ?? 0.08, r = o.rim ?? 0.05;
  b.box(f, x, y, z, w + r * 2, h + r * 2, d, o.frame ?? b.k.iron, 0, true);
  print(b, f, x, y, z + d / 2 + 0.012, w, h, cell, o.glow);
  if (o.both) print(b, f.child(x, 0, z, Math.PI), 0, y, d / 2 + 0.012, w, h, cell, o.glow);
  return h;
}
/** Cable or rope with sag. Returns its points. */
export function cable(b: B, a: V3, c: V3, r: number, m: Mat, sag = 0, n = 8): V3[] {
  const N = b.fine ? n : Math.max(2, n >> 1), pts: V3[] = [];
  for (let i = 0; i <= N; i++) { const u = i / N; pts.push(add(lerp3(a, c, u), UP, -sag * 4 * u * (1 - u))); }
  if (!sag) b.g.tube(a, c, r, r, m, 3); else b.g.sweepTube(pts, r, m, 3);
  return pts;
}
