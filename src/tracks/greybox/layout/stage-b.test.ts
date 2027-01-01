import { describe, expect, it } from 'vitest';
import { createBot, type Bot } from '../../../sim/kart/bot';
import { createMoveBot, withMoves, type MoveBotOptions } from '../../../sim/kart/bot-moves';
import { applyClass } from '../../../sim/kart/classes';
import { placeKart } from '../../../sim/kart/kart';
import { createSession, stepSession } from '../../../sim/kart/session';
import { defaultTuning, type Tuning } from '../../../sim/kart/tuning';
import { SIM_HZ, makeGroundHit, neutralInput, type KartEvent, type KartInput, type KartState, type Pose } from '../../../sim/kart/types';
import { STAGE_A_COURSE, buildCourse, buildGreybox } from './index';

const { layout, world } = buildGreybox();
const main = layout.ribbons[0];
const L = main.length;
const feature = (id: string) => layout.features.find((f) => f.id === id)!;
const probe = (p: { x: number; y: number; z: number }) => world.probe(p.x, p.y, p.z)!;
const count = (ev: KartEvent[], t: KartEvent['type'], src?: KartEvent['source']) => ev.filter((e) => e.type === t && (!src || e.source === src)).length;
const gas: KartInput = { ...neutralInput(), throttle: 1 };

function run(pose: Pose, speed: number, secs: number, drive: Bot | ((k: KartState, i: number) => KartInput), o: { t?: Tuning; stop?: (k: KartState) => boolean; init?: (k: KartState) => void } = {}) {
  const s = createSession(world, [pose], { tuning: o.t ?? defaultTuning() });
  const k = s.karts[0];
  o.init?.(k);
  placeKart(k, pose, speed);
  const events: (KartEvent & { s: number })[] = [];
  for (let i = 0; i < secs * SIM_HZ; i++) {
    stepSession(s, [typeof drive === 'function' ? drive(k, i) : drive.drive(k, world)]);
    for (const e of s.events) events.push({ ...e, s: probe(e.pos).s });
    if (o.stop?.(k)) break;
  }
  return { k, events };
}
const before = (id: string, back: number, off = 0) => world.poseAt(feature(id).s0 - back, off);
const all: MoveBotOptions = { rails: true, walls: true };

describe('Stage B sections', () => {
  it('names each new section and keeps the Stage A ones', () => {
    const kinds = new Set<string>(layout.features.map((f) => f.kind));
    for (const k of ['boostPad', 'glide', 'rail', 'wallRide', 'water']) expect(kinds.has(k)).toBe(true);
    for (const f of buildCourse(STAGE_A_COURSE).layout.features) expect(feature(f.id)?.kind).toBe(f.kind);
  });

  it('boost pads report their heading and boost', () => {
    const pads = layout.pads.filter((p) => p.kind === 'boostPad');
    expect(pads.length).toBeGreaterThanOrEqual(4);
    const g = makeGroundHit();
    for (const p of pads) {
      expect(world.ground(p.x, p.y, p.z, 1, g)?.surface).toBe('boostPad');
      expect(g.heading).toBeCloseTo(p.heading, 5);
    }
    const start = world.poseAt(20, 0);
    expect(world.ground(start.x, start.y, start.z, 1, g)?.heading).toBeUndefined();
    const r = run(feature('boost').approach, 24, 4, () => gas);
    expect(count(r.events, 'boostStart', 'pad')).toBeGreaterThan(0);
  });

  describe('glide crossing', () => {
    const f = feature('glide');
    const gap = main.samples.filter((c) => !c.solid && c.s > f.s0 && c.s < f.s1);
    const lip = gap[0].s, edge = gap[gap.length - 1].s;

    it.each([-6, 0, 6])('plain and wrapped bots land from offset %d', (off) => {
      for (const bot of [createBot(), createMoveBot()]) {
        for (const speed of [0, 28]) {
          const r = run(before('glide', speed ? 40 : 70, off), speed, 14, bot, { stop: (k) => probe(k.pos).s > edge + 60 && k.mode === 'ground' });
          expect(count(r.events, 'glideStart')).toBe(1);
          expect(count(r.events, 'recoverStart')).toBe(0);
          const end = r.events.find((e) => e.type === 'glideEnd')!;
          expect(end.s - lip).toBeGreaterThan(edge - lip);
          expect(r.k.mode).toBe('ground');
        }
      }
    });

    it('every speed class clears it', () => {
      for (const c of ['relaxed', 'expert'] as const) {
        const r = run(f.approach, 20, 16, createMoveBot(), { init: (k) => applyClass(k, c), stop: (k) => probe(k.pos).s > edge + 200 });
        expect(count(r.events, 'glideStart')).toBe(1);
        expect(count(r.events, 'recoverStart')).toBe(0);
      }
    });

    it('has floor for a range of glide ratios', () => {
      for (const ratio of [6, 9, 12]) {
        const t = defaultTuning();
        const gl = t.traversal.glide as unknown as Record<string, number>;
        if ('ratio' in gl) gl.ratio = ratio;
        for (const bot of [createBot(), createMoveBot()]) {
          const r = run(f.approach, 26, 25, bot, { t, stop: (k) => probe(k.pos).s > lip + 420 });
          expect(r.events.find((e) => e.type === 'glideEnd')?.level).toBe(0);
          expect(count(r.events, 'recoverStart')).toBe(0);
        }
      }
    });

    it('a failed launch respawns with a run-up', () => {
      const q = world.poseAt(lip - 1, 0);
      const back = probe(world.respawn(q.x, q.y, q.z));
      expect(lip - back.s).toBeGreaterThan(50);
    });
  });

  it('twin rails are long, about 6 m apart and ridden only when asked', () => {
    expect(layout.rails).toHaveLength(2);
    const [a, b] = layout.rails.map((r) => world.railAt!(r.id, 0)!);
    expect(Math.min(a.length, b.length)).toBeGreaterThanOrEqual(80);
    const m1 = world.railAt!(a.id, a.length / 2)!.pos, m2 = world.railAt!(b.id, b.length / 2)!.pos;
    expect(Math.hypot(m1.x - m2.x, m1.z - m2.z)).toBeCloseTo(6, 0);
    for (const off of [-5, 0, 5]) {
      const r = run(before('rails', 120, off), 27, 11, createMoveBot({ rails: true }));
      expect(count(r.events, 'railStart')).toBe(1);
      expect(count(r.events, 'boostStart', 'rail')).toBeGreaterThan(0);
    }
    expect(count(run(before('rails', 120), 27, 8, createMoveBot()).events, 'railStart')).toBe(0);
  });

  it('facing rideable walls 8 m apart can be ridden off the entry ramp', () => {
    const walls = layout.walls.filter((w) => w.rideable);
    expect(walls).toHaveLength(2);
    const o1 = probe(walls[0].points[walls[0].points.length - 1]).offset, o2 = probe(walls[1].points[0]).offset;
    expect(Math.abs(o1 - o2)).toBeCloseTo(8, 0);
    for (const [off, speed] of [[-6, 24], [0, 28], [6, 32]]) {
      const r = run(before('wall-ride', 130, off), speed, 12, createMoveBot({ walls: true }));
      expect(count(r.events, 'wallRideStart')).toBeGreaterThan(0);
      expect(count(r.events, 'boostStart', 'wall')).toBeGreaterThan(0);
      expect(count(r.events, 'recoverStart')).toBe(0);
    }
    expect(count(run(before('wall-ride', 130), 28, 8, withMoves(createBot())).events, 'wallRideStart')).toBe(0);
  });

  it('the canal is entered and left on gentle slopes', () => {
    const f = feature('water');
    const water = main.samples.filter((c) => c.surface === 'water');
    expect(f.s1 - f.s0).toBeGreaterThan(80);
    for (const c of main.samples) if (c.s > f.s0 - 30 && c.s < f.s1 + 30) expect(Math.abs(c.tangent.y)).toBeLessThan(0.1);
    for (const c of water) expect(c.pos.y).toBeCloseTo(layout.water[0].y, 2);
    expect(world.poseAt(f.s0 - 40, 0).y - water[0].pos.y).toBeGreaterThan(1);
    const r = run(f.approach, 26, 16, createBot(), { stop: (k) => probe(k.pos).s > f.s1 + 20 });
    expect(count(r.events, 'splash')).toBe(1);
    expect(count(r.events, 'takeoff')).toBe(0);
    expect(r.k.surface).toBe('road');
  });

  it('one lap with the traversal bot uses every move', () => {
    const b = createMoveBot(all);
    let prev = probe(layout.spawns[0]).s, done = 0;
    const r = run(layout.spawns[0], 0, 130, b, {
      stop: (k) => {
        const s = probe(k.pos).s;
        let d = s - prev;
        if (d < -L / 2) d += L;
        done += d;
        prev = s;
        return done >= L;
      },
    });
    expect(done).toBeGreaterThanOrEqual(L);
    expect(count(r.events, 'recoverStart')).toBe(0);
    for (const t of ['glideStart', 'railStart', 'wallRideStart', 'splash'] as const) expect(count(r.events, t)).toBeGreaterThan(0);
    expect(count(r.events, 'boostStart', 'pad')).toBeGreaterThan(0);
  }, 30000);
});
