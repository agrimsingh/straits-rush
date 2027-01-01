// Shared warning and turn-back maths for karts, walkers and flyers.
import type { Rect2 } from '../../../core/geo';
import { EDGE, type EdgeBand } from './tuning';
import type { EdgeWarning } from './types';

export interface EdgeProbe { distance: number; nx: number; nz: number }
export const makeProbe = (): EdgeProbe => ({ distance: Infinity, nx: 0, nz: 0 });

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Signed distance to a rectangle. Near corners the inward direction blends both sides. */
export function rectProbe(b: Rect2, x: number, z: number, out: EdgeProbe, blend = 0): EdgeProbe {
  const w = x - b.minX, e = b.maxX - x, n = z - b.minZ, s = b.maxZ - z;
  const dx = Math.min(w, e), dz = Math.min(n, s), sx = w < e ? 1 : -1, sz = n < s ? 1 : -1;
  if (dx < 0 && dz < 0) {
    const l = Math.hypot(dx, dz);
    out.distance = -l; out.nx = (-sx * dx) / l; out.nz = (-sz * dz) / l;
    return out;
  }
  out.distance = Math.min(dx, dz);
  const kx = dx <= dz ? 1 : blend > 0 ? clamp(1 - (dx - dz) / blend, 0, 1) : 0;
  const kz = dz < dx ? 1 : blend > 0 ? clamp(1 - (dz - dx) / blend, 0, 1) : 0;
  const l = Math.hypot(kx, kz) || 1;
  out.nx = (sx * kx) / l; out.nz = (sz * kz) / l;
  return out;
}

export interface EdgePush {
  /** Warning level 0..1. */
  level: number;
  /** Turn-back strength 0..1. */
  turn: number;
  /** Heading change to apply this step. */
  yaw: number;
  /** Steering that helps, -1..1. */
  steer: number;
  /** Position correction for this step. */
  mx: number; mz: number;
  /** Factor on speed for this step. */
  slow: number;
  /** Side chosen for the turn, +1 or -1. */
  side: number;
}
export const makePush = (): EdgePush => ({ level: 0, turn: 0, yaw: 0, steer: 0, mx: 0, mz: 0, slow: 1, side: 0 });

/**
 * Evaluate one step. (fx, fz) is the direction of travel; `lean` adds a preferred direction along the edge.
 * Motion away from the edge is never resisted.
 */
export function edgePush(p: EdgeProbe, B: EdgeBand, fx: number, fz: number, speed: number, dt: number, out: EdgePush, lx = 0, lz = 0, side = 0): EdgePush {
  out.level = out.turn = out.yaw = out.steer = out.mx = out.mz = out.side = 0; out.slow = 1;
  const d = p.distance, into = -(fx * p.nx + fz * p.nz), v = Math.max(0, speed), closing = Math.max(0, into) * v;
  const warn = B.warn + B.lead * closing;
  // Fast approaches need room to brake gently.
  const start = B.turn + Math.max(B.turnLead * closing, B.slow ? (closing * closing) / (2 * B.slow) + 0.5 * closing : 0);
  if (d >= Math.max(warn, B.slow ? start : 0)) return out;
  const quiet = B.closing !== undefined && d >= 0 && (closing < B.closing || into < EDGE.parallel);
  out.level = quiet ? 0 : clamp((warn - d) / Math.max(1, warn - Math.min(B.stop, 0)), 0.02, 1);
  if (quiet && d >= B.stop) return out;
  if (!quiet) out.level = Math.max(out.level, 0.02);
  if (d >= start) return out;
  const w = clamp((start - d) / Math.max(0.5, start - B.stop), 0, 1);
  const outside = d < B.stop;
  if (into <= 0 && !outside) return out;
  out.turn = w;
  if (B.rate > 0) {
    // Aim along the edge on the side already favoured, leaning inward.
    let tx = -p.nz, tz = p.nx;
    const along = fx * tx + fz * tz + (lx * tx + lz * tz);
    out.side = side || (along < 0 ? -1 : 1);
    tx *= out.side; tz *= out.side;
    const bite = EDGE.bite + (outside ? 1.5 : w * 0.6);
    let ax = tx + p.nx * bite, az = tz + p.nz * bite;
    const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    const err = wrap(Math.atan2(-ax, -az) - Math.atan2(-fx, -fz)), step = B.rate * (0.25 + 0.75 * w) * dt;
    out.yaw = clamp(err, -step, step);
    out.steer = clamp(err * 2, -1, 1);
  }
  if (B.pull > 0) {
    // Cap outward speed as the room runs out, and draw back anything past the stop line.
    const room = d - B.stop, allowed = Math.max(0, room) * EDGE.brake;
    const excess = Math.max(0, closing - allowed), back = room < 0 ? Math.min(B.pull, -room * 2 + 0.5) : 0;
    const m = (excess + back) * dt;
    out.mx = p.nx * m; out.mz = p.nz * m;
    if (excess > 0 && v > 1) out.slow = 1 - Math.min(0.5, (excess / v) * Math.min(1, 6 * dt));
  }
  return out;
}

export function edgeWarning(mode: 'roam' | 'race', context: EdgeWarning['context'], p: EdgeProbe, level: number, turning: boolean, halt = false): EdgeWarning {
  const T = EDGE.text;
  const message = mode === 'race' ? (turning ? T.race.turn : p.distance < 0 ? T.race.out : T.race.near)
    : context === 'walk' && (turning || p.distance < EDGE.roam.walk.turn) ? T.roam.walk
    : turning ? (halt ? T.roam.halt : T.roam.turn) : p.distance < 0 ? T.roam.out : T.roam.near;
  return { level, distance: p.distance, inward: { x: p.nx, z: p.nz }, turning, context, message };
}

/** Limit a walking displacement so it eases to a stop at the edge and slides along it. */
export function walkLimit(b: Rect2, x: number, z: number, dx: number, dz: number, dt: number, out: { x: number; z: number }) {
  const B = EDGE.roam.walk;
  const axis = (v: number, lo: number, hi: number) => {
    const room = (v < 0 ? lo : hi) - B.stop;
    if (lo < B.stop || hi < B.stop) {
      const pull = Math.min(B.pull, (B.stop - Math.min(lo, hi)) * 2 + 0.3) * dt * (lo < hi ? 1 : -1);
      return v * pull > 0 ? v + pull : pull;
    }
    if (v === 0 || room >= B.turn) return v;
    const k = clamp(room / B.turn, 0, 1);
    return Math.sign(v) * Math.min(room, Math.abs(v) * (0.35 + 0.65 * k));
  };
  out.x = axis(dx, x - b.minX, b.maxX - x);
  out.z = axis(dz, z - b.minZ, b.maxZ - z);
  return out;
}

/** Guidance for one free-moving body outside the simulation: a walker or a flying camera. */
export class RoamGuide {
  /** Live bounds, or null to switch off. */
  bounds: Rect2 | null = null;
  warning: EdgeWarning | null = null;
  private probe = makeProbe();
  private push = makePush();
  private held = 0;
  private lim = { x: 0, z: 0 };

  reset() { this.warning = null; this.held = 0; }

  private note(context: EdgeWarning['context'], level: number, turning: boolean, dt: number, halt = false) {
    this.held = turning ? this.held + dt : 0;
    this.warning = level > 0 ? edgeWarning('roam', context, this.probe, level, this.held >= EDGE.show, halt) : null;
  }

  /** Limit a walker's velocity in place. */
  walk(x: number, z: number, vel: { x: number; z: number }, dt: number) {
    const b = this.bounds, B = EDGE.roam.walk;
    if (!b || dt <= 0) { this.reset(); return; }
    const p = rectProbe(b, x, z, this.probe, 4);
    if (p.distance > B.warn + 20) { this.reset(); return; }
    const v = Math.hypot(vel.x, vel.z);
    const u = edgePush(p, B, v > 0.05 ? vel.x / v : 0, v > 0.05 ? vel.z / v : 0, v, dt, this.push);
    const l = walkLimit(b, x, z, vel.x * dt, vel.z * dt, dt, this.lim);
    const changed = Math.abs(l.x - vel.x * dt) + Math.abs(l.z - vel.z * dt) > 1e-6;
    if (changed) { vel.x = l.x / dt; vel.z = l.z / dt; }
    this.note('walk', u.level, changed, dt);
  }

  /** Steer a flying body in place and return the yaw change for its view. */
  fly(pos: { x: number; z: number }, vel: { x: number; z: number }, dt: number, steers = true): number {
    const b = this.bounds, B = EDGE.roam.fly;
    if (!b || dt <= 0) { if (!b) this.reset(); return 0; }
    const p = rectProbe(b, pos.x, pos.z, this.probe, 80);
    const v = Math.hypot(vel.x, vel.z);
    const u = edgePush(p, B, v > 0.5 ? vel.x / v : 0, v > 0.5 ? vel.z / v : 0, v, dt, this.push);
    this.note('air', u.level, u.turn > 0, dt, !steers);
    if (u.turn <= 0) return 0;
    const yaw = v > 0.5 ? u.yaw : 0, c = Math.cos(yaw), s = Math.sin(yaw);
    const vx = vel.x * c + vel.z * s, vz = vel.z * c - vel.x * s;
    vel.x = vx; vel.z = vz;
    // Each axis eases to a stop on its own, so corners hold.
    const axis = (w: number, lo: number, hi: number) => {
      const room = (w < 0 ? lo : hi) - B.stop;
      if (lo < B.stop || hi < B.stop) {
        const pull = Math.min(B.pull * 3, (B.stop - Math.min(lo, hi)) * 1.5 + 2) * (lo < hi ? 1 : -1);
        return w * pull > 0 && Math.abs(w) > Math.abs(pull) ? w : pull;
      }
      const cap = Math.max(0, room) * 1.5;
      return Math.sign(w) * Math.min(Math.abs(w), cap);
    };
    vel.x = axis(vel.x, pos.x - b.minX, b.maxX - pos.x);
    vel.z = axis(vel.z, pos.z - b.minZ, b.maxZ - pos.z);
    return yaw;
  }
}
