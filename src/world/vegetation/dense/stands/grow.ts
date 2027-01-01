/**
 * Plants of the authored palm stands on supertree-loop: silver Bismarck palms, Malayan dwarf coconuts,
 * ribbon fan palms, king, date, cane and traveller's palms, lady palm masses, cycads and ground cover. Each model is planned once
 * and emitted at three levels of detail. Occlusion is traced through a voxel copy of the model. Pure, Y up.
 */
import { Rng, add, anyPerp, clamp01, cross, dot, madd, mix, mul, norm, rotate, sub, type V3 } from '../../core/build';

type Cell = readonly [number, number, number, number];
const cell = (x: number, y: number, w: number, h: number): Cell => [(x + 2) / 2048, 1 - (y + h - 2) / 2048, (x + w - 2) / 2048, 1 - (y + 2) / 2048];
/** Rectangles painted by tools/atlas.py. */
const C = {
  fan: [cell(0, 0, 768, 768), cell(768, 0, 768, 768)], fanFar: cell(0, 1024, 512, 512), ribbon: cell(1536, 0, 512, 512),
  lady: [cell(1536, 512, 256, 256), cell(1792, 512, 256, 256), cell(512, 1792, 256, 256)],
  half: [cell(0, 768, 1024, 256), cell(1024, 768, 1024, 256)],
  blades: [cell(512, 1024, 256, 512), cell(768, 1024, 256, 512), cell(1024, 1024, 256, 512), cell(1280, 1024, 256, 512)], 
  tuft: cell(1536, 1024, 256, 256), stripe: cell(1792, 1024, 256, 256), tuftDense: cell(1536, 1280, 256, 256), shrub: cell(1792, 1280, 256, 256),
  mass: cell(0, 1536, 512, 512), cycad: cell(512, 1536, 512, 128), halfFar: cell(512, 1664, 512, 128), tuftFar: cell(768, 1792, 256, 256),
};

const cell2 = (x: number, y: number, w: number, h: number): Cell => [(x + 2) / 1024, 1 - (y + h - 2) / 1024, (x + w - 2) / 1024, 1 - (y + 2) / 1024];
/** Rectangles painted by tools/atlas2.py. */
const C2 = {
  paddle: [cell2(0, 0, 256, 512), cell2(256, 0, 256, 512)], date: cell2(512, 256, 512, 128), king: cell2(512, 384, 512, 128),
  mass: cell2(0, 512, 512, 512), spray: [cell2(512, 512, 256, 256), cell2(768, 512, 256, 256)], rosette: [cell2(512, 768, 256, 256), cell2(768, 768, 256, 256)],
  // Painted by tools/atlas3.py.
  reed: cell2(512, 0, 256, 256),
};

/** Surface kinds. LEAF2 and WARM2 read the second atlas; WARM2 keeps red and gold leaves from turning green under lamps. */
export const LEAF = 0, BARK = 1, COCO = 2, MULCH = 3, BOOTS = 4, PLAIN = 5, STALK = 6, WAXY = 7, LEAF2 = 8, WARM2 = 9;
const isLeaf = (k: number) => k === LEAF || k >= WAXY;
/** pos3 nrm3 uv2 col3 kind phase sway crown sky below px nx pz nz */
export const VF = 21;

class Mesh {
  d = new Float32Array(VF * 4 * 2048);
  n = 0;
  col: V3 = [0.1, 0.1, 0.1]; kind = PLAIN; phase = 0; crown = 1;
  use(col: V3, kind: number, phase = 0, crown = 1) { this.col = col; this.kind = kind; this.phase = phase; this.crown = crown; return this; }
  v(p: V3, n: V3, u: number, w: number, sway = 0, gain = 1) {
    if ((this.n + 1) * VF > this.d.length) { const e = new Float32Array(this.d.length * 2); e.set(this.d); this.d = e; }
    const d = this.d, o = this.n++ * VF;
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = n[0]; d[o + 4] = n[1]; d[o + 5] = n[2]; d[o + 6] = u; d[o + 7] = w;
    d[o + 8] = this.col[0] * gain; d[o + 9] = this.col[1] * gain; d[o + 10] = this.col[2] * gain;
    d[o + 11] = this.kind; d[o + 12] = this.phase; d[o + 13] = sway; d[o + 14] = this.crown;
  }
  /** Grid of quads; `f(i, j)` emits one vertex. */
  grid(ni: number, nj: number, f: (i: number, j: number) => void) {
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { f(i, j); f(i + 1, j); f(i, j + 1); f(i + 1, j + 1); }
  }
  tube(P: V3[], R: number[], sides: number, sway: (t: number) => number = () => 0, tile = 3, crown?: (t: number) => number, wrap = 1) {
    const k = P.length, rings: V3[][] = [], along = [0];
    let n = anyPerp(norm(sub(P[1], P[0])));
    for (let i = 0; i < k; i++) {
      const t = norm(sub(P[Math.min(k - 1, i + 1)], P[Math.max(0, i - 1)]));
      n = norm(madd(n, t, -dot(n, t)));
      const b = cross(t, n);
      rings.push(Array.from({ length: sides + 1 }, (_, j): V3 => { const a = (j / sides) * 6.2832; return add(mul(n, Math.cos(a)), mul(b, Math.sin(a))); }));
      if (i) along.push(along[i - 1] + Math.hypot(...sub(P[i], P[i - 1])) / tile);
    }
    const keep = this.crown;
    this.grid(sides, k - 1, (j, i) => { const t = i / (k - 1); if (crown) this.crown = crown(t); this.v(madd(P[i], rings[i][j], R[i]), rings[i][j], (j / sides) * wrap, along[i], sway(t)); });
    this.crown = keep;
  }
  /** Flat ribbon along P, `R` half widths, turned to face `side`. */
  ribbon(P: V3[], R: number[], side: V3, sway: (t: number) => number) {
    const k = P.length - 1;
    this.grid(1, k, (s, i) => {
      const d = norm(sub(P[Math.min(k, i + 1)], P[Math.max(0, i - 1)])), a = norm(madd(side, d, -dot(side, d)));
      const n = norm(cross(a, d));
      this.v(madd(P[i], a, (s * 2 - 1) * R[i]), n[1] < 0 ? mul(n, -1) : n, s, i / k, sway(i / k));
    });
  }
  /** Card strip: P centres, S half widths. */
  strip(P: V3[], S: V3[], N: V3[], c: Cell, sway: number[], gain = 1) {
    const k = P.length - 1;
    this.grid(1, k, (s, i) => this.v(madd(P[i], S[i], s * 2 - 1), N[i], s ? c[2] : c[0], lerp(c[1], c[3], i / k), sway[i], gain));
  }
}

export type Kind = 'bismarck' | 'young' | 'coconut' | 'ribbon' | 'lady' | 'cycad' | 'strap' | 'silverstrap' | 'shrub'
  | 'king' | 'date' | 'sago' | 'cane' | 'traveller' | 'lowfan' | 'clump' | 'dracaena' | 'bromeliad' | 'cordyline'
  | 'oil' | 'areca' | 'fern' | 'reed' | 'alexandra' | 'grove' | 'groveyoung';
export interface Model { kind: Kind; top: number; height: number; clear: number; radius: number; centre: number; lods: Float32Array[] }

const UP: V3 = [0, 1, 0], GOLD = 2.39996;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hz = (a: number): V3 => [Math.cos(a), 0, Math.sin(a)];
const dir = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
const sc = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const vary = (r: Rng, c: V3, k = 0.08): V3 => mul(c, 1 + r.gauss() * k);
const along = (P: V3[], t: number): V3 => { const f = clamp01(t) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)); return mix(P[i], P[i + 1], f - i); };
const pick = <T>(lod: number, a: T, b: T, c: T) => (lod === 0 ? a : lod === 1 ? b : c);
const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** `lean` 1 draws the same plant with fewer triangles on its stalks and trunk; 2 also bends each leaflet once. */
type Grown = { emit: (m: Mesh, lod: number, lean?: number) => void; top: number; density: number };

/** Shading normal: the blade's own facing, turned outward, blended with the crown's. */
const blend = (own: V3, out: V3, k: number): V3 => norm(mix(dot(own, out) < 0 ? mul(own, -1) : own, out, k));

function mulch(m: Mesh, lod: number, R: number, seed: number) {
  if (lod === 2) return;
  const r = new Rng(seed), n = lod ? 8 : 14, wob = Array.from({ length: n }, () => r.range(0.88, 1.1));
  m.use([0.06, 0.045, 0.035], MULCH, 0, 0);
  const rings: [number, number][] = lod ? [[0.1, 0.2], [1, -0.06]] : [[0.15, 0.24], [0.6, 0.16], [0.88, 0.07], [1.05, -0.08]];
  m.grid(n, rings.length - 1, (i, j) => {
    const a = (i / n) * 6.2832, [q, y] = rings[j], rr = R * q * wob[i % n], p: V3 = [Math.cos(a) * rr, y, Math.sin(a) * rr];
    m.v(p, norm([p[0] * 0.25, 1, p[2] * 0.25]), p[0] / 1.2, p[2] / 2.4, 0, j === rings.length - 1 ? 0.8 : 1);
  });
}

interface FanSpec { H: number; R: number; flare: number; n: number; stalk: number; blade: number; e: [number, number]; col: V3; bark: V3; petiole: V3; kind: number; droop: number; cup: number; boots: number; ribbon?: boolean; moss?: boolean;
  /** Spread of stalk angles, length of trunk they leave from, roll of the blades and how far old blades turn up. */
  curve?: number; drop?: number; twist?: number; lift?: number }

function fanPalm(F: FanSpec, r: Rng): Grown {
  const H = F.H * r.range(0.95, 1.05), R = F.R * r.range(0.92, 1.1), n = Math.round(F.n * r.range(0.9, 1.1));
  const col = vary(r, sc(F.col, [r.range(0.95, 1.06), 1, r.range(0.94, 1.06)]), 0.05), bark = vary(r, F.bark, 0.1);
  const c: V3 = [0, H - 0.2, 0], a0 = r.range(0, 6.28), size = r.range(0.94, 1.06), bias = r.range(0, 6.28), seed = r.int(1e9);
  const fans = Array.from({ length: n }, (_, i) => {
    const age = i / (n - 1), az = a0 + i * GOLD + r.gauss() * 0.12;
    const el = lerp(F.e[0], F.e[1], age ** (F.curve ?? 0.9)) + r.gauss() * 0.07;
    const d = dir(az, el), o = madd([0, H - age * (F.drop ?? 0.9), 0], hz(az), R * 0.5);
    const reach = F.stalk * size * r.range(0.85, 1.15) * lerp(0.8, 1.05, age) * (1 + 0.1 * Math.cos(az - bias));
    const at = madd(o, d, reach);
    // The blade carries on from the stalk and bends a little back under its weight.
    const grow = norm(madd(d, UP, lerp(0.1, F.lift ?? (F.ribbon ? -0.1 : 0.3), age) + r.gauss() * 0.12));
    let side = rotate(hz(az + 1.5708), grow, r.gauss() * (F.twist ?? 0.45));
    side = norm(madd(side, grow, -dot(side, grow)));
    let face = cross(side, grow);
    if (face[1] < 0) { face = mul(face, -1); side = mul(side, -1); }
    const old = age > 0.93 && r.chance(0.2);
    const tone = mix([1.04, 1.04, 1.06], [1.06, 1.02, 0.95], age);
    return { o, at, d, grow, side, face, age, az, L: F.blade * size * r.range(0.9, 1.08) * lerp(0.85, 1, clamp01(age * 5)), phase: r.next(), seed: r.int(1e9),
      col: old ? mix(col, [0.11, 0.09, 0.06], 0.35) : vary(r, sc(col, tone), 0.07), cup: F.cup * r.range(0.7, 1.3) * lerp(1.5, 0.8, age), droop: F.droop * r.range(0.7, 1.3) * lerp(0.5, 1.5, age), cell: r.int(2) };
  });
  const boots = Array.from({ length: F.boots }, (_, i) => ({ az: a0 + i * GOLD, t: i / Math.max(1, F.boots), k: r.range(0.8, 1.2) }));
  const mossy = F.moss && r.chance(0.5);
  const emit = (m: Mesh, lod: number, lean = 0) => {
    mulch(m, lod, R * 3.6, seed);
    const k = pick(lod, 9, 4, 2), P: V3[] = [], W: number[] = [];
    for (let i = 0; i <= k; i++) {
      const t = lod === 0 ? (i / k) ** 1.5 : i / k, y = lerp(-0.5, H - 0.4, t);
      P.push([0, y, 0]); W.push(R * (1.08 - 0.2 * t) * (1 + F.flare * Math.exp(-Math.max(0, y) / 0.6)));
    }
    m.use(bark, BARK, 0, 0);
    m.tube(P, W, pick(lod, 12, 7, 4), () => 0, 2.6, undefined, 2);
    if (mossy && lod < 2) {
      // Patches of moss on one side of the lower trunk.
      m.use([0.036, 0.05, 0.024], BARK, 0, 0);
      const y0 = 0.7 + (seed % 7) * 0.12, a0m = seed % 6, rad = (y: number) => R * (1.08 - 0.2 * ((y + 0.5) / (H + 0.1))) * (1 + F.flare * Math.exp(-Math.max(0, y) / 0.6));
      m.grid(6, 4, (i, j) => {
        const a = a0m + (i / 6 - 0.5) * 2.6, v = j / 4, y = y0 + v * 1.8 + Math.sin(i * 2.1) * 0.25;
        const edge = Math.min(1, Math.sin((i / 6) * 3.1416) * 2) * Math.min(1, Math.sin(v * 3.1416) * 2);
        const n = hz(a); m.v(madd([0, y, 0], n, rad(y) * (0.97 + 0.07 * edge)), n, i / 6, y / 2.6);
      });
    }
    if (lod < 2) {
      m.use(mul(bark, 1.1), BOOTS, 0, 0.3);
      const b0 = H - (F.boots ? 2.0 : 1.3);
      m.tube([[0, b0, 0], [0, H - 0.9, 0], [0, H - 0.2, 0], [0, H + 0.25, 0]], [R * 0.9, R * 1.3, R * 1.25, R * 0.4], pick(lod, 10, 6, 4), () => 0, 1.6, undefined, 2);
      if (lod === 0) for (const b of boots) {
        // Cut stubs of old leaf bases in a spiral under the crown.
        const y = lerp(H - 1.0, b0 + 0.1, b.t), o = madd([0, y, 0], hz(b.az), R * 0.8), e = madd(o, dir(b.az, 0.9), 0.55 * b.k);
        m.use(vary(new Rng(seed + b.az * 100), [0.09, 0.075, 0.06], 0.15), BOOTS, 0, 0.3);
        m.tube([o, e], [0.13, 0.06], 4, () => 0, 1);
      }
    }
    fans.forEach((f, i) => {
      if (lod === 2 && i % 3 === 2) return;
      const q = new Rng(f.seed + lod);
      if (lod < 2) {
        m.use(mix(F.petiole, f.col, 0.35), STALK, f.phase);
        const mid = madd(mix(f.o, f.at, 0.5), UP, 0.08), w = F.ribbon ? 0.035 : 0.07;
        const short = lod || lean;
        m.tube(short ? [f.o, f.at] : [f.o, mid, madd(f.at, f.grow, 0.15)], short ? [w * 1.4, w * 0.7] : [w * 1.8, w, w * 0.6], 3, (t) => t * 0.3);
      }
      m.use(f.col, F.kind, f.phase);
      const L = f.L * pick(lod, 1, 1.04, 1.2);
      // Point on the blade: angle a from the midrib, distance u in 0..1.
      const pt = (a: number, u: number, lift = 0, sag = 1): V3 => {
        const s = Math.sin(a) * u * L, g = Math.cos(a) * u * L;
        const bend = f.cup * (Math.abs(s) / L) ** 1.3 * L * 0.6 - f.droop * 0.3 * u * u * L * Math.max(0, Math.cos(a));
        const p = madd(madd(madd(f.at, f.side, s), f.grow, g), f.face, bend + lift);
        return madd(p, UP, -f.droop * sag * u * u * L * 0.45);
      };
      const nrm = (p: V3, a: number, twist = 0): V3 => {
        const o = norm(sub(p, c)), fn = norm(madd(f.face, f.side, -Math.sin(a) * f.cup * 1.5));
        const across = norm(madd(mul(f.side, Math.cos(a)), f.grow, -Math.sin(a)));
        return norm(madd(madd(blend(fn, o, 0.4), across, twist), UP, 0.1));
      };
      const cl = F.ribbon ? C.ribbon : lod ? C.fanFar : C.fan[f.cell];
      const uv = (x: number, y: number): [number, number] => [lerp(cl[0], cl[2], clamp01(0.5 + x * 0.49)), lerp(cl[1], cl[3], clamp01(0.44 + y * 0.49))];
      if (lod === 2) {
        m.grid(1, 1, (i2, j) => {
          const x = (i2 - 0.5) * 2.04, y = (j - 0.44) * 2.04, ang = Math.atan2(x, y), p = pt(ang, Math.hypot(x, y));
          m.v(p, nrm(p, ang), lerp(cl[0], cl[2], i2), lerp(cl[1], cl[3], j), 0.4);
        });
        return;
      }
      // One continuous blade on a polar grid, folded into pleats, its free tips splaying apart.
      const span = F.ribbon ? 2.75 : 2.62, nx = pick(lod, F.ribbon || lean ? 8 : 12, 5, 1), us = lod || lean ? [0.02, 0.55, 1.08] : [0.02, 0.4, 0.72, 1.06];
      const amp = Array.from({ length: nx + 1 }, (_, k) => (k % 2 ? 1 : -1) * q.range(0.5, 1.3)), sag = amp.map(() => q.range(0.5, 1.8));
      const depth = (lod ? 0.03 : 0.06) * L;
      const at = (k: number, j: number) => {
        const a = lerp(-span, span, k / nx), u = us[j] * (1 - 0.15 * Math.abs(a / span) ** 2.4), lift = amp[k] * depth * u * u * 1.6;
        return { a, u, p: pt(a, u, lift, lerp(1, sag[k], u)) };
      };
      for (let j = 0; j < us.length - 1; j++) for (let k = 0; k < nx; k++) {
        const tw = (k % 2 ? 0.35 : -0.35) * (lod ? 0.5 : 1), g = k % 2 ? 1.08 : 0.94;
        for (const [kk, jj] of [[k, j], [k + 1, j], [k, j + 1], [k + 1, j + 1]]) {
          const { a, u, p } = at(kk, jj), [s, t] = uv(Math.sin(a) * u, Math.cos(a) * u);
          m.v(p, nrm(p, a, tw), s, t, 0.3 + 0.5 * u, g);
        }
      }
    });
  };
  return { emit, top: H, density: 1.5 };
}

interface FeatherSpec { H: number; R: number; n: number; L: number; e0: [number, number]; e1: [number, number]; span: number; col: V3; aged: V3; bark: V3; rachis: V3; grav: number; stiff?: boolean;
  /** Options of the later species. `card` draws every frond from one half-frond cell of the second atlas. */
  card?: Cell; far?: Cell; count?: number; dih?: number; plume?: number; trunk?: number; shaft?: V3; shaftLen?: number; core?: number; t0?: number; bare?: boolean; stubs?: number; rootless?: boolean }

function feather(F: FeatherSpec, r: Rng): Grown {
  const H = F.H, R = F.R * r.range(0.92, 1.1), n = Math.round(F.n * r.range(0.9, 1.1)), L0 = F.L * r.range(0.94, 1.06);
  const col = vary(r, sc(F.col, [r.range(0.94, 1.1), 1, r.range(0.92, 1.06)]), 0.05), c: V3 = [0, H - L0 * 0.2, 0], a0 = r.range(0, 6.28);
  const grav = F.grav * r.range(0.85, 1.2), core = F.core ?? (F.stiff ? 0.2 : 0.7), plain = F.stiff || F.bare;
  const fronds = Array.from({ length: n }, (_, i) => {
    const age = i / (n - 1), az = a0 + i * GOLD + r.gauss() * 0.15;
    const e0 = lerp(F.e0[0], F.e0[1], age) + r.gauss() * 0.08, e1 = Math.max(-1.7, lerp(F.e1[0], F.e1[1], age) + r.gauss() * 0.12);
    const L = L0 * r.range(0.9, 1.07) * lerp(0.8, 1, clamp01(age * 4)), yaw = r.gauss() * 0.15, roll = r.gauss() * (F.stiff ? 0.1 : 0.3), k = r.range(1.1, 1.5);
    const P: V3[] = [], T: V3[] = [], S: V3[] = [], N: V3[] = [];
    let p = madd([0, H - age * core, 0], hz(az), R * 0.6);
    for (let j = 0; j <= 12; j++) {
      const t = j / 12, a = az + yaw * t, d = dir(a, lerp(e0, e1, t ** k)), s = rotate(hz(a + Math.PI / 2), d, roll * (0.5 + t));
      P.push(p); T.push(d); S.push(s); N.push(cross(s, d)); p = madd(p, d, L / 12);
    }
    const tone = sc(mix([1.1, 1.08, 0.92], [1, 1, 1], clamp01(age * 3)), mix([1, 1, 1], F.aged, clamp01(age * 2 - 1)));
    const dry = !plain && age > 0.95 && r.chance(0.5);
    return { P, T, S, N, L, age, seed: r.int(1e9), phase: r.next(), col: dry ? mix(col, [0.14, 0.1, 0.05], 0.4) : vary(r, sc(col, tone), 0.07), fold: (1 - clamp01(age * 5)) * 0.4, sag: lerp(0.75, 1.25, age) * r.range(0.85, 1.15) };
  });
  const nuts = !plain && r.chance(0.6) ? Array.from({ length: 9 }, (_, i): V3 => madd([0, H - r.range(0.6, 1.0), 0], hz(a0 + (i % 3) * 2.1 + r.gauss() * 0.3), 0.38 + r.range(0, 0.1))) : [];
  const nutCol: V3 = r.chance(0.5) ? [0.2, 0.15, 0.03] : [0.1, 0.13, 0.035];
  const emit = (m: Mesh, lod: number, lean = 0) => {
    const k = F.stiff ? 2 : lean ? pick(lod, 8, 4, 3) : pick(lod, 12, 6, 3), P: V3[] = [], W: number[] = [];
    const sides = (a: number, b: number, c: number) => (lean ? pick(lod, Math.round(a * 0.8), Math.max(4, b - 1), c) : pick(lod, a, b, c));
    for (let i = 0; i <= k; i++) { const t = lod === 0 ? (i / k) ** 1.3 : i / k, y = lerp(-0.4, H, t); P.push([0, y, 0]); W.push(R * lerp(1, 0.82, t) * (1 + (F.stiff ? 0.1 : 0.7) * Math.exp(-Math.max(0, y) / 0.4))); }
    m.use(F.bark, F.trunk ?? (F.stiff ? BOOTS : COCO), 0, 0);
    if (F.shaft) {
      // A smooth green crownshaft above the ringed trunk.
      const sl = L0 * (F.shaftLen ?? 0.42), top = H - sl;
      m.tube(P.map((p): V3 => [0, lerp(-0.4, top, (p[1] + 0.4) / (H + 0.4)), 0]), W, sides(10, 6, 4), () => 0, 2.2);
      m.use(F.shaft, STALK, 0.3, 0);
      m.tube([[0, top - 0.05, 0], [0, top + sl * 0.3, 0], [0, H - sl * 0.15, 0], [0, H + 0.15, 0]], [R * 0.86, R * 1.08, R * 0.95, R * 0.5], sides(8, 5, 4), () => 0, 1, (t) => t * 0.5);
    } else if (!(lean && F.rootless)) m.tube(P, W, sides(10, 6, 4), () => 0, F.stiff || F.trunk === BOOTS ? 1 : 2.2);
    if (lod < 2 && F.stubs) {
      // The swollen collar of cut leaf bases under a date palm's crown.
      m.use(mul(F.bark, 1.1), BOOTS, 0, 0.3);
      m.tube([[0, H - core - 0.9, 0], [0, H - core - 0.1, 0], [0, H, 0], [0, H + 0.3, 0]], [R * 0.85, R * 1.45, R * 1.4, R * 0.6], sides(8, 5, 4), () => 0, 1, undefined, 2);
      if (lod === 0) for (let i = 0; i < F.stubs; i++) {
        const az = a0 + i * GOLD, y = H - core - 0.1 - (i / F.stubs) * 0.7, o = madd([0, y, 0], hz(az), R * 1.0);
        m.tube([o, madd(o, dir(az, 1.0), R * 1.3)], [R * 0.4, R * 0.15], 3, () => 0, 1);
      }
    }
    if (lod < 2 && !plain) {
      m.use([0.07, 0.065, 0.04], BOOTS, 0, 0.5);
      m.tube([[0, H - 1.0, 0], [0, H - 0.5, 0], [0, H, 0], [0, H + 0.3, 0]], [R * 0.85, R * 1.35, R * 1.3, R * 0.6], sides(8, 5, 4), () => 0, 1);
      if (lod === 0) { m.use(nutCol, PLAIN); for (const q of nuts) m.tube([madd(q, UP, -0.13), q, madd(q, UP, 0.13)], [0.04, 0.12, 0.04], 5); }
    }
    const t0 = F.t0 ?? (F.stiff ? 0.12 : 0.16);
    const env = (u: number) => (u < 0.3 ? lerp(0.65, 1, Math.sin((u / 0.3) * 1.5708)) : lerp(1, 0.3, ((u - 0.3) / 0.7) ** 1.5));
    fronds.forEach((f, fi) => {
      if (lod === 2 && fi % 3 === 2) return;
      const q = new Rng(f.seed + lod * 7919);
      const fr = (t: number) => ({ p: along(f.P, t), T: norm(along(f.T, t)), S: norm(along(f.S, t)), N: norm(along(f.N, t)) });
      const sway = (t: number, a: number) => (F.stiff ? 0.05 : clamp01(t * t * 0.8 + t * 0.15 + a * 0.1));
      const nrm = (p: V3, own: V3): V3 => norm(madd(blend(own, norm(sub(p, c)), 0.45), UP, 0.1));
      const blade = (b: ReturnType<typeof fr>, side: number, dih: number, L: number, sweep: number, segs: number) => {
        const out = [b.p], cs = Math.cos(sweep), ss = Math.sin(sweep);
        for (let i = 0; i < segs; i++) {
          const a = (i + 0.5) / segs, d = dih - (F.stiff ? 0.1 : 0.5) * f.sag * (0.3 * a + 1.4 * a * a) * (1 - f.fold);
          const v = norm(madd(madd(mul(b.S, side * Math.cos(d) * cs), b.N, Math.sin(d) * cs), b.T, ss));
          const g = Math.min(1, grav * f.sag * (0.2 + a * 1.3)) * (1 - f.fold);
          out.push(madd(out[i], norm([v[0] * (1 - g * 0.4), v[1] * (1 - g * 0.6) - g, v[2] * (1 - g * 0.4)]), L / segs));
        }
        return out;
      };
      if (lod < 2 && !F.stiff && !(F.card && lod)) {
        const segs = lean ? (lod ? 2 : 4) : lod ? 3 : 6, end = lod ? 0.5 : 0.85, ts = range(segs).map((t) => t * end);
        m.use(mix(F.rachis, f.col, 0.4), STALK, f.phase);
        const RP = ts.map((t) => along(f.P, t)), RW = ts.map((t, i) => f.L * 0.0075 * (1 - t * 0.9) * (i ? 1 : 1.5));
        // From further off a stalk is a pixel or two wide, and a ribbon across it reads the same as a tube.
        if (lean) m.ribbon(RP, RW.map((w) => w * 0.8), norm(add(f.S[3], mul(f.N[3], 0.8))), (t) => sway(t * end, 0));
        else m.tube(RP, RW, 3, (t) => sway(t * end, 0));
      }
      m.use(f.col, F.card ? LEAF2 : LEAF, f.phase);
      if (lod === 0 && !F.stiff && !F.card) {
        const count = F.count ?? 40, pitch = (f.L * (1 - t0)) / (count / 2), w0 = q.range(0, 6);
        for (let i = 0; i < count; i++) {
          const u = (i + q.next() * 0.7) / count, t = lerp(t0, 0.985, u), b = fr(t), side = i % 2 ? 1 : -1;
          const dih = lerp((F.dih ?? 0) + (F.plume ? F.plume * [1, -0.6, 0.3][(i >> 1) % 3] : 0) + [0.05, -0.1][(i >> 1) % 2] + 0.2 * (1 - u) + (Math.sin(u * 7 + w0 + side) + q.gauss() * 0.25) * 0.08, 1.1, f.fold);
          const L = f.L * F.span * env(u) * q.range(0.94, 1.06) * 1.08;
          const B = blade(b, side, dih, L, 0.55 + 0.35 * u * u + f.fold * 0.5 + q.gauss() * 0.03, 3);
          const W = Math.max(L * 0.1, Math.min(L * 0.35, pitch * 0.7)) * lerp(1, 0.75, u), roll = q.gauss() * 0.1;
          const S = B.map((_, j) => { const d = norm(sub(B[Math.min(3, j + 1)], B[Math.max(0, j - 1)])); return mul(rotate(norm(madd(b.T, d, -dot(b.T, d))), d, roll), W * (j ? 1 : 0.85)); });
          const own = norm(cross(S[1], sub(B[3], B[0])));
          m.col = q.chance(0.01 + f.age * 0.03) ? sc(f.col, [1.25, 1.08, 0.85]) : vary(q, f.col, 0.06);
          const cl = q.pick(C.blades);
          if (lean > 1) {
            // One bend through the middle of the same curve.
            const mid = mix(B[1], B[2], 0.5), sm = mix(S[1], S[2], 0.5);
            m.strip([B[0], mid, B[3]], [S[0], sm, S[3]], [nrm(B[0], own), nrm(mid, own), nrm(B[3], own)], cl, [sway(t, 0), sway(t, 0.5), sway(t, 1)]);
          } else m.strip(B, S, B.map((p) => nrm(p, own)), cl, B.map((_, j) => sway(t, j / 3)));
        }
        return;
      }
      if (F.far) m.kind = LEAF2;
      const cl = F.card ?? F.far ?? (F.stiff ? C.cycad : lod === 2 ? C.halfFar : C.half[fi % 2]);
      const segs = F.stiff ? pick(lod, 3, 2, 1) : F.card || F.far ? pick(lod, 5, 3, 2) : pick(lod, 6, 5, 3), rows = F.stiff || lod === 2 || ((F.card || F.far) && lod) ? 1 : 2;
      for (const side of [1, -1]) {
        const G: V3[][] = [], ts: number[] = [];
        for (let i = 0; i <= segs; i++) {
          const u = i / segs, t = lerp(t0, 1, u);
          G.push(blade(fr(t), side, lerp(F.dih ?? (F.stiff ? 0.4 : 0.2), 1.1, f.fold), f.L * F.span * (0.75 + 0.35 * env(u)) * (lod === 2 ? 1.2 : 1.05), 0.15, rows)); ts.push(t);
        }
        m.grid(segs, rows, (i, j) => {
          const p = G[i][j], own = norm(cross(sub(G[i][rows], G[i][0]), sub(G[Math.min(segs, i + 1)][0], G[Math.max(0, i - 1)][0])));
          m.v(p, nrm(p, own), lerp(cl[0], cl[2], i / segs), lerp(cl[1], cl[3], j / rows), sway(ts[i], j / rows));
        });
      }
    });
  };
  return { emit, top: H, density: F.stiff ? 1.2 : 1.3 };
}

/** A stretch of lady palm hedge, 2.4 m along X and 1.4 m deep, its face toward +Z. */
function lady(r: Rng): Grown {
  const H = 1.9, col = vary(r, [0.042, 0.08, 0.03], 0.06);
  // Three or four clumps of canes, each with its own height and tone.
  const nc = r.chance(0.5) ? 3 : 4;
  const clumps = Array.from({ length: nc }, (_, i) => ({ x: lerp(-1.1, 1.1, (i + 0.5) / nc) + r.gauss() * 0.1, z: (i % 2 ? -0.25 : 0.2) + r.gauss() * 0.1, h: H * r.range(0.92, 1.2), col: vary(r, sc(col, [r.range(0.9, 1.15), 1, r.range(0.9, 1.1)]), 0.1), ph: r.next() }));
  const k = 28;
  const canes = Array.from({ length: k }, (_, i) => {
    const c = clumps[i % clumps.length], a = r.range(0, 6.28), d = r.range(0.05, 0.4);
    const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d * 0.8, front = clamp01((z + 0.6) / 1.1);
    const h = c.h * lerp(1.05, 0.7, front) * r.range(0.7, 1.08);
    const foot: V3 = [x, -0.1, z * 0.8], top: V3 = [x + Math.cos(a) * 0.2 + r.gauss() * 0.08, h, z + Math.sin(a) * 0.15 + front * 0.2];
    const leaves = Array.from({ length: 6 }, (_, j) => {
      const t = 1 - j * 0.11 - r.range(0, 0.05), b = front > 0.55 ? 1.5708 + r.gauss() * 1.0 : a + r.gauss() * 1.2;
      const g = dir(b, lerp(0.8, -0.25, j / 5) + r.gauss() * 0.2), side = norm(cross(g, norm(madd(UP, r.dir(), 0.6))));
      return { at: madd(mix(foot, top, t), hz(b), 0.1), g, side, s: r.range(0.55, 0.72), col: vary(r, sc(c.col, mix([1.35, 1.25, 1.0], [0.8, 0.85, 0.9], clamp01(j / 4))), 0.15), cell: r.int(3), ph: (c.ph + r.range(0, 0.15)) % 1 };
    });
    return { foot, top, leaves, phase: c.ph };
  });
  const masses = clumps.flatMap((c) => [0, 1, 2].map((i) => ({
    p: [c.x + r.gauss() * 0.15, c.h * [0.62, 0.5, 0.68][i], c.z + [0.1, 0.35, -0.3][i]] as V3, a: r.gauss() * 0.4 + [0, 0.9, -0.9][i], s: r.range(1.3, 1.6), tilt: r.range(0.1, 0.5), col: c.col, ph: c.ph,
  })));
  const emit = (m: Mesh, lod: number) => {
    for (const [i, q] of masses.entries()) {
      if (lod === 2 && i % 3 === 2) continue;
      const side = hz(q.a), up = norm([Math.sin(q.a) * q.tilt, 1, -Math.cos(q.a) * q.tilt]), s = q.s * (lod === 0 ? 0.8 : 1.1);
      m.use(mul(q.col, lod === 0 ? 0.55 : 1), LEAF, q.ph);
      const at: V3 = lod === 0 ? [q.p[0], q.p[1] * 0.95, q.p[2] - 0.3] : q.p;
      const P = [madd(at, up, -s / 2), madd(at, up, s / 2)], N: V3 = norm([q.p[0] * 0.2, 0.6, 0.8]);
      m.strip(P, [mul(side, s / 2), mul(side, s / 2)], [N, N], C.mass, [0.05, 0.1]);
    }
    if (lod === 2) return;
    canes.forEach((c, i) => {
      if (lod === 0) { m.use([0.08, 0.07, 0.045], PLAIN, c.phase, 0); m.tube([c.foot, c.top], [0.016, 0.012], 3, () => 0, 1, (t) => t); }
      c.leaves.forEach((l, j) => {
        if (lod === 1 && (i + j) % 3) return;
        const s = l.s * (lod ? 1.45 : 1), rows = lod ? 1 : 2;
        m.use(l.col, LEAF, l.ph);
        const P = range(rows).map((a) => madd(madd(l.at, l.g, (a - 0.2) * s), UP, -0.35 * s * a * a));
        const own = norm(cross(l.side, l.g));
        m.strip(P, P.map(() => mul(l.side, s / 2)), P.map((p) => norm(madd(blend(own, norm([p[0] * 0.3, p[1] - 0.5, p[2] + 0.5]), 0.45), UP, 0.15))), C.lady[l.cell], P.map((_, j2) => 0.1 + 0.2 * (j2 / rows)));
      });
    });
  };
  return { emit, top: H, density: 1.3 };
}

/** A patch of ground cover about 2.4 m across. */
function patch(kind: Kind, r: Rng): Grown {
  const shrub = kind === 'shrub', silver = kind === 'silverstrap';
  const col: V3 = shrub ? [0.05, 0.085, 0.03] : silver ? [0.1, 0.13, 0.1] : [0.075, 0.115, 0.035];
  const H = shrub ? 0.7 : 0.5;
  const tufts = Array.from({ length: shrub ? 7 : 13 }, (_, i) => {
    const a = i * GOLD, d = Math.sqrt((i + 0.3) / (shrub ? 7 : 13)) * 1.15;
    return { p: [Math.cos(a) * d * 1.1, -0.04, Math.sin(a) * d * 0.8] as V3, s: H * r.range(0.8, 1.25) * (1.1 - d * 0.25), a: r.range(0, 3.14), col: vary(r, sc(col, [r.range(0.9, 1.15), 1, 1]), 0.12), ph: r.next() };
  });
  const emit = (m: Mesh, lod: number) => tufts.forEach((t, i) => {
    if (i % [1, 2, 4][lod]) return;
    const s = t.s * pick(lod, 1, 1.3, 1.8), cards = pick(lod, 3, 2, 2), cl = shrub ? C.shrub : lod ? C.tuftFar : silver ? C.stripe : i % 2 ? C.tuft : C.tuftDense;
    m.use(t.col, LEAF, t.ph);
    for (let c = 0; c < cards; c++) {
      const a = t.a + (c / cards) * 3.1416, side = mul(hz(a), s * (shrub ? 0.75 : 0.7)), lean = mul(hz(a + 1.57), s * 0.25 * (c % 2 ? 1 : -1));
      const top = add(madd(t.p, UP, s * (shrub ? 1.2 : 1.05)), lean);
      m.strip([t.p, top], [side, side], [norm([side[2], s * 1.5, -side[0]]), norm([-side[2], s * 2, side[0]])], cl, [0, 0.15]);
    }
  });
  return { emit, top: H, density: 1.5 };
}

/** A mesh that shifts and scales what is drawn into it, for clumps of several stems. */
class Shifted extends Mesh {
  constructor(private to: Mesh, private o: V3, private k: number, private a: number) { super(); }
  override v(p: V3, n: V3, u: number, w: number, sway = 0, gain = 1) {
    const c = Math.cos(this.a), s = Math.sin(this.a), t = this.to;
    t.col = this.col; t.kind = this.kind; t.phase = this.phase; t.crown = this.crown;
    t.v([this.o[0] + (p[0] * c - p[2] * s) * this.k, this.o[1] + p[1] * this.k, this.o[2] + (p[0] * s + p[2] * c) * this.k], [n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c], u, w, sway, gain);
  }
}

/** Several stems of one feather palm from a shared foot. */
function stems(F: FeatherSpec, r: Rng, count: number, spread: number): Grown {
  const parts = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 6.283 + r.gauss() * 0.3, k = i ? r.range(0.55, 0.88) : 1;
    return { g: feather({ ...F, H: F.H * k, L: F.L * lerp(1, k, 0.6) }, r.fork(i)), o: mul(hz(a), i ? spread : spread * 0.3), a };
  });
  return { top: F.H * 0.6, density: 1.2, emit: (m, lod, lean) => parts.forEach((q, i) => { if (lod < 2 || i < 3) q.g.emit(new Shifted(m, q.o, 1, q.a), lod, lean); }) };
}

/** Traveller's palm: one flat fan of paddle leaves in the X-Y plane. */
function traveller(r: Rng): Grown {
  const H = 2.8 * r.range(0.9, 1.1), n = 25 + r.int(5), col = vary(r, [0.05, 0.088, 0.04], 0.06), c: V3 = [0, H + 1.2, 0];
  const leaves = Array.from({ length: n }, (_, i) => {
    const f = (i / (n - 1)) * 2 - 1, age = Math.abs(f), a = f * 1.45 + r.gauss() * 0.03;
    const o: V3 = [f * 0.18, H - age * 0.7, (i % 2 ? 0.06 : -0.06)];
    const d: V3 = norm([Math.sin(a), Math.cos(a), r.gauss() * 0.1]);
    const reach = lerp(2.0, 1.4, age) * r.range(0.9, 1.1), L = lerp(2.5, 2.2, age) * r.range(0.9, 1.1);
    const at = madd(o, d, reach), twist = r.gauss() * 0.4 + (i % 2 ? 0.4 : -0.4);
    const side = norm(rotate(norm(cross(d, [0, 0, 1])), d, twist));
    const old = age > 0.85 && r.chance(0.5);
    return { o, at, d, side, L, age, f, cell: age > 0.3 || r.chance(0.5) ? 1 : 0, phase: r.next(), col: old ? mix(col, [0.13, 0.1, 0.05], 0.35) : vary(r, sc(col, mix([1.15, 1.12, 0.9], [0.9, 0.92, 1], age)), 0.12), sag: lerp(0.03, 0.4, age) * r.range(0.7, 1.3) };
  });
  const emit = (m: Mesh, lod: number) => {
    m.use([0.09, 0.085, 0.075], COCO, 0, 0);
    m.tube([[0, -0.4, 0], [0, H * 0.5, 0], [0, H - 0.5, 0]], [0.2, 0.16, 0.17], pick(lod, 8, 6, 4), () => 0, 2);
    m.use([0.07, 0.085, 0.05], STALK, 0, 0.6);
    // The flattened stack of leaf bases.
    m.grid(pick(lod, 8, 6, 4), 2, (i, j) => {
      const k = pick(lod, 8, 6, 4), a = (i / k) * 6.2832, w = [0.17, 0.5, 0.3][j], y = [H - 1.0, H - 0.3, H + 0.2][j];
      m.v([Math.cos(a) * w, y, Math.sin(a) * 0.17], norm([Math.cos(a), 0.1, Math.sin(a)]), 0, 0);
    });
    leaves.forEach((l, i) => {
      if (lod === 2 && i % 3 === 2) return;
      if (lod < 2) { m.use(mix([0.08, 0.1, 0.05], l.col, 0.3), STALK, l.phase); m.tube([l.o, l.at], [0.07, 0.035], 3, (t) => t * 0.15); }
      m.use(l.col, LEAF2, l.phase);
      const rows = pick(lod, 4, 2, 1), W = l.L * 0.2 * (lod === 2 ? 1.3 : 1), face = norm(cross(l.side, l.d));
      const P = range(rows).map((t) => madd(madd(l.at, l.d, t * l.L * 1.12), UP, -l.sag * t * t * l.L));
      const nrm = (p: V3, s: number) => norm(madd(blend(norm(madd(face, l.side, s * 0.5)), norm(sub(p, c)), 0.4), UP, 0.1));
      const cl = C2.paddle[l.cell];
      if (lod === 0) m.grid(2, rows, (s, j) => {
        const q = s - 1, p = madd(madd(P[j], l.side, q * W), face, Math.abs(q) * W * 0.45);
        m.v(p, nrm(p, -q), lerp(cl[0], cl[2], s / 2), lerp(cl[1], cl[3], j / rows), 0.15 + 0.4 * (j / rows), q ? 1 : 0.9);
      });
      else m.strip(P, P.map(() => mul(l.side, W)), P.map((p) => nrm(p, 0)), cl, P.map((_, j) => 0.15 + 0.4 * (j / rows)));
    });
  };
  return { emit, top: H, density: 1.4 };
}

/** A free-standing clump of lady palm, its canes bare below and crowned with fans. */
function clump(r: Rng): Grown {
  const H = 2.5, col = vary(r, [0.034, 0.066, 0.028], 0.06), n = 30;
  const canes = Array.from({ length: n }, (_, i) => {
    const a = i * GOLD + r.gauss() * 0.2, d = Math.sqrt((i + 0.5) / n), h = H * lerp(1.05, 0.62, d) * r.range(0.88, 1.1);
    const foot = madd([0, -0.1, 0], hz(a), d * 0.45), top = madd([0, h, 0], hz(a), 0.2 + d * 0.75), ph = r.next(), tone = vary(r, col, 0.1);
    const leaves = Array.from({ length: 8 }, (_, j) => {
      const t = 1 - j * 0.065 - r.range(0, 0.03), b = a + (j % 2 ? 1 : -1) * r.range(0.2, 1.8);
      const g = dir(b, lerp(0.75, -0.15, j / 7) + r.gauss() * 0.15), side = norm(cross(g, norm(madd(UP, r.dir(), 0.5))));
      return { at: madd(mix(foot, top, t), hz(b), 0.12), g, side, s: r.range(0.42, 0.56), col: vary(r, sc(tone, mix([1.25, 1.2, 1.0], [0.7, 0.75, 0.9], j / 7)), 0.18), cell: r.int(3), ph: (ph + r.range(0, 0.15)) % 1 };
    });
    return { foot, top, leaves, ph, a, tone };
  });
  const emit = (m: Mesh, lod: number) => {
    if (lod) for (let i = 0; i < 3; i++) {
      const a = i * 1.047 + 0.3, side = hz(a), s = lod === 2 ? 2.9 : 2.3, N: V3 = norm([side[2], 1, -side[0]]);
      m.use(mul(col, lod === 2 ? 0.85 : 0.5), LEAF, i / 3);
      m.strip([[0, 0.6, 0], [0, 0.6 + s * 0.85, 0]], [mul(side, s / 2), mul(side, s / 2)], [N, N], C.mass, [0.05, 0.1]);
    }
    canes.forEach((c, i) => {
      if (lod === 2 ? i % 4 : lod === 1 && i % 2) return;
      m.use([0.075, 0.065, 0.045], PLAIN, c.ph, 0); m.tube([c.foot, c.top], [lod ? 0.025 : 0.018, 0.014], 3, () => 0, 1, (t) => t);
      if (lod === 2) return;
      c.leaves.forEach((l, j) => {
        if (lod === 1 && j % 2) return;
        const s = l.s * (lod ? 1.35 : 1), rows = lod ? 1 : 2;
        m.use(l.col, LEAF, l.ph);
        const P = range(rows).map((a) => madd(madd(l.at, l.g, (a - 0.2) * s), UP, -0.3 * s * a * a));
        const own = norm(cross(l.side, l.g));
        m.strip(P, P.map(() => mul(l.side, s / 2)), P.map((p) => norm(madd(blend(own, norm([p[0], p[1] - 0.8, p[2]]), 0.45), UP, 0.15))), C.lady[l.cell], P.map((_, k) => 0.1 + 0.2 * (k / rows)));
      });
    });
  };
  return { emit, top: H, density: 1.2 };
}

/** Song of India: a loose column of leafy stems, yellow-green at the tips. */
function dracaena(r: Rng): Grown {
  const H = 3.2, col = vary(r, [0.055, 0.09, 0.03], 0.08), n = 10;
  const lobes = Array.from({ length: n }, (_, i) => {
    const a = i * GOLD, d = i ? lerp(0.4, 0.9, i / n) * r.range(0.85, 1.15) : 0, h = i ? H * lerp(0.9, 0.4, i / n) * r.range(0.9, 1.1) : H * 0.95;
    const c = madd([0, h - 0.4, 0], hz(a), d), ph = r.next(), tone = vary(r, sc(col, [r.range(0.9, 1.2), 1, r.range(0.85, 1.1)]), 0.1);
    const sprays = Array.from({ length: 9 }, (_, j) => {
      const b = j * GOLD + a, e = r.range(-0.3, 1.3);
      return { g: dir(b, e), s: r.range(0.7, 0.95), cell: r.int(2), roll: r.gauss() * 0.6, col: vary(r, sc(tone, mix([0.8, 0.9, 1], [1.3, 1.15, 0.85], clamp01(e))), 0.1), ph: (ph + r.range(0, 0.2)) % 1 };
    });
    return { c, foot: madd([0, -0.1, 0], hz(a), d * 0.3), ph, tone, sprays, a };
  });
  const emit = (m: Mesh, lod: number) => {
    lobes.forEach((l, i) => {
      if (lod === 2 && i % 2) return;
      if (lod < 2) { m.use([0.09, 0.08, 0.06], PLAIN, l.ph, 0); m.tube([l.foot, l.c], [0.04, 0.025], 3, () => 0, 1, (t) => t); }
      const out = norm([l.c[0], l.c[1] - 1.2, l.c[2]]);
      const cards = pick(lod, 2, 2, 2), s = pick(lod, 1.3, 1.6, 2.1);
      for (let k = 0; k < cards; k++) {
        const side = hz(l.a + 1.57 + k * 1.57), N = norm(madd(out, UP, 0.4));
        m.use(mul(l.tone, lod ? 1 : 0.6), LEAF2, l.ph);
        m.strip([madd(l.c, UP, -s * 0.5), madd(l.c, UP, s * 0.5)], [mul(side, s / 2), mul(side, s / 2)], [N, N], C2.mass, [0.05, 0.1]);
      }
      if (lod === 2) return;
      l.sprays.forEach((q, j) => {
        if (lod && j % 3) return;
        const S = q.s * (lod ? 1.3 : 1), side = rotate(norm(cross(q.g, Math.abs(q.g[1]) > 0.95 ? [1, 0, 0] : UP)), q.g, q.roll), own = norm(cross(side, q.g));
        const o = madd(l.c, q.g, -0.15), P = [o, madd(madd(o, q.g, S), UP, 0.15)];
        m.use(q.col, LEAF2, q.ph);
        m.strip(P, [mul(side, S / 2), mul(side, S / 2)], P.map((p) => norm(madd(blend(own, norm(sub(p, [0, 1, 0])), 0.55), UP, 0.15))), C2.spray[q.cell], [0.05, 0.25]);
      });
    });
  };
  return { emit, top: H, density: 1.4 };
}

/** A drift of bromeliads and cordyline, about 2.4 m across, with warm red and gold hearts. */
function bromeliad(r: Rng, red: boolean): Grown {
  const H = red ? 0.9 : 0.6, n = red ? 7 : 10;
  const pal: V3[] = red ? [[0.12, 0.04, 0.045], [0.09, 0.045, 0.04], [0.12, 0.06, 0.04]] : [[0.12, 0.12, 0.03], [0.15, 0.08, 0.03], [0.085, 0.115, 0.035], [0.14, 0.065, 0.04]];
  const base = r.pick(pal);
  const tufts = Array.from({ length: n }, (_, i) => {
    const a = i * GOLD, d = Math.sqrt((i + 0.3) / n) * 1.05;
    return { p: [Math.cos(a) * d * 1.1, -0.03, Math.sin(a) * d * 0.85] as V3, s: H * r.range(0.8, 1.25) * (1.15 - d * 0.3), a: r.range(0, 3.14), col: vary(r, r.chance(0.65) ? base : r.pick(pal), 0.1), ph: r.next(), cell: red ? 1 : r.int(2) };
  });
  const emit = (m: Mesh, lod: number) => tufts.forEach((t, i) => {
    if (i % [1, 2, 4][lod]) return;
    const s = t.s * pick(lod, 1, 1.25, 1.7), cards = pick(lod, 3, 2, 2);
    m.use(t.col, WARM2, t.ph);
    for (let c = 0; c < cards; c++) {
      const a = t.a + (c / cards) * 3.1416, side = mul(hz(a), s * (red ? 0.55 : 0.7)), lean = mul(hz(a + 1.57), s * 0.2 * (c % 2 ? 1 : -1));
      m.strip([t.p, add(madd(t.p, UP, s * 1.05), lean)], [side, side], [norm([side[2], s * 1.2, -side[0]]), norm([-side[2], s * 1.6, side[0]])], C2.rosette[t.cell], [0, 0.12]);
    }
  });
  return { emit, top: H, density: 1.3 };
}

/** A drift of ferns about 2.4 m across, each a rosette of arching fronds. */
function fern(r: Rng): Grown {
  const H = 0.7, col = vary(r, [0.052, 0.092, 0.028], 0.08);
  const plants = Array.from({ length: 8 }, (_, i) => {
    const a = i * GOLD, d = Math.sqrt((i + 0.3) / 8) * 1.05;
    const spec: FeatherSpec = { H: 0.08, R: 0.04, n: 11, L: H * 1.4 * r.range(0.85, 1.15), e0: [1.4, 0.8], e1: [0.3, -0.6], span: 0.24, col: vary(r, sc(col, [r.range(0.9, 1.2), 1, 1]), 0.1), aged: [1.1, 1.02, 0.95], bark: [0.06, 0.05, 0.04], rachis: col, grav: 0.3, stiff: true, core: 0.05, t0: 0.05, dih: 0.2, rootless: true };
    return { g: feather(spec, r.fork(i)), o: [Math.cos(a) * d * 1.1, -0.05, Math.sin(a) * d * 0.85] as V3, a };
  });
  return { top: H, density: 1.2, emit: (m, lod, lean) => plants.forEach((q, i) => { if (i % [1, 2, 3][lod] === 0) q.g.emit(new Shifted(m, q.o, pick(lod, 1, 1.25, 1.5), q.a), Math.max(1, lod), lean); }) };
}

/** A stand of waterside reeds about 2.6 m across. */
function reed(r: Rng): Grown {
  const H = 1.5, col = vary(r, [0.075, 0.1, 0.04], 0.08);
  const tufts = Array.from({ length: 11 }, (_, i) => {
    const a = i * GOLD, d = Math.sqrt((i + 0.3) / 11) * 1.1;
    return { p: [Math.cos(a) * d * 1.2, -0.1, Math.sin(a) * d * 0.8] as V3, s: H * r.range(0.8, 1.2) * (1.1 - d * 0.3), a: r.range(0, 3.14), col: vary(r, sc(col, [r.range(0.9, 1.2), 1, 1]), 0.12), ph: r.next() };
  });
  const emit = (m: Mesh, lod: number) => tufts.forEach((t, i) => {
    if (i % [1, 2, 3][lod]) return;
    const s = t.s * pick(lod, 1, 1.1, 1.2), cards = pick(lod, 3, 2, 2), wide = pick(lod, 0.5, 0.65, 0.8);
    m.use(t.col, LEAF2, t.ph);
    for (let c = 0; c < cards; c++) {
      const a = t.a + (c / cards) * 3.1416, side = mul(hz(a), s * wide), lean = mul(hz(a + 1.57), s * 0.15 * (c % 2 ? 1 : -1));
      m.strip([t.p, add(madd(t.p, UP, s), lean)], [side, side], [norm([side[2], s * 1.2, -side[0]]), norm([-side[2], s * 1.6, side[0]])], C2.reed, [0, 0.3]);
    }
  });
  return { emit, top: H, density: 1.2 };
}

const SILVER: FanSpec = { H: 6.2, R: 0.32, flare: 0.75, n: 24, stalk: 1.75, blade: 1.5, e: [1.4, -0.5], col: [0.1, 0.13, 0.12], bark: [0.065, 0.058, 0.05], petiole: [0.12, 0.13, 0.105], kind: WAXY, droop: 0.5, cup: 0.55, boots: 12, moss: true };

const KING: FeatherSpec = { H: 10.5, R: 0.16, n: 16, L: 4.1, e0: [1.3, 0.15], e1: [-0.3, -1.45], span: 0.27, col: [0.06, 0.1, 0.036], aged: [1.1, 1.04, 0.9], bark: [0.11, 0.105, 0.098], rachis: [0.1, 0.12, 0.045], grav: 0.45, bare: true, shaft: [0.07, 0.12, 0.04], core: 0.3, t0: 0.1, count: 32 };

function plan(kind: Kind, r: Rng): Grown {
  switch (kind) {
    case 'bismarck': return fanPalm(SILVER, r);
    case 'young': return fanPalm({ ...SILVER, H: 2.4, R: 0.3, flare: 0.3, n: 20, stalk: 1.5, blade: 1.4, e: [1.4, -0.1], boots: 18, moss: false, bark: [0.08, 0.07, 0.06] }, r);
    // The fuller, stiffer crowns of the closed Silver Garden grove.
    case 'grove': return fanPalm({ ...SILVER, H: 6.6, R: 0.34, n: 30, stalk: 2.1, blade: 1.8, e: [1.35, -0.6], col: [0.1, 0.13, 0.13], droop: 0.25, cup: 0.45, curve: 1, drop: 1, twist: 0.6, lift: 0.1 }, r);
    case 'groveyoung': return fanPalm({ ...SILVER, H: 2.6, R: 0.3, flare: 0.3, n: 24, stalk: 1.6, blade: 1.55, e: [1.4, -0.15], boots: 18, moss: false, bark: [0.08, 0.07, 0.06], droop: 0.35 }, r);
    case 'ribbon': return fanPalm({ H: 7.5, R: 0.2, flare: 0.5, n: 26, stalk: 1.4, blade: 1.35, e: [1.35, -0.55], col: [0.055, 0.095, 0.038], bark: [0.08, 0.076, 0.07], petiole: [0.08, 0.1, 0.045], kind: LEAF, droop: 0.55, cup: 0.5, boots: 0, ribbon: true }, r);
    case 'coconut': return feather({ H: 6.8, R: 0.15, n: 22, L: 4.3, e0: [1.35, 0.15], e1: [0.05, -1.5], span: 0.27, col: [0.075, 0.105, 0.034], aged: [1.2, 1.05, 0.85], bark: [0.1, 0.094, 0.085], rachis: [0.12, 0.12, 0.045], grav: 0.6 }, r);
    case 'cycad': return feather({ H: 0.6, R: 0.17, n: 30, L: 1.3, e0: [1.3, 0.15], e1: [0.8, -0.3], span: 0.2, col: [0.045, 0.08, 0.03], aged: [1.12, 1.04, 0.95], bark: [0.09, 0.075, 0.06], rachis: [0.08, 0.1, 0.04], grav: 0.05, stiff: true }, r);
    case 'king': return feather(KING, r);
    // The king palm on a lengthened trunk, whose crownshaft stays short and muted.
    case 'alexandra': return feather({ ...KING, shaft: [0.052, 0.072, 0.036], shaftLen: 0.3 }, r);
    case 'date': return feather({ H: 7, R: 0.24, n: 34, L: 4.2, e0: [1.35, -0.1], e1: [0.2, -1.35], span: 0.2, col: [0.06, 0.092, 0.042], aged: [1.15, 1.04, 0.9], bark: [0.085, 0.072, 0.06], rachis: [0.12, 0.11, 0.05], grav: 0.3, bare: true, trunk: BOOTS, core: 0.8, t0: 0.14, count: 24, dih: 0.3, plume: 0.25, far: C2.date, stubs: 16 }, r);
    case 'sago': return feather({ H: 1.5, R: 0.24, n: 40, L: 2.1, e0: [1.35, 0.2], e1: [0.7, -0.45], span: 0.19, col: [0.038, 0.07, 0.03], aged: [1.12, 1.04, 0.95], bark: [0.09, 0.075, 0.06], rachis: [0.08, 0.1, 0.04], grav: 0.05, stiff: true, core: 0.4 }, r);
    case 'cane': return stems({ H: 5.0, R: 0.06, n: 7, L: 2.6, e0: [1.3, 0.5], e1: [-0.1, -1.2], span: 0.25, col: [0.075, 0.11, 0.035], aged: [1.15, 1.05, 0.85], bark: [0.13, 0.12, 0.05], rachis: [0.14, 0.13, 0.04], grav: 0.5, bare: true, shaft: [0.12, 0.13, 0.04], core: 0.2, t0: 0.1, card: C2.king }, r, 5, 0.8);
    case 'traveller': return traveller(r);
    case 'lowfan': return fanPalm({ H: 2.3, R: 0.2, flare: 0.3, n: 20, stalk: 1.0, blade: 1.05, e: [1.35, -0.2], col: [0.06, 0.1, 0.04], bark: [0.08, 0.07, 0.06], petiole: [0.08, 0.1, 0.045], kind: LEAF, droop: 0.5, cup: 0.5, boots: 0, ribbon: true }, r);
    case 'clump': return clump(r);
    case 'dracaena': return dracaena(r);
    case 'bromeliad': return bromeliad(r, false);
    case 'cordyline': return bromeliad(r, true);
    case 'oil': return feather({ H: 5.6, R: 0.36, n: 34, L: 4.6, e0: [1.35, -0.15], e1: [0.1, -1.4], span: 0.24, col: [0.05, 0.088, 0.034], aged: [1.15, 1.04, 0.9], bark: [0.08, 0.07, 0.058], rachis: [0.1, 0.11, 0.045], grav: 0.4, bare: true, trunk: BOOTS, core: 1.0, t0: 0.18, count: 26, dih: 0.25, plume: 0.35, far: C2.date, stubs: 20 }, r);
    case 'areca': return feather({ H: 9.5, R: 0.12, n: 14, L: 3.2, e0: [1.3, 0.2], e1: [-0.25, -1.4], span: 0.28, col: [0.062, 0.102, 0.036], aged: [1.1, 1.04, 0.9], bark: [0.1, 0.096, 0.088], rachis: [0.1, 0.12, 0.045], grav: 0.5, bare: true, shaft: [0.055, 0.078, 0.037], core: 0.2, t0: 0.08, count: 26 }, r);
    case 'fern': return fern(r);
    case 'reed': return reed(r);
    case 'lady': return lady(r);
    case 'strap': case 'silverstrap': case 'shrub': return patch(kind, r);
    default: { const never: never = kind; throw new Error(`unknown plant ${String(never)}`); }
  }
}

/** Trace how much light reaches each vertex from the sky, from below and from four sides. */
function occlude(lods: Float32Array[], density: number) {
  const src = lods[0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let o = 0; o < src.length; o += VF) if (isLeaf(src[o + 11])) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], src[o + a]); hi[a] = Math.max(hi[a], src[o + a]); }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cs = ext / 22, N = 24;
  const o0 = lo.map((v) => v - cs), G = new Float32Array(N * N * N);
  const idx = (x: number, y: number, z: number) => { const i = Math.floor((x - o0[0]) / cs), j = Math.floor((y - o0[1]) / cs), k = Math.floor((z - o0[2]) / cs); return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : (j * N + k) * N + i; };
  for (let o = 0; o < src.length; o += VF * 4) {
    if (!isLeaf(src[o + 11])) continue;
    const A = [src[o], src[o + 1], src[o + 2]] as V3, B = sub([src[o + VF], src[o + VF + 1], src[o + VF + 2]], A), D = sub([src[o + 2 * VF], src[o + 2 * VF + 1], src[o + 2 * VF + 2]], A);
    const area = Math.hypot(...cross(B, D)), steps = Math.min(6, Math.max(1, Math.ceil(Math.max(Math.hypot(...B), Math.hypot(...D)) / cs)));
    const w = (area * 0.5 * density) / (steps * steps) / (cs * cs * cs);
    for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) { const p = madd(madd(A, B, (i + 0.5) / steps), D, (j + 0.5) / steps), q = idx(p[0], p[1], p[2]); if (q >= 0) G[q] += w; }
  }
  const trace = (x: number, y: number, z: number, d: V3) => {
    let s = 0;
    for (let i = 1; i < 16; i++) { const t = i * cs * 1.2, q = idx(x + d[0] * t, y + d[1] * t, z + d[2] * t); if (q >= 0) s += G[q] * cs * 1.2; else if (i > 3 && (y + d[1] * t > hi[1] || y + d[1] * t < lo[1])) break; }
    return s;
  };
  const sky: V3[] = [[0, 1, 0], norm([0.8, 0.7, 0]), norm([-0.8, 0.7, 0]), norm([0, 0.7, 0.8]), norm([0, 0.7, -0.8])];
  const sides: V3[] = [norm([1, -0.8, 0]), norm([-1, -0.8, 0]), norm([0, -0.8, 1]), norm([0, -0.8, -1])];
  // Cache per voxel.
  const cache = new Map<number, number[]>();
  const at = (x: number, y: number, z: number) => {
    const key = ((Math.floor(x / cs) + 512) * 1024 + Math.floor(y / cs) + 512) * 1024 + Math.floor(z / cs) + 512;
    let v = cache.get(key);
    if (!v) {
      const cx = (Math.floor(x / cs) + 0.5) * cs, cy = (Math.floor(y / cs) + 0.5) * cs, cz = (Math.floor(z / cs) + 0.5) * cs;
      let s = 0; for (const d of sky) s += Math.exp(-trace(cx, cy, cz, d) * 0.9);
      v = [s / sky.length, Math.exp(-trace(cx, cy, cz, [0, -1, 0]) * 0.8), ...sides.map((d) => Math.exp(-trace(cx, cy, cz, d) * 0.8))];
      cache.set(key, v);
    }
    return v;
  };
  for (const d of lods) for (let o = 0; o < d.length; o += VF) {
    const v = at(d[o] + d[o + 3] * cs * 0.5, d[o + 1] + d[o + 4] * cs * 0.5, d[o + 2] + d[o + 5] * cs * 0.5);
    for (let a = 0; a < 6; a++) d[o + 15 + a] = v[a];
  }
}

/** Kinds that have leaner levels of detail. */
export const LEAN_KINDS: ReadonlySet<Kind> = new Set<Kind>(['coconut', 'king', 'alexandra', 'date', 'areca', 'oil', 'cane', 'fern', 'grove', 'groveyoung']);

/** With `lean`, the farther levels shed hidden or hairline triangles and a fourth level holds the nearest one lightened for the middle distance. */
export function grow(kind: Kind, variant: number, lean = false): Model {
  const g = plan(kind, new Rng(`stand/${kind === 'alexandra' ? 'king' : kind === 'grove' || kind === 'groveyoung' ? 'silver' : kind}/${variant}`));
  const emit = (l: number, k = 0) => { const m = new Mesh(); g.emit(m, l, k); return m.d.slice(0, m.n * VF); };
  const lods = [0, 1, 2].map((l) => emit(l));
  const light = lean && LEAN_KINDS.has(kind) ? [emit(1, 1), emit(2, 1), emit(0, 2)] : [];
  occlude([...lods, ...light], g.density);
  const d = lods[0], ys: number[] = [], rs: number[] = [];
  for (let o = 0; o < d.length; o += VF * 3) if (isLeaf(d[o + 11])) { ys.push(d[o + 1]); rs.push(Math.hypot(d[o], d[o + 2])); }
  ys.sort((a, b) => a - b); rs.sort((a, b) => a - b);
  const q = (a: number[], f: number) => a[Math.floor(f * (a.length - 1))];
  const clear = Math.max(0, q(ys, 0.04)), height = q(ys, 0.99);
  return { kind, top: g.top, height, clear, radius: q(rs, 0.97), centre: (clear + height) / 2, lods: !light.length ? lods : kind === 'fern' ? [light[2], light[0], light[1]] : [lods[0], ...light] };
}
