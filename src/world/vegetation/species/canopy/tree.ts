// Turns a species skeleton into three LODs of geometry.
import { Rng, clamp01, cross, dot, madd, norm, type V3 } from '../../core/build';
import { SPECIES, TRI_BUDGET, type SpeciesId } from '../../core/catalog';
import type { AtlasLookup, AtlasManifest, PlantGeometry, PlantLod, PlantModel } from '../../core/model';
import { ARCH, FLAT, FOLD, Mesher, CARD_COST, emitCard, prepCard, tube, type Card, type Shade, type TubeRing } from './mesher';
import { TAU, tangent, Grower, type Branch } from './skeleton';

export const LEAVES = 'canopy/leaves', BARK = 'canopy/bark';

export interface TrunkShape {
  flare: number; // extra radius fraction at ground
  flareH: number;
  lobes: number;
  lobeAmp: number; // fraction of radius between lobes at the base
  flute: number; // lobing kept up the bole
  sharp: number;
  sides?: number;
}

export interface Leafing {
  src: string;
  /** Opaque leaf area relative to the crown's ground footprint. */
  cover: number;
  maxScale: number;
  flat: number; // 0 round sprays .. 1 horizontal pads
  droop: number;
  hang?: number; // share of cards placed on hanging strands (cell 0)
  altW?: number; // weight for the `alt` cell (cell 1)
  shell: number;
  jitter: number;
  tint?: V3;
  /** Compensation of mean colour per LOD, [lod1, lod2]. */
  lodTint?: [number, number];
  lodCover?: [number, number];
  core?: number;
}

export interface Form {
  id: SpeciesId;
  tris: [number, number, number];
  wood: [number, number]; // wood allowance
  trunk: TrunkShape;
  barkTint: V3;
  clear: number;
  sway: number;
  branchSway: number;
  leaf: Leafing;
  ao?: [number, number];
  epi?: number;
  /** Multipliers on nominal [crown, height]. */
  size?: [number, number];
  grow(g: Grower, variant: number): void;
  wind: [stiff: number, flexR: number, oscLen: number];
}

interface CellStats { cover: number; mean: V3 }
type Manifest = AtlasManifest & { cellStats?: Record<string, CellStats> };

function cells(man: Manifest, prefix: string): Card[] {
  const out: Card[] = [];
  for (let i = 0; ; i++) {
    const k = `${prefix}${i}`, c = man.cells[k];
    if (!c) break;
    out.push(prepCard(c, man.cellStats?.[k]?.cover));
  }
  return out;
}

/** Resample indices of a branch polyline. */
function pick(n: number, keep: number): number[] {
  keep = Math.max(2, Math.min(n, keep));
  return Array.from({ length: keep }, (_, i) => Math.round((i / (keep - 1)) * (n - 1)));
}

function barkRing(f: Form, b: Branch, i: number): TubeRing {
  const y = b.pts[i][1], t = f.barkTint;
  // Soil splash low down, slightly paler young wood.
  const k = (0.75 + 0.25 * clamp01(y / 1.5)) * (1 + 0.08 * Math.min(2, b.level));
  return { bend: b.bend[i], osc: b.osc[i], ao: 0.75 + 0.25 * clamp01(y / 1.2), tint: [t[0] * k, t[1] * k, t[2] * k] };
}

function emitWood(m: Mesher, f: Form, g: Grower, lod: number, tile: [number, number], seed: Rng) {
  const tr = g.trunk, T = f.trunk;
  const ph = seed.range(0, TAU), ph2 = seed.range(0, TAU);
  const sides = [T.sides ?? 14, 8, 5][lod];
  let idx = tr.pts.map((_, i) => i);
  if (lod === 1) idx = idx.filter((i) => i % 2 === 0 || i === tr.pts.length - 1 || i === 1);
  if (lod === 2) idx = pick(tr.pts.length, 4);
  const prof = (j: number, a: number) => {
    const y = Math.max(0, tr.pts[idx[j]][1]), e = Math.exp(-y / T.flareH);
    const aa = a + y * 0.08;
    let l = 0.5 + 0.5 * Math.cos(aa * T.lobes + ph + 0.9 * Math.sin(aa * 2 + ph2));
    l = Math.pow(l, T.sharp) * (0.75 + 0.35 * Math.sin(aa * 3 + ph2 * 2));
    return 1 + T.flare * e * ((T.sharp > 4 ? 0.1 : 0.35) + l * T.lobeAmp) + T.flute * (l - 0.45) + 0.03 * Math.sin(y * 1.7 + aa * 2 + ph);
  };
  tube(m, idx.map((i) => tr.pts[i]), idx.map((i) => tr.r[i]), sides, tr.phase, (j) => barkRing(f, tr, idx[j]), tile, lod < 2 ? prof : undefined);

  const budget = lod < 2 ? f.wood[lod] - m.tris : Math.max(60, f.tris[2] * 0.2 - m.tris);
  const rest = g.branches.slice(1).sort((a, b) => (+b.major - +a.major) || b.r[0] - a.r[0]);
  const base = m.tris;
  for (const b of rest) {
    const r0 = b.r[0];
    let sd: number, keep: number;
    const n = b.pts.length;
    if (lod === 0) {
      if (b.hidden) continue;
      sd = r0 > 0.45 ? 10 : r0 > 0.3 ? 7 : r0 > 0.16 ? 6 : r0 > 0.1 ? 5 : r0 > 0.07 ? 4 : 3;
      keep = r0 > 0.45 ? n - 2 : r0 > 0.3 ? Math.ceil(n * 0.8) : r0 > 0.12 ? Math.ceil(n * 0.7) : Math.min(n, r0 > 0.07 ? 4 : 3);
      if (b.root) { sd = r0 > 0.12 ? 5 : 3; keep = Math.min(n, 5); }
    } else if (lod === 1) {
      if (b.hidden || (r0 < 0.06 && !b.major)) continue;
      sd = r0 > 0.22 ? 5 : 3; keep = b.major ? 5 : 3;
    } else {
      if (!b.major && r0 < 0.18) continue;
      sd = 3; keep = b.major ? 3 : 2;
    }
    const ix = pick(n, keep);
    const cost = (ix.length - 1) * sd * 2;
    if (m.tris - base + cost > budget) continue;
    const moss = b.moss, mo = b.phase * 9;
    tube(m, ix.map((i) => b.pts[i]), ix.map((i) => b.r[i]), sd, b.phase, (j) => barkRing(f, b, ix[j]), tile, undefined,
      moss > 0 ? (j, up) => {
        const patch = clamp01(moss * clamp01((up + 0.1) * 1.4) * clamp01(0.6 + Math.sin(b.dist[ix[j]] * 0.9 + mo) * 0.7));
        if (patch > 0) { m.tr *= 1 - 0.55 * patch; m.tg *= 1 - 0.1 * patch; m.tb *= 1 - 0.72 * patch; }
      } : undefined, b.phase);
  }
}

/** An orthonormal side vector keeping the card face as close as possible to `face`. */
function sideFor(dir: V3, face: V3): V3 {
  let s = cross(dir, face);
  if (dot(s, s) < 1e-4) s = cross(dir, [1, 0, 0]);
  return norm(s);
}

function emitLeaves(m: Mesher, f: Form, g: Grower, man: Manifest, lod: number, budget: number, gc: V3, crownR: number, r: Rng, ref = 0): number {
  const L = f.leaf;
  const near = cells(man, `${L.src}.cluster`), far = cells(man, `${L.src}.lod-cluster`);
  const clumps = g.clumps;
  // Weight by clump extent.
  const wts = clumps.map((c) => (c.strand ? 0 : c.weight * (c.rx * c.rx + c.rx * c.ry * 1.5)));
  let W = wts.reduce((a, b) => a + b, 0);
  const sl = clumps.reduce((a, c) => a + (c.strand ?? 0), 0);
  if (sl > 0) {
    const share = (L.hang ?? 0.3) * (lod ? 0.85 : 1);
    clumps.forEach((c, i) => { if (c.strand) wts[i] = ((c.strand / sl) * (W * share)) / (1 - share); });
    W /= 1 - share;
  }
  // Lower LODs match the leaf area actually placed at LOD0.
  const target = lod === 0 ? L.cover * Math.PI * crownR * crownR : ref * (L.lodCover ?? [1.0, 0.8])[lod - 1];

  // A share of mid-sized dense masses fills clump cores cheaply at LOD0.
  const core = L.core ?? 0.08;
  const pool = lod === 0 ? near : far;
  const avg = (p: Card[]) => p.reduce((a, c) => a + c.area, 0) / p.length;
  const coreS = 0.6, coreArea = avg(far) * coreS * coreS;
  const meanArea = lod === 0 ? avg(pool) * (1 - core) + coreArea * core : avg(pool);
  const curveFrac = lod === 0 ? 0.3 : lod === 1 ? 0.15 : 0;
  const cost = 2 + 2 * curveFrac;
  const count = Math.floor(budget / cost);
  let scale = Math.sqrt(target / (count * meanArea));
  const lim = lod === 0 ? L.maxScale : lod === 1 ? 1.1 : 1.6;
  const minS = lod === 0 ? 0.78 : lod === 1 ? 0.48 : 0.5;
  let n = count;
  if (scale < minS) { n = Math.floor(target / (meanArea * minS * minS)); scale = minS; }
  scale = Math.min(lim, scale);

  const sh: Shade = { cx: 0, cy: 0, cz: 0, sy: 1, gx: gc[0], gy: gc[1], gz: gc[2], kClump: 0.7, kCrown: 0.6, kFace: lod === 0 ? 0.08 : 0.05, up: 0.3 + L.flat * 0.3 };
  const tint = L.tint ?? [1, 1, 1];
  const lt = lod === 0 ? 1 : (L.lodTint ?? [1.05, 1.15])[lod - 1];
  const start = m.tris;
  let acc = r.next(), placed = 0;
  const altIdx = Math.min(1, near.length - 1);
  const plain = near.map((_, i) => i).filter((i) => !(L.hang && i === 0) && !(L.altW !== undefined && i === altIdx));

  for (let ci = 0; ci < clumps.length; ci++) {
    const c = clumps[ci];
    acc += (wts[ci] / W) * n;
    const k = Math.floor(acc);
    acc -= k;
    if (!k) continue;
    sh.cx = c.c[0] - (c.c[0] - gc[0]) * 0.1; sh.cy = c.c[1] - c.ry * 0.7; sh.cz = c.c[2] - (c.c[2] - gc[2]) * 0.1; sh.sy = c.rx / c.ry;
    const hold = c.c;
    const radial: V3 = norm([hold[0] - gc[0], 0.001, hold[2] - gc[2]]);
    for (let j = 0; j < k; j++) {
      const curved = r.chance(curveFrac);
      const mode = curved ? (r.chance(0.5) ? ARCH : FOLD) : FLAT;
      if (m.tris - start + CARD_COST[mode] > budget) return placed;
      m.motion(c.b.bend[c.i], c.b.phase, Math.min(1, c.b.osc[c.i] + 0.1));
      // Position inside the clump, biased to its shell.
      const a = r.range(0, TAU);
      const e = Math.asin(Math.max(-0.95, Math.min(0.97, r.range(-0.55 - 0.3 * (1 - L.flat), 1))));
      const depth = lod === 2 ? r.range(0.45, 0.85) : 1 - Math.pow(r.next(), 1.6) * (1 - L.shell);
      const o: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
      // Cards on the side facing the crown centre are mostly hidden; move them outward.
      if (!c.strand && o[0] * radial[0] + o[2] * radial[2] < -0.3 && c.outer > 0.5) { o[0] = -o[0]; o[2] = -o[2]; }
      const sz = scale * r.range(0.85, 1.15);
      const fr = 1 + r.gauss() * 0.07, fresh = 0.5 * Math.max(0, o[1]) + 0.5 * c.outer;
      const deep = 0.82 + 0.18 * depth;
      m.color(tint[0] * c.tone[0] * fr * lt * deep * (0.97 + 0.08 * fresh), tint[1] * c.tone[1] * fr * lt * deep * (0.99 + 0.04 * fresh), tint[2] * c.tone[2] * fr * lt * deep * (1.02 - 0.06 * fresh), 0.8 + 0.2 * depth);

      if (c.strand) {
        // Weeping strand: a chain of cards falling from the branch end.
        const u = (j + r.next()) / k, sway = u * 0.5;
        const px = c.c[0] + radial[0] * (0.5 * Math.sqrt(u) + sway * 0.3) + o[0] * c.rx * (1 - u * 0.4), pz = c.c[2] + radial[2] * (0.5 * Math.sqrt(u) + sway * 0.3) + o[2] * c.rx * (1 - u * 0.4);
        let dir = norm([radial[0] * (0.6 - u * 0.5) + r.gauss() * 0.22, -1, radial[2] * (0.6 - u * 0.5) + r.gauss() * 0.22]);
        const face = norm([radial[0] + r.gauss() * 0.9, r.gauss() * 0.3, radial[2] + r.gauss() * 0.9]);
        const side = sideFor(dir, face);
        const off = r.range(0, 0.5);
        dir = norm(madd(dir, side, (u < 0.15 ? 0.5 : 0.15) * r.gauss()));
        const cd = lod === 0 ? (r.chance(u < 0.4 ? 0.5 : 0.85) ? near[0] : near[r.pick(plain)]) : r.pick(far);
        const s2 = lod === 0 ? Math.max(1, Math.min(1.25, sz)) : sz * 0.8;
        const py = Math.max(c.c[1] + 0.2 - u * c.strand, f.clear + cd.h * s2 * 0.8);
        m.motion(c.b.bend[c.i], c.b.phase, Math.min(1, c.b.osc[c.i] + 0.15 + u * 0.2));
        emitCard(m, cd, px + side[0] * off * 0.3, py, pz, sideFor(dir, face), dir, s2, mode, r.range(-0.15, 0.2), sh, r.chance(0.5), lod ? 0.3 : 1, lod > 0);
        placed += cd.area * s2 * s2;
        continue;
      }
      const isCore = lod === 0 && r.chance(core);
      if (lod > 0 || isCore) {
        const cd = r.pick(far), s2 = isCore ? sz * coreS : sz, dp = isCore ? depth * 0.6 : depth;
        const ext = cd.w * s2 * 0.35;
        // Keep centres inside the clump so silhouettes do not swell.
        const kx = Math.max(0.15, 1 - ext / c.rx), ky = Math.max(0.15, 1 - ext / (c.ry * 1.6));
        const px = c.c[0] + o[0] * c.rx * dp * kx, pz = c.c[2] + o[2] * c.rx * dp * kx;
        const tiltK = j % 2 === 0 ? 0.35 + L.flat * 1.2 : 0.15 + L.flat * 0.25;
        const face = norm([o[0] + r.gauss() * 0.5, Math.max(-0.2, o[1]) * 0.6 + tiltK + r.gauss() * 0.3, o[2] + r.gauss() * 0.5]);
        const dir = norm(cross(face, r.dir()));
        const py = Math.max(c.c[1] + o[1] * c.ry * dp * ky, f.clear + cd.h * s2 * 0.45 * (1 - Math.abs(face[1])) - 0.2);
        emitCard(m, cd, px, py, pz, cross(dir, face), dir, s2, mode, 0.25, sh, r.chance(0.5), lod === 2 ? 0 : 0.5, true);
        placed += cd.area * s2 * s2;
        continue;
      }
      const cd = L.altW !== undefined && r.chance(c.alt ? L.altW : L.altW * 0.12) ? near[altIdx] : near[r.pick(plain)];
      const jit = L.jitter;
      // Radiate outward and slightly up, then sag.
      const dir = norm([o[0] + c.dir[0] * 0.35 + r.gauss() * jit, o[1] * (0.9 - L.flat * 0.4) + 0.3 - L.droop - L.droop * c.outer * 0.5 + r.gauss() * jit * 0.8, o[2] + c.dir[2] * 0.35 + r.gauss() * jit]);
      const upK = 0.25 + L.flat * (r.chance(0.5) ? 0.35 : 1.5);
      const face = norm([o[0] * (1 - L.flat * 0.4) + r.gauss() * jit, 0.4 * o[1] + upK + r.gauss() * jit, o[2] * (1 - L.flat * 0.4) + r.gauss() * jit]);
      const side = sideFor(dir, face);
      const back = cd.h * sz * 0.55;
      const px = c.c[0] + o[0] * c.rx * depth - dir[0] * back, pz = c.c[2] + o[2] * c.rx * depth - dir[2] * back;
      let py = c.c[1] + o[1] * c.ry * depth - dir[1] * back;
      const low = py + Math.min(0, dir[1]) * cd.h * sz - (curved ? 0.3 : 0.15) * cd.w * sz;
      if (low < f.clear) py += f.clear - low;
      emitCard(m, cd, px, py, pz, side, dir, sz, mode, r.range(0.22, 0.4), sh, r.chance(0.5), 0.8);
      placed += cd.area * sz * sz;
    }
  }
  return placed;
}

function emitEpiphytes(m: Mesher, f: Form, g: Grower, man: Manifest, lod: number, r: Rng) {
  const get = (k: string) => (man.cells[k] ? prepCard(man.cells[k]) : null);
  const frond = get('epi.frond'), frond1 = get('epi.frond1') ?? frond, nest = get('epi.nest'), stag = get('epi.staghorn'), orchid = get('epi.orchid'), mat = get('epi.mat');
  if (!frond || !nest || !stag || !orchid || !mat || lod === 2) return;
  const amount = f.epi ?? 0;
  const limbs = g.branches.filter((b) => b.major && !b.root);
  const sh: Shade = { cx: 0, cy: 0, cz: 0, sy: 1, gx: 0, gy: 0, gz: 0, kClump: 0.8, kCrown: 0, kFace: 0.25, up: 0.6 };

  // Decide sites with the same stream for every LOD.
  const sites: { b: Branch; i: number; kind: number; s: number; a: number }[] = [];
  for (const b of limbs) {
    const n = b.pts.length;
    for (let i = 4; i < n - 2; i++) {
      const roll = r.next(), kind = r.next(), s = r.range(1.0, 1.4), a = r.range(0, TAU);
      if (b.r[i] < 0.12 || roll > 0.38 * amount) continue;
      sites.push({ b, i, kind, s, a });
      i++;
    }
  }
  for (const { b, i, kind, s, a } of sites) {
    const p = b.pts[i], rad = b.r[i], t = tangent(b, i);
    const lr = new Rng(Math.floor(a * 1e6));
    const perp = norm(cross(t, [0, 1, 0]));
    sh.cx = p[0]; sh.cy = p[1] - 0.3; sh.cz = p[2]; sh.gy = p[1];
    m.motion(b.bend[i], b.phase, b.osc[i]);
    m.color(1.1, 1.1, 1.05, 1);
    const sg = lr.chance(0.5) ? 1 : -1;
    const off = (k: number): V3 => madd(p, perp, k * rad);
    if (kind < 0.45) {
      const base = off(sg * 0.5); base[1] += rad * 0.5;
      if (lod === 0) {
        // Bird's nest fern as an actual rosette of arching fronds.
        const N = 12;
        for (let q = 0; q < N; q++) {
          const fr = q % 3 ? frond : (frond1 ?? frond), [u0, v0, u1, v1] = fr.c.rect;
          const th = a + q * 2.399, el = 1.35 - (q / N) * 0.75 + lr.gauss() * 0.08;
          const L = fr.h * s * lr.range(0.85, 1.15), Wd = fr.w * s * 0.6;
          const d: V3 = [Math.cos(th), 0, Math.sin(th)], sd: V3 = [-d[2], 0, d[0]];
          const tone = lr.range(0.95, 1.2);
          m.color(tone, tone, tone * 0.92, 1);
          let x = base[0], y = base[1] - 0.05, z = base[2], ang = el;
          const b0 = m.n, segs = 3;
          for (let k = 0; k <= segs; k++) {
            const tt = k / segs;
            if (k > 0) { x += (d[0] * Math.cos(ang) * L) / segs; y += (Math.sin(ang) * L) / segs; z += (d[2] * Math.cos(ang) * L) / segs; ang -= 0.48; }
            const v = v0 + (v1 - v0) * tt;
            m.vert(x - sd[0] * Wd, y, z - sd[2] * Wd, d[0], 0.8, d[2], u0, v, tt * 0.6);
            m.vert(x + sd[0] * Wd, y, z + sd[2] * Wd, d[0], 0.8, d[2], u1, v, tt * 0.6);
            if (k > 0) m.quad(b0 + k * 2 - 2, b0 + k * 2 - 1, b0 + k * 2 + 1, b0 + k * 2);
          }
        }
      } else for (let q = 0; q < 2; q++) {
        const th = a + q * 1.57;
        emitCard(m, nest, base[0], base[1] - 0.08, base[2], [Math.cos(th), 0, Math.sin(th)], [0, 1, 0], s * 0.95, FLAT, 0, sh, q === 1, 0.3);
      }
    } else if (kind < 0.72) {
      // Staghorn gripping the flank with hanging antler fronds.
      const base = off(sg * 1.05);
      const down = norm([perp[0] * sg * 0.25, -1, perp[2] * sg * 0.25]);
      const along: V3 = norm([t[0], 0, t[2]]);
      emitCard(m, stag, base[0], base[1] + 0.1, base[2], sideFor(down, [perp[0] * sg, 0, perp[2] * sg]), down, s * 0.7, lod ? FLAT : ARCH, 0.12, sh, sg < 0, 0.7);
      if (lod === 0) {
        const f2 = norm(madd(perp, along, 1.3 * sg));
        emitCard(m, stag, base[0] + perp[0] * sg * 0.12, base[1], base[2] + perp[2] * sg * 0.12, sideFor(down, f2), norm([down[0] + along[0] * 0.2, -1, down[2] + along[2] * 0.2]), s * 0.6, ARCH, 0.1, sh, sg > 0, 0.7);
      }
    } else if (lod === 0) {
      const base = off(sg * 0.7); base[1] += rad * 0.6;
      const dir = norm([perp[0] * sg * 0.8, -0.35, perp[2] * sg * 0.8]);
      emitCard(m, orchid, base[0], base[1], base[2], sideFor(dir, norm(madd([0, 0.6, 0], [t[0], 0.01, t[2]], 0.8))), dir, s * 0.9, ARCH, -0.3, sh, sg < 0, 0.6);
    }
  }
  // Creeping fern mats ride the upper side of mossy limbs.
  if (lod > 0) return;
  for (const b of limbs) {
    if (b.moss <= 0) continue;
    for (let i = 4; i < b.pts.length - 3; i += 2) {
      if (!r.chance(0.55 * b.moss * amount)) continue;
      const p = b.pts[i], t = tangent(b, i), rad = b.r[i];
      sh.cx = p[0]; sh.cy = p[1] - 0.4; sh.cz = p[2];
      m.motion(b.bend[i], b.phase, b.osc[i]); m.color(1, 1, 1, 0.95);
      const perp = norm(cross(t, [0, 1, 0]));
      for (const sg of [-1, 1]) {
        const up = norm([perp[0] * sg * 0.5, 1, perp[2] * sg * 0.5]);
        const side = norm(madd(t, up, -dot(t, up)));
        emitCard(m, mat, p[0] + perp[0] * sg * rad * 0.75, p[1] + rad * 0.35, p[2] + perp[2] * sg * rad * 0.75, side, up, r.range(0.45, 0.7), FLAT, 0, sh, sg < 0, 0.3);
      }
    }
  }
}

// ---------------------------------------------------------------- occlusion

class Field {
  n = 20; cell: number; min: V3; d: Float32Array; vis: Float32Array;
  constructor(min: V3, max: V3) {
    this.min = [min[0] - 0.5, Math.max(0, min[1]) - 0.5, min[2] - 0.5];
    this.cell = Math.max(max[0] - min[0] + 1, max[1] - min[1] + 1, max[2] - min[2] + 1) / this.n;
    this.d = new Float32Array(this.n ** 3); this.vis = this.d;
  }
  key(x: number, y: number, z: number) {
    const n = this.n, c = (v: number, a: number) => Math.max(0, Math.min(n - 1, Math.floor((v - this.min[a]) / this.cell)));
    return c(x, 0) + n * (c(y, 1) + n * c(z, 2));
  }
  splat(g: PlantGeometry, k: number) {
    const { position: p, index: ix } = g, inv = 1 / (this.cell * this.cell);
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * inv * k / 4;
      for (let s = 0; s < 4; s++) {
        const fu = SAMP[s][0], fv = SAMP[s][1];
        this.d[this.key(p[a] + ux * fu + vx * fv, p[a + 1] + uy * fu + vy * fv, p[a + 2] + uz * fu + vz * fv)] += area;
      }
    }
  }
  bake(density: number, floor: number) {
    const n = this.n;
    // Sky visibility from one vertical and four slanted sweeps.
    const acc = new Float32Array(this.d.length);
    const tr = new Float32Array(this.d.length);
    const sweeps: [number, number, number][] = [[0, 0, 0.36], [1, 0, 0.16], [-1, 0, 0.16], [0, 1, 0.16], [0, -1, 0.16]];
    for (const [sx, sz, w] of sweeps) {
      tr.fill(0);
      for (let y = n - 1; y >= 0; y--) for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const i = x + n * (y + n * z);
        const ux = x + sx, uz = z + sz;
        const above = y < n - 1 && ux >= 0 && ux < n && uz >= 0 && uz < n ? tr[ux + n * (y + 1 + n * uz)] : 0;
        acc[i] += w * Math.exp(-(above + this.d[i] * 0.5) * density);
        tr[i] = above + this.d[i] * (sx || sz ? 1.2 : 1);
      }
    }
    for (let i = 0; i < acc.length; i++) acc[i] = floor + (1 - floor) * acc[i];
    this.vis = acc;
  }
  apply(g: PlantGeometry) {
    const n = this.n, { position: p, tint } = g, v = this.vis;
    const cl = (q: number) => (q < 0 ? 0 : q > n - 1.001 ? n - 1.001 : q);
    for (let i = 0; i < g.vertexCount; i++) {
      const fx = cl((p[i * 3] - this.min[0]) / this.cell - 0.5), fy = cl((p[i * 3 + 1] - this.min[1]) / this.cell - 0.5), fz = cl((p[i * 3 + 2] - this.min[2]) / this.cell - 0.5);
      const x = fx | 0, y = fy | 0, z = fz | 0, a = fx - x, b = fy - y, c = fz - z, k = x + n * (y + n * z), zz = n * n;
      const l0 = (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + n] * (1 - a) + v[k + n + 1] * a) * b;
      const l1 = (v[k + zz] * (1 - a) + v[k + zz + 1] * a) * (1 - b) + (v[k + zz + n] * (1 - a) + v[k + zz + n + 1] * a) * b;
      tint[i * 4 + 3] = tint[i * 4 + 3] * (l0 * (1 - c) + l1 * c);
    }
  }
}
const SAMP = [[0.2, 0.2], [0.6, 0.2], [0.2, 0.6], [0.33, 0.33]];

function bounds(gs: PlantGeometry[]): [V3, V3] {
  const min: V3 = [1e9, 1e9, 1e9], max: V3 = [-1e9, -1e9, -1e9];
  for (const g of gs) for (let i = 0; i < g.position.length; i += 3) for (let a = 0; a < 3; a++) {
    const v = g.position[i + a];
    if (v < min[a]) min[a] = v;
    if (v > max[a]) max[a] = v;
  }
  return [min, max];
}

export function buildTree(f: Form, variant: number, atlas: AtlasLookup): PlantModel {
  const leafM = atlas(LEAVES) as Manifest, barkM = atlas(BARK);
  const tile = barkM.tileM ?? [1.2, 2.4];
  const g = new Grower(new Rng(`${f.id}:${variant}`));
  f.grow(g, variant);
  g.finish(...f.wind);
  const nom = SPECIES[f.id];
  let cx = 0, cy = 0, cz = 0, R = 1;
  for (const c of g.clumps) { cx += c.c[0]; cy += c.c[1]; cz += c.c[2]; }
  const k = g.clumps.length; cx /= k; cy /= k; cz /= k;
  for (const c of g.clumps) R = Math.max(R, Math.hypot(c.c[0] - cx, c.c[2] - cz) + c.rx);
  const gc: V3 = [cx, cy - R * 0.35, cz];

  const geos: [PlantGeometry, PlantGeometry][] = [];
  let ref = 0;
  for (let lod = 0; lod < 3; lod++) {
    const wood = new Mesher(), leaf = new Mesher();
    emitWood(wood, f, g, lod, tile, new Rng(`t${f.id}${variant}`));
    if (f.epi) emitEpiphytes(leaf, f, g, leafM, lod, new Rng(`e${f.id}${variant}`));
    const budget = Math.min(f.tris[lod], TRI_BUDGET.tree[lod]) - wood.tris - leaf.tris;
    const area = emitLeaves(leaf, f, g, leafM, lod, budget, gc, nom.crown / 2, new Rng(`l${f.id}${variant}${lod}`), ref);
    if (lod === 0) ref = area;
    geos.push([wood.finish(), leaf.finish()]);
  }
  let [min, max] = bounds(geos[0]);
  // Fit the whole model to the nominal envelope so every variant stays in range.
  const crown = (max[0] - min[0] + max[2] - min[2]) / 2;
  const [kw, kh] = f.size ?? [1, 1];
  const want = (cur: number, nom: number, tol = 0.05) => Math.max(nom * (1 - tol), Math.min(nom * (1 + tol), cur)) / cur;
  const sxz = want(crown, nom.crown * kw), sy = want(max[1], nom.height * kh);
  if (sxz !== 1 || sy !== 1) {
    for (const pair of geos) for (const q of pair) for (let i = 0; i < q.position.length; i += 3) {
      q.position[i] *= sxz; q.position[i + 2] *= sxz;
      if (q.position[i + 1] > 0) q.position[i + 1] *= sy;
    }
    [min, max] = bounds(geos[0]);
  }
  const field = new Field(min, max);
  field.splat(geos[0][1], 0.6);
  const [dens, floor] = f.ao ?? [0.9, 0.3];
  field.bake(dens, floor);
  for (const [w, l] of geos) { field.apply(w); field.apply(l); }
  const lods = geos.map(([w, l]) => ({ parts: [{ atlas: BARK, geometry: w }, { atlas: LEAVES, geometry: l }] })) as [PlantLod, PlantLod, PlantLod];
  return { species: f.id, variant, height: max[1], crown: (max[0] - min[0] + max[2] - min[2]) / 2, min, max, sway: f.sway, branchSway: f.branchSway, clearHeight: f.clear * sy, lods };
}
