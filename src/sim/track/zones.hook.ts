// Runtime behaviour of track zones: transfer boosts, scripted transfers, glide assistance, updrafts, rings.
import type { SimApi, StepHooks } from '../sim';
import type { KartState } from '../types';
import { corePose, powerFor, trackOf, type SpecRuntime } from './adapter';
import { evenOutCut } from './boostcut';
import { clearFork, forkDy, forkInput, forkSpeed, forkStep } from './forkfly';
import { surfaceFactor } from './layout';
import { clamp, DEG, PAD_MULT, headingOf, smoothstep, wrapAngle } from './math';
import { makeLoc, makeSurfaceHit, type Track } from './track';
import type { BoostStrip, Glide, TrackLoc, Transfer } from './types';

declare module '../events' {
  interface SimEventMap {
    'track:transferStart': { kart: number; transfer: string };
    'track:transferEnd': { kart: number; transfer: string };
    'track:boostStrip': { kart: number; strip: string; active: boolean };
    'track:ring': { kart: number; ring: string };
    'track:updraft': { kart: number; updraft: string };
  }
}

/** fly: index+1 of a glide this hook is flying for a controller without glide support. */
interface KZ { strip: string; tr: number; t: number; off: number; rings: number[]; up: string; fly: number; fs: number; fo: number; fy: number; steer: number; cool: number;
  /** Watchdog anchor and idle seconds; boost power and bookkeeping of the active strip. */
  wx: number; wz: number; ws: number; wt: number; /** Route of the watchdog anchor. */ wr: number; bp: number; bm: number; bt: number;
  kill: number; kt: number; rp: number; place: number; placed: boolean; rb: number;
  /** Lifting a kart off the carrier floor back into a guided glide. */ rescue: boolean;
  /** Speed before the step while on a balanced boost cut, else -1. */ v0: number }
const hit = makeSurfaceHit();
const loc = makeLoc();
const bare = { floor: false };

const kz = (k: KartState): KZ => (k.ext.track ??= { strip: '', tr: -1, t: 0, off: 0, rings: [], up: '', fly: 0, fs: 0, fo: 0, fy: 0, steer: 0, cool: 0, wx: 0, wz: 0, ws: 0, wt: 0, wr: 0, bp: 0, bm: 0, bt: 0, kill: 1e9, kt: 0, rp: 0, place: 0, placed: false, rb: 0, rescue: false, v0: -1 });
function locate(t: Track, k: KartState): TrackLoc {
  const p = t.pathIndex(k.route);
  return t.locateOn(p, k.pos.x, k.pos.y, k.pos.z, t.toPath(p, k.s), loc);
}
function steerTo(t: Track, k: KartState, l: TrackLoc, ahead: number, off: number) {
  const p = t.pointAt(l.path, l.s + ahead, off);
  return clamp(wrapAngle(headingOf(p.x - k.pos.x, p.z - k.pos.z) - k.heading) * 3, -1, 1);
}

/** Ease a kart's vertical velocity towards vy. The handling controller keeps its own copy. */
function lift(sim: SimApi, k: KartState, vy: number, rate: number, dt: number, down = false) {
  const hs = sim.services.handling?.state?.(k.id);
  const v = hs?.vel ?? k.vel;
  if (down ? v.y > vy : v.y < vy) v.y += (vy - v.y) * Math.min(1, rate * dt);
  k.vel.y = v.y;
}

function carryAlong(t: Track, sim: SimApi, k: KartState, z: KZ, tr: Transfer) {
  const p = t.transferPose(tr, z.t, z.off);
  k.pos.x = p.x; k.pos.y = p.y; k.pos.z = p.z;
  k.heading = p.heading;
  k.speed = p.speed;
  k.vel.x = -Math.sin(p.heading) * p.speed; k.vel.z = -Math.cos(p.heading) * p.speed; k.vel.y = Math.sin(p.pitch) * p.speed;
  const hs = sim.services.handling?.state?.(k.id);
  if (hs) {
    hs.vel.y = k.vel.y;
    hs.lastSafe = { x: p.x, y: p.y, z: p.z, heading: p.heading };
    hs.stuckTime = 0;
  }
}

function assistedFlight(t: Track, sim: SimApi, k: KartState, z: KZ, dt: number) {
  const g = t.data.glides[z.fly - 1];
  if (!g || k.mode === 'respawn') { z.fly = 0; z.rescue = false; return; }
  const v = (sim.controller.topSpeed?.(k, sim) ?? 28) * (z.rb > 0 ? 1.3 : 1.03) * (g.fork && !z.rescue ? forkSpeed(k, g, z.fs) : 1);
  if (z.rb > 0) z.rb -= dt;
  z.fs += v * dt;
  const lim = g.halfWidth * (z.rescue ? 0.5 : 0.8);
  if (z.rescue) z.fo += clamp(clamp(z.fo, -lim, lim) - z.fo, -12 * dt, 12 * dt);
  else z.fo = clamp(z.fo + z.steer * 10 * dt, -lim, lim);
  if (g.fork && !z.rescue) z.fo = forkStep(t, sim, k, g, z.fs, z.fo, dt, true);
  let ref = g.flightY + g.flightSlope * (z.fs - g.s0) + (g.fork ? forkDy(k) : 0);
  const land = t.sampleAt(g.path, g.s1 + 5).halfWidth * 0.7;
  const here = t.pointAt(g.path, z.fs, clamp(z.fo, -land, land));
  const p = t.pointAt(g.path, z.fs, z.fo);
  const blend = smoothstep((z.fs - g.s1 + 60) / 60);
  p.x += (here.x - p.x) * blend; p.z += (here.z - p.z) * blend;
  loc.path = g.path; loc.s = z.fs; loc.offset = z.fo; loc.y = ref; loc.halfWidth = g.halfWidth;
  k.pos.x = p.x; k.pos.z = p.z; k.pos.y = z.fy;
  k.airborne = true; k.mode = 'glide';
  glideAssist(t, sim, k, z, loc, g, dt, true);
  for (const u of g.updrafts) if (u.id === z.up && Math.hypot(p.x - u.x, p.z - u.z) <= u.radius) ref = Math.max(ref, Math.min(u.top, z.fy + u.lift));
  if (z.rescue) {
    ref = g.flightY + g.flightSlope * (z.fs - g.s0);
    const togo = Math.max(20, g.s1 + 10 - z.fs);
    const rate = clamp(6 + ((ref - z.fy) / togo) * v * 2.5, 8, 20);
    z.fy += clamp(ref - z.fy, -9 * dt, rate * dt);
    // High enough to hand back: the controller reopens its glider.
    const clear = t.ground(p.x, z.fy, p.z, 1, hit, (sim.track as SpecRuntime).carry) ? z.fy - hit.y : 99;
    if (g.s1 - z.fs > 50 && Math.abs(z.fo) <= lim + 1 && ref - z.fy < 3 && clear > 4 && z.fs > g.s0 + 5) {
      const hd = t.poseAt(g.path, z.fs + 10).heading;
      k.pos.y = z.fy; k.mode = 'air'; k.attachment = null; k.heading = hd; k.speed = v;
      k.vel.x = -Math.sin(hd) * v; k.vel.z = -Math.cos(hd) * v; k.vel.y = g.flightSlope * v;
      const hs = sim.services.handling?.state?.(k.id);
      if (hs) { hs.vel.y = k.vel.y; hs.airTime = 0; hs.mode = 'air'; hs.groundDist = clear; }
      z.fly = 0; z.rescue = false;
      if (z.rb > 0) { sim.controller.applyBoost(k, { duration: z.rb, source: 'other', power: 1.5 }, sim); z.rb = 0; }
      return;
    }
  } else z.fy += clamp(ref - z.fy, -9 * dt, 8 * dt);
  const end = z.fs >= g.s1 + Math.min(10, (g.landing1 - g.s1) * 0.5);
  const hd = t.poseAt(g.path, z.fs).heading;
  if (end || (z.fs > g.s1 && z.fy <= here.y + 2)) {
    sim.controller.teleport(k, { pos: { x: p.x, y: here.y, z: p.z }, heading: hd }, sim);
    z.fly = 0; z.rescue = false;
    if (z.rb > 0) { k.speed = v; sim.controller.applyBoost(k, { duration: z.rb, source: 'other', power: 1.5 }, sim); z.rb = 0; }
    sim.emit('glideEnd', { kart: k.id });
    k.attachment = null;
  } else k.pos.y = z.fy;
  k.heading = wrapAngle(hd + z.steer * 0.25 * (z.fly ? 1 : 0)); k.speed = v;
  k.vel.x = -Math.sin(hd) * k.speed; k.vel.z = -Math.cos(hd) * k.speed; k.vel.y = g.flightSlope * k.speed;
  if (z.fly) { k.mode = 'glide'; k.airborne = true; k.attachment = g.id; }
  holdSafe(sim, k);
}
function holdSafe(sim: SimApi, k: KartState) {
  const hs = sim.services.handling?.state?.(k.id);
  if (hs) { hs.vel.y = 0; hs.lastSafe = { x: k.pos.x, y: k.pos.y, z: k.pos.z, heading: k.heading }; hs.stuckTime = 0; hs.airTime = 0; }
}

function glideAssist(t: Track, sim: SimApi, k: KartState, z: KZ, l: TrackLoc, g: Glide, dt: number, flown = false) {
  // Controllers that guide gliders along the published flight line do all of this themselves.
  const guided = !flown && guidedGlide(sim);
  for (const u of g.updrafts) {
    if (k.pos.y < u.bottom || k.pos.y > u.top || Math.hypot(k.pos.x - u.x, k.pos.z - u.z) > u.radius) continue;
    if (z.up !== u.id) { z.up = u.id; sim.emit('track:updraft', { kart: k.id, updraft: u.id }); }
    if (!guided) lift(sim, k, u.lift * clamp((u.top - k.pos.y) / 5, 0, 1), 6, dt);
  }
  g.rings.forEach((r, i) => {
    if (z.rings.includes(i)) return;
    const dx = k.pos.x - r.pos.x, dy = k.pos.y - r.pos.y, dz = k.pos.z - r.pos.z;
    const along = dx * r.dir.x + dy * r.dir.y + dz * r.dir.z;
    if (Math.abs(along) < 2.5 && Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along)) <= r.radius + 1) {
      z.rings.push(i);
      sim.emit('track:ring', { kart: k.id, ring: r.id });
      sim.controller.applyBoost(k, { duration: r.duration, source: 'other', power: 1.5 }, sim);
      if (flown) z.rb = Math.max(z.rb || 0, r.duration);
    }
  });
  if (g.fork && !flown && k.mode === 'glide') forkStep(t, sim, k, g, l.s, l.offset, dt, false);
  if (guided && k.mode === 'glide') glideBoundary(t, k, l, g, dt);
  if (flown || guided) return;
  // Keep gliders near the nominal flight line.
  if (k.mode === 'glide' || k.airborne) {
    const remain = g.s1 - l.s;
    const ref = g.flightY + g.flightSlope * (l.s - g.s0) + (g.fork ? forkDy(k) : 0);
    // Allow some freedom below the nominal line early on, none at the edge of the landing.
    const glide = glideTuning(sim, g);
    const slack = Math.min(6, remain / glide.ratio) * smoothstep(remain / 60);
    const target = remain > 0 ? Math.max(g.target.y + Math.min(4, remain / glide.ratio), ref - slack - 1) : ref - 1;
    const deficit = target - k.pos.y;
    const inFork = !!g.fork && k.mode === 'glide' && l.s > g.fork.s0 - 40 && l.s < g.fork.s1;
    if (inFork) lift(sim, k, g.flightSlope * Math.max(k.speed, 10) + clamp((ref - k.pos.y) * 1.5, -10, 10), 5, dt, k.pos.y > ref);
    else if (deficit > 0 && remain > 0 && l.s - g.s0 > 10) {
      lift(sim, k, g.flightSlope * Math.max(k.speed, 10) + deficit * 1.2, clamp(deficit / 3, 0.2, 1) * 5, dt);
    } else if (k.mode === 'glide' && k.airTime > 1.5) {
      // Too high to reach the landing zone: press down.
      const land = g.target.y;
      const togo = Math.max(10, t.strips[g.path].delta(l.s, g.s1 + (g.landing1 - g.s1) * 0.7));
      const excess = k.pos.y - ref - Math.max(2, Math.min(g.above * 0.5, togo * 0.08));
      // Floatier gliders are brought down earlier.
      const lead = clamp(glide.dive / 3.2, 1, 2);
      if (excess > 0) lift(sim, k, ((land - k.pos.y) * Math.max(k.speed, 10)) / togo - 2 * lead, clamp((excess / 6) * lead, 0.1, 1) * 4, dt, true);
    }
    // Turn back near the corridor walls.
    const edge = Math.abs(l.offset) - g.halfWidth * 0.8;
    if (edge > 0 || remain < 0) {
      const want = steerTo(t, k, l, 30, clamp(l.offset, -g.halfWidth * 0.5, g.halfWidth * 0.5));
      k.heading = wrapAngle(k.heading + want * 0.9 * dt * clamp(edge / 5, 0.2, 1));
    }
  }
}

const guidedGlide = (sim: SimApi) => !!sim.services.handling?.tuning?.glideGuide?.enabled && nativeGlide(sim);

/** Strength 0..1 of the soft outer boundary of a guided glide. Zero well inside the corridor. */
function boundary(t: Track, l: TrackLoc, g: Glide): number {
  const remain = g.s1 - l.s;
  if (l.s < g.s0) return 0;
  const land = t.sampleAt(g.path, g.s1 + 5).halfWidth * 0.8;
  const room = g.halfWidth + (land - g.halfWidth) * smoothstep(1 - remain / Math.min(80, (g.s1 - g.s0) * 0.5));
  const soft = Math.min(5, room * 0.3);
  return clamp((Math.abs(l.offset) - (room - soft * 0.6)) / (soft * 1.6), 0, 1);
}

/** Outer safety boundary for guided glides: turns an escaping glider back before guidance loses it. */
function glideBoundary(t: Track, k: KartState, l: TrackLoc, g: Glide, dt: number) {
  const w = boundary(t, l, g);
  if (w <= 0) return;
  const aim = t.pointAt(g.path, l.s + 30, clamp(l.offset * 0.5, -g.halfWidth * 0.4, g.halfWidth * 0.4));
  const err = wrapAngle(headingOf(aim.x - k.pos.x, aim.z - k.pos.z) - k.heading);
  const step = 3.2 * w * dt;
  k.heading = wrapAngle(k.heading + clamp(err, -step, step));
  const over = Math.abs(l.offset) - g.halfWidth - 4;
  if (over > 0) {
    // Past the edge, drift back in faster than turning alone can.
    const f = t.frameAt(l.path, l.s), d = -Math.sign(l.offset) * Math.min(14, 4 + over * 2) * dt;
    k.pos.x += f.fz * d; k.pos.z -= f.fx * d;
  }
}

/** Glide ratios of the active controller, falling back to config.options.glideRatio. */
function glideTuning(sim: SimApi, g: Glide): { ratio: number; dive: number } {
  const gl = sim.services.handling?.tuning?.traversal?.glide;
  const ratio: number = sim.config.options.glideRatio ?? gl?.ratio ?? g.natural;
  return { ratio, dive: gl?.diveRatio ?? ratio / 2 };
}

/** Whether the active controller glides by itself. Override with config.options.nativeGlide. */
function nativeGlide(sim: SimApi): boolean {
  const o = sim.config.options.nativeGlide;
  if (typeof o === 'boolean') return o;
  if (sim.data.trackNative || sim.services.traversal?.glide) return true;
  const h = sim.services.handling;
  if (!h) return false;
  return !!(h.tuning?.traversal?.enabled && h.tuning.traversal.glide);
}

/** Grant a strip's boost once, then top only its own timer up silently so no further boost events fire. */
function holdBoost(sim: SimApi, k: KartState, z: KZ, b: BoostStrip, fresh: boolean) {
  const dur = Math.max(0.6, b.duration);
  const h = sim.services.handling, hs = h?.state?.(k.id);
  const own = typeof hs?.boostTime === 'number';
  const padMult: number = h?.tuning?.boost?.padMult ?? PAD_MULT;
  z.bp = powerFor(b.mult, padMult - 1);
  z.bm = own ? 1 + (b.mult > 1 ? b.mult - 1 : padMult - 1) * (hs.cls?.boostGain ?? 1) : 0;
  const mine = (src: string, m: number) => src === 'pad' && Math.abs(m - z.bm) < 1e-3;
  let lead = -Infinity;
  if (!fresh && k.boost.time > 0) {
    const pads = own && !mine(hs.boostSource, hs.boostMult) && Array.isArray(hs.boosts) ? hs.boosts : null;
    const slot = pads?.find((q: { source: string; mult: number }) => mine(q.source, q.mult));
    if (slot) { slot.time = Math.max(slot.time, dur); slot.total = Math.max(slot.total ?? 0, slot.time); return; }
    lead = own ? hs.boostMult - z.bm : k.boost.power - z.bp;
    // Something at least as strong is running: wait for it to end.
    if (lead > 1e-3 || (lead > -1e-3 && (own ? hs.boostSource : k.boost.source) !== 'pad')) { z.bt = -9; return; }
  }
  if (lead <= -1e-3) {
    // On entry, after a hit, or once another boost has run out.
    if (!fresh && sim.time - z.bt <= 1) return;
    sim.controller.applyBoost(k, { duration: dur, power: z.bp, source: 'pad' }, sim);
    z.bt = sim.time;
    return;
  }
  if (own) {
    hs.boostTime = Math.max(hs.boostTime, dur);
    if (typeof hs.boostTotal === 'number') hs.boostTotal = Math.max(hs.boostTotal, hs.boostTime);
  }
  k.boost.time = Math.max(k.boost.time, dur);
  k.boost.duration = Math.max(k.boost.duration, k.boost.time);
}

/** Hand a falling kart to the controller's own recovery (carry-back and coin loss) where there is one. */
function fall(t: Track, sim: SimApi, k: KartState, z: KZ) {
  const h = sim.services.handling, hs = h?.state?.(k.id), w = h?.world?.(k.id);
  if (z.kill < 1e8 || (hs && typeof w?.killY === 'number' && !(z.kt && sim.time - z.kt < 2))) {
    if (!(z.kill < 1e8)) {
      // Raise this kart's kill plane for a tick; the controller then starts its recovery.
      z.kill = w.killY;
      w.killY = k.pos.y + 50;
      z.kt = sim.time;
      return;
    }
    if (sim.time - z.kt < 0.3) return;
    releaseKill(sim, k, z);
  }
  sim.emit('fall', { kart: k.id });
  respawn(t, sim, k, z);
}

function releaseKill(sim: SimApi, k: KartState, z: KZ) {
  if (!(z.kill < 1e8)) return;
  const w = sim.services.handling?.world?.(k.id);
  if (w) w.killY = z.kill;
  z.kill = 1e9;
}

function respawn(t: Track, sim: SimApi, k: KartState, z: KZ) {
  if (raceOwnsRespawn(sim)) sim.controller.respawn(k, sim);
  else sim.controller.respawn(k, sim, corePose(t.respawnFor(k.s, z.rp, k.id)));
}
const raceOwnsRespawn = (sim: SimApi) => !!(sim.services.race || sim.services.flow);

/** Spread simultaneous respawns sideways, and keep branch respawns when no race layer chooses them. */
function placeRecovery(t: Track, sim: SimApi, k: KartState, z: KZ) {
  if (z.placed) return;
  const hs = sim.services.handling?.state?.(k.id);
  const to = hs?.mode === 'recover' ? hs.recoverTo : null;
  if (!to) return;
  // Give the race layer a few ticks to choose its own destination.
  if (raceOwnsRespawn(sim) && ++z.place < 4) return;
  z.placed = true;
  if (!raceOwnsRespawn(sim)) {
    const r = t.respawnAt(k.s);
    // Leave destinations chosen by someone else alone.
    if (Math.hypot(r.x - to.x, r.z - to.z) > 0.5) return;
    hs.recoverTo = t.respawnFor(k.s, z.rp, k.id);
    return;
  }
  const lane = [0, 1, -1][k.id % 3];
  if (!lane) return;
  const l = t.locateOn(0, to.x, to.y, to.z, k.s), m = t.sampleAt(0, l.s);
  if (Math.abs(l.offset) > 0.5 || l.outside > 0) return;
  const d = clamp(lane * Math.min(3, (m.safeL - m.safeR) / 3), m.safeR, m.safeL);
  const p = t.poseAt(0, l.s, d);
  if (t.ground(p.x, p.y, p.z, 1, hit, bare) && Math.abs(hit.y - p.y) < 0.1 && sim.track.wallAt(p, 1.5) === null) hs.recoverTo = { ...to, x: p.x, y: to.y + (p.y - t.pointAt(0, l.s).y), z: p.z };
}

/**
 * Whether the kart has gained ground on the watchdog anchor. Two routes can map one spot to
 * different main distances, so after a route change progress is measured along the senior route.
 */
function gained(t: Track, k: KartState, z: KZ): boolean {
  const now = t.pathIndex(k.route), was = z.wr ?? now;
  if (was === now) return Math.abs(t.deltaS(z.ws, k.s)) > 4;
  const r = Math.min(was, now);
  const near = t.toPath(r, z.ws);
  const a = t.locateOn(r, z.wx, k.pos.y, z.wz, near, loc).s;
  const b = t.locateOn(r, k.pos.x, k.pos.y, k.pos.z, near, loc).s;
  return Math.abs(t.strips[r].delta(a, b)) > 4;
}

/** Respawn a kart that tries to drive but gains no ground, whatever speed it reports. */
function watchdog(t: Track, sim: SimApi, k: KartState, z: KZ, dt: number): boolean {
  const limit: number = sim.config.options.stuckWatchdog ?? (k.kind === 'ai' ? 3.5 : 5);
  const inp = sim.inputs[k.id];
  const moved = Math.hypot(k.pos.x - z.wx, k.pos.z - z.wz);
  if (!limit || sim.status.phase !== 'racing' || k.progress.finished || !k.mods.canDrive || (k.kind !== 'ai' && k.kind !== 'player') || !(inp?.throttle > 0.2) || (k.kind === 'player' && inp.brake > 0.1) || (k.mode !== 'ground' && k.mode !== 'water') ||
    k.effects.some((e) => e.kind === 'spinout' || e.kind === 'tumble' || e.kind === 'noControl') || moved > 8 || !(z.wt >= 0) || gained(t, k, z)) {
    z.wx = k.pos.x; z.wz = k.pos.z; z.ws = k.s; z.wr = t.pathIndex(k.route); z.wt = 0;
    return false;
  }
  z.wt += dt;
  if (z.wt < limit) return false;
  z.wt = 0; z.strip = '';
  sim.emit('stuck', { kart: k.id, pos: { ...k.pos } });
  respawn(t, sim, k, z);
  return true;
}

const cutEnds = new WeakMap<Track, number[]>();
/** End of the last slow stretch on a branch. */
function cutEnd(t: Track, p: number): number {
  let ends = cutEnds.get(t);
  if (!ends) cutEnds.set(t, (ends = t.strips.map((st) => { let e = -1; for (let i = 0; i < st.n; i++) if (surfaceFactor(st.surf[i]) < 0.9) e = (i + 1) * st.sp; return e; })));
  return ends[p];
}

function padBoosts(sim: SimApi) {
  sim.data.trackPads = true;
  (sim.track as SpecRuntime).setPadMult?.(sim.services.handling?.tuning?.boost?.padMult ?? PAD_MULT);
}

const hook: StepHooks = {
  id: 'track', slot: 'track', order: 30,
  enabled: (_c, rt) => !!(rt as SpecRuntime).track,
  init(sim) {
    const rt = sim.track as SpecRuntime;
    // Transfers are flown by this hook, so their backup ground is off.
    rt.carry.carry = { glide: true, rail: true, scripted: !!sim.config.options.trackCarry };
    for (const k of sim.karts) kz(k);
    sim.services.track = { track: rt.track, data: rt.track.data };
    // The placeholder items hook applies hazards itself.
    const hooks = (sim as SimApi & { hooks?: StepHooks[] }).hooks ?? [];
    sim.data.trackHazards = !hooks.some((h) => h.stub && h.slot === 'items');
  },
  onRestore(sim) {
    padBoosts(sim);
    for (const k of sim.karts) { const z = k.ext.track as KZ | undefined; if (z && z.kill < 1e8) releaseKill(sim, k, z); }
  },
  preStep(sim, dt) {
    const t = trackOf(sim.track)!;
    const d = t.data;
    for (const k of sim.karts) {
      const z = kz(k);
      if (d.glides.length && (k.mode === 'glide' || z.fly)) {
        const p = z.fly ? d.glides[z.fly - 1].path : t.pathIndex(k.route);
        const g = z.fly ? d.glides[z.fly - 1] : t.find(d.glides, p, t.toPath(p, k.s));
        if (g?.fork && !z.rescue) {
          if (z.fly) forkInput(t, sim, k, g, z.fs, z.fo, dt, true);
          else { const l = locate(t, k); forkInput(t, sim, k, g, l.s, l.offset, dt, false); }
        }
      }
      if (z.fly) z.steer = sim.inputs[k.id].steer;
      if (z.tr >= 0 || z.fly) {
        k.mods.canDrive = true;
        k.mods.gravity = 0;
        sim.setInput(k.id, { throttle: 0, brake: 0, steer: 0, drift: false, respawn: false, item: false });
        continue;
      }
      if (k.mode === 'respawn') continue;
      z.v0 = d.paths.length > 1 && !k.airborne && d.paths[t.pathIndex(k.route)].branch?.classBalance && sim.config.options.classBalance !== false ? k.speed : -1;
      if (z.strip) {
        const b = d.boostStrips.find((q) => q.id === z.strip);
        if (b) {
          k.mods.accel *= 2;
          k.mods.offroad = 0;
          k.mods.handling *= 1 + (b.mult - 1) * 0.6;
          if (b.guide > 0) {
            const l = locate(t, k);
            const inp = sim.inputs[k.id];
            sim.setInput(k.id, { steer: clamp(inp.steer * (1 - b.guide) + steerTo(t, k, l, 25, l.offset * 0.9) * b.guide * 1.5, -1, 1) });
          }
        }
      }
      if (d.glides.length || d.rails.length) {
        const p = t.pathIndex(k.route), s = t.toPath(p, k.s), st = t.strips[p], kind = st.kind[st.seg(s)];
        if ((kind === 'glide' || kind === 'rail') && !k.airborne && k.mode !== 'rail') {
          const l = locate(t, k);
          const inp = sim.inputs[k.id], w = kind === 'rail' ? 0.7 : 0.35;
          sim.setInput(k.id, { steer: clamp(inp.steer * (1 - w) + steerTo(t, k, l, 20, kind === 'rail' ? 0 : l.offset * 0.8) * (w + 0.3), -1, 1) });
        } else if (k.mode === 'glide' && d.glides.length && guidedGlide(sim)) {
          const g = t.find(d.glides, p, s, 0, 150);
          const steer = sim.inputs[k.id].steer;
          if (g && steer !== 0 && s < g.landing1) {
            const l = locate(t, k);
            // Ease off outward steering at the corridor edge.
            if (steer * l.offset > 0 && steerTo(t, k, l, 30, 0) * steer < 0) sim.setInput(k.id, { steer: steer * (1 - boundary(t, l, g)) });
          }
        }
      }
    }
  },
  postStep(sim, dt) {
    const t = trackOf(sim.track)!;
    const d = t.data;
    if (!sim.data.trackPads) padBoosts(sim);
    if (sim.status.phase === 'countdown' || sim.status.phase === 'intro') return;
    for (const k of sim.karts) {
      const z = kz(k);
      if (k.ext.trackFork && (k.mode === 'respawn' || (!k.airborne && !z.fly && !t.find(d.glides, t.pathIndex(k.route), t.toPath(t.pathIndex(k.route), k.s))))) clearFork(k);
      if (z.kill < 1e8 && (k.mode === 'respawn' || !k.airborne || sim.time - z.kt > 0.5)) releaseKill(sim, k, z);
      if (z.fly) {
        assistedFlight(t, sim, k, z, dt);
        continue;
      }
      if (z.tr >= 0) {
        const tr = d.transfers[z.tr];
        z.t += dt;
        if (k.mode === 'respawn') sim.controller.teleport(k, { pos: { ...k.pos }, heading: k.heading }, sim);
        if (z.t < tr.duration) { carryAlong(t, sim, k, z, tr); continue; }
        const end = t.poseAt(tr.path, tr.s1 + 1, z.off);
        sim.controller.teleport(k, { pos: { x: end.x, y: end.y + (tr.exit === 'air' ? 0.5 : 0), z: end.z }, heading: end.heading }, sim);
        const scale = (sim.controller.topSpeed?.(k, sim) ?? 28) / 28;
        k.speed = tr.exitSpeed * scale;
        k.vel.x = -Math.sin(end.heading) * k.speed; k.vel.z = -Math.cos(end.heading) * k.speed;
        k.route = d.paths[tr.path].id;
        k.s = t.toMain(tr.path, tr.s1 + 1);
        z.tr = -1;
        if (tr.exitBoost > 0) sim.controller.applyBoost(k, { duration: tr.exitBoost, source: 'other' }, sim);
        sim.emit('track:transferEnd', { kart: k.id, transfer: tr.id });
        continue;
      }
      if (k.mode === 'respawn') { z.strip = ''; z.wt = 0; z.rb = 0; placeRecovery(t, sim, k, z); continue; }
      if (z.place || z.placed) { z.place = 0; z.placed = false; }
      if (!k.airborne) z.rp = t.pathIndex(k.route);
      if (watchdog(t, sim, k, z, dt)) continue;
      if (d.hazards.length) {
        if (z.cool > 0) z.cool -= dt;
        else if (sim.data.trackHazards) for (const h of d.hazards) {
          if (!h.motion || Math.abs(h.pos.x - k.pos.x) > 80 || Math.abs(h.pos.z - k.pos.z) > 80) continue;
          const q = t.hazardAt(h, sim.time);
          if (Math.hypot(q.x - k.pos.x, q.z - k.pos.z) < h.radius + k.radius && Math.abs(q.y - k.pos.y) < 3) {
            z.cool = 2;
            sim.emit('hazard', { kart: k.id, hazard: h.id });
            sim.controller.applyHit(k, { kind: 'spinout', source: h.id, duration: h.stun }, sim);
          }
        }
      }
      const p = t.pathIndex(k.route), s = t.toPath(p, k.s);
      if (z.v0 >= 0 && d.paths[p].branch?.classBalance) {
        const st = t.strips[p], slow = surfaceFactor(st.surf[st.seg(s)]);
        if (s <= cutEnd(t, p)) evenOutCut(sim, k, z.v0, slow, dt);
      }

      const ti = d.transfers.findIndex((tr) => tr.path === p && s >= tr.s0 - 3 && s < tr.s1 - 2);
      if (ti >= 0 && Math.abs(k.lateral) < d.transfers[ti].halfWidth + 15) {
        const tr = d.transfers[ti];
        z.tr = ti; z.t = Math.max(0, (s - tr.s0) / (tr.s1 - tr.s0)) * tr.duration; z.off = clamp(k.lateral, -tr.halfWidth, tr.halfWidth) * 0.8;
        z.strip = '';
        sim.emit('track:transferStart', { kart: k.id, transfer: tr.id });
        continue;
      }

      if (d.boostStrips.length) {
        let b = k.airborne ? (d.boostStrips.find((q) => q.id === z.strip && q.path === p && s < q.s1) ?? null) : t.stripAt(p, s, k.lateral);
        // Like boost pads, strips ignore karts crossing against the direction of travel.
        if (b && Math.abs(wrapAngle(t.sampleAt(p, s).heading - k.heading)) > (sim.services.handling?.tuning?.race?.pad?.maxCrossDeg ?? 110) * DEG) b = null;
        if (b) {
          const fresh = z.strip !== b.id;
          holdBoost(sim, k, z, b, fresh);
          if (fresh) sim.emit('track:boostStrip', { kart: k.id, strip: b.id, active: true });
          z.strip = b.id;
        } else if (z.strip) { sim.emit('track:boostStrip', { kart: k.id, strip: z.strip, active: false }); z.strip = ''; }
      }

      for (const g of d.glides) {
        if (g.path !== p) continue;
        const after = Math.max(0, g.landing1 - g.s1);
        if (t.find([g], p, s, 0, after)) {
          const l = locate(t, k);
          if (guidedGlide(sim) && !k.airborne && k.mode === 'ground' && l.s > g.s0 + 4 && l.s < g.s1 - 2 && !(sim.services.handling.state?.(k.id)?.mode === 'knocked') &&
            t.ground(k.pos.x, k.pos.y, k.pos.z, 1, hit, (sim.track as SpecRuntime).carry) && t.info.carrier) {
            // Down on the invisible floor, usually after a hit.
            z.fly = d.glides.indexOf(g) + 1; z.rescue = true; z.fs = l.s; z.fo = l.offset; z.fy = k.pos.y; z.steer = 0; z.rb = 0;
            assistedFlight(t, sim, k, z, 0);
            if (z.fly && g.s1 - l.s <= 50) sim.emit('glideStart', { kart: k.id, zone: g.id });
            break;
          }
          if (!sim.data.trackNative && k.mode === 'glide') sim.data.trackNative = true;
          if ((!nativeGlide(sim) || (k.airborne && k.airTime > 0.8 && l.s > g.s0 + 20 && sim.services.handling?.state?.(k.id)?.mode !== 'knocked')) && k.mode !== 'glide' && l.s > g.s0 + 8 && l.s < g.s1 - 20 && Math.abs(l.offset) < g.halfWidth + 10 && k.pos.y > l.y - g.below - 5) {
            z.fly = d.glides.indexOf(g) + 1; z.fs = l.s; z.fo = l.offset; z.fy = k.pos.y; z.steer = 0;
            sim.emit('glideStart', { kart: k.id, zone: g.id });
            assistedFlight(t, sim, k, z, 0);
            break;
          }
          if (l.s >= g.s1 && !k.airborne) { z.rings.length = 0; z.up = ''; }
          else glideAssist(t, sim, k, z, l, g, dt);
        } else if (z.rings.length) z.rings.length = 0;
      }

      // Falls: well below the nearest route with nothing underneath.
      if (k.airborne && sim.tick % 12 === k.id % 12) {
        const l = locate(t, k), st = t.strips[l.path];
        const floor = st.airHalf[l.index] > 0 ? st.airFloor[l.index] : l.y;
        if (k.pos.y < Math.min(floor, l.y) - 10 && !t.ground(k.pos.x, k.pos.y, k.pos.z, 1, hit, bare) && !sim.track.groundAt(k.pos)) {
          fall(t, sim, k, z);
        }
      }
    }
  },
};
export default hook;
