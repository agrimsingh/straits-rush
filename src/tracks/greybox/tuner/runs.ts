import { baseTopSpeed, cloneKart, driftYawRate, placeKart, stepKart } from '../../../sim/kart/kart';
import { createBot } from '../../../sim/kart/bot';
import type { KartSession } from '../../../sim/kart/session';
import type { Tuning } from '../../../sim/kart/tuning';
import { headingOf, neutralInput, SIM_DT, wrapAngle, type KartEvent, type KartInput, type KartState, type Pose } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';
import type { GreyboxStage } from '../stage/types';

export interface Telemetry {
  speed: number;
  kmh: number;
  yawDeg: number;
  /** Metres; Infinity when going straight. */
  radius: number;
  charge: number;
  chargeFrac: number;
  tier: number;
  /** Tier positions along the charge bar, 0..1. */
  marks: number[];
  boost: number;
  boostFrac: number;
  mode: string;
}

export function readTelemetry(k: KartState, t: Tuning): Telemetry {
  const th = t.drift.chargeThresholds;
  const full = th[th.length - 1] || 1;
  let mode: string = k.mode;
  if (k.driftDir !== 0) mode += k.driftBraking ? ' · drift braking' : ` · drift ${k.driftDir > 0 ? 'L' : 'R'}`;
  else if (k.hopping) mode += ' · hop';
  if (k.surface && k.surface !== 'road') mode += ` · ${k.surface}`;
  return {
    speed: k.speed,
    kmh: k.speed * 3.6,
    yawDeg: (k.yawRate * 180) / Math.PI,
    radius: Math.abs(k.yawRate) > 0.02 && Math.abs(k.speed) > 1 ? Math.abs(k.speed / k.yawRate) : Infinity,
    charge: k.charge,
    chargeFrac: Math.min(1, Math.max(0, k.charge / full)),
    tier: k.driftLevel,
    marks: th.map((x) => Math.min(1, x / full)),
    boost: Math.max(0, k.boostTime),
    boostFrac: k.boostTotal > 0 ? Math.min(1, Math.max(0, k.boostTime / k.boostTotal)) : 0,
    mode,
  };
}

export function describeEvent(e: KartEvent): string {
  const v = Number.isFinite(e.value) && e.value !== 0 ? ` ${e.value.toFixed(2)}` : '';
  if (e.type === 'boostStart') return `boost ${e.source}${e.level ? ` T${e.level}` : ''} ${e.value.toFixed(2)}s`;
  if (e.type === 'boostEnd') return `boost end (${e.source})`;
  if (e.type === 'chargeLevel') return `charge tier ${e.level} @ ${e.value.toFixed(2)}`;
  if (e.type === 'driftEnd') return `drift end ${e.value.toFixed(2)}s${e.level ? ` T${e.level}` : ''}`;
  return `${e.type}${e.level ? ` #${e.level}` : ''}${v}`;
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

export interface Stretch {
  pose: Pose;
  dir: 1 | -1;
  /** Turn over the window in radians, + left. */
  turn: number;
}

/** Candidate windows along the main loop, clear of ramps, pads and gaps, best first. */
export function findStretches(layout: GreyboxLayout, span: number, bendy: boolean, count = 1): Stretch[] {
  const r = layout.ribbons?.[0];
  const fallback: Stretch = { pose: layout.spawns[0] ?? { x: 0, y: 0, z: 0, heading: 0 }, dir: 1, turn: 0 };
  if (!r || r.samples.length < 4) return [fallback];
  const S = r.samples;
  const obstacles = [...(layout.ramps ?? []), ...(layout.pads ?? [])];
  const occupied = (o: { x: number; y: number; z: number }, q: RoadSample) =>
    Math.abs(o.y - q.pos.y) < 4 && (o.x - q.pos.x) ** 2 + (o.z - q.pos.z) ** 2 < (q.halfWidth + 8) ** 2;
  const clear = S.map((q) => q.solid && q.surface === 'road' && !obstacles.some((o) => occupied(o, q)));
  const head = S.map((q) => headingOf(q.tangent.x, q.tangent.z));
  const n = Math.max(2, Math.min(S.length - 1, Math.round((span / r.length) * S.length)));
  const found: { i: number; score: number; turn: number }[] = [];
  for (let i = 0; i < S.length; i += Math.max(1, Math.floor(S.length / 200))) {
    if (!r.closed && i + n >= S.length) break;
    let turn = 0, width = 0, slope = 0, ok = true;
    for (let j = 0; j < n; j++) {
      const ia = (i + j) % S.length;
      if (!clear[ia]) {
        ok = false;
        break;
      }
      const a = S[ia];
      turn += wrapAngle(head[(i + j + 1) % S.length] - head[ia]);
      width += a.halfWidth / n;
      slope += (Math.abs(a.tangent.y) + Math.abs(a.left.y)) / n;
    }
    if (!ok) continue;
    found.push({ i, turn, score: (bendy ? Math.abs(turn) * 10 + width : -Math.abs(turn) * 100 + width) - slope * 300 });
  }
  found.sort((x, y) => y.score - x.score);
  const picked: typeof found = [];
  for (const f of found) {
    if (picked.length >= count) break;
    if (picked.every((q) => Math.min(Math.abs(q.i - f.i), S.length - Math.abs(q.i - f.i)) > n / 2)) picked.push(f);
  }
  if (!picked.length) return [fallback];
  return picked.map(({ i, turn }) => {
    const dir = turn >= 0 ? 1 : -1;
    // Enter a drift run from the outside edge to gain room.
    const off = bendy ? -dir * Math.max(0, S[i].halfWidth - 3) : 0;
    const { pos, left } = S[i];
    return { pose: { x: pos.x + left.x * off, y: pos.y + left.y * off, z: pos.z + left.z * off, heading: head[i] }, dir, turn };
  });
}

function follow(k: KartState, s: KartSession): number {
  const p = s.world.probe?.(k.pos.x, k.pos.y, k.pos.z);
  if (!p || !s.world.poseAt) return 0;
  const ahead = p.s + 8 + Math.max(0, k.speed) * 0.55;
  const tgt = s.world.poseAt(((ahead % p.length) + p.length) % p.length, 0);
  return clamp1(wrapAngle(headingOf(tgt.x - k.pos.x, tgt.z - k.pos.z) - k.heading) * 3.2);
}

export type RunKind = 'accel' | 'drift' | 'autopilot';

/** Scripted driver for one measurement. `step` returns null when finished. */
export interface Run {
  label: string;
  result: string;
  readonly done: boolean;
  step(k: KartState, s: KartSession): KartInput | null;
}

function makeRun(label: string, body: (k: KartState, s: KartSession, t: number, inp: KartInput, run: Run) => boolean): Run {
  let tick = 0;
  const run = {
    label, result: 'running…', done: false,
    step(k: KartState, s: KartSession) {
      if (run.done) return null;
      const inp = neutralInput();
      if (k.mode === 'countdown') return inp;
      if (!body(k, s, tick++ * SIM_DT, inp, run)) {
        run.done = true;
        return null;
      }
      return inp;
    },
  };
  return run;
}

export function accelRun(limit = 8): Run {
  let t50 = 0, t90 = 0, peak = 0;
  return makeRun('Accel', (k, s, t, inp, run) => {
    const top = baseTopSpeed(k, s.t);
    peak = Math.max(peak, k.speed);
    if (!t50 && k.speed >= top * 0.5) t50 = t;
    if (!t90 && k.speed >= top * 0.9) t90 = t;
    const f = (v: number) => (v ? `${v.toFixed(2)}s` : '—');
    run.result = `0→50% ${f(t50)} · 0→90% ${f(t90)} · peak ${peak.toFixed(1)} m/s`;
    if (t >= limit || (t90 && t > t90 + 1) || k.mode === 'recover') return false;
    inp.throttle = 1;
    inp.steer = follow(k, s);
    return true;
  });
}

/** Holds a steady steer into the drift until the top tier, then coasts out. */
export function driftRun(dir: 1 | -1, steer?: number, limit = 7): Run {
  const tiers: number[] = [];
  let released = -1;
  let yawSum = 0, spSum = 0, n = 0;
  let ended = '';
  return makeRun('Drift', (k, s, t, inp, run) => {
    inp.throttle = 1;
    if (k.driftDir !== 0) {
      while (tiers.length < k.driftLevel) tiers.push(k.driftTime);
      if (k.driftTime > s.t.drift.settleTime) {
        yawSum += Math.abs(k.yawRate);
        spSum += k.speed;
        n++;
      }
    }
    const r = yawSum > 0 && n ? ` · r ${(spSum / yawSum).toFixed(1)} m` : '';
    run.result = (tiers.length ? tiers.map((x, i) => `T${i + 1} ${x.toFixed(2)}s`).join(' · ') : 'no tier') + r + ended;
    if (released >= 0) {
      inp.steer = follow(k, s);
      return t < released + 1.5 && k.mode !== 'recover';
    }
    const maxTier = Math.min(3, s.t.drift.chargeThresholds.length);
    const lost = t > 0.8 && k.driftDir === 0 && !k.hopping;
    if (k.driftLevel >= maxTier || lost || k.onOffroad || t > limit || k.mode === 'recover') {
      if (k.mode === 'recover') return false;
      if (k.driftLevel < maxTier) ended = lost ? ' · drift lost' : k.onOffroad ? ' · ran out of road' : ' · timeout';
      released = t;
      return true;
    }
    // Leave a couple of released ticks so the press is an edge.
    inp.drift = t > 0.05;
    inp.steer = dir * (steer ?? Math.min(1, s.t.drift.tightChargeThreshold + 0.05));
    return true;
  });
}

export function autopilotRun(): Run {
  const bot = createBot();
  const run: Run = {
    label: 'Autopilot', result: 'driving', done: false,
    step: (k, s) => bot.drive(k, s.world),
  };
  return run;
}

/** Try a few bends and steer amounts off-screen and keep the one that charges longest on the road. */
export function planDrift(kart: KartState, s: KartSession, layout: GreyboxLayout) {
  const t = s.t;
  const speed = baseTopSpeed(kart, t) * 0.95;
  const tight = Math.min(1, t.drift.tightChargeThreshold + 0.03);
  const span = 70;
  let best = { pose: layout.spawns[0] ?? kart.lastSafe, dir: 1 as 1 | -1, steer: tight, speed, score: -1 };
  for (const c of findStretches(layout, span, true, 8)) {
    const want = (Math.abs(c.turn) / span) * speed;
    const lo = driftYawRate(0, t) * kart.cls.yawScale;
    const hi = driftYawRate(1, t) * kart.cls.yawScale;
    const fit = clamp1((want - lo) / Math.max(1e-3, hi - lo));
    for (const steer of new Set([tight, Math.max(tight, fit), fit])) {
      if (steer < tight && best.score >= 150) continue;
      const k = cloneKart(kart);
      k.boostTime = 0;
      k.stallTime = 0;
      placeKart(k, c.pose, speed);
      const run = driftRun(c.dir, steer, 5);
      let held = 0, tier = 0;
      for (let i = 0; i < 700; i++) {
        const inp = run.step(k, s);
        if (!inp || (!inp.drift && i > 20)) break;
        stepKart(k, inp, s.world, [], t);
        held = Math.max(held, k.driftDir ? k.driftTime : 0);
        if (k.driftDir) tier = k.driftLevel;
      }
      const score = tier * 100 + (steer >= tight ? 50 : 0) + held;
      if (score > best.score) best = { pose: c.pose, dir: c.dir, steer, speed, score };
      if (tier >= Math.min(3, t.drift.chargeThresholds.length)) return best;
    }
  }
  return best;
}

/** Owns the stage driver override while a scripted run is active. */
export class RunController {
  current: Run | null = null;

  constructor(private readonly stage: GreyboxStage, private readonly onDone: (run: Run) => void = () => {}) {}

  start(kind: RunKind): Run {
    this.stop();
    const st = this.stage;
    st.setPaused?.(false);
    const layout = st.track.layout;
    let run: Run;
    if (kind === 'accel') {
      st.teleport(findStretches(layout, 150, false)[0].pose, 0);
      run = accelRun();
    } else if (kind === 'drift') {
      const kart = st.session.karts.find((k) => k.id === st.view.id) ?? st.view;
      const plan = planDrift(kart, st.session, layout);
      st.teleport(plan.pose, plan.speed);
      run = driftRun(plan.dir, plan.steer);
    } else run = autopilotRun();
    this.current = run;
    st.setDriver((k, s) => {
      const inp = run.step(k, s);
      if (inp) return inp;
      if (this.current === run) {
        this.current = null;
        st.setDriver(null);
        this.onDone(run);
      }
      return neutralInput();
    });
    return run;
  }

  stop(): void {
    if (!this.current) return;
    this.current = null;
    this.stage.setDriver(null);
  }
}
