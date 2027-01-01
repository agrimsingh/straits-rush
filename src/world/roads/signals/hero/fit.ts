// Hand-fitted signals and signs read from street photos and the LTA survey, and the rules that
// carry the same kit to planned signs across the city.
import type { City } from '../../kit/city';
import { footwayAt, surfaceY } from '../../kit/footway';
import { headingOf } from '../../kit/geom';
import { G_DISC } from '../lamps';
import type { Head, Pole } from '../layout';
import { namePlate, type Plate, type Shape } from '../legend';
import type { Sign } from '../signs';
import { onRoad } from '../site';
import { inStretch, live } from '../stretch';

/** Extra fields carried by fitted signs. */
export interface Fitted {
  /** 'post' own post, 'twin' two posts, 'tall' heavy post for high boards */
  mount: 'post' | 'twin' | 'tall';
  /** street name blade below the plates: text, heading of its face, and which way it extends */
  blade?: { plate: Plate; face: number; dir: 1 | -1 };
  /** planned sign upgraded in place */
  city?: boolean;
  /** placed beside the race route for this session */
  race?: boolean;
}

const sym = (s: string, w: number, h = w, shape: Shape = 'rect', v?: string): Plate => ({ face: v === undefined ? { k: 'sym', sym: s, v: 'h' } : { k: 'sym', sym: s, v: 'h:' + v }, w, h, shape });
/** A plate drawn by the detailed painter. */
export const heroPlate = (s: string, w: number, h: number, v?: string): Plate => sym(s, w, h, 'rect', v);
const disc = (s: string, d = 0.75, v?: string) => sym(s, d, d, 'disc', v);
/** Compass bearing the reader travels in -> heading the face looks toward. */
const facing = (bearing: number) => (-bearing * Math.PI) / 180 + Math.PI;

interface Row { x: number; z: number; b: number; p: Plate[]; base?: number; m?: Fitted['mount']; blade?: [string, number, 1 | -1]; }

const S = 200, N = 20; // southbound and northbound bearings
const noEntry = () => sym('noEntryBox', 0.8, 0.8);
const busLane = (w = 1.3) => sym('busLane', w, w * 0.95);
const arrowPlate = (a: string) => sym('arrowPlate', 0.6, 0.22, 'rect', a);
const closure = (v: string) => sym('closure', 0.9, 1.9, 'rect', v);
const cctv = () => sym('cctv', 0.45, 0.6);

const ROWS: Row[] = [
  // Southbound, off Esplanade Bridge
  { x: 118.5, z: -419, b: 191, p: [disc('noStop', 0.9)], base: 2.3 },
  { x: 100.5, z: -423, b: 191, p: [sym('uturn', 0.75)], base: 2.0 },
  { x: 91.2, z: -383, b: 192, p: [disc('either', 0.75)], base: 0.45 },
  { x: 117, z: -401, b: 195, p: [sym('stop', 0.9, 0.9, 'oct')], base: 2.0 },
  // Past One Fullerton
  { x: 102.2, z: -338, b: S, p: [disc('speed', 0.75, '60')], base: 2.4 },
  { x: 100.6, z: -330, b: S, m: 'twin', p: [sym('parking', 2.6, 1.15, 'rect', 'One Fullerton|Fullerton Bay Hotel|Customs House|Merlion Park')], base: 2.1 },
  { x: 91.5, z: -314, b: 150, p: [disc('noCross', 0.6), arrowPlate('B')], base: 2.1 },
  { x: 90.3, z: -309, b: S, m: 'tall', p: [closure('ROAD CLOSURE|FULLERTON RD|Towards|SHENTON WAY')], base: 3.6 },
  { x: 89.6, z: -306.5, b: 205, p: [disc('noWait', 0.6), sym('yellowPlate', 0.4, 0.6, 'rect', 'No|Waiting')], base: 1.9 },
  { x: 75.2, z: -280, b: 110, p: [sym('stop', 0.75, 0.75, 'oct')], base: 2.1 },
  { x: 72.6, z: -275, b: 204, m: 'tall', p: [closure('LANE CLOSURE|COLLYER QUAY|Towards|SHENTON WAY')], base: 3.6 },
  { x: 68.6, z: -266, b: 205, m: 'twin', p: [busLane(1.5)], base: 2.2 },
  { x: 60.6, z: -245, b: 205, p: [sym('wHeightBox', 0.9, 0.9, 'rect', '4.5m')], base: 2.3 },
  { x: 54.5, z: -231, b: 205, m: 'tall', p: [closure('ROAD CLOSURE|COLLYER QUAY|Towards|FULLERTON RD')], base: 3.6 },
  { x: 45.6, z: -211, b: 205, p: [cctv()], base: 2.3 },
  { x: 43.8, z: -207, b: 205, p: [disc('speed', 0.75, '60')], base: 2.4 },
  { x: 25.2, z: -165, b: 200, p: [disc('either', 0.75)], base: 0.6 },
  // Northbound, from Collyer Quay
  { x: 0.2, z: -216, b: 15, p: [sym('wSignalBox', 0.9, 0.9), sym('blueText', 0.7, 0.6, 'rect', 'Prepare|To Stop')], base: 2.1 },
  { x: 13.3, z: -225.5, b: 22, p: [disc('either', 0.75)], base: 0.5 },
  { x: 14.8, z: -230, b: 22, m: 'tall', p: [busLane(1.2)], base: 3.0, blade: ['Fullerton Sq', 100, -1] },
  { x: 38.6, z: -234, b: 25, p: [], base: 2.5, blade: ['Collyer Quay', 115, 1] },
  { x: 27.5, z: -262, b: 23, p: [cctv()], base: 2.4 },
  { x: 52.3, z: -333, b: 290, p: [disc('noCross', 0.6), arrowPlate('R')], base: 2.1 },
  { x: 81.6, z: -344, b: 20, p: [], base: 2.6, blade: ['Fullerton Rd', 110, 1] },
  { x: 62.6, z: -357, b: 18, m: 'twin', p: [sym('place', 2.2, 1.2, 'rect', 'L|The Fullerton Hotel|Cavenagh Bridge|Boat Quay')], base: 2.1 },
  { x: 66.6, z: -367, b: 20, p: [disc('weight', 0.75, '2.5t')], base: 2.4 },
  // The two ballasted no-entry signs at the slip road stand in a small kerbed island that the
  // generated carriageway covers. Any spot beside it would put them in front of the hotel garden.
  // Hotel service road and the bridge
  { x: 57.5, z: -392.5, b: 325, p: [sym('wHeightBox', 0.75, 0.75, 'rect', '4.5m'), disc('speed', 0.6, '50')], base: 2.0 },
  { x: 72.5, z: -400.5, b: 55, p: [], base: 2.5, blade: ['Fullerton Rd', 145, 1] },
  { x: 71.6, z: -409.5, b: 320, m: 'twin', p: [sym('place', 2.0, 0.9, 'rect', 'L|Esplanade Dr|Nicoll Highway')], base: 2.1 },
  { x: 79.6, z: -411.5, b: 12, m: 'twin', p: [busLane(1.6)], base: 2.0 },
  { x: 81.2, z: -421, b: 11, p: [disc('speed', 0.9, '70'), disc('noStop', 0.9)], base: 1.9 },
  { x: 95.6, z: -404, b: 10, p: [], base: 2.5, blade: ['Esplanade Dr', 100, 1] },
  { x: -15.2, z: -246, b: 15, p: [disc('turnRight', 0.6)], base: 2.2 },
  { x: -38, z: -268.5, b: 290, p: [sym('place', 1.3, 0.6, 'rect', 'L|Boat Quay')], base: 2.2 },
  { x: -54.5, z: -255.5, b: 285, p: [sym('place', 1.3, 0.6, 'rect', 'R|Cavenagh Bridge')], base: 2.2 },
  { x: -62.5, z: -276.5, b: 290, p: [sym('noThrough', 0.6, 0.75)], base: 2.2 },
  // Along the race routes: Esplanade Drive and Merchant Road
  { x: 226, z: -892, b: 260, p: [], base: 2.8, blade: ['Esplanade Dr', 170, 1] },
  { x: -774.6, z: -513, b: 40, p: [], base: 3.0, blade: ['Eu Tong Sen St', 130, -1] },
  { x: -771.5, z: -517, b: 40, m: 'tall', p: [busLane(1.2)], base: 3.2 },
  // Tanjong Pagar Road at Murray Street, and Raffles Quay below Cross Street
  { x: -995, z: 363.2, b: 190, p: [], base: 2.9, blade: ['Murray St', 190, -1] },
  { x: -219.8, z: 280.2, b: 212, p: [disc('speed', 0.75, '60'), disc('noCross', 0.75)], base: 1.9 },
];

/** Surveyed signs the table above replaces. Others in the stretch keep their place with the detailed kit. */
const CORE = (x: number, z: number) => x > -20 && z > -430;

/** Nearest free ground to (x, z). */
function settle(city: City, x: number, z: number, r: number): { x: number; y: number; z: number } {
  const y0 = surfaceY(city, x, z);
  const ok = (a: number, b: number) => !onRoad(city, a, b, y0, r) && !(city.buildingAt(a, b) && !footwayAt(city, a, b));
  if (ok(x, z)) return { x, y: y0, z };
  for (let d = 0.4; d < 6; d += 0.4) for (let i = 0; i < 16; i++) {
    const a = x + Math.cos(i * 0.3927) * d, b = z + Math.sin(i * 0.3927) * d;
    if (ok(a, b)) return { x: a, y: surfaceY(city, a, b), z: b };
  }
  return { x, y: y0, z };
}

function fittedSigns(city: City): Sign[] {
  return city.memo('signals:fitted', () => ROWS.map((r) => {
    const q = settle(city, r.x, r.z, r.m === 'twin' ? 0.9 : 0.35);
    const e = city.nearEdges(q.x, q.z, 40, (o) => o.grade !== 'tunnel')[0];
    // Beside the bridge ramps the generated surface is missing; stand on the deck edge.
    if (e && !footwayAt(city, q.x, q.z) && e.y > q.y && e.y - q.y < 3) q.y = e.y + 0.15;
    const fit: Fitted = { mount: r.m ?? 'post' };
    if (r.blade) fit.blade = { plate: namePlate(r.blade[0]), face: facing(r.blade[1]), dir: r.blade[2] };
    return { ...q, edge: e?.edge.id ?? 0, face: facing(r.b), kind: r.m === 'twin' ? 'twin' : 'post', plates: r.p, base: r.base ?? 2.2, fit } as Sign;
  }));
}

const UPGRADE: Record<string, (v?: string) => Plate> = {
  noEntry: noEntry, busFull: () => busLane(), busPart: () => sym('busLane', 1.3, 1.3 * 0.95, 'rect', 'part'), wSignal: () => sym('wSignalBox', 0.9),
  wHeight: (v) => sym('wHeightBox', 0.9, 0.9, 'rect', v),
};
const nameOf = (p?: Plate) => (p?.face.k === 'name' ? p.face.text : undefined);
const symOf = (p?: Plate) => (p?.face.k === 'sym' ? p.face.sym : '');

/** Put a planned sign on the detailed kit. */
function upgrade(s: Sign, city: boolean): Sign {
  const fit: Fitted = city ? { mount: 'post', city } : { mount: 'post' };
  if (s.kind === 'camera') return { ...s, fit };
  if (s.kind === 'blade') return { ...s, plates: [], fit: { ...fit, blade: { plate: s.plates[0], face: s.face, dir: s.flip ? -1 : 1 } } };
  const plates = s.plates.map((p) => {
    if (p.face.k !== 'sym' || p.face.v === 'h' || p.face.v?.startsWith('h:')) return p;
    const up = UPGRADE[p.face.sym];
    if (p.face.sym === 'noCross') return disc('noCross', p.w > 0.7 ? p.w : 0.6);
    return up ? up(p.face.v) : { ...p, face: { ...p.face, v: p.face.v === undefined ? 'h' : 'h:' + p.face.v } };
  });
  let base = s.base;
  // An arrow panel marks the stretch the crossing ban covers. It hangs below, leaving the disc at its planned height.
  if (plates.length === 1 && symOf(s.plates[0]) === 'noCross') {
    const a = arrowPlate('B'), k = plates[0].w / 0.6;
    plates.push({ ...a, w: a.w * k, h: a.h * k });
    if (city) base = Math.max(1.8, base - 0.3);
  }
  const wide = symOf(plates[0]) === 'busLane' && s.plates.length === 1;
  fit.mount = s.kind === 'twin' ? 'twin' : wide && city ? 'tall' : 'post';
  return { ...s, plates, base: wide && city ? Math.max(s.base, 2.6) : base, fit };
}

/** A sign added beside the race route. */
export function raceSign(s: Sign, blade?: Fitted['blade']): Sign {
  const o = upgrade(s, true);
  o.fit = { ...o.fit!, race: true, ...(blade ? { blade } : {}) };
  return o;
}

/** Replace the planned signs of one tile inside the stretch and upgrade the rest. */
export function fitSigns(city: City, tx: number, tz: number, list: Sign[]): Sign[] {
  const mine = live(city) ? fittedSigns(city).filter((s) => Math.floor(s.x / 256) === tx && Math.floor(s.z / 256) === tz) : [];
  const out: Sign[] = [];
  for (const s of list) {
    if (mine.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 3)) continue;
    if (s.kind === 'blade' && live(city) && fittedSigns(city).some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 60 && nameOf(q.fit!.blade?.plate) === nameOf(s.plates[0]))) continue;
    if (!inStretch(city, s.x, s.z)) { out.push(upgrade(s, true)); continue; }
    if (CORE(s.x, s.z) || !s.geo) continue;
    out.push(s.kind === 'camera' ? s : upgrade(s, false));
  }
  return out.concat(mine);
}

// ---- signals

const near = (p: Pole, x: number, z: number) => Math.hypot(p.x - x, p.z - z) < 3;

function mast(p: Pole, dx: number, dz: number, len: number, h: Head) {
  const l = Math.hypot(dx, dz);
  p.mast = { x: p.x + (dx / l) * len, z: p.z + (dz / l) * len, y: p.roadY + 5.7, heads: [{ ...h, shift: 0 }] };
}

/**
 * The crossing at the foot of Esplanade Bridge. Both approaches have a mast arm with a horizontal head:
 * southbound from the east kerb beyond the crossing, northbound from the west kerb at the stop line.
 */
export function fitPoles(city: City, poles: Pole[]): Pole[] {
  // The slip road onto Esplanade Drive southbound has no signals in street imagery.
  if (live(city)) {
    poles = poles.filter((p) => !near(p, 203, -886) && !near(p, 218, -881));
    // Raffles Quay southbound: the mast stands on the corner ahead of the lamp and cabinets.
    const rq = poles.find((p) => p.mast && near(p, -216.4, 271.3));
    if (rq) {
      const q = settle(city, -214.2, 271.2, 0.5), M = rq.mast!, dx = M.x - rq.x, dz = M.z - rq.z;
      Object.assign(rq, q);
      mast(rq, dx, dz, 8, { ...M.heads[0], glyph: G_DISC });
      for (const h of rq.heads) h.glyph = G_DISC;
    }
  }
  if (!poles.some((p) => inStretch(city, p.x, p.z))) return poles;
  const south = poles.find((p) => near(p, 105.8, -364.7)), north = poles.find((p) => near(p, 69.5, -374.7));
  if (south) {
    const h = south.heads.find((q) => q.kind === 'main')!;
    h.glyph = G_DISC; h.secondary = false;
    mast(south, -0.96, -0.27, 6.5, h);
  }
  if (north) {
    const h = north.heads.find((q) => q.kind === 'main')!;
    h.glyph = G_DISC;
    mast(north, 0.96, 0.27, 6.5, h);
    // offside primary on the median nose
    const q = settle(city, 86.6, -362, 0.5), e = city.edge(north.edge);
    poles.push({ x: q.x, y: q.y, z: q.z, edge: e.id, s: north.s, side: -1, out: 1, roadY: north.roadY, kind: 'signal', heads: [{ ...h, heading: headingOf(-0.3, 0.95) }], buttons: [], phase: 0 });
  }
  return poles;
}
