import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../../../core/quality';
import { recordContact } from '../../../sim/contact';
import type { ItemTier } from '../../../vehicles/core/items';
import { Shape, type ParticleInit } from '../lib';
import { clearFxEnabled } from './clearFx';
import { CRASH_LIFE, DEBRIS_LIFE, MIST_LIFE, NEAR_DEBRIS_LIFE } from './clearMoments';
import { CASES, measure, probeEnt, rig, type Rig } from './clearProbe';

const VAPOUR = new Set<number>([Shape.Smoke, Shape.Wisp, Shape.Billow, Shape.Haze]);
const SOLID = new Set<number>([Shape.Flake, Shape.Blade, Shape.Paper, Shape.Clods, Shape.Clippings]);
const AT = { x: 0, y: 0, z: -12 };

function spy(r: Rig) {
  const born: ParticleInit[] = [], drawn: ParticleInit[] = [];
  const spawn = r.kit.spawn.bind(r.kit), draw = r.kit.draw.bind(r.kit);
  r.kit.spawn = (p) => { born.push({ ...p }); return spawn(p); };
  r.kit.draw = (p, t) => { drawn.push({ ...p }); return draw(p, t); };
  return { born, drawn };
}
const vapour = (l: ParticleInit[]) => l.filter((p) => VAPOUR.has(p.shape!));
const solid = (l: ParticleInit[]) => l.filter((p) => SOLID.has(p.shape!));
const ringR = (p: ParticleInit, s = p.size!) => (s / 2) * (0.92 - p.param!);
/** Distance from the centre a particle's middle ends at. */
const reach = (p: ParticleInit, c = AT) => {
  const k = (1 - Math.exp(-p.drag! * p.life!)) / p.drag!;
  return Math.hypot(p.x + p.vx! * k - c.x, p.z + p.vz! * k - c.z);
};

async function hitOf(tier: ItemTier, item = 'takraw_ball', quality: 'low' | 'medium' = 'medium') {
  const r = await rig(quality, true), { born } = spy(r);
  r.feed.emit({ type: 'hit', racer: 1, target: 0, item, pos: AT, tier });
  r.run(2);
  r.done();
  return born;
}

describe('clear item fx', () => {
  it('runs on low and medium only and obeys ?clearfx=0', () => {
    const on = (q: keyof typeof QUALITY_PRESETS, s = '') => clearFxEnabled({ quality: QUALITY_PRESETS[q] }, { rich: null }, s);
    expect([on('low'), on('medium'), on('high'), on('ultra')]).toEqual([true, true, false, false]);
    expect(on('medium', '?clearfx=0')).toBe(false);
    expect(on('medium', '?clearfx=1')).toBe(true);
  });

  it.each(['low', 'medium'] as const)('gives each tier its own layers on %s', async (q) => {
    const [nudge, spin, crash, slam] = await Promise.all((['light', 'medium', 'heavy', 'severe'] as ItemTier[]).map((t) => hitOf(t, 'takraw_ball', q)));
    expect(nudge.length).toBeGreaterThan(3);
    expect(solid(nudge)).toHaveLength(0);
    expect(vapour(nudge)).toHaveLength(0);
    expect(solid(spin).length).toBeGreaterThan(5);
    expect(vapour(spin)).toHaveLength(0);
    expect(vapour(crash).length).toBeGreaterThan(0);
    for (const p of vapour(crash)) expect(p.life!).toBeLessThanOrEqual(CRASH_LIFE);
    for (const l of [nudge, spin, crash]) expect(l.some((p) => p.shape === Shape.Ring || p.shape === Shape.Ripple)).toBe(false);
    expect(slam.some((p) => p.shape === Shape.Ring && ringR(p, p.size1) > 3.5)).toBe(true);
    expect(spin.length).toBeGreaterThan(nudge.length);
    expect(crash.length).toBeGreaterThan(spin.length);
    expect(slam.length).toBeGreaterThan(crash.length);
  });

  it('keeps durian spins free of vapour', async () => {
    const l = await hitOf('medium', 'durian_trap');
    expect(vapour(l)).toHaveLength(0);
    expect(solid(l).length).toBeGreaterThan(10);
  });

  it('keeps debris short and fades it near the camera', async () => {
    for (const p of solid(await hitOf('heavy'))) { expect(p.life!).toBeLessThanOrEqual(DEBRIS_LIFE); expect(p.nearFade!).toBeGreaterThan(4); }
    const r = await rig('medium', true), { born } = spy(r);
    r.feed.emit({ type: 'hit', racer: 0, target: 1, item: 'homing_kite', pos: { x: 0, y: 0, z: 0 }, tier: 'heavy' });
    r.run(1);
    expect(solid(born).length).toBeGreaterThan(3);
    for (const p of solid(born)) expect(p.life!).toBeLessThanOrEqual(NEAR_DEBRIS_LIFE);
    r.done();
  });

  it('gives a spin on low more weight than its share of the medium budget', async () => {
    const [low, mid] = await Promise.all([hitOf('medium', 'durian_trap', 'low'), hitOf('medium', 'durian_trap')]);
    expect(low.length).toBeGreaterThan(mid.length * 0.7);
  });

  it('holds blast mist low, short and inside the hit radius', async () => {
    for (const [item, r, inner] of [['ice_kacang', 6, 3.5], ['sky_toll', 4, 0]] as const) {
      const s = await rig('medium', true), { born } = spy(s);
      s.feed.entities.push(probeEnt(1, item, { kind: 'burst', phase: 'strike', pos: AT, radius: r, inner }));
      s.run(0.05);
      const mist = born.filter((p) => p.shape === Shape.Billow);
      expect(mist.length).toBeGreaterThan(8);
      for (const p of mist) {
        expect(reach(p)).toBeLessThanOrEqual(r);
        expect(p.y).toBeLessThan(0.6);
        expect(p.life!).toBeLessThanOrEqual(MIST_LIFE);
      }
      s.feed.entities.length = 0; s.run(1.1);
      expect(s.kit.lit.count + s.kit.glow.count).toBe(0);
      s.done();
    }
  });

  it('draws warnings at the true radii', async () => {
    const s = await rig('medium', true), { drawn } = spy(s);
    s.feed.entities.push(probeEnt(1, 'ice_kacang', { phase: 'windup', pos: { x: 0, y: 0.5, z: -12 }, landing: AT, inner: 3, reach: 5.5 }));
    s.run(0.3);
    const radii = () => drawn.filter((p) => p.shape === Shape.Ring).map((p) => +ringR(p).toFixed(2));
    expect(radii()).toContain(3); expect(radii()).toContain(5.5);
    s.feed.entities.length = 0; drawn.length = 0;
    s.feed.entities.push(probeEnt(2, 'sky_toll', { phase: 'windup', pos: { x: 0, y: 6, z: -12 }, landing: AT }));
    s.run(0.1);
    expect(radii()).toContain(4);
    s.done();
  });

  it('takes the direction from a fresh contact and ignores a stale one', async () => {
    const sim = { tick: 500, services: {} };
    const s = await rig('medium', true, { focus: 0, sim }), { born } = spy(s);
    const flashX = () => { const f = born.find((p) => p.shape === Shape.Flash)!; born.length = 0; return f.x; };
    const hit = () => { s.feed.emit({ type: 'hit', racer: 1, target: 0, item: 'takraw_ball', pos: AT, tier: 'heavy' }); s.step(); };
    recordContact(sim as never, 1, 0, 1, 0, { level: 2, item: 'takraw_ball', seconds: 1, soft: false });
    hit();
    expect(flashX()).toBeLessThan(-0.5);
    // The same contact is not reused; the estimate puts the source behind the kart.
    hit();
    expect(Math.abs(flashX())).toBeLessThan(0.1);
    recordContact(sim as never, 1, 0, -1, 0, { level: 2, item: 'takraw_ball', seconds: 1, soft: false });
    sim.tick += 300;
    hit();
    expect(Math.abs(flashX())).toBeLessThan(0.1);
    s.done();
  });

  it('spends no more than the earlier effects overall', async () => {
    const total = async (on: boolean) => {
      const s = await rig('medium', on), t = { particles: 0, fill: 0 };
      for (const n of Object.keys(CASES)) { const c = measure(s, n, 2.5); t.particles += c.particles; t.fill += c.fill; }
      s.done();
      return t;
    };
    const [before, after] = [await total(false), await total(true)];
    expect(after.particles).toBeLessThanOrEqual(before.particles);
    expect(after.fill).toBeLessThanOrEqual(before.fill);
  });
});
