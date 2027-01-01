// Filtering, chain merging, smoothing and cross-sections.
import { clamp, cumulative, lerp } from '../kit/geom';
import type { LaneSpec, RoadEdge, RoadKind, RoadNode, Turn } from '../kit/types';
import { RANK } from '../sim/movements';
import { DSU, push, r2, type EdgeInfo, type G, type Net, type P2 } from './common';
import { districtAt } from './districts';
import type { V1Street } from './geo';

const KIND: Record<string, RoadKind> = { motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', service: 'service' };
const TURN: Record<string, Turn> = { left: 'left', sharp_left: 'left', slight_left: 'slightLeft', through: 'through', none: 'through', '': 'through', slight_right: 'slightRight', right: 'right', sharp_right: 'right', reverse: 'uturn', merge_to_left: 'mergeLeft', merge_to_right: 'mergeRight' };
const LANE_W: Record<RoadKind, number> = { motorway: 3.6, trunk: 3.4, primary: 3.35, secondary: 3.25, tertiary: 3.2, minor: 3.1, service: 3.0 };
/** Corridors carrying normal-hours bus lanes in central Singapore, used only when data says nothing. */
const BUS_CORRIDORS = /^(Orchard|Bras Basah|Victoria|North Bridge|South Bridge|New Bridge|Eu Tong Sen|Hill|Shenton|Robinson|Anson|Cecil|Cross|Nicoll|Raffles Avenue|Raffles Boulevard|Serangoon|Jalan Besar|Beach|Grange|River Valley|Havelock|Outram|Cantonment|Tanjong Pagar) /;

export const kindOf = (e: G): RoadKind => KIND[String(e.class).replace('_link', '')] ?? 'minor';
export function parseTurns(t: string | null | undefined, n: number): Turn[][] | null {
  if (!t) return null;
  const parts = t.split('|');
  if (parts.length !== n) return null;
  return parts.map((s) => [...new Set(s.split(';').map((x) => TURN[x.trim()] ?? 'through'))]);
}

/** Lay lanes out inside a width. */
export function setSection(e: RoadEdge, width: number) {
  const nf = e.fwd.length, nb = e.bwd.length, n = nf + nb;
  const margin = clamp(width * 0.03, 0.1, 0.3);
  e.width = r2(width);
  e.laneWidth = Math.floor(((e.width - 2 * margin) / n) * 100 + 1e-6) / 100;
  e.split = r2(-((n * e.laneWidth) / 2) + nb * e.laneWidth);
}

export function setPts(e: RoadEdge, pts: number[]) {
  e.pts = pts.map(r2);
  e.cum = cumulative(e.pts);
  e.length = e.cum[e.cum.length - 1];
}

type P3 = [number, number, number];

/** Corner rounding with fixed endpoints, limited deviation, then densified. */
export function smoothLine(src: P3[], maxCut: number, step = 8): P3[] {
  let p: P3[] = [src[0]];
  for (let i = 1; i < src.length; i++) {
    const q = src[i], l = p[p.length - 1];
    if (Math.hypot(q[0] - l[0], q[2] - l[2]) < 0.3) { if (i === src.length - 1 && p.length > 1) p[p.length - 1] = q; else if (i === src.length - 1) p.push(q); continue; }
    p.push(q);
  }
  if (p.length < 2) return p;
  for (let pass = 0; pass < 2 && maxCut > 0; pass++) {
    const o: P3[] = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], b = p[i], c = p[i + 1];
      const la = Math.hypot(b[0] - a[0], b[2] - a[2]), lc = Math.hypot(c[0] - b[0], c[2] - b[2]);
      const cos = ((b[0] - a[0]) * (c[0] - b[0]) + (b[2] - a[2]) * (c[2] - b[2])) / (la * lc || 1);
      const cut = Math.min(la * 0.3, lc * 0.3, pass ? maxCut * 0.5 : maxCut);
      if (cos > 0.9995 || cut < 0.4 || cos < -0.5) { o.push(b); continue; }
      const mix = (u: P3, v: P3, t: number): P3 => [lerp(u[0], v[0], t), lerp(u[1], v[1], t), lerp(u[2], v[2], t)];
      o.push(mix(b, a, cut / la), mix(b, c, cut / lc));
    }
    o.push(p[p.length - 1]);
    p = o;
  }
  const out: P3[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / step));
    for (let j = 1; j <= k; j++) out.push([lerp(a[0], b[0], j / k), lerp(a[1], b[1], j / k), lerp(a[2], b[2], j / k)]);
  }
  return out;
}

export interface GraphInput {
  roads: G;
  v1: V1Street;
  T: (x: number, z: number) => number;
  inBuilding: (x: number, z: number) => boolean;
  bridgeName: Map<string, string>;
  dest: Record<string, Record<string, string>>;
  useHeights: boolean;
}

export function buildGraph(inp: GraphInput): { net: Net; dropped: Record<string, number>; topo: Map<string, number> } {
  const { roads, v1, T } = inp;
  const gn = new Map<string, G>(roads.nodes.map((n: G) => [n.id, n]));
  const dropped: Record<string, number> = {};
  const drop = (why: string) => { dropped[why] = (dropped[why] ?? 0) + 1; return false; };
  const heights = (e: G) => (inp.useHeights ? v1.heights.get(e.id) : undefined);
  const mode = (e: G): EdgeInfo['mode'] => {
    const h = heights(e);
    const up = e.bridge || e.layer > 0, down = e.tunnel || e.layer < 0;
    if (h && (up || down) && Math.abs(h.offset ?? 9) < 1.5 && h.kind !== 'ground' && (e.class === 'service' || !e.name || kindOf(e) === 'minor') && Math.abs(h.y[0] - h.y[h.y.length - 1]) < 3 && !inp.bridgeName.has(e.id)) return 'ground';
    return up && !down ? 'up' : down ? 'down' : 'ground';
  };
  const hidden = (e: G) => {
    let n = 0, tot = 0;
    for (let i = 1; i < e.points.length; i++) {
      const [a, b] = [e.points[i - 1], e.points[i]];
      for (const t of [0.25, 0.5, 0.75]) { tot++; if (inp.inBuilding(lerp(a[0], b[0], t), lerp(a[1], b[1], t))) n++; }
    }
    return tot ? n / tot : 0;
  };
  let keep: G[] = roads.edges.filter((e: G) => {
    if (!e.points || e.points.length < 2 || e.from === e.to) return drop('degenerate');
    e.layer ??= 0; e.length ??= 0;
    if (e.class !== 'service') return kindOf(e) === 'minor' && e.tunnel && e.length < 40 ? drop('short-tunnel') : true;
    if (e.tunnel || e.layer < 0) return drop('underground-service');
    if (e.service === 'parking_aisle' || e.service === 'drive-through' || e.service === 'slipway') return drop('parking');
    if (e.access === 'no' && !e.name) return drop('closed');
    if (!e.name && (e.bridge || e.layer > 0)) return drop('deck-service');
    if (!e.name) {
      const h = hidden(e);
      if (h > 0.6 || ((e.passage || e.covered) && h > 0.3 && e.restricted)) return drop('in-building');
      if (e.passage) return drop('in-building');
    }
    return true;
  });

  // Prune dead-end stubs repeatedly.
  for (let it = 0; it < 6; it++) {
    const deg = new Map<string, number>();
    for (const e of keep) for (const n of [e.from, e.to]) deg.set(n, (deg.get(n) ?? 0) + 1);
    const before = keep.length;
    keep = keep.filter((e) => {
      const da = deg.get(e.from)!, db = deg.get(e.to)!;
      if (da > 1 && db > 1) return true;
      const end = gn.get(da === 1 ? e.from : e.to);
      if (end?.boundary) return true;
      if (e.class === 'service' && !e.name) {
        const lim = e.service === 'driveway' || e.restricted ? 60 : e.covered ? 40 : 25;
        if (e.length < lim) return drop('service-stub');
      }
      if (e.length < 4 || (!e.name && e.length < 10 && kindOf(e) === 'minor')) return drop('sliver');
      return true;
    });
    if (keep.length === before) break;
  }
  // Drop detached islands of service road.
  {
    const idx = new Map<string, number>();
    const id = (n: string) => { let i = idx.get(n); if (i === undefined) idx.set(n, (i = idx.size)); return i; };
    for (const e of keep) { id(e.from); id(e.to); }
    const d = new DSU(idx.size);
    for (const e of keep) d.union(id(e.from), id(e.to));
    const len = new Map<number, number>(), real = new Set<number>();
    for (const e of keep) {
      const r = d.find(id(e.from));
      len.set(r, (len.get(r) ?? 0) + e.length);
      if (e.class !== 'service' && (e.name || gn.get(e.from)?.boundary || gn.get(e.to)?.boundary)) real.add(r);
    }
    keep = keep.filter((e) => { const r = d.find(id(e.from)); return real.has(r) || len.get(r)! > 800 ? true : drop('island'); });
  }

  const viaNodes = new Set<string>((roads.restrictions ?? []).filter((r: G) => r.type !== 'no_u_turn').map((r: G) => r.via));
  const adj = new Map<string, G[]>();
  for (const e of keep) { push(adj, e.from, e); push(adj, e.to, e); }
  const busOf = (e: G) => v1.extras.get(e.id)?.busLane?.type ?? '';
  const sig = (e: G) => [e.class, e.name, e.lanesForward ?? e.lanes, e.lanesBackward, e.oneway, e.width, mode(e), e.layer, !!e.passage, !!e.covered, e.busLanes, busOf(e), !!e.roundabout, e.maxspeed, e.surface === 'concrete' ? '' : e.surface, !!e.restricted, heights(e)?.kind, !!heights(e)?.ramp].join('|');
  const hasTurn = (t: string | null) => !!t && /left|right|reverse/.test(t);
  const next = (n: string, e: G): G | null => {
    const l = adj.get(n)!;
    if (l.length !== 2 || l[0] === l[1] || viaNodes.has(n)) return null;
    const o = l[0] === e ? l[1] : l[0];
    if (sig(o) !== sig(e)) return null;
    const same = e.to === n ? o.from === n : o.to === n;
    if (e.oneway && !same) return null;
    if (!same && (e.turnLanes || e.turnLanesBackward || o.turnLanes || o.turnLanesBackward)) return null;
    return o;
  };

  const nodes: RoadNode[] = [], edges: RoadEdge[] = [], info: EdgeInfo[] = [];
  const nid = new Map<string, number>();
  const node = (g: string) => {
    let i = nid.get(g);
    if (i === undefined) { const n = gn.get(g); i = nodes.length; nid.set(g, i); nodes.push({ id: i, geo: g, x: r2(n.x), y: T(n.x, n.z), z: r2(n.z), edges: [], junction: -1, boundary: !!n.boundary }); }
    return i;
  };
  const pts3 = (e: G): P3[] => {
    const h = heights(e);
    if (h && Array.isArray(h.profile) && h.profile.length >= 2) {
      const pr = (h.profile as P3[]).map((q) => [q[0], q[1], q[2]] as P3);
      pr[0] = [e.points[0][0], pr[0][1], e.points[0][1]];
      const l = e.points[e.points.length - 1];
      pr[pr.length - 1] = [l[0], pr[pr.length - 1][1], l[1]];
      return pr;
    }
    const ys: number[] | undefined = h && h.y.length === e.points.length ? h.y : undefined;
    return (e.points as P2[]).map(([x, z], i) => [x, ys ? ys[i] : T(x, z), z]);
  };
  const used = new Set<G>();
  for (const seed of keep) {
    if (used.has(seed)) continue;
    used.add(seed);
    let start = seed.from, end = seed.to;
    const chain: { g: G; dir: 1 | -1 }[] = [{ g: seed, dir: 1 }], mids: string[] = [];
    let len = seed.length;
    for (let e = seed, o; (o = next(end, e)) && !used.has(o); e = o) {
      used.add(o); mids.push(end);
      const fw = o.from === end; chain.push({ g: o, dir: fw ? 1 : -1 }); end = fw ? o.to : o.from; len += o.length;
    }
    for (let e = seed, o; (o = next(start, e)) && !used.has(o); e = o) {
      used.add(o); mids.push(start);
      const fw = o.to === start; chain.unshift({ g: o, dir: fw ? 1 : -1 }); start = fw ? o.from : o.to; len += o.length;
    }
    let src: P3[] = [];
    for (const c of chain) { const p = pts3(c.g); if (c.dir < 0) p.reverse(); src = src.concat(src.length ? p.slice(1) : p); }
    const kind = kindOf(seed), A = gn.get(start), B = gn.get(end);
    src[0] = [A.x, src[0][1], A.z]; src[src.length - 1] = [B.x, src[src.length - 1][1], B.z];
    const sm = smoothLine(src, kind === 'service' ? 2 : kind === 'motorway' ? 12 : kind === 'minor' ? 4 : 8);
    if (sm.length < 2) continue;
    const a = node(start), b = node(end), id = edges.length;
    const oneway = !!seed.oneway;
    const nf = Math.max(1, seed.lanesForward ?? (oneway ? seed.lanes ?? 1 : Math.ceil((seed.lanes ?? 2) / 2))), nb = oneway ? 0 : Math.max(1, seed.lanesBackward ?? 1);
    // picks turns from the downstream end
    const turnsF = [...chain].reverse().map((c) => c.g.turnLanes).find((t, i) => t && (hasTurn(t) || i === 0)) ?? null;
    const turnsB = chain.map((c) => c.g.turnLanesBackward).find((t, i) => t && (hasTurn(t) || i === 0)) ?? null;
    const ex = chain.map((c) => ({ x: v1.extras.get(c.g.id), d: c.dir, l: c.g.length })).filter((c) => c.x);
    const meas = ex.filter((c) => c.x.measuredWidth && (c.x.kerbCoverage ?? 1) >= 0.5);
    let nom = seed.width ?? (nf + nb) * LANE_W[kind] + 0.6;
    const n = nf + nb;
    let width = meas.length ? wmedian(meas.map((c) => [c.x.measuredWidth, c.l])) : nom;
    let measured = meas.length > 0;
    if (measured && (width < n * 2.6 || width > n * 4.2 + 1.5)) { if (width < n * 2.2 || width > n * 6) { width = nom; measured = false; } else width = clamp(width, n * 2.7, n * 4 + 1); }
    if (n === 1 && kind !== 'service' && kind !== 'minor') width = Math.max(width, seed.link ? 5 : 4.5);
    // Cap implausible estimates on wide arterials to Singapore norms.
    if (!measured && (kind === 'trunk' || kind === 'primary') && n >= 3) nom = width = Math.min(width, n * (LANE_W[kind] + 0.15) + 0.8);

    // bus lanes
    let busF: LaneSpec['bus'] = 'none', busB: LaneSpec['bus'] = 'none', busN = 1;
    const lta = ex.filter((c) => c.x.busLane);
    if (lta.length && lta.reduce((s, c) => s + c.l, 0) > len * 0.3) {
      const t: LaneSpec['bus'] = lta.some((c) => c.x.busLane.type === 'full_day') ? 'full' : 'part';
      for (const c of lta) for (const side of c.x.busLane.sides ?? ['left']) { const left = (side === 'left') === (c.d > 0); if (left || oneway) busF = t; else busB = t; }
      if (seed.busLanes > 1) busN = seed.busLanes;
    } else if (seed.busLanes && !ex.length) {
      const t: LaneSpec['bus'] = /09:30/.test(seed.busLanesConditional ?? '') ? 'part' : 'full';
      busF = busB = t; busN = seed.busLanes;
    } else if (!ex.length && !v1.extras.size && RANK[kind] >= 3 && RANK[kind] <= 5 && !seed.link && BUS_CORRIDORS.test(seed.name ?? '') && (roads.hasNoBusData ?? false)) busF = busB = 'part';
    const lanes = (cnt: number, t: string | null, bus: LaneSpec['bus']): LaneSpec[] => {
      const parsed = parseTurns(t, cnt);
      return Array.from({ length: cnt }, (_, i) => {
        const l: LaneSpec = { turns: parsed ? parsed[i] : ['through'], bus: cnt >= 3 && i < busN && i < cnt - 2 ? bus : 'none' };
        if (!parsed) l.inferred = true;
        return l;
      });
    };
    const sw = (seed.sidewalk as string | null) ?? '';
    const major = RANK[kind] >= 2;
    const walk = kind === 'motorway' || seed.passage || (seed.link && RANK[kind] >= 5) ? 0 : kind === 'service' ? (seed.name ? 1.5 : 0) : major ? (RANK[kind] >= 4 ? 2.5 : 2.2) : seed.name ? 1.8 : 0;
    const side = (s: 'left' | 'right') => (sw === 'no' || sw.includes(s + '=no') || (s === 'left' ? sw === 'right' : sw === 'left') ? 0 : walk);
    const sfc = seed.surface ?? '';
    const surface = /cobble|sett/.test(sfc) ? 'cobble' : /paving/.test(sfc) ? 'paving' : /concrete/.test(sfc) ? 'concrete' : 'asphalt';
    const md = mode(seed);
    const ways = [...new Set(chain.map((c) => c.g.way as string))];
    const mid = sm[sm.length >> 1];
    const e: RoadEdge = {
      id, geo: chain.map((c) => c.g.id), ways, a, b, kind, cls: seed.class, link: !!seed.link, name: seed.name ?? null, ref: seed.ref ?? null,
      pts: [], cum: [], length: 0, width: 0, laneWidth: 0, split: 0, oneway,
      fwd: lanes(nf, turnsF, busF), bwd: lanes(nb, turnsB, busB),
      speed: seed.maxspeed ?? (kind === 'motorway' ? (seed.link ? 60 : 80) : kind === 'service' ? 20 : kind === 'minor' ? 40 : 50),
      grade: md === 'up' ? 'elevated' : md === 'down' ? 'tunnel' : 'ground', layer: seed.layer, trimA: 0, trimB: 0,
      walkL: side('left'), walkR: side('right'),
      twin: -1, median: 0, surface, restricted: !!seed.restricted, inBuilding: !!(seed.passage || seed.covered), roundabout: !!seed.roundabout,
      district: districtAt(mid[0], mid[2]), structure: -1,
    };
    setPts(e, sm.flat());
    setSection(e, width);
    if (chain.some((c) => c.dir < 0)) e.geoDir = chain.map((c) => c.dir);
    if (measured) e.measured = true;
    if (seed.names && Object.keys(seed.names).some((k) => k !== 'en')) e.names = seed.names;
    const flows = ex.map((c) => c.x.trafficFlow?.vehiclesPerHour).filter((v) => v > 0);
    if (flows.length) e.flow = Math.round(Math.max(...flows));
    const zone = ex.find((c) => c.x.zone)?.x.zone;
    if (zone) e.zone = zone;
    for (const w of ways) { const ds = inp.dest[w]; if (ds) applyDest(e, ds); }
    for (const c of ex) { if (c.x.destinationTags) applyDest(e, c.x.destinationTags); if (c.x.junction?.ref && e.link) e.exitRef ??= String(c.x.junction.ref); }
    nodes[a].edges.push(id); nodes[b].edges.push(id);
    edges.push(e);
    info.push({ g: seed, chain, turnsF, turnsB, bridgeName: chain.map((c) => inp.bridgeName.get(c.g.id)).find(Boolean) ?? null, structureName: null, inner: -1, mode: md, marks: mids.map((m) => gn.get(m)).filter((m) => m?.kind), base: !!heights(seed), geoKind: chain.some((c) => heights(c.g)?.ramp) ? 'trench' : heights(seed)?.kind ?? null, estimated: !!seed.lanesEstimated });
  }
  for (const n of nodes) {
    const g = gn.get(n.geo);
    if (!g.kind || !n.edges.length) continue;
    const ei = n.edges.find((i) => edges[i].b === n.id) ?? n.edges[0];
    info[ei].marks.push(g);
  }
  return { net: { nodes, edges, info }, dropped, topo: nid };
}

function applyDest(e: RoadEdge, ds: Record<string, string>) {
  const d = ds.destination ?? ds['destination:forward'] ?? ds['exit_to'];
  if (d) e.destination = d;
  if (ds['destination:ref']) e.destinationRef = ds['destination:ref'];
  if (ds['junction:ref']) e.exitRef = ds['junction:ref'];
}

function wmedian(v: number[][]) {
  v.sort((a, b) => a[0] - b[0]);
  const tot = v.reduce((s, x) => s + x[1], 0);
  let acc = 0;
  for (const [w, l] of v) { acc += l; if (acc >= tot / 2) return w; }
  return v[0][0];
}
