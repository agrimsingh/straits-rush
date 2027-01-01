import { Rng, cross, dot, madd, mix, norm, rotate, sub, type Surf, type V3 } from '../../core/build';
import type { AtlasLookup, PlantLod } from '../../core/model';
import { Spine } from './frond';
import { GOLD, Kit, UP, horiz, lerp, sstep, tintVar } from './mesh';

// ---------------------------------------------------------------- Ravenala
interface Paddle { side: number; age: number; P: V3[]; vEnd: number; split: number; W: number; roll0: number; roll1: number; cell: string; ph: number; tint: V3; flip: boolean; cup: number; wave: number }
export interface Traveller { base: number; vh: number; paddles: Paddle[]; bracts: { at: V3; side: number }[] }

export function growTraveller(v: number): Traveller {
  const r = new Rng('trav' + v);
  // Total fan opening about 125 degrees.
  const base = v ? 2.2 : 1.6, vh = v ? 2.1 : 2.4, n = v ? 19 : 21, spread = 1.0;
  const paddles: Paddle[] = [];
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, age = i / (n - 1);
    const th = lerp(0.03, spread, age) + r.gauss() * 0.045;
    const rank = Math.floor(i / 2), front = rank % 2 ? 1 : -1;
    // Sheaths stack along the axis and cross the midline, weaving the V.
    const o: V3 = [-side * lerp(0.08, 0.16, age), base + vh * (1 - age) * 0.7, lerp(0.03, 0.1, age) * front * (rank % 3 === 2 ? 0.75 : 1) * side];
    const total = (7.9 - base) * lerp(1, 0.84, age);
    const L = total - vh * (1 - age) * 0.7;
    const bl = lerp(2.6, 2.5, age) * r.range(0.94, 1.06) * (i < 1 ? 0.85 : 1) * (v ? 0.95 : 1);
    const Lt = L - r.range(0, 0.45) * (i % 3 === 1 ? 0 : 1);
    const split = 1 - bl / Lt, vEnd = Math.min(split - 0.1, (vh * lerp(0.35, 0.75, age)) / Lt);
    const droop = lerp(0.05, 0.7, age) * r.range(0.8, 1.2);
    const zd = front * side * 0.08 + r.gauss() * 0.03;
    const P: V3[] = [o];
    const N = 24;
    for (let q = 0; q < N; q++) {
      const t = (q + 0.5) / N;
      let a = t < vEnd ? lerp(0.55 + th * 0.6, th, (t / vEnd) ** 1.2) : th;
      if (t > split) a += ((t - split) / (1 - split)) ** 1.3 * droop;
      P.push(madd(P[q], norm([side * Math.sin(a), Math.cos(a), t < vEnd ? -P[q][2] * 0.25 : zd]), Lt / N));
    }
    const rollS = r.chance(0.5) ? 1 : -1;
    // roll 0 = blade width along Z, 1.57 = inside the fan plane.
    const roll1 = rollS * (r.range(1.05, 1.4) - (i % 3 === 2 ? 0.35 : 0)), roll0 = rollS * lerp(0.7, 1.05, r.next());
    const cell = age > 0.8 || r.chance(0.08) ? 'paddle2' : r.chance(0.3) ? 'paddle1' : 'paddle0';
    paddles.push({ side, age, P, vEnd, split, W: 1.08 * r.range(0.95, 1.08) * (i < 2 ? 0.7 : 1), roll0, roll1, cell, ph: r.next(), flip: r.chance(0.5), cup: r.range(0.35, 0.6), wave: r.range(0, 6),
      tint: tintVar(r, mix([0.95, 1.02, 1.0], [1.05, 0.97, 0.88], sstep(0.5, 1, age)), 0.06) });
  }
  const bracts = (v ? [1] : [1, -1]).map((side, i) => ({ at: [side * 0.45, base + vh * (0.95 - i * 0.08), i ? -0.12 : 0.12] as V3, side }));
  return { base, vh, paddles, bracts };
}

const along = (P: V3[], t: number): V3 => { const x = Math.max(0, Math.min(1, t)) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)); return mix(P[i], P[i + 1], x - i); };

export function travellerLod(T: Traveller, lod: number, atlas: AtlasLookup): PlantLod {
  const k = new Kit(lod, atlas);
  k.H = 8; k.C = [0, T.base, 0]; k.upBias = 0.5;
  const sides = k.pick(10, 6, 4), segs = k.pick(4, 2, 1);
  const pts: V3[] = [[0, -0.3, 0]], rad = [0.27];
  for (let i = 0; i <= segs; i++) { const f = i / segs, y = f * (T.base + 0.3); pts.push([0, y, 0]); rad.push(0.18 * (1 + 0.35 * Math.exp(-y * 3))); }
  k.tube('ringed', pts, rad, { sides, tint: [1.0, 0.88, 0.8], wob: 0.04 });
  // Flattened wedge filling the inside of the woven V.
  const ws = k.pick(4, 3, 2), wp: V3[] = [], wr: number[] = [];
  for (let i = 0; i <= ws; i++) { const f = i / ws; wp.push([0, lerp(T.base - 0.2, T.base + T.vh * (lod === 2 ? 0.85 : 0.75), f), 0]); wr.push(lerp(0.1, lod === 2 ? 0.9 : 0.3, f) * (f > 0.9 ? (lod === 2 ? 0.9 : 0.5) : 1)); }
  k.tube('skin', wp, wr, { sides: k.pick(8, 6, 6), ref: [1, 0, 0], sx: 1, sz: 0.2 - (lod === 2 ? 0.05 : 0), stretchV: 10, tint: [0.26, 0.31, 0.14], ao: () => 0.5 });
  const nS = (p: V3, fn: V3, sg: number) => {
    // Both faces of the fan need a usable normal: lean it up and outward.
    const f = fn[1] < 0 ? ([-fn[0], -fn[1], -fn[2]] as V3) : fn;
    const out = norm([p[0], (p[1] - k.C[1]) * 0.6 + 1.0, sg * 1.6 + p[2] * 2]);
    return norm(mix(f, out, 0.55));
  };
  T.paddles.forEach((pd, i) => {
    const wide = pd.W;
    const osc = (t: number) => sstep(pd.vEnd * 0.6, 1, t) ** 2;
    const wb = (p: V3, t: number) => k.bend(p) + osc(t) * 0.2;
    const end = pd.split + (lod === 0 ? 0.05 : 0.02);
    const ts = lod === 0 ? [-0.04, 0, pd.vEnd * 0.3, pd.vEnd * 0.65, pd.vEnd, lerp(pd.vEnd, end, 0.5), end] : lod === 1 ? [0, pd.vEnd * 0.5, pd.vEnd, end] : [pd.vEnd * 0.3, pd.vEnd, end];
    const sh = lerp(0.13, 0.17, pd.age);
    const rr = (t: number) => (t < 0 ? 0.07 : t <= pd.vEnd ? lerp(sh, 0.075, sstep(0.15, 1, t / pd.vEnd)) : lerp(0.065, 0.04, (t - pd.vEnd) / (end - pd.vEnd)));
    const sp = ts.map((t): V3 => (t < 0 ? [0, pd.P[0][1] - 0.4, 0] : along(pd.P, t)));
    const tAt = (f: number) => Math.min(1, f * end);
    const fresh = mix([0.4, 0.5, 0.18], [0.48, 0.42, 0.17], sstep(0.3, 1, pd.age)), stem: V3 = mix([0.32, 0.42, 0.24], [0.34, 0.39, 0.23], pd.age);
    k.tube('skin', sp, ts.map((t) => rr(t) * (lod === 2 ? 1.15 : 1)), { sides: k.pick(6, 4, 3), ref: [0, 0, 1], sx: 0.8, sz: 1.25, stretchV: 10,
      tint: (f) => mix(mix([0.3, 0.25, 0.15], fresh, sstep(0, pd.vEnd * 0.8, tAt(f))), stem, sstep(pd.vEnd * 0.5, pd.vEnd * 1.1, tAt(f))), ao: (f) => lerp(0.75, 1, sstep(0, pd.vEnd, tAt(f))),
      wind: (f, p) => ({ phase: pd.ph, osc: osc(tAt(f)), bend: wb(p, tAt(f)) }) });
    const rows = k.pick(6, 3, 2), cols = k.pick(4, 2, 2);
    const c = k.cell(pd.cell);
    const fr = Array.from({ length: rows + 1 }, (_, q) => {
      const b = q / rows, t = lerp(pd.split, 1, b);
      const p = along(pd.P, t), d = norm(sub(along(pd.P, t + 0.04), along(pd.P, t - 0.04)));
      const S = rotate(norm(madd([0, 0, 1], d, -d[2])), d, lerp(pd.roll0, pd.roll1, b));
      const N = cross(S, d);
      return { p, S, N: dot(N, UP) < 0 ? ([-N[0], -N[1], -N[2]] as V3) : N, t };
    });
    const sag = 0.06 + pd.age * 0.12;
    k.patch(c, cols, rows, (a, b) => {
      const f = fr[Math.round(b * rows)], x = a * 2 - 1, ax = Math.abs(x);
      let p = madd(f.p, f.S, x * wide * 0.5);
      p = madd(p, f.N, pd.cup * wide * 0.5 * ax * ax * 1.4 + pd.cup * 0.2 * ax - ax * ax * 0.1 + Math.sin(b * 9 + pd.wave + x) * 0.025 * ax);
      return [p[0], p[1] - ax * ax * sag, p[2]];
    }, (a, b) => [pd.flip ? 1 - a : a, b], (p, fn, a) => nS(p, fn, a - 0.5 + (i % 4 < 2 ? 0.3 : -0.3)),
    (p, a, b): Surf => {
      const t = fr[Math.round(b * rows)].t, ax = Math.abs(a * 2 - 1), dim = lerp(0.8, 1, sstep(0, 0.5, b));
      return { tint: [pd.tint[0] * dim, pd.tint[1] * dim, pd.tint[2] * dim], ao: lerp(0.6, 1, b), bend: wb(p, t), phase: pd.ph, flutter: ax * 0.7, osc: Math.min(1, osc(t) + ax * 0.05) };
    });
  });
  if (lod < 2) for (const b of T.bracts) {
    k.card('bract', b.at, norm([b.side * 0.75, 0.65, 0]), norm([-b.side * 0.65, 0.75, 0.2]), 1.5, (x) => x * 0.15, (p) => ({ tint: [0.8, 0.85, 0.8], ao: 0.8, bend: k.bend(p), phase: 0.3, flutter: 0, osc: 0.05 }));
  }
  return k.finish(0.4, 0.4);
}

// ---------------------------------------------------------------- Saribus
interface FanI { sp: Spine; R: number; ph: number; tint: V3; tilt: number; fold: number; roll: number; age: number }
export function growFan(v: number) {
  const r = new Rng('fan' + v), h = v ? 6.1 : 5.6, n = 26;
  const fans: FanI[] = [];
  for (let i = 0; i < n; i++) {
    const age = i / (n - 1), az = i * GOLD + r.gauss() * 0.2;
    const e0 = i === 0 ? 1.5 : lerp(1.3, 0.0, age) + r.gauss() * 0.08, e1 = e0 - lerp(0.1, 0.6, age);
    const sp = new Spine(madd([0, h - age * 0.45, 0], horiz(az), 0.08), az, e0, e1, r.range(1.25, 1.5), { curveK: 1.5 });
    fans.push({ sp, R: i === 0 ? 0.6 : r.range(0.72, 0.85), ph: r.next(), age, tint: tintVar(r, mix([1.05, 1.05, 0.9], age > 0.93 ? [1.6, 1.15, 0.7] : [0.92, 0.95, 0.95], sstep(0.1, age > 0.9 ? 1 : 0.5, age))), tilt: r.range(-0.3, 0.3) + age * 0.4, fold: i === 0 ? 1 : r.range(0.2, 0.45), roll: r.gauss() * 2 });
  }
  return { h, fans };
}
export function fanLod(T: ReturnType<typeof growFan>, lod: number, atlas: AtlasLookup): PlantLod {
  const k = new Kit(lod, atlas);
  k.H = 8; k.C = [0, T.h - 0.6, 0];
  const segs = k.pick(8, 4, 2), pts: V3[] = [[0, -0.3, 0]], rad = [0.2];
  for (let i = 0; i <= segs; i++) { const f = i / segs; pts.push([0.04 * Math.sin(f * 3), f * (T.h + 0.05), 0]); rad.push((0.13 - 0.02 * f) * (1 + 0.45 * Math.exp(-f * T.h * 2.5))); }
  k.tube('ringed', pts, rad, { sides: k.pick(10, 6, 4), tint: [0.85, 0.82, 0.78], cap: true });
  const c = k.cell('fan0'), [ps, pt] = c.pivot;
  T.fans.forEach((f, i) => {
    if (lod === 2 && i % 5 === 3) return;
    const e = f.sp.at(1), n = k.pick(4, 2, 1);
    k.tube('skin', Array.from({ length: n + 1 }, (_, q) => f.sp.at(q / n).p), Array.from({ length: n + 1 }, (_, q) => 0.035 - 0.012 * (q / n)), { sides: 3, tint: [0.36, 0.34, 0.12], stretchV: 8, wind: (q) => ({ phase: f.ph, osc: q * q * 0.8 }) });
    const F = norm(madd(e.T, UP, -f.tilt * 0.8)), S = e.S, N = cross(S, F);
    const R = f.R * (lod === 2 ? 1.2 : lod === 1 ? 1.07 : 1) / 0.9;
    const sf = (p: V3, a: number) => k.surf(p, f.tint, 1, f.ph, a * 0.6, 0.8 + a * 0.2, 0.8);
    const at = (x: number, y: number): V3 => {
      const d = Math.hypot(x, y), ang = Math.atan2(x, y);
      let p = madd(madd(e.p, S, x * R * (1 - f.fold * 0.5)), F, y * R);
      p = madd(p, N, (Math.abs(x) * f.fold - (x * x + y * y) * 0.25 + Math.sin(ang * 7 + f.roll) * 0.06 * d) * R);
      return [p[0], p[1] - d * d * d * 0.18 * R, p[2]];
    };
    const g = k.leaf, sc = 0.46;
    const V = (x: number, y: number) => { const p = at(x, y), q = at(x + 0.1, y + 0.05), w = at(x - 0.05, y + 0.12); const d = Math.min(1, Math.hypot(x, y));
      return g.vert(p, k.shadeN(p, norm(cross(sub(q, p), sub(w, p))), 0.55), lerp(c.rect[0], c.rect[2], ps + x * sc), lerp(c.rect[1], c.rect[3], pt + y * sc), sf(p, d)); };
    const W = k.pick(10, 6, 6), rings = lod === 0 ? [0.55, 1.04] : [1.06];
    const ctr = V(0, 0); let prev: number[] = [];
    for (const rr of rings) {
      const cur: number[] = [];
      for (let w = 0; w <= W; w++) { const a = lerp(-2.85, 2.85, w / W), q = rr * (1 - 0.3 * (Math.abs(a) / 2.75) ** 2); cur.push(V(Math.sin(a) * q, Math.cos(a) * q)); }
      for (let w = 0; w < W; w++) { if (prev.length) g.quad(prev[w], cur[w], cur[w + 1], prev[w + 1]); else g.tri(ctr, cur[w], cur[w + 1]); }
      prev = cur;
    }
  });
  return k.finish(0.4, 0.4);
}
