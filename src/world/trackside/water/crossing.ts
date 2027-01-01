// Crossing boats: the model, its heading through each pass and the wake that follows it.
import type * as THREE from 'three';
import type { Hazard, Vec3 } from '../contract';
import { Ctx } from '../ctx';
import { E, Frame, clamp, mat, smooth, type Geo, type V3 } from '../geo';
import { SIGNALS } from '../themes';
import { craft, type Craft } from './boats';
import { contact, mirror, wake, type Level, type Look } from './parts';

export const isBoat = (h: Hazard) => /boat|ship|ferry|tug/i.test(h.kind);

/** State of one moving boat. */
export interface Crossing {
  c: Craft; heading: number; period: number; phase: number;
  /** First vertex of the wake in the decal batch. */
  at: number;
  /** Half the cycle spent turning at each end, as a fraction of the cycle. */
  turn: number;
}

const beacon = mat(SIGNALS.caution, { glow: 2, mode: E.blink });
const yawOf = (d: V3) => Math.atan2(-d[0], -d[2]);

function model(g: Geo, f: Frame, h: Hazard, look: Look, l: Level) {
  // A little longer than the collision circle, as a hull is, but close enough that hits look fair.
  const c = craft(g, f, look, clamp(h.radius * (look === 'river' ? 1.75 : 1.5), 2.4, 4.5), l);
  const z = look === 'bay' ? c.hl * 0.62 : 0;
  g.tube(f.p(0, c.top, z), f.p(0, c.top + 0.26, z), 0.15, 0.12, beacon, 8, true);
  return c;
}

export function mooredHazard(ctx: Ctx, g: Geo, f: Frame, h: Hazard, look: Look, l: Level) {
  const q = f.child(0, 0, 0, Math.PI / 2), c = model(g, q, h, look, l);
  contact(ctx.geo(0, 'decal'), q, c.hw * 0.9, c.hl * 0.9, 1.2, 1, 0.8);
}

export function crossingBoat(ctx: Ctx, g: Geo, h: Hazard, look: Look, l: Level): Crossing {
  const mo = h.motion!, pi = ctx.path(h.path);
  const c = model(g, Frame.at([0, 0, 0], 0), h, look, l);
  const a = ctx.pt(pi, h.s, h.offset), b = ctx.pt(pi, h.s + mo.travel, h.offset + mo.sweep);
  const reach = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const heading = reach > 0.1 ? yawOf([b[0] - a[0], 0, b[2] - a[2]]) : ctx.frameAt(pi, h.s).heading + Math.PI / 2;
  const dec = ctx.geo(0, 'decal'), o: V3 = [h.pos.x, h.pos.y, h.pos.z];
  mirror(dec, o, c.hl * 0.7, c.top * 0.8, mat(c.col).c, 0.3, 0.3, 0.8);
  const at = wake(dec, Frame.at(o, heading), c.hw, c.hl, clamp(c.hl * 3.2, 6, 12));
  return { c, heading, period: mo.period, phase: mo.phase, at, turn: reach > 0.1 ? clamp(0.9 / mo.period, 0.06, 0.14) : 0 };
}

/** Heading and wake strength at time t. The boat comes about while it slows at each end. */
export function steer(x: Crossing, t: number) {
  const u = (((t / x.period + x.phase) % 1) + 1) % 1;
  const speed = Math.abs(Math.cos(u * 2 * Math.PI));
  if (!x.turn) return { yaw: x.heading, k: 0, roll: 0 };
  // Extremes fall at u = 0.25 and 0.75.
  const half = u < 0.5 ? 0 : 1, s = smooth(-x.turn, x.turn, u - half * 0.5 - 0.25);
  const yaw = x.heading + (half + s) * Math.PI;
  return { yaw, k: smooth(0.1, 0.8, speed), roll: Math.sin(s * Math.PI) * 0.06 };
}

export function sail(x: Crossing, mesh: THREE.Mesh, dec: THREE.BufferGeometry | undefined, p: Vec3, t: number) {
  const { yaw, k, roll } = steer(x, t);
  mesh.rotation.set(0.012 * Math.sin(t * 1.3), yaw, roll + 0.015 * Math.sin(t * 1.7), 'YXZ');
  mesh.position.y = p.y + 0.03 * Math.sin(t * 1.9);
  if (!dec) return;
  const P = dec.attributes.position!, U = dec.attributes.aUv!, X = dec.attributes.aExt!, A = dec.attributes.aMat!;
  const f = Frame.at([p.x, p.y, p.z], yaw), show = mesh.visible ? 1 : 0;
  for (let i = x.at - 4; i < x.at + 4; i++) {
    const q = i < x.at ? f.p(0, 0.05, 0) : f.p(U.getX(i), 0.05, U.getY(i));
    P.setXYZ(i, q[0], q[1], q[2]);
    if (i >= x.at) { X.setY(i, k); A.setW(i, show); } else A.setW(i, 0.8 * show);
  }
  for (const a of [P, X, A] as THREE.BufferAttribute[]) { if (a.updateRanges.length > 32) a.clearUpdateRanges(); a.addUpdateRange((x.at - 4) * a.itemSize, 8 * a.itemSize); a.needsUpdate = true; }
}
