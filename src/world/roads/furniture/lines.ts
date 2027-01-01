import { Grid, hash, hashStr, signedArea } from '../kit/geom';
import type { Feature, Flat2, Flat3, RoadEdge } from '../kit/types';
import { onRoute } from './districts';
import { isHeritage, type Line, type Placer } from './plan';
import { atGrade, rectOf, inBay, kitOf, isCore, onCircuit, isFast, proj, RANK, usable, Zones } from './space';
import { LINE_SIZE, type LineKind } from './specs';

// Railings, crash barriers and hoardings. Pure placement.
// Every line runs with its carriageway, or the inside of a construction site, on the LEFT.

export function lineLength(p: Flat3) { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); return l; }
export function reversed(p: Flat3): Flat3 { const o: Flat3 = []; for (let i = p.length - 3; i >= 0; i -= 3) o.push(p[i], p[i + 1], p[i + 2]); return o; }

/** Drop redundant samples, keeping spans short enough to follow slopes. */
export function simplify(p: Flat3, tol = 0.06): Flat3 {
  const n = p.length / 3;
  if (n < 3) return p;
  const o: Flat3 = [p[0], p[1], p[2]];
  let a = 0;
  while (a < n - 1) {
    let b = a + 1;
    for (let k = a + 2; k < n; k++) {
      const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2], ex = p[k * 3] - ax, ez = p[k * 3 + 2] - az, L = Math.hypot(ex, ez);
      if (L > 12 || L < 1e-3) break;
      let ok = true;
      for (let i = a + 1; i < k && ok; i++) {
        const dx = p[i * 3] - ax, dz = p[i * 3 + 2] - az, t = (dx * ex + dz * ez) / (L * L);
        ok = Math.abs(dx * ez - dz * ex) / L < tol && Math.abs(p[i * 3 + 1] - ay - (p[k * 3 + 1] - ay) * t) < 0.08;
      }
      if (!ok) break;
      b = k;
    }
    o.push(p[b * 3], p[b * 3 + 1], p[b * 3 + 2]);
    a = b;
  }
  return o;
}

/** Resample a Flat2 polyline at most `step` apart. */
function resample(p: Flat2, step: number, closed = false): Flat2 {
  const o: Flat2 = [p[0], p[1]], n = p.length;
  for (let i = 0; i < (closed ? n : n - 2); i += 2) {
    const j = (i + 2) % n, k = Math.max(1, Math.ceil(Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]) / step));
    for (let q = 1; q <= k; q++) o.push(p[i] + ((p[j] - p[i]) * q) / k, p[i + 1] + ((p[j + 1] - p[i + 1]) * q) / k);
  }
  return o;
}

const pedKind = (e: RoadEdge | null): LineKind => (e && (isCore(e.district) || e.district === 'civic-district' || inBay(e.pts[0], e.pts[2])) ? 'railDark' : 'rail');

const flatLength = (p: Flat2) => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; };
const flip2 = (p: Flat2): Flat2 => { const o: Flat2 = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

/**
 * The survey often records one railing as a row of short panels with gaps between them.
 * Join collinear panels into continuous runs; `gap` is the widest opening closed after a panel.
 */
export function joinPanels(feats: Feature[], gap: (f: Feature) => number): Feature[] {
  const short = feats.filter((f) => f.pts && f.pts.length >= 4 && !f.props?.level && !f.geo.startsWith('gr') && flatLength(f.pts) < 8 && flatLength(f.pts) > 0.2);
  const ends = new Grid<number>(8), done = new Set<number>(), used = new Set<Feature>();
  short.forEach((f, i) => { const p = f.pts!; ends.insert(rectOf(p[0], p[1]), i); ends.insert(rectOf(p[p.length - 2], p[p.length - 1]), i); });
  const extend = (run: Flat2, g: number) => {
    for (;;) {
      const n = run.length, x = run[n - 2], z = run[n - 1], L = Math.hypot(x - run[n - 4], z - run[n - 3]) || 1, dx = (x - run[n - 4]) / L, dz = (z - run[n - 3]) / L;
      let best = -1, bd = g, next: Flat2 = [];
      for (const i of ends.query(rectOf(x, z, g))) {
        if (done.has(i)) continue;
        const q = short[i].pts!, m = q.length, a = Math.hypot(q[0] - x, q[1] - z), b = Math.hypot(q[m - 2] - x, q[m - 1] - z), d = Math.min(a, b);
        if (d >= bd) continue;
        const r = a <= b ? q : flip2(q), ex = r[m - 2] - r[0], ez = r[m - 1] - r[1], el = Math.hypot(ex, ez) || 1;
        const gx = r[0] - x, gz = r[1] - z;
        if ((ex * dx + ez * dz) / el < 0.9 || gx * dx + gz * dz < -0.3 || Math.abs(gx * dz - gz * dx) > 0.7) continue;
        best = i; bd = d; next = r;
      }
      if (best < 0) return;
      done.add(best); used.add(short[best]);
      run.push(...(bd < 0.3 ? next.slice(2) : next));
    }
  };
  const out: Feature[] = [];
  short.forEach((f, i) => {
    if (done.has(i)) return;
    done.add(i);
    const g = gap(f), before = used.size;
    let run = f.pts!.slice();
    extend(run, g); run = flip2(run); extend(run, g);
    if (used.size > before) { used.add(f); out.push({ ...f, pts: run }); }
  });
  return feats.filter((f) => !used.has(f)).concat(out);
}

export function placeLines(P: Placer) {
  const c = P.c, sp = P.sp, taken = new Zones(), stops = new Zones();
  for (const it of P.items) if (it.k === 'shelter' || it.k === 'busPole') stops.add(it.x, it.z, (it.len ?? 0) / 2 + 14);
  const byStop = (x: number, z: number) => stops.hits(x, z, 0);

  const emit = (k: LineKind, run: Flat3, l: Partial<Line>, minLen: number, flip = false) => {
    if (run.length < 6 || lineLength(run) < minLen) return;
    let pts = simplify(run);
    if (flip) pts = reversed(pts);
    P.lines.push({ k, pts, seed: Math.round(pts[0] * 3 + pts[2] * 7), ...l });
    const r = LINE_SIZE[k].r;
    for (let i = 3; i < pts.length; i += 3) {
      taken.add(pts[i - 3], pts[i - 1], 0.6, pts[i - 2], pts[i], pts[i + 2]);
      sp.used.add(pts[i - 3], pts[i - 1], r, pts[i - 2], pts[i], pts[i + 2]);
    }
  };
  /** Split samples into runs wherever `f` rejects one. */
  const runs = (k: LineKind, s: Flat2, f: (x: number, z: number) => [number, number, number] | null, l: Partial<Line> = {}, minLen = 3, flip = false) => {
    let run: Flat3 = [];
    for (let i = 0; i < s.length; i += 2) {
      const q = f(s[i], s[i + 1]);
      if (q && run.length) {
        const n = run.length, ex = q[0] - run[n - 3], ez = q[2] - run[n - 1], d = Math.hypot(ex, ez);
        let brk = d > 5;
        // a kink or a hop across a lane ends the run
        if (!brk && n >= 6 && k !== 'hoarding' && k !== 'hoardingTall') {
          const ux = run[n - 3] - run[n - 6], uz = run[n - 1] - run[n - 4];
          brk = (ux * ex + uz * ez) / ((d * Math.hypot(ux, uz)) || 1) < 0.8;
        }
        if (!brk && sp.onRoad(q[0] - ex / 2, q[2] - ez / 2, 0.15)) brk = true;
        if (brk) { emit(k, run, l, minLen, flip); run = []; }
      }
      if (q) run.push(q[0], q[1], q[2]);
      else if (run.length) { emit(k, run, l, minLen, flip); run = []; }
    }
    emit(k, run, l, minLen, flip);
  };
  const clearAt = (x: number, y: number, z: number, r: number) =>
    !taken.hits(x, z, 0.3, y) && !sp.used.hits(x, z, r, y) && !sp.keepOut.hits(x, z, 0, y) && !sp.walled(x, z);

  /** A run beside edge e between s0 and s1. */
  const beside = (k: LineKind, e: RoadEdge, s0: number, s1: number, side: 1 | -1, out: number, margin = 0.3) => {
    s0 = Math.max(s0, e.trimA + 2); s1 = Math.min(s1, e.length - e.trimB - 2);
    if (s1 - s0 < 4) return;
    const pts: Flat2 = [], n = Math.ceil((s1 - s0) / 2.5);
    for (let i = 0; i <= n; i++) { const p = sp.beside(e, s0 + ((s1 - s0) * i) / n, side, out); pts.push(p.x, p.z); }
    // left of the road the carriageway lies on the right of a->b
    runs(k, pts, (x, z) => {
      const f = proj(e, x, z);
      return sp.onRoad(x, z, margin) || !clearAt(x, f.y, z, LINE_SIZE[k].r) || !sp.dry(x, z) ? null : [x, f.y, z];
    }, {}, 4, side > 0);
  };

  // ---- surveyed railings
  // shophouse streets carry panel railings along their five-foot ways
  const surveyed = joinPanels(P.feats('guardRail'), (f) => { const n = sp.near(f.pts![0], f.pts![1]); return n && isHeritage(n.e) ? 3.5 : 1.2; });
  for (const f of surveyed.concat(P.feats('fence'))) {
    if (!f.pts || f.pts.length < 4 || f.props?.level) continue;
    const e0 = f.at ? c.edge(f.at.edge) : null;
    if (e0 && !atGrade(e0)) continue;
    const vehicle = f.geo.startsWith('gr') || /vehicle|crash|beam/.test(String(f.props?.subtype ?? '')) || (!!e0 && isFast(e0));
    const med = !!e0 && e0.twin >= 0 && f.at!.lat < 0;
    // surveyed crash barriers on city streets are drawn as beam barriers; concrete only divides expressways
    const k: LineKind = f.kind === 'fence' ? 'fence' : vehicle ? (e0 && isFast(e0) && med ? 'concrete' : 'beam') : pedKind(e0);
    if (vehicle && e0 && inBay(f.x, f.z) && !isFast(e0)) continue;
    const s = resample(f.pts, 2.5), off = k === 'concrete' ? 0.7 : vehicle ? 0.8 : 0.45;

    // which way round: put the nearest carriageway on the left
    const n0 = sp.near(s[0], s[1]) ?? sp.near(s[s.length - 2], s[s.length - 1]);
    let flip = false;
    const e = n0?.e ?? e0;
    if (e) {
      const i = Math.min((s.length >> 2) * 2, s.length - 4), dx = s[i + 2] - s[i], dz = s[i + 3] - s[i + 1], q = proj(e, s[i], s[i + 1]);
      flip = dz * (q.x - s[i]) - dx * (q.z - s[i + 1]) < 0;
    }
    runs(k, s, (x, z) => {
      const n = sp.near(x, z);
      let y: number;
      if (n) {
        y = n.y;
        const sd = n.lat >= 0 ? 1 : -1, kit = k === 'fence' ? undefined : kitOf(n.e) ?? (n.e.name ? undefined : kitOf(e0));
        if (n.e.grade === 'elevated') return null;
        if (kit && inBay(x, z) && (sd < 0 && n.e.twin >= 0 ? kit.median !== 'rail' : !kit.kerbRail && !byStop(x, z))) return null;
        if (n.out < off) {
          // recorded well inside the carriageway: the survey and the modelled road disagree
          if (n.out < -2.5 || (n.s <= 0.01 || n.s >= n.e.length - 0.01)) return null;
          const p = sp.beside(n.e, n.s, sd, off);
          x = p.x; z = p.z;
          const m = sp.near(x, z, undefined, (o) => o !== n.e);
          if (m && m.out < 0.25) return null;
        }
        if (n.e.grade === 'ramp' && Math.abs(n.y - c.ground(x, z)) > 1) return null;
      } else {
        if (vehicle) return null;
        y = c.ground(x, z);
      }
      if (sp.inJunction(x, z) || !clearAt(x, y, z, 0.1) || !sp.dry(x, z)) return null;
      return [x, y, z];
    }, { geo: f.geo }, 2.5, flip);
  }

  // ---- rule-based railings
  const railRules = P.rules('guardRail');
  for (const e of c.data.edges) {
    if (e.grade !== 'ground' || c.innerEdges.has(e.id) || e.inBuilding) continue;
    if (isFast(e) || (e.kind === 'motorway' && e.speed >= 60)) {
      // expressways are barriered throughout, also where the survey has gaps
      beside('beam', e, 8, e.length - 8, 1, e.link ? 0.8 : 1.1);
      if (e.twin >= 0 && e.median >= 1) beside('concrete', e, 8, e.length - 8, -1, Math.min(e.median / 2, 1.5), 0.25);
      else if (e.link) beside('beam', e, 25, e.length - 25, -1, 0.8);
      continue;
    }
    const k = pedKind(e);
    const other = !inBay(e.pts[0], e.pts[2]) && onRoute(e);
    if (!railRules && usable(c, e) && !e.link && RANK[e.kind] >= 3 && (other || onCircuit(e) || (e.name === 'Nicoll Highway' && inBay(e.pts[0], e.pts[2])))) {
      // fill gaps in the surveyed railings along the circuit: medians, either side of bus stops, junction approaches
      // other routes keep their planted medians open
      const kit = other ? { median: 'none', kerbRail: true } : kitOf(e);
      if ((!kit || kit.median === 'rail') && e.twin >= 0 && e.median >= 1.2 && e.median < 10 && e.id < e.twin) beside(k, e, 5, e.length - 5, -1, e.median / 2);
      for (const it of P.items) {
        if (it.k !== 'shelter' || Math.abs(it.x - e.pts[0]) > e.length + 30 || Math.abs(it.z - e.pts[2]) > e.length + 30) continue;
        const q = proj(e, it.x, it.z);
        if (q.lat < 0 || q.lat - e.width / 2 > 5 || q.s <= 0 || q.s >= e.length) continue;
        beside(k, e, q.s - it.len! / 2 - 14, q.s - it.len! / 2 - 1.5, 1, 0.45);
        beside(k, e, q.s + it.len! / 2 + 1.5, q.s + it.len! / 2 + 14, 1, 0.45);
      }
      if (kit && !kit.kerbRail) continue;
      const len = 22 + hash(e.id, 5) * 14;
      for (const atB of [false, true]) {
        const j = c.data.junctions[c.data.nodes[atB ? e.b : e.a].junction];
        if (j && j.signal >= 0) beside(k, e, atB ? e.length - e.trimB - len : 0, atB ? e.length : e.trimA + len * 0.7, 1, 0.45);
      }
      continue;
    }
    if (!railRules || !usable(c, e) || RANK[e.kind] < 3 || e.link) continue;
    if (e.twin >= 0 && e.median >= 1.2 && e.median < 12 && e.id < e.twin) beside(k, e, 6, e.length - 6, -1, e.median / 2);
    for (const atB of [false, true]) {
      const node = c.data.nodes[atB ? e.b : e.a], j = c.data.junctions[node.junction];
      if (!j || j.signal < 0) continue;
      const len = 25 + hash(e.id, atB ? 1 : 2) * 15;
      beside(k, e, atB ? e.length - e.trimB - len : 0, atB ? e.length : e.trimA + len, 1, 0.45);
      if (!e.oneway) beside(k, e, atB ? e.length - e.trimB - len : 0, atB ? e.length : e.trimA + len, -1, 0.45);
    }
  }

  // ---- hoardings
  for (const f of P.feats('hoarding')) if (f.pts && f.pts.length >= 4) runs('hoarding', resample(f.pts, 2.4), (x, z) => (sp.onRoad(x, z, 1) || !sp.dry(x, z) ? null : [x, c.ground(x, z), z]), { geo: f.geo }, 4);
  for (const site of c.data.cover) {
    if (site.kind !== 'construction' || site.ring.length < 6) continue;
    const area = Math.abs(signedArea(site.ring));
    if (area < 300 || area > 150000) continue;
    const seed = hashStr(site.geo) & 0xffff, k: LineKind = area > 4000 && hash(seed, 1) < 0.5 ? 'hoardingTall' : 'hoarding';
    let along = 0;
    const s = resample(site.ring, 2.4, true);
    runs(k, s, (x, z) => {
      along += 2.4;
      if (along % 180 < 8) return null; // site gate
      const n = sp.near(x, z);
      const y = c.ground(x, z);
      if ((n && n.out < 3) || sp.inJunction(x, z) || taken.hits(x, z, 1) || sp.used.hits(x, z, 0.5) || sp.keepOut.hits(x, z, 0.5)) return null;
      const b = c.buildingAt(x, z);
      if (b && !b.construction) return null;
      if (sp.walkAt(x, z, 0.5) || !sp.dry(x, z)) return null;
      const cv = c.data.coverage;
      if (x < cv.minX + 3 || x > cv.maxX - 3 || z < cv.minZ + 3 || z > cv.maxZ - 3) return null;
      return [x, y, z];
    }, { seed, geo: site.geo }, 7, signedArea(site.ring) > 0);
  }
}
