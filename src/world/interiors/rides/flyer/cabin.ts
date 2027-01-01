// The moving walk space inside one capsule.
import type { Vec3 } from '../../../../core/math';
import type { Carrier, Floor, WalkPose, WalkSpace, WalkWall } from '../../../../explore/api';
import { BENCH, CEIL, END, R, WALK_X, walkHalf } from './layout';

export const CABIN_ID = 'flyer-ride:cabin';

/** Upright frame with a fixed yaw. */
export class CabinFrame implements Carrier {
  readonly id = CABIN_ID;
  heading = 0;
  readonly vel: Vec3 = { x: 0, y: 0, z: 0 };
  x = 0; y = 0; z = 0;
  private c = 1; private s = 0;

  /** Take the pose from a column-major ride-to-world matrix. */
  set(m: ArrayLike<number>) {
    this.x = m[12]; this.y = m[13]; this.z = m[14];
    const l = Math.hypot(m[0], m[2]) || 1;
    this.c = m[0] / l; this.s = -m[2] / l;
    this.heading = Math.atan2(this.s, this.c);
  }
  toWorld(p: Vec3, o: Vec3): Vec3 {
    const x = p.x, y = p.y, z = p.z;
    o.x = this.x + x * this.c + z * this.s; o.y = this.y + y; o.z = this.z - x * this.s + z * this.c;
    return o;
  }
  toLocal(p: Vec3, o: Vec3): Vec3 {
    const x = p.x - this.x, y = p.y - this.y, z = p.z - this.z;
    o.x = x * this.c - z * this.s; o.y = y; o.z = x * this.s + z * this.c;
    return o;
  }
  at(x: number, y: number, z: number, o: Vec3 = { x: 0, y: 0, z: 0 }) { o.x = x; o.y = y; o.z = z; return this.toWorld(o, o); }
}

export interface Blocker { x: number; z: number; r: number }

/** Deepest contact in cabin space for a circle of radius r. */
export function contact(x: number, z: number, r: number, blockers: readonly Blocker[], out: WalkWall): WalkWall | null {
  let depth = 0, nx = 0, nz = 0;
  const take = (d: number, ax: number, az: number) => { if (d > depth) { depth = d; nx = ax; nz = az; } };
  const sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
  take(Math.abs(x) + r - WALK_X, -sx, 0);
  const lim = walkHalf(x), slope = (walkHalf(x + 0.05) - walkHalf(x - 0.05)) / 0.1, l = Math.hypot(slope, 1);
  take((Math.abs(z) - lim) / l + r, slope / l, -sz / l);
  // Benches, including the narrow strip between them and the glazing.
  const qx = Math.abs(x) - BENCH.x1, qz = BENCH.z0 - Math.abs(z);
  if (qx > 0 || qz > 0) {
    const ox = Math.max(qx, 0), oz = Math.max(qz, 0), d = Math.hypot(ox, oz) || 1e-6;
    take(r - d, (sx * ox) / d, (-sz * oz) / d);
  } else if (qx > qz) take(r - qx, sx, 0); else take(r - qz, 0, -sz);
  for (const b of blockers) {
    const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
    if (d < r + b.r) d > 1e-5 ? take(r + b.r - d, dx / d, dz / d) : take(r + b.r, 0, 1);
  }
  if (depth <= 0) return null;
  out.nx = nx; out.nz = nz; out.depth = depth;
  return out;
}

export class Cabin {
  readonly frame = new CabinFrame();
  blockers: Blocker[] = [];
  readonly space: WalkSpace;
  private ring: [number, number][] = [[0, 0], [0, 0], [0, 0], [0, 0]];
  private floor: Floor;
  private wall: WalkWall = { nx: 0, nz: 0, depth: 0 };
  private q: Vec3 = { x: 0, y: 0, z: 0 };
  private n: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(exit: () => WalkPose) {
    const f = this.frame, q = this.q;
    this.floor = { y: 0, carrier: f, surface: 'rubber' };
    this.space = {
      id: CABIN_ID, ring: this.ring, minY: 0, maxY: 0, exclusive: true, carriers: [f],
      // The glazing keeps the outdoor exposure and haze; the wheel's colliders are ignored through exclusivity.
      indoor: 0, noJump: true, noKart: true, priority: 2, maxDrop: 0.5, speedScale: 0.75, maxSpeed: 2.2,
      exitAt: () => exit(),
      groundAt: (p, step) => {
        f.toLocal(p, q);
        if (Math.abs(q.x) > END + 0.2 || Math.abs(q.z) > R || step < -q.y || q.y > CEIL + 1) return null;
        this.floor.y = f.y;
        return this.floor;
      },
      wallAt: (p, r) => {
        f.toLocal(p, q);
        const w = contact(q.x, q.z, r, this.blockers, this.wall);
        if (!w) return null;
        f.at(w.nx, 0, w.nz, this.n);
        w.nx = this.n.x - f.x; w.nz = this.n.z - f.z;
        return w;
      },
      ceilingAt: () => f.y + CEIL,
    };
  }

  /** Move the volume with the frame. */
  sync() {
    const f = this.frame, q = this.q, hx = END + 0.6, hz = R + 0.4;
    for (let i = 0; i < 4; i++) {
      f.at(i === 0 || i === 3 ? -hx : hx, 0, i < 2 ? -hz : hz, q);
      this.ring[i][0] = q.x; this.ring[i][1] = q.z;
    }
    this.space.minY = f.y - 1; this.space.maxY = f.y + CEIL + 0.5;
  }
}
