/** Kerbs, pavements, street furniture and extra planting beside the race. */
import type { GeoData, GeoTile, RoadEdge } from '../../../src/world/data';
import { Rng, hashStr } from '../../../src/world/buildings/core/geom';
import type { Vec2 } from '../../../src/world/buildings/core/types';
import type { Track } from '../../../src/sim/track/track';
import type { Corridor } from './corridor';
import { USE, onGround, plantable, rank, roadWidth, type GroundMap } from './ground';
import { at, frame, type Frame, type RGB, type Sink } from './mesh';
import { vnoise } from './raster';

export interface StreetEnv {
  geo: GeoData; track: Track; cor: Corridor; map: GroundMap; tiles: GeoTile[]; roads: readonly RoadEdge[];
  hAt(x: number, z: number): number;
  sink(x: number, z: number): Sink;
  /** No building, landmark or suppressed area here. */
  open(x: number, z: number, r: number): boolean;
  tree(x: number, z: number, h: number, w: number, kind: string, r: Rng): boolean;
  bush(x: number, z: number, h: number, kind: string, r: Rng): boolean;
  treeNear(x: number, z: number, r: number): boolean;
  lamps: Vec2[];
  /** 0..1 how much extra planting this track wants. */
  lush: number;
  urban: boolean;
  /** Fill open ground densely with layered planting. */
  garden?: 'park' | 'garden';
  stats: Record<string, number>;
}

/** Stretches where the track view lays a grass verge. */
export const greenVerge = (track: string, style = '') => track === 'supertree-loop' || /meadow|lawn/.test(style);
const bare = (style = '') => /arcade|ironhall|slipway|jetty|barge|launchpad|skypark|lakecross|canopyramp|market|lanterns/.test(style);
const inc = (e: StreetEnv, k: string) => (e.stats[k] = (e.stats[k] ?? 0) + 1);
/** Frame whose outward normal points along (nx, nz). */
const facing = (x: number, z: number, nx: number, nz: number): Frame => frame([x, z], [x + nz, z - nx]);

function post(g: Sink, x: number, z: number, y0: number, y1: number, r: number, col: RGB) {
  g.set('flat', col);
  g.box(facing(x, z, 0.6, 0.8), -r, r, y0, y1, -r, r, 1 | 2 | 4 | 8);
}
function lamp(e: StreetEnv, x: number, z: number, nx: number, nz: number, tall: boolean) {
  const g = e.sink(x, z), y = e.hAt(x, z), f = facing(x, z, nx, nz), H = tall ? 9 : 5.5, arm = tall ? 1.8 : 0.9;
  g.light = 0;
  post(g, x, z, y - 0.3, y + H, 0.09, [120, 124, 128]);
  g.set('flat', [120, 124, 128]); g.box(f, -0.05, 0.05, y + H - 0.1, y + H, 0, arm, 4 | 8 | 16 | 32);
  g.box(f, -0.18, 0.18, y + H - 0.12, y + H + 0.05, arm - 0.5, arm + 0.3, 1 | 4 | 8 | 16);
  g.set('glow', [255, 214, 160]); g.box(f, -0.16, 0.16, y + H - 0.14, y + H - 0.12, arm - 0.48, arm + 0.28, 32);
  e.lamps.push(at(f, 0, arm)); inc(e, 'lamps');
}
function bench(e: StreetEnv, x: number, z: number, nx: number, nz: number) {
  const g = e.sink(x, z), y = e.hAt(x, z) + 0.2, f = facing(x, z, nx, nz); g.light = 0;
  g.set('timber', [200, 170, 140], 2); g.box(f, -0.9, 0.9, y + 0.4, y + 0.48, -0.25, 0.25, 1 | 4 | 8 | 16); g.box(f, -0.9, 0.9, y + 0.6, y + 0.95, -0.3, -0.24, 1 | 2 | 16);
  g.set('flat', [60, 62, 64]); for (const s of [-0.7, 0.7]) g.box(f, s - 0.04, s + 0.04, y - 0.2, y + 0.4, -0.22, 0.22, 4 | 8);
  inc(e, 'benches');
}
function bin(e: StreetEnv, x: number, z: number) {
  const g = e.sink(x, z), y = e.hAt(x, z) + 0.2; g.light = 0;
  g.set('flat', [52, 84, 62]); g.box(facing(x, z, 0, 1), -0.28, 0.28, y - 0.2, y + 0.95, -0.28, 0.28, 31, 0.7);
}
function shelter(e: StreetEnv, x: number, z: number, nx: number, nz: number) {
  const g = e.sink(x, z), y = e.hAt(x, z) + 0.15, f = facing(x, z, nx, nz); g.light = 0;
  g.set('flat', [150, 154, 158]); g.box(f, -3.5, 3.5, y + 2.7, y + 2.85, -1.1, 1.1, 63);
  for (const s of [-3, 0, 3]) g.box(f, s - 0.06, s + 0.06, y - 0.3, y + 2.7, -0.9, -0.78, 15);
  g.set('signs2', [255, 255, 255]); g.rect(f, 1.2, 3.2, y + 0.6, y + 2.3, -0.8, [0, 0.5, 0.4, 0.75]);
  g.set('flat', [90, 100, 108]); g.box(f, -3.2, 1.1, y + 0.5, y + 2.3, -0.86, -0.82, 1 | 2);
  g.set('flat', [170, 172, 175]); g.box(f, -2.6, 0.8, y + 0.45, y + 0.52, -0.7, -0.3, 1 | 16);
  g.set('glow', [255, 240, 220]); g.box(f, -2.5, 2.5, y + 2.66, y + 2.7, -0.1, 0.1, 32);
  e.lamps.push([x, z]); inc(e, 'shelters');
}
function planter(e: StreetEnv, x: number, z: number, nx: number, nz: number, len: number, r: Rng) {
  const g = e.sink(x, z), y = e.hAt(x, z), f = facing(x, z, nx, nz); g.light = 0;
  g.set('concrete', [170, 164, 154], 3); g.box(f, -len / 2, len / 2, y - 0.3, y + 0.6, -0.6, 0.6, 15, 0.7);
  g.set('hedge', [255, 255, 255], 2.5); g.box(f, -len / 2 + 0.1, len / 2 - 0.1, y + 0.6, y + 1.0 + r.next() * 0.3, -0.5, 0.5, 31, 0.75);
  inc(e, 'planters');
}

/** Raised pavement with a kerb along both sides of the route. */
function pavements(e: StreetEnv) {
  const IN = 1.0, OUT = 5, UP = 0.32;
  for (const st of e.track.strips) for (const sg of [1, -1]) {
    const P = (i: number, off: number): Vec2 => { const j = st.ix(i), w = st.hw[j] + (sg > 0 ? st.shL[j] : st.shR[j]) + off; return [st.x[j] + st.fz[j] * w * sg, st.z[j] - st.fx[j] * w * sg]; };
    const ok = (i: number) => {
      const j = st.ix(i), k = st.kind[j];
      if (!st.solid[j] || (k !== 'road' && k !== 'deck') || greenVerge(e.track.data.id, st.style[j]) || bare(st.style[j])) return 0;
      const sm = e.track.data.paths[st.index].samples[j]; if ((sg > 0 ? sm.runoffL : sm.runoffR) > 0) return 0;
      const a = P(i, IN), gy = e.geo.heightAt(a[0], a[1]);
      if (Math.abs(st.y[j] - gy) > 1.2) return 0;
      for (const w of [OUT, 3.2, 2.2]) {
        const b = P(i, w), m = P(i, (IN + w) / 2);
        const good = [a, m, b].every((q) => { const u = e.map.at(q[0], q[1]); return u !== USE.water && u !== USE.built && u !== USE.road && Math.abs(e.hAt(q[0], q[1]) - gy) < 0.8; });
        if (good && e.cor.dist(m[0], m[1], 3, gy, gy + 3) > 0.3 && e.cor.dist(b[0], b[1], 6, gy, gy + 3) > w - 1 && e.open(b[0], b[1], 0.3) && !e.cor.isReserved(b[0], b[1])) return w;
      }
      return 0;
    };
    const step = 2;
    let prev = ok(0);
    for (let i = 0; i + step <= st.segs; i += step) {
      const cur = ok(i + step), w = Math.min(prev, cur); prev = cur;
      if (!w) continue;
      const a = P(i, IN), b = P(i + step, IN), c = P(i + step, w), d = P(i, w);
      const ya = e.hAt(a[0], a[1]) + UP, yb = e.hAt(b[0], b[1]) + UP, yc = e.hAt(c[0], c[1]) + UP, yd = e.hAt(d[0], d[1]) + UP;
      const g = e.sink(a[0], a[1]); g.light = 0;
      const j = st.ix(i), inw: [number, number, number] = [-st.fz[j] * sg, 0, st.fx[j] * sg];
      const k0 = P(i, IN + 0.3), k1 = P(i + step, IN + 0.3);
      const u0 = ((i * st.sp) / 3) % 200, u1 = u0 + (step * st.sp) / 3;
      g.set('kerb', [200, 198, 192], 3);
      g.quadTo([a[0], ya - 0.6, a[1]], [b[0], yb - 0.6, b[1]], [b[0], yb, b[1]], [a[0], ya, a[1]], inw, [u0, 0, u1, 0, u1, 0.2, u0, 0.2], [0.6, 0.6, 1, 1]);
      g.quadTo([a[0], ya, a[1]], [b[0], yb, b[1]], [k1[0], yb, k1[1]], [k0[0], ya, k0[1]], [0, 1, 0], [u0, 0, u1, 0, u1, 0.1, u0, 0.1]);
      g.set('paving', e.urban ? [215, 200, 188] : [225, 220, 210], 3);
      const v = (w - IN) / 3;
      g.quadTo([k0[0], ya, k0[1]], [k1[0], yb, k1[1]], [c[0], yc, c[1]], [d[0], yd, d[1]], [0, 1, 0], [u0, 0, u1, 0, u1, v, u0, v]);
      g.set('kerb', [170, 168, 160], 3);
      g.quadTo([d[0], yd - 0.6, d[1]], [c[0], yc - 0.6, c[1]], [c[0], yc, c[1]], [d[0], yd, d[1]], [-inw[0], 0, -inw[2]], undefined, [0.6, 0.6, 1, 1]);
      inc(e, 'pavement');
    }
  }
}

/** Kerbs along nearby streets. */
function kerbs(e: StreetEnv) {
  for (const r of e.roads) {
    if (!onGround(r) || rank(r.class) < 1) continue;
    const hw = roadWidth(r) / 2;
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i], b = r.points[i + 1];
      if (e.cor.far(a[0], a[1]) > 90) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 2) continue;
      const n = Math.ceil(L / 8), f = frame(a as Vec2, b as Vec2);
      for (let k = 0; k < n; k++) for (const sg of [1, -1]) {
        const s0 = (k / n) * L, s1 = ((k + 1) / n) * L;
        const p = at(f, s0, sg * hw), q = at(f, s1, sg * hw), o = at(f, (s0 + s1) / 2, sg * (hw + 1.5));
        const u = e.map.at(o[0], o[1]);
        if (u === USE.road || u === USE.track || u === USE.water || u === USE.built) continue;
        if (e.cor.dist(o[0], o[1], 8) < 6) continue;
        const g = e.sink(p[0], p[1]); g.light = 0;
        const y = e.hAt(p[0], p[1]);
        g.set('kerb', [196, 194, 188], 3);
        const kf = sg > 0 ? frame(q, p) : frame(p, q); // outward faces the road
        g.box(kf, 0, kf.len, y - 0.3, y + 0.28, -0.3, 0, 1 | 16, 0.7);
      }
    }
  }
}

const BEDS = ['tropic', 'bush', 'tropic2', 'bloom', 'bush', 'tropic', 'bloom', 'tropic2'];
const bedKind = (x: number, z: number) => BEDS[Math.floor(clamp01(vnoise(x / 16 + 7, z / 16)) * 7.99)];
const clamp01 = (v: number) => Math.max(0, Math.min(1, (v - 0.2) / 0.6));

/** Low clipped hedge in a stone kerb. */
function hedge(e: StreetEnv, x: number, z: number, nx: number, nz: number, len: number, h: number) {
  const g = e.sink(x, z), y = e.hAt(x, z), f = facing(x, z, nx, nz); g.light = 0;
  g.set('kerb', [185, 180, 170], 3); g.box(f, -len / 2, len / 2, y - 0.4, y + 0.35, -0.8, 0.8, 1 | 2 | 4 | 8 | 16, 0.7);
  g.set('hedge', [255, 255, 255], 2.5); g.box(f, -len / 2 + 0.15, len / 2 - 0.15, y + 0.35, y + 0.35 + h, -0.65, 0.65, 31, 0.7);
}

/** Layered planting: flower and shrub borders at the verge, palms and small trees behind, canopy beyond. */
function landscape(e: StreetEnv, r: Rng) {
  const garden = e.garden === 'garden';
  const soil = (u: number) => plantable(u) || u === USE.hard;
  const loose = (u: number) => soil(u) || u === USE.walk;
  for (const st of e.track.strips) for (const sg of [1, -1]) {
    const every = Math.max(1, Math.round(2.5 / st.sp));
    let sp = r.pick(['rain', 'angsana', 'palm', 'rain2', 'broad']);
    for (let i = 0, n = 0; i < st.segs; i += every, n++) {
      const k = st.kind[i], style = st.style[i];
      if (!st.solid[i] || (k !== 'road' && k !== 'deck') || bare(style)) continue;
      const sm = e.track.data.paths[st.index].samples[i], green = greenVerge(e.track.data.id, style);
      const nx = st.fz[i] * sg, nz = -st.fx[i] * sg, hw = st.hw[i] + (sg > 0 ? st.shL[i] + sm.runoffL : st.shR[i] + sm.runoffR);
      const P = (off: number, al = 0): Vec2 => [st.x[i] + nx * (hw + off) + st.fx[i] * al, st.z[i] + nz * (hw + off) + st.fz[i] * al];
      const p0 = P(3);
      if (Math.abs(st.y[i] - e.geo.heightAt(p0[0], p0[1])) > 4) continue;
      if (n % 40 === 0) sp = r.pick(['rain', 'angsana', 'palm', 'rain2', 'broad', 'palm']);
      const start = green ? 3.4 : 6.4;
      // borders rising away from the road
      const rows = garden ? 5 : 3;
      for (let row = 0; row < rows; row++) {
        const [x, z] = P(start + row * 2.4 + r.range(-0.4, 0.6), r.range(-1, 1));
        const u = e.map.at(x, z);
        if (!(soil(u) || (row === 0 && !green && u === USE.walk))) continue;
        if (vnoise(x / 30 + row, z / 30) < (garden ? 0.22 : 0.3) + row * 0.05 || !e.open(x, z, 0.8)) continue;
        const kind = row === 0 && garden && vnoise(x / 40, z / 40 + 9) > 0.45 ? 'bloom' : bedKind(x + row * 5, z);
        if (e.bush(x, z, r.range(1.0, 1.5) + row * 0.45, kind, r)) inc(e, 'beds');
      }
      if (!garden && !green && n % 6 === 2) {
        const [x, z] = P(6.2);
        if (loose(e.map.at(x, z)) && e.open(x, z, 1) && !e.cor.isReserved(x, z, 4) && e.cor.dist(x, z, 8) > 5.5 && r.chance(0.6)) hedge(e, x, z, -nx, -nz, 9, r.range(0.7, 1.2));
      }
      // small trees and palms in the middle layer
      if (n % (garden ? 2 : 3) === 1) {
        const palm = r.chance(garden ? 0.5 : 0.35), h = palm ? r.range(7, 12) : r.range(5, 7.5), w = palm ? h * 0.7 : h * 0.95;
        const [x, z] = P(Math.max(start + 3, w / 2 + 2.5) + r.range(0, 6), r.range(-2, 2));
        if (soil(e.map.at(x, z)) && e.open(x, z, 2) && !e.treeNear(x, z, garden ? 3.5 : 4.5)) if (e.tree(x, z, h, w, palm ? 'palm' : r.pick(['ficus', 'broad']), r)) inc(e, 'mid');
      }
      // canopy rows
      if (n % 4 === 0) for (let row = 0; row < 3; row++) {
        const kind = row === 0 ? sp : r.pick(['rain', 'rain2', 'angsana', 'broad', 'ficus', 'tall']);
        const h = kind === 'palm' ? r.range(10, 14) : r.range(11, 17) + row * 1.5, w = kind === 'palm' ? h * 0.7 : kind.startsWith('rain') ? h * 1.2 : kind === 'tall' ? h * 0.65 : h;
        const [x, z] = P(Math.max(start + 4, w / 2 + 2.5) + row * 13 + r.range(0, 5), r.range(-3, 3));
        if (!soil(e.map.at(x, z)) || (!garden && !e.map.free(x, z, 1.5, loose)) || !e.open(x, z, 3) || e.treeNear(x, z, garden ? 5.5 : 7)) continue;
        if (r.chance(garden ? 0.95 : 0.85) && e.tree(x, z, h, w, kind, r)) inc(e, 'rows');
      }
      if (garden && n % 10 === 5) {
        const [x, z] = P(start + 1);
        if (soil(e.map.at(x, z)) && e.open(x, z, 0.5) && e.cor.dist(x, z, 6) > 3) {
          // garden bollard lights
          const g = e.sink(x, z), y = e.hAt(x, z); g.light = 0;
          post(g, x, z, y - 0.3, y + 3.2, 0.08, [70, 72, 70]);
          g.set('glow', [255, 205, 140]); g.box(facing(x, z, 0.6, 0.8), -0.25, 0.25, y + 3.2, y + 3.7, -0.25, 0.25, 63);
          e.lamps.push([x, z]);
        }
      }
    }
  }
  // undergrowth and infill across the open ground
  const [x0, z0, sx, sz] = e.map.rect, S = garden ? 4.5 : 6;
  for (let x = x0; x < x0 + sx; x += S) for (let z = z0; z < z0 + sz; z += S) {
    const px = x + r.range(0, S), pz = z + r.range(0, S), d = e.cor.far(px, pz);
    if (d > 130 || !soil(e.map.at(px, pz))) continue;
    const n = vnoise(px / 35 + 3, pz / 35) * 0.65 + vnoise(px / 9, pz / 9) * 0.35;
    if (n < (garden ? 0.4 : 0.47) || !e.open(px, pz, 1)) continue;
    const kind = bedKind(px, pz), h = 1.1 + (n - 0.4) * 4 + r.range(0, 0.6);
    for (let q = 0; q < 2; q++) e.bush(px + r.range(-1.5, 1.5), pz + r.range(-1.5, 1.5), h, kind, r);
  }
  const T = 9;
  for (let x = x0; x < x0 + sx; x += T) for (let z = z0; z < z0 + sz; z += T) {
    const px = x + r.range(0, T), pz = z + r.range(0, T), d = e.cor.far(px, pz);
    if (d > 320 || d < 20) continue;
    const n = vnoise(px / 60 + 11, pz / 60) * 0.7 + vnoise(px / 20, pz / 20) * 0.3;
    if (r.next() > (n - (garden ? 0.3 : 0.36)) * 5) continue;
    if (!soil(e.map.at(px, pz)) || !e.map.free(px, pz, 1.5, loose) || e.treeNear(px, pz, 7) || !e.open(px, pz, 3)) continue;
    const grove = vnoise(px / 80 + 31, pz / 80);
    const kind = grove > 0.64 ? 'palm' : grove < 0.4 ? r.pick(['rain', 'rain2']) : r.pick(['broad', 'ficus', 'angsana', 'tall', 'rain2']);
    const h = kind === 'palm' ? r.range(8, 15) : r.range(10, 19), w = kind === 'palm' ? h * 0.7 : kind.startsWith('rain') ? h * 1.25 : kind === 'tall' ? h * 0.65 : h;
    if (e.tree(px, pz, h, w, kind, r)) inc(e, 'infill');
  }
}

export function dressStreet(e: StreetEnv) {
  pavements(e);
  kerbs(e);
  const r = new Rng(hashStr(e.track.data.id));
  const clearOf = (x: number, z: number, m: number) => { const y = e.hAt(x, z); return !e.cor.isReserved(x, z, 1) && !e.cor.near(x, z, m, y - 1, y + 10); };
  const ground = (x: number, z: number) => { const u = e.map.at(x, z); return u !== USE.water && u !== USE.built && u !== USE.road && u !== USE.track; };

  // surveyed furniture
  for (const t of e.tiles) {
    if (e.cor.far(t.bounds.minX + 128, t.bounds.minZ + 128) > 320) continue;
    for (const f of t.features<any>('furniture')) {
      if (f.form !== 'point' || (f.level ?? 0) !== 0 || e.cor.far(f.x, f.z) > 110) continue;
      const h = (f.heading as number) ?? 0, nx = -Math.sin(h), nz = -Math.cos(h);
      if (f.kind === 'bus_stop') { if (clearOf(f.x, f.z, 6) && e.open(f.x, f.z, 3) && e.map.at(f.x, f.z) !== USE.water) shelter(e, f.x, f.z, nx, nz); }
      else if (f.kind === 'lamp_post') { if (clearOf(f.x, f.z, 6) && e.open(f.x, f.z, 0.5) && e.map.at(f.x, f.z) !== USE.water && !e.lamps.some((l) => Math.hypot(l[0] - f.x, l[1] - f.z) < 14)) lamp(e, f.x, f.z, nx, nz, true); }
      else if (f.kind === 'bench' && clearOf(f.x, f.z, 5) && e.open(f.x, f.z, 1)) bench(e, f.x, f.z, nx, nz);
    }
  }

  // along the route
  const species = ['rain', 'rain2', 'angsana', 'broad', 'ficus', 'palm', 'rain'];
  for (const st of e.track.strips) for (const sg of [1, -1]) {
    let sp = r.pick(species), run = 0;
    const every = (m: number) => Math.max(1, Math.round(m / st.sp));
    for (let i = every(6); i < st.segs; i += every(5)) {
      const k = st.kind[i], style = st.style[i];
      if (!st.solid[i] || (k !== 'road' && k !== 'deck') || bare(style)) continue;
      const sm = e.track.data.paths[st.index].samples[i], green = greenVerge(e.track.data.id, style);
      const nx = st.fz[i] * sg, nz = -st.fx[i] * sg, hw = st.hw[i] + (sg > 0 ? st.shL[i] + sm.runoffL : st.shR[i] + sm.runoffR);
      const P = (off: number): Vec2 => [st.x[i] + nx * (hw + off), st.z[i] + nz * (hw + off)];
      const s = Math.round((i * st.sp) / 5);
      const p0 = P(2);
      if (Math.abs(st.y[i] - e.geo.heightAt(p0[0], p0[1])) > 2.5) continue;
      if (--run <= 0) { sp = r.pick(species); run = r.int(12, 30); }
      if (!green && s % 8 === (sg > 0 ? 0 : 4)) {
        const [x, z] = P(5.6);
        if (ground(x, z) && clearOf(x, z, 5) && e.open(x, z, 0.6) && !e.lamps.some((l) => Math.hypot(l[0] - x, l[1] - z) < 18)) lamp(e, x, z, -nx, -nz, !e.urban);
        continue;
      }
      if (!green && s % 11 === 5) {
        const [x, z] = P(4.4);
        if (ground(x, z) && clearOf(x, z, 4) && e.open(x, z, 1.5)) { if (r.chance(0.6)) { bench(e, x, z, -nx, -nz); bin(e, x + st.fx[i] * 1.8, z + st.fz[i] * 1.8); } else planter(e, x, z, -nx, -nz, 3.5, r); }
        continue;
      }
      // avenue of trees behind the pavement
      if (s % 2 === 0) {
        const palm = sp === 'palm', h = palm ? r.range(9, 13) : sp.startsWith('rain') ? r.range(11, 15) : r.range(9, 13);
        const w = palm ? h * 0.7 : sp.startsWith('rain') ? h * 1.2 : h * 0.9;
        const [x, z] = P(Math.max(7, w / 2 + 3) + r.range(0, 2) + (green ? 4 : 0));
        if (e.map.free(x, z, 1.5, (u) => plantable(u) || u === USE.hard) && e.open(x, z, 2.5) && !e.treeNear(x, z, 7) && r.chance(0.55 + e.lush * 0.45)) if (e.tree(x, z, h, w, sp, r)) inc(e, 'avenue');
      }
      // shrub beds in drifts
      for (let row = 0; row < (e.lush > 0.8 ? 3 : 1); row++) {
        const [bx, bz] = P(6.2 + row * 3.2 + r.range(0, 1));
        if (!(plantable(e.map.at(bx, bz)) || (green && e.map.at(bx, bz) === USE.hard)) || vnoise(bx / 25, bz / 25) < 0.55 - e.lush * 0.35 + row * 0.08 || !e.open(bx, bz, 1)) continue;
        const kind = ['tropic', 'bush', 'tropic2', 'bloom', 'bush'][Math.floor(vnoise(bx / 14 + 7, bz / 14) * 4.99)];
        for (let q = -1; q <= 1; q++) e.bush(bx + st.fx[i] * q * 1.7, bz + st.fz[i] * q * 1.7, r.range(1.0, 1.6) + row * 0.5, kind, r);
      }
    }
  }

  if (e.garden) { landscape(e, r); return; }
  // groves on open ground
  const [x0, z0, sx, sz] = e.map.rect, S = 11;
  for (let x = x0; x < x0 + sx; x += S) for (let z = z0; z < z0 + sz; z += S) {
    const px = x + r.range(0, S), pz = z + r.range(0, S), d = e.cor.far(px, pz);
    if (d > 360 || d < 14) continue;
    const n = vnoise(px / 70, pz / 70) * 0.7 + vnoise(px / 23, pz / 23) * 0.3;
    const want = (n - (0.62 - e.lush * 0.3)) * 4 * (d > 180 ? 0.6 : 1);
    if (r.next() > want) continue;
    if (!e.map.free(px, pz, 3, plantable) || e.treeNear(px, pz, 7) || !e.open(px, pz, 4)) continue;
    const grove = vnoise(px / 90 + 31, pz / 90);
    const kind = grove > 0.68 ? 'palm' : grove < 0.35 ? r.pick(['rain', 'rain2']) : r.pick(['broad', 'ficus', 'angsana', 'tall', 'rain2']);
    const h = kind === 'palm' ? r.range(8, 14) : r.range(9, 17), w = kind === 'palm' ? h * 0.7 : kind.startsWith('rain') ? h * 1.25 : kind === 'tall' ? h * 0.65 : h * 0.95;
    if (e.tree(px, pz, h, w, kind, r)) {
      inc(e, 'grove');
      if (d < 90 && r.chance(0.4 + e.lush * 0.5)) for (let q = 0; q < 2; q++) e.bush(px + r.range(-3, 3), pz + r.range(-3, 3), r.range(1.2, 2), r.pick(['tropic', 'tropic2', 'bush']), r);
    }
  }
}
