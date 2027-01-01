import type { City } from '../kit/city';
import { asphaltAt, stopLineS } from '../kit/footway';
import { sectionSpans, spanBetween, stretchSide } from '../kit/fullerton-sections';
import { clamp, Grid, inRect, inRing, laneCenter, project, wrapAngle, type Frame } from '../kit/geom';
import type { Crossing, Feature, Junction, JunctionArm, LaneSpec, RoadEdge, RoadKind, Turn } from '../kit/types';
import { carriageway } from '../surface/footway';
import { surveyedStop } from '../surface/stops';
import { cityChords, cityHatching, cityMarks } from './city-survey';
import { Track } from './painter';
import { EAST_SOLID, PAINT_SITES } from './sites';
import type { ArrowKind } from './styles';
import { SURVEY_BOUNDS, SURVEY_BOXES, SURVEY_BUS, SURVEY_ZIGZAG } from './survey-data';

export const RANK: Record<RoadKind, number> = { service: 0, minor: 1, tertiary: 2, secondary: 3, primary: 4, trunk: 5, motorway: 6 };
export type Dir = 1 | -1;
export type Bus = 'none' | 'full' | 'part' | 'only';
export type Span = [number, number];

export interface BoxHint { x: number; z: number; len: number; wid: number; ang: number; ring?: number[]; edge: number }
export interface End {
  j: Junction | null;
  arm: JunctionArm | null;
  /** edge continuing through this end without interruption inside a junction */
  through: JunctionArm | null;
  /** the main road carries its paint straight through a slow slip fork */
  carry: JunctionArm | null;
  /** side of this arm (left/right of a->b) on which a minor road joins */
  branch: 0 | 1 | -1;
  /** next edge over a plain joint */
  next: RoadEdge | null;
  /** a left turn exists here for traffic entering the junction */
  leftTurn: boolean;
  minor: boolean;
}
export interface Approach {
  dir: Dir;
  lanes: LaneSpec[];
  bus: Bus;
  /** s of the stop or give-way line at the downstream end */
  stop: number | null;
  control: 'signal' | 'giveway' | 'none';
  /** usable downstream limit and upstream limit in s */
  down: number;
  up: number;
}
export interface EdgePlan {
  e: RoadEdge;
  t: Track;
  rank: number;
  fast: boolean;
  prior: number;
  ends: [End, End]; // A, B
  /** painted range for lane lines */
  s0: number; s1: number;
  /** painted range for kerb lines, per side */
  xing: Crossing[];
  app: Approach[];
  /** extents the junction interior occupies beyond the trim on this edge, in s */
  limA: number; limB: number;
  stops: { s: number; dir: Dir }[];
  humps: { s: number; len: number }[];
  taxis: { s0: number; s1: number; dir: Dir }[];
  boxes: { s0: number; s1: number; l0: number; l1: number }[];
  zigs: { s0: number; s1: number; side: 1 | -1; dbl: boolean }[];
  /** surveyed symbols refitted into lanes */
  marks: Mark[];
  /** surveyed lane-line style override */
  wide: boolean;
  /** stretches where the survey shows a broken full-day bus line */
  breaks: Span[];
  /** stretches where the citywide survey shows a solid or a broken bus line */
  solidBus: Span[];
  /** stretches where the survey shows dense approach dashes */
  dense: Span[];
  /** surveyed stop line: paint up to it outranks overlapping cross roads */
  held?: { x: number; z: number; dx: number; dz: number };
  overlaps?: boolean;
  /** continuous lane dividers; `after` counts lanes from the left of the edge */
  dividers: { s0: number; s1: number; after: number; dbl: boolean }[];
  /** transverse ticks inside the continuous bus lane */
  ticks: boolean;
  /** continuous centre line on a two-way edge */
  solidCentre: boolean;
}
export interface Mark { s: number; dir: Dir; lane: number; lat: number; sym: ArrowKind | null; text: string }

export const isTurn = (k: ArrowKind | null) => !!k && k !== 'through' && k !== 'mergeLeft' && k !== 'mergeRight';
const isPocket = (l: LaneSpec | undefined) => !!l && !l.inferred && !l.turns.includes('through') && isTurn(arrowFor(l.turns));

/** The one-way edge continuing `e` downstream when it adds a turn lane. */
function gainAfter(c: City, e: RoadEdge): RoadEdge | null {
  const l = c.data.nodes[e.b].edges.map((i) => c.data.edges[i]).filter((o) => o.id !== e.id && paintable(o));
  const o = l.length === 1 ? l[0] : null;
  return o && o.a === e.b && o.oneway && o.fwd.length > e.fwd.length && (isPocket(o.fwd[0]) || isPocket(o.fwd[o.fwd.length - 1])) ? o : null;
}

/** Turn lanes that open at the upstream end of `e`: -1 on the right, 1 on the left, 0 none. */
export function pocketSide(c: City, e: RoadEdge): -1 | 0 | 1 {
  if (!e.oneway || e.fwd.length < 2) return 0;
  const l = c.data.nodes[e.a].edges.map((i) => c.data.edges[i]).filter((o) => o.id !== e.id && paintable(o));
  const p = l.length === 1 ? l[0] : null;
  if (!p || p.b !== e.a || !p.oneway || p.fwd.length >= e.fwd.length) return 0;
  if (isPocket(e.fwd[e.fwd.length - 1]) && !isPocket(p.fwd[p.fwd.length - 1])) return -1;
  return isPocket(e.fwd[0]) && !isPocket(p.fwd[0]) ? 1 : 0;
}

export const lanesOf = (e: RoadEdge, d: Dir) => (d === 1 ? e.fwd : e.bwd);

const recounted = new WeakMap<RoadEdge, RoadEdge>();
/** The edge as painted: a copy with the photographed lane count where that differs from the map. */
export function paintedEdge(e: RoadEdge): RoadEdge {
  const n = PAINT_SITES[e.geo[0]]?.lanes;
  if (!n || !e.oneway || !e.fwd.length || n === e.fwd.length) return e;
  let o = recounted.get(e);
  if (!o) {
    const w = e.fwd.length * e.laneWidth, fwd = Array.from({ length: n }, (_, i) => e.fwd[Math.min(e.fwd.length - 1, Math.floor((i * e.fwd.length) / n))]);
    recounted.set(e, (o = { ...e, fwd, laneWidth: w / n }));
  }
  return o;
}
/** Signal-controlled merges behave as ordinary junctions. */
export const isMerge = (j: Junction) => j.kind === 'merge' && j.signal < 0;
export const inDir = (a: JunctionArm): Dir => (a.atA ? -1 : 1);
export const outDir = (a: JunctionArm): Dir => (a.atA ? 1 : -1);
/** Lateral extent [min, max] of the lanes of one direction. */
export function laneSpan(e: RoadEdge, d: Dir): Span {
  const n = lanesOf(e, d).length * e.laneWidth;
  return d === 1 ? [e.split, e.split + n] : [e.split - n, e.split];
}
/** Left kerb side of a direction. */
export const kerbLat = (e: RoadEdge, d: Dir) => (d === 1 ? e.split + e.fwd.length * e.laneWidth : e.split - e.bwd.length * e.laneWidth);

export function arrowFor(turns: Turn[]): ArrowKind | null {
  if (!turns.length) return null;
  const has = (t: Turn) => turns.includes(t);
  if (has('mergeLeft')) return 'mergeLeft';
  if (has('mergeRight')) return 'mergeRight';
  const L = has('left') || has('slightLeft'), R = has('right') || has('slightRight'), T = has('through');
  if (turns.length === 1 && (has('slightLeft') || has('slightRight') || has('uturn'))) return turns[0] as ArrowKind;
  if (has('uturn') && !L && !R && !T) return 'uturn';
  const r = R || has('uturn');
  if (L && T && r) return 'left+through+right';
  if (L && T) return 'left+through';
  if (T && r) return 'through+right';
  if (L && r) return 'left+right';
  return L ? 'left' : r ? 'right' : 'through';
}

const SUBTYPE_ARROW: Record<string, ArrowKind> = {
  straight: 'through', through: 'through', ahead: 'through', left: 'left', right: 'right',
  straight_left: 'left+through', left_straight: 'left+through', left_through: 'left+through', through_left: 'left+through',
  straight_right: 'through+right', right_straight: 'through+right', through_right: 'through+right',
  left_right: 'left+right', straight_left_right: 'left+through+right', merge_left: 'mergeLeft', merge_right: 'mergeRight',
  mergeleft: 'mergeLeft', mergeright: 'mergeRight', u_turn: 'uturn', uturn: 'uturn',
  a: 'right', b: 'left+through', c: 'through+right', d: 'through', e: 'left', f: 'left+right', g: 'mergeLeft', h: 'mergeRight', i: 'left+through+right',
};
export function featureArrow(f: Feature): ArrowKind {
  const p = f.props ?? {};
  for (const k of ['subtype', 'type', 'turn', 'turns', 'arrow', 'code']) {
    const v = p[k];
    if (v === undefined) continue;
    if (Array.isArray(v)) return arrowFor(v as Turn[]) ?? 'through';
    const key = String(v).toLowerCase().replace(/[\s+;|-]+/g, '_');
    if (SUBTYPE_ARROW[key]) return SUBTYPE_ARROW[key];
    const parts = String(v).split(/[;,|+\s]+/).filter(Boolean) as Turn[];
    if (parts.length > 1) return arrowFor(parts) ?? 'through';
  }
  return 'through';
}

/** Union-subtract helper over sorted disjoint spans. */
export function subtract(spans: Span[], cuts: Span[]): Span[] {
  let out = spans;
  for (const [a, b] of cuts) {
    const nx: Span[] = [];
    for (const [s, t] of out) {
      if (b <= s || a >= t) { nx.push([s, t]); continue; }
      if (a > s) nx.push([s, a]);
      if (b < t) nx.push([b, t]);
    }
    out = nx;
  }
  return out;
}
export function intersect(spans: Span[], a: number, b: number): Span[] {
  const out: Span[] = [];
  for (const [s, t] of spans) { const x = Math.max(s, a), y = Math.min(t, b); if (y - x > 0.2) out.push([x, y]); }
  return out;
}

export function paintable(e: RoadEdge) {
  // short unnamed crossovers between the halves of a dual carriageway
  if (!e.name && !e.link && e.twin >= 0 && e.length < 45 && e.fwd.length + e.bwd.length === 1 && RANK[e.kind] >= 4) return false;
  if (e.kind === 'service' || e.inBuilding || e.width < 4.5 || e.laneWidth < 2.4 || e.cum.length < 2) return false;
  if (e.surface === 'cobble' || e.surface === 'paving') return false;
  if (e.kind === 'minor' && (e.restricted || (e.width < 5.5 && e.fwd.length + e.bwd.length > 1))) return false;
  return e.fwd.length + e.bwd.length > 0;
}

/** Roads photographed with broken full-day bus lines. */
const DASHED_BUS = /^(Esplanade Drive|Fullerton Road)$/;

export interface KeepOut { ring: number[]; y: number; edge: number; box: boolean }

interface Sample { x: number; z: number; dx: number; dz: number; k: number }

/** City-wide derived index for markings, built lazily. */
export class Plan {
  private edges = new Map<number, EdgePlan | null>();
  private feats = new Map<number, Feature[]>();
  readonly boxes: BoxHint[] = [];
  readonly jBox = new Map<number, BoxHint>();
  private busGrid = new Grid<Sample>(32);
  private zigGrid = new Grid<Sample>(32);
  private realBus = new Grid<Sample>(32);
  private realZig = new Grid<Sample>(32);
  private wideEdges = new Set<number>();
  private breakGrid = new Grid<Sample>(32);
  private denseGrid = new Grid<Sample>(32);
  private busPattern = new Map<string, number[]>();
  /** citywide bus-line patterns: k 1 broken, 2 solid */
  private cityBus = new Grid<Sample>(32);
  private hatching: Grid<[number, number]> | null = null;
  private markFeats: Feature[] = [];
  private markIx: Map<number, Mark[]> | null = null;
  /** footprint of paint that other paint must keep clear of */
  readonly keepOut = new Grid<KeepOut>(16);
  readonly stopLines = new Grid<{ ring: number[] }>(16);
  onStop(x: number, z: number) { return this.stopLines.cell(x, z).some((q) => inRing(q.ring, x, z)); }
  road: ReturnType<typeof carriageway>;
  readonly survey: boolean;
  readonly hasRealBoxes: boolean;
  readonly hasSurveyLines: boolean;
  private edgeBoxes = new Map<number, BoxHint[]>();
  private through = new Map<number, JunctionInfo>();

  constructor(readonly city: City) {
    const D = city.data;
    this.road = carriageway(city);
    this.survey = D.edges.some((e) => e.name === 'Raffles Avenue' || e.name === 'Shenton Way');
    const kinds = (k: string) => city.featureKinds.get(k) ?? [];
    // Surveyed lines are partial and often several metres off our carriageways, so they only steer the
    // generated layout: where bus lanes and zigzags go and which symbols appear.
    const lines = kinds('laneMark');
    this.hasSurveyLines = lines.length > 0;
    for (const f of lines) {
      if (typeof f.props?.text === 'string' && !f.pts) { this.markFeats.push(f); continue; }
      const p = f.pts, id = f.at?.edge;
      if (!p || p.length < 4 || id === undefined || f.props?.level) continue;
      const e = city.edge(id);
      if (!e) continue;
      const code = String(f.props?.code ?? '').toUpperCase(), sub = String(f.props?.subtype ?? '');
      const bus = /full_day_bus/.test(sub) || /^(Q|A6|A7)/.test(code) ? 1 : /bus_lane/.test(sub) || /^(L|A1|A3)$/.test(code) ? 2 : 0;
      const zig = code === 'P' || sub === 'zigzag_no_stopping' ? 2 : code === 'O' || sub === 'zigzag_no_parking' ? 1 : 0;
      if (code === 'B2') this.wideEdges.add(id);
      const dense = code === 'C' || sub === 'lane_approach';
      if (!bus && !zig && !dense) continue;
      const broken = bus === 1 && (/break|guide/.test(sub) || /^(Q2|A6|A7)$/.test(code));
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz);
        if (L < 0.5) continue;
        let ux = dx / L, uz = dz / L;
        const pr = project(e.pts, e.cum, p[i] + dx / 2, p[i + 1] + dz / 2), fr = city.at(id, pr.s);
        const d = e.bwd.length && pr.lat < e.split ? -1 : 1;
        if ((ux * fr.dx + uz * fr.dz) * d < 0) { ux = -ux; uz = -uz; }
        const k = Math.max(1, Math.round(L / 8));
        for (let q = 0; q < k; q++) {
          const x = p[i] + (dx * (q + 0.5)) / k, z = p[i + 1] + (dz * (q + 0.5)) / k, r = { minX: x, minZ: z, maxX: x, maxZ: z };
          if (bus === 1) {
            this.breakGrid.insert(r, { x, z, dx: ux, dz: uz, k: broken ? 1 : 2 });
            if (e.name) { const v = this.busPattern.get(e.name) ?? [0, 0]; v[broken ? 0 : 1]++; this.busPattern.set(e.name, v); }
          }
          if (dense) this.denseGrid.insert(r, { x, z, dx: ux, dz: uz, k: 1 });
          else if (bus) this.realBus.insert(r, { x, z, dx: ux, dz: uz, k: bus });
          else this.realZig.insert(r, { x, z, dx: ux, dz: uz, k: zig });
        }
      }
    }
    this.markFeats.push(...kinds('arrow'), ...kinds('roadText'));
    if (this.survey && this.hasSurveyLines) {
      this.markFeats.push(...cityMarks(this.markFeats));
      this.hatching = cityHatching();
      cityChords((ax, az, bx, bz, code) => this.chord(ax, az, bx, bz, code));
    }
    for (const k of ['busStop', 'taxiStand']) for (const f of kinds(k)) {
      let at = f.at;
      if (!at || (k === 'busStop' && (at.edge < 0 || (city.edge(at.edge).oneway && at.lat < 0)))) {
        let best: { id: number; s: number; lat: number; d: number } | null = null;
        for (const h of city.nearEdges(f.x, f.z, 22, (e) => paintable(e) && e.grade !== 'tunnel' && e.grade !== 'elevated')) {
          if (city.innerEdges.has(h.edge.id) || (h.edge.oneway && h.lat < 0)) continue;
          const d = Math.abs(Math.abs(h.lat) - h.edge.width / 2);
          if (d < 10 && (!best || d < best.d)) best = { id: h.edge.id, s: h.s, lat: h.lat, d };
        }
        if (!best) continue;
        at = { edge: best.id, s: best.s, lat: best.lat, dir: best.lat > 0 ? 1 : -1 };
      }
      const l = this.feats.get(at.edge), g = at === f.at ? f : { ...f, at };
      if (l) l.push(g); else this.feats.set(at.edge, [g]);
    }

    const real = kinds('yellowBox');
    this.hasRealBoxes = real.length > 0;
    for (const f of real) {
      const ring = f.ring ?? f.pts;
      if (!ring || ring.length < 6) { this.boxes.push({ x: f.x, z: f.z, len: 14, wid: 10, ang: 0, edge: -1 }); continue; }
      let x = 0, z = 0; const n = ring.length / 2;
      for (let i = 0; i < ring.length; i += 2) { x += ring[i]; z += ring[i + 1]; }
      x /= n; z /= n;
      const o = oriented(ring);
      if (o) o.ring = Array.from(ring);
      this.boxes.push(o ?? { x, z, len: 8, wid: 8, ang: 0, edge: -1 });
    }
    if (this.survey && !this.hasRealBoxes) for (let i = 0; i < SURVEY_BOXES.length; i += 5)
      this.boxes.push({ x: SURVEY_BOXES[i], z: SURVEY_BOXES[i + 1], len: SURVEY_BOXES[i + 2], wid: SURVEY_BOXES[i + 3], ang: (SURVEY_BOXES[i + 4] * Math.PI) / 180, edge: -1 });
    if (this.survey) {
      for (let i = 0; i < SURVEY_BUS.length; i += 4) {
        const a = (SURVEY_BUS[i + 2] * Math.PI) / 180, x = SURVEY_BUS[i], z = SURVEY_BUS[i + 1];
        this.busGrid.insert({ minX: x, minZ: z, maxX: x, maxZ: z }, { x, z, dx: Math.cos(a), dz: Math.sin(a), k: SURVEY_BUS[i + 3] });
      }
      for (let i = 0; i < SURVEY_ZIGZAG.length; i += 3) {
        const x = SURVEY_ZIGZAG[i], z = SURVEY_ZIGZAG[i + 1];
        this.zigGrid.insert({ minX: x, minZ: z, maxX: x, maxZ: z }, { x, z, dx: 0, dz: 0, k: SURVEY_ZIGZAG[i + 2] });
      }
    }
    this.assignBoxes();
  }

  private chord(ax: number, az: number, bx: number, bz: number, code: string) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    let ux = dx / L, uz = dz / L;
    const h = this.city.nearEdges(ax + dx / 2, az + dz / 2, 16, (e) => e.grade === 'ground' && paintable(e)).find((q) => { const f = this.city.at(q.edge.id, q.s); return Math.abs(f.dx * ux + f.dz * uz) > 0.8; });
    if (!h) return;
    const e = h.edge, fr = this.city.at(e.id, h.s), d = e.bwd.length && h.lat < e.split ? -1 : 1;
    if ((ux * fr.dx + uz * fr.dz) * d < 0) { ux = -ux; uz = -uz; }
    const k = Math.max(1, Math.round(L / 8)), broken = code !== 'Q' && code !== 'Q1' && code !== 'L';
    for (let q = 0; q < k; q++) {
      const x = ax + (dx * (q + 0.5)) / k, z = az + (dz * (q + 0.5)) / k, r = { minX: x, minZ: z, maxX: x, maxZ: z };
      if (code === 'C') this.denseGrid.insert(r, { x, z, dx: ux, dz: uz, k: 1 });
      else this.cityBus.insert(r, { x, z, dx: ux, dz: uz, k: broken ? 1 : 2 });
    }
  }
  /** Whether the survey records hatching near (x, z); true where no survey is known. */
  hatched(x: number, z: number, r: number) {
    if (!this.hatching || !this.surveyed(x, z)) return true;
    return this.hatching.query({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r }).some(([u, v]) => Math.hypot(u - x, v - z) < r);
  }

  /** Points where the survey records hatching inside a rect. */
  hatchPoints(r: { minX: number; maxX: number; minZ: number; maxZ: number }): [number, number][] {
    return this.hatching ? [...this.hatching.query(r)].filter(([x, z]) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) : [];
  }

  private assignBoxes() {
    const c = this.city;
    for (const b of this.boxes) {
      // attach to the nearest substantial junction
      let best: Junction | null = null, bd = 1e9;
      for (const j of c.junctionsIn({ minX: b.x, minZ: b.z, maxX: b.x, maxZ: b.z }, 40)) {
        if (isMerge(j) || j.kind === 'roundabout') continue;
        const big = j.arms.filter((a) => paintable(c.edge(a.edge))).length;
        if (big < 3) continue;
        let reach = 0; for (const a of j.arms) reach = Math.max(reach, Math.hypot(a.x - j.x, a.z - j.z));
        const d = Math.hypot(j.x - b.x, j.z - b.z);
        if (d > Math.max(14, reach + 2)) continue;
        if (b.len * b.wid < 70 && j.signal >= 0) continue;
        if (d < bd) { bd = d; best = j; }
      }
      // a photographed layout places this box itself
      if (best?.arms.some((a) => PAINT_SITES[c.edge(a.edge).geo[0]]?.box)) { b.edge = -2; continue; }
      if (best && (b.len * b.wid >= 60 || best.signal < 0) && !(b.ring && this.midRoad(b, best))) {
        const prev = this.jBox.get(best.id);
        if (!prev || b.len * b.wid > prev.len * prev.wid) { if (prev) this.toEdge(prev); this.jBox.set(best.id, b); b.edge = -3; continue; }
        if (!b.ring) { b.edge = -2; continue; }
      }
      this.toEdge(b);
    }
  }
  /**
   * Station of a give-way line moved back so traffic yields before a small box surveyed across the mouth of
   * the side street. Null when a zebra just behind already holds traffic there.
   */
  private beforeBox(j: Junction, e: RoadEdge, t: Track, d: Dir, stop: number, back: number, xing: Crossing[]): number | null {
    const box = this.jBox.get(j.id);
    if (!box || !wholeBox(box, j)) return stop;
    const f = t.at(stop), r = box.ring!;
    let reach = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      const ox = r[i] - f.x, oz = r[i + 1] - f.z;
      if (Math.abs(ox * f.dz - oz * f.dx) < e.width / 2 + 2) reach = Math.max(reach, -(ox * f.dx + oz * f.dz) * d);
    }
    if (reach <= -1 || reach >= 8 || back + reach >= e.length * 0.6) return stop;
    const moved = stop - d * (reach + 1.5), x = xing.find((q) => (stop - q.at.s) * d > -6 && (moved - q.at.s) * d < q.width / 2 + 3);
    return !x ? moved : x.kind === 'zebra' ? null : stop;
  }
  /** A surveyed box lying along one approach, clear of the junction centre. */
  private midRoad(b: BoxHint, j: Junction) {
    const h = this.city.nearEdges(b.x, b.z, 10, paintable)[0];
    if (!h || this.city.innerEdges.has(h.edge.id) || Math.hypot(j.x - b.x, j.z - b.z) < 10) return false;
    const f = this.city.at(h.edge.id, h.s), par = Math.abs(Math.cos(b.ang) * f.dx + Math.sin(b.ang) * f.dz) > 0.7;
    const len = par ? b.len : b.wid, wid = par ? b.wid : b.len;
    return len > wid * 1.5 && wid < h.edge.width;
  }
  private toEdge(b: BoxHint) {
    const c = this.city;
    b.edge = -2;
    {
      // mid-block box across the carriageway
      let hit: ReturnType<City['roadAt']> = null, score = 1e9;
      for (const h of c.nearEdges(b.x, b.z, 14, (e) => paintable(e) && e.grade === 'ground' && e.kind !== 'motorway')) {
        if (c.innerEdges.has(h.edge.id)) continue;
        const d = Math.max(0, h.dist - h.edge.width / 2) + h.dist * 0.1;
        if (h.dist < h.edge.width / 2 + 3 && d < score) { score = d; hit = h; }
      }
      if (hit) { b.edge = hit.edge.id; const l = this.edgeBoxes.get(b.edge); if (l) l.push(b); else this.edgeBoxes.set(b.edge, [b]); }
    }
  }

  surveyed(x: number, z: number) { return this.survey && inRect(SURVEY_BOUNDS, x, z); }

  info(j: Junction): JunctionInfo {
    let i = this.through.get(j.id);
    if (!i) { i = junctionInfo(this.city, j); this.through.set(j.id, i); }
    return i;
  }

  edge(id: number): EdgePlan | null {
    let p = this.edges.get(id);
    if (p === undefined) { p = this.make(this.city.edge(id)); this.edges.set(id, p); }
    return p;
  }

  private busOf(e: RoadEdge, d: Dir, t: Track): Bus {
    const ls = lanesOf(e, d);
    if (ls.length < 2 || e.kind === 'motorway' || e.grade === 'tunnel') return 'none';
    const seen = d === 1 ? PAINT_SITES[e.geo[0]]?.bus : undefined;
    if (seen) return seen;
    const given = ls[0]?.bus ?? 'none';
    if (e.grade === 'trench') return given;
    if (e.link && e.slip) return 'none';
    const mid = t.raw(e.length / 2);
    if (!this.surveyed(mid.x, mid.z)) return given !== 'none' ? given : this.votes(this.realBus, e, d, t);
    const b = this.votes(this.busGrid, e, d, t);
    if (b !== 'none') return b;
    if (given === 'none' || e.link) return 'none';
    return this.surveyedRoad(e) ? this.unsurveyed(e, d) : given;
  }
  /** The carriageway continuing beyond one end, across joints and straight through junctions. */
  private onward(e: RoadEdge, atB: boolean, name = e.name): { e: RoadEdge; atA: boolean } | null {
    const c = this.city, node = c.data.nodes[atB ? e.b : e.a], f = c.at(e.id, atB ? e.length : 0);
    let best: { e: RoadEdge; atA: boolean } | null = null, bd = 0.8;
    for (const id of node.edges) {
      const o = c.edge(id);
      if (o.id === e.id || (o.name !== name && !c.innerEdges.has(id)) || o.link || !paintable(o)) continue;
      const atA = o.a === node.id, g = c.at(id, atA ? 0 : o.length), k = (f.dx * g.dx + f.dz * g.dz) * (atA === atB ? 1 : -1);
      if (k > bd) { bd = k; best = { e: o, atA }; }
    }
    return best;
  }
  /**
   * Bus lanes laid after the survey: a long mapped run on a surveyed corridor, carrying on from a surveyed
   * lane of the same road, takes that lane's type.
   */
  private unsurveyed(e: RoadEdge, d: Dir): Bus {
    let run = e.length, found: Bus = 'none';
    for (const fwd of [true, false]) {
      let cur = e, dir = d, gap = 0, open = true;
      for (let i = 0; i < 10 && gap < 250; i++) {
        const atB = (dir === 1) === fwd, nx = this.onward(cur, atB, e.name);
        if (!nx) break;
        const nd = ((nx.atA === fwd) ? 1 : -1) as Dir, ls = lanesOf(nx.e, nd);
        if (ls.length < 2) break;
        const b = this.votes(this.busGrid, nx.e, nd, new Track(nx.e, this.road.line(nx.e.id)));
        if (b !== 'none') { if (found === 'none') found = b; break; }
        if (open && (ls[0].bus ?? 'none') !== 'none') run += nx.e.length; else { open = false; gap += nx.e.length; }
        cur = nx.e; dir = nd;
      }
    }
    return run >= 180 ? found : 'none';
  }
  /** Fills a single missed segment between two that carry a bus lane and keeps one bus type along a run. */
  private bridged(e: RoadEdge, d: Dir, t: Track): Bus {
    const own = this.busAt(e, d, t);
    if (d === 1 && PAINT_SITES[e.geo[0]]?.bus) return own;
    if (lanesOf(e, d).length < 2 || (e.link && e.slip)) return own;
    const beyond = (forward: boolean, depth: number, need: boolean): Bus => {
      let cur = e, dir = d, run = 0;
      for (let i = 0; i < depth; i++) {
        const atB = (dir === 1) === forward, node = this.city.data.nodes[atB ? cur.b : cur.a];
        const nx = this.city.through(cur, atB) ?? (node.edges.length === 3 && cur.name ? node.edges.map((id) => this.city.edge(id)).find((o) => o.id !== cur.id && o.name === cur.name && !o.bwd.length && !cur.bwd.length && (atB ? o.a : o.b) === node.id) ?? null : null);
        if (!nx) return 'none';
        const nd = ((nx.a === node.id) === forward ? 1 : -1) as Dir;
        if (!lanesOf(nx, nd).length) return 'none';
        const b = this.busAt(nx, nd);
        if (b !== 'none' || !need) return b;
        run += nx.length;
        if (run > 40) return 'none';
        cur = nx; dir = nd;
      }
      return 'none';
    };
    if (own === 'none') {
      if (e.length > 150) return own;
      const a = beyond(false, 2, true), b = a === 'none' ? a : beyond(true, 2, true);
      return a !== 'none' && b !== 'none' ? (a === 'full' || b === 'full' ? 'full' : a) : 'none';
    }
    // a short odd stretch adopts its neighbours' type
    if (e.length < 40) { const a = beyond(false, 1, false), b = beyond(true, 1, false); if (a !== 'none' && a === b) return a; }
    return own;
  }
  private busMemo = new Map<number, Bus>();
  private busAt(e: RoadEdge, d: Dir, t?: Track): Bus {
    const k = e.id * 2 + (d > 0 ? 0 : 1);
    let b = this.busMemo.get(k);
    if (!b) this.busMemo.set(k, (b = paintable(e) ? this.busOf(e, d, t ?? new Track(e, this.road.line(e.id))) : 'none'));
    return b;
  }
  private votes(grid: Grid<Sample>, e: RoadEdge, d: Dir, t: Track): Bus {
    const votes = [0, 0, 0, 0]; let hits = 0, n = 0;
    const r = e.width / 2 + 4;
    const steps = Math.max(1, Math.round(e.length / 10));
    for (let i = 0; i < steps; i++) {
      const f = t.raw(((i + 0.5) / steps) * e.length); n++;
      let hit = 0;
      for (const q of grid.query({ minX: f.x - r, minZ: f.z - r, maxX: f.x + r, maxZ: f.z + r })) {
        const ox = q.x - f.x, oz = q.z - f.z, along = ox * f.dx + oz * f.dz, lat = (ox * f.dz - oz * f.dx) * d;
        if (Math.abs(along) > 9 || lat < -1 || lat > r) continue;
        if ((q.dx * f.dx + q.dz * f.dz) * d < 0.7) continue;
        hit = q.k; break;
      }
      if (hit) { hits++; votes[hit]++; }
    }
    if (hits / n < 0.34) return 'none';
    const k = votes[1] >= votes[2] && votes[1] >= votes[3] ? 1 : votes[2] >= votes[3] ? 2 : 3;
    return k === 1 ? 'full' : k === 2 ? 'part' : 'only';
  }
  private surveyedRoad(e: RoadEdge) {
    return e.name !== null && /North Bridge|Victoria Street|Eu Tong Sen|Hill Street|Somerset|New Bridge|Raffles (Boulevard|Avenue|Quay)|Bras Basah|Orchard|Penang Road|Cecil Street|Robinson Road|Anson Road|South Bridge|Shenton Way|Bencoolen|Cross Street|Stamford Road|Fullerton Road|Esplanade Drive|Collyer Quay|Grange Road/.test(e.name);
  }

  private make(e: RoadEdge): EdgePlan | null {
    const c = this.city;
    if (!paintable(e) || c.innerEdges.has(e.id)) return null;
    e = paintedEdge(e);
    const t = new Track(e, this.road.line(e.id)), rank = RANK[e.kind];
    // signalised city trunks posted at 70 km/h, such as Nicoll Highway, carry ordinary street markings
    const fast = e.kind === 'motorway' || (e.kind === 'trunk' && (e.speed >= 80 || e.grade === 'tunnel' || e.grade === 'trench' || (e.speed >= 70 && /Expressway|Parkway|West Coast/.test(e.name ?? 'Expressway') && !e.walkL && !e.walkR)));
    const endOf = (atB: boolean): End => {
      const node = c.data.nodes[atB ? e.b : e.a], j = node.junction >= 0 ? c.data.junctions[node.junction] : null;
      const arm = j?.arms.find((a) => a.edge === e.id && a.atA === !atB) ?? null;
      const end: End = { j: arm ? j : null, arm, through: null, carry: null, branch: 0, next: null, leftTurn: false, minor: false };
      if (!j) end.next = c.through(e, atB);
      if (!arm || !j) return end;
      if (RANK[e.kind] < 6 && !e.link && j.arms.length === 3 && !e.bwd.length && (isMerge(j) || j.arms.some((a) => c.edge(a.edge).slip))) {
        const rest = j.arms.filter((a) => a !== arm && a.atA !== arm.atA && !c.edge(a.edge).link && !c.edge(a.edge).bwd.length);
        const others = j.arms.filter((a) => a !== arm && !rest.includes(a));
        if (rest.length === 1 && others.length === 1 && c.edge(others[0].edge).link && !fast) end.carry = rest[0];
      }
      const inf = this.info(j), k = j.arms.indexOf(arm);
      end.minor = inf.minor.has(k);
      const o = inf.pass.get(k);
      for (let i = 0; i < j.arms.length; i++) {
        const b = j.arms[i], be = c.edge(b.edge);
        if (i === k) continue;
        if (lanesOf(be, outDir(b)).length && paintable(be) && !inf.pass.has(k)) {
          const d = wrapAngle(b.heading - (arm.heading + Math.PI));
          if (d > 0.5 && d < 2.7) end.leftTurn = true;
        }
        if (o !== undefined && i === o) end.through = b;
        if (o !== undefined && i !== o && inf.minor.has(i)) {
          const f = t.raw(atB ? e.length : 0);
          const dx = -Math.sin(b.heading), dz = -Math.cos(b.heading);
          const side = (dx * f.dz - dz * f.dx) > 0 ? 1 : -1;
          end.branch = side;
          if (side * (atB ? 1 : -1) > 0 && lanesOf(be, outDir(b)).length && paintable(be)) end.leftTurn = true;
        }
      }
      return end;
    };
    const ends: [End, End] = [endOf(false), endOf(true)];
    const [a0, a1] = c.strip(e);
    let s0 = ends[0].through || ends[0].carry ? 0 : a0, s1 = ends[1].through || ends[1].carry ? e.length : a1;
    const site = PAINT_SITES[e.geo[0]];
    if (site?.from !== undefined) s0 = site.from;
    if (s1 < s0) s0 = s1 = (a0 + a1) / 2;
    const xing = (c.crossingsByEdge.get(e.id) ?? []).filter((x) => x.kind !== 'informal' && !site?.noXing?.some((s) => Math.abs(x.at.s - s) < 4)).sort((p, q) => p.at.s - q.at.s)
      .filter((x, i, l) => i === 0 || x.at.s - l[i - 1].at.s > 5);
    let limA = a0, limB = a1;
    for (const x of xing) {
      if (ends[0].arm && !ends[0].through && x.at.s - a0 < 14) limA = Math.max(limA, x.at.s - x.width / 2);
      if (ends[1].arm && !ends[1].through && a1 - x.at.s < 14) limB = Math.min(limB, x.at.s + x.width / 2);
    }
    const app: Approach[] = [];
    let held: EdgePlan['held'];
    for (const d of [1, -1] as Dir[]) {
      const lanes = lanesOf(e, d);
      if (!lanes.length) continue;
      const end = ends[d === 1 ? 1 : 0], upEnd = ends[d === 1 ? 0 : 1];
      let stop: number | null = null, control: Approach['control'] = 'none';
      if (end.arm && end.j && !end.through && !end.carry && !isMerge(end.j)) {
        if (end.j.signal >= 0 && end.arm.group >= 0) {
          control = 'signal';
          const raw = stopLineS(c, e, d === 1);
          let s = raw;
          if ((d === 1 ? e.length - s : s) > 70) s = d === 1 ? a1 - 1 : a0 + 1;
          // a crossing mapped inside the trimmed zone: keep the line on the strip
          stop = d === 1 ? clamp(s, Math.min(a0 + 1, a1), a1) : clamp(s, a0, Math.max(a1 - 1, a0));
          const k = this.hasSurveyLines ? surveyedStop(c, e, d === 1) : -1;
          if (k > 0 && Math.abs((d === 1 ? e.length - k : k) - raw) < 0.01) {
            stop = raw;
            const f = t.at(raw); held = { x: f.x, z: f.z, dx: f.dx * d, dz: f.dz * d };
            if (d === 1) s1 = Math.max(s1, stop); else s0 = Math.min(s0, stop);
          }
        } else if (end.minor && end.j.signal < 0 && !e.roundabout) {
          control = 'giveway';
          const inf = this.info(end.j);
          // just outside the through carriageway
          const back = Math.max(inf.mainHalf + 0.8, (d === 1 ? e.trimB : e.trimA) * 0.8);
          if (back > e.length * 0.6) { app.push({ dir: d, lanes, bus: 'none', stop: null, control: 'none', down: d === 1 ? s1 : s0, up: d === 1 ? s0 : s1 }); continue; }
          stop = d === 1 ? e.length - back : back;
          const held = this.beforeBox(end.j, e, t, d, stop, back, xing);
          if (held === null) { control = 'none'; stop = null; } else {
          stop = held;
            for (const x of xing) {
              const gap = d === 1 ? stop - x.at.s : x.at.s - stop;
              if (gap > -6 && gap < x.width / 2 + 3) stop = x.at.s - d * (x.width / 2 + 1.5);
            }
            stop = clamp(stop, 0, e.length);
            if (d === 1) s1 = Math.max(s0, Math.min(s1, stop)); else s0 = Math.min(s1, Math.max(s0, stop));
          }
        }
      }
      const up = d === 1 ? (upEnd.through || upEnd.carry ? 0 : a0) : (upEnd.through || upEnd.carry ? e.length : a1);
      app.push({ dir: d, lanes, bus: this.bridged(e, d, t), stop, control, down: stop ?? (d === 1 ? s1 : s0), up });
    }
    const p: EdgePlan = { e, t, rank, fast, prior: rank * 100 + e.width + (e.link ? -50 : 0), ends, s0, s1, xing, app, limA, limB, stops: [], humps: [], taxis: [], boxes: [], zigs: [], marks: [], wide: this.wideEdges.has(e.id), breaks: [], solidBus: [], dense: [], held, dividers: [], ticks: !!site?.ticks, solidCentre: !!site?.solidCentre };
    for (const a of app) if (a.control === 'signal' && a.stop !== null) {
      const [l0, l1] = laneSpan(e, a.dir);
      this.stopLines.insert(bboxOf(t, a.stop, l0, l1), { ring: [t.pt(a.stop - 0.8, l0), t.pt(a.stop + 0.8, l0), t.pt(a.stop + 0.8, l1), t.pt(a.stop - 0.8, l1)].flatMap((v) => [v.x, v.z]) });
    }
    if (this.hasSurveyLines && (e.grade === 'ground' || DASHED_BUS.test(e.name ?? ''))) this.patterns(p);
    if (site?.solid) { p.solidBus = [[site.solid[0], Math.min(e.length, site.solid[1])]]; p.breaks = subtract(p.breaks, p.solidBus); }
    const cut = ([a, b]: Span): Span => [a, Math.min(e.length, b)];
    if (site?.broken) { p.breaks = site.broken.map(cut); if (!site.solid) p.solidBus = []; }
    for (const [a, b, after, dbl] of site?.dividers ?? []) p.dividers.push({ s0: a, s1: Math.min(e.length, b), after, dbl });
    if (site?.box) {
      const box = { s0: site.box[0], s1: site.box[1], l0: e.split, l1: e.split + (e.fwd.length - 1) * e.laneWidth };
      if (site.boxLanes) { const top = e.split + e.fwd.length * e.laneWidth; box.l1 = top - site.boxLanes[0] * e.laneWidth; box.l0 = top - site.boxLanes[1] * e.laneWidth; }
      p.boxes.push(box);
      this.reserve([t.pt(box.s0, box.l0), t.pt(box.s1, box.l0), t.pt(box.s1, box.l1), t.pt(box.s0, box.l1)], e.id, true);
    }
    for (const h of this.road.humps(e.id)) p.humps.push({ s: h.s, len: h.len });
    for (const x of xing) {
      const w = Math.max(2.4, x.width) / 2, hw = e.width / 2 + 1, a = x.at.s - w, b = x.at.s + w;
      this.reserve([t.pt(a, -hw), t.pt(b, -hw), t.pt(b, hw), t.pt(a, hw)], e.id, false);
    }

    for (const f of this.feats.get(e.id) ?? []) {
      const at = f.at!;
      const d: Dir = e.oneway ? 1 : at.lat > 0 ? 1 : -1;
      if (f.kind === 'busStop') {
        if (Math.abs(at.lat) > e.width / 2 + 12 || p.stops.some((q) => q.dir === d && Math.abs(q.s - at.s) < 25)) continue;
        if (lanesOf(e, d).length) p.stops.push({ s: at.s, dir: d });
      } else if (f.kind === 'taxiStand') {
        if (Math.abs(at.lat) > e.width / 2 + 6 || rank >= 5) continue;
        p.taxis.push({ s0: at.s - 9, s1: at.s + 9, dir: d });
      }
    }
    for (const b of this.edgeBoxes.get(e.id) ?? []) {
      const h = projectOn(t, b.x, b.z);
      if (stretchSide(e) === 'east') {
        // the surveyed box covers the two kerbside lanes south of the crossover
        const outer = e.split + e.fwd.length * e.laneWidth, box = { s0: h.s - 3.5, s1: h.s + 3.5, l0: outer - 2 * e.laneWidth, l1: outer };
        p.boxes.push(box);
        this.reserve([t.pt(box.s0, box.l0), t.pt(box.s1, box.l0), t.pt(box.s1, box.l1), t.pt(box.s0, box.l1)], e.id, true);
        continue;
      }
      const par = Math.abs(Math.cos(b.ang) * h.dx + Math.sin(b.ang) * h.dz) > 0.7;
      const len = clamp(par ? b.len : b.wid, 5, 40), wid = par ? b.wid : b.len;
      if (wid < 2.5 && this.hasRealBoxes) continue;
      const open0 = ends[0].through || ends[0].carry || ends[0].j === null, open1 = ends[1].through || ends[1].carry || ends[1].j === null;
      const b0 = open0 ? 0 : a0 + 1.5, b1 = open1 ? e.length : a1 - 1.5;
      let s0b = h.s - len / 2, s1b = h.s + len / 2;
      if (b1 - b0 < 5) continue;
      if (s0b < b0) { s0b = b0; s1b = Math.min(b1, Math.max(s1b, b0 + len)); }
      if (s1b > b1) { s1b = b1; s0b = Math.max(b0, Math.min(s0b, b1 - len)); }
      if (s1b - s0b < 4 || p.boxes.some((q) => s0b < q.s1 + 2 && s1b > q.s0 - 2)) continue;
      if (xing.some((x) => Math.abs(x.at.s - (s0b + s1b) / 2) < (s1b - s0b) / 2 + x.width / 2 + 1)) continue;
      if (app.some((q) => q.stop !== null && (q.dir === 1 ? s1b > q.stop - 1 : s0b < q.stop + 1))) continue;
      const lo = e.split - e.bwd.length * e.laneWidth, n = e.fwd.length + e.bwd.length;
      if (b.ring ? s1 - s0 < 12 : ends.some((en) => en.carry) || (e.oneway && s1 - s0 < 20)) continue;
      let k = Math.round(wid / e.laneWidth);
      k = wid > e.width * 0.6 || (k >= n - 1 && n <= 3) ? n : clamp(k, 1, n);
      const i0 = clamp(Math.round((h.lat - lo) / e.laneWidth - k / 2), 0, n - k);
      let l0 = lo + i0 * e.laneWidth, l1 = lo + (i0 + k) * e.laneWidth;
      const fit = () => this.fits([t.pt(s0b, l0), t.pt(s1b, l0), t.pt(s1b, l1), t.pt(s0b, l1)], 0.6, e.id);
      if (!fit()) {
        // give up the outermost lane before giving up the box
        if (!b.ring || k < 2) continue;
        if (i0 === 0) l0 += e.laneWidth; else l1 -= e.laneWidth;
        if (!fit()) continue;
      }
      p.boxes.push({ s0: s0b, s1: s1b, l0, l1 });
      this.reserve([t.pt(s0b, l0), t.pt(s1b, l0), t.pt(s1b, l1), t.pt(s0b, l1)], e.id, true);
    }
    if (!fast && e.grade === 'ground') {
      const r = e.width / 2 + 3;
      for (let s = 5; s < e.length; s += 10) {
        const f = t.raw(s);
        for (const side of [1, -1] as const) {
          const k = this.zigAt(f, side, e.width / 2, r);
          if (!k) continue;
          const prev = p.zigs.findLast((z) => z.side === side);
          if (prev && prev.s1 >= s - 6) prev.s1 = s + 5; else p.zigs.push({ s0: s - 5, s1: s + 5, side, dbl: k === 2 });
        }
      }
    }
    if (site?.zigs) p.zigs = site.zigs.map(([a, b, side, dbl]) => ({ s0: a, s1: Math.min(e.length, b), side, dbl }));
    return p;
  }
  /** Adopts surveyed dash patterns along the generated lines. */
  private patterns(p: EdgePlan) {
    const { e, t } = p, r = e.width / 2 + 5, steps = Math.max(1, Math.round(e.length / 6)), ds = e.length / steps;
    const vote = e.name ? this.busPattern.get(e.name) : undefined, known = DASHED_BUS.test(e.name ?? '');
    const usual = !!vote && vote[0] > vote[1] * 1.5;
    const add = (l: Span[], a: number, b: number) => { const q = l[l.length - 1]; if (q && a - q[1] < 8) q[1] = b; else l.push([a, b]); };
    for (let i = 0; i < steps; i++) {
      const f = t.raw((i + 0.5) * ds), box = { minX: f.x - r, minZ: f.z - r, maxX: f.x + r, maxZ: f.z + r };
      const hit = (q: Sample) => {
        const ox = q.x - f.x, oz = q.z - f.z, along = ox * f.dx + oz * f.dz, lat = ox * f.dz - oz * f.dx, dot = q.dx * f.dx + q.dz * f.dz;
        return Math.abs(along) < 7 && Math.abs(lat) < r && Math.abs(dot) > 0.8 && (!e.oneway || dot > 0);
      };
      let k = known ? 1 : 0;
      if (!known) for (const q of this.breakGrid.query(box)) if (hit(q)) { k = q.k; if (k === 1) break; }
      if (!k && this.hatching) {
        let b = 0;
        for (const q of this.cityBus.query(box)) if (hit(q)) { b = q.k; if (b === 1) break; }
        if (b === 1) add(p.breaks, i * ds, (i + 1) * ds); else if (b === 2) add(p.solidBus, i * ds, (i + 1) * ds);
        if (this.denseGrid.query(box).some(hit)) add(p.dense, i * ds, (i + 1) * ds);
        continue;
      }
      if (k === 1 || (k === 0 && usual)) add(p.breaks, i * ds, (i + 1) * ds);
      if (this.denseGrid.query(box).some(hit)) add(p.dense, i * ds, (i + 1) * ds);
    }
    p.breaks = p.breaks.filter(([a, b]) => b - a > 10 || b - a > e.length - 1);
    const side = stretchSide(e);
    if (side === 'east' || side === 'west') {
      p.breaks = sectionSpans(e, (q) => !q.solidBus); p.solidBus = [];
      const solid = side === 'east' ? spanBetween(e, EAST_SOLID[0], EAST_SOLID[1]) : null;
      if (solid) p.breaks = subtract(p.breaks, [solid]);
      const c = side === 'west' ? spanBetween(e, 172, 212) : null;
      p.dense = c ? [c] : [];
    }
  }
  reserve(q: { x: number; y: number; z: number }[], edge: number, box: boolean) {
    const xs = q.map((v) => v.x), zs = q.map((v) => v.z);
    this.keepOut.insert({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }, { ring: q.flatMap((v) => [v.x, v.z]), y: q[0].y, edge, box });
  }
  /** True inside a yellow box or crossing that does not belong to `edge`. */
  reserved(edge: number, x: number, y: number, z: number): boolean {
    for (const k of this.keepOut.cell(x, z)) if ((k.edge !== edge || edge < -1) && Math.abs(k.y - y) < 2 && inRing(k.ring, x, z)) return true;
    return false;
  }
  /** True when a quad sits on asphalt and clear of other boxes and crossings. */
  fits(q: { x: number; y: number; z: number }[], inset: number, edge: number): boolean {
    const cx = q.reduce((s, v) => s + v.x, 0) / q.length, cz = q.reduce((s, v) => s + v.z, 0) / q.length;
    const y = q[0].y;
    const good = (x: number, z: number) => {
      const d = Math.hypot(cx - x, cz - z) || 1, k = Math.min(1, inset / d), px = x + (cx - x) * k, pz = z + (cz - z) * k;
      return asphaltAt(this.city, px, pz, y) !== null && !this.reserved(edge, px, y, pz);
    };
    if (!good(cx, cz)) return false;
    for (let i = 0; i < q.length; i++) {
      const a = q[i], b = q[(i + 1) % q.length], n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2.5));
      for (let k = 0; k < n; k++) if (!good(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) return false;
      if (!good((a.x + cx) / 2, (a.z + cz) / 2)) return false;
    }
    return true;
  }

  /** Surveyed arrows and words refitted to lanes of this edge. */
  marksOn(p: EdgePlan): Mark[] {
    if (!this.markIx) this.fitMarks();
    return this.markIx!.get(p.e.id) ?? [];
  }
  /**
   * Survey rows are often shifted sideways against our centrelines. Arrows at the same station form a row,
   * and each row is matched to a run of lanes as a whole, keeping left-to-right order.
   */
  private fitMarks() {
    const ix = (this.markIx = new Map<number, Mark[]>()), c = this.city;
    const by = new Map<number, { f: Feature; s: number; lat: number; d: Dir }[]>();
    for (const f of this.markFeats) {
      const lvl = Number(f.props?.level ?? 0);
      const dx = f.heading === undefined ? 0 : -Math.sin(f.heading), dz = f.heading === undefined ? 0 : -Math.cos(f.heading);
      let best: { e: RoadEdge; s: number; lat: number; d: Dir; cost: number } | null = null;
      for (const h of c.nearEdges(f.x, f.z, 18, paintable)) {
        const e = paintedEdge(h.edge);
        if (c.innerEdges.has(e.id) || (h.s <= 0.2 || h.s >= e.length - 0.2)) continue;
        if (this.survey && f.at?.edge !== e.id && (lvl > 0 ? e.layer < 1 : e.layer !== 0)) continue;
        const fr = c.at(e.id, h.s), dot = fr.dx * dx + fr.dz * dz;
        if (f.heading !== undefined && Math.abs(dot) < 0.8) continue;
        const d: Dir = f.heading === undefined ? (f.at?.dir === -1 ? -1 : 1) : dot > 0 ? 1 : -1;
        if (!lanesOf(e, d).length) continue;
        const [l0, l1] = laneSpan(e, d), out = Math.max(0, l0 - h.lat, h.lat - l1);
        const cost = out + h.dist * 0.05 + (f.at?.edge === e.id ? -0.5 : 0);
        if (out < 7 && (!best || cost < best.cost)) best = { e, s: h.s, lat: h.lat, d, cost };
      }
      if (!best) continue;
      const key = best.e.id * 2 + (best.d === 1 ? 0 : 1), l = by.get(key) ?? [];
      by.set(key, l); l.push({ f, s: best.s, lat: best.lat, d: best.d });
    }
    for (const [key, list] of by) {
      const e = c.edge(key >> 1), d = list[0].d, n = lanesOf(e, d).length;
      list.sort((a, b) => a.s - b.s);
      const out = ix.get(e.id) ?? [];
      ix.set(e.id, out);
      const isArrow = (f: Feature) => f.kind === 'arrow';
      // lateral offset, from left to right
      const across = (lat: number) => (laneCenter(e, d, 0) - lat) * d / e.laneWidth;
      for (let i = 0; i < list.length; ) {
        let j = i + 1;
        while (j < list.length && list[j].s - list[i].s < 5.5 && isArrow(list[j].f) === isArrow(list[i].f)) j++;
        const row = list.slice(i, j).sort((a, b) => across(a.lat) - across(b.lat)).filter((q, k, all) => k === 0 || (across(q.lat) - across(all[k - 1].lat)) > 0.55);
        i = j;
        const idx: number[] = [0];
        for (let k = 1; k < row.length; k++) idx.push(idx[k - 1] + Math.max(1, Math.round(across(row[k].lat) - across(row[k - 1].lat))));
        while (row.length > n) {
          // drop the end lying farther outside
          if (Math.abs(across(row[0].lat)) > Math.abs(across(row[row.length - 1].lat) - (n - 1))) row.shift(); else row.pop();
        }
        const span = row.length === idx.length ? idx : row.map((_, k) => k);
        const use = span[span.length - 1] < n ? span : row.map((_, k) => k);
        const want = row.reduce((sum, q, k) => sum + across(q.lat) - use[k], 0) / row.length;
        let first = clamp(Math.round(want), 0, n - 1 - use[use.length - 1]);
        if (isArrow(row[0].f) && lanesOf(e, d).some((l) => !l.inferred)) {
          // prefer the alignment that agrees with mapped turn lanes
          let top = -Infinity;
          for (let o = 0; o <= n - 1 - use[use.length - 1]; o++) {
            let sc = -Math.abs(o - want) * 0.8;
            row.forEach((q, k) => { const l = lanesOf(e, d)[o + use[k]]; if (!l.inferred && arrowFor(l.turns) === featureArrow(q.f)) sc += 1; });
            if (sc > top) { top = sc; first = o; }
          }
        }
        // a turn arrow surveyed just before the mapped turn lane opens belongs in that lane
        if (row.length === 1 && isArrow(row[0].f) && d === 1 && e.oneway && e.length - row[0].s < 20) {
          const sym = featureArrow(row[0].f), nx = gainAfter(c, e);
          if (nx && isTurn(sym) && !e.fwd.some((l) => !l.inferred && arrowFor(l.turns) === sym)) {
            const lane = nx.fwd.findIndex((l) => !l.inferred && arrowFor(l.turns) === sym);
            if (lane >= 0) { const o = ix.get(nx.id) ?? []; ix.set(nx.id, o); o.push({ s: Math.min(9, nx.length / 2), dir: 1, lane, lat: laneCenter(nx, 1, lane), sym, text: '' }); continue; }
          }
        }
        const mid = row.reduce((sum, q) => sum + q.s, 0) / row.length;
        const at = e.length > 8 ? clamp(mid + d * 3, 3.6, e.length - 3.6) : mid + d * 3;
        row.forEach((q, k) => {
          const lane = first + use[k];
          if (isArrow(q.f)) out.push({ s: at, dir: d, lane, lat: laneCenter(e, d, lane), sym: featureArrow(q.f), text: '' });
          else if (q.f.props?.subtype !== 'graphic') out.push({ s: q.s, dir: d, lane, lat: laneCenter(e, d, lane), sym: null, text: String(q.f.props?.text ?? '').toUpperCase().trim().replace(/\s*-$/, '-') });
        });
      }
    }
    for (const raw of c.data.edges) {
      const site = PAINT_SITES[raw.geo[0]];
      if (!site || !(site.rows || site.busText !== undefined)) continue;
      const e = paintedEdge(raw), out = (ix.get(e.id) ?? []).filter((m) => m.dir !== 1 || !(site.rows ?? []).some(([s]) => m.sym && Math.abs(m.s - s) < 20));
      ix.set(e.id, out);
      for (const [s, row] of site.rows ?? []) row.forEach((k, lane) => {
        if (k && lane < e.fwd.length) out.push({ s, dir: 1, lane, lat: laneCenter(e, 1, lane), sym: k === 'SLOW' ? null : k, text: k === 'SLOW' ? k : '' });
      });
      if (site.busText !== undefined && !out.some((m) => m.text === 'BUS' && Math.abs(m.s - site.busText!) < 10)) out.push({ s: site.busText, dir: 1, lane: 0, lat: laneCenter(e, 1, 0), sym: null, text: 'BUS' });
    }
  }

  /** Distance from this approach's downstream limit to the next controlled line across plain joints. */
  ahead(p: EdgePlan, a: Approach): { dist: number; app: Approach; plan: EdgePlan } | null {
    if (a.stop !== null) return { dist: 0, app: a, plan: p };
    let dist = 0, q = p, d = a.dir;
    for (let i = 0; i < 4 && dist < 70; i++) {
      const end = q.ends[d === 1 ? 1 : 0], via = end.through ?? end.carry, nx = via ? this.city.edge(via.edge) : end.next;
      if (!nx) return null;
      const nd: Dir = via ? outDir(via) : nx.a === (d === 1 ? q.e.b : q.e.a) ? 1 : -1;
      const np = this.edge(nx.id), na = np?.app.find((x) => x.dir === nd);
      if (!np || !na || (na.lanes.length !== a.lanes.length && !(end.carry && np.app.length === 1))) return null;
      if (na.stop !== null) return { dist: dist + (nd === 1 ? na.stop : nx.length - na.stop), app: na, plan: np };
      dist += nx.length; q = np; d = nd;
    }
    return null;
  }
  /** True when the bus lane carries on past the upstream/downstream end. */
  busContinues(p: EdgePlan, a: Approach, downstream: boolean): boolean {
    const atB = (a.dir === 1) === downstream, end = p.ends[atB ? 1 : 0];
    const via = end.through ?? end.carry, nx = via ? this.city.edge(via.edge) : end.next;
    if (!nx) return false;
    let nd: Dir;
    if (via) nd = downstream ? outDir(via) : inDir(via);
    else nd = (((nx.a === (atB ? p.e.b : p.e.a)) === downstream) ? 1 : -1);
    const na = this.edge(nx.id)?.app.find((x) => x.dir === nd);
    return !!na && na.bus !== 'none' && (downstream || (PAINT_SITES[nx.geo[0]]?.stopZone?.until ?? 0) < nx.length);
  }

  private zigAt(f: Frame, side: number, half: number, r: number) {
    for (const q of (this.survey ? this.zigGrid : this.realZig).query({ minX: f.x - r, minZ: f.z - r, maxX: f.x + r, maxZ: f.z + r })) {
      const ox = q.x - f.x, oz = q.z - f.z, along = ox * f.dx + oz * f.dz, lat = (ox * f.dz - oz * f.dx) * side;
      if (Math.abs(along) < 8 && lat > 0.5 && Math.abs(lat - half) < 4) return q.k;
    }
    return 0;
  }
}

/** A small surveyed box at an unsignalled junction, which is fitted without bending its outline. */
export function wholeBox(b: BoxHint, j: Junction) {
  const r = b.ring;
  if (j.signal >= 0 || !r || r.length < 8) return false;
  let a = 0;
  for (let i = 0; i < r.length; i += 2) { const k = (i + 2) % r.length; a += r[i] * r[k + 1] - r[k] * r[i + 1]; }
  return Math.abs(a) / 2 < 120;
}

/** Smallest oriented rectangle around a ring. */
function oriented(r: number[]): BoxHint | null {
  let best: BoxHint | null = null, area = Infinity;
  const n = r.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], L = Math.hypot(dx, dz);
    if (L < 1) continue;
    const ux = dx / L, uz = dz / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let k = 0; k < n; k += 2) { const a = r[k] * ux + r[k + 1] * uz, b = r[k + 1] * ux - r[k] * uz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const w = a1 - a0, h = b1 - b0;
    if (w * h >= area) continue;
    area = w * h;
    const a = (a0 + a1) / 2, b = (b0 + b1) / 2, ang = Math.atan2(uz, ux);
    best = { x: a * ux - b * uz, z: a * uz + b * ux, len: Math.max(w, h), wid: Math.min(w, h), ang: w >= h ? ang : ang + Math.PI / 2, edge: -1 };
  }
  return best;
}

function bboxOf(t: Track, s: number, l0: number, l1: number) {
  const a = t.pt(s, l0), b = t.pt(s, l1);
  return { minX: Math.min(a.x, b.x) - 1, maxX: Math.max(a.x, b.x) + 1, minZ: Math.min(a.z, b.z) - 1, maxZ: Math.max(a.z, b.z) + 1 };
}

export function projectOn(t: Track, x: number, z: number) {
  const pr = project(t.e.pts, t.e.cum, x, z), f = t.raw(pr.s);
  return { ...pr, dx: f.dx, dz: f.dz };
}

export interface JunctionInfo {
  /** minor arms that yield */
  minor: Set<number>;
  /** arms of the main road that carry on uninterrupted through the junction */
  pass: Map<number, number>;
  pair: [number, number] | null;
  mainHalf: number;
  extent: number;
}

function junctionInfo(c: City, j: Junction): JunctionInfo {
  const arms = j.arms, E = arms.map((a) => c.edge(a.edge));
  let extent = 0; for (const a of arms) extent = Math.max(extent, Math.hypot(a.x - j.x, a.z - j.z));
  const inf: JunctionInfo = { minor: new Set(), pass: new Map(), pair: null, mainHalf: 0, extent };
  if (isMerge(j) || j.kind === 'roundabout') {
    if (j.kind === 'roundabout') arms.forEach((_, i) => { if (!E[i].roundabout) inf.minor.add(i); else inf.mainHalf = Math.max(inf.mainHalf, E[i].width / 2); });
    return inf;
  }
  let best = -1e9;
  const w = (e: RoadEdge) => (paintable(e) ? RANK[e.kind] * 4 + e.width : -20);
  for (let i = 0; i < arms.length; i++) for (let k = i + 1; k < arms.length; k++) {
    if (!paintable(E[i]) || !paintable(E[k])) continue;
    const dev = Math.PI - Math.abs(wrapAngle(arms[i].heading - arms[k].heading));
    if (dev > 0.65) continue;
    const sc = Math.min(w(E[i]), w(E[k])) - dev * 10 + (E[i].name && E[i].name === E[k].name ? 6 : 0);
    if (sc > best) { best = sc; inf.pair = [i, k]; }
  }
  if (!inf.pair) return inf;
  const [i, k] = inf.pair, A = E[i], B = E[k];
  inf.mainHalf = Math.max(A.width, B.width) / 2;
  let strongest = -1e9;
  arms.forEach((_, o) => {
    if (o === i || o === k) return;
    // a twin carriageway running parallel to one of the pair is part of the main road
    const par = Math.min(Math.abs(wrapAngle(arms[o].heading - arms[i].heading)), Math.abs(wrapAngle(arms[o].heading - arms[k].heading)));
    if (par < 0.5 && paintable(E[o]) && E[o].name === A.name && E[o].twin >= 0) { strongest = 1e9; return; }
    strongest = Math.max(strongest, w(E[o]));
    inf.minor.add(o);
  });
  const flow = lanesOf(A, inDir(arms[i])).length === lanesOf(B, outDir(arms[k])).length && lanesOf(B, inDir(arms[k])).length === lanesOf(A, outDir(arms[i])).length;
  const n1 = c.data.nodes[arms[i].atA ? A.a : A.b], n2 = c.data.nodes[arms[k].atA ? B.a : B.b];
  const allService = [...inf.minor].every((o) => !paintable(E[o]));
  // a signal group reaching a tee that only lets traffic leave the main road, with nothing crossing it
  const exitOnly = j.signal >= 0 && j.kind === 'tee' && !A.bwd.length && !B.bwd.length && arms[i].atA !== arms[k].atA && inf.minor.size === 1
    && [...inf.minor].every((o) => RANK[E[o].kind] <= 1 && !lanesOf(E[o], inDir(arms[o])).length)
    && [i, k].every((q) => !(c.crossingsByEdge.get(E[q].id) ?? []).some((x) => x.kind !== 'informal' && (arms[q].atA ? x.at.s : E[q].length - x.at.s) < 25));
  const yields = allService || exitOnly || (j.signal < 0 && strongest < 1e9 && strongest < Math.min(w(A), w(B)) + (inf.minor.size === 1 ? 100 : 0.5));
  if (!yields) { inf.minor.clear(); return inf; }
  // a driveway off a one-way carriageway never interrupts its lanes, whatever the lane count
  const drive = allService && !A.bwd.length && !B.bwd.length && arms[i].atA !== arms[k].atA;
  const fork = [...inf.minor].some((o) => stretchSide(E[o]) === 'slip');
  if ((j.signal < 0 || exitOnly) && !j.inner.length && n1 === n2 && (exitOnly || drive || fork || (flow && Math.abs(A.width - B.width) < 1.2))) { inf.pass.set(i, k); inf.pass.set(k, i); }
  return inf;
}
