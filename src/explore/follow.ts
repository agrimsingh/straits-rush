import { clamp, damp, forwardX, forwardZ, leftX, leftZ, type Vec3 } from '../core/math';
import type { WalkWall } from './api';
import { makeGround, type WalkWorld } from './walkWorld';

const R = 0.2, STEP = 0.2;

/** Third-person boom that pulls in ahead of walls, floors and ceilings. */
export class FollowCam {
  /** Current distance from the pivot to the camera. */
  dist = 0;
  readonly pos: Vec3 = { x: 0, y: 0, z: 0 };
  pitch = 0;
  private g = makeGround();
  private w: WalkWall = { nx: 0, nz: 0, depth: 0 };
  private q: Vec3 = { x: 0, y: 0, z: 0 };
  private f: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private world: WalkWorld) {}

  private clear(q: Vec3, feet: number, carrier: string | null) {
    const f = this.f, W = this.world;
    f.x = q.x; f.y = feet; f.z = q.z;
    const extra = W.extraWall; W.extraWall = null;
    const hit = W.wallAt(q, R, R * 2, carrier, this.w) && this.w.depth > 0.01;
    W.extraWall = extra;
    if (hit) return false;
    if (W.ceilingAt(f, carrier) < q.y + R * 2) return false;
    const g = W.groundAt(f, q.y - feet + R, carrier, this.g);
    return !g || g.y < q.y;
  }

  /** Longest clear reach along the unit vector d. */
  private reach(o: Vec3, dx: number, dy: number, dz: number, max: number, feet: number, carrier: string | null) {
    const q = this.q, n = Math.ceil(max / STEP);
    const at = (d: number) => { q.x = o.x + dx * d; q.y = o.y + dy * d - R; q.z = o.z + dz * d; return this.clear(q, feet, carrier); };
    let ok = 0;
    for (let i = 1; i <= n; i++) {
      let bad = (max * i) / n;
      if (at(bad)) { ok = bad; continue; }
      for (let k = 0; k < 3; k++) { const m = (ok + bad) / 2; if (at(m)) ok = m; else bad = m; }
      break;
    }
    return ok;
  }

  /** `feet` is the walker's position; `lift` smooths steps. dt 0 snaps. */
  update(feet: Vec3, lift: number, yaw: number, pitch: number, indoor: number, carrier: string | null, dt: number, snap = false) {
    const ceil = this.world.ceilingAt(feet, carrier);
    const o = { x: feet.x, y: Math.min(feet.y + 1.55 + lift, Math.max(feet.y + 1, ceil - R - 0.05)), z: feet.z };
    this.pitch = clamp(pitch - 0.12, -1.2, 1.1);
    // Looking up lowers the boom only so far; the rest is tilt.
    const boom = Math.min(this.pitch, 0.3), c = Math.cos(boom);
    let dx = -forwardX(yaw) * c - leftX(yaw) * 0.16, dy = -Math.sin(boom), dz = -forwardZ(yaw) * c - leftZ(yaw) * 0.16;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const want = carrier ? 2 : 3.2 - 0.9 * indoor;
    const max = this.reach(o, dx, dy, dz, want, feet.y, carrier);
    this.dist = snap || max < this.dist ? max : damp(this.dist, max, 4, dt);
    this.pos.x = o.x + dx * this.dist; this.pos.y = o.y + dy * this.dist; this.pos.z = o.z + dz * this.dist;
  }
}
