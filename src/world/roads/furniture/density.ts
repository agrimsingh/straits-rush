import { drivableAt } from '../kit/drivable';
import { asphaltAt, footwayAt, surfaceY } from '../kit/footway';
import { headingOf, inRing, type Frame } from '../kit/geom';
import type { Feature, RoadEdge } from '../kit/types';
import { HERO_FOOTPRINTS } from './hero-footprints';
import { lineLength, reversed, simplify } from './lines';
import { lampsElsewhere, overhead, type Item, type Placer } from './plan';
import { atGrade, frame, proj, towardRoad, Zones } from './space';
import { isKitLamp, isLamp, LAMPS, LINE_SIZE, sizeOf, type ItemKind, type KitKind, type LineKind } from './specs';

// Hand-fitted street furniture of the Fullerton Road stretch. Pure placement.
// Every entry is anchored to a surveyed or photographed spot and then snapped to the generated kerb,
// so the dressing follows changes to the road layout.

/** The stretch that receives the kit. */
export const DENSITY_REGION = { minX: -130, maxX: 180, minZ: -480, maxZ: -160 };
export const inDensity = (x: number, z: number) => x > DENSITY_REGION.minX && x < DENSITY_REGION.maxX && z > DENSITY_REGION.minZ && z < DENSITY_REGION.maxZ;

/** Object types the hero layer models inside the stretch. */
export const HERO_OWNED = new Set<ItemKind>(['shelter', 'totem', 'chevron', 'lantern', 'heritage', 'planter', 'planterRound', 'pots', 'bench', 'benchBay', 'roadwork']);
/** Fullerton Square forecourt, where the hero globe posts stand. */
const FORECOURT = [-8, -272, 34, -272, 22, -240, 2, -250, -8, -258];
/** Shared review cameras at street level. */
const CAMERAS = [[72, -388], [52, -305], [16, -252], [110, -388], [74.7, -254.4]];

/** Generic kinds upgraded in place away from the main carriageways. */
const UPGRADE: Partial<Record<ItemKind, KitKind>> = {
  bollard: 'kBollard', bollardSteel: 'kBollard', bollardStone: 'kStone', bin: 'kBin', recycle: 'kRecycle', glowPost: 'kGlow',
  hydrant: 'kHydrant', cabinet: 'kCabinet', cabinetSmall: 'kPillar', bikeRack: 'kBikes', bikeBox: 'kBikes', foot: 'kFoot', promenade: 'kFoot',
};

const isMain = (e: RoadEdge) => atGrade(e) && e.kind !== 'service' && !e.link && e.width > 9 && /^(Fullerton Road|Esplanade Drive|Collyer Quay)$/.test(e.name ?? '');

/**
 * Hand-fitted objects: carriageway (1 southbound on the east kerb, -1 northbound on the west), kind and
 * approximate position. Cabinets and bins stand on the paving behind the planted bed.
 */
const FITS = ([
  // cabinet row behind the hedge south of the gantry, west kerb
  [-1, 'kCabinet', 55, -326], [-1, 'kPillar', 56, -329.5], [-1, 'kController', 57, -332], [-1, 'kPillar', 59.5, -340], [-1, 'kPillar', 60, -342],
  [-1, 'kController', 53, -321],
  // cabinets by the crossing and at the foot of the bridge
  [-1, 'kPillar', 66, -370], [-1, 'kController', 65, -362],
  [1, 'kCabinet', 101, -331], [1, 'kPillar', 98, -321], [1, 'kController', 103.5, -338], [1, 'kPillar', 108, -362],
  // further south
  [1, 'kPillar', 70, -266], [1, 'kCabinet', 54, -230], [1, 'kController', 40, -200], [1, 'kBin', 70, -240],
  [-1, 'kPillar', 28, -262], [-1, 'kHydrant', 12, -222], [1, 'kHydrant', 64, -252], [-1, 'kHydrant', 62, -350],
  // bins at the crossing, the stop and the drop-off
  [1, 'kBin', 104, -360], [-1, 'kBin', 64, -358], [1, 'kRecycle', 103, -346], [-1, 'kBin', 47, -301], [-1, 'kBin', 34, -276],
  [1, 'kBin', 84, -296], [1, 'kRecycle', 80, -287], [-1, 'kBin', 24, -252], [1, 'kBin', 48, -216], [-1, 'kBin', 6, -205], [1, 'kBin', 32, -182],
] as [number, KitKind, number, number][]).map(([dir, k, x, z]) => ({ dir, k, x, z, out: k === 'kBin' || k === 'kRecycle' ? 3.4 : k === 'kHydrant' ? 3.1 : 3.2 }));

/** Guard rails on the east kerb, after the survey: [from x, z, to x, z] in the direction of travel. South of z -215 the verge is planted to the kerb. */
const GUARDS: [number, number, number, number][] = [[116, -402, 102, -356], [103, -349, 91, -306], [74, -281, 51, -227]];
/** North of this the One Fullerton kerb is paved, so the guard rail carries its own planted bed. */
export const BED_FROM = -339;
/** Extent of the median palisade along z. */
const MEDIAN = { from: -350, to: -162 };

const off = (f: Frame, l: number): [number, number] => [f.x + f.dz * l, f.z - f.dx * l];

export function placeDense(P: Placer) {
  const c = P.c, sp = P.sp;
  const edges = c.data.edges.filter((e) => isMain(e) && !c.innerEdges.has(e.id) && (inDensity(e.pts[0], e.pts[2]) || inDensity(e.pts[e.pts.length - 3], e.pts[e.pts.length - 1])));
  if (!edges.length) return;
  const road = (x: number, z: number, y: number) => asphaltAt(c, x, z, y) !== null;
  const feats = (k: string) => P.feats(k).filter((f) => inDensity(f.x, f.z) && !Number(f.props?.level ?? 0));
  const surveyed = feats('lamp').filter((f) => f.props?.subtype !== 'footpath');
  const fitted = surveyed.length >= 6;

  const beside = (x: number, z: number) => c.nearEdges(x, z, 26, isMain).some((h) => h.dist - h.edge.width / 2 < 14);
  const hero = new Zones();
  const F = HERO_FOOTPRINTS;
  if (fitted) for (let i = 0; i < F.length; i += 5) hero.add(F[i], F[i + 1], F[i + 4], NaN, F[i + 2], F[i + 3]);
  // a lamp beside a gantry burns a spot into its truss
  const gantries = new Zones();
  for (const f of feats('erp')) if (f.pts && f.pts.length >= 4) gantries.add(f.pts[0], f.pts[1], 12, NaN, f.pts[f.pts.length - 2], f.pts[f.pts.length - 1]);
  const cams = new Zones();
  for (const [x, z] of CAMERAS) cams.add(x, z, 2.5);
  const reserved = (x: number, z: number, r: number) => hero.hits(x, z, r) || inRing(FORECOURT, x, z);

  // ---- clear generic dressing
  const old: Item[] = [];
  const kept: Item[] = [];
  for (const i of P.items) {
    if (!inDensity(i.x, i.z) || i.fixed) { kept.push(i); continue; }
    if (HERO_OWNED.has(i.k)) continue;
    if (i.k === 'busPole' || i.k === 'taxi') { kept.push(i); continue; }
    if (reserved(i.x, i.z, 0.5)) continue;
    if (beside(i.x, i.z) && !i.shore) { old.push(i); continue; }
    // road lamps only where the street cameras see them; the light footway and waterfront pieces everywhere
    const seen = c.nearEdges(i.x, i.z, 50, isMain).some((h) => h.dist - h.edge.width / 2 < 35);
    // hero globe posts light the hotel frontage, and generic posts there ended up in its hedges
    if (fitted && (i.k === 'foot' || i.k === 'promenade') && !i.shore && seen && !footwayAt(c, i.x, i.z)) continue;
    const up = isLamp(i.k) && LAMPS[i.k].h > 7 ? (!seen ? undefined : LAMPS[i.k].arms === 2 ? 'kLampTwin' : 'kLamp') : UPGRADE[i.k];
    kept.push(up ? { ...i, k: up } : i);
  }
  P.items.splice(0, P.items.length, ...kept);
  P.lines.splice(0, P.lines.length, ...P.lines.filter((l) => l.k.startsWith('hoard') || !(inDensity(l.pts[0], l.pts[2]) && beside(l.pts[0], l.pts[2]))));

  const used = new Zones(), lamps = new Zones(), R = DENSITY_REGION;
  for (const i of P.items) {
    if (i.x < R.minX - 30 || i.x > R.maxX + 30 || i.z < R.minZ - 30 || i.z > R.maxZ + 30) continue;
    const [r, half] = sizeOf(i.k), [ax, az, bx, bz] = P.axis(i.x, i.z, i.h, half);
    used.add(ax, az, r + 0.2, NaN, bx, bz);
    if (isKitLamp(i.k) || (isLamp(i.k) && LAMPS[i.k].h > 7)) lamps.add(i.x, i.z, 0.1);
  }

  /** Distance from the centreline to the generated kerb, or -1. */
  const kerb = (e: RoadEdge, f: Frame, sd: number) => {
    let [x, z] = off(f, 0);
    if (!road(x, z, f.y)) return -1;
    for (let l = Math.max(0, e.width / 2 - 4); l < e.width / 2 + 6; l += 0.25) {
      [x, z] = off(f, sd * l);
      if (road(x, z, f.y)) continue;
      let a = Math.max(0, l - 0.25), b = l;
      for (let i = 0; i < 3; i++) { const m = (a + b) / 2; [x, z] = off(f, sd * m); if (road(x, z, f.y)) a = m; else b = m; }
      return b;
    }
    return -1;
  };
  /** Width of the median at f, or -1. */
  const median = (e: RoadEdge, f: Frame) => {
    const kb = kerb(e, f, -1);
    if (kb < 0) return null;
    for (let w = 0.4; w < 14; w += 0.2) { const [x, z] = off(f, -(kb + w)); if (road(x, z, f.y)) return { kb, w }; }
    return null;
  };
  const clearOf = (x: number, z: number, y: number, r: number) => !road(x, z, y) && !road(x + r, z, y) && !road(x - r, z, y) && !road(x, z + r, y) && !road(x, z - r, y);
  const put = (k: KitKind, x: number, z: number, h: number, y: number, o: { pad?: number; soft?: boolean; geo?: string } = {}) => {
    const pad = o.pad ?? 0.25, soft = o.soft ?? true, [r, half] = sizeOf(k), [ax, az, bx, bz] = P.axis(x, z, h, half), q = Math.min(r, 0.5);
    if (!inDensity(x, z) || used.hits(ax, az, r + pad, NaN, bx, bz) || cams.hits(x, z, r)) return null;
    if (hero.hits(ax, az, r, NaN, bx, bz) || (!isKitLamp(k) && (reserved(x, z, r) || reserved(ax, az, r) || reserved(bx, bz, r)))) return null;
    if (!clearOf(x, z, y, q) || (half && (!clearOf(ax, az, y, q) || !clearOf(bx, bz, y, q)))) return null;
    if (sp.inBuilding(x, z, r + 0.3) || sp.inBuilding(ax, az, 0.3) || sp.inBuilding(bx, bz, 0.3) || !sp.dry(x, z)) return null;
    // off the generated paving the terrain can fall well below the kerb
    if (Math.abs(surfaceY(c, x, z) - y) > 0.5 || (half && (Math.abs(surfaceY(c, ax, az) - y) > 0.5 || Math.abs(surfaceY(c, bx, bz) - y) > 0.5))) return null;
    if (soft && sp.keepOut.hits(ax, az, r, y, bx, bz)) return null;
    if (k !== 'kBollard' && sp.trees.hits(ax, az, r + 0.2, NaN, bx, bz)) return null;
    if (isKitLamp(k) && (overhead(sp, x, z, y, 11) || gantries.hits(x, z, 0))) return null;
    used.add(ax, az, r + pad * 0.5, NaN, bx, bz);
    return P.add(k, x, z, h, o.geo ? { geo: o.geo } : {});
  };
  /** Nearest main carriageway running in `dir`. */
  const edgeAt = (x: number, z: number, dir: number) => {
    let best: { e: RoadEdge; s: number; d: number } | null = null;
    for (const e of edges) {
      const q = proj(e, x, z), f = frame(e, q.s);
      if (f.dz * dir <= 0 || (best && q.dist >= best.d)) continue;
      best = { e, s: q.s, d: q.dist };
    }
    return best;
  };
  /** The carriageway continuing in the same direction, also across junctions. */
  const next = (e: RoadEdge, atB: boolean) => {
    const f = frame(e, atB ? e.length : 0);
    let best: RoadEdge | null = null, bd = 0.7;
    for (const id of c.data.nodes[atB ? e.b : e.a].edges) {
      const n = c.edge(id);
      if (n === e || !isMain(n) || (atB ? n.a !== e.b : n.b !== e.a)) continue;
      const g = frame(n, atB ? 0 : n.length), d = f.dx * g.dx + f.dz * g.dz;
      if (d > bd) { bd = d; best = n; }
    }
    return best;
  };
  /** Walk `d` metres along the chain of carriageways. */
  const walk = (e: RoadEdge, s: number, d: number) => {
    s += d;
    for (let i = 0; i < 6 && (s < 0 || s > e.length); i++) {
      const n = next(e, s > 0);
      if (!n || !isMain(n)) return null;
      s = s < 0 ? n.length + s : s - e.length; e = n;
    }
    return s >= 0 && s <= e.length ? { e, s } : null;
  };
  const along = (k: KitKind, e: RoadEdge, s: number, out: number, turn = 0, o: { pad?: number; soft?: boolean; geo?: string; tries?: number } = {}) => {
    for (let i = 0; i < (o.tries ?? 9); i++) {
      const w = walk(e, s, (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.5);
      if (!w) continue;
      const f = frame(w.e, w.s), kb = kerb(w.e, f, 1);
      if (kb < 0) continue;
      for (const d of [0, 0.8, -0.6, -1.2]) {
        if (out + d < 0.5) continue;
        const it = put(k, ...off(f, kb + out + d), towardRoad(f, 1) + turn, f.y, o);
        if (it) return it;
      }
    }
    return null;
  };

  // ---- road lamps at their surveyed columns
  const lampAt = (e: RoadEdge, s: number, med: boolean, geo?: string) => {
    const f = frame(e, s);
    if (lampsElsewhere(c, e) || Math.abs(f.y - c.ground(f.x, f.z)) > 1.5) return;
    let it: Item | null = null;
    if (med) for (const d of [0, 2, -2, 4, -4]) {
      const w = walk(e, s, d); if (!w) continue;
      const g = frame(w.e, w.s), m = median(w.e, g);
      if (m && m.w > 1.4 && (it = put('kLampTwin', ...off(g, -(m.kb + m.w / 2 - (m.w > 2.4 ? 0.3 : 0))), towardRoad(g, -1), g.y, { soft: false, geo, pad: 0.1 }))) break;
    }
    // columns stand at the kerb edge of the bed ahead of the planting, or behind the guard rails on the east kerb
    it ??= along('kLamp', e, s, f.dz > 0 && f.z < -225 ? 1.6 : 0.8, 0, { soft: false, geo });
    if (!it && gantries.hits(f.x, f.z, 10)) it = along('kLamp', e, s + 14, 0.8, 0, { soft: false, geo }) ?? along('kLamp', e, s - 14, 0.8, 0, { soft: false, geo });
    if (it) lamps.add(it.x, it.z, 0.1);
  };
  if (fitted) {
    for (const f of surveyed) {
      const e = f.at && c.edge(f.at.edge);
      if (!e || !f.at) continue;
      if (isMain(e)) { if (!lamps.hits(f.x, f.z, 12)) lampAt(e, f.at.s, f.at.lat < 0, f.geo); continue; }
      if (!beside(f.x, f.z) || lamps.hits(f.x, f.z, 12)) continue;
      // column on the island between Fullerton Road and Fullerton Square
      const g = frame(e, f.at.s), sd = f.at.lat >= 0 ? 1 : -1, kb = kerb(e, g, sd);
      if (kb < 0) continue;
      for (const o of [1.3, 1.8, 1]) { const it = put('kLampTwin', ...off(g, sd * (kb + o)), towardRoad(g, sd), g.y, { soft: false, geo: f.geo }); if (it) { lamps.add(it.x, it.z, 0.1); break; } }
    }
  } else for (const i of old) {
    if (!isLamp(i.k) || LAMPS[i.k].h <= 7) continue;
    const n = c.nearEdges(i.x, i.z, 26, isMain)[0];
    if (n) lampAt(n.edge, n.s, n.lat < 0);
  }
  // fill gaps the survey leaves
  for (const e of edges) for (let s = 4; s < e.length; s += 6) {
    const f = frame(e, s), [x, z] = off(f, e.width / 2 + 1.5);
    if (inDensity(x, z) && !lamps.hits(x, z, fitted ? 48 : 30)) lampAt(e, s, false);
  }

  // ---- railings
  const runner = (k: LineKind, flip: boolean) => {
    let run: number[] = [];
    const r = LINE_SIZE[k].r;
    const flush = () => {
      if (run.length >= 6 && lineLength(run) >= 6) {
        let pts = simplify(run, 0.05);
        if (flip) pts = reversed(pts);
        // short spans so one blocked piece never drops a long run
        const o = pts.slice(0, 3);
        for (let i = 3; i < pts.length; i += 3) {
          const n = Math.ceil(Math.hypot(pts[i] - pts[i - 3], pts[i + 2] - pts[i - 1]) / 9.6);
          for (let j = 1; j <= n; j++) for (let a = 0; a < 3; a++) o.push(pts[i - 3 + a] + ((pts[i + a] - pts[i - 3 + a]) * j) / n);
        }
        P.lines.push({ k, pts: o, seed: Math.round(o[0] * 3 + o[2] * 7), ...(k === 'kGuard' && o[o.length - 1] < BED_FROM ? { bed: true } : {}) });
        for (let i = 3; i < o.length; i += 3) {
          used.add(o[i - 3], o[i - 1], r + 0.1, NaN, o[i], o[i + 2]);
          // keep objects out of the bed, which lies on the left of travel
          if (k === 'kGuard' && o[i + 2] < BED_FROM) {
            const L = Math.hypot(o[i] - o[i - 3], o[i + 2] - o[i - 1]) || 1, bx = ((o[i + 2] - o[i - 1]) / L) * 0.9, bz = (-(o[i] - o[i - 3]) / L) * 0.9;
            used.add(o[i - 3] + bx, o[i - 1] + bz, 0.6, NaN, o[i] + bx, o[i + 2] + bz);
          }
        }
      }
      run = [];
    };
    const ok = (x: number, z: number, y: number) => inDensity(x, z) && clearOf(x, z, y, r + 0.2) && !drivableAt(c, x, z, y) && !sp.nearLane(x, z, y, 1.1 + r) && !reserved(x, z, 0.1) && !cams.hits(x, z, 0)
      && !used.hits(x, z, r + 0.05) && !sp.keepOut.hits(x, z, 0.2, y) && !sp.walled(x, z) && (k === 'kRail' || !sp.trees.hits(x, z, 0.1));
    const add = (x: number, z: number, y: number) => {
      if (!ok(x, z, y)) { flush(); return; }
      const n = run.length;
      if (n && Math.hypot(x - run[n - 3], z - run[n - 1]) > 4) flush();
      run.push(x, y, z);
    };
    return { add, flush, ok };
  };
  /** Sample a chain of carriageways from one point to another. */
  const chain = (a: { e: RoadEdge; s: number }, b: { e: RoadEdge; s: number }, step: number, fn: (e: RoadEdge, f: Frame) => void) => {
    let e: RoadEdge | null = a.e, s = a.s;
    for (let i = 0; e && i < 12; i++) {
      const end = e === b.e ? b.s : e.length;
      for (; s <= end; s += step) fn(e, frame(e, s));
      if (e === b.e) return;
      s -= e.length; e = next(e, true);
    }
  };
  const south = edges.filter((e) => frame(e, e.length / 2).dz > 0);
  if (south.length) {
    const a = edgeAt(86, MEDIAN.from, 1), b = edgeAt(8, MEDIAN.to, 1);
    if (a && b) {
      const run = runner('kRail', false);
      chain(a, b, 2, (e, f) => {
        const m = median(e, f);
        if (!m || m.w < 1.2) { run.flush(); return; }
        // the palisade runs behind the trees, close to the northbound kerb
        const back = Math.min(m.w / 2, 1.1);
        let at = off(f, -(m.kb + m.w - back));
        for (let d = back; d <= m.w / 2 + 0.01 && !run.ok(...at, f.y); d += 0.2) at = off(f, -(m.kb + m.w - d));
        run.add(...at, f.y);
      });
      run.flush();
    }
  }
  if (fitted) for (const [ax, az, bx, bz] of GUARDS) {
    const a = edgeAt(ax, az, 1), b = edgeAt(bx, bz, 1);
    if (!a || !b) continue;
    // carriageway on the right of travel, which is the model's -Z
    const run = runner('kGuard', true);
    chain(a, b, 2, (e, f) => { const kb = kerb(e, f, 1); if (kb < 0) run.flush(); else run.add(...off(f, kb + 0.8), f.y); });
    run.flush();
  }

  // ---- the stop pole stands just downstream of the hero shelter
  if (fitted) {
    const stop = feats('busStop')[0], pole = stop && P.items.find((i) => i.k === 'busPole' && i.geo === stop.geo);
    const w = stop && edgeAt(41.5, -297.5, -1);
    if (pole && w) {
      const f = frame(w.e, w.s), kb = kerb(w.e, f, 1);
      if (kb > 0) {
        [pole.x, pole.z] = off(f, kb + 1.3); pole.y = sp.y(pole.x, pole.z); pole.h = towardRoad(f, 1) + Math.PI / 2;
        used.add(pole.x, pole.z, 0.6);
      }
    }
  }

  // ---- surveyed bollards and bike parking
  const near = (f: Feature) => c.nearEdges(f.x, f.z, 30, (e) => atGrade(e) && e.kind !== 'service')[0];
  for (const f of feats('bikeParking')) {
    const n = near(f); if (!n) continue;
    const g = frame(n.edge, n.s), sd = n.lat >= 0 ? 1 : -1, kb = kerb(n.edge, g, sd);
    if (kb > 0) along('kBikes', n.edge, n.s, 3.2, 0, { geo: f.geo, soft: false });
  }
  for (const f of feats('bollard')) {
    const n = near(f); if (!n || !beside(f.x, f.z)) continue;
    const g = frame(n.edge, n.s), sd = n.lat >= 0 ? 1 : -1, kb = kerb(n.edge, g, sd);
    if (kb < 0) continue;
    // rows set well back keep their surveyed line
    if (n.dist - kb > 6 && put('kBollard', f.x, f.z, towardRoad(g, sd), g.y, { pad: 0.05, soft: false, geo: f.geo })) continue;
    const o = Math.min(Math.max(n.dist - kb, 1.0), 6);
    for (let d = o; d >= 0.7; d -= 0.5) if (put('kBollard', ...off(g, sd * (kb + d)), towardRoad(g, sd), g.y, { pad: 0.05, soft: false, geo: f.geo })) break;
  }

  // ---- cabinets, bins and hydrants
  if (fitted) for (const { k, x, z, out, dir } of FITS) {
    const a = edgeAt(x, z, dir);
    if (a) along(k, a.e, a.s, out, 0, { soft: k !== 'kBin' && k !== 'kRecycle' });
  }
  else for (const i of old) { const up = UPGRADE[i.k]; if (up && up !== 'kGlow') put(up, i.x, i.z, i.h, i.y); }

  // ---- stone bollards across the drop-off mouth and low lights in the planted verges
  if (fitted) {
    const a = edgeAt(88, -304, 1);
    if (a) for (let i = 0; i < 5; i++) along('kStone', a.e, a.s + 3 + i * 1.8, 1.4, 0, { tries: 1, pad: 0.1 });
    for (const e of edges) for (let s = 3; s < e.length; s += 14) {
      const f = frame(e, s), kb = kerb(e, f, 1);
      if (kb < 0) continue;
      const [x, z] = off(f, kb + 1.7), kind: string | undefined = footwayAt(c, x, z)?.kind;
      if (kind === 'verge' && z < -215) put('kGlow', x, z, headingOf(-f.dz, f.dx), f.y, { pad: 0.3 });
    }
  }

  // other layers ask what stands here, so drop the footprints of everything removed above
  sp.used.release(R);
  for (const i of P.items) if (inDensity(i.x, i.z)) { const [r, half] = sizeOf(i.k), [ax, az, bx, bz] = P.axis(i.x, i.z, i.h, half); sp.used.add(ax, az, r, i.y, bx, bz); }
  for (const l of P.lines) for (let i = 3; i < l.pts.length; i += 3) if (inDensity(l.pts[i - 3], l.pts[i - 1])) sp.used.add(l.pts[i - 3], l.pts[i - 1], LINE_SIZE[l.k].r, l.pts[i - 2], l.pts[i], l.pts[i + 2]);
}
