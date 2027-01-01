// Roadside cross-sections: grass verges, footways, medians and dividers beside each carriageway.
import { clamp, hash, hashStr, lerp } from '../kit/geom';
import type { SurfaceName } from '../kit/surfaces';
import type { RoadEdge } from '../kit/types';
import { Buckets } from './clip';
import { depthAt, sectionAt, stretchSide } from '../kit/fullerton-sections';
import { WALK_SITES } from './sites';
import { LEVEL, rankOf, newAt, stripAt, type Net, type Strip } from './net';

export const NONE = 0, WALK = 1, MEDIAN = 2, DIVIDER = 3, MARGIN = 4, DECKWALK = 5;
export type SideKind = typeof NONE | typeof WALK | typeof MEDIAN | typeof DIVIDER | typeof MARGIN | typeof DECKWALK;

/** Materials referenced by index inside layouts. */
export const MATS: SurfaceName[] = ['asphalt', 'asphaltWorn', 'concreteWeathered', 'pavers', 'cobble', 'paversRed', 'granite', 'graniteDark', 'concrete', 'grass', 'foliageSoil', 'soil', 'tactile', 'kerb', 'tile', 'cycleTrack', 'grassDry'];
export const M = Object.fromEntries(MATS.map((m, i) => [m, i])) as Record<string, number>;

const DENSE = new Set(['cbd', 'chinatown', 'tanjong-pagar', 'singapore-river', 'bugis', 'orchard']);
export const PRESTIGE = /^(Orchard Road|Raffles Place|Battery Road|Collyer Quay|Marina Boulevard|Central Boulevard|Bayfront Avenue|Fullerton Road|Fullerton Square|St Andrew's Road|Esplanade Drive|Straits View|Marina View)$/;
const HERITAGE = new Set(['chinatown', 'singapore-river']);

export function walkMat(e: RoadEdge): number {
  const name = e.name ?? '', h = hash(hashStr(name || 'x' + Math.round(e.pts[0] / 150) + ',' + Math.round(e.pts[2] / 150)), 7);
  if (PRESTIGE.test(name)) return M.granite;
  const r = rankOf(e);
  if (HERITAGE.has(e.district) || (e.district === 'tanjong-pagar' && r <= 3)) return h < 0.6 ? M.paversRed : M.pavers;
  if (r <= 1) return h < 0.65 ? M.concrete : M.pavers;
  if (e.district === 'civic-district') return h < 0.5 ? M.concrete : M.pavers;
  return h < 0.08 && e.district !== 'marina-bay' ? M.paversRed : h < 0.25 ? M.concrete : M.pavers;
}

export interface Side {
  sg: 1 | -1;
  n: number;
  s: Float64Array;
  kind: Uint8Array;
  /** width of the planted strip next to the kerb (for medians = o) */
  g: Float64Array;
  /** outer edge from the kerb; medians extend a little past the middle of the gap */
  o: Float64Array;
  /** full gap to the facing road, or 0 */
  gap: Float64Array;
  /** building front closes this sample */
  front: Uint8Array;
}

export interface Verge2 { st: Strip; sides: [Side, Side]; mat: number; bed: number; maxO: number }

interface Seg { ax: number; az: number; bx: number; bz: number; y: number; tag: number; w: number; seen?: number }

/** Obstacle segments around one strip. */
class Local {
  ix: Buckets<Seg>;
  constructor(size = 12) { this.ix = new Buckets(size); }
  add(ax: number, az: number, bx: number, bz: number, y = 0, tag = 0, w = 0) {
    this.ix.add({ minX: Math.min(ax, bx), minZ: Math.min(az, bz), maxX: Math.max(ax, bx), maxZ: Math.max(az, bz) }, { ax, az, bx, bz, y, tag, w }, w);
  }
}

export class Verges {
  readonly cache: (Verge2 | undefined)[] = [];
  private walkIx = new Buckets<number[]>(16);
  private shoreIx = new Buckets<number[]>(32);
  constructor(readonly net: Net) {
    const d = net.city.data;
    for (const w of d.walks) {
      if (w.grade !== 'ground') continue;
      if (w.owner === 'none' || w.kind === 'crossing') continue;
      const tag = w.owner === 'surface' || (w.owner === 'structures' && (w.kind === 'sidewalk' || w.kind === 'footway')) ? 1 : w.owner === 'ground' && (w.kind === 'footway' || w.kind === 'sidewalk' || w.kind === 'cycleway' || w.kind === 'pedestrian') ? 2 : 0;
      if (!tag) continue;
      for (let i = 0; i + 5 < w.pts.length; i += 3) {
        const ax = w.pts[i], az = w.pts[i + 2], bx = w.pts[i + 3], bz = w.pts[i + 5];
        this.walkIx.add({ minX: Math.min(ax, bx), minZ: Math.min(az, bz), maxX: Math.max(ax, bx), maxZ: Math.max(az, bz) }, [ax, az, bx, bz, w.width / 2, tag === 2 && w.kind === 'cycleway' ? 3 : tag, w.id]);
      }
    }
    for (const s of d.shores) for (let i = 0; i + 3 < s.pts.length; i += 2)
      this.shoreIx.add({ minX: Math.min(s.pts[i], s.pts[i + 2]), minZ: Math.min(s.pts[i + 1], s.pts[i + 3]), maxX: Math.max(s.pts[i], s.pts[i + 2]), maxZ: Math.max(s.pts[i + 1], s.pts[i + 3]) }, [s.pts[i], s.pts[i + 1], s.pts[i + 2], s.pts[i + 3]]);
  }

  get(id: number): Verge2 { return this.cache[id] ?? (this.cache[id] = this.make(this.net.strip(id))); }

  private gather(ix: Buckets<number[]>, b: { minX: number; minZ: number; maxX: number; maxZ: number }) {
    const out = new Set<number[]>(), s = ix.size;
    for (let i = Math.floor(b.minX / s); i <= Math.floor(b.maxX / s); i++)
      for (let j = Math.floor(b.minZ / s); j <= Math.floor(b.maxZ / s); j++) for (const v of ix.cells.get(ix.key(i, j)) ?? []) out.add(v);
    return [...out];
  }

  /** Walk width of the roadside continuing around the block at end `h` of an edge. */
  private neighbourWalk(h: number, sg: 1 | -1): number {
    const net = this.net, e = net.endEdge(h), o = net.out[h & 1 ? e.b : e.a], m = o.length;
    if (m < 2) return 0;
    const right = (h & 1 ? sg : -sg) === -1; // the roadside lies right of travel into the node
    let k = o.indexOf(h);
    for (let q = 1; q < m; q++) {
      k = (k + (right ? m - 1 : 1)) % m;
      const c = o[k], f = net.endEdge(c);
      if (rankOf(f) === 0) continue;
      return right !== ((c & 1) === 1) ? f.walkR : f.walkL;
    }
    return 0;
  }

  private make(st: Strip): Verge2 {
    const e = st.e, city = this.net.city, d = city.data, L = st.s[st.n - 1];
    const R = 16, box = { minX: st.box.minX - R, minZ: st.box.minZ - R, maxX: st.box.maxX + R, maxZ: st.box.maxZ + R };
    // Off the ground, collision walls and structures follow the given walk widths, so keep to them exactly.
    const inCore = e.grade === 'tunnel';
    const off = e.grade !== 'ground';
    let high = 0;
    if (e.grade === 'ramp') for (let i = 0; i < st.n; i++) high = Math.max(high, st.y[i] - city.ground(st.x[i], st.z[i]));
    const isDeck = e.grade === 'elevated' || e.grade === 'trench' || high > 1;
    /** low bridges and viaduct approaches keep the planting of the street they continue */
    let low = true; for (let i = 0; i < st.n; i += 4) if (st.y[i] - city.ground(st.x[i], st.z[i]) > 4.5) { low = false; break; }

    // other roads
    const roads = new Local();
    const others = new Set<number>();
    this.net.segsIn(box, (o) => { if (o.id !== e.id) others.add(o.id); });
    for (const id of others) {
      const o = this.net.strip(id);
      if (o.box.maxX < box.minX || o.box.minX > box.maxX || o.box.maxZ < box.minZ || o.box.minZ > box.maxZ) continue;
      for (let i = 0; i + 1 < o.n; i++) {
        for (const sg of [1, -1]) {
          const a = o.h[i] * sg, b = o.h[i + 1] * sg;
          const ax = o.x[i] + o.lx[i] * a, az = o.z[i] + o.lz[i] * a, bx = o.x[i + 1] + o.lx[i + 1] * b, bz = o.z[i + 1] + o.lz[i + 1] * b;
          if (Math.max(ax, bx) < box.minX || Math.min(ax, bx) > box.maxX || Math.max(az, bz) < box.minZ || Math.min(az, bz) > box.maxZ) continue;
          roads.add(ax, az, bx, bz, (o.y[i] + o.y[i + 1]) / 2, id, 0);
        }
      }
    }
    const walls = new Local(), walks = new Local();
    if (!isDeck && !inCore) {
      for (const b of city.buildingsIn(box)) {
        if (b.minHeight >= 4 || b.type === 'roof') continue;
        for (const r of [b.ring, ...b.holes]) for (let i = 0; i < r.length; i += 2) {
          const j = (i + 2) % r.length;
          if (Math.max(r[i], r[j]) < box.minX || Math.min(r[i], r[j]) > box.maxX || Math.max(r[i + 1], r[j + 1]) < box.minZ || Math.min(r[i + 1], r[j + 1]) > box.maxZ) continue;
          walls.add(r[i], r[i + 1], r[j], r[j + 1], 0, 1);
        }
      }
      for (const s of this.gather(this.shoreIx, box)) walls.add(s[0], s[1], s[2], s[3], 0, 2);
      for (const w of this.gather(this.walkIx, box)) walks.add(w[0], w[1], w[2], w[3], 0, w[5], w[4]);
    }

    const stretch = stretchSide(e);
    const k = Math.max(1, Math.ceil(L / (stretch ? 2 : 5))), n = k + 1;
    const dense = DENSE.has(e.district), rank = st.rank;
    const key = hash(hashStr(e.name ?? String(Math.round(e.pts[0] / 200))), 3);
    let maxO = 0;
    const sides = ([1, -1] as const).map((sg) => {
      const F = () => new Float64Array(n);
      const side: Side = { sg, n, s: F(), kind: new Uint8Array(n), g: F(), o: F(), gap: F(), front: new Uint8Array(n) };
      const nominal = sg === 1 ? e.walkL : e.walkR;
      const medianSide = e.oneway && sg === -1 && e.twin >= 0;
      const gap = F().fill(Infinity), gd = new Int32Array(n).fill(-1), rel = new Int8Array(n), wall = F().fill(Infinity), shore = F().fill(Infinity),
        wIn = F().fill(Infinity), wW = F(), wTag = new Uint8Array(n);
      const at = newAt();
      for (let i = 0; i < n; i++) {
        const s = (side.s[i] = (L * i) / k);
        stripAt(st, clamp(s, Math.min(0.3, L / 2), Math.max(L - 0.3, L / 2)), at);
        const ll = Math.hypot(at.lx, at.lz) || 1, nx = (at.lx / ll) * sg, nz = (at.lz / ll) * sg;
        const ox = at.x + at.lx * at.h * sg, oz = at.z + at.lz * at.h * sg;
        // start slightly inside so kerbs that touch or overlap are seen
        const back = Math.min(at.h, 3);
        cast(roads, ox - nx * back, oz - nz * back, nx, nz, R + back, (seg, t) => {
          if (Math.abs(seg.y - at.y) > LEVEL) return;
          const dist = t - back, ex = (seg.bx - seg.ax) * at.dx + (seg.bz - seg.az) * at.dz, dot = ex / (Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) || 1);
          const o = d.edges[seg.tag];
          if (rankOf(o) === 0 && st.rank > 0 && Math.abs(dot) < 0.85) return;
          if (Math.abs(dot) < 0.8) { return; }
          if (dist < gap[i]) { gap[i] = Math.max(0, dist); gd[i] = o.id; rel[i] = dot > 0 ? 1 : -1; }
        });
        if (isDeck || inCore) continue;
        cast(walls, ox, oz, nx, nz, 14, (seg, t) => {
          if (seg.tag === 1) wall[i] = Math.min(wall[i], t); else shore[i] = Math.min(shore[i], t);
        });
        if (!e.inBuilding && city.buildingAt(ox + nx * 0.3, oz + nz * 0.3)) wall[i] = 0;
        cast(walks, ox - nx, oz - nz, nx, nz, 11, (seg, t) => {
          const dot = Math.abs(((seg.bx - seg.ax) * at.dx + (seg.bz - seg.az) * at.dz) / (Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) || 1));
          if (dot < 0.8) return;
          const dist = Math.max(0, t - 1);
          if ((seg.tag === 1 || wTag[i] !== 1) && (dist < wIn[i] || (seg.tag === 1 && wTag[i] !== 1))) { wIn[i] = dist; wW[i] = seg.w * 2; wTag[i] = seg.tag; }
        });
      }

      // does this side carry a footway?
      let mapped = 0, facing = 0;
      for (let i = 0; i < n; i++) {
        if (wTag[i] === 1 && wIn[i] < 6 && wIn[i] < gap[i]) mapped++;
        if (gd[i] >= 0 && gap[i] < 9) facing++;
      }
      let walk = nominal;
      if (inCore) walk = 0;
      if (!walk && !off && !medianSide && e.kind !== 'motorway' && !e.inBuilding && facing < n * 0.6 && mapped >= Math.max(1, n * 0.5) && !(e.link && rank >= 5)) walk = rank >= 2 ? 2.2 : 1.8;
      // link short bypasses around a corner that joins two footways
      if (!walk && !off && !medianSide && rank > 0 && rank < 6 && e.speed < 80 && e.length < 70 && !e.inBuilding && (e.link || e.slip || !e.name) && facing < n * 0.6) {
        const a = this.neighbourWalk(e.id * 2, sg), b = this.neighbourWalk(e.id * 2 + 1, sg);
        if (a && b) walk = Math.min(a, b, 2.2);
      }
      if (WALK_SITES[e.geo[0]] === sg) walk = Math.max(walk, 3);
      const inner = city.innerEdges.has(e.id);
      // traffic keeps left, so the centre of a roundabout lies on the right
      if (inner || (e.roundabout && sg === -1)) walk = 0;
      const wantBed = rank >= 2 && (((!e.link || L > 90) && !e.slip) || WALK_SITES[e.geo[0]] === sg) && !isDeck && !inCore && walk > 0 && !(HERITAGE.has(e.district) && rank <= 3) && !(e.district === 'tanjong-pagar' && rank <= 2);
      const bedW = rank >= 5 ? 2.2 : rank >= 4 ? 2.0 : rank === 3 ? 1.8 : 1.5;
      const reach = (dense ? 7 : 4.5) + (rank >= 4 ? 1.5 : 0);
      // frontage counts only along a sustained run of façade
      let run = 0; for (let i = 0; i < n; i++) if (wall[i] < reach + 3) run++;
      const lined = dense || run * 5 > 30;
      const pathW = walk ? clamp(walk, 1.5, 4) : 0;

      // One cross-section per side keeps long stretches calm.
      const med = (v: number[]) => (v.length ? v.sort((p, q) => p - q)[v.length >> 1] : -1);
      const m1: number[] = [], m2: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!wTag[i] || wIn[i] >= gap[i] || wIn[i] > wall[i] + 0.5) continue;
        if (wTag[i] === 1 && wIn[i] < 8) m1.push(wIn[i]); else if (wTag[i] >= 2 && wIn[i] < 6) m2.push(wIn[i]);
      }
      const mapW = Math.max(0.9, Math.min(2.5, Math.max(0, ...Array.from(wW)) / 2));
      let G0 = wantBed ? bedW : 0, O0 = G0 + pathW;
      if (m1.length >= Math.max(1, n * 0.3)) {
        const c = med(m1), ein = c - mapW;
        if (wantBed) G0 = ein > 1 ? clamp(ein, 1.4, 3.2) : bedW; else G0 = ein > 2.2 ? Math.min(ein, 3.5) : 0;
        O0 = Math.max(c + mapW, G0 + Math.max(1.8, Math.min(pathW, 2.2)));
      } else if (m2.length >= Math.max(1, n * 0.4)) {
        // a path owned by the ground layer runs just beyond: meet its near edge
        const ein = med(m2) - mapW;
        O0 = clamp(ein + 0.1, 1.5, 7);
        G0 = wantBed && O0 >= 3.2 ? clamp(O0 - 1.8, 1.3, 3) : 0;
        // keep a planted strip against open land on arterials
        if (wantBed && !G0 && rank >= 3) { G0 = Math.min(bedW, 2); O0 = Math.max(O0, G0 + 1.8); }
      }
      const S1 = Float64Array.from(wall, (_, i) => med(Array.from(wall.slice(Math.max(0, i - 1), i + 2)).map((w) => Math.min(w, 99))));

      for (let i = 0; i < n; i++) {
        const G = gap[i], o = gd[i] >= 0 ? d.edges[gd[i]] : null;
        side.gap[i] = o ? G : 0;
        if (o) {
          const dividerPair = e.oneway && o.oneway && rel[i] < 0 && sg === -1;
          const twin = dividerPair && (o.id === e.twin || o.twin === e.id || (!!o.name && o.name === e.name));
          const lim = twin ? 12 : dividerPair ? 7 : rankOf(o) >= 2 && rank >= 2 ? 4.5 : 2.5;
          const walkBetween = wTag[i] > 0 && wIn[i] < G && !twin;
          if (G < lim && !walkBetween && ((e.grade === 'elevated') === (o.grade === 'elevated') || ((e.grade === 'ground' || o.grade === 'ground') && dividerPair))) {
            side.o[i] = G / 2 + 0.3;
            const lowDeck = isDeck && e.grade === 'elevated' && low && rank < 6 && rank >= 3 && twin;
            const bedded = !inCore && (!isDeck || e.grade === 'ramp' || lowDeck) && G >= 1.0 && !(rank === 0 && !walk);
            side.kind[i] = bedded ? MEDIAN : G < 4 || isDeck || inCore ? DIVIDER : NONE;
            // a slip leaving a dual carriageway leaves the median to its parent road
            if (!twin && e.slip && sg === -1 && o.twin >= 0) { side.kind[i] = NONE; side.o[i] = 0; side.g[i] = 0; continue; }
            if ((isDeck && G > 6 && !twin) || (inCore && G > 5) || (rank === 0 && rankOf(o) > 0 && G > 1.5)) side.kind[i] = NONE;
            if (side.kind[i] === NONE) side.o[i] = 0;
            if (side.kind[i] === MEDIAN) side.g[i] = side.o[i];
            continue;
          }
        }
        if (walk > 0) {
          if (isDeck) { side.kind[i] = DECKWALK; side.o[i] = walk; continue; }
          let g = G0, outer = O0;
          const W = S1[i];
          if (W < outer + 1.2 || (lined && W < reach)) {
            outer = Math.max(W, wall[i] < reach + 3 ? wall[i] : W, 0.8) + 0.5;
            side.front[i] = 1;
            if (W < g + 1.6) g = rank >= 3 && W >= 3.2 ? Math.min(g, W - 1.6) : 0;
          } else if (lined && W < 14 && rank <= 3 && !g) outer = Math.max(outer, 3);
          if (o && G < 2 * outer + 1) {
            outer = G / 2 + 0.3; side.front[i] = 0;
            if (G < 2 * (g + 1.5)) g = G > 5.4 && g ? 1.2 : 0;
          }
          if (shore[i] - 1.2 < outer) { outer = Math.max(0, shore[i] - 1.2); side.front[i] = 0; }
          if (g > outer - 1.2) g = outer >= 3 ? outer - 1.6 : 0;
          if (!g && !side.front[i] && wantBed && rank >= 3 && outer >= 3 && !(o && G < 6)) g = Math.min(1.4, outer - 1.6);
          side.kind[i] = outer > 0.4 ? WALK : NONE; side.g[i] = side.kind[i] ? g : 0; side.o[i] = side.kind[i] ? outer : 0;
          continue;
        }
        // bare kerb edging on public roads without a footway
        if (!isDeck && !inCore && rank >= 1 && rank < 6 && !inner && shore[i] > 1) { side.kind[i] = MARGIN; side.o[i] = 0.6; }
      }
      // where a side road joins, the footway carries on and is clipped by it
      let walksN = 0, medN = 0;
      const isW = (i: number) => side.kind[i] === WALK || side.kind[i] === DECKWALK;
      for (let i = 0; i < n; i++) { if (isW(i)) walksN++; else if (side.kind[i] === MEDIAN || (side.kind[i] === DIVIDER && side.gap[i] > 1)) medN++; }
      if (walk && !medianSide && walksN > medN) {
        const src = Int32Array.from(side.kind, (_, i) => (isW(i) ? i : -1));
        for (let i = 0; i < n; i++) {
          if (src[i] >= 0 || side.kind[i] === NONE) continue;
          let j = -1;
          for (let r = 1; r < (side.kind[i] === MEDIAN ? 4 : n) && j < 0; r++) j = Math.max(src[i - r] ?? -1, src[i + r] ?? -1);
          if (j >= 0) { side.kind[i] = side.kind[j]; side.g[i] = side.g[j]; side.o[i] = side.o[j]; side.front[i] = side.front[j]; }
        }
      } else if (walk && !walksN && !medN && !medianSide && !isDeck) {
        for (let i = 0; i < n; i++) if (side.kind[i] === DIVIDER) { side.kind[i] = WALK; side.g[i] = 0; side.o[i] = Math.min(O0, 3); }
      }
      tidy(side);
      if (stretch) for (let i = 0; i < n; i++) {
        stripAt(st, side.s[i], at);
        const q = sectionAt(stretch, at.x, at.z);
        if (sg === 1 && side.kind[i] !== MEDIAN) {
          // a footprint standing on the kerb itself is not built there
          const W = wall[i] < 1 ? Infinity : wall[i], D = depthAt(stretch, at.x, at.z), lim = Math.min(shore[i] - 1.2, gap[i] > 0.5 && gd[i] >= 0 && rankOf(d.edges[gd[i]]) > 0 ? gap[i] / 2 + 0.3 : Infinity);
          side.kind[i] = WALK;
          side.front[i] = W < D + 1 ? 1 : 0;
          side.o[i] = Math.max(1, Math.min(lim, side.front[i] ? W + 0.5 : D));
          side.g[i] = side.o[i] - q.bed >= 1.5 ? q.bed : 0;
        } else if (sg === -1 && stretch === 'slip' && side.kind[i] !== NONE && side.kind[i] !== MARGIN && side.gap[i] > 0 && side.gap[i] < 16) {
          // planted island between the fork and the main carriageway
          side.kind[i] = MEDIAN; side.o[i] = side.g[i] = side.gap[i] / 2 + 0.3; side.front[i] = 0;
        } else if (sg === -1 && stretch === 'slip' && side.kind[i] === WALK) side.g[i] = Math.min(side.g[i] || 1.5, Math.max(0, side.o[i] - 1.5));
      }
      if (stretch && sg === 1) {
        const o = Float64Array.from(side.o);
        for (let i = 0; i < n; i++) {
          if (side.front[i] || side.kind[i] !== WALK) continue;
          let m = o[i];
          for (let j = Math.max(0, i - 4); j <= Math.min(n - 1, i + 4); j++) if (side.kind[j] === WALK && !side.front[j]) m = Math.max(m, o[j] - Math.abs(side.s[j] - side.s[i]) * 0.4);
          side.o[i] = wall[i] < 1 ? m : Math.min(m, wall[i] + 0.5);
        }
      }
      for (let i = 0; i < n; i++) maxO = Math.max(maxO, side.o[i]);
      return side;
    }) as [Side, Side];
    // kerbside verges are turfed; only the planted beds of a few avenues show mulch
    const bed = e.name !== 'Fullerton Road' && e.district === 'marina-bay' && key < 0.4 ? M.foliageSoil : M.grass;
    return { st, sides, mat: isDeck ? M.concrete : WALK_SITES[e.geo[0]] ? M.granite : walkMat(e), bed, maxO };
  }
}

function cast(loc: Local, ox: number, oz: number, nx: number, nz: number, len: number, f: (s: Seg, t: number) => void) {
  const ix = loc.ix, size = ix.size;
  if (!ix.cells.size) return;
  const ex = ox + nx * len, ez = oz + nz * len;
  const tick = ++castTick;
  for (let i = Math.floor(Math.min(ox, ex) / size), i1 = Math.floor(Math.max(ox, ex) / size); i <= i1; i++)
    for (let j = Math.floor(Math.min(oz, ez) / size), j1 = Math.floor(Math.max(oz, ez) / size); j <= j1; j++) {
      const c = ix.cells.get(ix.key(i, j));
      if (!c) continue;
      for (const s of c) {
        if (s.seen === tick) continue;
        const bx = s.bx - s.ax, bz = s.bz - s.az, den = nx * bz - nz * bx;
        if (den < 1e-9 && den > -1e-9) continue;
        const qx = s.ax - ox, qz = s.az - oz, t = (qx * bz - qz * bx) / den;
        if (t < 0 || t > len) continue;
        const u = (qx * nz - qz * nx) / den;
        if (u >= -0.001 && u <= 1.001) { s.seen = tick; f(s, t); }
      }
    }
}
let castTick = 0;

/** Remove flicker between neighbouring samples. */
function tidy(sd: Side) {
  const n = sd.n;
  if (n < 3) return;
  const cp = (i: number, j: number) => { sd.kind[i] = sd.kind[j]; sd.g[i] = sd.g[j]; sd.o[i] = sd.o[j]; sd.gap[i] = sd.gap[j]; sd.front[i] = sd.front[j]; };
  for (let i = 1; i < n - 1; i++) if (sd.kind[i - 1] === sd.kind[i + 1] && sd.kind[i] !== sd.kind[i - 1]) cp(i, i - 1);
  for (let i = 1; i < n - 2; i++) if (sd.kind[i - 1] === sd.kind[i + 2] && sd.kind[i] !== sd.kind[i - 1] && sd.kind[i + 1] !== sd.kind[i - 1] && sd.kind[i] !== MEDIAN) { cp(i, i - 1); cp(i + 1, i - 1); }
  // end samples sit inside junctions
  if (sd.kind[0] !== sd.kind[1] && n > 3 && sd.kind[1] === sd.kind[2]) cp(0, 1);
  if (sd.kind[n - 1] !== sd.kind[n - 2] && n > 3 && sd.kind[n - 2] === sd.kind[n - 3]) cp(n - 1, n - 2);
  const mode = (get: (i: number) => number, set: (i: number, v: number) => void) => {
    const v = Array.from({ length: n }, (_, i) => get(i));
    for (let i = 0; i < n; i++) {
      let a = 0, c = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) if (sd.kind[j] === WALK) { c++; if (v[j] > 0) a++; }
      if (sd.kind[i] !== WALK || !c) continue;
      if (a * 2 > c && v[i] === 0) { for (const j of [i - 1, i + 1, i - 2, i + 2]) if (j >= 0 && j < n && v[j] > 0 && sd.kind[j] === WALK) { set(i, v[j]); break; } }
      else if (a * 2 < c && v[i] > 0) set(i, 0);
    }
  };
  mode((i) => sd.g[i], (i, v) => (sd.g[i] = v));
  mode((i) => sd.front[i], (i, v) => { sd.front[i] = v; if (v) for (const j of [i - 1, i + 1, i - 2, i + 2]) if (j >= 0 && j < n && sd.front[j] && sd.o[j] > sd.o[i] && sd.kind[j] === WALK) { sd.o[i] = sd.o[j]; break; } });
  const o = Float64Array.from(sd.o), g = Float64Array.from(sd.g);
  for (let i = 0; i < n; i++) {
    if (sd.kind[i] !== WALK) continue;
    let so = 0, sw = 0, sg = 0, gw = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      if (sd.kind[j] !== WALK) continue;
      const w = 3 - Math.abs(j - i);
      if (sd.front[j] === sd.front[i]) { so += o[j] * w; sw += w; }
      if (g[j] > 0) { sg += g[j] * w; gw += w; }
    }
    // fronts keep enough depth to reach the façade; clipping trims the excess
    sd.o[i] = sd.front[i] ? Math.max(o[i], so / sw) : so / sw;
    if (g[i] > 0) sd.g[i] = Math.min(sg / gw, sd.o[i] - 1.2);
    if (sd.g[i] < 0.8) sd.g[i] = 0;
  }
  // a bed shorter than 6 m reads as noise
  for (let i = 0; i < n; ) {
    if (!(sd.g[i] > 0 && sd.kind[i] === WALK)) { i++; continue; }
    let j = i; while (j + 1 < n && sd.g[j + 1] > 0 && sd.kind[j + 1] === WALK) j++;
    if (i > 0 && j < n - 1 && sd.s[j] - sd.s[i] < 6) for (let k = i; k <= j; k++) sd.g[k] = 0;
    i = j + 1;
  }
}

export interface SideAt { kind: number; g: number; o: number; gap: number; front: boolean }
export function sideAt(sd: Side, s: number, r: SideAt = { kind: 0, g: 0, o: 0, gap: 0, front: false }): SideAt {
  const L = sd.s[sd.n - 1] || 1, f = clamp((s / L) * (sd.n - 1), 0, sd.n - 1);
  const i = Math.min(sd.n - 2, Math.floor(f)), t = f - i, c = t < 0.5 ? i : i + 1;
  r.kind = sd.kind[c]; r.front = !!sd.front[c];
  if (sd.kind[i] === sd.kind[i + 1]) {
    r.o = lerp(sd.o[i], sd.o[i + 1], t); r.gap = lerp(sd.gap[i], sd.gap[i + 1], t);
    r.g = (sd.g[i] > 0) === (sd.g[i + 1] > 0) ? lerp(sd.g[i], sd.g[i + 1], t) : sd.g[c];
  } else { r.o = sd.o[c]; r.g = sd.g[c]; r.gap = sd.gap[c]; }
  return r;
}
