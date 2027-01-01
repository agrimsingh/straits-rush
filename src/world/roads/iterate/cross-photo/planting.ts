// Planting of the Cross Street beds in uneven drifts, after the corridor survey: loose shrubs with grass before
// the towers, clipped hedge near Telok Ayer, strap leaves and shrubs on mulch along the green, layered shrubs
// toward South Bridge Road. It stays low wherever spectators stand behind it.
import { Rng, lerp, sub, up, type V } from '../../../lookdev/stretch/dress/geo';
import { headingAlong, type ResolvedPlant } from '../../../vegetation/core/api';
import { SPECIES, type SpeciesId } from '../../../vegetation/core/catalog';
import { T } from './material';

/** Where spectators and onlookers stand close behind the beds: [s0, s1]. */
const FANS: Record<number, [number, number][]> = {
  1: [[27, 33], [41, 98], [128, 131], [143, 146], [165, 170], [215, 217], [233, 238], [251, 253], [267, 272], [278, 283], [322, 328], [337, 340], [348, 356], [372, 377]],
  [-1]: [[20, 99], [151, 154], [166, 174], [182, 187], [199, 240], [246, 286], [293, 294], [304, 307], [327, 333], [340, 347], [365, 369]],
};
/** 1 in front of spectators, easing to 0 a few metres away. The approach side reaches further, since drivers look past it. */
export function watched(s: number, side: number) {
  let k = 0;
  for (const [a, b] of FANS[side]) {
    const d = s < a ? (a - s) / 4 : s > b ? (s - b) / 2 : 0;
    k = Math.max(k, 1 - Math.min(1, d));
  }
  return k;
}

type Seg = { seg: SpeciesId; v: number[]; h: [number, number] };
type Loose = { mix: [SpeciesId, number, number][]; every: number };
type Drift = (Seg | Loose) & { w: number; ground?: number };
const seg = (w: number, sp: SpeciesId, v: number[], h0: number, h1: number, ground?: number): Drift => ({ w, seg: sp, v, h: [h0, h1], ground });
const loose = (w: number, every: number, mix: [SpeciesId, number, number][], ground?: number): Drift => ({ w, every, mix, ground });

/** Visible height of a segment at scale 1. */
const segH = (sp: SpeciesId, v: number) => (sp === 'bed-layered' ? (v >= 4 ? 0.62 : 1.05) : sp === 'hero-bed' ? 0.72 : sp === 'hedge-tall' ? 1.7 : 0.68);
const segD = (sp: SpeciesId) => (sp === 'bed-layered' ? 1.6 : sp === 'hero-bed' ? 1.9 : sp === 'hedge-low' ? 0.7 : 0.95);

interface Zone { ground: number; drifts: Drift[]; accent?: [SpeciesId, number, number][] }

const FERNS: [SpeciesId, number, number][] = [['fern-clump', 0.45, 0.65], ['fern-clump', 0.4, 0.6], ['groundcover', 0.3, 0.4]];
const STRAPS: [SpeciesId, number, number][] = [['ornamental-grass', 0.55, 0.8], ['ornamental-grass', 0.5, 0.75], ['groundcover', 0.3, 0.4]];
const SHRUBS: [SpeciesId, number, number][] = [['hero-shrub', 0.5, 0.75], ['fern-clump', 0.45, 0.6], ['ixora', 0.5, 0.65], ['ornamental-grass', 0.5, 0.7]];
const TUFTS: [SpeciesId, number, number][] = [['groundcover', 0.28, 0.4], ['groundcover', 0.3, 0.4], ['fern-clump', 0.35, 0.5]];

function zone(s: number, side: number, looseK: boolean): Zone {
  const L = looseK ? 2 : 1, K = looseK ? 0.5 : 1;
  if (side > 0) {
    if (s < 60) return { ground: T.grass, drifts: [seg(3 * K, 'hero-hedge', [0], 0.5, 0.65), seg(1.5, 'hero-hedge', [1], 0.45, 0.6), loose(1.2 * L, 0.8, SHRUBS), loose(0.8 * L, 0.9, TUFTS)] };
    if (s < 134) return { ground: T.mulch, drifts: [seg(4 * K, 'hero-hedge', [0], 0.75, 0.9), seg(1.5, 'hedge-tall', [0, 1], 0.85, 1.0), seg(1.2 * L, 'bed-layered', [1, 0], 0.8, 0.95), loose(L, 0.8, SHRUBS)], accent: [['hero-shrub', 0.85, 1.05], ['ti-plant', 1.0, 1.25], ['heliconia', 0.9, 1.1]] };
    if (s < 174.5) return { ground: T.mulch, drifts: [seg(4 * K, 'hero-hedge', [0], 0.7, 0.85), seg(2, 'hero-hedge', [1], 0.6, 0.75), seg(1.2, 'hedge-tall', [1], 0.85, 0.95), seg(1.2 * L, 'bed-layered', [4, 5], 0.55, 0.7), seg(0.8 * L, 'bed-layered', [1], 0.7, 0.8)] };
    if (s < 208) return { ground: T.mulch, drifts: [seg(4, 'hedge-low', [0], 0.5, 0.62), seg(1.5, 'hedge-low', [1], 0.45, 0.55), loose(0.7 * L, 0.7, [['hero-shrub', 0.45, 0.6]])] };
    if (s < 306) return { ground: T.mulch, drifts: [seg(2.5, 'bed-layered', [3, 4], 0.6, 0.8), loose(2 * L, 0.75, STRAPS), loose(1.5 * L, 0.8, FERNS), seg(1.5 * K, 'hero-bed', [0, 2], 0.5, 0.65), seg(1, 'bed-layered', [5], 0.55, 0.65), loose(0.8 * L, 1.3, TUFTS, T.grass)], accent: [['ti-plant', 0.9, 1.2], ['heliconia', 0.8, 1.0]] };
    return { ground: T.cover, drifts: [seg(2.5, 'bed-layered', [1, 4], 0.6, 0.8), seg(2 * K, 'hero-bed', [1, 2], 0.55, 0.7), loose(1.5 * L, 0.75, SHRUBS), loose(1.2 * L, 0.8, FERNS), seg(0.8, 'bed-layered', [5], 0.55, 0.65)], accent: [['hero-shrub', 0.8, 1.0], ['ti-plant', 0.9, 1.1]] };
  }
  if (s < 134) return { ground: T.grass, drifts: [seg(2 * K, 'hero-bed', [0, 1, 2], 0.5, 0.65), loose(1.5 * L, 0.8, SHRUBS), seg(1.5, 'bed-layered', [4], 0.5, 0.65), loose(1 * L, 1.0, TUFTS), loose(0.8, 0.8, STRAPS)] };
  if (s < 166) return { ground: T.mulch, drifts: [seg(2, 'bed-layered', [0, 4], 0.6, 0.75), seg(1.5 * K, 'hero-bed', [1], 0.55, 0.7), loose(1.5 * L, 0.75, FERNS), seg(1, 'bed-layered', [5], 0.55, 0.65)] };
  if (s < 208) return { ground: T.mulch, drifts: [seg(3 * K, 'hero-hedge', [0], 0.65, 0.8), seg(1.5, 'hedge-tall', [0], 0.8, 0.9), seg(1.2 * L, 'bed-layered', [5], 0.55, 0.65), loose(L, 0.8, SHRUBS)] };
  if (s < 306) return { ground: T.grass, drifts: [seg(2 * K, 'hero-bed', [0, 2], 0.5, 0.65), loose(1.8 * L, 0.8, SHRUBS), seg(1.5, 'bed-layered', [4, 3], 0.55, 0.7), loose(1 * L, 0.8, STRAPS), loose(0.8 * L, 1.2, TUFTS)] };
  if (s < 350) return { ground: T.grass, drifts: [seg(2, 'bed-layered', [1, 4], 0.55, 0.75), seg(1.5 * K, 'hero-bed', [1], 0.5, 0.65), loose(1.5 * L, 0.8, SHRUBS), loose(1 * L, 1.0, TUFTS)] };
  return { ground: T.mulch, drifts: [seg(3 * K, 'hero-hedge', [0], 0.6, 0.75), seg(1.5, 'hero-hedge', [1], 0.5, 0.65), seg(1.5 * L, 'bed-layered', [4, 5], 0.55, 0.7), loose(1.2 * L, 0.8, SHRUBS)] };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Walks a strip by distance along it. */
export class Path {
  cum = [0]; L: number; W: number;
  constructor(readonly st: [V, V][]) {
    for (let i = 1; i < st.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(st[i][0][0] - st[i - 1][0][0], st[i][0][2] - st[i - 1][0][2]));
    this.L = this.cum[this.cum.length - 1];
    const m = st[st.length >> 1]; this.W = Math.hypot(m[1][0] - m[0][0], m[1][2] - m[0][2]) || 1;
  }
  pair(d: number): [V, V] {
    d = clamp(d, 0, this.L); let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    const t = (d - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1] || 1), A = this.st[i - 1], B = this.st[i];
    return [lerp(A[0], B[0], t), lerp(A[1], B[1], t)];
  }
  at(d: number, t: number, h = 0): V { const [a, b] = this.pair(d); return up(lerp(a, b, t), h); }
}

export class Planting {
  list: ResolvedPlant[] = [];
  rng = new Rng(4177);
  private last = -1;
  constructor(readonly loose: boolean) {}

  put(species: SpeciesId, p: V, scale: number, spread = 1, variant?: number, heading?: number) {
    this.list.push({ species, x: p[0], y: p[1], z: p[2], heading: heading ?? this.rng.r(0, 6.283), scale: clamp(scale, 0.3, 2.5), spread: clamp(spread, 0.6, 1.6), variant: variant ?? this.rng.i(SPECIES[species].variants) });
  }
  shrub(sp: SpeciesId, p: V, h: number, room: number) {
    const I = SPECIES[sp], k = clamp(h / I.height, 0.35, 1.6);
    this.put(sp, p, k, Math.min(1.15, room / (I.crown * k)));
  }

  /** Plants one bed. Returns the ground cover at each distance along it. */
  bed(P: Path, s0: number, s1: number, side: number, y: number, inset: number): (d: number) => number {
    const r = this.rng, Z = zone((s0 + s1) / 2, side, this.loose), room = P.W - inset - 0.1;
    const S = (d: number) => s0 + ((s1 - s0) * d) / P.L;
    // Cap on foliage height above the soil.
    const cap = (d: number) => 1.3 - (this.loose ? 0.88 : 0.84) * watched(S(d), side);
    const a = P.at(0, 0.5), b = P.at(P.L, 0.5), dir = sub(b, a), to = sub(P.st[0][0], P.st[0][1]);
    const flip = dir[2] * to[0] - dir[0] * to[2] < 0;
    const mid = (inset + (P.W - inset) / 2 + 0.02) / P.W;
    const spans: [number, number, number][] = [];
    let d = 0.15;
    while (d < P.L - 0.6) {
      const total = Z.drifts.reduce((q, x) => q + x.w, 0);
      let i = 0;
      for (let tries = 0; tries < 4; tries++) {
        let q = r.r(0, total); i = 0;
        while (i < Z.drifts.length - 1 && (q -= Z.drifts[i].w) > 0) i++;
        if (i !== this.last) break;
      }
      this.last = i;
      const D = Z.drifts[i];
      let e = Math.min(P.L - 0.15, d + r.r(this.loose ? 2.5 : 3.5, this.loose ? 6 : 8));
      if (P.L - e < 2) e = P.L - 0.15;
      spans.push([d, e, D.ground ?? Z.ground]);
      if ('seg' in D) {
        const v = r.pick(D.v), H = segH(D.seg, v), len = SPECIES[D.seg].length;
        const want = r.r(D.h[0], D.h[1]) * (this.loose ? r.r(0.85, 1.25) : 1);
        const fit = (c: number) => clamp(Math.min(want * r.r(0.94, 1.06), cap(c)) / H, 0.4, 1.3);
        const wide = (k: number) => clamp((room + 0.15) / (segD(D.seg) * k), 0.7, 1.15);
        const k0 = fit((d + e) / 2), n = Math.max(1, Math.round((e - d) / (len * k0 * wide(k0)))), step = (e - d) / n;
        for (let j = 0; j < n; j++) {
          const c = d + step * (j + 0.5), k = fit(c), p = P.at(c - 0.5, mid), q = P.at(c + 0.5, mid);
          const hd = headingAlong(q[0] - p[0], q[2] - p[2]) + (flip ? Math.PI : 0);
          this.put(D.seg, P.at(c, mid, y - 0.04), k, clamp((step / (len * k)) * 1.05, 0.7, wide(k) + 0.1), v, hd);
        }
      } else {
        const rows = room > 1.0 ? 2 : 1;
        for (let j = 0; j < rows; j++) for (let c = d + 0.3 + j * 0.4; c < e - 0.2; c += D.every * r.r(0.8, 1.25)) {
          const [sp, h0, h1] = r.pick(D.mix);
          const t = rows === 1 ? mid : (inset + room * (j ? 0.72 : 0.36) + r.r(-0.08, 0.08)) / P.W;
          const h = Math.min(r.r(h0, h1) * (rows === 2 && !j ? 0.8 : 1.05), cap(c));
          this.shrub(sp, P.at(c, t, y - 0.04), h, (room / rows) * 1.5);
        }
      }
      d = e + (this.loose ? r.r(0, 0.3) : 0);
    }
    if (Z.accent && room > 0.9) for (let c = r.r(1.5, 4); c < P.L - 1; c += r.r(4, 8) / (this.loose ? 1.4 : 1)) {
      if (watched(S(c), side) > 0.1) continue;
      const [sp, h0, h1] = r.pick(Z.accent);
      this.shrub(sp, P.at(c, 0.68, y - 0.04), r.r(h0, h1), room * 0.9);
    }
    return (q) => spans.find((x) => q <= x[1])?.[2] ?? Z.ground;
  }

  /** Loose shrubs over a bed set back from the kerb. */
  scatter(P: Path, y: number, tall: [number, number]) {
    const r = this.rng;
    const kinds: [SpeciesId, number][] = [['hero-shrub', 1], ['fern-clump', 0.8], ['ornamental-grass', 1], ['ixora', 0.9], ['ti-plant', 1.25], ['heliconia', 1.1]];
    let kind = r.pick(kinds);
    for (let c = 0.4; c < P.L - 0.3; c += r.r(0.7, 1.0)) {
      if (r.p(0.3)) kind = r.pick(kinds);
      const [a, b] = P.pair(c), w = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(w / 1.1));
      for (let j = 0; j < n; j++) this.shrub(kind[0], P.at(c + r.r(-0.2, 0.2), (j + r.r(0.3, 0.7)) / n, y - 0.04), r.r(tall[0], tall[1]) * kind[1] * 0.9, Math.max(0.9, w / n + 0.4));
    }
  }
}
