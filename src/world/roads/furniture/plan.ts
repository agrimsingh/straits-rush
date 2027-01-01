import type { City } from '../kit/city';
import { bbox, clamp, cumulative, frameAt, hash, hashStr, Grid, headingOf, inPoly } from '../kit/geom';
import { KERB_HEIGHT, type Feature, type Flat3, type RoadEdge } from '../kit/types';
import { placeDense } from './density';
import { dressDistricts } from './districts';
import { placeLines } from './lines';
import { placeSeenLamps } from './seen-lamps';
import { frame, inBay, insetAt, onBoardwalk, shoreGlow, onCircuit, isCore, isFast, proj, RANK, rectOf, Space, towardRoad, usable, Zones } from './space';
import { BAY, SHELTER_SETBACK, sizeOf, toWorld, type ItemKind, type LampKind, type LineKind, type ShelterStyle } from './specs';
import { placeSmall, placeTaxis } from './streetscape';

// Deterministic city-wide placement. Pure: shared by geometry and collision.

export interface Item {
  k: ItemKind;
  x: number; y: number; z: number;
  h: number;
  seed: number;
  /** stands on a deck or in a cutting: y is final */
  fixed?: boolean;
  geo?: string;
  /** index into RoadData.structures */
  st?: number;
  /** shelter only */
  len?: number; depth?: number; style?: ShelterStyle;
  /** lights the bayside waterfront */
  shore?: boolean;
  /** index into Plan.signs, or the variant of a taxi sign */
  sign?: number;
  /** added as district dressing: moves onto the generated paving when drawn */
  dressed?: boolean;
  /** a column read from photographs (seen-lamps.ts) */
  seen?: boolean;
}

/** A run of barrier at ground level. */
export interface Line { k: LineKind; pts: Flat3; seed: number; geo?: string; /** carries a raised planted bed behind it */ bed?: boolean }
export interface Sign { code: string; name: string; services: string[] }

export interface Plan {
  items: Item[];
  lines: Line[];
  signs: Sign[];
  index: Grid<Item>;
  lineIndex: Grid<Line>;
  /** kinds whose real coverage was dense enough to switch the rule fallbacks off */
  dense: Set<string>;
  space: Space;
}

/** Real features per kilometre of public road at which rule fallbacks for that kind stop. */
export const DENSE: Record<string, number> = {
  lamp: 8, busStop: 0.25, taxiStand: 0.2, guardRail: 1.5, cabinet: 1.5, bikeParking: 0.8,
  bollard: 6, bench: 1.5, bin: 2, hydrant: 3, postBox: 0.25,
};

const BAYSIDE = /^(Esplanade Drive|Fullerton Road|Connaught Drive|Raffles Avenue|Bayfront Avenue|Bayfront Link|Collyer Quay|Saint Andrew's Road|St Andrew's Road)$/;
const CURVED = /^(Esplanade Drive|Fullerton Road|Connaught Drive|Raffles Avenue|Collyer Quay)$/;
/** Named bridges whose lamps belong to the structures layer. */
export const lampsElsewhere = (c: City, e: RoadEdge) => /(Esplanade|Coleman|Elgin) Bridge/i.test(c.data.structures[e.structure]?.name ?? '');
const MODERN = /^(Marina Boulevard|Central Boulevard|Straits View|Straits Boulevard|Temasek Avenue|Temasek Boulevard|Raffles Boulevard|Sheares Avenue|Commerce Street|Park Street|Marina View|Bayfront Avenue)$/;
const HERITAGE = /^(Telok Ayer|Amoy|Club|Ann Siang|Boon Tat|Craig|Duxton Road|Keong Saik|Tanjong Pagar Road|Smith|Temple|Pagoda|Terengganu|Sago|Neil|Everton|Erskine|Mohamed Sultan|Haji|Arab|Kandahar|Baghdad|Bussorah|Muscat|Queen Street|Purvis|Armenian|Waterloo|Middle Road|Seah|Liang Seah|Tan Quee Lan|Boat Quay|Circular|Lorong Telok|China|Nankin|Tras|Cook|Teck Lim|Bukit Pasoh|Kreta Ayer|Upper Cross)/;

export const isHeritage = (e: RoadEdge) => RANK[e.kind] <= 3 && (HERITAGE.test(e.name ?? '') || (e.district === 'chinatown' && RANK[e.kind] <= 2));


export function denseKinds(c: City) {
  return c.memo('furniture.dense', () => {
    let km = 0;
    for (const e of c.data.edges) if (usable(c, e)) km += e.length / 1000;
    return new Set(Object.entries(DENSE).filter(([k, t]) => (c.featureKinds.get(k)?.length ?? 0) / Math.max(km, 1) >= t).map(([k]) => k));
  });
}

/** Working set while placing. */
export class Placer {
  readonly sp: Space;
  readonly items: Item[] = [];
  readonly lines: Line[] = [];
  readonly signs: Sign[];
  readonly dense: Set<string>;
  /** extent of real bollards, which the bake keeps only in part of the map */
  bollardBox: { minX: number; minZ: number; maxX: number; maxZ: number } | null = null;
  private districts: (x: number, z: number) => string;

  constructor(readonly c: City) {
    this.sp = new Space(c);
    this.dense = denseKinds(c);
    this.signs = signsOf(c);
    const grid = new Map<number, string>();
    for (const e of c.data.edges) {
      for (let i = 0; i < e.pts.length; i += 30) grid.set(Math.floor(e.pts[i] / 200) * 1000 + Math.floor(e.pts[i + 2] / 200), e.district);
      const n = e.pts.length - 3; grid.set(Math.floor(e.pts[n] / 200) * 1000 + Math.floor(e.pts[n + 2] / 200), e.district);
    }
    const memo = new Map<number, string>();
    this.districts = (x, z) => {
      const i = Math.floor(x / 200), j = Math.floor(z / 200), k = i * 1000 + j;
      let d = grid.get(k) ?? memo.get(k);
      if (d === undefined) {
        for (let r = 1; r <= 4 && d === undefined; r++) for (let a = -r; a <= r && d === undefined; a++) for (let b = -r; b <= r && d === undefined; b++) d = grid.get((i + a) * 1000 + j + b);
        memo.set(k, (d ??= ''));
      }
      return d;
    };
    const b = this.feats('bollard');
    if (b.length > 150) this.bollardBox = bbox(b.flatMap((f) => [f.x, f.z]));
  }
  feats(k: string): Feature[] { return this.c.featureKinds.get(k) ?? []; }
  rules(k: string) { return !this.dense.has(k); }
  district(x: number, z: number) { return this.districts(x, z); }

  /** End points of an item's footprint capsule. */
  axis(x: number, z: number, h: number, half: number): [number, number, number, number] {
    if (!half) return [x, z, x, z];
    return [...toWorld(x, z, h, -half, 0), ...toWorld(x, z, h, half, 0)];
  }
  fits(k: ItemKind, x: number, z: number, h: number, pad = 0.15, soft = true) {
    const [r, half] = sizeOf(k), sp = this.sp;
    if (sp.trees.hits(x, z, r + half + 0.4)) return false;
    if (!half) return sp.free(x, z, r + pad, soft);
    const [ax, az, bx, bz] = this.axis(x, z, h, half), y = this.c.ground(x, z);
    return sp.free(ax, az, r + pad, soft) && sp.free(bx, bz, r + pad, soft) && sp.free(x, z, r + pad, soft)
      && !sp.used.hits(ax, az, r + pad, y, bx, bz) && (!soft || !sp.keepOut.hits(ax, az, r, y, bx, bz));
  }
  add(k: ItemKind, x: number, z: number, h: number, extra: Partial<Item> = {}, pad = 0.1): Item {
    const [r, half] = sizeOf(k);
    const y = extra.y ?? this.sp.y(x, z);
    const it: Item = { k, x, y, z, h, seed: Math.floor(x * 7.3) * 31 + Math.floor(z * 5.1), ...extra };
    const [ax, az, bx, bz] = this.axis(x, z, h, half);
    this.sp.used.add(ax, az, r + pad, y, bx, bz);
    this.items.push(it);
    return it;
  }
  try(k: ItemKind, x: number, z: number, h: number, extra?: Partial<Item>, pad = 0.15) {
    return this.fits(k, x, z, h, pad) ? this.add(k, x, z, h, extra) : null;
  }
  /** Road-relative spot. */
  spot(e: RoadEdge, s: number, side: 1 | -1, out: number) {
    const p = this.sp.beside(e, s, side, out);
    return { x: p.x, z: p.z, h: towardRoad(p.f, side), f: p.f };
  }
  /** Place beside the road, sliding along it until a free slot is found. */
  along(k: ItemKind, e: RoadEdge, s: number, side: 1 | -1, out: number, tries = 4, turn = 0, extra?: Partial<Item>) {
    for (let i = 0; i < tries; i++) {
      const q = s + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2.2;
      if (q < e.trimA + 1 || q > e.length - e.trimB - 1) continue;
      const p = this.spot(e, q, side, out);
      const it = this.try(k, p.x, p.z, p.h + turn, extra);
      if (it) return it;
    }
    return null;
  }
  /** Place a surveyed point close to where it was recorded, nudged clear of roads and buildings. */
  surveyed(k: ItemKind, f: Feature, o: { min?: number; align?: boolean; turn?: number; soft?: boolean; reach?: number } = {}) {
    const sp = this.sp, [r] = sizeOf(k), extra = { geo: f.geo };
    let x = f.x, z = f.z, h = f.heading ?? hash(hashStr(f.geo)) * 6.28;
    let n = sp.near(x, z);
    if (n) {
      const side = n.lat >= 0 ? 1 : -1, min = (o.min ?? 0.6) + r;
      if (n.out < min) { const p = sp.beside(n.e, n.s, side, min); x = p.x; z = p.z; n = sp.near(x, z) ?? n; }
      if (o.align !== false) h = towardRoad(n, n.lat >= 0 ? 1 : -1);
    }
    h += o.turn ?? 0;
    const soft = o.soft ?? true, reach = o.reach ?? 3;
    if (this.fits(k, x, z, h, 0.05, soft)) return this.add(k, x, z, h, extra, 0.05);
    for (let d = 0.75; d <= reach; d += 0.75) for (let a = 0; a < 8; a++) {
      const px = x + Math.cos(a * 0.785 + h) * d, pz = z + Math.sin(a * 0.785 + h) * d;
      if (this.fits(k, px, pz, h, 0.05, soft)) return this.add(k, px, pz, h, extra, 0.05);
    }
    return null;
  }
}

// ---------------------------------------------------------------- bus stops

function shelterStyle(e: RoadEdge, code: string): ShelterStyle {
  const v = hash(hashStr(e.name ?? code), 4), n = e.name ?? '';
  if (e.district === 'gardens-by-the-bay') return 'timber';
  if (e.district === 'civic-district' || n === 'Esplanade Drive') return v < 0.8 ? 'timber' : 'modern';
  if (isCore(e.district) || e.district === 'orchard') return RANK[e.kind] >= 3 || v < 0.7 ? 'modern' : 'tshape';
  if (e.district === 'outram' || e.district === 'kallang' || e.district === 'bugis') return v < 0.4 ? 'pitched' : v < 0.75 ? 'tshape' : 'modern';
  return v < 0.2 ? 'pitched' : v < 0.6 ? 'tshape' : 'modern';
}

const stoppable = (c: City, e: RoadEdge) => e.kind !== 'motorway' && (e.grade === 'ground' || (e.grade === 'ramp' && Math.abs(e.pts[1] - c.ground(e.pts[0], e.pts[2])) < 2));

interface Stop { e: RoadEdge; s: number; side: 1 | -1; f: Feature | null; shelter: boolean; sign: Sign }

/** Candidate stops; cheap enough for the main thread, which needs their names. */
const stopsOf = (c: City) => c.memo('furniture.stops', (): Stop[] => {
  const seen = new Set<string>();
  const stops = (c.featureKinds.get('busStop') ?? []).slice().sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0) || (a.geo < b.geo ? -1 : 1));
  const list: Stop[] = [];
  for (const f of stops) {
    const code = String(f.props?.code ?? f.props?.ref ?? '');
    if (code && seen.has(code)) continue;
    if (f.geo.startsWith('n') && f.props === undefined && stops.some((q) => q !== f && q.geo.startsWith('bs') && Math.hypot(q.x - f.x, q.z - f.z) < 12)) continue;
    let e: RoadEdge, s: number, lat: number, dir: number;
    if (f.at) { e = c.edge(f.at.edge); ({ s, lat, dir } = f.at); }
    else { const h = c.nearEdges(f.x, f.z, 30, (q) => usable(c, q))[0]; if (!h) continue; e = h.edge; s = h.s; lat = h.lat; dir = 1; }
    if (!stoppable(c, e)) continue;
    if (code) seen.add(code);
    const services = Array.isArray(f.props?.services) ? f.props.services.map(String) : [];
    list.push({ e, s, side: e.oneway || dir > 0 ? 1 : dir < 0 ? -1 : lat >= 0 ? 1 : -1, f, shelter: f.props?.shelter !== false && f.props?.shelter !== 'no', sign: { code, name: f.name ?? e.name ?? 'Bus Stop', services } });
  }
  if (!denseKinds(c).has('busStop')) {
    const gap = new Zones();
    for (const q of list) { const fr = c.at(q.e.id, q.s); gap.add(fr.x, fr.z, 200); }
    for (const e of c.data.edges) {
      if (!usable(c, e) || RANK[e.kind] < 3 || isFast(e) || e.link || e.length < 140) continue;
      const s = e.length * 0.5, fr = frame(e, s);
      if (gap.hits(fr.x, fr.z, 150)) continue;
      gap.add(fr.x, fr.z, 200);
      list.push({ e, s, side: 1, f: null, shelter: true, sign: { code: '', name: e.name ?? 'Bus Stop', services: [] } });
    }
  }

  return list;
});
export const signsOf = (c: City) => c.memo('furniture.signs', () => stopsOf(c).map((q) => q.sign));

function placeStops(P: Placer) {
  const c = P.c, sp = P.sp;
  stopsOf(c).forEach((q, sign) => {
    let { e, side } = q;
    const busy = q.sign.services.length;
    let bays = busy >= 24 ? 7 : busy >= 14 ? 6 : busy >= 8 ? 5 : busy >= 4 ? 4 : busy ? 3 : RANK[e.kind] >= 4 ? 4 : 3;
    const style = shelterStyle(e, q.sign.code);
    let depth = style === 'modern' || style === 'tshape' ? 2.8 : style === 'timber' ? 3.0 : 2.4;
    if (style === 'pitched') bays = Math.min(bays, 5);
    const extra: Partial<Item> = q.f ? { geo: q.f.geo } : {};

    const lo = () => (e.trimA ? e.trimA : c.through(e, false) ? -6 : 0), hi = () => (e.trimB ? e.length - e.trimB : c.through(e, true) ? e.length + 6 : e.length);
    const fitsAt = (s: number, len: number, d: number, soft: boolean) => {
      if (s - len / 2 < lo() || s + len / 2 > hi()) return null;
      const p = P.spot(e, s, side, SHELTER_SETBACK + d / 2);
      // keep the straight roof parallel to the kerb
      for (const sg of [-1, 1]) {
        const ks = s - sg * side * (len / 2);
        if (ks < 0 || ks > e.length) continue;
        const [wx, wz] = toWorld(p.x, p.z, p.h, (sg * len) / 2, 0), k = P.spot(e, ks, side, SHELTER_SETBACK + d / 2);
        if (Math.hypot(wx - k.x, wz - k.z) > 0.7) return null;
      }
      if (!sp.dry(p.x, p.z)) return null;
      for (let u = -len / 2; u <= len / 2 + 0.01; u += 1.5) for (const v of [-d / 2, d / 2]) {
        const [wx, wz] = toWorld(p.x, p.z, p.h, u, v);
        if (sp.onRoad(wx, wz, v < 0 ? 0.6 : 0.5) || sp.inBuilding(wx, wz, 0.3)) return null;
      }
      const [ax, az, bx, bz] = P.axis(p.x, p.z, p.h, len / 2 - d / 2), y = p.f.y;
      if (sp.used.hits(ax, az, d / 2 + 0.3, y, bx, bz)) return null;
      if (soft && sp.keepOut.hits(ax, az, d / 2, y, bx, bz)) return null;
      return p;
    };

    const slide = [0, 3, -3, 6, -6, 9, -9, 12, -12, 16, -16, 20, -20, 25, -25, 30, -30, 36, -36];
    const hit: { p: ReturnType<typeof fitsAt> } = { p: null };
    let s = q.s, len = 0;
    if (q.shelter) {
      const sizes: [number, number][] = [[bays, depth], [Math.max(2, bays - 2), depth], [Math.max(2, Math.min(3, bays)), 2.0], [2, 1.8]];
      const search = (s0: number, from: number) => {
        for (let i = from; i < sizes.length; i++) {
          const L = sizes[i][0] * BAY, mid = clamp(s0, lo() + L / 2, Math.max(lo() + L / 2, hi() - L / 2));
          for (const o of i === 0 ? slide.slice(0, 9) : slide) {
            const t = fitsAt(mid + o, L, sizes[i][1], true);
            if (t) { hit.p = t; len = L; depth = sizes[i][1]; s = proj(e, t.x, t.z).s; return true; }
          }
        }
        return false;
      };
      // when the assigned kerb is blocked, try the next carriageway outward carrying the same direction
      if (!search(q.s, 0) && q.f) {
        const f0 = frame(e, q.s), fx = f0.dx * side, fz = f0.dz * side;
        let found = false;
        for (const alt of c.nearEdges(q.f.x, q.f.z, 24, (o) => o !== q.e && stoppable(c, o) && !o.link && (o.kind !== 'service' || /bus/i.test(o.name ?? ''))).slice(0, 3)) {
          const g = frame(alt.edge, alt.s), dot = g.dx * fx + g.dz * fz;
          if (Math.abs(dot) < 0.8 || (dot < 0 && alt.edge.oneway)) continue;
          e = alt.edge; side = dot > 0 ? 1 : -1;
          if ((found = search(alt.s, 2))) break;
        }
        if (!found) { e = q.e; side = q.side; }
      }
    }
    const spot = hit.p;
    if (spot) {
      const it = P.add('shelter', spot.x, spot.z, spot.h, { ...extra, len, depth, style: depth < 2.6 && style === 'tshape' ? 'modern' : style, sign });
      const [ax, az, bx, bz] = P.axis(it.x, it.z, it.h, len / 2 - depth / 2);
      sp.used.add(ax, az, depth / 2 + 0.3, it.y, bx, bz);
      // keep the boarding strip clear as well
      const [cx, cz, dx, dz] = P.axis(...toWorld(it.x, it.z, it.h, 0, -depth / 2), it.h, len / 2);
      sp.used.add(cx, cz, 0.8, it.y, dx, dz);
    }
    // bus pole upstream of the shelter, face square to oncoming traffic
    const lead = s - side * (len / 2 + (spot ? 0.9 : 0));
    for (const o of [0, -1, -2, 1 + len + (spot ? 1.8 : 0), -3.5, -5, 3]) {
      const ps = clamp(lead + side * o, 0.5, e.length - 0.5), p = P.spot(e, ps, side, 0.75);
      const h = p.h + Math.PI / 2;
      if (P.fits('busPole', p.x, p.z, h, 0.05, false)) { P.add('busPole', p.x, p.z, h, { ...extra, sign }); break; }
    }
  });
}

// ---------------------------------------------------------------- lamps

function lampFor(e: RoadEdge, twin: boolean, deck: boolean): LampKind {
  const n = e.name ?? '';
  if (isFast(e) || (e.grade === 'elevated' && RANK[e.kind] >= 5 && !e.walkL)) return twin ? 'mastTwin' : 'mast';
  if (CURVED.test(n) && e.kind !== 'service') return twin ? 'curvedTwin' : 'curved';
  if (BAYSIDE.test(n) && e.kind !== 'service') return twin ? 'crankTwin' : 'crank';
  if (deck) return twin ? 'ltaTwin' : 'ltaSingle';
  if (twin) return MODERN.test(n) || isCore(e.district) ? 'bayTwin' : 'ltaTwin';
  if (MODERN.test(n) || (e.district === 'marina-bay' && RANK[e.kind] >= 2)) return 'bayBraced';
  if (isHeritage(e)) return 'heritage';
  if (e.district === 'civic-district' && RANK[e.kind] >= 2) return 'civic';
  if (RANK[e.kind] <= 1 || (RANK[e.kind] === 2 && e.width < 8)) return 'ltaSmall';
  return RANK[e.kind] >= 3 && (e.district === 'orchard' || e.district === 'cbd' || hash(hashStr(n), 9) < 0.3) ? 'ltaCombo' : 'ltaSingle';
}
function footFor(P: Placer, x: number, z: number): LampKind {
  const d = P.district(x, z);
  if ((inBay(x, z) && P.c.shoreDist(x, z, 60) < 60) || P.c.shoreDist(x, z, 30) < 30 && (d === 'marina-bay' || d === 'civic-district' || d === 'cbd' || d === 'gardens-by-the-bay')) return 'promenade';
  if (inBay(x, z)) return 'foot';
  return d === 'civic-district' || d === 'chinatown' || d === 'singapore-river' ? 'lantern' : 'foot';
}

export const overhead = (sp: Space, x: number, z: number, y: number, h: number) =>
  sp.underDeck(x, z) && sp.c.nearEdges(x, z, 20, (e) => e.grade === 'elevated' || e.grade === 'ramp').some((q) => q.dist < q.edge.width / 2 + 2 && q.y > y + 2 && q.y < y + h + 2);

function placeLamps(P: Placer) {
  const c = P.c, sp = P.sp, tall = new Zones(), low = new Zones();
  const put = (k: LampKind, x: number, z: number, h: number, extra?: Partial<Item>) => {
    const it = P.add(k, x, z, h, extra, 0.3);
    (k === 'foot' || k === 'lantern' || k === 'promenade' ? low : tall).add(x, z, 0.1, it.y);
    return it;
  };
  /** Centre of the median between e and its twin at s, when it is a usable median. */
  const medianAt = (e: RoadEdge, s: number, max = 7) => {
    const t = c.data.edges[e.twin];
    if (!t || (t.grade !== e.grade && !(e.grade === 'ground' && t.grade === 'ramp'))) return null;
    const f = frame(e, s), q = proj(t, f.x, f.z);
    const gap = q.dist - e.width / 2 - t.width / 2;
    if (gap < 0.6 || gap > max || Math.abs(q.y - f.y) > 1) return null;
    return { gap, mid: gap / 2 };
  };
  /** Deck footway width, matching what the deck builder carries. */
  const deckWalk = (e: RoadEdge, side: 1 | -1) => {
    const st = c.data.structures[e.structure];
    if (e.grade === 'elevated' && (st?.kind !== 'bridge' || e.kind === 'motorway' || /Sheares|East Coast/.test((st.name ?? '') + (e.name ?? '')))) return 0;
    return side > 0 ? e.walkL : e.walkR;
  };
  const deckSpot = (e: RoadEdge, s: number, side: 1 | -1, out: number) => {
    const p = P.spot(e, s, side, out);
    const other = sp.near(p.x, p.z, p.f.y, (q) => q !== e && q.grade !== 'tunnel');
    if (other && other.out < 0.15) return null;
    return { ...p, y: p.f.y + (deckWalk(e, side) ? KERB_HEIGHT : 0) };
  };
  const roadside = (e: RoadEdge, s: number, side: 1 | -1, out: number, extra: Partial<Item>, sep: number) => {
    const fr = frame(e, s), g = c.ground(fr.x, fr.z);
    const raised = e.grade === 'elevated' || (e.grade === 'ramp' && Math.abs(fr.y - g) > 1);
    if (lampsElsewhere(c, e)) return null;
    const st = c.data.structures[e.structure];
    const bridge = !!st && st.kind === 'bridge' && st.edges.length > 0 && RANK[e.kind] < 6;
    const med = side < 0 && e.twin >= 0 ? medianAt(e, s) : null;
    const k = lampFor(e, !!med, bridge && raised);
    const o = med ? med.mid : raised ? (deckWalk(e, side) > 1.1 ? 0.6 : 0.3) : isFast(e) ? Math.max(out, 1.8) : out;
    if (st) extra = { ...extra, st: st.id };
    for (const d of [0, 2, -2, 4, -4, 6.5, -6.5]) {
      const q = s + d;
      if (q < e.trimA || q > e.length - e.trimB) continue;
      if (raised) {
        const p = deckSpot(e, q, side, o);
        if (!p) continue;
        if (tall.hits(p.x, p.z, sep, p.y)) return null;
        if (sp.used.hits(p.x, p.z, 0.4, p.y)) continue;
        return put(k, p.x, p.z, p.h, { ...extra, y: p.y, fixed: true });
      }
      const p = P.spot(e, q, side, o), y = p.f.y;
      if (tall.hits(p.x, p.z, sep, y)) return null;
      if (sp.trees.hits(p.x, p.z, 1.5)) continue;
      const ok = med && med.gap < 1.8
        ? !sp.used.hits(p.x, p.z, 0.3, y) && !sp.keepOut.hits(p.x, p.z, 0.3, y) && !sp.onRoad(p.x, p.z, 0.2)
        : sp.free(p.x, p.z, 0.35);
      if (!ok) continue;
      if (overhead(sp, p.x, p.z, y, 11)) return null;
      return put(k, p.x, p.z, p.h, extra);
    }
    return null;
  };

  const real = P.feats('lamp');
  // median lamps first so their partner on the twin carriageway is absorbed
  for (const pass of [0, 1]) for (const f of real) {
    if (f.props?.subtype === 'footpath' || Number(f.props?.level ?? 0) < 0) continue;
    const isMed = !!f.at && f.at.lat < 0 && c.edge(f.at.edge).twin >= 0;
    if ((pass === 0) !== isMed) continue;
    const extra = { geo: f.geo };
    let e: RoadEdge | null = null, s = 0, lat = 0;
    if (f.at) {
      e = c.edge(f.at.edge); s = f.at.s; lat = f.at.lat;
      if (!f.props?.level && e.grade === 'elevated') {
        const alt = c.nearEdges(f.x, f.z, 18, (q) => q.grade === 'ground' && q.kind !== 'service')[0];
        const b = c.data.structures[e.structure]?.kind === 'bridge';
        if (alt && !b) { e = alt.edge; s = alt.s; lat = alt.lat; } else if (!b) continue;
      }
      if (e.grade === 'tunnel' || e.grade === 'trench') continue;
    }
    if (!e || Math.abs(lat) - e.width / 2 > 14) {
      const n = sp.near(f.x, f.z);
      if (!n) { if (sp.free(f.x, f.z, 0.35) && !low.hits(f.x, f.z, 6)) put(footFor(P, f.x, f.z), f.x, f.z, f.heading ?? 0, extra); continue; }
      e = n.e; s = n.s; lat = n.lat;
    }
    const out = clamp(Math.abs(lat) - e.width / 2, 0.8, isFast(e) ? 3 : 1.6);
    roadside(e, s, lat >= 0 ? 1 : -1, out, extra, 9);
  }

  const fill = (e: RoadEdge, step: number) => {
    const s0 = e.trimA, L = e.length - e.trimA - e.trimB;
    const n = Math.max(L > 12 ? 1 : 0, Math.round(L / step));
    for (let i = 0; i < n; i++) {
      const s = s0 + ((i + 0.5) / n) * L, f = frame(e, s);
      const med = e.twin >= 0 ? medianAt(e, s) : null;
      if (med) {
        if (!tall.hits(f.x, f.z, step * 0.62, f.y)) roadside(e, s, -1, 1, {}, step * 0.6);
      } else if (!tall.hits(f.x, f.z, step * 0.62, f.y) || e.width > 12) {
        roadside(e, s, 1, 1.0, {}, step * 0.65);
        if (e.width > 11 && (e.walkR || !e.oneway)) roadside(e, Math.min(s + step * 0.4, e.length - e.trimB - 2), -1, 1.0, {}, step * 0.55);
      }
    }
  };

  if (P.rules('lamp')) {
    for (const e of c.data.edges) {
      if (e.kind === 'service' || e.inBuilding || e.grade === 'tunnel' || e.grade === 'trench' || c.innerEdges.has(e.id)) continue;
      const r = RANK[e.kind], step = isFast(e) ? 40 : r >= 3 ? 32 : 28;
      const s0 = e.trimA + 4, s1 = e.length - e.trimB - 4, n = Math.round((e.length - e.trimA - e.trimB) / step) || (e.length > step * 0.7 ? 1 : 0);
      const both = r >= 3 && !e.oneway && e.width > 9;
      for (let i = 0; i < n; i++) {
        const s = s0 + ((i + 0.5) / n) * Math.max(0, s1 - s0);
        if (e.oneway && e.twin >= 0 && medianAt(e, s)) { roadside(e, s, -1, 1, {}, 14); if (e.width < 11) continue; }
        const side = both || (!e.oneway && r <= 2 && i % 2) ? (i % 2 ? -1 : 1) : 1;
        roadside(e, s, side, 0.9, {}, 12);
        if (both) roadside(e, s + step / 2, side === 1 ? -1 : 1, 0.9, {}, 12);
      }
    }
  } else {
    // the survey has long gaps around the bay; close them
    for (const e of c.data.edges) {
      if (e.inBuilding || e.grade === 'tunnel' || e.grade === 'trench' || c.innerEdges.has(e.id) || e.link) continue;
      const f = frame(e, e.length / 2);
      if (!inBay(f.x, f.z) || (e.kind === 'service' && e.name !== 'Bayfront Link')) continue;
      if (RANK[e.kind] >= 2 || onCircuit(e)) fill(e, 30);
    }
  }

  for (const f of real) {
    if (f.props?.subtype !== 'footpath' || f.props?.level) continue;
    if (f.at && c.edge(f.at.edge).grade === 'elevated' && !sp.dry(f.x, f.z)) continue;
    let { x, z } = f;
    const n = sp.near(x, z);
    if (n && n.out < 0.9) ({ x, z } = sp.beside(n.e, n.s, n.lat >= 0 ? 1 : -1, 0.9));
    if (low.hits(x, z, 7) || tall.hits(x, z, 5, c.ground(x, z))) continue;
    if (inBay(x, z) && c.shoreDist(x, z, 6) < 6) continue;
    for (const [ox, oz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [2, 2], [-2, -2]]) {
      if (sp.free(x + ox, z + oz, 0.3)) { put(footFor(P, x, z), x + ox, z + oz, f.heading ?? 0, { geo: f.geo }); break; }
    }
  }

  // promenade lighting along the waterfront
  for (const sh of c.data.shores) {
    if (sh.kind !== 'promenade' && sh.kind !== 'quay') continue;
    const p3: number[] = [];
    for (let i = 0; i < sh.pts.length; i += 2) p3.push(sh.pts[i], 0, sh.pts[i + 1]);
    const cum = cumulative(p3), L = cum[cum.length - 1];
    for (let s = 10; s < L - 5; s += 20) {
      const f = frameAt(p3, cum, s), bay = inBay(f.x, f.z);
      let placed = false;
      // around the bay the columns stand at the inland edge of the walk
      const back = onBoardwalk(f.x, f.z) ? 11.5 : 7.5;
      if (bay && Math.round(s / 20) % 2 === 0 && shoreGlow(f.x, f.z) < 0.5) continue;
      for (let k = 0; k < (bay ? 6 : 1) && !placed; k++) {
        const o = insetAt(f.x, f.z) + (bay ? back + [0, 0, 3, 3, -2.5, -2.5][k] : 1.6), al = k % 2 ? 5 : 0;
        const x = f.x + f.dz * o + f.dx * al, z = f.z - f.dx * o + f.dz * al;
        if (low.hits(x, z, bay ? 8 : 11) || (!bay && tall.hits(x, z, 6, c.ground(x, z)))) break;
        if (bay && tall.hits(x, z, 5, c.ground(x, z))) continue;
        // At corners and on points another stretch of shore can be much nearer.
        if (bay && c.shoreDist(x, z, o) < o - 1.5) continue;
        if (!sp.free(x, z, 0.35) || c.roadAt(x, z, 4, undefined, (e) => e.grade !== 'tunnel' && e.grade !== 'trench')) continue;
        if (c.structuresIn(rectOf(x, z, 6)).some((q) => (q.deck ? (q.kind === 'footbridge' || q.kind === 'overhead') && inPoly(q.deck, x, z) : Math.hypot(q.x - x, q.z - z) < 10))) continue;
        put(sh.kind === 'quay' && !bay ? 'lantern' : 'promenade', x, z, headingOf(f.dx, f.dz) + Math.PI / 2, bay ? { shore: true } : undefined);
        placed = true;
      }
    }
  }

  for (const w of c.data.walks) {
    if (!P.rules('lamp') && !(w.kind === 'pedestrian' && inBay(w.pts[0], w.pts[2]))) continue;
    if (w.grade !== 'ground' || w.owner !== 'ground' || (w.kind !== 'pedestrian' && w.kind !== 'footway') || w.covered) continue;
    const cum = c.walkCum[w.id], L = cum[cum.length - 1];
    if (L < 40) continue;
    for (let s = 14; s < L - 6; s += 26) {
      const f = frameAt(w.pts, cum, s), o = w.width / 2 + 0.6, x = f.x + f.dz * o, z = f.z - f.dx * o;
      if (!(inBay(x, z) && c.shoreDist(x, z, 16) < 16) && !low.hits(x, z, 16) && !tall.hits(x, z, 14, f.y) && !sp.walkAt(x, z, 0.2) && sp.free(x, z, 0.35)) put(footFor(P, x, z), x, z, headingOf(-f.dz, f.dx));
    }
  }
}

// ----------------------------------------------------------------

export function buildPlan(c: City): Plan {
  const P = new Placer(c);
  placeStops(P);
  placeTaxis(P);
  placeLamps(P);
  placeLines(P);
  placeSmall(P);
  placeDense(P);
  dressDistricts(P);
  placeSeenLamps(P);
  const index = new Grid<Item>(128), lineIndex = new Grid<Line>(128);
  for (const it of P.items) index.insert(rectOf(it.x, it.z), it);
  for (const l of P.lines) lineIndex.insert(bbox(l.pts, 3), l);
  return { items: P.items, lines: P.lines, signs: P.signs, index, lineIndex, dense: P.dense, space: P.sp };
}

const built = new WeakSet<City>();
export const planOf = (c: City) => c.memo('furniture.plan', () => { const p = buildPlan(c); built.add(c); return p; });
/** True once this thread holds the plan. */
export const builtPlan = (c: City) => built.has(c);
