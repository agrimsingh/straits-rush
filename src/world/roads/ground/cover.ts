import type { City } from '../kit/city';
import { bbox, signedArea } from '../kit/geom';
import type { Quality } from '../kit/layer';
import type { Cover, Flat2, Poly, Rect } from '../kit/types';
import { hasBay, PRECINCTS, precinctAt, touchesCorridor } from './precincts';
import { greenness, noise } from './zones';

/**
 * Cover splat layout. Channels: r lawn, g bare earth, b hard-surface tone (0 asphalt, 0.5 concrete, 1 granite), a sky light.
 * Far tiles share one world map; near tiles go to a wrapped atlas.
 */
export const FAR_PX = 40;
export const NEAR_SLOTS = 4;
export const nearPx = (q: Quality) => (q === 'low' ? 128 : q === 'ultra' ? 512 : 256);

export interface CoverInfo { c: Cover; area: number; bb: Rect; prio: number; v: [number, number, number] | null}

const MAPPED = (c: Cover, area: number): { prio: number; v: [number, number, number] | null } => {
  const s = c.surface ?? '', n = c.name ?? '';
  switch (c.kind) {
    case 'park': return { prio: 0, v: /Merlion Park|Skate/i.test(n) ? [0, 0, 1] : /Raffles Place/i.test(n) ? [0.35, 0, 1] : [1, 0, 0.5] };
    case 'golf': case 'cemetery': return { prio: 0, v: [1, 0, 0.5] };
    case 'grass': return /Merlion/i.test(n) ? { prio: 2, v: [0, 0, 1] } : { prio: 3, v: [1, 0, 0.5] };
    case 'meadow': return { prio: 3, v: [0.95, 0.18, 0.5] };
    case 'garden': return { prio: 4, v: [0.85, 0.4, 0.5] };
    case 'wood': case 'forest': return { prio: 4, v: [0.55, 0.75, 0.5] };
    case 'scrub': return { prio: 4, v: [0.85, 0.45, 0.5] };
    case 'wetland': return { prio: 4, v: [0.6, 0.8, 0.3] };
    case 'flowerbed': return { prio: 5, v: [0.2, 1, 0.5] };
    case 'construction': return { prio: 1, v: area > 80000 ? [0.62, 0.6, 0.5] : [0, 0.85, 0.4] };
    case 'beach': case 'sand': return { prio: 3, v: [0, 0.7, 1] };
    case 'bare_rock': return { prio: 3, v: [0, 0.3, 0.4] };
    case 'parking': return { prio: 6, v: [0, 0, s === 'concrete' ? 0.45 : 0] };
    case 'plaza': return { prio: 6, v: [0, 0, s === 'asphalt' ? 0.05 : s.startsWith('concrete') ? 0.5 : 1] };
    case 'cycleway': return { prio: 6, v: [0, 0, 0.5] };
    case 'pitch': return { prio: 7, v: isGrassPitch(c, area) ? [1, 0, 0.5] : [0, 0, 0.5] };
    case 'playground': return { prio: 7, v: [0, 0.2, 0.5] };
    default: return { prio: 2, v: null };
  }
};
/** Corridor-specific reading of mapped cover: undefined keeps the default, null ignores it. */
export function bayCover(ci: CoverInfo): [number, number, number] | null | undefined {
  const { c, area } = ci, n = c.name ?? '';
  if (/Bayfront Event Plaza/.test(n)) return [1, 0, 0.6]; // kept as open lawn between events
  if (c.kind === 'plaza' && area > 20000) return null;
  if (c.kind === 'meadow') return [1, 0, 0.6];
  if (c.kind === 'garden' || c.kind === 'scrub' || c.kind === 'flowerbed') return [1, 1, 0.6];
  if (c.kind === 'wood' || c.kind === 'forest') return [1, 0.8, 0.6];
  return undefined;
}

export const isGrassPitch = (c: Cover, area: number) => /Padang/i.test(c.name ?? '') || c.surface === 'grass' || (area > 3000 && !c.surface);

export function coverIndex(city: City) {
  return city.memo('ground.cover', () => {
    const map = new Map<Cover, CoverInfo>();
    for (const c of city.data.cover) {
      const area = Math.abs(signedArea(c.ring));
      map.set(c, { c, area, bb: bbox(c.ring), ...MAPPED(c, area) });
    }
    return map;
  });
}

/** Extra hard strips painted into the splat (provided by the shore layout). */
export interface Paint { ring: Flat2; v: [number, number, number] }
export interface Splat { far: Uint8Array; near: Uint8Array | null; nearN: number }

class Raster {
  readonly W: number;
  constructor(readonly x0: number, readonly z0: number, readonly step: number, n: number) { this.W = n; }
  /** Scanline fill of the texel centres inside poly. */
  fill(p: Poly | Flat2, f: (i: number) => void) {
    const rings = Array.isArray(p) ? [p] : [p.ring, ...p.holes];
    const b = bbox(rings[0]), W = this.W, s = this.step;
    const j0 = Math.max(0, Math.ceil((b.minZ - this.z0) / s - 0.5)), j1 = Math.min(W - 1, Math.floor((b.maxZ - this.z0) / s - 0.5));
    if (j1 < j0 || b.maxX < this.x0 || b.minX > this.x0 + W * s) return;
    // pre-bucket edges per row
    const rows: number[][] = [];
    for (const r of rings) {
      const n = r.length;
      for (let i = 0, k = n - 2; i < n; k = i, i += 2) {
        let ax = r[k], az = r[k + 1], bx = r[i], bz = r[i + 1];
        if (az === bz) continue;
        if (az > bz) { let t = ax; ax = bx; bx = t; t = az; az = bz; bz = t; }
        const a = Math.max(j0, Math.ceil((az - this.z0) / s - 0.5)), e = Math.min(j1, Math.ceil((bz - this.z0) / s - 0.5) - 1);
        const sl = (bx - ax) / (bz - az);
        for (let j = a; j <= e; j++) (rows[j - j0] ??= []).push(ax + (this.z0 + (j + 0.5) * s - az) * sl);
      }
    }
    for (let j = j0; j <= j1; j++) {
      const xs = rows[j - j0];
      if (!xs) continue;
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const a = Math.max(0, Math.ceil((xs[q] - this.x0) / s - 0.5)), e = Math.min(W - 1, Math.floor((xs[q + 1] - this.x0) / s - 0.5));
        for (let i = a; i <= e; i++) f(j * W + i);
      }
    }
  }
  /** Stamp a thick segment. */
  line(ax: number, az: number, bx: number, bz: number, hw: number, f: (i: number, d: number) => void) {
    const s = this.step, W = this.W;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - this.x0) / s)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx) + hw - this.x0) / s));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - this.z0) / s)), j1 = Math.min(W - 1, Math.floor((Math.max(az, bz) + hw - this.z0) / s));
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9;
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * s - az;
      for (let i = i0; i <= i1; i++) {
        const x = this.x0 + (i + 0.5) * s - ax;
        let t = (x * ex + z * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - ex * t, dz = z - ez * t, d2 = dx * dx + dz * dz;
        if (d2 <= hw * hw) f(j * W + i, Math.sqrt(d2));
      }
    }
  }
}

/** Chamfer distance (metres) from texels where mask is set. */
function distance(mask: Uint8Array, W: number, step: number) {
  const d = new Float32Array(W * W), D = step * 1.414, INF = 1e4;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; let v = d[k];
    if (v === 0) continue;
    if (i > 0 && d[k - 1] + step < v) v = d[k - 1] + step;
    if (j > 0) {
      if (d[k - W] + step < v) v = d[k - W] + step;
      if (i > 0 && d[k - W - 1] + D < v) v = d[k - W - 1] + D;
      if (i < W - 1 && d[k - W + 1] + D < v) v = d[k - W + 1] + D;
    }
    d[k] = v;
  }
  for (let j = W - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    const k = j * W + i; let v = d[k];
    if (v === 0) continue;
    if (i < W - 1 && d[k + 1] + step < v) v = d[k + 1] + step;
    if (j < W - 1) {
      if (d[k + W] + step < v) v = d[k + W] + step;
      if (i < W - 1 && d[k + W + 1] + D < v) v = d[k + W + 1] + D;
      if (i > 0 && d[k + W - 1] + D < v) v = d[k + W - 1] + D;
    }
    d[k] = v;
  }
  return d;
}

function boxBlur(src: Float32Array, W: number): Float32Array {
  const t = new Float32Array(src.length), o = new Float32Array(src.length);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    t[k] = (src[i > 0 ? k - 1 : k] + 2 * src[k] + src[i < W - 1 ? k + 1 : k]) * 0.25;
  }
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    o[k] = (t[j > 0 ? k - W : k] + 2 * t[k] + t[j < W - 1 ? k + W : k]) * 0.25;
  }
  return o;
}
function wideBlur(src: Float32Array, W: number, r: number) {
  if (r < 1) return src;
  const t = new Float32Array(src.length), o = new Float32Array(src.length), inv = 1 / (2 * r + 1);
  const pass = (a: Float32Array, b: Float32Array, si: number, sj: number) => {
    for (let j = 0; j < W; j++) {
      const base = j * sj; let s = 0;
      const at = (i: number) => a[base + (i < 0 ? 0 : i >= W ? W - 1 : i) * si];
      for (let i = -r; i <= r; i++) s += at(i);
      for (let i = 0; i < W; i++) { b[base + i * si] = s * inv; s += at(i + r + 1) - at(i - r); }
    }
  };
  pass(src, t, 1, W); pass(t, o, W, 1);
  return o;
}

/**
 * Build `out` x `out` texels spanning a tile.
 * `farPaths` stamps footpaths, used where no path geometry is drawn.
 */
export function rasterCover(city: City, r: Rect, out: number, paint: Paint[], farPaths: boolean): Uint8Array {
  const step = (r.maxX - r.minX) / out;
  const pad = Math.max(2, Math.ceil(24 / step));
  const W = out + 2 * pad, NN = W * W;
  const R = new Raster(r.minX - pad * step, r.minZ - pad * step, step, W);
  const ext: Rect = { minX: R.x0, minZ: R.z0, maxX: R.x0 + W * step, maxZ: R.z0 + W * step };

  const bld = new Uint8Array(NN), tall = new Float32Array(NN);
  for (const b of city.buildingsIn(ext)) {
    if (b.minHeight > 4 || b.type === 'roof') continue;
    const w = Math.min(1, 0.35 + b.height / 60) * (b.construction ? 0.4 : 1);
    if (b.ring.length < 6) continue;
    R.fill(b, (i) => { bld[i] = 1; if (w > tall[i]) tall[i] = w; });
  }
  const dist = distance(bld, W, step);

  // road proximity:  distance outside the kerb, capped
  const road = new Float32Array(NN).fill(99), walkW = new Uint8Array(NN);
  for (const e of city.edgesIn(ext, 12)) {
    if (e.grade === 'tunnel' || e.grade === 'elevated') continue;
    const p = e.pts, hw = e.width / 2, major = e.kind !== 'service' && e.kind !== 'minor';
    const reach = hw + Math.max(8, step);
    for (let i = 0; i + 5 < p.length; i += 3) R.line(p[i], p[i + 2], p[i + 3], p[i + 5], reach, (k, d) => {
      const o = Math.max(0, d - hw);
      if (o < road[k]) { road[k] = o; walkW[k] = major ? 1 : 0; }
    });
  }

  const G = new Float32Array(NN), E = new Float32Array(NN), T = new Float32Array(NN);
  const bay = touchesCorridor(ext) && hasBay(city), PR = new Uint8Array(bay ? NN : 0);
  if (bay) for (let i = PRECINCTS.length - 1; i >= 0; i--) R.fill(PRECINCTS[i].ring, (k) => { PR[k] = i + 1; });
  // greenness on a coarse 32 m lattice
  const L = 32, li = Math.floor(ext.minX / L), lj = Math.floor(ext.minZ / L), lw = Math.ceil((W * step) / L) + 3;
  const lat = new Float32Array(lw * lw);
  for (let j = 0; j < lw; j++) for (let i = 0; i < lw; i++) lat[j * lw + i] = greenness((li + i) * L, (lj + j) * L);

  for (let j = 0; j < W; j++) {
    const z = R.z0 + (j + 0.5) * step, fz = z / L - lj, qj = Math.floor(fz), tz = fz - qj;
    for (let i = 0; i < W; i++) {
      const k = j * W + i, x = R.x0 + (i + 0.5) * step, fx = x / L - li, qi = Math.floor(fx), tx = fx - qi, q = qj * lw + qi;
      const g = (lat[q] * (1 - tx) + lat[q + 1] * tx) * (1 - tz) + (lat[q + lw] * (1 - tx) + lat[q + lw + 1] * tx) * tz;
      const d = dist[k], o = road[k];
      const n = noise(x / 23, z / 23) - 0.5;
      // apron of hard standing around buildings; narrower where the district is greener
      const apron = 26 - 22 * g + n * 5;
      let v = g < 0.16 ? 0 : d > apron ? 1 : 0;
      // turfed verge behind the kerb along main roads
      if (!v && walkW[k] && g > 0.18 && o < 4 && d > 8) v = 1;
      if (o < 1 && !walkW[k]) v = 0;
      G[k] = v;
      T[k] = g < 0.3 ? 0.85 : 0.5;
      if (!v && g < 0.01) T[k] = 0.35;
      if (bay && PR[k]) {
        const P = PRECINCTS[PR[k] - 1];
        // open ground in the corridor is lawn up to a fixed paved margin around each building
        G[k] = P.ground === 'paved' ? 0 : d > (P.ground === 'green' ? Math.min(P.apron, 4) : P.apron) ? 1 : 0;
        T[k] = 0.6;
      }
    }
  }

  const idx = coverIndex(city);
  const covers = city.coverIn(ext).map((c) => idx.get(c)!).filter((c) => c.v).sort((a, b) => a.prio - b.prio || b.area - a.area);
  const set = (v: [number, number, number]) => (k: number) => { G[k] = v[0]; E[k] = v[1]; if (v[0] < 0.5) T[k] = v[2]; };
  const put = (c: CoverInfo) => {
    const plain = set(c.v!);
    if (!bay) { R.fill(c.c, plain); return; }
    const b = c.bb, local = precinctAt((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2) ? bayCover(c) : undefined;
    if (local === null) return;
    const f = set(local ?? c.v!);
    // big parks stop at the edge of a paved promenade precinct
    R.fill(c.c, c.prio === 0 && c.v![0] > 0.5 ? (k) => { if (!PR[k] || PRECINCTS[PR[k] - 1].ground !== 'paved') f(k); } : f);
  };
  for (const c of covers) if (c.prio < 6) put(c);
  for (const p of paint) R.fill(p.ring, set(p.v));
  for (const c of covers) if (c.prio >= 6) put(c);
  // carriageway bed: dark, hides any gap at junctions.
  for (let k = 0; k < NN; k++) {
    if (road[k] <= 0.01) {
      // under corridor carriageways the neighbouring cover runs on, so no stepped rim shows at the kerb
      if (bay && PR[k] && step < 3) continue;
      G[k] = 0; E[k] = 0; T[k] = 0.15;
    }
    if (bld[k]) { G[k] = 0; E[k] = 0; }
  }
  if (farPaths) for (const w of city.walksIn(ext, 4)) {
    if (w.owner !== 'ground' || w.grade !== 'ground') continue;
    // distant paths read as faint, half-covered traces in the turf
    const p = w.pts, hw = Math.max(w.width / 2, step * 0.55), a = Math.min(0.7, (w.width / (hw * 2)) * 1.1 + 0.1);
    for (let i = 0; i + 5 < p.length; i += 3) R.line(p[i], p[i + 2], p[i + 3], p[i + 5], hw, (k) => { G[k] = Math.min(G[k], 1 - a); });
  } else for (const w of city.walksIn(ext, 4)) {
    if (w.owner !== 'ground' || w.grade !== 'ground') continue;
    // a trodden margin either side of each path
    const p = w.pts, hw = Math.min(w.width || 2, 6) / 2 + 1.3;
    for (let i = 0; i + 5 < p.length; i += 3) R.line(p[i], p[i + 2], p[i + 3], p[i + 5], hw, (k, d) => { if (G[k] > 0.6) G[k] = Math.min(G[k], 0.68 + 0.32 * (d / hw) ** 2); });
  }

  const soft = step < 3 ? boxBlur : (a: Float32Array) => a;
  // a wider blur in the corridor lets the shader cut smooth contours
  const g2 = bay && step < 3 ? boxBlur(boxBlur(G, W), W) : soft(G, W), e2 = soft(E, W), t2 = boxBlur(T, W);
  const occ = wideBlur(tall, W, Math.max(1, Math.round(10 / step)));
  const o8 = new Uint8Array(out * out * 4);
  for (let j = 0; j < out; j++) for (let i = 0; i < out; i++) {
    const k = (j + pad) * W + i + pad, o = (j * out + i) * 4;
    o8[o] = g2[k] * 255; o8[o + 1] = e2[k] * 255; o8[o + 2] = t2[k] * 255;
    o8[o + 3] = 255 * (1 - Math.min(0.45, occ[k] * 0.7 + (dist[k] < 2.5 ? 0.12 : 0)));
  }
  return o8;
}
