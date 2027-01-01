// Deterministic layout of signal poles and zebra beacons. Independent of clearance and LOD.
import type { City } from '../kit/city';
import { stopLineS } from '../kit/footway';
import { clamp, frameAt, Grid, hash, headingOf, tileId, wrapAngle } from '../kit/geom';
import type { Crossing, Junction, JunctionArm, LaneSpec, RoadEdge } from '../kit/types';
import { G_DISC, G_LEFT, G_RIGHT, G_UP, slotOf } from './lamps';
import type { Placing } from './draw';
import { fitPoles } from './hero/fit';
import { nearFurniture } from './obstacles';
import { nextOf } from './route';
import { findSite, headroom, isCovered, lanesOf, RANK, type Site } from './site';
import { inStretch } from './stretch';

export interface Head {
  heading: number;
  /** 'main' vehicle head, 'arrow' turn arrows, 'walk' pedestrian head */
  kind: 'main' | 'arrow' | 'walk';
  slot: number;
  glyph: number;
  /** sideways offset toward the viewer's right, metres */
  shift: number;
  /** far-side repeater */
  secondary?: boolean;
}
/** Overhead arm reaching from the pole toward (x, z), carrying heads over the lanes. */
export interface Mast { x: number; z: number; y: number; heads: Head[] }
export interface Pole {
  x: number; y: number; z: number;
  edge: number; s: number; side: 1 | -1; out: number;
  roadY: number;
  kind: 'signal' | 'beacon';
  heads: Head[];
  mast?: Mast;
  /** push buttons: direction faced and slot */
  buttons: { heading: number; slot: number }[];
  phase: number;
  street?: string;
  /** placement already settled against the race route */
  at?: Placing;
}

const armDir = (a: JunctionArm): 1 | -1 => (a.atA ? -1 : 1);
const outDir = (a: JunctionArm): 1 | -1 => (a.atA ? 1 : -1);

function glyphFor(lanes: LaneSpec[]): number {
  if (!lanes.length || lanes.some((l) => !l.turns.length)) return G_DISC;
  const all = new Set(lanes.flatMap((l) => l.turns));
  if ([...all].every((t) => t === 'right' || t === 'uturn')) return G_RIGHT;
  if ([...all].every((t) => t === 'left')) return G_LEFT;
  if ([...all].every((t) => t === 'through') && lanes.every((l) => !l.inferred)) return G_UP;
  return G_DISC;
}

class Cluster {
  poles: Pole[] = [];
  constructor(readonly city: City) {}
  free = (p: { x: number; z: number }) => !this.poles.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.4);
  add(e: RoadEdge, p: Site, kind: Pole['kind'] = 'signal'): Pole {
    const pole: Pole = { x: p.x, y: p.y, z: p.z, edge: e.id, s: p.s, side: p.side, out: p.out, roadY: frameAt(e.pts, e.cum, p.s).y, kind, heads: [], buttons: [], phase: 0 };
    this.poles.push(pole);
    return pole;
  }
  /** Attach heads, sharing a nearby pole when it doesn't already face this way. */
  mount(e: RoadEdge, s: number, side: 1 | -1, shifts: number[], heads: Head[], loose: boolean, share = 3.5): Pole | null {
    const ref = this.city.at(e.id, s), l = side * (e.width / 2 + 0.7), x = ref.x + ref.dz * l, z = ref.z - ref.dx * l;
    const near = this.poles.find((q) => q.kind === 'signal' && Math.hypot(q.x - x, q.z - z) < share && Math.abs(q.roadY - ref.y) < 2 &&
      heads.every((h) => !q.heads.some((o) => o.kind !== 'walk' && Math.abs(wrapAngle(o.heading - h.heading)) < 2.5)));
    if (near) { near.heads.push(...heads); return near; }
    const p = findSite(this.city, e, s, side, shifts, 0.8, 0.2, this.free, loose);
    if (!p) return null;
    // Back-to-back heads on a median share one pole.
    const twin = this.poles.find((q) => q.kind === 'signal' && Math.hypot(q.x - p.x, q.z - p.z) < 5 && Math.abs(q.roadY - ref.y) < 2 &&
      heads.every((h) => !q.heads.some((o) => o.kind !== 'walk' && Math.abs(wrapAngle(o.heading - h.heading)) < 2.5)));
    if (twin) { twin.heads.push(...heads); return twin; }
    const pole = this.add(e, p);
    pole.heads.push(...heads);
    return pole;
  }
}

function heads(city: City, c: number, g: number, heading: number, glyph: number, arrow: number, secondary = false, withArrow = true): Head[] {
  const main: Head = { heading, kind: 'main', slot: slotOf(city, c, g), glyph, shift: 0, secondary };
  const a = withArrow ? slotOf(city, c, arrow) : 0;
  if (!a) return [main];
  main.shift = -0.3;
  if (main.glyph === G_RIGHT) main.glyph = G_UP;
  return [main, { heading, kind: 'arrow', slot: a, glyph: G_RIGHT, shift: 0.3, secondary }];
}

/** Trimmed strips can be short; clamp so findSite starts inside. */
const inside = (city: City, e: RoadEdge, s: number) => { const [a, b] = city.strip(e); return b > a ? clamp(s, a, b) : s; };

function addMast(cl: Cluster, e: RoadEdge, pole: Pole, dir: 1 | -1, hs: Head[]): boolean {
  if (pole.mast) return false;
  // a shared pole may belong to another arm of the junction
  const own = cl.city.edge(pole.edge), f = frameAt(own.pts, own.cum, pole.s), k = -pole.side;
  const n = lanesOf(e, dir).length, reach = Math.min(pole.out, 3) + clamp(n * e.laneWidth * 0.62, 5, 9);
  const x = pole.x + f.dz * k * reach, z = pole.z - f.dx * k * reach;
  for (let i = 0; i <= 4; i++) if (headroom(cl.city, pole.x + ((x - pole.x) * i) / 4, pole.z + ((z - pole.z) * i) / 4, f.y) < 8.5) return false;
  pole.mast = { x, z, y: f.y + 5.8, heads: hs };
  return true;
}

function planApproach(cl: Cluster, j: Junction, i: number) {
  const city = cl.city, a = j.arms[i], e = city.edge(a.edge);
  if (a.group < 0 || isCovered(e) || !slotOf(city, j.signal, a.group)) return;
  const dir = armDir(a), lanes = lanesOf(e, dir), n = lanes.length;
  if (!n) return;
  const left = dir, right = (-dir) as 1 | -1;
  const glyph = glyphFor(lanes), arrow = a.arrowGroup ?? -1;
  const f = frameAt(e.pts, e.cum, stopLineS(city, e, !a.atA));
  const face = headingOf(-f.dx * dir, -f.dz * dir);
  const s = inside(city, e, f.s + dir * 1.2);
  const shifts = [0, -1.5, 1, -3, -4.5, -6.5, 2.5].map((d) => d * dir);
  const primary = cl.mount(e, s, left, shifts, heads(city, j.signal, a.group, face, glyph, arrow, false, false), true);
  if (primary) primary.street ??= oppositeName(city, j, i);
  const offside = e.oneway && n >= 2 ? cl.mount(e, s, right, shifts, heads(city, j.signal, a.group, face, glyph, arrow), !primary, 2.5) : null;

  // Mast arms serve wide arterial approaches. They stand on the far side of the junction, where
  // queued drivers can see them, and fall back to the stop line when there is no far corner.
  const wide = n >= 4 && RANK[e.kind] >= 4 && !inStretch(city, f.x, f.z);
  const overhead = () => heads(city, j.signal, a.group, face, glyph, arrow);
  // No kerb on the left (the approach opens into a slip road): hang the primary over the lanes from the offside pole.
  let hung = !primary && !!offside && RANK[e.kind] >= 3 && addMast(cl, e, offside, dir, heads(city, j.signal, a.group, face, glyph, arrow, false, false));
  const settle = () => {
    if (wide && !hung && primary) hung = addMast(cl, e, primary, dir, overhead());
    if (primary && !offside && arrow >= 0 && !hung) primary.heads = primary.heads.filter((h) => h.heading !== face).concat(heads(city, j.signal, a.group, face, glyph, arrow));
  };

  // secondary on the far side, right of the exit
  let best = -1, bd = 0.7;
  j.arms.forEach((b, k) => {
    if (k === i || (a.exits && !a.exits.includes(k))) return;
    const o = city.edge(b.edge);
    if (!lanesOf(o, outDir(b)).length || isCovered(o)) return;
    const d = Math.abs(wrapAngle(b.heading - (a.heading + Math.PI)));
    if (d < bd) { bd = d; best = k; }
  });
  if (best < 0) { settle(); return; }
  const b = j.arms[best], o = city.edge(b.edge), od = outDir(b);
  const g = frameAt(o.pts, o.cum, b.s), cross = (city.crossingsByEdge.get(o.id) ?? []).find((c) => Math.abs(c.at.s - b.s) < 30);
  const far = cross ? cross.at.s + od * (cross.width / 2 + 1.2) : b.s + od * 3;
  const look = headingOf(f.x - g.x, f.z - g.z);
  const aim = Math.abs(wrapAngle(look - face)) < 0.6 ? face + wrapAngle(look - face) * 0.6 : face;
  const sec = heads(city, j.signal, a.group, aim, glyph, arrow, true);
  const back = [0, 1.5, 3, 5, 8].map((d) => d * od);
  const pole = cl.mount(o, inside(city, o, far), (-od) as 1 | -1, back, sec, false, 5);
  if (wide && !hung && Math.hypot(g.x - f.x, g.z - f.z) < 90) {
    // The mast takes the left corner beyond the junction and carries the repeater.
    const at = mastSite(cl, o, od, far + od * 2);
    if (at) {
      const q = cl.add(at.e, at.site);
      hung = addMast(cl, at.e, q, at.dir, heads(city, j.signal, a.group, aim, glyph, arrow, true));
      if (hung) q.heads.push(...heads(city, j.signal, a.group, aim, glyph, arrow, true, !pole)); else cl.poles.pop();
    }
  }
  const carried = hung && !(offside && offside.mast);
  settle();
  if (!carried && (!pole || (e.oneway && n >= 4))) cl.mount(o, inside(city, o, far), od, back, heads(city, j.signal, a.group, aim, glyph, arrow, true, !pole), false, 5);
}

/** Free ground for a mast on the left kerb past s, continuing onto the next edge when this one is short. */
function mastSite(cl: Cluster, e: RoadEdge, dir: 1 | -1, s: number): { e: RoadEdge; dir: 1 | -1; site: Site } | null {
  const city = cl.city, ok = (q: Site) => cl.free(q) && !nearFurniture(city, q.x, q.z, q.y, 1.5, true);
  let site = findSite(city, e, inside(city, e, s), dir, [0, 2, 4, 6, 9, -2].map((d) => d * dir), 1.1, 0.45, ok);
  if (site) return { e, dir, site };
  const n = city.data.nodes[dir === 1 ? e.b : e.a];
  if (city.data.junctions[n.junction] || (dir === 1 ? e.length - s : s) > 15) return null;
  const next = nextOf(city, { e, dir }).to.filter((t) => !isCovered(t.e)).sort((p, q) => lanesOf(q.e, q.dir).length - lanesOf(p.e, p.dir).length)[0];
  if (!next) return null;
  const [s0, s1] = city.strip(next.e);
  site = findSite(city, next.e, next.dir === 1 ? s0 : s1, next.dir, [0, 2, 4, 6].map((d) => d * next.dir), 1.1, 0.45, ok);
  return site && { e: next.e, dir: next.dir, site };
}

function oppositeName(city: City, j: Junction, i: number): string | undefined {
  const a = j.arms[i], me = city.edge(a.edge).name;
  let best: string | undefined, score = -1;
  for (const b of j.arms) {
    const o = city.edge(b.edge);
    if (!o.name || o.name === me || o.link || Math.abs(Math.sin(b.heading - a.heading)) < 0.6) continue;
    if (RANK[o.kind] > score) { score = RANK[o.kind]; best = o.name; }
  }
  return best;
}

function planMidblock(cl: Cluster, c: Crossing) {
  const city = cl.city, e = city.edge(c.at.edge);
  for (const dir of [1, -1] as const) {
    const n = lanesOf(e, dir).length;
    if (!n) continue;
    const s = c.at.s - dir * (c.width / 2 + 0.8), f = frameAt(e.pts, e.cum, s), face = headingOf(-f.dx * dir, -f.dz * dir);
    const sh = [0, -1.2, -2.5, -4].map((d) => d * dir);
    const p = cl.mount(e, inside(city, e, s), dir, sh, heads(city, c.signal, c.vehicleGroup, face, G_DISC, -1), true);
    const far = inside(city, e, c.at.s + dir * (c.width / 2 + 0.8)), sh2 = [0, 1.2, 2.5, 4].map((d) => d * dir);
    if (n >= 2 || !p) cl.mount(e, far, (-dir) as 1 | -1, sh2, heads(city, c.signal, c.vehicleGroup, face, G_DISC, -1, true), !p);
  }
}

function planWalk(cl: Cluster, c: Crossing) {
  const city = cl.city, e = city.edge(c.at.edge), slot = slotOf(city, c.signal, c.group);
  if (!slot) return;
  const f = frameAt(e.pts, e.cum, c.at.s);
  for (const side of [1, -1] as const) {
    // head at this end faces across the road
    const face = headingOf(-f.dz * side, f.dx * side);
    const l = side * (e.width / 2 + 0.8), x = f.x + f.dz * l, z = f.z - f.dx * l;
    let pole: Pole | null = null, bd = c.width / 2 + 5.5;
    for (const q of cl.poles) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (q.kind !== 'signal' || d > bd || Math.abs(q.roadY - f.y) > 2) continue;
      if (q.heads.some((h) => h.kind === 'walk' && Math.abs(wrapAngle(h.heading - face)) < 0.9)) continue;
      pole = q; bd = d;
    }
    if (!pole) {
      const w = c.width / 2 + 0.6;
      const p = findSite(city, e, inside(city, e, c.at.s + w), side, [0, -2 * w, 1, -2 * w - 1, 2.5, -2 * w - 2.5], 0.8, 0.2, cl.free);
      if (!p) continue;
      pole = cl.add(e, p);
    }
    pole.heads.push({ heading: face, kind: 'walk', slot, glyph: 0, shift: 0 });
    pole.buttons.push({ heading: face + Math.PI * 0.75, slot });
  }
}

interface Clusters { of: Map<number, number>; crossings: Map<number, Crossing[]>; members: Map<number, number[]>; plans: Map<number, Pole[]> }

function clusters(city: City): Clusters {
  return city.memo('signals:clusters', () => {
    const d = city.data, of = new Map<number, number>(), members = new Map<number, number[]>();
    const g = new Grid<number>(64);
    for (const c of d.signals) {
      const r = { minX: c.x - 70, maxX: c.x + 70, minZ: c.z - 70, maxZ: c.z + 70 };
      const near = g.query(r).filter((i) => Math.hypot(d.signals[i].x - c.x, d.signals[i].z - c.z) < 70);
      const root = near.length ? Math.min(...near.map((i) => of.get(i)!)) : c.id;
      const list = members.get(root) ?? [];
      for (const i of near) {
        const k = of.get(i)!;
        if (k === root) continue;
        for (const m of members.get(k)!) { of.set(m, root); list.push(m); }
        members.delete(k);
      }
      list.push(c.id); of.set(c.id, root); members.set(root, list);
      g.insert({ minX: c.x, maxX: c.x, minZ: c.z, maxZ: c.z }, c.id);
    }
    const crossings = new Map<number, Crossing[]>();
    for (const c of d.crossings) {
      const k = of.get(c.signal);
      if (k === undefined) continue;
      const l = crossings.get(k); if (l) l.push(c); else crossings.set(k, [c]);
    }
    return { of, crossings, members, plans: new Map() } as Clusters;
  });
}

function planCluster(city: City, C: Clusters, k: number): Pole[] {
  let plan = C.plans.get(k);
  if (plan) return plan;
  const cl = new Cluster(city), d = city.data, cs = C.crossings.get(k) ?? [];
  for (const id of [...C.members.get(k)!].sort((a, b) => a - b)) {
    const j = d.junctions[d.signals[id].junction];
    if (!j) continue;
    const order = j.arms.map((_, i) => i).sort((p, q) => {
      const w = (i: number) => { const e = city.edge(j.arms[i].edge); return RANK[e.kind] * 10 + lanesOf(e, armDir(j.arms[i])).length; };
      return w(q) - w(p) || p - q;
    });
    for (const i of order) planApproach(cl, j, i);
  }
  for (const c of cs) if (c.vehicleGroup >= 0 && !isCovered(city.edge(c.at.edge)) && !city.innerEdges.has(c.at.edge)) planMidblock(cl, c);
  for (const c of cs) if (!isCovered(city.edge(c.at.edge)) && !city.innerEdges.has(c.at.edge)) planWalk(cl, c);
  C.plans.set(k, (plan = fitPoles(city, cl.poles)));
  return plan;
}

/** Beacons for one zebra crossing (paired halves across a median share phase and the median pole). */
function planZebra(city: City, c: Crossing): Pole[] {
  return city.memo('signals:zebra:' + c.id, () => {
    const e = city.edge(c.at.edge);
    if (isCovered(e) || city.innerEdges.has(e.id) || e.grade === 'trench') return [];
    const f = frameAt(e.pts, e.cum, c.at.s), cl = new Cluster(city);
    const twins = city.crossingsIn({ minX: f.x, maxX: f.x, minZ: f.z, maxZ: f.z }, 20).filter((o) => o.kind === 'zebra' && o.id < c.id);
    const prior = twins.flatMap((o) => planZebra(city, o));
    const phase = prior.length ? prior[0].phase : hash(Math.round(f.x) * 7919 + Math.round(f.z));
    for (const side of [1, -1] as const) {
      const l = side * (e.width / 2 + 0.7), x = f.x + f.dz * l, z = f.z - f.dx * l;
      if (prior.some((q) => Math.hypot(q.x - x, q.z - z) < 4)) continue;
      const p = findSite(city, e, inside(city, e, c.at.s - c.width * 0.3), side, [0, c.width * 0.6, c.width * 0.3, -0.8, c.width * 0.6 + 0.8], 0.6, 0.15);
      if (p) cl.add(e, p, 'beacon').phase = phase;
    }
    return cl.poles;
  });
}

/** All poles whose foot lies in tile (tx, tz). */
export function polesIn(city: City, tx: number, tz: number): Pole[] {
  return city.memo('signals:tile:' + tileId(tx, tz), () => {
    const r = { minX: tx * 256, minZ: tz * 256, maxX: tx * 256 + 256, maxZ: tz * 256 + 256 }, C = clusters(city), out: Pole[] = [];
    const own = (p: Pole) => p.x >= r.minX && p.x < r.maxX && p.z >= r.minZ && p.z < r.maxZ;
    const seen = new Set<number>();
    for (const c of city.data.signals) {
      if (c.x < r.minX - 150 || c.x > r.maxX + 150 || c.z < r.minZ - 150 || c.z > r.maxZ + 150) continue;
      const k = C.of.get(c.id)!;
      if (seen.has(k)) continue;
      seen.add(k);
      for (const p of planCluster(city, C, k)) if (own(p)) out.push(p);
    }
    for (const c of city.crossingsIn(r, 30)) if (c.kind === 'zebra') for (const p of planZebra(city, c)) if (own(p)) out.push(p);
    return out;
  });
}
