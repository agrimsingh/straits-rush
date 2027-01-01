// Stage B moves on the course runtime. Runs only once src/sim/track is merged.
import { describe, expect, it } from 'vitest';
import { RaceSim, type StepHooks } from '../../sim';
import { createHandlingController } from './controller';

const mods = import.meta.glob<any>(['../../track/index.ts', '../../track/zones.hook.ts'], { eager: true });
const T = mods['../../track/index.ts'];
const zones: StepHooks = mods['../../track/zones.hook.ts']?.default;
const ready = !!T?.defineTrack && !!T?.createRuntime && !!zones;

const P = (at: string, plus: number) => ({ at, plus });
const spec = (id: string, extra: object = {}, transfer: object = {}) => ({
  id, name: id, closed: false, inCity: false, hidden: true, coins: [], itemRows: [],
  main: [
    { id: 'a', x: 0, z: 0, y: 4, width: 20 },
    { id: 'b', x: 0, z: -700, y: 4, width: 20 },
    { id: 'c', x: 0, z: -850, y: 110, width: 20 },
    { id: 'd', x: 0, z: -1100, y: 110, width: 20 },
    { id: 'e', x: -200, z: -1550, width: 30 },
    { id: 'f', x: -500, z: -1850, y: 1, width: 30 },
    { id: 'g', x: -800, z: -2050, y: 1, width: 30 },
  ],
  ranges: [{ from: 'c', to: 'd', kind: 'deck' }],
  boostPads: [{ id: 'pad', at: P('a', 100), width: 16, duration: 1.2, mult: 1.25 }],
  ramps: [{ id: 'kick', at: P('a', 200), width: 20, launch: 8 }],
  rails: [{ id: 'rail', from: P('a', 280), to: P('a', 360), offset: 5 }],
  wallRides: [{ id: 'wall', side: 'left', from: P('a', 450), to: P('a', 540) }],
  transfers: [{ id: 'lift', kind: 'launcher', from: 'b', to: 'c', duration: 3, arc: 15, exitBoost: 0.5, ...transfer }],
  glides: [{
    id: 'sky', from: P('d', -10), to: 'f', halfWidth: 30, landing: 100,
    updrafts: [{ at: P('d', 350), radius: 15, lift: 8 }],
    rings: [120, 250, 600, 800].map((d) => ({ at: P('d', d), radius: 6 })), ...extra,
  }],
  water: [{ id: 'bay', from: 'f', to: P('g', -1), y: 1 }],
});

function setup(s: object, n = 1, speedClass = 'standard') {
  const rt = T.createRuntime(T.defineTrack(s));
  const sim = new RaceSim(rt, createHandlingController(), [zones], { kartCount: n, skipCountdown: true, recordEvents: true, speedClass, mode: 'race' });
  const t = rt.track, d = t.data;
  const put = (i: number, at: number, off = 0) => {
    const p = t.poseAt(0, at, off);
    sim.teleport(i, { pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });
    sim.karts[i].speed = sim.controller.topSpeed!(sim.karts[i], sim);
  };
  const go = (sec: number, off = 0, over: (k: any) => object = () => ({}), until: () => boolean = () => false) => {
    for (let i = 0; i < sec * 120 && !until(); i++) {
      for (const k of sim.karts) {
        const q = rt.pointAt(k.s + 25, off);
        const e = Math.atan2(-(q.x - k.pos.x), -(q.z - k.pos.z)) - k.heading;
        sim.setInput(k.id, { throttle: 1, steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 3)), pitch: 0, ...over(k) });
      }
      sim.step();
    }
  };
  const ev = (type: string): any[] => sim.eventLog.filter((e) => (e.type as string) === type);
  return { sim, t, d, k: sim.karts[0], put, go, ev };
}

describe.skipIf(!ready)('stage B on the course runtime', () => {
  it('pads, ramps and slipstream', () => {
    const r = setup(spec('cc1'), 2);
    r.put(0, 20, -6); r.put(1, 28, -6);
    r.go(2.4, -6);
    expect(r.ev('slipstream')[0]).toMatchObject({ kart: 0, active: true });
    const one = setup(spec('cc1'));
    one.put(0, 80);
    one.go(1);
    expect(one.ev('boost')[0]).toMatchObject({ source: 'pad', duration: 1.2 });
    one.put(0, 170);
    one.go(1.2);
    expect(one.k.mode).toBe('air');
    expect(one.ev('takeoff')).toHaveLength(1);
  });

  it('rails and wall rides', () => {
    const r = setup(spec('cc1'));
    const rail = r.d.rails[0];
    r.put(0, rail.s0 - 15, rail.offset);
    r.go(1.2, rail.offset);
    expect(r.k.mode).toBe('rail');
    expect(r.k.attachment).toBe('rail');
    r.go(4, rail.offset);
    expect(r.ev('railEnd')).toHaveLength(1);
    const w = r.d.wallRides[0], kick = r.d.ramps.find((m: any) => Math.abs(m.s - w.s0) < 30);
    r.put(0, kick.s - 15, kick.offset);
    r.go(3, kick.offset, (k) => (k.airborne ? { steer: 1 } : k.mode === 'wall' ? { steer: 0 } : {}), () => r.k.mode === 'wall');
    expect(r.k.mode).toBe('wall');
    expect(r.k.attachment).toBe('wall');
  });

  for (const cls of ['relaxed', 'standard', 'expert']) {
    it(`scripted launch into a 900 m glide onto water (${cls})`, () => {
      const r = setup(spec('cc1'), 1, cls);
      const g = r.d.glides[0];
      expect(g.s1 - g.s0).toBeGreaterThan(850);
      r.put(0, r.d.transfers[0].s0 - 20);
      r.go(70, 0, () => ({}), () => r.k.s > g.landing1 + 20);
      expect(r.ev('track:transferEnd')).toHaveLength(1);
      expect(r.ev('glideStart')).toEqual([expect.objectContaining({ zone: 'sky' })]);
      expect(r.ev('track:ring').length).toBeGreaterThanOrEqual(3);
      expect(r.ev('track:updraft')).toHaveLength(1);
      expect(r.ev('glideEnd')).toHaveLength(1);
      expect(r.ev('splash').length).toBeGreaterThan(0);
      expect(r.k.mode).toBe('water');
      expect(r.ev('fall')).toHaveLength(0);
    }, 20000);
  }

  it('glides from an airborne launch exit and reopens after a hit', () => {
    const r = setup(spec('cc2', { from: P('d', -80) }, { to: P('d', -80), exit: 'air' }));
    r.put(0, r.d.transfers[0].s0 - 20);
    r.go(6, 0, () => ({}), () => r.k.mode === 'glide');
    expect(r.k.ext.handling.mode).toBe('glide');
    r.go(3);
    expect(r.sim.controller.applyHit(r.k, { kind: 'spinout', source: 't', duration: 0.6, speedFrac: 0.7 }, r.sim)).toBe(true);
    r.go(1.5);
    expect(r.k.ext.handling.mode).toBe('glide');
  });
});
