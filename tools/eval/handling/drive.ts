/** Acceleration, stopping and grip turning. */
import type { InputFrame } from '../../../src/sim/types';
import { wrapAngle } from '../../../src/core/math';
import { bar, settle, unsupported, xZone, yZone, type Scenario } from './context';
import type { Chart } from './model';
import { DT, GAS, clamp, curve, holdSpeed, interp, localPath, thin, turnOf, type Rig } from './rig';
import type { Pt } from './targets';

const time = (s: { t: number }) => s.t;
const speed = (s: { speed: number }) => s.speed;

function accelTrace(r: Rig, span: number): Pt[] {
  const pts: Pt[] = [[0, r.v]];
  const vel: Pt[] = [[0, Math.hypot(r.k.vel.x, r.k.vel.z)]];
  r.run(span, GAS, () => { const t = pts.length * DT; pts.push([t, r.v]); vel.push([t, Math.hypot(r.k.vel.x, r.k.vel.z)]); });
  return pts[pts.length - 1][1] !== 0 ? pts : vel;
}

const accel: Scenario = {
  id: 'accel', title: 'Acceleration',
  run(c) {
    const top = c.top;
    const span = Math.max(8, Math.ceil(c.suite.base.settle + 1));
    const r = c.rig(); r.run(0.25);
    const pts = accelTrace(r, span);
    const tAt = (f: number) => {
      const i = pts.findIndex((p) => p[1] >= top * f);
      if (i <= 0) return i;
      const [a, b] = pts[i - 1], [d, e] = pts[i];
      return a + ((d - a) * (top * f - b)) / (e - b);
    };
    let peak = 0, dist = 0;
    const w = 12;
    for (let i = w; i < pts.length; i++) peak = Math.max(peak, (pts[i][1] - pts[i - w][1]) / (w * DT));
    for (let i = 1; i <= 600; i++) dist += pts[i][1] * DT;
    c.m('speed.top', 'Top speed', 'm/s', top);
    c.m('accel.t50', 'Time to 50% of top speed', 's', tAt(0.5));
    c.m('accel.t90', 'Time to 90% of top speed', 's', tAt(0.9));
    c.m('accel.maxAccel', 'Peak acceleration', 'm/s2', peak);
    c.m('accel.timeLost', 'Time lost reaching top speed', 's', pts.slice(1).reduce((a, p) => a + Math.max(0, 1 - p[1] / top) * DT, 0));
    c.info('accel.dist5s', 'Distance covered in 5 s', 'm', dist);
    const nominal = r.sim.controller.topSpeed?.(r.k, r.sim);
    if (typeof nominal === 'number') c.info('speed.reported', 'Top speed reported by controller', 'm/s', nominal);

    const vt = c.T.val('speed.top', top), tc = c.T.curve('accel.curve');
    let band: Chart['band'];
    if (tc) {
      const err = Math.max(...tc.pts.map(([t, f]) => Math.abs(interp(pts, t) / top - f)));
      c.m('accel.curve', 'Largest deviation from target curve', 'fraction', err, { band: { target: 0, lo: 0, hi: tc.tol, confidence: tc.confidence } });
      const map = (o: number): Pt[] => tc.pts.map(([t, f]) => [t, clamp(f + o, 0, 1.05) * vt]);
      band = { lo: map(-tc.tol), hi: map(tc.tol), mid: map(0) };
    }
    c.chart({ id: 'speed', title: 'Acceleration from rest', x: 'Time (s)', y: 'Speed (m/s)', yZero: true, zones: yZone(c.T.band('speed.top')), band,
      series: [{ name: 'Full throttle', pts: thin(pts) }] });
  },
};

const brake: Scenario = {
  id: 'brake', title: 'Braking and coasting',
  run(c) {
    const stop = c.top * 0.01;
    const stopRun = (input: Partial<InputFrame>, max: number) => {
      const r = c.cruise(), v = r.v, rec = r.recorder();
      const t = r.until(() => r.v <= stop, max, input, rec);
      return { r, v, t, rec };
    };
    const b = stopRun({ brake: 1 }, 10), co = stopRun({}, 25);
    if (b.t === null) c.m('brake.brakeTimeToStop', 'Braking time to stop', 's', 10, { bound: '>' });
    else {
      c.m('brake.brakeTimeToStop', 'Braking time to stop', 's', b.t);
      c.info('brake.distance', 'Braking distance', 'm', b.r.d - b.rec.s[0].d);
    }
    if (co.t === null) c.m('brake.coastTimeToStop', 'Coasting time to stop', 's', 25, { bound: '>' });
    else c.m('brake.coastTimeToStop', 'Coasting time to stop', 's', co.t);
    if (b.t !== null) {
      settle(b.r, { brake: 1 }, b.rec, 10, 3);
      if (b.r.v < -0.3) c.m('brake.reverseTop', 'Reverse top speed', 'fraction', -b.r.v / c.top);
      else c.skip('brake.reverseTop', 'Reverse top speed', 'fraction', 'holding brake does not reverse');
    }
    const end = Math.max(7, Math.min(14, (co.t ?? 12) + 1));
    c.chart({ id: 'stop', title: 'Braking and coasting', x: 'Time (s)', y: 'Speed (m/s)', xRange: [0, end],
      zones: [...xZone(c.T.band('brake.brakeTimeToStop')), ...xZone(c.T.band('brake.coastTimeToStop'))],
      series: [{ name: 'Brake', pts: curve(b.rec.s, time, speed), color: 1 }, { name: 'Coast', pts: curve(co.rec.s, time, speed), color: 0 }] });
  },
};

const turn: Scenario = {
  id: 'turn', title: 'Grip turning',
  run(c) {
    const hold = (steer: number) => {
      const r = c.cruise();
      const rec = r.recorder();
      r.run(2.5, { ...GAS, steer }, rec);
      return { s: rec.s, t: turnOf(rec.s.slice(180)), r };
    };
    const full = hold(1);
    if (Math.abs(full.t.deg) < 1) unsupported('steering does not turn the kart');
    c.m('turn.gripYawRate', 'Full-stick yaw rate', 'deg/s', full.t.deg, { note: full.t.deg < 0 ? 'positive steer turned right' : undefined });
    c.m('turn.gripRadius', 'Full-stick turn radius', 'm', full.t.radius);
    c.m('turn.speedLossAtFullStick', 'Speed lost at full stick', 'fraction', 1 - full.r.v / c.top);
    const right = hold(-1);
    c.info('turn.asymmetry', 'Left/right yaw difference', 'deg/s', full.t.deg + right.t.deg);

    // Time to reach 63% of the settled yaw rate after a step input.
    const rates = full.s.slice(1).map((s, i) => Math.abs(wrapAngle(s.heading - full.s[i].heading)) / DT / Math.abs(full.t.yaw));
    const idx = Math.max(0, rates.findIndex((q) => q >= 0.632));
    const was = idx > 0 ? rates[idx - 1] : 0;
    c.m('turn.steerResponseTime', 'Steering response (63% of yaw rate)', 's', (idx + (idx > 0 ? (0.632 - was) / (rates[idx] - was) : 0)) * DT);

    const halfTop = hold(0.5);
    const yawStick: Pt[] = [], radStick: Pt[] = [];
    for (const st of [-1, -0.75, -0.5, -0.25, -0.1, 0, 0.1, 0.25, 0.5, 0.75, 1]) {
      const t = st === 1 ? full.t : st === -1 ? right.t : st === 0.5 ? halfTop.t : st === 0 ? { deg: 0, radius: Infinity } : hold(st).t;
      yawStick.push([st, t.deg]);
      if (st >= 0.25 && t.radius < 1000) radStick.push([st, t.radius]);
    }
    const yb = c.T.band('turn.gripYawRate');
    const mirror = yb && { ...yb, target: -yb.target, lo: -yb.hi, hi: -yb.lo };
    c.chart({ id: 'stick', title: 'Grip yaw rate vs stick', x: 'Steer (+ = left)', y: 'Yaw rate (deg/s)', xRange: [-1.1, 1.1],
      bars: [...bar(1, yb), ...bar(-1, mirror)], series: [{ name: 'At top speed', pts: yawStick, markers: true }] });
    c.chart({ id: 'radius', title: 'Grip turn radius vs stick', x: 'Steer', y: 'Turn radius (m)', yZero: true,
      bars: bar(1, c.T.band('turn.gripRadius')), series: [{ name: 'At top speed', pts: radStick, markers: true }] });

    const yawSpeed: Pt[] = [], radSpeed: Pt[] = [];
    const half: Pt[] = [];
    const atSpeed = (v: number, steer: number) => {
      const r = c.rig(); r.run(0.2, GAS); r.calibrate();
      r.until(() => r.v >= v, 10, GAS);
      r.run(0.8, holdSpeed(v, { steer }));
      const rec = r.recorder(); r.run(1.2, holdSpeed(v, { steer }), rec);
      return turnOf(rec.s);
    };
    for (const f of [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
      const a = atSpeed(f * c.top, 1), h = atSpeed(f * c.top, 0.5);
      yawSpeed.push([a.speed, a.deg]); radSpeed.push([a.speed, a.radius]); half.push([h.speed, h.deg]);
    }
    yawSpeed.push([full.t.speed, full.t.deg]); radSpeed.push([full.t.speed, full.t.radius]); half.push([halfTop.t.speed, halfTop.t.deg]);
    c.info('turn.minRadius', 'Tightest measured turn radius', 'm', Math.min(...radSpeed.map((p) => p[1])), 'from 5% of top speed up');
    const tc = c.T.curve('turn.gripYawBySpeed');
    let band: Chart['band'];
    if (tc) {
      const err = Math.max(...yawSpeed.slice(0, -1).map(([v, y]) => Math.abs(y - interp(tc.pts, v / c.top))));
      c.m('turn.gripYawBySpeed', 'Largest deviation from yaw-vs-speed curve', 'deg/s', err, { band: { target: 0, lo: 0, hi: tc.tol, confidence: tc.confidence } });
      const map = (o: number): Pt[] => tc.pts.map(([f, y]) => [f * c.top, Math.max(0, y + o)]);
      band = { lo: map(-tc.tol), hi: map(tc.tol), mid: map(0) };
    }
    c.chart({ id: 'speed', title: 'Grip yaw rate vs speed', x: 'Speed (m/s)', y: 'Yaw rate (deg/s)', yZero: true, band,
      zones: band ? [] : yZone(yb).map((z) => ({ ...z, x0: c.top * 0.9 })),
      series: [{ name: 'Full stick', pts: yawSpeed, markers: true }, { name: 'Half stick', pts: half, markers: true }] });
    const path = c.cruise(), rec = path.recorder();
    path.run(clamp((1.5 * Math.PI) / Math.abs(full.t.yaw), 1, 8), { throttle: 1, steer: 1 }, rec);
    const rt = c.T.val('turn.gripRadius', full.t.radius);
    const ideal: Pt[] = Array.from({ length: 60 }, (_, i) => { const a = (i / 59) * 1.5 * Math.PI; return [-rt * (1 - Math.cos(a)), rt * Math.sin(a)]; });
    c.chart({ id: 'path', title: 'Full-left path from above', x: 'Left (−) / right (+) (m)', y: 'Forward (m)', equal: true,
      series: [{ name: 'Measured', pts: localPath(rec.s) }, { name: 'Target arc', pts: ideal, color: 'target', dashed: true }] });
  },
};

export const driveScenarios = [accel, brake, turn];
