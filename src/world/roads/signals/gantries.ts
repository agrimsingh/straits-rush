// Overhead structures: directional, ERP, message and height-limit gantries.
import type { City } from '../kit/city';
import { clamp, frameAt, headingOf, inPoly, laneCenter, wrapAngle, type Frame } from '../kit/geom';
import type { Feature, RoadEdge } from '../kit/types';
import { CURATED, type Curated } from './curated';
import { abbreviate, lanePlate, overWidth, plain, type LaneSlot, type Leg, type Plate } from './legend';
import { lightGap, nearFurniture, nearShelter } from './obstacles';
import { branchesAhead, edgeRef, minorRoad, nextOf, straightAhead, tagged, toLeg, type Step } from './route';
import { headroom, isCovered, lanesOf, pierSite, RANK, spanSite, type Site } from './site';
import { inStretch } from './stretch';

export const MIN_CLEAR = 5.7;
export const DEFAULT_CLEAR = 6.2;
export const ERP_DEPTH = 3.9;

export interface Gantry {
  kind: 'dir' | 'erp' | 'vms' | 'height';
  geo: string;
  step: Step;
  /** frame in the direction of travel */
  f: Frame;
  /** heading the sign faces */
  face: number;
  /** posts on the driver's left and right; one is missing on cantilevers */
  left: Site | null;
  right: Site | null;
  /** half width of the lanes served */
  half: number;
  /** underside of the beam above f.y */
  clear: number;
  plate: Plate | null;
  /** offset of the plate centre to the driver's left */
  shift: number;
  /** ERP gantries seen from behind are drawn as an open truss */
  truss?: boolean;
  /** hand-fitted structure of the detailed stretch; in races `main` spans both carriageways and `twin` is dropped */
  fitted?: 'main' | 'twin';
  lanes: number;
  source: 'curated' | 'osm' | 'graph';
  real: boolean;
  /** placed over the race route for this session */
  race?: boolean;
}

/** Street lights closer than this burn a hot spot into the cladding. */
const LAMP_GAP = 9;

/** Metres from a gantry's beam to the nearest street light. */
function lampGap(city: City, g: Gantry): number {
  const { f } = g, end = (k: number) => ({ x: f.x + f.dz * g.half * k, z: f.z - f.dx * g.half * k }), A = g.left ?? end(1), B = g.right ?? end(-1);
  const y = f.y + g.clear;
  return lightGap(city, A.x, A.z, B.x, B.z, f.y, y, y + (g.kind === 'erp' ? ERP_DEPTH : (g.plate?.h ?? 1) + 0.4));
}

export function travelFrame(e: RoadEdge, s: number, dir: 1 | -1): Frame {
  const f = frameAt(e.pts, e.cum, s);
  return dir === 1 ? f : { ...f, dx: -f.dx, dz: -f.dz };
}

/** Bearing in compass degrees of travel. */
export const bearingOf = (f: Frame) => ((Math.atan2(f.dx, -f.dz) * 180) / Math.PI + 360) % 360;

export function matchCurated(x: number, z: number, bearing: number, overhead: boolean): Curated | null {
  for (const c of CURATED) {
    if (!!c.overhead !== overhead || Math.hypot(c.x - x, c.z - z) > (c.r ?? 45)) continue;
    if (Math.abs(((c.bearing - bearing + 540) % 360) - 180) < 50) return c;
  }
  return null;
}

function legsFor(city: City, st: Step, s: number, strict: boolean, ahead = 0): { legs: Leg[]; source: Gantry['source']; dist: number; at?: Step } | null {
  const f = travelFrame(st.e, s, st.dir), c = matchCurated(f.x, f.z, bearingOf(f), true);
  if (c) return { legs: c.legs, source: 'curated', dist: 100 };
  const b = branchesAhead(city, st, s, ahead || (st.e.kind === 'motorway' ? 900 : 450), 3, ahead ? 3 : 1);
  if (b) return { legs: b.legs.map((l) => toLeg(l, b.legs.length > 2 ? 1 : 2)), source: b.legs.some((l) => l.source === 'osm') ? 'osm' : 'graph', dist: b.dist, at: b.at };
  if (strict) return null;
  const one = straightAhead(city, st);
  return one ? { legs: [one], source: tagged(st.e) ? 'osm' : 'graph', dist: 100 } : null;
}

type MakeOpts = { geo?: string; clear?: number; legs?: Leg[]; source?: Gantry['source']; cantilever?: boolean; real?: boolean; at?: Step; truss?: boolean };

/** Build a gantry at s, or a few metres along the road when a street lamp hangs against it. */
function make(city: City, kind: Gantry['kind'], st: Step, s: number, o: MakeOpts = {}): Gantry | null {
  let best = build(city, kind, st, s, o);
  if (!best || kind === 'height') return best;
  let gap = lampGap(city, best);
  if (gap >= LAMP_GAP) return best;
  const first = best, [a, b] = city.strip(st.e);
  for (const d of [2, -2, 4, -4, 6, -6, 8, -8, 10, -10]) {
    if (s + d < a + 2 || s + d > b - 2) continue;
    const g = build(city, kind, st, s + d, o);
    if (!g || !g.left !== !first.left || !g.right !== !first.right) continue;
    const room = lampGap(city, g);
    if (room > gap + 0.5) { best = g; gap = room; }
    if (gap >= LAMP_GAP) break;
  }
  return best;
}

function build(city: City, kind: Gantry['kind'], st: Step, s: number, o: MakeOpts): Gantry | null {
  const e = st.e;
  if (isCovered(e) || city.innerEdges.has(e.id)) return null;
  const [a, b] = city.strip(e);
  if (b - a < 4) return null;
  s = clamp(s, a + 2, b - 2);
  // slide away from crossings
  for (const c of city.crossingsByEdge.get(e.id) ?? []) if (Math.abs(c.at.s - s) < 6) s = clamp(c.at.s + (s > c.at.s ? 7 : -7), a + 2, b - 2);
  const f = travelFrame(e, s, st.dir);
  let clear = clamp(Math.max(o.clear ?? DEFAULT_CLEAR, MIN_CLEAR + 0.3), MIN_CLEAR, 8);

  let plate: Plate | null = null, shift = 0;
  const fixed = kind === 'dir' && o.source === 'curated' ? matchCurated(f.x, f.z, bearingOf(f), true)?.lanes : undefined;
  const lanes = lanesOf(e, st.dir).length, half = e.width / 2;
  if (kind === 'dir') {
    let keep = o.legs ?? [];
    if (!keep.length) return null;
    const specs = lanesOf(e, st.dir);
    if (!specs.length) return null;
    // Lane turns at the decision point describe the split better than those under the gantry.
    const ahead = o.at && lanesOf(o.at.e, o.at.dir).length >= specs.length ? lanesOf(o.at.e, o.at.dir) : specs;
    const slots: LaneSlot[] = specs.map((l, i) => ({ x: -st.dir * laneCenter(e, st.dir, i), w: e.laneWidth, bus: l.bus !== 'none', turns: (i === 0 || ahead === specs ? ahead[i] : ahead[Math.round((i * (ahead.length - 1)) / Math.max(1, specs.length - 1))]).turns }));
    const maxW = o.cantilever ? Math.min(11, e.width + 1) : e.width + 1;
    const big = 0.95;
    const free = slots.filter((l) => !l.bus).length || slots.length;
    if (!fixed && keep.length > 2 && (free < 4 || keep.reduce((t, l) => t + overWidth(l), 0) * 0.6 > Math.min(maxW, free * e.laneWidth))) {
      const side = keep.filter((l) => l.arrow !== 'U'); keep = keep.filter((l) => l.arrow === 'U' || l === side[0]);
    }
    if (!fixed && keep.reduce((t, l) => t + overWidth(l), 0) * 0.5 > Math.min(maxW, free * e.laneWidth) && keep.length > 1) keep = [keep.find((l) => l.arrow !== 'U') ?? keep[0]];
    const fit = lanePlate(keep, slots, big, fixed ? 14 : maxW, 3.6, fixed);
    plate = fit.plate; shift = -fit.off;
  } else if (kind === 'vms') {
    const rows = messageRows(o.legs ?? []);
    if (!rows.length) return null;
    plate = { face: { k: 'vms', rows }, w: 7, h: 0.65 * rows.length + 0.4, shape: 'rect' };
  } else if (kind === 'erp') plate = { face: { k: 'erp' }, w: 4.2, h: 1.5, shape: 'rect' };

  const top = (kind === 'erp' ? ERP_DEPTH : (plate?.h ?? 1) + 0.4);
  for (const l of [-half, 0, half]) {
    const room = headroom(city, f.x + f.dz * l, f.z - f.dx * l, f.y, o.real ? 1 : 8);
    if (room >= clear + top + 0.2 && (o.real || room === Infinity)) continue;
    if (o.real && clear > MIN_CLEAR && room >= MIN_CLEAR + top) { clear = MIN_CLEAR; continue; }
    return null;
  }

  if (!o.real && overheadBuilding(city, f, half)) return null;
  const leg = o.real && (kind === 'erp' || kind === 'height' || fixed) ? spanSite : pierSite;
  const L = leg(city, e, s, st.dir), R = leg(city, e, s, (-st.dir) as 1 | -1);
  let left = L, right = R;
  if (o.cantilever) {
    const a0 = o.legs?.length === 1 ? o.legs[0].arrow : '';
    if (L && !(R && (a0 === 'UR' || a0 === 'R'))) right = null; else left = null;
  } else if ((!L || !R) && (kind === 'erp' || kind === 'height' || !o.real)) return null;
  // keep generated structures off bus shelters and lamp columns
  if (!o.real && [left, right].some((p) => p && (nearShelter(city, p.x, p.z, p.y, 8, 4) || nearFurniture(city, p.x, p.z, p.y, 1.2, true)))) return null;
  if (!left && !right) return null;
  return { kind, geo: o.geo ?? '', step: st, f, face: headingOf(-f.dx, -f.dz), left, right, half, clear, plate, shift, truss: o.truss, lanes: Math.max(1, lanes), source: o.source ?? 'graph', real: !!o.real };
}

function snap(city: City, ft: Feature): { st: Step; s: number } | null {
  const fits = (e: RoadEdge, s: number): (1 | -1) | 0 => {
    if (ft.heading === undefined) return 1;
    const f = frameAt(e.pts, e.cum, s), c = Math.cos(ft.heading - headingOf(-f.dx, -f.dz));
    if (c > 0.5 && e.fwd.length) return 1;
    if (c < -0.5 && e.bwd.length) return -1;
    return 0;
  };
  if (ft.at) {
    const e = city.edge(ft.at.edge), dir = fits(e, ft.at.s);
    if (dir && Math.abs(ft.at.lat) < e.width / 2 + 6) return { st: { e, dir }, s: ft.at.s };
  }
  const lvl = Number(ft.props?.level ?? 0);
  for (const h of city.nearEdges(ft.x, ft.z, 20, (e) => e.kind !== 'service' && !city.innerEdges.has(e.id) && (lvl > 0 ? e.grade !== 'ground' : e.grade !== 'tunnel'))) {
    const dir = fits(h.edge, h.s);
    if (dir && h.dist < h.edge.width / 2 + 5) return { st: { e: h.edge, dir }, s: h.s };
  }
  return null;
}

const len = (ft: Feature) => (ft.pts && ft.pts.length >= 4 ? Math.hypot(ft.pts[0] - ft.pts[ft.pts.length - 2], ft.pts[1] - ft.pts[ft.pts.length - 1]) : 0);

/** Roadside message boards are recorded as short gantries; the sign planner draws those. */
export const isRoadsideBoard = (ft: Feature) => ft.kind === 'gantry' && ft.props?.subtype === 'emas' && len(ft) < 5;

export function messageRows(legs: Leg[]): string[] {
  return [...new Set(legs.map((l) => plain(l.names.find((n) => n.startsWith('[')) ?? l.names[0] ?? '')))].filter(Boolean).slice(0, 3);
}

export function messageLegs(city: City, st: Step, s: number): Leg[] {
  const b = branchesAhead(city, st, s, 1200, 3);
  const legs = b ? b.legs.map((l) => toLeg(l, 1)) : [];
  if (!legs.length) { const one = straightAhead(city, st); if (one) legs.push(one); }
  return legs;
}

export function gantries(city: City): Gantry[] {
  return city.memo('signals:gantries', () => {
    const out: Gantry[] = [];
    const near = (x: number, z: number, face: number, r: number) => out.some((g) => Math.hypot(g.f.x - x, g.f.z - z) < r && (Math.abs(wrapAngle(g.face - face)) < 1 || Math.hypot(g.f.x - x, g.f.z - z) < 8));
    const add = (g: Gantry | null, r = 25) => { if (g && !near(g.f.x, g.f.z, g.face, r)) { out.push(g); return true; } return false; };

    for (const ft of [...(city.featureKinds.get('erp') ?? []), ...(city.featureKinds.get('gantry') ?? [])]) {
      if (isRoadsideBoard(ft)) continue;
      const q = snap(city, ft);
      if (!q) continue;
      const sub = String(ft.props?.subtype ?? 'directional'), cl = Number(ft.props?.clearance) || undefined;
      const base = { geo: ft.geo, clear: cl && cl >= 5.7 ? cl + 0.3 : undefined, real: true };
      if (ft.kind === 'erp') add(make(city, 'erp', q.st, q.s, { ...base, truss: openTruss(travelFrame(q.st.e, q.s, q.st.dir)) }));
      else if (sub === 'height_limit') add(make(city, 'height', q.st, q.s, { ...base, clear: MIN_CLEAR }));
      else if (sub === 'emas') add(make(city, 'vms', q.st, q.s, { ...base, legs: messageLegs(city, q.st, q.s), cantilever: len(ft) < q.st.e.width * 0.8 }));
      else {
        const L = legsFor(city, q.st, q.s, false);
        if (L) add(make(city, 'dir', q.st, q.s, { ...base, legs: L.legs, source: L.source, at: L.at, cantilever: L.source !== 'curated' && ((len(ft) > 0 && len(ft) < q.st.e.width * 0.75) || q.st.e.width < 8) }));
      }
    }

    const place = (st: Step, back: number, strict: boolean, r: number, o: { cantilever?: boolean; legs?: Leg[]; source?: Gantry['source']; ahead?: number } = {}, at?: number) => {
      const [a, b] = city.strip(st.e);
      for (const k of [0, 8, -8, 16, -16, 24, -24, 32, 40]) {
        const s = at !== undefined ? at + k * st.dir : st.dir === 1 ? b - back - k : a + back + k;
        if (s < a + 10 || s > b - 10) continue;
        const f = travelFrame(st.e, s, st.dir);
        if (near(f.x, f.z, headingOf(-f.dx, -f.dz), r)) return;
        const L: { legs: Leg[]; source: Gantry['source']; at?: Step } | null = o.legs ? { legs: o.legs, source: 'curated' as const } : legsFor(city, st, s, strict, o.ahead);
        if (!L) return;
        if (add(make(city, 'dir', st, s, { legs: L.legs, source: L.source, at: L.at, cantilever: o.cantilever }), r)) return;
      }
    };

    for (const c of CURATED) {
      if (!c.overhead || out.some((g) => g.source === 'curated' && g.plate?.face.k === 'dir' && g.plate.face.legs === c.legs)) continue;
      const q = locateCurated(city, c);
      if (q) place(q.st, 0, false, 30, { legs: c.legs, cantilever: q.st.e.width < 12 }, q.s);
    }

    // Rule-based signs ahead of major forks and junctions.
    const cands = city.data.edges.filter((e) => !e.link && !minorRoad(e) && !isCovered(e) && !city.innerEdges.has(e.id) && e.grade !== 'elevated' &&
      (RANK[e.kind] >= 4 || (RANK[e.kind] >= 3 && inPriority(e))) && e.length - e.trimA - e.trimB > 60);
    cands.sort((p, q) => +onLoop(q) - +onLoop(p) || +inPriority(q) - +inPriority(p) || RANK[q.kind] - RANK[p.kind] || (q.flow ?? 0) - (p.flow ?? 0) || p.id - q.id);
    const realCount = out.filter((g) => g.kind === 'dir').length;
    let outside = 0;
    for (const e of cands) {
      if (e.kind === 'motorway' && realCount > 8 && edgeRef(e) !== 'MCE') continue;
      const pri = inPriority(e);
      if (!pri && (outside >= 14 || (RANK[e.kind] < 5 && (e.flow ?? 0) < 1500))) continue;
      for (const dir of [1, -1] as const) {
        const n = lanesOf(e, dir).length;
        if (n < 3) continue;
        const st = { e, dir }, nx = nextOf(city, st);
        // either this edge ends at the decision or the decision is a little beyond
        if (!nx.to.length) continue;
        const back = Math.min(e.kind === 'motorway' ? 120 : 45, (e.length - e.trimA - e.trimB) * 0.6);
        const s = dir === 1 ? e.length - e.trimB - back : e.trimA + back;
        const f = travelFrame(e, clamp(s, 0, e.length), dir);
        const gap = onLoop(e) ? 180 : pri ? 260 : 600;
        const face = headingOf(-f.dx, -f.dz);
        if (out.some((g) => {
          const d = Math.hypot(g.f.x - f.x, g.f.z - f.z);
          return d < 25 || (d < (pri && g.kind !== 'dir' ? 70 : gap) && Math.abs(wrapAngle(g.face - face)) < 1);
        })) continue;
        const ahead = e.kind === 'motorway' ? 500 : pri ? 350 : 140;
        const b = branchesAhead(city, st, clamp(s, 0, e.length), ahead, 3, 3);
        if (!b || b.dist < (pri ? 30 : 45) || b.legs.some((l) => l.arrow !== 'U' && l.source === 'graph' && e.name && l.names[0] === abbreviate(e.name)) || Math.max(...b.legs.filter((l) => l.arrow !== 'U').map((l) => l.rank), 0) < (inPriority(e) ? 3 : 4)) continue;
        const before = out.length;
        place(st, back, true, onLoop(e) ? 50 : pri ? 70 : gap, { cantilever: n <= 3 || !e.oneway, ahead });
        if (!pri) outside += out.length - before;
      }
    }
    // City streets carry their directions on roadside boards. Only surveyed or photographed gantries
    // stand over them; generated ones are kept for expressways.
    const kept = out.filter((g) => g.real || g.source === 'curated' || (g.step.e.kind === 'motorway' && !inStretch(city, g.f.x, g.f.z)));
    for (const g of kept) if (g.kind === 'erp' && inStretch(city, g.f.x, g.f.z)) {
      // Fullerton Road: clad housing over the northbound lanes, open truss over the southbound ones.
      g.truss = g.f.dz > 0; g.fitted = g.truss ? 'twin' : 'main';
    }
    return kept;
  });
}

/** Towers and link bridges built over a road leave no room for generated gantries. */
function overheadBuilding(city: City, f: Frame, half: number) {
  // link bridges cross Bayfront Avenue in front of the resort towers
  if (f.x > 760 && f.x < 900 && f.z > -200 && f.z < 20) return true;
  const pts = [-half, 0, half].flatMap((l) => [-30, -12, 0, 6].map((k) => [f.x + f.dz * l + f.dx * k, f.z - f.dx * l + f.dz * k]));
  return city.buildingsIn({ minX: f.x, maxX: f.x, minZ: f.z, maxZ: f.z }, 40).some((b) => b.height > 6 && b.minHeight < 14 && pts.some(([x, z]) => inPoly(b, x, z)));
}

const LOOP = /^(Raffles Avenue|Esplanade Drive|Fullerton Road|Bayfront Avenue|Bayfront Link|Nicoll Highway)$/;
/** Streets around the bay get first claim on generated gantries. */
const onLoop = (e: RoadEdge) => inPriority(e) && LOOP.test(e.name ?? '');

export function inPriority(e: RoadEdge) { const x = e.pts[0], z = e.pts[2]; return x > -150 && x < 1300 && z > -1150 && z < 700; }

export function locateCurated(city: City, c: Curated): { st: Step; s: number } | null {
  let best: { st: Step; s: number } | null = null, bd = Infinity;
  for (const h of city.nearEdges(c.x, c.z, 35, (e) => !minorRoad(e) && !city.innerEdges.has(e.id) && e.grade !== 'tunnel' && (!c.road || e.name === c.road))) {
    for (const dir of [1, -1] as const) {
      if (!lanesOf(h.edge, dir).length) continue;
      const st = { e: h.edge, dir }, diff = Math.abs(((bearingOf(travelFrame(h.edge, h.s, dir)) - c.bearing + 540) % 360) - 180);
      if (diff < 45 && h.dist + diff * 0.3 < bd) { bd = h.dist + diff * 0.3; best = { st, s: h.s }; }
    }
  }
  return best;
}

/** The northbound ERP span on Bayfront Avenue is an open steel truss in street imagery. */
const openTruss = (f: Frame) => Math.hypot(f.x - 862, f.z + 269) < 8 && f.dz < 0;
