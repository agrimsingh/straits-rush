import type { Vec3 } from '../../../../core/math';
import { WALKER, type Floor, type WalkPose, type WalkSpace, type WalkWall } from '../../../../explore/api';
import { fallbackFront, WALL, WING_END, type Front } from './front';
import * as L from './layout';
import { heading, lx, lz, VENUE_ID, world, wx, wz } from './site';

interface Solid { x0: number; z0: number; x1: number; z1: number; r: number; y0: number; y1: number }
const CELL = 3;

/** Boxes and posts (a box with r > 0 is a post at x0, z0) hashed on a plan grid. */
export class Colliders {
  private cells = new Map<number, Solid[]>();
  readonly list: Solid[] = [];
  private add(s: Solid) {
    this.list.push(s);
    for (let i = Math.floor((s.x0 - s.r) / CELL); i <= Math.floor((s.x1 + s.r) / CELL); i++)
      for (let j = Math.floor((s.z0 - s.r) / CELL); j <= Math.floor((s.z1 + s.r) / CELL); j++) {
        const k = i * 4096 + j; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push(s);
      }
  }
  box(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
    this.add({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), r: 0, y0, y1 });
  }
  /** Obstacle standing on a floor. */
  on(y: number, x0: number, z0: number, x1: number, z1: number, h = 2.6) { this.box(x0, z0, x1, z1, y - 0.5, y + h); }
  post(x: number, z: number, r: number, y: number, h = 2.4) { this.add({ x0: x, x1: x, z0: z, z1: z, r, y0: y - 0.5, y1: y + h }); }

  hit(x: number, y: number, z: number, r: number, h: number, o: WalkWall) {
    o.depth = 0;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const c = this.cells.get(i * 4096 + j); if (!c) continue;
        for (const s of c) {
          if (s.y1 <= y + 0.45 || s.y0 >= y + h) continue;
          const cx = Math.max(s.x0, Math.min(s.x1, x)), cz = Math.max(s.z0, Math.min(s.z1, z));
          const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), depth = r + s.r - d;
          if (depth <= o.depth) continue;
          if (d > 1e-6) { o.depth = depth; o.nx = dx / d; o.nz = dz / d; continue; }
          // Centre inside the box: leave by the nearest face.
          const e = [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z], m = Math.min(...e), k = e.indexOf(m);
          o.depth = m + r + s.r; o.nx = k === 0 ? -1 : k === 1 ? 1 : 0; o.nz = k === 2 ? -1 : k === 3 ? 1 : 0;
        }
      }
    return o.depth > 0;
  }
}

const { L2, ESC, STAIR, WELL, HALL, VEST, MARKET } = L;
const inEsc = (x: number) => x > ESC.cx - ESC.half && x < ESC.cx + ESC.half;
const inStair = (x: number) => x >= STAIR.x0 - 0.2 && x <= STAIR.x1 + 0.2;

export function shellColliders(c: Colliders, F: Front = fallbackFront()) {
  const g = (x0: number, z0: number, x1: number, z1: number) => c.box(x0, z0, x1, z1, -1, L.SOFFIT);
  const u = (x0: number, z0: number, x1: number, z1: number) => c.box(x0, z0, x1, z1, L.SOFFIT, L.ROOF);
  // Ground floor. Everything along the front is solid except the gaps of the doorway.
  const { v0, v1, z } = F, back = z + WALL;
  let at = HALL.x0 - 1;
  for (const [a, e] of F.gaps) { g(at, z - 0.05, a, back); at = e; }
  g(at, z - 0.05, HALL.x1 + 1, back);
  g(HALL.x0 - 1, back, v0, F.link); g(v1, back, HALL.x1 + 1, F.link);
  g(HALL.x0 - 1, F.link, F.l0, MARKET.z0); g(F.l1, F.link, HALL.x1 + 1, MARKET.z0);
  if (v0 < VEST.x0 - 0.01) { g(v0 - 1, MARKET.z0, v0, WING_END + 0.5); g(v0 - 1, WING_END, VEST.x0, MARKET.z1); }
  else g(VEST.x0 - 1, MARKET.z0, VEST.x0, MARKET.z1);
  g(MARKET.x1, MARKET.z0, MARKET.x1 + 0.5, MARKET.z1);
  g(L.SIDE.x1, L.SIDE.z0, L.SIDE.x1 + 0.5, L.SIDE.z1 + 0.5); g(L.SIDE.x0 - 0.5, L.SIDE.z1, L.SIDE.x1, L.SIDE.z1 + 0.5); g(L.SIDE.x0 - 0.5, L.TOP, L.SIDE.x0, L.SIDE.z1); 
  // Balustrades and the divider, stopping under the slab in front of the well.
  const full = (x0: number, z0: number, x1: number, z1: number) => { c.box(x0, z0, x1, WELL.z0, -1, L.SOFFIT); c.box(x0, WELL.z0, x1, z1, -1, L.ROOF); };
  const e0 = ESC.cx + ESC.half, inner = ESC.pitch / 2 + ESC.lane / 2;
  full(e0, ESC.z0 + 0.3, ESC.cx + inner, L.TOP); full(ESC.cx - inner, ESC.z0 + 0.3, STAIR.x1, L.TOP);
  full(ESC.cx - (ESC.pitch - ESC.lane) / 2, ESC.z0 + 0.3, ESC.cx + (ESC.pitch - ESC.lane) / 2, L.TOP - 0.3);
  full(STAIR.x0, STAIR.z0, WELL.x0 - 0.1, L.TOP);
  const xm = (STAIR.x0 + STAIR.x1) / 2; full(xm - 0.03, STAIR.z0, xm + 0.03, L.STAIR_END);
  // Upper floor.
  u(WELL.x0 - 0.1, WELL.z0 - 0.1, WELL.x1 + 0.1, WELL.z0 + 0.05);
  u(WELL.x1 + 0.1, WELL.z0 - 0.1, WELL.x1 - 0.05, L.TOP);
  u(HALL.x0 - 1, HALL.z0 - 1, HALL.x0, HALL.z1 + 1); u(L.EDGE, HALL.z0 - 1, HALL.x1 + 1, HALL.z1 + 1);
  u(HALL.x0, HALL.z0 - 1, HALL.x1, HALL.z0); u(HALL.x0, HALL.z1, HALL.x1, HALL.z1 + 1);
  for (const b of [...L.BLOCKS, L.TOILET, L.RISER]) u(b.x0, b.z0, b.x1, b.z1);
  for (const s of L.stalls) if (s.open) { const a = (Math.abs(s.fz) * s.w) / 2, b = (Math.abs(s.fx) * s.w) / 2; c.on(L2, s.x - a, s.z - b, s.x + a + s.fx * 0.4, s.z + b + s.fz * 0.4); }
  for (const [x, z] of L.COLS) u(x - L.COL, z - L.COL, x + L.COL, z + L.COL);
  for (const t of L.tables) {
    if (t.round) c.post(t.x, t.z, t.hw * 0.9, L2); else c.on(L2, t.x - t.hw, t.z - t.hd, t.x + t.hw, t.z + t.hd);
    for (const [x, z] of t.seats) c.post(x, z, 0.12, L2);
  }
  for (const [x, z, r] of L.RACKS) { const side = Math.abs(Math.sin(r)) > 0.5, a = side ? 0.32 : 1.1, b = side ? 1.1 : 0.32; c.on(L2, x - a, z - b, x + a, z + b); }
}

/** Floor height under a local point. */
export function floorAt(x: number, y: number, z: number, step: number) {
  if (z < WELL.z0 && y + step >= L2) return L2;
  if (z >= ESC.z0 && z <= L.TOP + 0.05) {
    if (inEsc(x)) { const h = L.escY(z); return h <= y + step ? h : -Infinity; }
    if (inStair(x)) { const h = L.stairY(z); return h <= y + step ? h : -Infinity; }
  }
  if (y + step >= L2 && !L.inBox(WELL, x, z)) return L2;
  return 0;
}

const REFUGES: [number, number, number][] = [
  [0, 0, 2.5], [-1.5, 0, 4.2], [6, 0, 6], [5.6, 0, 15],
  [0, L2, 17.8], [-8.4, L2, 11], [-8.4, L2, 23], [0, L2, 6.8], [10, L2, 5.4], [18, L2, 9], [10, L2, 21.4], [18, L2, 17.8], [15, L2, 30.4], [23.4, L2, 20], [-4.8, L2, 29.8],
];

export const inside = (x: number, y: number, z: number, front = 0) => y > -1.5 && y < L.ROOF + 0.5 && z > front + 0.2 && x > HALL.x0 - 1 && x < HALL.x1 + 1 && z < HALL.z1 + 1;

export function makeSpace(col: Colliders, base: number, ground: (x: number, z: number) => number, F: Front = fallbackFront()): WalkSpace {
  const flow = { x: 0, y: 0, z: 0 }, fl: Floor = { y: 0, surface: 'tile' };
  const hit: WalkWall = { nx: 0, nz: 0, depth: 0 }, out: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const ux = wx(1, 0) - wx(0, 0), uz = wz(1, 0) - wz(0, 0), vx = wx(0, 1) - wx(0, 0), vz = wz(0, 1) - wz(0, 0);
  const used: number[] = [];
  const refuges = REFUGES.map((r, i) => (i ? r : [F.cx, 0, Math.max(2.5, F.z + 1.5)] as [number, number, number]));
  const m = 0.6, z0 = F.z, a0 = Math.min(F.x0, F.v0), a1 = Math.max(F.x1, F.v1);
  // Furthest progress of the walker along each escalator, so nobody walks against it.
  const reach = L.LANES.map(() => -1);
  const e = HALL.z0 - m;
  const ring: L.P2[] = [[HALL.x0 - m, e], [a0, e], [a0, z0 - 1.8], [a1, z0 - 1.8], [a1, e], [HALL.x1 + m, e], [HALL.x1 + m, HALL.z1 + m], [HALL.x0 - m, HALL.z1 + m]];
  const exit: WalkPose = { pos: world(F.cx, 0, z0 - 8, base), heading: heading(1, 0) };
  exit.pos.y = ground(exit.pos.x, exit.pos.z);
  return {
    id: VENUE_ID,
    ring: ring.map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]),
    minY: base - 1.5, maxY: base + L.ROOF + 0.5,
    exclusive: true, noKart: true, maxSpeed: 4,
    exit, exitAt: () => exit,
    refugeAt(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base > L2 / 2 ? L2 : 0;
      let bi = -1, bd = Infinity;
      refuges.forEach((r, i) => { const d = Math.hypot(r[0] - x, r[2] - z); if (r[1] === y && d > 2.5 && d < bd && !used.includes(i)) { bd = d; bi = i; } });
      if (bi < 0) bi = y ? 4 : 0;
      used.push(bi); if (used.length > 2) used.shift();
      const r = refuges[bi];
      return { pos: world(r[0], r[1], r[2], base), heading: r[0] > 6 && y ? heading(1, 0) : heading(0, r[2] > 25 ? -1 : 1) };
    },
    indoor(p) { return Math.min(1, Math.max(0, (lz(p.x, p.z) - z0 + 1.2) / 2.4)); },
    groundAt(p, step) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
      fl.flow = undefined; fl.surface = 'tile';
      if (z < z0) {
        const k = Math.min(1, (z0 - z) / 1.4), h = base + (ground(p.x, p.z) - base) * k;
        if (h > p.y + step) return null;
        fl.y = h; fl.surface = 'concrete'; return fl;
      }
      const h = floorAt(x, y, z, step);
      if (h > y + step) return null;
      fl.y = base + h;
      if (z > STAIR.z0 && z < L.STAIR_END && inStair(x)) fl.surface = 'concrete';
      for (const l of L.LANES) {
        const s = z - ESC.z0;
        // The flow carries on past the exit so idle riders clear the landing.
        if (Math.abs(x - l.x) > ESC.lane / 2 + 0.1 || s < (l.up ? 0.2 : -0.5) || s > L.ELEN + (l.up ? 0.5 : -0.2) || Math.abs(h - L.escY(z)) > 0.01) continue;
        const v = (l.up ? 1 : -1) * ESC.speed * 1.3;
        flow.x = vx * v; flow.z = vz * v; fl.flow = flow; fl.surface = 'metal';
      }
      return fl;
    },
    wallAt(p: Vec3, r, h) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
      let any = col.hit(x, y, z, r, h, hit);
      if (r === WALKER.radius && h === WALKER.height) for (let i = 0; i < L.LANES.length; i++) {
        const l = L.LANES[i], s = l.up ? z - ESC.z0 : ESC.z0 + L.ELEN - z;
        if (Math.abs(x - l.x) > ESC.lane / 2 || s < 0.3 || s > L.ELEN + 0.6 || Math.abs(y - L.escY(z)) > 1.2) { if (Math.abs(s - reach[i]) < 0.3 || Math.abs(x - l.x) > 2) reach[i] = -1; continue; }
        const back = reach[i] - s;
        // Jumps larger than a stride are probes or teleports.
        if (reach[i] < 0 || back < 0 || back > 0.3) { reach[i] = s; continue; }
        if (back > 0.06 && back - 0.06 > hit.depth) { hit.depth = back - 0.06; hit.nx = 0; hit.nz = l.up ? 1 : -1; any = true; }
      }
      if (!any) return null;
      out.nx = ux * hit.nx + vx * hit.nz; out.nz = uz * hit.nx + vz * hit.nz; out.depth = hit.depth;
      return out;
    },
    ceilingAt(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
      if (z < z0) return null;
      if (z < z0 + WALL && y < 2) return base + F.top;
      return base + (y < L.SOFFIT - 0.5 && z < WELL.z0 ? L.SOFFIT : L2 + L.BEAM);
    },
  };
}
