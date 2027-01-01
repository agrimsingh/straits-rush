/** Link between the crowd renderer and a third-person player. Node-safe. */
import type { Vec3 } from '../../../core/math';
import { CLIP, type CrowdBuffer, type LightZone } from '../shared/contract';
import type { FootLock } from './feet';

const REACH = 14;
/** Seconds to fade out and back in, and the least time a decision holds. */
const OUT = 0.45, IN = 0.5, HOLD = 0.5;
/** Centre distance kept between the player and a drawn pedestrian, and the most a pedestrian gives way. */
export const GAP = 0.68;
const GIVE = 1.2, LOOK = 1.6, LOOK_STILL = 2.2;
/** Extra room around someone walking, whose stride reaches past their body. */
export const STRIDE_ROOM = 0.2;

interface Fade { v: number; hide: boolean; t: number; seen: number }
interface Give { x: number; z: number; vx: number; vz: number; side: number; seen: number; turn: number; rest: number; look: number; busy: number; room: number }

let buf: CrowdBuffer | null = null;
let focus: Vec3 | null = null;
let wall: ((x: number, y: number, z: number) => boolean) | null = null;
let cx = 0, cy = 0, cz = 0, ux = 0, uz = 0, len = 0, fx = 0, fy = 0, fz = 0, vx = 0, vz = 0, on = false, step = 0, frame = 0;
const fades = new Map<number, Fade>();
const gives = new Map<number, Give>();
/** Where the figure last passed to `crowdGive` is drawn. */
export const given = { x: 0, z: 0, turn: 0, vx: 0, vz: 0, look: 0, busy: 0 };
const newGive = (): Give => ({ x: 0, z: 0, vx: 0, vz: 0, side: 0, seen: frame, turn: 0, rest: 0, look: 0, busy: 0, room: 0 });

const reset = () => { fades.clear(); gives.clear(); on = false; vx = vz = 0; };

/** Feet of the figure the camera follows. People who cover it fade out and people in its way step aside. null turns this off. */
export function setCrowdFocus(feet: Vec3 | null, blocked: ((x: number, y: number, z: number) => boolean) | null = null) {
  focus = feet; wall = blocked; if (!feet) reset();
}

/** Called by the renderer once per frame. */
export function beginCrowdFrame(b: CrowdBuffer, cam: Vec3, single: boolean, dt = 1) {
  buf = b; len = 0; step = dt; frame++;
  const was = on; on = false;
  if (!focus || !single) return;
  const dx = focus.x - cam.x, dz = focus.z - cam.z, l = Math.hypot(dx, dz);
  if (l < 0.3 || l > REACH) return;
  if (was && dt > 0) {
    const mx = (focus.x - fx) / dt, mz = (focus.z - fz) / dt, k = Math.min(1, dt * 8);
    if (Math.hypot(mx, mz) < 15) { vx += (mx - vx) * k; vz += (mz - vz) * k; } else { vx = vz = 0; gives.clear(); }
  }
  fx = focus.x; fy = focus.y; fz = focus.z; on = true;
  cx = cam.x; cy = cam.y; cz = cam.z; ux = dx / l; uz = dz / l; len = l;
  if ((frame & 63) === 0) {
    for (const [k, g] of gives) if (frame - g.seen > 30) gives.delete(k);
    for (const [k, s] of fades) if (frame - s.seen > 30) fades.delete(k);
  }
}

export function releaseCrowdFrame() { buf = null; len = 0; reset(); }

const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Share of the player's silhouette on screen that a figure at (x, y, z) covers. */
function cover(x: number, y: number, z: number, scale = 1, umbrella = false) {
  const dx = x - cx, dz = z - cz, along = dx * ux + dz * uz;
  // Only someone clearly nearer the camera than the player can cover them.
  if (along > len - 0.35) return 0;
  if (Math.hypot(dx, dz) < 0.4 && cy < y + 1.9 * scale) return 1;
  if (along < 0.2) return 0;
  // Project both bodies onto the plane through the player, facing the camera.
  const k = len / along, off = (dx * uz - dz * ux) * k;
  const body = overlap(off, k, 0.2 * scale, y, y + 1.7 * scale);
  // A canopy counts only when it sits over the player's head and shoulders.
  return umbrella ? Math.max(body, 1.2 * overlap(off, k, 0.3, y + 1.8 * scale, y + 2.1 * scale)) : body;
}

function overlap(off: number, k: number, half: number, y0: number, y1: number) {
  const hw = half * k, me = 0.24;
  const wide = Math.min(me, off + hw) - Math.max(-me, off - hw);
  if (wide <= 0) return 0;
  const lo = cy + (y0 - cy) * k, hi = cy + (y1 - cy) * k;
  const tall = Math.min(fy + 1.7, hi) - Math.max(fy + 0.1, lo);
  return tall <= 0 ? 0 : (wide / (2 * me)) * (tall / 1.6);
}

/** True once a figure has left the view. */
function away(x: number, z: number) {
  const dx = x - cx, dz = z - cz, along = dx * ux + dz * uz;
  return along < -0.6 || Math.abs(dx * uz - dz * ux) > along * 1.3 + 0.8;
}

/** Fade multiplier for a figure drawn at (x, y, z). With an id the change is eased over time. */
export function crowdFocusFade(x: number, y: number, z: number, umbrella = false, id?: number, scale = 1) {
  if (!on) return 1;
  const c = cover(x, y, z, scale, umbrella);
  if (id === undefined) return 1 - ramp(0.15, 0.4, c);
  let s = fades.get(id);
  // A figure that was culled for a while comes back as new.
  if (s && frame - s.seen > 5) { fades.delete(id); s = undefined; }
  if (!s) {
    if (c < 0.3) return 1;
    // A brief brush past at speed is not worth a fade.
    const sp = Math.hypot(vx, vz);
    if (sp > 3 && cover(x - vx * 0.12, y, z - vz * 0.12, scale, umbrella) < 0.25) return 1;
    fades.set(id, (s = { v: 1, hide: true, t: 0, seen: frame }));
  }
  s.t += step; s.seen = frame;
  if (s.hide && away(x, z)) { fades.delete(id); return 1; }
  // While running past, a hidden figure stays hidden until it leaves the view, so it never reappears beside the player.
  const passing = Math.hypot(vx, vz) > 2.5 && s.t < 2.5;
  if (s.hide && s.t > HOLD && c < 0.1 && !passing) { s.hide = false; s.t = 0; }
  else if (!s.hide && s.t > HOLD * 0.5 && c > 0.35) { s.hide = true; s.t = 0; }
  s.v = s.hide ? Math.max(0, s.v - step / OUT) : Math.min(1, s.v + step / IN);
  if (!s.hide && s.v >= 1) { fades.delete(id); return 1; }
  return ramp(0, 1, s.v);
}

/** True while fades near the lens are handled here. */
export const crowdFocusOn = () => on;

const fixed = (clip: number) => clip === CLIP.ride || clip === CLIP.lean || clip === CLIP.work || clip === CLIP.pray || clip === CLIP.hold || clip === CLIP.sit || clip === CLIP.eat || clip === CLIP.drink || clip === CLIP.sitphone || clip === CLIP.kneel || clip === CLIP.sitCheer;
/** Whether a pedestrian in this clip can step aside for the player. */
export const canGive = (clip: number) => !fixed(clip);

/** Moves the drawn figure in slot `i` out of the player's way. Returns false when it stays put. */
export function crowdGive(i: number): boolean {
  const b = buf;
  if (!on || !b) return false;
  const x = b.x[i]!, y = b.y[i]!, z = b.z[i]!, id = b.uid[i]!;
  let g = gives.get(id);
  const rx = x - fx, rz = z - fz;
  if (!g && (rx * rx + rz * rz > 196 || Math.abs(y - fy) > 1.2 || !canGive(b.clip[i]!))) return false;
  const sp = Math.hypot(vx, vz), os = b.speed[i]!, h = b.heading[i]!;
  const ox = -Math.sin(h) * os, oz = -Math.cos(h) * os;
  let tx = 0, tz = 0, urgent = 0;
  // The room lingers while a walker checks their pace.
  const room = Math.max(STRIDE_ROOM * ramp(0.2, 0.7, os), (g?.room ?? 0) - 0.1 * step), want = GAP + 0.15 + room;
  if (sp > 0.5) {
    const ax = vx / sp, az = vz / sp, lx = az, lz = -ax;
    const rvx = ox - vx, rvz = oz - vz, rv2 = rvx * rvx + rvz * rvz;
    const t = Math.max(0, Math.min(os < 0.4 ? LOOK_STILL : LOOK, -(rx * rvx + rz * rvz) / rv2));
    const qx = rx + rvx * t, qz = rz + rvz * t, along = qx * ax + qz * az, lat = qx * lx + qz * lz;
    if (Math.abs(along) < want && Math.abs(lat) < want) {
      if (!g) gives.set(id, (g = newGive()));
      // Choose a side once and keep it.
      if (!g.side) {
        g.side = Math.abs(lat) > 0.05 ? Math.sign(lat) : id & 1 ? 1 : -1;
        if (wall?.(x + lx * g.side * 0.7, y, z + lz * g.side * 0.7)) g.side = -g.side;
      }
      const m = Math.min(GIVE + room, Math.max(0, want - lat * g.side));
      tx = lx * g.side * m; tz = lz * g.side * m;
      urgent = 1 - ramp(0.2, 1.2, t);
    } else if (g && rx * ax + rz * az > -0.8 && rx * ax + rz * az < 12 && Math.hypot(qx, qz) < 1.3) { tx = g.x; tz = g.z; }
  } else {
    const d = Math.hypot(rx, rz);
    if (d < want) { const m = want - d, k = d > 1e-3 ? 1 / d : 0; tx = (k ? rx * k : 1) * m; tz = rz * k * m; urgent = 0.3; }
  }
  if (!g) { if (!tx && !tz) return false; gives.set(id, (g = newGive())); }
  g.seen = frame; g.room = room;
  if (wall && (tx || tz) && wall(x + tx, y, z + tz)) { tx *= 0.4; tz *= 0.4; }
  const still = os < 0.4;
  // Someone who stepped aside stays there for a while.
  if (still) {
    if (tx || tz) { if (Math.hypot(tx, tz) < Math.hypot(g.x, g.z)) { tx = g.x; tz = g.z; } g.rest = 4; }
    else if ((g.rest -= step) > 0 || Math.hypot(rx + g.x, rz + g.z) < 2.5) { tx = g.x; tz = g.z; }
  }
  const ex = tx - g.x, ez = tz - g.z, e = Math.hypot(ex, ez);
  const out = Math.hypot(tx, tz) > Math.hypot(g.x, g.z);
  let sx = 0, sz = 0;
  if (still) {
    // Move at a pace the feet can follow.
    if (step > 0) {
      const top = out ? 0.9 + 0.9 * urgent : 0.6, want = Math.min(top, e * 4);
      let ax = (e > 1e-5 ? (ex / e) * want : 0) - g.vx, az = (e > 1e-5 ? (ez / e) * want : 0) - g.vz;
      const al = Math.hypot(ax, az), lim = (out ? 5 + 5 * urgent : 3) * step;
      if (al > lim) { ax *= lim / al; az *= lim / al; }
      g.vx += ax; g.vz += az;
      sx = g.vx * step; sz = g.vz * step; g.x += sx; g.z += sz;
    }
  } else {
    const rate = out ? 0.9 + 2.2 * urgent : 0.5;
    const mv = Math.min(e * Math.min(1, step * 8), rate * step);
    if (e > 1e-5 && step > 0) { sx = (ex / e) * mv; sz = (ez / e) * mv; g.x += sx; g.z += sz; }
    if (step > 0) { g.vx = sx / step; g.vz = sz / step; }
  }
  // Hard minimum distance.
  let px = rx + g.x, pz = rz + g.z, d = Math.hypot(px, pz);
  if (d < GAP + room) {
    if (d < 1e-3) { px = 1; pz = 0; d = 1; }
    const push = Math.min(GAP + room - d, Math.max(0.02, 10 * step));
    g.x += (px / d) * push; g.z += (pz / d) * push;
    const l = Math.hypot(g.x, g.z), most = GIVE + 0.3 + room; if (l > most) { g.x *= most / l; g.z *= most / l; }
  }
  if (!tx && !tz && Math.abs(g.x) + Math.abs(g.z) < 0.01 && g.busy < 0.02) { gives.delete(id); return false; }
  given.x = x + g.x; given.z = z + g.z;
  // Walkers turn a little into the sidestep.
  given.turn = 0;
  if (os > 0.4 && step > 0) {
    const wx = ox + sx / step, wz = oz + sz / step;
    let a = Math.atan2(-wx, -wz) - h; a = Math.atan2(Math.sin(a), Math.cos(a));
    given.turn = Math.max(-0.5, Math.min(0.5, a));
  }
  given.turn = g.turn += (given.turn - g.turn) * Math.min(1, step * 6);
  given.vx = g.vx; given.vz = g.vz;
  // People standing by glance at whoever passes.
  const pace = Math.hypot(g.vx, g.vz), near = Math.hypot(rx + g.x, rz + g.z);
  g.busy += ((still ? ramp(0.1, 0.8, pace) : 0) - g.busy) * Math.min(1, step * 8);
  let look = Math.atan2(rx + g.x, rz + g.z) - h; look = Math.atan2(Math.sin(look), Math.cos(look));
  const heed = still && Math.abs(look) < 2.2 ? ramp(7, 3, near) : 0;
  g.look += (Math.max(-0.9, Math.min(0.9, look)) * heed - g.look) * Math.min(1, step * 5);
  given.busy = g.busy; given.look = g.look;
  return true;
}

/**
 * Steps the feet of a standing figure that is moving aside. `home` holds where each foot would rest (x, z per foot).
 * Writes offsets into `L` and lifts into `lift`. Returns false once both feet are settled.
 */
export function stepAside(L: FootLock, home: ArrayLike<number>, vx: number, vz: number, dt: number, scale: number, lift: number[]) {
  const pace = Math.hypot(vx, vz), dur = 0.3 - 0.12 * ramp(0.4, 1.8, pace);
  if (!L.on) for (let k = 0; k < 2; k++) { L.x[k] = home[k * 2]!; L.z[k] = home[k * 2 + 1]!; L.step[k] = -1; }
  let swing = L.step[0]! >= 0 ? 0 : L.step[1]! >= 0 ? 1 : -1;
  // Across the stance, from the left foot to the right.
  let ax = home[2]! - home[0]!, az = home[3]! - home[1]!;
  const wide = Math.hypot(ax, az) || 1; ax /= wide; az /= wide;
  if (swing < 0) {
    const d0 = Math.hypot(L.x[0]! - home[0]!, L.z[0]! - home[1]!), d1 = Math.hypot(L.x[1]! - home[2]!, L.z[1]! - home[3]!);
    const lead = vx * ax + vz * az;
    let k = d1 > d0 ? 1 : 0;
    // The foot on the side of travel opens the stance.
    if (pace > 0.2 && Math.max(d0, d1) < 0.16 * scale && Math.abs(lead) > 0.3 * pace) k = lead > 0 ? 1 : 0;
    if ((k ? d1 : d0) > (pace > 0.2 ? 0.03 : 0.05) * scale) { swing = k; L.step[k] = 0; L.sx[k] = L.x[k]!; L.sz[k] = L.z[k]!; }
  }
  for (let k = 0; k < 2; k++) {
    const hx = home[k * 2]!, hz = home[k * 2 + 1]!;
    lift[k] = 0;
    if (k === swing) {
      const u = (L.step[k] = Math.min(1, L.step[k]! + dt / dur));
      // Land ahead of the body, so it passes over the foot.
      let gx = hx + vx * dur * (1.6 - u), gz = hz + vz * dur * (1.6 - u);
      const o = 1 - k, gap = ((gx - L.x[o]!) * ax + (gz - L.z[o]!) * az) * (k ? 1 : -1), least = 0.13 * scale;
      if (gap < least) { const m = (least - gap) * (k ? 1 : -1); gx += ax * m; gz += az * m; }
      const w = u * u * (3 - 2 * u);
      L.x[k] = L.sx[k]! + (gx - L.sx[k]!) * w; L.z[k] = L.sz[k]! + (gz - L.sz[k]!) * w;
      lift[k] = 0.06 * scale * Math.sin(Math.PI * u);
      if (u >= 1) L.step[k] = -1;
    }
    let ox = L.x[k]! - hx, oz = L.z[k]! - hz;
    const d = Math.hypot(ox, oz), lim = 0.36 * scale;
    if (d > lim) { ox *= lim / d; oz *= lim / d; L.x[k] = hx + ox; L.z[k] = hz + oz; }
    L.ox[k] = ox; L.oz[k] = oz; L.held[k] = L.step[k]! < 0;
  }
  return swing >= 0 || pace > 0.05;
}

/** Light zone of the nearest lit person around `p`, or null. */
export function crowdLightAt(p: Vec3, radius = 12): LightZone | null {
  const b = buf;
  if (!b || b.zones.length < 2) return null;
  let best = radius * radius, z = 0;
  for (let i = 0; i < b.count; i++) {
    const k = b.zone[i]!;
    if (!k || Math.abs(b.y[i]! - p.y) > 2.5) continue;
    const d = (b.x[i]! - p.x) ** 2 + (b.z[i]! - p.z) ** 2;
    if (d < best) { best = d; z = k; }
  }
  return z ? b.zones[z] ?? null : null;
}
