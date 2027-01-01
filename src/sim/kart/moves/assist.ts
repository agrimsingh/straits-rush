// Steering assist ("Lane Guide"). Pulls a kart back from road edges, harder near drops.
// Needs KartWorld.probe; poseAt improves corner anticipation. Reads ext.assistActive (0..1) for the HUD.
// The drift tier cap, if any, is tuning.drift.assistMaxLevel and is applied by the kart core.
import { DEG, clamp, damp, driftBiasFor, driftYawScale, gripYawAtSpeed, isBoosting, type KartMove, type StepCtx } from '../kart';
import type { FieldMove } from '../session';
import type { Tuning } from '../tuning';
import { headingOf, makeGroundHit, makeWallHits, wrapAngle, type KartInput, type KartState, type KartWorld, type TrackProbe } from '../types';

const probeHit = makeGroundHit();
const wallScratch = makeWallHits(8);

/** True when there is an unguarded drop just outside the road edge on `side` (+1 left). */
function isDrop(world: KartWorld, x: number, y: number, z: number, heading: number, halfWidth: number, side: number, a: Tuning['assist']): boolean {
  // Over a gap in the road itself there is no edge to judge.
  const c = world.ground(x, y, z, 3, probeHit);
  if (!c || c.y < y - a.dropDepth) return false;
  let prev = c.y;
  const lx = -Math.cos(heading) * side;
  const lz = Math.sin(heading) * side;
  // March outward so a barrier at the back of a verge is seen before the void behind it.
  for (let d = halfWidth - 1; d <= halfWidth + 4; d += 1.25) {
    const px = x + lx * d, pz = z + lz * d;
    if (world.walls(px, prev, pz, 0.9, wallScratch) > 0) return false;
    const g = world.ground(px, prev, pz, 3, probeHit);
    if (!g || g.y < prev - a.dropDepth) return true;
    prev = g.y;
  }
  return false;
}

function ahead(world: KartWorld, p: TrackProbe, d: number) {
  let s = p.s + d;
  if (s >= p.length) s -= p.length;
  return world.poseAt!(s, 0);
}

/** Stick that produces yaw rate `yaw` (rad/s, + = left) in the kart's current state. */
export function assistSteerForYaw(k: KartState, yaw: number, t: Tuning): number {
  if (k.driftDir !== 0) return clamp(driftBiasFor((yaw * k.driftDir) / driftYawScale(k, t), t, k.stats.handling), -1, 1) * k.driftDir;
  let mul = isBoosting(k) ? t.steer.boostSteerFactor : 1;
  if (k.onOffroad && k.mode === 'ground') mul *= t.offroad.steerFactor;
  if (k.mode === 'air') return clamp(yaw / Math.max(0.05, t.air.yawRateDeg * DEG * k.stats.handling * mul), -1, 1);
  return clamp(yaw / Math.max(0.05, gripYawAtSpeed(k, t) * mul), -1, 1);
}

function idle(k: KartState, input: KartInput): KartInput {
  k.ext.assistActive = 0;
  k.ext.assistPull = 0;
  k.ext.assistYaw = 0;
  return input;
}

function filter(k: KartState, input: KartInput, ctx: StepCtx): KartInput {
  const { world, t, dt } = ctx;
  const a = t.assist;
  if (!k.assist) {
    if (k.ext.assistActive || k.ext.assistPull) idle(k, input);
    return input;
  }
  if (!a.enabled || (k.mode !== 'ground' && k.mode !== 'air') || k.speed < a.minSpeed) return idle(k, input);
  const p = world.probe?.(k.pos.x, k.pos.y, k.pos.z);
  if (!p) return idle(k, input);
  const rel = wrapAngle(k.heading - p.heading);
  // Facing across or against the road is the driver's business.
  if (Math.abs(rel) > 1.4) return idle(k, input);

  // Ease off during item boosts and for a moment after, so shortcuts stay reachable.
  let ease = k.ext.assistEase ?? 0;
  if (k.boostTime > 0 && k.boostSource === 'item') ease = a.itemHold + dt;
  else ease = Math.max(0, ease - dt);
  k.ext.assistEase = ease;
  const avail = ease > 0 ? a.itemBoostFactor : 1;

  const v = k.speed;
  // Predict along the kart's arc and measure lateral error in the frame of the road there.
  const predict = (T: number) => {
    // Trust the present yaw only part of the way: drivers let go of the stick.
    const turn = k.yawRate * T * a.yawTrust;
    // Chord of the arc.
    const h = k.heading + turn * 0.5;
    const L = v * T;
    const x = k.pos.x - Math.sin(h) * L;
    const z = k.pos.z - Math.cos(h) * L;
    if (!world.poseAt) return { off: p.offset + Math.sin(rel + turn * 0.5) * L, pose: { x: p.centre.x, y: p.centre.y, z: p.centre.z, heading: p.heading } };
    const pose = ahead(world, p, L * Math.cos(rel));
    const lx = -Math.cos(pose.heading);
    const lz = Math.sin(pose.heading);
    return { off: (x - pose.x) * lx + (z - pose.z) * lz, pose };
  };

  const near = predict(a.lookAhead);
  const far = predict(a.dropLookAhead);
  const hw = Math.max(1, p.halfWidth);

  let drop = false;
  const farSide = far.off + (p.offset - far.off) * 0.3 >= 0 ? 1 : -1;
  // Only spend ground queries when an edge could matter.
  if (Math.max(Math.abs(far.off), Math.abs(p.offset), Math.abs(near.off)) > hw * 0.3) {
    drop = isDrop(world, far.pose.x, far.pose.y, far.pose.z, far.pose.heading, hw, farSide, a) ||
      isDrop(world, p.centre.x, p.centre.y, p.centre.z, p.heading, hw, farSide, a);
  }
  const look = drop ? far : near;
  const margin = Math.min(drop ? a.dropMargin : a.margin, hw * (1 - a.corridor));
  const safe = hw - margin;
  // Weight the current offset less than the predicted one, unless the kart is already outside.
  const here = Math.abs(p.offset) - margin * 0.3;
  const edge = Math.max(Math.abs(look.off), here);
  const side = (Math.abs(look.off) >= here ? look.off : p.offset) >= 0 ? 1 : -1;
  // Over-turning into the inside of a bend gets a lighter hand, so leaning on the assist is no racing line.
  const bend = world.poseAt ? wrapAngle(far.pose.heading - p.heading) : 0;
  const insideEdge = !drop && bend * side > 0.05;
  let w = clamp((edge - safe) / Math.max(0.5, margin), 0, 1);
  w = w * w * (3 - 2 * w);
  // Well beyond the edge on solid ground the kart is assumed to be on another route.
  if (!drop) w *= clamp(1 - (Math.abs(p.offset) - hw) / Math.max(0.1, a.offTrackFade), 0, 1);
  const cap = (drop ? a.dropMaxPull : a.maxPull) * a.strength * (k.mode === 'air' ? a.airPull : 1) * (k.driftDir !== 0 ? a.driftPull : 1) * (insideEdge ? a.insideEdgeFactor : 1);
  const goal = clamp(w * cap, 0, 1) * avail;

  let pull = k.ext.assistPull ?? 0;
  pull = damp(pull, goal, goal > pull ? a.attack : a.release, dt);
  if (avail === 0) pull = damp(pull, 0, a.attack * 3, dt);
  if (pull < 0.01 && goal === 0) return idle(k, input);
  if (goal > 0) k.ext.assistSide = side;
  const s0 = k.ext.assistSide || side;
  k.ext.assistPull = pull;

  // Aim along the road, just inside the safe band.
  const L = Math.max(8, v * a.aimLookAhead);
  const lane = s0 * safe * a.laneFrac;
  let aim: number;
  if (world.poseAt) {
    let s = p.s + L;
    if (s >= p.length) s -= p.length;
    const q = world.poseAt(s, lane);
    aim = wrapAngle(headingOf(q.x - k.pos.x, q.z - k.pos.z) - k.heading);
  } else aim = wrapAngle(p.heading - s0 * a.inwardBias - k.heading);
  // Pure pursuit curvature.
  const yaw = ((2 * v * Math.sin(clamp(aim, -1.2, 1.2))) / L) * a.aimGain;
  let want = assistSteerForYaw(k, yaw, t);

  const cur = clamp(input.steer, -1, 1);
  // Never reduce steering that already heads further inward than needed.
  if ((want - cur) * s0 > 0) want = cur;
  let out = cur + (want - cur) * pull;

  // Do not choose a drift direction for the driver.
  if (input.drift && k.driftDir === 0 && (k.hopping || k.driftArmed || !k.prevDrift)) {
    const th = t.hop.intentThreshold;
    const had = Math.abs(cur) >= th ? Math.sign(cur) : 0;
    if (had === 0) out = clamp(out, -th * 0.95, th * 0.95);
    else if (out * had < th) out = had * Math.min(1, th * 1.05);
  }

  // Near a drop, add some yaw beyond full lock when the stick alone cannot hold the road.
  let extra = 0;
  if (drop && yaw * s0 < 0 && k.mode === 'ground') {
    const have = Math.abs(k.yawRate) / (1 + (k.ext.assistYaw ?? 0));
    if (Math.abs(out) > 0.8 && out * s0 < 0 && k.yawRate * s0 < 0) extra = clamp(Math.abs(yaw) / Math.max(0.2, have) - 1, 0, a.dropExtraYaw) * pull;
  }
  k.ext.assistYaw = extra;

  k.ext.assistActive = Math.abs(out - cur) > 0.005 || goal > 0.05 ? clamp(pull, 0, 1) : 0;
  return { ...input, steer: out };
}

function steerScale(k: KartState): number {
  return k.assist ? 1 + (k.ext.assistYaw ?? 0) : 1;
}

export function assistLevel(k: KartState): number {
  return k.assist && (k.mode === 'ground' || k.mode === 'air') ? (k.ext.assistActive ?? 0) : 0;
}

/** Toggle the assist. Refused while airborne or off the road; returns whether the change applied. */
export function setAssist(k: KartState, on: boolean): boolean {
  if (k.assist === on) return true;
  if (on && k.mode !== 'countdown' && (k.mode !== 'ground' || k.onOffroad)) return false;
  k.assist = on;
  if (!on) {
    k.ext.assistActive = 0;
    k.ext.assistPull = 0;
    k.ext.assistYaw = 0;
  }
  return true;
}

export const assistDefault = (t: Tuning): boolean => !!t.assist.enabled && !!t.assist.defaultOn;

export const assistMoves: KartMove[] = [{ name: 'assist', filter, steerScale }];
export const assistFieldMoves: FieldMove[] = [];
