import { describe, expect, it } from 'vitest';
import { createBot, type BotOptions } from '../../../sim/kart/bot';
import { placeKart } from '../../../sim/kart/kart';
import { createSession, stepSession } from '../../../sim/kart/session';
import { tuning } from '../../../sim/kart/tuning';
import {
  SIM_HZ,
  headingOf,
  makeGroundHit,
  makeWallHits,
  neutralInput,
  wrapAngle,
  type KartEvent,
  type KartInput,
  type KartState,
  type Pose,
} from '../../../sim/kart/types';
import { STAGE_A_COURSE, across, buildGreybox, locate, ribbonPoint } from './index';

const { layout, world } = buildGreybox();
const main = layout.ribbons[0];
const S = main.samples;
const L = main.length;

const feature = (id: string) => {
  const f = layout.features.find((q) => q.id === id);
  if (!f) throw new Error(`missing feature ${id}`);
  return f;
};
const probe = (k: KartState) => world.probe(k.pos.x, k.pos.y, k.pos.z)!;
const gas = (o: Partial<KartInput> = {}): KartInput => ({ ...neutralInput(), throttle: 1, ...o });
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const count = (ev: KartEvent[], t: KartEvent['type']) => ev.filter((e) => e.type === t).length;
const aim = (k: KartState, g: Pose) => wrapAngle(headingOf(g.x - k.pos.x, g.z - k.pos.z) - k.heading);

function drive(pose: Pose, speed: number, seconds: number, input: (k: KartState, i: number) => KartInput, stop?: (k: KartState) => boolean) {
  const s = createSession(world, [pose], { freeBoost: true });
  const k = s.karts[0];
  placeKart(k, pose, speed);
  const events: KartEvent[] = [];
  const air: number[] = [];
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    const a = k.airTime;
    stepSession(s, [input(k, i)]);
    for (const e of s.events) {
      events.push(e);
      if (e.type === 'land') air.push(a);
    }
    if (stop?.(k)) break;
  }
  return { k, time: s.tick / SIM_HZ, events, air };
}

function lap(o: BotOptions) {
  const bot = createBot(o);
  let prev = world.probe(layout.spawns[0].x, layout.spawns[0].y, layout.spawns[0].z)!.s;
  let done = 0;
  const r = drive(layout.spawns[0], 0, 130, (k) => bot.drive(k, world), (k) => {
    const p = probe(k);
    let d = p.s - prev;
    if (d < -L / 2) d += L;
    if (d > L / 2) d -= L;
    done += d;
    prev = p.s;
    return done >= L;
  });
  return { ...r, done };
}

describe('greybox layout', () => {
  it('is a closed, evenly sampled loop with grid, coins and every Stage A section', () => {
    expect(L).toBeGreaterThan(2000);
    expect(L).toBeLessThan(3000);
    expect(main.closed).toBe(true);
    expect(L / S.length).toBeGreaterThan(1.9);
    expect(L / S.length).toBeLessThan(2.1);
    expect(layout.spawns).toHaveLength(12);
    expect(layout.coins.length).toBeGreaterThanOrEqual(26);
    expect(layout.coins.length).toBeLessThanOrEqual(50);
    expect(feature('start').s1 - feature('start').s0).toBeGreaterThanOrEqual(150);
    for (const c of S) {
      expect(c.normal.y).toBeGreaterThan(0.9);
      expect(c.halfWidth * 2).toBeGreaterThanOrEqual(15.9);
      expect(c.halfWidth * 2).toBeLessThanOrEqual(22.1);
    }
    const shoulders = new Set(S.map((c) => c.shoulderSurface));
    for (const k of ['dirt', 'grass', 'sand'] as const) expect(shoulders.has(k)).toBe(true);
    expect(Math.max(...S.map((c) => Math.abs(c.left.y)))).toBeGreaterThan(0.15);
    const kinds = new Set<string>(layout.features.map((f) => f.kind));
    for (const k of ['start', 'corner', 'hairpin', 'esses', 'ramp', 'gap', 'offroad', 'shortcut', 'crest', 'banked', 'walls']) expect(kinds.has(k)).toBe(true);
    expect(new Set(layout.features.map((f) => f.id)).size).toBe(layout.features.length);
  });

  it('collision matches the samples and respects maxUp', () => {
    const g = makeGroundHit();
    let worst = 0, missing = 0;
    for (const c of S) {
      if (!c.solid) continue;
      for (const o of [-0.8, 0, 0.8]) {
        const p = across(c, o * c.halfWidth);
        if (world.ground(p.x, p.y, p.z, 3, g) !== g) missing++;
        else if (!g.ramp) worst = Math.max(worst, Math.abs(g.y - p.y));
      }
    }
    expect(missing).toBe(0);
    expect(worst).toBeLessThan(0.05);
    const p = world.poseAt(50, 0);
    expect(world.ground(p.x, p.y - 2, p.z, 1, g)).toBeNull();
    expect(world.ground(p.x, p.y - 2, p.z, 2.5, g)?.y).toBeCloseTo(p.y, 3);
    let holes = 0;
    for (let s = 0; s < L; s += 0.43) {
      if (!S[locate(main, s).i].solid) continue;
      const q = world.poseAt(s, ((s * 7.3) % 14) - 7);
      if (!world.ground(q.x, q.y, q.z, 2.5, g)) holes++;
    }
    expect(holes).toBe(0);
  });

  it('places spawns, approaches and coins on the road', () => {
    const g = makeGroundHit();
    for (const p of [...layout.spawns, ...layout.features.map((f) => f.approach)]) {
      const h = world.ground(p.x, p.y, p.z, 0.5, g);
      expect(['road', 'boostPad']).toContain(h?.surface);
      expect(Math.abs(g.y - p.y)).toBeLessThan(0.05);
    }
    for (const c of layout.coins) {
      expect(world.ground(c.x, c.y, c.z, 0, g)).not.toBeNull();
      expect(c.y - g.y).toBeCloseTo(0.8, 1);
    }
  });

  it('poseAt wraps and probe round-trips', () => {
    const a = world.poseAt(123, 3);
    for (const q of [world.poseAt(123 + 2 * L, 3), world.poseAt(123 - L, 3)]) expect(Math.hypot(q.x - a.x, q.z - a.z)).toBeLessThan(1e-6);
    for (let s = 10; s < L; s += 97) {
      const p = world.poseAt(s, 4);
      const q = world.probe(p.x, p.y, p.z)!;
      expect(Math.abs(q.s - s)).toBeLessThan(1.5);
      expect(q.offset).toBeCloseTo(4, 0);
    }
    expect(world.probe(a.x + 500, 0, a.z)).not.toBeNull();
  });

  it('respawns on safe road everywhere', () => {
    const g = makeGroundHit();
    for (const c of S.filter((_, i) => i % 5 === 0)) {
      const r = world.respawn(c.pos.x + 3, c.pos.y, c.pos.z);
      const q = world.probe(r.x, r.y, r.z)!;
      expect(Math.abs(q.offset)).toBeLessThan(0.5);
      expect(Math.abs(wrapAngle(q.heading - r.heading))).toBeLessThan(0.05);
      for (let d = 0; d <= 15; d += 3) {
        const p = world.poseAt(q.s + d, 0);
        expect(world.ground(p.x, p.y, p.z, 2.5, g)).not.toBeNull();
        expect(g.ramp).toBe(false);
      }
    }
  });

  it('accepts Stage B attachments', () => {
    const t = buildGreybox({
      course: STAGE_A_COURSE,
      extra: [
        { type: 'pad', id: 'p', at: ['climb', 30], label: 'Pad' },
        { type: 'rail', from: ['straight', 130], to: ['straight', 200], offset: 6 },
        { type: 'wall', id: 'ride', from: ['plateau', 5], to: ['plateau', 30], offset: 12, height: 6, rideable: true },
        { type: 'water', id: 'w', from: ['bridge', 40], to: ['bridge', 60] },
      ],
    });
    const g = makeGroundHit(), w = makeWallHits();
    const pad = t.layout.pads[0], water = t.layout.water[0], wall = t.layout.walls.find((q) => q.id === 'ride')!.points[2];
    expect(t.world.ground(pad.x, pad.y, pad.z, 0.8, g)?.surface).toBe('boostPad');
    const cx = water.outline.reduce((a, p) => a + p[0], 0) / water.outline.length, cz = water.outline.reduce((a, p) => a + p[1], 0) / water.outline.length;
    expect(t.world.ground(cx, water.y, cz, 0.8, g)?.surface).toBe('water');
    const r = t.world.railAt!(0, 30)!;
    expect(t.world.nearestRail!(r.pos.x, r.pos.y + 0.5, r.pos.z, 1)?.s).toBeCloseTo(30, 3);
    const n = t.world.walls(wall.x, wall.y + 3, wall.z, 0.9, w);
    expect(w.slice(0, n).some((h) => h.rideable)).toBe(true);
  });
});

describe('greybox walls', () => {
  it('pushes toward the kart and has finite height', () => {
    const c = S.find((q) => q.s > 60)!;
    const out = makeWallHits();
    for (const side of [1, -1]) {
      const e = side > 0 ? c.halfWidth + c.shoulderL : -(c.halfWidth + c.shoulderR);
      const p = world.poseAt(c.s + 1, e - side * 0.5);
      expect(world.walls(p.x, p.y, p.z, 0.9, out)).toBeGreaterThan(0);
      expect(out[0].depth).toBeCloseTo(0.4, 1);
      expect(out[0].nx * (c.pos.x - p.x) + out[0].nz * (c.pos.z - p.z)).toBeGreaterThan(0);
      expect(world.walls(p.x, p.y + 6, p.z, 0.9, out)).toBe(0);
      expect(world.walls(p.x, p.y - 6, p.z, 0.9, out)).toBe(0);
    }
  });

  it('holds karts at 40 m/s', () => {
    const g = makeGroundHit();
    const escaped: string[] = [];
    const at = (i: number) => S[(i + S.length) % S.length];
    for (let i = 0; i < S.length; i += 9) {
      const c = S[i];
      for (const side of [1, -1]) {
        let ok = true;
        for (let j = -3; j <= 14 && ok; j++) ok = at(i + j).solid && !at(i + j).ramp && (side > 0 ? at(i + j).wallL : at(i + j).wallR);
        if (!ok) continue;
        for (const ang of [0.5, 1.4]) {
          const p = world.poseAt(c.s, side * (c.halfWidth - 2));
          drive({ ...p, heading: wrapAngle(p.heading + side * ang) }, 40, 0.5, (k) => {
            if (k.wallTime <= 0) k.speed = 40;
            return gas();
          }, (k) => {
            if (world.ground(k.pos.x, k.pos.y, k.pos.z, 2.5, g)) return false;
            escaped.push(`${c.s.toFixed(0)}:${side}:${ang}`);
            return true;
          });
        }
      }
    }
    expect(escaped).toEqual([]);
  }, 20000);
});

describe('greybox driving', () => {
  it.each([0, 0.5, -0.5])('solo bot in lane %d laps without recovery', (lane) => {
    const r = lap({ lane });
    expect(r.done).toBeGreaterThanOrEqual(L);
    expect(count(r.events, 'recoverStart')).toBe(0);
    expect(L / r.time).toBeGreaterThan(22);
    expect(L / r.time).toBeLessThan(38);
    expect(count(r.events, 'driftStart')).toBeGreaterThan(3);
  }, 30000);

  it('12 bots run without NaNs', () => {
    const s = createSession(world, layout.spawns, { countdown: 2 });
    const bots = layout.spawns.map((_, i) => createBot({ lane: ((i % 5) - 2) * 0.2, pace: 0.9 + (i % 3) * 0.05, launchLead: 1.2 + (i % 6) * 0.1 }));
    let bad = 0;
    for (let i = 0; i < 40 * SIM_HZ; i++) {
      stepSession(s, s.karts.map((k, j) => bots[j].drive(k, world)));
      for (const k of s.karts) if (!Number.isFinite(k.pos.x + k.pos.y + k.pos.z + k.heading + k.speed + k.vel.x + k.vel.y + k.vel.z)) bad++;
    }
    expect(bad).toBe(0);
  }, 30000);

  it('driving off the open edge recovers onto the road', () => {
    const f = feature('open-edge');
    for (const turn of [1.2, -0.6]) {
      const p = world.poseAt(f.s0 + 15, 0);
      let fell = false;
      const r = drive({ ...p, heading: wrapAngle(p.heading + turn) }, 20, 8, () => gas({ throttle: fell ? 0 : 1 }), (k) => {
        if (k.mode === 'recover') fell = true;
        return fell && k.mode === 'ground';
      });
      expect(fell).toBe(true);
      expect(r.k.mode).toBe('ground');
      const q = probe(r.k);
      expect(Math.abs(q.offset)).toBeLessThan(0.5);
      expect(Math.abs(wrapAngle(q.heading - r.k.heading))).toBeLessThan(0.1);
    }
  });

  it.each(['kicker', 'ledge', 'gap'])('%s gives airtime and a trick', (id) => {
    const f = feature(id);
    const plain = drive(f.approach, 27, 4, () => gas());
    expect(plain.air.length).toBeGreaterThan(0);
    expect(plain.air[0]).toBeGreaterThan(0.6);
    expect(plain.air[0]).toBeLessThan(1.5);
    const trick = drive(f.approach, 27, 4, (k) => gas({ drift: k.trickWindow > 0 && k.airTime > 0.05 }));
    expect(count(trick.events, 'trick')).toBe(1);
    expect(trick.events.some((e) => e.type === 'boostStart' && e.source === 'trick')).toBe(true);
  });

  it('the gap is clearable from a standstill at its respawn point', () => {
    const f = feature('gap');
    const lip = world.poseAt(f.s0 + 12, 0);
    const bot = createBot({ tricks: false });
    const r = drive(world.respawn(lip.x, lip.y, lip.z), 0, 12, (k) => bot.drive(k, world), (k) => probe(k).s > f.s1);
    expect(count(r.events, 'recoverStart')).toBe(0);
    expect(probe(r.k).s).toBeGreaterThan(f.s1);
  });

  it('the carousel allows a level 3 drift', () => {
    const f = feature('carousel');
    const hard = Math.min(1, tuning.drift.tightChargeThreshold + 0.02);
    let level = 0;
    drive(world.poseAt(f.s0 - 15, 0), 28, 8, (k, i) => {
      if (k.driftDir === 0) return gas({ drift: i < 60, steer: 1 });
      // Modulate between fast charge and counter steer.
      const duty = Math.max(0, Math.min(1, (aim(k, world.poseAt(probe(k).s + 14, 0)) * 6 + 1) / (1 + hard)));
      return gas({ drift: true, steer: (i % 24) / 24 < duty ? hard : -1 });
    }, (k) => {
      level = Math.max(level, k.driftLevel);
      return probe(k).s > f.s1 + 10 || level === 3;
    });
    expect(level).toBe(3);
  });

  it('the shortcut loses time unboosted and pays off with an item boost', () => {
    const cut = layout.ribbons[1];
    const C = cut.samples, end = C[C.length - 1].pos;
    const start = world.poseAt(cut.fromS! - 20, 0);
    const dist = (k: KartState, i: number) => Math.hypot(C[i].pos.x - k.pos.x, C[i].pos.z - k.pos.z);
    const road = (boost: boolean) => {
      const bot = createBot({ lane: 0.2 });
      return drive(start, 28, 15, (k, i) => ({ ...bot.drive(k, world), useItem: boost && i === 60 }), (k) => probe(k).s >= cut.toS!).time;
    };
    const meadow = (boost: boolean) => {
      let at = 0, fired = -1;
      const r = drive(start, 28, 15, (k, i) => {
        while (at < C.length - 1 && dist(k, at + 1) <= dist(k, at)) at++;
        if (fired < 0 && k.onOffroad) fired = i;
        return gas({ steer: clamp1(aim(k, ribbonPoint(cut, C[at].s + 14)) * 3), useItem: boost && i === fired });
      }, (k) => probe(k).s >= cut.toS! || Math.hypot(k.pos.x - end.x, k.pos.z - end.z) < 4);
      expect(count(r.events, 'recoverStart')).toBe(0);
      return r.time;
    };
    expect(meadow(false)).toBeGreaterThan(road(false));
    expect(meadow(true)).toBeLessThan(road(true));
  });
});
