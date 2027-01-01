// Measures widened one-way streets and kerbside parking rows and writes kit/parking-data.ts.
// node scripts/headless.mjs src/world/roads/surface/parking-cli.ts <kerbs.json> <markings.json> <ura-lots.geojson> <osm-parking.json> <tracks-centrelines.json> [out.ts]
// <osm-parking.json> is an Overpass answer (`out tags geom`) for highway ways carrying parking tags.
import fs from 'node:fs';
import { toX, toZ } from '../../../core/geo';
import { City } from '../kit/city';
import { fitFullerton, isFitted } from '../kit/fullerton';
import { clamp, frameAt, Grid, project, segDist, type Frame } from '../kit/geom';
import { BAY_LENGTH, fitParking, ONE_ROW, TWO_ROWS, type ParkingRow } from '../kit/parking';
import { fitSurvey, leaving, surveyFit, type FitRow } from '../kit/survey-fit';
import { SURVEY_FIT } from '../kit/survey-fit-data';
import type { RoadData, RoadEdge } from '../kit/types';
import { Plan, subtract, type Span } from '../markings/plan';
import { readRoadData } from '../sim/data';
import { asphaltAt, model } from './footway';
import { humpsOn } from './humps';

const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const median = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const pct = (a: number[], p: number) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const r1 = (v: number) => Math.round(v * 10) / 10 || 0;
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
const box = (ax: number, az: number, bx: number, bz: number, p = 0) => ({ minX: Math.min(ax, bx) - p, maxX: Math.max(ax, bx) + p, minZ: Math.min(az, bz) - p, maxZ: Math.max(az, bz) + p });

/** Widest carriageway given to a single-lane street, and the strip kept in front of footprints, which usually include the covered five-foot way. */
const MAX_W = 10.5, WALK = 0.6, MAX_SHIFT = 2.5;
const SKIP = new Set(['marina-bay', 'gardens-by-the-bay']);
/** HDB estate streets of Tiong Bahru with surface car parks along them (HDB Carpark Information). */
const ESTATE = /^(Tiong Poh Road|Yong Siak Street|Guan Chuan Street|Moh Guan Terrace|Lim Liak Street|Chay Yan Street|Kim Pong Road|Seng Poh Road|Eng Hoon Street|Eng Watt Street|Jalan Bukit Ho Swee)$/;
/** Streets beyond the old Restricted Zone cordon (Ophir Road, Cantonment Road, Kim Seng Road), where bays are marked in white. */
const OUTER = /^(Arab Street|Baghdad Street|Sultan Gate|Aliwal Street|Blair Road|Spottiswoode Park Road|Zion Road|Zion Close|Kellock Road|Havelock Road)$/;
const KEEP_CLEAR: Record<string, number> = { busStop: 25, pickupBay: 15, barrierGate: 12, hydrant: 4 };

function lines(items: { points?: number[][]; level?: number }[]) {
  const g = new Grid<number[]>(16);
  for (const k of items) {
    if (k.level || !k.points) continue;
    for (let i = 0; i + 1 < k.points.length; i++) { const [ax, az] = k.points[i], [bx, bz] = k.points[i + 1]; g.insert(box(ax, az, bx, bz), [ax, az, bx, bz]); }
  }
  return g;
}
/** Lateral offsets where parallel lines cross the section at f. */
function cross(g: Grid<number[]>, f: Frame, R: number) {
  const out: number[] = [];
  for (const q of g.query(box(f.x, f.z, f.x, f.z, R))) {
    const ex = q[2] - q[0], ez = q[3] - q[1], el = Math.hypot(ex, ez);
    if (el < 0.05 || Math.abs((ex * f.dx + ez * f.dz) / el) < 0.92) continue;
    const a = (q[0] - f.x) * f.dx + (q[1] - f.z) * f.dz, b = (q[2] - f.x) * f.dx + (q[3] - f.z) * f.dz;
    if (a * b > 0 || a === b) continue;
    const t = a / (a - b), l = (q[0] + ex * t - f.x) * f.dz - (q[1] + ez * t - f.z) * f.dx;
    if (Math.abs(l) < R) out.push(l);
  }
  return out.sort((a, b) => a - b);
}

interface Lot { x: number; z: number; ux: number; uz: number; place: string }
interface Tag { pts: number[]; cum: number[]; left: boolean; right: boolean }

function osmSide(t: Record<string, string>, side: 'left' | 'right') {
  const get = (k: (s: string) => string) => t[k(side)] ?? t[k('both')];
  const lane = get((s) => `parking:lane:${s}`), now = get((s) => `parking:${s}`), ori = get((s) => `parking:${s}:orientation`);
  const veh = get((s) => `parking:condition:${s}:vehicles`) ?? 'motorcar', cond = get((s) => `parking:condition:${s}`) ?? '';
  if (!/motorcar/.test(veh) || /no_/.test(cond)) return false;
  if (now) return /^(yes|lane|street_side)$/.test(now) && (!ori || ori === 'parallel');
  return lane === 'parallel';
}

export default async function main([kerbFile, markFile, lotFile, osmFile, trackFile, out = 'src/world/roads/kit/parking-data.ts']: string[]) {
  const kerbs = lines(read(kerbFile).items);
  const banned = lines(read(markFile).items.filter((i: { subtype: string }) => /no_parking|zigzag/.test(i.subtype)));
  const live = new Grid<number[]>(32);
  for (const t of read(trackFile).tracks) {
    if (t.source !== 'main') continue;
    const c: number[][] = t.centreline;
    for (let i = 0; i + 1 < c.length; i++) live.insert(box(c[i][0], c[i][1], c[i + 1][0], c[i + 1][1], 20), [c[i][0], c[i][1], c[i + 1][0], c[i + 1][1], t.approxY[i]]);
  }
  const onRace = (e: RoadEdge) => {
    let n = 0;
    for (let s = 5; s < e.length - 5; s += 10) {
      const f = frameAt(e.pts, e.cum, s);
      if (live.cell(f.x, f.z).some((q) => Math.abs(q[4] - f.y) < 4 && segDist(f.x, f.z, q[0], q[1], q[2], q[3]) < e.width / 2 + 2)) n++;
    }
    return n >= 2;
  };

  const lots = new Grid<Lot>(32);
  for (const f of read(lotFile).features) {
    const pl = String(f.properties.PARKING_PL ?? '');
    if (f.properties.TYPE !== 'Car Lots' || /off ?street|backlane|back lane/i.test(pl)) continue;
    const ring: number[][] = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
    const P = ring.slice(0, -1).map((q) => [toX(q[0]), toZ(q[1])]);
    const x = P.reduce((s, q) => s + q[0], 0) / P.length, z = P.reduce((s, q) => s + q[1], 0) / P.length;
    if (x < -2700 || x > 2400 || z < -2150 || z > 2650) continue;
    let L = 0, ux = 1, uz = 0;
    P.forEach((q, i) => { const o = P[(i + 1) % P.length], l = Math.hypot(o[0] - q[0], o[1] - q[1]); if (l > L) { L = l; ux = (o[0] - q[0]) / l; uz = (o[1] - q[1]) / l; } });
    lots.insert(box(x, z, x, z), { x, z, ux, uz, place: pl.toLowerCase().replace(/\s+/g, '') });
  }
  const tags = new Map<string, Tag>();
  for (const w of read(osmFile).elements) {
    if (!w.geometry) continue;
    const pts: number[] = [], cum = [0];
    for (const g of w.geometry) { const k = pts.length; if (k) cum.push(cum[cum.length - 1] + Math.hypot(toX(g.lon) - pts[k - 3], toZ(g.lat) - pts[k - 1])); pts.push(toX(g.lon), 0, toZ(g.lat)); }
    tags.set('w' + w.id, { pts, cum, left: osmSide(w.tags, 'left'), right: osmSide(w.tags, 'right') });
  }

  const load = async (): Promise<RoadData> => fitFullerton(await readRoadData());
  const raw = await load();
  const start = new Map(raw.edges.map((e) => [e.id, [e.pts[0], e.pts[2]]]));
  const fitted = new Set(SURVEY_FIT.map((r) => r[0]));
  const c0 = new City(fitSurvey(raw, SURVEY_FIT)), moved = surveyFit(c0.data)!.edges;

  const street = (c: City, e: RoadEdge) => (e.kind === 'minor' || e.kind === 'tertiary') && !!e.name && e.grade === 'ground' && e.structure < 0 && !e.link && !e.slip
    && !e.roundabout && !e.inBuilding && !e.restricted && e.surface === 'asphalt' && e.cls !== 'living_street' && !isFitted(e) && !c.innerEdges.has(e.id)
    && e.geo.length > 0 && !SKIP.has(e.district) && e.fwd.length > 0 && e.fwd.length <= 3 && e.bwd.length <= 2 && ![...e.fwd, ...e.bwd].some((l) => l.bus !== 'none');
  const narrow = (c: City, e: RoadEdge) => (street(c, e) || (c.innerEdges.has(e.id) && !!e.name && e.grade === 'ground' && e.length < 20)) && e.kind === 'minor' && e.oneway && e.fwd.length === 1 && e.twin < 0 && (!e.measured || e.length < 45) && e.width < 6 && !onRace(e);

  /** Parallel lots that belong to each edge. */
  const assign = (c: City) => {
    const by = new Map<number, { s: number; lat: number }[]>();
    for (const l of lots.query({ minX: -3000, minZ: -3000, maxX: 3000, maxZ: 3000 })) {
      let best: { id: number; s: number; lat: number } | null = null, cost = Infinity;
      for (const h of c.nearEdges(l.x, l.z, 11, (e) => e.grade === 'ground' && !c.innerEdges.has(e.id))) {
        const e = h.edge, f = c.at(e.id, h.s);
        if (Math.abs(f.dx * l.ux + f.dz * l.uz) < 0.93 || h.s < 0.5 || h.s > e.length - 0.5 || h.dist > Math.max(9, e.width / 2 + 3)) continue;
        const named = !!e.name && l.place.includes(e.name.toLowerCase().replace(/\s+/g, ''));
        const k = h.dist - e.width / 2 + (named ? 0 : 5);
        if (k < cost) { cost = k; best = { id: e.id, s: h.s, lat: h.lat }; }
      }
      if (best) (by.get(best.id) ?? by.set(best.id, []).get(best.id)!).push(best);
    }
    return by;
  };
  const lots0 = assign(c0);

  /** Surveyed kerbs either side of the centreline: [left, right] as signed offsets. */
  const measure = (e: RoadEdge) => {
    const s0 = Math.min(e.length * 0.25, e.trimA + 4), s1 = Math.max(e.length * 0.75, e.length - e.trimB - 4), n = Math.max(3, Math.ceil((s1 - s0) / 5));
    const W: number[] = [], M: number[] = [];
    for (let i = 0; i <= n; i++) {
      const h = cross(kerbs, frameAt(e.pts, e.cum, s0 + ((s1 - s0) * i) / n), 11);
      let best: number[] | null = null, cost = Infinity;
      for (let k = 0; k + 1 < h.length; k++) {
        let j = k + 1; while (j < h.length && h[j] - h[k] < 0.6) j++;
        if (j >= h.length) break;
        const w = h[j] - h[k], m = (h[j] + h[k]) / 2;
        if (w < 3 || w > 16 || Math.abs(m) > 4) continue;
        if (Math.abs(m) < cost) { cost = Math.abs(m); best = [w, m]; }
      }
      if (best) { W.push(best[0]); M.push(best[1]); }
    }
    if (W.length < (n + 1) * 0.5) return null;
    const w = median(W), m = median(M);
    return median(W.map((v) => Math.abs(v - w))) > 1.2 ? null : { w, m };
  };

  /** Room between the centreline (shifted by `m`) and frontages or parallel roads. */
  const room = (c: City, e: RoadEdge, m: number) => {
    const L: number[] = [], R: number[] = [], s0 = Math.min(e.length * 0.3, e.trimA + 6), s1 = Math.max(s0, Math.max(e.length * 0.7, e.length - e.trimB - 6));
    for (let s = s0; s <= s1; s += 5) {
      const f = frameAt(e.pts, e.cum, s);
      for (const sg of [1, -1]) {
        let o = 1.5;
        const at = (q: number): [number, number] => [f.x + f.dz * (m + sg * q), f.z - f.dx * (m + sg * q)];
        while (o < 9 && !c.buildingAt(...at(o))) o += 0.25;
        (sg > 0 ? L : R).push(o);
      }
      for (const q of c.nearEdges(f.x, f.z, 20, (o) => o !== e && o.grade === 'ground' && o.kind !== 'service')) {
        const g = c.at(q.edge.id, q.s);
        if (Math.abs(g.dx * f.dx + g.dz * f.dz) < 0.8 || q.s < 1 || q.s > q.edge.length - 1) continue;
        const lat = (q.x - f.x) * f.dz - (q.z - f.z) * f.dx - m, lim = Math.abs(lat) - q.edge.width / 2;
        (lat > 0 ? L : R).push(lim, lim);
      }
    }
    return [pct(L, 0.2), pct(R, 0.2)];
  };

  // ---- widths and recentring
  const width = new Map<number, number>(), shift = new Map<number, number>(), surveyed = new Map<number, { w: number; m: number }>();
  for (const e of c0.data.edges) {
    if (!narrow(c0, e)) continue;
    const k = measure(e);
    if (k) surveyed.set(e.id, k);
    if (e.length < 20 || e.measured || c0.innerEdges.has(e.id)) continue;
    const tagged = e.ways.map((w) => tags.get(w)).filter((t): t is Tag => !!t);
    const rows = (tagged.some((t) => t.left) ? 1 : 0) + (tagged.some((t) => t.right) ? 1 : 0);
    let want = k ? Math.min(k.w, MAX_W) : rows || (lots0.get(e.id)?.length ?? 0) >= 2 ? (rows > 1 ? 8.4 : 6) : 0;
    if (want < Math.max(5, e.width + 0.8)) continue;
    const free = !fitted.has(e.geo[0]) && !moved.has(e.id);
    let m = k && free ? clamp(k.m, -MAX_SHIFT, MAX_SHIFT) : 0;
    let [l, r] = room(c0, e, m);
    // slide toward the middle of the frontages when one side is tight
    if (free && Math.min(l, r) - WALK < want / 2 && Math.abs(l - r) > 0.6) {
      m = clamp(m + (l - r) / 2, -MAX_SHIFT, MAX_SHIFT);
      [l, r] = room(c0, e, m);
    }
    if (Math.abs(m) < 0.5) { if (m) [l, r] = room(c0, e, 0); m = 0; }
    want = Math.min(want, 2 * (Math.min(l, r) - WALK));
    if (want < Math.max(5, e.width + 0.8)) continue;
    width.set(e.id, Math.floor(want * 10) / 10);
    if (m) shift.set(e.id, m);
  }
  // short links of the same street follow their neighbours
  const onward = (c: City, e: RoadEdge, n: number) => {
    const u = leaving(e, n);
    return c.data.nodes[n].edges.map((i) => c.data.edges[i]).find((o) => { if (o === e || o.name !== e.name || !o.oneway) return false; const v = leaving(o, n); return u[0] * v[0] + u[1] * v[1] < -0.85; });
  };
  for (let it = 0; it < 3; it++) for (const e of c0.data.edges) {
    if (width.has(e.id) || e.length >= 45 || !narrow(c0, e)) continue;
    const A = onward(c0, e, e.a), B = onward(c0, e, e.b), wa = A && width.get(A.id), wb = B && width.get(B.id);
    if (!wa && !wb) continue;
    if (c0.innerEdges.has(e.id)) { width.set(e.id, Math.min(wa ?? 99, wb ?? 99)); continue; }
    const k = surveyed.get(e.id);
    if (k && k.w < e.width + 0.8) continue;
    const w = Math.min(wa ?? 99, wb ?? 99, k ? k.w : 99), m = !fitted.has(e.geo[0]) && !moved.has(e.id) ? (shift.get(A?.id ?? -1) ?? shift.get(B?.id ?? -1) ?? 0) : 0;
    const [l, r] = room(c0, e, m), v = Math.floor(Math.min(w, 2 * (Math.min(l, r) - WALK)) * 10) / 10;
    if (v < e.width + 0.8) continue;
    width.set(e.id, v);
    if (m) shift.set(e.id, m);
  }
  // one width along a run of the same street where the pieces nearly agree
  for (const [id, v] of width) {
    const e = c0.data.edges[id];
    for (const n of [e.a, e.b]) {
      const o = onward(c0, e, n), w = o && width.get(o.id);
      if (o && w && w < v && v - w < 1.2) width.set(id, Math.min(width.get(id)!, w));
    }
  }
  const fits: FitRow[] = [];
  const endShift = (e: RoadEdge, n: number, v: number) => {
    const N = c0.data.nodes[n], j = c0.data.junctions[N.junction];
    if (N.boundary || (j && j.nodes.length > 1) || N.edges.some((i) => { const o = c0.data.edges[i]; return o.grade !== 'ground' || isFitted(o) || moved.has(i) || (o !== e && o.length < 12 && o.kind !== 'service' && o.name !== e.name); })) return 0;
    const o = onward(c0, e, n);
    if (!o) return N.edges.length === 1 ? v : 0;
    if (fitted.has(o.geo[0]) || (o.a === n) === (e.a === n)) return 0;
    return (v + (shift.get(o.id) ?? 0)) / 2;
  };
  for (const [id, v] of [...shift].sort((a, b) => a[0] - b[0])) {
    const e = c0.data.edges[id], [x, z] = start.get(id)!;
    fits.push([e.geo[0], x, z, r1(endShift(e, e.a, v)), r1(v), r1(endShift(e, e.b, v))]);
  }
  // neighbours that must follow a moved end
  for (const [id] of shift) for (const n of [c0.data.edges[id].a, c0.data.edges[id].b]) {
    const e = c0.data.edges[id], o = onward(c0, e, n), v = endShift(e, n, shift.get(id)!);
    if (!o || !v || shift.has(o.id) || fits.some((f) => f[0] === o.geo[0])) continue;
    const [x, z] = start.get(o.id)!, other = o.a === n ? o.b : o.a, p = onward(c0, o, other);
    const w = p && shift.has(p.id) ? endShift(p, other, shift.get(p.id)!) : 0;
    fits.push([o.geo[0], x, z, r1(o.a === n ? v : w), r1((v + w) / 2 * (o.length > 60 ? 0.5 : 1)), r1(o.a === n ? w : v)]);
  }

  // ---- parking rows on the widened layout
  const d = fitSurvey(await load(), [...SURVEY_FIT, ...fits]);
  const before = new Map(d.edges.map((e) => [e.id, e.width]));
  const head = (e: RoadEdge, white: boolean): ParkingRow => [e.geo[0], r2(e.pts[0]), r2(e.pts[2]), before.get(e.id)!, width.get(e.id) ?? 0, white ? 1 : 0];
  fitParking(d, [...width.keys()].map((id) => head(d.edges[id], false)));
  const c = new City(d), plan = new Plan(c), mod = model(c), lots1 = assign(c);
  const busy = new Map<number, Span[]>();
  for (const f of d.features) if (f.at && KEEP_CLEAR[f.kind]) (busy.get(f.at.edge) ?? busy.set(f.at.edge, []).get(f.at.edge)!).push([f.at.s - KEEP_CLEAR[f.kind], f.at.s + KEEP_CLEAR[f.kind]]);

  // a taxi stop takes a few metres of its own kerb
  const taxi = new Map<number, { side: number; cut: Span }[]>();
  for (const f of c.featureKinds.get('taxiStand') ?? []) if (f.at) {
    const r = 4 + 3 * Math.min(6, Number(f.props?.lots ?? 2) || 2);
    (taxi.get(f.at.edge) ?? taxi.set(f.at.edge, []).get(f.at.edge)!).push({ side: f.at.lat < 0 ? -1 : 1, cut: [f.at.s - r, f.at.s + r] });
  }
  const rows: ParkingRow[] = [];
  let nBays = 0, nEdges = 0, km = 0;
  const src = { ura: 0, osm: 0, hdb: 0 };
  for (const e of d.edges) {
    const estate = !!e.name && ESTATE.test(e.name);
    const row = head(e, estate || (!!e.name && OUTER.test(e.name)));
    const g = street(c, e) && (e.length - e.trimA - e.trimB >= 16 || width.has(e.id)) ? plan.edge(e.id) : null;
    if (g && !g.app.some((a) => a.bus !== 'none' || g.stops.length)) {
      const h = e.width / 2, two = e.bwd.length > 0;
      // where the surveyed kerbs lie relative to our centreline
      const k = measure(e), mid = k?.m ?? 0, half = k ? k.w / 2 : h;
      const cand: Record<number, Span[]> = { 1: [], [-1]: [] };
      const mine = lots1.get(e.id) ?? [];
      let from: keyof typeof src = 'ura';
      for (const side of [1, -1] as const) {
        const S = mine.filter((l) => (l.lat - mid) * side > 0.4 && (l.lat - mid) * side < half + 2.5).map((l) => l.s).sort((a, b) => a - b);
        for (const s of S) {
          const l = cand[side], p = l[l.length - 1];
          if (p && s - 2.7 - p[1] < 4) p[1] = s + 2.7; else l.push([s - 2.7, s + 2.7]);
        }
      }
      if (!cand[1].length && !cand[-1].length) {
        for (const w of e.ways) {
          const t = tags.get(w);
          if (!t || (!t.left && !t.right)) continue;
          from = 'osm';
          for (let s = 1; s < e.length; s += 2) {
            const f = c.at(e.id, s), q = project(t.pts, t.cum, f.x, f.z);
            if (q.dist > 5 || q.s < 0.2 || q.s > t.cum[t.cum.length - 1] - 0.2) continue;
            const o = frameAt(t.pts, t.cum, q.s), same = o.dx * f.dx + o.dz * f.dz > 0;
            for (const side of [1, -1]) if ((side > 0) === same ? t.left : t.right) cand[side].push([s - 1, s + 1]);
          }
        }
        if (!cand[1].length && !cand[-1].length && estate && k && k.w >= 6.5) { from = 'hdb'; cand[1].push([0, e.length]); cand[-1].push([0, e.length]); }
      }
      const noPark = (side: number): Span[] => {
        const o: Span[] = [];
        for (let s = 1; s < e.length; s += 2) if (cross(banned, c.at(e.id, s), 12).some((l) => Math.abs((l - mid) * side - (half - 0.6)) < 1.6)) o.push([s - 2, s + 2]);
        return o;
      };
      const endGap = (atB: boolean) => {
        const en = g.ends[atB ? 1 : 0], st = mod.net.strip(e.id), cl = mod.clearAt(st, atB);
        if (!en.j || en.through) return cl > 0 ? cl + 6 : 3;
        return Math.max(atB ? e.trimB : e.trimA, cl + 3) + 5;
      };
      const common: Span[] = [[-9, endGap(false)], [e.length - endGap(true), e.length + 9], ...(busy.get(e.id) ?? [])];
      for (const x of c.crossingsByEdge.get(e.id) ?? []) { const r = x.kind === 'informal' ? 5 : x.kind === 'zebra' ? x.width / 2 + 18 : 10; common.push([x.at.s - r, x.at.s + r]); }
      for (const q of humpsOn(c, e.id)) common.push([q.s - q.len / 2 - 2, q.s + q.len / 2 + 2]);
      for (const b of g.boxes) common.push([b.s0 - 3, b.s1 + 3]);
      for (const a of g.app) if (a.stop !== null && a.control === 'signal') common.push(a.dir === 1 ? [a.stop - 30, e.length + 9] : [-9, a.stop + 30]);
      for (let s = 3; s < e.length - 3; s += 2) { const p = c.at(e.id, s - 3), q = c.at(e.id, s + 3); if (p.dx * q.dx + p.dz * q.dz < 0.97) common.push([s - 3, s + 3]); }

      const merge = (l: Span[]) => { const o: Span[] = []; for (const [a, b] of l.slice().sort((p, q) => p[0] - q[0])) { const p = o[o.length - 1]; if (p && a <= p[1] + 0.5) p[1] = Math.max(p[1], b); else o.push([a, b]); } return o; };
      const total = (l: Span[]) => l.reduce((s, [a, b]) => s + b - a, 0);
      const keep: Record<number, Span[]> = {};
      for (const side of [1, -1] as const) {
        if ((e.twin >= 0 && side < 0) || !cand[side].length) { keep[side] = []; continue; }
        const cuts = [...common, ...g.zigs.filter((z) => z.side === side).map((z): Span => [z.s0, z.s1]), ...(taxi.get(e.id) ?? []).filter((t) => t.side === side).map((t) => t.cut)];
        // a painted taxi bay needs two lanes and lies on the left of travel
        for (const t of g.taxis) if (t.dir === side && (t.dir === 1 ? e.fwd : e.bwd).length > 1) cuts.push([t.s0 - 2, t.s1 + 2]);
        // surveyed lots outrank no-parking lines that only roughly line up
        if (from !== 'ura') cuts.push(...noPark(side));
        for (const a of g.app) if (a.stop !== null && (two ? a.dir === side : true)) cuts.push(a.dir === 1 ? [a.stop - 8, e.length + 9] : [-9, a.stop + 8]);
        // the generated kerb must run straight and unbroken along the bays
        for (let s = 1; s < e.length; s += 2) {
          const f = c.at(e.id, s), on = (o: number) => asphaltAt(c, f.x + f.dz * o * side, f.z - f.dx * o * side, f.y) !== null;
          if (!on(h - 0.4) || on(h + 1.2) || plan.road.median(e.id, side, s)) cuts.push([s - 3, s + 3]);
        }
        keep[side] = subtract(merge(cand[side]), cuts).filter(([a, b]) => b - a >= BAY_LENGTH - 0.6);
      }
      const need1 = two ? 7 : ONE_ROW, need2 = two ? 9 : TWO_ROWS;
      if (e.width < need1) keep[1] = keep[-1] = [];
      else if (keep[1].length && keep[-1].length && e.width < need2) {
        // too narrow for facing rows: the longer side keeps its bays
        const [A, B] = total(keep[1]) >= total(keep[-1]) ? [1, -1] : [-1, 1];
        keep[B] = two ? [] : subtract(keep[B], keep[A].map(([a, b]): Span => [a - 6, b + 6])).filter(([a, b]) => b - a >= BAY_LENGTH - 0.6);
      }
      const n = (keep[1].length ? 1 : 0) + (keep[-1].length ? 1 : 0);
      if (k && (n || width.has(e.id))) {
        row.push(0, 0, 0, 0);
        for (const side of [1, -1]) {
          const l: Span[] = [];
          for (const [a, b] of noPark(side)) { const p = l[l.length - 1]; if (p && a - p[1] < 5) p[1] = b; else l.push([a, b]); }
          // lines that reach near an end carry on to the corner
          for (const [a, b] of l) if (b - a >= 6) row.push(side, a < e.trimA + 8 ? 0 : r1(a + 1), b > e.length - e.trimB - 8 ? r1(e.length + 0.1) : r1(b - 1), 0);
        }
      }
      if (n) {
        nEdges++;
        for (const side of [1, -1]) for (const [a, b] of keep[side]) {
          const bays = Math.max(1, Math.round((b - a) / BAY_LENGTH)), len = Math.max(b - a, BAY_LENGTH), m = (a + b) / 2;
          row.push(side, r1(m - len / 2), r1(m + len / 2), bays);
          nBays += bays; src[from] += bays;
        }
      }
    }
    if (row[4]) km += e.length / 1000;
    if (row[4] || row.length > 6) rows.push(row);
  }
  console.log(`widened ${width.size} edges (${km.toFixed(2)} km), ${fits.length} recentred; ${nBays} bays on ${nEdges} edges`, src);
  const fmt = (r: unknown[]) => JSON.stringify(r).replace(/"/g, "'");
  fs.writeFileSync(out, `// Widened one-way streets and kerbside parking rows. Generated by surface/parking-cli.ts.
// Contains information from URA Parking Lot accessed on 2026-12-29 from data.gov.sg and from LTA DataMall
// geospatial datasets (Kerb Line, Lane Marking), made available under the Singapore Open Data Licence version 1.0.
// Contains information from HDB Carpark Information accessed on 2026-12-29 from data.gov.sg under the same licence.
// © OpenStreetMap contributors, ODbL 1.0.
import type { ParkingRow } from './parking';
import type { FitRow } from './survey-fit';

export const PARKING_SHIFT: FitRow[] = [
${fits.map((r) => fmt(r) + ',').join('\n')}
];

export const PARKING_ROWS: ParkingRow[] = [
${rows.map((r) => fmt(r) + ',').join('\n')}
];
`);
}
