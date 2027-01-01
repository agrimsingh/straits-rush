/**
 * Procedural stand-in plants for developing and testing the renderer.
 * Only used with ?vegtest=1 or in the vegetation sandbox when no real species exist.
 */
import { add, dot, bakeOcclusion, cross, GeoBuilder, madd, makeModel, mix, mul, norm, Rng, sub, type Surf, type V3 } from '../core/build';
import { SPECIES, type SpeciesId } from '../core/catalog';
import type { AtlasCell, AtlasManifest, PlantLod, PlantModel, SpeciesDef } from '../core/model';

export const TEST_PREFIX = '__test/';
const LEAF = TEST_PREFIX + 'leaf', BARK = TEST_PREFIX + 'bark';

const cell = (i: number, j: number, s: number): AtlasCell => ({ rect: [i * 0.5 + 0.01, j * 0.5 + 0.01, i * 0.5 + 0.49, j * 0.5 + 0.49], pivot: [0.5, 0.08], sizeM: [s, s] });

export const testManifests: Record<string, AtlasManifest> = {
  [LEAF]: {
    id: LEAF, kind: 'foliage', size: [1024, 1024], roughness: 0.5, meanAlbedo: [0.055, 0.1, 0.03],
    cells: { cluster0: cell(0, 0, 1.7), cluster1: cell(1, 0, 1.7), 'lod-cluster0': cell(0, 1, 3.2), frond: { rect: [0.51, 0.51, 0.99, 0.99], pivot: [0.5, 0.02], sizeM: [1.3, 4] } },
  },
  [BARK]: { id: BARK, kind: 'bark', size: [256, 256], roughness: 0.9, meanAlbedo: [0.12, 0.1, 0.08], cells: {} },
};

interface Limb { pts: V3[]; r: number[]; depth: number; phase: number; o0: number }

function tree(id: SpeciesId, variant: number): PlantModel {
  const info = SPECIES[id], rng = new Rng(`t${id}${variant}`);
  const H = info.height, R = info.crown / 2, shrub = info.kind !== 'tree', L = info.length;
  const clear = shrub ? 0 : H * 0.3, top = shrub ? H : H * 0.95;
  const cenY = clear + (top - clear) * 0.5, ry = (top - clear) / 2;
  const limbs: Limb[] = [], clumps: { p: V3; r: number; phase: number }[] = [];
  const r0 = info.trunk * 0.5;
  const fork: V3 = [0.2, clear + ry * 0.2, 0];
  if (!shrub) {
    limbs.push({ pts: [[0, -0.3, 0], [0, clear * 0.5, 0], fork], r: [r0 * 1.3, r0, r0 * 0.8], depth: 0, phase: 0, o0: 0 });
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rng.range(-0.3, 0.3), ph = rng.next(), up = i === 0;
      const el = (k: number, h: number, aa: number): V3 => [Math.cos(aa) * R * k, cenY + (h - 0.0) * ry, Math.sin(aa) * R * k];
      const mid = el(up ? 0.15 : 0.38, up ? 0.1 : -0.3, a);
      limbs.push({ pts: [fork, mix(fork, mid, 0.5), mid], r: [r0 * 0.55, r0 * 0.45, r0 * 0.35], depth: 1, phase: ph, o0: 0.1 });
      for (let j = 0; j < 4; j++) {
        const aa = a + (j - 1.5) * 0.45 + rng.range(-0.2, 0.2);
        const k = up ? rng.range(0.1, 0.3) : j === 3 ? rng.range(0.35, 0.5) : rng.range(0.62, 0.8);
        const h = Math.sqrt(Math.max(0, 1 - k * k)) * (j % 2 ? 0.75 : 0.1) - (j % 2 ? 0 : 0.35);
        const end = el(k, h, aa);
        limbs.push({ pts: [mid, add(mix(mid, end, 0.5), [0, 0.4, 0]), end], r: [r0 * 0.25, r0 * 0.18, 0.04], depth: 2, phase: ph, o0: 0.4 });
        clumps.push({ p: end, r: R * rng.range(0.15, 0.23), phase: ph });
      }
    }
  } else for (let i = 0; i < 9; i++) {
    const a = i * 2.4, k = i ? 0.55 : 0;
    clumps.push({ p: [(L ? ((i / 8) - 0.5) * L * 0.75 : Math.cos(a) * R * k), H * (i ? (i % 2 ? 0.35 : 0.62) : 0.7), Math.sin(a) * R * k * (L ? 0.5 : 1)], r: Math.min(R, H) * 0.45, phase: rng.next() });
  }
  const cen: V3 = [0, clear + ry * 0.6, 0];
  const bend = (p: V3) => Math.min(1, Math.max(0, p[1] / H));
  const cells = testManifests[LEAF].cells;
  const size = shrub ? Math.max(0.55, Math.min(R * 1.1, H * 0.8)) : H * 0.13;
  const lods = [0, 1, 2].map((lod) => {
    const r = new Rng(`c${id}${variant}`), bark = new GeoBuilder(), leaf = new GeoBuilder();
    for (const l of limbs) {
      if (l.depth > 2 - lod || (lod === 2 && l.depth > 1)) continue;
      bark.tube(l.pts, l.r, l.depth ? [5, 3, 3][lod] : [8, 6, 4][lod], (i, p) => ({ tint: [1, 1, 1], ao: 1, bend: bend(p), phase: l.phase, flutter: 0, osc: l.o0 + (l.depth ? i * 0.1 : 0) }));
    }
    const per = shrub ? [14, 5, 2][lod] : [50, 20, 9][lod];
    for (const c of clumps) for (let i = 0; i < per; i++) {
      const d = r.dir(), o = mul([d[0], d[1] * 0.75, d[2]], c.r * r.range(0.45, 1));
      const p = add(c.p, lod ? mul(o, 0.6) : o);
      const up = norm(add(add(d, mul(r.dir(), 0.8)), [0, 0.25, 0]));
      let right = r.dir();
      right = norm(madd(right, up, -dot(right, up)));
      const cell = lod === 0 ? cells[i % 2 ? 'cluster0' : 'cluster1'] : cells['lod-cluster0'];
      const sc = (size / cell.sizeM[0]) * [1.4, 1.75, 2.5][lod] * r.range(0.85, 1.15);
      const v = r.range(0.85, 1.15), hue = r.range(-0.08, 0.08);
      const at = madd(p, up, -cell.sizeM[1] * sc * 0.3);
      leaf.card(cell, at, right, up, sc, (q, fn, reach) => {
        const big = norm([(q[0] - cen[0]) / (L ? L / 2 : R), (q[1] - cen[1]) / ry, (q[2] - cen[2]) / R]);
        const n = norm(add(add(big, mul(norm(sub(q, c.p)), 0.6)), mul(fn[1] < 0 ? mul(fn, -1) : fn, 0.3)));
        const s: Surf = { tint: [v + hue, v, v - hue], ao: shrub ? 0.55 + 0.45 * Math.min(1, Math.max(0, q[1] / H)) : 1, bend: bend(q), phase: c.phase, flutter: reach, osc: shrub ? reach : 0.6 + 0.3 * reach };
        return [n, s];
      });
    }
    const l: PlantLod = { parts: [{ atlas: BARK, geometry: bark.finish() }, { atlas: LEAF, geometry: leaf.finish() }] };
    if (!shrub) bakeOcclusion(l, (a) => a === LEAF, 0.3, 0.4, 14);
    return l;
  }) as PlantModel['lods'];
  return makeModel(id, variant, lods, { sway: shrub ? 0.05 : 0.3, branchSway: shrub ? 0.03 : 0.1, clearHeight: clear });
}

function palm(id: SpeciesId, variant: number): PlantModel {
  const info = SPECIES[id], rng = new Rng(`p${id}${variant}`);
  const H = info.height * 0.85, R = info.crown / 2, lean = rng.range(0, 1) * (id === 'coconut-palm' ? 1.5 : 0.3);
  const at = (t: number): V3 => [lean * t * t, -0.3 + t * (H + 0.3), 0];
  const fronds = Array.from({ length: 16 }, (_, i) => ({ a: i * 2.4, el: 1.1 - (i / 16) * 1.5, len: R * rng.range(0.95, 1.25) * 1.15, ph: rng.next() }));
  const top = at(1);
  const lods = [0, 1, 2].map((lod) => {
    const bark = new GeoBuilder(), leaf = new GeoBuilder();
    const ts = [0, 0.2, 0.4, 0.6, 0.8, 1];
    bark.tube(ts.map(at), ts.map((t) => Math.max(0.1, info.trunk * 0.5) * (1.25 - t * 0.45)), [8, 6, 4][lod], (_, p) => ({ tint: [1.3, 1.3, 1.3], ao: 1, bend: Math.max(0, p[1] / H), phase: 0, flutter: 0, osc: 0 }));
    for (const f of fronds) {
      const o: V3 = [Math.cos(f.a), 0, Math.sin(f.a)], side: V3 = [-o[2], 0, o[0]];
      leaf.grid(testManifests[LEAF].cells.frond, 2, [8, 5, 3][lod], (s, t) => {
        const p = madd(madd(top, o, t * f.len * Math.cos(f.el * 0.6)), [0, 1, 0], Math.sin(f.el) * f.len * t - f.len * 0.6 * t * t);
        const w = (s - 0.5) * R * 0.55;
        return madd(madd(p, side, w), [0, 1, 0], Math.abs(w) * 0.35);
      }, (p, _n, _s, t) => [norm(add(sub(p, madd(top, [0, 1, 0], -1.5)), [0, 1, 0])), { tint: [1.1, 1.1, 0.95], ao: 0.6 + 0.4 * t, bend: 1, phase: f.ph, flutter: t, osc: t }]);
    }
    return { parts: [{ atlas: BARK, geometry: bark.finish() }, { atlas: LEAF, geometry: leaf.finish() }] };
  }) as PlantModel['lods'];
  return makeModel(id, variant, lods, { sway: 0.3, branchSway: 0.25, clearHeight: H - 1 });
}

export const TEST_SPECIES: SpeciesId[] = ['rain-tree', 'angsana', 'yellow-flame', 'mahogany', 'royal-palm', 'coconut-palm', 'ixora', 'broadleaf-cluster', 'hedge-low'];
export const testSpecies: SpeciesDef[] = TEST_SPECIES.map((id) => ({
  id, variantCount: SPECIES[id].kind === 'tree' && id !== 'mahogany' ? 2 : 1, atlases: [LEAF, BARK],
  build: (v) => (SPECIES[id].kind === 'palm' ? palm(id, v) : tree(id, v)),
}));

const srgb = (x: number) => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));

export function testTextures(id: string): { w: number; h: number; albedo: Uint8Array; surface: Uint8Array } {
  const m = testManifests[id], W = m.size[0];
  const A = new Uint8Array(W * W * 4), S = new Uint8Array(W * W * 4);
  const rng = new Rng(id);
  if (id === BARK) {
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const u = (x / W) * Math.PI * 2, v = (y / W) * Math.PI * 2;
      const f = Math.sin(u * 9 + Math.sin(v * 2) * 1.5) * 0.5 + Math.sin(u * 17 + v * 3) * 0.25 + Math.sin(v * 11 + u * 2) * 0.15;
      const k = 1 + f * 0.45 + rng.range(-0.1, 0.1), o = (y * W + x) * 4;
      A.set([srgb(0.13 * k), srgb(0.11 * k), srgb(0.09 * k), 255], o);
      S.set([128 + Math.cos(u * 9 + Math.sin(v * 2) * 1.5) * 60, 128, 170 + f * 80, 230], o);
    }
    return { w: W, h: W, albedo: A, surface: S };
  }
  for (let o = 0; o < A.length; o += 4) { A[o] = srgb(0.055); A[o + 1] = srgb(0.1); A[o + 2] = srgb(0.03); S[o] = S[o + 1] = 128; S[o + 2] = 200; S[o + 3] = 120; }
  let cx = 0, cy = 0;
  const put = (x: number, y: number, c: V3, nx: number, ny: number, ao: number, tr: number, cov = 1) => {
    x |= 0; y |= 0; if (x < 12 || y < 12 || x > 500 || y > 500) return;
    const o = ((cy + y) * W + cx + x) * 4;
    const a = A[o + 3] / 255;
    const w = a > 0.5 ? cov : 1;
    for (let k = 0; k < 3; k++) A[o + k] = A[o + k] * (1 - w) + srgb(c[k]) * w;
    A[o + 3] = Math.max(A[o + 3], cov * 255);
    S[o] = 128 + nx * 120; S[o + 1] = 128 + ny * 120; S[o + 2] = ao * 255; S[o + 3] = tr * 255;
  };
  const leafAt = (x: number, y: number, ang: number, len: number, wid: number, tone = 1) => {
    const ca = Math.cos(ang), sa = Math.sin(ang), t = tone * rng.range(0.7, 1.3), old = rng.chance(0.03), y2 = rng.range(-0.15, 0.2);
    const c: V3 = old ? [0.16, 0.11, 0.03] : [0.055 * t * (1 + y2 * 1.5), 0.1 * t * (1 + y2 * 0.3), 0.03 * t];
    const bx = rng.range(-0.5, 0.5), by = rng.range(-0.5, 0.5), ao = rng.range(0.65, 1), tr = rng.range(0.4, 0.8);
    const steps = Math.ceil(len * 1.5);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, hw = (Math.sin(Math.PI * Math.pow(u, 0.8)) * wid) / 2;
      for (let j = -hw - 1; j <= hw + 1; j += 0.6) {
        const cov = Math.max(0, Math.min(1, hw + 0.5 - Math.abs(j)));
        if (cov <= 0) continue;
        const fold = j > 0 ? 0.25 : -0.25;
        put(x + ca * u * len - sa * j, y + sa * u * len + ca * j, c, Math.max(-1, Math.min(1, bx - sa * fold)), Math.max(-1, Math.min(1, by + ca * fold)), ao, tr, cov);
      }
    }
  };
  const twig = (x: number, y: number, ang: number, len: number, ls: number, dens: number) => {
    let px = x, py = y;
    for (let d = 0; d < len; d += 1.5) {
      ang += rng.range(-0.05, 0.05); px += Math.cos(ang) * 1.5; py += Math.sin(ang) * 1.5;
      put(px, py, [0.07, 0.06, 0.04], 0, 0, 0.7, 0.05); put(px + 1, py, [0.07, 0.06, 0.04], 0, 0, 0.7, 0.05);
      if (d > 15 && rng.chance(dens * 1.5)) leafAt(px, py, ang + (rng.chance(0.5) ? 1 : -1) * rng.range(0.4, 1.2), ls * rng.range(0.75, 1.25), ls * 0.45, 0.85 + (d / len) * 0.35);
    }
    leafAt(px, py, ang, ls, ls * 0.45, 1.25);
  };
  for (let k = 0; k < 2; k++) {
    cx = k * 512; cy = 0;
    for (let i = 0; i < 26; i++) {
      const a = Math.PI / 2 + rng.range(-1.1, 1.1), off = rng.range(0, 160);
      twig(256, 45 + off, a, rng.range(150, 260) * (1.1 - Math.abs(a - 1.57) * 0.3), 30, 0.22);
    }
  }
  cx = 0; cy = 512;
  for (let i = 0; i < 1500; i++) {
    const a = rng.range(0, 6.283), rr = Math.sqrt(rng.next()) * (170 + 40 * Math.sin(a * 5));
    leafAt(256 + Math.cos(a) * rr, 250 + Math.sin(a) * rr, a + rng.range(-1, 1), 24, 12);
  }
  cx = 512; cy = 512;
  for (let y = 20; y < 470; y += 7) {
    const len = 60 + 190 * Math.sin(Math.PI * Math.min(1, (y / 490) * 0.95 + 0.05));
    leafAt(256, y, 0.35, len * 1.0, 9); leafAt(256, y + 3, Math.PI - 0.35, len, 9);
  }
  for (let y = 16; y < 480; y++) for (let x = -4; x <= 4; x++) put(256 + x, y, [0.1, 0.11, 0.05], 0, 0, 0.9, 0.1);
  return { w: W, h: W, albedo: A, surface: S };
}
