import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed, ITEM_KIND, type ItemEnt, type ItemTier } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { FxHost } from '../core/host';
import { releaseFx, useFx } from '../lib';
import { richShaders, richTier } from './rich';

async function setup(tier: 'medium' | 'ultra' = 'ultra') {
  const quality = QUALITY_PRESETS[tier], env = createEnv();
  const vehicles = await Promise.all([0, 1].map((i) => createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: i })));
  vehicles[1].root.position.set(0, 0, -12); vehicles[1].root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 2, 5); camera.lookAt(0, 0.5, 0); camera.updateMatrixWorld();
  const feed = new BasicItemFeed(2);
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: 0.7, vehicles, focus: 0, race: { focus: 0 } as never, items: feed, groundAt: () => 0 }, ['items']);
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

describe('rich fx tier', () => {
  it('is off on medium and in the preview', async () => {
    expect(richTier({ quality: QUALITY_PRESETS.medium, race: {} as never })).toBe(0);
    expect(richTier({ quality: QUALITY_PRESETS.ultra, race: null })).toBe(0);
    expect(richTier({ quality: QUALITY_PRESETS.high, race: {} as never })).toBe(1);
    const s = await setup('medium');
    expect(s.kit.rich).toBeNull();
    s.done();
  });
  it('patches every shader anchor', () => { expect(richShaders().pf).toContain('uSceneDepth'); });
  it('routes blasts and hits through volumes, then cleans up', async () => {
    const s = await setup(), R = s.kit.rich!;
    for (const [i, item] of ['ice_kacang', 'sky_toll'].entries()) {
      s.feed.entities.push(ent(i, item, { kind: 'burst', phase: 'strike', radius: 7, inner: 4, pos: { x: 0, y: 0, z: -12 } }));
      s.run(0.1);
      expect(R.volume.count).toBeGreaterThan(5);
      s.clear(); expect(s.total()).toBe(0);
    }
    const counts: number[] = [];
    for (const tier of ['light', 'medium', 'heavy', 'severe'] as ItemTier[]) {
      s.feed.emit({ type: 'hit', racer: 1, target: 0, item: 'ice_kacang', pos: { x: 0, y: 0, z: -12 }, tier, value: 2 });
      s.run(0.05); counts.push(s.total()); s.clear();
    }
    for (let i = 1; i < 4; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
    s.done();
    expect(s.host.world.root.children.length).toBe(0);
  });
});
