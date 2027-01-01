// Ground-floor tenancies beside tower lobbies. Every unit has a stable address, a trade drawn from the
// businesses mapped at the building, and its own frontage, sign and fit-out; neighbours never match.
import { closeOnly } from '../../core/detail';
import { Rng, clamp, hashStr, hexToRgb, mixHex, pointInPoly, shadeHex } from '../../core/geom';
import type { RoomSet, Scan } from '../../core/scans';
import { F_BACK, F_BOTTOM, F_FRONT, F_TOP, at, frameBetween, subFrame } from '../../core/sink';
import type { FontFace, Frame, Sink, Surf } from '../../core/sink';
import type { Edge, Hex, Interior, Material, Place, Vec2 } from '../../core/types';
import { ALL5, SHELL, SLAB } from './common';
import type { T } from './common';
import { FIT, Room, lobbyTone } from './lobby';
import { LEAF, tuft } from './planting';
import { nearestRoute } from './tier';

export type Trade = 'dining' | 'cafe' | 'bar' | 'quick' | 'bakery' | 'bank' | 'mart' | 'boutique' | 'care' | 'fitness' | 'office' | 'service';

interface TradeLook {
  room: RoomSet; interior: Interior; warm: number;
  /** share of units still lit in the evening, and their brightness */
  open: number; emit: number;
  /** chance of a modelled room where the budget allows */
  model: number;
  names: string[]; faces: FontFace[];
  /** [board, lettering] */
  boards: [Hex, Hex][];
  walls: Hex[]; floors: Hex[]; seats: Hex[];
}

// Sign and fit-out colours follow the accents measured in street photos of tower bases: mostly timber
// browns, brick reds and deep blues on a neutral ground.
const TRADES: Record<Trade, TradeLook> = {
  dining: { room: 'restaurant', interior: 'food', warm: 0.8, open: 0.85, emit: 0.75, model: 0.8,
    names: ['Serai Table', 'Hearth & Grain', 'KOPI LANE GRILL', 'Tamarind House', 'Ember Quay', 'LOTUS STEAM', 'Bayleaf Kitchen', 'Pandan & Pepper', 'Anson Larder', 'MONSOON WOK', 'Saltmarsh', 'Rumah Senja'],
    faces: ['serif', 'bold', 'script'], boards: [['#2a2624', '#e8c890'], ['#6a2a2c', '#f0e2c8'], ['#3a2c22', '#f2e6d0'], ['#c8bca4', '#3a2a20'], ['#24362e', '#e6d6b0']],
    walls: ['#8a6a50', '#a89478', '#6a5444', '#b0a088'], floors: ['#6a5444', '#7a7068', '#5a4a40'], seats: ['#7a3a30', '#8a6a48', '#3e5448', '#5a4a40'] },
  cafe: { room: 'cafe', interior: 'food', warm: 0.65, open: 0.6, emit: 0.8, model: 0.9,
    names: ['Second Pour', 'GULA BREW', 'Little Kettle', 'Fern & Filter', 'NINE BEANS', 'Slow Drip Co', 'Meranti Coffee', 'Half Past Two', 'ROAST YARD', 'Morning Tide'],
    faces: ['sans', 'script', 'mono'], boards: [['#d8d0c0', '#3a3028'], ['#2e3a34', '#ece6d8'], ['#7a5034', '#f4e8d4'], ['#26282a', '#e8e4dc'], ['#a8683a', '#fbf2e2']],
    walls: ['#c0b4a0', '#9a8a74', '#b8b8b0', '#a07c5c'], floors: ['#8a847a', '#7a6450', '#9a948a'], seats: ['#8a6444', '#4a5a50', '#b0a088', '#3a3a3a'] },
  bar: { room: 'restaurant', interior: 'food', warm: 0.95, open: 0.9, emit: 0.55, model: 0.8,
    names: ['The Low Tide', 'COPPER STILL', 'Nightjar', 'Barrel 18', 'Velvet Hour', 'OLD PIER TAP', 'Juniper Room', 'Lantern & Rye'],
    faces: ['serif', 'condensed', 'script'], boards: [['#1e1c1e', '#e0a860'], ['#3a1e24', '#f0c8a0'], ['#1c2a30', '#e8d8b8'], ['#4a3020', '#f0d8b0']],
    walls: ['#5a3c30', '#4a3a3a', '#6a4a34', '#3e4440'], floors: ['#4a3a30', '#3e3a38'], seats: ['#6a2a28', '#2e4a44', '#7a5a3a'] },
  quick: { room: 'kopitiam', interior: 'food', warm: 0.4, open: 0.75, emit: 0.9, model: 0.6,
    names: ['BOWL STOP', 'Nasi Daily', 'NOODLE RUN', 'Wrap & Go', 'TEH TARIK BAR', 'Curry Pot', 'BENTO 88', 'Dumpling Dock', 'SATAY STICK', 'Fresh Press'],
    faces: ['bold', 'condensed', 'sans'], boards: [['#a83a2a', '#fff4e0'], ['#c8862a', '#2a2018'], ['#2a6a5a', '#f4f4ec'], ['#d8d4c8', '#a83a2a'], ['#24587a', '#f4f4f0']],
    walls: ['#c8c4b8', '#c0a888', '#b8c0b8'], floors: ['#8a8884', '#9a8a78'], seats: ['#a8442e', '#c08a30', '#3a6a5a'] },
  bakery: { room: 'cafe', interior: 'food', warm: 0.75, open: 0.6, emit: 0.85, model: 0.9,
    names: ['Butter Crumb', 'KAYA & CRUST', 'Ovenbird', 'Flour Hour', 'Pandan Loaf', 'SUGAR QUAY', 'Rye Society', 'Tartlet'],
    faces: ['script', 'serif', 'sans'], boards: [['#e0d4bc', '#6a3a28'], ['#5a3a2a', '#f2dcb8'], ['#8a4a3a', '#f6e8d8'], ['#d8c8b8', '#2e4a5a']],
    walls: ['#d0c4b0', '#c8b8a8', '#c4c0b4'], floors: ['#a09890', '#8a7a6a'], seats: ['#a88a68', '#7a8a90'] },
  bank: { room: 'office-open', interior: 'lobby', warm: 0.2, open: 0.5, emit: 0.6, model: 0.6,
    names: ['MERIDIAN BANK', 'STRAITS TRUST', 'HARBOUR SAVINGS', 'EQUATOR BANK', 'PACIFIC LEDGER', 'ANCHOR CREDIT'],
    faces: ['bold', 'sans'], boards: [['#a82e2a', '#ffffff'], ['#1e4a7a', '#ffffff'], ['#d8dadc', '#1e4a7a'], ['#1e5a48', '#ffffff']],
    walls: ['#c4c8cc', '#b8bcc0'], floors: ['#9a9c9e', '#8a8c90'], seats: ['#3a4a5a', '#6a6e72'] },
  mart: { room: 'shop', interior: 'shop', warm: 0.15, open: 0.95, emit: 0.95, model: 0.7,
    names: ['QUICKMART 24', 'Daily Stop', 'CORNER PANTRY', 'WELLCARE', 'Minute Mart', 'GREEN CROSS', 'City Basket'],
    faces: ['bold', 'condensed'], boards: [['#2a6a48', '#ffffff'], ['#c86a24', '#ffffff'], ['#24588a', '#ffffff'], ['#e0e0dc', '#2a6a48']],
    walls: ['#c8c8c4', '#c0c4c8'], floors: ['#a8a8a4'], seats: ['#8a8c8e'] },
  boutique: { room: 'shop', interior: 'shop', warm: 0.5, open: 0.55, emit: 0.8, model: 0.8,
    names: ['MAISON LIR', 'Atelier Sora', 'NORTH & NINE', 'Linen Theory', 'ORLA', 'Kestrel & Co', 'VERMEIL', 'Studio Arun', 'Threadbare', 'HALCYON'],
    faces: ['serif', 'sans', 'mono'], boards: [['#1e1e20', '#e8e4dc'], ['#dcd8d0', '#222222'], ['#6a5a48', '#f0e8dc'], ['#2a3440', '#d8dce0'], ['#b8a898', '#2a2420']],
    walls: ['#c8c0b4', '#b0a898', '#c4c4c0', '#8a8078'], floors: ['#a09080', '#8a8680', '#b0aaa0'], seats: ['#7a6a5a', '#3a4450', '#8a4a40', '#c0b8a8'] },
  care: { room: 'meeting', interior: 'shop', warm: 0.35, open: 0.4, emit: 0.7, model: 0.5,
    names: ['Calm Dental', 'AURA SKIN', 'Willow Clinic', 'Fringe Salon', 'CLEARVIEW OPTICS', 'Stillwater Spa', 'Bright Smile', 'Lotus Wellness'],
    faces: ['sans', 'serif'], boards: [['#dcdedc', '#2a5a6a'], ['#3a5a60', '#f0f4f4'], ['#c8b8b0', '#4a3a38'], ['#2e3236', '#c8d8d8']],
    walls: ['#c8ccc8', '#c8bcb4', '#b8c0c4'], floors: ['#a8a49c', '#9a948c'], seats: ['#8a9a98', '#b0a090'] },
  fitness: { room: 'office', interior: 'shop', warm: 0.4, open: 0.8, emit: 0.7, model: 0.7,
    names: ['IRON TIDE', 'CORE 21', 'Pulse Studio', 'REP HOUSE', 'Flow Pilates', 'SUMMIT FIT'],
    faces: ['condensed', 'bold', 'mono'], boards: [['#1c1e20', '#e8a030'], ['#2a2e34', '#e8e8e8'], ['#b83a2a', '#f4f4f4'], ['#d0d0cc', '#1c1e20']],
    walls: ['#4a4e52', '#5e6062', '#6e6a66'], floors: ['#3a3c3e', '#4a4644'], seats: ['#b84a30', '#2a2c2e'] },
  office: { room: 'office', interior: 'lobby', warm: 0.3, open: 0.3, emit: 0.45, model: 0,
    names: [], faces: ['sans'], boards: [['#2e3032', '#d8d8d4']], walls: ['#a8a8a4'], floors: ['#6a6c6e'], seats: ['#4a4e52'] },
  service: { room: 'dark', interior: 'dark', warm: 0.3, open: 0, emit: 0.5, model: 0,
    names: [], faces: ['sans'], boards: [['#2e3032', '#d8d8d4']], walls: ['#6a6a6a'], floors: ['#5a5a5a'], seats: ['#4a4a4a'] },
};

const BY_CAT: Record<string, Trade> = {
  restaurant: 'dining', 'food-court': 'quick', cafe: 'cafe', drinks: 'quick', 'fast-food': 'quick', 'food-shop': 'quick',
  bar: 'bar', pub: 'bar', nightclub: 'bar', entertainment: 'bar', bakery: 'bakery', dessert: 'bakery', bank: 'bank',
  convenience: 'mart', supermarket: 'mart', pharmacy: 'mart', 'department-store': 'mart',
  beauty: 'care', hairdresser: 'care', spa: 'care', clinic: 'care', dentist: 'care', optician: 'care', fitness: 'fitness', sports: 'fitness',
};
/** Mix of trades at the foot of CBD towers, in the proportions mapped across the city. */
const MIX: Trade[] = ['dining', 'dining', 'dining', 'cafe', 'cafe', 'bar', 'quick', 'bakery', 'bank', 'mart', 'boutique', 'boutique', 'care', 'fitness'];
const tradeOf = (p: Place): Trade => BY_CAT[p.cat] ?? (p.food ? 'dining' : 'boutique');
type Front = 'flush' | 'riser' | 'slats' | 'awning' | 'portal' | 'frosted' | 'open';
const FRONTS: Record<Trade, Front[]> = {
  dining: ['riser', 'slats', 'awning', 'open', 'flush'], cafe: ['open', 'awning', 'riser', 'slats'], bar: ['slats', 'riser', 'portal'],
  quick: ['flush', 'open', 'awning'], bakery: ['awning', 'riser', 'flush'], bank: ['flush', 'portal', 'frosted'], mart: ['flush', 'riser'],
  boutique: ['portal', 'flush', 'awning'], care: ['frosted', 'slats', 'flush'], fitness: ['flush', 'frosted', 'portal'], office: ['frosted', 'flush', 'riser'], service: ['flush'],
};

export interface Tenant {
  address: string; trade: Trade; name: string; front: Front; face: FontFace;
  board: Hex; ink: Hex; frame: Hex; wall: Hex; floor: Hex; seat: Hex;
  /** 0 full fascia, 1 short plate, 2 light box */
  sign: number; blade: boolean; lit: boolean; door: number; seed: number;
}

/** Pale boards are toned down to the range seen in shaded street photos. */
const muted = ([b, i]: [Hex, Hex]): [Hex, Hex] => [lum(b) > 150 ? shadeHex(b, 0.72) : b, i];
const FRAMES: Hex[] = ['#2a2c2e', '#3c3e40', '#6a5440', '#8a8c8e', '#4a3a2e', '#a8a49c'];

/** Per-building state shared by every part, so the run of tenants continues around corners. */
interface Street {
  places: { p: Place; used: boolean }[]; names: Set<string>; last?: Tenant; n: number;
  rooms: number; signs: number; taken: Vec2[][];
  /** share of units let to shops */
  let: number;
  house: House;
  /** trades seen at a surveyed address */
  only?: Trade[];
}
interface House { pier: Surf; pierW: number; upper: number; upperCol: Hex; head: number; pitch: number }
const streets = new WeakMap<T, Street>();
let current: { g: Sink; id: string; s: Street } | null = null;

const lum = (c: Hex) => { const [r, g, b] = hexToRgb(c); return (r + g + b) / 3; };

/** Whether this building's ground floor takes the shared tenancies. */
export function hasTenants(t: T) {
  const k = t.ch?.feature, G = t.sv?.ground;
  if (G) return !t.lod && G.shops > 0 && t.ctx.plan.height >= 3.4 && t.p.base !== 'blank';
  return !t.lod && !t.ch?.shopfront && !lobbyTone(t).seen && k !== 'diagrid' && k !== 'pixels' && t.ctx.plan.height >= 3.4 && t.p.base !== 'blank';
}

function street(t: T): Street {
  let s = streets.get(t); if (s) return s;
  const b = t.ctx.b;
  if (current && current.g === t.g && current.id === b.id && t.part !== t.ctx.parts[0]) s = current.s;
  else {
    const r = new Rng(hashStr(b.id) ^ 0x51ed27), places = (b.src.places ?? []).map((p) => ({ p, used: false }));
    const own = t.ch?.clad ?? (t.cladding === 'metal' ? t.p.trim : t.p.wall);
    // neutral cladding in the range measured from photos; a tower's own colour survives when it is usable
    const neutral = r.pick(['#8e8c88', '#a8a6a2', '#6e6e6c', '#b4b0a8', '#5c5c5c', '#9a948c']);
    const col = lum(own) < 70 ? mixHex(own, neutral, 0.55) : mixHex(own, '#8a8a88', 0.2);
    const scan: Scan = t.cladding === 'metal' ? r.pick(['panel', 'granite', 'aluminium'] as Scan[]) : t.cladding === 'stone' ? 'limestone' : 'granite';
    const near = t.route < 140;
    s = {
      places, names: new Set(), n: 0, taken: [],
      rooms: t.tier === 0 || !near ? 0 : t.high ? 12 : 5, signs: t.tier === 0 ? 4 : t.high ? 24 : 14,
      let: clamp(0.65 + places.length * 0.06, 0.65, 0.9),
      house: { pier: { scan, color: col }, pierW: r.range(0.6, 1.1), upper: r.int(0, 3), upperCol: r.chance(0.5) ? '#34363a' : shadeHex(col, 0.9), head: r.range(3.0, 3.5), pitch: r.pick([6.5, 7.5, 8.5, 9.5]) },
    };
    const G = t.sv?.ground;
    if (G) {
      s.let = G.shops; s.only = G.side;
      Object.assign(s.house, { pier: { mat: G.mat ?? 'granite', scan: G.scan, color: G.clad }, upper: G.upper ?? 0, upperCol: G.upperCol ?? G.clad });
      if (G.col) Object.assign(s.house, { pierW: G.col.w, pitch: G.col.pitch });
    }
  }
  current = { g: t.g, id: b.id, s }; streets.set(t, s);
  return s;
}

/** The tenant of one address. `prev` is the neighbour it must differ from. */
export function tenantAt(address: string, x: number, z: number, S: Pick<Street, 'places' | 'names' | 'let' | 'only'>, prev?: Tenant, quiet = false): Tenant {
  const seed = hashStr(address), r = new Rng(seed);
  let trade: Trade, fixed = false;
  const roll = r.next(), share = quiet ? S.let * 0.5 : S.let;
  if (roll > share) trade = r.chance(quiet ? 0.5 : 0.2) ? 'service' : 'office';
  else if (S.only?.length) {
    const free = S.only.filter((q) => q !== prev?.trade);
    trade = r.pick(free.length ? free : S.only); fixed = true;
  } else {
    // the nearest mapped business that hasn't been placed yet
    let best: Street['places'][number] | undefined, bd = 1e9;
    for (const q of S.places) { if (q.used || tradeOf(q.p) === prev?.trade) continue; const d = Math.hypot(q.p.x - x, q.p.z - z); if (d < bd) { bd = d; best = q; } }
    if (best) { best.used = true; trade = tradeOf(best.p); } else trade = r.pick(MIX);
  }
  if (!fixed) {
    for (let i = 0; trade === prev?.trade && i < 8; i++) trade = r.pick(MIX);
    if (trade === prev?.trade) trade = trade === 'cafe' ? 'dining' : 'cafe';
  }
  const L = TRADES[trade];
  const other = <V>(a: readonly V[], not?: V) => { const c = a.filter((v) => v !== not); return r.pick(c.length ? c : a); };
  let name = '';
  if (L.names.length) { const free = L.names.filter((n) => !S.names.has(n)); name = r.pick(free.length ? free : L.names); S.names.add(name); }
  const boards = L.boards.map(muted).filter((q) => q[0] !== prev?.board), [board, ink] = r.pick(boards.length ? boards : L.boards.map(muted));
  return {
    address, trade, name, front: other(FRONTS[trade], prev?.front), face: other(L.faces, prev?.face), board, ink,
    frame: other(FRAMES, prev?.frame), wall: r.pick(L.walls), floor: r.pick(L.floors), seat: r.pick(L.seats),
    sign: other([0, 1, 2, 0], prev?.sign), blade: !!name && !prev?.blade && r.chance(0.4), lit: r.chance(Math.min(1, L.open + 0.15)), door: r.pick([0.18, 0.5, 0.82]), seed,
  };
}

const slotOf = (t: T, k: Trade, lit: boolean) => {
  const L = TRADES[k];
  return t.ctx.spec(t.p, { interior: L.interior, rooms: L.room, lit: 1, emit: lit ? L.emit * 0.5 : 0.2, warm: L.warm, blinds: k === 'office' ? 0.5 : 0, split: [1, 1], frame: '#3a3c3e', glass: '#4a4c4c', reflect: 1.0, depth: 6, glowMode: 'none', autoRelief: false, recess: 0 });
};

export interface Run {
  e: Edge;
  /** wall frame at the glazing line */
  f: Frame; s0: number; s1: number; H: number;
  /** how far fittings may stand out from the glazing line */
  out: number;
  /** false on walls that get only flat treatment */
  rich: boolean;
  /** deepest room allowed behind a span */
  depth: (a: number, c: number, want: number) => number;
  /** whether the wall faces a street */
  quiet?: boolean;
  /** beside the main entrance, which keeps a share of the budget */
  front?: boolean;
}

/** Split a span into units of uneven width. */
function units(S: Street, key: string, s0: number, s1: number): number[] {
  const r = new Rng(hashStr(key)), W = s1 - s0, n = Math.max(1, Math.round(W / S.house.pitch));
  const w = Array.from({ length: n }, () => r.range(0.75, 1.3)), tot = w.reduce((a, c) => a + c, 0), m = [s0];
  for (const q of w) m.push(m[m.length - 1] + (q / tot) * W);
  m[n] = s1;
  return m;
}

/** Fill a run of ground-floor wall with tenancies. */
export function tenantRun(t: T, R: Run) {
  const { g } = t, S = street(t), { f, H } = R, hs = S.house;
  const key = `${t.ctx.b.id}/${t.part.index}/${R.e.i}/${Math.round(R.s0)}`, m = units(S, key, R.s0, R.s1);
  const slot0 = g.baseSlot;
  g.baseSlot = t.ctx.spec(t.p, { wear: 0.3, grime: 1.1, autoRelief: false, glowMode: 'none' });
  const head = Math.min(hs.head, H - 0.9), top = Math.min(H, head + 1.3);
  for (let i = 0; i + 1 < m.length; i++) {
    const q = at(f, (m[i] + m[i + 1]) / 2, 0, 0);
    const T0 = tenantAt(`${key}/${i}`, q[0], q[2], S, S.last, R.quiet);
    S.last = T0; S.n++;
    const pw = Math.min(hs.pierW, (m[i + 1] - m[i]) * 0.15);
    unit(t, S, R, T0, m[i] + pw / 2, m[i + 1] - pw / 2, head, top);
    // party piers in the building's own cladding hold the row together
    g.surf(hs.pier);
    const a = i ? m[i] - pw / 2 : m[i], c = m[i] + pw / 2;
    if (R.rich) g.box(f, a, -0.3, -0.4, c, H, 0.25, SHELL, 0.7); else g.rect(f, a, 0, c, H, 0.02);
    if (i + 2 === m.length) { if (R.rich) g.box(f, m[i + 1] - pw / 2, -0.3, -0.4, m[i + 1], H, 0.25, SHELL, 0.7); else g.rect(f, m[i + 1] - pw / 2, 0, m[i + 1], H, 0.02); }
  }
  if (H - top > 0.05) upper(t, S, R, m, top);
  g.baseSlot = slot0;
}

/** The storey-high zone over the shopfronts of a tall base, one treatment for the whole building. */
function upper(t: T, S: Street, R: Run, m: number[], h0: number) {
  const g = t.g, { f, s0, s1, H } = R, hs = S.house, pw = hs.pierW / 2, span = H - h0;
  if (span < 1.2) { g.surf({ mat: 'paint', color: hs.upperCol }); g.rect(f, s0, h0, s1, H, 0.05, undefined, 0.8, 0.7); return; }
  const mezz = t.ctx.spec(t.p, { interior: 'office', rooms: hs.upper === 3 ? 'restaurant' : 'office-open', lit: (t.sv?.ground?.emit ?? 1) < 0.1 ? 0.2 : 0.5, emit: (t.sv?.ground?.emit ?? 1) < 0.1 ? 0.25 : 0.5, warm: 0.5, blinds: 0.3, split: [1, 1], frame: '#3a3c3e', glass: '#3e464c', reflect: 1.2, depth: 8, glowMode: 'none', autoRelief: false, recess: 0 });
  for (let i = 0; i + 1 < m.length; i++) {
    const a = m[i] + Math.min(pw, (m[i + 1] - m[i]) * 0.075), c = m[i + 1] - Math.min(pw, (m[i + 1] - m[i]) * 0.075), lo = h0 + 0.5, hi = H - 0.3;
    g.surf({ mat: 'paint', color: hs.upperCol, glow: 0.06 }); g.rect(f, a, h0, c, lo, 0.05, undefined, 0.85, 0.85); g.rect(f, a, hi, c, H, 0.05, undefined, 0.8, 0.7);
    if (hs.upper === 1) {
      g.surf({ mat: 'louvre', color: '#5a5c5e', ao: 0.85, glow: 0.08 }); g.rect(f, a, lo, c, hi, -0.1, undefined, 0.8, 0.7);
      if (R.rich) { g.surf({ mat: 'paint', color: shadeHex(hs.upperCol, 1.2) }); for (let x = a + 1.5; x < c - 0.5; x += 1.5) g.box(f, x - 0.04, lo, -0.1, x + 0.04, hi, 0.1, SHELL); }
    } else if (hs.upper === 2) {
      g.surf({ scan: 'panel', color: hs.upperCol, glow: 0.06 }); g.rect(f, a, lo, c, hi, 0, undefined, 0.9, 0.75);
      if (hi - lo > 1.6) {
      const k = Math.max(1, Math.round((c - a) / 2.6)), w = (c - a) / k, y0 = lo + (hi - lo) * 0.25;
      for (let j = 0; j < k; j++) g.pane(f, mezz, a + j * w + 0.5, y0, a + (j + 1) * w - 0.5, hi - 0.4, 0.02, { bars: true, seed: (t.seed + i * 7 + j * 3) % 250 });
    }
    } else {
      g.pane(f, mezz, a, lo, c, hi, -0.15, { bars: !R.rich, seed: (t.seed + i * 13 + R.e.i) % 250 });
      if (R.rich) {
        g.surf({ mat: 'paint', color: hs.upper === 3 ? '#5a4a3c' : '#34373a' });
        const st = hs.upper === 3 ? 0.6 : 1.5, k = Math.max(1, Math.round((c - a) / st));
        for (let j = 1; j < k; j++) { const x = a + ((c - a) * j) / k; g.box(f, x - 0.04, lo, -0.15, x + 0.04, hi, hs.upper === 3 ? 0.2 : 0, SHELL, 0.6); }
        if (hi - lo > 4) g.box(f, a, (lo + hi) / 2, -0.15, c, (lo + hi) / 2 + 0.1, 0, SLAB);
      }
    }
  }
  if (R.rich) {
    g.surf(hs.pier); g.box(f, s0, h0, -0.2, s1, h0 + 0.35, 0.3, SLAB, 0.8);
    // small uplights along the ledge
    g.light('#ffdcb0', 1.4); for (let x = s0 + 1.5; x < s1 - 1; x += 3) g.box(f, x - 0.15, h0 + 0.35, 0.15, x + 0.15, h0 + 0.42, 0.28, F_FRONT | F_TOP, 1);
  }
}

function unit(t: T, S: Street, R: Run, N: Tenant, a: number, c: number, head: number, top: number) {
  const g = t.g, f = R.f, W = c - a, L = TRADES[N.trade], r = new Rng(N.seed + 1), rich = R.rich;
  const box = (x0: number, y0: number, d0: number, x1: number, y1: number, d1: number, faces = ALL5) => (rich ? g.box(f, x0, y0, d0, x1, y1, d1, faces, 0.75) : g.rect(f, x0, y0, x1, y1, d1));
  const frame = () => g.surf({ mat: 'paint', color: N.frame, rough: -0.3 });

  if (N.trade === 'service') {
    g.surf({ scan: 'granite', color: shadeHex(S.house.pier.color!, 0.75), glow: 0.06 }); g.rect(f, a, 0, c, top, 0, undefined, 0.9, 0.75);
    const mid = a + W * (N.door < 0.5 ? 0.35 : 0.65), kind = N.seed % 3;
    if (kind === 0 && W > 5) { g.surf('shutter', '#6e7070'); g.rect(f, a + 0.6, 0, c - 0.6, head, 0.03); }
    else if (kind === 1) { g.surf({ mat: 'louvre', color: '#4e5052' }); g.rect(f, a + 0.4, 0.4, c - 0.4, head, 0.03); }
    else {
      g.surf('paint', '#3e4042'); box(mid - 1, 0, 0, mid + 1, 2.4, 0.05, SHELL); g.surf('paint', '#1e1e1e'); g.rect(f, mid - 0.015, 0, mid + 0.015, 2.4, 0.06);
      g.surf('louvre', '#55585a'); g.rect(f, a + 0.5, 2.7, c - 0.5, Math.max(2.8, top - 0.3), 0.03);
    }
    if (rich) { g.light('#ffe8c8', 1.2); g.box(f, mid - 0.2, head + 0.1, 0, mid + 0.2, head + 0.2, 0.15, F_FRONT | F_BOTTOM, 1); }
    return;
  }

  // opening left by the frontage
  const dw = Math.min(1.8, W * 0.4), dc = clamp(a + W * N.door, a + dw / 2 + 0.3, c - dw / 2 - 0.3);
  let x0 = a, x1 = c, sill = 0.12, gh = head;
  if (N.front === 'riser') sill = 0.75;
  if (N.front === 'portal') { x0 = a + 0.45; x1 = c - 0.45; gh = head - 0.3; }
  if (N.front === 'slats' && W > 5) { if (N.door < 0.5) x1 = c - W * 0.28; else x0 = a + W * 0.28; }

  // interior
  let D = 0;
  const keep = R.front ? 0 : t.high ? 4 : 2;
  if (rich && S.rooms > keep && x1 - x0 > 3.5 && r.chance(L.model)) {
    D = R.depth(x0, x1, t.high ? 6 : 4.5);
    if (D) {
      const ring = [[x0, 0], [x1, 0], [x1, -D], [x0, -D]].map(([s, d]) => { const q = at(f, s, 0, d); return [q[0], q[2]] as Vec2; });
      const hit = (A: Vec2[], B: Vec2[]) => A.some((q) => pointInPoly(q[0], q[1], B));
      if (S.taken.some((o) => hit(o, ring) || hit(ring, o))) D = 0; else { S.taken.push(ring); S.rooms--; }
    }
  }
  if (D) fitOut(t, N, subFrame(f, 0, 0, -0.1), x0, x1, gh, D, r);
  else {
    const slot = slotOf(t, N.trade, N.lit), k = Math.max(1, Math.ceil((x1 - x0) / 9)), w = (x1 - x0) / k;
    for (let i = 0; i < k; i++) g.pane(f, slot, x0 + i * w, 0, x0 + (i + 1) * w, gh, -0.1, { bars: !rich, seed: (N.seed + i * 31) % 250 });
  }

  // frontage
  frame();
  if (rich) {
    const st = N.front === 'open' ? 3 : N.front === 'flush' ? 2.4 : 1.5, k = Math.max(1, Math.round((x1 - x0) / st)), bw = N.front === 'flush' ? 0.03 : 0.05;
    for (let i = 1; i < k; i++) { const x = x0 + ((x1 - x0) * i) / k; if (Math.abs(x - dc) > dw / 2 + 0.2) g.box(f, x - bw, sill, -0.1, x + bw, gh, 0.02, SHELL, 0.6); }
    if (gh > 2.9 && N.front !== 'flush') g.box(f, x0, 2.55, -0.1, x1, 2.63, 0.02, SLAB, 0.6);
    if (N.front !== 'open') {
      for (const x of [dc - dw / 2, dc, dc + dw / 2]) g.box(f, x - 0.04, 0, -0.1, x + 0.04, Math.min(gh, 2.6), 0.03, SHELL, 0.6);
      g.surf('metal', '#b0b2b4'); for (const o of [-0.14, 0.14]) g.box(f, dc + o - 0.015, 0.8, 0.03, dc + o + 0.015, 1.6, 0.08, SHELL);
    }
  }
  const spans: [number, number][] = [[x0, clamp(dc - dw / 2, x0, x1)], [clamp(dc + dw / 2, x0, x1), x1]];
  switch (N.front) {
    case 'flush': frame(); box(x0, 0, -0.1, x1, sill, 0.02, F_FRONT | F_TOP); break;
    case 'riser':
      g.surf({ scan: N.seed % 2 ? 'brick' : 'timber', color: N.seed % 2 ? '#7a5444' : '#6a4c36' });
      for (const [u, v] of spans) if (v - u > 0.2) box(u, 0, -0.1, v, sill, 0.08, SHELL | F_TOP);
      break;
    case 'slats': {
      const [u, v] = x0 > a ? [a, x0] : [x1, c];
      g.surf('paint', '#2a2420'); g.rect(f, u, 0, v, head, -0.1);
      g.surf({ scan: 'timber', color: '#8a6444' });
      if (rich) for (let x = u + 0.05; x < v - 0.1; x += t.high ? 0.2 : 0.3) g.box(f, x, 0, -0.1, x + 0.14, head, 0.08, SHELL, 0.6); else g.rect(f, u, 0, v, head, 0.05);
      frame(); box(x0, 0, -0.1, x1, sill, 0.02, F_FRONT | F_TOP);
      break;
    }
    case 'awning': {
      frame(); box(x0, 0, -0.1, x1, sill, 0.02, F_FRONT | F_TOP);
      const o = Math.min(R.out, 1.5);
      if (rich && o > 0.6) {
        const col = lum(N.board) > 120 ? N.ink : N.board, P = (s: number, h: number, d: number) => at(f, s, h, d), y = head - 0.05, y2 = y - 0.6;
        g.surf({ mat: 'fabric', color: col });
        g.quad(P(x0 + 0.1, y2, o), P(x1 - 0.1, y2, o), P(x1 - 0.1, y, 0.05), P(x0 + 0.1, y, 0.05));
        g.rect(f, x0 + 0.1, y2 - 0.25, x1 - 0.1, y2, o);
        g.surf({ mat: 'fabric', color: shadeHex(col, 0.7), ao: 0.7, glow: N.lit ? 0.25 : 0 });
        g.quad(P(x1 - 0.1, y2, o), P(x0 + 0.1, y2, o), P(x0 + 0.1, y, 0.05), P(x1 - 0.1, y, 0.05));
      }
      break;
    }
    case 'portal':
      g.surf({ scan: N.trade === 'bank' ? 'aluminium' : 'granite-polished', color: N.trade === 'bank' ? '#a0a4a8' : lum(N.board) > 120 ? '#8a867e' : N.board });
      box(a, 0, -0.1, x0, head, 0.35, SHELL); box(x1, 0, -0.1, c, head, 0.35, SHELL); box(x0, gh, -0.1, x1, head, 0.35, SLAB);
      if (rich && N.lit) { g.light('#fff0dc', 1.2); g.box(f, x0 + 0.1, gh - 0.02, 0.1, x1 - 0.1, gh, 0.2, F_BOTTOM, 1); }
      break;
    case 'frosted':
      g.surf({ mat: 'paint', color: '#8a8e8e', glow: N.lit ? 0.2 : 0 });
      for (const [u, v] of spans) if (v - u > 0.2) { if (N.seed % 2) g.rect(f, u, 0.9, v, 1.7, -0.08); else g.rect(f, u, 0.1, v, 1.3, -0.08); }
      break;
    case 'open':
      g.surf({ scan: 'timber', color: '#7a5a40' });
      for (const [u, v] of spans) if (v - u > 1.5) {
        box(u + 0.1, 0.95, -0.3, v - 0.1, 1.02, 0.15, ALL5 | F_BACK);
        if (rich) { g.surf('paint', '#2a2a2a'); for (let x = u + 0.6; x < v - 0.4; x += 0.9) { g.box(f, x - 0.03, 0, 0.3, x + 0.03, 0.7, 0.36, SHELL); g.box(f, x - 0.17, 0.7, 0.16, x + 0.17, 0.76, 0.5, ALL5); } g.surf({ scan: 'timber', color: '#7a5a40' }); }
      }
      break;
    default: { const never: never = N.front; void never; }
  }

  if (!D && rich && N.lit && t.ctx.close && R.out > 0.5) closeOnly(t.ctx, () => foreground(t, N, f, spans, sill, gh, R.out), { reach: 0.7 });

  // fascia and sign
  const fh = top - head, glow = N.lit ? 1.8 : 0.8;
  const boardCol = N.sign === 1 ? '#2c2e30' : N.board;
  g.surf({ mat: 'paint', color: boardCol, glow: N.sign === 2 && N.lit ? 0.25 : 0.05 });
  box(a, head, -0.15, c, top, 0.15, SLAB);
  if (!N.name || S.signs <= (R.front || t.tier === 0 ? 0 : 5) || W < 3) return;
  S.signs--;
  const tw = Math.min(W - 0.5, N.name.length * Math.min(fh * 0.8, 1.0) * 0.75 + 0.6), size = Math.min(fh * 0.8, 1.0, (tw - 0.4) / (N.name.length * 0.75)), mid = N.sign === 1 ? clamp(dc, a + tw / 2 + 0.3, c - tw / 2 - 0.3) : (a + c) / 2, y = head + (fh - size) / 2;
  g.sign(f, mid - tw / 2, y, mid + tw / 2, y + size, 0.16, { text: N.name, bg: N.board, fg: N.ink, face: N.face, glow, boardGlow: N.sign === 2 && N.lit ? 0.25 : 0.05, pad: 0.1 });
  if (N.blade && rich && R.out > 1.3 && S.signs > 0) {
    S.signs--;
    const x = N.door < 0.5 ? c - 0.3 : a + 0.3, y0 = gh - 1.0, word = N.name.split(' ').find((w) => w.length > 2 && w.toLowerCase() !== 'the') ?? N.name;
    g.surf('paint', N.board); g.box(f, x - 0.06, y0, 0.3, x + 0.06, y0 + 0.9, 1.2, ALL5 | F_BACK, 0.9);
    g.surf('paint', '#2a2a2a'); g.box(f, x - 0.02, y0 + 0.4, 0.1, x + 0.02, y0 + 0.46, 0.3, SHELL);
    const P = (s: number, d: number): Vec2 => { const q = at(f, s, 0, d); return [q[0], q[2]]; };
    for (const F of [frameBetween(P(x - 0.07, 0.3), P(x - 0.07, 1.2), f.y), frameBetween(P(x + 0.07, 1.2), P(x + 0.07, 0.3), f.y)]) g.sign(F, 0.05, y0 + 0.25, 0.85, y0 + 0.65, 0.005, { text: word, fg: N.ink, face: N.face, glow, pad: 0.05 });
  }
  // pavement clutter in front of food places
  if (rich && R.out > 1.6 && (N.trade === 'dining' || N.trade === 'cafe' || N.trade === 'bar')) {
    const [u, v] = spans[0][1] - spans[0][0] > spans[1][1] - spans[1][0] ? spans[0] : spans[1];
    if (v - u > 2.5) {
      if (N.front === 'open' || N.seed % 2) {
        g.surf('paint', '#3a3a38'); g.box(f, u + 0.2, 0, 1.1, v - 0.2, 0.5, 1.5, ALL5 | F_BACK, 0.8);
        hedge(g, f, u + 0.25, v - 0.25, 0.5, 1.3, 0.4, 0.35, r);
      } else {
        const x = (u + v) / 2;
        g.surf('paint', '#2a2a2a'); g.quad(at(f, x - 0.3, 0, 1.1), at(f, x + 0.3, 0, 1.1), at(f, x + 0.3, 1, 0.9), at(f, x - 0.3, 1, 0.9));
        g.quad(at(f, x + 0.3, 0, 0.7), at(f, x - 0.3, 0, 0.7), at(f, x - 0.3, 1, 0.9), at(f, x + 0.3, 1, 0.9));
        g.surf('paint', '#c8c0b0'); g.quad(at(f, x - 0.2, 0.45, 1.02), at(f, x + 0.2, 0.45, 1.02), at(f, x + 0.2, 0.85, 0.94), at(f, x - 0.2, 0.85, 0.94));
      }
    }
  }
}

/** Reveal lining and a few pieces standing before a room drawn in the shader. */
function foreground(t: T, N: Tenant, f: Frame, spans: [number, number][], sill: number, gh: number, out: number) {
  const g = t.g, r = new Rng(N.seed + 91), d = Math.min(0.45, out - 0.1), food = /dining|cafe|bar|quick|bakery/.test(N.trade);
  const a = spans[0][0], b = spans[1][1];
  g.surf({ scan: 'steel-dark', color: shadeHex(N.frame, 0.8) });
  g.box(f, a, 0, -0.1, a + 0.14, gh, 0.22, SHELL, 0.5); g.box(f, b - 0.14, 0, -0.1, b, gh, 0.22, SHELL, 0.5);
  g.box(f, a, gh - 0.16, -0.1, b, gh, 0.24, SLAB, 0.5);
  if (N.front === 'open' || N.front === 'frosted') return;
  for (const [u, v] of spans) {
    if (v - u < 1.6) continue;
    const x = (u + v) / 2 + r.range(-0.3, 0.3), w = Math.min(0.9, (v - u) / 2 - 0.3);
    if (food) {
      // a potted plant beside the window
      const q = at(f, u + 0.45, 0, d);
      g.surf({ scan: 'concrete', color: '#6a665e' }); g.cyl(q[0], f.y, q[2], 0.22, 0.55, 8, 0.28);
      tuft(g, q[0], f.y + 0.5, q[2], 0.4, 1.1, r, t.high ? 6 : 4);
    } else {
      // a display plinth with stock
      const y = Math.max(sill, 0) + 0.5;
      g.surf({ scan: N.seed % 2 ? 'timber' : 'plaster', color: N.seed % 2 ? '#7a5a40' : '#b8b4ac', glow: 0.15 });
      g.box(f, x - w, 0, 0.02, x + w, y, d, ALL5, 0.8);
      for (let s = x - w + 0.1; s < x + w - 0.35; s += 0.45) { g.surf({ mat: 'paint', color: r.pick([N.board, N.ink, '#8a7a68', '#5a6a78']), glow: 0.2 }); g.box(f, s, y, 0.08, s + 0.3, y + r.range(0.2, 0.6), d - 0.06, ALL5, 0.9); }
    }
  }
}

/** A row of stock on a shelf, split into a few blocks of different heights. */
function goods(R: Room, s0: number, h0: number, s1: number, h1: number, d: number, c: Hex, k: number, seed: number) {
  const g = R.g, n = Math.max(2, Math.min(6, Math.round((s1 - s0) / 0.3))), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const r = ((Math.floor(seed) + i * 7) % 5) / 4, a = s0 + i * w, b = a + w * 0.85, t = h0 + (h1 - h0) * (0.7 + 0.3 * r);
    g.light(c, k * (0.75 + 0.4 * r), true);
    g.quad(R.P(a, h0, d), R.P(b, h0, d), R.P(b, t, d), R.P(a, t, d));
  }
}

const STOCK: Hex[] = ['#a85a40', '#5a7a90', '#b89a58', '#6a8a60', '#a8a098', '#8a5a70'];

/** Trade-specific interior of one unit. */
function fitOut(t: T, N: Tenant, f: Frame, s0: number, s1: number, H: number, D: number, r: Rng) {
  const L = TRADES[N.trade], g = t.g, gain = (N.lit ? 0.45 : 0.25) * (0.6 + L.emit * 0.5);
  const R = new Room(t, f, s0, s1, H, D, L.warm, gain, 0.48), { S, b, W, light } = R, { BOX } = FIT;
  R.cell = t.high ? 1 : 1.8; R.pitch = 1.8;
  const mid = (s0 + s1) / 2, near = -1.1, far = b + 1.6, on = N.lit ? 0.8 : 0.25, hi = t.high;
  const dark = N.trade === 'bar' || N.trade === 'fitness';
  R.shell(N.floor, N.wall, dark ? '#3a3836' : shadeHex(N.wall, 0.95), N.trade === 'dining' ? 'timber' : 'plaster');
  R.pools.push([mid, -D * 0.5, W * 0.4, 0.5]);
  const lamp = (k: number, c: Hex = light) => g.light(c, k * on, true);
  const shelves = (u: number, v: number, h0: number, rows: number, gap: number, d: number, k = 0.45) => {
    for (let j = 0; j < rows; j++) {
      const h = h0 + j * gap;
      S('paint', '#4a4642', 0.4); g.box(f, u, h - 0.04, d - 0.2, v, h, d + 0.05, SLAB, 1);
      goods(R, u + 0.05, h, v - 0.05, h + gap * 0.7, d, r.pick(STOCK), k * on, N.seed + j * 17 + Math.round(u));
    }
  };
  const counter = (u: number, v: number, d: number, c: Hex, m: Material = 'timber') => {
    S(m, c, 0.5); g.box(f, u, 0, d - 0.6, v, 1.0, d, SHELL, 0.9);
    S('stone', '#c8c4bc', 0.6); g.box(f, u - 0.04, 1.0, d - 0.65, v + 0.04, 1.06, d + 0.05, BOX, 1);
  };
  const pendant = (x: number, d: number, h = 2.3) => { lamp(2); g.box(f, x - 0.12, h, d - 0.12, x + 0.12, h + 0.2, d + 0.12, SHELL | F_BOTTOM, 1); g.surf('paint', '#1a1a1a'); g.rect(f, x - 0.01, h + 0.2, x + 0.01, H, d); };
  const menus = (u: number, v: number) => { for (let x = u; x < v - 0.8; x += 1.1) { S('paint', '#1a1a1a', 0.3); g.rect(f, x, 2.0, x + 1, 2.7, b + 0.1); lamp(0.7, r.pick(['#e8d8b8', '#e0b080', '#d8e0e8'])); g.rect(f, x + 0.06, 2.06, x + 0.94, 2.64, b + 0.11); g.surf('paint', '#3a2a20'); g.rect(f, x + 0.15, 2.2, x + 0.6, 2.28, b + 0.12); g.rect(f, x + 0.15, 2.4, x + 0.8, 2.48, b + 0.12); } };
  const seats = (step: number, d: number) => { for (let x = s0 + 1.2; x < s1 - 1; x += step) { FIT.table(R, x, d, 0.4, 0.4, 0.75, '#7a5a40'); FIT.chair(R, x - 0.7, d, N.seat); FIT.chair(R, x + 0.7, d, N.seat); pendant(x, d); } };
  // ceiling lights
  lamp(1.6);
  if (N.trade === 'mart' || N.trade === 'quick' || N.trade === 'bank' || N.trade === 'fitness') for (let d = -0.8; d > b + 0.4; d -= 1.6) g.box(f, s0 + 0.5, H - 0.03, d - 0.08, s1 - 0.5, H, d + 0.08, F_BOTTOM, 1);
  else for (let x = s0 + 0.9; x < s1 - 0.5; x += 1.8) for (let d = -0.8; d > b + 0.4; d -= 1.8) g.box(f, x - 0.1, H - 0.03, d - 0.1, x + 0.1, H, d + 0.1, F_BOTTOM, 1);

  switch (N.trade) {
    case 'dining':
      S('fabric', N.seat, 0.5); g.box(f, s0 + 0.3, 0, b, s1 - 0.3, 1.1, b + 0.6, SHELL | F_TOP, 0.9);
      for (let x = s0 + 1.2; x < s1 - 1; x += 2.4) { FIT.table(R, x, b + 1.1, 0.6, 0.35, 0.75); S('paint', r.pick(['#a08050', '#6a7a70', '#8a5040']), 0.7); g.rect(f, x - 0.6, 1.5, x + 0.6, 2.5, b + 0.05); }
      seats(hi ? 2.4 : 3, near);
      break;
    case 'cafe':
      counter(s0 + 0.6, mid + W * 0.15, far, '#7a5a40');
      S('metal', '#a8aaac', 0.6); g.box(f, s0 + 1, 1.06, far - 0.5, s0 + 1.9, 1.5, far - 0.1, BOX, 1);
      S('paint', '#3a302a', 0.35); g.rect(f, s0 + 0.6, 1.3, mid + W * 0.15, 2.8, b + 0.05);
      shelves(s0 + 0.7, mid + W * 0.15 - 0.1, 1.5, 3, 0.42, b + 0.3, 0.4);
      for (let x = mid + 0.8; x < s1 - 0.8; x += 2.2) { FIT.table(R, x, near, 0.35, 0.35, 0.75, '#b8b0a4'); FIT.chair(R, x - 0.65, near, N.seat); pendant(x, near, 2.1); }
      pendant(s0 + 1.5, far, 2.2);
      break;
    case 'bar':
      counter(s0 + 0.5, s1 - 0.5, far, '#3a2a22');
      lamp(1, '#ffb060'); g.rect(f, s0 + 0.6, 0.9, s1 - 0.6, 0.96, far + 0.01);
      R.backlit(s0 + 0.6, 1.2, s1 - 0.6, Math.min(H - 0.2, 2.8), b + 0.05, '#c88040', 0.35 * on);
      shelves(s0 + 0.7, s1 - 0.7, 1.4, 3, 0.45, b + 0.3, 0.35);
      for (let x = s0 + 1; x < s1 - 0.8; x += 1.1) { S('fabric', N.seat, 0.5); g.box(f, x - 0.2, 0.7, far + 0.3, x + 0.2, 0.8, far + 0.7, BOX, 1); S('paint', '#1a1a1a', 0.3); g.box(f, x - 0.03, 0, far + 0.47, x + 0.03, 0.7, far + 0.53, SHELL); }
      for (let x = s0 + 1.2; x < s1 - 1; x += 2.5) pendant(x, far, 2.2);
      break;
    case 'quick':
      counter(s0 + 0.4, s1 - 0.4, far, N.seat, 'paint'); menus(s0 + 0.5, s1 - 0.5);
      lamp(0.6, '#f0d8b0'); g.box(f, s0 + 0.8, 1.06, far - 0.5, mid, 1.4, far - 0.05, SHELL | F_TOP, 1);
      S('paint', N.board, 0.6); g.box(f, s0, 0, b, s0 + 0.05, 1.2, -0.3, SHELL, 1); g.box(f, s1 - 0.05, 0, b, s1, 1.2, -0.3, SHELL, 1);
      if (D > 4) for (let x = s0 + 1.2; x < s1 - 1; x += 2.6) { FIT.table(R, x, near, 0.4, 0.35, 0.75, '#c8c4bc'); FIT.chair(R, x + 0.7, near, N.seat); }
      break;
    case 'bakery':
      counter(s0 + 0.5, s1 - 0.5, far + 0.4, '#c8b8a0', 'paint');
      lamp(0.8, '#ffd8a0'); g.rect(f, s0 + 0.6, 1.06, s1 - 0.6, 1.5, far - 0.1);
      goods(R, s0 + 0.7, 1.1, s1 - 0.7, 1.4, far + 0.3, '#b07a40', 0.6 * on, N.seed);
      shelves(s0 + 0.6, s1 - 0.6, 1.6, 2, 0.5, b + 0.3, 0.4);
      FIT.table(R, mid, near, Math.min(1.4, W * 0.25), 0.45, 0.85, '#a88a68'); goods(R, mid - 1, 0.85, mid + 1, 1.05, near + 0.3, '#b8844a', 0.5 * on, N.seed + 5);
      break;
    case 'bank':
      S('paint', N.board, 0.6); g.rect(f, s0, 0, s1, H, b + 0.05);
      for (let x = s0 + 0.8; x < s1 - 1.2; x += 1.6) { S('paint', '#8a8e92', 0.5); g.box(f, x, 0, b + 0.05, x + 1, 1.9, b + 0.5, SHELL | F_TOP, 0.9); lamp(0.9, '#9cc8f0'); g.rect(f, x + 0.25, 1.15, x + 0.75, 1.55, b + 0.51); lamp(1.2, lum(N.board) > 120 ? N.ink : N.board); g.rect(f, x, 2.0, x + 1, 2.3, b + 0.3); }
      FIT.desk(R, mid, Math.min(1.5, W * 0.25), -D * 0.45, '#d0d0cc', '#5a5e62', 'paint');
      break;
    case 'mart':
      S('paint', '#6a6c6e', 0.4); g.rect(f, s0 + 0.2, 0, s1 - 0.2, 2.4, b + 0.05);
      shelves(s0 + 0.3, s1 - 0.3, 0.3, 5, 0.42, b + 0.3, 0.55);
      for (let x = s0 + 0.8; x < s1 - 2.6; x += 3) { S('paint', '#8a8c8e', 0.5); g.box(f, x, 0, -D * 0.5 - 0.4, x + 2.2, 1.5, -D * 0.5 - 0.2, BOX, 1); shelves(x, x + 2.2, 0.2, 3, 0.42, -D * 0.5, 0.55); }
      break;
    case 'boutique':
      for (let x = s0 + 0.6; x < s1 - 2; x += 2.6) {
        R.backlit(x, 0.3, x + 2, 2.7, b + 0.05, '#e8d8c0', 0.3 * on);
        S('paint', '#2a2a2a', 0.3); g.rect(f, x + 0.1, 1.9, x + 1.9, 1.94, b + 0.4);
        for (let q = x + 0.2; q < x + 1.7; q += hi ? 0.22 : 0.35) { S('fabric', r.pick([N.seat, '#c8c0b0', '#3a3a40', '#7a6a58']), 0.5); g.box(f, q, r.range(0.8, 1.2), b + 0.2, q + 0.16, 1.85, b + 0.55, SHELL, 1); }
      }
      for (let x = s0 + 1.2; x < s1 - 1; x += 2.8) {
        S('paint', '#d0ccc4', 0.6); g.box(f, x - 0.4, 0, near - 0.4, x + 0.4, 0.25, near + 0.4, BOX, 1);
        const q = R.P(x, 0.25, near); S('fabric', r.pick([N.seat, '#a89a88', '#4a5460']), 0.6); g.cyl(q[0], q[1], q[2], 0.24, 1.3, 6, 0.17); S('paint', '#d8d4cc', 0.6); g.blob(q[0], q[1] + 1.48, q[2], 0.11, 0.14, 0.11, 5);
      }
      break;
    case 'care':
      FIT.desk(R, mid, Math.min(1.3, W * 0.25), far, '#d4d0c8', '#8a7a6a', 'paint');
      R.backlit(mid - 1.5, 1.6, mid + 1.5, 2.7, b + 0.05, '#d8e4e0', 0.35 * on);
      FIT.sofa(R, s0 + 1.5, near - 0.3, 1, N.seat);
      if (W > 6) shelves(s1 - 2, s1 - 0.5, 0.8, 3, 0.45, b + 0.3, 0.4);
      break;
    case 'fitness':
      S('paint', '#4a5054', 0.35); g.rect(f, s0 + 0.3, 0.4, s1 - 0.3, 2.4, b + 0.05);
      lamp(1.2, N.ink); g.rect(f, s0 + 0.3, 2.6, s1 - 0.3, 2.7, b + 0.06);
      for (let x = s0 + 1; x < s1 - 0.8; x += 1.5) { S('paint', '#26282a', 0.4); g.box(f, x - 0.4, 0, near - 1.6, x + 0.4, 0.22, near + 0.3, BOX, 1); for (const o of [-0.35, 0.35]) g.box(f, x + o - 0.03, 0.2, near + 0.1, x + o + 0.03, 1.3, near + 0.18, SHELL); g.box(f, x - 0.4, 1.2, near, x + 0.4, 1.45, near + 0.25, BOX, 1); lamp(0.8, '#80c0ff'); g.rect(f, x - 0.2, 1.25, x + 0.2, 1.4, near + 0.26); }
      break;
    case 'office': case 'service': break;
    default: { const never: never = N.trade; void never; }
  }
  if (hi) {
    // skirting, a mat inside the door and side-wall fittings
    S('paint', '#2e2c2a', 0.35); g.box(f, mid - 1, 0, -1, mid + 1, 0.04, -0.1, F_TOP, 1);
    for (let d = -1.2; d > b + 1; d -= 1.8) { S('paint', N.seat, 0.6); g.box(f, s0, 1.3, d - 0.5, s0 + 0.06, 2.3, d + 0.5, SHELL | F_BACK, 1); g.box(f, s1 - 0.06, 1.3, d - 0.5, s1, 2.3, d + 0.5, SHELL | F_BACK, 1); }
  }
  R.bake();
}

/** A clipped hedge with a soft, uneven crown, cheap enough for long frontages. */
export function hedge(g: Sink, f: Frame, s0: number, s1: number, h: number, d: number, tall: number, w: number, r: Rng) {
  const n = Math.max(1, Math.round((s1 - s0) / 0.9)), st = (s1 - s0) / n, i0 = r.int(0, 2);
  g.surf({ mat: 'foliage', color: LEAF[i0 + 1], ao: 0.95 });
  const prof: [number, number, number, number][] = [[1, 0, 0.1, 0.6], [0.95, 0.7, 0.5, 0.9], [0.4, 1, 0.95, 1], [-0.4, 1, 0.95, 1], [-0.95, 0.7, 0.5, 0.9], [-1, 0, 0.1, 0.6]];
  const base = g.vertexCount;
  for (let i = 0; i <= n; i++) {
    const k = r.range(0.85, 1.12), s = s0 + i * st;
    g.color(LEAF[i0 + (i % 3 === 0 ? 2 : 1)]);
    for (const [o, y, up, ao] of prof) {
      const q = at(f, s, h + y * tall * k, d + o * w * 0.5 * (0.9 + k * 0.1)), side = Math.sign(o) * (1 - up * 0.8);
      g.vtx(q[0], q[1], q[2], f.nx * side, up, f.nz * side, s, y * tall + o * w * 0.5, ao);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) { const a = base + i * 6 + j, c = a + 6; g.tri(a, c, c + 1); g.tri(a, c + 1, a + 1); }
  for (const [s, flip] of [[s0, false], [s1, true]] as [number, boolean][]) {
    const A = at(f, s, h, d + w * 0.5), B = at(f, s, h, d - w * 0.5), C = at(f, s, h + tall * 0.8, d - w * 0.4), E = at(f, s, h + tall * 0.8, d + w * 0.4);
    if (flip) g.quad(A, B, C, E); else g.quad(B, A, E, C);
  }
}

/** Planted troughs along the outer edge of an arcade, between the columns. */
export function arcadeHedges(t: T, f: Frame, e: Edge, keep: number[]) {
  const g = t.g, r = new Rng(hashStr(t.ctx.b.id) + e.i), k = Math.max(1, Math.round(e.len / 9)), w = e.len / k;
  const G = t.sv?.ground;
  if ((G ? !G.hedges : (t.seed >>> 9) % 3 === 0) || e.len < 14) return;
  for (let i = 0; i < k; i++) {
    const a = i * w + 1.6, c = (i + 1) * w - 1.6, m = (a + c) / 2;
    if (c - a < 2.5 || keep.some((q) => Math.abs(q - m) < 9) || (r.chance(0.25) && !G)) continue;
    g.surf({ scan: 'granite', color: '#5e5c5a' }); g.box(f, a, 0, -1.2, c, 0.45, -0.4, ALL5 | F_BACK, 0.85);
    hedge(g, f, a + 0.05, c - 0.05, 0.42, -0.8, 0.6, 0.75, r);
    if (t.high) closeOnly(t.ctx, () => { const q = new Rng(i + e.i * 7); for (let x = a + 0.6; x < c - 0.4; x += 1.3) { const p = at(f, x, 0.8, -0.8); tuft(g, p[0], p[1], p[2], 0.4, 0.8, q, 6); } });
  }
}

/** Whether an edge is seen from a race route. */
export function facesRoute(e: Edge, cap = 160) {
  const x = (e.a[0] + e.b[0]) / 2, z = (e.a[1] + e.b[1]) / 2, q = nearestRoute(x, z, cap);
  return q.d < cap && ((q.x - x) * e.n[0] + (q.z - z) * e.n[1]) / (q.d || 1) > -0.1;
}
