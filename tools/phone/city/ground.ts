/** Land mesh, quay walls, bridges and the painted ground maps. */
import { isTileSeam, type AreaShape, type GeoData, type GeoTile, type RoadEdge, type WalkEdge } from '../../../src/world/data';
import { orient, simplify, centroid } from '../../../src/world/buildings/core/geom';
import type { Vec2 } from '../../../src/world/buildings/core/types';
import { SHADOW_MAX } from '../../../src/phone/city/format';
import type { Corridor, Seg } from './corridor';
import { Sink, frame, type V3 } from './mesh';
import { Canvas, blur, vnoise, type Rect } from './raster';

export const DROP = 0.15;
const rings = (s: AreaShape) => [s.footprint, ...s.holes] as Vec2[][];

export interface Footprint { poly: Vec2[]; h: number; y: number; base?: number }
export interface TreeDot { x: number; z: number; r: number; h: number }

const GREEN: Record<string, number[]> = { grass: [84, 108, 52], park: [82, 106, 52], wood: [60, 80, 42], scrub: [82, 98, 54], meadow: [100, 114, 60], garden: [80, 108, 54], pitch: [84, 120, 62], playground: [150, 120, 96], cemetery: [92, 108, 66], flowerbed: [96, 100, 60] };
const HARD: Record<string, number[]> = { plaza: [164, 156, 144], parking: [96, 96, 98] };
const RANK: Record<string, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, residential: 1, unclassified: 1, living_street: 1, service: 0, road: 1 };
export const rank = (c: string) => RANK[c.replace('_link', '')] ?? 1;
export const roadWidth = (e: RoadEdge) => Math.max(3, Math.min(30, (e.extras?.measuredWidth as number | undefined) ?? e.width ?? 6));
export const onGround = (e: { tunnel: boolean; layer: number; elevation?: { kind: string } }) => !e.tunnel && e.elevation?.kind !== 'tunnel' && e.elevation?.kind !== 'bridge' && (e.layer ?? 0) >= 0;

/** Surface classes of the land-use raster. */
export const USE = { open: 0, grass: 1, hard: 2, walk: 3, road: 4, built: 5, water: 6, track: 7, keep: 8 } as const;

export interface PaintIn {
  geo: GeoData; tiles: GeoTile[]; roads: readonly RoadEdge[]; walks: readonly WalkEdge[];
  feet: Footprint[]; trees: TreeDot[]; cor?: Corridor; sun?: V3 | null;
  /** Areas kept as paving, such as landmark grounds. */
  keep?: Vec2[][];
  lamps?: Vec2[];
  beds?: TreeDot[];
  greenVerge?: (s: Seg) => boolean;
}

export class GroundMap {
  readonly cv: Canvas; readonly use: Uint8Array; readonly grass: Float32Array; readonly road: Float32Array;
  constructor(readonly rect: Rect, readonly W: number, readonly H: number) {
    this.cv = new Canvas(W, H, rect); this.use = new Uint8Array(W * H); this.grass = new Float32Array(W * H); this.road = new Float32Array(W * H);
  }
  idx(x: number, z: number) { const i = Math.floor(this.cv.px(x)), j = Math.floor(this.cv.py(z)); return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i; }
  at(x: number, z: number): number { const i = this.idx(x, z); return i < 0 ? USE.water : this.use[i]; }
  /** True when every sample in the disc is one of the classes. */
  free(x: number, z: number, r: number, ok: (u: number) => boolean) {
    if (!ok(this.at(x, z))) return false;
    for (let k = 0; k < 8; k++) if (!ok(this.at(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r))) return false;
    return true;
  }
}
export const plantable = (u: number) => u === USE.open || u === USE.grass;

/** Paints land cover. */
export function paintCover(rect: Rect, W: number, H: number, inp: PaintIn, detail: boolean): GroundMap {
  const M = new GroundMap(rect, W, H), { cv, use, grass, road } = M, mpp = cv.mpp;
  const inR = (x: number, z: number, m = 50) => x > rect[0] - m && z > rect[1] - m && x < rect[0] + rect[2] + m && z < rect[1] + rect[3] + m;
  const tiles = inp.tiles.filter((t) => t.bounds.maxX > rect[0] && t.bounds.minX < rect[0] + rect[2] && t.bounds.maxZ > rect[1] && t.bounds.minZ < rect[1] + rect[3]);
  const N = W * H;
  // distance-like nearness to buildings decides whether open ground is paved or planted
  const near = new Canvas(W, H, rect, 1);
  const feet = inp.feet.filter((f) => inR(f.poly[0][0], f.poly[0][1], 200));
  for (const f of feet) near.poly([f.poly], (i) => { near.c[i] = 1; });
  const urban = blur(near.c, W, H, Math.max(1, 14 / mpp));
  cv.fill([136, 132, 124]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, n = vnoise((rect[0] + x * mpp) / 30, (rect[1] + y * mpp) / 30);
    if (urban[i] < 0.06 + n * 0.08) { cv.put(i, GREEN.grass, 1); grass[i] = 1; use[i] = USE.grass; } else use[i] = USE.hard;
  }
  for (const t of tiles) {
    const c = t.canopy; if (!c) continue;
    const x0 = Math.max(0, Math.floor(cv.px(t.bounds.minX))), x1 = Math.min(W, Math.ceil(cv.px(t.bounds.maxX)));
    const y0 = Math.max(0, Math.floor(cv.py(t.bounds.minZ))), y1 = Math.min(H, Math.ceil(cv.py(t.bounds.maxZ)));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const wx = rect[0] + (x + 0.5) * mpp, wz = rect[1] + ((y + 0.5) / H) * rect[3];
      const g = Math.max(c.groundVeg.sample(wx, wz) || 0, (c.cover.sample(wx, wz) || 0) * 0.8);
      if (g > 0.45) { const i = y * W + x; cv.put(i, GREEN.grass, 1); grass[i] = 1; use[i] = USE.grass; }
    }
  }
  const area = (s: Vec2[][], col: number[], u: number, g: number) => cv.poly(s, (i) => { cv.put(i, col, 1); grass[i] = g; use[i] = u; });
  const greens = tiles.flatMap((t) => t.green).sort((a, b) => b.areaM2 - a.areaM2);
  for (const s of greens) {
    let col = GREEN[s.kind] ?? GREEN.grass, g = 1, u: number = s.kind === 'pitch' ? USE.keep : USE.grass;
    if (s.kind === 'pitch' && /tennis|basket|futsal|badminton/.test(s.sport ?? '')) { col = [70, 105, 120]; g = 0; }
    if (s.kind === 'playground') { g = 0; u = USE.keep; }
    area(rings(s), col, u, g);
  }
  // idle construction land reads as rough meadow
  for (const t of tiles) for (const s of t.ground) s.kind === 'construction' ? area(rings(s), [98, 110, 62], USE.grass, 1) : area(rings(s), HARD[s.kind] ?? HARD.plaza, USE.keep, 0);
  for (const k of inp.keep ?? []) cv.poly([k], (i) => { if (use[i] !== USE.keep && urban[i] > 0.02) { cv.put(i, [150, 145, 136], 1); grass[i] = 0; } use[i] = USE.keep; });
  for (const t of tiles) for (const s of t.water) if (!s.cutsLand) area(rings(s), [70, 130, 140], USE.water, 0);
  if (detail) for (const t of tiles) for (const p of t.planting) {
    const f = (i: number) => { cv.put(i, [62, 76, 42], 1); grass[i] = 1; };
    if (p.form === 'area') cv.poly(rings(p), f); else cv.line(p.points as Vec2[], Math.max(0.6, (p.width ?? 1.5) / 2), (i, c) => { if (c > 0.4) f(i); });
  }
  const hard = (col: number[], u: number) => (i: number, c: number) => { cv.put(i, col, c); grass[i] *= 1 - c; if (c > 0.5) use[i] = u; };
  for (const t of tiles) for (const s of t.land) for (const r of rings(s)) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    if (isTileSeam(a, b, t.bounds)) continue;
    cv.seg(a[0], a[1], b[0], b[1], detail ? 4 : 8, hard([158, 152, 142], USE.walk));
  }
  const roads = inp.roads.filter((e) => onGround(e) && e.points.some((p) => inR(p[0], p[1]))).sort((a, b) => rank(a.class) - rank(b.class));
  for (const e of roads) if (rank(e.class) >= 1) cv.line(e.points as Vec2[], roadWidth(e) / 2 + 3.5, hard([156, 151, 142], USE.walk));
  for (const e of inp.walks) {
    if (e.tunnel || e.bridge || (e.layer ?? 0) !== 0 || e.crossing || !e.points.some((p) => inR(p[0], p[1]))) continue;
    if (!detail && e.class !== 'pedestrian') continue;
    cv.line(e.points as Vec2[], Math.max(1.1, (e.width || 2) / 2), hard(e.class === 'pedestrian' ? [158, 138, 122] : e.class === 'cycleway' ? [150, 112, 98] : [164, 156, 142], USE.walk));
  }
  if (detail) for (const e of roads) if (rank(e.class) >= 1) cv.line(e.points as Vec2[], roadWidth(e) / 2 + 0.5, hard([186, 184, 178], USE.walk));
  for (const e of roads) {
    const k = rank(e.class), v = k === 0 ? 98 : 78 + (k % 2) * 4;
    cv.line(e.points as Vec2[], roadWidth(e) / 2, (i, c) => { cv.put(i, [v, v, v + 3], c); grass[i] *= 1 - c; road[i] = Math.max(road[i], c); if (c > 0.5) use[i] = USE.road; });
  }
  if (detail) for (const e of roads) {
    const k = rank(e.class), w = roadWidth(e); if (k < 2 || w < 6) continue;
    const lanes = Math.max(2, e.lanes || 2);
    for (let l = 1; l < lanes; l++) {
      const off = -w / 2 + (l * w) / lanes; let acc = 0;
      for (let i = 0; i + 1 < e.points.length; i++) {
        const a = e.points[i], b = e.points[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.1) continue;
        const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
        for (let s = (9 - (acc % 9)) % 9; s < L; s += 9) {
          if (acc + s < 8 || acc + s > e.length - 10) continue;
          const x = a[0] + dx * s - dz * off, z = a[1] + dz * s + dx * off;
          cv.seg(x, z, x + dx * 3.5, z + dz * 3.5, 0.25, [205, 205, 200], 0.75);
        }
        acc += L;
      }
    }
  }
  if (inp.cor) {
    const segs = inp.cor.segs.filter((s) => !s.air && s.kind !== 'water' && s.kind !== 'rail' && s.kind !== 'wall' && s.y - inp.geo.heightAt(s.ax, s.az) < 2.5);
    for (const s of segs) if (!inp.greenVerge?.(s)) cv.seg(s.ax, s.az, s.bx, s.bz, Math.max(s.l, s.r) + 5.5, (i, c) => { if (road[i] < 0.5) { cv.put(i, [156, 150, 140], c); grass[i] *= 1 - c; if (c > 0.5) use[i] = USE.walk; } });
    for (const s of segs) cv.seg(s.ax, s.az, s.bx, s.bz, Math.max(s.l, s.r) + 0.3, (i, c) => { cv.put(i, [82, 82, 84], c); grass[i] = 0; road[i] = 1; use[i] = USE.track; });
  }
  for (let i = 0; i < N; i++) if (near.c[i] > 0) use[i] = USE.built;
  // water
  const land = new Uint8Array(N);
  for (const t of tiles) for (const s of t.land) cv.poly(rings(s), (i) => { land[i] = 1; });
  for (let i = 0; i < N; i++) if (!land[i]) use[i] = USE.water;
  return M;
}


/** Finishes the colour map and writes the light map: R shadow ceiling or lamp light, G grass, B asphalt. */
export function finishGround(M: GroundMap, inp: PaintIn, detail: boolean): { color: Uint8Array; light: Uint8Array } {
  const { cv, W, H, rect, grass, road } = M, N = W * H, mpp = cv.mpp;
  const inR = (x: number, z: number, m = 50) => x > rect[0] - m && z > rect[1] - m && x < rect[0] + rect[2] + m && z < rect[1] + rect[3] + m;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, wx = rect[0] + x * mpp, wz = rect[1] + y * mpp;
    const n = vnoise(wx / 40, wz / 40) * 0.5 + vnoise(wx / 11, wz / 11) * 0.3 + vnoise(wx / 3, wz / 3) * 0.2 - 0.5;
    const g = grass[i], k = 1 + n * (0.12 + g * 0.35);
    cv.c[i * 3] *= k * (1 + g * n * 0.3); cv.c[i * 3 + 1] *= k; cv.c[i * 3 + 2] *= k * (1 - g * n * 0.2);
  }
  const occ = new Canvas(W, H, rect, 1);
  const feet = inp.feet.filter((f) => inR(f.poly[0][0], f.poly[0][1], 300));
  for (const f of feet) if (!f.base) occ.poly([f.poly], (i) => { occ.c[i] = Math.max(occ.c[i], Math.min(1, 0.5 + f.h / 40)); });
  const ao = blur(occ.c, W, H, Math.max(1, 4 / mpp)), ao2 = blur(occ.c, W, H, Math.max(1, 16 / mpp));
  const treeAo = new Float32Array(N);
  for (const t of inp.trees) if (inR(t.x, t.z)) cv.disc(t.x, t.z, t.r * 0.75, (i, c) => { treeAo[i] = Math.max(treeAo[i], c); }, 1, t.r);

  for (const t of inp.beds ?? []) if (inR(t.x, t.z)) cv.disc(t.x, t.z, t.r * 0.9, (i, c) => { if (grass[i] > 0.5) cv.put(i, [58, 74, 40], c * 0.6); }, 1, t.r);
  const L = new Float32Array(N);
  const sun = inp.sun;
  if (sun && detail) {
    // Height field, then sweep away from the sun: each cell's ceiling is the highest shadow reaching it.
    const top = new Float32Array(N);
    const gnd = new Float32Array(N);
    const S = 8, gw = Math.ceil(W / S) + 1, gh = Math.ceil(H / S) + 1, coarse = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) coarse[j * gw + i] = inp.geo.heightAt(rect[0] + i * S * mpp, rect[1] + j * S * mpp);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gnd[y * W + x] = top[y * W + x] = coarse[(y >> 3) * gw + (x >> 3)];
    for (const f of feet) { const h = f.y + f.h; cv.poly([f.poly], (i) => { if (h > top[i]) top[i] = h; }); }
    const treeTop = new Float32Array(N);
    for (const t of inp.trees) {
      if (!inR(t.x, t.z)) continue;
      const i0 = M.idx(t.x, t.z); if (i0 < 0) continue;
      const g0 = gnd[i0];
      cv.disc(t.x, t.z, t.r * 0.85, (i, _c, d) => {
        const x = i % W, y = (i / W) | 0, q = d / (t.r * 0.85);
        const n = vnoise(x * mpp * 0.45, y * mpp * 0.45);
        if (q > 0.75 + n * 0.35 || n < 0.22) return;
        const h = g0 + t.h * (0.95 - 0.3 * q * q);
        if (h > treeTop[i]) treeTop[i] = h;
      });
    }
    const hl = Math.hypot(sun[0], sun[2]), drop = sun[1] / hl; // metres lost per metre travelled
    const dx = -sun[0] / hl, dz = -sun[2] / hl;
    const sweep = (src: Float32Array, dst: Float32Array) => {
      dst.set(src);
      const major = Math.abs(dx) >= Math.abs(dz);
      const A = major ? W : H, B = major ? H : W, da = major ? dx : dz, db = major ? dz : dx;
      const step = da > 0 ? 1 : -1, shift = db / Math.abs(da), fall = (drop * mpp) / Math.abs(da);
      const at = (a: number, b: number) => (major ? b * W + a : a * W + b);
      for (let n = 1; n < A; n++) {
        const a = step > 0 ? n : A - 1 - n, pa = a - step;
        for (let b = 0; b < B; b++) {
          const sb = b - shift, b0 = Math.floor(sb), fr = sb - b0;
          if (b0 < 0 || b0 + 1 >= B) continue;
          const v = dst[at(pa, b0)] * (1 - fr) + dst[at(pa, b0 + 1)] * fr - fall, i = at(a, b);
          if (v > dst[i]) dst[i] = v;
        }
      }
    };
    const ceil = new Float32Array(N), tceil = new Float32Array(N);
    sweep(top, ceil); sweep(treeTop, tceil);
    for (let i = 0; i < N; i++) {
      // inside a footprint the ceiling is the roof; step it down so walls facing the sun stay lit
      let c = Math.max(ceil[i], tceil[i]);
      if (c < gnd[i] + 0.3) c = 0;
      L[i] = Math.sqrt(Math.min(1, c / SHADOW_MAX));
    }
  } else if (detail) {
    for (const e of inp.roads) {
      if (!onGround(e) || rank(e.class) < 1 || !e.points.some((p) => inR(p[0], p[1]))) continue;
      const k = 0.25 + rank(e.class) * 0.07;
      cv.line(e.points as Vec2[], roadWidth(e) / 2 + 4, (i, c) => { L[i] = Math.max(L[i], c * k); }, 1, 10);
    }
    for (const s of inp.cor?.segs ?? []) if (!s.air && s.kind !== 'water') cv.seg(s.ax, s.az, s.bx, s.bz, Math.max(s.l, s.r) + 6, (i, c) => { L[i] = Math.max(L[i], c * 0.6); }, 1, 16);
    for (const [x, z] of inp.lamps ?? []) cv.disc(x, z, 7, (i, c) => { L[i] = Math.min(1, Math.max(L[i], c)); }, 1, 12);
    for (let i = 0; i < N; i++) L[i] = Math.max(L[i], Math.min(0.7, ao[i] * 1.6));
  }
  const color = new Uint8Array(N * 3), light = new Uint8Array(detail ? N * 3 : 0);
  const gs = detail ? blur(grass, W, H, 1, 1) : grass, rs = detail ? blur(road, W, H, 1, 1) : road;
  for (let i = 0; i < N; i++) {
    const o = Math.max(0.5, 1 - ao[i] * 0.5 - ao2[i] * 0.2 - treeAo[i] * 0.28);
    for (let k = 0; k < 3; k++) color[i * 3 + k] = Math.min(255, cv.c[i * 3 + k] * o);
    if (detail) { light[i * 3] = L[i] * 255; light[i * 3 + 1] = gs[i] * 255; light[i * 3 + 2] = rs[i] * 255; }
  }
  return { color, light };
}

/** Height of the drawn ground: just under the terrain, and always under the race surface. */
export function groundFn(geo: GeoData, cor: Corridor) {
  const solid = (s: Seg) => !s.air && s.kind !== 'rail' && s.kind !== 'wall';
  return (x: number, z: number) => {
    const g = geo.heightAt(x, z) - DROP;
    if (cor.far(x, z) > 70) return g;
    let y = g;
    for (const s of cor.around(x - 14, z - 14, x + 14, z + 14)) {
      if (!solid(s)) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) - Math.max(s.l, s.r);
      if (d > 14) continue;
      const sy = s.y + (s.y1 - s.y) * t - 0.3;
      if (sy >= g) continue;
      // land inside a water route sinks below the surface
      const lim = s.kind === 'water' ? geo.waterY - 1 + Math.max(0, d - 1.5) * 1.2 : sy + Math.max(0, d - 1.5) * 0.4;
      if (lim < y) y = lim;
    }
    return Math.max(y, geo.waterY - 1);
  };
}

export function landMesh(sink: (x: number, z: number) => Sink, geo: GeoData, t: GeoTile, cor: Corridor, hAt: (x: number, z: number) => number, near: boolean) {
  const cx = (t.bounds.minX + t.bounds.maxX) / 2, cz = (t.bounds.minZ + t.bounds.maxZ) / 2;
  const g = sink(cx, cz);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const h = geo.heightAt(t.bounds.minX + i * 32, t.bounds.minZ + j * 32); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const hilly = hi - lo > 0.4;
  // does the race surface dip below the terrain here?
  let carve = false;
  if (near) for (const s of cor.around(t.bounds.minX, t.bounds.minZ, t.bounds.maxX, t.bounds.maxZ)) if (!s.air && s.kind !== 'rail' && s.y - 0.3 < geo.heightAt(s.ax, s.az) - DROP - 0.05) { carve = true; break; }
  const maxE = near ? 16 : 48;
  const cache = new Map<string, number>();
  g.set(0, [255, 255, 255]); g.light = 0;
  const V = (x: number, z: number) => {
    const k = `${Math.round(x * 50)},${Math.round(z * 50)}`;
    let i = cache.get(k);
    if (i === undefined) {
      const n = hilly ? geo.normalAt(x, z, 6) : { x: 0, y: 1, z: 0 };
      cache.set(k, (i = g.vert(x, hAt(x, z), z, n.x, n.y, n.z, 0, 0)));
    }
    return i;
  };
  const needs = (a: Vec2, b: Vec2) => {
    const L = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (carve && L > 4) {
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (cor.far(mx, mz) < L / 2 + 40 && cor.dist(mx, mz, L / 2 + 16) < L / 2 + 16) return L;
    }
    if (hilly && L > maxE) {
      const ha = geo.heightAt(a[0], a[1]), hb = geo.heightAt(b[0], b[1]), hm = geo.heightAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      if (Math.abs(ha - hb) > 0.3 || Math.abs(hm - ha) > 0.2 || L > maxE * 4) return L;
    }
    return 0;
  };
  const emit = (a: Vec2, b: Vec2, c: Vec2, depth: number) => {
    if ((hilly || carve) && depth < 18) {
      const ab = needs(a, b), bc = needs(b, c), ca = needs(c, a), m = Math.max(ab, bc, ca);
      if (m > 0) {
        const mid = (p: Vec2, q: Vec2): Vec2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (m === ab) { const d = mid(a, b); emit(a, d, c, depth + 1); emit(d, b, c, depth + 1); }
        else if (m === bc) { const d = mid(b, c); emit(a, b, d, depth + 1); emit(a, d, c, depth + 1); }
        else { const d = mid(c, a); emit(a, b, d, depth + 1); emit(d, b, c, depth + 1); }
        return;
      }
    }
    g.tri(V(a[0], a[1]), V(b[0], b[1]), V(c[0], c[1]));
  };
  for (const s of t.land) {
    const pts = [s.footprint, ...s.holes].flat() as Vec2[];
    for (let i = 0; i < s.triangles.length; i += 3) emit(pts[s.triangles[i]], pts[s.triangles[i + 1]], pts[s.triangles[i + 2]], 0);
  }
}

/** Quay walls along every shore edge. */
export function shore(sink: (x: number, z: number) => Sink, geo: GeoData, t: GeoTile, cor: Corridor, hAt: (x: number, z: number) => number, soft: boolean) {
  const g = sink((t.bounds.minX + t.bounds.maxX) / 2, (t.bounds.minZ + t.bounds.maxZ) / 2);
  g.light = 0;
  for (const s of t.land) {
    [s.footprint, ...s.holes].forEach((r0, ri) => {
      const r = orient(r0 as Vec2[], ri > 0);
      // merge collinear runs
      for (let i = 0; i < r.length; i++) {
        const a = r[i]; let b = r[(i + 1) % r.length];
        if (isTileSeam(a, b, t.bounds)) continue;
        const d = cor.far(a[0], a[1]);
        const tol = d < 150 ? 0.15 : 2.5;
        while (i + 2 < r.length) {
          const c = r[i + 2]; if (isTileSeam(b, c, t.bounds)) break;
          const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
          let ok = L < 120;
          for (let k = i + 1; ok && k < i + 2; k++) ok = Math.abs(((r[k][0] - a[0]) * (c[1] - a[1]) - (r[k][1] - a[1]) * (c[0] - a[0])) / L) < tol;
          if (!ok) break;
          b = c; i++;
        }
        const f = frame(a, b); if (f.len < 0.05) continue;
        const n = d < 150 ? Math.ceil(f.len / 12) : 1;
        for (let k = 0; k < n; k++) {
          const p: Vec2 = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], q: Vec2 = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
          const ya = hAt(p[0], p[1]), yb = hAt(q[0], q[1]), y0 = geo.waterY - 0.8, L = f.len / n;
          g.set(soft ? 'rubble' : 'quay', [235, 230, 222]);
          const sc = soft ? 6 : 4.5;
          g.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], yb, q[1]], [p[0], ya, p[1]], [0, 0, L / sc, 0, L / sc, Math.min(1, (yb - y0) / sc), 0, Math.min(1, (ya - y0) / sc)], [0.55, 0.55, 1, 1]);
          if (d < 120 && !soft && ya > 3.5 && yb > 3.5 && cor.dist(p[0], p[1], 4) > 2.5 && cor.dist(q[0], q[1], 4) > 2.5) {
            g.set('stone', [190, 185, 175], 3);
            g.box(frame(p, q), 0, L, ya - 0.1, ya + 0.35, -0.6, 0.12, 1 | 2 | 16);
          }
        }
      }
    });
  }
}

/** Road bridges and piers that the race does not use. */
export function bridges(sink: (x: number, z: number) => Sink, geo: GeoData, tiles: GeoTile[], roads: readonly RoadEdge[], cor: Corridor, skip: (id: string, x: number, z: number) => boolean, reach: number) {
  const clear = (x: number, y: number, z: number, r: number) => !cor.near(x, z, r, y - 3, y + 3);
  for (const e of roads) {
    const el = e.elevation; if (!el || el.kind !== 'bridge') continue;
    const prof: V3[] = (el.profile as V3[] | undefined) ?? e.points.map((p, i) => [p[0], el.y[i] ?? 4, p[1]] as V3);
    if (prof.length < 2) continue;
    const mid = prof[prof.length >> 1];
    if (cor.far(mid[0], mid[2]) > reach || skip(e.way, mid[0], mid[2]) || skip(e.id, mid[0], mid[2])) continue;
    const hw = roadWidth(e) / 2 + 0.5;
    // keep it simple: thin the profile
    const P: V3[] = [prof[0]];
    for (let i = 1; i < prof.length; i++) { const l = P[P.length - 1]; if (i === prof.length - 1 || Math.hypot(prof[i][0] - l[0], prof[i][2] - l[2]) > 14) P.push(prof[i]); }
    const g = sink(mid[0], mid[2]); g.light = 0;
    const side = (i: number, s: number, dy = 0): V3 => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [P[i][0] - ((b[2] - a[2]) / L) * hw * s, P[i][1] + dy, P[i][2] + ((b[0] - a[0]) / L) * hw * s];
    };
    let acc = 0;
    for (let i = 0; i + 1 < P.length; i++) {
      const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      let ok = true;
      for (let k = 0; k <= 4 && ok; k++) { const t = k / 4; ok = clear(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, hw + 3); }
      if (!ok) continue;
      const n: V3 = [-(b[2] - a[2]) / (L || 1), 0, (b[0] - a[0]) / (L || 1)];
      g.set('asphalt', [255, 255, 255], 8); g.quadTo(side(i, 1), side(i, -1), side(i + 1, -1), side(i + 1, 1), [0, 1, 0]);
      g.set('concrete', [150, 148, 142], 6);
      g.quadTo(side(i, 1, -1.2), side(i, -1, -1.2), side(i + 1, -1, -1.2), side(i + 1, 1, -1.2), [0, -1, 0], undefined, [0.5, 0.5, 0.5, 0.5]);
      for (const s of [1, -1]) {
        g.quadTo(side(i, s, -1.2), side(i + 1, s, -1.2), side(i + 1, s, 0.9), side(i, s, 0.9), [n[0] * s, 0, n[2] * s]);
        g.quadTo(side(i, s * 0.97, 0), side(i + 1, s * 0.97, 0), side(i + 1, s * 0.97, 0.9), side(i, s * 0.97, 0.9), [-n[0] * s, 0, -n[2] * s]);
      }
      acc += L;
      const gy = geo.heightAt(b[0], b[2]);
      if (acc > 30 && i + 2 < P.length) {
        acc = 0;
        const base = b[1] - gy > 3 ? gy - 0.5 : geo.waterY - 1;
        if (clear(b[0], base + 2, b[2], hw + 3)) g.prism([[b[0] - n[0] * hw * 0.6 - n[2], b[2] - n[2] * hw * 0.6 + n[0]], [b[0] + n[0] * hw * 0.6 - n[2], b[2] + n[2] * hw * 0.6 + n[0]], [b[0] + n[0] * hw * 0.6 + n[2], b[2] + n[2] * hw * 0.6 - n[0]], [b[0] - n[0] * hw * 0.6 + n[2], b[2] - n[2] * hw * 0.6 - n[0]]], base, b[1] - 1.2);
      }
    }
  }
  for (const t of tiles) for (const p of t.piers) {
    if (p.form !== 'area') continue;
    const poly = orient(simplify(p.footprint as Vec2[], 0.5)), c = centroid(poly);
    if (cor.far(c[0], c[1]) > reach || skip(p.id, c[0], c[1]) || cor.hit(poly, 0, 8, 3)) continue;
    const g = sink(c[0], c[1]); g.light = 0;
    g.set('concrete', [150, 146, 138]); g.walls(poly, geo.waterY - 0.5, 3, 0.6, 1);
    g.set('timber', [220, 210, 200], 4); g.cap(poly, 3);
  }
}
