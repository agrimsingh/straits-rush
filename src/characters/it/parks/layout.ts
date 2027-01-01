/** Where people spend their leisure in parks: picnics and rest on lawns, tai chi groups, benches and joggers on paths. Node-safe. */
import type { Guest } from '../pedfit/gather';
import { choose, stage, type Mood } from '../pedfit/scenes';
import type { ActName } from '../pedfit/acts';
import { ACT, hash, rnd, type Cast } from './data';
import { CHI, STRETCH, type FormName } from './forms';

export interface Cover { kind: string; name: string | null; ring: ArrayLike<number>; holes?: ArrayLike<number>[] }
interface Park { ring: ArrayLike<number>; holes: ArrayLike<number>[]; x0: number; z0: number; x1: number; z1: number; busy: number }

const CLOSED = /Merlion|Skate|Istana$|Domain of the Istana|dog run|Trifecta|Reservoir|SGH|Cemetery|Raffles Place/i;
const LIVELY = /Gardens by the Bay$|Fort Canning|Esplanade|Promontory|Lawn@Marina|Empress|Hong Lim|War Memorial|Dhoby Ghaut|Istana Park/i;

function inside(r: ArrayLike<number>, x: number, z: number) {
  let hit = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const ax = r[i]!, az = r[i + 1]!, bx = r[j]!, bz = r[j + 1]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}
function area(r: ArrayLike<number>) {
  let a = 0;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j]! * r[i + 1]! - r[i]! * r[j + 1]!;
  return Math.abs(a) / 2;
}

/** Mapped parks and named lawns. */
export class Parks {
  readonly list: Park[] = [];
  private shut: Park[] = [];
  constructor(cover: readonly Cover[]) {
    for (const c of cover) {
      const n = c.name ?? '', r = c.ring;
      if (r.length < 6) continue;
      const park = c.kind === 'park' || (c.kind === 'grass' && !!n) || (c.kind === 'pitch' && /Padang/.test(n));
      const shut = c.kind === 'wood' || c.kind === 'forest' || c.kind === 'garden' || c.kind === 'flowerbed' || c.kind === 'scrub' || c.kind === 'playground' || c.kind === 'construction' || c.kind === 'parking' || (c.kind === 'pitch' && !park);
      if (!park && !shut) continue;
      if (park && (CLOSED.test(n) || area(r) < 1500)) continue;
      const P: Park = { ring: r, holes: c.holes ?? [], x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, busy: LIVELY.test(n) ? 1 : /Padang/.test(n) ? 0.45 : n ? 0.7 : 0.4 };
      for (let i = 0; i < r.length; i += 2) { P.x0 = Math.min(P.x0, r[i]!); P.x1 = Math.max(P.x1, r[i]!); P.z0 = Math.min(P.z0, r[i + 1]!); P.z1 = Math.max(P.z1, r[i + 1]!); }
      (park ? this.list : this.shut).push(P);
    }
  }
  private static holds(P: Park, x: number, z: number) {
    return x >= P.x0 && x <= P.x1 && z >= P.z0 && z <= P.z1 && inside(P.ring, x, z) && !P.holes.some((h) => inside(h, x, z));
  }
  /** How busy the park at (x, z) is, 0 outside parks. */
  at(x: number, z: number) {
    let b = 0;
    for (const P of this.list) if (P.busy > b && Parks.holds(P, x, z)) b = P.busy;
    return b;
  }
  /** True on open park lawn, clear of woods, beds and courts. */
  lawn(x: number, z: number) {
    return this.at(x, z) > 0 && !this.shut.some((P) => Parks.holds(P, x, z));
  }
  near(x: number, z: number, r: number) {
    return this.list.some((P) => x > P.x0 - r && x < P.x1 + r && z > P.z0 - r && z < P.z1 + r);
  }
}

/** Share of each pastime out at hour h. */
export function pastime(h: number) {
  const s = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const day = s(6.3, 7.5, h) * (1 - s(18.6, 19.4, h)), morning = 1 - s(10, 12, h), evening = s(15.5, 17, h), noon = s(11, 12.5, h) * (1 - s(14.5, 16, h));
  return {
    rest: day * (0.75 + 0.25 * evening - 0.25 * noon),
    chi: day * Math.max(morning, 0.4 * evening),
    jog: day * Math.max(0.35, morning, evening),
    bench: day * (0.6 + 0.3 * Math.max(morning, evening)),
  };
}

export interface Ground {
  floor(x: number, z: number): number;
  /** Open grass a person may sit on. */
  grass(x: number, z: number): boolean;
  /** 0..1 tree cover overhead. */
  shade(x: number, z: number): number;
  /** Distance to the nearest path, up to `max`. */
  path(x: number, z: number, max: number): number;
  /** Spots on the edge of the paths inside a square, each facing its path. */
  verges?(x0: number, z0: number, size: number): { x: number; y: number; z: number; face: number }[];
}

export interface Fig { k: number; x: number; y: number; z: number; face: number; scale: number; seed: number; phase: number; sx: number; sz: number; bright: number; look: number; form?: FormName; flip?: boolean }
export interface Group {
  id: number; kind: 'picnic' | 'rest' | 'chi' | 'stretch' | 'chat' | 'bench'; x: number; y: number; z: number; r: number; figs: Fig[]; rank: number;
  /** People the fitted pedestrians draw. */
  guests?: Guest[];
}

export const CELL = 16;

export class Layout {
  constructor(readonly cast: Cast, readonly parks: Parks, readonly cloth: number, readonly G: Ground, readonly seat = 0.45, readonly apron = 1.3) {}

  private fig(g: Group, k: number, x: number, z: number, face: number, seed: number, flat = true, lift = 0): Fig | null {
    if (k < 0) return null;
    const B = this.cast.bodies[k]!, G = this.G, y = G.floor(x, z);
    const lie = flat && B.h < 1.2;
    const f: Fig = { k, x, y: y + lift, z, face, seed: rnd(seed, 1), phase: rnd(seed, 2) * 6.28, bright: 0.92 + 0.14 * rnd(seed, 3), look: 0, sx: 0, sz: 0,
      scale: B.act === ACT.prop ? 1 : 0.97 + 0.06 * rnd(seed, 4) };
    if (lie) {
      // Everyone on one blanket shares its slope.
      const on = lift >= this.cloth, ox = on ? g.x : x, oz = on ? g.z : z;
      f.sx = (G.floor(ox + 1, oz) - G.floor(ox - 1, oz)) / 2; f.sz = (G.floor(ox, oz + 1) - G.floor(ox, oz - 1)) / 2;
      if (on) f.y = g.y + lift + (x - ox) * f.sx + (z - oz) * f.sz;
    }
    g.figs.push(f);
    return f;
  }

  /** True when a disc of radius r is open, fairly level grass. */
  open(x: number, z: number, r: number, tilt = 0.12) {
    const G = this.G;
    if (!G.grass(x, z) || !this.parks.lawn(x, z)) return false;
    const y = G.floor(x, z);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.7854, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!G.grass(px, pz) || Math.abs(G.floor(px, pz) - y) > tilt * r + 0.03) return false;
    }
    return true;
  }

  private group(id: number, kind: Group['kind'], x: number, z: number, r: number): Group {
    return { id, kind, x, y: this.G.floor(x, z), z, r, figs: [], rank: rnd(id, 90) };
  }

  /** Groups resting in one cell of the grid. */
  cell(cx: number, cz: number): Group[] {
    const out: Group[] = [], id = hash(cx * 7919 + cz * 104729);
    const mx = (cx + 0.5) * CELL, mz = (cz + 0.5) * CELL, busy = this.parks.at(mx, mz);
    if (!busy) return out;
    const seat = rnd(id, 70) < 0.2 * busy ? this.verge(id, cx * CELL, cz * CELL) : null;
    if (seat) out.push(seat);
    if (rnd(id, 0) > 0.85 * busy + 0.1) return out;
    let best = -1, bx = 0, bz = 0;
    const v = rnd(id, 1), kind: Group['kind'] = v < 0.36 ? 'picnic' : v < 0.76 ? 'rest' : v < 0.86 ? 'stretch' : 'chat';
    const r = kind === 'picnic' ? 1.9 : kind === 'rest' ? 1.4 : kind === 'chat' ? 1.8 : 1.3;
    for (let t = 0; t < 10; t++) {
      const x = (cx + 0.15 + 0.7 * rnd(id, 10 + t)) * CELL, z = (cz + 0.15 + 0.7 * rnd(id, 30 + t)) * CELL;
      if ((seat && Math.hypot(x - seat.x, z - seat.z) < r + 4) || !this.open(x, z, r)) continue;
      // People settle near paths and at the edge of shade.
      const d = this.G.path(x, z, 30), sh = this.G.shade(x, z);
      const s = rnd(id, 50 + t) * 0.6 + (d < 14 ? 0.6 : d < 24 ? 0.3 : 0) + (sh > 0.1 && sh < 0.8 ? 0.4 : 0);
      if (s > best) { best = s; bx = x; bz = z; }
    }
    if (best < 0) return out;
    const g = this.group(id, kind, bx, bz, r), not = new Set<string>(), a0 = rnd(id, 5) * 6.283;
    const C = this.cast;
    if (kind === 'picnic') {
      this.fig(g, C.pick('picnic', id, bx, bz), bx, bz, a0, id);
      const up = this.cloth;
      const n = 2 + Math.floor(rnd(id, 6) * 3), first = Math.floor(rnd(id, 13) * 3);
      for (let i = 0; i < n; i++) {
        // Neighbours sit differently and unevenly around the food.
        const s = hash(id + i + 1), a = a0 + 0.6 + (i / n) * 6.283 + (rnd(s, 7) - 0.5) * 0.5, d = 0.7 + 0.12 * rnd(s, 8);
        const way = ['picnic:cross', 'picnic:knees', 'picnic:side'][(first + i) % 3]!;
        // Everyone stays well inside the 2.3 by 2 m cloth.
        const u = Math.max(-0.8, Math.min(0.8, Math.sin(a - a0) * d)), w = Math.max(-0.62, Math.min(0.62, Math.cos(a - a0) * d));
        const x = bx + u * Math.cos(a0) + w * Math.sin(a0), z = bz - u * Math.sin(a0) + w * Math.cos(a0);
        this.fig(g, C.pick(C.has(way) ? way : 'sit:group', s, x, z, { not, senior: false }), x, z, a + Math.PI + (rnd(s, 11) - 0.5) * 0.7, s, true, up);
      }
    } else if (kind === 'rest') {
      const two = rnd(id, 6) < 0.45, mat = rnd(id, 7) < 0.5;
      const lie = rnd(id, 8) < 0.35;
      if (mat) this.fig(g, C.pick('mat', id, bx, bz), bx, bz, a0, id);
      const rx = Math.cos(a0), rz = -Math.sin(a0);
      for (let i = 0; i < (two ? 2 : 1); i++) {
        const s = hash(id + i + 1), o = two ? (i ? 0.42 : -0.42) : 0;
        const key = lie ? (i && rnd(s, 9) < 0.5 ? 'recline' : 'lie') : two ? (rnd(s, 9) < 0.6 ? 'sit:group' : 'recline') : ['sit:alone', 'sit:rest', 'recline'][Math.floor(rnd(s, 9) * 3)]!;
        const x = bx + rx * o, z = bz + rz * o;
        this.fig(g, C.pick(key, s, x, z, { not }), x, z, a0 + (two && !lie ? -o * 1.1 : (rnd(s, 11) - 0.5) * 0.4), s, true, mat ? this.cloth : 0.02);
      }
      if (!mat && rnd(id, 12) < 0.6) this.fig(g, C.pick('bag', id, bx, bz), bx + rx * (two ? 1.1 : 0.7), bz + rz * (two ? 1.1 : 0.7), a0, id);
    } else if (kind === 'chat') {
      // Friends talking, posing for a photograph or looking at the view.
      const n = 2 + Math.floor(rnd(id, 6) * 2.6), mood: Mood = rnd(id, 7) < 0.5 ? 'sight' : 'street';
      const free = (x: number, z: number) => this.G.grass(x, z) && Math.abs(this.G.floor(x, z) - g.y) < 0.3;
      const sc = stage({ key: id | 0, x: bx, z: bz, view: NaN, n, mood, sun: this.G.shade(bx, bz) > 0.4 ? 0 : 0.6, free });
      if (sc) {
        g.guests = sc.roles.map((q, i) => ({ ...q, key: (hash(id + i + 1) | 0), y: this.G.floor(q.x, q.z), clock: sc.clock, mood: 'sight', seat: 0, reach: 0, kind: 'park-' + sc.kind, bag: false }));
        for (const q of g.guests) g.r = Math.max(g.r, Math.hypot(q.x - bx, q.z - bz) + 0.5);
        out.push(g);
      }
      return out;
    } else {
      const n = 1 + (rnd(id, 6) < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const s = hash(id + i + 1), a = a0 + (i / n) * 6.283, d = n > 1 ? 0.8 : 0;
        const x = bx + Math.sin(a) * d, z = bz + Math.cos(a) * d;
        const f = this.fig(g, C.pick('jog', s, x, z, { not }), x, z, a + Math.PI + (rnd(s, 11) - 0.5) * 1.5, s, false);
        if (f) { f.form = STRETCH[Math.floor(rnd(s, 12) * STRETCH.length)]!; f.flip = rnd(s, 13) < 0.5; f.phase = rnd(s, 14) * 10; }
      }
    }
    if (g.figs.some((f) => C.bodies[f.k]!.act !== ACT.prop)) out.push(g);
    return out;
  }

  /** A tai chi class somewhere in a 128 m block, on open level grass. */
  chi(bx: number, bz: number): Group | null {
    const S = CHI_CELL, id = hash(bx * 31337 + bz * 7717 + 5);
    for (let t = 0; t < 60; t++) {
      const x = (bx + 0.1 + 0.8 * rnd(id, 100 + t)) * S, z = (bz + 0.1 + 0.8 * rnd(id, 200 + t)) * S;
      if (this.parks.at(x, z) < 0.6 || !this.open(x, z, 4.5, 0.08) || this.G.shade(x, z) > 0.6 || this.G.path(x, z, 25) > 22) continue;
      const g = this.group(id, 'chi', x, z, 5), form = CHI[Math.floor(rnd(id, 3) * CHI.length)]!;
      if (!this.cast.has('chi')) return null;
      const face = rnd(id, 4) * 6.283, fx = Math.sin(face), fz = Math.cos(face), rx = fz, rz = -fx, not = new Set<string>();
      const n = 6 + Math.floor(rnd(id, 5) * 4), beat = rnd(id, 6) * 10;
      const put = (i: number, u: number, w: number, f: number) => {
        const s = hash(id + i + 1), px = x + rx * u + fx * w, pz = z + rz * u + fz * w;
        const q = this.fig(g, this.cast.pick('chi', s, px, pz, { not }), px, pz, f + (rnd(s, 8) - 0.5) * 0.2, s, false);
        // Followers trail the leader a little.
        if (q) { q.form = form; q.phase = beat - (i ? 0.15 + 0.5 * rnd(s, 9) : 0); }
      };
      // The leader stands in front, facing the same way as the class.
      put(0, 0, 2.8, face);
      for (let i = 1; i < n; i++) {
        const row = Math.floor((i - 1) / 3), col = ((i - 1) % 3) - 1;
        put(i, col * 2.1 + (row % 2) * 0.9 - 0.4 + (rnd(id, 20 + i) - 0.5) * 0.8, 0.6 - row * 2 + (rnd(id, 40 + i) - 0.5) * 0.8, face + (rnd(id, 60 + i) - 0.5) * 0.15);
      }
      g.rank = rnd(id, 91) * 0.8;
      return g;
    }
    return null;
  }

  /** A bench beside a path with people resting on it. */
  private verge(id: number, x0: number, z0: number): Group | null {
    const k = this.cast.pick('seat', id, x0, z0);
    if (k < 0 || !this.G.verges) return null;
    const V = this.G.verges(x0, z0, CELL), o = Math.floor(rnd(id, 71) * V.length);
    const G = this.G;
    for (let i = 0; i < Math.min(V.length, 6); i++) {
      const v = V[(o + i * 3) % V.length]!, fx = Math.sin(v.face), fz = Math.cos(v.face);
      // The paving under the bench runs a little onto the path.
      const back = this.apron - 0.4, x = v.x - fx * back, z = v.z - fz * back;
      const at = (u: number, w: number): [number, number] => [x + fz * u + fx * w, z - fx * u + fz * w];
      const y = G.floor(x, z);
      if (!this.parks.lawn(x, z) || Math.abs(y - v.y) > 0.2) continue;
      const room = [at(-1.1, -0.5), at(1.1, -0.5), at(-1.1, 0.3), at(1.1, 0.3), at(0, 0)];
      if (!room.every(([px, pz]) => G.grass(px, pz) && Math.abs(G.floor(px, pz) - y) < 0.12)) continue;
      const g = this.sit(hash(id + 77), x, y + 0.03, z, v.face);
      if (!g) return null;
      const f = this.fig(g, k, x, z, v.face, id, false)!;
      f.y = y; f.bright = 1; g.rank *= 0.8;
      return g;
    }
    return null;
  }

  private sit(id: number, x: number, y: number, z: number, face: number): Group | null {
    const g = this.group(id, 'bench', x, z, 1.2), rx = Math.cos(face), rz = -Math.sin(face), fx = Math.sin(face), fz = Math.cos(face);
    const two = rnd(id, 1) < 0.45, off = 0.42, yaw = face + Math.PI;
    g.y = y; g.guests = [];
    for (let i = 0; i < (two ? 2 : 1); i++) {
      const s = hash(id + i + 1), o = two ? (i ? off : -off) : (rnd(s, 2) < 0.5 ? -1 : 1) * off;
      // Facing `face`, +o lies on the left, so the neighbour of the one at +o sits on their right.
      // Each sits in their own way; one of a pair may turn to talk.
      const talk = two && i === 0 && rnd(id, 3) < 0.6;
      const act: ActName = talk ? 'restChat' : choose<ActName>(rnd(s, 6), two && i === 1 ? [['restListen', 2], ['restBack', 1.5], ['restPhone', 1]] : [['restBack', 2.5], ['restPhone', 2], ['restDrink', 1.2], ['rest', 1]]);
      const flip = act === 'restChat' || act === 'restListen' ? o < 0 : rnd(s, 7) < 0.5;
      const turn = two ? (o > 0 ? -1 : 1) * (0.1 + 0.2 * rnd(s, 8)) : (rnd(s, 8) - 0.5) * 0.5;
      g.guests.push({ key: s | 0, x: x + rx * o - fx * 0.12, y, z: z + rz * o - fz * 0.12, yaw: yaw + turn, act, flip,
        clock: rnd(s, 9) * 10, mood: 'sight', seat: this.seat, reach: 0.45, kind: 'park-bench', bag: !two && o > 0 && rnd(s, 10) < 0.4 });
    }
    return g;
  }
}
export const CHI_CELL = 128;
