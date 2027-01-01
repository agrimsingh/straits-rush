// Adapts signals, signs and gantries to the live race route so the chase camera still sees them:
// cleared objects step out beside the barriers, junctions gain overhead masts, and turns get
// roadside direction boards. Everything is derived from the route of the running session. Pure.
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import type { Spot } from '../kit/footway';
import { clamp, frameAt, hash, headingOf, tileId, wrapAngle } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { RoadEdge } from '../kit/types';
import type { RaceClearance } from '../race/spec';
import { symPlate } from './catalogue';
import { resolve, type Placing } from './draw';
import { resolveGantry } from './draw-signs';
import { gantries, type Gantry } from './gantries';
import { heroPlate, raceSign } from './hero/fit';
import { G_DISC, G_RIGHT, slotOf } from './lamps';
import { polesIn, type Head, type Pole } from './layout';
import { abbreviate, confirmPlate, dirPlate, namePlate, rows, scaled, signable, stackLegs, type Arrow, type Leg, type Plate } from './legend';
import { hiddenFrom } from './obstacles';
import { beside, groundAt, routeOf, seen, toward, type Route, type Station } from './race-route';
import { branchesAhead, destination, edgeRef, minorRoad, straightAhead, toLeg, type Branch, type Step } from './route';
import { eth, laneValue, placeAlong, signsIn, type Sign } from './signs';
import { blockedAt, headroom, isCovered, lanesOf, liftOver, RANK, replaced, type Site } from './site';
import { inStretch, onRace, rich } from './stretch';

interface Tile { poles: Pole[]; signs: Sign[]; gantries: Gantry[] }
interface Plan { tiles: Map<string, Tile>; taken: Set<Pole | Sign>; dropped: Set<Gantry> }

const plans = new WeakMap<Clearance, Map<boolean, Plan>>();

/** The road under a station, running the way racers do. */
function roadUnder(city: City, q: Station, slack = 4): { st: Step; s: number } | null {
  let best: { st: Step; s: number } | null = null, bs = Infinity;
  for (const h of city.nearEdges(q.x, q.z, 20, (e) => !minorRoad(e) && !isCovered(e) && !city.innerEdges.has(e.id))) {
    if (h.dist > h.edge.width / 2 + slack || Math.abs(h.y - q.y) > 3) continue;
    const f = frameAt(h.edge.pts, h.edge.cum, h.s), c = f.dx * q.dx + f.dz * q.dz;
    if (Math.abs(c) < 0.85) continue;
    const dir = c > 0 ? 1 : -1;
    if (!lanesOf(h.edge, dir).length) continue;
    const score = h.dist - RANK[h.edge.kind];
    if (score < bs) { bs = score; best = { st: { e: h.edge, dir }, s: h.s }; }
  }
  return best;
}

const nameAt = (city: City, route: Route, q: Station, from: number, not?: string | null): RoadEdge | null => {
  for (let d = from; d < from + 80; d += 10) {
    const o = route.at(q, d);
    if (!o) return null;
    const r = roadUnder(city, o, 8);
    if (r && !r.st.e.link && signable(r.st.e.name) && r.st.e.name !== not) return r.st.e;
  }
  return null;
};

const streets = (city: City) => city.memo('signals:streets', () => {
  const m = new Map<string, RoadEdge[]>();
  for (const e of city.data.edges) if (e.name && !e.link) { const k = abbreviate(e.name), l = m.get(k); if (l) l.push(e); else m.set(k, [e]); }
  return m;
});

/** False when the street a side arrow names lies on the other side of the driver at `q`. */
export function onItsSide(city: City, q: Pick<Station, 'x' | 'z' | 'dx' | 'dz'>, b: Pick<Branch, 'arrow' | 'names' | 'source'>): boolean {
  if (b.arrow === 'U' || b.source !== 'graph' || !b.names[0]) return true;
  let best = Infinity, lat = 0;
  for (const e of streets(city).get(b.names[0]) ?? []) for (let i = 0; i < e.pts.length; i += 3) {
    const dx = e.pts[i] - q.x, dz = e.pts[i + 2] - q.z, d = dx * dx + dz * dz;
    if (d < best) { best = d; lat = dx * q.dz - dz * q.dx; }
  }
  return (b.arrow.endsWith('L') ? lat : -lat) > -25;
}

/** Legend for the way the race goes at `q`, with the other ways out of that junction. */
function legendFor(city: City, route: Route, here: Step, s: number, q: Station, turn: number, from: Station): Leg[] | null {
  const arrow: Arrow = Math.abs(turn) < 0.5 ? 'U' : turn > 0 ? 'L' : 'R';
  const side = (a: Arrow) => (a.endsWith('L') ? 1 : a.endsWith('R') ? -1 : 0);
  const b = branchesAhead(city, here, s, 260, 3);
  let legs: Leg[] = b ? b.legs.filter((l) => onItsSide(city, from, l)).map((l) => toLeg(l, 1)) : [];
  // The turn the race takes is named after the street it leads onto.
  const e = arrow === 'U' ? null : nameAt(city, route, q, 30, here.e.name);
  let mine: Leg | null = null;
  if (e && !onItsSide(city, from, { arrow, names: [abbreviate(e.name!)], source: 'graph' })) return null;
  if (e) {
    const o = route.at(q, 50), r = o && roadUnder(city, o, 8), d = r && destination(city, r.st, here.e);
    mine = { arrow, names: rows([abbreviate(e.name!)], edgeRef(e) ?? d?.ref, 1) };
  } else if (arrow === 'U' && !legs.some((l) => l.arrow === 'U')) mine = straightAhead(city, here);
  if (mine) legs = [mine, ...legs.filter((l) => side(l.arrow) !== side(arrow) && l.names[0] !== mine!.names[0]).slice(0, 2)];
  const own = here.e.name ? abbreviate(here.e.name) : '';
  legs = legs.filter((l) => l.arrow !== 'U' || l.names[0] !== own || l.names.length > 1).map((l) => ({ arrow: l.arrow, names: l.names.filter((n) => l.arrow !== 'U' || n !== own).slice(0, 2) })).sort((p, o) => side(o.arrow) - side(p.arrow));
  return legs.length ? legs : null;
}

/** Boards beside a race are drawn a little larger so their legends read through the wide chase lens. */
const BOARD_EM = 0.42, BOARD_MAX = 4.2, BOARD_TALL = 3.4;
function fitBoard(p: Plate): Plate { const k = Math.min(BOARD_MAX / p.w, BOARD_TALL / p.h); return k < 1 ? scaled(p, k) : p; }
const enlarge = (p: Plate): Plate => (p.face.k === 'dir' && !p.face.head ? fitBoard(scaled(p, Math.max(1, Math.min(1.5, BOARD_MAX / p.w, BOARD_TALL / p.h)))) : p);

const site = (p: Spot, side: 1 | -1, s = 0): Site => ({ ...p, s, side, out: 1 });

function plan(city: City, route: Route, dense: boolean): Plan {
  const clear = route.clear, ctx = { city, clear, lod: 0, quality: 'medium' } as TileCtx;
  const P: Plan = { tiles: new Map(), taken: new Set(), dropped: new Set() };
  const tile = (x: number, z: number) => {
    const k = tileId(Math.floor(x / 256), Math.floor(z / 256));
    let t = P.tiles.get(k);
    if (!t) P.tiles.set(k, (t = { poles: [], signs: [], gantries: [] }));
    return t;
  };
  const used: { x: number; z: number; r: number }[] = [];
  const free = (r: number) => (p: Spot) => !used.some((u) => Math.hypot(u.x - p.x, u.z - p.z) < u.r + r);
  const claim = (p: Spot, r: number) => used.push({ x: p.x, z: p.z, r });

  // ---- gantries
  const overhead: { x: number; z: number }[] = [];
  const spaced = (q: Station, r: number) => !overhead.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < r);
  for (const g of gantries(city)) {
    const q = route.near(g.f.x, g.f.z, g.f.y, g.fitted ? 30 : 16);
    if (!q) continue;
    let r = resolveGantry(ctx, g), cur = g;
    const swap = (o: Gantry) => { const k = resolveGantry(ctx, o); if (k) { P.dropped.add(g); tile(o.f.x, o.f.z).gantries.push(o); r = k; cur = o; } return !!k; };
    if (!r && g.fitted === 'main') {
      // Re-seat the hand-fitted span beside the barriers, sliding along the road if it must.
      for (const d of [0, 10, -10, 20, -20, 30, -30]) {
        const o = route.at(q, d), A = o && beside(city, route, o, 1, 10, 1.2, 8, undefined, true), B = o && beside(city, route, o, -1, 10, 1.2, 8, undefined, true);
        if (!A || !B) continue;
        const along = (A.x - g.f.x) * g.f.dx + (A.z - g.f.z) * g.f.dz, same = seen(o, g.face, 0);
        if (swap({ ...g, f: { ...g.f, x: g.f.x + g.f.dx * along, z: g.f.z + g.f.dz * along }, left: site(same ? A : B, 1), right: site(same ? B : A, -1), race: true })) break;
      }
    }
    if (r && cur.kind !== 'height' && (seen(q, cur.face, 0) || cur.kind === 'erp')) overhead.push(cur.f);
    if (r) for (const p of [r.L, r.R]) if (p) claim(p, 1.5);
  }

  // ---- signals
  const keys = new Set<string>();
  for (const run of route.runs) for (const q of run) for (const a of [-30, 30]) for (const b of [-30, 30]) keys.add(`${Math.floor((q.x + a) / 256)},${Math.floor((q.z + b) / 256)}`);
  const tiles = [...keys].map((k) => k.split(',').map(Number));
  const poles = tiles.flatMap(([x, z]) => polesIn(city, x, z));

  const put = (p: Pole, at: Placing) => { tile(at.x, at.z).poles.push({ ...p, x: at.x, y: at.y, z: at.z, at }); claim(at, 1.2); };
  /** An arm from `foot` reaching over the route. */
  const arm = (foot: Spot, q: Station, side: 1 | -1, heads: Head[]): Pole['mast'] | null => {
    if (route.dressed(q, 12)) return null;
    const lat = (foot.x - q.x) * q.dz - (foot.z - q.z) * q.dx, reach = clamp(Math.abs(lat) - q.half * 0.25, 6, 13);
    const x = foot.x - q.dz * side * reach, z = foot.z + q.dx * side * reach, y0 = q.y + 5.8;
    for (let i = 0; i <= 4; i++) if (headroom(city, foot.x + ((x - foot.x) * i) / 4, foot.z + ((z - foot.z) * i) / 4, q.y) < 9.5) return null;
    const up = liftOver(clear, foot.x, foot.z, x, z, y0, y0 + 2.6, 3);
    return up === null ? null : { x, z, y: y0 + up + (up ? 0.1 : 0), heads };
  };
  const masts: Station[] = [];
  const mastNear = (q: Station, r: number) => masts.some((m) => Math.hypot(m.x - q.x, m.z - q.z) < r);

  // Existing masts first, so added ones keep away from them.
  const pending: { p: Pole; q: NonNullable<ReturnType<Route['near']>>; r: Placing | null }[] = [];
  for (const p of poles) {
    const q = route.near(p.x, p.z, p.roadY, 26);
    if (!q) continue;
    const r = resolve(ctx, p);
    P.taken.add(p);
    if (r?.mast && p.mast) {
      const len = Math.hypot(p.mast.x - r.x, p.mast.z - r.z);
      if (len <= 14 && !blockedAt(clear, r, 4, 1)) { put(p, r); if (seen(q, p.mast.heads[0].heading, 0.3)) masts.push(q); continue; }
    }
    pending.push({ p, q, r });
  }

  for (const { p, q, r } of pending) {
    const e = city.edge(p.edge), st = city.data.structures[e.structure];
    if (replaced(clear, e) || (st && clear.skipped(st))) continue;
    const side: 1 | -1 = q.lat >= 0 ? 1 : -1;
    if (p.mast) {
      // Re-seat a mast the corridor displaced, with an arm sized to the race surface.
      const front = seen(q, p.mast.heads[0].heading, 0.3);
      if (front && !mastNear(q, 50)) {
        let done = false;
        for (const d of [0, 5, -5, 10, -10, 15]) {
          const o = route.at(q, d), foot = o && beside(city, route, o, side, 8, 1, 6, free(1.2), true);
          const M = foot && arm(foot, o, side, p.mast.heads.map((h) => ({ ...h, heading: toward(o) })));
          if (foot && M) { put({ ...p, mast: M }, { ...foot, moved: true, mast: true, lift: 0 }); masts.push(o); done = true; break; }
        }
        if (done) continue;
      }
    }
    const bare: Pole = { ...p, mast: undefined };
    const facing = p.heads.filter((h) => h.kind !== 'walk' && seen(q, h.heading, 0.5));
    if (r && !r.moved) { put(bare, { ...r, mast: false, lift: 0 }); continue; }
    if (r && free(1)(r)) { put(bare, { ...r, mast: false, lift: 0 }); continue; }
    // Keep what racers see: heads facing them, and beacons.
    if (p.kind === 'signal' && !facing.length) continue;
    if (p.kind === 'beacon' && !dense) continue;
    for (const d of [0, -5, 5, -10]) {
      const o = route.at(q, d), foot = o && beside(city, route, o, side, 4, 0.5, 5, free(dense ? 3 : 6), true);
      if (!foot) continue;
      put({ ...bare, heads: facing.map((h) => ({ ...h, secondary: false })), buttons: [] }, { ...foot, moved: true, mast: false, lift: 0 });
      break;
    }
  }

  // One overhead mast for each signalised junction the route crosses.
  const spacing = 130;
  for (const c of city.data.signals) {
    const j = city.data.junctions[c.junction];
    const q = route.near(c.x, c.z, j?.y ?? city.ground(c.x, c.z), 22);
    if (!q || q.s < 60 || mastNear(q, spacing) || !spaced(q, 35) || inStretch(city, q.x, q.z)) continue;
    let slot = 0, arrow = 0, edge = -1, street: string | undefined;
    if (j) {
      let bd = 0.9;
      for (const a of j.arms) {
        const d = Math.abs(wrapAngle(a.heading - toward(q)));
        if (a.group >= 0 && d < bd && slotOf(city, c.id, a.group)) { bd = d; slot = slotOf(city, c.id, a.group); arrow = a.arrowGroup !== undefined && a.arrowGroup >= 0 ? slotOf(city, c.id, a.arrowGroup) : 0; edge = a.edge; }
      }
      if (edge >= 0) {
        const own = city.edge(edge).name;
        street = j.arms.map((a) => city.edge(a.edge)).filter((e) => signable(e.name) && e.name !== own && !e.link).sort((a, b) => RANK[b.kind] - RANK[a.kind])[0]?.name ?? undefined;
      }
    } else {
      const x = city.data.crossings.find((k) => k.signal === c.id && k.vehicleGroup >= 0);
      if (x) { slot = slotOf(city, c.id, x.vehicleGroup); edge = x.at.edge; }
    }
    if (!slot || edge < 0) continue;
    const e = city.edge(edge);
    if (isCovered(e) || replaced(clear, e) || RANK[e.kind] < 2) continue;
    search: for (const d of j ? [20, 25, 15, 30, -20, -25, -30, -35] : [-10, 10]) for (const side of [1, -1] as const) {
      const o = route.at(q, d);
      if (!o || Math.abs(route.turn(q, o)) > 0.5) continue;
      const foot = beside(city, route, o, side, 8, 1, 6, free(1.2), true);
      if (!foot) continue;
      const h = toward(o), hs: Head[] = [{ heading: h, kind: 'main', slot, glyph: G_DISC, shift: arrow ? -0.3 : 0 }];
      if (arrow) hs.push({ heading: h, kind: 'arrow', slot: arrow, glyph: G_RIGHT, shift: 0.3 });
      const M = arm(foot, o, side, hs);
      if (!M) continue;
      put({ ...foot, edge, s: 0, side, out: 1, roadY: o.y, kind: 'signal', heads: [{ ...hs[0], shift: 0 }], mast: M, buttons: [], phase: 0, street }, { ...foot, moved: true, mast: true, lift: 0 });
      masts.push(o);
      break search;
    }
  }

  // ---- signs
  const boards: Station[] = [];
  const addSign = (s: Sign) => { tile(s.x, s.z).signs.push(s); claim(s, s.kind === 'twin' ? 2.5 : 1); };
  const boardNear = (q: Station, r: number) => boards.some((b) => Math.hypot(b.x - q.x, b.z - q.z) < r);
  /** Spots in front of each board that other posts must leave open. */
  const open: { x: number; z: number }[] = [];
  const clearOf = (p: Spot) => !open.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 4);
  /** A two-post board beside the barriers, turned slightly toward the track. */
  function boardAt(q: Station, plates: Plate[], edge: number, first: 1 | -1, o: Partial<Sign> = {}, shifts = [0]): boolean {
    const w = Math.max(...plates.map((p) => p.w)), H = 2.4 + plates.reduce((a, p) => a + p.h + 0.08, 0);
    const posts: { x: number; z: number }[] = [];
    for (const t of P.tiles.values()) for (const p of t.poles) if (Math.hypot(p.x - q.x, p.z - q.z) < 80) posts.push(p);
    const own = (clear as RaceClearance).posts ?? [];
    for (let i = 0; i < own.length; i += 2) if (Math.abs(own[i] - q.x) < 80 && Math.abs(own[i + 1] - q.z) < 80) posts.push({ x: own[i], z: own[i + 1] });
    // An unobstructed view first, then close to the barriers so the board stays in the racers' view.
    for (const sight of [true, false]) for (const reach of [2.5, 6]) for (const d of sight ? [...shifts, ...[-5, 5, -10, 10, -15, 15].filter((k) => !shifts.includes(k))] : shifts) for (const side of [first, -first as 1 | -1]) {
      const at = route.at(q, d);
      if (!at) continue;
      // chase cameras along the approach, across the width of the track
      const eyes: { x: number; z: number }[] = [];
      if (sight) for (const back of [20, 35]) { const e = route.at(at, -back); if (e) for (const l of [-0.4, 0, 0.4]) eyes.push({ x: e.x + e.dz * e.half * l, z: e.z - e.dx * e.half * l }); }
      const face = headingOf(-at.dx - at.dz * side * 0.3, -at.dz + at.dx * side * 0.3);
      const c = Math.cos(face) * w * 0.3, n = -Math.sin(face) * w * 0.3, hx = c * 1.6, hz = n * 1.6;
      const visible = (p: Spot) => !sight || !eyes.some((e) => hiddenFrom(city, clear, e, p.x - hx, p.z - hz, p.x + hx, p.z + hz, p.y, posts));
      for (const closed of [false, true]) {
        if (closed && side !== first && reach > 3) continue;
        const foot = beside(city, route, at, side, H, w / 2, reach, (p) => free(w / 2 + 0.5)(p) && [-1, 1].every((m) => groundAt(city, clear, p.x + c * m, p.z + n * m, at.y, 4, 0.2, closed)) && visible(p), closed);
        if (!foot) continue;
        addSign(raceSign({ ...foot, edge, face, kind: 'twin', plates, base: 2.4, ...o }));
        boards.push(at);
        for (let k = 0; k <= 24; k += 4) open.push({ x: foot.x - at.dx * k - at.dz * side * k * 0.15, z: foot.z - at.dz * k + at.dx * side * k * 0.15 });
        return true;
      }
    }
    return false;
  }
  // Photographed boards claim their place before the rest.
  const near = tiles.flatMap(([x, z]) => signsIn(city, x, z)).sort((a, b) => +!!b.src - +!!a.src);
  const shot: Station[] = [], later: (() => void)[] = [];
  for (const s of near) {
    const q = route.near(s.x, s.z, s.y, s.src ? 32 : 24);
    if (!q || !s.fit) continue;
    const twin = s.fit.mount === 'twin', w = Math.max(0.6, ...s.plates.map((p) => p.w)), H = s.kind === 'camera' ? 4.2 : s.base + s.plates.reduce((a, p) => a + p.h + 0.08, 0.5);
    const e = city.edge(s.edge);
    const st = city.data.structures[e.structure];
    if (replaced(clear, e) || (s.geo && clear.isReplaced(s.geo)) || (st && clear.skipped(st))) continue;
    const board = s.plates[0]?.face.k === 'dir';
    // Direction boards are brought beside the barriers, into the racers' view.
    const known = board && seen(q, s.face, 0.4) && !inStretch(city, s.x, s.z);
    const stays = !blockedAt(clear, s, H, twin ? 1.2 : 0.4) && (s.fit.city || !onRace(clear, s.x, s.z, s.y, 0.8));
    if (stays && !known) { claim(s, 1); if (board && seen(q, s.face)) boards.push(q); continue; }
    P.taken.add(s);
    if (known) {
      if (!s.src && shot.some((b) => b.run === q.run && Math.abs(b.s - q.s) < 60)) continue;
      if (boardAt(q, s.plates.map(enlarge), e.id, q.lat >= 0 ? 1 : -1, { geo: s.geo, src: s.src }, [0, 5, -5, 10, -10, 15, -15])) { if (s.src) shot.push(q); continue; }
      if (stays) { P.taken.delete(s); claim(s, 1); boards.push(q); }
      continue;
    }
    const blade = !!s.fit.blade && !s.plates.length;
    if (!blade && !seen(q, s.face, 0.4)) continue;
    if (!dense && !blade && !twin && s.kind !== 'camera' && hash(Math.round(s.x), Math.round(s.z)) < 0.4) continue;
    const side: 1 | -1 = q.lat >= 0 ? 1 : -1, r = twin ? w / 2 : 0.5, gap = free(twin ? 2.5 : dense ? 3 : 6);
    later.push(() => { for (const d of [0, 5, -5, 10]) {
      const o = route.at(q, d), foot = o && beside(city, route, o, side, H, r, 5, (p) => gap(p) && clearOf(p));
      if (!foot) continue;
      const fit = { ...s.fit!, race: true };
      if (fit.blade) fit.blade = { ...fit.blade, face: toward(o), dir: side };
      addSign({ ...s, ...foot, face: toward(o), base: Math.max(s.base, 2.2), fit });
      if (board) boards.push(o);
      break;
    } });
  }

  // Where no surveyed board stands, city streets get a roadside advance board ahead of the turn.
  const straight = (q: Station, back: number) => { const a = route.at(q, -back); return !!a && Math.abs(route.turn(a, q)) < 0.4; };
  const usable = (o: Station) => {
    const r = roadUnder(city, o);
    return r && r.st.e.grade === 'ground' && r.st.e.kind !== 'motorway' && RANK[r.st.e.kind] >= 2 && !inStretch(city, o.x, o.z) && !replaced(clear, r.st.e) ? r : null;
  };
  /** On the high tiers a landmark reached by one of the turns gets its own brown row. */
  const withPlace = (r: { st: Step; s: number }, legs: Leg[]): Leg[] => {
    if (!dense) return legs;
    for (const b of branchesAhead(city, r.st, r.s, 260, 3)?.legs ?? []) {
      const p = b.arrow !== 'U' && placeAlong(city, b);
      if (p && p.brown) return [...legs, { arrow: b.arrow, names: [p.name], tone: 'brown' }];
    }
    return legs;
  };
  for (const run of route.runs) {
    if (run.length < 40) continue;
    for (let i = 24; i < run.length - 12; i++) {
      const q = run[i], t = route.turn(q, run[i + 10]);
      if (Math.abs(t) < 0.8) continue;
      let legs: Leg[] | null | undefined;
      for (const d of [-50, -60, -40, -70, -80, -90, -100]) {
        const o = route.at(q, d);
        if (!o || o.s < 60 || boardNear(o, 150) || !spaced(o, 60) || !straight(o, 30) || !straight(q, -d)) continue;
        const r = usable(o);
        if (!r) continue;
        if (legs === undefined) legs = legendFor(city, route, r.st, r.s, q, t, o);
        if (!legs) break;
        if (boardAt(o, [fitBoard(dirPlate(withPlace(r, stackLegs(legs)), BOARD_EM))], r.st.e.id, 1)) break;
      }
      // Confirmatory sign at the turn itself.
      if (dense && legs === undefined) { const a = route.at(q, -30), r = a && usable(a); if (r) legs = legendFor(city, route, r.st, r.s, q, t, a!); }
      if (dense && legs) {
        const mine = legs.find((l) => l.arrow === (t > 0 ? 'L' : 'R')), o = route.at(q, -10), r = o && usable(o);
        if (mine && o && r && !boardNear(o, 25)) boardAt(o, [fitBoard(confirmPlate({ arrow: mine.arrow, names: mine.names.slice(0, 1) }, BOARD_EM))], r.st.e.id, t > 0 ? 1 : -1, {}, [0, -5, -10]);
      }
      i += 12;
    }
    for (let i = 24; i < run.length - 20; i += 4) {
      const q = run[i];
      if (boardNear(q, 280) || !spaced(q, 60) || !straight(q, 40) || Math.abs(route.turn(q, run[i + 16])) > 0.3) continue;
      const r = usable(q);
      if (!r || RANK[r.st.e.kind] < 3) continue;
      const legs = legendFor(city, route, r.st, r.s, q, 0, q);
      if (legs && legs.length > 1) boardAt(q, [fitBoard(dirPlate(withPlace(r, stackLegs(legs)), BOARD_EM))], r.st.e.id, 1);
    }
  }

  for (const f of later) f();

  // Fill bare stretches beside the barriers with signs that belong on that road.
  const every = dense ? 30 : 110;
  for (const run of route.runs) {
    let k = 0;
    for (let i = 12; i < run.length - 4; i += every / 5) {
      const q = run[i + (Math.floor(hash(i, run.length) * 4))];
      if (!q || inStretch(city, q.x, q.z)) continue;
      const r = roadUnder(city, q);
      if (!r || r.st.e.grade !== 'ground' || replaced(clear, r.st.e)) continue;
      const { e, dir } = r.st, lanes = lanesOf(e, dir);
      let plates: Plate[] = [], base = 2.3, blade: Plate | undefined;
      const kind = k++ % (dense ? 6 : 4), speed = String(clamp(Math.round(e.speed / 10) * 10, 40, 80));
      if (kind === 1 && lanes[0]?.bus !== 'none') { plates = [symPlate(lanes[0].bus === 'full' ? 'busFull' : 'busPart')]; base = 2.6; }
      else if (kind === 2 && signable(e.name)) { blade = scaled(namePlate(abbreviate(e.name), eth(e)), 1.4); base = 3; }
      else if (kind === 3) plates = [symPlate('noStop', undefined, 1.3)];
      else if (kind === 1) plates = [symPlate('noCross', undefined, 1.3)];
      else if (kind === 4 && lanes.length >= 3 && lanes.length <= 5 && new Set(lanes.map((l) => l.turns.join())).size > 1) plates = [{ ...symPlate('lanes', laneValue(lanes)), w: 0.6 * lanes.length + 0.2, h: 1.4 }];
      else if (kind === 4) plates = [heroPlate('blueText', 1.1, 0.8, 'TOW AWAY|ZONE')];
      else if (kind === 5) plates = [heroPlate('enforce', 1.0, 1.3)];
      else plates = [symPlate('speed', speed, 1.3), symPlate('noCross', undefined, 1.2)];
      const w = Math.max(0.6, ...plates.map((p) => p.w)), twin = w > 1.5;
      for (const side of (k % 2 ? [1, -1] : [-1, 1]) as (1 | -1)[]) {
        const gap = free(twin ? 3 : 5), foot = beside(city, route, q, side, 4.5, twin ? w / 2 : 0.5, 4, (p) => gap(p) && clearOf(p));
        if (!foot || (twin && ![-1, 1].every((m) => groundAt(city, clear, foot.x + q.dz * m * w * 0.3, foot.z - q.dx * m * w * 0.3, q.y, 4, 0.3)))) continue;
        addSign(raceSign({ ...foot, edge: e.id, face: toward(q), kind: twin ? 'twin' : 'post', plates, base }, blade && { plate: blade, face: toward(q), dir: side }));
        break;
      }
    }
  }
  return P;
}

const NONE: Tile = { poles: [], signs: [], gantries: [] };

/** Poles, signs and gantries to draw in one tile, adapted to the race when one is running. */
export function contentIn(ctx: TileCtx): Tile {
  const { city, clear, tx, tz } = ctx, route = routeOf(city, clear);
  const own = gantries(city).filter((g) => ctx.owns(g.f.x, g.f.z));
  if (!route) return { poles: ctx.lod < 2 ? polesIn(city, tx, tz) : [], signs: ctx.lod < 2 ? signsIn(city, tx, tz) : [], gantries: own };
  let by = plans.get(clear);
  if (!by) plans.set(clear, (by = new Map()));
  const dense = rich(ctx.quality);
  let P = by.get(dense);
  if (!P) by.set(dense, (P = plan(city, route, dense)));
  const t = P.tiles.get(tileId(tx, tz)) ?? NONE, { taken, dropped } = P;
  return {
    poles: ctx.lod < 2 ? polesIn(city, tx, tz).filter((p) => !taken.has(p)).concat(t.poles) : [],
    signs: ctx.lod < 2 ? signsIn(city, tx, tz).filter((s) => !taken.has(s)).concat(t.signs) : [],
    gantries: own.filter((g) => !dropped.has(g)).concat(t.gantries),
  };
}
