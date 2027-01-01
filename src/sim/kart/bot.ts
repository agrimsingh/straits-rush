import { baseTopSpeed, clamp, driftBiasFor, driftYawRate, driftYawScale, isOffroad } from './kart';
import { tuning } from './tuning';
import { headingOf, makeGroundHit, neutralInput, SIM_DT, wrapAngle, type KartInput, type KartState, type KartWorld, type Pose, type TrackProbe } from './types';

export interface BotOptions {
  /** Preferred lateral offset as a fraction of half width, + = left. */
  lane?: number;
  /** 0..1 throttle cap while cruising. */
  pace?: number;
  drift?: boolean;
  /** Seconds before GO to press throttle. */
  launchLead?: number;
  tricks?: boolean;
  /** Use an item boost on straights, at most once per this many seconds. 0 or unset = never. */
  itemBoost?: number;
}

export interface Bot {
  readonly opts: BotOptions;
  drive(k: KartState, world: KartWorld): KartInput;
}

const STEP = 4; // metres between centre-line samples
const LOOK = 180; // metres of centre line examined
const N = LOOK / STEP;

interface DriftModel {
  wide: number;
  scale: number;
  hi: number;
  tight: number;
  /** Steer into the drift that earns full charge. */
  hard: number;
  slow: number;
}

function driftModel(k: KartState): DriftModel {
  const d = tuning.drift;
  // Compared against the unbraked limit, since braking is decided from it.
  const scale = driftYawScale(k, tuning) / (k.driftBraking ? 1 + d.brakeYawBonus : 1);
  const hard = Math.min(1, d.tightChargeThreshold + 0.02);
  const at = (b: number) => driftYawRate(b, tuning, k.stats.handling) * scale;
  return { wide: at(-1), scale, hi: at(hard), tight: at(1), hard, slow: d.chargeSlowRate };
}

/** Share of time at full charge that averages to yaw rate `w`. */
const duty = (m: DriftModel, w: number) => clamp((w - m.wide) / Math.max(1e-3, m.hi - m.wide), 0, 1);
const chargeRate = (m: DriftModel, w: number) => m.slow + (1 - m.slow) * duty(m, w);

/** Small deterministic test driver. The AI team owns the real racers. */
export function createBot(opts: BotOptions = {}): Bot {
  const o = { lane: 0, pace: 1, drift: true, launchLead: 1.7, tricks: true, itemBoost: 0, ...opts };
  let dir = 0;
  let held = 0;
  let overrun = 0;
  let cooldown = 0;
  let trickHold = 0;
  let acc = 0;
  let fast = true;
  let dwell = 0;
  let itemWait = o.itemBoost * 0.4;
  let tick = 0;
  let squeeze = 1;
  let wantSqueeze = 1;
  const curve = new Float64Array(N);
  const ground = makeGroundHit();

  const poseAt = (w: KartWorld, s: number, L: number, off: number): Pose => w.poseAt!(((s % L) + L) % L, off);

  /** Fill `curve` with signed curvature ahead of s (1/m, + left). */
  function sampleCurve(w: KartWorld, s: number, L: number, n = N): void {
    let prev = poseAt(w, s, L, 0).heading;
    for (let i = 0; i < n; i++) {
      const h = poseAt(w, s + (i + 1) * STEP, L, 0).heading;
      curve[i] = wrapAngle(h - prev) / STEP;
      prev = h;
    }
  }

  /**
   * Charge earnable before the bend in direction `d`, starting `from` metres ahead, ends.
   * `slack` is extra rotation in radians the road width allows. -1 when too tight to drift.
   */
  function forecast(m: DriftModel, d: number, v: number, from: number, rate: number, slack: number): number {
    const floor = (m.wide * 0.9) / v;
    let charge = 0, gap = 0, pend = 0;
    for (let i = Math.max(0, Math.floor(from / STEP)); i < N; i++) {
      const c = curve[i] * d;
      const w = c * v;
      if (w > m.tight * 1.15) return -1;
      const gain = (STEP / v) * chargeRate(m, w) * rate;
      if (c >= Math.max(floor, 1 / 160)) {
        charge += pend + gain;
        pend = gap = 0;
      } else {
        gap += STEP;
        pend += gain;
        if (c < -floor || gap > 12) break;
      }
    }
    return charge > 0 ? charge + (slack / m.wide) * m.slow * rate : 0;
  }

  function clearAhead(w: KartWorld, s: number, L: number, dist: number): boolean {
    let y = poseAt(w, s, L, 0).y;
    for (let a = 0; a <= dist; a += STEP) {
      const q = poseAt(w, s + a, L, 0);
      const g = w.ground(q.x, q.y, q.z, q.y + 2, ground);
      if (!g || g.ramp || isOffroad(g.surface) || g.surface === 'glidePad' || y - g.y > 0.6) return false;
      y = g.y;
    }
    return true;
  }

  function steerTo(k: KartState, w: KartWorld, p: TrackProbe, look: number, off: number) {
    const g = poseAt(w, p.s + look, p.length, off);
    const alpha = wrapAngle(headingOf(g.x - k.pos.x, g.z - k.pos.z) - k.heading);
    return { alpha, kappa: (2 * Math.sin(alpha)) / Math.max(3, Math.hypot(g.x - k.pos.x, g.z - k.pos.z)) };
  }

  const endDrift = (wait: number) => {
    dir = 0;
    held = 0;
    cooldown = wait;
  };

  return {
    opts: o,
    drive(k, world) {
      const inp = neutralInput();
      if (k.mode === 'countdown') {
        inp.throttle = k.timeToGo <= o.launchLead ? 1 : 0;
        return inp;
      }
      inp.throttle = o.pace;
      const p = world.probe?.(k.pos.x, k.pos.y, k.pos.z);
      if (!p || !world.poseAt || !(p.length > 0)) return inp;
      tick++;
      const t = tuning;
      const v = Math.max(0, k.speed);
      const raw = o.lane * p.halfWidth;
      // Squeeze outer lanes inward before bends, leaving room to drift, and before ramps.
      if (raw !== 0 && tick % 12 === 1) {
        sampleCurve(world, p.s, p.length, 14);
        let bend = 0;
        for (let i = 0; i < 14; i++) bend = Math.max(bend, Math.abs(curve[i]));
        let want = o.drift ? 1 - 0.45 * clamp(bend * 40, 0, 1) : 1;
        for (let a = 12; a <= 40; a += STEP) {
          const q = poseAt(world, p.s + a, p.length, 0);
          if (world.ground(q.x, q.y, q.z, q.y + 3, ground)?.ramp) {
            want = 0.3;
            break;
          }
        }
        wantSqueeze = want;
      }
      squeeze += clamp(wantSqueeze - squeeze, -SIM_DT * 1.2, SIM_DT * 0.5);
      const laneOff = raw * squeeze;
      const grip = clamp(steerTo(k, world, p, 8 + v * 0.55, laneOff).alpha * 3.2, -1, 1);
      inp.steer = grip;
      cooldown = Math.max(0, cooldown - SIM_DT);

      const classTop = t.speed.topSpeed * k.speedScale;
      const entry = (k.cls.driftMinFrac > 0 ? k.cls.driftMinFrac + t.hop.minDriftSpeedFrac - t.drift.minSpeedFrac : t.hop.minDriftSpeedFrac) * classTop;
      const th = t.drift.chargeThresholds;
      const rate = k.stats.charge * (k.cls.chargeScale ?? 1);
      const maxTier = k.assist ? Math.min(3, t.drift.assistMaxLevel) : Math.min(3, th.length);

      if (o.drift && dir === 0 && cooldown === 0 && trickHold === 0 && tick % 6 === 0 &&
        k.mode === 'ground' && !k.hopping && !k.onOffroad && v > entry * 1.1 && v > classTop * 0.7 &&
        Math.abs(p.offset) < p.halfWidth - 1.5 && Math.abs(wrapAngle(p.heading - k.heading)) < 0.35) {
        const hop = ((2 * t.hop.velocity) / t.hop.gravity) * v;
        const from = hop + 1;
        sampleCurve(world, p.s, p.length, 12);
        const i0 = Math.floor(from / STEP);
        const near = (curve[i0] + curve[i0 + 1] + curve[i0 + 2] + curve[i0 + 3]) / 4;
        const m = driftModel(k);
        if (Math.abs(near) * v > m.wide * 1.4) {
          const d = near > 0 ? 1 : -1;
          sampleCurve(world, p.s, p.length);
          const gain = forecast(m, d, v, from, rate, 0.1);
          if (gain > th[0] * 1.15 && clearAhead(world, p.s, p.length, from + Math.min(60, v * 1.6))) {
            dir = d;
            held = 0;
            overrun = 0;
            acc = 0;
            dwell = 0;
            fast = true;
          }
        }
      }

      if (dir !== 0) {
        held += SIM_DT;
        inp.drift = true;
        if (k.driftDir === 0) {
          if (held > 0.7 || k.mode !== 'ground' || (held > 0.1 && !k.hopping && k.driftIntent === 0)) {
            endDrift(0.6);
            inp.drift = false;
          } else if (k.driftIntent === 0) inp.steer = dir * Math.min(1, t.hop.intentThreshold + 0.15);
        } else {
          dir = k.driftDir;
          const m = driftModel(k);
          // Move from the preferred lane toward the inside of the bend as the drift settles in.
          const lim = p.halfWidth * 0.55;
          const inside = clamp(laneOff * 0.6 + dir * p.halfWidth * 0.4, -lim, lim);
          const target = laneOff + (inside - laneOff) * clamp(k.driftTime / 0.5, 0, 1);
          const look = 6 + v * 0.4;
          const { alpha, kappa } = steerTo(k, world, p, look, target);
          const w = kappa * v * dir;

          let done = k.driftLevel >= maxTier || k.onOffroad || (k.mode === 'air' && k.airTime > t.drift.airGrace * 0.6);
          const side = p.offset * dir; // + = toward the inside
          if (side > p.halfWidth - 1 && w < m.wide && wrapAngle(k.heading - p.heading) * dir > 0.05) done = true;
          if (side < -(p.halfWidth - 1) && w > m.tight) done = true;
          if (!done) {
            sampleCurve(world, p.s, p.length, 5);
            let ahead = 0;
            for (let i = 0; i < 5; i++) ahead += curve[i] * dir * STEP;
            if (ahead < 0.08 && w < m.wide) {
              overrun += SIM_DT;
              const over = wrapAngle(k.heading - p.heading) * dir;
              const lvl = k.driftLevel;
              const need = (th[lvl] - k.charge) / Math.max(0.05, m.slow * rate);
              // Past the exit, keep drifting only briefly and only for a tier within reach.
              const room = Math.min(0.6 - overrun, (0.25 - over) / m.wide) + (lvl > 0 ? 0 : 0.2);
              if (need > room) done = true;
            } else overrun = Math.max(0, overrun - SIM_DT);
          }
          if (alpha * dir < -0.5) done = true;
          if (done) {
            endDrift(0.5);
            inp.drift = false;
          } else {
            // Alternate between full-charge steer and counter steer to average the wanted yaw rate.
            const settle = 0.55 + 0.45 * clamp(k.driftTime / Math.max(1e-3, t.drift.settleTime), 0, 1);
            let stick: number;
            if (w >= m.hi) {
              stick = clamp(driftBiasFor(w / m.scale, t, k.stats.handling), m.hard, 1);
              acc = 0;
              fast = true;
            } else if (w <= m.wide) {
              stick = -1;
              acc = 0;
              fast = false;
            } else {
              acc = clamp(acc + (w - driftYawRate(k.driftBias, t, k.stats.handling) * m.scale * settle) * SIM_DT, -0.05, 0.05);
              dwell += SIM_DT;
              if (dwell >= 0.06 && (acc > 0) !== fast) {
                fast = acc > 0;
                dwell = 0;
              }
              stick = fast ? m.hard : -1;
            }
            inp.steer = dir * stick;
            if (w > m.tight * 1.12 && side < -p.halfWidth * 0.3) inp.brake = 0.6;
          }
        }
      }

      if (o.itemBoost > 0) {
        itemWait -= SIM_DT;
        if (itemWait <= 0 && tick % 10 === 0 && dir === 0 && k.mode === 'ground' && k.boostTime <= 0 && v > baseTopSpeed(k, t) * 0.6 &&
          Math.abs(grip) < 0.25 && Math.abs(wrapAngle(p.heading - k.heading)) < 0.15) {
          const n = Math.min(N, Math.ceil((v * 1.25 * t.boost.itemDuration) / STEP));
          sampleCurve(world, p.s, p.length, n);
          let turn = 0;
          for (let i = 0; i < n; i++) turn += Math.abs(curve[i]) * STEP;
          if (turn < 0.25) {
            inp.useItem = true;
            itemWait = o.itemBoost;
          }
        }
      }

      if (o.tricks && k.mode === 'air' && k.trickWindow > 0 && k.airTime > 0.03 && trickHold === 0) {
        if (dir !== 0 || k.prevDrift) {
          if (dir !== 0) endDrift(0.3);
          inp.drift = false;
        } else trickHold = 6;
      }
      if (trickHold > 0) {
        trickHold--;
        inp.drift = true;
      }
      return inp;
    },
  };
}
