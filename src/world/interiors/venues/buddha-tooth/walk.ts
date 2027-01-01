import type { Vec3 } from '../../../../core/math';
import type { Floor, WalkPose, WalkSpace, WalkWall } from '../../../../explore/api';
import type { Grid } from '../../kit/collide';
import { deckHeight, landmarkIndex, pointInRing } from '../../../landmarks/_kit/api';
import { DOORS, FRONT, heading, LANDMARK_ID, LIVE, lx, lz, REAR, STREET, VENUE_ID, VOL, world, wx, wz, type Door } from './frame';
import * as L from './layout';

const APRON = 2.5;
type Ground = (x: number, z: number) => number;
const endOf = (d: Door) => (d.out > 0 ? L.frontEnd : L.rearEnd);

/** Outdoor height, including any landmark deck. */
function outside(x: number, z: number, ground: Ground, base: number) {
  let y = ground(x, z);
  for (const s of landmarkIndex.get(LANDMARK_ID)?.surfaces ?? []) if (pointInRing(x, z, s.ring)) { const h = deckHeight(s, x, z); if (h > y && h < base + 0.5) y = h; }
  return y;
}

export function outline(): [number, number][] {
  const X = VOL.x + 0.5, a = VOL.z0 - 0.5, b = VOL.z1 + 0.5, t = 1.8;
  const r: [number, number][] = [[-X, b]];
  if (LIVE && FRONT) r.push([FRONT.x - t, b], [FRONT.x - t, L.frontEnd + APRON], [FRONT.x + t, L.frontEnd + APRON], [FRONT.x + t, b]);
  r.push([X, b], [X, a]);
  if (LIVE && REAR) {
    const w = VOL.link + 0.3, e = L.rearEnd + 0.6;
    r.push([REAR.x + w, a], [REAR.x + w, e], [REAR.x + t, e], [REAR.x + t, L.rearEnd - APRON], [REAR.x - t, L.rearEnd - APRON], [REAR.x - t, e], [REAR.x - w, e], [REAR.x - w, a]);
  }
  r.push([-X, a]);
  return r;
}

/** Street spot for leaving by the nearer end. */
export function streetSpot(front: boolean, base: number, ground: Ground, extra = 0): WalkPose {
  const s = front ? STREET.front : STREET.rear, dir = front ? 1 : -1;
  const pos = world(s.x, 0, s.z + dir * extra, base);
  pos.y = ground(pos.x, pos.z);
  return { pos, heading: heading(0, dir) };
}

const REFUGES: [number, number][] = [[0, 10], [0, 4], [0, -1.5], [0, -8.6], [-7, 5], [7, 5], [-7, -2], [7, -2], [-7, -10], [7, -10], [0, 14.5], [-4.5, 14.5], [4.5, 14.5], [-4, -18.5], [4, -18.5]];
if (LIVE && REAR && L.rearEnd < -24) REFUGES.push([REAR.x, (L.rearEnd + L.ZB) / 2]);

/** Local positions [x, z, x, z, ...] of the worshippers present, `n` of them. */
export interface Bodies { xz: Float32Array; n: number }
export const BODY_R = 0.24;

export function makeSpace(grid: Grid, base: number, ground: Ground, bodies?: Bodies): WalkSpace {
  const used: number[] = [];
  const fl: Floor = { y: base, surface: 'marble' }, hit: WalkWall = { nx: 0, nz: 0, depth: 0 }, out: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const ux = wx(1, 0) - wx(0, 0), uz = wz(1, 0) - wz(0, 0), vx = wx(0, 1) - wx(0, 0), vz = wz(0, 1) - wz(0, 0);
  const apron = (x: number, z: number) => {
    if (!LIVE) return -1;
    for (const d of DOORS) { const o = (z - endOf(d)) * d.out; if (o >= 0 && Math.abs(x - d.x) < 2.5) return o; }
    return -1;
  };
  const touch = (x: number, z: number, r: number) => {
    let any = false;
    if (bodies) for (let i = 0; i < bodies.n * 2; i += 2) {
      const dx = x - bodies.xz[i], dz = z - bodies.xz[i + 1], R = r + BODY_R;
      if (dx > R || dx < -R || dz > R || dz < -R) continue;
      const d = Math.hypot(dx, dz), depth = R - d;
      if (depth > hit.depth) { hit.depth = depth; hit.nx = d > 1e-6 ? dx / d : 1; hit.nz = d > 1e-6 ? dz / d : 0; any = true; }
    }
    return any;
  };
  return {
    id: VENUE_ID,
    ring: outline().map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]),
    minY: base - 1.5, maxY: base + VOL.top,
    exclusive: true, noKart: true, noJump: true, maxSpeed: 2,
    exitAt: (p) => streetSpot(lz(p.x, p.z) > -10, base, ground, 3),
    refugeAt(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z);
      // Nearest clear refuge, skipping the last few so repeated recovery moves on.
      let pick = 0, bd = Infinity;
      REFUGES.forEach((r, i) => {
        const d = Math.hypot(r[0] - x, r[1] - z), s = d + (used.includes(i) ? 30 : 0);
        hit.depth = 0;
        if (d > 2.5 && s < bd && !touch(r[0], r[1], 0.6)) { bd = s; pick = i; }
      });
      used.push(pick); if (used.length > 4) used.shift();
      const best = REFUGES[pick];
      return { pos: world(best[0], 0, best[1], base), heading: heading(0, -1) };
    },
    indoor(p) { const o = apron(lx(p.x, p.z), lz(p.x, p.z)); return o < 0 ? 1 : Math.max(0, 1 - o / APRON); },
    groundAt(p, step) {
      const o = apron(lx(p.x, p.z), lz(p.x, p.z));
      if (o < 0) { fl.y = base; fl.surface = 'marble'; } else {
        const t = Math.min(1, Math.max(0, (o - 0.3) / 1.2));
        fl.y = base + (outside(p.x, p.z, ground, base) - base) * t; fl.surface = 'stone';
      }
      return fl.y > p.y + step ? null : fl;
    },
    wallAt(p: Vec3, r, h) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), wall = grid.contact(x, p.y - base, z, r, h, hit);
      // Only the walker's own body is stopped; camera probes pass people.
      if (!(h > 1 && touch(x, z, r)) && !wall) return null;
      out.nx = ux * hit.nx + vx * hit.nz; out.nz = uz * hit.nx + vz * hit.nz; out.depth = hit.depth;
      return out;
    },
    ceilingAt(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z);
      if (apron(x, z) >= 0) return null;
      if (z < L.ZB) return base + L.PASS.h;
      if (z > L.ZV || z < L.ZC) return base + 3.4;
      return base + (Math.abs(x) > L.GX || z > L.GZ1 ? L.SOFFIT : L.CEIL);
    },
  };
}
