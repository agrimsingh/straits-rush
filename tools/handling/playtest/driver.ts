// Seeded driver models with reaction delay, noise and occasional lapses.
import { DEG, clamp, driftYawRate, isBoosting } from '../../../src/sim/kart/kart';
import { assistSteerForYaw } from '../../../src/sim/kart/moves/assist';
import type { Tuning } from '../../../src/sim/kart/tuning';
import { SIM_DT, SIM_HZ, headingOf, neutralInput, wrapAngle, type KartInput, type KartState, type KartWorld } from '../../../src/sim/kart/types';

export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next();
  const gauss = () => Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next());
  return { next, gauss };
}

export interface DriverModel {
  name: string;
  /** Reaction delay range in seconds, drawn per seed. */
  delay: [number, number];
  /** Share of the delay the driver compensates by predicting ahead (0..1). */
  predict: number;
  /** Lateral wander of the intended line, metres (1 sigma). */
  noise: number;
  /** Stick noise (1 sigma). */
  stickNoise: number;
  driftChance: number;
  /** 1 sigma timing error on drift entry, seconds. */
  jitter: number;
  /** 0 follows the centre; 1 takes a cutting line. */
  line: number;
  /** Lapses (held wrong stick) per second. */
  lapses: number;
  /** Seconds of road scanned ahead. */
  view: number;
  /** 0..1 use of pulsed stick to keep fast charge. */
  softDrift: number;
  trickChance: number;
  brake: boolean;
  /** Steering gain. */
  gain: number;
  /** How far inside the line (m) the driver lets a hard push carry before easing. */
  pushRoom?: number;
  /** Keep pushing to the road edge, relying on the assist. */
  greedy?: boolean;
  /** Furthest the driver can see down the road, metres. */
  sight?: number;
  /** Seconds before a bend at which the drift starts. */
  lead?: number;
  /** Gentlest curvature (1/m) that calls for a drift. */
  minCurv?: number;
  /** Charge fraction past which a drift is held beyond the exit. */
  hold?: number;
}

export const DRIVERS: Record<string, DriverModel> = {
  // Zero-delay, noise-free reference used for stat balance.
  reference: { name: 'reference', delay: [0, 0], predict: 1, noise: 0, stickNoise: 0, driftChance: 1, jitter: 0, line: 0.95, pushRoom: 2.5, lapses: 0, view: 1.3, softDrift: 1, trickChance: 1, brake: true, gain: 1 },
  skilled: { name: 'skilled', delay: [0.2, 0.25], predict: 0.8, noise: 0.7, stickNoise: 0.06, driftChance: 1, jitter: 0.06, line: 0.95, pushRoom: 2.5, lapses: 0.004, view: 1.3, softDrift: 1, trickChance: 0.9, brake: true, gain: 1, sight: 75 },
  average: { name: 'average', delay: [0.2, 0.25], predict: 0.65, noise: 1.2, stickNoise: 0.1, driftChance: 0.85, jitter: 0.12, line: 0.35, lapses: 0.015, view: 1.2, softDrift: 0.4, trickChance: 0.6, brake: true, gain: 0.95, sight: 65 },
  novice: { name: 'novice', delay: [0.22, 0.25], predict: 0.5, noise: 2.0, stickNoise: 0.16, driftChance: 0.6, jitter: 0.2, line: 0.15, lapses: 0.06, view: 1.1, softDrift: 0, trickChance: 0.3, brake: false, gain: 0.85 },
};

interface Seen { x: number; y: number; z: number; h: number; yaw: number; v: number }

export interface Driver { drive(k: KartState): KartInput }

/**
 * `racingLine` gives a planned lateral offset at s for long, wide courses. With it the driver follows
 * that line in proportion to `m.line`, wanders more slowly and stops pushing for charge near the edge.
 * In esses it holds each drift to the end of its bend and takes at most half of the line.
 */
export function createDriver(m: DriverModel, seed: number, world: KartWorld, t: Tuning, racingLine?: (s: number) => number): Driver {
  const R = rng(seed);
  const E = rng(seed * 7919 + 13); // separate stream for decisions
  const delayS = m.delay[0] + (m.delay[1] - m.delay[0]) * R.next();
  const lag = Math.round(delayS * SIM_HZ);
  const hist: Seen[] = [];
  let wander = 0, twitch = 0;
  let drift = 0, driftT = 0, cool = 0, braking = false, push = false;
  let pending = 0, wait = 0, skip = 0;
  let lapseT = 0, lapseV = 0;
  let trickT = 0, airborne = false;
  let esses = 0;

  return {
    drive(k) {
      const inp = neutralInput();
      inp.throttle = 1;
      if (k.mode === 'recover') {
        hist.length = 0; drift = 0; pending = 0; cool = 0.3; braking = false; lapseT = 0;
        return inp;
      }
      hist.push({ x: k.pos.x, y: k.pos.y, z: k.pos.z, h: k.heading, yaw: k.yawRate, v: k.speed });
      if (hist.length > lag + 1) hist.shift();
      const o = hist[0];
      const ah = (hist.length - 1) * SIM_DT * m.predict;
      const turnP = o.yaw * ah;
      const hm = o.h + turnP / 2;
      const x = o.x - Math.sin(hm) * o.v * ah, z = o.z - Math.cos(hm) * o.v * ah, h = o.h + turnP;
      const v = Math.max(8, o.v);
      const p = world.probe!(x, o.y, z);
      if (!p || !world.poseAt) return inp;
      const at = (d: number, off = 0) => world.poseAt!((p.s + d + p.length) % p.length, off);

      // Slow Ornstein-Uhlenbeck noise.
      if (m.noise > 0) {
        const wr = racingLine ? 0.25 : 0.8;
        wander += -wander * wr * SIM_DT + m.noise * Math.sqrt(2 * wr * SIM_DT) * R.gauss();
        twitch += -twitch * 6 * SIM_DT + m.stickNoise * Math.sqrt(12 * SIM_DT) * R.gauss();
      }

      const look = Math.max(8, v * (racingLine ? 0.6 : 0.45));
      const span = 14;
      const ahead = at(look + span).heading;
      const curvLook = wrapAngle(ahead - at(look - span).heading) / (2 * span);
      // Cutting line: set up wide on the approach, then move inward where the road bends.
      const later = wrapAngle(at(look + v * 1.1).heading - ahead) / Math.max(1, v * 1.1 - span);
      const here = wrapAngle(p.heading - at(-15).heading) / 15;
      const cut = clamp(curvLook * 35, -1, 1) - 0.4 * clamp(later * 45, -1, 1) * (later * (curvLook + here) < 0 ? 0 : 1 - Math.min(1, Math.abs(curvLook) * 45));
      if (racingLine) {
        // Opposite bends within about a second and a half either side.
        let left = 0, right = 0, last = at(-v * 1.5).heading;
        for (let i = 1; i <= 8; i++) {
          const hh = at(-v * 1.5 + (i * v * 3) / 8).heading, c = wrapAngle(hh - last);
          last = hh;
          if (c > 0) left += c; else right -= c;
        }
        esses += clamp((Math.min(left, right) > 0.3 ? 1 : 0) - esses, -2 * SIM_DT, 2 * SIM_DT);
      }
      const plan = racingLine ? racingLine(p.s + look) * (m.line + (Math.min(m.line, 0.5) - m.line) * esses) : clamp(cut, -1, 1) * m.line * (p.halfWidth - 3);
      const lane = clamp(plan + wander, -(p.halfWidth - 1.5), p.halfWidth + (m.noise > 1.5 ? 1 : -1.5));
      const tgt = at(look, lane);
      const err = wrapAngle(headingOf(tgt.x - x, tgt.z - z) - h);
      const yaw = ((2 * v * Math.sin(clamp(err, -1.3, 1.3))) / Math.max(5, Math.hypot(tgt.x - x, tgt.z - z))) * m.gain;

      // Curvature coming up.
      const reach = Math.min(v * m.view, m.sight ?? Infinity);
      let peak = 0, first = 0, total = 0;
      let prev = p.heading, dirSeen = 0;
      const n = 6;
      for (let i = 1; i <= n; i++) {
        const d = (reach / n) * i;
        const hh = at(d).heading;
        const c = wrapAngle(hh - prev) / (reach / n);
        prev = hh;
        if (Math.abs(c) > 1 / 90) {
          if (dirSeen === 0) { dirSeen = Math.sign(c); first = d; }
          if (Math.sign(c) !== dirSeen) break;
        }
        total += c * (reach / n);
        if (Math.abs(c) > Math.abs(peak)) peak = c;
      }

      const boostMul = isBoosting(k) ? t.steer.boostSteerFactor : 1;
      const maxDrift = driftYawRate(1, t) * k.stats.handling * k.cls.yawScale * boostMul;
      const classTop = t.speed.topSpeed * k.speedScale;
      const holdFrac = k.cls.driftMinFrac > 0 ? k.cls.driftMinFrac : t.drift.minSpeedFrac;
      // Anticipation: hop about 0.3 s before the bend, plus the share of latency not predicted away.
      const trigger = v * ((m.lead ?? 0.22) + delayS * (1 - m.predict));

      cool -= SIM_DT;
      if (skip && Math.sign(total) * skip <= 0) skip = 0;
      if (skip && Math.abs(total) < 0.1) skip = 0;
      if (!drift && !pending && !skip && cool <= 0 && k.mode === 'ground' && k.speed > (holdFrac + 0.12) * classTop &&
          Math.abs(total) > 0.45 && Math.abs(peak) > (m.minCurv ?? 1 / 65) && first <= Math.max(trigger, reach / n + 0.01) + 4) {
        if (E.next() < m.driftChance) { pending = Math.sign(total); wait = Math.max(0, m.jitter * 0.5 + E.gauss() * m.jitter); }
        else skip = Math.sign(total);
      }
      if (pending) {
        wait -= SIM_DT;
        if (wait <= 0) { drift = pending; pending = 0; driftT = 0; braking = false; push = false; }
      }

      // Required yaw on the upcoming arc, discounted for cutting the apex.
      const need = Math.abs(peak) * v * (1 - 0.12 * m.line);

      if (drift) {
        driftT += SIM_DT;
        inp.drift = true;
        if (k.driftDir !== 0) {
          const near = wrapAngle(at(v * 0.4).heading - p.heading) * drift;
          const rem = at(v * 0.6).heading;
          const soon = wrapAngle(rem - p.heading) * drift;
          const want = yaw * drift;
          const relNow = wrapAngle(h - p.heading) * drift;
          const keep = k.driftLevel < 3 && m.softDrift >= 0.5 && k.chargeFrac > (m.hold ?? 0.75) && p.offset * drift < p.halfWidth - (m.hold ? 2.5 : 3.5) && near > -0.02 && relNow < 0.25;
          // Let go early before a reversal to have time for the next hop.
          const flip = !racingLine && m.softDrift >= 0.5 && wrapAngle(at(v * 0.7 + 10).heading - at(v * 0.7).heading) * drift < -0.1;
          if (flip || (soon < 0.05 && !keep) || near < -0.03 || (want < -0.15 && relNow > 0.1 && soon < 0.3) || relNow > 0.9) {
            inp.drift = false; drift = 0; cool = 0.12; braking = false;
          } else {
            let st = assistSteerForYaw(k, yaw, t) * drift;
            if (m.brake) {
              const lim = braking ? maxDrift * 0.98 : maxDrift * 1.05;
              const arc = dirSeen === drift && first < v * 0.6 ? need : 0;
              // Brake for an arc beyond the tightest drift, or when running wide at full lock.
              const wide = p.offset * drift < -(p.halfWidth - 4) && want > maxDrift * 1.3;
              const urgent = arc > lim * (braking ? 1 : 1.02) || wide || (braking && want > maxDrift * 1.2);
braking = urgent && k.speed > (holdFrac + 0.1) * classTop;
            }
            if (m.softDrift > 0) {
              const th = t.drift.tightChargeThreshold + 0.04;
              // Duty-cycle above the fast-charge threshold while holding the mean arc.
              const inside = (p.offset - lane) * drift + relNow * v * 0.5;
              const room = m.pushRoom ?? 0.8;
              if (inside < room - 1.1) push = true; else if (inside > room) push = false;
              if (racingLine && p.offset * drift + Math.max(0, relNow) * v * 0.6 > p.halfWidth - 2.5) push = false;
              if (!m.greedy && p.offset * drift > p.halfWidth - 2.0) push = false;
              if (m.softDrift >= 0.5 || inside < 0) {
                if (push && st < th && (st > -0.9 || m.greedy || m.pushRoom !== undefined)) st = th;
                else if (!push && st < th && m.softDrift >= 0.5) st = Math.min(st, (inside > 1.5 ? -1 : st - 0.3));
              }
            }
            inp.steer = clamp(st + twitch * 0.5 * drift, -1, 1) * drift;
            inp.brake = braking ? 1 : 0;
          }
        } else if (driftT > 0.45) { inp.drift = false; drift = 0; cool = 0.3; }
        else if (driftT < 0.05 || k.driftIntent === 0) inp.steer = drift * 0.7;
        else inp.steer = clamp(assistSteerForYaw(k, yaw, t), drift > 0 ? 0.3 : -1, drift > 0 ? 1 : -0.3);
      }
      if (!inp.drift) {
        inp.steer = clamp(assistSteerForYaw(k, yaw, t) + twitch, -1, 1);
        // Without a drift, lift or brake when the arc is beyond grip.
        const grip = (t.steer.yawRateDeg * DEG * k.stats.handling) ;
        if (m.brake && need > grip * 1.45 && first < v * 0.8 && m.driftChance < 1 && skip) { inp.throttle = 0; inp.brake = need > grip * 1.8 ? 0.6 : 0; }
      }

      // Lapses.
      if (m.lapses > 0 && lapseT <= 0 && R.next() < m.lapses * SIM_DT) { lapseT = 0.35 + 0.4 * R.next(); lapseV = R.next() < 0.5 ? -0.7 : 0.7; }
      if (lapseT > 0) { lapseT -= SIM_DT; inp.steer = clamp(inp.steer + lapseV, -1, 1); }

      const air = k.mode === 'air';
      if (air && !airborne && k.trickWindow > 0 && E.next() < m.trickChance) trickT = 0.08;
      airborne = air;
      if (trickT > 0) { trickT -= SIM_DT; inp.drift = !k.prevDrift || trickT < 0.05; drift = 0; }
      return inp;
    },
  };
}
