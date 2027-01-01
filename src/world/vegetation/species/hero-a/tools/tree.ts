// Dresses the grown skeleton with source sprays, bakes occlusion and emits four game LODs.
import { Rng, anyPerp, clamp01, cross, dot, len, madd, makeModel, mix, norm, rotate, sub, type V3 } from '../../../core/build';
import type { SpeciesId } from '../../../core/catalog';
import type { AtlasManifest, PlantLod } from '../../../core/model';
import { BARK, ID, LEAVES } from '../index';
import { LEAF_CAP, SHAPE_TRIS, cull, emitCard, footprint, level, opaque, type Shape } from './cards';
import { HABITS, TAU, chains, growTree, perp, type Habit, type Mass, type Node, type Tree } from './grow';
import { Mesher } from './mesh';
import { Field, frames, noise3, simplify, type Capsule } from './skin';
import { Volume } from './volume';

export interface Mod { id: string; set?: string; bloom?: boolean; lod: number; hang: boolean; leaves: number; area: number; cover: number; pts: number[]; grid?: number[] }
interface Inst { o: V3; X: V3; Y: V3; Z: V3; s: number; m: Mod; c: V3; k: number; tone: number; hue: number; flip: boolean; mass: Mass; lay?: boolean; fill?: boolean; bend?: number }

export interface Kind {
  id: SpeciesId; atlas: string; bake: string; set: string; habits: Habit[];
  /** Four levels for the hero runtime; the last also casts most shadows. */
  budget: number[]; wood: number[]; skin: number; sprays: number; scale: [number, number];
  /** Opaque leaf area per footprint on each level, at most LEAF_CAP. */
  leaf: number[];
  /** Share of the least visible near sprays dropped. */
  trim: number;
  /** Share of upper sprays laid nearly level, and near-level filler cards per square metre of crown. */
  lay: number; fill: number;
  vis?: number; hang: number; flat: number; tile: number; moss: number; bark: number; sway: number;
  barkAtlas?: string; buttress?: boolean;
}
const VIS = [0.45, 1.0];

export const KINDS: Kind[] = [
  { id: ID, atlas: LEAVES, bake: 'spreading', set: 'angsana', habits: HABITS, budget: [28000, 8000, 3000, 600], wood: [9500, 2400, 800, 140], skin: 2600,
    sprays: 6000, scale: [0.85, 1.1], leaf: [4.2, 3.3, 2.65, 2.3], trim: 0.15, lay: 0.35, fill: 0.5, hang: 1, flat: 0, tile: 1.8, moss: 0.7, bark: 1, sway: 0.3, buttress: true },
];

const xf = (I: Inst, x: number, y: number, z: number): V3 => {
  const a = I.flip ? -x : x;
  return [I.o[0] + (I.X[0] * a + I.Y[0] * y + I.Z[0] * z) * I.s, I.o[1] + (I.X[1] * a + I.Y[1] * y + I.Z[1] * z) * I.s, I.o[2] + (I.X[2] * a + I.Y[2] * y + I.Z[2] * z) * I.s];
};
function basis(Y: V3, up: V3) {
  let X = cross(Y, up);
  X = len(X) < 0.05 ? anyPerp(Y) : norm(X);
  return { X, Y, Z: cross(X, Y) };
}
/** Basis whose card normal leans at most `lim` toward vertical, so no card lies level and reads as a sliver. */
function tilted(Y: V3, up: V3, lim: number) {
  const B = basis(Y, up), Z = B.Z;
  if (Math.abs(Z[1]) <= lim) return B;
  const hz = Math.hypot(Z[0], Z[2]), hy = Math.hypot(Y[0], Y[2]) || 1, g = Math.sqrt(1 - lim * lim);
  const [x, z] = hz > 0.1 ? [Z[0] / hz, Z[2] / hz] : [Y[2] / hy, -Y[0] / hy];
  const F: V3 = [x * g, Math.sign(Z[1]) * lim, z * g];
  return basis(norm(madd(Y, F, -dot(Y, F))), F);
}

export function buildTree(v: number, man: AtlasManifest, all: Mod[], K: Kind = KINDS[0]) {
  const mods = all.filter((m) => (m.set ?? 'angsana') === K.set), { budget: BUDGET, sprays: SPRAYS, vis: vis0 = VIS[0] } = K;
  const T = growTree(v, K.habits[v]), N = T.n, h = T.h, r = new Rng(h.seed ? `dress:${h.seed}` : `dress:${v}`);
  const C = new Map(mods.map((m) => { const c: V3 = [0, 0, 0]; for (let i = 0; i < m.pts.length; i++) c[i % 3] += m.pts[i] / (m.pts.length / 3); return [m, c]; }));
  const solid = new Map(mods.map((m) => [m, opaque(man.cells[m.id], m)]));
  const area = (m: Mod) => solid.get(m)!.area, leafOf = (I: Inst) => area(I.m) * I.s * I.s;
  const cap = (lod: number) => Math.min(K.leaf[lod], LEAF_CAP[lod]) * footprint(h.W);
  const place = (I: Inst) => { I.o = [0, 0, 0]; I.o = sub(I.c, xf(I, ...C.get(I.m)!)); return I; };
  const up0 = mods.filter((m) => !m.lod && !m.hang && !m.bloom), dn0 = mods.filter((m) => !m.lod && m.hang), bl0 = mods.filter((m) => !m.lod && m.bloom);
  const massOf = (p: V3) => { let b = T.masses[0], bd = 1e9; for (const m of T.masses) { const d = Math.hypot((p[0] - m.c[0]) / m.rx, (p[1] - m.c[1]) / m.ry, (p[2] - m.c[2]) / m.rx); if (d < bd) { bd = d; b = m; } } return b; };

  // ------------------------------------------------------------ source sprays on the twigs
  // Near-level cards turn into slivers from the street, so most are tipped over.
  const LIM = h.umbrella ? 0.75 : 0.65;
  const twigs: number[] = [];
  N.forEach((n, k) => {
    if (n.fixed || n.load > 8 || n.p[1] <= h.clear + 0.8) return;
    // Keep the rain tree's limbs clear of hanging foliage.
    if (h.umbrella) { const m = massOf(n.p); if (n.p[1] < m.c[1] - m.ry * 0.6) return; }
    twigs.push(k);
  });
  // Patchy density leaves small sky gaps through the crown.
  const weight = (n: Node) => (n.kids.length ? 1 : 1.3) * ((h.umbrella ? 0.6 : 0.3) + (h.umbrella ? 0.8 : 1.4) * clamp01(0.5 + noise3(n.p[0] * 0.8 + v * 9, n.p[1] * 0.9, n.p[2] * 0.8)))
    // Thin the inner, lower core so the limbs stay readable.
    * (h.umbrella ? 1 : 0.2 + 0.8 * clamp01(Math.hypot(n.p[0] - T.centre[0], n.p[2] - T.centre[2]) / 6 + (n.p[1] - T.centre[1]) / 4));
  const total = twigs.reduce((a, k) => a + weight(N[k]), 0);
  let insts: Inst[] = [];
  for (const k of twigs) {
    const n = N[k], mass = massOf(n.p);
    const cnt = Math.floor((SPRAYS * weight(n)) / total + r.next());
    const out = norm(sub(n.p, mass.c)), rad = norm(sub(n.p, T.centre));
    for (let i = 0; i < cnt; i++) {
      const hang = dn0.length > 0 && out[1] < 0.25 && r.chance((out[1] < -0.2 ? 0.4 : 0.2) * K.hang);
      const m = r.pick(hang ? dn0 : up0);
      const side = rotate(perp(n.dir), n.dir, r.range(0, TAU));
      const edge = clamp01(Math.hypot(n.p[0] - T.centre[0], n.p[2] - T.centre[2]) / (h.W * 0.5));
      // About a third of the upper sprays lie within 30 degrees of level to close the crown from above.
      const lay = !hang && (h.umbrella ? edge < 0.75 && out[1] > -0.3 : out[1] > 0 || rad[1] > 0.4) && r.chance(K.lay);
      let Y: V3, face: V3, s = r.range(K.scale[0], K.scale[1]);
      if (hang) {
        // Vary how far each strand hangs.
        s *= r.range(0.75, 1.35);
        Y = norm([rad[0] * r.range(0.2, 0.8) + r.gauss() * 0.35, -1, rad[2] * r.range(0.2, 0.8) + r.gauss() * 0.35]);
        face = norm([rad[0] + r.gauss() * 0.8, 0.3 + r.gauss() * 0.35, rad[2] + r.gauss() * 0.8]);
      } else if (h.umbrella) {
        // Rain-tree sprays spread outward in shallow layers, tipped toward the outside.
        face = norm([rad[0] * (0.4 + edge) + out[0] * 0.4 + r.gauss() * 0.65, 0.9 - edge * 0.5 + r.gauss() * 0.45, rad[2] * (0.4 + edge) + out[2] * 0.4 + r.gauss() * 0.65]);
        Y = norm([n.dir[0] * 0.6 + rad[0] * 0.7 + side[0] * 0.9, 0.1 + r.gauss() * 0.3, n.dir[2] * 0.6 + rad[2] * 0.7 + side[2] * 0.9]);
        Y = norm(madd(Y, face, -dot(Y, face) * 0.8));
        // Keep shoots from standing up out of the cap as spikes.
        Y = norm([Y[0], Math.max(-0.45, Math.min(0.3, Y[1])), Y[2]]);
      } else {
        // Sprays lie mostly across the outward direction so their faces show from outside;
        // a minority turn edgewise to give depth.
        face = norm([out[0] * 0.6 + rad[0] * 0.8 + r.gauss() * 0.6, out[1] * 0.6 + rad[1] * 0.4 + 0.25 + K.flat + r.gauss() * 0.5, out[2] * 0.6 + rad[2] * 0.8 + r.gauss() * 0.6]);
        // Shoots on one twig share a general heading: along the twig, outward and sagging.
        Y = norm(madd(madd(madd(n.dir, side, 0.7), [rad[0], 0, rad[2]], 0.5), [0, 1, 0], 0.35 * out[1] - 0.25 + K.flat));
        Y = norm(madd(Y, face, -dot(Y, face) * 0.85));
      }
      const o = madd(mix(N[n.parent].p, n.p, r.range(0, 1)), side, i ? 0.2 : 0);
      const az = Math.atan2(rad[2], rad[0]);
      if (lay) s *= 0.85;
      const B = lay ? level(az + r.gauss() * 0.8, r.range(0.2, 0.5), az + r.gauss() * 1.2) : tilted(Y, face, LIM);
      const I: Inst = { o, ...B, s, m, c: o, k, tone: 1 + mass.tone * 0.05 + r.gauss() * 0.06, hue: mass.tone * 0.04 + r.gauss() * 0.04, flip: r.chance(0.5), mass, lay, bend: r.range(0.6, 1.4) };
      I.c = xf(I, ...C.get(m)!);
      insts.push(I);
    }
  }

  // Fit the finished tree to the variant's size, measuring the card corners.
  let sx = 1, sy = 1;
  for (let it = 0; it < 3; it++) {
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
    for (const I of insts) {
      const c = man.cells[I.m.id], [W, H] = c.sizeM;
      for (const j of [0, 2, 3, 5]) {
        const p = xf(I, (c.outline![j][0] - c.pivot[0]) * W * 0.95, (c.outline![j][1] - c.pivot[1]) * H, 0);
        for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
      }
    }
    const kx = (h.seed ? h.W : Math.min(h.W, 20.2)) / ((hi[0] - lo[0] + hi[2] - lo[2]) / 2), ky = (h.H - (h.bloom ? 0.3 : 0) - h.fork) / (hi[1] - h.fork);
    const cx = h.seed ? (lo[0] + hi[0]) / 2 : 0, cz = h.seed ? (lo[2] + hi[2]) / 2 : 0;
    sx *= kx; sy *= ky;
    const fit = (p: V3): V3 => { const w = clamp01(p[1] / h.fork), q = 1 + (kx - 1) * w; return [(p[0] - cx * w) * q, p[1] > h.fork ? h.fork + (p[1] - h.fork) * ky : p[1], (p[2] - cz * w) * q]; };
    for (const n of N) n.p = fit(n.p);
    for (const m of T.masses) m.c = fit(m.c);
    T.centre = fit(T.centre);
    for (const I of insts) { I.o = fit(I.o); I.c = xf(I, ...C.get(I.m)!); }
  }
  for (const I of insts) {
    // City trees keep their foliage above traffic.
    if (h.seed && I.c[1] < h.clear + 0.6) { const up = h.clear + 0.6 - I.c[1]; I.o = [I.o[0], I.o[1] + up, I.o[2]]; I.c = [I.c[0], I.c[1] + up, I.c[2]]; }
  }

  // A denser inner layer of near-level cards just under the top closes holes seen from above.
  const G = 1 / Math.sqrt(K.fill), cols = new Map<string, Inst[]>();
  for (const I of insts) { const key = `${Math.floor(I.c[0] / G)},${Math.floor(I.c[2] / G)}`; (cols.get(key) ?? cols.set(key, []).get(key)!).push(I); }
  const filler = mods.find((m) => m.lod === 1 && !m.hang && !m.bloom)!, fills: Inst[] = [];
  for (const [key, col] of cols) {
    if (col.length < 3) continue;
    const [gx, gz] = key.split(',').map(Number), top = col.reduce((a, b) => (b.c[1] > a.c[1] ? b : a));
    const c: V3 = [(gx + r.range(0.2, 0.8)) * G, top.c[1] - r.range(0.8, 1.3), (gz + r.range(0.2, 0.8)) * G];
    if (Math.hypot(c[0] - T.centre[0], c[2] - T.centre[2]) > h.W * 0.4) continue;
    fills.push(place({ ...top, ...level(r.range(0, TAU), r.range(0.15, 0.45), r.range(0, TAU)), m: filler, c, s: Math.sqrt((G * G * 0.8) / area(filler)), tone: top.tone * 0.85, lay: true, fill: true }));
  }
  const fillArea = fills.reduce((a, I) => a + leafOf(I), 0);

  const vol = new Volume([-20, -1, -20], [20, h.H + 2, 20], 0.4, 0.18);
  vol.s = 0.8;
  let leaves = 0;
  for (const I of insts) {
    const P = I.m.pts, a = (I.m.area * I.s * I.s) / (P.length / 3);
    leaves += I.m.leaves;
    for (let i = 0; i < P.length; i += 3) vol.add(xf(I, P[i], P[i + 1], P[i + 2]), a);
  }
  vol.blur();
  const raw = insts.filter((_, i) => i % 5 === 0).map((I) => vol.sample(I.c)[0]).sort((a, b) => a - b);
  const v0 = raw[Math.floor(raw.length * 0.04)], v1 = raw[Math.floor(raw.length * 0.96)];
  const open = (x: number) => clamp01((x - v0) / Math.max(1e-3, v1 - v0));

  // Drop sprays hidden inside the crown. Jitter keeps the cut from leaving a hard edge.
  const jit = new Map(insts.map((I) => [I, vol.seen(I.c) + r.gauss() * 0.04]));
  insts = cull(insts, (I) => jit.get(I)!, leafOf, K.trim, cap(0) * 0.98 - fillArea - (h.bloom ? h.bloom * 2 * 1.15 * area(bl0[0]) : 0));

  // ------------------------------------------------------------ flowers
  // Upright panicles on the most exposed sprays of the outer and upper crown.
  const blooms: Inst[] = [];
  if (h.bloom) {
    const score = insts.map((I) => ({ I, e: open(vol.sample(I.c)[0]), q: 0 }));
    for (const S of score) S.q = 0.6 * S.e + 0.6 * jit.get(S.I)! + 0.25 * norm(sub(S.I.c, T.centre))[1] + r.gauss() * 0.35 + 0.3 * noise3(S.I.c[0] * 0.5, S.I.c[1] * 0.5 + 3, S.I.c[2] * 0.5);
    score.sort((a, b) => b.q - a.q);
    for (const { I, e } of score.slice(0, h.bloom)) {
      const out = norm(sub(I.c, T.centre)), m = r.pick(bl0), o = madd(I.c, out, 0.3 * I.s);
      const Y = norm([out[0] * 0.45 + r.gauss() * 0.15, 1, out[2] * 0.45 + r.gauss() * 0.15]), a = r.range(0, TAU), s = r.range(0.95, 1.15);
      // Shaded heads are dimmed.
      const B: Inst = { ...I, ...basis(Y, [Math.cos(a), 0, Math.sin(a)]), o, m, s, tone: (0.5 + 0.45 * e) * r.range(0.9, 1.05), hue: 0, lay: false };
      B.c = xf(B, ...C.get(m)!);
      blooms.push(B);
    }
  }

  // ------------------------------------------------------------ cards
  const card = (m: Mesher, I: Inst, shape: Shape, flutter: number) => {
    const cell = man.cells[I.m.id], [u0, w0, u1, w1] = cell.rect, [ps, pt] = cell.pivot, [W, H] = cell.sizeM;
    const nd = N[I.k];
    m.motion(nd.bend, nd.phase, Math.min(1, nd.osc + 0.1));
    const vert = (s: number, t: number, z: number, fl: number) => {
      const p = xf(I, (s - ps) * W, (t - pt) * H, z);
      const q = vol.sample(p), e = open(q[0]);
      const g = norm([p[0] - T.centre[0], (p[1] - T.centre[1]) * 1.4 + 3, p[2] - T.centre[2]]);
      const l = norm(sub(p, I.mass.c));
      const n = norm([q[1] * 1.6 + g[0] * 0.5 + l[0] * 0.3 + I.Z[0] * 0.12, q[2] * 1.6 + g[1] * 0.5 + l[1] * 0.3 + I.Z[1] * 0.12 + 0.35, q[3] * 1.6 + g[2] * 0.5 + l[2] * 0.3 + I.Z[2] * 0.12]);
      const k = I.tone;
      m.color(k * (1 + I.hue + 0.04 * e), k, k * (1 - I.hue + 0.1 * (1 - e)), vis0 + (VIS[1] - vis0) * e);
      m.vert(p[0], p[1], p[2], n[0], n[1], n[2], u0 + (u1 - u0) * s, w0 + (w1 - w0) * t, flutter * fl);
    };
    const b0 = m.n, bend = (I.m.hang ? 0.2 : -0.28) * (I.bend ?? 1);
    emitCard(cell, shape, bend, (I.flip ? 0.14 : -0.14), vert, (a, b, c) => m.tri(b0 + a, b0 + b, b0 + c));
  };

  const { CH, emitWood } = woodwork(T, K, r, vol);

  // ------------------------------------------------------------ LODs
  const crown = [...insts, ...fills];
  /** Replace groups of nearby sprays with one larger cluster of matching covered area. */
  const merged = (lod: number, count: number): Inst[] => {
    const pool = mods.filter((m) => m.lod === Math.min(2, lod)), dnP = pool.filter((m) => m.hang), blP = pool.filter((m) => m.bloom);
    const upP = pool.filter((m) => !m.hang && !m.bloom);
    const rr = new Rng(`lod:${v}:${lod}`);
    // Spatial grouping on a grid sized to the card budget.
    const A0 = crown.reduce((a, I) => a + leafOf(I), 0);
    let cell = Math.cbrt(((h.W * h.W * (h.H - h.base)) / count) * 0.5), groups: Inst[][] = [];
    for (let it = 0; it < 10; it++) {
      const g = new Map<string, Inst[]>();
      for (const I of crown) { const k = I.c.map((x) => Math.floor(x / cell)).join(); (g.get(k) ?? g.set(k, []).get(k)!).push(I); }
      groups = [...g.values()];
      if (groups.length <= count && groups.length > count * 0.88) break;
      cell *= Math.pow(groups.length / (count * 0.95), 0.45);
    }
    groups = groups.sort((a, b) => b.length - a.length).slice(0, count);
    const kept = groups.reduce((a, g) => a + g.reduce((s, I) => s + leafOf(I), 0), 0);
    const share = Math.min(cap(lod), A0 * 1.2) / kept, flower = h.bloom ? Math.min(1, h.bloom / 500) : 0;
    // Even out cluster sizes so no single card dominates.
    const mean = kept / groups.length, even = (A: number) => 0.5 * A + 0.5 * mean;
    return groups.map((g) => {
      let c: V3 = [0, 0, 0], Y: V3 = [0, 0, 0], Z: V3 = [0, 0, 0], A = 0, hang = 0, tone = 0, lay = 0;
      for (const I of g) { c = madd(c, I.c, 1 / g.length); Y = madd(Y, I.Y, 1); Z = madd(Z, I.Z, 1); A += leafOf(I); hang += +I.m.hang; lay += +!!I.lay; tone += I.tone / g.length; }
      const out = norm(sub(c, T.centre));
      const flat = rr.chance(h.umbrella ? (Math.hypot(c[0], c[2]) < h.W * 0.4 ? K.lay : 0) : Math.min(0.5, Math.max(lay / g.length, out[1] > 0.5 ? K.lay : 0)));
      const bloom = blP.length > 0 && rr.chance(flower * clamp01(0.3 + open(vol.sample(c)[0]) + 0.5 * out[1]));
      const m = rr.pick(dnP.length && hang > g.length / 2 ? dnP : bloom ? blP : upP);
      Y = bloom ? norm([out[0] * 0.5 + rr.gauss() * 0.3, 1, out[2] * 0.5 + rr.gauss() * 0.3]) : norm(madd(madd(norm(Y), out, 0.4), rr.dir(), 0.4));
      Z = norm(madd(madd(madd(norm(Z), out, 0.6), [0, 1, 0], -0.1 + K.flat), rr.dir(), 0.7));
      const s = Math.min(2.2, Math.sqrt((even(A) * share) / area(m)));
      const B = flat ? level(Math.atan2(out[2], out[0]) + rr.gauss() * 0.6, rr.range(0.2, 0.5), Math.atan2(out[2], out[0]) + rr.gauss()) : tilted(Y, Z, LIM);
      return place({ o: c, ...B, s, m, c, k: g[0].k, tone, hue: g[0].hue, flip: rr.chance(0.5), mass: g[0].mass });
    });
  };

  const lods: PlantLod[] = [], cards: number[] = [], leafArea: number[] = [];
  for (let lod = 0; lod < 4; lod++) {
    const wood = new Mesher(), leaf = new Mesher();
    emitWood(wood, lod);
    let budget = BUDGET[lod] - wood.tris, list: Inst[];
    if (lod) {
      // Domed cards share a centre vertex; the coarsest level keeps quads to hold enough clusters.
      const shape: Shape = lod < 3 ? 'dome' : 'quad';
      list = merged(lod, Math.floor(budget / SHAPE_TRIS[shape]));
      for (const I of list) card(leaf, I, shape, 0.3);
    } else {
      for (const B of blooms) {
        card(leaf, B, 'quad', 0.6);
        card(leaf, { ...B, X: B.Z, Z: [-B.X[0], -B.X[1], -B.X[2]], flip: !B.flip }, 'quad', 0.6);
      }
      for (const I of fills) card(leaf, I, 'dome', 0.3);
      budget -= blooms.length * 4 + fills.length * 4;
      const most = Math.floor(budget / 3);
      list = insts.length > most ? Array.from({ length: most }, (_, i) => insts[Math.floor((i * insts.length) / most)]) : insts;
      // Every near spray is bent; the most exposed get the fuller arch.
      const spare = budget - list.length * 3, ranked = list.map((I) => jit.get(I)!).sort((a, b) => b - a), cutAt = spare >= list.length ? -1 : ranked[Math.max(0, spare)];
      let left = spare;
      for (const I of list) {
        const arch = left > 0 && jit.get(I)! >= cutAt;
        if (arch) left--;
        card(leaf, I, arch ? 'arch' : 'crease', 1);
      }
      list = [...list, ...fills, ...blooms, ...blooms];
    }
    cards.push(list.length);
    leafArea.push(+(list.reduce((a, I) => a + leafOf(I), 0) / footprint(h.W)).toFixed(2));
    lods.push({ parts: [{ atlas: K.barkAtlas ?? BARK, geometry: wood.finish() }, { atlas: K.atlas, geometry: leaf.finish() }] });
  }
  const model = makeModel(K.id, v, lods as unknown as [PlantLod, PlantLod, PlantLod], { sway: K.sway, branchSway: 0.14, clearHeight: h.clear });
  const farFill = mods.filter((m) => m.lod).map((m) => opaque(man.cells[m.id], m, 'dome').fill);
  return { model, stats: { nodes: N.length, branches: CH.length, orders: Math.max(...N.map((n) => n.order)), sourceLeaflets: leaves, cards, leafArea, lodFill: +(farFill.reduce((a, b) => a + b, 0) / farFill.length).toFixed(2), rawVis: [+v0.toFixed(3), +v1.toFixed(3)], fit: [+sx.toFixed(2), +sy.toFixed(2)] } };
}

/** Trunk skin, limbs and twigs for every level of one fitted tree. */
export function woodwork(T: Tree, K: Kind, r: Rng, vol: Volume) {
  const N = T.n, h = T.h, { wood: WOOD, tile: TILE } = K;
  // ------------------------------------------------------------ wood
  const CH = chains(T), ph = r.range(0, 40);
  const barkCol = (m: Mesher, p: V3, n: V3, ao: number) => {
    const q = vol.sample(madd(p, n, 0.5)), e = clamp01(0.45 + q[0] * 1.2);
    const big = noise3(p[0] * 0.6 + ph, p[1] * 0.45, p[2] * 0.6), fine = noise3(p[0] * 2.2, p[1] * 1.1 + ph, p[2] * 2.2);
    // Darker toward the ground, standing in for contact shadow at the foot of the trunk.
    const foot = h.seed ? 0.62 + 0.38 * clamp01(p[1] / 1.2) : 0.78 + 0.22 * clamp01(p[1] / 1.5);
    const k = foot * (1 + big * 0.18 + fine * 0.1) * (0.6 + 0.4 * ao) * (0.9 + 0.15 * e) * K.bark;
    const mo = clamp01((n[1] - 0.3) * 1.5) * clamp01(0.5 + big) * clamp01((p[1] - (h.seed ? 2.5 : 4)) / 2) * K.moss;
    // Pale grey lichen patches on the rain tree.
    const li = K.barkAtlas ? clamp01((noise3(p[0] * 1.3 + 7, p[1] * 1.1 + ph, p[2] * 1.3) - 0.1) * 3) : h.seed ? 0.6 * clamp01((noise3(p[0] * 1.6 + 7, p[1] * 1.2 + ph, p[2] * 1.6) - 0.15) * 3) : 0;
    m.color(k * (1 - 0.3 * mo) * (1 + 0.25 * li), k * (1 + 0.05 * mo) * (1 + 0.3 * li), k * (1 - 0.45 * mo) * (1 + 0.35 * li), clamp01((0.6 + 0.4 * ao) * (0.75 + 0.25 * e) * (h.seed ? 0.7 + 0.3 * clamp01(p[1] / 1.0) : 1)));
  };

  // Smooth-union skin over the trunk and fork.
  const caps: Capsule[] = [], cut = new Map<number[], number>();
  const skinY = h.fork + 2.6;
  // Trunks flare by about a third at the ground.
  const flare = (y: number) => 1 + 0.38 * Math.pow(clamp01(1 - y / (1.2 + h.tr * 1.5)), 1.6) * (h.tr > 0.33 ? 1 : 0.6);
  CH.forEach((ch, ci) => {
    if (N[ch[1]].r < 0.18 * Math.min(1, h.tr / 0.4) || N[ch[0]].p[1] > h.fork + 0.5) return;
    let e = 1;
    while (e < ch.length - 1 && N[ch[e]].p[1] < skinY) e++;
    cut.set(ch, e);
    if (ci === 0) caps.push({ a: [0, -1, 0], b: N[0].p, r0: h.tr * flare(-0.4), r1: h.tr * flare(-0.4), group: 0, d0: -0.6 });
    for (let i = 0; i < e; i++) {
      const A = N[ch[i]], B = N[ch[i + 1]], f = (y: number) => (ci ? 1 : flare(y));
      caps.push({ a: A.p, b: B.p, r0: i === 0 && ci ? B.r : A.r * f(A.p[1]), r1: B.r * (i === e - 1 ? 0.75 : f(B.p[1])), group: ci, d0: A.dist });
    }
  });
  const a0 = r.range(0, TAU);
  for (let i = 0; i < 6; i++) {
    const a = a0 + ((i + r.range(-0.3, 0.3)) / 6) * TAU, d: V3 = [Math.cos(a), 0, Math.sin(a)], L = h.tr * r.range(1.5, 1.9) * 1.6, g = 1.25;
    if (K.buttress) {
      // Low, thin buttress fins.
      const reach = h.tr * r.range(2.8, 3.6), hi = r.range(1.1, 1.6);
      for (let j = 0; j < 3; j++) {
        const u = j / 2, top = madd([0, hi * (1 - 0.6 * u), 0], d, h.tr * 0.6), end = madd([0, -0.15 - 0.1 * u, 0], d, reach * (0.6 + 0.4 * u));
        caps.push({ a: top, b: end, r0: h.tr * 0.3, r1: Math.max(0.07, h.tr * (0.2 - 0.05 * u)), group: 1000 + i, d0: 0 });
      }
      continue;
    }
    const top = madd([0, r.range(0.8, 1.2) * g, 0], d, h.tr * 0.6), mid = madd([0, 0.0, 0], d, L * 0.68), end = madd([0, -0.4, 0], d, L * 1.05);
    caps.push({ a: top, b: mid, r0: h.tr * 0.36 * g, r1: h.tr * 0.24 * g, group: 1000 + i, d0: 0 }, { a: mid, b: end, r0: h.tr * 0.24 * g, r1: h.tr * 0.14, group: 1000 + i, d0: 1 });
  }
  const field = new Field(caps, 0.06, 0.35, (x, y, z) => {
    const ang = Math.atan2(z, x);
    return (h.seed ? Math.min(1.2, h.tr / 0.45) : 1) * (clamp01((skinY - 0.6 - y) / 1.5) * (0.045 * noise3(x * 1.8 + ph, y * 0.8, z * 1.8) + 0.02 * noise3(x * 4.5, y * 2 + ph, z * 4.5)) + 0.06 * Math.sin(ang * 6 + ph + y * 0.6) * clamp01(1 - y / 4));
  }, 0.6);
  const dense = field.mesh(), keep: number[] = [];
  for (let i = 0; i < dense.idx.length; i += 3) if ([0, 1, 2].some((k) => dense.pos[dense.idx[i + k] * 3 + 1] > -0.4)) keep.push(dense.idx[i], dense.idx[i + 1], dense.idx[i + 2]);
  const fr = frames(caps);
  const emitSkin = (m: Mesher, tris: number) => {
    const idx = simplify(dense.pos, Uint32Array.from(keep), tris), P = (i: number): V3 => [dense.pos[i * 3], dense.pos[i * 3 + 1], dense.pos[i * 3 + 2]];
    const info = new Map<number, { n: V3; ao: number }>(), made = new Map<string, number>();
    m.motion(0.03, 0, 0);
    for (let t = 0; t < idx.length; t += 3) {
      const ids = [idx[t], idx[t + 1], idx[t + 2]], ps = ids.map(P);
      let gi = field.nearest(mix(mix(ps[0], ps[1], 0.5), ps[2], 0.33)).c.group;
      if (gi >= 1000) gi = 0;
      const F = fr.get(gi)!, reps = Math.max(1, Math.round((TAU * F.r) / TILE));
      const uv = ps.map((p) => {
        const { c, t: u } = field.nearest(p, gi), q = sub(p, mix(c.a, c.b, u));
        return [Math.atan2(dot(q, F.b), dot(q, F.n)) / TAU, (gi === 0 ? p[1] : c.d0 + u * len(sub(c.b, c.a))) / TILE];
      });
      const vs = ids.map((vi, k) => {
        const w = uv[k][0] - uv[0][0] > 0.5 ? -1 : uv[k][0] - uv[0][0] < -0.5 ? 1 : 0, key = `${vi}:${gi}:${w}`;
        let o = made.get(key);
        if (o !== undefined) return o;
        let I = info.get(vi);
        if (!I) { const n = field.grad(ps[k], 0.09); info.set(vi, (I = { n, ao: field.ao(ps[k], n) })); }
        barkCol(m, ps[k], I.n, I.ao);
        made.set(key, (o = m.vert(ps[k][0], ps[k][1], ps[k][2], I.n[0], I.n[1], I.n[2], (uv[k][0] + w) * reps + gi * 0.37, uv[k][1])));
        return o;
      });
      m.tri(vs[0], vs[1], vs[2]);
    }
  };

  const tube = (m: Mesher, pts: V3[], rad: number[], ns: Node[], sides: number, rough: boolean) => {
    let n = anyPerp(norm(sub(pts[1], pts[0])));
    const circ = (TAU * rad[0]) / TILE, us = circ > 0.7 ? Math.max(1, Math.round(circ)) : Math.max(0.12, circ), b0 = m.n;
    let vv = ns[1].dist / TILE;
    for (let i = 0; i < pts.length; i++) {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      n = norm(madd(n, t, -dot(n, t)));
      const bb = cross(t, n);
      if (i) vv += len(sub(pts[i], pts[i - 1])) / TILE;
      m.motion(ns[i].bend, ns[Math.max(1, i)].phase, ns[i].osc);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU, d = madd([n[0] * Math.cos(a), n[1] * Math.cos(a), n[2] * Math.cos(a)], bb, Math.sin(a));
        const rr = rad[i] * (rough ? 1 + 0.09 * noise3(pts[i][0] * 1.5 + d[0] * 1.4, pts[i][1] * 1.5 + d[1] * 1.4, pts[i][2] * 1.5 + d[2] * 1.4) : 1);
        const p = madd(pts[i], d, rr);
        barkCol(m, p, d, 1);
        m.vert(p[0], p[1], p[2], d[0], d[1], d[2], (k / sides) * us + ns[1].phase, vv);
      }
      if (i) for (let k = 0; k < sides; k++) { const q = b0 + (i - 1) * (sides + 1) + k; m.quad(q, q + 1, q + sides + 2, q + sides + 1); }
    }
  };

  const order = CH.slice().sort((a, b) => N[b[1]].r - N[a[1]].r);
  // Secondary twigs and the finest outer branches get their own share of the near wood budget.
  const fine = order.filter((ch) => N[ch[1]].twig || (!N[ch[1]].fixed && N[ch[1]].r < 0.03 && ch.length > 2));
  // Fewer loose twigs hang below the rain tree's thin cap.
  const fineSet = new Set(fine), FINE_SHARE = h.umbrella ? 0.06 : 0.15;
  const emitWood = (m: Mesher, lod: number) => {
    if (lod === 0) emitSkin(m, K.skin);
    const cap = lod ? WOOD[lod] : WOOD[0] * (1 - FINE_SHARE), drawn = new Set<number>();
    for (const ch of order) {
      if (fineSet.has(ch)) continue;
      // Near branches hang only from branches that are drawn.
      if (!lod && ch !== CH[0] && !drawn.has(ch[0])) continue;
      const r0 = N[ch[1]].r;
      if (r0 < [0.013, 0.028, 0.05, 0.09][lod] * (h.umbrella && lod > 1 ? 1.5 : 1)) break;
      const s0 = lod === 0 && cut.has(ch) ? cut.get(ch)! - 2 : 0;
      const sides = lod === 0 ? (r0 > 0.3 ? 10 : r0 > 0.22 ? 8 : r0 > 0.14 ? 6 : r0 > 0.07 ? 4 : 3) : lod === 1 ? (r0 > 0.35 ? 10 : r0 > 0.2 ? 7 : r0 > 0.1 ? 5 : 3) : lod === 2 ? (r0 > 0.35 ? 7 : r0 > 0.2 ? 5 : 3) : r0 > 0.35 ? 5 : 3;
      const stride = lod === 0 ? (r0 > (h.umbrella ? 0.3 : 0.14) ? 1 : r0 > 0.05 ? 2 : 3) : lod === 1 ? (r0 > 0.2 ? 2 : 3) : lod === 2 ? 4 : 7;
      // Stop far LODs where the branch gets thin.
      let end = ch.length - 1;
      while (end > s0 + 1 && N[ch[end]].r < [0.012, 0.02, 0.035, 0.06][lod]) end--;
      const ix: number[] = [];
      for (let i = s0; i < end; i += stride) ix.push(i);
      ix.push(end);
      // Carry the flare on the far trunks too.
      if (lod && lod < 3 && ch === CH[0]) for (const i of [1, 4]) if (i < end && !ix.includes(i)) ix.splice(ix.findIndex((q) => q > i), 0, i);
      if (ix.length < 2) continue;
      if (m.tris + (ix.length - 1) * sides * 2 > cap) continue;
      if (!lod) for (let i = 0; i <= end; i++) drawn.add(ch[i]);
      const rad = ix.map((i, j) => (j === 0 ? (s0 > 0 ? N[ch[i]].r * 0.85 : ch === CH[0] ? h.tr * 1.5 : r0 * (lod ? 1 : 1.1)) : N[ch[i]].r * (ch === CH[0] && lod ? flare(N[ch[i]].p[1]) : 1)));
      if (lod >= 2) for (let j = 0; j < rad.length; j++) rad[j] = Math.max(rad[j], h.seed ? 0.06 : 0.08);
      tube(m, ix.map((i) => N[ch[i]].p), rad, ix.map((i) => N[ch[i]]), sides, lod === 0 && sides >= 6);
    }
    if (lod) return;
    // Twigs on the lower, outer side of the crown are the ones seen from the street.
    const seen = (ch: number[]) => { const p = N[ch[1]].p; return (p[1] - T.centre[1]) - 0.6 * Math.hypot(p[0] - T.centre[0], p[2] - T.centre[2]); };
    const all = fine.filter((ch) => drawn.has(ch[0])).sort((a, b) => seen(a) - seen(b)), held = all.slice(0, Math.max(Math.ceil(all.length * 0.6), Math.floor((WOOD[0] - m.tris) / 12))), step = Math.max(1, held.length / Math.max(1, Math.floor((WOOD[0] - m.tris) / 12)));
    for (let f = 0; f < held.length && m.tris + 12 <= WOOD[0]; f += step) {
      const ch = held[Math.floor(f)], e = Math.min(ch.length - 1, 3), ix = [0, e >> 1, e];
      tube(m, ix.map((i) => N[ch[i]].p), ix.map((i, j) => (j ? N[ch[i]].r * (j === 2 ? 0.7 : 1) : N[ch[1]].r)), ix.map((i) => N[ch[i]]), 3, false);
    }
  };
  return { CH, emitWood };
}
