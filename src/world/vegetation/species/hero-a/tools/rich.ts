// City angsana and yellow flame. Foliage grows along the outer twigs of a repeatedly forking
// frame (frame.ts): hanging strands on the angsana, layered fans on the yellow flame. The inner
// limbs stay bare. Both tiers share one frame.
import { Rng, anyPerp, clamp01, cross, dot, len, madd, makeModel, norm, sub, type V3 } from '../../../core/build';
import type { SpeciesId } from '../../../core/catalog';
import type { AtlasManifest, PlantLod } from '../../../core/model';
import { BARK, FLAME_BARK, FRONDS, TUFTS } from '../index';
import { SHAPE_TRIS, emitCard, footprint, opaque, type Shape } from './cards';
import { growFrame, type Clump, type Form } from './frame';
import { TAU, dirAE } from './grow';
import { Mesher } from './mesh';
import { noise3 } from './skin';
import type { Mod } from './tree';
import { Volume } from './volume';
import { frameWood, type WoodOpts } from './wood';

export interface Rich extends WoodOpts {
  id: SpeciesId; atlas: string; barkAtlas: string; bake: string; set: string; habits: Form[];
  budget: number[]; leaf: number[];
  /** Smallest cluster scale. */
  scale: number;
  /** Share of near clusters bent along their length. */
  arch: number;
  blooms: number[]; sway: number;
}

type Habit = Omit<Form, 'seed' | 'reach' | 'open' | 'sp'>;
const forms = (id: string, sp: Form['sp'], list: Habit[]): Form[] => list.map((h, v) => ({ ...h, sp, reach: 0, open: 1, seed: `${id}:${v}` }));

/** Medium tier. Variant meanings follow the original trees. */
export const RICH: Rich[] = [
  // 0: moderate drape with ferns. 1: taller roadside fork, fuller crown. 2: low fork, long curtains.
  { id: 'angsana', atlas: TUFTS, barkAtlas: BARK, bake: 'tufts', set: 'angsana', budget: [26000, 7500, 2800, 600], wood: [7500, 1800, 650, 150], skin: 2200,
    leaf: [4.6, 3.6, 2.9, 2.7], scale: 0.85, arch: 0.2, blooms: [0, 0, 0], tile: 2.0, moss: 0.6, bark: 1.15, lichen: 0.6, sway: 0.3,
    habits: forms('angsana', 'angsana', [
      { H: 17.2, W: 16.2, fork: 3.2, tr: 0.46, lean: 0.3, limbs: 6, stems: 2, base: 6.2, clear: 4.6, waist: 0.4, shell: 0.5, gaps: 0.3, lump: 0.14, drape: 2.4, ferns: 8 },
      { H: 17.8, W: 15.8, fork: 4.0, tr: 0.44, lean: 0.25, limbs: 6, stems: 3, base: 6.4, clear: 5.0, waist: 0.42, shell: 0.55, gaps: 0.2, lump: 0.12, drape: 1.5, ferns: 0 },
      { H: 16.4, W: 17.2, fork: 2.8, tr: 0.48, lean: 0.35, limbs: 7, stems: 3, base: 8.6, clear: 3.4, waist: 0.45, shell: 0.5, gaps: 0.3, lump: 0.2, drape: 5.0, ferns: 8 },
    ]) },
  // 0 in full flower, 1 lightly flowering.
  { id: 'yellow-flame', atlas: FRONDS, barkAtlas: FLAME_BARK, bake: 'fine', set: 'flame', budget: [24000, 7000, 2800, 600], wood: [6000, 1600, 600, 140], skin: 1200,
    leaf: [4.4, 3.5, 2.9, 2.7], scale: 0.75, arch: 0.2, blooms: [1100, 160], tile: 1.6, moss: 0.3, bark: 1.45, lichen: 0.8, sway: 0.28,
    habits: forms('yellow-flame', 'flame', [
      { H: 14.0, W: 13.8, fork: 3.2, tr: 0.3, lean: 0.25, limbs: 6, stems: 3, base: 5.0, clear: 4.4, waist: 0.4, shell: 0.5, gaps: 0.35, lump: 0.15, drape: 0, ferns: 0 },
      { H: 14.4, W: 13.6, fork: 3.6, tr: 0.29, lean: 0.3, limbs: 6, stems: 3, base: 5.2, clear: 4.6, waist: 0.4, shell: 0.5, gaps: 0.4, lump: 0.15, drape: 0, ferns: 0 },
    ]) },
];

/** High tier: the same trees with smaller clusters, more of them bent, and finer wood. */
const RICHER: Record<string, Partial<Rich>> = {
  angsana: { budget: [44000, 11000, 3400, 700], wood: [11000, 2400, 800, 160], skin: 3200, leaf: [4.8, 3.7, 2.9, 2.7], scale: 0.65 },
  'yellow-flame': { budget: [42000, 11000, 3400, 700], wood: [9000, 2200, 750, 150], skin: 1800, leaf: [4.6, 3.6, 2.9, 2.7], scale: 0.6, blooms: [1700, 240] },
};
export const RICH_HIGH: Rich[] = RICH.map((K) => ({ ...K, arch: 0.5, ...RICHER[K.id] }));

interface Leaf { o: V3; c: V3; X: V3; Y: V3; Z: V3; s: number; m: Mod; k: number; cl: Clump; tone: number; hue: number; mute: number; flip: boolean; seen: number; area: number; fixed?: { n: V3; e: number } }

function basis(Y: V3, up: V3) {
  let X = cross(Y, up);
  X = len(X) < 0.05 ? anyPerp(Y) : norm(X);
  return { X, Y, Z: cross(X, Y) };
}
const UP: V3 = [0, 1, 0];
const isSide = (m: Mod) => m.id.includes('side');

export function buildRich(v: number, man: AtlasManifest, all: Mod[], K: Rich) {
  const h = K.habits[v], flame = h.sp === 'flame';
  const mods = all.filter((m) => m.set === K.set || m.set === 'fern');
  const F = growFrame(h), T = F.T, N = T.n, r = new Rng(`rich:${h.seed}`);
  const C = new Map(mods.map((m) => { const c: V3 = [0, 0, 0]; for (let i = 0; i < m.pts.length; i++) c[i % 3] += m.pts[i] / (m.pts.length / 3); return [m, c]; }));
  const solid = new Map(mods.map((m) => [m, opaque(man.cells[m.id], m).area]));
  const fp = footprint(h.W), cap = (lod: number) => K.leaf[lod] * fp;
  const pool = (lod: number, alt = false, bloom = false) => mods.filter((m) => m.set === K.set && m.lod === lod && (m.hang || isSide(m)) === alt && !!m.bloom === bloom);
  const own = { tone: [1, 0.96, 1.04][v % 3], hue: (flame ? -0.04 : -0.03) + [0, 0.015, -0.015][v % 3] };

  // Occlusion from the foliage sites.
  const vol = new Volume([-13, -1, -13], [13, h.H + 3, 13], 0.4, 0.4);
  vol.s = 0.7;
  const per = (cap(0) * 1.2) / F.sites.length;
  for (const s of F.sites) for (let i = 0; i < 16; i++) {
    const d = r.dir(), q = 0.8 * Math.sqrt(r.next());
    vol.add([s.p[0] + d[0] * q, s.p[1] + d[1] * q * 0.7 - (flame ? 0 : r.next() * h.drape * 0.6), s.p[2] + d[2] * q], per / 16);
  }
  vol.blur();
  const wood = frameWood(F, K, vol), woods = [0, 1, 2, 3].map(wood);

  const place = (o: V3, B: { X: V3; Y: V3; Z: V3 }, s: number, m: Mod, k: number, cl: Clump, rr: Rng): Leaf => {
    const c0 = C.get(m)!, flip = rr.chance(0.5);
    const c = madd(madd(madd(o, B.X, c0[0] * s * (flip ? -1 : 1)), B.Y, c0[1] * s), B.Z, c0[2] * s);
    return { o, c, ...B, s, m, k, cl, tone: cl.tone * own.tone * (1 + rr.gauss() * 0.06), hue: cl.hue + own.hue + rr.gauss() * 0.02, mute: (flame ? -0.1 : -0.05) + rr.gauss() * 0.04, flip, seen: 0, area: solid.get(m)! * s * s };
  };
  const centred = (c: V3, B: { X: V3; Y: V3; Z: V3 }, s: number, m: Mod, k: number, cl: Clump, rr: Rng) => {
    const L = place(c, B, s, m, k, cl, rr);
    L.o = madd(c, sub(L.c, c), -1); L.c = c;
    return L;
  };

  // ------------------------------------------------------------ near clusters along the twigs
  const up0 = pool(0), alt0 = pool(0, true), bl0 = pool(0, false, true), ferns = mods.filter((m) => m.set === 'fern');
  const avg = (P: Mod[]) => P.reduce((a, m) => a + solid.get(m)!, 0) / Math.max(1, P.length);
  const nb = K.blooms[v], bs = K.arch > 0.3 ? 1.0 : 1.2;
  const budget0 = K.budget[0] - woods[0].tris - nb * 4 - h.ferns * 8;
  const room = cap(0) - nb * 2 * avg(bl0) * bs * bs;
  const meanA = 0.5 * (avg(up0) + avg(alt0));
  const want = Math.min(Math.floor(budget0 / (2 + 2 * K.arch)), Math.floor(room / (meanA * K.scale ** 2)));
  const sMid = Math.sqrt(room / (want * meanA));
  const cand: Leaf[] = [];
  const totalW = F.sites.reduce((a, s) => a + s.clump.w, 0);
  for (const S of F.sites) {
    const n = Math.ceil((want * 1.6 * S.clump.w) / totalW);
    // Nodes of the twig that leads to this site.
    const tw = [S.k];
    for (let i = 0; i < 3 && N[tw[i]].parent > 0 && N[tw[i]].load < 4; i++) tw.push(N[tw[i]].parent);
    const out = norm([S.p[0], 0, S.p[2]]), az = Math.atan2(out[2], out[0]);
    const rel = (S.p[1] - h.base) / (h.H - h.base);
    // Strand length varies across the crown.
    const drop = h.drape * (0.2 + 1.5 * clamp01(0.45 + 1.4 * noise3(S.p[0] * 0.7 + 3, 5 + v, S.p[2] * 0.7))) * (1 - 0.8 * clamp01(rel * (h.drape > 4 ? 1.0 : 1.3))) * r.range(0.7, 1.2);
    const spread = 0.75 * S.clump.w;
    for (let i = 0; i < n; i++) {
      const j = Math.min(tw.length - 1, Math.floor(r.next() * r.next() * tw.length * 1.5)), k = tw[j], nd = N[k];
      const d = r.dir(), q = spread * Math.sqrt(r.next());
      let o: V3 = [nd.p[0] + d[0] * q, nd.p[1] + d[1] * q * 0.6, nd.p[2] + d[2] * q];
      const s = sMid * r.range(0.72, 1.28);
      let L: Leaf;
      if (flame) {
        if (r.chance(0.4)) {
          // A minority stand up so layers keep body from the side.
          L = place(o, basis(norm([out[0] * 0.5 + r.gauss() * 0.3, 1, out[2] * 0.5 + r.gauss() * 0.3]), dirAE(az + r.gauss() * 0.9, 0.35 + r.gauss() * 0.3)), s, r.pick(alt0), k, S.clump, r);
        } else {
          const a = az + r.gauss() * 1.1;
          L = place(o, basis(dirAE(a, 0.15 + r.gauss() * 0.3), dirAE(a + r.gauss() * 1.2, 1.05 + r.gauss() * 0.3)), s, r.pick(up0), k, S.clump, r);
        }
      } else if (r.chance(rel > 0.8 ? 0.45 : 0.75)) {
        const t = drop > 1.5 ? Math.pow(r.next(), 0.8) : r.next();
        // Long strands stay narrow so they read as separate curtains.
        const w = drop > 2.5 ? 0.55 : 0.7;
        o = [nd.p[0] + d[0] * q * w + out[0] * 0.3 * t, o[1] - drop * t, nd.p[2] + d[2] * q * w + out[2] * 0.3 * t];
        L = place(o, basis(norm([out[0] * 0.25 + r.gauss() * 0.2, -1, out[2] * 0.25 + r.gauss() * 0.2]), dirAE(az + r.gauss() * 0.9, 0.25 + r.gauss() * 0.3)), s, r.pick(alt0), k, S.clump, r);
      } else {
        const a = az + r.gauss() * 1.0;
        L = place(o, basis(dirAE(a, -0.1 + r.gauss() * 0.35), dirAE(a + r.gauss(), 0.9 + r.gauss() * 0.35)), s, r.pick(up0), k, S.clump, r);
      }
      if (L.c[1] < h.clear + 0.3) continue;
      L.seen = vol.seen(L.c) + r.gauss() * 0.15;
      cand.push(L);
    }
  }
  cand.sort((a, b) => b.seen - a.seen);
  const leaves = cand.slice(0, want);
  let used = leaves.reduce((a, L) => a + L.area, 0);
  const grow = Math.min(1.2, Math.sqrt(room / used));
  for (const L of leaves) { L.s *= grow; L.area *= grow * grow; L.c = madd(L.o, sub(L.c, L.o), grow); }
  used *= grow * grow;

  // ------------------------------------------------------------ shading shared by every level
  const raw = leaves.filter((_, i) => i % 7 === 0).map((L) => vol.sample(L.c)[0]).sort((a, b) => a - b);
  const v0 = raw[Math.floor(raw.length * 0.03)], v1 = raw[Math.floor(raw.length * 0.95)];
  const shade = (p: V3, cl: Clump, Z: V3) => {
    const q = vol.sample(p), l = norm([p[0] - cl.c[0], p[1] - cl.c[1] + cl.R * 0.5, p[2] - cl.c[2]]);
    const g = norm([p[0], (p[1] - T.centre[1]) * 1.2 + 2, p[2]]);
    const n = norm([0, 1, 2].map((i) => l[i] * 0.9 + q[i + 1] * 1.2 + g[i] * 0.7 + Z[i] * 0.1 + (i === 1 ? 0.45 : 0)) as V3);
    const e = clamp01(0.7 * clamp01((q[0] - v0) / Math.max(1e-3, v1 - v0)) + 0.38 * clamp01(0.35 + 0.8 * l[1]));
    return { n, e };
  };

  const card = (m: Mesher, L: Leaf, shape: Shape, flutter: number) => {
    const cell = man.cells[L.m.id], [u0, w0, u1, w1] = cell.rect, [ps, pt] = cell.pivot, [W, H] = cell.sizeM, nd = N[L.k];
    m.motion(nd.bend, nd.phase, Math.min(1, nd.osc + 0.1));
    const b0 = m.n;
    emitCard(cell, shape, L.m.hang ? 0.12 : -0.22, L.flip ? 0.12 : -0.12, (s, t, z, fl) => {
      const x = (s - ps) * W * L.s * (L.flip ? -1 : 1), y = (t - pt) * H * L.s, zz = z * L.s;
      const p: V3 = [L.o[0] + L.X[0] * x + L.Y[0] * y + L.Z[0] * zz, L.o[1] + L.X[1] * x + L.Y[1] * y + L.Z[1] * zz, L.o[2] + L.X[2] * x + L.Y[2] * y + L.Z[2] * zz];
      const { n, e } = L.fixed ?? shade(p, L.cl, L.Z), k = L.fixed ? L.tone : L.tone * (1.1 - 0.2 * e);
      m.color(k * (1 + L.hue + L.mute * 0.5), k, k * (1 - L.hue + L.mute), 0.55 + 0.4 * e);
      m.vert(p[0], p[1], p[2], n[0], n[1], n[2], u0 + (u1 - u0) * s, w0 + (w1 - w0) * t, flutter * fl);
    }, (a, b, c) => m.tri(b0 + a, b0 + b, b0 + c));
  };

  // ------------------------------------------------------------ flowers and ferns
  const extra: Leaf[] = [];
  const pair = (L: Leaf) => { extra.push(L, { ...L, X: L.Z, Z: [-L.X[0], -L.X[1], -L.X[2]], flip: !L.flip }); };
  const flowering = (p: V3) => noise3(p[0] * 0.6, p[1] * 0.6 + 3 + v, p[2] * 0.6);
  if (nb) {
    const score = leaves.map((L) => { const e = shade(L.c, L.cl, L.Z).e, up = (L.c[1] - L.cl.c[1]) / L.cl.R; return { L, e, q: e + 0.5 * up + 0.7 * flowering(L.c) + r.gauss() * 0.4 }; });
    score.sort((a, b) => b.q - a.q);
    for (const { L, e } of score.slice(0, nb)) {
      const out = norm([L.c[0], 0, L.c[2]]), Y = norm([out[0] * 0.3 + r.gauss() * 0.15, 1, out[2] * 0.3 + r.gauss() * 0.15]);
      const B = place(madd(L.c, Y, -0.12), basis(Y, dirAE(r.range(0, TAU), 0)), bs * r.range(0.75, 1.25), r.pick(bl0), L.k, L.cl, r);
      pair({ ...B, tone: (0.75 + 0.15 * e) * r.range(0.9, 1.08), hue: r.gauss() * 0.04, mute: 0, fixed: { n: norm(madd(out, UP, 1.5)), e: 1 } });
    }
  }
  if (h.ferns && ferns.length) {
    const spots = N.map((_, i) => i).filter((i) => N[i].sys >= 0 && N[i].r > 0.12 && N[i].p[1] > h.fork + 0.5 && N[i].p[1] < h.base + 2 && N[i].dir[1] < 0.8);
    const taken: V3[] = [];
    for (let t = 0; t < 200 && taken.length < h.ferns && spots.length; t++) {
      const k = r.pick(spots), p = N[k].p;
      if (taken.some((q) => len(sub(q, p)) < 1.8)) continue;
      taken.push(p);
      const B = place(madd(p, UP, N[k].r * 0.7), basis(UP, dirAE(r.range(0, TAU), 0)), r.range(1.0, 1.5), ferns[0], k, F.clumps[0], r);
      pair({ ...B, tone: 1, hue: 0, mute: 0, fixed: { n: norm(madd(norm([p[0], 0, p[2]]), UP, 1.2)), e: 0.6 } });
    }
  }

  // ------------------------------------------------------------ coarser levels
  // Coarser levels keep a thinned, enlarged share of the flower heads.
  const carried = (lod: number): Leaf[] => {
    if (!nb) return [];
    const rr = new Rng(`rich-carry:${h.seed}:${lod}`), src = extra;
    const n = Math.min(src.length, Math.floor(((K.budget[lod] - woods[lod].tris) / 2) * [0, 0.15, 0.12, 0.1][lod] * (nb / K.blooms[0])));
    const k = Math.min([0, 1.4, 2, 2.6][lod], Math.sqrt((src.length / Math.max(1, n)) * 0.6));
    return src.map((L) => ({ L, q: rr.next() })).sort((a, b) => a.q - b.q).slice(0, n).map(({ L }) => {
      const c = madd(L.c, L.fixed!.n, 0.1 * lod);
      return { ...L, c, o: madd(c, sub(L.o, L.c), k), s: L.s * k, area: L.area * k * k };
    });
  };
  const merged = (lod: number, count: number, keep: Leaf[]): Leaf[] => {
    const lv = Math.min(2, lod), rr = new Rng(`rich-lod:${h.seed}:${lod}`);
    let cell = Math.cbrt(((h.W * h.W * (h.H - h.base)) / count) * 0.4), groups: Leaf[][] = [];
    for (let it = 0; it < 14; it++) {
      const g = new Map<number, Leaf[]>();
      for (const L of leaves) { const k = Math.floor(L.c[0] / cell + 100) + 256 * Math.floor(L.c[1] / (cell * (flame ? 0.8 : 1.3)) + 100) + 65536 * Math.floor(L.c[2] / cell + 100); (g.get(k) ?? g.set(k, []).get(k)!).push(L); }
      groups = [...g.values()];
      if (groups.length <= count && groups.length > count * 0.92) break;
      cell *= Math.pow(groups.length / (count * 0.97), 0.5);
    }
    groups = groups.sort((a, b) => b.length - a.length).slice(0, count);
    const sum = (g: Leaf[]) => g.reduce((s, L) => s + L.area, 0);
    const kept = groups.reduce((a, g) => a + sum(g), 0), share = (Math.min(cap(lod), used * 1.15) - sum(keep)) / kept, mean = kept / groups.length;
    const flower = nb ? (0.7 * nb) / K.blooms[0] : 0;
    return groups.map((g) => {
      let c: V3 = [0, 0, 0], tone = 0, hue = 0, alt = 0;
      for (const L of g) { c = madd(c, L.c, 1 / g.length); tone += L.tone / g.length; hue += L.hue / g.length; alt += +(L.m.hang || isSide(L.m)); }
      const { cl, k } = g[0], az = Math.atan2(c[2], c[0]), e = shade(c, cl, UP).e;
      let B: { X: V3; Y: V3; Z: V3 }, P: Mod[];
      if (flame) {
        const side = rr.chance(lod === 3 ? 0.35 : 0.45), bloom = rr.chance(flower * clamp01(0.3 + e + 0.4 * flowering(c)));
        P = pool(lv, side, bloom);
        if (!P.length) P = bloom ? pool(lv, !side, true) : pool(lv, !side);
        const m = rr.pick(P);
        B = isSide(m) ? basis(norm([Math.cos(az) * 0.3, 1, Math.sin(az) * 0.3]), dirAE(az + rr.gauss() * 0.8, 0.3 + rr.gauss() * 0.25))
          : basis(dirAE(az + rr.gauss() * 0.8, 0.1 + rr.gauss() * 0.25), dirAE(az + rr.gauss(), 1.0 + rr.gauss() * 0.3));
        P = [m];
      } else if (alt > g.length * 0.45 && (lod < 3 || rr.chance(0.5))) {
        P = pool(lv, true);
        B = basis(norm([Math.cos(az) * 0.2 + rr.gauss() * 0.15, -1, Math.sin(az) * 0.2 + rr.gauss() * 0.15]), dirAE(az + rr.gauss() * 0.8, (lod === 3 ? 0.5 : 0.25) + rr.gauss() * 0.3));
      } else {
        P = pool(lv);
        const Z = norm(madd(dirAE(az, 0.8), rr.dir(), 0.6)); let Y: V3 = dirAE(az + rr.gauss() * 0.7, 0);
        Y = madd(Y, Z, -dot(Y, Z));
        B = basis(len(Y) < 0.1 ? anyPerp(Z) : norm(Y), Z);
      }
      const m = rr.pick(P), s = Math.sqrt(((0.6 * sum(g) + 0.4 * mean) * share) / solid.get(m)!);
      return { ...centred(c, B, s, m, k, cl, rr), tone: tone * (1 + rr.gauss() * 0.03), hue };
    });
  };

  const lods: PlantLod[] = [], cards: number[] = [], leafArea: number[] = [];
  for (let lod = 0; lod < 4; lod++) {
    const leaf = new Mesher();
    let list: Leaf[];
    if (lod) {
      const shape: Shape = lod < 3 ? 'crease' : 'quad';
      const keep = carried(lod);
      list = merged(lod, Math.floor((K.budget[lod] - woods[lod].tris - keep.length * 2) / SHAPE_TRIS[shape]), keep);
      for (const L of list) card(leaf, L, shape, 0.3);
      for (const L of keep) card(leaf, L, 'quad', 0.3);
      list = [...list, ...keep];
    } else {
      let spare = Math.floor((K.budget[0] - woods[0].tris - extra.length * 2 - leaves.length * 2) / 2);
      for (const L of leaves) card(leaf, L, spare-- > 0 ? 'arch' : 'fold', 1);
      for (const B of extra) card(leaf, B, 'quad', 0.6);
      list = [...leaves, ...extra];
    }
    cards.push(list.length);
    leafArea.push(+(list.reduce((a, L) => a + L.area, 0) / fp).toFixed(2));
    lods.push({ parts: [{ atlas: K.barkAtlas, geometry: woods[lod].finish() }, { atlas: K.atlas, geometry: leaf.finish() }] });
  }
  // Fit the finished tree to its nominal size.
  const model = makeModel(K.id, v, lods as unknown as [PlantLod, PlantLod, PlantLod], { sway: K.sway, branchSway: 0.14, clearHeight: h.clear });
  const kx = h.W / model.crown, ky = (h.H - h.fork) / (model.height - h.fork);
  for (const l of lods) for (const { geometry: g } of l.parts) for (let i = 0; i < g.vertexCount; i++) {
    const y = g.position[i * 3 + 1], w = 1 + (kx - 1) * clamp01((y - 1) / h.fork);
    g.position[i * 3] *= w; g.position[i * 3 + 2] *= w;
    if (y > h.fork) g.position[i * 3 + 1] = h.fork + (y - h.fork) * ky;
  }
  const fitted = makeModel(K.id, v, lods as unknown as [PlantLod, PlantLod, PlantLod], { sway: K.sway, branchSway: 0.14, clearHeight: +(h.fork + (h.clear - h.fork) * ky).toFixed(2) });
  const width = (up0.reduce((a, m) => a + man.cells[m.id].sizeM[0], 0) / up0.length) * sMid * grow;
  return { model: fitted, stats: { nodes: N.length, limbs: F.limbs.length, orders: Math.max(...N.map((n) => n.order)), sites: F.sites.length, clusterWidth: +width.toFixed(2), cards, leafArea, fit: [+kx.toFixed(2), +ky.toFixed(2)] } };
}
