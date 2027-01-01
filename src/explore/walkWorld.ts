import { pointInRing, ringBounds, type Rect2, type Ring } from '../core/geo';
import type { Vec3 } from '../core/math';
import { WALKER, type Carrier, type Floor, type Release, type WalkSpace, type WalkWall } from './api';
import { closestOnRing } from './geom';

/** Outdoor city collision as seen by the walker. */
export interface CityCollision {
  groundAt(pos: Vec3, maxStep: number): Floor | null;
  wallAt(pos: Vec3, radius: number, height: number, pass?: readonly string[]): WalkWall | null;
}

export interface Ground {
  y: number;
  carrier: Carrier | null;
  flowX: number;
  flowZ: number;
  surface: string;
  space: WalkSpace | null;
}

interface Entry { s: WalkSpace; ring: Ring | null; sig: number; b: Rect2; broken: boolean }
interface Active { e: Entry; exclusive: boolean }

const Y_TOL = 0.15;
const LINK = 16;
/** Widest floor void the walker strides across. */
export const BRIDGE = 0.3;
const PROBE_STEP = 0.05, PROBES = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3];
const AXES = [[1, 0], [0, 1], [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]];
const origin: Vec3 = { x: 0, y: 0, z: 0 };
const scratch: Vec3 = { x: 0, y: 0, z: 0 };

export const makeGround = (): Ground => ({ y: 0, carrier: null, flowX: 0, flowZ: 0, surface: 'concrete', space: null });
export function copyGround(o: Ground, g: Ground): Ground {
  o.y = g.y; o.carrier = g.carrier; o.flowX = g.flowX; o.flowZ = g.flowZ; o.surface = g.surface; o.space = g.space;
  return o;
}
const hasCarrier = (s: WalkSpace, id: string) => !!s.carriers?.some((c) => c.id === id);

/** Composes contributed walk spaces with city collision. */
export class WalkWorld {
  city: CityCollision | null = null;
  /** Obstacles that apply everywhere, such as the parked kart. */
  extraWall: ((pos: Vec3, radius: number) => WalkWall | null) | null = null;
  onError: (id: string, err: unknown) => void = (id, err) => console.error(`[explore] space '${id}'`, err);
  private list: Entry[] = [];
  private act: Active[] = [];
  private pool: Active[] = [];

  add(s: WalkSpace): Release {
    this.list = this.list.filter((e) => e.s.id !== s.id);
    const e: Entry = { s, ring: null, sig: 0, b: { minX: 0, minZ: 0, maxX: 0, maxZ: 0 }, broken: false };
    this.list.push(e);
    return () => { const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); };
  }
  has(s: WalkSpace) { return this.list.some((e) => e.s === s && !e.broken); }
  ids() { return this.list.map((e) => e.s.id); }

  private guard<T>(e: Entry, v: () => T, fallback: T): T {
    try { return v(); } catch (err) { e.broken = true; this.onError(e.s.id, err); return fallback; }
  }

  private gather(p: Vec3, carrier: string | null, pad: number): Active[] {
    const act = this.act;
    act.length = 0;
    for (const e of this.list) {
      if (e.broken) continue;
      const s = e.s, ring = s.ring ?? [];
      let inside = false, nearby = false;
      if (ring.length >= 3 && p.y >= s.minY - Y_TOL && p.y <= s.maxY) {
        const sig = ring[0][0] * 1.31 + ring[0][1] * 0.77 + ring[1][0] + ring[ring.length - 1][1] + ring.length;
        if (e.ring !== ring || e.sig !== sig) { e.ring = ring; e.sig = sig; e.b = ringBounds(ring); }
        const b = e.b;
        if (p.x >= b.minX - pad && p.x <= b.maxX + pad && p.z >= b.minZ - pad && p.z <= b.maxZ + pad) {
          inside = pointInRing(p.x, p.z, ring);
          nearby = !inside && pad > 0 && closestOnRing(p.x, p.z, ring).d <= pad;
        }
      }
      let away = false, roam = false;
      if (!inside && s.carriers?.length) {
        away = carrier !== null && hasCarrier(s, carrier);
        // Aboard one car, neighbouring cars registered in their own spaces can be walked into.
        const reach = s.roam || (carrier !== null ? LINK : 0);
        if (!away && reach) {
          for (const c of s.carriers) {
            const o = c.toWorld(origin, scratch);
            if ((o.x - p.x) ** 2 + (o.y - p.y) ** 2 + (o.z - p.z) ** 2 <= reach * reach) { roam = true; break; }
          }
        }
      }
      if (!inside && !away && !roam && !nearby) continue;
      const a = (this.pool[act.length] ??= { e, exclusive: false });
      a.e = e; a.exclusive = away || (inside && !!s.exclusive);
      act.push(a);
    }
    return act;
  }

  exclusiveAt(p: Vec3, carrier: string | null = null): WalkSpace | null {
    for (const a of this.gather(p, carrier, 0)) if (a.exclusive) return a.e.s;
    return null;
  }

  spacesAt(p: Vec3, carrier: string | null = null): WalkSpace[] {
    return this.gather(p, carrier, 0).map((a) => a.e.s);
  }

  groundAt(p: Vec3, maxStep: number, carrier: string | null, out: Ground): Ground | null {
    const act = this.gather(p, carrier, 0);
    let found = false, excl = false;
    const limit = p.y + maxStep + 1e-3;
    const consider = (f: Floor | null | undefined, s: WalkSpace | null) => {
      if (!f || !Number.isFinite(f.y) || f.y > limit) return;
      if (found) {
        const d = f.y - out.y;
        if (d < -0.05) return;
        if (d <= 0.05) {
          const pr = (s?.priority ?? (s ? 0 : -0.5)) - (out.space ? out.space.priority ?? 0 : -0.5);
          if (pr < 0) return;
          if (pr === 0) {
            const now = (f.carrier?.id ?? null) === carrier, was = (out.carrier?.id ?? null) === carrier;
            if (was && !now) return;
            if (was === now && d <= 0) return;
          }
        }
      }
      found = true;
      out.y = f.y; out.carrier = f.carrier ?? null; out.space = s; out.surface = f.surface ?? 'concrete';
      out.flowX = f.flow?.x ?? 0; out.flowZ = f.flow?.z ?? 0;
    };
    for (const a of act) {
      if (a.exclusive) excl = true;
      try { consider(a.e.s.groundAt(p, maxStep), a.e.s); } catch (err) { a.e.broken = true; this.onError(a.e.s.id, err); }
    }
    if (!excl && this.city) consider(this.city.groundAt(p, maxStep), null);
    return found ? out : null;
  }

  /**
   * Like groundAt, but spans narrow voids such as a platform-to-train gap. Over a void, support comes
   * from the nearer of two opposite floors when they lie within BRIDGE metres of each other.
   */
  supportAt(p: Vec3, maxStep: number, carrier: string | null, out: Ground, drop = 0.5): Ground | null {
    const g = this.groundAt(p, maxStep, carrier, out);
    this.bridged = false;
    if (g && g.y > p.y - drop) return g;
    const q = this.bq, a = this.ba, b = this.bb;
    q.y = p.y;
    const probe = (dx: number, dz: number, o: Ground) => {
      for (const d of PROBES) {
        q.x = p.x + dx * d; q.z = p.z + dz * d;
        const f = this.groundAt(q, maxStep, carrier, o);
        if (f && f.y > p.y - drop) return d;
      }
      return 0;
    };
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const ax = AXES[i][0], az = AXES[i][1];
      const da = probe(ax, az, a);
      if (!da) continue;
      const db = probe(-ax, -az, b);
      if (!db || da + db - PROBE_STEP > BRIDGE || da + db >= best) continue;
      best = da + db;
      // Keep the current frame across the seam.
      const keepA = (a.carrier?.id ?? null) === carrier, keepB = (b.carrier?.id ?? null) === carrier;
      copyGround(out, keepA !== keepB ? (keepA ? a : b) : da <= db ? a : b);
    }
    this.bridged = best < Infinity;
    return this.bridged ? out : g;
  }
  /** Whether the last supportAt() spanned a void. */
  bridged = false;
  private bq: Vec3 = { x: 0, y: 0, z: 0 };
  private ba = makeGround();
  private bb = makeGround();

  /** Whether a walker standing at p has open floor to move into in most directions. */
  roomy(p: Vec3, carrier: string | null = null, reach = 1.5): boolean {
    const g = this.cg, q = { x: 0, y: 0, z: 0 };
    let open = 0;
    for (let i = 0; i < 8; i++) {
      const dx = Math.cos(i * 0.7854), dz = Math.sin(i * 0.7854);
      q.y = p.y;
      let free = true;
      for (let d = 0.25; d <= reach && free; d += 0.25) {
        q.x = p.x + dx * d; q.z = p.z + dz * d;
        free = !!this.groundAt(q, WALKER.step, carrier, g) && g.y > q.y - 1 && !this.wallAt(q, WALKER.radius * 0.9, WALKER.height, carrier, this.w);
        if (free) q.y = g.y;
      }
      if (free && ++open >= 5) return true;
      if (i - open >= 3) return false;
    }
    return false;
  }
  private cg = makeGround();

  wallAt(p: Vec3, r: number, h: number, carrier: string | null, out: WalkWall): WalkWall | null {
    let best = 0, excl = false, pass: readonly string[] | undefined;
    const take = (w: WalkWall | null | undefined) => {
      if (!w || !(w.depth > best)) return;
      const l = Math.hypot(w.nx, w.nz);
      if (l < 1e-6) { out.nx = 1; out.nz = 0; } else { out.nx = w.nx / l; out.nz = w.nz / l; }
      best = out.depth = w.depth;
    };
    for (const a of this.gather(p, carrier, r)) {
      if (a.exclusive) excl = true;
      const s = a.e.s;
      if (s.passWalls) pass = s.passWalls;
      if (s.wallAt) try { take(s.wallAt(p, r, h)); } catch (err) { a.e.broken = true; this.onError(s.id, err); }
    }
    if (!excl && this.city) take(this.city.wallAt(p, r, h, pass));
    if (this.extraWall) take(this.extraWall(p, r));
    return best > 0 ? out : null;
  }

  ceilingAt(p: Vec3, carrier: string | null): number {
    let c = Infinity;
    for (const a of this.gather(p, carrier, 0)) {
      const s = a.e.s;
      if (!s.ceilingAt) continue;
      const v = this.guard(a.e, () => s.ceilingAt!(p), null);
      if (v !== null && v !== undefined && v > p.y && v < c) c = v;
    }
    return c;
  }

  indoorAt(p: Vec3, carrier: string | null, under: WalkSpace | null): number {
    let v = 0;
    const read = (s: WalkSpace) => {
      const i = typeof s.indoor === 'function' ? s.indoor(p) : s.indoor ?? 0;
      if (i > v) v = i;
    };
    if (under) read(under);
    for (const a of this.gather(p, carrier, 0)) if (a.e.s !== under && a.e.s.indoor) read(a.e.s);
    return Math.min(1, v);
  }

  /** A carrier floor right at p offered by any space, wherever its ring is. */
  carrierAt(p: Vec3): string | null {
    for (const e of this.list) {
      if (e.broken || !e.s.carriers?.length) continue;
      const f = this.guard(e, () => e.s.groundAt(p, WALKER.step + 0.1), null);
      if (f?.carrier && f.y > p.y - 1 && hasCarrier(e.s, f.carrier.id)) return f.carrier.id;
    }
    return null;
  }
  carrierById(id: string): Carrier | null {
    for (const e of this.list) for (const c of e.s.carriers ?? []) if (c.id === id) return c;
    return null;
  }

  /** Push p out of walls. Returns the remaining overlap. */
  resolve(p: Vec3, carrier: string | null, r: number = WALKER.radius, onPush?: (nx: number, nz: number) => void): number {
    const w = this.w;
    for (let i = 0; i < 5; i++) {
      if (!this.wallAt(p, r, WALKER.height, carrier, w)) return 0;
      p.x += w.nx * (w.depth + 1e-4); p.z += w.nz * (w.depth + 1e-4);
      onPush?.(w.nx, w.nz);
    }
    return this.wallAt(p, r, WALKER.height, carrier, w) ? w.depth : 0;
  }
  private w: WalkWall = { nx: 0, nz: 0, depth: 0 };

  /** Nearest standable point around p, searching outward. */
  findSpot(p: Vec3, maxR = 12, o: { r?: number; carrier?: string | null; up?: number; down?: number; accept?: (g: Ground, q: Vec3) => boolean } = {}): { pos: Vec3; ground: Ground } | null {
    const r = o.r ?? WALKER.radius, up = o.up ?? 1, down = o.down ?? 3;
    const g = makeGround(), q = { x: 0, y: 0, z: 0 }, w = this.w;
    for (let rad = 0, ring = 0; rad <= maxR; ring++, rad = ring === 1 ? 0.5 : rad + Math.max(0.75, rad * 0.25)) {
      const n = rad === 0 ? 1 : Math.min(16, 6 + ring * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring;
        q.x = p.x + Math.cos(a) * rad; q.z = p.z + Math.sin(a) * rad; q.y = p.y;
        if (!this.groundAt(q, up, o.carrier ?? null, g) || g.y < p.y - down) continue;
        q.y = g.y;
        if (this.wallAt(q, r, WALKER.height, g.carrier?.id ?? null, w) && w.depth > 0.01) continue;
        if (o.accept && !o.accept(g, q)) continue;
        return { pos: { ...q }, ground: g };
      }
    }
    return null;
  }
}
