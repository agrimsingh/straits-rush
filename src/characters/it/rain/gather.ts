/** Extra people in the rain: some wait under cover, others hurry across open paving, a few stop under umbrellas. */
import type { City } from '../../../world/crowds/sim/city';
import { BLDG, COVER, DECKC, GREEN, OPEN, PAVED, ROAD } from '../../../world/crowds/sim/raster';
import { isLocomotion, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import { waterward } from '../pedfit/gather';
import type { Grounds } from '../pedfit/grounds';
import { choose, headingOf, placeAt, placeNamed, rnd, wrap, type Mood, type Place } from '../pedfit/scenes';
import { nooks, type CoverMap, type Nook } from './cover';

export type Role = 'solo' | 'lead' | 'mate' | 'share' | 'join';
export interface Guest { key: number; party: number; x: number; y: number; z: number; yaw: number; role: Role; dry: boolean; view: boolean; mood: Mood }
export interface Party { key: number; x: number; z: number; guests: Guest[]; fade: number; on: boolean }
export interface Walker {
  key: number; party: number; ax: number; az: number; dx: number; dz: number; len: number; s: number; side: number; give: number; aim: number; think: number;
  pace: number; travel: number; x: number; y: number; z: number; yaw: number; mood: Mood; fade: number; role: Role; hurry: boolean; mate?: Walker;
}
export interface Amounts { shelter: number; walk: number; stand: number; hurry: number; share: number }

type Seen = (x: number, y: number, z: number) => boolean;
const REACH = 48, CELL = 5;
const keyOf = (x: number, z: number) => (Math.imul(Math.round(x * 4), 73856093) ^ Math.imul(Math.round(z * 4), 19349663)) | 0;
const beside = (x: number, z: number, h: number, r: number): [number, number] => [x + Math.cos(h) * r, z - Math.sin(h) * r];

export class Gather {
  parties = new Map<number, Party>();
  walkers: Walker[] = [];
  found: Nook[] = [];
  private at = [Infinity, Infinity]; private born = 0; private check = 0; private version = -1;
  private others: number[] = [];
  private map: CoverMap | null = null;

  constructor(private G: Grounds | null, private blocked: (x: number, y: number, z: number) => boolean, private moodAt: (x: number, z: number) => Mood) {}
  placeOf(x: number, z: number): Place | null { return placeNamed(this.G?.idAt(x, z)) ?? placeAt(x, z); }
  reset() { this.parties.clear(); this.walkers = []; this.at = [Infinity, Infinity]; this.born = 0; this.version = -1; }

  /** Ground someone may walk on, or NaN. */
  private ground(city: City, x: number, z: number) {
    const g = this.G?.at(x, z) ?? NaN;
    if (g === g) return g;
    if (this.G?.covers(x, z) || !this.map) return NaN;
    const c = city.cell(x, z);
    if (c !== PAVED && c !== COVER) return NaN;
    const y = this.map.stand(x, z);
    return Math.abs(y - city.floor(x, z)) < 0.3 && this.map.roomy(x, y, z, 0.5) ? y : NaN;
  }

  /** Returns true when everything was laid out afresh. */
  follow(city: City, b: CrowdBuffer, map: CoverMap | null, version: number, ex: number, ez: number, A: Amounts, dt: number, seen: Seen) {
    const moved = Math.hypot(ex - this.at[0]!, ez - this.at[1]!), fresh = !(moved < 45);
    if (fresh) { this.parties.clear(); this.walkers = []; }
    this.map = map;
    if (fresh || moved > 12 || version !== this.version) {
      this.at = [ex, ez];
      if (map && version !== this.version) {
        this.found = nooks(map, (x, y, z, ox, oz, deep = 0) => {
          const c = city.cell(x, z);
          if (c !== PAVED && c !== COVER && c !== OPEN && c !== BLDG) return false;
          if (Math.abs(city.floor(x, z) - y) > 0.6 || this.blocked(x, y, z) || city.src.onRoad?.(x, y, z)) return false;
          // The way out leads onto open street.
          const street = (d: number) => { d += deep; const o = city.cell(x + ox * d, z + oz * d); return o === PAVED || o === OPEN || o === GREEN || o === DECKC || (o === ROAD && c !== BLDG); };
          return street(3) || (city.cell(x + ox * 3, z + oz * 3) === COVER && street(6));
        });
      }
      this.version = version;
      this.lay(city, b, ex, ez, A, fresh, seen);
    }
    this.check -= dt;
    if (fresh || this.check <= 0) {
      this.check = 0.5;
      const O = this.others; O.length = 0;
      for (let i = 0; i < b.count; i++) if (Math.abs(b.x[i]! - ex) < REACH + 5 && Math.abs(b.z[i]! - ez) < REACH + 5 && !isLocomotion(b.clip[i]!) && b.fade[i]! > 0.5) O.push(b.x[i]!, b.y[i]!, b.z[i]!);
      for (const p of this.parties.values()) {
        let clash = false;
        for (let q = 0; q < O.length && !clash; q += 3) {
          if (Math.abs(O[q]! - p.x) > 3 || Math.abs(O[q + 2]! - p.z) > 3) continue;
          for (const g of p.guests) if (Math.abs(O[q]! - g.x) < 0.7 && Math.abs(O[q + 2]! - g.z) < 0.7 && Math.abs(O[q + 1]! - g.y) < 1.5) { clash = true; break; }
        }
        if (clash) p.on = false; else if (!p.on && (fresh || !seen(p.x, p.guests[0]!.y, p.z))) p.on = true;
        if (fresh) p.fade = p.on ? 1 : 0;
      }
    }
    for (const p of this.parties.values()) p.fade = p.on ? Math.min(1, p.fade + dt) : Math.max(0, p.fade - dt * 1.5);
    this.stroll(city, ex, ez, A, dt, fresh, seen);
    return fresh;
  }

  private lay(city: City, b: CrowdBuffer, ex: number, ez: number, A: Amounts, fresh: boolean, seen: Seen) {
    for (const [k, p] of this.parties) if (Math.hypot(p.x - ex, p.z - ez) > REACH + 20) this.parties.delete(k);
    const theirs: number[] = [];
    for (let i = 0; i < b.count; i++) if (Math.abs(b.x[i]! - ex) < REACH + 10 && Math.abs(b.z[i]! - ez) < REACH + 10 && (fresh || !isLocomotion(b.clip[i]!))) theirs.push(b.x[i]!, b.z[i]!);
    const clear = (x: number, z: number, r: number) => { for (let q = 0; q < theirs.length; q += 2) if ((theirs[q]! - x) ** 2 + (theirs[q + 1]! - z) ** 2 < r * r) return false; return true; };
    const apart = (x: number, z: number, r: number, dry: boolean) => { for (const p of this.parties.values()) if (p.guests[0]!.dry === dry && Math.hypot(p.x - x, p.z - z) < r) return false; return true; };
    const front = (x: number, y: number, z: number) => { const d = Math.hypot(x - ex, z - ez); return fresh && d > 6 && d < 26 && seen(x, y, z) ? 1 : 0; };
    const add = (key: number, x: number, z: number, guests: Guest[]) => {
      const hide = !fresh && Math.hypot(x - ex, z - ez) < 40 && seen(x, guests[0]!.y, z);
      this.parties.set(key, { key, x, z, guests, fade: fresh ? 1 : 0, on: !hide });
    };
    const guest = (party: number, i: number, x: number, y: number, z: number, yaw: number, role: Role, dry: boolean, view: boolean, mood: Mood): Guest => ({ key: (party + i * 7919) | 0, party, x, y, z, yaw, role, dry, view, mood });

    // Under cover, in loose knots.
    const M = this.map;
    if (M && A.shelter > 0) {
      const list = this.found.filter((n) => Math.hypot(n.x - ex, n.z - ez) < REACH && !this.parties.has(n.key))
        .map((n) => [rnd(n.key, 1) - 0.6 * front(n.x, n.y, n.z), n] as const).sort((p, q) => p[0] - q[0]);
      let have = 0;
      for (const p of this.parties.values()) if (p.guests[0]!.dry) have += p.guests.length;
      const most = Math.round(A.shelter);
      for (const [, n] of list) {
        if (have >= most) break;
        const u = (k: number) => rnd(n.key, k);
        if (Math.hypot(n.x - ex, n.z - ez) < 6 || !apart(n.x, n.z, 2.2 + 2.5 * u(2), true) || !clear(n.x, n.z, 1.2)) continue;
        const mood = this.moodAt(n.x, n.z), h = headingOf(n.ox, n.oz) + (u(3) - 0.5) * 0.8;
        const fits = (x: number, z: number) => M.covered(x, n.y, z) && M.roomy(x, n.y, z, 0.3) && clear(x, z, 0.9);
        const size = choose(u(4), [[1, 5], [2, 4], [3, 1.5]]);
        const g: Guest[] = [];
        if (size >= 2) {
          const [mx, mz] = beside(n.x, n.z, h, 0.95);
          if (fits(mx, mz)) {
            const chat = u(5) < 0.55;
            g.push(guest(n.key, 0, n.x, n.y, n.z, chat ? h - 1.0 : h, chat ? 'lead' : 'solo', true, false, mood), guest(n.key, 1, mx, M.stand(mx, mz), mz, chat ? h + 1.0 : h + 0.3, chat ? 'mate' : 'solo', true, false, mood));
            const [tx, tz] = beside(n.x, n.z, h, -1.3);
            if (size === 3 && fits(tx, tz)) g.push(guest(n.key, 2, tx, M.stand(tx, tz), tz, h - 0.2, 'solo', true, false, mood));
          }
        }
        if (!g.length) g.push(guest(n.key, 0, n.x, n.y, n.z, h, 'solo', true, false, mood));
        have += g.length; add(n.key, n.x, n.z, g);
      }
    }

    // A few stop in the open under umbrellas.
    if (!this.G || A.stand <= 0) return;
    const G = this.G, cells: [number, number, number, Place][] = [];
    for (let i = Math.floor((ex - REACH) / CELL); i <= Math.floor((ex + REACH) / CELL); i++) for (let j = Math.floor((ez - REACH) / CELL); j <= Math.floor((ez + REACH) / CELL); j++) {
      const k = keyOf(i * CELL + 0.25, j * CELL + 0.25), cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL;
      if (this.parties.has(k) || !G.covers(cx, cz)) continue;
      const p = this.placeOf(cx, cz); if (!p) continue;
      const f = front(cx, cz, 4);
      if (rnd(k, 4) < p.fill * A.stand + f * 0.3 * A.stand) cells.push([rnd(k, 6) - f * 0.5, i, j, p]);
    }
    cells.sort((p, q) => p[0] - q[0]);
    for (const [, i, j, p] of cells) {
      const k = keyOf(i * CELL + 0.25, j * CELL + 0.25), u = (n: number) => rnd(k, n);
      const gap = (p.apart ?? 4.5) / Math.sqrt(Math.max(0.3, A.stand));
      for (let t = 0; t < 6; t++) {
        const x = (i + u(20 + t)) * CELL, z = (j + u(30 + t)) * CELL, y = G.at(x, z), far = Math.hypot(x - ex, z - ez);
        if (Number.isNaN(y) || far < 6 || !apart(x, z, gap, false) || !clear(x, z, 2) || this.blocked(x, y, z) || M?.roofed(x, y, z)) continue;
        const view = p.look ? headingOf(p.look[0] - x, p.look[1] - z) : p.mood === 'river' ? waterward(city, x, z) : NaN;
        let h = Number.isNaN(view) ? (fresh && far < 30 ? headingOf(ex - x, ez - z) + (u(7) - 0.5) * 2.6 : u(7) * 6.283) : view + (u(7) - 0.5) * 0.6;
        if (fresh && far < 20 && !Number.isNaN(view)) { const d = wrap(headingOf(ex - x, ez - z) - h); if (Math.abs(d) > 2.2) h += Math.sign(d) * 0.7; }
        const kind = choose(u(8), [['solo', 5], ['share', 2.5 * A.share], ['pair', 2.5]]);
        const has = !Number.isNaN(view), g: Guest[] = [];
        if (kind === 'share') {
          const [mx, mz] = beside(x, z, h, -0.46);
          if (G.open(mx, y, mz) && !this.blocked(mx, y, mz)) g.push(guest(k, 0, x, y, z, h, 'share', false, has, p.mood), guest(k, 1, mx, y, mz, h - 0.15, 'join', false, has, p.mood));
        } else if (kind === 'pair') {
          const [mx, mz] = beside(x, z, h, 1.35);
          if (G.open(mx, y, mz) && !this.blocked(mx, y, mz)) g.push(guest(k, 0, x, y, z, has ? h - 0.3 : h - 1.1, 'lead', false, has, p.mood), guest(k, 1, mx, y, mz, has ? h + 0.3 : h + 1.1, 'mate', false, has, p.mood));
        }
        // A third friend beside the others.
        if (g.length && u(9) < 0.5) {
          const [tx, tz] = beside(x, z, h, kind === 'share' ? 1.25 : -1.3);
          if (G.open(tx, y, tz) && !this.blocked(tx, y, tz) && clear(tx, tz, 1.2)) g.push(guest(k, 2, tx, y, tz, h + (kind === 'share' ? 0.5 : -0.5), 'solo', false, has, p.mood));
        }
        if (!g.length) g.push(guest(k, 0, x, y, z, h, 'solo', false, has, p.mood));
        add(k, x, z, g);
        break;
      }
    }
  }

  private lane(city: City, x: number, z: number, y: number, u: number) {
    let best: [number, number, number, number, number, number] | null = null, score = 0;
    for (let k = 0; k < 10; k++) {
      const a = ((k + u) / 10) * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
      const run = (sg: number) => {
        let d = 0, h = y;
        while (d < 36) { const n = this.ground(city, x + dx * sg * (d + 1), z + dz * sg * (d + 1)); if (!(Math.abs(n - h) < 0.15)) break; d++; h = n; }
        return d;
      };
      const f = run(1), r = run(-1), len = f + r, sc = len * (0.7 + 0.6 * rnd(k, Math.floor(u * 1e6)));
      if (len >= 14 && sc > score) { score = sc; best = [x - dx * r, z - dz * r, dx, dz, len, r]; }
    }
    return best;
  }

  private stroll(city: City, ex: number, ez: number, A: Amounts, dt: number, fresh: boolean, seen: Seen) {
    const p = this.placeOf(ex, ez), want = Math.round((p ? Math.max(12, p.walk) : 6) * A.walk);
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i]!, m = w.pace * dt;
      w.s += m; w.travel += m;
      const left = w.len - w.s, far = Math.hypot(w.x - ex, w.z - ez);
      w.fade = Math.min(1, w.fade + dt, Math.max(0, left - 0.5), Math.max(0, (REACH + 8 - far) / 5));
      if (left < 0.5 || far > REACH + 8) { this.walkers.splice(i, 1); continue; }
      if (w.role === 'join' && w.mate) w.give = w.mate.give;
      else if (far < 35 && dt > 0) this.avoid(city, w, dt);
      this.place(city, w);
    }
    if (this.walkers.length >= want) return;
    const first = fresh ? Math.round(want * 0.5) : 0;
    for (let tries = fresh ? want * 12 : 2; tries > 0 && this.walkers.length < want; tries--) {
      const key = Math.floor(rnd(++this.born, 991) * 2 ** 31) | 0, u = (k: number) => rnd(key, k);
      const front = this.walkers.length < first && tries > want * 5;
      const a = u(1) * 6.283, d = front ? 8 + 16 * u(2) : 8 + 32 * Math.sqrt(u(2)), x = ex + Math.cos(a) * d, z = ez + Math.sin(a) * d, y = this.ground(city, x, z);
      if (Number.isNaN(y) || (front && !seen(x, y, z)) || this.walkers.some((w) => Math.hypot(w.x - x, w.z - z) < 2.6) || this.crowded(x, z)) continue;
      const L = this.lane(city, x, z, y, u(3)); if (!L) continue;
      let [ax, az, dx, dz, len, s] = L;
      if (len - s < 8 || (s >= 8 && u(4) < 0.5)) { ax += dx * len; az += dz * len; dx = -dx; dz = -dz; s = len - s; }
      if (!fresh) s = 0.5;
      const sx = ax + dx * s, sz = az + dz * s, far = Math.hypot(sx - ex, sz - ez);
      if (len - s < 6 || far > REACH || (!fresh && far < 30 && seen(sx, y, sz)) || this.blocked(sx, y, sz)) continue;
      const wide = (q: number) => Math.abs(this.ground(city, ax + dx * q + dz * 0.8, az + dz * q - dx * 0.8) - y) < 0.3;
      const pair = u(5) < 0.25 * A.share && wide(0) && wide(len / 2) && wide(len), hurry = !pair && u(6) < A.hurry;
      const mood = p?.mood ?? this.moodAt(x, z);
      const pace = hurry ? 1.9 + 0.3 * u(7) : (mood === 'office' ? 1.45 : 1.25) + 0.3 * u(7) - (pair ? 0.15 : 0);
      const make = (j: number): Walker => ({ key: (key + j * 7919) | 0, party: key, ax, az, dx, dz, len, s, side: pair ? (j ? -0.23 : 0.23) : 0, give: 0, aim: 0, think: 0, pace, travel: j * 0.5, x: 0, y, z: 0, yaw: 0, mood, fade: fresh ? 1 : 0, role: pair ? (j ? 'join' : 'share') : 'solo', hurry });
      const w = make(0);
      w.give = w.aim = this.room(city, w, 0, 5);
      this.place(city, w);
      if (this.crowded(w.x, w.z)) continue;
      this.walkers.push(w);
      if (pair) { const m = make(1); m.mate = w; w.mate = m; m.give = w.give; this.place(city, m); this.walkers.push(m); }
    }
  }

  private around(x: number, z: number, r: number, f: (x: number, z: number) => void) {
    for (const p of this.parties.values()) if (p.on && Math.abs(p.x - x) < r + 3 && Math.abs(p.z - z) < r + 3) for (const g of p.guests) f(g.x, g.z);
    const O = this.others;
    for (let q = 0; q < O.length; q += 3) if (Math.abs(O[q]! - x) < r + 3 && Math.abs(O[q + 2]! - z) < r + 3) f(O[q]!, O[q + 2]!);
  }
  private crowded(x: number, z: number) { let c = false; this.around(x, z, 2, (a, b) => { if (Math.hypot(a - x, b - z) < 1.4) c = true; }); return c; }

  private hits: number[] = [];
  private room(city: City, w: Walker, from: number, ahead: number) {
    const rx = -w.dz, rz = w.dx, cx = w.ax + w.dx * w.s + rx * w.side, cz = w.az + w.dz * w.s + rz * w.side, H = this.hits;
    H.length = 0;
    this.around(cx, cz, ahead, (x, z) => {
      const ox = x - cx, oz = z - cz, f = ox * w.dx + oz * w.dz, l = ox * rx + oz * rz;
      if (f > -0.6 && f < ahead && Math.abs(l) < 3.5) H.push(l, f);
    });
    if (!H.length) return 0;
    let best = from, score = -Infinity;
    for (let k = 0; k <= 16; k++) {
      const g = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3;
      let gap = 1.3;
      for (let q = 0; q < H.length; q += 2) gap = Math.min(gap, Math.abs(H[q]! - g) + Math.max(0, H[q + 1]! - 3) * 0.1);
      const sc = gap * 4 - Math.abs(g) * 0.3 - Math.abs(g - from) * 0.5;
      if (sc <= score) continue;
      if (g !== 0 && !(Math.abs(this.ground(city, cx + rx * g, cz + rz * g) - w.y) < 0.2 && Math.abs(this.ground(city, cx + rx * g + w.dx * 1.5, cz + rz * g + w.dz * 1.5) - w.y) < 0.2)) continue;
      score = sc; best = g;
    }
    return best;
  }
  private avoid(city: City, w: Walker, dt: number) {
    w.think -= dt;
    if (w.think <= 0) { w.think = 0.25; w.aim = this.room(city, w, w.aim, 4.5); }
    const d = w.aim - w.give, g = w.give + Math.sign(d) * Math.min(Math.abs(d), (w.aim ? 0.9 : 0.4) * dt);
    if (g === w.give) return;
    const l = w.side + g;
    if (Math.abs(g) < Math.abs(w.give) || Math.abs(this.ground(city, w.ax + w.dx * w.s - w.dz * l, w.az + w.dz * w.s + w.dx * l) - w.y) < 0.2) w.give = g;
  }
  private place(city: City, w: Walker) {
    const l = w.side + w.give;
    w.x = w.ax + w.dx * w.s - w.dz * l; w.z = w.az + w.dz * w.s + w.dx * l;
    const y = this.G?.at(w.x, w.z) ?? NaN, f = y === y ? y : this.map?.stand(w.x, w.z) ?? NaN;
    if (Math.abs(f - w.y) < 0.3) w.y = f; else if (y !== y && !this.map) w.y = city.floor(w.x, w.z);
    w.yaw = headingOf(w.dx, w.dz);
  }
}
