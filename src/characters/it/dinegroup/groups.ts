/** Gathers diners into table groups and gives each table a scene: who does what, and what stands between them. */
import { hash32 } from '../../../world/crowds/people/looks';
import { eats, retint, type Act, type Body, type Menu, type Place as Meal, type Prop, type V3 } from '../dinefit/data';
import type { Directed } from '../dinefit/seam';
import type { TableDef } from './venues';

/** Seconds of the loop everyone at one table shares. */
export const LOOP = 12;

export type Part = 'lead' | 'reply' | 'listen' | 'share' | 'eat' | 'host';
export interface Found { x: number; z: number; h: number; uid: number; seed: number; /** Body dinefit chose. */ k: number; senior: boolean; /** Where their meal lies. */ mx: number; mz: number; top: number; /** Terrace seat. */ at?: number; /** The venue left food here. */ set?: boolean }
export interface Diner extends Found, Directed {
  extra: boolean; part: Part; act: Act; /** The shader moves this body's arm. */ ik: boolean;
  /** The remaining angle to each person this diner attends to. */ toA: number; toB: number; toS: number;
  slot: number; r: number; /** Shirt tint for a body worn nearby. */ tint?: V3;
  /** The shared dish this diner helps themselves from, and the neighbour's plate they may serve. */ from: V3 | null; give: V3 | null;
}
export interface Stand { x: number; z: number; h: number; uid: number; seed: number; move: string; apron: number }
/** A modelled prop `k`, or with `f` one of dinefit's dishes. */
export interface Item { k: string; f?: number; x: number; y: number; z: number; h: number; s: number }
export interface Group { key: number; x: number; y: number; z: number; r: number; top: number; seat: number; zone: number; flags: number; style: number; scene: string; phase: number; lively: number; vary?: number; toast: boolean; diners: Diner[]; stands: Stand[]; items: Item[] }
export interface Tune {
  fill: number; empty: number; serve: number; visit: number; share: number; props: number; carry: number; gain: number;
  /** Strength of the interaction. */ act: number; /** Share of diners recast for their part. */ recast: number; size: number;
  /** Metres kept between people standing at tables. */ gap: number; /** Triangles granted to dinefit for the people added. */ extra: number;
  /** Share of empty terrace tables that open. */ open: number;
  /** Dress detailed characters as staff, and how wide their aprons sit. */ crew: number; fit: number;
  /** Share of the hall's foot traffic shown, and of its walkers. */ bustle: number; walk: number;
  /** Metres around the eye kept free of added diners and of added people on foot. */ keep: number; room: number;
  /** Share of tables left empty that hold a meal or a drink. */ left: number;
  /** How far apart people at one table sit and gesture. */ vary: number;
}

const BASE: Tune = { fill: 0.85, empty: 0.75, serve: 0.6, visit: 0.15, share: 1, props: 1.2, carry: 0.45, gain: 1, act: 1, recast: 0.4, size: 1, gap: 4.2, extra: 25000, open: 0.45, crew: 1, fit: 1.12, bustle: 0.4, walk: 1.2, keep: 1.7, room: 4.2, left: 0.7, vary: 1 };
export const TUNES: Record<string, Tune> = {
  a: BASE,
  b: { ...BASE, fill: 0.75, empty: 0.6, visit: 0.1, carry: 0.4, extra: 20000, open: 0.4, bustle: 0.3, walk: 1, keep: 2.1, room: 4.4, vary: 0.6, act: 0.85 },
  c: { ...BASE, fill: 0.95, empty: 0.9, visit: 0.25, props: 1.3, carry: 0.6, gap: 3.8, extra: 30000, open: 0.6, bustle: 0.6, walk: 1.5, keep: 1.5, room: 4, left: 1, vary: 1.2, act: 1.15, recast: 0.55 },
};

export const rnd = (k: number, s: number) => hash32(Math.imul(k, 0x9e3779b1) ^ Math.imul(s + 1, 0x85ebca6b)) / 4294967296;
export const keyOf = (x: number, z: number) => hash32((Math.round(x * 4) * 73856093) ^ (Math.round(z * 4) * 19349663));
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const head = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const pick = <T,>(a: readonly T[], u: number) => a[Math.floor(u * a.length) % a.length]!;
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

type Wants = Partial<Record<Act, number>>;
/** `mid`: what stands in the middle; '@menu' is one of dinefit's dishes. `plate`: what each diner has in front. */
interface Scene { mid: string[]; more: string[]; parts: Part[]; wants: Wants; lively: number; plate: 'own' | 'side' | 'drink' }
const EAT: Wants = { scoop: 2 };
const SCENES: Record<string, Scene> = {
  feast: { mid: ['@feast', '@feast', 'clay1', '@feast', 'pot1', '@share'], more: ['@share', '@side', '@feast', 'pot', '@bottles', '@side'], parts: ['share', 'lead', 'reply', 'share', 'share', 'listen'], wants: { scoop: 3, chat: 1.2, sip: 0.5 }, lively: 0.8, plate: 'side' },
  dimsum: { mid: ['steamer1', 'steamer2'], more: ['steamer0', 'pot', '@side', 'steamer0'], parts: ['share', 'lead', 'reply', 'listen'], wants: { ...EAT, chat: 1.6, sip: 0.8 }, lively: 1, plate: 'side' },
  chat: { mid: ['@share', 'snacks1', '@feast', 'pot'], more: ['@drink', '@side', '@drink', 'sweet'], parts: ['lead', 'reply', 'listen', 'listen', 'eat'], wants: { chat: 3, sip: 1.8, scoop: 1.4 }, lively: 1.1, plate: 'own' },
  drinks: { mid: ['bucket', '@bottles', 'bucket'], more: ['@share', '@side', '@bottles', '@drink'], parts: ['lead', 'reply', 'listen', 'listen'], wants: { sip: 5, chat: 2, scoop: 0.8 }, lively: 1.2, plate: 'drink' },
  satay: { mid: ['satay1', '@satay'], more: ['@share', '@bottles', '@bottles', '@side'], parts: ['lead', 'share', 'reply', 'share'], wants: { ...EAT, sip: 1.5, chat: 1.2 }, lively: 1, plate: 'side' },
  quick: { mid: ['@extra', '@extra', 'caddy'], more: [], parts: ['eat', 'eat', 'lead', 'reply'], wants: { ...EAT, bowl: 2.2, phone: 0.6 }, lively: 0.4, plate: 'own' },
};
const SOLO: Scene = { mid: [], more: [], parts: ['eat'], wants: { ...EAT, bowl: 1.8, phone: 0.8 }, lively: 0, plate: 'own' };
const PART: Record<Part, Wants> = {
  lead: { chat: 3, sip: 1.5, scoop: 1.3 },
  reply: { chat: 2.5, sip: 1.5, scoop: 1.3 },
  listen: { chat: 1.5, sip: 1.4, scoop: 1.4 },
  share: { scoop: 4 },
  eat: { scoop: 2, bowl: 2, phone: 0.5 },
  host: { chat: 2, sip: 1.5, scoop: 1.6 },
};
const POOLS: Record<string, string[]> = {
  'lau-pa-sat': ['feast', 'satay', 'drinks', 'feast', 'chat', 'satay', 'quick', 'dimsum'],
  maxwell: ['feast', 'quick', 'chat', 'dimsum', 'feast', 'quick', 'chat'],
  'chinatown-complex': ['feast', 'quick', 'chat', 'dimsum', 'quick', 'feast'],
  terrace: ['drinks', 'feast', 'chat', 'feast', 'drinks', 'feast'],
  '': ['feast', 'chat', 'drinks', 'quick', 'satay'],
};
/** Footprint and food height of the modelled centrepieces. */
const FOOT: Record<string, [number, number]> = { clay1: [0.13, 0.14], pot1: [0.15, 0.15], steamer0: [0.1, 0.07], steamer1: [0.11, 0.13], steamer2: [0.11, 0.19], pot: [0.09, 0.1], snacks1: [0.13, 0.06], sweet: [0.08, 0.08], bucket: [0.12, 0.25], satay1: [0.15, 0.06], caddy: [0.09, 0.2] };
const DISH: Record<Menu, number> = { hawker: 0.2, satay: 0.2, dine: 0.15, share: 0.13, side: 0.115, feast: 0.16, drink: 0.07, extra: 0.1, street: 0.16, cafe: 0.15 };

export const diner = (f: Found, extra = false): Diner => ({ ...f, extra, part: 'eat', body: f.k, act: 'scoop', ik: false, turn: 0, toA: 0, toB: 0, toS: 0, slot: 0, r: 0, from: null, give: null });

/** Ids of added diners. The lowest ids from 0x70000000 belong to people at bus stops. */
const guestUid = (h: number) => { const u = h & 0xffffff; return (u < 0x10000 ? 0x73000000 : 0x70000000) + u; };

/** Fill free seats of a known table. */
export function cast(t: TableDef, found: (Found | null)[], T: Tune, eye?: { x: number; z: number }): Diner[] {
  const key = keyOf(t.x, t.z), n = found.filter(Boolean).length, out: Diner[] = [];
  const terrace = t.seats[0]?.at !== undefined;
  const open = n ? T.fill > 0 : rnd(key, 1) < (terrace ? (T.empty > 0 ? T.open : 0) : T.empty);
  // The fitted bodies hold up best a couple of steps away.
  const far = (s: { x: number; z: number }) => (eye && T.keep > 0 ? Math.hypot(s.x - eye.x, s.z - eye.z) : 99);
  const close = far(t) < 5, spare: number[] = [];
  const add = (k: number) => { const s = t.seats[k]!; out.push(diner({ x: s.x, z: s.z, h: s.h, uid: guestUid(hash32(key + k)), seed: hash32(key * 7 + k), k: -1, senior: rnd(key, 30 + k) < 0.15, mx: s.mx, mz: s.mz, top: s.top, at: s.at, set: s.set }, true)); };
  // The seat nearest the eye stays free when the rest make a group, so the table can be seen.
  let back = -1;
  if (close && !terrace && far(t) < 3.6 && t.seats.filter((s, k) => found[k] || ((s.free || s.own) && far(s) >= T.keep)).length >= 4) {
    t.seats.forEach((s, k) => { if (back < 0 || far(s) < far(t.seats[back]!)) back = k; });
    if (found[back] || far(t.seats[back]!) > 2.6) back = -1;
  }
  t.seats.forEach((s, k) => {
    const f = found[k];
    if (f) { out.push(diner(f)); return; }
    if (!open || !(s.free || s.own) || far(s) < T.keep || k === back) return;
    // A table that opens at all gets company.
    if (rnd(key, 10 + k) < (n ? T.fill : terrace ? 0.8 : Math.min(0.8, T.empty))) add(k); else spare.push(k);
  });
  if (close && open && !n && out.length < 2) {
    while (out.length < 2 && spare.length) add(spare.pop()!);
    if (out.length < 2) return [];
  }
  return out;
}

/** Keeps repeated bodies apart while casting, and hands out dinefit's dishes. */
export class Casting {
  private at: number[][];
  private menu = new Map<string, number[]>();
  eye: { x: number; z: number } | null = null;
  /** Bodies settled in the foreground. */ claims = new Set<number>();
  /** Bodies cast in the foreground. */ private shown: Body[] = [];
  constructor(readonly bodies: Body[], readonly kept = new Map<number, number>(), readonly props: Prop[] = []) {
    this.at = bodies.map(() => []);
    props.forEach((p, i) => { const l = this.menu.get(p.kind); if (l) l.push(i); else this.menu.set(p.kind, [i]); });
  }
  /** Distance to the nearest other wearer of body k; anyone else in the foreground counts as close. */
  apart(k: number, x: number, z: number) {
    let m = 99; const l = this.at[k]!, E = this.eye, mine = !!E && Math.hypot(x - E.x, z - E.z) < 9;
    for (let i = 0; i < l.length; i += 2) {
      let d = Math.hypot(l[i]! - x, l[i + 1]! - z);
      if (d <= 0.01) continue;
      if (mine && Math.hypot(l[i]! - E!.x, l[i + 1]! - E!.z) < 9) d = Math.min(d, 1);
      if (d < m) m = d;
    }
    return m;
  }
  drop(k: number, x: number, z: number) { const l = this.at[k]!; for (let i = l.length - 2; i >= 0; i -= 2) if (l[i] === x && l[i + 1] === z) l.splice(i, 2); }
  add(k: number, x: number, z: number) { this.at[k]!.push(x, z); }
  dish(m: string, u: number) {
    // In dinefit's order the last shared platter is satay and the second extra a pair of bottles.
    const l = this.menu.get(m === 'satay' ? 'share' : m === 'bottles' ? 'extra' : m);
    if (!l?.length) return -1;
    return m === 'satay' ? l[l.length - 1]! : m === 'bottles' ? l[1 % l.length]! : pick(l, u);
  }
  choose(d: Diner, a: Wants, b: Wants, mates: Diner[] = []) {
    let best = 0, top = -Infinity;
    const front = !!this.eye && Math.hypot(d.x - this.eye.x, d.z - this.eye.z) < 6;
    this.bodies.forEach((B, k) => {
      const w = ((a[B.act] ?? 0.1) * 0.7 + (b[B.act] ?? 0.1)) * (B.rare ?? 1) * (B.senior === d.senior ? 1 : d.senior ? 0.25 : 0.35);
      let clash = 0;
      if (B.shirt) for (const m of mates) { const o = m !== d ? this.bodies[m.body]?.shirt : undefined; if (o) clash += (front ? 3 : 1) * Math.max(0, 1 - (Math.abs(o[0] - B.shirt[0]) + Math.abs(o[1] - B.shirt[1]) + Math.abs(o[2] - B.shirt[2])) / 0.4); }
      for (const m of mates) { const o = m !== d ? this.bodies[m.body] : undefined; if (o) clash += (o.sex === B.sex ? (front ? 1 : 0.35) : 0) + (o.act === B.act && B.act !== 'scoop' && B.act !== 'sip' ? 0.8 : 0); }
      let near = 0;
      if (front) {
        // dinefit marks its plainer and paler bodies rare.
        near = ((B.rare ?? 1) < 0.7 ? -2 : 0) - (B.shirt && B.shirt[0] + B.shirt[1] + B.shirt[2] > 2 ? 0.8 : 0) - (B.act === 'phone' ? 3 : 0);
        for (const o of this.shown) {
          if (o.act === B.act && !eats(B.act)) near -= 1.5;
          if (o.sex === B.sex) near -= 0.5;
          if (o.shirt && B.shirt && Math.abs(o.shirt[0] - B.shirt[0]) + Math.abs(o.shirt[1] - B.shirt[1]) + Math.abs(o.shirt[2] - B.shirt[2]) < 0.3) near -= 2;
        }
      }
      const s = near - clash + Math.log(w) - Math.log(-Math.log(Math.max(1e-6, rnd(d.seed, 100 + k)))) - Math.max(0, 10 - this.apart(k, d.x, d.z)) * 2 + (k === d.k ? 0.8 : 0);
      if (s > top) { top = s; best = k; }
    });
    if (front) this.shown.push(this.bodies[best]!);
    return best;
  }
}

const SIDES = [1, -1, 1.4, -1.4, 0.8, -0.8].map((s) => [s, 0] as const), SIDES_LONG = [[1, 0], [-1, 0]] as const;
/** Terraces are tight, so try more spots. */
const SIDES_OUT = [-0.15, 0, 0.2].flatMap((m) => [1, -1, 1.2, -1.2, 1.4, -1.4, 0.8, -0.8, 1.7, -1.7].map((s) => [s, m] as const));

const serveShare = (T: Tune, outdoor: boolean) => Math.min(1, T.serve * (outdoor ? 1.5 : 1));

/** Tables of a venue that may have someone standing at them, spaced apart the same way wherever the camera is. */
export function served(tables: TableDef[], T: Tune, outdoor: boolean) {
  const most = serveShare(T, outdoor) + (outdoor ? 0 : T.visit), out = new Set<TableDef>(), kept: TableDef[] = [];
  const all = tables.map((t) => ({ t, r: rnd(keyOf(t.x, t.z), 6) })).filter((e) => e.r < most).sort((a, b) => a.r - b.r);
  for (const { t } of all) if (!kept.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < T.gap)) { kept.push(t); out.add(t); }
  return out;
}

export interface Place { venue: string; menu: Menu; round: boolean; outdoor: boolean; busy?: boolean; room: number; long?: number; ax?: number; /** The table is known only from its diners. */ guessed?: boolean; /** dinefit lays this guessed table itself. */ known?: boolean; /** Someone stands here whatever the roll. */ must?: boolean }

export function stage(g: Group, T: Tune, P: Place, C: Casting, clear: (x: number, z: number) => boolean) {
  const K = g.key, D = g.diners, n = D.length, u = (s: number) => rnd(K, s);
  D.sort((a, b) => Math.atan2(a.x - g.x, a.z - g.z) - Math.atan2(b.x - g.x, b.z - g.z));
  g.phase = u(2);
  g.scene = n < 2 ? 'solo' : u(3) > T.share ? 'quick' : pick(POOLS[P.outdoor ? 'terrace' : P.venue] ?? POOLS['']!, u(4));
  const S = SCENES[g.scene] ?? SOLO, o = Math.floor(u(5) * n), shared = n > 1 && g.scene !== 'quick';
  g.lively = S.lively; g.vary = T.vary;

  // Someone standing at the table, in a gap between seats.
  let host: Diner | null = null, stand: Stand | null = null;
  const sv = serveShare(T, P.outdoor), vs = P.outdoor ? 0 : T.visit, roll = P.must && sv + vs > 0 ? u(6) * (sv + vs * 0.5) : u(6);
  if (n >= 2 && roll < sv + vs) {
    const serve = roll < sv, E = C.eye, e = E ? Math.hypot(g.x - E.x, g.z - E.z) : 99;
    let best = -Infinity;
    for (let j = 0; j < n && (E || !stand); j++) {
      const d = D[(o + j) % n]!, a0 = Math.atan2(d.x - g.x, d.z - g.z), R = Math.max(g.r + 0.42, Math.hypot(d.x - g.x, d.z - g.z) + 0.08);
      for (const [side, more] of P.long ? SIDES_LONG : P.outdoor ? SIDES_OUT : SIDES) {
        const a = P.long ? P.ax! + (side > 0 ? 0 : Math.PI) : a0 - side * (P.round ? 0.85 : n === 2 ? 1.5 : 1.1), RR = P.long ? P.long + 0.45 : R + 0.08 + more;
        const x = g.x + Math.sin(a) * RR, z = g.z + Math.cos(a) * RR;
        let room = 9;
        for (const q of D) room = Math.min(room, Math.hypot(q.x - x, q.z - z));
        if (room < 0.68) continue;
        let score = Math.min(room, 1) * 2 - j * 0.05 - more * 2;
        if (E && e < 14) {
          // Seen from the side or across the table, so the diners stay in view.
          const away = ((x - g.x) * (g.x - E.x) + (z - g.z) * (g.z - E.z)) / (RR * e);
          if (away < (P.outdoor ? -0.7 : -0.45) && e < 9) continue;
          score += 1 - Math.abs(away - (P.outdoor || e > 8 ? 0.25 : 0.05));
        }
        if (score <= best || !clear(x, z)) continue;
        best = score;
        const move = !serve ? pick(['arrive', 'arrive', 'carry2'], u(9)) : P.outdoor || g.scene === 'drinks' ? pick(['waiter', 'waiter', 'serve'], u(9)) : pick(['serve', 'serve2', 'serve', 'clear'], u(9));
        stand = { x, z, h: head(g.x - x, g.z - z), uid: 0x71000000 + (K & 0xffffff), seed: hash32(K + 99), move, apron: serve ? 1 + (K % 3) : 0 };
        host = d;
        if (!E) break;
      }
    }
    if (stand) g.stands.push(stand);
  }

  const rest = D.filter((d) => d !== host), m = Math.min(rest.length, S.parts.length), parts = S.parts.slice(0, m);
  if (shared) { if (!parts.includes('lead')) parts[0] = 'lead'; if (m > 1 && !parts.includes('reply')) parts[1] = 'reply'; }
  if (host) host.part = 'host';
  rest.forEach((d, i) => { d.part = n < 2 ? 'eat' : i < m ? parts[(i + o) % m]! : 'listen'; d.slot = i; });
  const A = rest.find((d) => d.part === 'lead') ?? rest[0] ?? D[0]!, B = rest.find((d) => d.part === 'reply') ?? rest.find((d) => d !== A) ?? host ?? A;

  const id = 200000 + (K & 0xfffff);
  for (const d of D) {
    d.r = rnd(d.seed, 7);
    const was = d.k >= 0 ? C.bodies[d.k]!.act : null;
    // Bowl eaters and phones stay out of a shared spread only when recast.
    const misfit = shared && S.plate !== 'own' && (was === 'bowl' || was === 'phone');
    const shy = !!C.eye && d.k >= 0 && Math.hypot(d.x - C.eye.x, d.z - C.eye.z) < 4;
    // A diner whose double sits in the foreground becomes someone else doing the same.
    const twin = !!C.eye && d.k >= 0 && !C.kept.has(d.uid) && Math.hypot(d.x - C.eye.x, d.z - C.eye.z) < 9 && C.apart(d.k, d.x, d.z) <= 1 && C.claims.has(d.k);
    d.body = C.kept.get(d.uid) ?? (twin ? C.choose(d, { [was!]: 6 }, PART[d.part], D) : d.k < 0 || (!shy && n > 1 && d.part !== 'eat' && (rnd(d.seed, 8) < T.recast * (misfit ? 1.6 : 1))) ? C.choose(d, S.wants, PART[d.part], D) : d.k);
    C.kept.set(d.uid, d.body);
    if (d.k >= 0 && d.body !== d.k) C.drop(d.k, d.x, d.z);
    if (C.eye && Math.hypot(d.x - C.eye.x, d.z - C.eye.z) < 9) {
      C.claims.add(d.body);
      const sh = C.bodies[d.body]!.shirt;
      if (sh && d.body !== d.k && C.apart(d.body, d.x, d.z) <= 1) d.tint = retint(sh, d.seed);
    }
    C.add(d.body, d.x, d.z);
    const Bd = C.bodies[d.body]!;
    d.act = Bd.act; d.ik = !!Bd.len;
    const rel = (p: { x: number; z: number } | null) => (!p || p === d ? 0 : wrapA(head(p.x - d.x, p.z - d.z) - d.h));
    const a = rel(d === A ? B : A), b = rel(d === B ? A : B), s = rel(stand);
    // Sitters on stools swivel toward company; chairs and eaters hold straighter.
    const most = (P.outdoor || P.known ? 0.05 : d.act === 'chat' ? 0.28 : 0.1) * Math.min(1.2, T.act) * Math.min(1, S.lively + (d === host ? 0.6 : 0));
    d.turn = clamp((d === host ? s : a) * 0.4, most);
    d.toA = a - d.turn; d.toB = b - d.turn; d.toS = s - d.turn;
    if (d.extra && d.at === undefined) d.place = { x: d.mx, z: d.mz, top: d.top, cx: g.x, cz: g.z, id, menu: P.menu, room: P.room } satisfies Meal;
    if (P.guessed && !P.known && T.props > 0 && n > 1) d.place = { x: d.mx, z: d.mz, top: d.top, cx: g.x, cz: g.z, id, menu: P.menu, room: 0 };
    if (d.set) d.dish = -1;
  }
  g.toast = shared && (g.scene === 'drinks' || g.scene === 'satay') && D.filter((d) => d.act === 'sip').length >= 2;

  const y = g.y + g.top;
  const taken: [number, number, number][] = [], food: V3[] = [];
  const lay = T.props > 0 && n > 1 && !P.guessed;
  if (lay) {
    for (const d of D) {
      d.bare = true;
      if (shared && !d.set && S.plate !== 'own') {
        const eater = eats(d.act);
        // A shared spread: small plates in front of each, the food between them.
        const f = S.plate === 'drink' ? (eater ? C.dish('side', rnd(d.seed, 20)) : d.act === 'sip' ? -1 : C.dish('drink', rnd(d.seed, 20)))
          : C.dish(eater || rnd(d.seed, 21) < 0.7 ? 'side' : 'drink', rnd(d.seed, 20));
        if (f >= 0 || d.act === 'sip') d.dish = f;
      }
      const kind = d.dish === undefined ? (P.outdoor ? 'dine' : P.menu) : d.dish >= 0 ? C.props[d.dish]!.kind : null;
      taken.push([d.mx, d.mz, kind ? DISH[kind] : 0.1]);
    }
    const lx = Math.sin(P.ax ?? 0), lz = Math.cos(P.ax ?? 0);
    const inside = (x: number, z: number, r: number) => {
      const dx = x - g.x, dz = z - g.z;
      if (P.long) return Math.abs(dx * lx + dz * lz) < P.long - r * 0.8 && Math.abs(dx * lz - dz * lx) < g.r - r * 0.8;
      return Math.hypot(dx, dz) < g.r - r * 0.75;
    };
    const room = (x: number, z: number) => { let c = 9; for (const [tx, tz, tr] of taken) c = Math.min(c, Math.hypot(tx - x, tz - z) - tr); return c; };
    const put = (name: string, x: number, z: number, s: number, r: number, salt: number) => {
      const h = u(40 + salt) * 6.28;
      if (name[0] === '@') {
        const f = C.dish(name.slice(1), u(120 + salt));
        if (f < 0) return;
        g.items.push({ k: name, f, x, y, z, h, s });
        const p = C.props[f]!;
        if (p.kind !== 'drink' && p.kind !== 'extra') food.push([x, y + p.h * s * 1.1, z]);
      } else {
        g.items.push({ k: name, x, y, z, h, s });
        const ft = FOOT[name]!;
        if (ft[1] < 0.16 && name !== 'pot') food.push([x, y + ft[1] * s, z]);
      }
      taken.push([x, z, r * s]);
    };
    const foot = (name: string) => (name[0] === '@' ? DISH[(name === '@satay' ? 'share' : name === '@bottles' ? 'extra' : name.slice(1)) as Menu] : FOOT[name]![0]);
    // The middle, or the freest spot near it.
    let mid = pick(S.mid, u(7));
    if (!shared && (P.busy || u(15) > 0.6 * T.props)) mid = '';
    if (mid) {
      if (P.busy && shared) { taken.push([g.x, g.z, 0.07]); if (mid[0] !== '@') mid = '@share'; }
      const r = foot(mid), c = room(g.x, g.z);
      if (!P.busy) put(mid, g.x, g.z, mid === '@bottles' ? 0.85 : Math.max(0.75, Math.min(T.size * (mid === '@feast' && P.room > 0.4 ? 1.25 : 1), (c + 0.06) / r)), r, 0);
      else if (shared) spread(mid, 0);
    }
    function spread(name: string, salt: number) {
      const r = foot(name), s = name === '@bottles' ? 0.85 : Math.min(1.1, T.size) * (P.room < 0.3 ? 0.85 : 1);
      let bx = 0, bz = 0, best = r * s * 0.55;
      const N = 28, a0 = u(200 + salt) * 6.28;
      for (let i = 0; i < N; i++) {
        let x: number, z: number;
        if (P.long) { const q = ((i % 7) / 6 - 0.5) * 1.7 * P.long, w = (Math.floor(i / 7) / 3 - 0.5) * 1.2 * g.r; x = g.x + lx * q + lz * w; z = g.z + lz * q - lx * w; }
        else { const a = a0 + i * 2.4, q = g.r * (0.3 + 0.55 * ((i % 5) / 4)); x = g.x + Math.sin(a) * q; z = g.z + Math.cos(a) * q; }
        if (!inside(x, z, r * s)) continue;
        const c = Math.min(room(x, z), r * s * 1.3) - 0.02 * Math.hypot(x - g.x, z - g.z);
        if (c > best) { best = c; bx = x; bz = z; }
      }
      if (best > r * s * 0.55) put(name, bx, bz, s, r, salt + 1);
    }
    if (shared) {
      const count = Math.round((1 + n * 0.6 + (P.room > 0.4 || P.long ? 1 : 0)) * T.props);
      for (let i = 0; i < count; i++) {
        const m2 = pick(S.more, u(100 + i));
        spread(!P.outdoor && m2 === '@bottles' && g.scene !== 'drinks' ? '@drink' : m2, i + 1);
      }
    }
  }

  for (const d of D) {
    if (!d.ik || d.act === 'bowl' || d.act === 'sip') continue;
    let best = 0.95;
    for (const f of food) { const q = Math.hypot(f[0] - d.x, f[2] - d.z) + (f === food[0] ? 0 : 0.08); if (q < best) { best = q; d.from = f; } }
    // Now and then serve the neighbour.
    if (d.from && rnd(d.seed, 22) < 0.35) for (const q of D) if (q !== d && Math.hypot(q.mx - d.x, q.mz - d.z) < 0.85) { d.give = [q.mx, g.y + q.top + 0.07, q.mz]; break; }
  }

  if (!P.outdoor && !P.guessed) D.forEach((d, i) => {
    if (u(70 + i) >= 0.25 * T.props) return;
    const dx = d.x - g.x, dz = d.z - g.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    const bx = d.x + uz * 0.42 + ux * 0.05, bz = d.z - ux * 0.42 + uz * 0.05;
    if (clear(bx, bz) && !g.stands.some((s) => Math.hypot(s.x - bx, s.z - bz) < 0.6) && !D.some((q) => q !== d && Math.hypot(q.x - bx, q.z - bz) < 0.5))
      g.items.push({ k: pick(['pack', 'tote', 'shopper', 'pack', 'trolley'], u(80 + i)), x: bx, y: g.y, z: bz, h: u(85 + i) * 6.28, s: 1 });
  });
}

/** A table nobody sits at just now: someone has set down a meal and gone for a drink. */
export function leftover(g: Group, t: TableDef, T: Tune, C: Casting, menu: Menu) {
  const u = (s: number) => rnd(g.key, s), n = t.seats.length;
  if (t.busy || n < 2 || u(90) >= T.left || t.seats.some((s) => s.set)) return;
  const i = Math.floor(u(91) * n);
  const put = (m: string, j: number, salt: number) => {
    const s = t.seats[(i + j) % n]!, f = C.dish(m, u(salt));
    if (f >= 0) g.items.push({ k: '@' + m, f, x: s.mx, y: g.y + s.top, z: s.mz, h: Math.atan2(s.x - s.mx, s.z - s.mz) + Math.PI + (u(salt + 1) - 0.5) * 0.5, s: 1 });
  };
  put(menu, 0, 93);
  if (u(98) < 0.5) put(menu, 1 + (n > 3 ? 1 : 0), 95); else put('drink', 1, 95);
}

/** What a diner adds to their own motion. */
export interface Drive { look: number; twist: number; lean: number; nod: number; pause: number; gather: number; raise: number; sweep: number; stir: number; pose: number; hx: number; hy: number; hz: number; hold: number; own: number }
export const newDrive = (): Drive => ({ look: 0, twist: 0, lean: 0, nod: 0, pause: 0, gather: 0, raise: 0, sweep: 0, stir: 0, pose: 0, hx: 0, hy: 0, hz: 0, hold: 0, own: 1 });
/** Where a drawn body sits and where its meal is in body space. */
export interface Seat3 { x: number; y: number; z: number; face: number; scale: number; lift: number; dx: number; dy: number; dz: number; /** 0 up close, where wide bends show, to 1 further off. */ wide: number }
export const newSeat = (): Seat3 => ({ x: 0, y: 0, z: 0, face: 0, scale: 1, lift: 0, dx: 0, dy: 0.78, dz: 0.42, wide: 1 });

const ease = (a: number, b: number, t: number) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const env = (t: number, a: number, b: number, c: number, d: number) => ease(a, b, t) * (1 - ease(c, d, t));
const TAU = Math.PI * 2, osc = (t: number, n: number, p = 0) => Math.sin(TAU * (n * t + p));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const tmp: V3 = [0, 0, 0];
/** World point into body space, kept within an arm's reach. */
function local(F: Seat3, p: V3, far: number) {
  const c = Math.cos(F.face), s = Math.sin(F.face), ex = p[0] - F.x, ez = p[2] - F.z;
  let x = (ex * c - ez * s) / F.scale, z = (ex * s + ez * c) / F.scale;
  const l = Math.hypot(x, z);
  if (l > far) { x *= far / l; z *= far / l; }
  tmp[0] = clamp(x, 0.3); tmp[1] = (p[1] - F.y - F.lift) / F.scale; tmp[2] = Math.max(0.3, z);
  return tmp;
}

/** Beats of a table: the lead speaks, everyone laughs, the other answers, then a lull. Staff serve between 0.12 and 0.78. */
export function drive(g: Group, d: Diner, time: number, gain: number, o: Drive, F: Seat3) {
  let t = time / LOOP + g.phase; t -= Math.floor(t);
  const act = d.act, r = d.r;
  o.look = o.twist = o.lean = o.nod = o.pause = o.gather = o.raise = o.sweep = o.stir = o.pose = o.hold = 0; o.own = 1;
  o.hx = F.dx; o.hy = F.dy; o.hz = F.dz;
  if (g.diners.length < 2 || gain <= 0) return o;
  const lag = (r - 0.5) * 0.03;
  const sa = env(t, 0.015 + lag, 0.08 + lag, 0.34, 0.4), laugh = env(t, 0.37 + lag, 0.41 + lag, 0.47, 0.54), sb = env(t, 0.5 + lag, 0.57 + lag, 0.86, 0.96);
  const talk = Math.min(1, sa + sb), shake = osc(t, 48, r) * laugh, toB = env(t, 0.46, 0.56, 0.9, 1);
  const sip = act === 'sip', eater = d.ik && !sip, free = act !== 'chin' && act !== 'phone';

  let face = d.toA + (d.toB - d.toA) * toB, att = 0.55 + 0.45 * Math.max(talk, laugh);
  let speak = d.part === 'lead' ? sa : d.part === 'reply' ? sb : 0;
  let k = gain * g.lively;
  if (d.part === 'eat') { att *= 0.45; k *= 0.6; }
  if (act === 'phone') { att *= 0.5; k *= 0.6; }
  if (act === 'chin') att *= 0.5;

  // Eaters stop to talk; listeners stop for one turn of the talk and keep eating through the other.
  let pause = Math.max(speak, laugh * 0.9, d.part === 'eat' ? 0 : d.part === 'share' ? 0.0 : (r < 0.5 ? sa : sb) * (d.part === 'listen' ? 0.9 : 0.5));
  if (g.scene === 'quick') pause *= 0.6;

  let up = 0, busy = 0;
  const move = g.stands[0]?.move;
  if (d.part === 'host') {
    const on = move === 'carry' || move === 'carry2' ? 0.6 + 0.4 * sa : 0.5 + 0.5 * env(t, 0.1, 0.25, 0.62, 0.8);
    face += (d.toS - face) * on; att = Math.max(att, on); up = on; k = gain * 0.8;
    speak = 0.6 * env(t, 0.3, 0.36, 0.46, 0.52); pause = Math.max(pause, on);
    o.lean -= 0.08 * on * gain;
  } else if (move && move !== 'carry' && move !== 'carry2') {
    // Others glance at the dish arriving.
    const gl = env(t, 0.2, 0.27, 0.36, 0.44) * (r < 0.6 ? 1 : 0);
    face += (d.toS - face) * gl; up = gl * 0.6; pause = Math.max(pause, gl);
  }

  if (g.toast) {
    // Cups meet over the middle of the table.
    const go = env(t, 0.3 + lag, 0.38 + lag, 0.48, 0.56);
    if (sip && go > 0) {
      o.hold = go; o.hx = -0.04; o.hy = F.dy + 0.24 + 0.015 * osc(t, 36, r); o.hz = 0.5;
      o.lean += 0.14 * go; busy = go; pause = Math.max(pause, go); face *= 1 - go * 0.7;
    } else if (go > 0) { face *= 1 - go * 0.5; pause = Math.max(pause, go * 0.8); }
  }

  if (eater && d.from && act !== 'bowl' && (d.part === 'share' || r < 0.45)) {
    // Take turns at the shared dish: reach, pick, and bring it home.
    const reps = d.part === 'share' ? 3 : 2, c0 = (t + d.slot * 0.29 + r * 0.2) * reps, c = (c0 - Math.floor(c0)) / (d.part === 'share' ? 0.85 : 0.6);
    const free2 = 1 - Math.min(1, speak * 2 + up * 2 + busy * 2);
    if (c < 1 && free2 > 0) {
      const on = env(c, 0, 0.12, 0.88, 1) * free2, out = env(c, 0.04, 0.24, 0.46, 0.7);
      const far = 0.58 + 0.08 * F.wide, bend = 0.65 + 0.35 * F.wide;
      const [fx, fy, fz] = local(F, d.from, far);
      let ex = F.dx, ey = F.dy + 0.02, ez = F.dz;
      if (d.give && Math.floor(c0) % 2 === 1) { const q = local(F, d.give, far); ex = q[0]; ey = q[1]; ez = q[2]; }
      const back = ease(0.46, 0.7, c), home = ease(0.76, 0.92, c);
      const sx = mix(mix(F.dx - 0.02, ex, back), F.dx - 0.02, home), sy = mix(mix(F.dy + 0.04, ey, back), F.dy + 0.04, home), sz = mix(mix(F.dz - 0.07, ez, back), F.dz - 0.07, home);
      o.hx = mix(sx, fx, out); o.hy = mix(sy, fy, out) + 0.08 * Math.sin(Math.PI * out); o.hz = mix(sz, fz, out);
      o.hold = on; o.gather = env(c, 0.22, 0.28, 0.42, 0.48);
      o.pose = 0.2 * Math.sin(Math.PI * out) + (c > 0.4 && c < 0.72 ? 2 : 0);
      o.lean += (0.2 * out + 0.08 * back * (1 - home)) * on * Math.min(1.2, gain) * bend;
      o.nod += (0.14 * out + 0.06 * back * (1 - home)) * on * bend;
      o.twist += clamp(Math.atan2(fx, fz), 0.25) * out * on * bend;
      busy = Math.max(busy, on); pause = Math.max(pause, on); att *= 1 - on;
    }
  }

  const vary = g.vary ?? 0;
  if (vary > 0 && eater && act !== 'bowl' && o.hold < 0.01) {
    // An eater talks with the hand that holds the chopsticks, or rests it while listening.
    const talkWith = speak * Math.min(1, k) * vary * (0.4 + 0.6 * F.wide), idle = d.part === 'listen' || d.part === 'host' ? pause * 0.8 * vary * F.wide : 0;
    if (talkWith > 0.01) {
      o.hold = Math.min(1, talkWith); o.hx = F.dx - 0.06 + 0.03 * osc(t, 30, r); o.hy = F.dy + 0.08 + 0.02 * osc(t, 42, r); o.hz = 0.42; o.pose = 0.2;
    } else if (idle > 0.01) {
      o.hold = Math.min(1, idle); o.hx = F.dx - 0.08; o.hy = F.dy + 0.02; o.hz = 0.38; o.pose = 0.1;
    }
  }
  if (vary > 0) {
    // Each sits their own way: some lean in over the table, some sit back.
    const sit = (rnd(d.seed, 23) - 0.25) * 0.14 * vary * (0.6 + 0.4 * F.wide);
    o.lean += sit * (1 - busy * 0.6);
    o.nod -= sit * 0.5;
  }

  if (sip && speak > 0.01 && o.hold < 0.01) {
    o.hold = speak * 0.8 * Math.min(1, k); o.hx = -0.12 + 0.03 * osc(t, 24, r); o.hy = F.dy + 0.15 + 0.02 * osc(t, 36, r); o.hz = 0.36;
  }

  const turn = face * att * Math.min(1, 0.4 + k), loose = act === 'fold' || act === 'rest' || act === 'chat';
  const lim = loose ? 0.3 : 0.16 + 0.08 * vary * F.wide;
  o.twist += clamp(turn * 0.35, lim);
  o.look = clamp(turn - clamp(turn * 0.35, lim), free ? 0.75 : 0.35);

  const hear = Math.max(0, talk - speak) * (1 - busy), kk = k * (1 - busy);
  o.lean += (0.07 * speak + 0.03 * hear - 0.06 * laugh) * kk + 0.012 * shake;
  o.nod += -0.2 * laugh * kk - 0.22 * up * gain + 0.03 * shake;
  o.nod += 0.1 * Math.max(0, osc(t, 22, r)) * hear * kk * (0.6 + 0.4 * osc(t, 5, r));
  o.nod += 0.05 * osc(t, 30, r) * speak * kk;
  if (act === 'chat') { o.raise += (0.15 + 0.25 * osc(t, 40, r)) * speak * k - 0.15 * hear; o.sweep += 0.3 * osc(t, 26, r) * speak * k; o.stir += 0.15 * osc(t, 32, r) * speak * k; }
  o.pause = Math.min(1, pause);
  o.own = 1 - 0.6 * Math.min(1, att * k);
  return o;
}
