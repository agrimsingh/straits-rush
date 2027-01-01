// Second wave of city trees: dresses the skeletons from forms.ts and emits four LODs.
import { Rng, anyPerp, clamp01, cross, dot, len, madd, makeModel, mix, norm, rotate, sub, type V3 } from '../../../core/build';
import type { SpeciesId } from '../../../core/catalog';
import type { AtlasManifest, PlantLod } from '../../../core/model';
import { BARK, GROVE } from '../index';
import { LEAF_CAP, SHAPE_TRIS, cull, emitCard, footprint, level, opaque, type Shape } from './cards';
import { growForm } from './forms';
import { TAU, chains, dirAE, perp, type Habit, type Mass, type Node } from './grow';
import { Mesher } from './mesh';
import { Field, frames, noise3, simplify, type Capsule } from './skin';
import type { Mod } from './tree';
import { Volume } from './volume';

interface Inst { o: V3; X: V3; Y: V3; Z: V3; s: number; m: Mod; c: V3; k: number; tone: number; hue: number; flip: boolean; mass: Mass }

export interface GroveKind {
  id: SpeciesId; atlas: string; bake: string; set: string; habits: Habit[];
  budget: number[]; wood: number[]; skin: number; sprays: number; scale: [number, number];
  /** First level built from merged clusters. */
  merge: number; lodk: number[]; vis: number;
  /** Largest vertical share of a card normal. */
  lim: number; tile: number; bark: V3; sway: number;
}

const habits = (id: string, form: Habit['form'], list: Omit<Habit, 'seed' | 'reach' | 'form'>[]): Habit[] => list.map((h, v) => ({ reach: 0, ...h, form, seed: `${id}:${v}` }));
const common = { atlas: GROVE, bake: 'grove' };

export const GROVE_KINDS: GroveKind[] = [
  { ...common, id: 'bucida', set: 'bucida', budget: [10000, 3500, 1400, 500], wood: [3400, 900, 300, 90], skin: 0,
    sprays: 1500, scale: [0.68, 0.88], merge: 1, lodk: [1, 1.05, 0.8, 0.6], vis: 0.5, lim: 0.82, tile: 0.9, bark: [1.0, 1.0, 1.02], sway: 0.15,
    habits: habits('bucida', 'bucida', [
      { H: 6.8, W: 5.6, fork: 2.2, tr: 0.12, lean: 0.1, limbs: 5, base: 2.4, open: 1, clear: 2.0, k: 0.45 },
      { H: 7.2, W: 5.4, fork: 2.0, tr: 0.12, lean: 0.15, limbs: 6, base: 2.2, open: 1, clear: 1.9, k: 0.45 },
    ]) },
  // Variant 0 is in full flower and variant 1 mostly in leaf with scattered blossom.
  { ...common, id: 'trumpet-tree', set: 'trumpet', budget: [11000, 4000, 1600, 600], wood: [4000, 1100, 380, 110], skin: 900,
    sprays: 1500, scale: [0.75, 1.0], merge: 1, lodk: [1, 1.08, 0.95, 0.8], vis: 0.55, lim: 0.6, tile: 1.3, bark: [1.08, 1.08, 1.12], sway: 0.25,
    habits: habits('trumpet-tree', 'trumpet', [
      { H: 13, W: 9.2, fork: 3.6, tr: 0.22, lean: 0.2, limbs: 4, base: 5.0, open: 1.05, clear: 3.8, k: 0.65, bloom: 0.85 },
      { H: 13.2, W: 8.8, fork: 3.8, tr: 0.22, lean: 0.25, limbs: 4, base: 5.2, open: 1, clear: 3.8, k: 0.65, bloom: 0.18 },
    ]) },
  { ...common, id: 'banyan', set: 'ficus', budget: [12500, 5000, 2200, 600], wood: [5000, 1500, 550, 150], skin: 1800,
    sprays: 2200, scale: [0.85, 1.1], merge: 1, lodk: [1, 0.88, 0.68, 0.48], vis: 0.5, lim: 0.65, tile: 2.6, bark: [1.25, 1.27, 1.35], sway: 0.2,
    habits: habits('banyan', 'banyan', [
      { H: 18, W: 22, fork: 3.2, tr: 0.85, lean: 0.2, limbs: 5, base: 5.5, open: 1, clear: 4.2, k: 1.2 },
    ]) },
  { ...common, id: 'casuarina', set: 'casuarina', budget: [11000, 4000, 1600, 600], wood: [3600, 1000, 350, 100], skin: 0,
    sprays: 2200, scale: [0.5, 0.7], merge: 1, lodk: [1, 0.95, 0.8, 0.62], vis: 0.7, lim: 0.55, tile: 1.5, bark: [0.95, 0.88, 0.85], sway: 0.35,
    habits: habits('casuarina', 'casuarina', [
      { H: 20, W: 9.5, fork: 6, tr: 0.27, lean: 0.3, limbs: 1, base: 8.5, open: 1, clear: 7, k: 0.8 },
    ]) },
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
/** Basis whose card normal stays within `lim` of horizontal, so no card lies level. */
function tilted(Y: V3, up: V3, lim: number) {
  const B = basis(Y, up), Z = B.Z;
  if (Math.abs(Z[1]) <= lim) return B;
  const hz = Math.hypot(Z[0], Z[2]), hy = Math.hypot(Y[0], Y[2]) || 1, g = Math.sqrt(1 - lim * lim);
  const [x, z] = hz > 0.1 ? [Z[0] / hz, Z[2] / hz] : [Y[2] / hy, -Y[0] / hy];
  const F: V3 = [x * g, Math.sign(Z[1]) * lim, z * g];
  return basis(norm(madd(Y, F, -dot(Y, F))), F);
}

export function buildGrove(v: number, man: AtlasManifest, all: Mod[], K: GroveKind) {
  const mods = all.filter((m) => m.set === K.set), T = growForm(v, K.habits[v]), N = T.n, h = T.h, form = h.form!, S = h.k ?? 1;
  const r = new Rng(`dress:${h.seed}`);
  const C = new Map(mods.map((m) => { const c: V3 = [0, 0, 0]; for (let i = 0; i < m.pts.length; i++) c[i % 3] += m.pts[i] / (m.pts.length / 3); return [m, c]; }));
  const solid = new Map(mods.map((m) => [m, opaque(man.cells[m.id], m).area])), area = (m: Mod) => solid.get(m)!;
  const cap = (lod: number) => LEAF_CAP[lod] * footprint(h.W);
  const near = mods.filter((m) => !m.lod), up0 = near.filter((m) => !m.hang && !m.bloom), dn0 = near.filter((m) => m.hang), bl0 = near.filter((m) => m.bloom);
  const massOf = (p: V3) => { let b = T.masses[0], bd = 1e9; for (const m of T.masses) { const d = Math.hypot((p[0] - m.c[0]) / m.rx, (p[1] - m.c[1]) / m.ry, (p[2] - m.c[2]) / m.rx); if (d < bd) { bd = d; b = m; } } return b; };

  // ------------------------------------------------------------ sprays
  const twigs: number[] = [];
  N.forEach((n, k) => { if (n.sys >= 0 && (n.grow || n.twig) && n.load <= 10 && n.p[1] > h.clear + 0.2) twigs.push(k); });
  const weight = (n: Node) => {
    const rho = Math.hypot(n.p[0], n.p[2]), patch = clamp01(0.5 + noise3((n.p[0] / S) * 0.8 + v * 9, (n.p[1] / S) * 0.9, (n.p[2] / S) * 0.8));
    const w = (n.kids.length ? 1 : 1.4) * (0.35 + 1.3 * patch);
    // Keep the banyan's limbs and the casuarina's core open.
    if (form === 'banyan') return (0.8 + 0.4 * patch) * (0.1 + 0.9 * clamp01((n.p[1] - h.base - 5 * clamp01(1 - rho / 9)) / 2.5));
    if (form === 'casuarina') return (0.5 + patch) * (0.08 + clamp01((rho - 0.8) / 2.5 - (n.p[1] - h.base) / 25));
    return w * (0.3 + 0.7 * clamp01(rho / (h.W * 0.3)));
  };
  const total = twigs.reduce((a, k) => a + weight(N[k]), 0);
  let insts: Inst[] = [];
  for (const k of twigs) {
    const n = N[k], mass = massOf(n.p), cnt = Math.floor((K.sprays * weight(n)) / total + r.next());
    const out = norm(sub(n.p, mass.c)), rad = norm(sub(n.p, T.centre)), edge = clamp01(Math.hypot(n.p[0], n.p[2]) / (h.W * 0.5));
    for (let i = 0; i < cnt; i++) {
      let m: Mod, Y: V3, face: V3;
      const side = rotate(perp(n.dir), n.dir, r.range(0, TAU));
      if (form === 'bucida') {
        // Sprays spread level along the tiers; the outer ones droop a little.
        m = r.pick(up0);
        Y = norm([n.dir[0] * 0.7 + rad[0] * 0.6 + side[0] * 0.7, 0.12 - 0.15 * edge * edge + r.gauss() * 0.15, n.dir[2] * 0.7 + rad[2] * 0.6 + side[2] * 0.7]);
        face = norm([rad[0] * (0.4 + 0.8 * edge) + r.gauss() * 0.5, 1.2 - 0.5 * edge + r.gauss() * 0.25, rad[2] * (0.4 + 0.8 * edge) + r.gauss() * 0.5]);
      } else if (form === 'trumpet') {
        const full = h.bloom! > 0.5;
        m = r.chance(h.bloom!) ? (full ? bl0[r.chance(0.6) ? 1 : 0] : bl0[0]) : r.pick(up0);
        Y = norm([n.dir[0] * 0.6 + rad[0] * 0.5 + side[0] * 0.6, 0.7 + r.gauss() * 0.3, n.dir[2] * 0.6 + rad[2] * 0.5 + side[2] * 0.6]);
        face = norm([out[0] * 0.6 + rad[0] * 0.8 + r.gauss() * 0.5, out[1] * 0.4 + 0.2 + r.gauss() * 0.4, out[2] * 0.6 + rad[2] * 0.8 + r.gauss() * 0.5]);
      } else if (form === 'banyan') {
        const hang = r.chance(clamp01((edge - 0.7) * 1.5 - out[1] * 0.5));
        m = r.pick(hang ? dn0 : up0);
        Y = hang ? norm([rad[0] * 0.6 + r.gauss() * 0.35, -1, rad[2] * 0.6 + r.gauss() * 0.35]) : norm([rad[0] * 0.4 + side[0] + r.gauss() * 0.4, 0.4 * out[1] + r.gauss() * 0.6, rad[2] * 0.4 + side[2] + r.gauss() * 0.4]);
        face = norm([out[0] * 0.5 + rad[0] + r.gauss() * 0.6, out[1] * 0.5 + rad[1] * 0.6 + 0.3 + r.gauss() * 0.35, out[2] * 0.5 + rad[2] + r.gauss() * 0.6]);
      } else {
        // Feathery plumes reach outward and hang.
        m = r.pick(dn0);
        Y = norm([rad[0] * 0.7 + side[0] * 0.4, r.range(-1, 0.1), rad[2] * 0.7 + side[2] * 0.4]);
        face = norm([rad[0] + r.gauss() * 0.8, 0.2 + r.gauss() * 0.3, rad[2] + r.gauss() * 0.8]);
      }
      Y = norm(madd(Y, face, -dot(Y, face) * 0.75));
      const o = madd(mix(N[n.parent].p, n.p, r.range(0, 1)), side, i ? 0.12 * S : 0);
      const I: Inst = { o, ...tilted(Y, face, K.lim), s: r.range(K.scale[0], K.scale[1]) * (form === 'banyan' && m.hang ? 1.1 : 1), m, c: o, k, tone: 1 + mass.tone * 0.05 + r.gauss() * (form === 'banyan' ? 0.04 : 0.07), hue: m.bloom ? 0 : mass.tone * 0.04 + r.gauss() * 0.04, flip: r.chance(0.5), mass };
      I.c = xf(I, ...C.get(m)!);
      insts.push(I);
    }
  }

  // Fit to the nominal size, measuring the card corners so the bounds land on target.
  const corners = (I: Inst): V3[] => {
    const c = man.cells[I.m.id], [W, H] = c.sizeM;
    return [0, 2, 3, 5].map((j) => xf(I, (c.outline![j][0] - c.pivot[0]) * W * 0.9, (c.outline![j][1] - c.pivot[1]) * H, 0));
  };
  for (let it = 0; it < 3; it++) {
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
    for (const I of insts) for (const p of corners(I)) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
    const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
    const sx = h.W / ((hi[0] - lo[0] + hi[2] - lo[2]) / 2), sy = (h.H - h.fork) / (hi[1] - h.fork);
    const fit = (p: V3): V3 => { const w = clamp01((p[1] - h.fork * 0.5) / (h.base - h.fork * 0.5 + 1)), q = 1 + (sx - 1) * w; return [(p[0] - cx * w) * q, p[1] > h.fork ? h.fork + (p[1] - h.fork) * sy : p[1], (p[2] - cz * w) * q]; };
    for (const n of N) n.p = fit(n.p);
    for (const m of T.masses) m.c = fit(m.c);
    T.centre = fit(T.centre);
    for (const I of insts) { I.o = fit(I.o); I.c = xf(I, ...C.get(I.m)!); }
  }

  const E = h.W / 2 + 3, vol = new Volume([-E, -1, -E], [E, h.H + 2, E], 0.4 * S, 0.18 / S);
  vol.s = 0.8 * S;
  let leaves = 0;
  for (const I of insts) {
    const P = I.m.pts, a = (I.m.area * I.s * I.s) / (P.length / 3);
    leaves += I.m.leaves;
    for (let i = 0; i < P.length; i += 3) vol.add(xf(I, P[i], P[i + 1], P[i + 2]), a);
  }
  vol.blur();
  const raw = insts.filter((_, i) => i % 4 === 0).map((I) => vol.sample(I.c)[0]).sort((a, b) => a - b);
  const v0 = raw[Math.floor(raw.length * 0.04)], v1 = raw[Math.floor(raw.length * 0.96)];
  const open = (x: number) => clamp01((x - v0) / Math.max(1e-3, v1 - v0));

  const A0 = insts.reduce((a, I) => a + area(I.m) * I.s * I.s, 0), before = insts.length;
  const jit = new Map(insts.map((I) => [I, vol.seen(I.c) + r.gauss() * (form === 'banyan' ? 0.12 : 0.04)]));
  insts = cull(insts, (I) => jit.get(I)!, (I) => area(I.m) * I.s * I.s, 0.15, cap(0));

  // ------------------------------------------------------------ cards
  const card = (m: Mesher, I: Inst, shape: Shape, flutter: number) => {
    const cell = man.cells[I.m.id], [u0, w0, u1, w1] = cell.rect, [ps, pt] = cell.pivot, [W, H] = cell.sizeM, nd = N[I.k];
    m.motion(nd.bend, nd.phase, Math.min(1, nd.osc + 0.1));
    const vert = (s: number, t: number, z: number, fl: number) => {
      const p = xf(I, (s - ps) * W, (t - pt) * H, z), q = vol.sample(p), e = open(q[0]);
      const g = norm([p[0] - T.centre[0], (p[1] - T.centre[1]) * 1.2 + 3 * S, p[2] - T.centre[2]]), l = norm(sub(p, I.mass.c));
      const n = norm([q[1] * 1.6 + g[0] * 0.5 + l[0] * 0.3 + I.Z[0] * 0.12, q[2] * 1.6 + g[1] * 0.5 + l[1] * 0.3 + I.Z[1] * 0.12 + 0.35, q[3] * 1.6 + g[2] * 0.5 + l[2] * 0.3 + I.Z[2] * 0.12]);
      const k = I.tone;
      m.color(k * (1 + I.hue + 0.03 * e), k, k * (1 - I.hue + 0.08 * (1 - e)), K.vis + (1 - K.vis) * e);
      m.vert(p[0], p[1], p[2], n[0], n[1], n[2], u0 + (u1 - u0) * s, w0 + (w1 - w0) * t, flutter * fl);
    };
    const b0 = m.n;
    emitCard(cell, shape, I.m.hang ? 0.15 : -0.22, I.flip ? 0.12 : -0.12, vert, (p, q, w) => m.tri(b0 + p, b0 + q, b0 + w));
  };

  // ------------------------------------------------------------ wood
  const CH = chains(T), ph = r.range(0, 40), [br, bg, bb] = K.bark;
  const barkCol = (m: Mesher, p: V3, n: V3, ao: number, gain = 1) => {
    const q = vol.sample(madd(p, n, 0.5 * S)), e = clamp01(0.45 + q[0] * 1.2);
    const big = noise3(p[0] * 0.6 + ph, p[1] * 0.45, p[2] * 0.6), fine = noise3(p[2] * 2.2 + p[0] * 2.2, p[1] * 1.1 + ph, p[0]);
    const k = (0.8 + 0.2 * clamp01(p[1] / 1.5)) * (1 + big * 0.12 + fine * 0.06) * (0.65 + 0.35 * ao) * (0.9 + 0.15 * e) * gain;
    m.color(k * br, k * bg, k * bb, clamp01((0.6 + 0.4 * ao) * (0.75 + 0.25 * e)));
  };
  const tube = (m: Mesher, pts: V3[], rad: number[], sides: number, mo: (i: number) => [number, number, number], gain = 1) => {
    let n = anyPerp(norm(sub(pts[1], pts[0])));
    const circ = (TAU * rad[0]) / K.tile, us = circ > 0.7 ? Math.max(1, Math.round(circ)) : Math.max(0.12, circ), b0 = m.n, off = mo(Math.min(1, pts.length - 1))[1];
    let vv = pts[0][1] / K.tile;
    for (let i = 0; i < pts.length; i++) {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      n = norm(madd(n, t, -dot(n, t)));
      const b = cross(t, n);
      if (i) vv += len(sub(pts[i], pts[i - 1])) / K.tile;
      m.motion(...mo(i));
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU, d = madd([n[0] * Math.cos(a), n[1] * Math.cos(a), n[2] * Math.cos(a)], b, Math.sin(a)), p = madd(pts[i], d, rad[i]);
        barkCol(m, p, d, 1, gain);
        m.vert(p[0], p[1], p[2], d[0], d[1], d[2], (k / sides) * us + off, vv);
      }
      if (i) for (let k = 0; k < sides; k++) { const q = b0 + (i - 1) * (sides + 1) + k; m.quad(q, q + 1, q + sides + 2, q + sides + 1); }
    }
  };

  // Smooth-union skin over the trunk and fork of the forking forms.
  let emitSkin = (_m: Mesher) => {};
  const cut = new Map<number[], number>();
  if (K.skin) {
    const caps: Capsule[] = [], skinY = h.fork + 2.4 * S, fig = form === 'banyan';
    CH.forEach((ch, ci) => {
      if (N[ch[1]].r < h.tr * 0.4 || N[ch[0]].p[1] > h.fork + 0.5) return;
      let e = 2;
      while (e < ch.length - 1 && N[ch[e]].p[1] < skinY && Math.hypot(N[ch[e]].p[0], N[ch[e]].p[2]) < 3.2) e++;
      cut.set(ch, e);
      if (ci === 0) caps.push({ a: [0, -1, 0], b: N[0].p, r0: h.tr, r1: h.tr, group: 0, d0: -0.6 });
      for (let i = 0; i < e; i++) {
        const A = N[ch[i]], B = N[ch[i + 1]];
        caps.push({ a: A.p, b: B.p, r0: i === 0 && ci ? B.r : A.r, r1: B.r * (i === e - 1 ? 0.75 : 1), group: ci, d0: A.dist });
      }
    });
    const a0 = r.range(0, TAU), nr = fig ? 9 : 5;
    for (let i = 0; i < nr; i++) {
      const a = a0 + ((i + r.range(-0.3, 0.3)) / nr) * TAU, d = dirAE(a, 0), L = h.tr * r.range(1.6, 2.2) * (fig ? 1.15 : 1);
      if (fig) {
        // Fused aerial roots wind up the trunk and splay into buttresses.
        const top = madd([0, r.range(2.4, 3.6), 0], dirAE(a + 0.5, 0), h.tr * 0.75), mid = madd([0, 1.2, 0], dirAE(a + 0.2, 0), h.tr * 0.95);
        const foot = madd([0, 0.1, 0], d, L * 0.7), end = madd([0, -0.4, 0], d, L), w = h.tr * r.range(0.22, 0.34);
        caps.push({ a: top, b: mid, r0: w * 0.8, r1: w, group: 1000 + i, d0: 0 }, { a: mid, b: foot, r0: w, r1: w * 0.9, group: 1000 + i, d0: 1 }, { a: foot, b: end, r0: w * 0.9, r1: w * 0.5, group: 1000 + i, d0: 2 });
      } else {
        caps.push({ a: madd([0, 0.8, 0], d, h.tr * 0.5), b: madd([0, -0.35, 0], d, L), r0: h.tr * 0.45, r1: h.tr * 0.25, group: 1000 + i, d0: 0 });
      }
    }
    const g = Math.min(1.3, h.tr / 0.45), cell = Math.max(0.035, 0.06 * g);
    const field = new Field(caps, cell, 0.3 * g, (x, y, z) => g * clamp01((skinY - 0.6 - y) / 1.5) * (0.04 * noise3(x * 1.8 + ph, y * 0.8, z * 1.8) + 0.02 * noise3(x * 4.5, y * 2 + ph, z * 4.5)), 0.5 * g);
    const dense = field.mesh(), keep: number[] = [];
    for (let i = 0; i < dense.idx.length; i += 3) if ([0, 1, 2].some((k) => dense.pos[dense.idx[i + k] * 3 + 1] > -0.4)) keep.push(dense.idx[i], dense.idx[i + 1], dense.idx[i + 2]);
    const fr = frames(caps);
    emitSkin = (m) => {
      const idx = simplify(dense.pos, Uint32Array.from(keep), K.skin), P = (i: number): V3 => [dense.pos[i * 3], dense.pos[i * 3 + 1], dense.pos[i * 3 + 2]];
      const info = new Map<number, { n: V3; ao: number }>(), made = new Map<string, number>();
      m.motion(0.03, 0, 0);
      for (let t = 0; t < idx.length; t += 3) {
        const ids = [idx[t], idx[t + 1], idx[t + 2]], ps = ids.map(P);
        let gi = field.nearest(mix(mix(ps[0], ps[1], 0.5), ps[2], 0.33)).c.group;
        if (gi >= 1000) gi = 0;
        const F = fr.get(gi)!, reps = Math.max(1, Math.round((TAU * F.r) / K.tile));
        const uv = ps.map((p) => {
          const { c, t: u } = field.nearest(p, gi), q = sub(p, mix(c.a, c.b, u));
          return [Math.atan2(dot(q, F.b), dot(q, F.n)) / TAU, (gi === 0 ? p[1] : c.d0 + u * len(sub(c.b, c.a))) / K.tile];
        });
        const vs = ids.map((vi, k) => {
          const w = uv[k][0] - uv[0][0] > 0.5 ? -1 : uv[k][0] - uv[0][0] < -0.5 ? 1 : 0, key = `${vi}:${gi}:${w}`;
          let o = made.get(key);
          if (o !== undefined) return o;
          let I = info.get(vi);
          if (!I) { const n = field.grad(ps[k], cell * 1.5); info.set(vi, (I = { n, ao: field.ao(ps[k], n) })); }
          barkCol(m, ps[k], I.n, I.ao);
          made.set(key, (o = m.vert(ps[k][0], ps[k][1], ps[k][2], I.n[0], I.n[1], I.n[2], (uv[k][0] + w) * reps + gi * 0.37, uv[k][1])));
          return o;
        });
        m.tri(vs[0], vs[1], vs[2]);
      }
    };
  }

  // Banyan roots: bunches of thin aerial strands hang from the limbs.
  interface Root { pts: V3[]; rad: number[] }
  const roots: Root[] = [];
  if (form === 'banyan') {
    const cand = N.map((_, k) => k).filter((k) => N[k].fixed && N[k].sys >= 0 && N[k].r > 0.1 && N[k].p[1] < 9);
    let k = r.pick(cand);
    for (let i = 0; i < 110; i++) {
      if (i % 6 === 0) k = r.pick(cand);
      const p = madd(N[k].p, N[k].dir, r.range(-0.5, 0.5)), L = Math.min(p[1] - 2.4, r.range(0.8, 3.0)), w = r.range(0.016, 0.032);
      if (L > 0.5) roots.push({ pts: [p, [p[0] + r.gauss() * 0.04, p[1] - L, p[2] + r.gauss() * 0.04]], rad: [w, w * 0.7] });
    }
  }

  const order = CH.slice().sort((a, b) => (b === CH[0] ? 1 : 0) - (a === CH[0] ? 1 : 0) || N[b[1]].r - N[a[1]].r);
  const U = h.tr / 0.4;
  const fine = order.filter((ch) => N[ch[1]].twig || (!N[ch[1]].fixed && N[ch[1]].r < 0.03 * U && ch.length > 2)), fineSet = new Set(fine);
  const emitWood = (m: Mesher, lod: number) => {
    if (!lod) emitSkin(m);
    const cap = lod ? K.wood[lod] : K.wood[0] * 0.87, drawn = new Set<number>();
    if (lod < 2) for (const R of roots.slice(0, Math.floor((K.wood[lod] * 0.14) / 6))) tube(m, R.pts, R.rad, 3, () => [0.02, 0, 0], 0.7);
    const mo = (ns: Node[]) => (i: number): [number, number, number] => [ns[i].bend, ns[Math.max(1, i)].phase, ns[i].osc];
    for (const ch of order) {
      if (fineSet.has(ch)) continue;
      if (!lod && ch !== CH[0] && !drawn.has(ch[0])) continue;
      const r0 = N[ch[1]].r, q = r0 / U;
      if (q < [0.012, 0.03, 0.06, 0.12][lod]) break;
      const s0 = !lod && cut.has(ch) ? cut.get(ch)! - 2 : 0;
      const sides = !lod ? (q > 0.3 ? 9 : q > 0.2 ? 7 : q > 0.12 ? 5 : q > 0.07 ? 4 : 3) : lod === 1 ? (q > 0.3 ? 7 : q > 0.15 ? 5 : 3) : lod === 2 ? (q > 0.3 ? 5 : 3) : q > 0.3 ? 4 : 3;
      const stride = !lod ? (q > 0.2 ? 1 : q > 0.06 ? 2 : 3) : [1, q > 0.2 ? 2 : 3, 4, 7][lod];
      let end = ch.length - 1;
      while (end > s0 + 1 && N[ch[end]].r / U < [0.01, 0.02, 0.04, 0.07][lod]) end--;
      const ix: number[] = [];
      for (let i = s0; i < end; i += stride) ix.push(i);
      ix.push(end);
      if (m.tris + (ix.length - 1) * sides * 2 > cap) continue;
      for (let i = 0; i <= end; i++) drawn.add(ch[i]);
      const rad = ix.map((i, j) => (j ? N[ch[i]].r : s0 > 0 ? N[ch[i]].r * 0.85 : ch === CH[0] ? h.tr * 1.4 : r0 * 1.05));
      if (lod >= 2) for (let j = 0; j < rad.length; j++) rad[j] = Math.max(rad[j], 0.06 * Math.min(1.2, U));
      const ns = ix.map((i) => N[ch[i]]);
      tube(m, ns.map((n) => n.p), rad, sides, mo(ns));
    }
    if (lod) return;
    const seen = (ch: number[]) => { const p = N[ch[1]].p; return p[1] - T.centre[1] - 0.6 * Math.hypot(p[0], p[2]); };
    const held0 = fine.filter((ch) => drawn.has(ch[0])).sort((a, b) => seen(a) - seen(b)), room = Math.max(1, Math.floor((K.wood[0] - m.tris) / 12));
    const held = held0.slice(0, Math.max(Math.ceil(held0.length * 0.6), room)), step = Math.max(1, held.length / room);
    for (let f = 0; f < held.length && m.tris + 12 <= K.wood[0]; f += step) {
      const ch = held[Math.floor(f)], e = Math.min(ch.length - 1, 3), ns = [0, e >> 1, e].map((i) => N[ch[i]]);
      tube(m, ns.map((n) => n.p), [N[ch[1]].r, ns[1].r, ns[2].r * 0.7], 3, mo(ns));
    }
  };

  // ------------------------------------------------------------ LODs
  const place = (I: Inst) => { I.o = [0, 0, 0]; I.o = sub(I.c, xf(I, ...C.get(I.m)!)); return I; };
  const merged = (lod: number, count: number): Inst[] => {
    const top = Math.max(...mods.map((m) => m.lod)), pool = mods.filter((m) => m.lod === Math.min(top, lod - K.merge + 1));
    const blP = pool.filter((m) => m.bloom), grP = pool.filter((m) => !m.bloom), rr = new Rng(`lod:${h.seed}:${lod}`);
    const sq = form === 'bucida' ? 1.8 : 1;
    let cell = Math.cbrt(((h.W * h.W * (h.H - h.base)) / count) * 0.5), groups: Inst[][] = [];
    for (let it = 0; it < 10; it++) {
      const g = new Map<string, Inst[]>();
      for (const I of insts) { const k = `${Math.floor(I.c[0] / cell)},${Math.floor((I.c[1] * sq) / cell)},${Math.floor(I.c[2] / cell)}`; (g.get(k) ?? g.set(k, []).get(k)!).push(I); }
      groups = [...g.values()];
      if (groups.length <= count && groups.length > count * 0.88) break;
      cell *= Math.pow(groups.length / (count * 0.95), 0.45);
    }
    groups = groups.sort((a, b) => b.length - a.length).slice(0, count);
    const kept = groups.reduce((a, g) => a + g.reduce((s, I) => s + area(I.m) * I.s * I.s, 0), 0);
    const mean = kept / groups.length, even = (A: number) => 0.5 * A + 0.5 * mean;
    return groups.map((g) => {
      let c: V3 = [0, 0, 0], Y: V3 = [0, 0, 0], Z: V3 = [0, 0, 0], A = 0, tone = 0, bloom = 0;
      for (const I of g) { c = madd(c, I.c, 1 / g.length); Y = madd(Y, I.Y, 1); Z = madd(Z, I.Z, 1); A += area(I.m) * I.s * I.s; bloom += +!!I.m.bloom; tone += I.tone / g.length; }
      const m = rr.pick(blP.length && rr.chance(bloom / g.length) ? blP : grP), out = norm(sub(c, T.centre));
      Y = form === 'casuarina' ? norm([out[0] * 0.7 + rr.gauss() * 0.3, -0.8, out[2] * 0.7 + rr.gauss() * 0.3]) : norm(madd(norm(Y), rr.dir(), 0.4));
      Z = norm(madd(madd(norm(Z), out, 0.6), rr.dir(), 0.7));
      const s = Math.min(2.2, (Math.sqrt((even(A) * (Math.min(A0 * K.lodk[lod], cap(lod)) / kept)) / area(m))));
      const B = form === 'banyan' && out[1] > 0.3 && rr.chance(0.35) ? level(Math.atan2(out[2], out[0]), rr.range(0.25, 0.5), rr.range(0, TAU)) : tilted(Y, Z, K.lim);
      return place({ o: c, ...B, s, m, c, k: g[0].k, tone, hue: m.bloom ? 0 : g[0].hue, flip: rr.chance(0.5), mass: g[0].mass });
    });
  };
  const crossed = (I: Inst, i: number): Inst => {
    let a = i % 2 ? 1.15 : -1.15;
    if (Math.abs(rotate(I.Z, I.Y, a)[1]) > K.lim && Math.abs(rotate(I.Z, I.Y, -a)[1]) < Math.abs(rotate(I.Z, I.Y, a)[1])) a = -a;
    return place({ ...I, ...tilted(I.Y, rotate(I.Z, I.Y, a), K.lim), s: I.s * 0.8, flip: !I.flip });
  };

  const lods: PlantLod[] = [], cards: number[] = [], leafArea: number[] = [];
  for (let lod = 0; lod < 4; lod++) {
    const wood = new Mesher(), leaf = new Mesher();
    emitWood(wood, lod);
    const budget = K.budget[lod] - wood.tris, shape: Shape = lod && lod < 3 ? 'dome' : 'quad';
    const list = lod ? merged(lod, Math.floor(budget / SHAPE_TRIS[shape])) : insts.length * 4 > budget ? Array.from({ length: Math.floor(budget / 4) }, (_, i) => insts[Math.floor((i * insts.length) / Math.floor(budget / 4))]) : insts;
    for (const I of list) card(leaf, I, lod ? shape : 'arch', lod ? 0.3 : 1);
    const all = [...list];
    if (!lod) {
      const outer = list.filter((I) => open(vol.sample(I.c)[0]) > 0.4);
      let used = list.reduce((a, I) => a + area(I.m) * I.s * I.s, 0);
      const extra = Math.min(Math.floor((budget - leaf.tris) / 3), outer.length, Math.floor(list.length * (form === 'casuarina' ? 0.2 : 0.4)));
      for (let i = 0; i < extra; i++) {
        const J = crossed(outer[Math.floor((i * outer.length) / extra)], i);
        if ((used += area(J.m) * J.s * J.s) > cap(0)) break;
        card(leaf, J, 'crease', 1); all.push(J);
      }
    }
    cards.push(all.length);
    leafArea.push(+(all.reduce((a, I) => a + area(I.m) * I.s * I.s, 0) / footprint(h.W)).toFixed(2));
    lods.push({ parts: [{ atlas: BARK, geometry: wood.finish() }, { atlas: K.atlas, geometry: leaf.finish() }] });
  }
  const model = makeModel(K.id, v, lods as unknown as [PlantLod, PlantLod, PlantLod], { sway: K.sway, branchSway: 0.12, clearHeight: h.clear });
  return { model, stats: { nodes: N.length, branches: CH.length, orders: Math.max(...N.map((n) => n.order)), sourceLeaflets: leaves, cards, leafArea, trimmed: +(1 - insts.length / before).toFixed(2), rawVis: [+v0.toFixed(3), +v1.toFixed(3)] } };
}
