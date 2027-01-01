// Roadside sign and camera placement.
import type { City } from '../kit/city';
import { surfaceY } from '../kit/footway';
import { clamp, frameAt, Grid, hash, headingOf, tileId, wrapAngle } from '../kit/geom';
import type { Feature, Junction, LaneSpec, RoadEdge } from '../kit/types';
import { codePlate, symPlate } from './catalogue';
import { CURATED, type Curated } from './curated';
import { fitSigns, type Fitted } from './hero/fit';
import { gantries, inPriority, isRoadsideBoard, locateCurated, messageLegs, messageRows, travelFrame } from './gantries';
import { polesIn } from './layout';
import { nearFurniture, nearShelter } from './obstacles';
import { abbreviate, confirmPlate, dirPlate, headedPlate, legRows, namePlate, signable, type Arrow, type Leg, type Plate } from './legend';
import { branchesAhead, minorRoad, toLeg, type Branch, type Step } from './route';
import { crowded, findSite, isCovered, lanesOf, onRoad, RANK, type Site } from './site';

export interface Sign {
  x: number; y: number; z: number;
  edge: number; geo?: string;
  /** heading the faces look toward */
  face: number;
  kind: 'post' | 'twin' | 'blade' | 'camera';
  /** top plate first */
  plates: Plate[];
  /** underside of the lowest plate */
  base: number;
  /** blades extend to one side of the post */
  flip?: boolean;
  /** reference photo the legend was read from */
  src?: string;
  /** set when the sign is built from the detailed kit */
  fit?: Fitted;
}

/** Well-known public destinations used on "place" signs. */
const PLACES: [string, number, number, boolean][] = [
  ['Esplanade', 250, -730, true], ['Gardens by the Bay', 1150, 150, true], ['Singapore Flyer', 1120, -700, true], ['Marina Bay Sands', 800, -30, false],
  ['National Gallery', -180, -820, true], ['Suntec City', 330, -1180, false], ['Merlion Park', 170, -420, true], ['Marina South Pier', 1100, 1330, false],
  ['Asian Civilisations Museum', -170, -500, true], ['Singapore River', -350, -420, true], ['Raffles Place', -170, -100, false], ['Clarke Quay', -780, -850, true],
  ['Changi Airport', 9000, -4000, false], ['Chinatown', -1000, 0, true],
];

export function placeAlong(city: City, b: Branch): { name: string; brown: boolean } | null {
  const f = city.at(b.to.e.id, b.to.dir === 1 ? 0 : b.to.e.length);
  const g = city.at(b.to.e.id, b.to.dir === 1 ? Math.min(b.to.e.length, 40) : Math.max(0, b.to.e.length - 40));
  const dx = g.x - f.x, dz = g.z - f.z, l = Math.hypot(dx, dz) || 1;
  let best: { name: string; brown: boolean } | null = null, bs = Infinity;
  for (const [name, x, z, brown] of PLACES) {
    if (name === 'Changi Airport' && !((b.ref === 'ECP' || b.ref === 'MCE') && dx > 0)) continue;
    const d = Math.hypot(x - f.x, z - f.z), c = ((x - f.x) * dx + (z - f.z) * dz) / (d * l || 1);
    if (d < 80 || c < 0.75) continue;
    if (d / c < bs) { bs = d / c; best = { name, brown }; }
  }
  return best;
}

export const eth = (e: RoadEdge) => /chinatown/.test(e.district) && e.names?.zh ? e.names.zh : undefined;

/** Index of city-wide roadside candidates by tile. */
type Gen = () => Sign | null;

const SITE_SHIFTS = [0, 1.5, -1.5, 3, -3, 5, -5];
const BOARD_SHIFTS = [...SITE_SHIFTS, 8, -8, 12, -12, 16, -16, 22, -22];
const curatedPlate = (c: Curated) => (c.head ? headedPlate(c.legs, 0.3, c.head) : dirPlate(c.legs, 0.28));

export function laneValue(ls: LaneSpec[]): string {
  return ls.map((l) => (l.turns.some((t) => /left/i.test(t)) ? 'L' : '') + (l.turns.some((t) => t === 'through' || /merge/.test(t)) || !l.turns.length ? 'U' : '') + (l.turns.some((t) => /right|uturn/i.test(t)) ? 'R' : '')).join(',');
}

function stackOrder(b: Branch[]): Leg[] {
  const rank = (a: Arrow) => (a === 'L' || a === 'UL' ? 0 : a === 'R' || a === 'UR' ? 1 : 2);
  const sorted = [...b].sort((p, q) => rank(p.arrow) - rank(q.arrow));
  const legs = sorted.map((l) => toLeg(l, 2));
  while (legs.reduce((n, l) => n + legRows(l), 0) > 5) { const l = legs.find((q) => q.names.length > 1); if (!l) break; l.names = [l.names[0], ...l.names.slice(2)]; }
  return legs;
}

function roadside(city: City, st: Step, s: number, side: 1 | -1, plates: Plate[], base?: number, out = 0.8): Sign | null {
  const w = Math.max(...plates.map((p) => p.w)), twin = isBoard(plates[0], w);
  const [a, b] = city.strip(st.e);
  if (b <= a || isCovered(st.e)) return null;
  const p = findSite(city, st.e, clamp(s, a, b), side, twin ? BOARD_SHIFTS : SITE_SHIFTS, Math.max(out, w / 2 + 0.45), twin ? 0.5 : 0.2,
    (q) => (twin ? fits(city, q, st.e, w) : !nearShelter(city, q.x, q.z, q.y, 0.5, 0.8)));
  if (!p) return null;
  const f = travelFrame(st.e, p.s, st.dir);
  return { x: p.x, y: p.y, z: p.z, edge: st.e.id, face: headingOf(-f.dx, -f.dz), kind: twin ? 'twin' : 'post', plates, base: base ?? (twin ? 2.3 : 2.2) };
}

/** Direction boards stand on two posts. */
const isBoard = (p: Plate, w: number) => w > 1.5 || (p.face.k === 'dir' && w > 1.1);

function fits(city: City, q: Site, e: RoadEdge, w: number) {
  const f = frameAt(e.pts, e.cum, q.s);
  if (nearShelter(city, q.x, q.z, q.y, 6, w / 2 + 2.5) || nearFurniture(city, q.x, q.z, q.y, w / 2 + 0.6, true)) return false;
  return [-0.35, 0.35].every((k) => { const x = q.x + f.dz * w * k, z = q.z - f.dx * w * k; return !onRoad(city, x, z, f.y, 0.3) && !city.buildingAt(x, z); });
}

function blade(city: City, e: RoadEdge, s: number, side: 1 | -1, toward: 1 | -1, name: string, alt?: string): Sign | null {
  if (isCovered(e) || e.grade !== 'ground') return null;
  const [a, b] = city.strip(e);
  if (b <= a) return null;
  const p = findSite(city, e, clamp(s, a, b), side, SITE_SHIFTS, 0.9, 0.2, (q) => !nearFurniture(city, q.x, q.z, q.y, 0.6) && !nearShelter(city, q.x, q.z, q.y, 1, 1.5));
  if (!p) return null;
  return bladeAt(e, p, toward, name, alt);
}
function bladeAt(e: RoadEdge, p: Site, toward: 1 | -1, name: string, alt?: string): Sign {
  const f = frameAt(e.pts, e.cum, p.s);
  // blade runs parallel to the street, so its face looks across it
  const face = headingOf(f.dz, -f.dx);
  const rx = -Math.cos(face), rz = Math.sin(face);
  return { x: p.x, y: p.y, z: p.z, edge: e.id, face, kind: 'blade', plates: [namePlate(abbreviate(name), alt)], base: 2.5, flip: rx * f.dx * toward + rz * f.dz * toward < 0 };
}

function camera(city: City, st: Step, s: number, geo?: string): Sign | null {
  const q = roadside(city, st, s, st.dir, [symPlate('camera')], 0, 1.0);
  return q && { ...q, kind: 'camera', plates: [], geo, face: q.face + Math.PI - 0.35 };
}

function dirFor(m: string): Arrow {
  if (/45 deg left/i.test(m)) return 'UL';
  if (/45 deg right/i.test(m)) return 'UR';
  return /left/i.test(m) ? 'L' : /right/i.test(m) ? 'R' : '';
}

function realDir(city: City, st: Step, s: number, m: string): Plate | null {
  const want = /mutiple|multiple/i.test(m) ? '' : dirFor(m);
  // confirmation signs stand at the turn itself, so look a little upstream too
  const back = clamp(s - st.dir * 25, 0, st.e.length);
  if (want) {
    const b = branchesAhead(city, st, s, 300, 4) ?? branchesAhead(city, st, back, 300, 4);
    const left = want.includes('L');
    const pick = (bs?: Branch[]) => bs?.find((l) => l.arrow === want) ?? bs?.find((l) => l.arrow.includes(left ? 'L' : 'R'));
    const hit = pick(b?.legs) ?? pick(branchesAhead(city, st, back, 120, 4)?.legs);
    if (!hit) return null;
    const leg = toLeg(hit, 2); leg.arrow = want; delete leg.exit;
    const make = (l: Leg) => (/confirmation/i.test(m) && want.length === 1 ? confirmPlate(l, 0.28) : dirPlate([l], 0.28));
    if (/place/i.test(m) && !/road/i.test(m)) {
      const p = placeAlong(city, hit);
      if (!p) return null;
      return make({ arrow: want, names: [p.name], ...(p.brown || /interest/i.test(m) ? { tone: 'brown' as const } : {}) });
    }
    return make(leg);
  }
  const b = branchesAhead(city, st, s, 400, 3);
  if (!b) return null;
  return dirPlate(stackOrder(b.legs).map(({ arrow, names }) => ({ arrow, names })), 0.24);
}

const isName = (f: Feature) => f.props?.subtype === 'street_name' || /street name/i.test(String(f.props?.meaning ?? ''));
/** Side streets the graph classes as service roads still carry a name blade. */
const namedLane = (e: RoadEdge) => e.kind === 'service' && !e.restricted && !e.inBuilding && signable(e.name) && /\b(Street|Road|Lane|Avenue|Drive|Close|Link|Crescent|Place|Terrace|Rise|Hill|Way|Lorong|Jalan|Walk)\b/.test(e.name) && !/driveway|terminal/i.test(e.name);

const isDir = (f: Feature) => /directional sign|confirmation sign/i.test(String(f.props?.meaning)) && !/carpark/i.test(String(f.props?.meaning));

function realSign(city: City, group: Feature[], cur?: Curated): Sign | null {
  const ft = group[0];
  if (group.some((g) => /^(gantry|bridge|wall)$/.test(String(g.props?.mount)))) return null;
  const hit = ft.at ? { e: city.edge(ft.at.edge), s: ft.at.s, lat: ft.at.lat } : (() => { const h = city.nearEdges(ft.x, ft.z, 20)[0]; return h && { e: h.edge, s: h.s, lat: h.lat }; })();
  if (!hit || isCovered(hit.e)) return null;
  const { e } = hit, side: 1 | -1 = hit.lat >= 0 ? 1 : -1;
  const f0 = frameAt(e.pts, e.cum, hit.s), along = headingOf(f0.dx, f0.dz);
  let face = ft.heading ?? (side > 0 || e.oneway ? along + Math.PI : along);
  const c = Math.cos(face - along);
  const travel: 1 | -1 = Math.abs(c) < 0.4 ? (e.oneway ? 1 : side) : c < 0 ? 1 : -1;
  const st: Step = lanesOf(e, travel).length ? { e, dir: travel } : { e, dir: 1 };

  const plates: Plate[] = [], extra: Plate[] = [], src = cur?.src;
  for (const g of group) {
    const m = String(g.props?.meaning ?? ''), sub = g.props?.subtype;
    if (isName(g)) {
      const named = namedNear(city, g.x, g.z, g.heading);
      if (!named) continue;
      const nm = named;
      const site = spot(city, g, nm.e, nm.s, nm.side, 0.7);
      return site && { ...bladeAt(nm.e, site, 1, nm.e.name!, /, ethnic/i.test(m) ? nm.e.names?.zh : undefined), geo: g.geo };
    }
    if (/name$/.test(String(sub)) && sub !== 'street_name' && m) { plates.push(namePlate(m)); continue; }
    if (isDir(g)) { const p = cur ? curatedPlate(cur) : realDir(city, st, hit.s, m); cur = undefined; if (p) plates.push(p); continue; }
    let p = codePlate(g.props);
    if (!p) continue;
    if (p.face.k === 'sym' && p.face.sym === 'lanes') {
      const ls = lanesOf(e, st.dir);
      if (ls.length < 2 || ls.length > 5) continue;
      p = { ...symPlate('lanes', laneValue(ls)), w: 0.5 * ls.length + 0.2 };
    }
    if (p.face.k === 'sym' && p.face.sym === 'mrt' && p.face.v?.startsWith('|')) {
      const d = Math.min(...(city.featureKinds.get('mrtEntrance') ?? []).map((q) => Math.hypot(q.x - g.x, q.z - g.z)), 9999);
      if (d > 900) continue;
      p = symPlate('mrt', `${Math.max(50, Math.round((d * 1.2) / 50) * 50)}m${p.face.v}`);
    }
    if (Math.abs(c) > 0.8) face = travel === 1 ? along + Math.PI : along;
    (sub === 'supplementary' ? extra : plates).push(p);
  }
  const all = [...plates, ...extra].slice(0, 3);
  if (!all.length || !plates.length && all[0].face.k === 'sym' && (all[0].face.sym === 'plate' || all[0].face.sym === 'yellowPlate')) return null;
  const low = all[0].face.k === 'sym' && /^(keep|either|marker|chevron)/.test(all[0].face.sym);
  const w = Math.max(...all.map((p) => p.w)), twin = isBoard(all[0], w) || (group.some((g) => g.props?.mount === 'two_poles') && w > 1.1);
  if (twin && Math.abs(Math.cos(face - along)) > 0.5) return withGeo(roadside(city, st, hit.s, side, all, 2.2, clamp(Math.abs(hit.lat) - e.width / 2, 1, 2.5)), ft.geo, src);
  let site = group.some((g) => g.props?.mount === 'signal') ? null : spot(city, ft, e, hit.s, side, 0.7);
  site ??= findSite(city, e, hit.s, side, SITE_SHIFTS, low ? 0.6 : 1.4, 0.3);
  if (!site) return null;
  return { x: site.x, y: site.y, z: site.z, edge: e.id, geo: ft.geo, face, kind: 'post', plates: all, base: low ? 1.0 : 2.2, ...(src ? { src } : {}) };
}
const withGeo = (s: Sign | null, geo: string, src?: string) => s && { ...s, geo, ...(src ? { src } : {}) };

function namedNear(city: City, x: number, z: number, h?: number) {
  let best: { e: RoadEdge; s: number; side: 1 | -1 } | null = null, bd = Infinity;
  for (const q of city.nearEdges(x, z, 25, (e) => signable(e.name) && !e.link && e.kind !== 'service')) {
    const f = city.at(q.edge.id, q.s), off = h === undefined ? 0 : Math.abs(Math.cos(h - headingOf(f.dx, f.dz))) * 10;
    if (q.dist + off < bd) { bd = q.dist + off; best = { e: q.edge, s: q.s, side: q.lat >= 0 ? 1 : -1 }; }
  }
  return best;
}

/** Keep the surveyed position when it is free; otherwise step to the kerb. */
function spot(city: City, ft: Feature, e: RoadEdge, s: number, side: 1 | -1, out: number): Site | null {
  const f = city.at(e.id, s);
  if (e.grade === 'ground' && (city.data.land.length === 0 || city.isLand(ft.x, ft.z)) && !onRoad(city, ft.x, ft.z, f.y, 0.45) && !city.buildingAt(ft.x, ft.z) && !crowded(city, ft.x, ft.z, 0.2))
    return { x: ft.x, y: surfaceY(city, ft.x, ft.z), z: ft.z, s, side, out };
  return findSite(city, e, s, side, SITE_SHIFTS, out, 0.2);
}

function index(city: City): Map<string, Gen[]> {
  return city.memo('signals:signs', () => {
    const cells = new Map<string, Gen[]>(), seen = new Grid<number>(128), named = new Grid<Feature>(64);
    const put = (x: number, z: number, g: Gen) => {
      const k = tileId(Math.floor(x / 256), Math.floor(z / 256));
      let memo: Sign | null | undefined;
      const run = () => (memo === undefined ? (memo = g()) : memo);
      const l = cells.get(k); if (l) l.push(run); else cells.set(k, [run]);
    };
    const R = (x: number, z: number, r: number) => ({ minX: x - r, minZ: z - r, maxX: x + r, maxZ: z + r });

    // surveyed signs, grouped by pole
    const groups = new Map<number, Feature[]>();
    const real = city.featureKinds.get('sign') ?? [];
    for (const f of real) {
      const k = (Math.round(f.x) + 5000) * 10000 + Math.round(f.z) + 5000;
      const l = groups.get(k); if (l) l.push(f); else groups.set(k, [f]);
      if (f.props?.mount !== 'gantry') seen.insert(R(f.x, f.z, 0), 1);
      if (isName(f)) named.insert(R(f.x, f.z, 0), f);
    }
    const surveyed = (x: number, z: number) => seen.query(R(x, z, 150)).length > 3;

    const bound = new Map<Feature, Curated>();
    for (const c of CURATED) {
      if (c.overhead) continue;
      const face = (-c.bearing * Math.PI) / 180 + Math.PI;
      const hit = real.filter((f) => isDir(f) && f.at && !bound.has(f) && f.heading !== undefined && Math.cos(f.heading - face) > 0.6)
        .map((f) => ({ f, d: Math.hypot(f.x - c.x, f.z - c.z) })).filter((q) => q.d < (c.r ?? 45)).sort((p, q) => p.d - q.d)[0];
      if (hit) { bound.set(hit.f, c); continue; }
      put(c.x, c.z, () => { const q = locateCurated(city, c), s = q && roadside(city, q.st, q.s, q.st.dir, [curatedPlate(c)]); return s && { ...s, src: c.src }; });
    }
    for (const g of groups.values()) {
      // the same pole position may hold signs facing other ways
      const by: Feature[][] = [];
      for (const f of g) { const b = by.find((q) => Math.abs(wrapAngle((q[0].heading ?? 0) - (f.heading ?? 0))) < 0.6); if (b) b.push(f); else by.push([f]); }
      for (const b of by) put(b[0].x, b[0].z, () => { const c = b.map((f) => bound.get(f)).find(Boolean); return realSign(city, b, c); });
    }
    for (const f of city.featureKinds.get('camera') ?? []) put(f.x, f.z, () => {
      if (!f.at) return null;
      const e = city.edge(f.at.edge); return isCovered(e) ? null : camera(city, { e, dir: f.at.dir === -1 ? -1 : 1 }, f.at.s, f.geo);
    });
    for (const f of city.featureKinds.get('gantry') ?? []) if (isRoadsideBoard(f) && f.at) put(f.x, f.z, () => {
      const e = city.edge(f.at!.edge), fr = city.at(e.id, f.at!.s);
      const dir: 1 | -1 = f.heading !== undefined && Math.cos(f.heading - headingOf(fr.dx, fr.dz)) > 0 ? -1 : 1;
      if (!lanesOf(e, dir).length || minorRoad(e)) return null;
      const rows = messageRows(messageLegs(city, { e, dir }, f.at!.s));
      const side: 1 | -1 = f.at!.lat >= 0 ? 1 : -1;
      return rows.length ? withGeo(roadside(city, { e, dir }, f.at!.s, side, [{ face: { k: 'vms', rows }, w: 3.4, h: 0.45 * rows.length + 0.4, shape: 'rect' }], 3), f.geo) : null;
    });

    const claimed = new Grid<{ x: number; z: number; k: string }>(64);
    const claim = (x: number, z: number, k: string, r: number) => {
      if (claimed.query(R(x, z, r)).some((q) => q.k === k && Math.hypot(q.x - x, q.z - z) < r)) return false;
      claimed.insert(R(x, z, 0), { x, z, k }); return true;
    };
    const realCameras = (city.featureKinds.get('camera') ?? []).length;

    // red-light cameras behind the stop line of busy signalised approaches
    for (const j of city.data.junctions) {
      if (j.signal < 0) continue;
      j.arms.forEach((a) => {
        const e = city.edge(a.edge), dir: 1 | -1 = a.atA ? -1 : 1;
        if (a.group < 0 || RANK[e.kind] < 4 || lanesOf(e, dir).length < 3 || e.length < 60) return;
        if (hash(Math.round(a.x), Math.round(a.z)) > (realCameras > 60 ? 0.1 : 0.4) || !claim(a.x, a.z, 'cam', 120)) return;
        const s = a.s - dir * 22;
        put(a.x, a.z, () => camera(city, { e, dir }, s));
      });
    }

    for (const j of city.data.junctions) {
      if (j.kind === 'merge' || j.arms.length < 3) continue;
      const all = j.arms.map((a, i) => ({ a, i, e: city.edge(a.edge) })), arms = all.filter((q) => !minorRoad(q.e));
      if (arms.length >= 3) ruleJunction(city, j, arms, put, claim, surveyed(j.x, j.z));
      // The survey records few name blades, so junctions without one get them everywhere.
      if (arms.length >= 2 && !named.query(R(j.x, j.z, 45)).some((f) => Math.hypot(f.x - j.x, f.z - j.z) < 45)) nameBlades(city, j, all.filter((q) => !minorRoad(q.e) || namedLane(q.e)), put, claim);
    }

    for (const e of city.data.edges) {
      if (minorRoad(e) || e.link || isCovered(e) || city.innerEdges.has(e.id) || e.grade !== 'ground' || e.length - e.trimA - e.trimB < (inPriority(e) ? 70 : 120)) continue;
      for (const dir of [1, -1] as const) {
        if (!lanesOf(e, dir).length) continue;
        const s = dir === 1 ? e.trimA + 30 : e.length - e.trimB - 30, f = city.at(e.id, s), st = { e, dir };
        // surveyed coverage holds few speed plates, so these are placed everywhere
        if (e.zone) { if (claim(f.x, f.z, 'zone' + dir, 200)) put(f.x, f.z, () => roadside(city, st, s, dir, [symPlate('school', e.zone === 'silver' ? 'Silver Zone' : 'School Zone'), symPlate('speed', '40')])); continue; }
        if (e.speed >= 40 && e.speed % 10 === 0 && RANK[e.kind] >= 3 && claim(f.x, f.z, 'sp' + e.name + Math.round(headingOf(f.dx * dir, f.dz * dir) * 0.6), inPriority(e) ? 280 : 450))
          put(f.x, f.z, () => roadside(city, st, s, dir, [symPlate('speed', String(e.speed), e.speed >= 70 ? 1.3 : 1)]));
        const bus = lanesOf(e, dir)[0].bus;
        const s2 = s + dir * 30;
        if (bus !== 'none' && !surveyed(f.x, f.z) && claim(f.x, f.z, 'bus' + e.name, 400)) put(f.x, f.z, () => roadside(city, st, s2, dir, [symPlate(bus === 'full' ? 'busFull' : 'busPart')], 2.0));
      }
    }
    return cells;
  });
}

type ArmInfo = { a: Junction['arms'][number]; i: number; e: RoadEdge };
/** One blade for each of two streets meeting here, the smaller street first. */
function nameBlades(city: City, j: Junction, arms: ArmInfo[], put: (x: number, z: number, g: Gen) => void, claim: (x: number, z: number, k: string, r: number) => boolean) {
  const list = arms.filter((q) => signable(q.e.name) && !q.e.link && !q.e.slip && q.e.kind !== 'motorway').sort((p, q) => RANK[p.e.kind] - RANK[q.e.kind] || q.e.length - p.e.length);
  const names = [...new Set(list.map((q) => q.e.name!))];
  if (names.length < 2) return;
  for (const n of names.slice(0, 2)) {
    const q = list.find((o) => o.e.name === n)!;
    if (!claim(j.x, j.z, 'n' + n, 110)) continue;
    const out: 1 | -1 = q.a.atA ? 1 : -1;
    // Signal poles hold the corners of controlled junctions, so stand a little further along.
    const d = j.signal >= 0 ? 9 : 4;
    put(q.a.x, q.a.z, () => blade(city, q.e, q.a.s + out * d, out, out, n, eth(q.e)) ?? blade(city, q.e, q.a.s + out * d, (-out) as 1 | -1, out, n, eth(q.e)));
  }
}

function ruleJunction(city: City, j: Junction, arms: ArmInfo[], put: (x: number, z: number, g: Gen) => void, claim: (x: number, z: number, k: string, r: number) => boolean, surveyed: boolean) {
  // Inside surveyed coverage only direction boards are added; regulatory signs come from the survey.
  const top = Math.max(...arms.map((q) => RANK[q.e.kind]));
  for (const { a, e } of arms) {
    const into: 1 | -1 = a.atA ? -1 : 1, away = (-into) as 1 | -1, len = e.length - e.trimA - e.trimB;
    const st: Step = { e, dir: into }, ls = lanesOf(e, into), r = RANK[e.kind];
    if (e.oneway && !ls.length && !surveyed) { // exit only: wrong-way traffic sees No Entry
      if (!e.link && !e.slip && r <= 3 && len > 15 && claim(a.x, a.z, 'ne', 25)) put(a.x, a.z, () => {
        const q = roadside(city, { e, dir: away }, a.s + away * 3, away, [symPlate('noEntry')], 2.2);
        return q && { ...q, face: q.face + Math.PI };
      });
      continue;
    }
    if (!ls.length || e.link) continue;
    if (!surveyed) {
      if (j.signal < 0 && r < top && r <= 3 && len > 20) put(a.x, a.z, () => roadside(city, st, a.s - into * 2, into, [symPlate(j.yellowBox ? 'stop' : 'giveWay')]));
      else if (e.oneway && r <= 2 && len > 30 && claim(a.x, a.z, 'ow', 80)) put(a.x, a.z, () => roadside(city, st, a.s - into * 3, into, [symPlate('noStop')]));
      if (e.oneway && e.twin >= 0 && e.median > 1.2 && r >= 3 && hash(Math.round(a.x), Math.round(a.z) + 7) < 0.3 && claim(a.x, a.z, 'kl', 60)) put(a.x, a.z, () => roadside(city, st, a.s - into * 1, away, [symPlate('keepLeft')], 1.0, 0.6));
    }

    const G = arms.find((o) => o.e !== e && o.e.name !== e.name && signable(o.e.name) && RANK[o.e.kind] >= 3);
    if (r >= 3 && ls.length >= 2 && len > (inPriority(e) ? 50 : 90) && G && (!surveyed || inPriority(e)) && claim(a.x, a.z, 'dir' + Math.round(a.heading), 160)) {
      const s = a.s - into * Math.min(70, len - 8);
      put(a.x, a.z, () => {
        if (gantries(city).some((g) => g.kind === 'dir' && Math.hypot(g.f.x - a.x, g.f.z - a.z) < (inPriority(e) ? 90 : 200) && Math.abs(wrapAngle(g.face - a.heading)) < 0.8)) return null;
        const b = branchesAhead(city, st, s, 160, 3);
        if (!b) return null;
        return roadside(city, st, s, into, [dirPlate(stackOrder(b.legs).map(({ arrow, names }) => ({ arrow, names })), 0.22)]);
      });
    } else if (!surveyed && j.signal >= 0 && ls.length >= 3 && ls.length <= 5 && len > 90 && new Set(ls.map((l) => l.turns.join())).size > 1 && claim(a.x, a.z, 'ln', 150)) {
      put(a.x, a.z, () => roadside(city, st, a.s - into * 55, into, [{ ...symPlate('lanes', laneValue(ls)), w: 0.5 * ls.length + 0.2 }]));
    }
    // turn bans recorded in the graph
    if (!surveyed && j.signal < 0 && len > 20) {
      const bans = bansFrom(city, e.id);
      if (bans) for (const o of arms) if (bans.has(o.e.id) && o.a !== a) {
        const t = wrapAngle(o.a.heading - (a.heading + Math.PI));
        if (Math.abs(t) > 1 && Math.abs(t) < 2.2) { put(a.x, a.z, () => roadside(city, st, a.s - into * 5, into, [symPlate(t > 0 ? 'noLeft' : 'noRight')])); break; }
      }
    }
  }
}

function bansFrom(city: City, id: number) {
  return city.memo('signals:bans', () => {
    const m = new Map<number, Set<number>>();
    for (const [a, b] of city.data.banned) { const s = m.get(a) ?? new Set(); s.add(b); m.set(a, s); }
    return m;
  }).get(id);
}

/** Signs owned by tile (tx, tz), kept apart from each other, from signal poles and gantry legs. */
export function signsIn(city: City, tx: number, tz: number): Sign[] {
  const key = tileId(tx, tz);
  return city.memo('signals:signs:' + key, () => {
    const list = index(city).get(key) ?? [];
    if (!list.length) return fitSigns(city, tx, tz, []);
    const taken: { x: number; z: number; r: number }[] = [];
    const seen = new Set<string>();
    const near = (x: number, z: number) => {
      for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
        const i = Math.floor((x + dx) / 256), j = Math.floor((z + dz) / 256), k = tileId(i, j);
        if (seen.has(k)) continue;
        seen.add(k);
        for (const p of polesIn(city, i, j)) taken.push({ x: p.x, z: p.z, r: 1.3 });
      }
    };
    for (const g of gantries(city)) for (const p of [g.left, g.right]) if (p && Math.abs(p.x - tx * 256 - 128) < 220 && Math.abs(p.z - tz * 256 - 128) < 220) taken.push({ x: p.x, z: p.z, r: 2.5 });
    const out: Sign[] = [];
    for (const g of list) {
      const s = g();
      if (!s) continue;
      near(s.x, s.z);
      const r = s.kind === 'twin' ? s.plates[0].w / 2 + 0.5 : 0.9;
      const dirSign = s.plates[0]?.face.k === 'dir';
      if (taken.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < t.r + r * 0.6)) continue;
      if (dirSign && !s.geo && !s.src && out.some((o) => o.plates[0]?.face.k === 'dir' && Math.abs(wrapAngle(o.face - s.face)) < 0.8 && Math.hypot(o.x - s.x, o.z - s.z) < 100)) continue;
      if (dirSign && s.geo) for (let i = out.length - 1; i >= 0; i--) { const o = out[i]; if (!o.geo && !o.src && o.plates[0]?.face.k === 'dir' && Math.abs(wrapAngle(o.face - s.face)) < 0.8 && Math.hypot(o.x - s.x, o.z - s.z) < 100) out.splice(i, 1); }
      taken.push({ x: s.x, z: s.z, r });
      out.push(s);
    }
    return fitSigns(city, tx, tz, out);
  });
}
export function warm(city: City) { gantries(city); index(city); }
