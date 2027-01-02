// Assembles the untessellated surface model: convex pieces with a priority per owner.
// The visible surface at any point is the highest-priority piece covering it.
import { evict, lean, onIdle } from '../../../perf/mem/workers/lean';
import type { City } from '../kit/city';
import { cumulative, frames, hash, hashStr, inRing, lerp } from '../kit/geom';
import { KERB_HEIGHT, type Rect, type RoadEdge, type WalkEdge } from '../kit/types';
import { area2, Buckets, hit, inside, ringBox, sampleRing, ST } from './clip';
import { ROAD_BASE, fill, siteCorners } from './corners';
import { GUARDED, guardedAt, laidBand, isCrossover, onApproach, sectionBreaks, sectionOn, stationOf, stretchSide } from '../kit/fullerton-sections';
import { fullertonFit } from '../kit/fullerton';
import { isLayby, ownsLayby } from '../kit/fullerton-layby';
import { laybyRoad, laybyVerge } from './layby';
import { CORNER_SITES, siteSide, type CornerSite, hasNarrowMedian, hasPavedMedian, medianTrim } from './sites';
import { Net, rankOf, newAt, simplify, stripAt, type At, type Strip } from './net';
import { F_BED, F_COVERED, F_TRENCH, K_PAINT, F_AIR, F_CORE, F_DECK, F_UNDER, F_DRIVE, F_FRONT, F_ISLAND, F_MARGIN, F_MEDIAN, F_PATH, F_SOFT, K_NONE, kerb, nextGroup, newSource, quadPiece, type Piece, type Source } from './pieces';
import { baseOut, hasOpenDrain, TRENCH, kerbStyle, roadFlags, roadMat, roadY } from './style';
import { DECKWALK, DIVIDER, M, MARGIN, MEDIAN, NONE, WALK, Verges, PRESTIGE, sideAt, walkMat } from './verge';

export const KEEP_UP = KERB_HEIGHT;
/** residual lip at a dropped kerb */
export const LIP = 0.012;

/** Height above the carriageway for a lift fraction. */
export const raised = (f: number) => LIP + (KEEP_UP - LIP) * f;
/** Raised approaches higher than this above terrain do not count as ground. */
const RAMP_LIMIT = 2.5;

export interface Drop {
  x: number; y: number; z: number; dx: number; dz: number;
  /** half width along the road, flare, ramp depth */
  half: number; flare: number; ramp: number;
  /** kerb distances left and right of the centreline */
  kl: number; kr: number;
  /** reach beyond each kerb */
  rl: number; rr: number;
  edge: number;
  s: number;
  tactile: boolean;
  drive: boolean;
  /** the right-hand side crosses a narrow median at road level */
  through: boolean;
  b: Rect;
  /** a ramp fitted to one corner: only the left side applies and carries its own tactile paving */
  fitted?: boolean;
}

/** A photographed corner resolved onto the generated kerb return. */
export interface FittedCorner { q: CornerSite; side: number; main: number; y: number; curve: number[] }

interface Face { ring: number[]; box: Rect; road: boolean; edge: number; edges: number[]; area: number }

export class Model {
  readonly net: Net;
  readonly verges: Verges;
  private roadSrc = new Map<number, Source>();
  private vergeSrc = new Map<number, Source>();
  private siteSrc = new Map<number, Source>();
  private faceSrc = new Map<number, Source>();
  private walkSrc = new Map<number, Source>();
  readonly drops: Drop[] = [];
  readonly fitted: FittedCorner[] = [];
  /** bus and taxi stops: boarding pads on one side */
  private pads = new Map<number, { s: number; sg: number; out: number; half: number }[]>();
  readonly dropIx = new Buckets<Drop>(32);
  private dropsByEdge = new Map<number, Drop[]>();
  readonly faces: Face[] = [];
  private faceIx = new Buckets<number>(128);
  private siteOf: Int32Array;
  private sites: { nodes: number[]; j: number }[] = [];
  private siteIx = new Buckets<number>(128);
  private walkIx = new Buckets<number>(128);
  private cells = new Map<number, Piece[]>();
  private levels = new Map<number, Piece[]>();
  private lastKey = NaN;
  private last: Piece[] = EMPTY;

  constructor(readonly city: City) {
    this.net = new Net(city);
    this.verges = new Verges(this.net);
    const d = city.data;
    this.siteOf = new Int32Array(d.nodes.length).fill(-1);
    const add = (nodes: number[], j: number) => {
      const i = this.sites.length; this.sites.push({ nodes, j });
      const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
      for (const n of nodes) { this.siteOf[n] = i; const N = d.nodes[n]; b.minX = Math.min(b.minX, N.x); b.maxX = Math.max(b.maxX, N.x); b.minZ = Math.min(b.minZ, N.z); b.maxZ = Math.max(b.maxZ, N.z); }
      this.siteIx.add(b, i, 75);
    };
    for (const j of d.junctions) if (j.nodes.length) add(j.nodes, j.id);
    for (const n of d.nodes) {
      const o = this.net.out[n.id];
      if (this.siteOf[n.id] >= 0 || o.length < 2) continue;
      if (o.length === 2 && Math.cos(this.net.ang[o[0]] - this.net.ang[o[1]]) < -0.6 && o[0] >> 1 !== o[1] >> 1) continue;
      add([n.id], -1);
    }
    this.findFaces();
    this.findDrops();
    for (const k of ['busStop', 'taxiStand', 'pickupBay']) for (const f of this.city.featureKinds.get(k) ?? []) {
      if (!f.at) continue;
      const e = d.edges[f.at.edge];
      if (!e || e.grade !== 'ground') continue;
      const l = this.pads.get(e.id) ?? []; this.pads.set(e.id, l);
      l.push({ s: f.at.s, sg: f.at.lat >= 0 ? 1 : -1, out: Math.abs(f.at.lat) - e.width / 2, half: k === 'busStop' ? 6 : 3.5 });
    }
    for (const w of d.walks) if (w.owner === 'surface' && w.pts.length >= 6) this.walkIx.add(box3(w.pts), w.id, w.width);
    onIdle(() => this.release());
  }

  /** Drop everything that is generated again on demand. */
  private release() {
    for (const m of [this.siteRoad, this.roadSrc, this.vergeSrc, this.siteSrc, this.faceSrc, this.walkSrc, this.cells, this.levels, this.asph]) m.clear();
    this.lastKey = this.asphKey = NaN; this.last = this.asphLast = EMPTY;
    this.verges.cache.length = 0; this.net.strips.length = 0;
  }

  // ---------- faces of the road graph
  private findFaces() {
    const net = this.net, d = this.city.data, seen = new Uint8Array(d.edges.length * 2);
    const pos = new Int32Array(d.edges.length * 2);
    for (const o of net.out) o.forEach((h, i) => (pos[h] = i));
    for (let h0 = 0; h0 < seen.length; h0++) {
      if (seen[h0]) continue;
      let h = h0, per = 0;
      const loop: number[] = [];
      while (!seen[h]) {
        seen[h] = 1; loop.push(h);
        const e = net.endEdge(h); per += e.length;
        const back = h ^ 1, o = net.out[h & 1 ? e.a : e.b];
        h = o[(pos[back] + o.length - 1) % o.length];
      }
      if (h !== h0 || per > 420 || loop.length < 2) continue;
      const ring: number[] = [], ids: number[] = [];
      let wsum = 0;
      loop.forEach((q) => {
        const e = net.endEdge(q), m = e.cum.length; ids.push(e.id); wsum += (e.width / 2) * e.length;
        for (let k = 0; k < m - 1; k++) { const i = (q & 1 ? m - 1 - k : k) * 3; ring.push(e.pts[i], e.pts[i + 2]); }
      });
      const a = area2(ring);
      if (a <= 1) continue;
      const es = ids.map((i) => d.edges[i]), hw = wsum / per;
      const free = a - per * hw + Math.PI * hw * hw * 0.8;
      let lo = Infinity, hi = -Infinity;
      for (const e of es) for (let i = 1; i < e.pts.length; i += 3) { lo = Math.min(lo, e.pts[i]); hi = Math.max(hi, e.pts[i]); }
      if (hi - lo > 4) continue;
      const inner = ids.every((i) => this.city.innerEdges.has(i));
      if (es.some(isLayby)) continue;
      const service = es.some((e) => rankOf(e) === 0);
      const slip = es.some((e) => e.slip || e.link || e.roundabout || (e.oneway && e.length < 70));
      let road: boolean;
      if (inner || (free < (service ? 15 : 40) && a < 1500)) road = true;
      else if (service) { if (free > 150) continue; road = false; }
      else if (free < (slip ? 1400 : 350) || es.some((e) => e.roundabout) && a < 2500) road = false;
      else continue;
      const box = ringBox(ring, 2);
      if (!road) {
        let cx = 0, cz = 0; for (let i = 0; i < ring.length; i += 2) { cx += ring[i]; cz += ring[i + 1]; }
        cx /= ring.length / 2; cz /= ring.length / 2;
        if (this.city.buildingAt(cx, cz) || this.city.buildingsIn(box).some((b) => inRing(ring, b.ring[0], b.ring[1]))) continue;
      }
      const top = es.reduce((p, q) => (rankOf(q) > rankOf(p) ? q : p));
      this.faceIx.add(box, this.faces.length);
      this.faces.push({ ring, box, road, edge: top.id, edges: ids, area: free });
    }
  }

  // ---------- dropped kerbs
  private findDrops() {
    const d = this.city.data, at = newAt();
    for (const c of d.crossings) {
      const e0 = d.edges[c.at.edge];
      if (!e0 || e0.kind === 'motorway' || e0.cum.length < 2) continue;
      if (c.kind !== 'informal' && (this.city.crossingsByEdge.get(e0.id) ?? []).some((o) => o !== c && o.kind !== 'informal' && c.at.s - o.at.s <= 5 && (o.at.s < c.at.s || (o.at.s === c.at.s && o.id < c.id)))) continue;
      const st = this.net.strip(c.at.edge);
      // stay exactly where the paint for this crossing goes
      this.addDrop(st, c.at.s, Math.max(2.4, c.width) / 2, 1.0, 1.8, 6, false, c.kind !== 'informal', at);
    }
    // driveway crossings: service roads joining public roads
    for (const e of d.edges) {
      if (rankOf(e) !== 0 || this.crossover(e) || isLayby(e)) continue;
      for (const end of [0, 1]) {
        const node = end ? e.b : e.a, o = this.net.out[node];
        if (o.length < 3) continue;
        const main = o.map((h) => d.edges[h >> 1]).filter((q) => rankOf(q) >= 1).sort((p, q) => q.width - p.width)[0];
        if (!main || main.grade !== 'ground') continue;
        const st = this.net.strip(e.id), L = st.s[st.n - 1], off = main.width / 2;
        if (L < off + 2) continue;
        this.addDrop(st, end ? L - off - 2 : off + 2, 2.6, 1.2, 1.5, 7, true, false, at);
      }
    }
    for (const q of CORNER_SITES) {
      const A = d.edges.find((e) => e.geo[0] === q.side), B = d.edges.find((e) => e.geo[0] === q.main);
      if (!A || !B) continue;
      const node = A.a === B.a || A.a === B.b ? A.a : A.b, i = this.siteOf[node];
      const k = i < 0 ? undefined : this.site(i, true).corners?.find((c) => (c.edgeA === A.id && c.edgeB === B.id) || (c.edgeA === B.id && c.edgeB === A.id));
      if (!k) continue;
      const c = k.curve, n = c.length / 2, mid = (n >> 1) * 2;
      // the ramp spans the chord of the return, its left side facing the footway
      let dx = c[2 * n - 2] - c[0], dz = c[2 * n - 1] - c[1]; const len = Math.hypot(dx, dz); dx /= len; dz /= len;
      const mx = c[mid], mz = c[mid + 1];
      if ((k.cx - mx) * dz - (k.cz - mz) * dx > 0) { dx = -dx; dz = -dz; }
      const half = len / 2 - 1.1, flare = 1.1, ramp = 1.8, kl = 1.1, R = half + flare + ramp + kl + 1;
      const dr: Drop = { x: mx, y: k.y, z: mz, dx, dz, half, flare, ramp, kl, kr: 0, rl: 8, rr: 0, edge: A.id, s: -100, tactile: false, drive: false, through: false, fitted: true,
        b: { minX: mx - R, minZ: mz - R, maxX: mx + R, maxZ: mz + R } };
      this.drops.push(dr); this.dropIx.add(dr.b, dr);
      this.fitted.push({ q, side: A.id, main: B.id, y: k.y, curve: c });
    }
  }

  /** Distance from a junction end before the carriageway leaves the crossing roads. */
  clearAt(st: Strip, atB: boolean): number {
    const h = st.id * 2 + (atB ? 1 : 0), o = this.net.out[atB ? st.e.b : st.e.a];
    let c = 0;
    for (const q of o) {
      if (q >> 1 === st.id) continue;
      const e = this.net.endEdge(q);
      if (rankOf(e) === 0 && st.rank > 0) continue;
      const sn = Math.abs(Math.sin(this.net.ang[q] - this.net.ang[h]));
      if (sn < 0.5) continue;
      c = Math.max(c, e.width / 2 / Math.max(sn, 0.7));
    }
    return c;
  }

  private addDrop(st: Strip, s: number, half: number, flare: number, ramp: number, reach: number, drive: boolean, tactile: boolean, at: At) {
    stripAt(st, s, at);
    const R = half + flare + at.h + reach + 1;
    const dr: Drop = { x: at.x, y: at.y, z: at.z, dx: at.dx, dz: at.dz, half, flare, ramp, kl: at.h, kr: at.h, rl: reach, rr: reach, edge: st.id, s, tactile, drive, through: false,
      b: { minX: at.x - R, minZ: at.z - R, maxX: at.x + R, maxZ: at.z + R } };
    // narrow medians are crossed at road level
    if (!drive && st.e.oneway && st.e.twin >= 0 && st.e.median < 3.5) { dr.through = true; dr.rr = st.e.median + 0.3; }
    this.drops.push(dr); this.dropIx.add(dr.b, dr);
    const l = this.dropsByEdge.get(st.id); if (l) l.push(dr); else this.dropsByEdge.set(st.id, [dr]);
  }

  /** Fraction of full kerb height at a point (1 = raised). */
  lift(x: number, z: number, y: number, list?: Drop[]): number {
    const c = list ?? this.dropIx.at(x, z);
    if (!c) return 1;
    let f = 1;
    for (let i = 0; i < c.length; i++) {
      const d = c[i];
      if (Math.abs(d.y - y) > 2.5) continue;
      const px = x - d.x, pz = z - d.z;
      const u = Math.abs(px * d.dx + pz * d.dz) - d.half;
      if (u >= d.flare) continue;
      const l = px * d.dz - pz * d.dx, v = l > 0 ? l - d.kl : -l - d.kr;
      if (v > (l > 0 ? d.rl : d.rr) || (d.fitted && l < -0.5)) continue;
      const through = l < 0 && d.through;
      if (!through && v >= d.ramp) continue;
      const a = u > 0 ? u / d.flare : 0, b = v > 0 && !through ? v / d.ramp : 0;
      const k = Math.max(a, b);
      if (k < f) f = k;
    }
    return f;
  }

  private near<T>(ix: Buckets<T>, b: Rect): T[] {
    const out = new Set<T>(), s = ix.size;
    for (let i = Math.floor(b.minX / s); i <= Math.floor(b.maxX / s); i++)
      for (let j = Math.floor(b.minZ / s); j <= Math.floor(b.maxZ / s); j++) { const c = ix.cells.get(ix.key(i, j)); if (c) for (const v of c) out.add(v); }
    return [...out];
  }
  dropsIn(b: Rect) { return this.near(this.dropIx, b); }
  /** True beside a bus or taxi boarding pad. */
  nearPad(edge: number, s: number, sg: number) { return !!this.pads.get(edge)?.some((p) => p.sg === sg && Math.abs(p.s - s) < p.half + 4); }
  dropsOf(edge: number): readonly Drop[] { return this.dropsByEdge.get(edge) ?? []; }

  road(id: number): Source {
    let src = this.roadSrc.get(id);
    if (src) return src;
    src = newSource(); this.roadSrc.set(id, src);
    if (isLayby(this.city.data.edges[id])) { if (ownsLayby(this.city.data.edges[id])) laybyRoad(this.net, src, id); return src; }
    const st = this.net.strip(id), e = st.e, net = this.net, mat = roadMat(e), f = roadFlags(e), prio = ROAD_BASE + st.prio, grp = nextGroup();
    const P = (i: number, l: number) => { const x = st.x[i] + st.lx[i] * l, z = st.z[i] + st.lz[i] * l; return [x, z, roadY(net, st, x, z, st.y[i]), l, st.s[i], l, st.h[i] - Math.abs(l)]; };
    const cols = st.sloped ? [-1, 0, 1] : [-1, 1];
    const rows = Array.from({ length: st.n }, (_, i) => cols.map((c) => P(i, c * st.h[i])));
    const L = st.s[st.n - 1];
    const stretch = stretchSide(e);
    // a narrowed median: both kerbs move out and asphalt fills the difference
    let trim: number[] | null = null;
    if (hasNarrowMedian(e)) {
      const sd = this.verges.get(id).sides[1];
      const open = (atB: boolean) => !this.net.out[atB ? e.b : e.a].some((h) => h >> 1 !== id && hasNarrowMedian(this.net.endEdge(h)));
      const fa = open(false), fb = open(true);
      trim = Array.from(st.s, (s) => {
        const c = sideAt(sd, s), w = c.kind === MEDIAN ? medianTrim(c.gap) : 0;
        return Math.min(w, fa ? s * 0.08 : 9, fb ? (L - s) * 0.08 : 9);
      });
    }
    const ca = this.hardEnd(st, false), cb = this.hardEnd(st, true);
    const dw = st.rank === 0 && e.grade === 'ground' && !this.crossover(e);
    const driveA = dw && this.joinsPublic(e.a) ? this.clearAt(st, false) : -1, driveB = dw && this.joinsPublic(e.b) ? this.clearAt(st, true) : -1;
    for (let i = 0; i + 1 < st.n; i++) {
      const mid = (st.s[i] + st.s[i + 1]) / 2;
      const drive = (driveA >= 0 && mid < driveA + 3) || (driveB >= 0 && L - mid < driveB + 3);
      for (let c = 0; c + 1 < cols.length; c++) quadPiece(src, [...rows[i][c], ...rows[i + 1][c], ...rows[i + 1][c + 1], ...rows[i][c + 1]], prio, drive ? M.concreteWeathered : mat, true, id, grp, drive ? f | F_DRIVE : f);
      const nearJ = (ca >= 0 && mid < ca + 14) || (cb >= 0 && L - mid < cb + 14);
      for (const sg of [1, -1]) {
        const c = sg > 0 ? cols.length - 1 : 0;
        if (trim && sg < 0 && (trim[i] > 0 || trim[i + 1] > 0)) {
          const A = P(i, -st.h[i] - trim[i]), B = P(i + 1, -st.h[i + 1] - trim[i + 1]);
          quadPiece(src, [...A, ...B, ...rows[i + 1][0], ...rows[i][0]], prio, mat, true, id, grp, f);
          kerb(src, A, B, [-st.lx[i], -st.lz[i]], [-st.lx[i + 1], -st.lz[i + 1]], st.s[i], grp, prio, id, kerbStyle(e, nearJ, sg));
          continue;
        }
        if (stretch && sg > 0) {
          const cuts = [st.s[i], ...sectionBreaks(e).filter((s) => s > st.s[i] + 0.2 && s < st.s[i + 1] - 0.2).sort((a, b) => a - b), st.s[i + 1]];
          const A = rows[i][c], B = rows[i + 1][c], t = (s: number) => (s - st.s[i]) / (st.s[i + 1] - st.s[i] || 1);
          const Q = (s: number) => A.map((v, k) => lerp(v, B[k], t(s))), O = (s: number) => [lerp(st.lx[i], st.lx[i + 1], t(s)), lerp(st.lz[i], st.lz[i + 1], t(s))];
          for (let k = 0; k + 1 < cuts.length; k++) kerb(src, Q(cuts[k]), Q(cuts[k + 1]), O(cuts[k]), O(cuts[k + 1]), cuts[k], grp, prio, id, sectionOn(e, (cuts[k] + cuts[k + 1]) / 2)!.striped ? K_PAINT : 0);
          continue;
        }
        if (stretch || isCrossover(e)) { kerb(src, rows[i][c], rows[i + 1][c], [st.lx[i] * sg, st.lz[i] * sg], [st.lx[i + 1] * sg, st.lz[i + 1] * sg], st.s[i], grp, prio, id, K_PAINT); continue; }
        kerb(src, rows[i][c], rows[i + 1][c], [st.lx[i] * sg, st.lz[i] * sg], [st.lx[i + 1] * sg, st.lz[i + 1] * sg], st.s[i], grp, prio, id, st.rank === 0 ? K_NONE : siteSide(e, sg) ? 0 : kerbStyle(e, nearJ, sg));
      }
    }
    // dead ends
    for (const end of [0, 1]) {
      if (end ? st.linkB : st.linkA) continue;
      if (this.city.data.nodes[end ? e.b : e.a].boundary || st.rank === 0 || e.grade === 'tunnel') continue;
      const i = end ? st.n - 1 : 0, a = stripAt(st, end ? L - 0.1 : 0.1), k = end ? 1 : -1, o = [a.dx * k, a.dz * k];
      for (let c = 0; c + 1 < cols.length; c++) kerb(src, rows[i][c], rows[i][c + 1], o, o, 0, grp, prio, id, kerbStyle(e, false));
    }
    return src;
  }

  /** Short link between two public carriageways, such as a gap in a median. */
  private crossover(e: RoadEdge) { return e.length < 40 && this.joinsPublic(e.a) && this.joinsPublic(e.b); }
  private junctionful(n: number) { return this.net.out[n].filter((h) => rankOf(this.net.endEdge(h)) > 0).length > 2; }
  private joinsPublic(n: number) { const o = this.net.out[n]; return o.length > 2 && o.some((h) => rankOf(this.net.endEdge(h)) > 0); }

  /** Stations along a strip, split at dropped-kerb breakpoints. */
  private stations(st: Strip, extra: number[] = []): number[] {
    const L = st.s[st.n - 1], add = [...extra];
    for (const d of this.dropsByEdge.get(st.id) ?? []) if (!d.drive) for (const o of [d.half + d.flare + 1.2, d.half + d.flare, d.half]) add.push(d.s - o, d.s + o);
    if (!add.length) return Array.from(st.s);
    const base = Array.from(st.s), out: number[] = [];
    const ins = add.filter((s) => s > 0.3 && s < L - 0.3).sort((a, b) => a - b);
    let k = 0;
    for (let i = 0; i < base.length; i++) {
      out.push(base[i]);
      while (k < ins.length && ins[k] < (base[i + 1] ?? -1)) { if (ins[k] - out[out.length - 1] > 0.3 && base[i + 1] - ins[k] > 0.3) out.push(ins[k]); k++; }
    }
    return out;
  }

  vergeSource(id: number): Source {
    let src = this.vergeSrc.get(id);
    if (src) return src;
    src = newSource(); this.vergeSrc.set(id, src);
    if (isLayby(this.city.data.edges[id])) { if (ownsLayby(this.city.data.edges[id])) laybyVerge(this.net, src); return src; }
    const v = this.verges.get(id), st = v.st, e = st.e, L = st.s[st.n - 1], city = this.city;
    if (v.maxO <= 0) return src;
    const f0 = roadFlags(e), drops = this.dropsByEdge.get(id) ?? [];
    // slab-covered roadside drain beside the kerb on some streets
    const covered = e.grade === 'ground' && st.rank >= 2 && st.rank <= 4 && !!e.name && hash(hashStr(e.name), 41) < 0.3 && !PRESTIGE.test(e.name);
    const trench = hasOpenDrain(e);
    for (const sd of v.sides) {
      const approach = sd.sg === 1 && onApproach(e) && !!fullertonFit(city.data);
      const extra: number[] = sectionBreaks(e);
      if (approach) for (const [a, b] of GUARDED) extra.push(stationOf(e, a), stationOf(e, b));
      for (let i = 0; i + 1 < sd.n; i++) {
        const ch = sd.kind[i] !== sd.kind[i + 1] || (sd.g[i] > 0) !== (sd.g[i + 1] > 0);
        if (ch) extra.push((sd.s[i] + sd.s[i + 1]) / 2);
        if (sd.front[i] || sd.front[i + 1] || ch || (stretchSide(e) && Math.abs(sd.o[i] - sd.o[i + 1]) > 0.05) || sd.kind[i] === MEDIAN || sd.kind[i + 1] === MEDIAN || Math.abs(sd.o[i] - sd.o[i + 1]) > 0.6) extra.push(sd.s[i + 1]);
      }
      // bridge approaches over land carry a narrow planter inside the given walkway width
      const grp = nextGroup(), sg = sd.sg, pads = (this.pads.get(id) ?? []).filter((p) => p.sg === sg);
      const site = siteSide(e, sg);
      if (site) extra.push(...(site.main ? [site.q.mainBed] : site.q.sideBed));
      for (const p of pads) extra.push(p.s - p.half, p.s + p.half);
      const ca = this.hardEnd(st, false), cb = this.hardEnd(st, true);
      if (trench) { if (ca >= 0) extra.push(ca + 6); if (cb >= 0) extra.push(L - cb - 6); }
      if (ca >= 0) extra.push(ca + 3, ca + 3.5); if (cb >= 0) extra.push(L - cb - 3, L - cb - 3.5);
      if (sd.kind.includes(MEDIAN) || sd.kind.includes(DIVIDER)) for (let s = 2.5; s < L; s += 2.5) extra.push(s);
      const ss = this.stations(st, extra);
      const ats = ss.map((s) => stripAt(st, s));
      const land = e.grade === 'elevated' && /^(Esplanade Drive|Bayfront Avenue)$/.test(e.name ?? '') ? overLand(city, ats) : null;
      const ys = ats.map((a) => roadY(this.net, st, a.x + a.lx * a.h * sg, a.z + a.lz * a.h * sg, a.y));
      // inner-bend limit: do not let the outer edge run backwards
      const lim0 = ats.map((a, i) => {
        let m = 40;
        for (const j of [i - 1, i + 1]) {
          if (j < 0 || j >= ats.length) continue;
          const b = ats[j], [p, q] = j < i ? [b, a] : [a, b];
          // closing rate of the two lateral rays
          const ex = q.x - p.x, ez = q.z - p.z, len = Math.hypot(ex, ez) || 1;
          const rate = (((p.lx - q.lx) * ex + (p.lz - q.lz) * ez) / len) * sg;
          if (rate > 1e-4) m = Math.min(m, (0.9 * len) / rate - a.h);
        }
        return Math.max(0.3, m);
      });
      // taper into tight limits rather than stepping
      const lim = lim0.slice();
      for (let i = 1; i < lim.length; i++) lim[i] = Math.min(lim[i], lim[i - 1] + (ss[i] - ss[i - 1]) * 0.8);
      for (let i = lim.length - 2; i >= 0; i--) lim[i] = Math.min(lim[i], lim[i + 1] + (ss[i + 1] - ss[i]) * 0.8);
      const vtx = (i: number, o: number) => {
        const a = ats[i], kx = a.x + a.lx * a.h * sg, kz = a.z + a.lz * a.h * sg;
        const x = kx + a.lx * sg * o, z = kz + a.lz * sg * o;
        return [x, z, baseOut(city, st, ys[i], kx, kz, x, z, o), o, ss[i] * sg, a.h + o, o];
      };
      const cacheA = sideAt(sd, 0), cacheB = sideAt(sd, 0);
      for (let i = 0; i + 1 < ss.length; i++) {
        const mid = (ss[i] + ss[i + 1]) / 2, c = sideAt(sd, mid);
        if (c.kind === NONE) continue;
        const A = sideAt(sd, Math.min(mid, ss[i] + 0.05), cacheA), B = sideAt(sd, Math.max(mid, ss[i + 1] - 0.05), cacheB);
        // medians span the whole gap so a single owner decides their look
        const full = c.kind === MEDIAN || c.kind === DIVIDER ? 2 : 1;
        const fit = c.kind === WALK && sg > 0 ? sectionOn(e, mid) : null;
        const pad = c.kind === WALK && !fit ? pads.find((p) => Math.abs(p.s - mid) < p.half) : undefined;
        let oa = Math.min((A.kind === c.kind ? A.o : c.o) * full, lim[i]), ob = Math.min((B.kind === c.kind ? B.o : c.o) * full, lim[i + 1]);
        if (pad && !c.front) { const w = Math.min(8, Math.max(4, pad.out + 1.2)); oa = Math.max(oa, Math.min(w, lim[i])); ob = Math.max(ob, Math.min(w, lim[i + 1])); }
        if (full === 2) {
          // reach well into the facing carriageway so curvature leaves no slit; clipping trims it
          oa = (A.kind === c.kind ? A.gap : c.gap) + 1.5; ob = (B.kind === c.kind ? B.gap : c.gap) + 1.5;
          [oa, ob] = [Math.min(oa, lim0[i] + 3, ob + 3), Math.min(ob, lim0[i + 1] + 3, oa + 3)];
        }
        const band = (a0: number, b0: number, a1: number, b1: number, mat: number, prio: number, f: number) => {
          if (a1 - a0 < 0.02 && b1 - b0 < 0.02) return;
          const p1 = vtx(i + 1, b1), p0 = vtx(i, a1);
          if (full === 2 && st.sloped) for (const [p, g] of [[p1, B.gap || c.gap], [p0, A.gap || c.gap]] as [number[], number][]) {
            // meet the opposite carriageway at its own level
            const a = ats[p === p0 ? i : i + 1], l = sg * (a.h + g + 0.3);
            p[2] = this.net.height(a.x + a.lx * l, a.z + a.lz * l, p[2]);
          }
          quadPiece(src!, [...vtx(i, a0), ...vtx(i + 1, b0), ...p1, ...p0], prio, mat, false, id, grp, f0 | f);
        };
        const pr = st.prio;
        if (approach && (c.kind === WALK || c.kind === DECKWALK)) {
          const q = guardedAt(ats[i].x + (ats[i + 1].x - ats[i].x) / 2, ats[i].z + (ats[i + 1].z - ats[i].z) / 2);
          // the ramp keeps its given walkway width, so its bed is narrower
          const g = q ? Math.min(q[2], c.kind === DECKWALK ? 1.5 : 9, Math.min(oa, ob) - 1) : 0;
          if (g > 0) band(0, 0, g, g, M.grass, 1000 + pr, F_SOFT);
          band(Math.max(0, g), Math.max(0, g), oa, ob, M.granite, 2000 + pr, c.front ? F_FRONT : 0);
          continue;
        }
        switch (c.kind) {
          case WALK: {
            const f = c.front ? F_FRONT : 0;
            if (fit) {
              const g = c.g > 0 ? Math.min(fit.bed, oa, ob) : 0, sl = Math.min(fit.slabs, oa, ob);
              if (g > 0) band(0, 0, g, g, v.bed, 1000 + pr, f | F_SOFT);
              if (sl > 0) band(0, 0, sl, sl, M.concrete, 2000 + pr, f | F_BED);
              const laid = laidBand(stretchSide(e)!, fit);
              if (laid && (sl > 0 || g > 0)) {
                // bedding for the modelled granite paving
                const pa = Math.min(laid[1], oa), pb = Math.min(laid[1], ob);
                band(g + sl, g + sl, pa, pb, v.mat, 2000 + pr, f | F_BED);
                band(pa, pb, oa, ob, v.mat, 2000 + pr, f);
              } else band(g + sl, g + sl, oa, ob, v.mat, 2000 + pr, f);
              break;
            }
            const nearDrop = drops.some((d) => !d.drive && Math.abs(d.s - mid) < d.half + d.flare + 1.2);
            let ga = c.g > 0 ? Math.min(A.g > 0 ? A.g : c.g, oa) : 0, gb = c.g > 0 ? Math.min(B.g > 0 ? B.g : c.g, ob) : 0;
            if (pad || nearDrop || (ca >= 0 && mid < ca + 3) || (cb >= 0 && L - mid < cb + 3)) ga = gb = 0;
            if (site) {
              const q = site.q;
              if (site.main) ga = gb = mid < q.mainBed ? 0 : Math.max(c.g, 1.8);
              else ga = gb = mid > q.sideBed[0] && mid < q.sideBed[1] ? q.sideDepth : 0;
              if (ga > 0) band(0, 0, ga, gb, M.foliageSoil, 1000 + pr, f | F_SOFT);
              band(ga, gb, oa, ob, v.mat, 2000 + pr, f);
              break;
            }
            const dr = ga > 1.6 && gb > 1.6 && covered ? 0.75 : 0;
            if (dr) band(0, 0, dr, dr, M.concrete, 1000 + pr, f | F_COVERED);
            if (trench && !pad && !nearDrop && Math.min(oa, ob) >= 2.4 && !(ca >= 0 && mid < ca + 6) && !(cb >= 0 && L - mid < cb + 6)) {
              const lip = TRENCH[1] + 0.15, soft = Math.min(ga, gb) > lip + 0.6;
              band(0, 0, TRENCH[0], TRENCH[0], M.concrete, 1000 + pr, f);
              band(TRENCH[0], TRENCH[0], TRENCH[1], TRENCH[1], M.concreteWeathered, 1000 + pr, f | F_TRENCH);
              if (soft) { band(TRENCH[1], TRENCH[1], lip, lip, M.concrete, 1000 + pr, f); band(lip, lip, ga, gb, v.bed, 1000 + pr, f | F_SOFT); band(ga, gb, oa, ob, v.mat, 2000 + pr, f); }
              else band(TRENCH[1], TRENCH[1], oa, ob, v.mat, 2000 + pr, f);
              break;
            }
            if (ga > 0) band(dr, dr, ga, gb, v.bed, 1000 + pr, f | F_SOFT);
            band(ga, gb, oa, ob, v.mat, 2000 + pr, f);
            break;
          }
          case MEDIAN: {
            const nearDrop = drops.some((d) => !d.drive && Math.abs(d.s - mid) < d.half + d.flare + 1.2);
            const hard = hasPavedMedian(e) || nearDrop || c.gap < 1.3 || (ca >= 0 && mid < ca + 3.5) || (cb >= 0 && L - mid < cb + 3.5);
            if (!hard && hasNarrowMedian(e)) { band(0, 0, oa, ob, M.foliageSoil, 3000 + pr, F_MEDIAN | F_SOFT); break; }
            band(0, 0, oa, ob, hard ? M.concrete : rankOf(e) >= 3 && rankOf(e) <= 5 && c.gap < 6 && e.name !== 'Fullerton Road' ? M.foliageSoil : M.grass, 3000 + pr, F_MEDIAN | (hard ? 0 : F_SOFT));
            break;
          }
          case DIVIDER: band(0, 0, oa, ob, M.concrete, 3000 + pr, F_MEDIAN); break;
          case MARGIN: band(0, 0, oa, ob, M.concreteWeathered, 500 + pr, F_MARGIN); break;
          case DECKWALK: if (land?.[i] && land[i + 1] && oa > 1.9) { band(0, 0, 0.9, 0.9, v.bed, 1000 + pr, F_SOFT); band(0.9, 0.9, oa, ob, M.granite, 2000 + pr, 0); }
            else band(0, 0, oa, ob, M.concrete, 2000 + pr, 0);
            break;
        }
      }
    }
    return src;
  }

  private hardEnd(st: Strip, atB: boolean) {
    const n = atB ? st.e.b : st.e.a;
    if (!this.junctionful(n) || this.net.out[n].some((h) => isCrossover(this.net.endEdge(h)))) return -1;
    return this.clearAt(st, atB);
  }

  private siteRoad = new Map<number, Source>();
  site(i: number, roadOnly = false): Source {
    let src = this.siteSrc.get(i) ?? (roadOnly ? this.siteRoad.get(i) : undefined);
    if (src) return src;
    src = newSource(); src.roadOnly = roadOnly; (roadOnly ? this.siteRoad : this.siteSrc).set(i, src);
    const s = this.sites[i];
    siteCorners(this.net, this.verges, s.nodes, s.j >= 0 ? this.city.data.junctions[s.j] : null, src);
    // distinct priorities per group, in build order within the site, so no two groups tie
    const g0 = src.pieces[0]?.grp ?? 0;
    for (const p of src.pieces) p.prio += (i % 97) * 1e-4 + (p.grp - g0) * 1e-7;
    return src;
  }

  private face(i: number): Source {
    let src = this.faceSrc.get(i);
    if (src) return src;
    src = newSource(); this.faceSrc.set(i, src);
    const F = this.faces[i], st = this.net.strip(F.edge), es = F.edges.map((k) => this.city.data.edges[k]);
    const sloped = es.some((e) => this.net.strip(e.id).sloped);
    const level = (x: number, z: number) => {
      let sw = 0, sy = 0;
      for (const e of es) for (let k = 0; k < e.pts.length; k += 3) { const w = 1 / ((e.pts[k] - x) ** 2 + (e.pts[k + 2] - z) ** 2 + 1); sw += w; sy += w * e.pts[k + 1]; }
      return sloped ? this.net.height(x, z, sy / sw) : sy / sw;
    };
    const f = roadFlags(st.e);
    if (F.road) fill(src, F.ring, sloped, level, ROAD_BASE - 600 + i * 1e-3, roadMat(st.e), true, st.id, f | F_CORE, 0);
    else {
      const deck = st.e.grade === 'elevated' || st.e.grade === 'tunnel' || st.e.grade === 'trench';
      const soft = !deck && F.area > 70;
      fill(src, F.ring, sloped, level, 100 + i * 1e-3, soft ? (F.area > 300 ? M.grass : M.foliageSoil) : M.concrete, false, st.id, f | F_ISLAND | (soft ? F_SOFT : 0), 3);
    }
    return src;
  }

  private walk(i: number): Source {
    let src = this.walkSrc.get(i);
    if (src) return src;
    src = newSource(); this.walkSrc.set(i, src);
    const w: WalkEdge = this.city.data.walks[i], cum = cumulative(w.pts);
    const p3: number[] = [], c3: number[] = [];
    const keepI = simplify(w.pts, cum, 0.1, 0.05);
    keepI.forEach((k, n) => {
      if (n) { const a = keepI[n - 1], m = Math.ceil((cum[k] - cum[a]) / 12); for (let q = 1; q < m; q++) { const t = q / m; p3.push(lerp(w.pts[a * 3], w.pts[k * 3], t), lerp(w.pts[a * 3 + 1], w.pts[k * 3 + 1], t), lerp(w.pts[a * 3 + 2], w.pts[k * 3 + 2], t)); c3.push(lerp(cum[a], cum[k], t)); } }
      p3.push(w.pts[k * 3], w.pts[k * 3 + 1], w.pts[k * 3 + 2]); c3.push(cum[k]);
    });
    const fr = frames(p3, c3), hw = Math.max(0.75, w.width / 2), grp = nextGroup();
    const near = this.city.nearEdges(fr[fr.length >> 1].x, fr[fr.length >> 1].z, 25, (e) => e.kind !== 'service' && e.grade === 'ground')[0];
    if (w.grade !== 'ground') return src;
    const mat = /concrete/.test(w.surface ?? '') ? M.concrete : /asphalt/.test(w.surface ?? '') ? M.asphaltWorn : /sett/.test(w.surface ?? '') ? M.cobble : near ? walkMat(near.edge) : M.pavers;
    const V = (k: number, l: number, ext = 0) => { const f = fr[k], x = f.x + f.dz * l + f.dx * ext, z = f.z - f.dx * l + f.dz * ext; return [x, z, this.city.ground(x, z), l, f.s + ext, 0, 2]; };
    for (let k = 0; k + 1 < fr.length; k++) {
      const e0 = k ? 0 : -hw * 0.7, e1 = k + 2 < fr.length ? 0 : hw * 0.7;
      quadPiece(src, [...V(k, -hw, e0), ...V(k + 1, -hw, e1), ...V(k + 1, hw, e1), ...V(k, hw, e0)], 300 + (i % 1000) * 1e-3 + i * 1e-7, mat, false, near ? near.edge.id : -1, grp, F_PATH);
    }
    return src;
  }

  /** Every source that may overlap rect r. */
  sources(r: Rect): Source[] {
    const out: Source[] = [], g = (d: number): Rect => ({ minX: r.minX - d, minZ: r.minZ - d, maxX: r.maxX + d, maxZ: r.maxZ + d });
    const ids = new Set<number>();
    this.net.segsIn(g(12), (e) => ids.add(e.id));
    const take = (s: Source) => { if (s.pieces.length && hit(s.box, r)) out.push(s); };
    for (const id of [...ids].sort((a, b) => a - b)) { take(this.road(id)); take(this.vergeSource(id)); }
    for (const i of this.near(this.siteIx, r)) take(this.site(i));
    for (const i of this.near(this.faceIx, r)) {
      take(this.face(i));
    }
    for (const i of this.near(this.walkIx, r)) take(this.walk(i));
    return out;
  }

  /** Carriageway sources that may overlap rect r, without building ordinary verges. */
  roadSources(r: Rect): Source[] {
    const out: Source[] = [], ids = new Set<number>();
    this.net.segsIn({ minX: r.minX - 12, minZ: r.minZ - 12, maxX: r.maxX + 12, maxZ: r.maxZ + 12 }, (e) => ids.add(e.id));
    const take = (s: Source) => { if (s.pieces.length && hit(s.box, r)) out.push(s); };
    for (const id of [...ids].sort((a, b) => a - b)) take(this.road(id));
    for (const i of this.near(this.siteIx, r)) take(this.site(i, true));
    for (const i of this.near(this.faceIx, r)) if (this.faces[i].road) take(this.face(i));
    return out;
  }

  /** Drop generated pieces (profiles stay cached). */
  trim() {
    if (this.roadSrc.size + this.siteSrc.size + this.siteRoad.size < lean.surface.sources) return;
    for (const m of [this.siteRoad, this.roadSrc, this.vergeSrc, this.siteSrc, this.faceSrc, this.walkSrc]) evict(m);
  }

  /** The pieces `at` can find in rect r, topmost first. */
  piecesIn(r: Rect): Piece[] {
    const out: Piece[] = [];
    for (const s of this.sources(r)) for (const p of s.pieces) {
      if (p.f & (F_AIR | F_UNDER) || !hit(p.b, r) || (p.f & F_DECK && p.y - this.city.ground(p.cx, p.cz) > RAMP_LIMIT)) continue;
      out.push(p);
    }
    return out.sort((a, b) => b.prio - a.prio || b.grp - a.grp);
  }

  /** Outlines of the pieces `at` can find in rect r. */
  outlines(r: Rect): number[][] {
    const out: number[][] = [];
    for (const s of this.sources(r)) for (const p of s.pieces) {
      if (p.f & (F_AIR | F_UNDER) || !hit(p.b, r) || (p.f & F_DECK && p.y - this.city.ground(p.cx, p.cz) > RAMP_LIMIT)) continue;
      const o: number[] = [];
      for (let i = 0; i < p.r.length; i += ST) o.push(p.r[i], p.r[i + 1]);
      out.push(o);
    }
    return out;
  }

  // ---------- point queries
  /** Ground-level pieces over a 16 m cell, highest priority first. */
  private cell(i: number, j: number): Piece[] {
    const key = (i + 4096) * 8192 + j + 4096;
    if (key === this.lastKey) return this.last;
    let c = this.cells.get(key);
    if (!c) { if (this.cells.size > lean.surface.cells) evict(this.cells, 16); this.loadBlock(Math.floor(i / 4), Math.floor(j / 4)); this.trim(); c = this.cells.get(key)!; }
    this.lastKey = key;
    return (this.last = c);
  }
  private loadBlock(bi: number, bj: number) {
    const r = { minX: bi * 64, minZ: bj * 64, maxX: bi * 64 + 64, maxZ: bj * 64 + 64 };
    const cells: (Piece[] | undefined)[] = new Array(16);
    for (const s of this.sources(r)) for (const p of s.pieces) {
      if (p.f & (F_AIR | F_UNDER) || !hit(p.b, r)) continue;
      // raised approaches far above the terrain are decks for ground queries
      if (p.f & F_DECK && p.y - this.city.ground(p.cx, p.cz) > RAMP_LIMIT) continue;
      for (let i = Math.max(0, Math.floor((p.b.minX - r.minX) / 16)); i <= Math.min(3, Math.floor((p.b.maxX - r.minX) / 16)); i++)
        for (let j = Math.max(0, Math.floor((p.b.minZ - r.minZ) / 16)); j <= Math.min(3, Math.floor((p.b.maxZ - r.minZ) / 16)); j++) (cells[i * 4 + j] ??= []).push(p);
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const c = cells[i * 4 + j];
      c?.sort((a, b) => b.prio - a.prio || b.grp - a.grp);
      this.cells.set((bi * 4 + i + 4096) * 8192 + bj * 4 + j + 4096, c ?? EMPTY);
    }
  }

  at(x: number, z: number): Piece | null {
    const c = this.cell(Math.floor(x / 16), Math.floor(z / 16));
    for (let i = 0; i < c.length; i++) {
      const p = c[i], b = p.b;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (inside(p.r, x, z, 1e-6)) return p;
    }
    return null;
  }

  /** Topmost piece near height y on any level. */
  atLevel(x: number, z: number, y: number): Piece | null {
    const i = Math.floor(x / 32), j = Math.floor(z / 32), key = (i + 4096) * 8192 + j + 4096;
    let c = this.levels.get(key);
    if (!c) {
      const r = { minX: i * 32, minZ: j * 32, maxX: i * 32 + 32, maxZ: j * 32 + 32 };
      c = this.sources(r).flatMap((s) => s.pieces.filter((p) => hit(p.b, r))).sort((a, b) => b.prio - a.prio || b.grp - a.grp);
      if (this.levels.size > lean.surface.levels) evict(this.levels);
      this.levels.set(key, c); this.trim();
    }
    for (const p of c) if (x >= p.b.minX && x <= p.b.maxX && z >= p.b.minZ && z <= p.b.maxZ && Math.abs(p.y - y) < 2 && inside(p.r, x, z, 1e-6)) return p;
    return null;
  }

  private asph = new Map<number, Piece[]>();
  private asphKey = NaN;
  private asphLast: Piece[] = EMPTY;
  /** Highest-priority carriageway piece at (x, z) on the level of height y. */
  asphalt(x: number, z: number, y: number, skip?: (p: Piece) => boolean): Piece | null {
    const i = Math.floor(x / 8), j = Math.floor(z / 8), key = (i + 4096) * 8192 + j + 4096;
    let c = this.asphLast;
    if (key !== this.asphKey) {
      let got = this.asph.get(key);
      if (!got) { if (this.asph.size > lean.surface.asphalt) evict(this.asph, 64); this.loadAsphalt(Math.floor(i / 8), Math.floor(j / 8)); this.trim(); got = this.asph.get(key)!; }
      this.asphKey = key; this.asphLast = c = got;
    }
    for (let k = 0; k < c.length; k++) {
      const p = c[k], b = p.b;
      if (x < b.minX - 1e-3 || x > b.maxX + 1e-3 || z < b.minZ - 1e-3 || z > b.maxZ + 1e-3) continue;
      const dy = Math.abs(p.y - y);
      if (dy > 8 || !inside(p.r, x, z, 1e-3)) continue;
      if (dy >= 1.5 && Math.abs(sampleRing(p.r, x, z, 2) - y) >= 1.8) continue;
      if (skip && skip(p)) continue;
      return p;
    }
    return null;
  }
  private loadAsphalt(bi: number, bj: number) {
    const r = { minX: bi * 64, minZ: bj * 64, maxX: bi * 64 + 64, maxZ: bj * 64 + 64 };
    const cells: (Piece[] | undefined)[] = new Array(64);
    for (const s of this.roadSources(r)) for (const p of s.pieces) {
      if (!p.road || !hit(p.b, r)) continue;
      for (let i = Math.max(0, Math.floor((p.b.minX - r.minX - 0.01) / 8)); i <= Math.min(7, Math.floor((p.b.maxX - r.minX + 0.01) / 8)); i++)
        for (let j = Math.max(0, Math.floor((p.b.minZ - r.minZ - 0.01) / 8)); j <= Math.min(7, Math.floor((p.b.maxZ - r.minZ + 0.01) / 8)); j++) (cells[i * 8 + j] ??= []).push(p);
    }
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const c = cells[i * 8 + j];
      c?.sort((a, b) => b.prio - a.prio || b.grp - a.grp);
      this.asph.set((bi * 8 + i + 4096) * 8192 + bj * 8 + j + 4096, c ?? EMPTY);
    }
  }

  pieceY(p: Piece, x: number, z: number): number {
    const y = sampleRing(p.r, x, z, 2);
    return p.road ? y : y + raised(this.lift(x, z, y));
  }
}

function box3(p: ArrayLike<number>): Rect {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (let i = 0; i < p.length; i += 3) { b.minX = Math.min(b.minX, p[i]); b.maxX = Math.max(b.maxX, p[i]); b.minZ = Math.min(b.minZ, p[i + 2]); b.maxZ = Math.max(b.maxZ, p[i + 2]); }
  return b;
}

const EMPTY: Piece[] = [];
/** Stations at least 12 m inland along the edge. */
function overLand(city: City, ats: At[]) {
  const wet = ats.filter((a) => !city.isLand(a.x, a.z) || a.y - city.ground(a.x, a.z) > 4);
  return ats.map((a) => wet.every((w) => Math.hypot(w.x - a.x, w.z - a.z) > 12));
}
