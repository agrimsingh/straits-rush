// Lane-aligned road wear below the markings: wheel tracks, queue grime, repairs, cracks, gutters and covers.
import type { City } from '../kit/city';
import { bbox, clamp, Grid, hash, hashStr, inRect, lerp, rng, smooth, wrapAngle, type Frame } from '../kit/geom';
import type { LayerDef, TileCtx } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import type { Junction, JunctionArm, RoadEdge, RoadKind } from '../kit/types';
import { denseContacts, denseEdge, hasRibbons, type Col, type Row } from './dense';
import { CHANNEL, GUTTER_W, K } from './kinds';
import { raceWear } from './race';
import { centre, gutter, lanes, resurfaced, roadY, span, stopS, type Dir } from './road';

const RANK: Record<RoadKind, number> = { service: 0, minor: 1, tertiary: 2, secondary: 3, primary: 4, trunk: 5, motorway: 6 };
const LOAD = [0.5, 0.65, 0.8, 0.9, 1, 1, 0.85];
/** Older districts carry more repairs than the newer bay. */
const AGE: Record<string, number> = { 'marina-bay': 0.8, 'gardens-by-the-bay': 0.7, cbd: 1, 'civic-district': 1, chinatown: 1.3, outram: 1.3, 'tanjong-pagar': 1.2, bugis: 1.2, kallang: 1.2 };
const LIFT = 0.012;
const QUEUE = 42;

const wearable = (e: RoadEdge) => e.surface === 'asphalt' && !e.inBuilding && e.cum.length >= 2 && e.laneWidth >= 2.4 && e.fwd.length + e.bwd.length > 0 && e.length > 2;
const prio = (e: RoadEdge) => RANK[e.kind] * 1e5 + (e.link ? 0 : 5e4) + Math.round(e.width * 10) * 10 - e.id * 1e-4;

interface Stop { s: number; dir: Dir; k: number }
interface Plan {
  e: RoadEdge; seed: number; age: number; load: number;
  s0: number; s1: number; lo: number; hi: number;
  /** fade length at each end, 0 where the road simply continues */
  fadeA: number; fadeB: number;
  stops: Stop[]; parked: { s: number; dir: Dir; k: number }[]; skip: [number, number][];
  busy: boolean; phase: number;
}

class Index {
  private plans = new Map<number, Plan>();
  private feats = new Map<number, { kind: string; s: number; dir: Dir }[]>();
  private segs = new Grid<number>(32);
  constructor(readonly c: City) {
    for (const kind of ['busStop', 'taxiStand', 'hump', 'pickupBay']) for (const f of c.featureKinds.get(kind) ?? []) {
      if (!f.at || !c.data.edges[f.at.edge]) continue;
      const e = c.edge(f.at.edge), dir: Dir = e.oneway || f.at.lat >= 0 ? 1 : -1;
      const l = this.feats.get(e.id) ?? []; l.push({ kind, s: f.at.s, dir }); this.feats.set(e.id, l);
    }
    for (const e of c.data.edges) {
      if (e.kind === 'service' || c.innerEdges.has(e.id) || !wearable(e)) continue;
      for (let k = 0; k + 1 < e.cum.length; k++) {
        const b = bbox(e.pts.slice(k * 3, k * 3 + 6), 3), h = e.width / 2;
        this.segs.insert({ minX: b.minX - h, maxX: b.maxX + h, minZ: b.minZ - h, maxZ: b.maxZ + h }, e.id * 4096 + k);
      }
    }
  }

  /** True where a more important road on the same level already lays wear. */
  beaten(e: RoadEdge, x: number, y: number, z: number): boolean {
    const mine = prio(e);
    for (const q of this.segs.cell(x, z)) {
      const id = Math.floor(q / 4096), k = q % 4096, o = this.c.data.edges[id];
      if (id === e.id || o.cum.length > 4096 || prio(o) <= mine) continue;
      const p = o.pts, i = k * 3, ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l2 = ex * ex + ez * ez || 1e-9;
      const t = ((x - p[i]) * ex + (z - p[i + 2]) * ez) / l2;
      if (t < 0 || t > 1 || Math.abs(lerp(p[i + 1], p[i + 4], t) - y) > 2.5) continue;
      const last = o.cum.length - 2;
      if ((k === 0 && (o.a === e.a || o.a === e.b)) || (k === last && (o.b === e.a || o.b === e.b))) continue;
      const h = o.width / 2 - 0.3;
      if ((x - p[i] - ex * t) ** 2 + (z - p[i + 2] - ez * t) ** 2 < h * h) return true;
    }
    return false;
  }

  private endStop(e: RoadEdge, d: Dir): { s: number; k: number } | null {
    const n = this.c.data.nodes[d === 1 ? e.b : e.a];
    if (n.junction < 0) return null;
    const j = this.c.data.junctions[n.junction], arm = j.arms.find((a) => a.edge === e.id && a.atA === (d === -1));
    if (!arm) return null;
    if (j.signal >= 0) return arm.group >= 0 ? { s: stopS(this.c, e, d === 1), k: 1 } : null;
    if (j.kind === 'merge' || e.roundabout) return null;
    const top = Math.max(...j.arms.map((a) => RANK[this.c.edge(a.edge).kind]));
    if (RANK[e.kind] >= top) return null;
    return { s: stopS(this.c, e, d === 1), k: 0.55 };
  }

  /** Own stop, or a virtual one past plain joints so queues continue over short edges. */
  private stopAhead(e: RoadEdge, d: Dir): { s: number; k: number } | null {
    let cur = e, dir = d, run = 0;
    for (let i = 0; i < 6 && run < QUEUE; i++) {
      const st = this.endStop(cur, dir);
      if (st) {
        if (!i) return st;
        const dist = run + (dir === 1 ? st.s : cur.length - st.s);
        return { s: d === 1 ? e.length + dist : -dist, k: st.k };
      }
      if (i) run += cur.length;
      const nx = this.c.through(cur, dir === 1);
      if (!nx || nx === e) return null;
      dir = nx.a === (dir === 1 ? cur.b : cur.a) ? 1 : -1; cur = nx;
    }
    return null;
  }

  plan(e: RoadEdge): Plan {
    let p = this.plans.get(e.id);
    if (p) return p;
    const c = this.c, [lo, hi] = span(e), seed = hashStr(e.geo[0] ?? String(e.id)) & 0x7fffffff;
    const fade = (atB: boolean) => {
      const n = c.data.nodes[atB ? e.b : e.a];
      if (n.junction < 0 && c.through(e, atB)) return 0;
      return n.junction >= 0 ? 6 : 8;
    };
    const rank = RANK[e.kind];
    const flow = e.flow ? clamp(0.75 + e.flow / 5000, 0.75, 1.1) : 1;
    const deck = e.grade !== 'ground';
    p = {
      e, seed, lo, hi, s0: e.trimA, s1: e.length - e.trimB, fadeA: fade(false), fadeB: fade(true),
      age: (AGE[e.district] ?? 1) * (0.6 + 0.8 * hash(hashStr(e.name ?? '') || seed, 3)) * (deck ? 0.4 : 1) * (rank >= 6 ? 0.6 : 1),
      load: LOAD[rank] * flow, stops: [], parked: [], skip: [], busy: false, phase: hash(seed, 9) * 200,
    };
    for (const d of [1, -1] as Dir[]) if (lanes(e, d).length) { const st = this.stopAhead(e, d); if (st) p.stops.push({ ...st, dir: d }); }
    for (const x of c.crossingsByEdge.get(e.id) ?? []) {
      if (x.kind === 'informal' || x.kind === 'marked') continue;
      for (const d of [1, -1] as Dir[]) {
        if (!lanes(e, d).length || p.stops.some((q) => q.dir === d && Math.abs(q.s - x.at.s) < 20)) continue;
        p.stops.push({ s: x.at.s - d * (x.width / 2 + 1.5), dir: d, k: x.kind === 'signal' ? 0.85 : 0.4 });
      }
    }
    for (const f of this.feats.get(e.id) ?? []) {
      if (f.kind === 'hump') p.skip.push([f.s - 5, f.s + 5]);
      else p.parked.push({ s: f.s, dir: f.dir, k: f.kind === 'busStop' ? 1 : 0.7 });
    }
    const b = bbox(e.pts, 3), mine = prio(e), h = e.width / 2;
    p.busy = this.segs.query({ minX: b.minX - h, maxX: b.maxX + h, minZ: b.minZ - h, maxZ: b.maxZ + h }).some((q) => { const o = c.data.edges[Math.floor(q / 4096)]; return o !== e && prio(o) > mine; });
    this.plans.set(e.id, p);
    return p;
  }
}

/** Frame with tangents averaged across vertices, so ribbons stay joined on bends. */
function frame(e: RoadEdge, s: number): Frame {
  const c = e.cum, p = e.pts, n = c.length;
  s = clamp(s, 0, c[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
  const len = c[hi] - c[lo] || 1e-6, t = (s - c[lo]) / len;
  const dir = (k: number): [number, number] => {
    const a = Math.max(0, k - 1) * 3, b = Math.min(n - 1, k + 1) * 3;
    return [p[b] - p[a], p[b + 2] - p[a + 2]];
  };
  const [ax, az] = dir(lo), [bx, bz] = dir(hi), la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
  let dx = lerp(ax / la, bx / lb, t), dz = lerp(az / la, bz / lb, t);
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const i = lo * 3;
  return { x: lerp(p[i], p[i + 3], t), y: lerp(p[i + 1], p[i + 4], t), z: lerp(p[i + 2], p[i + 5], t), dx, dz, s };
}


class Out {
  readonly m: MeshBuilder;
  readonly cuts: boolean;
  readonly race: boolean;
  private readonly covered: ((x: number, y: number, z: number) => boolean) | null;
  readonly step: number;
  constructor(readonly ctx: TileCtx, readonly ix: Index) {
    this.m = ctx.mesh(CHANNEL);
    const r = ctx.rect;
    const box = { minX: r.minX - 60, minZ: r.minZ - 60, maxX: r.maxX + 60, maxZ: r.maxZ + 60 };
    this.cuts = !ctx.clear.empty && ctx.clear.zonesIn(box, 'cut').length > 0;
    this.race = !ctx.clear.empty && ctx.clear.zonesIn(box, 'edges').some((z) => z.source === 'track');
    this.covered = resurfaced(ctx.clear, box);
    this.step = ctx.lod ? 40 : ctx.quality === 'low' ? 14 : 10;
    if (this.cuts || this.race) this.step = Math.min(this.step, ctx.lod ? 20 : 6);
  }

  y(e: RoadEdge, x: number, z: number, y: number, busy: boolean): number | null {
    const c = this.ctx;
    if (this.cuts && c.clear.blocked('cut', x, z, 0.5, y - 0.5, y + 0.5)) return null;
    // Wear stays on the city road inside race corridors, but not under a replaced racing surface.
    if (this.covered?.(x, y, z)) return null;
    if (busy && this.ix.beaten(e, x, y, z)) return null;
    return roadY(c.city, e, x, z, y);
  }

  private vert(x: number, y: number, z: number, u: number, v: number, c: Col) {
    const m = this.m; m.r = c[0]; m.g = c[1]; m.b = c[2]; m.ao = c[3];
    return m.v(x, y + LIFT, z, 0, 1, 0, u, v);
  }

  /** Emits quads between consecutive rows; each piece belongs to the tile holding its middle unless `whole`. */
  strip(kind: number, p: number, u0: number, u1: number, rows: Row[], whole = false) {
    const m = this.m;
    let last = -1;
    const put = (r: Row) => { m.sid = kind; m.glow = p; const i = this.vert(r.x0, r.y0, r.z0, u0, r.v, r.c); this.vert(r.x1, r.y1, r.z1, u1, r.v, r.c); return i; };
    for (let i = 0; i + 1 < rows.length; i++) {
      const a = rows[i], b = rows[i + 1];
      if (!a.ok || !b.ok || (!whole && !this.ctx.owns((a.x0 + b.x1) / 2, (a.z0 + b.z1) / 2))) { last = -1; continue; }
      const flip = (a.x1 - a.x0) * (b.z0 - a.z0) - (a.z1 - a.z0) * (b.x0 - a.x0) > 0;
      const i0 = last >= 0 ? last : put(a), i1 = put(b);
      if (flip) { m.tri(i0, i1 + 1, i0 + 1); m.tri(i0, i1, i1 + 1); } else { m.tri(i0, i0 + 1, i1 + 1); m.tri(i0, i1 + 1, i1); }
      last = i1;
    }
  }

  row(P: Plan, l0: number, l1: number, v: number, c: Col, fr: Frame): Row {
    const x0 = fr.x + fr.dz * l0, z0 = fr.z - fr.dx * l0, x1 = fr.x + fr.dz * l1, z1 = fr.z - fr.dx * l1;
    // Rows this far out cannot shape anything in this tile.
    if (!inRect(this.ctx.rect, x0, z0, this.step * 3.2 + 10)) return { x0, z0, x1, z1, y0: fr.y, y1: fr.y, v, c, ok: false };
    const y0 = this.y(P.e, x0, z0, fr.y, P.busy), y1 = y0 === null ? null : this.y(P.e, x1, z1, fr.y, P.busy);
    return { x0, z0, x1, z1, y0: y0 ?? fr.y, y1: y1 ?? fr.y, v, c, ok: y0 !== null && y1 !== null && Math.abs(y0 - y1) < 1.5 };
  }
}

/** Fades a ribbon out before a gap. */
function soften(rows: Row[]) {
  for (let i = 0; i < rows.length; i++) if (rows[i - 1]?.ok === false || rows[i + 1]?.ok === false) { rows[i].c[0] = 0; rows[i].c[1] = 0; rows[i].c[2] = 0; }
}

/** Stations over [a, b], dropping vertices the ribbon does not need. */
function stations(e: RoadEdge, a: number, b: number, step: number, extra: number[] = []): number[] {
  const out = [a], c = e.cum, p = e.pts, tol = step / 200;
  let k = 1; while (k < c.length && c[k] <= a + 0.5) k++;
  let from = frame(e, a);
  for (; k + 1 < c.length && c[k] < b - 0.5; k++) {
    const i = k * 3, t = (c[k] - from.s) / (c[k + 1] - from.s);
    const dev = Math.hypot(p[i] - lerp(from.x, p[i + 3], t), p[i + 2] - lerp(from.z, p[i + 5], t)) + 3 * Math.abs(p[i + 1] - lerp(from.y, p[i + 4], t));
    if (dev > tol || c[k + 1] - from.s > step) { out.push(c[k]); from = frame(e, c[k]); }
  }
  out.push(b);
  const all: number[] = [a];
  for (let i = 1; i < out.length; i++) { const d = out[i] - out[i - 1], n = Math.max(1, Math.ceil(d / (step * 1.5))); for (let q = 1; q <= n; q++) all.push(out[i - 1] + (d * q) / n); }
  if (!extra.length) return all;
  const need = extra.filter((s) => s > a + 0.4 && s < b - 0.4).sort((x, y) => x - y);
  const merged = [...need, ...all.filter((s) => s === a || s === b || !need.some((q) => Math.abs(q - s) < 0.8))].sort((x, y) => x - y);
  return merged.filter((s, i) => !i || s - merged[i - 1] > 0.3);
}

const edgeFade = (P: Plan, s: number) => Math.min(P.fadeA ? smooth(0, P.fadeA, s - P.s0) : 1, P.fadeB ? smooth(0, P.fadeB, P.s1 - s) : 1);
function queueAt(P: Plan, d: Dir, s: number, lane: number) {
  let q = 0;
  for (const st of P.stops) {
    if (st.dir !== d) continue;
    const back = (st.s - s) * d;
    if (back < -1.5 || back > QUEUE) continue;
    q = Math.max(q, st.k * smooth(-1.5, 1.5, back) * (1 - smooth(4, QUEUE * (st.k < 0.7 ? 0.55 : 1), back)));
  }
  if (lane === 0) for (const b of P.parked) if (b.dir === d) q = Math.max(q, b.k * (1 - smooth(6, 14, Math.abs(s - b.s))));
  return q;
}

function lanesOfEdge(o: Out, P: Plan, range: [number, number]) {
  const e = P.e, lod = o.ctx.lod, extra: number[] = [];
  if (P.fadeA) extra.push(P.s0 + P.fadeA);
  if (P.fadeB) extra.push(P.s1 - P.fadeB);
  const marks = lod ? [-1.5, 2, QUEUE] : [-1.5, 1.5, 6, 14, 26, QUEUE];
  for (const st of P.stops) for (const k of marks) extra.push(st.s - st.dir * k);
  if (!lod) for (const b of P.parked) extra.push(b.s - 14, b.s - 6, b.s + 6, b.s + 14);
  const ss = stations(e, range[0], range[1], o.step, extra), frs = ss.map((s) => frame(e, s));
  for (const d of [1, -1] as Dir[]) lanes(e, d).forEach((ln, i) => {
    const mid = centre(e, d, i), half = Math.min(e.laneWidth / 2 - 0.15, 1.5);
    if (mid - half < P.lo - 0.2 || mid + half > P.hi + 0.2) return;
    const h = hash(P.seed, i + (d > 0 ? 0 : 20)), heavy = (ln.bus !== 'none' ? 1 : i === 0 && RANK[e.kind] > 2 ? 0.6 : 0.25 * h);
    const k = clamp(P.load * (0.8 + 0.5 * h) * (RANK[e.kind] === 0 ? 0.8 : 1), 0, 1), ph = P.phase + h * 97;
    const cols: Col[] = ss.map((s) => { const f = edgeFade(P, s); return [k * f, queueAt(P, d, s, i) * f, heavy * f, h]; });
    const rows = ss.map((s, q) => o.row(P, mid - half, mid + half, d * s + ph, cols[q], frs[q]));
    soften(rows);
    o.strip(K.lane, half, -half, half, rows);
  });
}

function gutters(o: Out, P: Plan, range: [number, number]) {
  const e = P.e, c = o.ctx.city;
  if (e.kind === 'service') return;
  for (const side of [1, -1] as Dir[]) {
    const rows: Row[] = [];
    for (const s of stations(e, range[0], range[1], o.ctx.lod ? 20 : 8, [P.s0 + P.fadeA, P.s1 - P.fadeB])) {
      const fr = frame(e, s), g = inRect(o.ctx.rect, fr.x, fr.z, 80) ? gutter(c, e, s, side) : { lat: side * 3, kerb: true };
      const r = o.row(P, g.lat, g.lat - side * GUTTER_W, s + P.phase + side * 31, [(e.grade === 'ground' ? 1 : 0.7) * edgeFade(P, s), hasRibbons(P, RANK[e.kind]) ? 1 : 0, 0, 0.5], fr);
      r.ok &&= g.kerb;
      rows.push(r);
    }
    soften(rows);
    if (rows.length > 1) o.strip(K.gutter, 0, 0, GUTTER_W, rows);
  }
}

/** Scuffed paths through signal junctions. */
function junction(o: Out, j: Junction) {
  const c = o.ctx.city;
  if (j.kind === 'roundabout' || (j.kind === 'merge' && j.signal < 0) || j.arms.length < 3) return;
  const r = rng(j.id * 7 + 11);
  const inD = (a: JunctionArm): Dir => (a.atA ? -1 : 1);
  const ok = (a: JunctionArm) => { const e = c.edge(a.edge); return wearable(e) && RANK[e.kind] >= 2; };
  const at = (a: JunctionArm, d: Dir, i: number) => {
    const e = c.edge(a.edge), f = frame(e, a.s), l = centre(e, d, i);
    return { x: f.x + f.dz * l, y: f.y, z: f.z - f.dx * l, dx: f.dx * d, dz: f.dz * d };
  };
  j.arms.forEach((a, ia) => {
    const A = c.edge(a.edge), da = inD(a);
    if (!ok(a) || !lanes(A, da).length || hidden(o.ctx, A)) return;
    (a.exits ?? []).forEach((ib) => {
      const b = j.arms[ib];
      if (ib === ia || !b || !ok(b)) return;
      const B = c.edge(b.edge), db = (-inD(b)) as Dir, nb = lanes(B, db).length;
      const turn = wrapAngle(b.heading - (a.heading + Math.PI));
      if (!nb || Math.abs(turn) > 2.4 || hidden(o.ctx, B)) return;
      const straight = Math.abs(turn) < 0.6, L = lanes(A, da), n = L.length;
      const picks = straight ? L.map((l, i) => i).filter((i) => L[i].turns.some((t) => t.includes('hrough') || t.startsWith('slight'))) : [turn > 0 ? 0 : n - 1].filter(() => r() < 0.35 && !o.ctx.lod);
      for (const i of picks) {
        if (o.ctx.lod && (!straight || i % 2)) continue;
        const k = straight ? clamp(n - 1 - i, 0, nb - 1) : turn > 0 ? nb - 1 : 0, p0 = at(a, da, i), p1 = at(b, db, nb - 1 - k);
        const D = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        if (D < 6 || D > 90) continue;
        const half = 1.45, segs = o.ctx.lod ? 3 : straight ? 4 : 8, h = (D / 3) * (straight ? 1 : 1.5), ph = r() * 90, amp = (straight ? 0.5 : 0.6) * (0.7 + 0.4 * r());
        const rows: Row[] = [];
        for (let q = 0; q <= segs; q++) {
          const t = q / segs, u = 1 - t;
          const B1 = (p: 'x' | 'z', d: 'dx' | 'dz') => u * u * u * p0[p] + 3 * u * u * t * (p0[p] + p0[d] * h) + 3 * u * t * t * (p1[p] - p1[d] * h) + t * t * t * p1[p];
          const T = (p: 'x' | 'z', d: 'dx' | 'dz') => 3 * u * u * p0[d] * h + 6 * u * t * (p1[p] - p1[d] * h - p0[p] - p0[d] * h) + 3 * t * t * p1[d] * h;
          const x = B1('x', 'dx'), z = B1('z', 'dz'), tx = T('x', 'dx'), tz = T('z', 'dz'), tl = Math.hypot(tx, tz) || 1, lx = (tz / tl) * half, lz = (-tx / tl) * half, y = lerp(p0.y, p1.y, t);
          const y0 = o.y(A, x - lx, z - lz, y, false), y1 = o.y(A, x + lx, z + lz, y, false);
          rows.push({ x0: x - lx, z0: z - lz, x1: x + lx, z1: z + lz, y0: y0 ?? y, y1: y1 ?? y, v: t * D + ph, c: [amp * Math.sin(Math.PI * t) ** 0.7, straight ? 0 : 1, 0, ph / 90], ok: y0 !== null && y1 !== null });
        }
        // a path cut by an island would end abruptly
        if (rows.every((w) => w.ok)) o.strip(K.scuff, half, -half, half, rows, true);
      }
    });
  });
}

function hidden(ctx: TileCtx, e: RoadEdge) {
  const cl = ctx.clear;
  if (cl.empty) return false;
  const st = ctx.city.data.structures[e.structure];
  return (e.geo.length > 0 && e.geo.every((g) => cl.isReplaced(g))) || (!!st && cl.skipped(st));
}

const layer: LayerDef = {
  id: 'wear',
  maxLod: 1,
  init(city) { city.memo('wear', () => new Index(city)); },
  build(ctx) {
    const c = ctx.city, ix = c.memo('wear', () => new Index(c)), o = new Out(ctx, ix);
    for (const e of c.edgesIn(ctx.rect, 2)) {
      if (!wearable(e) || c.innerEdges.has(e.id) || hidden(ctx, e)) continue;
      const rank = RANK[e.kind];
      const dense = !ctx.lod && ctx.quality !== 'low';
      if (rank === 0 && (ctx.lod || e.length < 40 || e.grade !== 'ground')) continue;
      if (ctx.lod && (rank < 2 || ctx.quality === 'low')) continue;
      const P = ix.plan(e);
      if (P.s1 - P.s0 < 4 || P.hi - P.lo < 2.4) continue;
      // long edges: only the stretch that can reach this tile
      const R = ctx.rect, pad = 40;
      let a = Infinity, b = -Infinity;
      for (let k = 0; k + 1 < e.cum.length; k++) {
        const x = e.pts[k * 3], z = e.pts[k * 3 + 2], x2 = e.pts[k * 3 + 3], z2 = e.pts[k * 3 + 5];
        if (Math.max(x, x2) < R.minX - pad || Math.min(x, x2) > R.maxX + pad || Math.max(z, z2) < R.minZ - pad || Math.min(z, z2) > R.maxZ + pad) continue;
        a = Math.min(a, e.cum[k]); b = Math.max(b, e.cum[k + 1]);
      }
      if (a > b) continue;
      // fixed chunk boundaries keep neighbouring tiles on identical stations
      for (let q = Math.floor(Math.max(a, P.s0) / 120) * 120; q < Math.min(b, P.s1); q += 120) {
        const range: [number, number] = [Math.max(q, P.s0), Math.min(q + 120, P.s1)];
        if (range[1] - range[0] < 1) continue;
        lanesOfEdge(o, P, range);
        if (!ctx.lod) gutters(o, P, range);
      }
      if (dense) denseEdge(o, P, frame, rank, [Math.max(a, P.s0), Math.min(b, P.s1)]);
    }
    if (!ctx.lod && ctx.quality !== 'low') denseContacts(o);
    raceWear(o);
    for (const j of c.junctionsIn(ctx.rect)) if (ctx.owns(j.x, j.z) && !(ctx.lod && ctx.quality === 'low')) junction(o, j);
  },
};
export default layer;
