// Kerb inlet positions. Inlets open in the kerb face, so kerb paint runs past them unbroken.
import type { City } from '../kit/city';
import { alongFullerton, isFitted } from '../kit/fullerton';
import { stationOf, stretchSide } from '../kit/fullerton-sections';
import { Grid, hash, hashStr, inRect } from '../kit/geom';
import type { Rect, RoadEdge } from '../kit/types';
import { sampleRing } from './clip';
import { ROAD_BASE } from './corners';
import type { Model } from './layout';
import { humpsOn } from './humps';
import { SURVEY_ZIGZAG } from '../markings/survey-data';
import { newAt, rankOf, stripAt } from './net';
import { F_CORE, F_DRIVE, type Piece } from './pieces';
import { siteSide } from './sites';
import { hasOpenDrain } from './style';
import { WALK, sideAt } from './verge';

/** An inlet at the foot of a kerb. (ux, uz) runs along the kerb, (ox, oz) points out of the road. */
export interface Drain { edge: number; s: number; side: 1 | -1; x: number; y: number; z: number; ux: number; uz: number; ox: number; oz: number; /** rise per metre along u */ slope: number; seed: number; /** set once the kerb at this inlet is built */ painted?: boolean; /** the chamber lies in a run of covered drain */ inline?: boolean; /** placed from a photograph, in pale concrete */ fitted?: boolean }
/** Top of covered drain slabs above the bedding: just under the kerb top. */
export const COVER_TOP = 0.01;
/** Half length of the inlet opening and depth of the pit behind the kerb. */
export const INLET_HALF = 0.5, PIT_IN = 0.3, PIT_OUT = 0.82, PIT_HALF = 0.45;

const zigs = new WeakMap<City, Grid<number[]>>();
/** Kerbside zigzags leave no room for a gutter grate. */
export function zigNear(city: City, x: number, z: number) {
  let g = zigs.get(city);
  if (!g) {
    zigs.set(city, (g = new Grid<number[]>(32)));
    const add = (px: number, pz: number, r: number) => g!.insert({ minX: px - r, maxX: px + r, minZ: pz - r, maxZ: pz + r }, [px, pz, r]);
    for (const c of city.data.crossings) if (c.kind === 'zebra') { const f = city.at(c.at.edge, c.at.s); add(f.x, f.z, 24); }
    for (const f of city.featureKinds.get('laneMark') ?? []) {
      const p = f.pts;
      if (!p || !/^(O|P)$/.test(String(f.props?.code ?? ''))) continue;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / 5));
        for (let k = 0; k <= n; k++) add(p[i] + ((p[i + 2] - p[i]) * k) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n, 9);
      }
    }
    for (let i = 0; i < SURVEY_ZIGZAG.length; i += 3) add(SURVEY_ZIGZAG[i], SURVEY_ZIGZAG[i + 1], 12);
  }
  return g.cell(x, z).some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2]);
}
const cache = new WeakMap<Model, Map<number, Drain[]>>();
type Probe = (x: number, z: number, y: number) => Piece | null;

/** Whether an edge's kerbs are built from modelled stones. */
export const hasModelledKerbs = (e: RoadEdge) => isFitted(e) || ((e.grade === 'ground' || e.grade === 'ramp') && rankOf(e) >= 1 && e.kind !== 'motorway');

/** Modelled inlets along the kerbs of an edge. Outside the Fullerton stretch only those near `r` are resolved. */
export function drainsOn(mod: Model, id: number, r?: Rect, probe: Probe = (x, z, y) => mod.asphalt(x, z, y)): Drain[] {
  const e = mod.city.data.edges[id];
  if (!isFitted(e)) return street(mod, e, r, probe);
  let map = cache.get(mod);
  if (!map) cache.set(mod, (map = new Map()));
  let l = map.get(id);
  if (!l) map.set(id, (l = place(mod, id)));
  return l;
}

/** Inlets every 14-20 m along the footway kerbs of an ordinary street. */
function street(mod: Model, e: RoadEdge, r: Rect | undefined, probe: Probe): Drain[] {
  const out: Drain[] = [], id = e.id;
  if (e.grade !== 'ground' || e.length < 12 || !hasModelledKerbs(e) || hasOpenDrain(e) || mod.city.innerEdges.has(id)) return out;
  const v = mod.verges.get(id), st = v.st, L = st.s[st.n - 1], seed = hashStr(e.geo[0] ?? String(id));
  const a = newAt(), b = newAt();
  let humps: ReturnType<typeof humpsOn> | null = null;
  for (const sd of v.sides) {
    const sg = sd.sg, K = (q: number) => { stripAt(st, q, b); return [b.x + b.lx * b.h * sg, b.z + b.lz * b.h * sg]; };
    const site = siteSide(e, sg), first = site ? (site.main ? site.q.mainBed + 12 : site.q.inlet) : 4 + hash(seed, sg + 3) * 10;
    for (let i = 0, s = first; s < L - 3; i++, s += 14 + hash(seed + i, sg + 7) * 6) {
      stripAt(st, s, a);
      const x = a.x + a.lx * a.h * sg, z = a.z + a.lz * a.h * sg;
      if (r && !inRect(r, x, z)) continue;
      const c = sideAt(sd, s);
      if (c.kind !== WALK || c.o < 1.3 || mod.nearPad(id, s, sg)) continue;
      humps ??= humpsOn(mod.city, id);
      if (humps.some((h) => Math.abs(h.s - s) < h.len / 2 + 2)) continue;
      const [x0, z0] = K(s - 1.2), [x1, z1] = K(s + 1.2), len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 2) continue;
      const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
      // straight kerb only
      if (Math.abs((x - x0) * uz - (z - z0) * ux) > 0.03) continue;
      const ox = uz * sg, oz = -ux * sg;
      const Y = (q: number) => {
        const px = x + ux * q - ox * 0.2, pz = z + uz * q - oz * 0.2, p = probe(px, pz, a.y);
        return !p || p.edge !== id || p.f & (F_CORE | F_DRIVE) || p.prio < ROAD_BASE ? null : sampleRing(p.r, px, pz, 2);
      };
      const y = Y(0), ya = Y(-1), yb = Y(1);
      if (y === null || ya === null || yb === null) continue;
      let ok = true;
      for (const q of [-1.2, 0, 1.2]) for (const o of [0.1, 1.1]) {
        const px = x + ux * q + ox * o, pz = z + uz * q + oz * o;
        if (probe(px, pz, y) || mod.lift(px, pz, y) < 1) ok = false;
      }
      if (ok) out.push({ edge: id, s, side: sg, x, y, z, ux, uz, ox, oz, slope: (yb - ya) / 2, seed: hash(seed + i, sg + 11), fitted: !!site && !site.main && !i });
    }
  }
  return out;
}
function place(mod: Model, id: number): Drain[] {
  const out: Drain[] = [], e = mod.city.data.edges[id], side = stretchSide(e);
  if (side !== 'east' && side !== 'west') return out;
  const v = mod.verges.get(id), st = v.st, L = st.s[st.n - 1], sd = v.sides[0], a = newAt(), b = newAt();
  const K = (q: number) => { stripAt(st, q, b); return [b.x + b.lx * b.h, b.z + b.lz * b.h]; };
  // one rhythm along the whole corridor, closer together at the bus stop
  const us: number[] = [];
  for (let u = side === 'east' ? 30 : 82; u < 232; u += side === 'west' && u > 130 && u < 160 ? 8 : 16) us.push(u);
  for (const u of us) {
    const at = stationOf(e, u);
    if (at < 1.5 || at > L - 1.5) continue;
    const c = sideAt(sd, at);
    if (c.kind !== WALK || c.o < 1.2) continue;
    stripAt(st, at, a);
    const [x, z] = K(at), [x0, z0] = K(at - 1), [x1, z1] = K(at + 1), len = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len, ox = uz, oz = -ux;
    const P = (q: number, o: number) => [x + ux * q + ox * o, z + uz * q + oz * o];
    const Y = (q: number) => {
      const [px, pz] = P(q, -0.2), p = mod.asphalt(px, pz, a.y);
      return !p || p.edge !== id || p.f & (F_CORE | F_DRIVE) || p.prio < ROAD_BASE ? null : sampleRing(p.r, px, pz, 2);
    };
    const y = Y(0), ya = Y(-1), yb = Y(1);
    if (y === null || ya === null || yb === null) continue;
    let ok = true;
    for (const q of [-1.2, 0, 1.2]) for (const o of [0.1, 1.1]) {
      const [px, pz] = P(q, o);
      if (mod.asphalt(px, pz, y) || mod.lift(px, pz, y) < 1) ok = false;
    }
    if (ok) out.push({ edge: id, s: at, side: 1, x, y, z, ux, uz, ox, oz, slope: (yb - ya) / 2, seed: hash(Math.round(alongFullerton(x, z)), 11) });
  }
  return out;
}
