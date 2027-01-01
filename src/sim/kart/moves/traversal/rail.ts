import { DEG, approach, clamp, damp, emit, syncVel, type StepCtx } from '../../kart';
import type { KartSession } from '../../session';
import type { Tuning } from '../../tuning';
import { SIM_DT, headingOf, wrapAngle, type KartInput, type KartState, type RailHit } from '../../types';
import type { RailSetHit } from './rail-set';
import { FLIGHT, K, addCharge, beginFlight, beginRide, classTop, rideCruise, deferBoost, drop, endHopBoost, dropTrick, get, keepSpeed, measureGround, pressed, setLateral, setPose, updateSteer } from './state';

const QUEUE = [K.railCap, K.railBack];
const XFER = [K.xfer, K.xferId, K.xferS, K.xferDir, K.xferT, K.xferDur, K.xferY, K.xferOX, K.xferOZ];
const isClosed = (h: RailHit) => (h as Partial<RailSetHit>).closed === true;
const remaining = (h: RailHit, dir: number) => (isClosed(h) ? Infinity : dir > 0 ? h.length - h.s : h.s);

/** Signed alignment of the kart heading with the rail tangent. */
function alignment(k: KartState, h: RailHit): number {
  const l = Math.hypot(h.dir.x, h.dir.z);
  if (l < 0.2) return 0;
  return (-Math.sin(k.heading) * h.dir.x - Math.cos(k.heading) * h.dir.z) / l;
}

/** +1 / -1 travel direction if the kart may attach here, else 0. */
function entryDir(k: KartState, h: RailHit, ground: boolean, ctx: StepCtx): number {
  const r = ctx.t.traversal.rail;
  const a = alignment(k, h);
  if (Math.abs(a) < Math.cos((ground ? r.groundAngleDeg : r.maxAngleDeg) * DEG) || a === 0) return 0;
  const dir = a > 0 ? 1 : -1;
  if (remaining(h, dir) < r.endMargin) return 0;
  return dir;
}

export function tryRail(k: KartState, ctx: StepCtx): boolean {
  const { world, t } = ctx;
  if (!world.nearestRail || !world.railAt) return false;
  const r = t.traversal.rail;
  if (k.speed < r.minSpeedFrac * classTop(k, ctx)) return false;
  if (get(k, K.xfer)) return false;
  const ground = k.mode === 'ground';
  if (ground && get(k, K.lockT) > 0) return false;
  const y = k.pos.y - k.hopHeight;
  const reach = ground ? Math.hypot(r.groundRadius, r.groundHeight) : Math.hypot(r.snapRadius, Math.max(r.snapAbove, r.snapBelow));
  const h = world.nearestRail(k.pos.x, y, k.pos.z, reach);
  if (!h) return false;
  if (get(k, K.lockT) > 0 && get(k, K.lockId) === h.id) return false;
  const dy = y - h.pos.y;
  const dh = Math.hypot(h.pos.x - k.pos.x, h.pos.z - k.pos.z);
  if (ground) {
    if (dh > r.groundRadius || Math.abs(dy) > r.groundHeight) return false;
  } else {
    if (dh > r.snapRadius || dy > r.snapAbove || dy < -r.snapBelow) return false;
    if (k.vel.y > r.maxRiseSpeed) return false;
  }
  const dir = entryDir(k, h, ground, ctx);
  if (dir === 0) return false;
  if (ground) {
    const travelled = dir > 0 ? h.s : h.length - h.s;
    if (travelled > r.groundEntryLength) return false;
  }
  attach(k, h, dir, ctx);
  return true;
}

function attach(k: KartState, h: RailHit, dir: number, ctx: StepCtx): void {
  beginRide(k, ctx);
  dropTrick(k);
  drop(k, [K.lockId, K.lockT]);
  k.mode = 'rail';
  const e = k.ext;
  e[K.railId] = h.id;
  e[K.railS] = h.s;
  e[K.railDir] = dir;
  e[K.offX] = k.pos.x - h.pos.x;
  e[K.offY] = k.pos.y - h.pos.y;
  e[K.offZ] = k.pos.z - h.pos.z;
  emit(k, ctx.events, 'railStart', k.speed, 0, 'rail');
}

export function stepRail(k: KartState, input: KartInput, ctx: StepCtx): boolean {
  const { world, t, dt } = ctx;
  const tv = t.traversal;
  const r = tv.rail;
  const e = k.ext;
  const id = get(k, K.railId);
  const dir = get(k, K.railDir) || 1;
  let s = get(k, K.railS);
  const here = e[K.railId] !== undefined ? world.railAt?.(id, s) : null;
  if (!here || !world.railAt) {
    leave(k, ctx, 0, 0, k.vel.y, 3);
    return false;
  }
  const time = get(k, K.rideTime) + dt;
  e[K.rideTime] = time;
  updateSteer(k, input.steer, ctx);
  rideCruise(k, r, ctx);
  const cap = e[K.railCap];
  if (cap !== undefined && k.speed > cap) k.speed = approach(k.speed, cap, r.followDecel * dt);
  k.knock.x = k.knock.z = 0;

  if (pressed(k, input.drift)) {
    hop(k, input, here, dir, ctx);
    return e[K.xfer] ? stepTransfer(k, ctx) : false;
  }

  const closed = isClosed(here);
  const len = here.length;
  s += dir * (k.speed - get(k, K.railBack)) * dt;
  const ended = !closed && (s >= len || s <= 0);
  if (closed) s = ((s % len) + len) % len;
  else s = clamp(s, 0, len);
  e[K.railS] = s;
  const h = world.railAt(id, s) ?? here;
  const dx = h.dir.x * dir;
  const dy = h.dir.y * dir;
  const dz = h.dir.z * dir;
  const goal = headingOf(dx, dz);
  const turn = wrapAngle(goal - k.heading);
  const step = turn * (1 - Math.exp(-r.headingResponse * dt));
  k.heading = wrapAngle(k.heading + step);
  k.yawRate = damp(k.yawRate, time < 0.2 ? 0 : step / dt, 10, dt);

  const bend = Math.sign(k.yawRate) * input.steer;
  addCharge(k, r.chargeThresholds, Math.abs(k.yawRate) > 0.15 && bend > 0.4 ? r.bendChargeRate : 1, 'rail', ctx);

  const f = Math.exp(-r.snapResponse * dt);
  e[K.offX] = get(k, K.offX) * f;
  e[K.offY] = get(k, K.offY) * f;
  e[K.offZ] = get(k, K.offZ) * f;
  k.pos.x = h.pos.x + e[K.offX];
  k.pos.y = h.pos.y + e[K.offY];
  k.pos.z = h.pos.z + e[K.offZ];
  k.vel.x = dx * k.speed;
  k.vel.y = dy * k.speed;
  k.vel.z = dz * k.speed;
  k.airTime += dt;
  setPose(k, Math.asin(clamp(dy, -1, 1)), clamp(k.yawRate / 0.8, -1, 1) * r.bankDeg * DEG, ctx);
  if (ended) {
    k.heading = goal;
    const level = get(k, K.level);
    leave(k, ctx, level > 0 ? r.boostDurations[level - 1] : 0, level, Math.max(0, k.vel.y) + r.exitHop, 0);
    lock(k, id, r.exitLock);
    return true;
  }
  measureGround(k, ctx);
  return true;
}

function lock(k: KartState, id: number, time: number): void {
  k.ext[K.lockId] = id;
  k.ext[K.lockT] = time;
}

/** why: 0 end of rail, 1 hop, 2 side hop, 3 rail missing. */
function leave(k: KartState, ctx: StepCtx, boost: number, level: number, vy: number, why: number): void {
  emit(k, ctx.events, 'railEnd', get(k, K.rideTime), why, 'rail');
  if (why !== 1 && why !== 2) endHopBoost(k, ctx);
  k.yawRate = 0;
  beginFlight(k, FLIGHT.rail, vy, ctx);
  deferBoost(k, boost, level, FLIGHT.rail);
  syncVel(k, vy);
}

/** Nearest roughly parallel rail on one side. */
function findNeighbour(k: KartState, side: number, id: number, ctx: StepCtx) {
  const { world, t } = ctx;
  const r = t.traversal.rail;
  const lx = -Math.cos(k.heading) * side;
  const lz = Math.sin(k.heading) * side;
  const probe = Math.min(2.5, Math.max(1.2, r.transferMin));
  // Start far enough out that the current rail is not the nearest one.
  for (let d = r.transferMin * 0.75; d <= r.transferMax + probe; d += probe * 0.6) {
    for (const vy of [0, 2.5, -2.5]) {
      const h = world.nearestRail?.(k.pos.x + lx * d, k.pos.y + vy, k.pos.z + lz * d, probe);
      if (!h || h.id === id) continue;
      const lat = (h.pos.x - k.pos.x) * lx + (h.pos.z - k.pos.z) * lz;
      if (lat < r.transferMin * 0.75 || lat > r.transferMax || Math.abs(h.pos.y - k.pos.y) > 4) continue;
      if ((h.pos.x - k.pos.x) ** 2 + (h.pos.z - k.pos.z) ** 2 > (lat + 1) ** 2) continue;
      const dir = entryDir(k, h, false, ctx);
      if (dir === 0 || remaining(h, dir) < k.speed * r.transferTime + r.endMargin) continue;
      return { id: h.id, s: h.s, dir };
    }
  }
  return null;
}

function hop(k: KartState, input: KartInput, here: RailHit, dir: number, ctx: StepCtx): void {
  const r = ctx.t.traversal.rail;
  const id = here.id;
  const s = here.s;
  const level = Math.max(1, get(k, K.level));
  const vyRail = k.vel.y;
  const ahead = remaining(here, dir) / Math.max(1, k.speed);
  k.heading = headingOf(here.dir.x * dir, here.dir.z * dir);
  const side = Math.abs(input.steer) >= r.sideThreshold ? Math.sign(input.steer) : 0;
  const target = side === 0 ? { id, s, dir } : findNeighbour(k, side, id, ctx);
  const vy = ctx.t.air.gravity * 0.5 * r.hopTime + Math.max(0, vyRail * 0.5);
  const atEnd = ahead <= Math.max(r.exitWindow, side === 0 ? r.hopTime : 0);
  // Every hop earns at least tier 1, but paid hops are spaced so rhythm beats mashing.
  let boost = 0;
  // The hop off the end always pays, so one hop midway costs nothing there.
  if (atEnd || get(k, K.trickCool) <= 0) {
    boost = r.boostDurations[level - 1] ?? 0;
    if (atEnd) boost = Math.max(boost, r.exitBoost);
    k.ext[K.trickCool] = r.trickCooldown;
  }
  leave(k, ctx, boost, level, vy, side === 0 ? 1 : 2);
  emit(k, ctx.events, 'hop', k.speed, level, 'rail');
  // Leaving early gives up the momentum a full ride keeps.
  if (!atEnd) keepSpeed(k, 0);
  if (target) {
    lock(k, id, side === 0 ? r.hopLock : r.exitLock);
    const dur = side === 0 ? r.hopTime : r.transferTime;
    // Fall back to a free hop if the same rail runs out mid-air.
    if (side === 0 && ahead < dur + 0.05) return endHopBoost(k, ctx);
    const to = ctx.world.railAt!(target.id, target.s);
    if (!to) return;
    const e = k.ext;
    e[K.xfer] = 1;
    e[K.xferId] = target.id;
    e[K.xferS] = target.s;
    e[K.xferDir] = target.dir;
    e[K.xferT] = 0;
    e[K.xferDur] = dur;
    e[K.xferY] = k.pos.y - to.pos.y;
    e[K.xferOX] = k.pos.x - to.pos.x;
    e[K.xferOZ] = k.pos.z - to.pos.z;
    return;
  }
  lock(k, id, r.exitLock);
  endHopBoost(k, ctx);
  const d = side * r.sideReach;
  setLateral(k, -Math.cos(k.heading) * d, Math.sin(k.heading) * d, r.sideTime);
}

/**
 * Guided hop along a rail or across to a neighbour. Positions the kart for this tick ahead of
 * the core step, so the core's integration lands exactly on the arc.
 */
export function stepTransfer(k: KartState, ctx: StepCtx): boolean {
  const { world, t, dt } = ctx;
  const r = t.traversal.rail;
  const e = k.ext;
  const dir = get(k, K.xferDir);
  const id = get(k, K.xferId);
  const cap = e[K.railCap];
  if (cap !== undefined && k.speed > cap) k.speed = approach(k.speed, cap, r.followDecel * dt);
  const s = get(k, K.xferS) + dir * (k.speed - get(k, K.railBack)) * dt;
  const h = e[K.xfer] ? world.railAt?.(id, s) : null;
  if (!h || (!isClosed(h) && (s > h.length || s < 0))) {
    drop(k, XFER);
    drop(k, QUEUE);
    return false;
  }
  const dur = get(k, K.xferDur);
  const time = get(k, K.xferT) + dt;
  e[K.xferS] = s;
  e[K.xferT] = time;
  k.heading = headingOf(h.dir.x * dir, h.dir.z * dir);
  k.yawRate = 0;
  k.knock.x = k.knock.z = 0;
  const u = clamp(time / dur, 0, 1);
  if (u >= 1) {
    k.pos.x = h.pos.x;
    k.pos.y = h.pos.y;
    k.pos.z = h.pos.z;
    attach(k, h, dir, ctx);
    return true;
  }
  const arc = (t.air.gravity * r.hopTime * r.hopTime) / 8 + 0.1 * Math.hypot(get(k, K.xferOX), get(k, K.xferOZ));
  const w = 1 - u * u * (3 - 2 * u);
  const nx = h.pos.x + get(k, K.xferOX) * w;
  const nz = h.pos.z + get(k, K.xferOZ) * w;
  const ny = h.pos.y + get(k, K.xferY) * (1 - u) + 4 * arc * u * (1 - u);
  // Pre-compensate the core integration that follows this tick.
  k.pos.x = nx + Math.sin(k.heading) * k.speed * dt;
  k.pos.z = nz + Math.cos(k.heading) * k.speed * dt;
  const vy = (ny - k.pos.y) / dt;
  k.vel.y = vy + t.air.gravity * dt;
  return false;
}

// A kart's place in a rail queue, whether riding or hopping along it.
const hopping = (k: KartState) => k.mode === 'air' && k.ext[K.xfer] === 1;
const queued = (k: KartState) => (k.mode === 'rail' && k.ext[K.railId] !== undefined) || hopping(k);
const queueId = (k: KartState) => get(k, hopping(k) ? K.xferId : K.railId);
const queueDir = (k: KartState) => get(k, hopping(k) ? K.xferDir : K.railDir);
const order = (k: KartState) => get(k, hopping(k) ? K.xferS : K.railS) * queueDir(k);
const sameQueue = (a: KartState, c: KartState) => queued(a) && queued(c) && queueId(a) === queueId(c) && queueDir(a) === queueDir(c);

/** Riders sharing a rail are spaced by `spaceRiders` and never collide. */
export function railContact(a: KartState, c: KartState, t: Tuning): number {
  const tv = t.traversal;
  if (!tv.enabled || a.invulnTime > 0 || c.invulnTime > 0) return Infinity;
  if (sameQueue(a, c)) return -1;
  // Left the rail before there was room: drift apart.
  return a.ext[K.railGrace] !== undefined || c.ext[K.railGrace] !== undefined ? tv.rail.leaveSeparate * SIM_DT : Infinity;
}

/**
 * Keep riders on the same rail a fixed distance apart. A faster follower brakes to sit behind the
 * leader, and one that joined too close slides back gradually.
 */
export function spaceRiders(s: KartSession): void {
  const tv = s.t.traversal;
  if (!tv.enabled || s.karts.length < 2) return;
  const r = tv.rail;
  const riders = s.karts.filter(queued);
  for (const k of riders) delete k.ext[K.railCap];
  if (riders.length < 2) { for (const k of riders) delete k.ext[K.railBack]; return; }
  const gap = Math.max(r.spacing, s.t.bump.radius * 2 + 0.2);
  // Front to back within each rail and direction.
  riders.sort((a, b) => queueId(a) - queueId(b) || queueDir(a) - queueDir(b) || order(b) - order(a) || a.id - b.id);
  for (let i = 0; i < riders.length; i++) {
    const k = riders[i], lead = riders[i - 1];
    let back = 0;
    if (lead && sameQueue(lead, k) && lead.invulnTime <= 0 && k.invulnTime <= 0) {
      const d = order(lead) - order(k);
      if (d <= gap + r.followLook) {
        const pace = lead.speed - get(lead, K.railBack);
        // Never crawl, or a long queue would stall.
        const floor = r.followFloor * Math.min(s.t.speed.topSpeed * k.speedScale, lead.speed);
        k.ext[K.railCap] = Math.max(floor, pace + Math.max(0, d - gap) * r.followGain);
        if (d < gap) {
          const want = Math.min(r.separateSpeed, (gap - d) * r.followGain * 2);
          back = Math.max(0, Math.min(want - Math.max(0, pace - k.speed), k.speed * 0.5));
          if (d < s.t.bump.radius * 2 + 0.5) k.ext[K.railGrace] = lead.ext[K.railGrace] = r.leaveGrace;
        }
      }
    }
    const now = approach(get(k, K.railBack), back, r.separateAccel * SIM_DT);
    if (now > 0) k.ext[K.railBack] = now; else delete k.ext[K.railBack];
  }
}
