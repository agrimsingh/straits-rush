/** Applied boosts, coins, surfaces, hits and walls. */
import { wrapAngle } from '../../../src/core/math';
import { MAX_COINS, type SurfaceType } from '../../../src/sim/types';
import type { Strip } from './bench';
import { bar, observeBoost, settle, unsupported, xZone, yZone, type BoostObs, type Ctx, type Scenario } from './context';
import type { Series } from './model';
import { DEG, DT, GAS, clamp, curve, localPath, turnOf, type Rig, type Sample } from './rig';
import type { Pt } from './targets';

const time = (s: Sample) => s.t;
const rel = (c: Ctx) => (s: Sample) => s.speed / c.top;

const boost: Scenario = {
  id: 'boost', title: 'Item and pad boosts',
  run(c) {
    const series: Series[] = [];
    const canApply = typeof c.rig().sim.controller.applyBoost === 'function';
    const apply = (source: 'item' | 'pad' | 'drift', duration: number) => {
      if (!canApply) return null;
      const r = c.cruise(), t0 = r.t;
      r.boost({ duration, source });
      return observeBoost(r, c.top, { t0, wait: 0.2 });
    };
    const tag = (name: string, color: number, b: NonNullable<ReturnType<typeof apply>>): Series => ({ name, color, pts: [[-0.4, 1], [0, 1], ...curve(b.samples, time, rel(c))] });

    const di = c.T.val('boost.itemDuration', 1.5), dp = c.T.val('boost.padDuration', 1);
    const item = apply('item', di);
    if (item) {
      c.m('boost.itemDuration', `Item boost length (${di} s requested)`, 's', item.duration, { note: 'checks that applyBoost honours the request; the items layer picks the real length' });
      c.m('boost.itemMultiplier', 'Item boost multiplier', 'x', item.peak);
      series.push(tag('Item (applyBoost)', 1, item));
    } else c.skip('boost.itemMultiplier', 'Item boost multiplier', 'x', canApply ? 'applyBoost had no effect on a fresh kart' : 'no applyBoost');

    // A boost pad in the road reveals the controller's own default length.
    // The length that counts is what remains on leaving the pad.
    const { r, d } = c.approach((d0) => [{ d0, d1: d0 + 6, pad: true }]);
    r.until(() => r.d >= d - 3, 10, GAS);
    const t0 = r.t, pre = r.recorder();
    const got = r.until(() => r.boosting || r.v > c.top * 1.01, 1.2, GAS, pre);
    let pad: BoostObs | null = null;
    if (got !== null) {
      const ev = r.since(t0, 'boost')[0], granted = r.k.boost?.duration || 0;
      r.until(() => r.d >= d + 6, 2, GAS, pre);
      pad = observeBoost(r, c.top, { t0, pre: pre.s.slice(0, -1), inferred: true });
      // Controllers that time from entry report the full length this way.
      if (pad && typeof ev?.duration === 'number' && ev.duration > pad.duration && ev.duration - pad.duration < 8 / c.top) pad.duration = ev.duration;
      else if (pad && granted > pad.duration && granted - pad.duration < 8 / c.top) pad.duration = granted;
    }
    const padApplied = apply('pad', dp);
    if (pad) {
      c.m('boost.padDuration', 'Pad boost duration (driven over)', 's', pad.duration);
      c.m('boost.padMultiplier', 'Pad boost multiplier', 'x', pad.peak);
      series.push(tag('Pad (driven over)', 2, pad));
      if (padApplied) c.info('boost.padApplied', 'Pad multiplier via applyBoost', 'x', padApplied.peak);
    } else if (padApplied) {
      c.skip('boost.padDuration', 'Pad boost duration (driven over)', 's', 'driving over a boost pad grants nothing');
      c.m('boost.padMultiplier', 'Pad boost multiplier', 'x', padApplied.peak, { note: 'via applyBoost' });
      series.push(tag('Pad (applyBoost)', 2, padApplied));
    } else {
      c.skip('boost.padMultiplier', 'Pad boost multiplier', 'x', 'no pad boost');
    }
    if (!series.length) unsupported('neither applyBoost nor a boost pad changes speed');

    if (item) {
      const solo = apply('drift', 0.6);
      const q = c.cruise(), tq = q.t;
      q.boost({ duration: di, source: 'item' });
      q.run(0.3, GAS);
      q.boost({ duration: 0.6, source: 'drift', level: 1 });
      const both = observeBoost(q, c.top, { t0: Math.max(tq, q.t) });
      if (both) {
        c.m('boost.stackGain', 'Extra multiplier from overlapping boosts', 'x', Math.max(0, both.peak - Math.max(item.peak, solo?.peak ?? 0)));
        c.info('boost.stackDuration', 'Remaining time after stacking', 's', both.duration);
      }
    }
    c.chart({ id: 'curves', title: 'Item and pad boost', x: pad ? 'Time since boost or pad exit (s)' : 'Time since boost (s)', y: 'Speed / top speed',
      zones: [...yZone(c.T.band('boost.itemMultiplier')), ...(pad ? xZone(c.T.band('boost.padDuration')) : [])], series });
  },
};

function giveCoins(r: Rig, goal: number) {
  r.sim.addCoins(r.k, goal - r.k.coins);
  // Let any pickup kick pass before reading the settled top speed.
  r.run(0.3, GAS); r.until(() => !r.boosting, 4, GAS);
  settle(r, GAS, undefined, 8, 1);
  return r.v;
}

const coins: Scenario = {
  id: 'coins', title: 'Coins',
  run(c) {
    const want = clamp(Math.round(c.T.val('coins.cap', 10)), 1, MAX_COINS);
    const gain = giveCoins(c.cruise(), want) / c.top - 1;
    if (Math.abs(gain) < 1e-4) unsupported('coins given through sim.addCoins do not change top speed');
    const q = c.cruise(), pts: Pt[] = [[0, 0]], step = 2;
    let cap = 0, best = 0;
    for (let n = step; n <= MAX_COINS; n += step) {
      const g = giveCoins(q, n) / c.top - 1;
      pts.push([n, g]);
      if (g > best + 5e-5) { best = g; cap = n; } else if (n - cap >= 4) break;
    }
    if (cap > 0) {
      const g = giveCoins(c.cruise(), cap - 1) / c.top - 1;
      if (g > best - 5e-5) cap--;
    }
    c.m('coins.maxBonus', `Top speed bonus with ${want} coins`, 'fraction', gain);
    c.m('coins.cap', 'Coins at which the bonus stops growing', 'count', cap, cap >= MAX_COINS ? { note: `reaches the engine limit of ${MAX_COINS}` } : {});
    c.chart({ id: 'gain', title: 'Coin speed bonus', x: 'Coins given', y: 'Top speed bonus (fraction)', yZero: true,
      bars: bar(want, c.T.band('coins.maxBonus')), series: [{ name: 'Bonus', pts, markers: true, color: 5 }] });
  },
};

/** The surface names the grade; offroad = 1 asks for that surface's full effect. */
const ROUGH: { name: string; surface: SurfaceType; offroad: number; color: number }[] = [
  { name: 'Dirt (light)', surface: 'dirt', offroad: 1, color: 5 },
  { name: 'Grass (medium)', surface: 'grass', offroad: 1, color: 2 },
  { name: 'Sand (heavy)', surface: 'sand', offroad: 1, color: 3 },
];

function cross(c: Ctx, s: Omit<Strip, 'd0'>) {
  const { r, d } = c.approach((d0) => [{ ...s, d0 }]);
  r.until(() => r.d >= d, 10, GAS);
  const rec = r.recorder();
  settle(r, GAS, rec, 10, 2);
  return { r, s: rec.s, v: r.v };
}
function yawHere(r: Rig) {
  r.run(1.5, { throttle: 1, steer: 1 });
  const rec = r.recorder(); r.run(1, { throttle: 1, steer: 1 }, rec);
  return turnOf(rec.s).deg;
}

const offroad: Scenario = {
  id: 'offroad', title: 'Off-road',
  run(c) {
    const runs = ROUGH.map((o) => cross(c, { surface: o.surface, offroad: o.offroad }));
    if (runs.every((q) => Math.abs(q.v / c.top - 1) < 0.005)) unsupported('off-road surfaces do not slow the kart');
    runs.forEach((q, i) => c.m('offroad.speed', `${ROUGH[i].name} speed`, 'fraction', q.v / c.top, { i }));
    const g = runs[1], drop = c.top - g.v;
    if (drop > 0.5) {
      const a = g.s.find((p) => p.speed <= c.top - drop * 0.1), b = g.s.find((p) => p.speed <= c.top - drop * 0.9);
      if (a && b && b.t > a.t) c.m('offroad.decel', 'Deceleration entering grass', 'm/s2', (a.speed - b.speed) / (b.t - a.t));
      const t0 = g.r.t;
      if (typeof g.r.sim.controller.applyBoost === 'function') {
        g.r.boost({ duration: c.T.val('boost.itemDuration', 1.5), source: 'item' });
        const ob = observeBoost(g.r, c.top, { t0, wait: 0.2, tail: 0.5 });
        if (ob || g.r.since(t0, 'boost').length) c.m('offroad.boosted', 'Item boost speed on grass', 'x', ob ? ob.peak : g.v / c.top);
      }
    }
    const end = Math.max(...runs.map((q) => q.s[q.s.length - 1].t));
    const span = clamp(end, 3, 6);
    c.chart({ id: 'slowdown', title: 'Off-road slowdown', x: 'Time on surface (s)', y: 'Speed / top speed', yZero: true, xRange: [-0.5, span],
      zones: [0, 1, 2].flatMap((i) => yZone(c.T.band('offroad.speed', i))),
      series: runs.map((q, i) => ({ name: ROUGH[i].name, color: ROUGH[i].color, pts: [[-0.5, 1], ...curve(q.s, time, rel(c)), ...(q.s[q.s.length - 1].t < span ? [[span, q.v / c.top] as Pt] : [])] })) });
  },
};

const water: Scenario = {
  id: 'water', title: 'Water',
  run(c) {
    const q = cross(c, { water: true });
    const recovered = q.r.events.some((e) => e.type === 'fall' || e.type === 'respawn') || q.s.some((p) => p.mode === 'respawn');
    if (recovered) unsupported('the kart is recovered from drivable water');
    const dry = yawHere(c.cruise());
    const path = q.r.recorder();
    q.r.run(1.5, { throttle: 1, steer: 1 }, path);
    const rec = q.r.recorder();
    q.r.run(1, { throttle: 1, steer: 1 }, () => { rec(); path(); });
    const { vel, heading } = q.r.k;
    const slide = Math.abs(wrapAngle(heading - Math.atan2(-vel.x, -vel.z))) * DEG;
    const ratio = q.v / c.top, scale = dry ? turnOf(rec.s).deg / dry : 1;
    if (Math.abs(ratio - 1) < 0.002 && Math.abs(scale - 1) < 0.002 && slide < 0.2) unsupported('water drives exactly like road');
    c.m('water.speed', 'Speed on water', 'fraction', ratio);
    c.m('water.yawScale', 'Yaw rate on water vs road', 'x', scale);
    c.info('water.slide', 'Slip between heading and travel on water', 'deg', slide);

    const ref = c.cruise(), rref = ref.recorder();
    ref.run(2.5, { throttle: 1, steer: 1 }, rref);
    c.chart({ id: 'speed', title: 'Entering water', x: 'Time on water (s)', y: 'Speed / top speed', xRange: [-0.5, Math.max(3, q.s[q.s.length - 1].t)],
      zones: yZone(c.T.band('water.speed')), series: [{ name: 'Water', color: 0, pts: [[-0.5, 1], ...curve(q.s, time, rel(c))] }] });
    c.chart({ id: 'path', title: 'Full-stick turn on water', x: 'Left (−) / right (+) (m)', y: 'Forward (m)', equal: true,
      series: [{ name: 'Water', pts: localPath(path.s), color: 0 }, { name: 'Road', pts: localPath(rref.s), color: 7 }] });
  },
};

const STUNS = ['spinout', 'tumble', 'squashed', 'noControl', 'stunned'];
function recovery(f: Rig, d: number) {
  f.until(() => f.d >= d, 10, GAS);
  const tf = f.t;
  const begun = f.until(() => f.k.mode === 'respawn' || f.since(tf, 'fall', 'respawn').length > 0 || f.d < d, 10, GAS);
  if (begun === null) return null;
  // Control is back once the kart drives forward again over solid ground.
  const back = f.until(() => f.k.mode !== 'respawn' && !f.air && f.d < d && f.v > 0.2, 10, GAS);
  return { begun, back };
}

const hit: Scenario = {
  id: 'hit', title: 'Hit recovery and respawn',
  run(c) {
    const r = c.cruise();
    const t0 = r.t, start = r.sample(t0);
    const strike = (q: Rig) => (typeof q.sim.controller.applyHit === 'function' ? q.hit({ kind: 'spinout', source: 'eval' }) : false);
    const landed = strike(r);
    let shown = false;
    if (landed) {
      const stunned = () => !!r.k.effects?.some((e) => STUNS.includes(e.kind));
      const rc = r.recorder(t0);
      rc.s[0] = start;
      let hadEffect = stunned(), effectEnd = 0;
      r.until(() => {
        if (stunned()) { hadEffect = true; effectEnd = r.t - t0 + DT; return false; }
        return r.t - t0 > 1.5 && r.v >= c.top * 0.98;
      }, 12, GAS, rc);
      const s = rc.s;
      let low = 0;
      for (let i = 1; i < s.length; i++) {
        if (s[i].speed <= s[low].speed) low = i;
        else if (s[i].speed > s[low].speed + 0.5) break;
      }
      if (s[low].speed > c.top * 0.98 && !hadEffect) c.skip('collision.spinOutDuration', 'Spin-out duration', 's', 'the hit had no visible effect');
      else {
        shown = true;
        const stun = hadEffect ? effectEnd : s[low].t, end = s[s.length - 1];
        c.m('collision.spinOutDuration', 'Spin-out duration', 's', stun, { note: hadEffect ? 'length of the stun effect' : 'time until the kart speeds up again' });
        c.info('collision.hitFloor', 'Lowest speed after a hit', 'fraction', s[low].speed / c.top);
        c.info('collision.hitTimeLost', 'Time lost to a hit', 's', end.t - (end.d - start.d) / c.top);
        const q = c.cruise();
        q.sim.addCoins(q.k, 6); q.run(2, GAS);
        const before = q.k.coins;
        if (before > 0 && strike(q)) { q.run(0.2, GAS); c.m('coins.lostOnHit', 'Coins lost on a hit', 'count', before - q.k.coins); }
        c.chart({ id: 'recover', title: 'Recovery from a spin-out', x: 'Time since hit (s)', y: 'Speed / top speed', yZero: true,
          zones: xZone(c.T.band('collision.spinOutDuration')), series: [{ name: `Speed (stun ${stun.toFixed(2)} s)`, pts: curve(s, time, rel(c)), color: 1 }] });
      }
    } else c.skip('collision.spinOutDuration', 'Spin-out duration', 's', 'applyHit refused the hit or is missing');

    const { r: f, d } = c.approach((d0) => [{ d0, void: true }]);
    const fall = recovery(f, d);
    if (!fall) {
      if (!shown) unsupported('hits have no effect and falls are not recovered');
      c.skip('collision.respawnTime', 'Recovery time after a fall', 's', 'no recovery within 10 s of falling');
      return;
    }
    c.m('collision.respawnTime', 'Recovery time after a fall', 's', fall.back ?? 10, fall.back === null ? { bound: '>' } : {});
    c.info('collision.fallDelay', 'Fall time before recovery starts', 's', fall.begun);
  },
};

const wall: Scenario = {
  id: 'wall', title: 'Wall contact',
  run(c) {
    /** Wall on the left, met at `deg` between heading and wall. */
    const hitWall = (deg: number) => {
      const r = c.cruise(), a = (deg * Math.PI) / 180, rad = r.k.radius || 1;
      const dist = (d: number, l: number) => (d - w.d) * w.nd + (l - w.l) * w.nl;
      const w = { d: r.d + rad / Math.sin(a) + r.v * 0.2, l: -r.k.pos.x, nd: -Math.sin(a), nl: -Math.cos(a) };
      r.bench.walls.push(w);
      const v0 = r.v, rec = r.recorder(r.t + 0.2);
      r.run(1.2, GAS, rec);
      const loss = Math.max(0, ...rec.s.filter((p) => p.t <= 0.05).map((p) => 1 - p.speed / v0));
      return { loss: clamp(loss, 0, 1), through: rec.s.some((p) => dist(p.d, -p.x) < -1), s: rec.s, v0 };
    };
    const glance = hitWall(15), head = hitWall(90);
    if (head.through && head.loss < 0.01) unsupported('wallsAt/wallAt contacts are ignored');
    c.m('collision.wallGlancingLoss', 'Speed lost in a 15° wall glance', 'fraction', glance.loss);
    c.m('collision.wallHeadOnLoss', 'Speed lost in a head-on wall hit', 'fraction', head.loss, head.through ? { note: 'kart passed through the wall' } : {});
    const mid = hitWall(45);
    c.info('collision.wall45Loss', 'Speed lost in a 45° wall hit', 'fraction', mid.loss);
    const line = (name: string, h: typeof head, color: number): Series => ({ name, color, pts: curve(h.s, time, (p) => p.speed / h.v0) });
    c.chart({ id: 'loss', title: 'Speed through wall contact', x: 'Time since contact (s)', y: 'Speed / approach speed', yZero: true,
      series: [line('15° glance', glance, 2), line('45°', mid, 5), line('Head-on', head, 1)] });
    c.chart({ id: 'angle', title: 'Speed lost on impact (first 50 ms)', x: 'Angle to wall (deg)', y: 'Fraction of speed lost', yRange: [0, 1],
      bars: [...bar(15, c.T.band('collision.wallGlancingLoss')), ...bar(90, c.T.band('collision.wallHeadOnLoss'))],
      series: [{ name: 'Loss', markers: true, color: 1, pts: [[15, glance.loss], [30, hitWall(30).loss], [45, mid.loss], [60, hitWall(60).loss], [75, hitWall(75).loss], [90, head.loss]] }] });
  },
};

export const effectScenarios = [boost, coins, offroad, water];
export const contactScenarios = [hit, wall];
