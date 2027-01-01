/** Seats the audience on the Event Plaza terraces and decides where each sitter looks. Node-safe. */
import { BODY, CLIP, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import type { City, Haunt } from '../../../world/crowds/sim/city';
import type { CrowdSim } from '../../../world/crowds/sim/crowd';
import { inRing } from '../../../world/crowds/sim/geom';
import { P, showLevel } from '../../../world/crowds/sim/profiles';
import { GREEN } from '../../../world/crowds/sim/raster';
import { kidScale } from '../../kit/kids';
import type { Relief } from '../pedfit/relief';
import { headingOf, rnd, takes, walking, wrap } from '../promenade/cast';
import type { Casting, Part } from './casting';
import { besideTerraces, inAisle, onTerrace, terraceAt, terraceStation, terracesOf, type Terrace } from './site';

const M_PATH = 2;
export const LIMIT = 120;
/** The middle of the Event Plaza and the show it faces. */
export const PLAZA = [603, -130] as const;
const SHOW = [470, -215] as const;

export interface Spot { part: Part; x: number; y: number; z: number; yaw: number }
interface Group { id: number; m: Sitter[]; turn: number; speaker: number }
export interface Sitter extends Spot {
  uid: number; k: number; scale: number; seed: number; gain: number; fade: number; fresh: boolean;
  group: Group; look: number; nod: number; twist: number; gest: number;
  /** Slot of the simulation's buffer this frame, or -1. */
  slot: number;
  /** How far this sitter has come over from the day crowd. */
  share: number;
}

const clamp = (v: number, a: number) => (v < -a ? -a : v > a ? a : v);
const cell = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
const cellKey = (x: number, z: number) => cell(Math.floor(x / 2), Math.floor(z / 2));

function choose<T>(u: number, o: [T, number][]): T {
  let t = 0; for (const [, w] of o) t += w;
  let r = u * t; for (const [v, w] of o) if ((r -= w) <= 0) return v;
  return o[o.length - 1]![0];
}

/** A party sitting side by side on a terrace, `depth` metres in from its lower edge. */
export function seatRow(T: Terrace, s: number, depth: number, n: number, key: number, show: number, open: (x: number, z: number) => boolean): Spot[] | null {
  const spots: Spot[] = [];
  const gap = 0.78 + rnd(key, 459) * 0.22, swing = (rnd(key, 458) - 0.5) * 0.5, close = rnd(key, 457) < 0.3 ? 0.55 : 0.2;
  // Which way to turn toward the next seat along.
  const a = onTerrace(T, s, depth), b = onTerrace(T, s + 1, depth), inward = -Math.sign((b.x - a.x) * Math.cos(a.yaw) - (b.z - a.z) * Math.sin(a.yaw));
  for (let k = 0; k < n; k++) {
    const u = (i: number) => rnd(key, 460 + k * 7 + i), o = onTerrace(T, s + k * gap, Math.max(0.9, Math.min(3.05, depth + (u(0) - 0.5) * 0.5)));
    if ((T.arc ? inAisle(T, o.x, o.z) : !inRing(o.x, o.z, T.deck.ring)) || !open(o.x, o.z)) return null;
    const part = choose<Part>(u(1), [['sit', 7], ['sitfilm', 0.4 + 0.5 * show], ['sitphone', 1.5], ['sittalk', n > 1 ? 1.4 : 0]]);
    const turn = wrap(headingOf(SHOW[0] - o.x, SHOW[1] - o.z) - o.yaw) * 0.4;
    spots.push({ part, x: o.x, z: o.z, y: T.y, yaw: o.yaw + turn + swing + inward * clamp((k - (n - 1) / 2) * 2, 1) * close + (u(2) - 0.5) * 0.5 });
  }
  return spots;
}

/** The parties the audience adds to a terrace: three loose rows in clumps, with gaps between. */
export function fillTerrace(T: Terrace, fill: number, show: number, open: (x: number, z: number) => boolean, seat: (key: number, S: Spot[]) => void, skip: (key: number, x: number, z: number) => boolean = () => false) {
  for (let row = 0; row < 3; row++) {
    let s = 1.5 + rnd(T.k, row) * 3;
    for (let q = 0; s < T.len - 3; q++) {
      const key = 9000 + T.k * 600 + row * 200 + q, u = (i: number) => rnd(key, i);
      const n = u(1) < 0.15 ? 1 : u(1) < 0.6 ? 2 : u(1) < 0.85 ? 3 : 4;
      const clump = 0.5 + 0.5 * Math.sin((s / T.len) * 14 + T.k * 0.9), aisle = !T.arc && Math.abs(((s / T.len) * 3 + (T.k % 3) * 0.2) % 1 - 0.5) > 0.46;
      const at = onTerrace(T, s, 1.5);
      if (!aisle && !skip(key, at.x, at.z) && u(2) < fill * (0.6 + 1.0 * clump) * [0.95, 0.85, 0.7][row]!) {
        const S = seatRow(T, s, row === 0 ? 0.8 + u(4) * 0.3 : row === 1 ? 1.8 + u(4) * 0.3 : 2.8 + u(4) * 0.2, n, key, show, open);
        if (S) seat(key, S);
      }
      s += n * 0.8 + 0.2 + u(5) * u(6) * 2.2;
    }
  }
}

/** A party sitting on open ground, facing `h`. */
export function seatGround(x: number, y: number, z: number, h: number, n: number, key: number, open: (x: number, z: number) => boolean): Spot[] | null {
  const j = (k: number, a: number) => (rnd(key, 200 + k) - 0.5) * 2 * a;
  const fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h), m = Math.min(n, 3), S: Spot[] = [];
  const at = (side: number, fwd: number, yaw: number, part: Part) => S.push({ part, x: x + rx * side + fx * fwd, y, z: z + rz * side + fz * fwd, yaw });
  for (let k = 0; k < m; k++) {
    const c = k - (m - 1) / 2;
    at(c * 0.85 + j(k, 0.05), Math.abs(c) * 0.1 + j(k + 20, 0.07) + j(k + 80, 0.3), h + Math.sign(c) * 0.35 * Math.min(1, Math.abs(c) * 1.5) + j(k + 40, 0.1) + j(k + 60, 0.3),
      choose<Part>(rnd(key, 90 + k), [['sit', 5], ['sitfilm', 1.2], ['sitphone', 1.3], ['sittalk', 1.5]]));
  }
  for (let k = 3; k < n; k++) at((k - 3) * 0.85 - 0.4, -1.35, h + j(k, 0.2), 'sit');
  return S.every((s) => open(s.x, s.z)) ? S : null;
}

export class Audience {
  /** Everyone who may be drawn this frame. */
  readonly list: Sitter[] = [];
  /** Slots of the simulation's buffer drawn here. */
  readonly taken: number[] = [];
  private grid = new Map<number, Sitter[]>();
  /** Everyone seated, drawn or not, each party in order. */
  all: Sitter[] = [];
  /** Simulation visitors who sat down. They stay seated whatever their counterpart does. */
  private held = new Map<number, Sitter>();
  /** Simulation visitors left standing, with the frame they were last seen. */
  private left = new Map<number, number>();
  private lanes = new Map<number, number[]>();
  private terraces: Terrace[] = [];
  private nextId = 0x50000000;
  private at = [Infinity, Infinity];
  private frame = 0;
  private since = 0;
  private city: City | null = null;
  private sim!: CrowdSim;
  private ex = 0; private ez = 0;
  private time = 0;
  private live = false;
  private here = 0;
  private ground: Relief | null = null;

  /** The measured ground, once it is known. */
  measure(R: Relief | null) { if (R && R !== this.ground) { this.ground = R; this.reset(); } }
  /** Height of the drawn floor under someone at (x, y, z), or NaN where nobody can sit. */
  private floor(x: number, y: number, z: number) {
    const R = this.ground;
    if (!R || !R.covers(x, y, z)) return y;
    const g = R.ground(x, z);
    return Math.abs(g - y) < 0.25 ? g : NaN;
  }
  /** Whether seat and feet rest on one level of open floor. */
  private fits(s: Spot) {
    if (!this.ground) return true;
    const g = this.floor(s.x, s.y, s.z);
    if (g !== g) return false;
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    for (const d of [0.55, -0.25]) if (!(Math.abs(this.floor(s.x + fx * d, s.y, s.z + fz * d) - g) < 0.1)) return false;
    return true;
  }
  private fitted(S: Spot[] | null) { return S && S.every((s) => this.fits(s)) ? S : null; }

  constructor(readonly cast: Casting, public seats: number) {}

  reset() { this.grid.clear(); this.all = []; this.held.clear(); this.left.clear(); this.list.length = 0; this.taken.length = 0; this.at = [Infinity, Infinity]; this.since = 0; this.live = false; this.here = 0; }

  /** Whether the audience has taken over (x, z), so nobody else should be stood there. */
  owns(x: number, z: number) { return this.live && !!terraceAt(this.terraces, x, z); }

  private clear(x: number, y: number, z: number, gap: number) {
    const i1 = Math.floor((x + gap) / 2), j0 = Math.floor((z - gap) / 2), j1 = Math.floor((z + gap) / 2);
    for (let i = Math.floor((x - gap) / 2); i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = this.grid.get(cell(i, j));
      if (c) for (const v of c) if ((v.x - x) ** 2 + (v.z - z) ** 2 < gap * gap && Math.abs(v.y - y) < 1.5) return false;
    }
    return true;
  }
  private away(x: number, z: number, r = 3.6) {
    const dx = x - this.ex, dz = z - this.ez;
    if (dx * dx + dz * dz < r * r) return false;
    // Keep the line of sight just ahead of the eye open too.
    const al = dx * this.sim.dirX + dz * this.sim.dirZ;
    return !(al > 0 && al < r * 1.5 && Math.abs(dx * this.sim.dirZ - dz * this.sim.dirX) < 0.7 + al * 0.12);
  }
  private inLane(x: number, z: number, r: number) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = this.lanes.get(cellKey(x + i * 2, z + j * 2));
      if (c) for (let q = 0; q < c.length; q += 2) if ((c[q]! - x) ** 2 + (c[q + 1]! - z) ** 2 < r * r) return true;
    }
    return false;
  }
  private room(T: Terrace) { return (x: number, z: number) => this.away(x, z) && this.clear(x, T.y, z, 0.74) && !this.sim.blocked(x, T.y, z); }

  private seat(id: number, S: Spot[], fade: number, who?: (k: number) => [number, number] | undefined) {
    const g: Group = { id, m: [], turn: -1, speaker: 0 };
    S.forEach((s, i) => {
      const w = who?.(i), uid = w ? w[0] : this.nextId++, body = w ? w[1] : rnd(uid + id, 2) < 0.1 ? BODY.senior : BODY.adult;
      const k = this.cast.pick(s.part, uid, s.x, s.z, body);
      const g0 = this.floor(s.x, s.y, s.z), v: Sitter = { ...s, y: Math.abs(g0 - s.y) > 0.03 ? g0 : s.y, slot: -1, share: 1, uid, k, group: g, fade, fresh: true, look: 0, nod: 0, twist: 0, gest: 0,
        scale: body === BODY.child ? kidScale(rnd(uid, 21), this.cast.bodies[k]!.h) : 0.97 + 0.06 * rnd(uid, 22), seed: rnd(uid, 23), gain: 0.9 + 0.2 * rnd(uid, 24) };
      g.m.push(v); this.all.push(v);
      const c = cellKey(v.x, v.z), l = this.grid.get(c);
      if (l) l.push(v); else this.grid.set(c, [v]);
      if (w) this.held.set(uid, v);
    });
  }

  private findLanes(c: City) {
    this.lanes.clear();
    for (const t of c.tiles.values()) for (const e of t.edges) {
      if (e.density < 0.04 || e.cross) continue;
      for (let i = 0; i + 1 < e.n; i++) {
        if (Math.abs(e.x[i]! - PLAZA[0]) > 90 || Math.abs(e.z[i]! - PLAZA[1]) > 90) continue;
        for (let d = 0, l = e.s[i + 1]! - e.s[i]!; d < l; d += 1) {
          const x = e.x[i]! + e.tx[i]! * d, z = e.z[i]! + e.tz[i]! * d, k = cellKey(x, z), q = this.lanes.get(k);
          if (q) q.push(x, z); else this.lanes.set(k, [x, z]);
        }
      }
    }
  }

  private populate(keep: boolean) {
    const show = showLevel(this.sim.hour), fill = this.seats * (0.35 + 0.65 * Math.max(show, 0.25));
    const had = new Set<number>();
    for (const v of this.all) had.add(v.group.id);
    const skip = (key: number, x: number, z: number) => had.has(key) || (keep && Math.hypot(x - this.ex, z - this.ez) < 45);
    for (const T of this.terraces) fillTerrace(T, fill, show, this.room(T), (key, S) => { if (this.fitted(S)) this.seat(key, S, keep ? 0 : 1); }, skip);
  }

  /** Finds seats for a party of the simulation. */
  private place(x: number, y: number, z: number, n: number, key: number, H: Haunt | null, deck: boolean): Spot[] | null {
    const show = showLevel(this.sim.hour), T = terraceAt(this.terraces, x, z);
    if (T) {
      if (Math.abs(T.y - y) > 0.2) return null;
      // The nearest free seats on this terrace, then on the ones beside it.
      for (const U of [T, ...this.terraces.filter((q) => Math.abs(q.k - T.k) === 1), ...(n === 1 ? this.terraces.filter((q) => Math.abs(q.k - T.k) === 2) : [])]) {
        const at = terraceStation(U, x, z), open = this.room(U);
        for (let t = 0; t < 30; t++) {
          const s = at.s + (t ? (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.7 : 0);
          if (s < 1 || s + n * 0.8 > U.len - 1) continue;
          const S = this.fitted(seatRow(U, s, 0.8 + rnd(key, 470 + t) * 2.2, n, key, show, open));
          if (S) return S;
        }
      }
      return null;
    }
    const c = this.city!;
    if (deck || H?.profile !== P.show || Math.hypot(x - PLAZA[0], z - PLAZA[1]) >= 70) return null;
    if (rnd(key, 400) >= (0.35 + 0.4 * Math.max(show, 0.3)) * this.seats * 1.2) return null;
    const h = headingOf(SHOW[0] - x, SHOW[1] - z);
    const open = (px: number, pz: number) => this.away(px, pz) && besideTerraces(px, pz) && c.free(px, pz) && c.cell(px, pz) !== GREEN && Math.abs(c.floor(px, pz) - y) < 0.15 && !this.sim.blocked(px, y, pz) && this.clear(px, y, pz, 0.85) && !this.inLane(px, pz, 0.8);
    for (let t = 0; t < 8; t++) {
      const a = rnd(key, 410 + t) * 6.283, d = t ? 0.5 + t * 0.6 : 0;
      const S = this.fitted(seatGround(x + Math.cos(a) * d, y, z + Math.sin(a) * d, h, n, key, open));
      if (S) return S;
    }
    return null;
  }

  private settle(b: CrowdBuffer, m: number[], fade: number): void {
    const sim = this.sim, i0 = m[0]!, a0 = sim.out[i0]!, key = b.uid[i0]!;
    const L = sim.lead[a0]! >= 0 ? sim.lead[a0]! : a0, H = sim.haunt[L] ?? sim.haunt[a0] ?? null;
    let x = 0, z = 0;
    for (const i of m) { x += b.x[i]! / m.length; z += b.z[i]! / m.length; }
    const fixed = sim.grp[a0]! >= 0 || m.some((i) => { const c = b.clip[i]; return c === CLIP.queue || c === CLIP.browse || c === CLIP.lean; });
    const walk = walking(b.clip[i0]!), deck = !!sim.deck[a0];
    // Some parties bring company.
    const n = !walk && m.length < 4 && rnd(key, 30) < 0.5 ? m.length + 1 + (rnd(key, 31) < 0.4 ? 1 : 0) : m.length;
    const S = fixed || (walk && !deck) ? null : this.place(x, b.y[i0]!, z, n, key, H, deck) ?? (n > m.length ? this.place(x, b.y[i0]!, z, m.length, key, H, deck) : null);
    if (S) this.seat(key, S, fade, (k) => (k < m.length ? [b.uid[m[k]!]!, b.body[m[k]!]!] : undefined));
    // With no room together on the terraces, each finds a seat alone.
    else if (!fixed && m.length > 1 && terraceAt(this.terraces, x, z)) for (const i of m) this.settle(b, [i], fade);
    else for (const i of m) this.left.set(b.uid[i]!, this.frame);
  }

  update(b: CrowdBuffer, sim: CrowdSim, ex: number, ez: number, time: number, dt: number) {
    this.sim = sim; this.ex = ex; this.ez = ez; this.time = time; this.frame++;
    this.list.length = 0; this.taken.length = 0;
    const city = sim.city;
    if (!city || Math.hypot(ex - PLAZA[0], ez - PLAZA[1]) > LIMIT + 80) { if (this.live) this.reset(); return; }
    if (city !== this.city) { this.reset(); this.city = city; this.terraces = terracesOf(city); }
    if (!this.terraces.length) return;
    const n = Math.min(b.count, 3072);
    // Most of the seated visitors gone between two looks means the simulation started over.
    if (this.held.size > 20 && ((this.frame & 15) === 0 || dt === 0)) {
      let here = 0;
      for (let i = 0; i < n; i++) if (this.held.has(b.uid[i]!)) here++;
      if (this.here > 20 && here < this.here * 0.4) this.reset();
      this.here = this.live ? here : 0;
    }
    const moved = Math.hypot(ex - this.at[0]!, ez - this.at[1]!);
    if (moved > 100) this.reset();
    const keep = this.live, fill = moved > 40;
    if (fill) { this.findLanes(city); this.populate(keep); this.at = [ex, ez]; this.live = true; }
    // Count from when the simulation's crowd arrives.
    if (n > 0) this.since++;
    if (this.left.size > 4000) for (const [u, f] of this.left) if (this.frame - f > 60) this.left.delete(u);

    const parties = new Map<number, number[]>();
    for (const v of this.held.values()) v.slot = -1;
    for (let i = 0; i < n; i++) {
      const x = b.x[i]!, z = b.z[i]!, uid = b.uid[i]!;
      const sat = this.held.get(uid);
      if (sat) { sat.slot = i; this.taken.push(i); continue; }
      if (b.fade[i]! <= 0.01 || Math.abs(x - PLAZA[0]) > 80 || Math.abs(z - PLAZA[1]) > 80) continue;
      const a = sim.out[i]!;
      if (sim.uid[a] !== uid || !takes(b, i)) continue;
      const far = Math.hypot(x - ex, z - ez);
      if (far >= LIMIT) continue;
      if (this.left.has(uid)) { this.left.set(uid, this.frame); continue; }
      const walk = walking(b.clip[i]!);
      if (walk) {
        const L = sim.lead[a]! >= 0 ? sim.lead[a]! : a;
        if (sim.mode[L] !== M_PATH || !sim.deck[L] || !terraceAt(this.terraces, x, z)) { if (far < 80) this.left.set(uid, this.frame); continue; }
      }
      // Nobody sits down out of nowhere in front of the viewer.
      if (this.since > 3 && dt > 0 && far < 80 && (walk || b.fade[i]! > 0.5)) { this.left.set(uid, this.frame); continue; }
      const pid = sim.party[a]!, l = parties.get(pid);
      if (l) l.push(i); else parties.set(pid, [i]);
    }
    for (const m of parties.values()) for (let k = 0; k < m.length; k += 5) {
      const part = m.slice(k, k + 5);
      this.settle(b, part, this.since > 3 && dt > 0 ? 0 : 1);
      for (const i of part) { const sat = this.held.get(b.uid[i]!); if (sat) { sat.slot = i; this.taken.push(i); } }
    }
    for (const v of this.all) {
      // Give way when a kart comes through.
      let want = 1;
      for (let k = 0; k < sim.nk && want; k++) if ((sim.karts[k]!.x - v.x) ** 2 + (sim.karts[k]!.z - v.z) ** 2 < 64) want = 0;
      v.fade = dt > 0 ? v.fade + clamp(want - v.fade, dt * (want ? 1 : 2)) : want;
      if (v.fade > 0.01) this.list.push(v);
    }
  }

  /** Where a sitter looks and how they gesture. */
  attend(v: Sitter, dt: number) {
    const g = v.group, t = this.time, B = this.cast.bodies[v.k]!, pose = B.pose, r = (s: number) => rnd(v.uid, s);
    let look = 0, nod = 0, twist = 0, gest = 0.15;
    if (pose === 'sitphone' || pose === 'sitfilm') {
      gest = 0.2;
      if (pose === 'sitfilm') twist = Math.sin(t * 0.4 + v.seed * 10) * 0.12;
    } else if (g.m.length > 1) {
      const turn = Math.floor(t / (3.5 + 3 * rnd(g.id, 1)) + rnd(g.id, 2) * 10);
      if (turn !== g.turn) { g.turn = turn; g.speaker = Math.floor(rnd(g.id, 100 + turn) * g.m.length); }
      const sp = g.m[g.speaker]!, me = sp === v, mood = rnd(g.id, 300 + turn);
      const dist = (o: Sitter) => Math.hypot(o.x - v.x, o.z - v.z);
      const face = (q: Sitter) => { const rel = wrap(headingOf(q.x - v.x, q.z - v.z) - v.yaw); look = clamp(rel * 0.675, 0.95); twist = clamp(rel * 0.225, 0.3); };
      if (me && mood < 0.6) {
        let o = v, bd = 1e9;
        for (const q of g.m) { if (q === v) continue; const d = dist(q) + rnd(q.uid, turn); if (d < bd) { bd = d; o = q; } }
        face(o); gest = pose === 'sittalk' ? 1.5 : 0.6; nod = 0.05 * Math.sin(t * 5 + v.seed * 9);
      } else if (!me && mood < 0.45 && dist(sp) < 2) {
        face(sp); gest = 0.05; nod = 0.04 + (Math.sin(t * 0.9 + v.seed * 5) > 0.3 ? 0.07 * Math.max(0, Math.sin(t * 4.2 + v.seed * 7)) : 0);
      } else { look = (r(800 + turn) - 0.5) * 0.7; nod = -0.05; }
    } else {
      look = (r(900 + Math.floor(t / 6 + v.seed * 9)) - 0.5) * 1.1 * B.look; nod = (r(54) - 0.6) * 0.15;
    }
    const k = v.fresh || dt > 1 ? 1 : Math.min(1, dt * 3.5);
    v.look += (look - v.look) * k; v.nod += (nod - v.nod) * k; v.twist += (twist - v.twist) * k; v.gest += (gest - v.gest) * k;
    v.fresh = false;
  }

  census() {
    const o: Record<string, number> = { held: this.held.size };
    for (const v of this.list) o[v.part] = (o[v.part] ?? 0) + 1;
    return o;
  }
}
