import { DEG, approach, clamp, damp, emit, syncVel, type StepCtx } from '../../kart';
import { headingOf, makeWallHits, wrapAngle, type KartInput, type KartState, type WallHit } from '../../types';
import { FLIGHT, GROUND_UP, K, addCharge, beginFlight, beginRide, classTop, rideCruise, deferBoost, dropTrick, gbuf, get, jumpVel, keepSpeed, measureGround, pressed, setLateral, setPose, updateSteer, wbuf } from './state';

const KINK_PROBE = 2;
const kbuf = makeWallHits(12);
const standoff = (ctx: StepCtx) => ctx.t.wall.radius + ctx.t.traversal.wall.gap;

/** 0 = any flight, 1 = a jump or trick, 2 = plain flight off a ramp. -1 = not eligible. */
function entryKind(k: KartState, ctx: StepCtx): number {
  const w = ctx.t.traversal.wall;
  const kind = k.trickActive || get(k, K.flight) ? 1 : get(k, K.fromRamp) || k.trickWindow > 0 ? 2 : 0;
  if (!w.requireJump) return kind;
  return kind > 0 && k.airTime <= w.window ? kind : -1;
}

/** Detect a rideable wall just ahead of the kart, before the core resolves the contact. */
export function tryWall(k: KartState, flightX: number, flightZ: number, ctx: StepCtx): boolean {
  const { world, t, dt } = ctx;
  const w = t.traversal.wall;
  const kind = entryKind(k, ctx);
  if (kind < 0 || k.speed < w.minSpeedFrac * classTop(k, ctx)) return false;
  if (k.groundDist < w.minHeight && k.vel.y <= 0) return false;
  if (k.groundDist < w.minHeight * 0.5) return false;

  const so = standoff(ctx);
  const R = so + w.reach;
  const fx = -Math.sin(k.heading);
  const fz = -Math.cos(k.heading);
  const vx = fx * k.speed + k.knock.x + flightX;
  const vz = fz * k.speed + k.knock.z + flightZ;
  const vl = Math.hypot(vx, vz) || 1;
  const qx = k.pos.x + vx * dt;
  const qz = k.pos.z + vz * dt;
  const n = world.walls(qx, k.pos.y, qz, R, wbuf);
  let best: WallHit | null = null;
  let bestAngle = 0;
  const leftX = -Math.cos(k.heading);
  const leftZ = Math.sin(k.heading);
  for (let i = 0; i < n; i++) {
    const h = wbuf[i];
    const intoHead = -(fx * h.nx + fz * h.nz);
    if (!h.rideable) {
      // A solid wall between us and the rideable one wins.
      if (intoHead > 0.7 && R - h.depth < so + 0.3) return false;
      continue;
    }
    const side = -(leftX * h.nx + leftZ * h.nz) > 0 ? 1 : -1;
    if (get(k, K.wallLock) > 0 && get(k, K.wallLockSide) === side) continue;
    const headDeg = Math.asin(clamp(intoHead, -1, 1)) / DEG;
    const moveDeg = Math.asin(clamp(-(vx * h.nx + vz * h.nz) / vl, -1, 1)) / DEG;
    if (headDeg > w.maxAngleDeg || headDeg < -Math.max(w.maxAwayDeg, 15)) continue;
    if (moveDeg < -w.maxAwayDeg) continue;
    if (!best || h.depth > best.depth) {
      best = h;
      bestAngle = Math.max(headDeg, moveDeg, 0);
    }
  }
  if (!best) return false;
  const nx: number = best.nx, nz: number = best.nz, depth: number = best.depth;
  const side = -(leftX * nx + leftZ * nz) > 0 ? 1 : -1;
  const push = so - (R - depth);
  // Don't latch onto an end cap that has nothing to ride along.
  const px = qx + nx * push;
  const pz = qz + nz * push;
  if (!continues(px, k.pos.y, pz, nx, nz, side, so + w.followReach, ctx)) return false;

  const wasTrick = k.trickActive;
  const a = clamp(bestAngle / Math.max(1, w.climbFullDeg), 0, 1);
  const climb = (w.minClimbDeg + (w.maxClimbDeg - w.minClimbDeg) * a) * DEG;
  beginRide(k, ctx);
  dropTrick(k);
  delete k.ext[K.wallLock];
  delete k.ext[K.wallLockSide];
  k.mode = 'wall';
  // stepWall advances the kart this same tick and eases it across the gap, as rails do.
  const gap = w.snapResponse > 0 && push < 0 ? -push - ((qx - k.pos.x) * nx + (qz - k.pos.z) * nz) : 0;
  if (gap > 0) k.ext[K.offX] = Math.min(gap, w.followReach);
  else { k.pos.x = px; k.pos.z = pz; }
  k.ext[K.wallNx] = nx;
  k.ext[K.wallNz] = nz;
  k.ext[K.wallSide] = side;
  if (wasTrick) k.ext[K.chargeTime] = (w.chargeThresholds[0] ?? 0) * 0.5;
  k.vel.y = k.ext[K.wallVy] = Math.tan(climb) * t.speed.topSpeed;
  k.airTime = Math.max(k.airTime, dt);
  emit(k, ctx.events, 'wallRideStart', k.speed, side, 'wall');
  return true;
}

/** Heading along the wall such that the wall stays on `side`. */
function tangentHeading(nx: number, nz: number, side: number): number {
  // A forward vector (fx, fz) has its left at (fz, -fx).
  // Wall on the left => left = -n => (fz, -fx) = (-nx, -nz) => f = (nz, -nx).
  return side > 0 ? headingOf(nz, -nx) : headingOf(-nz, nx);
}

/** True when the wall carries on a little past (x, z). */
function continues(x: number, y: number, z: number, nx: number, nz: number, side: number, R: number, ctx: StepCtx): boolean {
  const L = 1.5;
  const h = tangentHeading(nx, nz, side);
  const n = ctx.world.walls(x - Math.sin(h) * L, y, z - Math.cos(h) * L, R, wbuf);
  for (let i = 0; i < n; i++) if (wbuf[i].rideable && wbuf[i].nx * nx + wbuf[i].nz * nz > 0.8) return true;
  return false;
}

/** Longest probe spacing along a wall, and the distance over which its curvature is averaged. */
const FOLLOW_STEP = 0.15;
const CURVE_SPAN = 4.5;

/**
 * True when the wall goes on past (x, z) after turning outward. Around a free end the contact
 * normal pivots on one point, so a probe a fixed distance ahead finds that same point.
 */
function carriesOn(x: number, y: number, z: number, goal: number, side: number, ctx: StepCtx): boolean {
  const w = ctx.t.traversal.wall;
  const so = standoff(ctx);
  const fx = -Math.sin(goal), fz = -Math.cos(goal);
  // The normal the wall had before turning.
  const ox = side > 0 ? -fz : fz, oz = side > 0 ? fx : -fx;
  const cx = x - ox * so, cz = z - oz * so;
  const limit = (w.maxKinkDeg + w.maxConvexDegPerM * KINK_PROBE) * DEG;
  // Lean in by the most the wall may fall away, and look along that line.
  const lean = limit * 0.5;
  const ax = x + (fx * Math.cos(lean) - ox * Math.sin(lean)) * KINK_PROBE;
  const az = z + (fz * Math.cos(lean) - oz * Math.sin(lean)) * KINK_PROBE;
  const reach = so + w.followReach + KINK_PROBE * Math.sin(lean);
  const m = ctx.world.walls(ax, y, az, reach, kbuf);
  const cosMax = Math.cos(w.maxBendDeg * DEG);
  for (let i = 0; i < m; i++) {
    const h = kbuf[i];
    if (!h.rideable || h.nx * ox + h.nz * oz < cosMax) continue;
    if (-wrapAngle(tangentHeading(h.nx, h.nz, side) - goal) * side < -limit) continue;
    const d = reach - h.depth;
    const along = (ax - h.nx * d - cx) * fx + (az - h.nz * d - cz) * fz;
    if (along > KINK_PROBE * 0.4) return true;
  }
  return false;
}

/** why: 0 time ran out, 1 jumped off, 2 wall ended, 3 hit the ground or another wall. */
function leave(k: KartState, ctx: StepCtx, why: number, input?: KartInput): void {
  const w = ctx.t.traversal.wall;
  const side = get(k, K.wallSide);
  const nx = get(k, K.wallNx);
  const nz = get(k, K.wallNz);
  const earned = get(k, K.level);
  const level = why === 1 ? Math.max(1, earned) : 0;
  // Leaving before the ride has built up forfeits the held speed.
  const full = w.chargeThresholds[w.chargeThresholds.length - 1] ?? 1;
  const keep = why === 2 ? 1 : clamp(get(k, K.chargeTime) / Math.max(0.1, full * w.keepAt), 0, 1);
  emit(k, ctx.events, 'wallRideEnd', get(k, K.rideTime), why, 'wall');
  k.heading = tangentHeading(nx, nz, side);
  k.yawRate = 0;
  if (why === 1) {
    // Steering away throws the kart further; steering into the wall keeps it close.
    const away = input ? clamp(-input.steer * side, -1, 1) : 0;
    const d = w.jumpReach * (away >= 0 ? 0.85 + 0.15 * away : 0.85 + 0.45 * away);
    beginFlight(k, FLIGHT.wall, Math.max(0, k.vel.y * 0.3) + jumpVel(w.jumpHeight, ctx), ctx);
    setLateral(k, nx * d, nz * d, w.jumpTime);
    deferBoost(k, earned > 0 ? w.boostDurations[level - 1] ?? 0 : w.earlyBoost, level, FLIGHT.wall);
    emit(k, ctx.events, 'hop', k.speed, level, 'wall');
  } else {
    beginFlight(k, FLIGHT.wall, why === 2 ? clamp(k.vel.y, 1.5, 4) : k.vel.y, ctx);
    setLateral(k, nx * w.exitPush, nz * w.exitPush, 0.5);
  }
  keepSpeed(k, keep);
  syncVel(k, k.vel.y);
  k.ext[K.wallLock] = w.lock;
  k.ext[K.wallLockSide] = side;
}

export function stepWall(k: KartState, input: KartInput, ctx: StepCtx): boolean {
  const { world, t, dt } = ctx;
  const tv = t.traversal;
  const w = tv.wall;
  const e = k.ext;
  const side = get(k, K.wallSide);
  if (!side) {
    beginFlight(k, FLIGHT.wall, k.vel.y, ctx);
    return false;
  }
  let nx = get(k, K.wallNx);
  let nz = get(k, K.wallNz);
  const time = get(k, K.rideTime) + dt;
  e[K.rideTime] = time;
  updateSteer(k, input.steer, ctx);

  // Concave walls spend the ride budget more slowly.
  const concave = clamp(get(k, K.wallCurve) * w.concaveFullRadius, 0, 1);
  const rate = 1 / (w.duration + (w.concaveDuration - w.duration) * concave);
  const used = (e[K.wallUsed] = get(k, K.wallUsed) + rate * dt);
  if (pressed(k, input.drift)) {
    leave(k, ctx, 1, input);
    return false;
  }
  if (used >= 1 - 1e-9) {
    leave(k, ctx, 0);
    return false;
  }
  // Charge follows distance covered, so every class reaches the same tiers on the same wall.
  addCharge(k, w.chargeThresholds, Math.pow(Math.max(0.5, k.speed / t.speed.topSpeed), w.chargeBySpeed), 'wall', ctx);
  rideCruise(k, w, ctx);
  k.knock.x = k.knock.z = 0;

  // The initial climb bleeds off quickly, then the path sags. Vertical speeds use the standard
  // scale so the arc keeps its height in every class.
  const fade = clamp(1 - (1 - used) / rate / Math.max(0.01, w.fadeTime), 0, 1);
  // Steering toward the wall tilts the path up at a limited rate, away from it tilts down.
  const rateS = w.steerDegPerSec * DEG;
  const stick = k.steer * side * (1 - fade);
  const trim = (e[K.wallTrim] = approach(get(k, K.wallTrim), stick * w.maxSteerDeg * DEG, rateS * dt));
  let arc = get(k, K.wallVy);
  arc = Math.max(-w.maxSink - 2 * fade, arc - (w.sag * (1 - 0.85 * concave) + w.climbDamp * Math.max(0, arc) + w.fadeGravity * fade) * dt);
  e[K.wallVy] = arc;
  const vy = arc + Math.tan(trim) * t.speed.topSpeed;

  const adv = k.speed * dt;
  const held = get(k, K.offX);
  let px = k.pos.x - nx * held;
  let pz = k.pos.z - nz * held;
  const py = k.pos.y + vy * dt;
  const so = standoff(ctx);
  const R = so + w.followReach;
  const cosMax = Math.cos(w.maxBendDeg * DEG);
  // Follow the wall in steps of fixed length, so a kink reads the same at any speed.
  const steps = Math.min(16, Math.max(1, Math.ceil(adv / FOLLOW_STEP)));
  const da = adv / steps;
  let curve = get(k, K.wallCurve);
  let spent = get(k, K.wallConvex);
  for (let q = 0; q < steps; q++) {
    const goal = tangentHeading(nx, nz, side);
    px -= Math.sin(goal) * da;
    pz -= Math.cos(goal) * da;
    const n = world.walls(px, py, pz, R, wbuf);
    let found = false;
    let mx = nx, mz = nz, depth = 0;
    for (let i = 0; i < n; i++) {
      const h = wbuf[i];
      const d = h.nx * nx + h.nz * nz;
      if (h.rideable && d >= cosMax) {
        // The nearest face wins; at equal depth prefer the one we are already on.
        if (!found || h.depth > depth + 1e-4 || (h.depth > depth - 1e-4 && d > mx * nx + mz * nz)) {
          found = true; mx = h.nx; mz = h.nz; depth = h.depth;
        }
      } else if (d < cosMax && R - h.depth < t.wall.radius) {
        leave(k, ctx, 3);
        return false;
      }
    }
    if (!found) {
      // Riding off the far end or over the top edge.
      const under = vy > 0 ? world.walls(px, k.pos.y - 0.5, pz, R, wbuf) : 0;
      leave(k, ctx, 2);
      if (under > 0) setLateral(k, -nx * 1.5, -nz * 1.5, 0.4);
      return false;
    }
    const push = so - (R - depth);
    px += mx * push;
    pz += mz * push;
    // Positive turns toward the kart.
    const bend = -wrapAngle(tangentHeading(mx, mz, side) - goal) * side;
    // Outward turning beyond a sustained rate is charged to an allowance that fits one kink.
    spent = Math.max(0, spent - bend - w.maxConvexDegPerM * DEG * da);
    if (bend < -1e-4 && (spent > w.maxKinkDeg * DEG || !carriesOn(px, py, pz, goal, side, ctx))) {
      leave(k, ctx, 2);
      return false;
    }
    curve = curve * Math.exp(-da / CURVE_SPAN) + bend / CURVE_SPAN;
    nx = e[K.wallNx] = mx;
    nz = e[K.wallNz] = mz;
  }
  e[K.wallCurve] = curve;
  if (spent > 1e-6) e[K.wallConvex] = spent;
  else if (e[K.wallConvex] !== undefined) delete e[K.wallConvex];
  const goal2 = tangentHeading(nx, nz, side);

  const g = world.ground(px, k.pos.y, pz, GROUND_UP, gbuf);
  if (g && py <= g.y + 0.15 && vy < 0) {
    leave(k, ctx, 3);
    return false;
  }
  if (held > 0) {
    const gap = held * Math.exp(-w.snapResponse * dt);
    if (gap < 0.005) delete e[K.offX];
    else { e[K.offX] = gap; px += nx * gap; pz += nz * gap; }
  }
  k.pos.x = px;
  k.pos.y = py;
  k.pos.z = pz;
  const step = wrapAngle(goal2 - k.heading) * (1 - Math.exp(-18 * dt));
  k.heading = wrapAngle(k.heading + step);
  k.yawRate = damp(k.yawRate, time < 0.25 ? 0 : step / dt, 10, dt);
  syncVel(k, vy);
  k.airTime += dt;
  if (g) k.groundDist = py - g.y;
  else measureGround(k, ctx);
  // Wheels to the wall: the top of the kart leans away from it.
  setPose(k, Math.atan2(vy, Math.max(1, k.speed)), -side * w.rollDeg * DEG, ctx);
  return true;
}
