import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed, ITEM_KIND, type ItemEnt, type ItemTier } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { FxHost } from '../core/host';
import { fxService } from '../core/types';
import { releaseFx, useFx } from '../lib';
import { BURSTS } from './itemFx';

async function setup() {
  const quality = QUALITY_PRESETS.medium, env = createEnv();
  const vehicles = await Promise.all([0, 1].map((i) => createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: i })));
  vehicles[1].root.position.set(0, 0, -12); vehicles[1].root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 2, 5); camera.lookAt(0, 0.5, 0); camera.updateMatrixWorld();
  const feed = new BasicItemFeed(2);
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: 0.7, vehicles, focus: 0, race: null, items: feed, groundAt: () => 0 }, ['items']);
  const kit = useFx(host.world);
  let t = 0;
  const run = (sec: number) => { for (let i = 0; i < Math.ceil(sec * 60); i++) { t += 1 / 60; host.update(1 / 60, t); host.lateUpdate(1 / 60, t); } };
  const total = () => { const s = kit.stats(); return s.glow + s.lit + s.ribbonSegments; };
  const clear = () => { feed.entities.length = 0; for (const k of feed.karts) k.effects = []; run(4.5); };
  run(0.1);
  return { feed, kit, host, run, total, clear, done: () => { releaseFx(kit); host.dispose(); } };
}
const ent = (id: number, item: string, o: Partial<ItemEnt> = {}): ItemEnt => ({
  id, item, kind: ITEM_KIND[item], phase: 'fly', owner: 0, target: 1, pos: { x: 2, y: 1, z: -8 }, vel: { x: 0, y: 0, z: -40 }, heading: 0,
  radius: 1, age: 0, life: 5, phaseT: 0.5, landing: { x: 0, y: 0, z: -12 }, anchor: { x: 0, y: 0.8, z: 0 }, bounces: 0, ...o,
});

describe('item fx', () => {
  it('answers every registered burst and cleans up', async () => {
    const s = await setup();
    expect(s.kit.stats().draws).toBe(0);
    for (const n of BURSTS) {
      fxService.burst(n, { x: 0, y: n === 'durian_land' ? 0 : 1, z: -4 }, { kart: 0, scale: 1 });
      s.run(0.05);
      expect(s.total(), n).toBeGreaterThan(0);
      s.clear();
      expect(s.total()).toBe(0);
    }
    s.done();
    expect(s.host.world.root.children.length).toBe(0);
  });

  it('scales hits with tier', async () => {
    const s = await setup(), counts: number[] = [];
    for (const tier of ['light', 'medium', 'heavy', 'severe'] as ItemTier[]) {
      s.feed.emit({ type: 'hit', racer: 1, target: 0, item: 'takraw_ball', pos: { x: 0, y: 0, z: -12 }, tier, value: 2 });
      s.run(0.05); counts.push(s.total()); s.clear();
    }
    for (let i = 1; i < 4; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
    s.done();
  });

  it('covers live items, blasts and defences inside the shared batches', async () => {
    const s = await setup();
    const cases: [string, Partial<ItemEnt>][] = [['takraw_ball', {}], ['homing_kite', { phase: 'chase' }], ['durian_trap', { phase: 'rest' }], ['ice_kacang', { phase: 'lob' }],
      ['ice_kacang', { phase: 'windup', phaseT: 0.8 }], ['sky_toll', { phase: 'track' }], ['sky_toll', { phase: 'windup', phaseT: 0.8 }], ['tow_line', { phase: 'chase' }],
      ['ice_kacang', { kind: 'burst', phase: 'strike', radius: 7, inner: 4 }], ['sky_toll', { kind: 'burst', phase: 'strike', radius: 4, inner: 0 }]];
    cases.forEach(([item, o], i) => {
      const e = ent(i, item, o); s.feed.entities.push(e);
      for (let f = 0; f < 20; f++) { if (e.phase === 'fly' || e.phase === 'track' || e.phase === 'lob') e.pos = { ...e.pos, z: e.pos.z - 0.5 }; s.run(1 / 60); }
      expect(s.total(), `${item} ${e.phase}`).toBeGreaterThan(0);
      expect(s.kit.stats().draws).toBeLessThanOrEqual(4);
      expect(s.kit.lit.load).toBeLessThan(0.5);
      s.clear();
    });
    const pos = { x: 0, y: 0, z: -12 };
    for (const by of ['chope_lane', 'showtime', 'durian_trap', 'protected']) { s.feed.emit({ type: 'blocked', racer: 1, target: 0, item: 'takraw_ball', by, pos }); s.run(0.05); expect(s.total()).toBeGreaterThan(0); s.clear(); }
    s.feed.karts[0].effects = [{ kind: 'boost', item: 'kopi_boost', time: 1, total: 1.5, tier: null, count: 0, other: -1 }];
    s.feed.emit({ type: 'effectStart', racer: 0, item: 'kopi_boost', effect: 'boost', pos });
    s.feed.emit({ type: 'coins', racer: 0, item: 'guli_tin', value: 2, pos });
    s.feed.emit({ type: 'effectEnd', racer: 0, item: 'chope_lane', effect: 'guard', pos });
    s.run(0.2); expect(s.total()).toBeGreaterThan(10);
    s.clear(); expect(s.total()).toBe(0);
    s.done();
  });

  it('spends less on distant rivals', async () => {
    const s = await setup();
    const blast = (z: number) => { s.feed.entities.push(ent(z, 'ice_kacang', { kind: 'burst', phase: 'strike', radius: 7, pos: { x: 0, y: 0, z } })); s.run(0.05); const n = s.total(); s.clear(); return n; };
    const near = blast(-15), far = blast(-110);
    expect(far).toBeGreaterThan(0); expect(far).toBeLessThan(near * 0.6);
    expect(blast(-400)).toBe(0);
    s.done();
  });
});
