/** Extra parties at busy places: groups doing things together, people resting on steps and passers-by. */
import type { City } from '../../../world/crowds/sim/city';
import { BLDG, COVER, WATER } from '../../../world/crowds/sim/raster';
import { isLocomotion, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import type { Grounds } from './grounds';
import { Ledges } from './ledges';
import { choose, headingOf, placeAt, placeNamed, rest, rnd, stage, wrap, type Mood, type Place, type Role } from './scenes';

export interface Guest extends Role { key: number; y: number; clock: number; mood: Mood; seat: number; reach: number; kind: string; bag: boolean }
export interface Party { key: number; x: number; z: number; guests: Guest[]; fade: number; on: boolean; seats?: number[] }
/** Someone walking a straight lane from (ax, az) along (dx, dz), `side` metres to its right. */
export interface Walker {
  key: number; ax: number; az: number; dx: number; dz: number; len: number; s: number; side: number; give: number; aim: number; think: number;
  pace: number; travel: number; x: number; y: number; z: number; yaw: number; mood: Mood; fade: number; lead: boolean; pair: boolean; covered: boolean;
}

export type Blocked = (x: number, y: number, z: number) => boolean;
type Seen = (x: number, y: number, z: number) => boolean;
const REACH = 60, CELL = 4.5;
const keyOf = (x: number, z: number) => (Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(z * 4), 19349663)) | 0;

interface Clump { key: number; x: number; z: number; seats: number[]; rank: number }

/** Seats in clumps of neighbours, in a fixed shuffled order. */
function seatClumps(S: number[]): Clump[] {
  const out: Clump[] = [], used = new Uint8Array(S.length / 6);
  for (let i = 0; i < used.length; i++) {
    if (used[i]) continue;
    const x = S[i * 6]!, z = S[i * 6 + 2]!, y = S[i * 6 + 1]!, key = keyOf(x, z), want = choose(rnd(key, 1), [[1, 3], [2, 4], [3, 1.5]]);
    const c: Clump = { key, x, z, seats: [i], rank: rnd(key, 2) }; used[i] = 1;
    for (let j = 0; j < used.length && c.seats.length < want; j++) {
      const l = c.seats[c.seats.length - 1]! * 6;
      if (!used[j] && Math.abs(S[j * 6 + 1]! - y) < 0.1 && Math.abs(wrap(S[j * 6 + 3]! - S[l + 3]!)) < 0.5 && Math.hypot(S[j * 6]! - S[l]!, S[j * 6 + 2]! - S[l + 2]!) < 1.4) { used[j] = 1; c.seats.push(j); }
    }
    out.push(c);
  }
  return out.sort((a, b) => a.rank - b.rank);
}

export class Gather {
  parties = new Map<number, Party>();
  walkers: Walker[] = [];
  /** Draws sightseeing parties in toward the landmark and adds passers-by elsewhere. */
  lively = false;
  private at = [Infinity, Infinity]; private born = 0; private check = 0;
  private clumps: Clump[];
  /** Standing people of the simulation near the eye. */
  private others: number[] = [];

  readonly ledges: Ledges;
  /** People another layer stands about, as x, y, z. */
  guests: readonly number[] = [];

  constructor(private G: Grounds, private blocked: Blocked) {
    this.clumps = seatClumps(G.seats);
    // The crowd's paths clip the lawn edges in Raffles Place park.
    this.ledges = new Ledges(G.seats, (x, z) => placeAt(x, z)?.id === 'raffles');
  }
  /** The busy place here. */
  placeOf(x: number, z: number) { return placeNamed(this.G.idAt(x, z)) ?? placeAt(x, z); }
  reset() { this.parties.clear(); this.walkers = []; this.at = [Infinity, Infinity]; this.born = 0; }

  /** Keeps the parties around the eye. Returns true when everything was laid out afresh. */
  follow(city: City, b: CrowdBuffer, ex: number, ez: number, share: number, sun: number, dt: number, seen: Seen) {
    const moved = Math.hypot(ex - this.at[0]!, ez - this.at[1]!), fresh = !(moved < 45);
    if (fresh) { this.parties.clear(); this.walkers = []; }
    if (fresh || moved > 12) { this.at = [ex, ez]; this.lay(city, b, ex, ez, share, sun, fresh, seen); }
    this.check -= dt;
    if (fresh || this.check <= 0) {
      this.check = 0.5;
      const O = this.others; O.length = 0;
      for (let i = 0; i < b.count; i++) if (Math.abs(b.x[i]! - ex) < REACH + 5 && Math.abs(b.z[i]! - ez) < REACH + 5 && !isLocomotion(b.clip[i]!) && b.fade[i]! > 0.5) O.push(b.x[i]!, b.y[i]!, b.z[i]!);
      // Give way to anyone the simulation stands in the same spot.
      for (const p of this.parties.values()) {
        if (Math.abs(p.x - ex) > REACH || Math.abs(p.z - ez) > REACH) continue;
        let clash = false;
        for (let q = 0; q < O.length && !clash; q += 3) {
          if (Math.abs(O[q]! - p.x) > 4.5 || Math.abs(O[q + 2]! - p.z) > 4.5) continue;
          for (const g of p.guests) if (Math.abs(O[q]! - g.x) < 0.7 && Math.abs(O[q + 2]! - g.z) < 0.7 && Math.abs(O[q + 1]! - g.y) < 1.5) { clash = true; break; }
        }
        if (clash) p.on = false; else if (!p.on && (fresh || !seen(p.x, p.guests[0]!.y, p.z))) p.on = true;
        if (fresh) p.fade = p.on ? 1 : 0;
      }
      this.ledges.reset();
      for (const p of this.parties.values()) if (p.on && p.seats) for (const s of p.seats) this.ledges.take(s);
    }
    for (const p of this.parties.values()) p.fade = p.on ? Math.min(1, p.fade + dt) : Math.max(0, p.fade - dt * 1.5);
    this.stroll(city, ex, ez, share, dt, fresh, seen);
    return fresh;
  }

  private lay(city: City, b: CrowdBuffer, ex: number, ez: number, share: number, sun: number, fresh: boolean, seen: Seen) {
    for (const [k, p] of this.parties) if (Math.hypot(p.x - ex, p.z - ez) > REACH + 25) this.parties.delete(k);
    if (share <= 0) return;
    const R = REACH + 15, G = this.G, S = G.seats;
    const mine: number[] = [], theirs: number[] = [], passing: number[] = [], tours: number[] = [];
    for (const p of this.parties.values()) {
      for (const g of p.guests) mine.push(g.x, g.z);
      if (p.guests[0]!.kind === 'tour') tours.push(p.x, p.z);
    }
    for (let i = 0; i < b.count; i++) {
      const x = b.x[i]!, z = b.z[i]!;
      if (Math.abs(x - ex) >= R || Math.abs(z - ez) >= R) continue;
      if (!isLocomotion(b.clip[i]!)) theirs.push(x, z);
      else if (fresh && Math.hypot(x - ex, z - ez) < 25) {
        // Where someone walking by will be in the next moments.
        const h = b.heading[i]!;
        for (let d = -1; d <= 4; d++) passing.push(x - Math.sin(h) * d, z - Math.cos(h) * d);
      }
    }
    // On arrival the nearest places in view fill first, so the middle distance is never left bare.
    const before = (x: number, z: number) => {
      if (!fresh) return 0;
      const d = Math.hypot(x - ex, z - ez);
      if (d < 5 || d > 18) return 0;
      const y = G.at(x, z);
      return seen(x, Number.isNaN(y) ? 4 : y, z) ? (this.lively ? 0.7 : 0.35) : 0;
    };
    const clear = (L: number[], x: number, z: number, r: number) => { for (let q = 0; q < L.length; q += 2) if ((L[q]! - x) ** 2 + (L[q + 1]! - z) ** 2 < r * r) return false; return true; };
    const add = (key: number, x: number, z: number, guests: Guest[], seats?: number[]) => {
      // Nobody appears in plain view close by.
      const hide = !fresh && Math.hypot(x - ex, z - ez) < 40 && seen(x, guests[0]!.y, z);
      this.parties.set(key, { key, x, z, guests, fade: fresh ? 1 : 0, on: !hide, seats });
      for (const g of guests) mine.push(g.x, g.z);
    };

    // People resting on steps.
    const sat: number[] = [];
    for (const p of this.parties.values()) if (p.guests[0]!.seat) sat.push(p.x, p.z);
    let clumps = this.clumps;
    if (fresh) {
      const near = clumps.filter((c) => Math.abs(c.x - ex) <= R && Math.abs(c.z - ez) <= R);
      const rank = new Map(near.map((c) => [c, c.rank - before(c.x, c.z)]));
      clumps = near.sort((a, c) => rank.get(a)! - rank.get(c)!);
    }
    for (const c of clumps) {
      if (Math.abs(c.x - ex) > R || Math.abs(c.z - ez) > R || this.parties.has(c.key)) continue;
      const place = this.placeOf(c.x, c.z); if (!place) continue;
      const gap = (place.gap ?? 4) / Math.sqrt(share);
      if (!clear(sat, c.x, c.z, gap * (0.8 + 0.5 * rnd(c.key, 3)))) continue;
      const guests = c.seats.map((s, i): Guest => {
        const o = s * 6, x = S[o]!, y = S[o + 1]!, z = S[o + 2]!, yaw = S[o + 3]!, key = (c.key + i * 7919) | 0;
        const nb = c.seats[i === 0 ? 1 : i - 1];
        const side = nb === undefined ? 0 : (S[nb * 6]! - x) * Math.cos(yaw) - (S[nb * 6 + 2]! - z) * Math.sin(yaw) > 0 ? 1 : -1;
        const r = rest(side ? c.key + (i > 1 ? 1 : 0) : key, place.mood, side, i === 0, fresh && Math.hypot(x - ex, z - ez) < 8);
        // Hips a little further onto the ledge.
        const bx = x + Math.sin(yaw) * 0.07, bz = z + Math.cos(yaw) * 0.07;
        return { key, x: bx, y, z: bz, yaw: yaw + (rnd(key, 8) - 0.5) * 0.3, act: r.act, flip: r.flip, clock: rnd(key, 9) * 10, mood: place.mood, seat: S[o + 4]!, reach: S[o + 5]!, kind: 'rest', bag: false };
      });
      // A bag goes down on the side away from the neighbour.
      const last = guests[guests.length - 1]!, prev = guests[guests.length - 2];
      if (rnd(last.key, 10) < 0.3 && (!prev || (prev.x - last.x) * Math.cos(last.yaw) - (prev.z - last.z) * Math.sin(last.yaw) < 0)) last.bag = true;
      if (guests.some((g) => this.blocked(g.x, g.y, g.z) || (fresh && (Math.hypot(g.x - ex, g.z - ez) < 5 || !clear(passing, g.x, g.z, 1.3))))) continue;
      sat.push(c.x, c.z); add(c.key, c.x, c.z, guests, c.seats);
    }

    // Parties on open paving, one candidate per cell.
    const cells: [number, number, number, Place][] = [];
    for (let i = Math.floor((ex - REACH) / CELL); i <= Math.floor((ex + REACH) / CELL); i++) for (let j = Math.floor((ez - REACH) / CELL); j <= Math.floor((ez + REACH) / CELL); j++) {
      const k = keyOf(i * CELL + 0.25, j * CELL + 0.25), cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL;
      if (this.parties.has(k) || !G.covers(cx, cz)) continue;
      const p = this.placeOf(cx, cz);
      if (!p) continue;
      // Visitors crowd in toward what they came to see.
      const pull = this.lively && p.look ? Math.max(0, 1 - Math.hypot(p.look[0] - cx, p.look[1] - cz) / 45) : 0;
      const front = before(cx, cz);
      if (rnd(k, 4) < p.fill * share + pull * 0.3 + front * 0.4) cells.push([rnd(k, 6) - pull * 0.6 - front, i, j, p]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, p] of cells) {
      const k = keyOf(i * CELL + 0.25, j * CELL + 0.25);
      const pull = this.lively && p.look ? Math.max(0, 1 - Math.hypot(p.look[0] - (i + 0.5) * CELL, p.look[1] - (j + 0.5) * CELL) / 45) : 0;
      const apart = ((p.apart ?? 4.5) / Math.sqrt(Math.max(0.5, share))) * (1 - 0.3 * pull);
      for (let t = 0; t < 8; t++) {
        const x = (i + rnd(k, 20 + t)) * CELL, z = (j + rnd(k, 30 + t)) * CELL, y = G.at(x, z), far = Math.hypot(x - ex, z - ez);
        if (Number.isNaN(y) || (fresh && far < 6.5)) continue;
        if (!clear(mine, x, z, apart) || !clear(theirs, x, z, 2) || !clear(passing, x, z, 1.2) || this.blocked(x, y, z)) continue;
        let view = p.look ? headingOf(p.look[0] - x, p.look[1] - z) : p.mood === 'river' ? waterward(city, x, z) : NaN;
        // Nobody admires a wall a few steps off.
        if (p.more && walled(city, x, z, view)) view = NaN;
        let n = choose(rnd(k, 5), p.mood === 'office' ? [[1, 2.5], [2, 4], [3, 3], [4, 1.2]] : [[1, 1], [2, 4], [3, 4], [4, 2]]);
        // Now and then a guided tour, never two together.
        if (p.tours && rnd(k, 7) < 0.08 && clear(tours, x, z, 60)) n = 5 + (rnd(k, 8) < 0.5 ? 1 : 0);
        const free = (a: number, c: number) => G.open(a, y, c) && !(fresh && Math.hypot(a - ex, c - ez) < 5.5)
          && clear(mine, a, c, 1.8) && clear(theirs, a, c, 1.2) && !this.blocked(a, y, c);
        const eye = fresh && far < 30 ? headingOf(ex - x, ez - z) : undefined;
        // Whoever takes the photograph stays about as far off as those posing, and in view with them.
        const shoot = eye !== undefined && far < 16 ? (a: number, c: number) => Math.hypot(a - ex, c - ez) > Math.max(6.5, far - 1.3) && seen(a, y, c) === seen(x, y, z) : undefined;
        const sc = stage({ key: k, x, z, view, n, mood: p.mood, sun: city.cell(x, z) === COVER ? 0 : sun, free, eye, shoot, lively: this.lively, more: p.more });
        if (!sc) continue;
        if (sc.kind === 'tour') tours.push(x, z);
        add(k, x, z, sc.roles.map((r, q): Guest => ({ ...r, key: (k + q * 7919) | 0, y: G.at(r.x, r.z), clock: sc.clock, mood: p.mood, seat: 0, reach: 0, kind: sc.kind, bag: false })));
        break;
      }
    }
  }

  /** A straight lane over open paving through (x, z), or null. */
  private lane(x: number, z: number, y: number, u: number): [number, number, number, number, number, number] | null {
    let best: [number, number, number, number, number, number] | null = null, score = 0;
    for (let k = 0; k < 12; k++) {
      const a = ((k + u) / 12) * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
      const run = (sg: number) => {
        let d = 0, h = y;
        while (d < 40) {
          const px = x + dx * sg * (d + 1), pz = z + dz * sg * (d + 1), n = this.G.at(px, pz);
          if (!(Math.abs(n - h) < 0.15)) break;
          d++; h = n;
        }
        return d;
      };
      const f = run(1), r = run(-1), len = f + r, sc = len * (0.7 + 0.6 * rnd(k, Math.floor(u * 1e6)));
      if (len >= 14 && sc > score) { score = sc; best = [x - dx * r, z - dz * r, dx, dz, len, r]; }
    }
    return best;
  }

  private stroll(city: City, ex: number, ez: number, share: number, dt: number, fresh: boolean, seen: Seen) {
    const p = this.placeOf(ex, ez), want = p ? Math.round(p.walk * share * (this.lively ? (p.mood === 'sight' ? 1.3 : 1.7) : 1)) : 0;
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!, m = w.pace * dt;
      w.s += m; w.travel += m;
      const left = w.len - w.s, far = Math.hypot(w.x - ex, w.z - ez);
      w.fade = Math.min(1, w.fade + dt, Math.max(0, left - 0.5), Math.max(0, (REACH + 10 - far) / 5));
      if (left < 0.5 || far > REACH + 10) { this.walkers.splice(i, 1); continue; }
      if (far < 35) this.avoid(w, dt);
      this.place(w);
    }
    if (!p || this.walkers.length >= want) return;
    const first = fresh ? Math.round(want * (this.lively ? 0.35 : 0.2)) : 0;
    for (let tries = fresh ? want * 16 : 2; tries > 0 && this.walkers.length < want; tries--) {
      const key = (++this.born * 2654435761) | 0, u = (k: number) => rnd(key, k);
      // The first few set off in the middle distance in view.
      const front = this.walkers.length < first && tries > want * 6;
      const a = u(1) * 6.283, d = front ? 8 + 10 * u(2) : 7 + 30 * Math.sqrt(u(2)), x = ex + Math.cos(a) * d, z = ez + Math.sin(a) * d, y = this.G.at(x, z);
      if (Number.isNaN(y) || (front && !seen(x, y, z)) || this.walkers.some((w) => Math.hypot(w.x - x, w.z - z) < 3) || (fresh && this.crowded(x, z))) continue;
      const L = this.lane(x, z, y, u(3)); if (!L) continue;
      let [ax, az, dx, dz, len, s] = L;
      if (len - s < 8 || (s >= 8 && u(4) < 0.5)) { ax += dx * len; az += dz * len; dx = -dx; dz = -dz; s = len - s; }
      // Later arrivals set off from the end of the lane, out of sight or far off.
      if (!fresh) s = 0.5;
      const sx = ax + dx * s, sz = az + dz * s, far = Math.hypot(sx - ex, sz - ez);
      if (len - s < 6 || far > REACH || (!fresh && far < 30 && seen(sx, y, sz)) || this.blocked(sx, y, sz)) continue;
      const wide = (q: number) => this.G.open(ax + dx * q - dz * 0.6, y, az + dz * q + dx * 0.6) && this.G.open(ax + dx * q + dz * 0.6, y, az + dz * q - dx * 0.6);
      const pair = u(5) < 0.45 && wide(0) && wide(len / 2) && wide(len), pace = (p.mood === 'office' ? 1.2 : 1.0) + 0.3 * u(6) - (pair ? 0.1 : 0), covered = city.cell(x, z) === COVER;
      const made: Walker[] = [];
      for (let j = 0; j < (pair ? 2 : 1); j++) {
        const w: Walker = { key: (key + j * 7919) | 0, ax, az, dx, dz, len, s: Math.max(0, s - j * 0.25), side: pair ? (j ? 0.4 : -0.4) : 0, give: 0, aim: 0, think: j * 0.1, pace, travel: j * 0.5, x: 0, y, z: 0, yaw: 0, mood: p.mood, fade: fresh ? 1 : 0, lead: !j, pair, covered };
        if (fresh && far < 30) {
          // Already stepped aside for anyone standing close, and not setting off through them.
          w.give = w.aim = this.room(w, 0, 4);
          if (!this.passable(w)) break;
        }
        this.place(w); made.push(w);
      }
      if (made.length === (pair ? 2 : 1)) this.walkers.push(...made);
    }
  }

  private crowded(x: number, z: number) {
    for (const p of this.parties.values()) if (Math.abs(p.x - x) < 6 && Math.abs(p.z - z) < 6) for (const g of p.guests) if (Math.hypot(g.x - x, g.z - z) < (g.seat ? 1.6 : 1.3)) return true;
    const O = this.others;
    for (let q = 0; q < O.length; q += 3) if (Math.abs(O[q]! - x) < 1.2 && Math.abs(O[q + 2]! - z) < 1.2) return true;
    return false;
  }

  /** Calls `f` with everyone standing or resting near (x, z); someone seated takes up the room their legs do. */
  private around(x: number, z: number, r: number, f: (x: number, z: number) => void) {
    for (const p of this.parties.values()) {
      if (!p.on || Math.abs(p.x - x) > r + 5 || Math.abs(p.z - z) > r + 5) continue;
      for (const g of p.guests) {
        f(g.x, g.z);
        if (g.seat) f(g.x - Math.sin(g.yaw) * 0.45, g.z - Math.cos(g.yaw) * 0.45);
      }
    }
    const O = this.others;
    for (let q = 0; q < O.length; q += 3) if (Math.abs(O[q]! - x) < r + 3 && Math.abs(O[q + 2]! - z) < r + 3) f(O[q]!, O[q + 2]!);
    const G = this.guests;
    for (let q = 0; q < G.length; q += 3) if (Math.abs(G[q]! - x) < r + 3 && Math.abs(G[q + 2]! - z) < r + 3) f(G[q]!, G[q + 2]!);
  }

  private hits: number[] = [];
  /** The sideways step that keeps a walker clear of everyone in the next `ahead` metres. */
  private room(w: Walker, from: number, ahead: number) {
    const rx = -w.dz, rz = w.dx, cx = w.ax + w.dx * w.s + rx * w.side, cz = w.az + w.dz * w.s + rz * w.side, H = this.hits;
    H.length = 0;
    this.around(cx, cz, ahead, (x, z) => {
      const ox = x - cx, oz = z - cz, f = ox * w.dx + oz * w.dz, l = ox * rx + oz * rz;
      if (f > -0.6 && f < ahead && Math.abs(l) < 3.2) H.push(l, f);
    });
    if (!H.length) return 0;
    let best = from, score = -Infinity;
    for (let k = 0; k <= 16; k++) {
      const g = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25;
      let gap = 1.0;
      for (let q = 0; q < H.length; q += 2) gap = Math.min(gap, Math.abs(H[q]! - g) + Math.max(0, H[q + 1]! - 3) * 0.1);
      const sc = gap * 4 - Math.abs(g) * 0.3 - Math.abs(g - from) * 0.5;
      if (sc <= score) continue;
      if (g !== 0 && !(this.G.open(cx + rx * g, w.y, cz + rz * g) && this.G.open(cx + rx * g + w.dx * 1.5, w.y, cz + rz * g + w.dz * 1.5))) continue;
      score = sc; best = g;
    }
    return best;
  }

  /** Whether a walker can go on for a few metres without brushing anyone. */
  private passable(w: Walker) {
    const l = w.side + w.give, cx = w.ax + w.dx * w.s - w.dz * l, cz = w.az + w.dz * w.s + w.dx * l;
    let ok = true;
    this.around(cx, cz, 6, (x, z) => {
      const ox = x - cx, oz = z - cz, f = ox * w.dx + oz * w.dz;
      if (f > -0.8 && f < 5 && Math.abs(oz * w.dx - ox * w.dz) < 0.7) ok = false;
    });
    return ok;
  }

  /** Steps aside for people standing ahead. */
  private avoid(w: Walker, dt: number) {
    if (dt <= 0) return;
    w.think -= dt;
    if (w.think <= 0) { w.think = 0.25; w.aim = this.room(w, w.aim, 4); }
    const rx = -w.dz, rz = w.dx, cx = w.ax + w.dx * w.s + rx * w.side, cz = w.az + w.dz * w.s + rz * w.side;
    const d = w.aim - w.give, g = w.give + Math.sign(d) * Math.min(Math.abs(d), (w.aim ? 0.8 : 0.4) * dt);
    if (g !== w.give && (Math.abs(g) < Math.abs(w.give) || this.G.open(cx + rx * g, w.y, cz + rz * g))) w.give = g;
  }

  private place(w: Walker) {
    const l = w.side + w.give;
    w.x = w.ax + w.dx * w.s - w.dz * l; w.z = w.az + w.dz * w.s + w.dx * l;
    const y = this.G.at(w.x, w.z); if (!Number.isNaN(y)) w.y = y;
    w.yaw = headingOf(w.dx, w.dz);
  }
}

/** Whether a building stands close ahead along heading `h`. */
function walled(city: City, x: number, z: number, h: number) {
  if (Number.isNaN(h)) return false;
  for (const d of [3, 6, 9, 12]) if (city.cell(x - Math.sin(h) * d, z - Math.cos(h) * d) === BLDG) return true;
  return false;
}

/** Heading toward nearby water, or NaN. */
export function waterward(city: City, x: number, z: number) {
  for (const d of [8, 14, 22, 32]) {
    let sx = 0, sz = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 6.283, dx = Math.cos(a), dz = Math.sin(a);
      if (city.cell(x + dx * d, z + dz * d) === WATER) { sx += dx; sz += dz; }
    }
    if (Math.hypot(sx, sz) > 0.5) return headingOf(sx, sz);
  }
  return NaN;
}
