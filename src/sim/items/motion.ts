import { makeLoc, type CourseLoc } from '../race/course';
import { makeGroundHit, makeWallHits, type Pose } from '../race/kart';
import { DT, approach, type Ctx, type Ent } from './ctx';

// Scratch buffers, valid only inside one call chain.
export const gHit = makeGroundHit();
export const pose: Pose = { x: 0, y: 0, z: 0, heading: 0 };
const walls = makeWallHits(8);
const loc: CourseLoc = makeLoc();
export const contact = { nx: 0, nz: 0, into: 0 };

export function groundAt(c: Ctx, x: number, y: number, z: number, up = 1): number {
  const g = c.course.world.ground(x, y, z, up, gHit);
  return g ? g.y : NaN;
}

/** Push (x, z) out of walls. Writes the corrected point to `spot`; returns true on contact. */
export const spot = { x: 0, z: 0, nx: 0, nz: 0 };
export function wallAt(c: Ctx, x: number, y: number, z: number, r: number): boolean {
  const n = c.course.world.walls(x, y, z, r, walls);
  spot.x = x; spot.z = z;
  if (n <= 0) return false;
  let h = walls[0];
  for (let i = 1; i < n; i++) if (walls[i].depth > h.depth) h = walls[i];
  spot.nx = h.nx; spot.nz = h.nz;
  spot.x = x + h.nx * (h.depth + 0.01);
  spot.z = z + h.nz * (h.depth + 0.01);
  return true;
}

export function refreshLoc(c: Ctx, e: Ent): void {
  loc.route = e.route; loc.s = e.s; loc.p = e.p;
  c.course.locate(e.pos.x, e.pos.y - e.x.lift, e.pos.z, loc, loc);
  e.route = loc.route; e.s = loc.s; e.p = loc.p; e.offset = loc.offset;
}
export function maybeLocate(c: Ctx, e: Ent): void {
  if ((c.race.tick + e.id) % 6 === 0) refreshLoc(c, e);
}

export function setMotion(e: Ent, heading: number, speed: number): void {
  e.heading = heading;
  e.x.speed = speed;
  e.vel.x = -Math.sin(heading) * speed;
  e.vel.z = -Math.cos(heading) * speed;
}

export const airMode = (m: string) => m === 'air' || m === 'glide' || m === 'rail' || m === 'scripted';

/**
 * Advance freely in sub-steps. `follow` = stick to the ground with gravity.
 * Returns 'ok', 'wall' (contact filled) or 'void'.
 */
export function moveFree(c: Ctx, e: Ent, follow: boolean): 'ok' | 'wall' | 'void' {
  const B = c.T.body;
  const dist = e.x.speed * DT;
  const n = dist > B.maxStep ? Math.ceil(dist / B.maxStep) : 1;
  const h = DT / n;
  let res: 'ok' | 'wall' = 'ok';
  for (let i = 0; i < n; i++) {
    e.pos.x += e.vel.x * h;
    e.pos.z += e.vel.z * h;
    let base = e.pos.y - e.x.lift;
    if (follow) {
      const g = groundAt(c, e.pos.x, base, e.pos.z, 1.0);
      const snap = Math.max(B.groundSnap, dist / n);
      if (!e.x.air && base - g <= snap) {
        e.vel.y = Math.max(-25, Math.min(25, (g - base) / h));
        base = g;
        e.x.lastY = g;
      } else if (e.x.fallback && !(g > base - 3)) {
        // Launched in flight over a gap: hold height.
        e.vel.y = 0;
      } else {
        e.x.fallback = false;
        e.x.air = true;
        e.vel.y -= B.gravity * h;
        base += e.vel.y * h;
        if (base <= g) { base = g; e.x.air = false; e.vel.y = 0; e.x.lastY = g; }
        else if (base < e.x.lastY - B.voidDrop || base < c.course.world.killY) return 'void';
      }
      e.pos.y = base + e.x.lift;
    }
    if (wallAt(c, e.pos.x, base + 0.1, e.pos.z, e.radius * 0.8)) {
      e.pos.x = spot.x; e.pos.z = spot.z;
      const into = -(e.vel.x * spot.nx + e.vel.z * spot.nz);
      if (into > 0) {
        contact.nx = spot.nx; contact.nz = spot.nz; contact.into = Math.min(1, into / (e.x.speed || 1));
        res = 'wall';
        return res;
      }
    }
  }
  return res;
}

/** Advance along the route spline toward a target on `want`. Returns false past the end of an open course. */
export function advanceRoute(c: Ctx, e: Ent, d: number, want: number): boolean {
  const C = c.course;
  let r = C.routes[e.route];
  if (e.route === 0 && want > 0) {
    const b = C.routes[want];
    if (e.p <= b.p0 + 8 && e.p + d >= b.p0 && e.p < b.p1 - 10) {
      e.route = want; r = b;
      C.locateOn(want, e.pos.x, e.pos.y - e.x.lift, e.pos.z, C.routeS(want, e.p), loc);
      e.s = loc.s; e.offset = loc.offset;
    }
  }
  e.s += d;
  if (!r.closed && e.s >= (e.route ? r.length - 0.5 : r.length)) {
    if (e.route === 0) { e.s = Math.min(e.s, r.length); e.p = e.s; return false; }
    C.locateOn(0, e.pos.x, e.pos.y - e.x.lift, e.pos.z, r.p1, loc);
    e.route = 0; e.s = loc.s + d; e.offset = loc.offset;
  } else if (r.closed && e.s >= r.length) e.s -= r.length;
  e.p = C.progressOf(e.route, e.s);
  return true;
}

/** Ground-relative placement on the spline, with a smoothed approach so route switches do not jump. */
export function placeOnRoute(c: Ctx, e: Ent, blend: number): number {
  c.course.poseAt(e.route, e.s, e.offset, pose);
  const gy = pose.y;
  const dx = pose.x - e.pos.x, dz = pose.z - e.pos.z;
  const max = e.x.speed * DT * blend;
  const d = Math.hypot(dx, dz);
  if (blend > 0 && d > max) { e.pos.x += (dx / d) * max; e.pos.z += (dz / d) * max; }
  else { e.pos.x = pose.x; e.pos.z = pose.z; }
  e.heading = pose.heading;
  return gy;
}
export const liftTo = (e: Ent, y: number, rate: number) => { e.pos.y = approach(e.pos.y, y, rate * DT); };

/**
 * Earliest 0..1 time at which a point moving relatively from (ax, az) by (dx, dz) enters radius r.
 * -1 for a miss.
 */
export function sweep(ax: number, az: number, dx: number, dz: number, r: number): number {
  const c0 = ax * ax + az * az - r * r;
  if (c0 <= 0) return 0;
  const a = dx * dx + dz * dz;
  if (a < 1e-12) return -1;
  const b = ax * dx + az * dz;
  if (b >= 0) return -1;
  const disc = b * b - a * c0;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= 1 ? t : -1;
}

/** Start a ballistic-looking lob from the current position to `landing`. */
export function startLob(e: Ent, lx: number, ly: number, lz: number, time: number, apex: number): void {
  const x = e.x;
  x.ax = e.pos.x; x.ay = e.pos.y; x.az = e.pos.z; x.apex = apex; x.len = time; x.t = 0;
  e.landing = { x: lx, y: ly, z: lz };
  e.phase = 'lob';
  e.vel.x = (lx - x.ax) / time; e.vel.z = (lz - x.az) / time; e.vel.y = (ly + x.lift - x.ay + 4 * apex) / time;
}
export function stepLob(e: Ent): boolean {
  const x = e.x, L = e.landing!;
  x.t += DT;
  const u = x.len > 0 ? Math.min(1, x.t / x.len) : 1;
  const done = x.t >= x.len - 1e-9;
  const t = done ? 1 : u;
  const dy = L.y + x.lift - x.ay;
  e.phaseT = t;
  e.pos.x = x.ax + (L.x - x.ax) * t;
  e.pos.z = x.az + (L.z - x.az) * t;
  e.pos.y = x.ay + dy * t + 4 * x.apex * t * (1 - t);
  e.vel.y = x.len > 0 ? (dy + 4 * x.apex * (1 - 2 * t)) / x.len : 0;
  if (done) { e.vel.x = e.vel.y = e.vel.z = 0; e.landing = null; }
  return done;
}
