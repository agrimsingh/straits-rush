// Walks, structures, shores and area features.
import { bbox, cumulative, frameAt, Grid, inPoly, lerp, project } from '../kit/geom';
import { KERB_HEIGHT, type Cover, type Crossing, type Feature, type Flat2, type Junction, type Poly, type Rect, type RoadEdge, type Shore, type Structure, type WalkEdge } from '../kit/types';
import { RANK } from '../sim/movements';
import { districtAt } from './districts';
import { at, flat, poly, push, r2, type G, type Net, type SegIndex } from './common';
import type { GeoSource, V1Street } from './geo';
import { DECK_DEPTH } from './heights';

export interface Ctx {
  net: Net; idx: SegIndex; T: (x: number, z: number) => number; isLand: (x: number, z: number) => boolean;
  waterAt: (x: number, z: number) => { y: number; kind: string; nav: boolean; name: string | null; area: number } | null;
  inBuilding: (x: number, z: number) => boolean; coverage: Rect; waterY: number; v1: V1Street; bridges: G[];
  junctions: Junction[]; crossings: Crossing[];
}
const LANDMARKS: [RegExp, string][] = [[/helix/i, 'helix-bridge'], [/anderson bridge/i, 'anderson-bridge'], [/cavenagh/i, 'cavenagh-bridge'], [/jubilee/i, 'jubilee-bridge'], [/skyway/i, 'supertrees']];
const mid = (p: number[]): [number, number] => {
  const k = Math.floor((p.length / 3 - 1) / 2) * 3;
  return k + 5 < p.length ? [(p[k] + p[k + 3]) / 2, (p[k + 2] + p[k + 5]) / 2] : [p[k], p[k + 2]];
};
function densify(p: [number, number][], step: number): [number, number][] {
  const o = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], [bx, bz] = p[i], d = Math.hypot(bx - ax, bz - az);
    if (d < 0.05 && i < p.length - 1) continue;
    const k = Math.max(1, Math.ceil(d / step));
    for (let j = 1; j <= k; j++) o.push([lerp(ax, bx, j / k), lerp(az, bz, j / k)]);
  }
  return o;
}

export function buildWalks(c: Ctx, raw: G) {
  const walks: WalkEdge[] = [], walkGeo: G[] = [];
  const bname = new Map<string, G>(c.bridges.filter((b) => b.edge).map((b) => [b.edge, b]));
  const cGrid = new Grid<Crossing>(32), cPos = c.crossings.map((q) => { const e = c.net.edges[q.at.edge]; const f = frameAt(e.pts, e.cum, q.at.s); cGrid.insert(at(f.x, f.z), q); return f; });
  const ground = (e: RoadEdge) => e.grade === 'ground' || e.grade === 'ramp';
  const deck = (e: RoadEdge) => e.grade === 'elevated' || e.grade === 'ramp';
  for (const w of raw.edges) {
    if (w.tunnel || w.layer < 0 || w.passage || w.class === 'corridor' || !w.points || w.points.length < 2) continue;
    const up = !!w.bridge || w.layer > 0;
    const d = densify(w.points, 8);
    if (d.length < 2) continue;
    const kind: WalkEdge['kind'] = w.subtype === 'sidewalk' ? 'sidewalk' : w.subtype === 'crossing' ? 'crossing' : w.class === 'cycleway' || w.class === 'steps' || w.class === 'pedestrian' || w.class === 'path' ? w.class : 'footway';
    // sample up to 7 points for ownership
    const n = Math.min(d.length, 7);
    let along = 0, across = 0, inside = 0;
    const votes = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const k = Math.min(d.length - 2, Math.floor((i * (d.length - 1)) / n)), a = d[k], b = d[k + 1];
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      if (c.inBuilding(x, z)) inside++;
      for (const h of c.idx.near(x, z, 24, up ? deck : ground)) {
        if (h.e.kind === 'service' || (h.e.kind === 'motorway')) continue;
        const out = h.dist - h.e.width / 2, cos = Math.abs(h.dx * dx + h.dz * dz);
        const side = h.lat > 0 ? h.e.walkL : h.e.walkR;
        if (cos > 0.8 && out < (up ? 6 : 6.5) && out > -h.e.width && (side > 0 || kind === 'sidewalk' || up)) { along++; votes.set(h.e.id, (votes.get(h.e.id) ?? 0) + 1); break; }
        if (out < 0.5 && cos < 0.6) { across++; break; }
      }
    }
    if (!up && inside > n * 0.7 && w.length < 80 && (w.covered || w.level)) continue;
    const edge = [...votes].sort((p, q) => q[1] - p[1])[0]?.[0];
    const alongside = along >= Math.ceil(n * 0.6);
    let owner: WalkEdge['owner'];
    let crossing: Crossing | undefined;
    if (kind === 'crossing' || (!up && across > n * 0.5 && w.length < 45 && kind === 'footway')) {
      const a = d[0], b = d[d.length - 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      crossing = cGrid.query(at(mx, mz, 15)).sort((p, q) => Math.hypot(cPos[p.id].x - mx, cPos[p.id].z - mz) - Math.hypot(cPos[q.id].x - mx, cPos[q.id].z - mz))[0];
      if (crossing && Math.hypot(cPos[crossing.id].x - mx, cPos[crossing.id].z - mz) > 14) crossing = undefined;
    }
    if (kind === 'crossing' || w.subtype === 'traffic_island' || (crossing && across > n * 0.5 && kind !== 'pedestrian')) owner = 'none';
    else if (up) owner = 'structures';
    else if (w.covered && w.class === 'footway') owner = 'structures';
    else if (alongside && (kind === 'sidewalk' || kind === 'footway')) owner = 'surface';
    else owner = 'ground';
    if (!up && across > n * 0.8 && w.length < 45 && kind !== 'pedestrian') owner = 'none';
    const pts: number[] = [];
    for (const [x, z] of d) {
      let y = c.T(x, z);
      if (!up && (alongside || crossing || across)) {
        const h = c.idx.near(x, z, 20, ground)[0];
        if (h && h.dist < h.e.width / 2 + 8) y = h.y + (h.dist > h.e.width / 2 && h.e.kind !== 'service' ? KERB_HEIGHT : 0);
      }
      pts.push(r2(x), r2(y), r2(z));
    }
    const wk: WalkEdge = { id: walks.length, geo: w.id, kind: crossing && kind === 'footway' ? 'crossing' : kind, name: w.name ?? bname.get(w.id)?.name ?? null, pts, width: w.width ?? 2, grade: up ? 'elevated' : 'ground', covered: !!w.covered, layer: w.layer ?? 0, surface: w.surface ?? null, owner, structure: -1, from: w.from, to: w.to };
    if (alongside && edge !== undefined) wk.edge = edge;
    if (crossing) wk.crossing = crossing.id;
    walks.push(wk); walkGeo.push(w);
  }

  // Components of elevated walks get one coherent profile.
  const adj = new Map<string, WalkEdge[]>(), foot = new Set<string>();
  for (const w of walks) for (const n of [w.from!, w.to!]) { if (w.grade === 'elevated') push(adj, n, w); else foot.add(n); }
  const done = new Set<number>();
  for (const w0 of walks) {
    if (w0.grade !== 'elevated' || done.has(w0.id)) continue;
    const comp = [w0]; done.add(w0.id);
    for (let i = 0; i < comp.length; i++) for (const n of [comp[i].from!, comp[i].to!]) for (const o of adj.get(n) ?? []) if (!done.has(o.id)) { done.add(o.id); comp.push(o); }
    let wet = 0, tot = 0, road = -Infinity, par = 0, len = 0, base = 0, layer = 0;
    const host = new Map<number, RoadEdge>();
    let deckOf: RoadEdge | null = null;
    for (const w of comp) {
      const cum = cumulative(w.pts); len += cum[cum.length - 1]; layer = Math.max(layer, w.layer);
      for (let i = 0; i < w.pts.length - 3; i += 3) {
        const x = (w.pts[i] + w.pts[i + 3]) / 2, z = (w.pts[i + 2] + w.pts[i + 5]) / 2, l = cum[i / 3 + 1] - cum[i / 3] || 1;
        tot += l; base += c.T(x, z) * l;
        const wa = c.waterAt(x, z);
        if (wa) wet += l;
        if (w.edge !== undefined) host.set(w.id, c.net.edges[w.edge]);
        for (const h of c.idx.near(x, z, 16, ground)) {
          if (h.dist > h.e.width / 2 + 0.5 || h.e.kind === 'service') continue;
          const cos = Math.abs((h.dx * (w.pts[i + 3] - w.pts[i]) + h.dz * (w.pts[i + 5] - w.pts[i + 2])) / l);
          if (cos < 0.7 || h.e.kind === 'motorway') road = Math.max(road, h.y + 5.7 + DECK_DEPTH * 0.7);
        }
        for (const h of c.idx.near(x, z, 22, deck)) {
          const cos = Math.abs((h.dx * (w.pts[i + 3] - w.pts[i]) + h.dz * (w.pts[i + 5] - w.pts[i + 2])) / l);
          if (cos > 0.9 && h.dist < h.e.width / 2 + 7 && Math.abs(h.e.layer - w.layer) <= 1) { par += l; deckOf = h.e; break; }
        }
      }
    }
    base /= tot || 1;
    const name = comp.find((w) => w.name)?.name ?? '';
    if (deckOf && par > tot * 0.5) {
      // walkway carried on a road bridge
      for (const w of comp) for (let i = 0; i < w.pts.length; i += 3) {
        const h = c.idx.near(w.pts[i], w.pts[i + 2], 40, deck)[0];
        const p = h ? h.y : project(deckOf.pts, deckOf.cum, w.pts[i], w.pts[i + 2]).y;
        w.pts[i + 1] = r2(p + KERB_HEIGHT);
        host.set(w.id, h?.e ?? deckOf);
      }
      for (const w of comp) w.edge = host.get(w.id)!.id;
      continue;
    }
    // anchor heights: ground at touching ends
    const ends = new Map<string, number>();
    const nodeY = (id: string, w: WalkEdge) => (id === w.from ? [w.pts[0], w.pts[2]] : [w.pts[w.pts.length - 3], w.pts[w.pts.length - 1]]);
    for (const w of comp) for (const n of [w.from!, w.to!]) if (foot.has(n) || (adj.get(n)!.length === 1)) { const [x, z] = nodeY(n, w); ends.set(n, c.T(x, z)); }
    // only genuine portals ramp down; leave dangling spurs high when others are anchored
    const anchored = [...ends.keys()].filter((n) => foot.has(n));
    if (anchored.length >= 1) for (const n of [...ends.keys()]) if (!foot.has(n)) ends.delete(n);
    const overWater = wet > Math.min(12, tot * 0.3) && road === -Infinity;
    let top: number;
    if (/skyway/i.test(name)) { top = base + 22; ends.clear(); }
    else if (road > -Infinity) top = Math.max(road, layer > 1 ? base + 6.5 : 0);
    else if (overWater) top = Math.max(base + 0.3, c.waterY + (/helix|jubilee/i.test(name) ? 7 : Math.min(5.5, 3.5 + wet / 30)));
    else top = base + (layer > 1 && len > 40 ? 10 : 6);
    // distance from each node to the nearest anchor
    const dist = new Map<string, [number, number]>([...ends].map(([n, y]) => [n, [0, y]]));
    const lens = new Map(comp.map((w) => { const q = cumulative(w.pts); return [w.id, q] as const; }));
    const q = [...ends.keys()];
    while (q.length) {
      const n = q.shift()!, [dn, yn] = dist.get(n)!;
      for (const w of adj.get(n) ?? []) {
        if (!lens.has(w.id) || w.kind === 'steps') continue;
        const o = w.from === n ? w.to! : w.from!, l = lens.get(w.id)!.at(-1)!;
        if (dn + l < (dist.get(o)?.[0] ?? Infinity) - 1e-6) { dist.set(o, [dn + l, yn]); q.push(o); }
      }
    }
    const slope = overWater ? 0.08 : 0.12;
    for (const w of comp) {
      const cum = lens.get(w.id)!, L = cum[cum.length - 1];
      const A = dist.get(w.from!), B = dist.get(w.to!);
      const liftAt = (a: [number, number] | undefined, s: number) => (a ? Math.min(top, a[1] + (a[0] + s) * slope) : top);
      for (let i = 0; i < cum.length; i++) {
        let y: number;
        if (w.kind === 'steps') y = lerp(ends.get(w.from!) ?? top, ends.get(w.to!) ?? top, cum[i] / (L || 1));
        else y = Math.min(liftAt(A, cum[i]), liftAt(B, L - cum[i]));
        if (road > -Infinity && w.kind !== 'steps') {
          const x = w.pts[i * 3], z = w.pts[i * 3 + 2];
          const h = c.idx.near(x, z, 14, ground).find((k) => k.dist < k.e.width / 2 + 1);
          if (h && (A?.[0] ?? 9) + cum[i] > 3) y = Math.max(y, Math.min(top, h.y + 5.7 + DECK_DEPTH * 0.7));
        }
        w.pts[i * 3 + 1] = r2(y);
      }
    }
  }
  return { walks, walkGeo };
}

export function buildStructures(c: Ctx, walks: WalkEdge[], walkGeo: G[], features: Feature[]): Structure[] {
  const { edges, nodes, info } = c.net;
  const out: Structure[] = [];
  const bByEdge = new Map<string, G>(c.bridges.filter((b) => b.edge).map((b) => [b.edge, b]));
  const lm = (n: string | null) => (n ? LANDMARKS.find(([r]) => r.test(n))?.[1] ?? null : null);
  const add = (s: Omit<Structure, 'id' | 'landmark'>) => { const st: Structure = { id: out.length, ...s, landmark: lm(s.name) }; out.push(st); s.edges.forEach((i) => (edges[i].structure = st.id)); s.walks.forEach((i) => (walks[i].structure = st.id)); return st; };
  const overWater = (p: number[]) => { for (let i = 0; i < p.length; i += 3) if (!c.isLand(p[i], p[i + 2])) return true; const m = mid(p); return !c.isLand(m[0], m[1]); };
  const inBox = (r: Rect, p: number[]) => { for (let i = 0; i < p.length; i += 3) if (p[i] >= r.minX && p[i] <= r.maxX && p[i + 2] >= r.minZ && p[i + 2] <= r.maxZ) return true; return false; };
  const hits = (dk: Poly, r: Rect, p: number[]) => {
    if (!inBox(r, p)) return 0;
    let n = 0;
    for (let i = 0; i + 5 < p.length; i += 3) if (inPoly(dk, (p[i] + p[i + 3]) / 2, (p[i + 2] + p[i + 5]) / 2)) n++;
    return n / Math.max(1, p.length / 3 - 1);
  };
  const upW = walks.filter((w) => w.grade === 'elevated');
  const upE = edges.filter((e) => e.grade === 'elevated');
  const areas = c.bridges.filter((b) => b.form === 'area').sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0));
  for (const b of areas) {
    const dk = poly(b), r = bbox(dk.ring);
    const es = upE.filter((e) => e.structure < 0 && (info[e.id].bridgeName === b.name && b.name ? hits(dk, r, e.pts) > 0 : hits(dk, r, e.pts) > 0.4));
    const ws = upW.filter((w) => w.structure < 0 && hits(dk, r, w.pts) > 0.4 && (w.edge === undefined || es.some((e) => e.id === w.edge)));
    const x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
    const over = [...es.map((e) => e.pts), ...ws.map((w) => w.pts)].some(overWater) || !c.isLand(x, z);
    add({ kind: es.length ? (/flyover|viaduct/i.test(b.name ?? '') || !over ? 'flyover' : 'bridge') : over ? 'footbridge' : 'overhead', name: b.name ?? null, form: b.structure ?? null, edges: es.map((e) => e.id), walks: ws.map((w) => w.id), deck: dk, geo: [b.id], x: r2(x), z: r2(z) });
  }
  const claimed = new Set<number>();
  for (const e of edges) {
    if (e.structure >= 0 || (e.grade !== 'elevated' && e.grade !== 'tunnel') || claimed.has(e.id)) continue;
    const comp = [e.id]; claimed.add(e.id);
    const nm = info[e.id].bridgeName;
    for (let i = 0; i < comp.length; i++) {
      const k = edges[comp[i]];
      const nbs = [...nodes[k.a].edges, ...nodes[k.b].edges];
      if (k.twin >= 0 && k.grade === 'tunnel') nbs.push(k.twin);
      for (const o of nbs) {
        if (claimed.has(o) || edges[o].structure >= 0 || edges[o].grade !== e.grade) continue;
        const on = info[o].bridgeName;
        if (nm && on && on !== nm) continue;
        claimed.add(o); comp.push(o);
      }
    }
    const inf = comp.flatMap((i) => edges[i].geo.map((g) => bByEdge.get(g))).filter(Boolean);
    const longest = comp.map((i) => edges[i]).sort((p, q) => q.length - p.length)[0];
    const [x, z] = mid(longest.pts), len = comp.reduce((s, i) => s + edges[i].length, 0);
    const name = inf.find((i) => i.name)?.name ?? longest.name;
    add({ kind: e.grade === 'tunnel' ? (len > 300 || RANK[e.kind] === 6 ? 'tunnel' : 'underpass') : overWaterAny(comp) && !/flyover|viaduct/i.test(name ?? '') ? 'bridge' : 'flyover', name, form: inf.find((i) => i.structure)?.structure ?? null, edges: comp, walks: [], deck: null, geo: comp.flatMap((i) => edges[i].geo), x: r2(x), z: r2(z) });
  }
  function overWaterAny(comp: number[]) { return comp.some((i) => overWater(edges[i].pts)); }
  const wadj = new Map<string, WalkEdge[]>();
  for (const w of upW) if (w.structure < 0) { push(wadj, w.from!, w); push(wadj, w.to!, w); }
  for (const w of upW) {
    if (w.structure >= 0 || w.edge === undefined) continue;
    const s = out[edges[w.edge].structure];
    if (s) { s.walks.push(w.id); w.structure = s.id; }
  }
  for (const w of upW) {
    if (w.structure >= 0) continue;
    const comp = [w]; w.structure = out.length;
    for (let i = 0; i < comp.length; i++) for (const n of [comp[i].from!, comp[i].to!]) for (const o of wadj.get(n) ?? []) if (o.structure < 0) { o.structure = w.structure; comp.push(o); }
    const [x, z] = mid(w.pts), g = walkGeo[w.id];
    add({ kind: comp.some((k) => overWater(k.pts)) ? 'footbridge' : 'overhead', name: comp.find((k) => k.name)?.name ?? null, form: bByEdge.get(g.id)?.structure ?? null, edges: [], walks: comp.map((k) => k.id), deck: null, geo: comp.map((k) => k.geo), x: r2(x), z: r2(z) });
  }
  // Enrich with surveyed LTA structures.
  const byGeo = new Map<string, RoadEdge>();
  for (const e of edges) for (const g of e.geo) byGeo.set(g, e);
  for (const v of c.v1.structures) {
    let s: Structure | undefined;
    if (/flyover|vehicle/.test(v.kind)) s = ((v.edges ?? [v.edge]) as string[]).map((g) => out[byGeo.get(g)?.structure ?? -1]).find(Boolean);
    else if (/overhead|footbridge/.test(v.kind)) s = out.find((k) => !k.edges.length && Math.hypot(k.x - v.x, k.z - v.z) < 30) ?? out.find((k) => k.walks.some((i) => { const m = mid(walks[i].pts); return Math.hypot(m[0] - v.x, m[1] - v.z) < 25; }) && !k.edges.length);
    if (!s) continue;
    if (typeof v.clearance === 'number' && v.clearance > 2) s.clearance = Math.min(s.clearance ?? 99, v.clearance);
    if (v.lift) s.lift = true;
    if (!s.name && v.name) s.name = v.name;
    if (!s.deck && v.footprint && v.footprint.length > 3 && /overhead|footbridge/.test(v.kind)) s.deck = poly(v);
    if (s.geo.length < 200) s.geo.push(v.id);
  }
  for (const f of features) if (f.kind === 'lift') {
    const s = out.find((k) => (k.kind === 'overhead' || k.kind === 'footbridge') && Math.hypot(k.x - f.x, k.z - f.z) < 40);
    if (s) s.lift = true;
  }
  return out;
}
export function lineFeatures(src: GeoSource, _v1: V1Street, walkRaw: G, haveExtra: boolean): Feature[] {
  const out: Feature[] = [];
  for (const p of src.items('piers')) {
    const pts = flat(p.footprint ?? p.points);
    if (!pts.length) continue;
    out.push({ geo: p.id, kind: 'pier', x: pts[0], z: pts[1], ...(p.footprint ? { ring: pts } : { pts }), props: { kind: p.kind ?? 'pier', width: p.width ?? 3, floating: !!p.floating } });
  }
  for (const r of src.items('rail')) if (r.kind === 'entrance') out.push({ geo: r.id, kind: 'mrtEntrance', x: r.x, z: r.z, name: r.name ?? '', props: { ref: String(r.ref ?? '') } });
  // Dense v1 tree layers ship through geo; carry only a sparse set.
  const trees = src.items('trees');
  const stride = Math.max(1, Math.ceil(trees.length / 3000));
  for (let i = 0; i < trees.length; i += stride) out.push({ geo: trees[i].id, kind: 'tree', x: trees[i].x, z: trees[i].z });
  if (!haveExtra) for (const n of walkRaw.nodes ?? []) if (n.kind === 'elevator') out.push({ geo: n.id, kind: 'lift', x: n.x, z: n.z });
  return out;
}

export function buildShores(c: Ctx, land: Poly[], coverAt: (x: number, z: number) => Cover | null): Shore[] {
  const { minX, minZ, maxX, maxZ } = c.coverage;
  const onEdge = (a: number, b: number, p: number, q: number) => (Math.abs(a - p) < 0.02 && (Math.abs(a - minX) < 0.02 || Math.abs(a - maxX) < 0.02)) || (Math.abs(b - q) < 0.02 && (Math.abs(b - minZ) < 0.02 || Math.abs(b - maxZ) < 0.02));
  const classify = (x: number, z: number, lx: number, lz: number, w: ReturnType<Ctx['waterAt']>): Shore['kind'] => {
    const kind = w?.kind ?? 'water';
    if (kind === 'canal' || /canal/i.test(w?.name ?? '')) return 'canal';
    const ix = x + lx * 12, iz = z + lz * 12;
    const cv = coverAt(ix, iz)?.kind ?? coverAt(x + lx * 4, z + lz * 4)?.kind ?? '';
    const dist = districtAt(x, z);
    const core = /marina-bay|cbd|civic|singapore-river|chinatown/.test(dist);
    const busy = c.idx.near(ix, iz, 40, (e) => e.grade === 'ground' && RANK[e.kind] >= 2).length > 0 || c.inBuilding(ix, iz) || c.inBuilding(x + lx * 25, z + lz * 25);
    const greenK = /wood|scrub|meadow|wetland|grass|park/.test(cv);
    switch (kind) {
      case 'reservoir':
        if (dist === 'kallang') return busy ? 'wall' : 'revetment';
        if (dist === 'gardens-by-the-bay' && greenK && z > 100) return 'bank';
        if (z > 900) return 'revetment';
        return core || dist === 'gardens-by-the-bay' || cv === 'plaza' ? 'promenade' : 'wall';
      case 'river':
        return /singapore/i.test(w?.name ?? '') || core ? (x < -2250 ? 'wall' : 'quay') : 'wall';
      case 'sea':
        if (cv === 'beach' || cv === 'sand') return 'bank';
        if (z > 900 && x < 0) return 'wall'; // container terminals
        return greenK && cv !== 'grass' ? 'bank' : 'revetment';
      default:
        return core && !greenK ? 'wall' : 'bank';
    }
  };
  const out: Shore[] = [];
  for (const p of land) for (const r of [p.ring, ...p.holes]) {
    type Run = { pts: Flat2; kind: Shore['kind']; water: string; len: number; brk: boolean };
    const runs: Run[] = [];
    let brk = true;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1];
      if (onEdge(ax, az, bx, bz)) { brk = true; continue; }
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-3) continue;
      const dx = (bx - ax) / L, dz = (bz - az) / L, k = Math.max(1, Math.ceil(L / 30));
      for (let s = 0; s < k; s++) {
        const x0 = lerp(ax, bx, s / k), z0 = lerp(az, bz, s / k), x1 = lerp(ax, bx, (s + 1) / k), z1 = lerp(az, bz, (s + 1) / k);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        // water lies to the right (-dz, dx), land to the left (dz, -dx)
        const w = c.waterAt(mx - dz * 1.5, mz + dx * 1.5) ?? c.waterAt(mx - dz * 4, mz + dx * 4);
        const kind = classify(mx, mz, dz, -dx, w), water = w?.kind ?? 'water';
        const last = runs[runs.length - 1];
        if (last && !brk && last.kind === kind && last.water === water) { last.pts.push(x1, z1); last.len += L / k; }
        else runs.push({ pts: [x0, z0, x1, z1], kind, water, len: L / k, brk });
        brk = false;
      }
    }
    // absorb short runs into their longer neighbour
    for (let i = 0; i < runs.length; i++) {
      const q = runs[i];
      if (q.len >= 45 || q.water === 'canal') continue;
      const nb = [i > 0 && !q.brk ? runs[i - 1] : null, i + 1 < runs.length && !runs[i + 1].brk ? runs[i + 1] : null].filter((o): o is Run => !!o && o.water === q.water).sort((a, b) => b.len - a.len)[0];
      if (nb && nb.len > q.len) q.kind = nb.kind;
    }
    const merged: Run[] = [];
    for (const q of runs) {
      const l = merged[merged.length - 1];
      if (l && !q.brk && l.kind === q.kind && l.water === q.water) { l.pts.push(...q.pts.slice(2)); l.len += q.len; } else merged.push(q);
    }
    for (const q of merged) if (q.len > 2) out.push({ id: out.length, pts: q.pts.map(r2), kind: q.kind, water: q.water });
  }
  return out;
}
