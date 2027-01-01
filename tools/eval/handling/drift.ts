/** Hop, drift entry, charge tiers, drift boosts and drift geometry. */
import { wrapAngle } from '../../../src/core/math';
import { bar, bisect, observeBoost, unsupported, xZone, yZone, type BoostObs, type Ctx, type Scenario } from './context';
import type { Series, Zone } from './model';
import { DEG, DT, GAS, clamp, curve, holdSpeed, localPath, thin, turnOf, type Rig } from './rig';
import type { Pt } from './targets';

const TIER_COLORS = [0, 3, 4];

/** Press drift with steer and wait for it to engage. Returns seconds taken or null. */
function enterDrift(r: Rig, dir = 1, max = 1.5, gas = () => 1) {
  return r.until(() => r.drifting, max, () => ({ throttle: gas(), steer: dir, drift: true }));
}

/** The engaged direction, +1 left. Trusts motion over a missing `dir` field. */
function driftDir(r: Rig, asked: number) { return r.k.drift.dir ? Math.sign(r.k.drift.dir) : Math.sign(asked); }

function drifting(c: Ctx, asked = 1) {
  const r = c.cruise();
  const t = enterDrift(r, asked);
  if (t === null) unsupported('holding drift while steering does not start a drift');
  return { r, dir: driftDir(r, asked), delay: t };
}

const drifted = (dir: number, bias: number) => ({ throttle: 1, steer: dir * bias, drift: true });

/** Suppresses one-tick heading snaps for display. */
const median3 = (p: Pt[]): Pt[] => p.map(([t, v], i) => [t, i && i < p.length - 1 ? [p[i - 1][1], v, p[i + 1][1]].sort((a, b) => a - b)[1] : v]);

const hop: Scenario = {
  id: 'hop', title: 'Hop and drift entry',
  run(c) {
    const r = c.cruise(), t0 = r.t, y0 = r.clearance;
    const lift: Pt[] = [[0, 0]];
    let tUp = -1, tDown = -1, high = 0;
    for (let i = 0; i < 180; i++) {
      r.step({ throttle: 1, drift: i < 4 });
      const h = r.clearance - y0, up = !!r.k.drift?.hopping || r.air || h > 0.005;
      const t = (i + 1) * DT;
      lift.push([t, h]);
      if (up && tUp < 0) tUp = t - DT;
      if (tUp >= 0 && tDown < 0) { if (up) high = Math.max(high, h); else tDown = t - DT; }
    }
    const hopped = tUp >= 0;
    if (hopped) {
      c.m('hop.airtime', 'Hop airtime', 's', tDown < 0 ? 1.5 : tDown - tUp, tDown < 0 ? { bound: '>' } : {});
      if (high > 0.01) c.m('hop.height', 'Hop height', 'm', high);
      else c.skip('hop.height', 'Hop height', 'm', 'hop height is not exposed in KartState.pos');
    } else {
      const why = r.since(t0, 'hop').length ? 'only a hop event, no measurable hop' : 'the drift button does not hop';
      c.skip('hop.airtime', 'Hop airtime', 's', why);
      c.skip('hop.height', 'Hop height', 'm', why);
    }

    const probe = c.cruise();
    const tp = probe.t, yaw: Pt[] = [];
    let prev = probe.k.heading;
    const track = () => {
      const h = probe.k.heading;
      yaw.push([probe.t - tp, (wrapAngle(h - prev) / DT) * DEG]); prev = h;
    };
    const delay = probe.until(() => probe.drifting, 1.5, drifted(1, 1), track);
    if (delay === null) {
      if (!hopped) unsupported('the drift button neither hops nor drifts');
      c.skip('drift.entryMinSpeed', 'Minimum drift entry speed', 'fraction', 'drifting does not engage');
    } else {
      probe.run(1, drifted(1, 1), track);
      c.info('drift.entryDelay', 'Delay from press to drift', 's', delay);
      entryLimits(c);
    }
    if (hopped && high > 0.01) c.chart({ id: 'arc', title: 'Hop arc', x: 'Time since press (s)', y: 'Height (m)', yZero: true, xRange: [0, 0.8],
      zones: [...yZone(c.T.band('hop.height')), ...xZone(c.T.band('hop.airtime'))], series: [{ name: 'Hop', pts: lift.filter((p) => p[0] <= 0.85) }] });
    if (delay !== null) {
      c.chart({ id: 'entry', title: 'Drift entry yaw response', x: 'Time since press (s)', y: 'Yaw rate (deg/s)', yZero: true,
        zones: yZone(c.T.band('drift.innerYawRate')).map((z) => ({ ...z, x0: delay })),
        series: [{ name: `Yaw rate (drift after ${delay.toFixed(2)} s)`, pts: thin(median3(yaw)) }] });
    }
  },
};

function entryLimits(c: Ctx) {
  const tryAt = (f: number) => {
    const r = c.rig(), v = f * c.top;
    r.run(0.1, GAS); r.calibrate();
    r.until(() => r.v >= v, 10, GAS);
    const gas = () => (r.v < v ? 1 : 0);
    r.run(0.3, holdSpeed(v));
    return enterDrift(r, 1, 1, gas) !== null;
  };
  if (tryAt(0.1)) c.m('drift.entryMinSpeed', 'Minimum drift entry speed', 'fraction', 0.1, { bound: '<' });
  else c.m('drift.entryMinSpeed', 'Minimum drift entry speed', 'fraction', bisect(0.1, 0.98, 7, tryAt));

  // Coast out of a drift and note the speed at which it drops.
  const { r, dir } = drifting(c);
  r.run(0.2, drifted(dir, 0));
  let last = r.v;
  const gone = r.until(() => { if (r.drifting) last = r.v; return !r.drifting; }, 20, { steer: 0, drift: true });
  if (gone === null) c.m('drift.holdMinSpeed', 'Speed at which drift drops out', 'fraction', r.v / c.top, { bound: '<' });
  else c.m('drift.holdMinSpeed', 'Speed at which drift drops out', 'fraction', last / c.top);
  const back = drifting(c, -1);
  back.r.run(0.6, drifted(-1, 1));
  const rec = back.r.recorder(); back.r.run(0.5, drifted(-1, 1), rec);
  c.info('drift.rightYawRate', 'Right-hand drift yaw rate', 'deg/s', turnOf(rec.s).deg);
}

/** Seconds to the first charge tier at a given inward bias, or null. */
function timeToTier1(c: Ctx, bias: number, max: number) {
  const { r, dir } = drifting(c);
  // Enter fully inward only long enough to engage, then approach from neutral so hysteresis can't bias the result.
  r.step(drifted(dir, 0));
  const t = r.until(() => r.k.drift.level >= 1 || !r.drifting, max, drifted(dir, bias));
  return t !== null && r.k.drift.level >= 1 ? t + DT : null;
}

const charge: Scenario = {
  id: 'charge', title: 'Drift charge and tier boosts',
  run(c) {
    const tiers = 3;
    const { r, dir } = drifting(c);
    const times: number[] = [];
    const steps: Pt[] = [[0, 0]];
    const span = Math.max(5, c.T.val('boost.chargeTime', 2.75, 2) + 2.5);
    const t0 = r.t;
    const reached = (lv: number, t: number) => { while (lv > times.length && times.length < tiers) { steps.push([t, times.length], [t, times.length + 1]); times.push(t); } };
    r.run(span, drifted(dir, 1), () => {
      reached(r.k.drift.level ?? 0, r.t - t0);
      if (times.length < tiers) for (const e of r.events.slice(-3)) if (e.type === 'driftLevel' && e.t >= t0) reached(e.level, e.t - t0);
    });
    steps.push([span, times.length]);
    if (!times.length) unsupported('drift never reaches a charge tier');
    c.info('boost.tiers', 'Charge tiers reached', 'count', times.length);

    const boosts: Series[] = [], cz: Zone[] = [];
    for (let i = 0; i < tiers; i++) cz.push(...xZone(c.T.band('boost.chargeTime', i)));
    const timing = { t: [] as Pt[], d: [] as Pt[] };
    let shape: BoostObs | null = null, shapeTier = 0;
    for (let i = 0; i < tiers; i++) {
      const n = i + 1;
      const L = { ch: `Tier ${n} charge time`, du: `Tier ${n} boost duration`, mu: `Tier ${n} boost multiplier` };
      if (i >= times.length) {
        const miss = { i, note: 'tier never reached' };
        c.m('boost.chargeTime', L.ch, 's', null, miss); c.m('boost.duration', L.du, 's', null, miss); c.m('boost.multiplier', L.mu, 'x', null, miss);
        continue;
      }
      c.m('boost.chargeTime', L.ch, 's', times[i], { i });
      timing.t.push([n, times[i]]);
      const q = drifting(c).r;
      q.until(() => (q.k.drift.level ?? 0) >= n || (!(q.k.drift.level > 0) && q.events.some((e) => e.type === 'driftLevel' && e.level >= n)), times[i] + DT, drifted(dir, 1));
      const tr = q.t, v = q.v;
      q.step(GAS);
      const obs = observeBoost(q, c.top, { t0: tr, early: q.boosting ? 1 : 0, wait: 0.3 });
      if (!obs) {
        c.m('boost.duration', L.du, 's', 0, { i, note: 'no boost on release' });
        c.skip('boost.multiplier', L.mu, 'x', 'no boost on release', i);
        continue;
      }
      c.m('boost.duration', L.du, 's', obs.duration, { i });
      c.m('boost.multiplier', L.mu, 'x', obs.peak, { i });
      timing.d.push([n, obs.duration]);
      shape = obs; shapeTier = n;
      boosts.push({ name: `Tier ${n}`, color: TIER_COLORS[i], pts: [[-0.4, v / c.top], [0, v / c.top], ...curve(obs.samples, (s) => s.t, (s) => s.speed / c.top)] });
    }

    // Charge rate outside the fast zone, and where the fast zone starts.
    const fast = timeToTier1(c, 1, times[0] + 0.5) ?? times[0];
    const limit = fast * 6 + 0.5;
    const slow = timeToTier1(c, 0, limit);
    if (slow === null) c.m('boost.slowChargeScale', 'Charge rate with neutral stick', 'x', fast / limit, { bound: '<' });
    else {
      c.m('boost.slowChargeScale', 'Charge rate with neutral stick', 'x', fast / slow);
      if (slow > fast * 1.1) {
        // 90% of the way from the slow to the fast charge rate.
        const mid = 1 / (1 / slow + 0.9 * (1 / fast - 1 / slow)) + 0.5 * DT;
        const isFast = (b: number) => timeToTier1(c, b, mid) !== null;
        c.m('boost.fastChargeStickThreshold', 'Stick needed for fast charging', 'stick', bisect(0, 1, 8, isFast), { note: 'lowest stick 90% of the way from slow to fast charging' });
      } else c.skip('boost.fastChargeStickThreshold', 'Stick needed for fast charging', 'stick', 'charge rate does not depend on stick');
    }
    if (shape) {
      if (shape.rampUp !== null) c.m('boost.rampUpTime', `Boost ramp-up (tier ${shapeTier})`, 's', shape.rampUp);
      c.m('boost.decayTime', `Boost decay (tier ${shapeTier})`, 's', shape.decay ?? 2, shape.decay === null ? { bound: '>' } : {});
    }

    c.chart({ id: 'tiers', title: 'Drift charge tiers', x: 'Time drifting (s)', y: 'Charge tier', xRange: [0, Math.max(3.5, times[times.length - 1] + 0.6)], yRange: [0, 3.4], yStep: 1, zones: cz,
      series: [{ name: 'Full stick inward', pts: steps }] });
    c.chart({ id: 'boost', title: 'Drift boost per tier', x: 'Time since release (s)', y: 'Speed / top speed',
      zones: [...yZone(c.T.band('boost.multiplier', Math.max(0, shapeTier - 1))), ...[0, 1, 2].flatMap((i) => xZone(c.T.band('boost.duration', i)))],
      series: boosts, empty: boosts.length ? undefined : 'No boost granted on release' });
    c.chart({ id: 'summary', title: 'Charge and boost timing per tier', x: 'Tier', y: 'Time (s)', xRange: [0.5, 3.5], xTicks: [1, 2, 3], yZero: true,
      bars: [0, 1, 2].flatMap((i) => [...bar(i + 0.92, c.T.band('boost.chargeTime', i)), ...bar(i + 1.08, c.T.band('boost.duration', i))]),
      series: [{ name: 'Charge time', pts: timing.t.map(([x, y]) => [x - 0.08, y]), markers: true }, { name: 'Boost duration', pts: timing.d.map(([x, y]) => [x + 0.08, y]), markers: true }] });
  },
};

const NAMES: Record<string, [string, string, number]> = { '-1': ['outer', 'Counter steer', 0], '0': ['neutral', 'Neutral stick', 1], '1': ['inner', 'Full inward stick', 2] };

const drift: Scenario = {
  id: 'drift', title: 'Drift geometry',
  run(c) {
    const measure = (bias: number) => {
      const { r, dir } = drifting(c);
      r.run(0.9, drifted(dir, bias));
      const rec = r.recorder();
      let body = 0, n = 0;
      r.run(0.8, drifted(dir, bias), () => {
        if (!r.drifting) return;
        rec(); n++;
        const { vel, heading, drift: d } = r.k;
        const slip = Math.hypot(vel.x, vel.z) > 1 ? wrapAngle(heading - Math.atan2(-vel.x, -vel.z)) : 0;
        body += (d.angle || slip) * dir;
      });
      if (n < 30) return null;
      const t = turnOf(rec.s);
      return { deg: t.deg * dir, radius: t.radius, body: (body / n) * DEG, speed: t.speed, dir };
    };
    drifting(c);
    const yaw: Pt[] = [], rad: Pt[] = [], body: Pt[] = [];
    const res = new Map<number, NonNullable<ReturnType<typeof measure>>>();
    for (const b of [1, 0.75, 0.5, 0.25, 0, -0.25, -0.5, -0.75, -1]) {
      const m = measure(b);
      if (!m) continue;
      res.set(b, m);
      yaw.unshift([b, m.deg]); body.unshift([b, m.body]);
      if (m.radius < 1000) rad.unshift([b, m.radius]);
    }
    if (!res.size) unsupported('drift ends before it settles');
    const hasBody = body.some((p) => Math.abs(p[1]) > 0.1);
    for (const b of [1, 0, -1]) {
      const [k, label, i] = NAMES[b], m = res.get(b);
      const lost = { note: 'drift ended at this stick position' };
      c.m(`drift.${k}YawRate`, `${label}: yaw rate`, 'deg/s', m?.deg ?? null, m ? {} : lost);
      c.m(`drift.${k}Radius`, `${label}: radius`, 'm', m?.radius ?? null, m ? {} : lost);
      if (hasBody) c.m('drift.bodyAngle', `${label}: body slip angle`, 'deg', m?.body ?? null, { i });
    }
    if (!hasBody) c.skip('drift.bodyAngle', 'Body slip angle', 'deg', 'no slip angle exposed in drift.angle or vel vs heading', 2);
    const inner = res.get(1), outer = res.get(-1);
    const soft = clamp(c.T.val('boost.fastChargeStickThreshold', 0.65), 0, 1), sm = measure(soft);
    if (sm && !res.has(soft)) { yaw.push([soft, sm.deg]); yaw.sort((a, b) => a[0] - b[0]); rad.push([soft, sm.radius]); rad.sort((a, b) => a[0] - b[0]); }
    c.m('drift.softYawRate', `Fast-charge edge (${soft}): yaw rate`, 'deg/s', sm?.deg ?? null);
    c.m('drift.softRadius', `Fast-charge edge (${soft}): radius`, 'm', sm?.radius ?? null);
    if (inner) {
      c.m('drift.speedLossInner', 'Speed lost in a full inward drift', 'fraction', 1 - inner.speed / c.top);
      c.info('drift.secondsPer360', 'Full inward circle time', 's', inner.deg > 0 ? 360 / inner.deg : null);
    }
    const q = drifting(c);
    q.r.run(0.4, drifted(q.dir, 0));
    const v0 = q.r.v; let v1 = v0, tb = 0; const tq = q.r.t;
    q.r.until(() => { if (!q.r.drifting) return true; v1 = q.r.v; tb = q.r.t - tq; return tb >= 0.4; }, 0.5, { throttle: 1, brake: 1, drift: true });
    if (tb > 0.1) c.m('brake.driftBrakeDecel', 'Deceleration when braking mid-drift', 'm/s2', (v0 - v1) / tb);
    else c.skip('brake.driftBrakeDecel', 'Deceleration when braking mid-drift', 'm/s2', 'braking ends the drift');
    if (outer && outer.deg < 0) c.note('Counter steering reverses the turn during a drift.');

    const keys = [1, 0, -1] as const;
    const range: [number, number] = [-1.1, 1.1];
    const x = 'Stick relative to drift (+ = inward)';
    c.chart({ id: 'yaw', title: 'Drift yaw rate vs stick', x, y: 'Yaw rate (deg/s)', yZero: true, xRange: range,
      bars: [...keys.flatMap((b) => bar(b, c.T.band(`drift.${NAMES[b][0]}YawRate`))), ...bar(soft, c.T.band('drift.softYawRate'))], series: [{ name: 'Yaw rate', pts: yaw, markers: true, color: 2 }] });
    c.chart({ id: 'radius', title: 'Drift radius vs stick', x, y: 'Radius (m)', yZero: true, xRange: range,
      bars: [...keys.flatMap((b) => bar(b, c.T.band(`drift.${NAMES[b][0]}Radius`))), ...bar(soft, c.T.band('drift.softRadius'))], series: [{ name: 'Radius', pts: rad, markers: true, color: 2 }] });
    const series: Series[] = keys.filter((b) => res.has(b)).map((b) => {
      const { r, dir } = drifting(c);
      const drv = drifted(dir, b);
      r.run(0.6, drv);
      const rec = r.recorder(); r.run(2.5, drv, rec);
      return { name: NAMES[b][1], pts: localPath(rec.s), color: { 1: 1, 0: 0, '-1': 2 }[b] };
    });
    c.chart({ id: 'path', title: 'Drift paths over 2.5 s', x: 'Left (−) / right (+) (m)', y: 'Forward (m)', equal: true, series });
  },
};

export const driftScenarios = [hop, charge, drift];
