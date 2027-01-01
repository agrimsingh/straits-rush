// Downstream destinations read from the road graph.
import type { City } from '../kit/city';
import { frameAt, headingOf, wrapAngle } from '../kit/geom';
import type { Junction, RoadEdge } from '../kit/types';
import { abbreviate, refOf, rows, signable, type Arrow, type Leg } from './legend';
import { lanesOf, RANK } from './site';

export interface Step { e: RoadEdge; dir: 1 | -1 }

export function stepHeading(s: Step, fromStart: number): number {
  const a = frameAt(s.e.pts, s.e.cum, s.dir === 1 ? Math.min(fromStart, s.e.length) : Math.max(s.e.length - fromStart, 0));
  return headingOf(a.dx * s.dir, a.dz * s.dir);
}
const turnBetween = (a: Step, b: Step) => wrapAngle(stepHeading(b, Math.min(b.e.length, 25)) - stepHeading(a, Math.max(0, a.e.length - 25)));
export const edgeRef = (e: RoadEdge) => refOf(e.ref) ?? refOf(e.name);

interface Graph { ban: Set<number>; exits: Map<number, { ref: string; name?: string; s: number }> }
function graph(city: City): Graph {
  return city.memo('signals:graph', () => {
    const ban = new Set(city.data.banned.map(([a, b]) => a * 65536 + b));
    const exits: Graph['exits'] = new Map();
    for (const f of city.featureKinds.get('exit') ?? []) if (f.at && f.props?.ref) exits.set(f.at.edge, { ref: String(f.props.ref), name: f.name, s: f.at.s });
    return { ban, exits };
  });
}

export interface Next { to: Step[]; j?: Junction; arm: number }

/** Ways onward from the end of a step. */
export function nextOf(city: City, s: Step): Next {
  const d = city.data, n = d.nodes[s.dir === 1 ? s.e.b : s.e.a], G = graph(city);
  const ok = (e: RoadEdge, dir: 1 | -1) => e.id !== s.e.id && lanesOf(e, dir).length > 0 && !G.ban.has(s.e.id * 65536 + e.id);
  const j = d.junctions[n.junction];
  if (j) {
    const arm = j.arms.findIndex((a) => a.edge === s.e.id && a.atA === (s.dir === -1));
    if (arm >= 0) {
      const A = j.arms[arm];
      const to: Step[] = [];
      for (const k of A.exits ?? j.arms.map((_, i) => i)) {
        const b = j.arms[k], e = d.edges[b.edge], dir = b.atA ? 1 : -1;
        if (k !== arm && ok(e, dir)) to.push({ e, dir });
      }
      return { to, j, arm };
    }
  }
  const to: Step[] = [];
  for (const id of n.edges) { const e = d.edges[id], dir = e.a === n.id ? 1 : -1; if (!city.innerEdges.has(id) && ok(e, dir)) to.push({ e, dir }); }
  return { to, arm: -1 };
}

export const minorRoad = (e: RoadEdge) => e.kind === 'service' || e.restricted || e.inBuilding;

function onward(city: City, s: Step): Step | null {
  let best: Step | null = null, bs = -Infinity;
  for (const t of nextOf(city, s).to) {
    if (minorRoad(t.e) && !minorRoad(s.e)) continue;
    const a = Math.abs(turnBetween(s, t));
    const sc = -a * 3 + (t.e.name && t.e.name === s.e.name ? 3 : 0) + (t.e.link === s.e.link ? 2 : -1) + RANK[t.e.kind] * 0.8 + (t.e.slip ? -4 : 0);
    if (sc > bs) { bs = sc; best = t; }
  }
  return best;
}

/** Point on the centreline `dist` metres upstream of (st, s), following the main approach around bends. */
export function upstream(city: City, st: Step, s: number, dist: number): { x: number; z: number } {
  let { e, dir } = st;
  for (let guard = 0; guard < 8; guard++) {
    const room = dir === 1 ? s : e.length - s;
    if (dist <= room) return frameAt(e.pts, e.cum, s - dir * dist);
    dist -= room;
    const n = city.data.nodes[dir === 1 ? e.a : e.b], here = stepHeading({ e, dir }, 0);
    let best: Step | null = null, bs = -Infinity;
    for (const id of n.edges) {
      const o = city.data.edges[id], d: 1 | -1 = o.b === n.id ? 1 : -1;
      if (id === e.id || !lanesOf(o, d).length) continue;
      const sc = -Math.abs(wrapAngle(stepHeading({ e: o, dir: d }, o.length) - here)) * 3 + RANK[o.kind] + (o.name === e.name ? 1 : 0);
      if (sc > bs) { bs = sc; best = { e: o, dir: d }; }
    }
    if (!best) { const f = frameAt(e.pts, e.cum, dir === 1 ? 0 : e.length); return { x: f.x - f.dx * dir * dist, z: f.z - f.dz * dir * dist }; }
    e = best.e; dir = best.dir; s = dir === 1 ? e.length : 0;
  }
  return frameAt(e.pts, e.cum, s);
}

/** Split OSM destination tags into legends and an expressway shield. */
export function tagged(e: RoadEdge): { names: string[]; ref?: string } | null {
  if (!e.destination && !e.destinationRef) return null;
  let ref = (e.destinationRef ?? '').split(/[;,]/).map(refOf).find(Boolean);
  const names: string[] = [];
  for (const raw of (e.destination ?? '').split(';')) {
    const t = raw.trim(); if (!t) continue;
    const r = refOf(t);
    if (r && !ref) { ref = r; continue; }
    const n = abbreviate(t);
    if (!names.includes(n)) names.push(n);
  }
  return names.length || ref ? { names: names.slice(0, 3), ref } : null;
}

export interface Dest { names: string[]; ref?: string; exit?: string; rank: number; source: 'osm' | 'graph' }

/** What a driver continuing along `from` reaches. `here` is the road the sign stands on. */
export function destination(city: City, from: Step, here: RoadEdge | null, limit = 900): Dest | null {
  const G = graph(city), seen = new Set<number>();
  let s: Step | null = from, dist = 0, exit: string | undefined, exitName: string | undefined, named: RoadEdge | null = null, rank = 0;
  const hereName = here && !here.link ? here.name : null, hereRef = here && !here.link ? edgeRef(here) : undefined;
  // stop once a named road differing from `here` has been followed a little
  let after = 0;
  while (s && dist < limit && !seen.has(s.e.id)) {
    const e = s.e; seen.add(e.id);
    const x = G.exits.get(e.id);
    if (!exit && dist < 250 && (e.exitRef || (x && e.link))) { exit = e.exitRef ?? x?.ref; exitName = x?.name; }
    const t = s.dir === 1 ? tagged(e) : null;
    if (t && (e.link || e.name !== hereName || !dist) && !(e === here)) {
      // a tag repeating the approach's own destinations is less useful on a side branch
      if (!(here?.destination && e.destination === here.destination && from.e !== here)) return { ...t, exit, rank: 8, source: 'osm' };
    }
    const r = edgeRef(e);
    if (r && !e.link) return { names: r === hereRef ? throughNames(r, stepHeading(s, 0)) : (named?.name && !named.link ? [abbreviate(named.name)] : []), ref: r, exit, rank: 7, source: 'graph' };
    if (signable(e.name) && !e.link && !r) {
      if (!named || (named.name === hereName && e.name !== hereName)) named = e;
      rank = Math.max(rank, RANK[e.kind]);
      if (e.name !== hereName && dist + e.length > 60 && (e.length > 30 || e.kind === 'motorway' || dist > 120)) {
        if (after > 250 || RANK[e.kind] >= 3) {
          const ref = expresswayAhead(city, s, 450);
          return { names: [abbreviate(e.name)], ref: ref !== hereRef ? ref : undefined, exit, rank, source: 'graph' };
        }
      }
      after += e.length;
    } else if (signable(e.name) && !named && !r && e.kind !== 'motorway') named = e;
    dist += e.length;
    s = onward(city, s);
  }
  if (exitName) return { names: [abbreviate(exitName)], exit, rank: 6, source: 'osm' };
  if (named?.name) return { names: [abbreviate(named.name)], exit, rank, source: 'graph' };
  return null;
}

/** Usual end destination of an expressway leaving the map. */
function throughNames(ref: string, h: number): string[] {
  const east = -Math.sin(h);
  if (ref === 'ECP' && east > 0.2) return ['Changi'];
  if (ref === 'AYE' && east < 0) return ['Tuas'];
  return [];
}

function expresswayAhead(city: City, from: Step, limit: number): string | undefined {
  // breadth-limited search for an expressway entrance
  const q: [Step, number][] = [[from, 0]], seen = new Set<number>([from.e.id]);
  for (let i = 0; i < q.length && i < 80; i++) {
    const [s, d] = q[i];
    const r = edgeRef(s.e) ?? (s.e.destinationRef ? refOf(s.e.destinationRef.split(';')[0]) : undefined);
    if (r && (s.e.kind === 'motorway' || s.e.link)) return r;
    if (d + s.e.length > limit) continue;
    for (const t of nextOf(city, s).to) if (!seen.has(t.e.id) && !minorRoad(t.e) && RANK[t.e.kind] >= 3 && Math.abs(turnBetween(s, t)) < 2.2) { seen.add(t.e.id); q.push([t, d + s.e.length]); }
  }
  return undefined;
}

export interface Branch extends Dest { to: Step; turn: number; arrow: Arrow }

function arrowOf(turn: number, fork: boolean): Arrow {
  const a = Math.abs(turn);
  if (a < (fork ? 0.12 : 0.5)) return 'U';
  if (a < (fork ? 2 : 1.05)) return turn > 0 ? 'UL' : 'UR';
  return turn > 0 ? 'L' : 'R';
}

/** Walk downstream to the next decision point and describe each way out. */
export function branchesAhead(city: City, start: Step, s0: number, maxAhead = 450, maxLegs = 3, minRank = 1): { at: Step; dist: number; legs: Branch[] } | null {
  let s = start, dist = start.dir === 1 ? start.e.length - s0 : s0;
  const G = graph(city), seen = new Set<number>();
  while (dist < maxAhead && !seen.has(s.e.id)) {
    seen.add(s.e.id);
    const nx = nextOf(city, s);
    const opts = nx.to.filter((t) => !minorRoad(t.e) && Math.abs(turnBetween(s, t)) < 2.6);
    if (!opts.length) return null;
    if (opts.length > 1) {
      const fork = nx.j ? nx.j.kind === 'merge' : opts.every((t) => Math.abs(turnBetween(s, t)) < 0.9);
      const legs: Branch[] = [];
      const turns = opts.map((t) => turnBetween(s, t));
      const mainIdx = opts.map((_, i) => i).sort((a, b) => (+opts[a].e.link - +opts[b].e.link) || (opts[a].e.name === s.e.name ? -1 : 0) - (opts[b].e.name === s.e.name ? -1 : 0) || Math.abs(turns[a]) - Math.abs(turns[b]))[0];
      opts.forEach((t, i) => {
        const dst = destination(city, t, s.e);
        if (!dst) return;
        // close turns lead onto the cross street itself, so name that street first
        const cross = t.e.link || t.e.slip ? null : t.e.name;
        if (!fork && dst.source === 'graph' && Math.abs(turns[i]) > 0.9 && (RANK[t.e.kind] >= 3 || dst.rank <= RANK[t.e.kind]) && signable(cross) && cross !== s.e.name && !edgeRef(t.e)) {
          const n0 = abbreviate(cross);
          if (dst.names[0] !== n0) dst.names = [n0, ...dst.names].slice(0, 2);
        }
        const arrow: Arrow = fork ? (i === mainIdx ? 'U' : turns[i] >= turns[mainIdx] ? 'UL' : 'UR') : arrowOf(turns[i], false);
        if (!dst.exit && arrow !== 'U' && s.e.kind === 'motorway') dst.exit = G.exits.get(s.e.id)?.ref;
        if (arrow === 'U') delete dst.exit;
        legs.push({ ...dst, to: t, turn: turns[i] + (fork ? (arrow === 'UL' ? 1 : arrow === 'UR' ? -1 : 0) : 0), arrow });
      });
      // one leg per direction, most important first; drop repeats of the same legend
      const key = (b: Branch) => b.names.join() + (b.ref ?? '');
      const chosen: Branch[] = [];
      for (const b of [...legs].sort((a, b) => (b.arrow === 'U' ? 100 : 0) + b.rank - ((a.arrow === 'U' ? 100 : 0) + a.rank))) {
        if (chosen.length >= maxLegs || chosen.some((c) => c.arrow === b.arrow || key(c) === key(b))) continue;
        if (b.rank < (b.arrow === 'U' ? 1 : minRank)) continue;
        if (b.arrow !== 'U' && b.source === 'graph' && s.e.name && b.names[0] === abbreviate(s.e.name)) continue;
        chosen.push(b);
      }
      if (chosen.length >= 2) return { at: s, dist, legs: chosen.sort((a, b) => b.turn - a.turn) };
    }
    const n = onward(city, s);
    if (!n) return null;
    s = n; dist += n.e.length;
  }
  return null;
}

export const toLeg = (b: Branch, maxNames = 2): Leg => {
  const l: Leg = { arrow: b.arrow, names: rows(b.names, b.ref, maxNames) };
  if (b.exit) l.exit = b.exit;
  return l;
};

/** Legend for continuing on the same road. */
export function straightAhead(city: City, s: Step): Leg | null {
  const own = (s.dir === 1 && tagged(s.e)) || null;
  const d = own ? null : destination(city, s, s.e, 1500);
  const t = own ?? d;
  return t ? { arrow: 'U', names: rows(t.names, t.ref) } : null;
}
