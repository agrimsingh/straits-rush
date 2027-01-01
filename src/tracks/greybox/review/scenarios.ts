import { createBot, driftYawRate, headingOf, tuning, wrapAngle, type KartState } from '../../../sim/kart';
import type { TrackFeature } from '../layout/types';
import { gridFor, makeRival } from '../stage/race';
import { clamp, DEG, follow, holdAngle, input, steerTo, type Course, type Driver } from './course';
import { after, clean, cleanish, ev, is, solo, straights, top, type Check, type Scenario } from './common';
import type { Plan } from './rehearse';
import { MOVE_SCENARIOS } from './moves';

export type { Check, Scenario } from './common';

function bot(c: Course, lane = 0, o: Parameters<typeof createBot>[0] = {}): Driver {
  const b = createBot({ lane, ...o });
  return (k) => b.drive(k, c.world);
}

/** Invert driftYawRate. */
function biasFor(yaw: number): number {
  const d = tuning.drift;
  const deg = yaw / DEG;
  return clamp(deg >= d.yawNeutralDeg ? (deg - d.yawNeutralDeg) / Math.max(1, d.yawTightDeg - d.yawNeutralDeg) : (deg - d.yawNeutralDeg) / Math.max(1, d.yawNeutralDeg - d.yawWideDeg));
}

/**
 * Hold one drift through a bend until `level`, toggling the stick like a keyboard
 * player between the fast-charge position and counter-steer.
 */
function drifter(c: Course, s0: number, len: number, dir: number, startAt: number, level: number, from: number, to: number, hold = 0.4): Driver {
  let began = -1, doneAt = -1, released = false, tight = true;
  const line = (s: number, hw: number) => dir * hw * (from + (to - from) * clamp((s - startAt) / (len - startAt), 0, 1));
  return (k, t) => {
    const p = c.probe(k.pos);
    const rel = c.delta(s0, p.s);
    if (released) return input({ steer: follow(c, k) });
    if (began < 0) {
      if (rel < startAt) return input({ steer: follow(c, k, line(startAt, p.halfWidth)) });
      began = t;
    }
    if (k.driftDir === 0) {
      if (t - began > 0.6) {
        released = true;
        return input({ steer: follow(c, k) });
      }
      return input({ steer: dir * 0.9, drift: true });
    }
    if (k.driftLevel >= level && doneAt < 0) doneAt = t;
    if ((doneAt >= 0 && t - doneAt > hold) || t - began > 6 || (doneAt < 0 && rel > len * 0.5 && c.turn(p.s, 14) * dir < 0.08)) {
      released = true;
      return input({ steer: follow(c, k) });
    }
    const look = 7 + k.speed * 0.35;
    const yaw = pursuitYaw(c, k, p.s + look, line(rel + look, p.halfWidth), dir);
    const d = tuning.drift;
    const now = driftYawRate(k.driftBias);
    // Hysteresis keeps the toggling human-paced.
    const band = 6 * DEG;
    if (now < yaw - band) tight = true;
    else if (now > yaw + band) tight = false;
    const fast = Math.min(1, d.tightChargeThreshold + 0.1);
    const steer = tight ? (biasFor(yaw) > fast ? 1 : fast) : -1;
    return input({ steer: dir * steer, drift: true });
  };
}

/** Split a stretch into its left and right bends. */
function bendsIn(c: Course, s0: number, len: number) {
  const out: { s: number; len: number; dir: number }[] = [];
  for (let d = 0; d < len; d += 2) {
    const a = c.turn(s0 + d, 5);
    const dir = Math.abs(a) > 2 * DEG ? Math.sign(a) : 0;
    if (!dir) continue;
    const last = out[out.length - 1];
    if (last && last.dir === dir) last.len = s0 + d + 2 - last.s;
    else out.push({ s: s0 + d, len: 2, dir });
  }
  return out.filter((b) => b.len > 12);
}

function pursuitYaw(c: Course, k: KartState, s: number, off: number, dir: number) {
  const tgt = c.world.poseAt!(c.wrap(s), off);
  const err = wrapAngle(headingOf(tgt.x - k.pos.x, tgt.z - k.pos.z) - k.heading) * dir;
  return (2 * Math.sin(err) * Math.max(5, k.speed)) / Math.max(4, Math.hypot(tgt.x - k.pos.x, tgt.z - k.pos.z));
}

function essesDriver(c: Course, s0: number, len: number, enter: number, exit: number, swing: number, pace: number): Driver {
  const bends = bendsIn(c, s0, len);
  let i = 0, began = -1, rest = 0;
  return (k, t) => {
    const p = c.probe(k.pos);
    while (i < bends.length && began < 0 && c.delta(bends[i].s, p.s) > bends[i].len * 0.5) i++;
    const b = bends[i];
    if (!b) return input({ steer: follow(c, k) });
    const rel = c.delta(b.s, p.s);
    const off = (u: number) => b.dir * p.halfWidth * swing * (2 * clamp(u, 0, 1) - 1);
    if (began < 0) {
      if (rel < enter || t < rest || k.mode !== 'ground') return input({ throttle: pace, steer: follow(c, k, off(0)) });
      began = t;
    }
    const lost = t - began > 0.5 && k.driftDir === 0 && !k.hopping;
    if (lost || (k.driftDir !== 0 && rel > b.len * exit)) {
      i++;
      began = -1;
      rest = t + 0.08;
      return input({ steer: follow(c, k) });
    }
    if (k.driftDir === 0) return input({ steer: b.dir, drift: true });
    const look = 6 + k.speed * 0.35;
    const bias = biasFor(pursuitYaw(c, k, p.s + look, off((rel + look) / b.len), b.dir));
    const fast = Math.min(1, tuning.drift.tightChargeThreshold + 0.1);
    return input({ steer: b.dir * (bias > fast - 0.3 ? Math.max(bias, fast) : bias), drift: true });
  };
}

// ------------------------------------------------------------------ scenarios

function ordered(fs: TrackFeature[], score: (f: TrackFeature) => number) {
  return [...fs].sort((a, b) => score(b) - score(a));
}

function bendOf(c: Course, f: TrackFeature) {
  return { len: c.span(f), turn: c.turn(f.s0, c.span(f)) };
}

const drift3 = ev('reach tier 3', (e) => e.type === 'chargeLevel' && e.level === 3);
const firstDriftLeft = ev('left drift', (e) => e.type === 'driftLeft');
const firstDriftRight = ev('right drift', (e) => e.type === 'driftRight');
const secondDrift: Check = { name: 'drifts both ways', find(o) { const l = firstDriftLeft.find(o), r = firstDriftRight.find(o); return l === null || r === null ? null : Math.max(l, r); } };
const takeoff = ev('take off', is('takeoff'));
const trick = after('trick', takeoff, is('trick'));
const offEnter = ev('enter off-road', is('offroadEnter'));
const glance = ev('glancing hit', (e) => e.type === 'wall' && e.value < 13);
const bump1 = ev('bump', is('bump'));
const fell = ev('fall', is('takeoff'));
const rec = after('recovery starts', fell, is('recoverStart'));

function* wallPlans(c: Course): Generator<Plan> {
  const spots: { id: string; s: number }[] = c.features('walls').map((f) => ({ id: f.id, s: f.s0 }));
  for (const f of c.features('start')) spots.push({ id: f.id, s: f.s0 + 20 });
  for (const [s] of c.runs((q) => q.solid && (q.wallL || q.wallR), 60).slice(0, 2)) spots.push({ id: `s=${Math.round(s)}`, s });
  for (const spot of spots)
    for (const side of [-1, 1]) {
      const q = c.sample(spot.s + 25);
      if (!c.walled(side, q)) continue;
      for (const [g, o, lead] of [[18, 48, 10], [22, 55, 0], [16, 42, 20], [24, 50, -15]] as const) {
        const q0 = c.sample(spot.s - lead + 10);
        const edge = q0.halfWidth + c.shoulder(side, q0);
        let phase = 0, mark = 0;
        yield solo(spot.id, 8, c.pose(spot.s - lead, side * Math.max(0, edge - 7)), top(), (k, t) => {
          const next = phase === 0 ? k.wallTime > 0 : phase === 1 ? t - mark > 2.6 : phase === 2 && t - mark > 0.3 && k.wallTime > 0;
          if (next) {
            phase++;
            mark = t;
          }
          if (phase === 0) return input({ steer: holdAngle(c, k, side * g * DEG) });
          if (phase === 1) return input({ steer: follow(c, k, (p) => -side * 0.45 * p.halfWidth) });
          if (phase === 2) return input({ steer: holdAngle(c, k, side * o * DEG * 1.15) });
          return input({ steer: t - mark < 0.5 ? 0 : follow(c, k) });
        });
      }
    }
}

function* offroadPlans(c: Course): Generator<Plan> {
  const spots = c.features('offroad').map((f) => ({ id: f.id, s: f.s0, len: c.span(f) }));
  if (!spots.length) for (const [s, len] of c.runs((q) => Math.max(q.shoulderL, q.shoulderR) >= 4, 30).slice(0, 2)) spots.push({ id: `s=${Math.round(s)}`, s, len });
  for (const sp of spots) {
    const mid = sp.s + sp.len / 2;
    const q = c.sample(mid);
    for (const side of [-1, 1].sort((a, b) => c.shoulder(b, q) - c.shoulder(a, q))) {
      // Find the band of slow surface on this side.
      let lo = Infinity, hi = -Infinity;
      for (let d = 0; d <= q.halfWidth + c.shoulder(side, q); d += 0.5)
        if (c.offroadAt(mid, side * d)) {
          lo = Math.min(lo, d);
          hi = d;
        }
      if (lo === Infinity) continue;
      const lane = side * ((lo + hi) / 2);
      const inside = side * Math.max(0, lo - 3);
      for (const hold of [Math.min(28, sp.len - 8), 20, 36]) {
        yield solo(sp.id, 8, c.pose(sp.s - 50, inside), top(), (k) => {
          const rel = c.delta(sp.s, c.probe(k.pos).s);
          const out = rel > -12 && rel < hold - 8;
          return input({ steer: follow(c, k, out ? lane : inside, 5 + k.speed * 0.35) });
        });
      }
    }
  }
}

function* fallPlans(c: Course): Generator<Plan> {
  const feats = ordered(c.features('gap'), (f) => c.span(f));
  for (const side0 of [-1, 1]) {
    const edges = c.runs((q) => q.solid && !c.walled(side0, q), 30);
    const scored = edges.map(([s, len]) => {
      const f = feats.find((f) => {
        const d = c.delta(s, f.s0 + c.span(f) / 2);
        return d >= 0 && d <= len;
      });
      return { s, len, f, side: side0 };
    });
    yield* dropPlans(c, scored.filter((e) => e.f).map((e) => ({ id: e.f!.id, s: e.s, len: e.len, side: e.side })));
  }
  for (const side of [-1, 1])
    yield* dropPlans(c, c.runs((q) => q.solid && !c.walled(side, q), 20).slice(0, 2).map(([s, len]) => ({ id: `s=${Math.round(s)}`, s: s - 20, len, side })));
}

function* dropPlans(c: Course, spots: { id: string; s: number; len: number; side: number }[]): Generator<Plan> {
  for (const sp of spots)
    for (const [at, ang] of [[5, 32], [20, 40], [0, 45]] as const) {
      const sDrop = sp.s + Math.min(at, Math.max(0, sp.len / 3));
      let dropped = false;
      yield solo(sp.id, 10, c.pose(sDrop - 45, sp.side * 3), top() * 0.9, (k) => {
        if (k.mode === 'recover') {
          dropped = true;
          return input({ throttle: 0 });
        }
        const rel = c.delta(sDrop, c.probe(k.pos).s);
        return input({ steer: !dropped && rel > 0 ? holdAngle(c, k, sp.side * ang * DEG) : follow(c, k) });
      });
    }
}

const rampDriver = (c: Course, r: { s: number; off: number }): Driver => {
  let hold = 0;
  return (k) => {
    const rel = c.delta(r.s, c.probe(k.pos).s);
    if (k.mode === 'air' && k.trickWindow > 0 && !k.trickActive && k.airTime > 0.04) hold = 8;
    const drift = hold-- > 0;
    if (k.mode === 'air') return input({ drift, steer: 0.6 });
    return input({ drift, steer: follow(c, k, rel < 12 && rel > -150 ? r.off : 0) });
  };
};

export const SCENARIOS: Scenario[] = [
  {
    id: 'launch',
    about: 'Countdown from mid-pack into a timed launch boost',
    plans(c) {
      const g = gridFor(c.track.layout.spawns, Math.max(5, tuning.stage.rivals));
      return [{
        where: c.features('start')[0]?.id ?? 'grid',
        duration: tuning.launch.countdown + 5,
        countdown: tuning.launch.countdown,
        karts: g.spawns.map((pose, i) => {
          const b = i ? makeRival(g.slots[i], i - 1) : createBot({ lane: 0, launchLead: tuning.launch.ideal });
          return { pose, speed: 0, drive: (k: KartState) => b.drive(k, c.world) };
        }),
      }];
    },
    checks: [ev('launch boost', is('launch')), ev('GO', is('go')), { name: 'rivals on grid', find: (o) => (o.karts > 2 ? 0 : null) }, ...clean],
    still: [0, 0.6],
  },
  {
    id: 'drift-tiers',
    about: 'One long drift through all three charge tiers, then release',
    *plans(c) {
      const bends = ordered(c.features('corner', 'hairpin', 'banked'), (f) => Math.abs(bendOf(c, f).turn) * 1.5 + bendOf(c, f).len * 0.03);
      for (const f of bends.slice(0, 3)) {
        const { len, turn } = bendOf(c, f);
        const dir = Math.sign(turn) || 1;
        for (const speed of [1, 1.1, 1.2, 1.3])
          for (const startAt of [-10, -20, -30, -40, 0])
            for (const [from, to] of [[-0.6, 0.6], [0.4, 0.5], [0.6, -0.5], [-0.5, 0], [0, 0]] as const) {
              const off = dir * from * c.sample(f.s0).halfWidth;
              const s = f.s0 + startAt - 28;
              yield solo(f.id, 8, c.pose(s, off), top() * speed, drifter(c, f.s0, len, dir, startAt, 3, from, to, 0.3));
            }
      }
    },
    checks: [drift3, ...[1, 2].map((l) => ev(`reach tier ${l}`, (e) => e.type === 'chargeLevel' && e.level === l)), after('tier 3 boost', drift3, (e) => is('boostStart', 'drift')(e) && e.level === 3, 0.2), ...cleanish,
      { name: 'clear run-up', find: (o) => { const d = o.events.find(is('driftStart'))?.t ?? 0; return o.events.some((e) => e.type === 'takeoff' && e.t < d) ? null : 0; } }],
    still: [0, 0.15],
  },
  {
    id: 'esses',
    about: 'Linked drifts left and right through the esses',
    *plans(c) {
      const esses = c.features('esses');
      for (const f of esses.length ? esses : c.features('corner')) {
        const len = c.span(f);
        for (const speed of [1, 0.85])
          for (const [enter, exit, swing] of [[-6, 0.8, 0.5], [-12, 0.8, 0.6], [-16, 0.85, 0.7], [-10, 0.95, 0.7], [0, 0.8, 0.2], [-18, 0.9, -0.2], [-8, 1, 0]] as const)
            yield solo(f.id, 7, c.pose(f.s0 - 35), top() * speed, essesDriver(c, f.s0, len, enter, exit, swing, speed));
        yield solo(f.id, 7, c.pose(f.s0 - 35), top(), bot(c));
      }
    },
    checks: [secondDrift, firstDriftLeft, firstDriftRight, ev('sustained drift', (e) => e.type === 'driftEnd' && e.value >= 0.5, 1), ...cleanish],
    prefer: [ev('drift boost', is('boostStart', 'drift'))],
    still: [0, 0.7],
  },
  {
    id: 'ramp-trick',
    about: 'Trick off a ramp and boost on landing',
    *plans(c) {
      const spots = c.features('ramp', 'gap').flatMap((f) => {
        const r = c.track.layout.ramps.find((r) => {
          const d = c.delta(f.s0, c.probe(r).s);
          return d > -5 && d < c.span(f);
        });
        const p = r ? c.probe(r) : { s: f.s0, offset: 0 };
        return [{ id: f.id, s: p.s, off: p.offset }];
      });
      for (const r of spots) for (const lead of [65, 55, 75]) yield solo(r.id, 7, c.pose(r.s - lead, r.off), top(), rampDriver(c, r));
    },
    checks: [trick, takeoff, after('land', trick, is('land')), after('trick boost', trick, is('boostStart', 'trick')), ...cleanish],
    still: [0, 0.25],
  },
  {
    id: 'offroad',
    about: 'Cut across off-road, slow down and rejoin',
    plans: offroadPlans,
    checks: [after('rejoin road slower', offEnter, (e) => e.type === 'offroadLeave' && e.value < top() * 0.85, 0.6), offEnter, ...cleanish],
    still: [1, 0.7],
  },
  {
    id: 'wall',
    about: 'Glancing wall hit followed by a harder oblique hit',
    plans: wallPlans,
    checks: [
      glance,
      { name: 'harder oblique hit', find(o) {
        const g = o.events.find((e) => e.type === 'wall');
        return g ? (o.events.find((e) => e.type === 'wall' && e.t > g.t + 1.5 && e.value > g.value + 5)?.t ?? null) : null;
      } },
      ...clean,
    ],
    still: [1, 0.1],
  },
  {
    id: 'bump',
    about: 'Side-swipe one kart, then run into the back of another',
    *plans(c) {
      for (const st of straights(c))
        for (const [side, gap] of [1, -1].flatMap((side) => [22, 28, 34, 40, 16].map((gap) => [side, gap]))) {
          let n = 0, hitAt = 0;
          const me: Driver = (k, t, ks) => {
            const a = ks[1], b = ks[2];
            if (n === 0 && k.bumpCooldown > 0) {
              n = 1;
              hitAt = t;
            } else if (n === 1 && t - hitAt > 0.8 && k.bumpCooldown > 0) n = 2;
            if (n === 0) return input({ throttle: 0.95, steer: follow(c, k, t < 1.2 ? -2.5 * side : c.probe(a.pos).offset + 2 * side, 12) });
            if (n === 1) return input({ steer: t - hitAt < 0.6 ? follow(c, k, -4 * side) : steerTo(k, b.pos.x, b.pos.z) });
            return input({ steer: follow(c, k, 0) });
          };
          // The first rival holds station alongside until hit.
          const wing: Driver = (k, _t, ks) => {
            if (n > 0) return input({ steer: follow(c, k, 7 * side) });
            const ahead = c.delta(c.probe(ks[0].pos).s, c.probe(k.pos).s);
            return input({ throttle: clamp(0.95 - (ahead - 0.4) * 0.12, 0.5, 1), steer: follow(c, k, 2 * side) });
          };
          const slow: Driver = (k) => input({ brake: n === 1 && k.speed > top() * 0.6 ? 1 : 0, throttle: n === 0 ? 0.95 : n === 1 ? (k.speed > top() * 0.6 ? 0 : 0.6) : 1, steer: follow(c, k, (n === 2 ? -5 : -3) * side) });
          yield {
            where: st.id,
            duration: 8,
            karts: [
              { pose: c.pose(st.s, -2.5 * side), speed: top() * 0.95, drive: me },
              { pose: c.pose(st.s + 0.5, 2 * side), speed: top() * 0.95, drive: wing },
              { pose: c.pose(st.s + gap, -3 * side), speed: top() * 0.95, drive: slow },
            ],
          };
        }
    },
    checks: [bump1, ev('side bump', (e) => e.type === 'bump' && e.level === 1),
      after('rear bump', bump1, (e) => e.type === 'bump' && e.level === 2, 0.6), ...cleanish],
    still: [0, 0.15],
  },
  {
    id: 'recovery',
    about: 'Drive off an open edge and get carried back',
    plans: fallPlans,
    checks: [after('respawn', rec, is('respawn')), rec],
    still: [0, -0.9],
  },
  {
    id: 'lap-showcase',
    about: 'Racing in the pack through a varied stretch of the lap',
    *plans(c) {
      const feats = c.track.layout.features;
      const main = feats.filter((f) => f.kind !== 'offroad' && f.kind !== 'shortcut');
      const richness = (s: number) => {
        const near = main.filter((f) => c.wrap(f.s0 - s) < 270);
        return new Set(near.map((f) => f.kind)).size * 2 + near.length + (near.some((f) => f.kind === 'ramp') ? 1 : 0);
      };
      const starts = ordered(main, (f) => richness(f.s0 - 30)).slice(0, 5);
      for (const f of starts) {
        const s0 = f.s0 - 30;
        const lanes = [0.1, -0.3, 0.35, -0.1, 0.45, -0.45];
        yield {
          where: f.id,
          duration: 10,
          karts: lanes.map((lane, i) => ({
            pose: c.pose(s0 + (i === 5 ? -7 : i * 5.5), lane * c.sample(s0).halfWidth * 0.8),
            speed: top() * 0.92,
            drive: bot(c, lane, { pace: i === 0 ? 1 : 0.93 + (i % 3) * 0.02 }),
          })),
        };
      }
    },
    checks: [ev('drift', is('driftStart')), ev('boost', is('boostStart', 'drift')), { name: 'covers ground', find: (o) => (o.distance > top() * 6 ? 0 : null) }, ...clean],
    still: [0, 1.2],
  },
  ...MOVE_SCENARIOS,
];
