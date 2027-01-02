import { lean } from '../../../perf/mem/workers/lean';
import { SegGrid } from '../../../perf/mem/workers/segGrid';
import type { City } from '../kit/city';
import { footwayAt, verge } from '../kit/footway';
import { bbox, frameAt, Grid, hash, inPoly, offX, offZ, segDist, signedArea } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import { occupied } from '../kit/occupied';
import type { MeshBuilder } from '../kit/mesh';
import type { Flat2 } from '../kit/types';
import { bed, flight, garden, hedge, sections, sweep, type BedOpts, type Garden, type Sec } from './beds';
import { addRing } from './clip';
import { cover as serviceCover, flight as stoneFlight, planter, type Planter } from './hero';
import { chamfer, course, Track, type Chunks } from './hero-kit';
import { heroOn } from './hero-plan';
import { H, inStretch } from './hero-surf';
import { coverIndex } from './cover';
import type { Layout, St } from './layout';
import { areaStyle, obb, onRoad } from './paths';
import { districtAt, nearRoute } from './routes';
import { named, pavingId, precinctAt, precinctUV } from './precincts';
import { CHANNEL, F_LIFT4, M, mat, sty } from './surf';
import type { TileGround } from './terrain';
import { zoneAt } from './zones';

interface Site { ctx: TileCtx; L: Layout; G: TileGround; m: MeshBuilder; lod: number; g: Garden; taken: number[]; C: Chunks | null }

/** Raised dressing stays out of cleared ground and off street furniture. */
function free(S: Site, x: number, z: number, r = 0.5) {
  const c = S.ctx.clear;
  if (inStretch(x, z) && heroOn(S.ctx.city)) return false;
  if (S.G.inHole(x, z) || occupied(S.ctx.city, x, z, r + 0.3)) return false;
  if (c.empty) return true;
  const y = S.G.y(x, z);
  return !c.blocked('props', x, z, r, y, y + 1.5) && !c.blocked('edges', x, z, r, y, y + 1) && !c.blocked('cut', x, z, r);
}

/** Split sections into runs that pass `ok`. */
function runs(sec: Sec[], ok: (q: Sec) => boolean, min = 2): Sec[][] {
  const out: Sec[][] = []; let cur: Sec[] = [];
  const flush = () => { if (cur.length >= 2 && cur[cur.length - 1].s - cur[0].s >= min) out.push(cur); cur = []; };
  for (const q of sec) ok(q) ? cur.push(q) : flush();
  flush();
  return out;
}
/** True when the whole width of a section is free. */
function clearSec(S: Site, q: Sec) {
  const r = Math.min(q.hw, 1), n = Math.ceil((q.hw - r) / 1.2);
  for (let i = -n; i <= n; i++) { const l = n ? ((q.hw - r) * i) / n : 0; if (!free(S, q.x + q.nx * l, q.z + q.nz * l, r)) return false; }
  return true;
}
const clearRun = (S: Site, sec: Sec[]) => runs(sec, (q) => clearSec(S, q), 3);
const thin = (sec: Sec[], k: number) => sec.filter((_, i) => i % k === 0 || i === sec.length - 1);

/** A bed: modelled masonry in the near chunks where the ground is level, else the swept version. */
function put(S: Site, r: Sec[], o: BedOpts & { style?: Planter['style'] }) {
  if (r.length < 2) return;
  let lo = Infinity, hi = -Infinity;
  for (const q of r) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
  if (!S.C || hi - lo > 0.25) { bed(S.m, S.g, S.lod ? thin(r, 4) : r, o); return; }
  const len = r[r.length - 1].s - r[0].s, step = Math.max(1, Math.round(r.length / Math.max(2, len / 4)));
  const t = thin(r, step), ring: number[] = [];
  for (const q of t) ring.push(q.x - q.nx * q.hw, q.z - q.nz * q.hw);
  for (let i = t.length - 1; i >= 0; i--) ring.push(t[i].x + t[i].nx * t[i].hw, t[i].z + t[i].nz * t[i].hw);
  const kerb = Math.max(0.2, o.kerb ?? 0.2), mid = r[r.length >> 1];
  const style = o.style ?? (o.dark ? 'dark' : (o.rim ?? 0) >= 0.4 || kerb >= 0.45 ? 'seat' : 'ashlar');
  const p: Planter = { ring, top: hi + kerb, style, fill: o.fill === 'lawn' ? 'lawn' : 'mixed', seed: o.seed ?? 1, led: o.led };
  S.C.add(mid.x, mid.z, (m, cheap) => planter(m, null, p, lo, cheap), (o.glow ?? 0) > 0.2);
  // keep planting inside the wider coping
  bed(null, S.g, r.map((q) => ({ ...q, y: hi - 0.07 })), { ...o, kerb, rim: kerb < 0.36 ? 0.25 : style === 'ashlar' ? 0.4 : 0.5 });
}
function place(S: Site, sec: Sec[], o: BedOpts) {
  for (const r of clearRun(S, sec)) put(S, r, { glow: 0.2, lod: S.lod, ...o });
}
const line = (S: Site, path: number[], hw: number | ((s: number) => number), step = 1.5) => sections(path, hw, (x, z) => S.G.y(x, z), step);

/** Flat inlay on the ground in a precinct's grid. */
function inlay(S: Site, ring: Flat2, id: number, pr: string, lift: number, tint: number | readonly number[] = 1, glow = 0.2) {
  const ed = S.G.mask.slice(); addRing(ed, ring);
  const P = named(pr);
  mat(S.m, id + lift, tint, 1, glow);
  S.G.fill(S.m, S.G.region(ed, bbox(ring), true), (x, z, o) => precinctUV(P, x, z, o), false, 0.014);
}
const circle = (x: number, z: number, r: number, n = 24) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, z + Math.sin((i / n) * 6.2832) * r]).flat();

// ---- Clifford Square, between Fullerton Road and the bay

/** Outer edge of the road's own verge and footway, sampled along z. */
function kerbEdge(city: City) {
  return city.memo('ground.cliffordEdge', () => {
    const out: { z: number; kerb: number; verge: number; outer: number; y: number }[] = [];
    for (let z = -204; z <= -108; z += 2) {
      let x = 62;
      while (x > 0 && !footwayAt(city, x, z)) x -= 0.5;
      if (x <= 0) continue;
      let lo = x, hi = x + 0.5;
      for (let i = 0; i < 4; i++) { const mid = (lo + hi) / 2; if (footwayAt(city, mid, z)) lo = mid; else hi = mid; }
      const outer = hi;
      let k = lo;
      for (; k > lo - 8; k -= 0.2) { const f = footwayAt(city, k, z); if (!f || f.kind === 'road') break; }
      const v = footwayAt(city, k + 0.6, z);
      let q = NaN;
      if (v?.kind === 'verge') for (q = k + 0.6; q < outer && footwayAt(city, q, z)?.kind === 'verge'; q += 0.2);
      out.push({ z, kerb: k + 0.1, verge: q, outer, y: v?.y ?? 4.15 });
    }
    return out;
  });
}

function clifford(S: Site) {
  const E = kerbEdge(S.ctx.city);
  if (E.length < 10) return;
  const edge = (z: number) => { let i = 0; while (i < E.length - 2 && E[i + 1].z < z) i++; const a = E[i], b = E[i + 1], t = Math.min(1, Math.max(0, (z - a.z) / (b.z - a.z))); return a.outer + (b.outer - a.outer) * t; };
  // Travelling south (+z), left (+x) is toward the bay.
  // Clipped hedge on the grass verge, behind the kerbside railings and pots.
  const V = E.filter((e) => e.verge - e.kerb > 1.6 && e.z >= -200 && e.z <= -156);
  if (!S.lod && V.length > 3) {
    const sec = sections(V.flatMap((e) => [e.verge - 0.45, e.z]), 0.4, (_, z) => V.reduce((p, e) => (Math.abs(e.z - z) < Math.abs(p.z - z) ? e : p)).y, 1);
    for (const r of runs(sec, (q) => free(S, q.x, q.z, 0), 3)) {
      hedge(S.g, r, () => 0, -0.02, 11);
      S.g.clearances.push({ corridor: r.filter((_, i) => i % 4 === 0 || i === r.length - 1).map((q) => [q.x, q.z]), halfWidth: 1, affects: 'understory' });
    }
  }
  // Deep planted border between the footway and the square; it steps back around furniture.
  ([[-194, -176, 0.5, 45], [-172, -158, 0.5, 43], [-154, -139, 3.2, 43]] as const).forEach(([z0, z1, gap, east], i) => {
    const A: number[] = [], B: number[] = [];
    for (let z = z0; z <= z1; z++) {
      let a = edge(z) + gap;
      const b = Math.max(a + 3, Math.min(east, a + 9));
      while (a < b - 1.8 && occupied(S.ctx.city, a + 0.6, z, 1.1)) a += 0.5;
      A.push(a); B.push(b);
    }
    const sm = A.map((_, k) => Math.max(...A.slice(Math.max(0, k - 2), k + 3)));
    const sec: Sec[] = sm.map((a, k) => {
      const x = (a + B[k]) / 2, z = z0 + k;
      return { x, z, nx: 1, nz: 0, hw: (B[k] - a) / 2, y: S.G.y(x, z), s: k };
    });
    place(S, sec, { kerb: 0.3, rim: 0.25, fill: 'mixed', seed: 20 + i, led: i === 1 });
  });
  // Border continuing beside the service lane toward the footbridge.
  {
    const path: number[] = [];
    for (let z = -128; z <= -110; z += 2) path.push(edge(z) + 1.6, z);
    place(S, line(S, path, 1.1, 2), { kerb: 0.25, fill: 'hedge', seed: 31 });
  }
  // Lawn panel with a granite seat edge in the middle of the square.
  place(S, line(S, [50.6, -182, 49.6, -156], (s) => 3.2 - Math.max(0, 2 - Math.min(s, 26 - s)) * 0.5, 1), { kerb: 0.42, rim: 0.45, fill: 'lawn', led: true });
  // Round fountain basin in a ring of setts.
  const fx = 57.5, fz = -168;
  if (free(S, fx, fz, 2.4)) {
    const ring = circle(fx, fz, 2.3, 20), y = S.G.y(fx, fz);
    sweep(S.m, sections([...ring, ring[0], ring[1]], 0.22, () => y, 2), () => [[-0.22, 0], [-0.22, 0.45], [0.22, 0.45], [0.22, 0.2]], M.dressed, 1, 0.5, false);
    mat(S.m, M.water, 1.3, 1, 1.5);
    S.m.poly(circle(fx, fz, 2.1, 20), y + 0.32);
    if (!S.lod) { const s = S.ctx.mesh('solid'); s.use('paint', 0xe8f0f4, 1); s.cyl(fx, y + 0.3, fz, 0.3, 0.07, 2.4, 8); }
  }
  if (!heroOn(S.ctx.city)) inlay(S, circle(fx, fz, 3.6), M.paving + sty(pavingId('setts')), 'clifford', F_LIFT4, 1.1);
  // Brick-toned apron in front of Clifford Pier.
  inlay(S, [30, -136, 54, -136, 55, -129.8, 29.5, -130.5], M.paving + sty(pavingId('brickwork')), 'clifford', F_LIFT4, [1.2, 1.5, 1.7]);
}

// ---- dressing behind the promenade

interface WSeg { ax: number; az: number; bx: number; bz: number; hw: number; road: boolean }
function obstacles(city: City) {
  return city.memo('ground.obstacles', () => {
    const packed = lean.on ? new SegGrid(16) : null, g = new Grid<WSeg>(16);
    const add = packed ? (ax: number, az: number, bx: number, bz: number, hw: number, road = false) => packed.add(ax, az, bx, bz, hw, road) : (ax: number, az: number, bx: number, bz: number, hw: number, road = false) => g.insert({ minX: Math.min(ax, bx) - hw, minZ: Math.min(az, bz) - hw, maxX: Math.max(ax, bx) + hw, maxZ: Math.max(az, bz) + hw }, { ax, az, bx, bz, hw, road });
    for (const w of city.data.walks) {
      if (w.owner === 'none' || (w.grade === 'elevated' && w.pts[1] > city.ground(w.pts[0], w.pts[2]) + 4)) continue;
      for (let i = 0; i + 5 < w.pts.length; i += 3) add(w.pts[i], w.pts[i + 2], w.pts[i + 3], w.pts[i + 5], Math.min(w.width || 2, 4) / 2 + 0.8);
    }
    for (const e of city.data.edges) {
      if (e.grade === 'tunnel') continue;
      for (let i = 0; i + 5 < e.pts.length; i += 3) add(e.pts[i], e.pts[i + 2], e.pts[i + 3], e.pts[i + 5], e.width / 2 + Math.max(e.walkL, e.walkR) + 1.5, true);
    }
    for (const f of city.data.features) if (/^(lamp|bench|bin|busStop|mrtEntrance|lift|cabinet|lifeRing|hydrant|bikeParking|taxiStand|tree)$/.test(f.kind)) add(f.x, f.z, f.x, f.z, f.kind === 'mrtEntrance' || f.kind === 'busStop' ? 8 : 1.2);
    return packed ? packed.seal() : g;
  });
}
function open(S: Site, x: number, z: number, r: number, roadside = false) {
  const c = S.ctx.city;
  if (!S.L.land(x, z) || !S.L.land(x + r, z) || !S.L.land(x - r, z) || !S.L.land(x, z + r) || !S.L.land(x, z - r)) return false;
  if (c.buildingAt(x, z) || c.buildingAt(x + r + 1, z) || c.buildingAt(x - r - 1, z) || c.buildingAt(x, z + r + 1) || c.buildingAt(x, z - r - 1)) return false;
  for (const w of obstacles(c).cell(x, z)) {
    const d = segDist(x, z, w.ax, w.az, w.bx, w.bz);
    // beside a road the generated footway decides, but other carriageways still count
    if (roadside && w.road ? d < 4 : d < w.hw + r) return false;
  }
  for (let i = 0; i < S.taken.length; i += 2) if (Math.hypot(S.taken[i] - x, S.taken[i + 1] - z) < r + 4) return false;
  return !footwayAt(c, x, z) && free(S, x, z, r);
}

/** Sections offset inland from a run of shore stations. */
function behind(S: Site, st: St[], off: number, hw: number): Sec[] {
  const path: number[] = [];
  for (const o of st) { const l = Math.hypot(o.nx, o.nz) || 1, k = Math.min(l, 1.15) / l; path.push(o.x + o.nx * k * off, o.z + o.nz * k * off); }
  return line(S, path, hw, 2);
}

/** Per front: offset of the back edge (behind the furniture row), period and length of each piece. */
const DRESS: Record<string, { off: number; every: number; len: number; hw: number; opts: BedOpts[] }> = {
  olympic: { off: 12.5, every: 40, len: 26, hw: 2.2, opts: [{ kerb: 0.45, rim: 0.5, dark: true, fill: 'lawn', led: true }, { kerb: 0.45, rim: 0.5, dark: true, fill: 'mixed', led: true }] },
  bayfront: { off: 14.5, every: 32, len: 18, hw: 1.4, opts: [{ kerb: 0.45, fill: 'mixed', led: true }, { kerb: 0.45, fill: 'hedge', led: true }] },
  artscience: { off: 10, every: 36, len: 14, hw: 1.2, opts: [{ kerb: 0.4, fill: 'hedge', mix: 'broadleaf-cluster' }] },
  fullerton: { off: 9, every: 18, len: 12, hw: 0.8, opts: [{ kerb: 0.5, fill: 'hedge', led: true }] },
  esplanade: { off: 11.5, every: 36, len: 22, hw: 2.5, opts: [{ kerb: 0.4, fill: 'mixed', mix: 'mix-flowering' }, { kerb: 0.4, fill: 'mixed' }] },
  promontory: { off: 9, every: 30, len: 22, hw: 1.2, opts: [{ kerb: 0.2, rim: 0.25, fill: 'hedge' }] },
  river: { off: 9, every: 30, len: 14, hw: 1, opts: [{ kerb: 0.35, fill: 'hedge', mix: 'mix-flowering' }] },
  boatquay: { off: 7.5, every: 26, len: 12, hw: 0.9, opts: [{ kerb: 0.4, fill: 'hedge' }, { kerb: 0.45, fill: 'mixed', mix: 'mix-flowering' }] },
  clarkequay: { off: 8, every: 30, len: 14, hw: 1.2, opts: [{ kerb: 0.45, fill: 'mixed', led: true }, { kerb: 0.45, fill: 'hedge', led: true }] },
  robertson: { off: 8, every: 36, len: 14, hw: 1.1, opts: [{ kerb: 0.4, fill: 'mixed' }, { kerb: 0.3, fill: 'hedge' }] },
  outer: { off: 8, every: 48, len: 14, hw: 1.2, opts: [{ kerb: 0.4, fill: 'hedge' }, { kerb: 0.4, fill: 'mixed' }] },
};

function frontage(S: Site) {
  const seen = new Set<number>();
  for (const { r, i } of S.L.segsIn(S.ctx.rect)) {
    const o = r.st[i], D = DRESS[o.front];
    if (!D || o.kind === 'steps' || o.kind === 'lowwalk') continue;
    const k = Math.floor(o.s / D.every), key = k * 4096 + S.L.runs.indexOf(r);
    if (seen.has(key)) continue;
    seen.add(key);
    const s0 = k * D.every + 4, s1 = s0 + D.len;
    let a = i; while (a > 0 && r.st[a].s > s0) a--;
    while (a < r.st.length - 1 && r.st[a].s < s0) a++;
    let b = a; while (b < r.st.length - 1 && r.st[b + 1].s <= s1) b++;
    const st = r.st.slice(a, b + 1);
    if (st.length < 3 || !S.ctx.owns(st[0].x, st[0].z)) continue;
    if (st.some((q) => q.front !== o.front || !q.open || q.under || q.d > 0)) continue;
    // skip tight corners
    const f = st[0], l = st[st.length - 1];
    if ((f.nx * l.nx + f.nz * l.nz) / (Math.hypot(f.nx, f.nz) * Math.hypot(l.nx, l.nz)) < 0.8) continue;
    if (S.ctx.quality === 'low' && k % 2) continue;
    const opts = { ...D.opts[Math.floor(hash(k, 3) * D.opts.length)], seed: k, lod: S.lod, glow: 0.25 };
    for (const shift of [0, 2, 4, 7, 10]) {
      const sec = behind(S, st, D.off + shift, D.hw);
      const ok = runs(sec, (q) => open(S, q.x, q.z, D.hw), 5);
      if (!ok.length) continue;
      for (const q of ok) {
        put(S, q, opts);
      }
      break;
    }
  }
}

/** Lit seating steps rising from the Bayfront boardwalk toward the podium. */
function bayfrontSteps(S: Site) {
  const spots = [[479, 53, 468, 69], [501, 30, 486, 42], [638, -178, 624, -167], [662, -250, 658, -232]];
  for (const [x0, z0, x1, z1] of spots) {
    if (!S.ctx.owns(x0, z0) || !S.L.land(x0, z0) || !S.L.segsIn(bbox([x0, z0, x1, z1]), 25).some(({ r, i }) => r.st[i].front === 'bayfront')) continue;
    const base = line(S, [x0, z0, x1, z1], 1, 2);
    // slide inland until the flight clears the furniture row
    for (const d of [0, 2, 4, 6]) {
      const sec = base.map((q) => ({ ...q, x: q.x + q.nx * d, z: q.z + q.nz * d }));
      if (!sec.every((q) => [1, 3.5].every((l) => free(S, q.x + q.nx * l, q.z + q.nz * l, 1.3) && !S.ctx.city.buildingAt(q.x + q.nx * (l + 1.5), q.z + q.nz * (l + 1.5))))) continue;
      for (const q of sec) S.taken.push(q.x + q.nx * 2.2, q.z + q.nz * 2.2);
      if (S.C) {
        const a = sec[0], b = sec[sec.length - 1];
        S.C.add(x0, z0, (m, cheap) => stoneFlight(m, { a: [a.x, a.z], b: [b.x, b.z], n: 4, rise: 0.17, tread: 0.5, landing: 2.5, id: H.stone }, a.y, cheap), true);
      } else flight(S.m, sec, 0, 4, 0.17, 0.5, 2.5, M.dressed, 0.6, !S.lod);
      put(S, sec.map((q) => ({ ...q, x: q.x + q.nx * 3.6, z: q.z + q.nz * 3.6, y: q.y + 0.68, hw: 0.7 })), { kerb: 0.35, fill: 'hedge', lod: S.lod, glow: 0.6, seed: x0 });
      break;
    }
  }
}

/** Low granite edging where mapped lawns meet paving. */
function lawnEdges(S: Site) {
  if (S.lod || S.ctx.quality === 'low') return;
  const idx = coverIndex(S.ctx.city);
  let budget = 160;
  for (const c of S.ctx.city.coverIn(S.ctx.rect)) {
    if ((c.kind !== 'grass' && c.kind !== 'garden' && c.kind !== 'meadow') || S.ctx.clear.isReplaced(c.geo)) continue;
    const ci = idx.get(c)!;
    if (ci.area < 60 || ci.area > 15000) continue;
    const r = c.ring;
    for (let i = 0; i < r.length && budget > 0; i += 2) {
      const j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 3 || !S.ctx.owns((ax + bx) / 2, (az + bz) / 2) || !precinctAt(ax, az)) continue;
      const sec = line(S, [ax, az, bx, bz], 0.1, 4);
      for (const q of runs(sec, (p) => free(S, p.x, p.z, 0.3) && S.L.land(p.x, p.z) && !onRoad(S.ctx.city, p.x, p.z) && !S.ctx.city.buildingAt(p.x, p.z) && !footwayAt(S.ctx.city, p.x, p.z) && !obstacles(S.ctx.city).cell(p.x, p.z).some((w) => segDist(p.x, p.z, w.ax, w.az, w.bx, w.bz) < w.hw - 1.2), 3)) {
        const s2 = [q[0], q[q.length - 1]];
        if (S.C) { edging(S, s2[0].x, s2[0].z, s2[1].x, s2[1].z, budget); budget--; continue; }
        sweep(S.m, s2, () => [[-0.1, -0.05], [-0.1, 0.1], [0.1, 0.1], [0.1, -0.05]], M.dressed, 0.9, 0, false);
        budget--;
      }
    }
  }
}

/** Bevelled kerb units along a straight edge. */
function edging(S: Site, ax: number, az: number, bx: number, bz: number, seed: number, id: number = H.stone, h = 0.1) {
  const T = new Track([ax, az, bx, bz]);
  if (T.len < 1) return;
  const ya = S.G.y(ax, az), yb = S.G.y(bx, bz);
  S.C!.add((ax + bx) / 2, (az + bz) / 2, (m, cheap) => {
    if (!cheap) course(m, T, 0, T.len, chamfer(-0.1, 0.1, -0.08, h, 0.02), id, 1.2, { foot: 0, seed, tint: 0.95, base: (s) => ya + ((yb - ya) * s) / T.len, ao: [0.7, 1, 1, 1, 1, 0.7] });
  });
}

const STYLE: Record<string, Planter['style']> = { cbd: 'seat', chinatown: 'ashlar', river: 'ashlar', civic: 'ashlar', bugis: 'render', gardens: 'render', west: 'render', rest: 'render' };

/** Raised planters behind the footways of main roads, densest along race routes. */
function streetside(S: Site) {
  const city = S.ctx.city, idx = coverIndex(city);
  let left = 14;
  for (const e of city.edgesIn(S.ctx.rect)) {
    if (left <= 0) break;
    if (e.grade !== 'ground' || e.link || e.kind === 'service' || e.kind === 'minor' || e.kind === 'motorway' || e.length < 50) continue;
    const mid = frameAt(e.pts, e.cum, e.length / 2), route = nearRoute(mid.x, mid.z, 40);
    const zn = zoneAt(mid.x, mid.z);
    if (!route && zn !== 'core' && zn !== 'civic' && zn !== 'bay') continue;
    const every = route ? 34 : 60, len = 10, hw = 0.9;
    for (const side of [1, -1] as const) {
      if ((side > 0 ? e.walkL : e.walkR) < 1) continue;
      for (let s = e.trimA + 18; s + len < e.length - e.trimB - 18 && left > 0; s += every) {
        const f = frameAt(e.pts, e.cum, s + len / 2);
        if (!S.ctx.owns(f.x, f.z)) continue;
        const v = verge(city, e, s + len / 2, side);
        if (v.outer - v.kerb < 1) continue;
        // find the real back of the footway
        let out = v.outer;
        for (let k = 0; k < 12 && footwayAt(city, offX(f, side * out), offZ(f, side * out)); k++) out += 0.5;
        const path: number[] = [];
        for (let t = 0; t <= len; t += 2.5) { const g = frameAt(e.pts, e.cum, s + t), l = side * (out + 0.5 + hw); path.push(offX(g, l), offZ(g, l)); }
        const sec = line(S, path, hw, 2.5);
        const ok = sec.every((q) => {
          if (!open(S, q.x, q.z, hw, true) || [-1, 1].some((k) => { const x = q.x + q.nx * k * (hw + 0.2), z = q.z + q.nz * k * (hw + 0.2); return footwayAt(city, x, z) || onRoad(city, x, z); })) return false;
          if (Math.abs(q.y - v.top) > 0.8 || occupied(city, q.x, q.z, hw + 1.5)) return false;
          // lawns and parks keep their own trees and planting
          return !city.coverAt(q.x, q.z).some((c) => c.kind === 'construction' || c.kind === 'parking' || c.kind === 'pitch' || c.kind === 'grass' || c.kind === 'park' || c.kind === 'garden' || c.kind === 'meadow' || idx.get(c)?.c.kind === 'wood');
        });
        if (!ok) continue;
        const seed = Math.round(f.x * 7 + f.z * 13), style = STYLE[districtAt(f.x, f.z).name];
        put(S, sec, { kerb: 0.45, fill: hash(seed, 2) < 0.5 ? 'hedge' : 'mixed', mix: 'ixora', seed, style, lod: S.lod, glow: 0 });
        S.g.clearances.push({ corridor: [[sec[0].x, sec[0].z], [sec[sec.length - 1].x, sec[sec.length - 1].z]], halfWidth: hw + 0.8, affects: 'trees' });
        for (const q of sec) S.taken.push(q.x, q.z);
        left--;
      }
    }
  }
}

/** Kerbed borders, a planter or two and service covers on mapped plazas. */
function plazas(S: Site) {
  const city = S.ctx.city, idx = coverIndex(city);
  let budget = 120;
  for (const c of city.coverIn(S.ctx.rect)) {
    if (c.kind !== 'plaza' || S.ctx.clear.isReplaced(c.geo)) continue;
    const ci = idx.get(c)!;
    if (ci.area < 150 || ci.area > 12000) continue;
    const f = obb(c.ring), st = areaStyle(ci, f.cx, f.cz);
    if (!st || st.id === M.timber || precinctAt(f.cx, f.cz) || inStretch(f.cx, f.cz)) continue;
    const r = c.ring, sg = signedArea(r) < 0 ? 1 : -1;
    for (let i = 0; i < r.length && budget > 0; i += 2) {
      const j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 4 || !S.ctx.owns((ax + bx) / 2, (az + bz) / 2)) continue;
      const sec = line(S, [ax, az, bx, bz], 0.1, 3);
      // only where the plaza meets open ground
      const ox = (-(bz - az) / len) * sg, oz = ((bx - ax) / len) * sg;
      for (const q of runs(sec, (p) => free(S, p.x, p.z, 0.2) && S.L.land(p.x + ox * 2, p.z + oz * 2) && !onRoad(city, p.x, p.z) && !footwayAt(city, p.x, p.z) && !city.buildingAt(p.x + ox, p.z + oz) && !city.coverAt(p.x + ox * 1.5, p.z + oz * 1.5).some((k) => k.kind === 'plaza') && !obstacles(city).cell(p.x, p.z).some((w) => segDist(p.x, p.z, w.ax, w.az, w.bx, w.bz) < w.hw - 0.6), 2.5)) {
        edging(S, q[0].x, q[0].z, q[q.length - 1].x, q[q.length - 1].z, i + budget); budget--;
      }
    }
    if (!S.ctx.owns(f.cx, f.cz) || !inPoly(c, f.cx, f.cz)) continue;
    const W = (u: number, v: number) => [f.cx + f.dx * u - f.dz * v, f.cz + f.dz * u + f.dx * v];
    const inside = (x: number, z: number, m: number) => [[m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => inPoly(c, x + a, z + b));
    if (ci.area > 500 && f.hw > 7) {
      const n = Math.min(3, Math.floor(f.hl / 12));
      for (let k = 0; k < n; k++) {
        const u = ((k + 0.5) / n - 0.5) * f.hl * 1.5;
        for (const v of [f.hw * 0.45, -f.hw * 0.45, 0]) {
          const sec = line(S, [...W(u - 4, v), ...W(u + 4, v)], 1.3, 2);
          if (!sec.every((q) => inside(q.x, q.z, 3) && open(S, q.x, q.z, 1.3))) continue;
          put(S, sec, { kerb: 0.45, fill: 'mixed', mix: 'mix-flowering', seed: Math.round(f.cx) + k, style: STYLE[districtAt(f.cx, f.cz).name], led: nearRoute(f.cx, f.cz), glow: 0.25 });
          for (const q of sec) S.taken.push(q.x, q.z);
          break;
        }
      }
    }
    for (let k = 0; k < Math.min(4, 1 + ci.area / 800); k++) {
      const [x, z] = W((hash(k, Math.round(f.cx)) - 0.5) * f.hl * 1.4, (hash(k, Math.round(f.cz)) - 0.5) * f.hw * 1.4);
      if (!inside(x, z, 1.5) || !free(S, x, z, 0.6) || city.buildingAt(x, z) || footwayAt(city, x, z) || onRoad(city, x, z)) continue;
      if (S.taken.some((t, i) => !(i & 1) && Math.hypot(t - x, S.taken[i + 1] - z) < 2.5)) continue;
      S.C!.add(x, z, (m, cheap) => { if (!cheap) serviceCover(m, x, S.G.y(x, z) + 0.01, z, f.dx, f.dz); });
    }
  }
}

export function buildLandscape(ctx: TileCtx, L: Layout, G: TileGround, C: Chunks | null = null) {
  if (!L.bay || ctx.lod === 2) return;
  const S: Site = { ctx, L, G, m: ctx.mesh(CHANNEL), lod: ctx.lod, g: garden(), taken: [], C };
  if (ctx.owns(45, -165)) clifford(S);
  bayfrontSteps(S);
  frontage(S);
  if (C) {
    plazas(S);
    streetside(S);
  }
  lawnEdges(S);
  if (S.g.lines.length || S.g.plants.length || S.g.clearances.length) ctx.plant(S.g);
}
