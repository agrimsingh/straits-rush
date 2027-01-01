/** Local-frame walking model: flat floors with holes, ramps for stairs and escalators, and box solids. */
import type { Vec3 } from '../../core/math';
import type { Carrier, Floor, WalkWall } from '../../explore/api';

export class Frame {
  readonly c: number; readonly s: number;
  constructor(public x: number, public y: number, public z: number, public h: number) { this.c = Math.cos(h); this.s = Math.sin(h); }
  set(x: number, y: number, z: number, h: number) { this.x = x; this.y = y; this.z = z; this.h = h; (this as any).c = Math.cos(h); (this as any).s = Math.sin(h); }
  toWorld(l: Vec3, o: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 { const x = l.x, z = l.z; o.x = this.x + x * this.c + z * this.s; o.y = this.y + l.y; o.z = this.z - x * this.s + z * this.c; return o; }
  toLocal(w: Vec3, o: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 { const x = w.x - this.x, z = w.z - this.z; o.x = x * this.c - z * this.s; o.y = w.y - this.y; o.z = x * this.s + z * this.c; return o; }
  w(x: number, y: number, z: number) { return this.toWorld({ x, y, z }); }
  xz(x: number, z: number): [number, number] { return [this.x + x * this.c + z * this.s, this.z - x * this.s + z * this.c]; }
  ring(x0: number, z0: number, x1: number, z1: number) { return [this.xz(x0, z0), this.xz(x0, z1), this.xz(x1, z1), this.xz(x1, z0)]; }
}

export type Rect = [number, number, number, number];
interface Flat { r: Rect; y: number; holes: Rect[]; ceil: number; surface: string }
export interface Ramp { r: Rect; axis: 'x' | 'z'; /** coordinate and height at each end of the slope */ p0: number; y0: number; p1: number; y1: number; /** +1 moves toward p1 */ dir: number; speed: number; kind: 'escalator' | 'stairs'; /** flat run-out */ flat: number }
interface Solid { r: Rect; y0: number; y1: number; on?: () => boolean }

const inR = (r: Rect, x: number, z: number, e = 0) => x >= r[0] - e && x <= r[2] + e && z >= r[1] - e && z <= r[3] + e;
const norm = (r: Rect): Rect => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];

export function rampY(m: Ramp, x: number, z: number) {
  const p = m.axis === 'x' ? x : z, t = Math.max(0, Math.min(1, (p - m.p0) / (m.p1 - m.p0)));
  return m.y0 + (m.y1 - m.y0) * t;
}

export class WalkModel {
  flats: Flat[] = []; ramps: Ramp[] = []; solids: Solid[] = [];
  private grid = new Map<number, Solid[]>(); private dyn: Solid[] = [];
  carrier?: Carrier;
  private l: Vec3 = { x: 0, y: 0, z: 0 };
  private out: Floor = { y: 0 }; private flow: Vec3 = { x: 0, y: 0, z: 0 };
  private wall: WalkWall = { nx: 0, nz: 0, depth: 0 };
  constructor(readonly f: Frame) {}

  flat(x0: number, z0: number, x1: number, z1: number, y: number, ceil = y + 3.2, surface = 'marble', holes: Rect[] = []) {
    const q = { r: norm([x0, z0, x1, z1]), y, holes: holes.map(norm), ceil, surface }; this.flats.push(q); return q;
  }
  ramp(m: Ramp) { m.r = norm(m.r); this.ramps.push(m); return m; }
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, on?: () => boolean) {
    const s: Solid = { r: norm([x0, z0, x1, z1]), y0, y1, on }; this.solids.push(s);
    if (on) { this.dyn.push(s); return; }
    for (let i = Math.floor((s.r[0] - 1) / 8); i <= Math.floor((s.r[2] + 1) / 8); i++) for (let j = Math.floor((s.r[1] - 1) / 8); j <= Math.floor((s.r[3] + 1) / 8); j++) {
      const k = i * 4096 + j; let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(s);
    }
  }
  /** Walls around the inside of a rectangle. */
  enclose(x0: number, z0: number, x1: number, z1: number, y: number, sides = 'xXzZ') {
    const t = 0.4, y0 = y, y1 = y + 3;
    if (sides.includes('x')) this.solid(x0 - t, y0, z0 - t, x0, y1, z1 + t);
    if (sides.includes('X')) this.solid(x1, y0, z0 - t, x1 + t, y1, z1 + t);
    if (sides.includes('z')) this.solid(x0 - t, y0, z0 - t, x1 + t, y1, z0);
    if (sides.includes('Z')) this.solid(x0 - t, y0, z1, x1 + t, y1, z1 + t);
  }

  /** Highest local floor. */
  floorLocal(x: number, y: number, z: number, step: number) {
    let best = -Infinity; this.hitF = null; this.hitR = null;
    for (const q of this.flats) {
      if (q.y > y + step || q.y <= best || !inR(q.r, x, z)) continue;
      let hole = false; for (const h of q.holes) if (inR(h, x, z)) { hole = true; break; }
      if (!hole) { best = q.y; this.hitF = q; }
    }
    for (const m of this.ramps) {
      if (!inR(m.r, x, z)) continue;
      const h = rampY(m, x, z);
      if (h <= y + step && h >= best - 0.02) { best = Math.max(h, best > -Infinity && Math.abs(h - best) < 0.05 ? best : h); this.hitR = m; this.hitF = null; }
    }
    return best;
  }
  hitF: Flat | null = null; hitR: Ramp | null = null;

  groundAt(p: Vec3, step: number): Floor | null {
    const l = this.f.toLocal(p, this.l), y = this.floorLocal(l.x, l.y, l.z, step);
    if (y === -Infinity) return null;
    const o = this.out; o.y = y + this.f.y; o.carrier = this.carrier; o.flow = undefined;
    const m = this.hitR;
    if (m) {
      o.surface = m.kind === 'escalator' ? 'metal' : 'concrete';
      if (m.speed && m.dir) {
        const sg = Math.sign(m.p1 - m.p0) * m.dir * m.speed, lx = m.axis === 'x' ? sg : 0, lz = m.axis === 'z' ? sg : 0;
        this.flow.x = lx * this.f.c + lz * this.f.s; this.flow.z = -lx * this.f.s + lz * this.f.c; o.flow = this.flow;
      }
    } else o.surface = this.hitF!.surface;
    return o;
  }
  ceilingAt(p: Vec3) {
    const l = this.f.toLocal(p, this.l); if (this.floorLocal(l.x, l.y, l.z, 0.3) === -Infinity) return null;
    return (this.hitF ? this.hitF.ceil : l.y + 2.6) + this.f.y;
  }
  /** Deepest overlap in local space into `hit`. */
  private hit = { nx: 0, nz: 0, d: 0 };
  private test(s: Solid, x: number, y: number, z: number, r: number, h: number) {
    if (s.y1 <= y + 0.35 || s.y0 >= y + h) return;
    const R = s.r; if (x < R[0] - r || x > R[2] + r || z < R[1] - r || z > R[3] + r) return;
    if (s.on && !s.on()) return;
    const cx = Math.max(R[0], Math.min(R[2], x)), cz = Math.max(R[1], Math.min(R[3], z));
    let dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d >= r) return;
    if (d < 1e-5) {
      const e = [x - R[0], R[2] - x, z - R[1], R[3] - z], m = Math.min(...e), i = e.indexOf(m);
      dx = [-1, 1, 0, 0][i]; dz = [0, 0, -1, 1][i]; d = -m;
    } else { dx /= d; dz /= d; }
    if (r - d > this.hit.d) { this.hit.d = r - d; this.hit.nx = dx; this.hit.nz = dz; }
  }
  wallAt(p: Vec3, r: number, h: number): WalkWall | null {
    const l = this.f.toLocal(p, this.l), H = this.hit; H.d = 0;
    const list = this.grid.get(Math.floor(l.x / 8) * 4096 + Math.floor(l.z / 8));
    if (list) for (const s of list) this.test(s, l.x, l.y, l.z, r, h);
    for (const s of this.dyn) this.test(s, l.x, l.y, l.z, r, h);
    if (H.d <= 0) return null;
    const { c, s } = this.f;
    this.wall.nx = H.nx * c + H.nz * s; this.wall.nz = -H.nx * s + H.nz * c; this.wall.depth = H.d;
    return this.wall;
  }
}
