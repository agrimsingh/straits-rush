/** Who rides on each boat, where they sit or stand and what they do. Node-safe. */
import type { Person } from '../pedfit/format';
import { choose, headingOf, pick, rnd } from '../pedfit/scenes';
import { RAIL, ride, SILL, type RideName } from './acts';

export type Hull = 'bumboat' | 'catamaran';
/** A figure baked into the stock hull. */
export interface Stock { x: number; y: number; z: number; occ: number; crew: boolean }

export interface Rider {
  key: number; body: number; act: RideName; flip: boolean;
  /** Floor point under the hips in boat space, and heading. */
  x: number; y: number; z: number; yaw: number;
  /** Height of the seat above `y`, 0 when standing. */
  seat: number;
  scale: number; clock: number; pace: number;
  dye: [number, number, number, number]; gain: number; tint: number;
  crew: boolean;
  /** Under the roof. */
  inside: boolean;
  /** Drawn first when the budget runs short. */
  rank: number;
}

export interface Mix {
  /** Share of the cabin seats taken. */
  fill: number;
  /** People standing on the open deck. */
  deck: number;
  /** Share of passengers photographing, pointing or waving. */
  lively: number;
  /** How far cabin passengers sit above the bench. */
  lift: number;
  /** Share of plain tops given a colour. */
  colour: number;
}

const CAB0 = -5, BAY = 8.9 / 7;
interface Layout {
  deck: number; seat: number; rows: number[]; cols: [number, number]; sill: number;
  helm: { x: number; y: number; z: number; seat: number };
  /** Open deck: floor, and the rails people stand at. */
  open: number;
  benches: [number, number][];
  rails: { x: number; z: number; nx: number; nz: number }[];
  middle: [number, number][];
  hand: [number, number, number];
}
const LAYOUT: Record<Hull, Layout> = {
  // Mirrors world/traffic/marine/boat.ts and catamaran.ts.
  bumboat: {
    deck: 0.4, seat: 0.45, rows: [1, 2, 3, 4, 5, 6].map((i) => CAB0 + (i + 0.55) * BAY), cols: [0.72, 1.3], sill: 1.74,
    helm: { x: 0.93, y: 0.4, z: -4.15, seat: 0.5 },
    open: 0.72, benches: [[1.35, 5.6], [-1.35, 5.3], [1.35, 4.7]],
    rails: [{ x: -0.45, z: 6.6, nx: 0, nz: 1 }, { x: 0.45, z: 6.6, nx: 0, nz: 1 }],
    middle: [[-0.25, 5.35], [0.3, 4.85], [-0.2, 4.75]],
    hand: [-0.85, 4.38, Math.PI / 2],
  },
  catamaran: {
    deck: 0.62, seat: 0.46, rows: [0, 1, 2, 3, 4, 5].map((i) => -2.6 + i * 1.15), cols: [0.7, 1.25], sill: 0,
    helm: { x: -0.95, y: 0.72, z: -3.75, seat: 0.55 },
    open: 0.62, benches: [],
    rails: [{ x: 1.87, z: 5.2, nx: 1, nz: 0 }, { x: -1.87, z: 5.4, nx: -1, nz: 0 }, { x: 0.5, z: 6.4, nx: 0, nz: 1 }, { x: 1.87, z: -4.6, nx: 1, nz: 0 }, { x: -0.6, z: 6.4, nx: 0, nz: 1 }],
    middle: [[0.6, 5.0], [-0.5, 5.3], [0.9, -4.75]],
    hand: [0.1, 4.6, Math.PI],
  },
};

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const rgb = (c: number) => [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)];
const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const chroma = (c: number) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return (Math.max(r, g, b) - Math.min(r, g, b)) / 255; };

// Holiday clothes seen on the river: plenty of white and pale blue, some red, navy and mustard.
const DYES = [0xd0cec8, 0xcfc6b4, 0x8fa8c4, 0x6f93b8, 0x3f5f88, 0x2c3a58, 0xa83c3c, 0xc0605a, 0xc98a94, 0xc8a040, 0x4f7a6a, 0x5a8a8c, 0x7a6a90, 0xc07a50];
const BAGS = [0x2a2b2d, 0x3c3f44, 0x2f3848, 0x7a6248, 0x8a3b38, 0x4d5d6e, 0xa89878];
/** Crew shirts follow the stock tint of each boat: mustard, white or navy. */
const crewShirt = (seed: number) => { const k = (seed * 5.77) % 1; return k < 0.55 ? 0xd8b020 : k < 0.8 ? 0xd0d0cc : 0x34486a; };

function dye(p: Person, hex: number, keep: boolean): [number, number, number, number] {
  const lb = Math.max(lum(p.topLin), 0.01), want = rgb(hex), lw = Math.max(lum(want), 0.01);
  const target = keep ? Math.min(0.6, lw) : Math.min(lb * (lb < 0.08 ? 3 : 1.6), Math.max(lb * 0.3, lw));
  const k = target / lw, mute = (c: number) => (lw + (c - lw) * (keep ? 0.9 : 0.75)) * k;
  return [mute(want[0]!), mute(want[1]!), mute(want[2]!), 0.92];
}

export interface Cast { guests: number[]; crew: number[]; weight: number[] }
export function castOf(people: readonly Person[]): Cast {
  const guests: number[] = [], crew: number[] = [];
  const weight = people.map((p, i) => {
    if (p.kind === 'staff' || p.kind === 'kit') return 0;
    // Crew: men in short sleeves and long dark trousers, with a plain top light enough to dye.
    if (p.sex === 'm' && p.kind !== 'senior' && p.legs > 0.85 && p.plain >= 0.9 && !p.extras.includes('pack') && p.group !== 'visit' && lum(p.topLin) > 0.12 && lum(rgb(p.bottom)) < 0.12) crew.push(i);
    guests.push(i);
    return (p.kind === 'office' ? 0.35 : p.kind === 'senior' ? 0.7 : 1) * (p.group === 'visit' ? 2.2 : 1);
  });
  if (!crew.length) people.forEach((p, i) => { if (p.sex === 'm' && p.hem <= 0) crew.push(i); });
  if (!crew.length) crew.push(0);
  if (!guests.length) guests.push(...people.map((_, i) => i));
  return { guests, crew, weight };
}

type Odds = [RideName, number][];

/** Everyone aboard one boat. `load` is the stock occupancy, 0.6 to about 1. */
export function planBoat(hull: Hull, seed: number, load: number, stock: readonly Stock[], people: readonly Person[], cast: Cast, mix: Mix, moored = false): Rider[] {
  const L = LAYOUT[hull], id = Math.floor(seed * 16777216) ^ (hull === 'catamaran' ? 0x5bd1e995 : 0);
  let n = 0, stream = id;
  const u = () => rnd(stream, ++n);
  /** Each place draws from a stream of its own, so that filling one more seat leaves the others as they are. */
  const from = (k: number) => { stream = (id ^ Math.imul(k + 1, 0x27d4eb2d)) | 0; n = 0; };
  const out: Rider[] = [], used = new Set<number>();
  const busy = Math.min(1, Math.max(0, (load - 0.6) / 0.4));

  const guest = (seated: boolean, sex?: 'm' | 'f', group?: string) => {
    let best = cast.guests[0]!, top = -1;
    const salt = Math.floor(u() * 1e9);
    for (const i of cast.guests) {
      const p = people[i]!;
      let w = cast.weight[i]! || 0.1;
      if (used.has(i)) w *= 0.02;
      if (seated && p.hem > 0) w *= 0.08;
      if (seated && p.extras.includes('pack')) w *= 0.15;
      if (sex && p.sex !== sex) w *= 0.1;
      if (group && p.group === group) w *= 2.5;
      // Weighted draw without replacement.
      const k = Math.pow(rnd(salt, i), 1 / w);
      if (k > top) { top = k; best = i; }
    }
    used.add(best);
    return best;
  };
  const add = (body: number, act: RideName, flip: boolean, x: number, y: number, z: number, yaw: number, seat: number, o: Partial<Rider> = {}) => {
    const p = people[body]!, a = ride(act), key = (id + out.length * 7919) | 0;
    const crew = !!o.crew;
    const plain = p.plain >= 0.9, grey = chroma(p.top) < 0.1;
    const d: Rider['dye'] = crew ? (plain ? dye(p, crewShirt(seed), true) : [0, 0, 0, 0]) : plain && u() < mix.colour * (grey ? 1.3 : 0.4) ? dye(p, pick(u(), DYES), false) : [0, 0, 0, 0];
    const scale = a.fitted ? 1 : Math.min(1.04, Math.max(0.93, p.h / 1.7 * 0.5 + 0.5));
    const r: Rider = { key, body, act, flip, x, y, z, yaw, seat, scale, clock: u() * 30, pace: a.sync ? 1 : 0.85 + 0.3 * u(), dye: d, gain: 0.94 + 0.12 * u(), tint: pick(u(), BAGS), crew, inside: false, rank: 0, ...o };
    out.push(r);
    return r;
  };

  const crewBody = pick(u(), cast.crew); used.add(crewBody);
  add(crewBody, 'helm', false, L.helm.x, L.helm.y, L.helm.z, 0, L.helm.seat, { crew: true, inside: true, rank: -1 });

  // ---- cabin
  const was = (x: number, z: number) => stock.some((s) => !s.crew && s.occ <= load && Math.abs(s.x - x) < 0.2 && Math.abs(s.z - z) < 0.2);
  const fill = Math.min(1, mix.fill * (0.7 + 0.35 * busy) * (0.8 + 0.4 * u()) * (moored ? 0.7 : 1));
  const lv = mix.lively, lift = hull === 'bumboat' ? mix.lift : 0;
  const window: Odds = [['watch', 2.6], ['sill', L.sill ? 3 : 0], ['easy', 1.2], ['upright', 0.8], ['slouch', 1.2], ['peer', 1], ['bag', 1], ['cross', 0.6], ['phone', 0.8], ['ahead', 1.2], ['fan', 0.4],
    ['photo', 1.8 * lv], ['photoUp', 1.1 * lv], ['point', 0.9 * lv], ['selfie', 0.5 * lv], ['wave', 0.3 * lv]];
  const aisle: Odds = [['watch', 2], ['easy', 1.2], ['upright', 0.8], ['slouch', 1.2], ['peer', 1.6], ['turnBack', 0.8], ['bag', 1.2], ['lean', 0.8], ['phone', 1], ['scroll', 0.7], ['ahead', 1.8], ['fan', 0.4], ['drink', 0.4],
    ['photo', 1.1 * lv], ['photoUp', 0.9 * lv], ['point', 0.9 * lv]];
  const recent: RideName[] = [];
  const act = (o: Odds, body: number, again = 0.25) => {
    const p = people[body]!;
    const a = choose(u(), o.map(([k, w]): [RideName, number] => [k, w * (recent.includes(k) ? again : 1) * (k === 'bag' && p.sex === 'm' ? 0.4 : 1) * (k === 'selfie' && p.kind === 'senior' ? 0.1 : 1)]));
    recent.push(a); if (recent.length > 4) recent.shift();
    return a;
  };
  let place = 0;
  for (const z of L.rows) for (const s of [-1, 1]) {
    from(++place);
    const xo = s * L.cols[1], xi = s * L.cols[0];
    // Window seats go first, and most people come in pairs.
    const o = was(xo, z) || u() < Math.min(0.97, fill * 1.35);
    const i = was(xi, z) || u() < (o ? fill * 0.95 : fill * 0.2);
    const left = s < 0, pair = o && i && u() < 0.85, talk = pair && u() < 0.3, clock = u() * 30, first = u() < 0.5;
    let mate = -1;
    for (const [on, x, outer] of [[o, xo, true], [i, xi, false]] as const) {
      if (!on) continue;
      const m = mate >= 0 && pair ? people[mate]! : null;
      const body = guest(true, m ? (m.sex === 'm' ? 'f' : 'm') : undefined, m?.group);
      mate = body;
      let a: RideName, flip = left;
      if (talk) { a = outer === first ? 'chat' : 'listen'; flip = outer ? !left : left; }
      else { a = act(outer ? window : aisle, body); if (a === 'selfie') flip = false; if (!ride(a).sided && a !== 'selfie') flip = u() < 0.5; }
      const r = ride(a);
      let px = x + (u() - 0.5) * 0.06, pz = z + 0.04, yaw = (u() - 0.5) * 0.2;
      if (r.fitted) { px = s * (L.sill - SILL.x); pz = z; yaw = 0; }
      else if (r.sided) yaw = -s * (0.05 + 0.25 * u());
      else if (a === 'selfie') yaw = s * 0.5;
      add(body, a, flip, px, L.deck + lift, pz, yaw, L.seat, { inside: true, rank: (outer ? 0 : 2) + u(), ...(talk ? { clock } : {}) });
    }
  }

  // ---- open deck
  from(100); recent.length = 0;
  const want = Math.round(mix.deck * (0.6 + 0.7 * busy) * (0.7 + 0.6 * u()) * (moored ? 0.5 : 1));
  const had = stock.filter((s) => !s.crew && s.occ <= load && s.z > 3.9).length;
  let left = Math.max(want, had);
  const rails: Odds = [['rail', 2], ['railLean', 1.6], ['handRail', 0.8], ['railPhoto', 1.8 * lv], ['railShade', 0.6]];
  const free: Odds = [['view', 2 * lv], ['viewHigh', 0.8 * lv], ['pointUp', 1.2 * lv], ['follow', 0.8], ['gaze', 1], ['gazeFold', 1]];
  const atRail = (R: Layout['rails'][number], a: RideName, flip: boolean, body: number, along = 0) => {
    const f = RAIL.f;
    return add(body, a, flip, R.x - R.nx * f - R.nz * along, L.open, R.z - R.nz * f + R.nx * along, headingOf(R.nx, R.nz), 0, { inside: false, rank: -0.5 + u() * 0.3 });
  };
  const order = L.rails.map((r) => [u(), r] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
  const nRail = Math.min(order.length, hull === 'bumboat' ? Math.min(left, u() < 0.55 ? 1 : 2) : Math.ceil(left * 0.7));
  const chatting = hull === 'bumboat' && nRail === 2 && u() < 0.4;
  for (let k = 0; k < nRail; k++, left--) {
    const R = order[k]!, body = guest(false);
    // Facing aft, the body's right hand points to -x.
    if (chatting) atRail(R, 'railChat', R.x < 0, body);
    else atRail(R, act(rails, body, 0.02), u() < 0.5, body, hull === 'catamaran' ? (u() - 0.5) * 0.5 : nRail === 1 ? (u() - 0.5) * 0.3 : 0);
  }
  const bench: Odds = [['watch', 1], ['easy', 1.5], ['lean', 1], ['cross', 0.8], ['bag', 0.8], ['phone', 0.8], ['drink', 0.5], ['photo', lv], ['photoUp', 0.6 * lv]];
  let b = 0, m = 0;
  const spots = L.benches.map((q) => [u(), q] as const).sort((p, q) => p[0] - q[0]).map((q) => q[1]);
  if (left >= 2 && hull === 'bumboat' && u() < 0.35 * lv && nRail < 2) {
    // A selfie with the wake behind.
    const clock = u() * 30, lead = guest(false, 'f'), join = guest(false, 'm', people[lead]!.group);
    add(lead, 'selfieLead', false, 0.3, L.open, 5.3, 0.3, 0, { inside: false, clock, rank: -0.4 });
    add(join, u() < 0.5 ? 'selfieJoin' : 'selfieCalm', false, -0.25, L.open, 5.45, 0.1, 0, { inside: false, clock, rank: -0.4 });
    left -= 2; m = 2;
  }
  const room = Math.min(2, L.middle.length);
  while (left > 0 && (b < spots.length || m < room)) {
    const sit = b < spots.length && (m >= room || u() < 0.55);
    const body = guest(sit);
    if (sit) {
      const [x, z] = spots[b++]!, s = Math.sign(x), a = act(bench, body, 0.05);
      add(body, a, u() < 0.5, x, L.open, z + (u() - 0.5) * 0.15, (s * Math.PI) / 2 + (u() - 0.5) * 0.4, 0.42, { inside: false, rank: u() });
    } else {
      const [x, z] = L.middle[m++]!, a = act(free, body, 0.02), s = u() < 0.5 ? -1 : 1;
      add(body, a, u() < 0.5, x, L.open, z, headingOf(s, (u() - 0.3) * 1.2), 0, { inside: false, rank: -0.3 + u() * 0.3 });
    }
    left--;
  }
  // A second hand on some boats.
  if (!moored && u() < 0.4) {
    const others = cast.crew.filter((i) => i !== crewBody);
    add(others.length ? pick(u(), others) : crewBody, 'deckhand', u() < 0.5, L.hand[0], L.open, L.hand[1], L.hand[2] + (u() - 0.5), 0, { crew: true, inside: false, rank: 0.5 });
  }
  return out.sort((p, q) => p.rank - q.rank);
}
