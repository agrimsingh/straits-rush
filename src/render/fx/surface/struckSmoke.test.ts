import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS, type QualityTier } from '../../../core/quality';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { ScriptedDriver, makeEvent } from '../../../vehicles/preview/scenarios';
import { FxHost } from '../core/host';
import { forceClearFx } from '../items/clearFx';
import { releaseFx, useFx } from '../lib';

/** Puffs emitted by one kart in a scripted move. */
async function puffs(tier: QualityTier, clear: boolean, move: string) {
  const quality = QUALITY_PRESETS[tier], env = createEnv();
  const v = await createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: 0 });
  const camera = new THREE.PerspectiveCamera();
  forceClearFx(clear);
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: 0.7, vehicles: [v], focus: 0, race: null, items: new BasicItemFeed(1), groundAt: () => 0 }, ['surface']);
  forceClearFx(null);
  const kit = useFx(host.world), spawn = kit.spawn.bind(kit);
  let n = 0;
  kit.spawn = (p) => { n++; return spawn(p); };
  const d = new ScriptedDriver(v, move, (t, p, now) => host.emit(makeEvent(t, p, now)));
  for (let i = 1; i <= 100; i++) {
    const t = i / 60;
    d.step(1 / 60, t, 0);
    camera.position.copy(v.basePos).add(new THREE.Vector3(0, 2, 8)); camera.lookAt(v.basePos);
    host.update(1 / 60, t); host.lateUpdate(1 / 60, t);
  }
  releaseFx(kit); host.dispose();
  return n;
}

describe('smoke from struck karts', () => {
  it('is thinner on medium and low', async () => {
    for (const q of ['low', 'medium'] as const) {
      const [was, now] = [await puffs(q, false, 'hit'), await puffs(q, true, 'hit')];
      expect(now).toBeGreaterThan(0);
      expect(now).toBeLessThan(was * 0.6);
    }
  });
  it('leaves drifts and high quality alone', async () => {
    expect(await puffs('medium', true, 'drift2')).toBe(await puffs('medium', false, 'drift2'));
    expect(await puffs('high', true, 'hit')).toBe(await puffs('high', false, 'hit'));
  });
});
