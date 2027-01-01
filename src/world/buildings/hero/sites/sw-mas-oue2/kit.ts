// Shared helpers: a site grid, small solids and the tenant-floor lighting pattern.
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export { at };
/** Keeps each pane its own room; touching panes that share a seed would otherwise merge. */
export const OWN: [number, number, number, number] = [0, 0, 1, 1];

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, wear: 0.15, ...o });

/** A rectangular plan on a site grid. */
export class Grid {
  constructor(readonly f: HeroFrame) {}
  p(s: number, d: number): Vec2 { const q = at(this.f, s, 0, d); return [q[0], q[2]]; }
  w(s: number, h: number, d: number): Vec3 { return at(this.f, s, h, d); }
  edge(s0: number, d0: number, s1: number, d1: number) { return frameOn(this.p(s0, d0), this.p(s1, d1)); }
  /** Outward faces: front (+d), right end (+s), rear (-d), left end (-s). */
  faces(s0: number, s1: number, d0: number, d1: number) {
    return [this.edge(s0, d1, s1, d1), this.edge(s1, d1, s1, d0), this.edge(s1, d0, s0, d0), this.edge(s0, d0, s0, d1)];
  }
  ring(s0: number, s1: number, d0: number, d1: number): Vec2[] { return [this.p(s0, d1), this.p(s1, d1), this.p(s1, d0), this.p(s0, d0)]; }
}

export function flat(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
  if (down) m.quad(at(f, s0, h, d0), at(f, s1, h, d0), at(f, s1, h, d1), at(f, s0, h, d1), [s0, d0]);
  else m.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), [s0, -d1]);
}
export function back(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
  m.quad(at(f, s1, h0, d), at(f, s0, h0, d), at(f, s0, h1, d), at(f, s1, h1, d), [-s1, h0]);
}
export function side(m: HeroMesh, f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  m.quad(at(f, s, h0, a), at(f, s, h0, b), at(f, s, h1, b), at(f, s, h1, a), [0, h0]);
}

/**
 * One tenant per one to three floors. Each tenant keeps its own colour temperature, blind habit and share of
 * the floor still lit after hours; lit stretches run along the facade and wrap around corners.
 */
export interface Tenancy { seed: number; share: number; kelvins: number[]; level: number; blinds: number }
export interface Room { lit: number; kelvin: number; blind: number; seed: number; tenant: number }

export function tenantOf(t: Tenancy, fl: number) {
  // Floors pair up into tenants of one to three storeys.
  const grp = Math.floor(fl / 3), r = hash(grp, t.seed, 1);
  const k = r < 0.35 ? 0 : r < 0.7 ? (fl % 3 === 2 ? 1 : 0) : fl % 3;
  return grp * 3 + k;
}

/** `u` is the position around the perimeter in metres, `per` the whole perimeter. */
export function roomAt(t: Tenancy, fl: number, u: number, per: number): Room {
  const id = tenantOf(t, fl), r = (k: number) => hash(id, t.seed, k);
  const kelvin = t.kelvins[Math.floor(r(2) * t.kelvins.length)];
  const occ = r(3), floorK = hash(fl, t.seed, 4);
  // Each tenant leaves its own share of the floor lit, in runs of a few bays; floors of one tenant differ a little.
  const cover = Math.min(0.95, Math.max(0.08, t.share * (0.45 + occ * 1.1) + (floorK - 0.5) * 0.3));
  const x = (((u - r(6) * per) % per) + per) % per, zone = Math.floor(x / 9);
  const run = hash(fl, zone, t.seed + 7) * 0.65 + hash(id, zone, t.seed + 16) * 0.35;
  const on = run < cover && hash(fl, Math.floor(u / 2.8), t.seed + 8) > 0.1;
  const lvl = t.level * (0.75 + r(9) * 0.4) * (0.85 + hash(fl, zone, 10) * 0.3);
  const habit = r(11), zr = hash(fl, zone, t.seed + 12), pr = hash(fl, Math.floor(u / 2.8), t.seed + 13);
  let blind = 0;
  if (habit < t.blinds * 2 && zr < 0.75) blind = [0.35, 0.5, 0.7, 0.9][Math.floor(r(14) * 4)] + (pr < 0.2 ? -0.15 : 0);
  else if (pr < 0.06) blind = 0.5;
  return {
    lit: on ? Math.round(lvl * 10) / 10 : 0, kelvin, blind: Math.round(blind * 20) / 20,
    seed: 1 + Math.floor(hash(fl, zone, t.seed + 15) * 24), tenant: id,
  };
}
