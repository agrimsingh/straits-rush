/** Jumps, air control, tricks, start boosts and slipstream. */
import { wrapAngle } from '../../../src/core/math';
import { discoverHooks } from '../../../src/sim/registry';
import type { StepHooks } from '../../../src/sim/sim';
import type { InputFrame } from '../../../src/sim/types';
import type { Strip } from './bench';
import { bisect, observeBoost, unsupported, xZone, yZone, type Ctx, type Scenario } from './context';
import type { Series } from './model';
import { DEG, DT, GAS, Rig, curve, localPath, thin, ticks, turnOf, type Sample } from './rig';
import type { Pt } from './targets';

const rel = (p: Sample) => p.t;
const flying = (r: Rig) => r.air || r.clearance > 0.3;

/** Least-squares gravity from a stretch of heights: y = a + b t - g t^2 / 2, via the normal equations on centred data. */
export function fitGravity(s: { t: number; y: number }[]): number | null {
  const n = s.length;
  if (n < 10) return null;
  const mt = s.reduce((a, p) => a + p.t, 0) / n;
  // Evenly spaced samples: the linear term drops out around the mean.
  let s2 = 0, s4 = 0, sy = 0, sty = 0;
  for (const p of s) { const u = p.t - mt, u2 = u * u; s2 += u2; s4 += u2 * u2; sy += p.y; sty += u2 * p.y; }
  const den = n * s4 - s2 * s2;
  return den > 0 ? -2 * ((n * sty - s2 * sy) / den) : null;
}

/** Path curvature in the air: uses displacement when the kart is moving, so body-only rotation doesn't count. */
function pathYaw(s: Sample[]) {
  const dirAt = (i: number) => Math.atan2(-(s[i + 4].x - s[i].x), -(s[i + 4].z - s[i].z));
  const last = s.length - 5;
  return last > 0 ? (wrapAngle(dirAt(last) - dirAt(0)) / (s[last].t - s[0].t)) * DEG : 0;
}

interface Flight { r: Rig; s: Sample[]; air: Sample[]; takeoff: number; d: number; landed: boolean }

/** Drive over a feature, applying steer and pitch only once airborne. */
function fly(c: Ctx, strips: (d: number) => Strip[], o: { steer?: number; pitch?: number } = {}): Flight | null {
  const { r, d } = c.approach(strips);
  r.until(() => r.d >= d - c.top * 0.6, 10, GAS);
  const rec = r.recorder();
  let n = 0, started = false;
  const input = (): Partial<InputFrame> => { n++; return started ? { throttle: 1, steer: o.steer ?? 0, pitch: o.pitch ?? 0 } : GAS; };
  const up = r.until(() => flying(r), 3, input, rec);
  if (up === null) return null;
  started = true;
  const takeoff = n, i0 = rec.s.length - 1;
  const landed = r.until(() => !flying(r), 6, input, rec) !== null;
  const air = rec.s.slice(i0, landed ? -1 : undefined);
  if (landed) r.run(0.3, input, rec);
  return { r, s: rec.s, air, takeoff, d, landed };
}
const airtime = (f: Flight) => f.air.length * DT;

const jump: Scenario = {
  id: 'jump', title: 'Jumps, air control and tricks',
  run(c) {
    const H = 20, LAUNCH = 11;
    const ledge = (d: number): Strip[] => [{ d0: -Infinity, d1: d, y0: H }];
    const ramp = (d: number): Strip[] => [{ d0: d, d1: d + 4, ramp: { launch: LAUNCH } }];
    const kicker = (d: number): Strip[] => [{ d0: d, d1: d + 10, y0: 0, y1: 2.5 }];

    const drop = fly(c, ledge);
    if (drop && airtime(drop) > 0.3) {
      // Middle of the fall avoids the take-off tick, landing and terminal speed.
      const w = drop.air.slice(0, -3).filter((p) => p.t - drop.air[0].t >= 0.1 && p.t - drop.air[0].t <= 0.9);
      c.m('air.gravity', 'Gravity in free fall', 'm/s2', fitGravity(w));
      const end = drop.air[drop.air.length - 1];
      c.info('air.dropSpeed', 'Speed at the end of a 20 m drop', 'fraction', end.speed / c.top);
      const turned = fly(c, ledge, { steer: 1 });
      if (turned && turned.air.length > 40) {
        c.m('air.yawRate', 'Path curvature rate at full stick in air', 'deg/s', pathYaw(turned.air.slice(24, -4)));
        const body = turnOf(turned.air.slice(24)).deg;
        c.info('air.bodyYawRate', 'Heading rate at full stick in air', 'deg/s', body);
        const origin = { ...turned.air[0], heading: turned.s[0].heading };
        c.chart({ id: 'control', title: 'Air control on a 20 m drop', x: 'Left (−) / right (+) (m)', y: 'Forward (m)', equal: true,
          series: [{ name: 'Full steer', pts: localPath([origin, ...turned.air.slice(1)]), color: 2 }, { name: 'No steer', pts: [[0, 0], [0, end.d - drop.air[0].d]], color: 7 }] });
      }
      const dive = fly(c, ledge, { pitch: 1 });
      if (dive) c.info('air.pitchEffect', 'Airtime change holding pitch forward', 's', airtime(dive) - airtime(drop));
    } else c.skip('air.gravity', 'Gravity in free fall', 'm/s2', 'driving off a ledge gives no measurable fall');

    const hop = fly(c, ramp);
    const series: Series[] = [];
    const arc = (name: string, f: Flight, color: number, len: number) => {
      series.push({ name, color, pts: curve(f.s, (p) => p.d - f.d - len, (p) => p.y - f.s[0].y) });
    };
    if (hop) {
      arc('11 m/s launch', hop, 0, 4);
      c.m('air.hangTimeTypical', 'Airtime from an 11 m/s launch', 's', airtime(hop));
      c.info('air.jumpHeight', 'Apex height', 'm', Math.max(...hop.air.map((p) => p.y)) - hop.s[0].y);
      c.info('air.jumpLength', 'Jump length', 'm', hop.air[hop.air.length - 1].d - hop.air[0].d);
    } else c.skip('air.hangTimeTypical', 'Airtime from an 11 m/s launch', 's', 'a launch ramp does not lift the kart');
    const kick = fly(c, kicker);
    if (kick) { arc('Plain 14° kicker', kick, 7, 10); c.info('air.kickerAirtime', 'Airtime off an unflagged 2.5 m kicker', 's', airtime(kick)); }
    if (!hop && !(drop && airtime(drop) > 0.3) && !kick) unsupported('the kart never becomes airborne');

    if (hop) {
      // Controllers differ on whether the trick press belongs before or after the lip.
      let tricked: Sample[] | null = null;
      for (const off of [0.04, -0.05, 0.1, -0.12]) {
        const { r, d } = c.approach(ramp);
        r.until(() => r.d >= d - c.top * 0.6, 10, GAS);
        const t0 = r.t, press = hop.takeoff + Math.round(off / DT), rec = r.recorder();
        let n = 0;
        const input = () => { n++; return { throttle: 1, drift: n >= press && n < press + 4 }; };
        const done = () => !!r.k.trick || r.since(t0, 'trick').length > 0 || r.boosting;
        if (r.until(done, press * DT + 0.4, input, rec) === null) continue;
        tricked = rec.s;
        r.until(() => r.boosting || (n > hop.takeoff + 10 && !flying(r)), 6, input, rec);
        const b = observeBoost(r, c.top, { t0, wait: 0.2 });
        if (b) {
          c.m('trick.duration', 'Trick boost duration', 's', b.duration);
          c.m('trick.multiplier', 'Trick boost multiplier', 'x', b.peak);
          c.chart({ id: 'trick', title: 'Trick boost after landing', x: 'Time since boost (s)', y: 'Speed / top speed',
            zones: [...yZone(c.T.band('trick.multiplier')), ...xZone(c.T.band('trick.duration'))], series: [{ name: 'Trick boost', color: 4, pts: curve(b.samples, rel, (p) => p.speed / c.top) }] });
        } else c.m('trick.duration', 'Trick boost duration', 's', 0, { note: 'trick performed but no boost followed' });
        break;
      }
      if (tricked) {
        const d0 = hop.d + 4, y0 = tricked[0].y;
        series.splice(1, 0, { name: 'With trick', color: 4, pts: curve(tricked, (p) => p.d - d0, (p) => p.y - y0) });
      } else c.skip('trick.duration', 'Trick boost duration', 's', 'pressing drift around the lip triggers no trick');
    }
    if (series.length) c.chart({ id: 'arc', title: 'Jump arcs', x: 'Distance past the lip (m)', y: 'Height (m)', yZero: true, series });
    if (hop) c.chart({ id: 'time', title: 'Launch jump over time', x: 'Time since take-off (s)', y: 'Height (m)', yZero: true,
      zones: xZone(c.T.band('air.hangTimeTypical')), series: [{ name: '11 m/s launch', pts: curve(hop.s, (p) => p.t - hop.air[0].t, (p) => p.y - hop.s[0].y) }] });
  },
};

function countdownHook(sec: number): StepHooks {
  return {
    id: 'eval-countdown',
    init(sim) { sim.status.phase = 'countdown'; sim.status.countdown = sec; sim.data.evalCountdown = ticks(sec); },
    preStep(sim) {
      if (sim.status.phase !== 'countdown') return;
      const left = --sim.data.evalCountdown;
      if (left % 120 === 0 && left > 0) sim.emit('countdown', { count: left / 120 });
      sim.status.countdown = left / 120;
      if (left <= 0) { sim.status.phase = 'racing'; sim.status.countdown = 0; sim.emit('raceStart', {}); }
      else for (const k of sim.karts) k.mods.canDrive = false;
    },
  };
}

interface Start { lead: number; boost: number; peak: number; stall: number; score: number; s: Sample[] }

function tryStart(c: Ctx, lead: number, hooks: () => StepHooks[]): Start | null {
  const r = new Rig(c.suite.cfg, {}, { countdown: hooks() });
  const waiting = () => r.sim.status.phase === 'countdown' || r.sim.status.phase === 'intro';
  if (!waiting()) return null;
  const st = r.sim.status;
  // `lead` 0 presses on the tick the race starts.
  const held = r.until(() => !waiting(), 15, () => (st.phase === 'countdown' && st.countdown <= Math.max(lead, DT) + 1e-6 ? GAS : {}));
  if (held === null) return null;
  const t0 = r.t - DT, d0 = r.d;
  const rec = r.recorder(t0);
  let len = 0, moved = -1, peak = 0;
  r.run(3.5, GAS, () => {
    rec();
    if (r.boosting) len += DT;
    peak = Math.max(peak, r.v);
    if (moved < 0 && r.v > 0.2) moved = r.t - t0 - DT;
  });
  const ev = r.since(t0, 'boost').find((e) => e.source !== 'coins');
  if (ev && typeof ev.duration === 'number' && Math.abs(ev.duration - len) < 0.05) len = ev.duration;
  return { lead, boost: len, peak: peak / c.top, stall: moved < 0 ? 3.5 : moved, score: r.d - d0, s: rec.s };
}

const launch: Scenario = {
  id: 'launch', title: 'Start boost',
  run(c) {
    const sources: { name: string; hooks: () => StepHooks[] }[] = [{ name: 'scripted countdown', hooks: () => [...(c.suite.cfg.hooks ?? []), countdownHook(3)] }];
    const race = (c.suite.cfg.raceHooks ?? discoverHooks()).filter((h) => h.slot === 'race');
    if (race.length) sources.push({ name: 'race hook', hooks: () => race });

    for (const src of sources) {
      const cache = new Map<number, Start>();
      let base: Start;
      const at = (lead: number): Start => {
        const key = ticks(lead);
        let v: Start | null | undefined = cache.get(key);
        if (!v) { v = tryStart(c, key * DT, src.hooks); if (!v) throw new Error('countdown did not finish'); cache.set(key, v); }
        return v;
      };
      try { base = at(0); } catch (e) { c.note(`${src.name}: ${(e as Error).message}`); continue; }
      const coarse: Start[] = [];
      for (let l = 0.25; l <= 2.9; l += 0.25) coarse.push(at(l));
      const ref = base;
      const gained = (s: Start) => s.boost > 0 || s.score > ref.score + 1;
      const stalled = (s: Start) => !gained(s) && (s.stall > ref.stall + 0.08 || s.score < ref.score - 1);
      if (!coarse.some((s) => gained(s) || stalled(s)) && base.boost === 0) continue;

      const merit = (s: Start) => (s.boost > 0 ? 1000 + s.boost : s.score);
      let best = coarse.reduce((a, b) => (merit(b) > merit(a) + 1e-6 ? b : a), base);
      const c0 = best.lead;
      for (let i = -5; i <= 5; i++) { const l = c0 + i * 0.05; if (l >= 0 && l <= 2.95) at(Math.round(l * 100) / 100); }
      const all = () => [...cache.values()].sort((a, b) => a.lead - b.lead);
      const top = Math.max(...all().map(merit));
      const plateau = all().filter((s) => merit(s) > top - (top > 1000 ? 0.01 : 0.05));
      best = plateau[Math.floor(plateau.length / 2)];
      const edge = (isA: (s: Start) => boolean, a: number, b: number) => bisect(a, b, 5, (x) => isA(at(x)));

      if (gained(best)) {
        c.m('start.bestPressBeforeGo', 'Best press before GO', 's', best.lead);
        if (best.boost > 0) {
          c.m('start.maxBoostDuration', 'Longest start boost', 's', best.boost);
          c.m('start.multiplier', 'Start boost multiplier (reached)', 'x', best.peak);
        } else c.skip('start.maxBoostDuration', 'Longest start boost', 's', 'launch advantage without exposed boost state');
        const firstGood = all().find(gained)!;
        if (firstGood.lead > 0) c.m('start.latestBoostBeforeGo', 'Latest press that still boosts', 's', edge(gained, firstGood.lead - 0.25, firstGood.lead));
      }
      const st = all().find((s) => s.lead > best.lead && stalled(s));
      if (st) {
        const prev = all().filter((s) => s.lead < st.lead).pop()!;
        c.m('start.stallBeforeGo', 'Pressing earlier than this stalls', 's', edge(stalled, prev.lead, st.lead));
        c.m('start.stallDuration', 'Stall duration', 's', Math.max(st.stall, at(2.75).stall) - base.stall);
      } else c.m('start.stallBeforeGo', 'Pressing earlier than this stalls', 's', 3, { bound: '>', note: 'no stall observed' });
      if (src.name !== sources[0].name) c.note('Measured through the discovered race hook.');

      const pts: Pt[] = all().map((s) => [s.lead, s.boost > 0 ? s.boost : stalled(s) ? -(s.stall - ref.stall) : 0]);
      c.chart({ id: 'window', title: 'Start boost vs press timing', x: 'Press time before GO (s)', y: 'Boost (+) / stall (-) (s)', xRange: [0, 3],
        zones: [...xZone(c.T.band('start.bestPressBeforeGo')), ...yZone(c.T.band('start.maxBoostDuration'))],
        series: [{ name: 'Outcome', pts, color: 2 }] });
      const lines: [string, Start, number][] = [['Best press', best, 2], ['Press at GO', base, 0]];
      const bad = all()[all().length - 1];
      if (stalled(bad)) lines.push(['Too early', bad, 1]);
      c.chart({ id: 'curves', title: 'Launch speed', x: 'Time since GO (s)', y: 'Speed (m/s)', yZero: true,
        series: lines.map(([name, s, color]) => ({ name, color, pts: curve(s.s, rel, (p) => p.speed) })) });
      return;
    }
    unsupported('throttle timing during countdown has no effect');
  },
};

const slipstream: Scenario = {
  id: 'slipstream', title: 'Slipstream',
  run(c) {
    const gap = 6;
    const r = c.rig({ spawns: [[0, 0], [gap, 0]] });
    r.drive(1, GAS);
    const charge: Pt[] = [];
    r.until(() => r.v >= c.top * 0.5, 10, GAS);
    const t0 = r.t;
    let began: number | null = null, fast: number | null = null;
    // Charge is timed from the first sign of drafting, or from 70% speed when nothing reports it.
    const got = r.until(() => {
      const q = r.k.slipstream || 0;
      if (began === null && (q > 0 || r.since(0, 'slipstream').some((e) => e.active))) began = r.t;
      if (fast === null && r.v >= c.top * 0.7) fast = r.t;
      if (!r.boosting) charge.push([r.t - t0, q]);
      return r.boosting;
    }, 14, () => ({ throttle: -r.sim.karts[1].pos.z - r.d < 3.5 ? 0 : 1 }));
    if (got === null) unsupported('following another kart grants no slipstream boost');
    const seen = began as number | null;
    const from = seen ?? (fast as number | null) ?? t0;
    c.m('slipstream.chargeTime', 'Time in the wake before boosting', 's', r.t - from, began === null ? { note: 'timed from 70% of top speed' } : {});
    r.drive(1, { throttle: 1, steer: 1 });
    const b = observeBoost(r, c.top, { t0: r.t - 2 * DT, early: 1 });
    if (b) {
      c.m('slipstream.duration', 'Slipstream boost duration', 's', b.duration);
      c.m('slipstream.multiplier', 'Slipstream boost multiplier', 'x', b.peak);
    }
    if (seen !== null) {
      const sh = seen - t0;
      c.chart({ id: 'charge', title: 'Slipstream charge', x: 'Time in the wake (s)', y: 'Charge', xRange: [-0.5, Math.max(3, charge[charge.length - 1][0] - sh + 0.5)], yRange: [0, 1.1],
        zones: xZone(c.T.band('slipstream.chargeTime')), series: [{ name: 'Charge', pts: thin(charge.map(([t, q]) => [t - sh, q])) }] });
    }
  },
};

export const airScenarios = [jump];
export const raceScenarios = [launch, slipstream];
