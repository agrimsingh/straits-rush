import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { SimEventMap } from '../../../sim/events';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { ScriptedDriver, makeEvent } from '../../../vehicles/preview/scenarios';
import { FxHost } from '../core/host';
import { fxService } from '../core/types';
import { releaseFx, useFx } from '../lib';
import { surfaceLook } from './surfaces';

async function setup(n = 1) {
  const quality = QUALITY_PRESETS.medium, env = createEnv();
  const vehicles = await Promise.all(Array.from({ length: n }, (_, i) => createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: i })));
  const camera = new THREE.PerspectiveCamera();
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: 0.7, vehicles, focus: 0, race: null, items: new BasicItemFeed(n), groundAt: () => 0 }, ['surface']);
  const drivers = vehicles.map((v) => new ScriptedDriver(v, 'drive', (t, p, now) => host.emit(makeEvent(t, p, now))));
  let t = 0;
  const run = (sec: number) => {
    for (let i = 0; i < sec * 60; i++) {
      t += 1 / 60;
      for (const d of drivers) d.step(1 / 60, t, 0);
      camera.position.copy(vehicles[0].basePos).add(new THREE.Vector3(0, 2, 8)); camera.lookAt(vehicles[0].basePos);
      host.update(1 / 60, t); host.lateUpdate(1 / 60, t);
    }
  };
  const kit = useFx(host.world);
  const emit = <T extends keyof SimEventMap>(type: T, p: SimEventMap[T]) => host.emit(makeEvent(type, p, t));
  const marks = () => (host.world.root.getObjectByName('fx-skids') as THREE.Mesh);
  return { vehicles, env, marks, host, drivers, run, kit, emit, done: () => { releaseFx(kit); host.dispose(); } };
}

describe('surface fx', () => {
  it('maps surfaces', () => {
    expect(surfaceLook('concrete').kind).toBe('paved');
    expect(surfaceLook('gravel').kind).toBe('dirt');
    expect(surfaceLook('mystery', 0.7).kind).toBe('grass');
  });
  it('is idle on dry road and marks drifts for the whole grid in few draws', async () => {
    const s = await setup(12);
    s.run(0.3);
    expect(s.kit.stats().draws).toBe(0); expect(s.marks().visible).toBe(false);
    for (const d of s.drivers) d.name = 'drift2';
    s.run(1);
    expect(s.marks().visible).toBe(true);
    expect(s.kit.stats().draws).toBeLessThanOrEqual(3);
    expect(s.kit.stats().lit).toBeGreaterThan(20);
    expect(s.kit.lit.load).toBeLessThan(0.8);
    s.done();
    expect(s.host.world.root.children.length).toBe(0);
  });
  it.each([['offroad', 'lit'], ['hit', 'lit'], ['water', 'lit'], ['rail', 'glow'], ['glide', 'ribbonSegments'], ['air', 'lit']] as const)('emits during %s', async (name, key) => {
    const s = await setup();
    s.drivers[0].name = name;
    s.run(name === 'air' ? 2 : 1);
    expect(s.kit.stats()[key]).toBeGreaterThan(3);
    s.done();
  });
  it('sprays on wet roads and answers impacts and downwash', async () => {
    const s = await setup(2);
    s.env.wetness = 1; s.run(1);
    expect(s.kit.stats().lit).toBeGreaterThan(5);
    s.env.wetness = 0; s.run(3);
    expect(s.kit.stats().draws).toBe(0);
    s.emit('wallHit', { kart: 0, impact: 12, normal: { x: 1, y: 0, z: 0 } }); s.run(0.05);
    expect(s.kit.stats().glow).toBeGreaterThan(10);
    s.run(2);
    s.emit('bump', { kart: 0, other: 1, impact: 8 }); s.emit('bump', { kart: 1, other: 0, impact: 8 }); s.run(0.05);
    expect(s.kit.stats().glow).toBeGreaterThan(5);
    s.run(2);
    fxService.burst('downwash', s.vehicles[0].basePos, { scale: 1, kart: 0 }); s.run(0.3);
    expect(s.kit.stats().lit).toBeGreaterThan(3);
    s.done();
  });
});
